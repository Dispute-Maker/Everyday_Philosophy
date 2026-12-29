const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const User = require("../models/user");
const Blog = require("../models/blog");
const Comment = require("../models/comment");
const Vote = require("../models/vote");
const Report = require("../models/report");
const {
  requireAuthentication,
  requireAdmin,
} = require("../middleware/authentication");
const {
  createTokenForUser,
  validateToken,
  setAuthCookie,
  clearAuthCookies,
} = require("../services/authentication");
const {
  CANONICAL_THEMES,
  escapeRegExp,
  normalizeSearchQuery,
  slugifyTopic,
  resolveCanonicalTheme,
  getCanonicalSlugsMatchingTarget,
  normalizeTags,
  storyMatchesTopicSlug,
  slugToLooseMatchRegex,
  resolveAuthorDisplayName,
  decorateStory,
  decorateStories,
  sortByNewest,
  sortByPopularity,
  sortTopStories,
  sortRecommendedStories,
  extractAuthorDirectory,
  findRelatedStories,
  isSameOriginMutation,
  sanitizeMediaUrl,
  sanitizeRelativeNextUrl,
} = require("../services/storyHelpers");
const {
  createImageUploadMiddleware,
  cleanupUploadedFile,
  cleanupUploadedUrl,
  persistUploadedImage,
} = require("../services/uploadSecurity");
const { createRateLimiter } = require("../services/rateLimiter");
const {
  isDatabaseConnected,
  isDatabaseUnavailableError,
  isProductionEnv,
} = require("../services/database");
const { logDiagnosticEvent } = require("../services/observability");
const {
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
} = require("../services/googleOAuth");
const {
  getEmailConfig,
  resolvePublicAppUrl,
  sendPasswordResetEmail,
} = require("../services/email");

const handleCoverImageUpload = createImageUploadMiddleware(
  "coverImage",
  "Cover image"
);
const handleProfileImageUpload = createImageUploadMiddleware(
  "profileImage",
  "Profile image"
);

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 35,
  message:
    "Too many authentication attempts. Please wait a few minutes and try again.",
});

const writeRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 80,
  message:
    "Too many submissions in a short period. Please wait a few minutes and try again.",
});

const PUBLISHED_FILTER = { status: { $ne: "draft" } };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_BIO_LENGTH = 240;
const MAX_PEN_NAME_LENGTH = 80;
const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 50000;
const MAX_COMMENT_LENGTH = 2000;
const MAX_ALT_LENGTH = 240;
const AUTHOR_POPULATE_FIELDS =
  "fullName penName preferredAuthorIdentity bio profileImageURL isEditorialAccount";
const COMMENT_AUTHOR_POPULATE_FIELDS =
  "fullName penName preferredAuthorIdentity profileImageURL isEditorialAccount";

function isValidResourceId(id) {
  return typeof id === "string" && mongoose.isValidObjectId(id.trim());
}

function toListSummary(story) {
  if (!story) return story;
  const copy = { ...story };
  delete copy.body;
  return copy;
}

function isOwner(blog, user) {
  if (!blog || !user || !blog.createdBy) return false;
  const authorId =
    typeof blog.createdBy === "object" && blog.createdBy._id
      ? blog.createdBy._id
      : blog.createdBy;
  return Boolean(authorId && String(authorId) === String(user._id));
}

function serializePrivateUser(user) {
  if (!user) return null;
  const plain = typeof user.toObject === "function" ? user.toObject() : { ...user };
  return {
    _id: String(plain._id),
    fullName: plain.fullName,
    penName: typeof plain.penName === "string" ? plain.penName : "",
    preferredAuthorIdentity:
      plain.preferredAuthorIdentity === "pen" ? "pen" : "real",
    email: plain.email,
    bio: typeof plain.bio === "string" ? plain.bio : "",
    profileImageURL: sanitizeMediaUrl(
      plain.profileImageURL,
      "/images/default.png"
    ),
    role: plain.role || "USER",
    authProvider: plain.authProvider === "google" ? "google" : "local",
    createdAt: plain.createdAt || null,
  };
}

function serializeComment(comment) {
  if (!comment) return null;
  const plain =
    typeof comment.toObject === "function" ? comment.toObject() : { ...comment };
  const author = plain.createdBy;
  const penName =
    author && typeof author.penName === "string" ? author.penName.trim() : "";
  return {
    _id: String(plain._id),
    content: plain.content,
    blogId: String(plain.blogId),
    parentCommentId: plain.parentCommentId ? String(plain.parentCommentId) : null,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt,
    createdBy:
      author && typeof author === "object" && author._id
        ? {
            _id: String(author._id),
            fullName: author.fullName || penName || "Former Writer",
            penName,
            preferredAuthorIdentity:
              author.preferredAuthorIdentity === "pen" ? "pen" : "real",
            displayAuthorName: resolveAuthorDisplayName(author),
            profileImageURL: sanitizeMediaUrl(
              author.profileImageURL,
              "/images/default.png"
            ),
            isEditorialAccount: Boolean(author.isEditorialAccount),
          }
        : {
            _id: null,
            fullName: "Former Writer",
            penName: "",
            preferredAuthorIdentity: "real",
            displayAuthorName: "Former Writer",
            profileImageURL: "/images/default.png",
            isEditorialAccount: false,
          },
  };
}

function buildCommentThreads(flatComments) {
  const serialized = flatComments.map(serializeComment).filter(Boolean);
  const topLevel = [];
  const repliesByParent = new Map();

  for (const item of serialized) {
    if (!item.parentCommentId) {
      topLevel.push({ ...item, replies: [] });
    } else {
      const list = repliesByParent.get(item.parentCommentId) || [];
      list.push(item);
      repliesByParent.set(item.parentCommentId, list);
    }
  }

  for (const parent of topLevel) {
    parent.replies = repliesByParent.get(parent._id) || [];
  }

  return topLevel;
}

async function enrichStories(blogs, currentUserId) {
  if (!Array.isArray(blogs) || blogs.length === 0) return [];
  const blogIds = blogs.map((b) => String(b._id));
  const [bookmarkIds, voteSummaryMap, commentCountMap] = await Promise.all([
    currentUserId ? User.getBookmarkIds(currentUserId) : Promise.resolve([]),
    Vote.getSummaryMapForBlogs(blogIds, currentUserId),
    Comment.countMapForBlogs(blogIds),
  ]);
  return decorateStories(
    blogs,
    currentUserId,
    bookmarkIds,
    voteSummaryMap,
    commentCountMap
  );
}

// Enforce same-origin checks on all mutating API endpoints
router.use((req, res, next) => {
  if (
    req.method === "POST" ||
    req.method === "PUT" ||
    req.method === "PATCH" ||
    req.method === "DELETE"
  ) {
    if (!isSameOriginMutation(req)) {
      return res.status(403).json({ error: "Cross-origin request blocked." });
    }
  }
  return next();
});

// ==================== HEALTH & AUTHENTICATION ====================

router.get("/health", (req, res) => {
  const connected = isDatabaseConnected();
  if (isProductionEnv() && !connected) {
    return res.status(503).json({
      ok: false,
      status: "unavailable",
      database: "disconnected",
      error: "Database service is temporarily unavailable.",
    });
  }
  return res.json({
    ok: true,
    status: "ok",
    database: connected ? "connected" : "fallback",
  });
});

router.get("/auth/me", (req, res) => {
  return res.json({
    user: req.user ? serializePrivateUser(req.user) : null,
  });
});

router.post("/auth/signup", authRateLimiter, async (req, res, next) => {
  try {
    if (req.rateLimitExceeded) {
      return res.status(429).json({ error: req.rateLimitExceeded.message });
    }

    const fullName =
      typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const password =
      typeof req.body.password === "string" ? req.body.password : "";

    if (!fullName || !email || !password) {
      return res.status(400).json({
        error: "Please fill in your display name, email address, and password.",
      });
    }
    if (fullName.length > 100) {
      return res.status(400).json({
        error: "Name must be 100 characters or fewer.",
      });
    }
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({
        error: "Please enter a valid email address.",
      });
    }
    if (
      password.length < MIN_PASSWORD_LENGTH ||
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      });
    }

    const createdUser = await User.create({
      fullName,
      penName: "",
      preferredAuthorIdentity: "real",
      email,
      password,
    });

    const token = createTokenForUser(createdUser);
    setAuthCookie(res, req, token);

    return res.status(201).json({
      user: serializePrivateUser(createdUser),
    });
  } catch (err) {
    if (err && (err.code === "DUPLICATE_EMAIL" || err.code === 11000)) {
      return res.status(409).json({
        error: "An account with this email address already exists.",
      });
    }
    return next(err);
  }
});

router.post("/auth/signin", authRateLimiter, async (req, res, next) => {
  if (req.rateLimitExceeded) {
    return res.status(429).json({ error: req.rateLimitExceeded.message });
  }

  const rawEmail =
    typeof req.body.email === "string" ? req.body.email.trim() : "";
  const email = rawEmail.toLowerCase();
  const password =
    typeof req.body.password === "string" ? req.body.password : "";

  try {
    const token = await User.matchPasswordAndGenerateToken(rawEmail, password);
    const payload = validateToken(token);
    const dbUser = await User.findById(payload._id);
    if (!dbUser) {
      logDiagnosticEvent("warn", "signin_rejected", req, {
        status: 401,
        authResult: "user_missing",
        stage: "signin",
      });
      return res.status(401).json({ error: "Incorrect email or password." });
    }
    setAuthCookie(res, req, token);
    return res.json({
      user: serializePrivateUser(dbUser),
    });
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return next(err);
    }
    logDiagnosticEvent("warn", "signin_rejected", req, {
      status: 401,
      authResult: "invalid_credentials",
      stage: "signin",
    });
    return res.status(401).json({
      error: "Incorrect email or password.",
    });
  }
});

router.post("/auth/logout", (req, res) => {
  clearAuthCookies(res, req);
  return res.json({ ok: true });
});

function buildSignInErrorRedirect(errorCode, nextPath, extraParams = {}) {
  const params = new URLSearchParams({ error: errorCode });
  for (const [k, v] of Object.entries(extraParams)) {
    if (typeof v === "string" && v) {
      params.set(k, v);
    }
  }
  const safeNext = sanitizeRelativeNextUrl(nextPath, "/explore");
  if (safeNext && safeNext !== "/explore") {
    params.set("next", safeNext);
  }
  return `/user/signin?${params.toString()}`;
}

function sendGoogleCallbackError(
  res,
  { mode, next, errorCode, errorMessage, status = 400, canLink = false }
) {
  if (mode === "popup") {
    return res
      .status(status)
      .type("html")
      .send(
        renderGooglePopupCallbackHtml({
          success: false,
          next,
          errorCode,
          errorMessage,
          canLink,
        })
      );
  }
  return res.redirect(
    buildSignInErrorRedirect(
      errorCode,
      next,
      canLink ? { link: "google" } : {}
    )
  );
}

router.get("/auth/google", authRateLimiter, (req, res) => {
  if (req.rateLimitExceeded) {
    if (req.query.format === "json") {
      return res.status(429).json({ error: req.rateLimitExceeded.message });
    }
    return res.redirect(
      buildSignInErrorRedirect("google_failed", req.query.next)
    );
  }

  const wantsJson = req.query.format === "json";
  const mode = req.query.mode === "popup" ? "popup" : "redirect";
  const safeNext = sanitizeRelativeNextUrl(req.query.next, "/explore");
  const config = getGoogleOAuthConfig();

  if (!config.configured) {
    logDiagnosticEvent("warn", "google_oauth_unconfigured", req, {
      status: wantsJson ? 503 : 302,
      stage: "google_oauth_start",
    });
    if (wantsJson) {
      return res.status(503).json({
        error: "Google sign-in is not configured yet. Please use email and password.",
      });
    }
    return res.redirect(
      buildSignInErrorRedirect("google_not_configured", safeNext)
    );
  }

  const { state, codeChallenge, cookieValue } = createSignedOAuthState({
    nextPath: safeNext,
    mode,
  });

  res.cookie(STATE_COOKIE_NAME, cookieValue, getStateCookieOptions(req, mode));

  const authorizationUrl = buildGoogleAuthorizationUrl({
    clientId: config.clientId,
    callbackUrl: config.callbackUrl,
    state,
    codeChallenge,
  });

  if (wantsJson) {
    return res.json({ url: authorizationUrl });
  }
  return res.redirect(authorizationUrl);
});

router.get(
  ["/auth/google/callback", "/auth/google/callback/"],
  authRateLimiter,
  async (req, res) => {
    const rawStateCookie = req.cookies ? req.cookies[STATE_COOKIE_NAME] : "";
    const meta = decodeSignedStateMetadata(rawStateCookie);
    clearStateCookie(res, req, meta.mode);

    if (req.rateLimitExceeded) {
      return sendGoogleCallbackError(res, {
        mode: meta.mode,
        next: meta.next,
        errorCode: "google_failed",
        errorMessage: req.rateLimitExceeded.message,
        status: 429,
      });
    }

    const oauthError =
      typeof req.query.error === "string" ? req.query.error.trim() : "";
    if (oauthError) {
      const code =
        oauthError === "access_denied" ? "google_cancelled" : "google_failed";
      const message =
        code === "google_cancelled"
          ? "Google sign-in was cancelled."
          : "Unable to complete Google sign-in.";
      logDiagnosticEvent("warn", "google_oauth_error_param", req, {
        status: 302,
        stage: "google_oauth_callback",
        authResult: code,
      });
      return sendGoogleCallbackError(res, {
        mode: meta.mode,
        next: meta.next,
        errorCode: code,
        errorMessage: message,
        status: 400,
      });
    }

    const code = typeof req.query.code === "string" ? req.query.code.trim() : "";
    const state = typeof req.query.state === "string" ? req.query.state.trim() : "";

    const verifiedState = verifySignedOAuthState(rawStateCookie, state);
    if (!code || !verifiedState) {
      logDiagnosticEvent("warn", "google_oauth_state_invalid", req, {
        status: 400,
        stage: "google_oauth_callback",
        authResult: "state_mismatch",
      });
      return sendGoogleCallbackError(res, {
        mode: meta.mode,
        next: meta.next,
        errorCode: "google_state_invalid",
        errorMessage: "Your Google sign-in session expired. Please try again.",
        status: 400,
      });
    }

    const config = getGoogleOAuthConfig();
    if (!config.configured) {
      return sendGoogleCallbackError(res, {
        mode: verifiedState.mode,
        next: verifiedState.next,
        errorCode: "google_not_configured",
        errorMessage: "Google sign-in is not configured yet.",
        status: 500,
      });
    }

    try {
      const profile = await exchangeCodeForGoogleProfile({
        code,
        codeVerifier: verifiedState.codeVerifier,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
        callbackUrl: config.callbackUrl,
      });

      const result = await User.findOrCreateGoogleUser(profile);
      if (!result.ok) {
        let errorCode = "google_failed";
        let errorMessage = "Unable to complete Google sign-in.";
        if (result.code === "EMAIL_EXISTS_LOCAL") {
          const { cookieValue } = createSignedLinkToken({
            googleId: profile.googleId,
            email: profile.email,
            profileImageURL: profile.profileImageURL,
            nextPath: verifiedState.next,
          });
          res.cookie(
            LINK_COOKIE_NAME,
            cookieValue,
            getLinkCookieOptions(req, verifiedState.mode)
          );
          logDiagnosticEvent("warn", "google_oauth_link_required", req, {
            status: 409,
            stage: "google_oauth_account",
            authResult: "google_account_exists",
          });
          return sendGoogleCallbackError(res, {
            mode: verifiedState.mode,
            next: verifiedState.next,
            errorCode: "google_account_exists",
            errorMessage:
              "An account with this email already exists. Sign in with your password to link Google.",
            status: 409,
            canLink: true,
          });
        } else if (result.code === "GOOGLE_ACCOUNT_MISMATCH") {
          errorCode = "google_account_mismatch";
          errorMessage =
            "This email is already linked to a different Google account.";
        } else if (result.code === "GOOGLE_EMAIL_UNVERIFIED") {
          errorCode = "google_unverified_email";
          errorMessage =
            "Your Google email address must be verified before signing in.";
        }
        logDiagnosticEvent("warn", "google_oauth_rejected", req, {
          status: 409,
          stage: "google_oauth_account",
          authResult: errorCode,
        });
        return sendGoogleCallbackError(res, {
          mode: verifiedState.mode,
          next: verifiedState.next,
          errorCode,
          errorMessage,
          status: 409,
        });
      }

      const token = createTokenForUser(result.user);
      setAuthCookie(res, req, token);

      if (verifiedState.mode === "popup") {
        return res
          .status(200)
          .type("html")
          .send(
            renderGooglePopupCallbackHtml({
              success: true,
              next: verifiedState.next,
            })
          );
      }

      return res.redirect(verifiedState.next);
    } catch (err) {
      if (isDatabaseUnavailableError(err)) {
        logDiagnosticEvent("warn", "google_oauth_db_unavailable", req, {
          status: 500,
          stage: "google_oauth_callback",
          authResult: "db_unavailable",
        });
        return sendGoogleCallbackError(res, {
          mode: verifiedState.mode,
          next: verifiedState.next,
          errorCode: "google_failed",
          errorMessage:
            "The database is temporarily unavailable. Please try again shortly.",
          status: 500,
        });
      }

      const errCode =
        err && err.code === "GOOGLE_EMAIL_UNVERIFIED"
          ? "google_unverified_email"
          : "google_failed";
      const errMsg =
        errCode === "google_unverified_email"
          ? "Your Google email address must be verified before signing in."
          : "Unable to complete Google sign-in right now. Please try again.";

      logDiagnosticEvent("error", "google_oauth_callback_failed", req, {
        status: 500,
        stage: "google_oauth_callback",
        errorCategory: err && (err.code || err.name) ? err.code || err.name : "Error",
      });
      return sendGoogleCallbackError(res, {
        mode: verifiedState.mode,
        next: verifiedState.next,
        errorCode: errCode,
        errorMessage: errMsg,
        status: 500,
      });
    }
  }
);

router.get("/auth/google/link/status", (req, res) => {
  const rawCookie = req.cookies ? req.cookies[LINK_COOKIE_NAME] : "";
  if (!rawCookie) {
    return res.json({ pending: false, expired: false });
  }
  const verified = verifySignedLinkToken(rawCookie);
  if (!verified) {
    clearLinkCookie(res, req);
    return res.json({ pending: false, expired: true });
  }
  return res.json({
    pending: true,
    email: verified.email,
    next: verified.next,
    expiresAt: verified.expiresAt,
  });
});

router.post("/auth/google/link/cancel", (req, res) => {
  clearLinkCookie(res, req);
  return res.json({ ok: true });
});

router.post("/auth/google/link", authRateLimiter, async (req, res, next) => {
  if (req.rateLimitExceeded) {
    return res.status(429).json({ error: req.rateLimitExceeded.message });
  }

  const rawCookie = req.cookies ? req.cookies[LINK_COOKIE_NAME] : "";
  const pending = verifySignedLinkToken(rawCookie);
  if (!pending) {
    clearLinkCookie(res, req);
    logDiagnosticEvent("warn", "google_link_state_expired", req, {
      status: 400,
      stage: "google_link",
      authResult: "link_state_expired",
    });
    return res.status(400).json({
      error:
        "Your Google account-linking session has expired. Please try Continue with Google again.",
      code: "LINK_STATE_EXPIRED",
    });
  }

  const password =
    typeof req.body.password === "string" ? req.body.password : "";
  if (!password) {
    return res.status(400).json({
      error: "Please enter the password for your existing account.",
    });
  }

  // Never trust client-supplied googleId or redirect linking to a different email.
  const suppliedEmail =
    typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  if (suppliedEmail && suppliedEmail !== pending.email) {
    return res.status(400).json({
      error:
        "Please sign in with the email address matching your Google account to link them.",
    });
  }

  try {
    const token = await User.matchPasswordAndGenerateToken(
      pending.email,
      password
    );
    const payload = validateToken(token);

    const linkResult = await User.linkGoogleToLocalUser({
      userId: payload._id,
      googleId: pending.googleId,
      email: pending.email,
      profileImageURL: pending.profileImageURL,
    });

    if (!linkResult.ok) {
      clearLinkCookie(res, req);
      let status = 409;
      let message = "Unable to link this Google account. Please try again.";
      if (linkResult.code === "GOOGLE_ACCOUNT_MISMATCH") {
        message =
          "This email is already linked to a different Google account.";
      } else if (linkResult.code === "DUPLICATE_GOOGLE_ID") {
        message =
          "This Google account is already linked to another user account.";
      } else if (linkResult.code === "ACCOUNT_NOT_FOUND") {
        status = 404;
        message = "We could not find an eligible account to link.";
      }
      logDiagnosticEvent("warn", "google_link_rejected", req, {
        status,
        stage: "google_link",
        authResult: linkResult.code,
      });
      return res.status(status).json({ error: message, code: linkResult.code });
    }

    clearLinkCookie(res, req);
    const freshToken = createTokenForUser(linkResult.user);
    setAuthCookie(res, req, freshToken);

    return res.json({
      ok: true,
      linked: true,
      next: pending.next,
      user: serializePrivateUser(linkResult.user),
    });
  } catch (err) {
    if (isDatabaseUnavailableError(err)) {
      return next(err);
    }
    logDiagnosticEvent("warn", "google_link_bad_password", req, {
      status: 401,
      stage: "google_link",
      authResult: "invalid_credentials",
    });
    // Keep the linking cookie intact so the user can retry their password.
    return res.status(401).json({
      error: "Incorrect password. Please try again.",
    });
  }
});

const passwordResetRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 12,
  message:
    "Too many password reset requests. Please wait a few minutes and try again.",
});

router.post("/auth/forgot-password", passwordResetRateLimiter, async (req, res, next) => {
  try {
    if (req.rateLimitExceeded) {
      return res.status(429).json({ error: req.rateLimitExceeded.message });
    }

    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({
        error: "Please enter a valid email address.",
      });
    }

    const emailConfig = getEmailConfig();
    if (!emailConfig.configured) {
      logDiagnosticEvent("warn", "password_reset_email_unconfigured", req, {
        status: 503,
        stage: "forgot_password",
      });
      return res.status(503).json({
        error:
          "Password reset emails are not available right now because email delivery is not configured on this server.",
        code: "EMAIL_NOT_CONFIGURED",
      });
    }

    const genericMessage =
      "If an account with that email uses a password, we have sent a password reset link. Please check your inbox.";

    const rawLinkCookie = req.cookies ? req.cookies[LINK_COOKIE_NAME] : "";
    const pendingLink = verifySignedLinkToken(rawLinkCookie);
    const wantsLinkParam =
      req.body.link === "google" || Boolean(pendingLink);
    const safeNext = sanitizeRelativeNextUrl(
      req.body.next || (pendingLink ? pendingLink.next : "/explore"),
      "/explore"
    );

    const issued = await User.issuePasswordResetToken(email);
    if (!issued.ok) {
      return res.json({
        ok: true,
        message: genericMessage,
      });
    }

    const baseUrl = resolvePublicAppUrl(req);
    const resetParams = new URLSearchParams({ token: issued.rawToken });
    if (wantsLinkParam) {
      resetParams.set("link", "google");
    }
    if (safeNext && safeNext !== "/explore") {
      resetParams.set("next", safeNext);
    }
    const resetUrl = `${baseUrl}/user/reset-password?${resetParams.toString()}`;

    const sent = await sendPasswordResetEmail({
      to: issued.user.email,
      fullName: issued.user.fullName,
      resetUrl,
      expiresMinutes: issued.expiresMinutes,
    });

    if (!sent.ok) {
      await User.clearPasswordResetToken(issued.user._id);
      logDiagnosticEvent("error", "password_reset_email_failed", req, {
        status: 502,
        stage: "forgot_password",
        errorCategory: sent.code || "EMAIL_DELIVERY_FAILED",
      });
      return res.status(502).json({
        error:
          sent.error ||
          "Unable to send the reset email right now. Please try again later.",
        code: sent.code || "EMAIL_DELIVERY_FAILED",
      });
    }

    return res.json({
      ok: true,
      message: genericMessage,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/auth/reset-password/validate", async (req, res, next) => {
  try {
    const token =
      typeof req.query.token === "string" ? req.query.token.trim() : "";
    const result = await User.findUserByValidResetToken(token);
    if (!result.ok) {
      return res.status(400).json({
        valid: false,
        error: "This password reset link is invalid or has expired.",
        code: "INVALID_OR_EXPIRED_TOKEN",
      });
    }

    const rawLinkCookie = req.cookies ? req.cookies[LINK_COOKIE_NAME] : "";
    const pendingLink = verifySignedLinkToken(rawLinkCookie);
    const canResumeGoogleLink = Boolean(
      pendingLink &&
        String(pendingLink.email).toLowerCase() ===
          String(result.user.email).toLowerCase()
    );

    return res.json({
      valid: true,
      email: result.user.email,
      canResumeGoogleLink,
      next: canResumeGoogleLink ? pendingLink.next : "/explore",
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/auth/reset-password", passwordResetRateLimiter, async (req, res, next) => {
  try {
    if (req.rateLimitExceeded) {
      return res.status(429).json({ error: req.rateLimitExceeded.message });
    }

    const token =
      typeof req.body.token === "string" ? req.body.token.trim() : "";
    const newPassword =
      typeof req.body.newPassword === "string" ? req.body.newPassword : "";
    const resumeGoogleLink = req.body.resumeGoogleLink === true;

    if (!token) {
      return res.status(400).json({
        error: "This password reset link is invalid or has expired.",
        code: "INVALID_OR_EXPIRED_TOKEN",
      });
    }
    if (
      newPassword.length < MIN_PASSWORD_LENGTH ||
      newPassword.length > MAX_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      });
    }

    const resetResult = await User.resetPasswordWithToken(token, newPassword);
    if (!resetResult.ok) {
      return res.status(400).json({
        error: "This password reset link is invalid or has expired.",
        code: "INVALID_OR_EXPIRED_TOKEN",
      });
    }

    // If the user explicitly asked to resume Google account linking and still holds
    // a valid server-signed linking cookie matching this verified email, complete linking now.
    const rawLinkCookie = req.cookies ? req.cookies[LINK_COOKIE_NAME] : "";
    const pendingLink = verifySignedLinkToken(rawLinkCookie);
    const linkMatchesUser = Boolean(
      pendingLink &&
        String(pendingLink.email).toLowerCase() ===
          String(resetResult.user.email).toLowerCase()
    );

    if (resumeGoogleLink && linkMatchesUser) {
      const linkResult = await User.linkGoogleToLocalUser({
        userId: resetResult.user._id,
        googleId: pendingLink.googleId,
        email: pendingLink.email,
        profileImageURL: pendingLink.profileImageURL,
      });

      clearLinkCookie(res, req);

      if (!linkResult.ok) {
        return res.status(409).json({
          ok: true,
          passwordReset: true,
          linked: false,
          code: linkResult.code,
          error:
            linkResult.code === "DUPLICATE_GOOGLE_ID"
              ? "Your password was reset, but this Google account is already linked to another user."
              : linkResult.code === "GOOGLE_ACCOUNT_MISMATCH"
                ? "Your password was reset, but this email is already linked to a different Google account."
                : "Your password was reset, but we could not complete Google linking. Please sign in with your new password.",
        });
      }

      const freshToken = createTokenForUser(linkResult.user);
      setAuthCookie(res, req, freshToken);
      return res.json({
        ok: true,
        passwordReset: true,
        linked: true,
        next: pendingLink.next,
        user: serializePrivateUser(linkResult.user),
      });
    }

    return res.json({
      ok: true,
      passwordReset: true,
      linked: false,
      canResumeGoogleLink: linkMatchesUser,
      next: linkMatchesUser ? pendingLink.next : "/explore",
    });
  } catch (err) {
    return next(err);
  }
});

// ==================== DISCOVERY & POSTS ====================

router.get("/posts/themes", async (req, res, next) => {
  try {
    const { themes, totalPosts } = await Blog.countByTopic();
    return res.json({
      themes,
      canonicalThemes: CANONICAL_THEMES,
      totalPosts,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/posts", async (req, res, next) => {
  try {
    const rawSort = typeof req.query.sort === "string" ? req.query.sort : "recommended";
    const sort = ["recommended", "newest", "latest", "popular", "top"].includes(rawSort)
      ? rawSort === "latest"
        ? "newest"
        : rawSort
      : "recommended";
    const rawTopicSlug = slugifyTopic(
      typeof req.query.topic === "string" ? req.query.topic : ""
    );
    const resolvedTopic = rawTopicSlug
      ? resolveCanonicalTheme(rawTopicSlug, { strict: true })
      : null;
    const topicSlug = resolvedTopic ? resolvedTopic.slug : rawTopicSlug;
    const query = normalizeSearchQuery(req.query.q);
    const requestedPage = parseInt(req.query.page, 10);
    const page =
      Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const requestedLimit = parseInt(req.query.limit, 10);
    const limit =
      Number.isFinite(requestedLimit) && requestedLimit > 0
        ? Math.min(36, requestedLimit)
        : 12;

    const currentUserId = req.user ? req.user._id : null;
    const includeMeta = page === 1;

    // Build DB-side filter directly so MongoDB handles filtering and pagination efficiently
    const filter = { status: { $ne: "draft" } };
    const andClauses = [];

    if (topicSlug) {
      const matchSet = getCanonicalSlugsMatchingTarget(topicSlug);
      if (matchSet) {
        const slugList = Array.from(matchSet.allowedSlugs);
        const topicOrClauses = [{ topicSlug: { $in: slugList } }];
        for (const s of slugList) {
          const looseRegex = slugToLooseMatchRegex(s);
          if (looseRegex) {
            topicOrClauses.push({ topic: looseRegex });
          }
        }
        andClauses.push({ $or: topicOrClauses });
      }
    }

    let queryRegex = null;
    if (query) {
      queryRegex = new RegExp(escapeRegExp(query), "i");
      const matchedAuthorIds = await User.findIdsByNameRegex(queryRegex);
      const searchOr = [
        { title: queryRegex },
        { excerpt: queryRegex },
        { body: queryRegex },
        { topic: queryRegex },
        { tags: queryRegex },
      ];
      if (matchedAuthorIds.length > 0) {
        searchOr.push({ createdBy: { $in: matchedAuthorIds } });
      }
      andClauses.push({ $or: searchOr });
    }

    if (andClauses.length > 0) {
      filter.$and = andClauses;
    }

    const LIST_META_FIELDS = "_id createdAt topicSlug topic isEditorial createdBy";
    const LIST_DOC_FIELDS =
      "title body topic topicSlug tags slug excerpt coverImageURL coverImageAlt authorIdentity isEditorial status createdBy createdAt updatedAt";

    let totalCount = 0;
    let totalPages = 1;
    let safePage = page;
    let pagedPosts = [];
    let featuredPosts = [];
    let topicDirectory = [];
    let popularThemes = [];
    let featuredAuthors = [];

    const dbSupportsTopicClause = isDatabaseConnected();

    if (sort === "newest" && (dbSupportsTopicClause || (!topicSlug && !query))) {
      const offset = (page - 1) * limit;
      const [countResult, pageDocs, topicAgg] = await Promise.all([
        Blog.countDocuments(filter),
        Blog.find(filter, LIST_DOC_FIELDS)
          .sort({ createdAt: -1 })
          .skip(offset)
          .limit(limit)
          .populate("createdBy", AUTHOR_POPULATE_FIELDS)
          .lean(),
        includeMeta ? Blog.countByTopic() : Promise.resolve(null),
      ]);

      totalCount = countResult;
      totalPages = Math.max(1, Math.ceil(totalCount / limit));
      safePage = Math.min(page, totalPages);

      const finalDocs =
        safePage !== page
          ? await Blog.find(filter, LIST_DOC_FIELDS)
              .sort({ createdAt: -1 })
              .skip((safePage - 1) * limit)
              .limit(limit)
              .populate("createdBy", AUTHOR_POPULATE_FIELDS)
              .lean()
          : pageDocs;

      const enrichedPage = await enrichStories(finalDocs, currentUserId);
      pagedPosts = enrichedPage.map(toListSummary);

      if (includeMeta) {
        topicDirectory = topicAgg ? topicAgg.themes : [];
        popularThemes = [...topicDirectory].sort((a, b) => b.count - a.count);
        featuredPosts = pagedPosts.slice(0, 3);
        featuredAuthors = extractAuthorDirectory(enrichedPage, 6);
      }
    } else {
      // Lightweight metadata-only ranking (no full body text, no author population until sliced)
      const [rawMetaDocs, topicAgg] = await Promise.all([
        Blog.find(
          dbSupportsTopicClause ? filter : PUBLISHED_FILTER,
          LIST_META_FIELDS
        )
          .sort({ createdAt: -1 })
          .lean(),
        includeMeta ? Blog.countByTopic() : Promise.resolve(null),
      ]);

      let candidateMeta = rawMetaDocs;
      if (!dbSupportsTopicClause) {
        if (topicSlug) {
          candidateMeta = candidateMeta.filter((story) =>
            storyMatchesTopicSlug(story, topicSlug)
          );
        }
        if (queryRegex) {
          const allFull = await Blog.find(PUBLISHED_FILTER, LIST_DOC_FIELDS)
            .sort({ createdAt: -1 })
            .populate("createdBy", AUTHOR_POPULATE_FIELDS)
            .lean();
          const matchedIds = new Set(
            allFull
              .filter((story) => {
                const author = story.createdBy || {};
                const tagHit =
                  Array.isArray(story.tags) &&
                  story.tags.some((t) => queryRegex.test(typeof t === "string" ? t : t && t.label));
                return (
                  queryRegex.test(story.title || "") ||
                  queryRegex.test(story.excerpt || "") ||
                  queryRegex.test(story.body || "") ||
                  queryRegex.test(story.topic || "") ||
                  tagHit ||
                  queryRegex.test(author.fullName || "") ||
                  queryRegex.test(author.penName || "")
                );
              })
              .map((s) => String(s._id))
          );
          candidateMeta = candidateMeta.filter((m) => matchedIds.has(String(m._id)));
        }
      }

      const candidateIds = candidateMeta.map((m) => String(m._id));
      const [voteSummaryMap, commentCountMap] = await Promise.all([
        Vote.getSummaryMapForBlogs(candidateIds, null),
        Comment.countMapForBlogs(candidateIds),
      ]);

      const rankedInput = candidateMeta.map((m) => {
        const idStr = String(m._id);
        const vote = voteSummaryMap.get(idStr) || {
          upvotes: 0,
          downvotes: 0,
          score: 0,
        };
        const canonical = resolveCanonicalTheme(m.topicSlug || m.topic, {
          strict: false,
        });
        return {
          _id: idStr,
          createdAt: m.createdAt,
          topicSlug: canonical.slug,
          isEditorial: Boolean(m.isEditorial),
          upvotes: vote.upvotes,
          downvotes: vote.downvotes,
          score: vote.score,
          commentCount: commentCountMap.get(idStr) || 0,
        };
      });

      let orderedMeta;
      if (sort === "newest") {
        orderedMeta = sortByNewest(rankedInput);
      } else if (sort === "popular") {
        orderedMeta = sortByPopularity(rankedInput);
      } else if (sort === "top") {
        orderedMeta = sortTopStories(rankedInput);
      } else {
        orderedMeta = sortRecommendedStories(rankedInput);
      }

      totalCount = orderedMeta.length;
      totalPages = Math.max(1, Math.ceil(totalCount / limit));
      safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * limit;
      const pageIds = orderedMeta.slice(offset, offset + limit).map((m) => m._id);

      let featuredIds = [];
      if (includeMeta) {
        featuredIds = (
          sort === "recommended"
            ? orderedMeta
            : sortRecommendedStories(rankedInput)
        )
          .slice(0, 3)
          .map((m) => m._id);
      }

      const fetchIds = Array.from(new Set([...pageIds, ...featuredIds]));
      const fetchedDocs = await Blog.findByIdsOrdered(fetchIds, LIST_DOC_FIELDS);
      const enrichedFetched = await enrichStories(fetchedDocs, currentUserId);
      const enrichedById = new Map(enrichedFetched.map((d) => [d._id, d]));

      const enrichedPage = pageIds
        .map((id) => enrichedById.get(id))
        .filter(Boolean);
      pagedPosts = enrichedPage.map(toListSummary);

      if (includeMeta) {
        topicDirectory = topicAgg ? topicAgg.themes : [];
        popularThemes = [...topicDirectory].sort((a, b) => b.count - a.count);
        featuredPosts = featuredIds
          .map((id) => enrichedById.get(id))
          .filter(Boolean)
          .map(toListSummary);
        featuredAuthors = extractAuthorDirectory(enrichedFetched, 6);
      }
    }

    const lastPost = pagedPosts[pagedPosts.length - 1];
    const nextCursor =
      safePage < totalPages && lastPost
        ? `${new Date(lastPost.createdAt || 0).toISOString()}_${lastPost._id}`
        : null;

    return res.json({
      posts: pagedPosts,
      totalCount,
      page: safePage,
      limit,
      totalPages,
      hasPrev: safePage > 1,
      hasNext: safePage < totalPages,
      nextCursor,
      sort,
      activeTopicSlug: topicSlug,
      query,
      topics: topicDirectory,
      popularThemes,
      featuredPosts,
      canonicalThemes: CANONICAL_THEMES,
      featuredAuthors,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/posts/:id", async (req, res, next) => {
  try {
    if (!isValidResourceId(req.params.id)) {
      return res.status(400).json({ error: "Invalid writing ID." });
    }
    const blog = await Blog.findById(req.params.id)
      .populate("createdBy", AUTHOR_POPULATE_FIELDS)
      .lean();
    if (!blog) {
      return res.status(404).json({ error: "Writing not found." });
    }

    const owner = isOwner(blog, req.user);
    if (blog.status === "draft" && !owner) {
      return res.status(404).json({ error: "Writing not found." });
    }

    const currentUserId = req.user ? req.user._id : null;
    const blogId = String(blog._id);
    const RELATED_FIELDS =
      "title body topic topicSlug tags slug excerpt coverImageURL coverImageAlt authorIdentity isEditorial status createdBy createdAt updatedAt";

    const [comments, bookmarkIds, voteSummaryMap, commentCountMap, otherBlogs] =
      await Promise.all([
        Comment.find({ blogId })
          .sort({ createdAt: 1 })
          .populate("createdBy", COMMENT_AUTHOR_POPULATE_FIELDS)
          .lean(),
        currentUserId ? User.getBookmarkIds(currentUserId) : Promise.resolve([]),
        Vote.getSummaryMapForBlogs([blogId], currentUserId),
        Comment.countMapForBlogs([blogId]),
        Blog.find({ _id: { $ne: blog._id }, status: { $ne: "draft" } }, RELATED_FIELDS)
          .sort({ createdAt: -1 })
          .limit(24)
          .populate("createdBy", AUTHOR_POPULATE_FIELDS)
          .lean(),
      ]);

    const decoratedBlog = decorateStory(
      blog,
      currentUserId,
      new Set(bookmarkIds),
      voteSummaryMap,
      commentCountMap
    );

    const enrichedOthers = await enrichStories(otherBlogs, currentUserId);
    const relatedPosts = findRelatedStories(decoratedBlog, enrichedOthers, 3).map(
      toListSummary
    );

    return res.json({
      post: decoratedBlog,
      comments: buildCommentThreads(comments),
      commentCount: comments.length,
      relatedPosts,
      isOwner: owner,
    });
  } catch (err) {
    return next(err);
  }
});

// ==================== WRITING & PUBLISHING ====================

router.post(
  "/posts",
  requireAuthentication,
  writeRateLimiter,
  handleCoverImageUpload,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        cleanupUploadedFile(req.file);
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }
      if (req.uploadError) {
        return res.status(400).json({ error: req.uploadError });
      }

      const rawTitle = typeof req.body.title === "string" ? req.body.title : "";
      const rawBody = typeof req.body.body === "string" ? req.body.body : "";
      const rawTopic =
        typeof req.body.theme === "string" && req.body.theme.trim()
          ? req.body.theme
          : typeof req.body.topic === "string"
            ? req.body.topic
            : "";
      const rawTags = req.body.tags;
      const rawCoverAlt =
        typeof req.body.coverImageAlt === "string"
          ? req.body.coverImageAlt.replace(/\s+/g, " ").trim().slice(0, MAX_ALT_LENGTH)
          : "";
      const rawStatus =
        req.body.status === "draft" || req.body.intent === "draft"
          ? "draft"
          : "published";

      const title = rawTitle.trim();
      const body = rawBody.trim();
      const tags = normalizeTags(rawTags);

      if (!title) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error:
            rawStatus === "draft"
              ? "Give your draft a title before saving."
              : "Please enter a title before publishing.",
        });
      }

      if (rawStatus === "published" && !body) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error:
            "Write a few thoughts in the body before publishing, or save this as a draft.",
        });
      }

      if (title.length > MAX_TITLE_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
        });
      }

      if (rawBody.length > MAX_BODY_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: "Writing exceeds the maximum supported length.",
        });
      }

      const canonicalTheme = rawTopic.trim()
        ? resolveCanonicalTheme(rawTopic, { strict: true })
        : null;

      if (rawTopic.trim() && !canonicalTheme) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: "Please select one of the 6 core Everyday Philosophy themes.",
        });
      }

      if (rawStatus === "published" && !canonicalTheme) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: "Please select a theme before publishing.",
        });
      }

      const finalTheme =
        canonicalTheme || resolveCanonicalTheme("reflections", { strict: false });

      let coverImageURL = "";
      let savedCoverUrl = "";
      try {
        if (req.file) {
          coverImageURL =
            (await persistUploadedImage(req.file, req.user._id)) || "";
          savedCoverUrl = coverImageURL;
        }

        const requestedIdentity =
          req.body.authorIdentity === "pen" &&
          typeof req.user.penName === "string" &&
          req.user.penName.trim()
            ? "pen"
            : req.body.authorIdentity === "real"
              ? "real"
              : req.user.preferredAuthorIdentity === "pen" &&
                  typeof req.user.penName === "string" &&
                  req.user.penName.trim()
                ? "pen"
                : "real";

        const created = await Blog.create({
          title,
          body: rawBody,
          topic: finalTheme.label,
          topicSlug: finalTheme.slug,
          tags,
          status: rawStatus,
          authorIdentity: requestedIdentity,
          createdBy: req.user._id,
          coverImageURL,
          coverImageAlt: coverImageURL ? rawCoverAlt : "",
        });

        const populated = await Blog.findById(created._id)
          .populate("createdBy", AUTHOR_POPULATE_FIELDS)
          .lean();
        const [decorated] = await enrichStories([populated], req.user._id);

        return res.status(201).json({ post: decorated });
      } catch (err) {
        cleanupUploadedFile(req.file);
        const rollbackOk = savedCoverUrl
          ? await cleanupUploadedUrl(savedCoverUrl)
          : undefined;
        if (req.file || savedCoverUrl) {
          logDiagnosticEvent("error", "post_create_upload_failed", req, {
            status: 500,
            stage: savedCoverUrl ? "db_create" : "media_persist",
            errorCategory: err && err.name ? err.name : "Error",
            uploadBytes: req.file ? req.file.size : undefined,
            uploadMime:
              req.file && (req.file.detectedMime || req.file.mimetype)
                ? req.file.detectedMime || req.file.mimetype
                : undefined,
            rollbackOk,
          });
        }
        return next(err);
      }
    } catch (err) {
      cleanupUploadedFile(req.file);
      return next(err);
    }
  }
);

async function handleUpdatePost(req, res, next) {
  try {
    if (req.rateLimitExceeded) {
      cleanupUploadedFile(req.file);
      return res.status(429).json({ error: req.rateLimitExceeded.message });
    }
    if (req.uploadError) {
      logDiagnosticEvent("warn", "post_upload_validation_failed", req, {
        status: 400,
        stage: "upload_validation",
        errorCategory: "INVALID_UPLOAD",
      });
      return res.status(400).json({ error: req.uploadError });
    }

    if (!isValidResourceId(req.params.id)) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({ error: "Invalid writing ID." });
    }

    const existingBlog = await Blog.findById(req.params.id);
    if (!existingBlog) {
      cleanupUploadedFile(req.file);
      return res.status(404).json({ error: "Writing not found." });
    }
    if (!isOwner(existingBlog, req.user)) {
      cleanupUploadedFile(req.file);
      return res
        .status(403)
        .json({ error: "Forbidden: You can only edit your own writings." });
    }

    const rawTitle =
      typeof req.body.title === "string"
        ? req.body.title
        : existingBlog.title || "";
    const rawBody =
      typeof req.body.body === "string"
        ? req.body.body
        : existingBlog.body || "";
    const rawTopic =
      typeof req.body.theme === "string" && req.body.theme.trim()
        ? req.body.theme
        : typeof req.body.topic === "string"
          ? req.body.topic
          : existingBlog.topic || "";
    const rawTags =
      req.body.tags !== undefined ? req.body.tags : existingBlog.tags;

    const status =
      req.body.status === "draft" || req.body.intent === "draft"
        ? "draft"
        : req.body.status === "published" || req.body.intent === "published"
          ? "published"
          : existingBlog.status === "draft"
            ? "draft"
            : "published";

    const removeCoverImage =
      req.body.removeCoverImage === "1" || req.body.removeCoverImage === true;

    const title = rawTitle.trim();
    const body = rawBody.trim();
    const tags = normalizeTags(rawTags);

    if (!title) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({
        error:
          status === "draft"
            ? "Give your draft a title before saving."
            : "Please enter a title before publishing.",
      });
    }

    if (status === "published" && !body) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({
        error:
          "Write a few thoughts in the body before publishing, or keep this saved as a draft.",
      });
    }

    if (title.length > MAX_TITLE_LENGTH) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
      });
    }

    if (rawBody.length > MAX_BODY_LENGTH) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: "Writing exceeds the maximum supported length.",
      });
    }

    const canonicalTheme = rawTopic.trim()
      ? resolveCanonicalTheme(rawTopic, { strict: true })
      : null;

    if (rawTopic.trim() && !canonicalTheme) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: "Please select one of the 6 core Everyday Philosophy themes.",
      });
    }

    if (status === "published" && !canonicalTheme) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({
        error: "Please select a theme before publishing.",
      });
    }

    const finalTheme =
      canonicalTheme || resolveCanonicalTheme("reflections", { strict: false });

    const requestedIdentity =
      req.body.authorIdentity === "pen" &&
      typeof req.user.penName === "string" &&
      req.user.penName.trim()
        ? "pen"
        : req.body.authorIdentity === "real"
          ? "real"
          : existingBlog.authorIdentity === "pen"
            ? "pen"
            : "real";

    const previousCoverURL = existingBlog.coverImageURL;
    const updates = {
      title,
      body: rawBody,
      topic: finalTheme.label,
      topicSlug: finalTheme.slug,
      tags,
      status,
      authorIdentity: requestedIdentity,
    };

    if (typeof req.body.coverImageAlt === "string") {
      updates.coverImageAlt = req.body.coverImageAlt
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, MAX_ALT_LENGTH);
    }

    let savedCoverUrl = "";
    try {
      if (req.file) {
        updates.coverImageURL =
          (await persistUploadedImage(req.file, req.user._id)) || "";
        savedCoverUrl = updates.coverImageURL;
      } else if (removeCoverImage) {
        updates.coverImageURL = "";
        updates.coverImageAlt = "";
      }

      const updated = await Blog.updateById(req.params.id, updates);
      if (!updated) {
        cleanupUploadedFile(req.file);
        if (savedCoverUrl) {
          await cleanupUploadedUrl(savedCoverUrl);
        }
        return res.status(404).json({ error: "Writing not found." });
      }
    } catch (err) {
      cleanupUploadedFile(req.file);
      const rollbackOk = savedCoverUrl
        ? await cleanupUploadedUrl(savedCoverUrl)
        : undefined;
      if (req.file || savedCoverUrl) {
        logDiagnosticEvent("error", "post_update_upload_failed", req, {
          status: 500,
          stage: savedCoverUrl ? "db_update" : "media_persist",
          errorCategory: err && err.name ? err.name : "Error",
          uploadBytes: req.file ? req.file.size : undefined,
          uploadMime:
            req.file && (req.file.detectedMime || req.file.mimetype)
              ? req.file.detectedMime || req.file.mimetype
              : undefined,
          rollbackOk,
        });
      }
      return next(err);
    }

    if (
      updates.coverImageURL !== undefined &&
      previousCoverURL &&
      previousCoverURL !== updates.coverImageURL
    ) {
      cleanupUploadedUrl(previousCoverURL).catch(() => {});
    }

    const populated = await Blog.findById(req.params.id)
      .populate("createdBy", AUTHOR_POPULATE_FIELDS)
      .lean();
    const [decorated] = await enrichStories([populated], req.user._id);

    return res.json({ post: decorated });
  } catch (err) {
    cleanupUploadedFile(req.file);
    return next(err);
  }
}

router.patch(
  "/posts/:id",
  requireAuthentication,
  writeRateLimiter,
  handleCoverImageUpload,
  handleUpdatePost
);

router.put(
  "/posts/:id",
  requireAuthentication,
  writeRateLimiter,
  handleCoverImageUpload,
  handleUpdatePost
);

router.patch(
  "/posts/:id/status",
  requireAuthentication,
  writeRateLimiter,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }
      if (!isValidResourceId(req.params.id)) {
        return res.status(400).json({ error: "Invalid writing ID." });
      }
      const blog = await Blog.findById(req.params.id);
      if (!blog) {
        return res.status(404).json({ error: "Writing not found." });
      }
      if (!isOwner(blog, req.user)) {
        return res.status(403).json({
          error: "Forbidden: You can only manage your own writings.",
        });
      }

      const nextStatus = req.body.status === "draft" ? "draft" : "published";
      if (nextStatus === "published" && !String(blog.body || "").trim()) {
        return res.status(400).json({
          error: "Add some body writing before publishing this draft.",
        });
      }

      await Blog.updateById(req.params.id, { status: nextStatus });
      const populated = await Blog.findById(req.params.id)
        .populate("createdBy", AUTHOR_POPULATE_FIELDS)
        .lean();
      const [decorated] = await enrichStories([populated], req.user._id);
      return res.json({ post: decorated });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete(
  "/posts/:id",
  requireAuthentication,
  writeRateLimiter,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }
      if (!isValidResourceId(req.params.id)) {
        return res.status(400).json({ error: "Invalid writing ID." });
      }
      const blog = await Blog.findById(req.params.id);
      if (!blog) {
        return res.status(404).json({ error: "Writing not found." });
      }
      if (!isOwner(blog, req.user) && req.user.role !== "ADMIN") {
        return res.status(403).json({
          error: "Forbidden: You can only delete your own writings.",
        });
      }

      const coverURL = blog.coverImageURL;
      await Promise.all([
        Blog.deleteById(req.params.id),
        Comment.deleteByBlogId(req.params.id),
        Vote.deleteByBlogId(req.params.id),
        User.removeBookmarkEverywhere(req.params.id),
      ]);

      if (coverURL) {
        cleanupUploadedUrl(coverURL);
      }

      return res.json({ ok: true, id: String(req.params.id) });
    } catch (err) {
      return next(err);
    }
  }
);

// ==================== VOTING (UPVOTE / DOWNVOTE) ====================

router.put(
  "/posts/:id/vote",
  requireAuthentication,
  writeRateLimiter,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }

      if (!isValidResourceId(req.params.id)) {
        return res.status(400).json({ error: "Invalid writing ID." });
      }
      const blog = await Blog.findById(req.params.id);
      if (!blog || blog.status === "draft") {
        return res.status(404).json({ error: "Writing not found." });
      }

      if (isOwner(blog, req.user)) {
        return res.status(403).json({
          error: "You cannot vote on your own writing.",
        });
      }

      let direction = "none";
      if (req.body.direction === "up" || req.body.value === 1) {
        direction = "up";
      } else if (req.body.direction === "down" || req.body.value === -1) {
        direction = "down";
      }

      const summary = await Vote.setVote({
        userId: req.user._id,
        blogId: req.params.id,
        direction,
      });

      if (!summary) {
        return res.status(400).json({ error: "Unable to record vote." });
      }

      return res.json(summary);
    } catch (err) {
      return next(err);
    }
  }
);

// ==================== BOOKMARKS ====================

async function handleApiBookmark(req, res, next, forcedAction) {
  try {
    if (!isValidResourceId(req.params.id)) {
      return res.status(400).json({ error: "Invalid writing ID." });
    }
    const exists = await Blog.existsById(req.params.id, { publishedOnly: true });
    if (!exists && forcedAction !== "remove") {
      return res.status(404).json({ error: "Writing not found." });
    }

    const result = await User.toggleBookmark(
      req.user._id,
      req.params.id,
      forcedAction || "toggle"
    );
    if (!result) {
      return res.status(404).json({ error: "Unable to update bookmark." });
    }

    return res.json({
      bookmarked: result.bookmarked,
      bookmarkCount: result.bookmarkCount,
    });
  } catch (err) {
    return next(err);
  }
}

router.post("/posts/:id/bookmark", requireAuthentication, (req, res, next) =>
  handleApiBookmark(req, res, next, "add")
);

router.delete("/posts/:id/bookmark", requireAuthentication, (req, res, next) =>
  handleApiBookmark(req, res, next, "remove")
);

// ==================== COMMENTS & 1-LEVEL REPLIES ====================

router.get("/posts/:id/comments", async (req, res, next) => {
  try {
    if (!isValidResourceId(req.params.id)) {
      return res.status(400).json({ error: "Invalid writing ID." });
    }
    const blog = await Blog.findById(req.params.id).lean();
    if (!blog) {
      return res.status(404).json({ error: "Writing not found." });
    }
    if (blog.status === "draft" && !isOwner(blog, req.user)) {
      return res.status(404).json({ error: "Writing not found." });
    }
    const comments = await Comment.find({ blogId: req.params.id })
      .sort({ createdAt: 1 })
      .populate("createdBy", COMMENT_AUTHOR_POPULATE_FIELDS)
      .lean();

    return res.json({
      comments: buildCommentThreads(comments),
      totalCount: comments.length,
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/posts/:id/comments",
  requireAuthentication,
  writeRateLimiter,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }

      if (!isValidResourceId(req.params.id)) {
        return res.status(400).json({ error: "Invalid writing ID." });
      }
      const blogExists = await Blog.existsById(req.params.id, {
        publishedOnly: true,
      });
      if (!blogExists) {
        return res.status(404).json({ error: "Writing not found." });
      }

      const content =
        typeof req.body.content === "string" ? req.body.content.trim() : "";
      if (!content) {
        return res
          .status(400)
          .json({ error: "Please write a response before posting." });
      }
      if (content.length > MAX_COMMENT_LENGTH) {
        return res.status(400).json({
          error: `Comments must be ${MAX_COMMENT_LENGTH} characters or fewer.`,
        });
      }

      let parentCommentId = null;
      if (
        typeof req.body.parentCommentId === "string" &&
        req.body.parentCommentId.trim()
      ) {
        const candidateParentId = req.body.parentCommentId.trim();
        if (!isValidResourceId(candidateParentId)) {
          return res.status(400).json({ error: "Invalid parent comment ID." });
        }
        const parentComment = await Comment.findById(candidateParentId);
        if (!parentComment) {
          return res.status(404).json({ error: "Parent comment not found." });
        }
        if (String(parentComment.blogId) !== String(req.params.id)) {
          return res.status(400).json({
            error: "Reply must belong to the same writing.",
          });
        }
        if (parentComment.parentCommentId) {
          return res.status(400).json({
            error: "Replies can only be added to top-level comments.",
          });
        }
        parentCommentId = String(parentComment._id);
      }

      const created = await Comment.create({
        content,
        blogId: req.params.id,
        createdBy: req.user._id,
        parentCommentId,
      });

      return res.status(201).json({
        comment: serializeComment(created),
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  "/comments/:commentId",
  requireAuthentication,
  writeRateLimiter,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }
      if (!isValidResourceId(req.params.commentId)) {
        return res.status(400).json({ error: "Invalid comment ID." });
      }
      const comment = await Comment.findById(req.params.commentId);
      if (!comment) {
        return res.status(404).json({ error: "Comment not found." });
      }
      const authorId =
        comment.createdBy && comment.createdBy._id
          ? String(comment.createdBy._id)
          : String(comment.createdBy || "");

      if (authorId !== String(req.user._id)) {
        return res.status(403).json({
          error: "Forbidden: You can only edit your own comments.",
        });
      }

      const content =
        typeof req.body.content === "string" ? req.body.content.trim() : "";
      if (!content) {
        return res.status(400).json({
          error: "Comment cannot be empty.",
        });
      }
      if (content.length > MAX_COMMENT_LENGTH) {
        return res.status(400).json({
          error: `Comments must be ${MAX_COMMENT_LENGTH} characters or fewer.`,
        });
      }

      const updated = await Comment.updateContent(req.params.commentId, content);
      if (!updated) {
        return res.status(404).json({ error: "Comment not found." });
      }

      return res.json({ comment: serializeComment(updated) });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete(
  "/comments/:commentId",
  requireAuthentication,
  writeRateLimiter,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }
      if (!isValidResourceId(req.params.commentId)) {
        return res.status(400).json({ error: "Invalid comment ID." });
      }
      const comment = await Comment.findById(req.params.commentId);
      if (!comment) {
        return res.status(404).json({ error: "Comment not found." });
      }
      const authorId =
        comment.createdBy && comment.createdBy._id
          ? String(comment.createdBy._id)
          : String(comment.createdBy || "");

      if (authorId !== String(req.user._id) && req.user.role !== "ADMIN") {
        return res.status(403).json({
          error: "Forbidden: You can only remove your own comments.",
        });
      }

      const { deletedCount } = await Comment.deleteWithReplies(req.params.commentId);
      return res.json({ ok: true, deletedCount });
    } catch (err) {
      return next(err);
    }
  }
);

// ==================== AUTHOR WORKSPACE & PROFILES ====================

router.get("/me/writings", requireAuthentication, async (req, res, next) => {
  try {
    const [userBlogs, bookmarkIds] = await Promise.all([
      Blog.find({ createdBy: req.user._id })
        .sort({ createdAt: -1 })
        .populate("createdBy", AUTHOR_POPULATE_FIELDS)
        .lean(),
      User.getBookmarkIds(req.user._id),
    ]);

    const [enriched, savedPublished] = await Promise.all([
      enrichStories(userBlogs, req.user._id),
      bookmarkIds.length > 0
        ? Blog.findByIdsOrdered(bookmarkIds, "_id")
        : Promise.resolve([]),
    ]);
    const drafts = enriched
      .filter((story) => story.isDraft)
      .sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt || 0) -
          new Date(a.updatedAt || a.createdAt || 0)
      );
    const published = enriched
      .filter((story) => !story.isDraft)
      .sort(
        (a, b) =>
          new Date(b.createdAt || b.updatedAt || 0) -
          new Date(a.createdAt || a.updatedAt || 0)
      );

    return res.json({
      published,
      drafts,
      bookmarkCount: savedPublished.length,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/me/bookmarks", requireAuthentication, async (req, res, next) => {
  try {
    const bookmarkIds = await User.getBookmarkIds(req.user._id);
    const orderedIds = [...bookmarkIds].reverse();
    const savedBlogs = await Blog.findByIdsOrdered(orderedIds);
    const enriched = await enrichStories(savedBlogs, req.user._id);
    return res.json({ posts: enriched });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  "/me/profile",
  requireAuthentication,
  writeRateLimiter,
  handleProfileImageUpload,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        cleanupUploadedFile(req.file);
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }
      if (req.uploadError) {
        logDiagnosticEvent("warn", "profile_upload_validation_failed", req, {
          status: 400,
          stage: "upload_validation",
          errorCategory: "INVALID_UPLOAD",
        });
        return res.status(400).json({ error: req.uploadError });
      }

      const currentUser = await User.findById(
        req.user._id,
        "fullName penName preferredAuthorIdentity email bio profileImageURL role createdAt"
      );
      if (!currentUser) {
        cleanupUploadedFile(req.file);
        return res.status(404).json({ error: "User not found." });
      }

      const plainCurrent =
        typeof currentUser.toObject === "function"
          ? currentUser.toObject()
          : currentUser;

      const fullName =
        typeof req.body.fullName === "string"
          ? req.body.fullName.trim()
          : plainCurrent.fullName;
      const bio =
        typeof req.body.bio === "string"
          ? req.body.bio.replace(/\s+/g, " ").trim()
          : plainCurrent.bio || "";

      if (!fullName || fullName.length > 100) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: "Please enter a name between 1 and 100 characters.",
        });
      }

      if (bio.length > MAX_BIO_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: `Short bio must be ${MAX_BIO_LENGTH} characters or fewer.`,
        });
      }

      const penNameProvided = typeof req.body.penName === "string";
      const nextPenName = penNameProvided
        ? req.body.penName.trim().slice(0, MAX_PEN_NAME_LENGTH)
        : typeof plainCurrent.penName === "string"
          ? plainCurrent.penName
          : "";
      const nextPreferredIdentity =
        req.body.preferredAuthorIdentity === "pen" && nextPenName
          ? "pen"
          : req.body.preferredAuthorIdentity === "real"
            ? "real"
            : plainCurrent.preferredAuthorIdentity === "pen" && nextPenName
              ? "pen"
              : "real";

      const previousProfileImageURL = plainCurrent.profileImageURL;
      const updates = {
        fullName,
        penName: nextPenName,
        preferredAuthorIdentity: nextPreferredIdentity,
        bio,
      };
      const removeProfileImage =
        req.body.removeProfileImage === "1" ||
        req.body.removeProfileImage === true;

      let savedMediaUrl = "";
      let updatedUser = null;
      try {
        if (req.file) {
          savedMediaUrl =
            (await persistUploadedImage(req.file, req.user._id)) || "";
          if (!savedMediaUrl) {
            throw new Error("Unable to persist profile image.");
          }
          updates.profileImageURL = savedMediaUrl;
        } else if (removeProfileImage) {
          updates.profileImageURL = "/images/default.png";
        }

        updatedUser = await User.findByIdAndUpdate(req.user._id, updates);
        if (!updatedUser) {
          cleanupUploadedFile(req.file);
          const rollbackOk = savedMediaUrl
            ? await cleanupUploadedUrl(savedMediaUrl)
            : undefined;
          logDiagnosticEvent("warn", "profile_update_user_missing", req, {
            status: 404,
            stage: "db_update",
            errorCategory: "USER_NOT_FOUND",
            rollbackOk,
          });
          return res.status(404).json({ error: "User not found." });
        }
      } catch (err) {
        cleanupUploadedFile(req.file);
        const rollbackOk = savedMediaUrl
          ? await cleanupUploadedUrl(savedMediaUrl)
          : undefined;
        logDiagnosticEvent("error", "profile_update_failed", req, {
          status: 500,
          stage: savedMediaUrl ? "db_update" : req.file ? "media_persist" : "db_update",
          errorCategory: err && err.name ? err.name : "Error",
          uploadBytes: req.file ? req.file.size : undefined,
          uploadMime:
            req.file && (req.file.detectedMime || req.file.mimetype)
              ? req.file.detectedMime || req.file.mimetype
              : undefined,
          rollbackOk,
        });
        return next(err);
      }

      if (
        updates.profileImageURL &&
        previousProfileImageURL &&
        previousProfileImageURL !== updates.profileImageURL
      ) {
        cleanupUploadedUrl(previousProfileImageURL).catch(() => {});
      }

      const refreshedToken = createTokenForUser(updatedUser);
      setAuthCookie(res, req, refreshedToken);

      return res.json({
        user: serializePrivateUser(updatedUser),
      });
    } catch (err) {
      cleanupUploadedFile(req.file);
      return next(err);
    }
  }
);

router.patch(
  "/me/password",
  requireAuthentication,
  writeRateLimiter,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }

      const currentPassword =
        typeof req.body.currentPassword === "string"
          ? req.body.currentPassword
          : "";
      const newPassword =
        typeof req.body.newPassword === "string" ? req.body.newPassword : "";

      if (!currentPassword || !newPassword) {
        return res.status(400).json({
          error: "Please enter both your current password and a new password.",
        });
      }
      if (
        newPassword.length < MIN_PASSWORD_LENGTH ||
        newPassword.length > MAX_PASSWORD_LENGTH
      ) {
        return res.status(400).json({
          error: `New password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
        });
      }

      const result = await User.updatePassword(
        req.user._id,
        currentPassword,
        newPassword
      );
      if (!result.ok) {
        return res.status(400).json({ error: result.error });
      }

      if (result.user) {
        const refreshedToken = createTokenForUser(result.user);
        setAuthCookie(res, req, refreshedToken);
      }

      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  }
);

router.get("/users/:id", async (req, res, next) => {
  try {
    if (!isValidResourceId(req.params.id)) {
      return res.status(400).json({ error: "Invalid author ID." });
    }

    const author = await User.findById(
      req.params.id,
      "fullName penName preferredAuthorIdentity bio profileImageURL createdAt isEditorialAccount"
    );
    if (!author) {
      return res.status(404).json({ error: "Author not found." });
    }

    const viewerId = req.user ? req.user._id : null;
    const isOwner = Boolean(req.user && String(req.user._id) === String(author._id));
    const LIST_DOC_FIELDS =
      "title body topic topicSlug tags slug excerpt coverImageURL coverImageAlt authorIdentity isEditorial status createdBy createdAt updatedAt";

    const [authorBlogs, authorComments] = await Promise.all([
      Blog.find(
        {
          createdBy: author._id,
          status: { $ne: "draft" },
        },
        LIST_DOC_FIELDS
      )
        .sort({ createdAt: -1 })
        .populate("createdBy", AUTHOR_POPULATE_FIELDS)
        .lean(),
      Comment.findByUser(author._id),
    ]);

    const enrichedPosts = (await enrichStories(authorBlogs, viewerId)).map(
      toListSummary
    );

    let savedPosts = [];
    let upvotedPosts = [];
    let downvotedPosts = [];
    let draftCount = 0;

    if (isOwner) {
      const [bookmarkIds, upvotedIds, downvotedIds, ownerDraftCount] =
        await Promise.all([
          User.getBookmarkIds(author._id),
          Vote.findBlogIdsByUser(author._id, 1),
          Vote.findBlogIdsByUser(author._id, -1),
          Blog.countDocuments({ createdBy: author._id, status: "draft" }),
        ]);
      draftCount = ownerDraftCount;

      const [savedDocs, upDocs, downDocs] = await Promise.all([
        Blog.findByIdsOrdered([...bookmarkIds].reverse(), LIST_DOC_FIELDS),
        Blog.findByIdsOrdered(upvotedIds, LIST_DOC_FIELDS),
        Blog.findByIdsOrdered(downvotedIds, LIST_DOC_FIELDS),
      ]);

      const [enrichedSaved, enrichedUp, enrichedDown] = await Promise.all([
        enrichStories(savedDocs, viewerId),
        enrichStories(upDocs, viewerId),
        enrichStories(downDocs, viewerId),
      ]);
      savedPosts = enrichedSaved.map(toListSummary);
      upvotedPosts = enrichedUp.map(toListSummary);
      downvotedPosts = enrichedDown.map(toListSummary);
    }

    const plainAuthor =
      typeof author.toObject === "function" ? author.toObject() : { ...author };
    const cleanPenName =
      typeof plainAuthor.penName === "string" ? plainAuthor.penName.trim() : "";
    const preferredAuthorIdentity =
      plainAuthor.preferredAuthorIdentity === "pen" && cleanPenName
        ? "pen"
        : "real";

    return res.json({
      author: {
        _id: String(plainAuthor._id),
        fullName: plainAuthor.fullName,
        penName: cleanPenName,
        preferredAuthorIdentity,
        displayAuthorName: resolveAuthorDisplayName(plainAuthor),
        bio: typeof plainAuthor.bio === "string" ? plainAuthor.bio : "",
        profileImageURL: sanitizeMediaUrl(
          plainAuthor.profileImageURL,
          "/images/default.png"
        ),
        createdAt: plainAuthor.createdAt || null,
        isEditorialAccount: Boolean(plainAuthor.isEditorialAccount),
      },
      posts: enrichedPosts,
      comments: authorComments,
      savedPosts,
      upvotedPosts,
      downvotedPosts,
      draftCount,
      isOwner,
    });
  } catch (err) {
    return next(err);
  }
});

// ==================== REPORTING & MODERATION ====================

router.post(
  "/reports",
  requireAuthentication,
  writeRateLimiter,
  async (req, res, next) => {
    try {
      if (req.rateLimitExceeded) {
        return res.status(429).json({ error: req.rateLimitExceeded.message });
      }

      const targetType =
        req.body.targetType === "comment"
          ? "comment"
          : req.body.targetType === "post"
            ? "post"
            : "";
      const targetId =
        typeof req.body.targetId === "string" ? req.body.targetId.trim() : "";
      const reason =
        typeof req.body.reason === "string" ? req.body.reason.trim() : "";
      const details =
        typeof req.body.details === "string" ? req.body.details.trim() : "";

      if (!targetType || !targetId) {
        return res.status(400).json({ error: "Report target is required." });
      }
      if (!isValidResourceId(targetId)) {
        return res.status(400).json({ error: "Invalid report target ID." });
      }
      if (!Report.REASONS.includes(reason)) {
        return res.status(400).json({ error: "Please select a valid reason." });
      }
      if (details.length > 600) {
        return res.status(400).json({
          error: "Details must be 600 characters or fewer.",
        });
      }

      let blogId = "";
      if (targetType === "post") {
        const post = await Blog.findById(targetId);
        if (!post || post.status === "draft") {
          return res.status(404).json({ error: "Reported writing not found." });
        }
        blogId = String(post._id);
      } else {
        const comment = await Comment.findById(targetId);
        if (!comment) {
          return res.status(404).json({ error: "Reported comment not found." });
        }
        blogId = String(comment.blogId);
      }

      const duplicate = await Report.findPendingDuplicate({
        reporterId: req.user._id,
        targetType,
        targetId,
      });
      if (duplicate) {
        return res.status(409).json({
          error: "You already submitted a pending report for this item.",
        });
      }

      const created = await Report.create({
        reporterId: req.user._id,
        targetType,
        targetId,
        blogId,
        reason,
        details,
      });

      return res.status(201).json({ report: created });
    } catch (err) {
      return next(err);
    }
  }
);

router.get(
  "/admin/reports",
  requireAuthentication,
  requireAdmin,
  async (req, res, next) => {
    try {
      const status =
        typeof req.query.status === "string" ? req.query.status.trim() : "";
      const reports = await Report.listAll({ status });

      const postIds = Array.from(
        new Set(
          reports
            .filter((r) => r.targetType === "post" && r.targetId)
            .map((r) => String(r.targetId))
        )
      );
      const commentIds = Array.from(
        new Set(
          reports
            .filter((r) => r.targetType === "comment" && r.targetId)
            .map((r) => String(r.targetId))
        )
      );

      const [posts, comments] = await Promise.all([
        Blog.findByIdsAnyStatus(postIds, "title createdBy status"),
        Comment.findByIds(commentIds),
      ]);

      const postById = new Map(posts.map((p) => [String(p._id), p]));
      const commentById = new Map(comments.map((c) => [String(c._id), c]));

      const hydrated = reports.map((report) => {
        let targetPreview = "";
        let targetExists = false;
        let targetAuthorName = "";
        const targetKey = String(report.targetId);

        if (report.targetType === "post") {
          const post = postById.get(targetKey);
          if (post) {
            targetExists = true;
            targetPreview = post.title || "";
            targetAuthorName = resolveAuthorDisplayName(post.createdBy);
          }
        } else {
          const comment = commentById.get(targetKey);
          if (comment) {
            targetExists = true;
            targetPreview = comment.content || "";
            targetAuthorName = resolveAuthorDisplayName(comment.createdBy);
          }
        }

        return {
          ...report,
          _id: String(report._id),
          targetId: targetKey,
          blogId: String(report.blogId),
          targetPreview,
          targetExists,
          targetAuthorName,
        };
      });

      return res.json({ reports: hydrated });
    } catch (err) {
      return next(err);
    }
  }
);

router.patch(
  "/admin/reports/:id",
  requireAuthentication,
  requireAdmin,
  async (req, res, next) => {
    try {
      if (!isValidResourceId(req.params.id)) {
        return res.status(400).json({ error: "Invalid report ID." });
      }
      const existing = await Report.findById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: "Report not found." });
      }

      const nextStatus =
        req.body.status === "dismissed" ? "dismissed" : "resolved";
      const resolutionNote =
        typeof req.body.resolutionNote === "string"
          ? req.body.resolutionNote.trim()
          : "";
      const removeTarget = Boolean(req.body.removeTarget);

      if (removeTarget && nextStatus === "resolved") {
        if (existing.targetType === "post") {
          const post = await Blog.findById(existing.targetId);
          if (post) {
            await Promise.all([
              Blog.deleteById(existing.targetId),
              Comment.deleteByBlogId(existing.targetId),
              Vote.deleteByBlogId(existing.targetId),
              User.removeBookmarkEverywhere(existing.targetId),
            ]);
            if (post.coverImageURL) {
              cleanupUploadedUrl(post.coverImageURL);
            }
          }
        } else {
          await Comment.deleteWithReplies(existing.targetId);
        }
      }

      const updated = await Report.updateStatus(req.params.id, {
        status: nextStatus,
        reviewedBy: req.user._id,
        resolutionNote,
      });

      return res.json({ report: updated });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
