const express = require("express");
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
  getAuthCookieOptions,
  getClearCookieOptions,
} = require("../services/authentication");
const {
  CANONICAL_THEMES,
  escapeRegExp,
  normalizeSearchQuery,
  slugifyTopic,
  resolveCanonicalTheme,
  normalizeTags,
  storyMatchesTopicSlug,
  resolveAuthorDisplayName,
  decorateStory,
  decorateStories,
  sortByNewest,
  sortByPopularity,
  sortTopStories,
  sortRecommendedStories,
  extractTopicDirectory,
  extractAuthorDirectory,
  findRelatedStories,
  isSameOriginMutation,
  sanitizeMediaUrl,
} = require("../services/storyHelpers");
const {
  createImageUploadMiddleware,
  cleanupUploadedFile,
  cleanupUploadedUrl,
  persistUploadedImage,
} = require("../services/uploadSecurity");
const { createRateLimiter } = require("../services/rateLimiter");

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
            fullName: author.fullName || "Everyday Philosophy Reader",
            penName,
            displayAuthorName: resolveAuthorDisplayName(author, "real"),
            profileImageURL: sanitizeMediaUrl(
              author.profileImageURL,
              "/images/default.png"
            ),
            isEditorialAccount: Boolean(author.isEditorialAccount),
          }
        : {
            _id: null,
            fullName: "Everyday Philosophy Reader",
            penName: "",
            displayAuthorName: "Everyday Philosophy Reader",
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

// ==================== AUTHENTICATION ====================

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
    const penName =
      typeof req.body.penName === "string" ? req.body.penName.trim() : "";
    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const password =
      typeof req.body.password === "string" ? req.body.password : "";

    if (!fullName || !email || !password) {
      return res.status(400).json({
        error:
          "Please fill in your name or pen name, email address, and password.",
      });
    }
    if (fullName.length > 100) {
      return res.status(400).json({
        error: "Name must be 100 characters or fewer.",
      });
    }
    if (penName.length > MAX_PEN_NAME_LENGTH) {
      return res.status(400).json({
        error: `Pen name must be ${MAX_PEN_NAME_LENGTH} characters or fewer.`,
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
      penName,
      preferredAuthorIdentity: penName ? "pen" : "real",
      email,
      password,
    });

    const token = createTokenForUser(createdUser);
    res.cookie("token", token, getAuthCookieOptions(req));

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

router.post("/auth/signin", authRateLimiter, async (req, res) => {
  if (req.rateLimitExceeded) {
    return res.status(429).json({ error: req.rateLimitExceeded.message });
  }

  const email =
    typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const password =
    typeof req.body.password === "string" ? req.body.password : "";

  try {
    const token = await User.matchPasswordAndGenerateToken(email, password);
    const dbUser = await User.findOne({ email });
    res.cookie("token", token, getAuthCookieOptions(req));
    return res.json({
      user: dbUser ? serializePrivateUser(dbUser) : null,
    });
  } catch {
    return res.status(401).json({
      error: "Incorrect email or password.",
    });
  }
});

router.post("/auth/logout", (req, res) => {
  res.clearCookie("token", getClearCookieOptions(req));
  return res.json({ ok: true });
});

// ==================== DISCOVERY & POSTS ====================

router.get("/posts/themes", async (req, res, next) => {
  try {
    const allPublished = await Blog.find(PUBLISHED_FILTER).sort({ createdAt: -1 });
    const themes = extractTopicDirectory(allPublished);
    return res.json({
      themes,
      canonicalThemes: CANONICAL_THEMES,
      totalPosts: allPublished.length,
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

    const allPublished = await Blog.find(PUBLISHED_FILTER)
      .sort({ createdAt: -1 })
      .populate("createdBy", "fullName penName bio profileImageURL isEditorialAccount");

    const enrichedAll = await enrichStories(allPublished, currentUserId);
    const topicDirectory = extractTopicDirectory(enrichedAll);
    const popularThemes = [...topicDirectory].sort((a, b) => b.count - a.count);
    const featuredPosts = sortRecommendedStories(enrichedAll).slice(0, 3);
    const featuredAuthors = extractAuthorDirectory(enrichedAll, 6);

    let filtered = enrichedAll;
    if (topicSlug) {
      filtered = filtered.filter((story) =>
        storyMatchesTopicSlug(story, topicSlug)
      );
    }

    if (query) {
      const regex = new RegExp(escapeRegExp(query), "i");
      filtered = filtered.filter((story) => {
        const titleMatch = typeof story.title === "string" && regex.test(story.title);
        const bodyMatch = typeof story.body === "string" && regex.test(story.body);
        const excerptMatch =
          typeof story.excerpt === "string" && regex.test(story.excerpt);
        const topicMatch = typeof story.topic === "string" && regex.test(story.topic);
        const tagMatch =
          Array.isArray(story.tags) &&
          story.tags.some((tag) => tag && regex.test(tag.label));
        const displayNameMatch =
          typeof story.displayAuthorName === "string" &&
          regex.test(story.displayAuthorName);
        const authorMatch =
          story.createdBy &&
          ((typeof story.createdBy.fullName === "string" &&
            regex.test(story.createdBy.fullName)) ||
            (typeof story.createdBy.penName === "string" &&
              regex.test(story.createdBy.penName)));
        return (
          titleMatch ||
          bodyMatch ||
          excerptMatch ||
          topicMatch ||
          tagMatch ||
          displayNameMatch ||
          authorMatch
        );
      });
    }

    let ordered;
    if (sort === "newest") {
      ordered = sortByNewest(filtered);
    } else if (sort === "popular") {
      ordered = sortByPopularity(filtered);
    } else if (sort === "top") {
      ordered = sortTopStories(filtered);
    } else {
      ordered = sortRecommendedStories(filtered);
    }

    const totalCount = ordered.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / limit));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * limit;
    const pagedPosts = ordered.slice(offset, offset + limit);

    return res.json({
      posts: pagedPosts,
      totalCount,
      page: safePage,
      limit,
      totalPages,
      hasPrev: safePage > 1,
      hasNext: safePage < totalPages,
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
    const blog = await Blog.findById(req.params.id).populate(
      "createdBy",
      "fullName penName bio profileImageURL isEditorialAccount"
    );
    if (!blog) {
      return res.status(404).json({ error: "Writing not found." });
    }

    const owner = isOwner(blog, req.user);
    if (blog.status === "draft" && !owner) {
      return res.status(404).json({ error: "Writing not found." });
    }

    const currentUserId = req.user ? req.user._id : null;
    const blogId = String(blog._id);

    const [comments, bookmarkIds, voteSummaryMap, commentCountMap, otherBlogs] =
      await Promise.all([
        Comment.find({ blogId })
          .sort({ createdAt: 1 })
          .populate("createdBy", "fullName penName profileImageURL isEditorialAccount"),
        currentUserId ? User.getBookmarkIds(currentUserId) : Promise.resolve([]),
        Vote.getSummaryMapForBlogs([blogId], currentUserId),
        Comment.countMapForBlogs([blogId]),
        Blog.find({ _id: { $ne: blog._id }, status: { $ne: "draft" } })
          .sort({ createdAt: -1 })
          .limit(30)
          .populate("createdBy", "fullName penName bio profileImageURL isEditorialAccount"),
      ]);

    const decoratedBlog = decorateStory(
      blog,
      currentUserId,
      new Set(bookmarkIds),
      voteSummaryMap,
      commentCountMap
    );

    const enrichedOthers = await enrichStories(otherBlogs, currentUserId);
    const relatedPosts = findRelatedStories(decoratedBlog, enrichedOthers, 3);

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
      const requestedIdentity =
        req.body.authorIdentity === "pen" ? "pen" : "real";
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

      if (requestedIdentity === "pen" && !(req.user.penName || "").trim()) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error:
            "Add a pen name in your profile settings before publishing under a pen name.",
        });
      }

      let coverImageURL = "";
      if (req.file) {
        coverImageURL =
          (await persistUploadedImage(req.file, req.user._id)) || "";
      }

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

      const populated = await Blog.findById(created._id).populate(
        "createdBy",
        "fullName penName bio profileImageURL isEditorialAccount"
      );
      const [decorated] = await enrichStories([populated], req.user._id);

      return res.status(201).json({ post: decorated });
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
      return res.status(400).json({ error: req.uploadError });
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
      req.body.authorIdentity === "pen"
        ? "pen"
        : req.body.authorIdentity === "real"
          ? "real"
          : existingBlog.authorIdentity === "pen"
            ? "pen"
            : "real";

    if (requestedIdentity === "pen" && !(req.user.penName || "").trim()) {
      cleanupUploadedFile(req.file);
      return res.status(400).json({
        error:
          "Add a pen name in your profile settings before publishing under a pen name.",
      });
    }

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

    if (req.file) {
      updates.coverImageURL =
        (await persistUploadedImage(req.file, req.user._id)) || "";
    } else if (removeCoverImage) {
      updates.coverImageURL = "";
      updates.coverImageAlt = "";
    }

    const updated = await Blog.updateById(req.params.id, updates);
    if (!updated) {
      cleanupUploadedFile(req.file);
      return res.status(404).json({ error: "Writing not found." });
    }

    if (
      updates.coverImageURL !== undefined &&
      previousCoverURL &&
      previousCoverURL !== updates.coverImageURL
    ) {
      cleanupUploadedUrl(previousCoverURL);
    }

    const populated = await Blog.findById(req.params.id).populate(
      "createdBy",
      "fullName penName bio profileImageURL isEditorialAccount"
    );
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
      const populated = await Blog.findById(req.params.id).populate(
        "createdBy",
        "fullName penName bio profileImageURL isEditorialAccount"
      );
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
    const blog = await Blog.findById(req.params.id);
    if (!blog) {
      return res.status(404).json({ error: "Writing not found." });
    }
    if (blog.status === "draft" && !isOwner(blog, req.user)) {
      return res.status(404).json({ error: "Writing not found." });
    }
    const comments = await Comment.find({ blogId: req.params.id })
      .sort({ createdAt: 1 })
      .populate("createdBy", "fullName penName profileImageURL isEditorialAccount");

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
        .populate("createdBy", "fullName penName bio profileImageURL isEditorialAccount"),
      User.getBookmarkIds(req.user._id),
    ]);

    const enriched = await enrichStories(userBlogs, req.user._id);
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
      bookmarkCount: bookmarkIds.length,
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
      const penName =
        typeof req.body.penName === "string"
          ? req.body.penName.trim()
          : plainCurrent.penName || "";
      const preferredAuthorIdentity =
        req.body.preferredAuthorIdentity === "pen"
          ? "pen"
          : req.body.preferredAuthorIdentity === "real"
            ? "real"
            : plainCurrent.preferredAuthorIdentity === "pen"
              ? "pen"
              : "real";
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

      if (penName.length > MAX_PEN_NAME_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: `Pen name must be ${MAX_PEN_NAME_LENGTH} characters or fewer.`,
        });
      }

      if (preferredAuthorIdentity === "pen" && !penName) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: "Enter a pen name before choosing it as your default author identity.",
        });
      }

      if (bio.length > MAX_BIO_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).json({
          error: `Short bio must be ${MAX_BIO_LENGTH} characters or fewer.`,
        });
      }

      const previousProfileImageURL = plainCurrent.profileImageURL;
      const updates = {
        fullName,
        penName,
        preferredAuthorIdentity: penName ? preferredAuthorIdentity : "real",
        bio,
      };
      const removeProfileImage =
        req.body.removeProfileImage === "1" ||
        req.body.removeProfileImage === true;

      if (req.file) {
        updates.profileImageURL =
          (await persistUploadedImage(req.file, req.user._id)) ||
          "/images/default.png";
      } else if (removeProfileImage) {
        updates.profileImageURL = "/images/default.png";
      }

      const updatedUser = await User.findByIdAndUpdate(req.user._id, updates);
      if (!updatedUser) {
        cleanupUploadedFile(req.file);
        return res.status(404).json({ error: "User not found." });
      }

      if (
        updates.profileImageURL &&
        previousProfileImageURL &&
        previousProfileImageURL !== updates.profileImageURL
      ) {
        cleanupUploadedUrl(previousProfileImageURL);
      }

      const refreshedToken = createTokenForUser(updatedUser);
      res.cookie("token", refreshedToken, getAuthCookieOptions(req));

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

      return res.json({ ok: true });
    } catch (err) {
      return next(err);
    }
  }
);

router.get("/users/:id", async (req, res, next) => {
  try {
    const author = await User.findById(
      req.params.id,
      "fullName penName preferredAuthorIdentity bio profileImageURL createdAt isEditorialAccount"
    );
    if (!author) {
      return res.status(404).json({ error: "Author not found." });
    }

    const authorBlogs = await Blog.find({
      createdBy: author._id,
      status: { $ne: "draft" },
    })
      .sort({ createdAt: -1 })
      .populate("createdBy", "fullName penName bio profileImageURL isEditorialAccount");

    const enrichedPosts = await enrichStories(
      authorBlogs,
      req.user ? req.user._id : null
    );

    const plainAuthor =
      typeof author.toObject === "function" ? author.toObject() : { ...author };

    return res.json({
      author: {
        _id: String(plainAuthor._id),
        fullName: plainAuthor.fullName,
        penName: typeof plainAuthor.penName === "string" ? plainAuthor.penName : "",
        displayAuthorName: resolveAuthorDisplayName(
          plainAuthor,
          plainAuthor.preferredAuthorIdentity === "pen" ? "pen" : "real"
        ),
        bio: typeof plainAuthor.bio === "string" ? plainAuthor.bio : "",
        profileImageURL: sanitizeMediaUrl(
          plainAuthor.profileImageURL,
          "/images/default.png"
        ),
        createdAt: plainAuthor.createdAt || null,
        isEditorialAccount: Boolean(plainAuthor.isEditorialAccount),
      },
      posts: enrichedPosts,
      isOwner: Boolean(req.user && String(req.user._id) === String(author._id)),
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

      const hydrated = await Promise.all(
        reports.map(async (report) => {
          let targetPreview = "";
          let targetExists = false;
          let targetAuthorName = "";

          if (report.targetType === "post") {
            const post = await Blog.findById(report.targetId).populate(
              "createdBy",
              "fullName penName"
            );
            if (post) {
              targetExists = true;
              targetPreview = post.title || "";
              targetAuthorName =
                post.createdBy && post.createdBy.fullName
                  ? post.createdBy.fullName
                  : "";
            }
          } else {
            const comment = await Comment.findById(report.targetId);
            if (comment) {
              targetExists = true;
              targetPreview = comment.content || "";
              targetAuthorName =
                comment.createdBy && comment.createdBy.fullName
                  ? comment.createdBy.fullName
                  : "";
            }
          }

          return {
            ...report,
            _id: String(report._id),
            targetId: String(report.targetId),
            blogId: String(report.blogId),
            targetPreview,
            targetExists,
            targetAuthorName,
          };
        })
      );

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
