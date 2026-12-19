const crypto = require("crypto");
const mongoose = require("mongoose");

const DB_STATE_LABELS = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

function generateRequestId() {
  if (typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return crypto.randomBytes(16).toString("hex");
}

function sanitizeIncomingRequestId(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return "";
  return /^[a-zA-Z0-9._-]+$/.test(trimmed) ? trimmed : "";
}

function attachRequestId(req, res, next) {
  const incoming = sanitizeIncomingRequestId(req.headers["x-request-id"]);
  const requestId = incoming || generateRequestId();
  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  return next();
}

function getDbStateLabel() {
  return DB_STATE_LABELS[mongoose.connection.readyState] || "unknown";
}

function getCookieDiagnosticMeta(req, cookieName = "token") {
  const rawHeader =
    req && req.headers && typeof req.headers.cookie === "string"
      ? req.headers.cookie
      : "";
  if (!rawHeader) {
    return { cookiePresent: false, cookieCount: 0 };
  }
  const prefix = `${cookieName}=`;
  let count = 0;
  for (const part of rawHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix) && trimmed.slice(prefix.length).trim()) {
      count += 1;
    }
  }
  return { cookiePresent: count > 0, cookieCount: count };
}

function sanitizeEndpoint(req) {
  const raw = req && (req.originalUrl || req.url || req.path || "");
  if (typeof raw !== "string") return "";
  // Strip query string to avoid accidentally logging user search terms or tokens
  const pathOnly = raw.split("?")[0];
  return pathOnly.slice(0, 160);
}

/**
 * Logs strictly allowlisted non-sensitive diagnostic fields as a single-line JSON record.
 * Never logs passwords, JWTs, cookie values, emails, MongoDB URIs, or secrets.
 */
function logDiagnosticEvent(level, event, req, fields = {}) {
  const cookieMeta = getCookieDiagnosticMeta(req);
  const dbDiag = (req && req.dbDiag) || {};
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    requestId: req && req.requestId ? req.requestId : null,
    method: req && req.method ? req.method : null,
    endpoint: sanitizeEndpoint(req),
    cookiePresent: cookieMeta.cookiePresent,
    cookieCount: cookieMeta.cookieCount,
    dbReadyState: mongoose.connection.readyState,
    dbState: getDbStateLabel(),
  };

  if (typeof fields.dbConnectionAttempted === "boolean") {
    entry.dbConnectionAttempted = fields.dbConnectionAttempted;
  } else if (typeof dbDiag.attempted === "boolean") {
    entry.dbConnectionAttempted = dbDiag.attempted;
  }
  if (typeof fields.dbConnectionReused === "boolean") {
    entry.dbConnectionReused = fields.dbConnectionReused;
  } else if (typeof dbDiag.reused === "boolean") {
    entry.dbConnectionReused = dbDiag.reused;
  }
  if (typeof fields.dbConnectionOutcome === "string") {
    entry.dbConnectionOutcome = fields.dbConnectionOutcome;
  } else if (typeof dbDiag.outcome === "string") {
    entry.dbConnectionOutcome = dbDiag.outcome;
  }

  if (Number.isFinite(fields.status)) entry.status = fields.status;
  if (typeof fields.authResult === "string") entry.authResult = fields.authResult;
  if (typeof fields.stage === "string") entry.stage = fields.stage;
  if (typeof fields.errorCategory === "string") {
    entry.errorCategory = fields.errorCategory;
  }
  if (Number.isFinite(fields.uploadBytes)) entry.uploadBytes = fields.uploadBytes;
  if (typeof fields.uploadMime === "string") entry.uploadMime = fields.uploadMime;
  if (typeof fields.rollbackOk === "boolean") entry.rollbackOk = fields.rollbackOk;

  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error("[EP_DIAG]", line);
  } else if (level === "warn") {
    console.warn("[EP_DIAG]", line);
  } else {
    console.log("[EP_DIAG]", line);
  }
}

module.exports = {
  attachRequestId,
  getDbStateLabel,
  getCookieDiagnosticMeta,
  logDiagnosticEvent,
};
