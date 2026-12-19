const mongoose = require("mongoose");
const {
  seedEditorialContent,
  migrateExistingVotes,
} = require("./seedEditorialContent");

mongoose.set("bufferCommands", false);

const CACHE_KEY = "__epMongooseCache";
if (!globalThis[CACHE_KEY]) {
  globalThis[CACHE_KEY] = {
    conn: null,
    promise: null,
    seedPromise: null,
    seeded: false,
    hasEstablishedDbConnection: false,
    listenersAttached: false,
  };
}

const cache = globalThis[CACHE_KEY];

function isProductionEnv() {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  );
}

function normalizeMongoUri(raw) {
  if (typeof raw !== "string") return "";
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function isMongoScheme(uri) {
  return /^mongodb(\+srv)?:\/\//i.test(uri);
}

function isLocalMongoUri(uri) {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|\?|$)/i.test(
    uri
  );
}

function resolveMongoConnectionConfig() {
  const candidates = [
    { name: "MONGO_URL", uri: normalizeMongoUri(process.env.MONGO_URL) },
    { name: "MONGODB_URI", uri: normalizeMongoUri(process.env.MONGODB_URI) },
    { name: "MONGO_URI", uri: normalizeMongoUri(process.env.MONGO_URI) },
    { name: "ATLAS_URI", uri: normalizeMongoUri(process.env.ATLAS_URI) },
    { name: "DATABASE_URL", uri: normalizeMongoUri(process.env.DATABASE_URL) },
  ].filter((entry) => entry.uri && isMongoScheme(entry.uri));

  // Prefer remote MongoDB Atlas URIs ahead of local 127.0.0.1 / localhost URIs
  const remoteEntry = candidates.find(
    (entry) => /^mongodb\+srv:\/\//i.test(entry.uri) || !isLocalMongoUri(entry.uri)
  );
  const selected = remoteEntry
    ? { ...remoteEntry, isLocal: false }
    : candidates.length > 0
      ? { ...candidates[0], isLocal: true }
      : null;

  if (selected && candidates.length > 1 && !cache.hasWarnedMultipleMongoUris) {
    const distinctCount = new Set(candidates.map((c) => c.uri)).size;
    if (distinctCount > 1) {
      cache.hasWarnedMultipleMongoUris = true;
      const otherNames = candidates
        .filter((c) => c.name !== selected.name)
        .map((c) => c.name)
        .join(", ");
      console.warn(
        `[MongoDB] Multiple conflicting URI environment variables detected (${otherNames}). Using ${selected.name}.`
      );
    }
  }

  return selected;
}

function buildAtlasConnectOptions(isLocal) {
  const options = {
    serverSelectionTimeoutMS: isLocal ? 2000 : 10000,
    connectTimeoutMS: isLocal ? 2000 : 10000,
    socketTimeoutMS: 20000,
    heartbeatFrequencyMS: isLocal ? 10000 : 10000,
    maxIdleTimeMS: isLocal ? 30000 : 60000,
    maxPoolSize: isLocal ? 5 : 5,
    minPoolSize: 0,
  };
  if (
    typeof process.env.MONGO_DB_NAME === "string" &&
    process.env.MONGO_DB_NAME.trim()
  ) {
    options.dbName = process.env.MONGO_DB_NAME.trim();
  }
  return options;
}

class DatabaseUnavailableError extends Error {
  constructor(message, { code = "DB_UNAVAILABLE", status = 503, cause } = {}) {
    super(message);
    this.name = "DatabaseUnavailableError";
    this.code = code;
    this.status = status;
    this.isDatabaseUnavailable = true;
    if (cause) {
      this.cause = cause;
    }
  }
}

function formatSafeDbErrorMessage(err) {
  const raw = err && typeof err.message === "string" ? err.message : "";
  const lower = raw.toLowerCase();

  if (
    lower.includes("authentication failed") ||
    lower.includes("bad auth") ||
    (err && (err.code === 18 || err.code === 8000))
  ) {
    return "Database connection failed: MongoDB authentication was rejected.";
  }
  if (
    lower.includes("enotfound") ||
    lower.includes("querysrv") ||
    lower.includes("econnrefused")
  ) {
    return "Database connection failed: unable to reach the MongoDB cluster. Verify the connection string and cluster status.";
  }
  if (
    lower.includes("server selection timed out") ||
    lower.includes("timed out") ||
    lower.includes("etimedout")
  ) {
    return "Database connection timed out while reaching MongoDB Atlas. Check cluster status and network access allowlist.";
  }
  return "Database service is temporarily unavailable. Please try again shortly.";
}

const TRANSIENT_MONGO_CODES = new Set([
  6, // HostUnreachable
  7, // HostNotFound
  18, // AuthenticationFailed
  89, // NetworkTimeout
  91, // ShutdownInProgress
  189, // PrimarySteppedDown
  8000, // AtlasError (auth/cluster access)
  9001, // SocketException
  10107, // NotWritablePrimary
  11600, // InterruptedAtShutdown
  11602, // InterruptedDueToReplStateChange
  13435, // NotPrimaryNoSecondaryOk
  13436, // NotPrimaryOrSecondary
]);

function isDatabaseUnavailableError(err) {
  if (!err) return false;
  if (err.isDatabaseUnavailable === true || err.name === "DatabaseUnavailableError") {
    return true;
  }
  const name = typeof err.name === "string" ? err.name : "";
  const message = typeof err.message === "string" ? err.message : "";
  const code = typeof err.code === "number" ? err.code : -1;
  return (
    TRANSIENT_MONGO_CODES.has(code) ||
    name === "MongooseError" ||
    name === "MongooseServerSelectionError" ||
    name === "MongoNetworkError" ||
    name === "MongoNetworkTimeoutError" ||
    name === "MongoServerSelectionError" ||
    name === "MongoNotConnectedError" ||
    name === "MongoExpiredSessionError" ||
    message.includes("buffering timed out") ||
    message.includes("Client must be connected") ||
    message.includes("Topology is closed") ||
    message.includes("Connection is closed") ||
    message.includes("authentication failed") ||
    message.includes("bad auth")
  );
}

function attachConnectionListeners() {
  if (cache.listenersAttached) return;
  cache.listenersAttached = true;

  mongoose.connection.on("error", (err) => {
    if (!cache.hasEstablishedDbConnection) return;
    console.warn(
      "[MongoDB Atlas] Runtime connection issue:",
      err && err.name ? err.name : "ConnectionError"
    );
  });

  mongoose.connection.on("disconnected", () => {
    cache.conn = null;
    // Only clear cache.promise if no fresh connection attempt is currently in flight
    if (mongoose.connection.readyState !== 2) {
      cache.promise = null;
    }
    if (cache.hasEstablishedDbConnection) {
      console.warn("[MongoDB Atlas] Disconnected from cluster.");
    }
  });
}

function ensureBootstrapSeed({ awaitResult = false } = {}) {
  if (cache.seeded) {
    return Promise.resolve({ skipped: true });
  }
  if (cache.seedPromise) {
    return awaitResult ? cache.seedPromise : Promise.resolve({ pending: true });
  }

  const shouldAutoSeed = process.env.SKIP_EDITORIAL_SEED !== "true";
  const task = shouldAutoSeed
    ? seedEditorialContent({ quiet: false }).catch((err) => {
        console.warn(
          "[Everyday Philosophy Seed] Startup seed skipped:",
          err && err.message ? err.message : err
        );
        return null;
      })
    : migrateExistingVotes({ quiet: false }).catch((err) => {
        console.warn(
          "[Everyday Philosophy Migration] Vote migration skipped:",
          err && err.message ? err.message : err
        );
        return null;
      });

  cache.seedPromise = task
    .then((result) => {
      if (result) {
        cache.seeded = true;
      } else {
        cache.seedPromise = null;
      }
      return result;
    })
    .catch(() => {
      cache.seedPromise = null;
      return null;
    });

  return awaitResult ? cache.seedPromise : Promise.resolve({ pending: true });
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

function formatSafeErrorCategory(err) {
  const raw = err && typeof err.message === "string" ? err.message.toLowerCase() : "";
  if (
    raw.includes("authentication failed") ||
    raw.includes("bad auth") ||
    (err && (err.code === 18 || err.code === 8000))
  ) {
    return "DB_AUTH_FAILED";
  }
  if (raw.includes("timed out") || raw.includes("etimedout")) {
    return "DB_TIMEOUT";
  }
  if (raw.includes("enotfound") || raw.includes("querysrv")) {
    return "DB_DNS_ERROR";
  }
  return "DB_CONNECTION_FAILED";
}

function waitForDisconnectComplete(timeoutMs = 1500) {
  if (mongoose.connection.readyState !== 3) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      mongoose.connection.removeListener("disconnected", onDone);
      resolve();
    }, timeoutMs);
    function onDone() {
      clearTimeout(timer);
      resolve();
    }
    mongoose.connection.once("disconnected", onDone);
  });
}

/**
 * Ensures MongoDB Atlas is connected before handling database-backed requests.
 * Reuses the active connection across warm Vercel serverless invocations.
 * Never falls back to in-memory storage when NODE_ENV === "production".
 */
async function ensureDatabaseConnection({ waitForSeed = false, _retried = false } = {}) {
  attachConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    cache.conn = mongoose.connection;
    return {
      mode: "mongodb",
      connection: mongoose.connection,
      readyState: 1,
      attempted: false,
      reused: true,
      outcome: "reused",
    };
  }

  const isProduction = isProductionEnv();
  const mongoConfig = resolveMongoConnectionConfig();

  if (!mongoConfig) {
    if (isProduction) {
      throw new DatabaseUnavailableError(
        "Database configuration error: MONGO_URL must be configured in production.",
        { code: "DB_MISSING_CONFIG", status: 503 }
      );
    }
    if (!cache.hasLoggedMemoryNotice) {
      cache.hasLoggedMemoryNotice = true;
      console.log(
        "[Everyday Philosophy] MONGO_URL not set — running with local file-backed persistence (.data/store.json)."
      );
    }
    if (process.env.SKIP_EDITORIAL_SEED !== "true" && !cache.seeded) {
      await ensureBootstrapSeed({ awaitResult: true });
    }
    return {
      mode: "memory",
      connection: null,
      readyState: mongoose.connection.readyState,
      attempted: false,
      reused: false,
      outcome: "memory",
    };
  }

  const wasPreviouslyConnected = Boolean(cache.hasEstablishedDbConnection);
  let attempted = false;

  if (!cache.promise) {
    attempted = true;
    if (mongoose.connection.readyState === 3) {
      await waitForDisconnectComplete();
      if (mongoose.connection.readyState === 1) {
        cache.conn = mongoose.connection;
        return {
          mode: "mongodb",
          connection: mongoose.connection,
          readyState: 1,
          attempted: false,
          reused: true,
          outcome: "reused",
        };
      }
    }

    const connectAttempt = mongoose
      .connect(mongoConfig.uri, buildAtlasConnectOptions(mongoConfig.isLocal))
      .then((mongooseInstance) => {
        cache.hasEstablishedDbConnection = true;
        cache.conn = mongooseInstance.connection;
        const dbName = mongooseInstance.connection.name || "default";
        const label = mongoConfig.isLocal ? "MongoDB (local)" : "MongoDB Atlas";
        const action = wasPreviouslyConnected ? "Reconnected" : "Connected";
        console.log(
          `${label} ${action} via ${mongoConfig.name} (db: ${dbName})`
        );
        return mongooseInstance.connection;
      })
      .catch(async (err) => {
        if (cache.promise === connectAttempt) {
          cache.conn = null;
          cache.promise = null;
          // Only clean up when this attempt owns the cache and the socket is not healthy
          if (mongoose.connection.readyState === 2) {
            await mongoose.disconnect().catch(() => {});
          }
        }
        throw err;
      });

    cache.promise = connectAttempt;
  }

  try {
    const connection = await cache.promise;
    // Guard against stale resolved promises whose connection closed mid-flight
    if (!connection || mongoose.connection.readyState !== 1) {
      cache.conn = null;
      cache.promise = null;
      if (!_retried) {
        return ensureDatabaseConnection({ waitForSeed, _retried: true });
      }
      throw new DatabaseUnavailableError(
        "Database service is temporarily unavailable. Please try again shortly.",
        { code: "DB_DISCONNECTED", status: 503 }
      );
    }
    return {
      mode: "mongodb",
      connection,
      readyState: mongoose.connection.readyState,
      attempted,
      reused: !attempted,
      outcome: attempted
        ? wasPreviouslyConnected
          ? "reconnected"
          : "connected"
        : "reused_inflight",
    };
  } catch (err) {
    if (err && err.isDatabaseUnavailable) {
      throw err;
    }
    cache.conn = null;
    cache.promise = null;
    if (isProduction) {
      const errorCode = formatSafeErrorCategory(err);
      console.error(
        `[MongoDB Atlas] Connection failed in production (${errorCode}).`
      );
      throw new DatabaseUnavailableError(formatSafeDbErrorMessage(err), {
        code: errorCode,
        status: 503,
        cause: err,
      });
    }

    if (!cache.hasLoggedFallbackNotice) {
      cache.hasLoggedFallbackNotice = true;
      if (mongoConfig.isLocal) {
        console.log(
          `[Everyday Philosophy] ${mongoConfig.name} points to localhost (no local MongoDB running) — using local file-backed fallback.`
        );
      } else {
        console.log(
          `[Everyday Philosophy] Could not reach MongoDB Atlas via ${mongoConfig.name} — using local file-backed fallback.`
        );
      }
    }
    if (process.env.SKIP_EDITORIAL_SEED !== "true" && !cache.seeded) {
      await ensureBootstrapSeed({ awaitResult: true });
    }
    return {
      mode: "memory",
      connection: null,
      readyState: mongoose.connection.readyState,
      attempted,
      reused: false,
      outcome: "memory",
    };
  }
}

module.exports = {
  resolveMongoConnectionConfig,
  ensureDatabaseConnection,
  ensureBootstrapSeed,
  isDatabaseConnected,
  isDatabaseUnavailableError,
  DatabaseUnavailableError,
  isProductionEnv,
};
