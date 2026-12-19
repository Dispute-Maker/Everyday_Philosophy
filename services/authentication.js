const crypto = require("crypto");
const JWT = require("jsonwebtoken");

const INSECURE_LEGACY_SECRETS = new Set(["$uperman", "secret", "changeme"]);
const MIN_PRODUCTION_SECRET_LENGTH = 32;
const DEFAULT_TOKEN_EXPIRY = "7d";
const TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function isStrictProduction() {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  );
}

function resolveJwtSecret() {
  const isProduction = isStrictProduction();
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
      "FATAL: JWT_SECRET environment variable is required in production/Vercel deployments."
    );
  }

  console.warn(
    "[Everyday Philosophy] JWT_SECRET is not set — using an ephemeral random secret for this development session."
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
  const tokenVersion =
    typeof user.tokenVersion === "number" && Number.isFinite(user.tokenVersion)
      ? user.tokenVersion
      : 0;
  const payload = {
    _id: String(user._id),
    fullName: user.fullName,
    email: user.email,
    profileImageURL: user.profileImageURL || "/images/default.png",
    role: user.role || "USER",
    tokenVersion,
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
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof payload._id !== "string" ||
    !payload._id.trim()
  ) {
    throw new Error("Invalid authentication token payload.");
  }
  return payload;
}

function extractTokenCandidates(req, cookieName = "token") {
  const candidates = [];
  const rawHeader =
    req && req.headers && typeof req.headers.cookie === "string"
      ? req.headers.cookie
      : "";
  if (rawHeader) {
    const prefix = `${cookieName}=`;
    for (const part of rawHeader.split(";")) {
      const trimmed = part.trim();
      if (!trimmed.startsWith(prefix)) continue;
      const rawValue = trimmed.slice(prefix.length).trim();
      if (!rawValue) continue;
      try {
        const decoded = decodeURIComponent(rawValue);
        if (decoded && !candidates.includes(decoded)) {
          candidates.push(decoded);
        }
      } catch {
        if (!candidates.includes(rawValue)) {
          candidates.push(rawValue);
        }
      }
    }
  }

  const parsed = req && req.cookies ? req.cookies[cookieName] : "";
  if (typeof parsed === "string" && parsed.trim() && !candidates.includes(parsed.trim())) {
    candidates.push(parsed.trim());
  }

  return candidates;
}

function getAuthCookieOptions(req) {
  const isProduction = isStrictProduction();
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

function clearAuthCookies(res, req, cookieName = "token") {
  const primary = getClearCookieOptions(req);
  res.clearCookie(cookieName, primary);
  if (primary.partitioned) {
    // Also expire any legacy unpartitioned or SameSite=Lax cookie left from older deploys
    res.clearCookie(cookieName, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      path: "/",
    });
    res.clearCookie(cookieName, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
    });
  }
}

module.exports = {
  createTokenForUser,
  validateToken,
  extractTokenCandidates,
  getAuthCookieOptions,
  getClearCookieOptions,
  clearAuthCookies,
  resolveJwtSecret,
};
