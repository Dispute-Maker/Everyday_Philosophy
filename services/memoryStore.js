const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { randomBytes } = require("crypto");

const DATA_DIR = path.resolve(process.env.EP_DATA_DIR || "./.data");
const STORE_FILE = path.join(DATA_DIR, "store.json");

const COLLECTIONS = [
  "themes",
  "users",
  "blogs",
  "comments",
  "votes",
  "reports",
  "mediaAssets",
];

// File-backed fallback store used automatically when MongoDB is not connected
const memoryStore = {
  themes: [],
  users: [],
  blogs: [],
  comments: [],
  votes: [],
  reports: [],
  mediaAssets: [],
};

function reviveDate(value) {
  if (typeof value !== "string") return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed;
}

function hydrateDates(doc) {
  if (!doc || typeof doc !== "object") return doc;
  const copy = { ...doc };
  for (const key of ["createdAt", "updatedAt", "reviewedAt"]) {
    if (copy[key]) {
      copy[key] = reviveDate(copy[key]);
    }
  }
  return copy;
}

function isProduction() {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  );
}

function loadStoreFromDisk() {
  if (isProduction()) return;
  try {
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = fs.readFileSync(STORE_FILE, "utf8");
    if (!raw || !raw.trim()) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;

    for (const key of COLLECTIONS) {
      if (Array.isArray(parsed[key])) {
        if (key === "mediaAssets") {
          memoryStore.mediaAssets = parsed.mediaAssets
            .filter((item) => item && typeof item === "object")
            .map((item) => ({
              ...hydrateDates(item),
              data:
                typeof item.dataBase64 === "string"
                  ? Buffer.from(item.dataBase64, "base64")
                  : Buffer.isBuffer(item.data)
                    ? item.data
                    : Buffer.alloc(0),
            }))
            .map(({ dataBase64: _dropped, ...rest }) => rest);
        } else {
          memoryStore[key] = parsed[key]
            .filter((item) => item && typeof item === "object")
            .map(hydrateDates);
        }
      }
    }
  } catch (err) {
    console.warn(
      "[Everyday Philosophy] Could not load persisted store; starting fresh:",
      err && err.message ? err.message : err
    );
  }
}

function persistMemoryStore() {
  if (isProduction()) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const serializable = {
      themes: memoryStore.themes,
      users: memoryStore.users,
      blogs: memoryStore.blogs,
      comments: memoryStore.comments,
      votes: memoryStore.votes,
      reports: memoryStore.reports,
      mediaAssets: memoryStore.mediaAssets.map((asset) => {
        const { data, ...rest } = asset;
        const buf = Buffer.isBuffer(data)
          ? data
          : data
            ? Buffer.from(data)
            : Buffer.alloc(0);
        return {
          ...rest,
          dataBase64: buf.toString("base64"),
        };
      }),
    };
    const tmpFile = `${STORE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(serializable, null, 2), "utf8");
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.warn(
      "[Everyday Philosophy] Failed to persist local store:",
      err && err.message ? err.message : err
    );
  }
}

loadStoreFromDisk();

function createDbDisconnectedError() {
  const err = new Error(
    "Database service is temporarily unavailable. Please try again shortly."
  );
  err.name = "DatabaseUnavailableError";
  err.code = "DB_DISCONNECTED";
  err.status = 503;
  err.isDatabaseUnavailable = true;
  return err;
}

function isDbConnected() {
  if (mongoose.connection.readyState === 1) {
    return true;
  }
  if (isProduction()) {
    throw createDbDisconnectedError();
  }
  return false;
}

function generateId() {
  return randomBytes(12).toString("hex");
}

module.exports = {
  memoryStore,
  isDbConnected,
  isProduction,
  generateId,
  persistMemoryStore,
  STORE_FILE,
};
