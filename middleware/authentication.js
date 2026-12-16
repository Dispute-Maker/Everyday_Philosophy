const {
  validateToken,
  getClearCookieOptions,
} = require("../services/authentication");
const {
  expectsJsonResponse,
  sanitizeRelativeNextUrl,
} = require("../services/storyHelpers");

function checkForAuthenticationCookie(cookieName) {
  return (req, res, next) => {
    const tokenCookieValue = req.cookies && req.cookies[cookieName];

    if (!tokenCookieValue) {
      return next();
    }

    try {
      const userPayload = validateToken(tokenCookieValue);
      req.user = userPayload;
    } catch {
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

module.exports = {
  checkForAuthenticationCookie,
  requireAuthentication,
};
