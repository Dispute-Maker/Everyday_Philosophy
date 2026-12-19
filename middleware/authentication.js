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

function checkForAuthenticationCookie(cookieName) {
  return async (req, res, next) => {
    const candidates = extractTokenCandidates(req, cookieName);

    if (candidates.length === 0) {
      return next();
    }

    let resolvedUser = null;
    let sawDbError = null;

    for (const tokenCookieValue of candidates) {
      let userPayload;
      try {
        userPayload = validateToken(tokenCookieValue);
      } catch {
        continue;
      }

      try {
        const dbUser = await User.findById(
          userPayload._id,
          "fullName penName preferredAuthorIdentity email profileImageURL role bio tokenVersion createdAt"
        );
        if (!dbUser) {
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
        return next(err);
      }
    }

    if (sawDbError) {
      return next(sawDbError);
    }

    if (resolvedUser) {
      req.user = resolvedUser;
    } else {
      clearAuthCookies(res, req, cookieName);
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
    return res.status(401).json({ error: "Authentication required." });
  }
  if (req.user.role !== "ADMIN") {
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
