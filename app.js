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
const { checkForAuthenticationCookie } = require("./middleware/authentication");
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
const mongoUri = process.env.MONGO_URL || process.env.MONGODB_URI;

const SHOULD_AUTO_SEED = process.env.SKIP_EDITORIAL_SEED !== "true";

function runStartupSeed() {
  if (!SHOULD_AUTO_SEED) return;
  seedEditorialContent({ quiet: false }).catch((err) => {
    console.warn("[Blogify Seed] Startup seed skipped:", err.message || err);
  });
}

if (mongoUri) {
  mongoose
    .connect(mongoUri, { serverSelectionTimeoutMS: 5000 })
    .then(() => {
      console.log("MongoDB Connected");
      runStartupSeed();
    })
    .catch((err) => {
      if (IS_PRODUCTION) {
        console.error(
          "FATAL: Failed to connect to MongoDB in production:",
          err.message
        );
        process.exit(1);
      }
      console.warn(
        "MongoDB not connected — using in-memory fallback:",
        err.message
      );
      runStartupSeed();
    });
} else if (IS_PRODUCTION) {
  console.error(
    "FATAL: MONGO_URL (or MONGODB_URI) must be set when NODE_ENV=production."
  );
  process.exit(1);
} else {
  console.warn(
    "MONGO_URL not set — running with in-memory fallback (data is ephemeral)"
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
    const sort = req.query.sort === "popular" ? "popular" : "latest";
    const showAllLatest = req.query.view === "all";
    const [allBlogs, bookmarkIds] = await Promise.all([
      Blog.find({})
        .sort({ createdAt: -1 })
        .populate("createdBy", "fullName profileImageURL isEditorialAccount"),
      req.user ? User.getBookmarkIds(req.user._id) : Promise.resolve([]),
    ]);

    const decoratedBlogs = decorateStories(
      allBlogs,
      req.user ? req.user._id : null,
      bookmarkIds
    );
    const popularBlogs = sortByPopularity(decoratedBlogs).filter(
      (story) => story.likeCount > 0
    );
    const topicDirectory = extractTopicDirectory(decoratedBlogs);
    const featuredAuthors = extractAuthorDirectory(decoratedBlogs, 6);

    return res.render("home", {
      user: req.user || null,
      blogs: decoratedBlogs,
      popularBlogs,
      topicDirectory,
      featuredAuthors,
      sort,
      showAllLatest,
    });
  } catch (err) {
    return next(err);
  }
});

app.get("/topics", async (req, res, next) => {
  try {
    const allBlogs = await Blog.find({}).sort({ createdAt: -1 });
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
      return res.redirect("/topics");
    }

    const sort = req.query.sort === "popular" ? "popular" : "latest";
    const [matchingBlogs, allBlogs, bookmarkIds] = await Promise.all([
      Blog.findByTopicSlug(slug),
      Blog.find({}).sort({ createdAt: -1 }),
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

    const allBlogsForTopics = await Blog.find({}).sort({ createdAt: -1 });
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
    console.warn("[Blogify] Database unavailable:", err.message);
    if (expectsJsonResponse(req) || req.method !== "GET") {
      return res
        .status(503)
        .json({ error: "Service temporarily unavailable." });
    }
    return res.status(503).render("home", {
      user: req.user || null,
      blogs: [],
      popularBlogs: [],
      topicDirectory: [],
      featuredAuthors: [],
      sort: "latest",
      showAllLatest: false,
      error: "Service is temporarily unavailable. Please try again shortly.",
    });
  }

  if (IS_PRODUCTION) {
    console.error("[Blogify] Unhandled error:", err && err.message ? err.message : err);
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
