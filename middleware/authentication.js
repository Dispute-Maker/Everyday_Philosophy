const {
  validateToken,
  getClearCookieOptions,
} = require("../services/authentication");
const {
  expectsJsonResponse,
  sanitizeRelativeNextUrl,
} = require("../services/storyHelpers");
const User = require("../models/user");
const { isDatabaseUnavailableError } = require("../services/database");

function checkForAuthenticationCookie(cookieName) {
  return async (req, res, next) => {
    const tokenCookieValue = req.cookies && req.cookies[cookieName];

    if (!tokenCookieValue) {
      return next();
    }

    try {
      const userPayload = validateToken(tokenCookieValue);
      const dbUser = await User.findById(
        userPayload._id,
        "fullName penName preferredAuthorIdentity email profileImageURL role bio createdAt"
      );
      if (dbUser) {
        const plain =
          typeof dbUser.toObject === "function" ? dbUser.toObject() : { ...dbUser };
        req.user = {
          _id: String(plain._id),
          fullName: plain.fullName,
          penName: typeof plain.penName === "string" ? plain.penName : "",
          preferredAuthorIdentity:
            plain.preferredAuthorIdentity === "pen" ? "pen" : "real",
          email: plain.email,
          profileImageURL: plain.profileImageURL || "/images/default.png",
          role: plain.role || "USER",
          bio: typeof plain.bio === "string" ? plain.bio : "",
          createdAt: plain.createdAt || null,
        };
      } else {
        // User no longer exists (or session references a stale/phantom ID); clear the cookie.
        res.clearCookie(cookieName, getClearCookieOptions(req));
      }
    } catch (err) {
      if (isDatabaseUnavailableError(err)) {
        return next(err);
      }
      res.clearCookie(cookieName, getClearCookieOptions(req));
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
