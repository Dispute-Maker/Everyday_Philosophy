const crypto = require("crypto");
const { getJwtSigningSecret } = require("./authentication");
const { sanitizeMediaUrl, sanitizeRelativeNextUrl } = require("./storyHelpers");

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const GOOGLE_ISSUERS = new Set([
  "https://accounts.google.com",
  "accounts.google.com",
]);

const STATE_COOKIE_NAME = "ep_google_oauth";
const STATE_COOKIE_PATH = "/api/auth/google/callback";
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const LINK_COOKIE_NAME = "ep_google_link";
const LINK_COOKIE_PATH = "/api/auth";
const LINK_TTL_MS = 10 * 60 * 1000; // 10 minutes
const GOOGLE_HTTP_TIMEOUT_MS = 10000;

function isStrictProduction() {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  );
}

function deriveStateHmacKey() {
  return crypto
    .createHmac("sha256", getJwtSigningSecret())
    .update("ep-google-oauth-state-v1", "utf8")
    .digest();
}

function deriveLinkHmacKey() {
  return crypto
    .createHmac("sha256", getJwtSigningSecret())
    .update("ep-google-oauth-link-v1", "utf8")
    .digest();
}

function base64UrlEncode(buffer) {
  return Buffer.from(buffer)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(str) {
  if (typeof str !== "string" || !str) return null;
  const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64");
}

function safeEqualUtf8(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getGoogleOAuthConfig() {
  const clientId =
    typeof process.env.GOOGLE_CLIENT_ID === "string"
      ? process.env.GOOGLE_CLIENT_ID.trim()
      : "";
  const clientSecret =
    typeof process.env.GOOGLE_CLIENT_SECRET === "string"
      ? process.env.GOOGLE_CLIENT_SECRET.trim()
      : "";
  const explicitCallback =
    typeof process.env.GOOGLE_CALLBACK_URL === "string"
      ? process.env.GOOGLE_CALLBACK_URL.trim()
      : "";
  const appUrl =
    typeof process.env.APP_URL === "string"
      ? process.env.APP_URL.trim().replace(/\/+$/, "")
      : "";

  let callbackUrl = explicitCallback;
  if (!callbackUrl && appUrl) {
    callbackUrl = `${appUrl}/api/auth/google/callback`;
  }
  if (!callbackUrl && !isStrictProduction()) {
    const port = process.env.PORT || 3000;
    callbackUrl = `http://localhost:${port}/api/auth/google/callback`;
  }

  return {
    configured: Boolean(clientId && clientSecret && callbackUrl),
    clientId,
    clientSecret,
    callbackUrl,
  };
}

function createPkcePair() {
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
  const codeChallenge = base64UrlEncode(
    crypto.createHash("sha256").update(codeVerifier, "utf8").digest()
  );
  return { codeVerifier, codeChallenge };
}

function createSignedOAuthState({ nextPath, mode }) {
  const state = crypto.randomBytes(32).toString("hex");
  const { codeVerifier, codeChallenge } = createPkcePair();
  const payload = {
    state,
    codeVerifier,
    next: sanitizeRelativeNextUrl(nextPath, "/explore"),
    mode: mode === "popup" ? "popup" : "redirect",
    exp: Date.now() + STATE_TTL_MS,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = base64UrlEncode(
    crypto
      .createHmac("sha256", deriveStateHmacKey())
      .update(encodedPayload, "utf8")
      .digest()
  );
  return {
    state,
    codeChallenge,
    cookieValue: `${encodedPayload}.${signature}`,
    payload,
  };
}

function verifySignedOAuthState(cookieValue, incomingState) {
  if (
    typeof cookieValue !== "string" ||
    !cookieValue.includes(".") ||
    typeof incomingState !== "string" ||
    !incomingState.trim()
  ) {
    return null;
  }

  const parts = cookieValue.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = base64UrlEncode(
    crypto
      .createHmac("sha256", deriveStateHmacKey())
      .update(encodedPayload, "utf8")
      .digest()
  );
  if (!safeEqualUtf8(expectedSig, providedSig)) {
    return null;
  }

  let parsed;
  try {
    const raw = base64UrlDecode(encodedPayload);
    if (!raw) return null;
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    return null;
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof parsed.state !== "string" ||
    typeof parsed.codeVerifier !== "string" ||
    typeof parsed.exp !== "number"
  ) {
    return null;
  }

  if (parsed.exp < Date.now()) {
    return null;
  }

  if (!safeEqualUtf8(parsed.state, incomingState.trim())) {
    return null;
  }

  return {
    state: parsed.state,
    codeVerifier: parsed.codeVerifier,
    next: sanitizeRelativeNextUrl(parsed.next, "/explore"),
    mode: parsed.mode === "popup" ? "popup" : "redirect",
  };
}

function decodeSignedStateMetadata(cookieValue) {
  // Used only when Google returns ?error=access_denied or similar to recover safe next/mode
  if (typeof cookieValue !== "string" || !cookieValue.includes(".")) {
    return { next: "/explore", mode: "redirect" };
  }
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return { next: "/explore", mode: "redirect" };
  const [encodedPayload, providedSig] = parts;
  const expectedSig = base64UrlEncode(
    crypto
      .createHmac("sha256", deriveStateHmacKey())
      .update(encodedPayload, "utf8")
      .digest()
  );
  if (!safeEqualUtf8(expectedSig, providedSig)) {
    return { next: "/explore", mode: "redirect" };
  }
  try {
    const raw = base64UrlDecode(encodedPayload);
    const parsed = raw ? JSON.parse(raw.toString("utf8")) : null;
    if (!parsed || typeof parsed !== "object" || parsed.exp < Date.now()) {
      return { next: "/explore", mode: "redirect" };
    }
    return {
      next: sanitizeRelativeNextUrl(parsed.next, "/explore"),
      mode: parsed.mode === "popup" ? "popup" : "redirect",
    };
  } catch {
    return { next: "/explore", mode: "redirect" };
  }
}

function getStateCookieOptions(req, mode = "redirect") {
  const isHttps =
    isStrictProduction() ||
    Boolean(req && (req.secure || req.headers["x-forwarded-proto"] === "https"));

  if (isHttps) {
    // Popup mode in cross-site iframe previews needs unpartitioned SameSite=None; Secure
    // so the top-level Google callback receives the CSRF state cookie.
    return {
      httpOnly: true,
      secure: true,
      sameSite: mode === "popup" ? "none" : "lax",
      path: STATE_COOKIE_PATH,
      maxAge: STATE_TTL_MS,
    };
  }

  return {
    httpOnly: true,
    sameSite: "lax",
    path: STATE_COOKIE_PATH,
    maxAge: STATE_TTL_MS,
  };
}

function clearStateCookie(res, req, mode = "redirect") {
  const opts = getStateCookieOptions(req, mode);
  delete opts.maxAge;
  res.clearCookie(STATE_COOKIE_NAME, opts);
  if (opts.secure) {
    res.clearCookie(STATE_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: mode === "popup" ? "lax" : "none",
      path: STATE_COOKIE_PATH,
    });
  }
}

function createSignedLinkToken({ googleId, email, profileImageURL, nextPath }) {
  const cleanGoogleId = typeof googleId === "string" ? googleId.trim() : "";
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!cleanGoogleId || !cleanEmail) {
    throw new Error("Cannot create Google link token without verified identity.");
  }
  const safeAvatar = sanitizeMediaUrl(
    typeof profileImageURL === "string" ? profileImageURL : "",
    "/images/default.png"
  );
  const exp = Date.now() + LINK_TTL_MS;
  const payload = {
    purpose: "google_link",
    nonce: crypto.randomBytes(16).toString("hex"),
    googleId: cleanGoogleId,
    email: cleanEmail,
    profileImageURL: safeAvatar,
    next: sanitizeRelativeNextUrl(nextPath, "/explore"),
    exp,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = base64UrlEncode(
    crypto
      .createHmac("sha256", deriveLinkHmacKey())
      .update(encodedPayload, "utf8")
      .digest()
  );
  return {
    cookieValue: `${encodedPayload}.${signature}`,
    expiresAt: exp,
  };
}

function verifySignedLinkToken(cookieValue) {
  if (typeof cookieValue !== "string" || !cookieValue.includes(".")) {
    return null;
  }
  const parts = cookieValue.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = base64UrlEncode(
    crypto
      .createHmac("sha256", deriveLinkHmacKey())
      .update(encodedPayload, "utf8")
      .digest()
  );
  if (!safeEqualUtf8(expectedSig, providedSig)) {
    return null;
  }

  let parsed;
  try {
    const raw = base64UrlDecode(encodedPayload);
    if (!raw) return null;
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    return null;
  }

  if (
    !parsed ||
    typeof parsed !== "object" ||
    parsed.purpose !== "google_link" ||
    typeof parsed.googleId !== "string" ||
    !parsed.googleId.trim() ||
    typeof parsed.email !== "string" ||
    !parsed.email.trim() ||
    typeof parsed.exp !== "number"
  ) {
    return null;
  }

  if (parsed.exp < Date.now()) {
    return null;
  }

  return {
    googleId: parsed.googleId.trim(),
    email: parsed.email.trim().toLowerCase(),
    profileImageURL: sanitizeMediaUrl(
      typeof parsed.profileImageURL === "string" ? parsed.profileImageURL : "",
      "/images/default.png"
    ),
    next: sanitizeRelativeNextUrl(parsed.next, "/explore"),
    expiresAt: parsed.exp,
  };
}

function getLinkCookieOptions(req, mode = "redirect") {
  const isHttps =
    isStrictProduction() ||
    Boolean(req && (req.secure || req.headers["x-forwarded-proto"] === "https"));

  if (isHttps) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: mode === "popup" ? "none" : "lax",
      path: LINK_COOKIE_PATH,
      maxAge: LINK_TTL_MS,
    };
  }

  return {
    httpOnly: true,
    sameSite: "lax",
    path: LINK_COOKIE_PATH,
    maxAge: LINK_TTL_MS,
  };
}

function clearLinkCookie(res, req, mode = "redirect") {
  const opts = getLinkCookieOptions(req, mode);
  delete opts.maxAge;
  res.clearCookie(LINK_COOKIE_NAME, opts);
  if (opts.secure) {
    res.clearCookie(LINK_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: mode === "popup" ? "lax" : "none",
      path: LINK_COOKIE_PATH,
    });
  }
}

function buildGoogleAuthorizationUrl({
  clientId,
  callbackUrl,
  state,
  codeChallenge,
}) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
}

async function fetchJsonWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GOOGLE_HTTP_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    const text = await response.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: response.ok, status: response.status, data: json };
  } finally {
    clearTimeout(timer);
  }
}

function decodeJwtPayloadUnsafe(idToken) {
  if (typeof idToken !== "string") return null;
  const segments = idToken.split(".");
  if (segments.length !== 3) return null;
  try {
    const buf = base64UrlDecode(segments[1]);
    if (!buf) return null;
    const payload = JSON.parse(buf.toString("utf8"));
    return payload && typeof payload === "object" ? payload : null;
  } catch {
    return null;
  }
}

async function exchangeCodeForGoogleProfile({
  code,
  codeVerifier,
  clientId,
  clientSecret,
  callbackUrl,
}) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: callbackUrl,
    code_verifier: codeVerifier,
  });

  const tokenRes = await fetchJsonWithTimeout(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!tokenRes.ok || !tokenRes.data || typeof tokenRes.data.access_token !== "string") {
    const err = new Error("Google token exchange failed.");
    err.code = "GOOGLE_TOKEN_FAILED";
    throw err;
  }

  const accessToken = tokenRes.data.access_token;
  const idToken =
    typeof tokenRes.data.id_token === "string" ? tokenRes.data.id_token : "";

  // Cross-check ID token claims received directly from Google's TLS token endpoint
  let idClaims = null;
  if (idToken) {
    idClaims = decodeJwtPayloadUnsafe(idToken);
    if (!idClaims) {
      const err = new Error("Invalid Google ID token.");
      err.code = "GOOGLE_INVALID_TOKEN";
      throw err;
    }
    if (!GOOGLE_ISSUERS.has(idClaims.iss)) {
      const err = new Error("Invalid Google token issuer.");
      err.code = "GOOGLE_INVALID_TOKEN";
      throw err;
    }
    if (idClaims.aud !== clientId) {
      const err = new Error("Google token audience mismatch.");
      err.code = "GOOGLE_INVALID_TOKEN";
      throw err;
    }
    if (
      typeof idClaims.exp === "number" &&
      idClaims.exp * 1000 < Date.now() - 30000
    ) {
      const err = new Error("Google ID token expired.");
      err.code = "GOOGLE_INVALID_TOKEN";
      throw err;
    }
  }

  const userInfoRes = await fetchJsonWithTimeout(GOOGLE_USERINFO_ENDPOINT, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!userInfoRes.ok || !userInfoRes.data || typeof userInfoRes.data !== "object") {
    const err = new Error("Unable to retrieve Google profile information.");
    err.code = "GOOGLE_USERINFO_FAILED";
    throw err;
  }

  const info = userInfoRes.data;
  const googleId = typeof info.sub === "string" ? info.sub.trim() : "";
  const email =
    typeof info.email === "string" ? info.email.trim().toLowerCase() : "";
  const emailVerified = info.email_verified === true;
  const fullName =
    typeof info.name === "string" && info.name.trim()
      ? info.name.trim().slice(0, 100)
      : email
        ? email.split("@")[0].slice(0, 100)
        : "Reader";
  const picture = sanitizeMediaUrl(
    typeof info.picture === "string" ? info.picture : "",
    "/images/default.png"
  );

  if (!googleId || !email) {
    const err = new Error("Google did not provide a valid account identity.");
    err.code = "GOOGLE_PROFILE_INCOMPLETE";
    throw err;
  }

  if (idClaims && idClaims.sub && String(idClaims.sub) !== googleId) {
    const err = new Error("Google account identity mismatch.");
    err.code = "GOOGLE_INVALID_TOKEN";
    throw err;
  }

  if (!emailVerified || (idClaims && idClaims.email_verified === false)) {
    const err = new Error("Google email address is not verified.");
    err.code = "GOOGLE_EMAIL_UNVERIFIED";
    throw err;
  }

  return {
    googleId,
    email,
    emailVerified: true,
    fullName,
    profileImageURL: picture,
  };
}

function renderGooglePopupCallbackHtml({
  success,
  next = "/explore",
  errorCode = "",
  errorMessage = "",
  canLink = false,
}) {
  const safeNext = sanitizeRelativeNextUrl(next, "/explore");
  const fallbackParams = new URLSearchParams({ error: errorCode || "google_failed" });
  if (canLink) {
    fallbackParams.set("link", "google");
  }
  if (safeNext && safeNext !== "/explore") {
    fallbackParams.set("next", safeNext);
  }
  const fallbackHref = success
    ? safeNext
    : `/user/signin?${fallbackParams.toString()}`;
  const payload = success
    ? { type: "OAUTH_AUTH_SUCCESS", next: safeNext }
    : {
        type: "OAUTH_AUTH_ERROR",
        error: errorCode || "google_failed",
        message: errorMessage || "Unable to sign in with Google.",
        ...(canLink ? { canLink: true, next: safeNext } : {}),
      };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const safeFallbackJson = JSON.stringify(fallbackHref).replace(/</g, "\\u003c");
  const statusText = success
    ? "Signed in with Google. Closing this window…"
    : canLink
      ? "An account already exists for this email. Returning to sign in…"
      : "Google sign-in could not be completed. You may close this window.";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Google Sign-In — Everyday Philosophy</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#192b21;background:#faf6ed;text-align:center;">
    <p>${statusText}</p>
    <script>
      (function () {
        var payload = ${safeJson};
        var fallback = ${safeFallbackJson};
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(payload, window.location.origin);
            window.close();
            return;
          } catch (e) {}
        }
        window.location.replace(fallback);
      })();
    </script>
  </body>
</html>`;
}

module.exports = {
  STATE_COOKIE_NAME,
  LINK_COOKIE_NAME,
  getGoogleOAuthConfig,
  createSignedOAuthState,
  verifySignedOAuthState,
  decodeSignedStateMetadata,
  getStateCookieOptions,
  clearStateCookie,
  createSignedLinkToken,
  verifySignedLinkToken,
  getLinkCookieOptions,
  clearLinkCookie,
  buildGoogleAuthorizationUrl,
  exchangeCodeForGoogleProfile,
  renderGooglePopupCallbackHtml,
};
