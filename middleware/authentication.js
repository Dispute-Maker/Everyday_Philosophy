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
const { isDatabaseUnavailableError } = require("../services/database");
const { logDiagnosticEvent } = require("../services/observability");

function checkForAuthenticationCookie(cookieName) {
  return async (req, res, next) => {
    const candidates = extractTokenCandidates(req, cookieName);

    if (candidates.length === 0) {
      req.authDiagnostic = "no_cookie";
      return next();
    }

    let resolvedUser = null;
    let sawDbError = null;
    let failureReason = "invalid_token";

    for (const tokenCookieValue of candidates) {
      let userPayload;
      try {
        userPayload = validateToken(tokenCookieValue);
      } catch (err) {
        failureReason =
          err && err.name === "TokenExpiredError"
            ? "expired_token"
            : "invalid_token";
        continue;
      }

      try {
        const dbUser = await User.findById(
          userPayload._id,
          "fullName penName preferredAuthorIdentity email profileImageURL role bio tokenVersion createdAt"
        );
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
          tokenVersion: dbTokenVersion,
          createdAt: plain.createdAt || null,
        };
        break;
      } catch (err) {
        if (isDatabaseUnavailableError(err)) {
          sawDbError = err;
          break;
        }
        req.authDiagnostic = "db_error";
        logDiagnosticEvent("error", "auth_lookup_error", req, {
          authResult: "db_error",
          stage: "user_lookup",
          errorCategory: err && err.name ? err.name : "Error",
        });
        return next(err);
      }
    }

    if (sawDbError) {
      req.authDiagnostic = "db_unavailable";
      logDiagnosticEvent("warn", "auth_db_unavailable", req, {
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
