const crypto = require("crypto");
const JWT = require("jsonwebtoken");

const INSECURE_LEGACY_SECRETS = new Set(["$uperman", "secret", "changeme"]);
const MIN_PRODUCTION_SECRET_LENGTH = 32;
const DEFAULT_TOKEN_EXPIRY = "7d";
const TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function resolveJwtSecret() {
  const isProduction = process.env.NODE_ENV === "production";
  const configured =
    typeof process.env.JWT_SECRET === "string"
      ? process.env.JWT_SECRET.trim()
      : "";

  if (configured) {
    if (
      isProduction &&
      (configured.length < MIN_PRODUCTION_SECRET_LENGTH ||
        INSECURE_LEGACY_SECRETS.has(configured))
    ) {
      throw new Error(
        `FATAL: JWT_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters and cannot use a default placeholder in production.`
      );
    }
    return configured;
  }

  if (isProduction) {
    throw new Error(
      "FATAL: JWT_SECRET environment variable is required when NODE_ENV=production."
    );
  }

  console.warn(
    "[Blogify] JWT_SECRET is not set — using an ephemeral random secret for this development session."
  );
  return crypto.randomBytes(32).toString("hex");
}

const jwtSecret = resolveJwtSecret();
const jwtExpiresIn =
  typeof process.env.JWT_EXPIRES_IN === "string" &&
  process.env.JWT_EXPIRES_IN.trim()
    ? process.env.JWT_EXPIRES_IN.trim()
    : DEFAULT_TOKEN_EXPIRY;

function createTokenForUser(user) {
  const payload = {
    _id: String(user._id),
    fullName: user.fullName,
    email: user.email,
    profileImageURL: user.profileImageURL || "/images/default.png",
    role: user.role || "USER",
  };
  return JWT.sign(payload, jwtSecret, {
    algorithm: "HS256",
    expiresIn: jwtExpiresIn,
  });
}

function validateToken(token) {
  if (typeof token !== "string" || !token.trim()) {
    throw new Error("Missing authentication token.");
  }
  const payload = JWT.verify(token, jwtSecret, {
    algorithms: ["HS256"],
  });
  if (!payload || typeof payload !== "object" || typeof payload._id !== "string" || !payload._id.trim()) {
    throw new Error("Invalid authentication token payload.");
  }
  return payload;
}

function getAuthCookieOptions(req) {
  const isProduction = process.env.NODE_ENV === "production";
  const isHttps =
    isProduction ||
    Boolean(req && (req.secure || req.headers["x-forwarded-proto"] === "https"));

  if (isHttps) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      partitioned: true,
      path: "/",
      maxAge: TOKEN_MAX_AGE_MS,
    };
  }

  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: TOKEN_MAX_AGE_MS,
  };
}

function getClearCookieOptions(req) {
  const opts = getAuthCookieOptions(req);
  delete opts.maxAge;
  return opts;
}

module.exports = {
  createTokenForUser,
  validateToken,
  getAuthCookieOptions,
  getClearCookieOptions,
  resolveJwtSecret,
};
