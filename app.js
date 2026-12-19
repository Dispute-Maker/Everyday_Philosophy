require("dotenv").config();
const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");

// Validate JWT secret configuration on startup (fails fast in production if missing/weak)
require("./services/authentication");

const {
  ensureDatabaseConnection,
  isDatabaseUnavailableError,
  DatabaseUnavailableError,
  isProductionEnv,
} = require("./services/database");
const apiRoute = require("./routes/api");
const userRoute = require("./routes/user");
const blogRoute = require("./routes/blog");
const MediaAsset = require("./models/mediaAsset");
const {
  checkForAuthenticationCookie,
} = require("./middleware/authentication");
const { clearAuthCookies } = require("./services/authentication");
const { expectsJsonResponse } = require("./services/storyHelpers");
const {
  attachRequestId,
  logDiagnosticEvent,
} = require("./services/observability");

const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = isProductionEnv();

function createDatabaseMiddleware() {
  return async function ensureDbReady(req, res, next) {
    try {
      const dbStatus = await ensureDatabaseConnection();
      req.dbDiag = {
        attempted: Boolean(dbStatus && dbStatus.attempted),
        reused: Boolean(dbStatus && dbStatus.reused),
        outcome: dbStatus && dbStatus.outcome ? dbStatus.outcome : "unknown",
      };
      return next();
    } catch (err) {
      req.dbDiag = {
        attempted: true,
        reused: false,
        outcome: "failed",
      };
      if (isDatabaseUnavailableError(err)) {
        return next(err);
      }
      return next(
        new DatabaseUnavailableError(
          "Database service is temporarily unavailable. Please try again shortly.",
          { cause: err }
        )
      );
    }
  };
}

function appErrorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err && err.type === "entity.too.large") {
    logDiagnosticEvent("warn", "payload_too_large", req, {
      status: 413,
      stage: "body_parser",
      errorCategory: "PAYLOAD_TOO_LARGE",
    });
    if (expectsJsonResponse(req)) {
      return res.status(413).json({
        error: "Request payload is too large. Please keep uploads under 4 MB.",
      });
    }
    return res.status(413).send("Request payload is too large.");
  }

  if (isDatabaseUnavailableError(err)) {
    const safeMessage =
      err && err.isDatabaseUnavailable && err.message
        ? err.message
        : "Database service is temporarily unavailable. Please try again shortly.";
    logDiagnosticEvent("warn", "db_unavailable_response", req, {
      status: 503,
      authResult: req.authDiagnostic || "unknown",
      stage: "request_handler",
      errorCategory: err.code || err.name || "DB_UNAVAILABLE",
    });
    if (expectsJsonResponse(req) || req.method !== "GET") {
      return res.status(503).json({ error: safeMessage });
    }
    return res.status(503).send(safeMessage);
  }

  logDiagnosticEvent("error", "unhandled_error", req, {
    status: 500,
    authResult: req.authDiagnostic || "unknown",
    stage: "request_handler",
    errorCategory: err && err.name ? err.name : "Error",
  });

  if (!IS_PRODUCTION) {
    console.error(err);
  }

  if (expectsJsonResponse(req)) {
    return res.status(500).json({ error: "Internal Server Error" });
  }
  return res.status(500).send("Internal Server Error");
}

function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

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

  const ensureDbReady = createDatabaseMiddleware();
  const authCookieMiddleware = checkForAuthenticationCookie("token");

  // Serve uploaded images from local disk cache first, then fallback to persistent MongoDB MediaAsset
  app.use("/uploads", attachRequestId);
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

  app.get("/uploads/:filename", ensureDbReady, async (req, res, next) => {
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
  app.use("/uploads", appErrorHandler);

  // Serve favicon directly to avoid slow 404 requests from browsers
  app.get("/favicon.ico", (req, res) => {
    const iconPath = path.resolve(
      "./public/images/editorial/everyday-philosophy-mark.svg"
    );
    res.setHeader("Content-Type", "image/svg+xml");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.sendFile(iconPath, (err) => {
      if (err && !res.headersSent) {
        res.status(204).end();
      }
    });
  });

  // Serve static public assets (illustrations, default avatar, favicon) without auto-serving index.html
  app.use(
    express.static(path.resolve("./public"), {
      dotfiles: "ignore",
      index: false,
    })
  );

  // Primary REST API for React SPA (ensures MongoDB is ready BEFORE cookie lookup or route handlers)
  app.use(
    "/api",
    attachRequestId,
    (req, res, next) => {
      res.setHeader("Vary", "Cookie");
      if (
        req.method !== "GET" ||
        req.path.startsWith("/auth/") ||
        req.path.startsWith("/me/") ||
        req.path.startsWith("/admin/")
      ) {
        res.setHeader(
          "Cache-Control",
          "no-store, no-cache, must-revalidate, private"
        );
        res.setHeader("Pragma", "no-cache");
      }
      return next();
    },
    ensureDbReady,
    authCookieMiddleware,
    (req, res, next) => {
      if (req.user) {
        res.setHeader(
          "Cache-Control",
          "no-store, no-cache, must-revalidate, private"
        );
        res.setHeader("Pragma", "no-cache");
      }
      return next();
    },
    apiRoute,
    (req, res) => {
      return res.status(404).json({ error: "Not found" });
    },
    appErrorHandler
  );

  // Compatibility GET /user/logout + POST legacy endpoints
  app.get("/user/logout", (req, res) => {
    clearAuthCookies(res, req);
    return res.redirect("/");
  });

  app.use(
    "/user",
    (req, res, next) => {
      if (req.method === "GET") return next();
      return ensureDbReady(req, res, (err) => {
        if (err) return next(err);
        return authCookieMiddleware(req, res, (authErr) => {
          if (authErr) return next(authErr);
          return userRoute(req, res, next);
        });
      });
    },
    appErrorHandler
  );

  app.use(
    "/blog",
    (req, res, next) => {
      if (req.method === "GET") return next();
      return ensureDbReady(req, res, (err) => {
        if (err) return next(err);
        return authCookieMiddleware(req, res, (authErr) => {
          if (authErr) return next(authErr);
          return blogRoute(req, res, next);
        });
      });
    },
    appErrorHandler
  );

  return app;
}

const app = createApp();
let standaloneConfigured = false;

async function startServer() {
  // Eagerly establish the MongoDB connection on standalone startup
  try {
    await ensureDatabaseConnection({ waitForSeed: false });
  } catch (err) {
    if (IS_PRODUCTION) {
      console.error(
        "FATAL: Failed to connect to MongoDB Atlas in production:",
        err && err.message ? err.message : err
      );
      process.exit(1);
    }
  }

  if (!standaloneConfigured) {
    standaloneConfigured = true;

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

    app.use(appErrorHandler);
  }

  return new Promise((resolve) => {
    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server Started at PORT:${PORT}`);
      resolve(server);
    });
  });
}

app.createApp = createApp;
app.ensureDatabaseConnection = ensureDatabaseConnection;
app.appErrorHandler = appErrorHandler;
app.startServer = startServer;

if (require.main === module) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}

module.exports = app;
