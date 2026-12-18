require("dotenv").config();
const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");

// Validate JWT secret configuration on startup (fails fast in production if missing/weak)
require("./services/authentication");

const apiRoute = require("./routes/api");
const userRoute = require("./routes/user");
const blogRoute = require("./routes/blog");
const MediaAsset = require("./models/mediaAsset");
const {
  checkForAuthenticationCookie,
} = require("./middleware/authentication");
const { getClearCookieOptions } = require("./services/authentication");
const { expectsJsonResponse } = require("./services/storyHelpers");
const {
  seedEditorialContent,
  migrateExistingVotes,
} = require("./services/seedEditorialContent");

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === "production";

app.set("trust proxy", 1);
app.disable("x-powered-by");

mongoose.set("bufferCommands", false);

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
  if (remoteEntry) {
    return { ...remoteEntry, isLocal: false };
  }
  if (candidates.length > 0) {
    return { ...candidates[0], isLocal: true };
  }
  return null;
}

const mongoConfig = resolveMongoConnectionConfig();
const SHOULD_AUTO_SEED = process.env.SKIP_EDITORIAL_SEED !== "true";

function buildAtlasConnectOptions(isLocal) {
  const options = {
    serverSelectionTimeoutMS: isLocal ? 2000 : 10000,
    maxPoolSize: 10,
  };
  if (
    typeof process.env.MONGO_DB_NAME === "string" &&
    process.env.MONGO_DB_NAME.trim()
  ) {
    options.dbName = process.env.MONGO_DB_NAME.trim();
  }
  return options;
}

function runStartupBootstrap() {
  if (SHOULD_AUTO_SEED) {
    seedEditorialContent({ quiet: false }).catch((err) => {
      console.warn(
        "[Everyday Philosophy Seed] Startup seed skipped:",
        err.message || err
      );
    });
  } else {
    migrateExistingVotes({ quiet: false }).catch((err) => {
      console.warn(
        "[Everyday Philosophy Migration] Vote migration skipped:",
        err.message || err
      );
    });
  }
}

let hasEstablishedDbConnection = false;

mongoose.connection.on("error", (err) => {
  if (!hasEstablishedDbConnection) return;
  console.warn(
    "[MongoDB Atlas] Runtime connection issue:",
    err && err.message ? err.message : "Unknown issue"
  );
});

mongoose.connection.on("disconnected", () => {
  if (hasEstablishedDbConnection) {
    console.warn("[MongoDB Atlas] Disconnected from cluster.");
  }
});

if (mongoConfig) {
  mongoose
    .connect(mongoConfig.uri, buildAtlasConnectOptions(mongoConfig.isLocal))
    .then(() => {
      hasEstablishedDbConnection = true;
      const dbName = mongoose.connection.name || "default";
      const label = mongoConfig.isLocal ? "MongoDB (local)" : "MongoDB Atlas";
      console.log(`${label} Connected via ${mongoConfig.name} (db: ${dbName})`);
      runStartupBootstrap();
    })
    .catch(async (err) => {
      await mongoose.disconnect().catch(() => {});
      if (IS_PRODUCTION) {
        console.error(
          "FATAL: Failed to connect to MongoDB Atlas in production:",
          err.message
        );
        process.exit(1);
      }
      if (mongoConfig.isLocal) {
        console.log(
          `[Everyday Philosophy] ${mongoConfig.name} points to localhost (no local MongoDB running) — using in-memory fallback. Set ${mongoConfig.name} to a MongoDB Atlas mongodb+srv:// URI for cloud persistence.`
        );
      } else {
        console.log(
          `[Everyday Philosophy] Could not reach MongoDB Atlas via ${mongoConfig.name} (${err.message}) — using in-memory fallback.`
        );
      }
      runStartupBootstrap();
    });
} else if (IS_PRODUCTION) {
  console.error(
    "FATAL: MONGO_URL (or MONGODB_URI) must be set when NODE_ENV=production."
  );
  process.exit(1);
} else {
  console.log(
    "[Everyday Philosophy] MONGO_URL not set — running with local file-backed persistence (.data/store.json)."
  );
  runStartupBootstrap();
}

// Baseline security headers (iframe-compatible for preview and production)
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      IS_PRODUCTION
        ? "script-src 'self' https://cdn.jsdelivr.net"
        : "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      IS_PRODUCTION ? "connect-src 'self'" : "connect-src 'self' ws: wss:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ")
  );
  if (
    IS_PRODUCTION &&
    (req.secure || req.headers["x-forwarded-proto"] === "https")
  ) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=15552000; includeSubDomains"
    );
  }
  return next();
});

app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use(checkForAuthenticationCookie("token"));

// Serve uploaded images from local disk cache first, then fallback to persistent MongoDB MediaAsset
app.use(
  "/uploads",
  express.static(path.resolve("./public/uploads"), {
    dotfiles: "ignore",
    index: false,
    setHeaders(res) {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=604800");
    },
  })
);

app.get("/uploads/:filename", async (req, res, next) => {
  try {
    const safeFilename = path.basename(String(req.params.filename || ""));
    if (!safeFilename) {
      return res.status(404).end();
    }
    const asset = await MediaAsset.findByFilename(safeFilename);
    if (!asset || !asset.data) {
      return res.status(404).end();
    }
    const buffer = Buffer.isBuffer(asset.data)
      ? asset.data
      : Buffer.from(asset.data.buffer || asset.data);
    res.setHeader("Content-Type", asset.mimeType || "application/octet-stream");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=604800");
    return res.send(buffer);
  } catch (err) {
    return next(err);
  }
});

// Serve static public assets (illustrations, default avatar, favicon) without auto-serving index.html
app.use(
  express.static(path.resolve("./public"), {
    dotfiles: "ignore",
    index: false,
  })
);

// Primary REST API for React SPA
app.use("/api", apiRoute);
app.use("/api", (req, res) => {
  return res.status(404).json({ error: "Not found" });
});

// Compatibility GET /user/logout + POST legacy endpoints
app.get("/user/logout", (req, res) => {
  res.clearCookie("token", getClearCookieOptions(req));
  return res.redirect("/");
});

app.use("/user", (req, res, next) => {
  if (req.method === "GET") return next();
  return userRoute(req, res, next);
});

app.use("/blog", (req, res, next) => {
  if (req.method === "GET") return next();
  return blogRoute(req, res, next);
});

async function startServer() {
  if (IS_PRODUCTION) {
    const distPath = path.resolve("./dist");
    app.use(
      express.static(distPath, {
        dotfiles: "ignore",
        index: false,
      })
    );
    app.use((req, res, next) => {
      if (
        req.method === "GET" &&
        !req.path.startsWith("/api/") &&
        !req.path.startsWith("/uploads/")
      ) {
        return res.sendFile(path.join(distPath, "index.html"));
      }
      return next();
    });
  } else {
    const { createServer: createViteServer } = require("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.use((req, res) => {
    if (expectsJsonResponse(req)) {
      return res.status(404).json({ error: "Not found" });
    }
    return res.status(404).send("Page not found");
  });

  app.use((err, req, res, next) => {
    if (err && err.type === "entity.too.large") {
      if (expectsJsonResponse(req)) {
        return res.status(413).json({ error: "Request payload is too large." });
      }
      return res.status(413).send("Request payload is too large.");
    }

    if (
      err &&
      (err.name === "MongooseError" ||
        err.name === "MongoNetworkError" ||
        (err.message && err.message.includes("buffering timed out")))
    ) {
      console.warn("[Everyday Philosophy] Database unavailable:", err.message);
      if (expectsJsonResponse(req) || req.method !== "GET") {
        return res
          .status(503)
          .json({ error: "Service temporarily unavailable." });
      }
      return res
        .status(503)
        .send("Service is temporarily unavailable. Please try again shortly.");
    }

    if (IS_PRODUCTION) {
      console.error(
        "[Everyday Philosophy] Unhandled error:",
        err && err.message ? err.message : err
      );
    } else {
      console.error(err);
    }

    if (expectsJsonResponse(req)) {
      return res.status(500).json({ error: "Internal Server Error" });
    }
    return res.status(500).send("Internal Server Error");
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server Started at PORT:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
