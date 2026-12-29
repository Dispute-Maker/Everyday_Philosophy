const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");

// Isolated temp storage — NEVER connects to or modifies production MongoDB Atlas.
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ep-audit-tests-"));
process.env.EP_DATA_DIR = tempDir;
delete process.env.MONGO_URL;
delete process.env.MONGODB_URI;
delete process.env.MONGO_URI;
delete process.env.ATLAS_URI;
delete process.env.DATABASE_URL;
process.env.NODE_ENV = "test";
process.env.SKIP_EDITORIAL_SEED = "true";
process.env.JWT_SECRET =
  "test-only-ephemeral-signing-secret-min-32-chars-abcdef0123456789";

const app = require("../app");
const User = require("../models/user");
const MediaAsset = require("../models/mediaAsset");
const {
  getAuthCookieOptions,
  createTokenForUser,
} = require("../services/authentication");
const { resolveMongoConnectionConfig } = require("../services/database");
const { MAX_UPLOAD_BYTES } = require("../services/uploadSecurity");

// Minimal valid 1x1 PNG (real PNG magic bytes)
const VALID_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360f8cf0000000300010018dd8db40000000049454e44ae426082",
  "hex"
);

// Minimal valid 1x1 GIF89a (real GIF magic bytes)
const VALID_GIF_BUFFER = Buffer.from(
  "47494638396101000100800000ffffff00000021f90401000000002c00000000010001000002024401003b",
  "hex"
);

let server;
let baseUrl;

function extractSetCookies(res) {
  if (typeof res.headers.getSetCookie === "function") {
    return res.headers.getSetCookie();
  }
  const single = res.headers.get("set-cookie");
  return single ? [single] : [];
}

function makeCookieJar() {
  const cookies = new Map();
  return {
    capture(res) {
      const setCookies = extractSetCookies(res);
      for (const raw of setCookies) {
        const firstPart = raw.split(";")[0];
        const eqIdx = firstPart.indexOf("=");
        if (eqIdx === -1) continue;
        const name = firstPart.slice(0, eqIdx).trim();
        const value = firstPart.slice(eqIdx + 1).trim();
        const lower = raw.toLowerCase();
        const expired =
          !value ||
          lower.includes("max-age=0") ||
          lower.includes("expires=thu, 01 jan 1970");
        if (expired) {
          cookies.delete(name);
        } else {
          cookies.set(name, value);
        }
      }
      return setCookies;
    },
    header() {
      return Array.from(cookies.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    },
    get(name) {
      return cookies.get(name) || "";
    },
    set(name, value) {
      cookies.set(name, value);
    },
  };
}

async function apiFetch(pathname, { method = "GET", jar, body, headers = {} } = {}) {
  const reqHeaders = {
    Accept: "application/json",
    Origin: baseUrl,
    ...headers,
  };
  if (jar && jar.header()) {
    reqHeaders.Cookie = jar.header();
  }
  let finalBody = body;
  if (body && !(body instanceof FormData) && typeof body === "object") {
    reqHeaders["Content-Type"] = "application/json";
    finalBody = JSON.stringify(body);
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: reqHeaders,
    body: finalBody,
  });
  const setCookies = jar ? jar.capture(res) : extractSetCookies(res);
  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await res.json().catch(() => null)
    : await res.text().catch(() => null);
  return { res, status: res.status, data, setCookies };
}

test.before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // ignore temp cleanup failure
  }
});

test("Cookie policy: production same-origin stays SameSite=Lax even if COOKIE_SAME_SITE=none", () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevSameSite = process.env.COOKIE_SAME_SITE;
  try {
    process.env.NODE_ENV = "production";
    process.env.VERCEL_ENV = "production";
    process.env.COOKIE_SAME_SITE = "none";

    const prodReq = {
      secure: true,
      headers: {
        host: "everydayphilosophy.vercel.app",
        "x-forwarded-proto": "https",
        "sec-fetch-site": "same-origin",
        "sec-fetch-dest": "empty",
      },
    };
    const prodOpts = getAuthCookieOptions(prodReq);
    assert.equal(prodOpts.httpOnly, true);
    assert.equal(prodOpts.secure, true);
    assert.equal(prodOpts.sameSite, "lax");
    assert.equal(Boolean(prodOpts.partitioned), false);

    const previewReq = {
      secure: true,
      headers: {
        host: "ais-dev-example.asia-northeast1.run.app",
        "x-forwarded-proto": "https",
        "sec-fetch-site": "cross-site",
        "sec-fetch-dest": "iframe",
      },
    };
    const previewOpts = getAuthCookieOptions(previewReq);
    assert.equal(previewOpts.httpOnly, true);
    assert.equal(previewOpts.secure, true);
    assert.equal(previewOpts.sameSite, "none");
    assert.equal(previewOpts.partitioned, true);
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
    if (prevSameSite === undefined) delete process.env.COOKIE_SAME_SITE;
    else process.env.COOKIE_SAME_SITE = prevSameSite;
  }
});

test("Database config: warns once on conflicting URIs without printing secret values", () => {
  const prevMongoUrl = process.env.MONGO_URL;
  const prevMongoDbUri = process.env.MONGODB_URI;
  const warnings = [];
  const origWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try {
    process.env.MONGO_URL = "mongodb://127.0.0.1:27017/ep_primary_secret_token";
    process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/ep_secondary_secret_token";
    const resolved = resolveMongoConnectionConfig();
    assert.ok(resolved);
    assert.equal(resolved.name, "MONGO_URL");
    const joined = warnings.join("\n");
    assert.match(joined, /Multiple conflicting URI environment variables/);
    assert.equal(joined.includes("ep_primary_secret_token"), false);
    assert.equal(joined.includes("ep_secondary_secret_token"), false);
  } finally {
    console.warn = origWarn;
    if (prevMongoUrl === undefined) delete process.env.MONGO_URL;
    else process.env.MONGO_URL = prevMongoUrl;
    if (prevMongoDbUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongoDbUri;
  }
});

test("Observability & password-reset routes fail honestly when email delivery is unconfigured", async () => {
  const prevApiKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.EMAIL_FROM;
  try {
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;

    const health = await apiFetch("/api/health");
    assert.equal(health.status, 200);
    assert.ok(health.res.headers.get("x-request-id"));

    const me = await apiFetch("/api/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.user, null);
    assert.match(me.res.headers.get("cache-control") || "", /no-store/);
    assert.match(me.res.headers.get("vary") || "", /Cookie/i);

    const forgot = await apiFetch("/api/auth/forgot-password", {
      method: "POST",
      body: { email: "nobody@example.com" },
    });
    assert.equal(forgot.status, 503);
    assert.equal(forgot.data.code, "EMAIL_NOT_CONFIGURED");

    const resetValidate = await apiFetch("/api/auth/reset-password/validate?token=abc");
    assert.equal(resetValidate.status, 400);
    assert.equal(resetValidate.data.valid, false);

    const resetPost = await apiFetch("/api/auth/reset-password", {
      method: "POST",
      body: { token: "abc", newPassword: "Password123!" },
    });
    assert.equal(resetPost.status, 400);
  } finally {
    if (prevApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevApiKey;
    if (prevFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = prevFrom;
  }
});

test("Full end-to-end: auth, mixed-case email, profile uploads, orphan rollback, community, publishing, multi-account", async () => {
  const jarA = makeCookieJar();
  const jarB = makeCookieJar();

  // 1. Signup Account A & B
  const signupA = await apiFetch("/api/auth/signup", {
    method: "POST",
    jar: jarA,
    body: {
      fullName: "Alice Philosopher",
      email: "Alice@Example.com",
      password: "PasswordA123!",
    },
  });
  assert.equal(signupA.status, 201);
  assert.equal(signupA.data.user.email, "alice@example.com");
  const userAId = signupA.data.user._id;

  const signupB = await apiFetch("/api/auth/signup", {
    method: "POST",
    jar: jarB,
    body: {
      fullName: "Bob Thinker",
      email: "bob@example.com",
      password: "PasswordB123!",
    },
  });
  assert.equal(signupB.status, 201);
  const userBId = signupB.data.user._id;

  // Duplicate email rejected
  const dup = await apiFetch("/api/auth/signup", {
    method: "POST",
    body: {
      fullName: "Alice Clone",
      email: "ALICE@example.com",
      password: "PasswordC123!",
    },
  });
  assert.equal(dup.status, 409);

  // 2. Session persistence across concurrent /api/auth/me calls
  const concurrent = await Promise.all([
    apiFetch("/api/auth/me", { jar: jarA }),
    apiFetch("/api/auth/me", { jar: jarA }),
    apiFetch("/api/me/writings", { jar: jarA }),
  ]);
  assert.equal(concurrent[0].data.user._id, userAId);
  assert.equal(concurrent[1].data.user._id, userAId);
  assert.equal(concurrent[2].status, 200);

  // 3. Invalid password rejected; mixed-case stored email login works
  const badLogin = await apiFetch("/api/auth/signin", {
    method: "POST",
    body: { email: "alice@example.com", password: "WrongPassword!" },
  });
  assert.equal(badLogin.status, 401);

  const mixedCaseLogin = await apiFetch("/api/auth/signin", {
    method: "POST",
    jar: jarA,
    body: { email: "AlIcE@eXaMpLe.CoM", password: "PasswordA123!" },
  });
  assert.equal(mixedCaseLogin.status, 200);
  assert.equal(mixedCaseLogin.data.user._id, userAId);

  // 4. Invalid / tampered JWT rejected cleanly without affecting valid jars
  const badJar = makeCookieJar();
  badJar.set("token", "not.a.valid.jwt");
  const badAuth = await apiFetch("/api/me/writings", { jar: badJar });
  assert.equal(badAuth.status, 401);

  // 5. Transient DB error during auth lookup MUST NOT clear a valid cookie!
  const origFindById = User.findById;
  User.findById = async () => {
    const err = new Error("MongoNetworkError simulated");
    err.name = "MongoNetworkError";
    throw err;
  };
  try {
    const dbDownRes = await apiFetch("/api/auth/me", { jar: jarA });
    assert.equal(dbDownRes.status, 503);
    const clearedToken = dbDownRes.setCookies.some((c) =>
      c.toLowerCase().includes("max-age=0")
    );
    assert.equal(clearedToken, false, "Valid cookie must not be wiped on transient DB 503");
  } finally {
    User.findById = origFindById;
  }
  const stillSignedIn = await apiFetch("/api/auth/me", { jar: jarA });
  assert.equal(stillSignedIn.data.user._id, userAId);

  // 6. Profile text update & valid PNG upload + retrieve
  const form1 = new FormData();
  form1.append("fullName", "Alice Updated");
  form1.append("bio", "Reflecting on quiet mornings.");
  form1.append(
    "profileImage",
    new Blob([VALID_PNG_BUFFER], { type: "image/png" }),
    "avatar.png"
  );
  const up1 = await apiFetch("/api/me/profile", {
    method: "PATCH",
    jar: jarA,
    body: form1,
  });
  assert.equal(up1.status, 200);
  assert.equal(up1.data.user.fullName, "Alice Updated");
  assert.equal(up1.data.user.bio, "Reflecting on quiet mornings.");
  const firstAvatarUrl = up1.data.user.profileImageURL;
  assert.match(firstAvatarUrl, /^\/uploads\/.+\.png$/);

  const imgFetch = await fetch(`${baseUrl}${firstAvatarUrl}`);
  assert.equal(imgFetch.status, 200);
  assert.equal(imgFetch.headers.get("content-type"), "image/png");

  // 7. Invalid upload type rejected (400) — auth and previous avatar preserved!
  const invalidForm = new FormData();
  invalidForm.append("fullName", "Alice Updated");
  invalidForm.append(
    "profileImage",
    new Blob([Buffer.from("not an image at all")], { type: "text/plain" }),
    "evil.txt"
  );
  const badUp = await apiFetch("/api/me/profile", {
    method: "PATCH",
    jar: jarA,
    body: invalidForm,
  });
  assert.equal(badUp.status, 400);
  const afterBadUp = await apiFetch("/api/auth/me", { jar: jarA });
  assert.equal(afterBadUp.data.user._id, userAId);
  assert.equal(afterBadUp.data.user.profileImageURL, firstAvatarUrl);

  // 8. Oversized image (> 4 MB) rejected (400) — auth and previous avatar preserved!
  const bigBuf = Buffer.alloc(MAX_UPLOAD_BYTES + 1024, 0);
  VALID_PNG_BUFFER.copy(bigBuf, 0);
  const bigForm = new FormData();
  bigForm.append("fullName", "Alice Updated");
  bigForm.append(
    "profileImage",
    new Blob([bigBuf], { type: "image/png" }),
    "huge.png"
  );
  const bigUp = await apiFetch("/api/me/profile", {
    method: "PATCH",
    jar: jarA,
    body: bigForm,
  });
  assert.equal(bigUp.status, 400);
  assert.match(bigUp.data.error, /4 MB/i);
  const afterBigUp = await apiFetch("/api/auth/me", { jar: jarA });
  assert.equal(afterBigUp.data.user.profileImageURL, firstAvatarUrl);

  // 9. Failed User DB update MUST roll back newly persisted MediaAsset (zero orphans!)
  const origSaveAsset = MediaAsset.saveAsset;
  const origDeleteByFilename = MediaAsset.deleteByFilename;
  const origUpdateUser = User.findByIdAndUpdate;
  let savedFilename = null;
  let rolledBackFilename = null;

  MediaAsset.saveAsset = async (payload) => {
    savedFilename = payload.filename;
    return origSaveAsset.call(MediaAsset, payload);
  };
  MediaAsset.deleteByFilename = async (filename) => {
    rolledBackFilename = filename;
    return origDeleteByFilename.call(MediaAsset, filename);
  };
  User.findByIdAndUpdate = async () => {
    throw new Error("Simulated user update failure");
  };
  try {
    const rollbackForm = new FormData();
    rollbackForm.append("fullName", "Alice Broken Save");
    rollbackForm.append(
      "profileImage",
      new Blob([VALID_GIF_BUFFER], { type: "image/gif" }),
      "anim.gif"
    );
    const failedUpdate = await apiFetch("/api/me/profile", {
      method: "PATCH",
      jar: jarA,
      body: rollbackForm,
    });
    assert.equal(failedUpdate.status, 500);
    assert.ok(savedFilename, "Expected MediaAsset.saveAsset to have run");
    assert.equal(
      rolledBackFilename,
      savedFilename,
      "Newly saved MediaAsset must be rolled back on failed user update"
    );
    const orphan = await MediaAsset.findByFilename(savedFilename);
    assert.equal(orphan, null, "Zero orphan MediaAsset records may remain");
  } finally {
    MediaAsset.saveAsset = origSaveAsset;
    MediaAsset.deleteByFilename = origDeleteByFilename;
    User.findByIdAndUpdate = origUpdateUser;
  }
  const afterRollback = await apiFetch("/api/auth/me", { jar: jarA });
  assert.equal(afterRollback.data.user.profileImageURL, firstAvatarUrl);
  assert.equal(afterRollback.data.user.fullName, "Alice Updated");

  // 10. Failed MediaAsset.saveAsset preserves existing photo and auth
  MediaAsset.saveAsset = async () => {
    throw new Error("Simulated media storage failure");
  };
  try {
    const mediaFailForm = new FormData();
    mediaFailForm.append("fullName", "Alice Updated");
    mediaFailForm.append(
      "profileImage",
      new Blob([VALID_GIF_BUFFER], { type: "image/gif" }),
      "fail.gif"
    );
    const mediaFailRes = await apiFetch("/api/me/profile", {
      method: "PATCH",
      jar: jarA,
      body: mediaFailForm,
    });
    assert.equal(mediaFailRes.status, 500);
  } finally {
    MediaAsset.saveAsset = origSaveAsset;
  }
  const afterMediaFail = await apiFetch("/api/auth/me", { jar: jarA });
  assert.equal(afterMediaFail.data.user.profileImageURL, firstAvatarUrl);

  // 11. Replace photo (previous deleted) and remove photo (back to default)
  const replaceForm = new FormData();
  replaceForm.append("fullName", "Alice Updated");
  replaceForm.append(
    "profileImage",
    new Blob([VALID_GIF_BUFFER], { type: "image/gif" }),
    "new.gif"
  );
  const replaced = await apiFetch("/api/me/profile", {
    method: "PATCH",
    jar: jarA,
    body: replaceForm,
  });
  assert.equal(replaced.status, 200);
  const secondAvatarUrl = replaced.data.user.profileImageURL;
  assert.match(secondAvatarUrl, /^\/uploads\/.+\.gif$/);
  assert.notEqual(secondAvatarUrl, firstAvatarUrl);

  const removeForm = new FormData();
  removeForm.append("fullName", "Alice Updated");
  removeForm.append("removeProfileImage", "1");
  const removed = await apiFetch("/api/me/profile", {
    method: "PATCH",
    jar: jarA,
    body: removeForm,
  });
  assert.equal(removed.status, 200);
  assert.equal(removed.data.user.profileImageURL, "/images/default.png");

  // 12. Publishing lifecycle: draft -> publish -> edit -> unpublish -> publish -> delete
  const draftForm = new FormData();
  draftForm.append("title", "On Morning Patience");
  draftForm.append("body", "First draft thought.");
  draftForm.append("theme", "reflections");
  draftForm.append("status", "draft");
  const createdDraft = await apiFetch("/api/posts", {
    method: "POST",
    jar: jarA,
    body: draftForm,
  });
  assert.equal(createdDraft.status, 201);
  const postId = createdDraft.data.post._id;
  assert.equal(createdDraft.data.post.isDraft, true);

  // Account B cannot edit/delete Account A's post
  const bEdit = await apiFetch(`/api/posts/${postId}`, {
    method: "PATCH",
    jar: jarB,
    body: { title: "Hijack Attempt", body: "Nope", status: "published", theme: "reflections" },
  });
  assert.equal(bEdit.status, 403);

  const badIdEdit = await apiFetch("/api/posts/not-a-valid-id", {
    method: "PATCH",
    jar: jarA,
    body: { title: "X" },
  });
  assert.equal(badIdEdit.status, 400);

  // Publish
  const published = await apiFetch(`/api/posts/${postId}/status`, {
    method: "PATCH",
    jar: jarA,
    body: { status: "published" },
  });
  assert.equal(published.status, 200);
  assert.equal(published.data.post.isDraft, false);

  // Edit published essay
  const editForm = new FormData();
  editForm.append("title", "On Morning Patience (Revised)");
  editForm.append("body", "Updated essay body for readers.");
  editForm.append("theme", "reflections");
  editForm.append("status", "published");
  const edited = await apiFetch(`/api/posts/${postId}`, {
    method: "PATCH",
    jar: jarA,
    body: editForm,
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.post.title, "On Morning Patience (Revised)");

  // 13. Voting: self-vote blocked, upvote, downvote, switch, remove
  const selfVote = await apiFetch(`/api/posts/${postId}/vote`, {
    method: "PUT",
    jar: jarA,
    body: { direction: "up" },
  });
  assert.equal(selfVote.status, 403);

  const upVote = await apiFetch(`/api/posts/${postId}/vote`, {
    method: "PUT",
    jar: jarB,
    body: { direction: "up" },
  });
  assert.equal(upVote.status, 200);
  assert.equal(upVote.data.upvotes, 1);

  const downVote = await apiFetch(`/api/posts/${postId}/vote`, {
    method: "PUT",
    jar: jarB,
    body: { direction: "down" },
  });
  assert.equal(downVote.status, 200);
  assert.equal(downVote.data.upvotes, 0);
  assert.equal(downVote.data.downvotes, 1);

  const removeVote = await apiFetch(`/api/posts/${postId}/vote`, {
    method: "PUT",
    jar: jarB,
    body: { direction: "none" },
  });
  assert.equal(removeVote.status, 200);
  assert.equal(removeVote.data.downvotes, 0);

  // 14. Bookmarking: add & remove
  const bmAdd = await apiFetch(`/api/posts/${postId}/bookmark`, {
    method: "POST",
    jar: jarB,
  });
  assert.equal(bmAdd.status, 200);
  assert.equal(bmAdd.data.bookmarked, true);

  const bmList = await apiFetch("/api/me/bookmarks", { jar: jarB });
  assert.equal(bmList.status, 200);
  assert.ok(bmList.data.posts.some((p) => p._id === postId));

  const bmRemove = await apiFetch(`/api/posts/${postId}/bookmark`, {
    method: "DELETE",
    jar: jarB,
  });
  assert.equal(bmRemove.status, 200);
  assert.equal(bmRemove.data.bookmarked, false);

  // 15. Comments & replies & ownership
  const commentRes = await apiFetch(`/api/posts/${postId}/comments`, {
    method: "POST",
    jar: jarB,
    body: { content: "Thoughtful essay!" },
  });
  assert.equal(commentRes.status, 201);
  const commentId = commentRes.data.comment._id;

  const replyRes = await apiFetch(`/api/posts/${postId}/comments`, {
    method: "POST",
    jar: jarA,
    body: { content: "Thank you for reading.", parentCommentId: commentId },
  });
  assert.equal(replyRes.status, 201);

  // Account A cannot edit Account B's comment
  const hijackComment = await apiFetch(`/api/comments/${commentId}`, {
    method: "PATCH",
    jar: jarA,
    body: { content: "Hijacked" },
  });
  assert.equal(hijackComment.status, 403);

  const editComment = await apiFetch(`/api/comments/${commentId}`, {
    method: "PATCH",
    jar: jarB,
    body: { content: "Very thoughtful essay!" },
  });
  assert.equal(editComment.status, 200);
  assert.equal(editComment.data.comment.content, "Very thoughtful essay!");

  const delComment = await apiFetch(`/api/comments/${commentId}`, {
    method: "DELETE",
    jar: jarB,
  });
  assert.equal(delComment.status, 200);

  // 16. Public profile privacy: email MUST NOT be leaked
  const publicProfile = await apiFetch(`/api/users/${userAId}`);
  assert.equal(publicProfile.status, 200);
  assert.equal(publicProfile.data.author.email, undefined);
  assert.equal("email" in publicProfile.data.author, false);

  // 17. Report validation: invalid targetId returns 400
  const badReport = await apiFetch("/api/reports", {
    method: "POST",
    jar: jarB,
    body: { targetType: "post", targetId: "bad-id", reason: "Spam" },
  });
  assert.equal(badReport.status, 400);

  // 18. Token version invalidation after password change
  const oldToken = createTokenForUser(signupB.data.user);
  const pwChange = await apiFetch("/api/me/password", {
    method: "PATCH",
    jar: jarB,
    body: {
      currentPassword: "PasswordB123!",
      newPassword: "NewPasswordB456!",
    },
  });
  assert.equal(pwChange.status, 200);

  const staleJar = makeCookieJar();
  staleJar.set("token", oldToken);
  const staleRes = await apiFetch("/api/me/writings", { jar: staleJar });
  assert.equal(staleRes.status, 401);

  const freshRes = await apiFetch("/api/me/writings", { jar: jarB });
  assert.equal(freshRes.status, 200);

  // 19. Unpublish & delete post
  const unpub = await apiFetch(`/api/posts/${postId}/status`, {
    method: "PATCH",
    jar: jarA,
    body: { status: "draft" },
  });
  assert.equal(unpub.status, 200);
  assert.equal(unpub.data.post.isDraft, true);

  const delPost = await apiFetch(`/api/posts/${postId}`, {
    method: "DELETE",
    jar: jarA,
  });
  assert.equal(delPost.status, 200);

  // 20. Logout clears session
  const logoutRes = await apiFetch("/api/auth/logout", {
    method: "POST",
    jar: jarA,
  });
  assert.equal(logoutRes.status, 200);
  const afterLogout = await apiFetch("/api/auth/me", { jar: jarA });
  assert.equal(afterLogout.data.user, null);

  // Confirm userBId is valid & still accessible publicly
  const pubB = await apiFetch(`/api/users/${userBId}`);
  assert.equal(pubB.status, 200);
  assert.equal("email" in pubB.data.author, false);
});

test("Production fail-closed: missing MONGO_URL returns 503 (never falls back to memory)", async () => {
  const script = `
    const http = require("http");
    const app = require("./app");
    const srv = http.createServer(app);
    srv.listen(0, "127.0.0.1", async () => {
      try {
        const res = await fetch("http://127.0.0.1:" + srv.address().port + "/api/health");
        console.log("STATUS:" + res.status);
      } finally {
        srv.close();
      }
    });
  `;
  const output = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["-e", script], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "production",
        VERCEL: "1",
        VERCEL_ENV: "production",
        MONGO_URL: "",
        MONGODB_URI: "",
        MONGO_URI: "",
        ATLAS_URI: "",
        DATABASE_URL: "",
        JWT_SECRET:
          "prod-test-only-ephemeral-secret-32-chars-minimum-0123456789",
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Exited ${code}: ${stderr}`));
      } else {
        resolve(stdout);
      }
    });
  });
  assert.match(output, /STATUS:503/);
});

test("Production disconnected DB NEVER falls back to memoryStore or logs user_missing or clears valid cookie (Tests B, C, G)", async () => {
  const jar = makeCookieJar();
  const signup = await apiFetch("/api/auth/signup", {
    method: "POST",
    jar,
    body: {
      fullName: "Reconnect Tester",
      email: "reconnect-tester@example.com",
      password: "PasswordR123!",
    },
  });
  assert.equal(signup.status, 201);
  const userId = signup.data.user._id;

  // Test B: Simulate production mode with readyState === 0 (disconnected) when User.findById runs
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercel = process.env.VERCEL;
  const origWarn = console.warn;
  const capturedWarns = [];
  console.warn = (...args) => capturedWarns.push(args.join(" "));
  try {
    process.env.NODE_ENV = "production";
    process.env.VERCEL = "1";

    // Direct model guard test: isDbConnected() MUST throw 503 DatabaseUnavailableError in prod
    await assert.rejects(
      () => User.findById(userId),
      (err) => err && err.isDatabaseUnavailable === true && err.status === 503
    );

    // Full HTTP POST /api/posts test with valid JWT cookie while DB is disconnected in production
    const postForm = new FormData();
    postForm.append("title", "Should Not Sign Out");
    postForm.append("body", "Testing disconnected DB behavior.");
    postForm.append("theme", "reflections");
    postForm.append("status", "published");

    const disconnectedRes = await apiFetch("/api/posts", {
      method: "POST",
      jar,
      body: postForm,
    });
    assert.equal(disconnectedRes.status, 503);
    const clearedCookie = disconnectedRes.setCookies.some((c) =>
      c.toLowerCase().includes("max-age=0") ||
      c.toLowerCase().includes("expires=thu, 01 jan 1970")
    );
    assert.equal(clearedCookie, false, "Valid cookie MUST NOT be cleared on DB outage");
    const logs = capturedWarns.join("\n");
    assert.match(logs, /db_unavailable/);
    assert.equal(
      logs.includes('"authResult":"user_missing"'),
      false,
      "Disconnected DB MUST NEVER be logged as user_missing"
    );
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    console.warn = origWarn;
  }

  // Test C: Once DB recovers, the exact same untouched cookie still authenticates cleanly
  const recoveredMe = await apiFetch("/api/auth/me", { jar });
  assert.equal(recoveredMe.status, 200);
  assert.equal(recoveredMe.data.user._id, userId);

  // Test G: Concurrent requests during reconnect share ONE mongoose.connect attempt
  const mongoose = require("mongoose");
  const { ensureDatabaseConnection } = require("../services/database");
  const prevMongoUrl = process.env.MONGO_URL;
  const origConnect = mongoose.connect;
  const connObj = mongoose.connection;
  const origReadyStateDesc = Object.getOwnPropertyDescriptor(connObj, "readyState");
  let simulatedReadyState = 0;
  let connectCallCount = 0;
  try {
    process.env.MONGO_URL = "mongodb://127.0.0.1:27017/ep_concurrent_test";
    Object.defineProperty(connObj, "readyState", {
      configurable: true,
      get: () => simulatedReadyState,
    });
    mongoose.connect = () => {
      connectCallCount += 1;
      simulatedReadyState = 2;
      return new Promise((resolve) => {
        setTimeout(() => {
          simulatedReadyState = 1;
          resolve({ connection: connObj });
        }, 40);
      });
    };
    globalThis.__epMongooseCache.conn = null;
    globalThis.__epMongooseCache.promise = null;

    const results = await Promise.all([
      ensureDatabaseConnection(),
      ensureDatabaseConnection(),
      ensureDatabaseConnection(),
    ]);
    assert.equal(connectCallCount, 1, "Concurrent requests must share one connect attempt");
    assert.ok(results.every((r) => r.mode === "mongodb" && r.readyState === 1));
    assert.equal(results.filter((r) => r.attempted).length, 1);
    assert.equal(results.filter((r) => r.reused).length, 2);
  } finally {
    mongoose.connect = origConnect;
    if (origReadyStateDesc) {
      Object.defineProperty(connObj, "readyState", origReadyStateDesc);
    } else {
      delete connObj.readyState;
    }
    globalThis.__epMongooseCache.conn = null;
    globalThis.__epMongooseCache.promise = null;
    if (prevMongoUrl === undefined) delete process.env.MONGO_URL;
    else process.env.MONGO_URL = prevMongoUrl;
  }
});

test("Deleted user with valid JWT returns 401, clears cookie, and reports user_missing (Test E)", async () => {
  const jar = makeCookieJar();
  const signup = await apiFetch("/api/auth/signup", {
    method: "POST",
    jar,
    body: {
      fullName: "Temporary User",
      email: "deleted-user@example.com",
      password: "PasswordD123!",
    },
  });
  assert.equal(signup.status, 201);
  const deletedId = signup.data.user._id;

  // Remove the user from the isolated test store
  const { memoryStore } = require("../services/memoryStore");
  const idx = memoryStore.users.findIndex((u) => String(u._id) === String(deletedId));
  assert.notEqual(idx, -1);
  memoryStore.users.splice(idx, 1);

  const origWarn = console.warn;
  const capturedWarns = [];
  console.warn = (...args) => capturedWarns.push(args.join(" "));
  try {
    const res = await apiFetch("/api/me/writings", { jar });
    assert.equal(res.status, 401);
    const cleared = res.setCookies.some(
      (c) =>
        c.toLowerCase().includes("max-age=0") ||
        c.toLowerCase().includes("expires=thu, 01 jan 1970")
    );
    assert.equal(cleared, true, "Cookie must be cleared when user is genuinely missing");
    assert.match(capturedWarns.join("\n"), /"authResult":"user_missing"/);
  } finally {
    console.warn = origWarn;
  }
});

function buildFakeIdToken(claims) {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${header}.${payload}.test-signature`;
}

async function rawGetManual(pathname, jar, extraHeaders = {}) {
  const headers = { Accept: "text/html,application/json", ...extraHeaders };
  if (jar && jar.header()) {
    headers.Cookie = jar.header();
  }
  const res = await fetch(`${baseUrl}${pathname}`, {
    method: "GET",
    headers,
    redirect: "manual",
  });
  const setCookies = jar ? jar.capture(res) : extractSetCookies(res);
  return {
    res,
    status: res.status,
    location: res.headers.get("location") || "",
    setCookies,
    body: await res.text().catch(() => ""),
  };
}

test("Google OAuth: registration, returning login, collision safety, cancellation, state CSRF, unverified email, and session persistence", async () => {
  const origClientId = process.env.GOOGLE_CLIENT_ID;
  const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const origCallbackUrl = process.env.GOOGLE_CALLBACK_URL;
  const origFetch = globalThis.fetch;

  const testClientId = "test-google-client-id.apps.googleusercontent.com";
  const testClientSecret = "test-google-client-secret-not-real";
  const testCallbackUrl = "https://everydayphilosophy.vercel.app/api/auth/google/callback";

  let nextGoogleProfile = null;
  let lastTokenExchangeBody = "";

  try {
    process.env.GOOGLE_CLIENT_ID = testClientId;
    process.env.GOOGLE_CLIENT_SECRET = testClientSecret;
    process.env.GOOGLE_CALLBACK_URL = testCallbackUrl;

    globalThis.fetch = async (url, options = {}) => {
      const target = String(url);
      if (target === "https://oauth2.googleapis.com/token") {
        lastTokenExchangeBody = String(options.body || "");
        const nowSec = Math.floor(Date.now() / 1000);
        const profile = nextGoogleProfile || {
          sub: "default-sub",
          email: "default@example.com",
          email_verified: true,
          name: "Default Reader",
          picture: "https://lh3.googleusercontent.com/a/default-avatar",
        };
        return new Response(
          JSON.stringify({
            access_token: "test-google-access-token",
            token_type: "Bearer",
            expires_in: 3600,
            id_token: buildFakeIdToken({
              iss: "https://accounts.google.com",
              aud: testClientId,
              exp: nowSec + 3600,
              sub: profile.sub,
              email: profile.email,
              email_verified: profile.email_verified,
              name: profile.name,
              picture: profile.picture,
            }),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (target === "https://openidconnect.googleapis.com/v1/userinfo") {
        const profile = nextGoogleProfile;
        return new Response(JSON.stringify(profile), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return origFetch(url, options);
    };

    // 1. New Google registration
    const jar = makeCookieJar();
    const startRes = await rawGetManual("/api/auth/google?next=%2Fexplore", jar);
    assert.equal(startRes.status, 302);
    const authUrl = new URL(startRes.location);
    assert.equal(authUrl.origin, "https://accounts.google.com");
    assert.equal(authUrl.pathname, "/o/oauth2/v2/auth");
    assert.equal(authUrl.searchParams.get("client_id"), testClientId);
    assert.equal(authUrl.searchParams.get("redirect_uri"), testCallbackUrl);
    assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
    assert.ok(authUrl.searchParams.get("code_challenge"));
    const state = authUrl.searchParams.get("state");
    assert.ok(state);
    assert.ok(jar.get("ep_google_oauth"), "Signed OAuth state cookie must be set");
    assert.equal(
      startRes.setCookies.some((c) => c.includes(testClientSecret)),
      false,
      "Client secret must never appear in cookies"
    );
    assert.equal(
      startRes.location.includes(testClientSecret),
      false,
      "Client secret must never appear in redirect URL"
    );

    nextGoogleProfile = {
      sub: "google-sub-reader-101",
      email: "google-reader@example.com",
      email_verified: true,
      name: "Ada Lovelace",
      picture: "https://lh3.googleusercontent.com/a/ada-photo",
    };

    const callbackRes = await rawGetManual(
      `/api/auth/google/callback?code=auth-code-123&state=${encodeURIComponent(state)}`,
      jar
    );
    assert.equal(callbackRes.status, 302);
    assert.equal(callbackRes.location, "/explore");
    assert.ok(jar.get("token"), "HttpOnly JWT session cookie must be set");
    assert.equal(jar.get("ep_google_oauth"), "", "OAuth state cookie must be cleared");
    assert.match(lastTokenExchangeBody, /code_verifier=/, "PKCE code_verifier must be sent");

    // Verify session persistence and private user fields (no googleId leak)
    const meRes = await apiFetch("/api/auth/me", { jar });
    assert.equal(meRes.status, 200);
    assert.ok(meRes.data.user);
    assert.equal(meRes.data.user.email, "google-reader@example.com");
    assert.equal(meRes.data.user.fullName, "Ada Lovelace");
    assert.equal(meRes.data.user.authProvider, "google");
    assert.equal(meRes.data.user.googleId, undefined, "googleId must not be exposed");
    const googleUserId = meRes.data.user._id;

    // Google-only user cannot sign in with an arbitrary password
    const badLocalLogin = await apiFetch("/api/auth/signin", {
      method: "POST",
      body: { email: "google-reader@example.com", password: "SomePassword123!" },
    });
    assert.equal(badLocalLogin.status, 401);

    // Google-only user sees helpful message on password update
    const pwdUpdate = await apiFetch("/api/me/password", {
      method: "PATCH",
      jar,
      body: { currentPassword: "anything", newPassword: "NewPassword123!" },
    });
    assert.equal(pwdUpdate.status, 400);
    assert.match(pwdUpdate.data.error, /Google/i);

    // Update pen name, bio, and custom identity on Google account
    const profileForm = new FormData();
    profileForm.append("fullName", "Ada Lovelace");
    profileForm.append("penName", "The Analyst");
    profileForm.append("preferredAuthorIdentity", "pen");
    profileForm.append("bio", "Notes on quiet thinking.");
    const updatedProfile = await apiFetch("/api/me/profile", {
      method: "PATCH",
      jar,
      body: profileForm,
    });
    assert.equal(updatedProfile.status, 200);
    assert.equal(updatedProfile.data.user.penName, "The Analyst");
    assert.equal(updatedProfile.data.user.preferredAuthorIdentity, "pen");

    // Logout clears session cookie
    const logoutRes = await apiFetch("/api/auth/logout", { method: "POST", jar });
    assert.equal(logoutRes.status, 200);
    assert.equal(jar.get("token"), "");
    const afterLogoutMe = await apiFetch("/api/auth/me", { jar });
    assert.equal(afterLogoutMe.data.user, null);

    // 2. Returning Google login preserves existing account & pen name identity
    const returnStart = await rawGetManual("/api/auth/google?next=%2Fexplore", jar);
    const returnState = new URL(returnStart.location).searchParams.get("state");
    nextGoogleProfile = {
      sub: "google-sub-reader-101",
      email: "google-reader@example.com",
      email_verified: true,
      name: "Ada Updated Google Name",
      picture: "https://lh3.googleusercontent.com/a/ada-new-photo",
    };
    const returnCallback = await rawGetManual(
      `/api/auth/google/callback?code=auth-code-456&state=${encodeURIComponent(returnState)}`,
      jar
    );
    assert.equal(returnCallback.status, 302);
    assert.equal(returnCallback.location, "/explore");
    const returnMe = await apiFetch("/api/auth/me", { jar });
    assert.equal(returnMe.status, 200);
    assert.equal(returnMe.data.user._id, googleUserId);
    assert.equal(returnMe.data.user.penName, "The Analyst");
    assert.equal(returnMe.data.user.preferredAuthorIdentity, "pen");
    assert.equal(returnMe.data.user.bio, "Notes on quiet thinking.");

    // 3. Existing email/password collision must NOT auto-link or create duplicate
    const localJar = makeCookieJar();
    const localSignup = await apiFetch("/api/auth/signup", {
      method: "POST",
      jar: localJar,
      body: {
        fullName: "Marcus Local",
        email: "local-writer@example.com",
        password: "LocalPassword123!",
      },
    });
    assert.equal(localSignup.status, 201);
    const localUserId = localSignup.data.user._id;

    const collisionJar = makeCookieJar();
    const colStart = await rawGetManual("/api/auth/google?next=%2Fexplore", collisionJar);
    const colState = new URL(colStart.location).searchParams.get("state");
    nextGoogleProfile = {
      sub: "google-sub-collision-999",
      email: "local-writer@example.com",
      email_verified: true,
      name: "Marcus Google Attempt",
      picture: "https://lh3.googleusercontent.com/a/col-photo",
    };
    const colCallback = await rawGetManual(
      `/api/auth/google/callback?code=auth-code-col&state=${encodeURIComponent(colState)}`,
      collisionJar
    );
    assert.equal(colCallback.status, 302);
    assert.match(colCallback.location, /error=google_account_exists/);
    assert.match(colCallback.location, /link=google/);
    assert.equal(collisionJar.get("token"), "", "Collision must not issue a session cookie");
    assert.ok(
      collisionJar.get("ep_google_link"),
      "Collision must issue a short-lived signed HttpOnly linking cookie"
    );

    // Existing email/password login still works unchanged
    const verifyLocal = await apiFetch("/api/auth/signin", {
      method: "POST",
      body: { email: "local-writer@example.com", password: "LocalPassword123!" },
    });
    assert.equal(verifyLocal.status, 200);
    assert.equal(verifyLocal.data.user._id, localUserId);
    assert.equal(verifyLocal.data.user.authProvider, "local");

    // 4. Cancelled Google authentication
    const cancelJar = makeCookieJar();
    await rawGetManual("/api/auth/google?next=%2Fexplore", cancelJar);
    const cancelRes = await rawGetManual(
      "/api/auth/google/callback?error=access_denied",
      cancelJar
    );
    assert.equal(cancelRes.status, 302);
    assert.match(cancelRes.location, /error=google_cancelled/);
    assert.equal(cancelJar.get("token"), "");

    // 5. Invalid/missing CSRF state rejected
    const csrfJar = makeCookieJar();
    const csrfRes = await rawGetManual(
      "/api/auth/google/callback?code=auth-code-csrf&state=forged-state",
      csrfJar
    );
    assert.equal(csrfRes.status, 302);
    assert.match(csrfRes.location, /error=google_state_invalid/);
    assert.equal(csrfJar.get("token"), "");

    // 6. Unverified Google email rejected
    const unverifiedJar = makeCookieJar();
    const uvStart = await rawGetManual("/api/auth/google?next=%2Fexplore", unverifiedJar);
    const uvState = new URL(uvStart.location).searchParams.get("state");
    nextGoogleProfile = {
      sub: "google-sub-unverified-777",
      email: "unverified@example.com",
      email_verified: false,
      name: "Unverified User",
      picture: "",
    };
    const uvCallback = await rawGetManual(
      `/api/auth/google/callback?code=auth-code-uv&state=${encodeURIComponent(uvState)}`,
      unverifiedJar
    );
    assert.equal(uvCallback.status, 302);
    assert.match(uvCallback.location, /error=google_unverified_email/);
    assert.equal(unverifiedJar.get("token"), "");
  } finally {
    globalThis.fetch = origFetch;
    if (origClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = origClientId;
    if (origClientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
    if (origCallbackUrl === undefined) delete process.env.GOOGLE_CALLBACK_URL;
    else process.env.GOOGLE_CALLBACK_URL = origCallbackUrl;
  }
});

test("Google account linking: successful link, wrong password, spoofed payload, expired state, duplicate googleId, cancel, and dual sign-in", async () => {
  const crypto = require("node:crypto");
  const { memoryStore } = require("../services/memoryStore");
  const { getJwtSigningSecret } = require("../services/authentication");

  const origClientId = process.env.GOOGLE_CLIENT_ID;
  const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const origCallbackUrl = process.env.GOOGLE_CALLBACK_URL;
  const origFetch = globalThis.fetch;

  const testClientId = "test-link-client-id.apps.googleusercontent.com";
  const testClientSecret = "test-link-client-secret-not-real";
  const testCallbackUrl = "https://everydayphilosophy.vercel.app/api/auth/google/callback";

  let nextGoogleProfile = null;

  try {
    process.env.GOOGLE_CLIENT_ID = testClientId;
    process.env.GOOGLE_CLIENT_SECRET = testClientSecret;
    process.env.GOOGLE_CALLBACK_URL = testCallbackUrl;

    globalThis.fetch = async (url, options = {}) => {
      const target = String(url);
      if (target === "https://oauth2.googleapis.com/token") {
        const nowSec = Math.floor(Date.now() / 1000);
        return new Response(
          JSON.stringify({
            access_token: "test-link-access-token",
            token_type: "Bearer",
            expires_in: 3600,
            id_token: buildFakeIdToken({
              iss: "https://accounts.google.com",
              aud: testClientId,
              exp: nowSec + 3600,
              sub: nextGoogleProfile.sub,
              email: nextGoogleProfile.email,
              email_verified: nextGoogleProfile.email_verified,
              name: nextGoogleProfile.name,
              picture: nextGoogleProfile.picture,
            }),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (target === "https://openidconnect.googleapis.com/v1/userinfo") {
        return new Response(JSON.stringify(nextGoogleProfile), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return origFetch(url, options);
    };

    // Create an existing email/password account with rich profile data, post, comment, and bookmark
    const seedJar = makeCookieJar();
    const signup = await apiFetch("/api/auth/signup", {
      method: "POST",
      jar: seedJar,
      body: {
        fullName: "Seneca Existing",
        email: "link-target@example.com",
        password: "ExistingPassword123!",
      },
    });
    assert.equal(signup.status, 201);
    const existingUserId = signup.data.user._id;

    const profForm = new FormData();
    profForm.append("fullName", "Seneca Existing");
    profForm.append("penName", "Stoic Pen");
    profForm.append("preferredAuthorIdentity", "pen");
    profForm.append("bio", "Preserved bio before linking.");
    const profUpdate = await apiFetch("/api/me/profile", {
      method: "PATCH",
      jar: seedJar,
      body: profForm,
    });
    assert.equal(profUpdate.status, 200);

    const postForm = new FormData();
    postForm.append("title", "Essay Before Google Link");
    postForm.append("body", "This essay must survive account linking without any changes.");
    postForm.append("theme", "everyday-life");
    postForm.append("status", "published");
    const createdPost = await apiFetch("/api/posts", {
      method: "POST",
      jar: seedJar,
      body: postForm,
    });
    assert.equal(createdPost.status, 201);
    const postId = createdPost.data.post._id;

    const bookmarkRes = await apiFetch(`/api/posts/${postId}/bookmark`, {
      method: "POST",
      jar: seedJar,
    });
    assert.equal(bookmarkRes.status, 200);

    const commentRes = await apiFetch(`/api/posts/${postId}/comments`, {
      method: "POST",
      jar: seedJar,
      body: { content: "My preserved reflection comment." },
    });
    assert.equal(commentRes.status, 201);

    // Log out before initiating Google Sign-In collision
    await apiFetch("/api/auth/logout", { method: "POST", jar: seedJar });
    assert.equal(seedJar.get("token"), "");

    // Trigger Google Sign-In with matching verified email
    const linkJar = makeCookieJar();
    const startRes = await rawGetManual("/api/auth/google?next=%2Fuser%2Fdashboard", linkJar);
    assert.equal(startRes.status, 302);
    const state = new URL(startRes.location).searchParams.get("state");

    nextGoogleProfile = {
      sub: "google-sub-linked-seneca-555",
      email: "link-target@example.com",
      email_verified: true,
      name: "Seneca Google Profile",
      picture: "https://lh3.googleusercontent.com/a/seneca-photo",
    };

    const cbRes = await rawGetManual(
      `/api/auth/google/callback?code=code-link-1&state=${encodeURIComponent(state)}`,
      linkJar
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.location, /error=google_account_exists/);
    assert.match(cbRes.location, /link=google/);
    assert.match(cbRes.location, /next=%2Fuser%2Fdashboard/);
    assert.equal(linkJar.get("token"), "", "Must not auto-link or issue session before password verification");
    assert.ok(linkJar.get("ep_google_link"), "Signed HttpOnly linking cookie must be set");

    const linkStatus = await apiFetch("/api/auth/google/link/status", { jar: linkJar });
    assert.equal(linkStatus.status, 200);
    assert.equal(linkStatus.data.pending, true);
    assert.equal(linkStatus.data.email, "link-target@example.com");
    assert.equal(linkStatus.data.next, "/user/dashboard");
    assert.equal(linkStatus.data.googleId, undefined, "Raw googleId must never be exposed");

    // Wrong password returns 401 and keeps linking session intact for retry
    const badPwdRes = await apiFetch("/api/auth/google/link", {
      method: "POST",
      jar: linkJar,
      body: { password: "WrongPassword999!" },
    });
    assert.equal(badPwdRes.status, 401);
    assert.equal(linkJar.get("token"), "");
    assert.ok(linkJar.get("ep_google_link"), "Linking cookie must remain active after bad password");

    // Spoofed email in body is rejected
    const spoofEmailRes = await apiFetch("/api/auth/google/link", {
      method: "POST",
      jar: linkJar,
      body: {
        email: "someone-else@example.com",
        googleId: "attacker-google-id",
        password: "ExistingPassword123!",
      },
    });
    assert.equal(spoofEmailRes.status, 400);
    assert.equal(linkJar.get("token"), "");

    // Expired/tampered linking state returns 400 LINK_STATE_EXPIRED
    const expiredJar = makeCookieJar();
    const expiredPayload = Buffer.from(
      JSON.stringify({
        purpose: "google_link",
        nonce: "expired-nonce",
        googleId: "google-sub-linked-seneca-555",
        email: "link-target@example.com",
        profileImageURL: "/images/default.png",
        next: "/explore",
        exp: Date.now() - 60 * 1000,
      })
    ).toString("base64url");
    const linkKey = crypto
      .createHmac("sha256", getJwtSigningSecret())
      .update("ep-google-oauth-link-v1", "utf8")
      .digest();
    const expiredSig = crypto
      .createHmac("sha256", linkKey)
      .update(expiredPayload, "utf8")
      .digest("base64url");
    expiredJar.set("ep_google_link", `${expiredPayload}.${expiredSig}`);

    const expiredRes = await apiFetch("/api/auth/google/link", {
      method: "POST",
      jar: expiredJar,
      body: { password: "ExistingPassword123!" },
    });
    assert.equal(expiredRes.status, 400);
    assert.equal(expiredRes.data.code, "LINK_STATE_EXPIRED");
    assert.equal(expiredJar.get("token"), "");
    assert.equal(expiredJar.get("ep_google_link"), "", "Expired link cookie must be cleared");

    // Correct password links the verified Google account (ignoring any spoofed googleId in body)
    const usersBeforeCount = memoryStore.users.filter(
      (u) => u.email === "link-target@example.com"
    ).length;
    assert.equal(usersBeforeCount, 1);

    const linkOk = await apiFetch("/api/auth/google/link", {
      method: "POST",
      jar: linkJar,
      body: {
        password: "ExistingPassword123!",
        googleId: "attacker-ignored-google-id",
      },
    });
    assert.equal(linkOk.status, 200);
    assert.equal(linkOk.data.linked, true);
    assert.equal(linkOk.data.next, "/user/dashboard");
    assert.equal(linkOk.data.user._id, existingUserId);
    assert.equal(linkOk.data.user.penName, "Stoic Pen");
    assert.equal(linkOk.data.user.preferredAuthorIdentity, "pen");
    assert.equal(linkOk.data.user.bio, "Preserved bio before linking.");
    assert.equal(linkOk.data.user.googleId, undefined);
    assert.ok(linkJar.get("token"), "Session cookie must be issued after linking");
    assert.equal(linkJar.get("ep_google_link"), "", "Linking cookie must be cleared after success");

    // Confirm no duplicate account and exact stored googleId matches server-verified value
    const matchingUsers = memoryStore.users.filter(
      (u) => u.email === "link-target@example.com"
    );
    assert.equal(matchingUsers.length, 1);
    assert.equal(matchingUsers[0].googleId, "google-sub-linked-seneca-555");

    // Preserved writings, bookmarks, and comments
    const writingsAfter = await apiFetch("/api/me/writings", { jar: linkJar });
    assert.equal(writingsAfter.status, 200);
    assert.ok(writingsAfter.data.published.some((p) => p._id === postId));
    const bookmarksAfter = await apiFetch("/api/me/bookmarks", { jar: linkJar });
    assert.equal(bookmarksAfter.status, 200);
    assert.ok(bookmarksAfter.data.posts.some((p) => p._id === postId));
    const commentsAfter = await apiFetch(`/api/posts/${postId}/comments`);
    assert.equal(commentsAfter.status, 200);
    assert.ok(
      commentsAfter.data.comments.some((c) => c.content === "My preserved reflection comment.")
    );

    // Log out and confirm BOTH password login AND returning Google login work with same _id
    await apiFetch("/api/auth/logout", { method: "POST", jar: linkJar });

    const pwdAgain = await apiFetch("/api/auth/signin", {
      method: "POST",
      jar: linkJar,
      body: { email: "link-target@example.com", password: "ExistingPassword123!" },
    });
    assert.equal(pwdAgain.status, 200);
    assert.equal(pwdAgain.data.user._id, existingUserId);
    await apiFetch("/api/auth/logout", { method: "POST", jar: linkJar });

    const gStart2 = await rawGetManual("/api/auth/google?next=%2Fexplore", linkJar);
    const gState2 = new URL(gStart2.location).searchParams.get("state");
    const gCb2 = await rawGetManual(
      `/api/auth/google/callback?code=code-link-return&state=${encodeURIComponent(gState2)}`,
      linkJar
    );
    assert.equal(gCb2.status, 302);
    assert.equal(gCb2.location, "/explore");
    const gMe2 = await apiFetch("/api/auth/me", { jar: linkJar });
    assert.equal(gMe2.status, 200);
    assert.equal(gMe2.data.user._id, existingUserId);
    assert.equal(gMe2.data.user.penName, "Stoic Pen");

    // Duplicate googleId safety: cannot link already-linked Google ID onto a different account
    const otherSignup = await apiFetch("/api/auth/signup", {
      method: "POST",
      body: {
        fullName: "Second Local User",
        email: "second-local@example.com",
        password: "SecondPassword123!",
      },
    });
    assert.equal(otherSignup.status, 201);

    const dupJar = makeCookieJar();
    const dupPayload = Buffer.from(
      JSON.stringify({
        purpose: "google_link",
        nonce: "dup-nonce",
        googleId: "google-sub-linked-seneca-555",
        email: "second-local@example.com",
        profileImageURL: "/images/default.png",
        next: "/explore",
        exp: Date.now() + 5 * 60 * 1000,
      })
    ).toString("base64url");
    const dupSig = crypto
      .createHmac("sha256", linkKey)
      .update(dupPayload, "utf8")
      .digest("base64url");
    dupJar.set("ep_google_link", `${dupPayload}.${dupSig}`);

    const dupRes = await apiFetch("/api/auth/google/link", {
      method: "POST",
      jar: dupJar,
      body: { password: "SecondPassword123!" },
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.data.code, "DUPLICATE_GOOGLE_ID");
    assert.equal(dupJar.get("token"), "");
    assert.equal(dupJar.get("ep_google_link"), "");

    // Cancel endpoint clears pending link cookie
    const cancelLinkJar = makeCookieJar();
    cancelLinkJar.set("ep_google_link", `${dupPayload}.${dupSig}`);
    const cancelLinkRes = await apiFetch("/api/auth/google/link/cancel", {
      method: "POST",
      jar: cancelLinkJar,
    });
    assert.equal(cancelLinkRes.status, 200);
    assert.equal(cancelLinkJar.get("ep_google_link"), "");
  } finally {
    globalThis.fetch = origFetch;
    if (origClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = origClientId;
    if (origClientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
    if (origCallbackUrl === undefined) delete process.env.GOOGLE_CALLBACK_URL;
    else process.env.GOOGLE_CALLBACK_URL = origCallbackUrl;
  }
});

test("Password reset + resume Google account linking: single-use token, expiry, email failure handling, preserved data, and passwordless returning Google login", async () => {
  const crypto = require("node:crypto");
  const { memoryStore } = require("../services/memoryStore");
  const testIpHeaders = { "X-Forwarded-For": "198.51.100.10" };
  const t10Fetch = (pathname, opts = {}) =>
    apiFetch(pathname, {
      ...opts,
      headers: { ...testIpHeaders, ...(opts.headers || {}) },
    });
  const t10Get = (pathname, jar) => rawGetManual(pathname, jar, testIpHeaders);

  const origClientId = process.env.GOOGLE_CLIENT_ID;
  const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const origCallbackUrl = process.env.GOOGLE_CALLBACK_URL;
  const origResendKey = process.env.RESEND_API_KEY;
  const origEmailFrom = process.env.EMAIL_FROM;
  const origAppUrl = process.env.APP_URL;
  const origFetch = globalThis.fetch;

  const testClientId = "test-reset-link-client.apps.googleusercontent.com";
  const testClientSecret = "test-reset-link-secret-not-real";
  const testCallbackUrl = "https://everydayphilosophy.vercel.app/api/auth/google/callback";

  let lastSentEmail = null;
  let forceEmailFailure = false;
  let nextGoogleProfile = null;

  try {
    process.env.GOOGLE_CLIENT_ID = testClientId;
    process.env.GOOGLE_CLIENT_SECRET = testClientSecret;
    process.env.GOOGLE_CALLBACK_URL = testCallbackUrl;
    process.env.RESEND_API_KEY = "re_test_key_not_real";
    process.env.EMAIL_FROM = "Everyday Philosophy <no-reply@everydayphilosophy.app>";
    process.env.APP_URL = "https://everydayphilosophy.vercel.app";

    globalThis.fetch = async (url, options = {}) => {
      const target = String(url);
      if (target === "https://api.resend.com/emails") {
        if (forceEmailFailure) {
          return new Response(JSON.stringify({ message: "provider error" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        lastSentEmail = JSON.parse(String(options.body || "{}"));
        return new Response(JSON.stringify({ id: "email_test_123" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (target === "https://oauth2.googleapis.com/token") {
        const nowSec = Math.floor(Date.now() / 1000);
        return new Response(
          JSON.stringify({
            access_token: "test-reset-access-token",
            token_type: "Bearer",
            expires_in: 3600,
            id_token: buildFakeIdToken({
              iss: "https://accounts.google.com",
              aud: testClientId,
              exp: nowSec + 3600,
              sub: nextGoogleProfile.sub,
              email: nextGoogleProfile.email,
              email_verified: true,
              name: nextGoogleProfile.name,
              picture: nextGoogleProfile.picture,
            }),
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (target === "https://openidconnect.googleapis.com/v1/userinfo") {
        return new Response(JSON.stringify(nextGoogleProfile), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return origFetch(url, options);
    };

    // 1. Seed existing email/password account with pen name, bio, essay, comment & bookmark
    const jar = makeCookieJar();
    const signup = await t10Fetch("/api/auth/signup", {
      method: "POST",
      jar,
      body: {
        fullName: "Epictetus Forgot",
        email: "forgot-link@example.com",
        password: "OldForgottenPassword123!",
      },
    });
    assert.equal(signup.status, 201);
    const originalUserId = signup.data.user._id;

    const profForm = new FormData();
    profForm.append("fullName", "Epictetus Forgot");
    profForm.append("penName", "Quiet Discourses");
    profForm.append("preferredAuthorIdentity", "pen");
    profForm.append("bio", "Bio preserved across reset and Google link.");
    await t10Fetch("/api/me/profile", { method: "PATCH", jar, body: profForm });

    const postForm = new FormData();
    postForm.append("title", "Essay Surviving Reset");
    postForm.append("body", "Original essay preserved across reset and Google link.");
    postForm.append("theme", "everyday-life");
    postForm.append("status", "published");
    const postRes = await t10Fetch("/api/posts", { method: "POST", jar, body: postForm });
    const postId = postRes.data.post._id;
    await t10Fetch(`/api/posts/${postId}/bookmark`, { method: "POST", jar });
    await t10Fetch(`/api/posts/${postId}/comments`, {
      method: "POST",
      jar,
      body: { content: "Comment preserved across reset and link." },
    });
    await t10Fetch("/api/auth/logout", { method: "POST", jar });

    // 2. Anti-enumeration on unknown email (must return 200 generic message and send NO email)
    lastSentEmail = null;
    const unknownForgot = await t10Fetch("/api/auth/forgot-password", {
      method: "POST",
      body: { email: "does-not-exist@example.com" },
    });
    assert.equal(unknownForgot.status, 200);
    assert.equal(lastSentEmail, null);

    // 3. Simulate Google Sign-In collision -> sets ep_google_link cookie
    const startRes = await t10Get("/api/auth/google?next=%2Fuser%2Fdashboard", jar);
    const state = new URL(startRes.location).searchParams.get("state");
    nextGoogleProfile = {
      sub: "google-sub-epictetus-888",
      email: "forgot-link@example.com",
      email_verified: true,
      name: "Epictetus Google",
      picture: "https://lh3.googleusercontent.com/a/epictetus",
    };
    const cbRes = await t10Get(
      `/api/auth/google/callback?code=code-epictetus-1&state=${encodeURIComponent(state)}`,
      jar
    );
    assert.equal(cbRes.status, 302);
    assert.match(cbRes.location, /error=google_account_exists/);
    assert.ok(jar.get("ep_google_link"));

    // 4. Email delivery failure returns 502 and clears stored reset token (never fakes success)
    forceEmailFailure = true;
    const failedSend = await t10Fetch("/api/auth/forgot-password", {
      method: "POST",
      jar,
      body: { email: "forgot-link@example.com", link: "google", next: "/user/dashboard" },
    });
    assert.equal(failedSend.status, 502);
    assert.equal(failedSend.data.code, "EMAIL_DELIVERY_FAILED");
    const storedAfterFail = memoryStore.users.find((u) => String(u._id) === String(originalUserId));
    assert.equal(storedAfterFail.resetPasswordTokenHash, null);
    forceEmailFailure = false;

    // 4b. Expired reset token must be rejected by both validate and reset endpoints
    const expiredRawToken = crypto.randomBytes(32).toString("hex");
    storedAfterFail.resetPasswordTokenHash = crypto
      .createHash("sha256")
      .update(expiredRawToken, "utf8")
      .digest("hex");
    storedAfterFail.resetPasswordExpiresAt = new Date(Date.now() - 60 * 1000);
    const expiredValidate = await t10Fetch(
      `/api/auth/reset-password/validate?token=${encodeURIComponent(expiredRawToken)}`,
      { jar }
    );
    assert.equal(expiredValidate.status, 400);
    assert.equal(expiredValidate.data.valid, false);
    assert.equal(expiredValidate.data.code, "INVALID_OR_EXPIRED_TOKEN");
    const expiredReset = await t10Fetch("/api/auth/reset-password", {
      method: "POST",
      jar,
      body: { token: expiredRawToken, newPassword: "ExpiredAttemptPassword123!" },
    });
    assert.equal(expiredReset.status, 400);
    assert.equal(expiredReset.data.code, "INVALID_OR_EXPIRED_TOKEN");
    storedAfterFail.resetPasswordTokenHash = null;
    storedAfterFail.resetPasswordExpiresAt = null;

    // 5. Request valid password reset email while Google link cookie is active
    lastSentEmail = null;
    const forgotOk = await t10Fetch("/api/auth/forgot-password", {
      method: "POST",
      jar,
      body: { email: "forgot-link@example.com", link: "google", next: "/user/dashboard" },
    });
    assert.equal(forgotOk.status, 200);
    assert.ok(lastSentEmail, "Resend email must be sent");
    assert.deepEqual(lastSentEmail.to, ["forgot-link@example.com"]);
    const urlMatch = lastSentEmail.text.match(/https:\/\/everydayphilosophy\.vercel\.app\/user\/reset-password\?[^\s]+/);
    assert.ok(urlMatch, "Email must include single-use reset URL");
    const resetUrl = new URL(urlMatch[0]);
    assert.equal(resetUrl.searchParams.get("link"), "google");
    const rawResetToken = resetUrl.searchParams.get("token");
    assert.ok(rawResetToken && /^[a-f0-9]{64}$/.test(rawResetToken));

    // Stored token in DB must be hashed (never plaintext)
    const storedWithToken = memoryStore.users.find((u) => String(u._id) === String(originalUserId));
    assert.notEqual(storedWithToken.resetPasswordTokenHash, rawResetToken);
    assert.ok(storedWithToken.resetPasswordTokenHash);

    // 6. Validate token endpoint confirms valid + canResumeGoogleLink === true
    const validateOk = await t10Fetch(
      `/api/auth/reset-password/validate?token=${encodeURIComponent(rawResetToken)}`,
      { jar }
    );
    assert.equal(validateOk.status, 200);
    assert.equal(validateOk.data.valid, true);
    assert.equal(validateOk.data.canResumeGoogleLink, true);
    assert.equal(validateOk.data.email, "forgot-link@example.com");

    // Without matching ep_google_link cookie, canResumeGoogleLink must be false
    const validateNoLink = await t10Fetch(
      `/api/auth/reset-password/validate?token=${encodeURIComponent(rawResetToken)}`
    );
    assert.equal(validateNoLink.status, 200);
    assert.equal(validateNoLink.data.valid, true);
    assert.equal(validateNoLink.data.canResumeGoogleLink, false);

    // Invalid token rejected
    const badValidate = await t10Fetch("/api/auth/reset-password/validate?token=deadbeef");
    assert.equal(badValidate.status, 400);
    assert.equal(badValidate.data.valid, false);

    // 7. Reset password AND resume Google account linking in one secure step
    const resetOk = await t10Fetch("/api/auth/reset-password", {
      method: "POST",
      jar,
      body: {
        token: rawResetToken,
        newPassword: "BrandNewPassword456!",
        resumeGoogleLink: true,
      },
    });
    assert.equal(resetOk.status, 200);
    assert.equal(resetOk.data.passwordReset, true);
    assert.equal(resetOk.data.linked, true);
    assert.equal(resetOk.data.next, "/user/dashboard");
    assert.equal(resetOk.data.user._id, originalUserId);
    assert.equal(resetOk.data.user.penName, "Quiet Discourses");
    assert.equal(resetOk.data.user.preferredAuthorIdentity, "pen");
    assert.equal(resetOk.data.user.bio, "Bio preserved across reset and Google link.");
    assert.ok(jar.get("token"), "Session cookie must be issued after reset + link");
    assert.equal(jar.get("ep_google_link"), "", "Linking cookie must be cleared after completion");

    // 8. Reusing the single-use reset token MUST fail
    const reuseRes = await t10Fetch("/api/auth/reset-password", {
      method: "POST",
      body: { token: rawResetToken, newPassword: "AnotherPassword789!" },
    });
    assert.equal(reuseRes.status, 400);
    assert.equal(reuseRes.data.code, "INVALID_OR_EXPIRED_TOKEN");

    // 9. Verify preserved post, bookmark, comment & no duplicate user
    const matches = memoryStore.users.filter((u) => u.email === "forgot-link@example.com");
    assert.equal(matches.length, 1);
    const writings = await t10Fetch("/api/me/writings", { jar });
    assert.ok(writings.data.published.some((p) => p._id === postId));
    const bookmarks = await t10Fetch("/api/me/bookmarks", { jar });
    assert.ok(bookmarks.data.posts.some((p) => p._id === postId));
    const comments = await t10Fetch(`/api/posts/${postId}/comments`);
    assert.ok(comments.data.comments.some((c) => c.content === "Comment preserved across reset and link."));

    // 10. Old password fails, new password works, AND future Google sign-in works directly with NO password
    await t10Fetch("/api/auth/logout", { method: "POST", jar });
    const oldPwd = await t10Fetch("/api/auth/signin", {
      method: "POST",
      body: { email: "forgot-link@example.com", password: "OldForgottenPassword123!" },
    });
    assert.equal(oldPwd.status, 401);

    const newPwd = await t10Fetch("/api/auth/signin", {
      method: "POST",
      jar,
      body: { email: "forgot-link@example.com", password: "BrandNewPassword456!" },
    });
    assert.equal(newPwd.status, 200);
    assert.equal(newPwd.data.user._id, originalUserId);
    await t10Fetch("/api/auth/logout", { method: "POST", jar });

    const gStartDirect = await t10Get("/api/auth/google?next=%2Fexplore", jar);
    const gStateDirect = new URL(gStartDirect.location).searchParams.get("state");
    const gCbDirect = await t10Get(
      `/api/auth/google/callback?code=code-epictetus-return&state=${encodeURIComponent(gStateDirect)}`,
      jar
    );
    assert.equal(gCbDirect.status, 302);
    assert.equal(gCbDirect.location, "/explore");
    const gMeDirect = await t10Fetch("/api/auth/me", { jar });
    assert.equal(gMeDirect.status, 200);
    assert.equal(gMeDirect.data.user._id, originalUserId);
    assert.equal(gMeDirect.data.user.penName, "Quiet Discourses");
  } finally {
    globalThis.fetch = origFetch;
    if (origClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = origClientId;
    if (origClientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
    if (origCallbackUrl === undefined) delete process.env.GOOGLE_CALLBACK_URL;
    else process.env.GOOGLE_CALLBACK_URL = origCallbackUrl;
    if (origResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = origResendKey;
    if (origEmailFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = origEmailFrom;
    if (origAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = origAppUrl;
  }
});


