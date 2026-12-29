const {
  validateToken,
  extractTokenCandidates,
  clearAuthCookies,
} = require("../services/authentication");
const {
  expectsJsonResponse,
  sanitizeRelativeNextUrl,
} = require("../services/storyHelpers");
const User = require("../models/user");
const {
  ensureDatabaseConnection,
  isDatabaseConnected,
  isDatabaseUnavailableError,
  isProductionEnv,
  DatabaseUnavailableError,
} = require("../services/database");
const { logDiagnosticEvent } = require("../services/observability");

function checkForAuthenticationCookie(cookieName) {
  return async (req, res, next) => {
    const candidates = extractTokenCandidates(req, cookieName);

    if (candidates.length === 0) {
      req.authDiagnostic = "no_cookie";
      return next();
    }

    // Step 1: Validate JWT signature and expiration BEFORE touching the database
    const validCandidates = [];
    let jwtFailureReason = "invalid_token";

    for (const tokenCookieValue of candidates) {
      try {
        const userPayload = validateToken(tokenCookieValue);
        validCandidates.push(userPayload);
      } catch (err) {
        jwtFailureReason =
          err && err.name === "TokenExpiredError"
            ? "expired_token"
            : "invalid_token";
      }
    }

    if (validCandidates.length === 0) {
      req.authDiagnostic = jwtFailureReason;
      clearAuthCookies(res, req, cookieName);
      logDiagnosticEvent("warn", "auth_cookie_cleared", req, {
        authResult: jwtFailureReason,
        stage: "jwt_validation",
      });
      return next();
    }

    // Step 2: Explicitly ensure MongoDB is connected before user lookup (reuses cached connection)
    let dbStatus;
    try {
      dbStatus = await ensureDatabaseConnection();
      if (!req.dbDiag || (dbStatus && dbStatus.attempted)) {
        req.dbDiag = {
          attempted: Boolean(dbStatus && dbStatus.attempted),
          reused: Boolean(dbStatus && dbStatus.reused),
          outcome: dbStatus && dbStatus.outcome ? dbStatus.outcome : "unknown",
        };
      }
    } catch (err) {
      req.authDiagnostic = "db_unavailable";
      req.dbDiag = {
        attempted: true,
        reused: false,
        outcome: "failed",
      };
      logDiagnosticEvent("warn", "auth_db_unavailable", req, {
        status: 503,
        authResult: "db_unavailable",
        stage: "db_connect",
        errorCategory: err && (err.code || err.name) ? err.code || err.name : "DB_UNAVAILABLE",
      });
      return next(
        isDatabaseUnavailableError(err)
          ? err
          : new DatabaseUnavailableError(
              "Database service is temporarily unavailable. Please try again shortly.",
              { code: "DB_UNAVAILABLE", status: 503, cause: err }
            )
      );
    }

    if (isProductionEnv() && !isDatabaseConnected()) {
      req.authDiagnostic = "db_unavailable";
      logDiagnosticEvent("warn", "auth_db_unavailable", req, {
        status: 503,
        authResult: "db_unavailable",
        stage: "db_ready_check",
        errorCategory: "DB_DISCONNECTED",
      });
      return next(
        new DatabaseUnavailableError(
          "Database service is temporarily unavailable. Please try again shortly.",
          { code: "DB_DISCONNECTED", status: 503 }
        )
      );
    }

    // Step 3: Verify user existence and tokenVersion against the database
    let resolvedUser = null;
    let sawDbError = null;
    let failureReason = "user_missing";

    for (const userPayload of validCandidates) {
      try {
        if (dbStatus && dbStatus.mode === "mongodb" && !isDatabaseConnected()) {
          sawDbError = new DatabaseUnavailableError(
            "Database service is temporarily unavailable. Please try again shortly.",
            { code: "DB_DISCONNECTED", status: 503 }
          );
          break;
        }

        const dbUser = await User.findById(
          userPayload._id,
          "fullName penName preferredAuthorIdentity email profileImageURL role bio authProvider tokenVersion createdAt"
        );

        // Guard against a mid-flight disconnect right as the query completed
        if (
          !dbUser &&
          ((dbStatus && dbStatus.mode === "mongodb") || isProductionEnv()) &&
          !isDatabaseConnected()
        ) {
          sawDbError = new DatabaseUnavailableError(
            "Database service is temporarily unavailable. Please try again shortly.",
            { code: "DB_DISCONNECTED", status: 503 }
          );
          break;
        }

        if (!dbUser) {
          failureReason = "user_missing";
          continue;
        }

        const plain =
          typeof dbUser.toObject === "function"
            ? dbUser.toObject()
            : { ...dbUser };
        const dbTokenVersion =
          typeof plain.tokenVersion === "number" &&
          Number.isFinite(plain.tokenVersion)
            ? plain.tokenVersion
            : 0;
        const payloadTokenVersion =
          typeof userPayload.tokenVersion === "number" &&
          Number.isFinite(userPayload.tokenVersion)
            ? userPayload.tokenVersion
            : 0;

        if (payloadTokenVersion !== dbTokenVersion) {
          failureReason = "token_version_mismatch";
          continue;
        }

        resolvedUser = {
          _id: String(plain._id),
          fullName: plain.fullName,
          penName: typeof plain.penName === "string" ? plain.penName : "",
          preferredAuthorIdentity:
            plain.preferredAuthorIdentity === "pen" ? "pen" : "real",
          email: plain.email,
          profileImageURL: plain.profileImageURL || "/images/default.png",
          role: plain.role || "USER",
          bio: typeof plain.bio === "string" ? plain.bio : "",
          authProvider: plain.authProvider === "google" ? "google" : "local",
          tokenVersion: dbTokenVersion,
          createdAt: plain.createdAt || null,
        };
        break;
      } catch (err) {
        if (isDatabaseUnavailableError(err)) {
          sawDbError = err;
          break;
        }
        // Never clear a valid cookie on an unexpected DB/lookup error
        req.authDiagnostic = "db_lookup_error";
        logDiagnosticEvent("error", "auth_lookup_error", req, {
          status: 500,
          authResult: "db_lookup_error",
          stage: "user_lookup",
          errorCategory: err && err.name ? err.name : "Error",
        });
        return next(err);
      }
    }

    if (sawDbError) {
      req.authDiagnostic = "db_unavailable";
      logDiagnosticEvent("warn", "auth_db_unavailable", req, {
        status: 503,
        authResult: "db_unavailable",
        stage: "user_lookup",
        errorCategory: sawDbError.code || sawDbError.name || "DB_UNAVAILABLE",
      });
      return next(sawDbError);
    }

    if (resolvedUser) {
      req.user = resolvedUser;
      req.authDiagnostic = "authenticated";
    } else {
      // Only clear cookies after a confirmed successful database lookup
      req.authDiagnostic = failureReason;
      clearAuthCookies(res, req, cookieName);
      logDiagnosticEvent("warn", "auth_cookie_cleared", req, {
        authResult: failureReason,
        stage: "cookie_validation",
      });
    }

    return next();
  };
}

function requireAuthentication(req, res, next) {
  if (req.user) {
    return next();
  }

  if (req.authDiagnostic === "db_unavailable") {
    return res.status(503).json({
      error: "Database service is temporarily unavailable. Please try again shortly.",
    });
  }

  const nextPath = sanitizeRelativeNextUrl(req.originalUrl, "/explore");
  const redirectTo = `/user/signin?next=${encodeURIComponent(nextPath)}&reason=auth`;

  logDiagnosticEvent("warn", "auth_required_rejected", req, {
    status: 401,
    authResult: req.authDiagnostic || "unauthenticated",
    stage: "require_auth",
  });

  if (expectsJsonResponse(req)) {
    return res.status(401).json({
      error: "Please sign in or create an account to continue.",
      redirectTo,
    });
  }

  return res.redirect(redirectTo);
}

function requireAdmin(req, res, next) {
  if (req.authDiagnostic === "db_unavailable") {
    return res.status(503).json({
      error: "Database service is temporarily unavailable. Please try again shortly.",
    });
  }
  if (!req.user) {
    logDiagnosticEvent("warn", "admin_auth_rejected", req, {
      status: 401,
      authResult: req.authDiagnostic || "unauthenticated",
      stage: "require_admin",
    });
    return res.status(401).json({ error: "Authentication required." });
  }
  if (req.user.role !== "ADMIN") {
    logDiagnosticEvent("warn", "admin_role_rejected", req, {
      status: 403,
      authResult: "insufficient_role",
      stage: "require_admin",
    });
    return res.status(403).json({
      error: "Forbidden: Moderator or administrator access is required.",
    });
  }
  return next();
}

module.exports = {
  checkForAuthenticationCookie,
  requireAuthentication,
  requireAdmin,
};
