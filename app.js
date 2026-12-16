require("dotenv").config();
const path = require("path");
const express = require("express");
const mongoose = require("mongoose");
const cookieParser = require("cookie-parser");

// Validate JWT secret configuration on startup (fails fast in production if missing/weak)
require("./services/authentication");

const userRoute = require("./routes/user");
const blogRoute = require("./routes/blog");
const Blog = require("./models/blog");
const User = require("./models/user");
const {
  checkForAuthenticationCookie,
  requireAuthentication,
} = require("./middleware/authentication");
const {
  escapeRegExp,
  normalizeSearchQuery,
  slugifyTopic,
  decorateStories,
  sortByPopularity,
  extractTopicDirectory,
  extractAuthorDirectory,
  expectsJsonResponse,
} = require("./services/storyHelpers");
const { seedEditorialContent } = require("./services/seedEditorialContent");
const { HERO_PLATES } = require("./data/everydayPhilosophy");

const PUBLISHED_FILTER = { status: { $ne: "draft" } };

function formatSlugLabel(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const SEARCH_PAGE_SIZE = 9;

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
  if (typeof process.env.MONGO_DB_NAME === "string" && process.env.MONGO_DB_NAME.trim()) {
    options.dbName = process.env.MONGO_DB_NAME.trim();
  }
  return options;
}

function runStartupSeed() {
  if (!SHOULD_AUTO_SEED) return;
  seedEditorialContent({ quiet: false }).catch((err) => {
    console.warn("[Everyday Philosophy Seed] Startup seed skipped:", err.message || err);
  });
}

let hasEstablishedDbConnection = false;

mongoose.connection.on("error", (err) => {
  // Initial connect failures are handled cleanly by the connect().catch() handler below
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
      runStartupSeed();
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
      runStartupSeed();
    });
} else if (IS_PRODUCTION) {
  console.error(
    "FATAL: MONGO_URL (or MONGODB_URI) must be set when NODE_ENV=production."
  );
  process.exit(1);
} else {
  console.log(
    "[Everyday Philosophy] MONGO_URL not set — running with in-memory fallback (data is ephemeral)."
  );
  runStartupSeed();
}

app.set("view engine", "ejs");
app.set("views", path.resolve("./views"));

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
      "script-src 'self' https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ")
  );
  if (IS_PRODUCTION && (req.secure || req.headers["x-forwarded-proto"] === "https")) {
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

// Serve uploaded images with explicit nosniff & safe headers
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

app.use(
  express.static(path.resolve("./public"), {
    dotfiles: "ignore",
    index: false,
  })
);

app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.searchQuery = "";
  next();
});

app.get("/", async (req, res, next) => {
  try {
    const allBlogs = await Blog.find(PUBLISHED_FILTER).sort({ createdAt: -1 });
    return res.render("home", {
      user: req.user || null,
      heroPlates: HERO_PLATES,
      totalStories: allBlogs.length,
    });
  } catch (err) {
    return next(err);
  }
});

async function renderExplorePage(req, res, next) {
  try {
    const sort = req.query.sort === "popular" ? "popular" : "latest";
    const showAllLatest = req.query.view === "all";
    const activeTopicSlug = slugifyTopic(
      typeof req.query.topic === "string" ? req.query.topic : ""
    );

    const [allPublishedBlogs, topicMatchingBlogs, bookmarkIds] = await Promise.all([
      Blog.find(PUBLISHED_FILTER)
        .sort({ createdAt: -1 })
        .populate("createdBy", "fullName bio profileImageURL isEditorialAccount"),
      activeTopicSlug ? Blog.findByTopicSlug(activeTopicSlug) : Promise.resolve(null),
      req.user ? User.getBookmarkIds(req.user._id) : Promise.resolve([]),
    ]);

    const topicDirectory = extractTopicDirectory(allPublishedBlogs);
    const activeTopicEntry = activeTopicSlug
      ? topicDirectory.find((t) => t.slug === activeTopicSlug)
      : null;
    const activeTopicLabel = activeTopicEntry
      ? activeTopicEntry.label
      : activeTopicSlug
        ? formatSlugLabel(activeTopicSlug)
        : "";

    const sourceBlogs = activeTopicSlug ? topicMatchingBlogs || [] : allPublishedBlogs;
    const currentUserId = req.user ? req.user._id : null;
    const decoratedBlogs = decorateStories(
      sourceBlogs,
      currentUserId,
      bookmarkIds
    );
    const allDecoratedBlogs = activeTopicSlug
      ? decorateStories(allPublishedBlogs, currentUserId, bookmarkIds)
      : decoratedBlogs;

    const popularBlogs = sortByPopularity(decoratedBlogs).filter(
      (story) => story.likeCount > 0
    );
    const featuredAuthors = extractAuthorDirectory(allDecoratedBlogs, 6);

    return res.render("stories", {
      user: req.user || null,
      blogs: decoratedBlogs,
      popularBlogs,
      featuredAuthors,
      topicDirectory,
      activeTopicSlug,
      activeTopicLabel,
      sort,
      showAllLatest,
    });
  } catch (err) {
    return next(err);
  }
}

app.get("/explore", renderExplorePage);
app.get("/stories", renderExplorePage);

app.get("/thinkers", (req, res) => {
  return res.redirect("/explore");
});

app.get("/my-writings", requireAuthentication, (req, res) => {
  return res.redirect("/user/dashboard");
});

app.get("/topics", async (req, res, next) => {
  try {
    const allBlogs = await Blog.find(PUBLISHED_FILTER).sort({ createdAt: -1 });
    const topicDirectory = extractTopicDirectory(allBlogs);

    return res.render("topics", {
      user: req.user || null,
      topics: topicDirectory,
      totalStories: allBlogs.length,
    });
  } catch (err) {
    return next(err);
  }
});

app.get("/topic/:slug", async (req, res, next) => {
  try {
    const slug = slugifyTopic(req.params.slug);
    if (!slug) {
      return res.redirect("/explore");
    }

    const sort = req.query.sort === "popular" ? "popular" : "latest";
    const [matchingBlogs, allBlogs, bookmarkIds] = await Promise.all([
      Blog.findByTopicSlug(slug),
      Blog.find(PUBLISHED_FILTER).sort({ createdAt: -1 }),
      req.user ? User.getBookmarkIds(req.user._id) : Promise.resolve([]),
    ]);

    const topicDirectory = extractTopicDirectory(allBlogs);
    const matchedTopicEntry = topicDirectory.find((t) => t.slug === slug);
    const topicLabel = matchedTopicEntry
      ? matchedTopicEntry.label
      : formatSlugLabel(slug);
    const otherTopics = topicDirectory
      .filter((t) => t.slug !== slug)
      .slice(0, 12);

    const decoratedBlogs = decorateStories(
      matchingBlogs,
      req.user ? req.user._id : null,
      bookmarkIds
    );
    const orderedBlogs =
      sort === "popular" ? sortByPopularity(decoratedBlogs) : decoratedBlogs;

    return res.render("topic", {
      user: req.user || null,
      topicSlug: slug,
      topicLabel,
      blogs: orderedBlogs,
      totalCount: orderedBlogs.length,
      sort,
      otherTopics,
    });
  } catch (err) {
    return next(err);
  }
});

app.get("/search", async (req, res, next) => {
  try {
    const query = normalizeSearchQuery(req.query.q);
    const activeTopicSlug = slugifyTopic(
      typeof req.query.topic === "string" ? req.query.topic : ""
    );
    res.locals.searchQuery = query;

    const allBlogsForTopics = await Blog.find(PUBLISHED_FILTER).sort({
      createdAt: -1,
    });
    const topicDirectory = extractTopicDirectory(allBlogsForTopics);
    const activeTopicEntry = activeTopicSlug
      ? topicDirectory.find((t) => t.slug === activeTopicSlug)
      : null;
    const activeTopicLabel = activeTopicEntry
      ? activeTopicEntry.label
      : activeTopicSlug
        ? formatSlugLabel(activeTopicSlug)
        : "";

    const hasSearched = Boolean(query || activeTopicSlug);

    if (!hasSearched) {
      return res.render("search", {
        user: req.user || null,
        query: "",
        activeTopicSlug: "",
        activeTopicLabel: "",
        topicDirectory,
        blogs: [],
        totalCount: 0,
        currentPage: 1,
        totalPages: 0,
        hasSearched: false,
      });
    }

    const requestedPage = parseInt(req.query.page, 10);
    const currentPage =
      Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;

    const regex = query ? new RegExp(escapeRegExp(query), "i") : null;
    const [matchingAuthorIds, bookmarkIds] = await Promise.all([
      regex ? User.findIdsByNameRegex(regex) : Promise.resolve([]),
      req.user ? User.getBookmarkIds(req.user._id) : Promise.resolve([]),
    ]);

    const { blogs: matchedBlogs, totalCount } = await Blog.search({
      regex,
      topicSlug: activeTopicSlug,
      authorIds: matchingAuthorIds,
      page: currentPage,
      limit: SEARCH_PAGE_SIZE,
    });

    const totalPages = Math.ceil(totalCount / SEARCH_PAGE_SIZE);
    if (totalPages > 0 && currentPage > totalPages) {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (activeTopicSlug) params.set("topic", activeTopicSlug);
      params.set("page", String(totalPages));
      return res.redirect(`/search?${params.toString()}`);
    }

    const decoratedResults = decorateStories(
      matchedBlogs,
      req.user ? req.user._id : null,
      bookmarkIds
    );

    return res.render("search", {
      user: req.user || null,
      query,
      activeTopicSlug,
      activeTopicLabel,
      topicDirectory,
      blogs: decoratedResults,
      totalCount,
      currentPage,
      totalPages,
      hasSearched: true,
    });
  } catch (err) {
    return next(err);
  }
});

app.use("/user", userRoute);
app.use("/blog", blogRoute);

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
    return res.status(503).render("home", {
      user: req.user || null,
      heroPlates: HERO_PLATES,
      totalStories: 0,
      error: "Service is temporarily unavailable. Please try again shortly.",
    });
  }

  if (IS_PRODUCTION) {
    console.error("[Everyday Philosophy] Unhandled error:", err && err.message ? err.message : err);
  } else {
    console.error(err);
  }

  if (expectsJsonResponse(req)) {
    return res.status(500).json({ error: "Internal Server Error" });
  }
  return res.status(500).send("Internal Server Error");
});

app.listen(PORT, "0.0.0.0", () =>
  console.log(`Server Started at PORT:${PORT}`)
);
