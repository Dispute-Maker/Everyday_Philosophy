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
    maxPoolSize: 10,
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

function isDatabaseUnavailableError(err) {
  if (!err) return false;
  if (err.isDatabaseUnavailable === true || err.name === "DatabaseUnavailableError") {
    return true;
  }
  const name = typeof err.name === "string" ? err.name : "";
  const message = typeof err.message === "string" ? err.message : "";
  return (
    name === "MongooseError" ||
    name === "MongooseServerSelectionError" ||
    name === "MongoNetworkError" ||
    name === "MongoNetworkTimeoutError" ||
    name === "MongoServerSelectionError" ||
    name === "MongoNotConnectedError" ||
    name === "MongoExpiredSessionError" ||
    message.includes("buffering timed out") ||
    message.includes("Client must be connected") ||
    message.includes("Topology is closed")
  );
}

function attachConnectionListeners() {
  if (cache.listenersAttached) return;
  cache.listenersAttached = true;

  mongoose.connection.on("error", (err) => {
    if (!cache.hasEstablishedDbConnection) return;
    console.warn(
      "[MongoDB Atlas] Runtime connection issue:",
      err && err.message ? err.message : "Unknown issue"
    );
  });

  mongoose.connection.on("disconnected", () => {
    cache.conn = null;
    cache.promise = null;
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

/**
 * Ensures MongoDB Atlas is connected before handling database-backed requests.
 * Reuses the active connection across warm Vercel serverless invocations.
 * Never falls back to in-memory storage when NODE_ENV === "production".
 */
async function ensureDatabaseConnection({ waitForSeed = false } = {}) {
  attachConnectionListeners();

  if (mongoose.connection.readyState === 1) {
    cache.conn = mongoose.connection;
    return {
      mode: "mongodb",
      connection: mongoose.connection,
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
    return { mode: "memory", connection: null };
  }

  if (!cache.promise) {
    cache.promise = mongoose
      .connect(mongoConfig.uri, buildAtlasConnectOptions(mongoConfig.isLocal))
      .then((mongooseInstance) => {
        cache.hasEstablishedDbConnection = true;
        cache.conn = mongooseInstance.connection;
        const dbName = mongooseInstance.connection.name || "default";
        const label = mongoConfig.isLocal ? "MongoDB (local)" : "MongoDB Atlas";
        console.log(
          `${label} Connected via ${mongoConfig.name} (db: ${dbName})`
        );
        return mongooseInstance.connection;
      })
      .catch(async (err) => {
        cache.conn = null;
        cache.promise = null;
        await mongoose.disconnect().catch(() => {});
        throw err;
      });
  }

  try {
    const connection = await cache.promise;
    return { mode: "mongodb", connection };
  } catch (err) {
    cache.conn = null;
    cache.promise = null;
    if (isProduction) {
      console.error(
        "[MongoDB Atlas] Connection failed in production:",
        err && err.message ? err.message : err
      );
      throw new DatabaseUnavailableError(formatSafeDbErrorMessage(err), {
        code: "DB_CONNECTION_FAILED",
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
          `[Everyday Philosophy] Could not reach MongoDB Atlas via ${mongoConfig.name} (${err && err.message ? err.message : err}) — using local file-backed fallback.`
        );
      }
    }
    if (process.env.SKIP_EDITORIAL_SEED !== "true" && !cache.seeded) {
      await ensureBootstrapSeed({ awaitResult: true });
    }
    return { mode: "memory", connection: null };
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
