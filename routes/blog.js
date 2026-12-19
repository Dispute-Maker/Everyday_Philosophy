const express = require("express");
const router = express.Router();
const Blog = require("../models/blog");
const Comment = require("../models/comment");
const User = require("../models/user");
const Vote = require("../models/vote");
const { requireAuthentication } = require("../middleware/authentication");
const {
  isSameOriginMutation,
  expectsJsonResponse,
  decorateStory,
  decorateStories,
  normalizeTopic,
  normalizeTags,
  findRelatedStories,
  getSafeReturnUrl,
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

const writeRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 60,
  message:
    "Too many submissions in a short period. Please wait a few minutes and try again.",
});

const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 50000;
const MAX_COMMENT_LENGTH = 2000;

function isOwner(blog, user) {
  if (!blog || !user || !blog.createdBy) return false;
  const authorId =
    typeof blog.createdBy === "object" && blog.createdBy._id
      ? blog.createdBy._id
      : blog.createdBy;
  return Boolean(authorId && String(authorId) === String(user._id));
}

function resolveIntentStatus(rawIntent) {
  return rawIntent === "draft" ? "draft" : "published";
}

function getEditableCoverPreview(blog) {
  if (!blog) return "";
  const url = sanitizeMediaUrl(blog.coverImageURL, "");
  return url && url !== "/images/default.png" ? url : "";
}

router.get("/search", (req, res) => {
  const params = new URLSearchParams();
  if (typeof req.query.q === "string" && req.query.q.trim()) {
    params.set("q", req.query.q.trim());
  }
  if (typeof req.query.topic === "string" && req.query.topic.trim()) {
    params.set("topic", req.query.topic.trim());
  }
  if (typeof req.query.page === "string" && req.query.page.trim()) {
    params.set("page", req.query.page.trim());
  }
  const qs = params.toString();
  return res.redirect(qs ? `/search?${qs}` : "/search");
});

router.get("/add-new", requireAuthentication, (req, res) => {
  return res.render("addBlog", {
    user: req.user,
    mode: "create",
    blog: null,
    existingCoverUrl: "",
    formValues: { title: "", body: "", topic: "", status: "published" },
  });
});

router.post(
  "/",
  writeRateLimiter,
  (req, res, next) => {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect("/user/signin?next=%2Fblog%2Fadd-new&reason=auth");
    }
    if (req.rateLimitExceeded) {
      return res.status(429).render("addBlog", {
        user: req.user,
        mode: "create",
        blog: null,
        existingCoverUrl: "",
        error: req.rateLimitExceeded.message,
        formValues: { title: "", body: "", topic: "", status: "published" },
      });
    }
    return next();
  },
  handleCoverImageUpload,
  async (req, res, next) => {
    try {
      const rawTitle = typeof req.body.title === "string" ? req.body.title : "";
      const rawBody = typeof req.body.body === "string" ? req.body.body : "";
      const rawTopic = typeof req.body.topic === "string" ? req.body.topic : "";
      const rawTags = typeof req.body.tags === "string" ? req.body.tags : "";
      const status = resolveIntentStatus(req.body.intent);

      const title = rawTitle.trim();
      const body = rawBody.trim();
      const topic = normalizeTopic(rawTopic);
      const tags = normalizeTags(rawTags);
      const formValues = {
        title: rawTitle,
        body: rawBody,
        topic: rawTopic,
        status,
      };

      if (req.uploadError) {
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "create",
          blog: null,
          existingCoverUrl: "",
          error: req.uploadError,
          formValues,
        });
      }

      if (!title) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "create",
          blog: null,
          existingCoverUrl: "",
          error:
            status === "draft"
              ? "Give your draft a title before saving."
              : "Please enter a title before publishing.",
          formValues,
        });
      }

      if (status === "published" && !body) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "create",
          blog: null,
          existingCoverUrl: "",
          error:
            "Write a few thoughts in the body before publishing, or save this as a draft.",
          formValues,
        });
      }

      if (title.length > MAX_TITLE_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "create",
          blog: null,
          existingCoverUrl: "",
          error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
          formValues,
        });
      }

      if (rawBody.length > MAX_BODY_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "create",
          blog: null,
          existingCoverUrl: "",
          error: "Writing exceeds the maximum supported length.",
          formValues,
        });
      }

      let persistedCoverURL = "";
      let blog = null;
      try {
        persistedCoverURL = req.file
          ? (await persistUploadedImage(req.file, req.user._id)) || ""
          : "";

        blog = await Blog.create({
          title,
          body: rawBody,
          topic,
          tags,
          status,
          createdBy: req.user._id,
          coverImageURL: persistedCoverURL,
        });
      } catch (err) {
        cleanupUploadedFile(req.file);
        if (persistedCoverURL) {
          await cleanupUploadedUrl(persistedCoverURL);
        }
        return next(err);
      }

      if (status === "draft") {
        return res.redirect("/user/dashboard?tab=drafts&saved=draft");
      }
      return res.redirect(`/blog/${blog._id}`);
    } catch (err) {
      cleanupUploadedFile(req.file);
      return next(err);
    }
  }
);

router.get("/:id/edit", requireAuthentication, async (req, res, next) => {
  try {
    const blog = await Blog.findById(req.params.id);
    if (!blog) {
      return res.status(404).send("Writing not found");
    }
    if (!isOwner(blog, req.user)) {
      return res
        .status(403)
        .send("Forbidden: You can only edit your own writings.");
    }

    const plainBlog =
      typeof blog.toObject === "function" ? blog.toObject() : { ...blog };
    const status = plainBlog.status === "draft" ? "draft" : "published";

    return res.render("addBlog", {
      user: req.user,
      mode: "edit",
      blog: plainBlog,
      existingCoverUrl: getEditableCoverPreview(plainBlog),
      formValues: {
        title: plainBlog.title || "",
        body: plainBlog.body || "",
        topic: plainBlog.topic || "",
        status,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/:id/edit",
  writeRateLimiter,
  (req, res, next) => {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect(
        `/user/signin?next=${encodeURIComponent(`/blog/${req.params.id}/edit`)}&reason=auth`
      );
    }
    if (req.rateLimitExceeded) {
      return res.status(429).send(req.rateLimitExceeded.message);
    }
    return next();
  },
  handleCoverImageUpload,
  async (req, res, next) => {
    try {
      const existingBlog = await Blog.findById(req.params.id);
      if (!existingBlog) {
        cleanupUploadedFile(req.file);
        return res.status(404).send("Writing not found");
      }
      if (!isOwner(existingBlog, req.user)) {
        cleanupUploadedFile(req.file);
        return res
          .status(403)
          .send("Forbidden: You can only edit your own writings.");
      }

      const plainExisting =
        typeof existingBlog.toObject === "function"
          ? existingBlog.toObject()
          : { ...existingBlog };
      const existingCoverUrl = getEditableCoverPreview(plainExisting);

      const rawTitle = typeof req.body.title === "string" ? req.body.title : "";
      const rawBody = typeof req.body.body === "string" ? req.body.body : "";
      const rawTopic = typeof req.body.topic === "string" ? req.body.topic : "";
      const status = resolveIntentStatus(req.body.intent);
      const removeCoverImage = req.body.removeCoverImage === "1";

      const title = rawTitle.trim();
      const body = rawBody.trim();
      const topic = normalizeTopic(rawTopic);

      const formValues = {
        title: rawTitle,
        body: rawBody,
        topic: rawTopic,
        status,
      };

      if (req.uploadError) {
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "edit",
          blog: plainExisting,
          existingCoverUrl: removeCoverImage ? "" : existingCoverUrl,
          error: req.uploadError,
          formValues,
        });
      }

      if (!title) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "edit",
          blog: plainExisting,
          existingCoverUrl: removeCoverImage ? "" : existingCoverUrl,
          error:
            status === "draft"
              ? "Give your draft a title before saving."
              : "Please enter a title before publishing.",
          formValues,
        });
      }

      if (status === "published" && !body) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "edit",
          blog: plainExisting,
          existingCoverUrl: removeCoverImage ? "" : existingCoverUrl,
          error:
            "Write a few thoughts in the body before publishing, or keep this saved as a draft.",
          formValues,
        });
      }

      if (title.length > MAX_TITLE_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "edit",
          blog: plainExisting,
          existingCoverUrl: removeCoverImage ? "" : existingCoverUrl,
          error: `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
          formValues,
        });
      }

      if (rawBody.length > MAX_BODY_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          mode: "edit",
          blog: plainExisting,
          existingCoverUrl: removeCoverImage ? "" : existingCoverUrl,
          error: "Writing exceeds the maximum supported length.",
          formValues,
        });
      }

      const previousCoverURL = plainExisting.coverImageURL;
      const updates = {
        title,
        body: rawBody,
        topic,
        status,
      };

      let savedCoverUrl = "";
      let updatedBlog = null;
      try {
        if (req.file) {
          updates.coverImageURL =
            (await persistUploadedImage(req.file, req.user._id)) || "";
          savedCoverUrl = updates.coverImageURL;
        } else if (removeCoverImage) {
          updates.coverImageURL = "";
        }

        updatedBlog = await Blog.updateById(req.params.id, updates);
        if (!updatedBlog) {
          cleanupUploadedFile(req.file);
          if (savedCoverUrl) {
            await cleanupUploadedUrl(savedCoverUrl);
          }
          return res.status(404).send("Writing not found");
        }
      } catch (err) {
        cleanupUploadedFile(req.file);
        if (savedCoverUrl) {
          await cleanupUploadedUrl(savedCoverUrl);
        }
        return next(err);
      }

      if (
        updates.coverImageURL !== undefined &&
        previousCoverURL &&
        previousCoverURL !== updates.coverImageURL
      ) {
        cleanupUploadedUrl(previousCoverURL).catch(() => {});
      }

      if (status === "draft") {
        return res.redirect("/user/dashboard?tab=drafts&saved=draft");
      }
      return res.redirect(`/blog/${updatedBlog._id}`);
    } catch (err) {
      cleanupUploadedFile(req.file);
      return next(err);
    }
  }
);

router.post("/:id/status", writeRateLimiter, async (req, res, next) => {
  try {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect("/user/signin?next=%2Fuser%2Fdashboard&reason=auth");
    }
    if (req.rateLimitExceeded) {
      return res.status(429).send(req.rateLimitExceeded.message);
    }

    const blog = await Blog.findById(req.params.id);
    if (!blog) {
      return res.status(404).send("Writing not found");
    }
    if (!isOwner(blog, req.user)) {
      return res
        .status(403)
        .send("Forbidden: You can only manage your own writings.");
    }

    const nextStatus = req.body.status === "draft" ? "draft" : "published";
    if (nextStatus === "published" && !String(blog.body || "").trim()) {
      return res.redirect(`/blog/${blog._id}/edit`);
    }

    await Blog.updateById(req.params.id, { status: nextStatus });

    const tab = nextStatus === "draft" ? "drafts" : "published";
    const saved = nextStatus === "draft" ? "unpublished" : "published";
    return res.redirect(`/user/dashboard?tab=${tab}&saved=${saved}`);
  } catch (err) {
    return next(err);
  }
});

router.post("/:id/delete", writeRateLimiter, async (req, res, next) => {
  try {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect("/user/signin?next=%2Fuser%2Fdashboard&reason=auth");
    }
    if (req.rateLimitExceeded) {
      return res.status(429).send(req.rateLimitExceeded.message);
    }

    const blog = await Blog.findById(req.params.id);
    if (!blog) {
      return res.status(404).send("Writing not found");
    }
    if (!isOwner(blog, req.user)) {
      return res
        .status(403)
        .send("Forbidden: You can only delete your own writings.");
    }

    const wasDraft = blog.status === "draft";
    const coverURL = blog.coverImageURL;

    await Promise.all([
      Blog.deleteById(req.params.id),
      Comment.deleteByBlogId(req.params.id),
      Vote.deleteByBlogId(req.params.id),
    ]);

    if (coverURL) {
      cleanupUploadedUrl(coverURL);
    }

    const tab = wasDraft ? "drafts" : "published";
    return res.redirect(`/user/dashboard?tab=${tab}&saved=deleted`);
  } catch (err) {
    return next(err);
  }
});

async function handleLikeMutation(req, res, next, forcedAction) {
  try {
    if (!isSameOriginMutation(req)) {
      return res.status(403).json({ error: "Cross-origin request blocked." });
    }
    if (!req.user) {
      if (expectsJsonResponse(req)) {
        return res.status(401).json({
          error: "Please sign in to appreciate writings.",
          redirectTo: "/user/signin?reason=auth",
        });
      }
      return res.redirect("/user/signin?reason=auth");
    }

    const exists = await Blog.existsById(req.params.id, { publishedOnly: true });
    if (!exists) {
      if (expectsJsonResponse(req)) {
        return res.status(404).json({ error: "Writing not found." });
      }
      return res.status(404).send("Writing not found");
    }

    const rawAction =
      forcedAction ||
      (req.body && typeof req.body.action === "string" ? req.body.action : "");
    const action =
      rawAction === "like" || rawAction === "unlike" ? rawAction : "toggle";

    const result = await Blog.toggleLike(req.params.id, req.user._id, action);
    if (!result) {
      if (expectsJsonResponse(req)) {
        return res.status(404).json({ error: "Writing not found." });
      }
      return res.status(404).send("Writing not found");
    }

    if (expectsJsonResponse(req)) {
      return res.json({
        liked: result.liked,
        likeCount: result.likeCount,
      });
    }
    return res.redirect(getSafeReturnUrl(req, `/blog/${req.params.id}`));
  } catch (err) {
    return next(err);
  }
}

async function handleBookmarkMutation(req, res, next, forcedAction) {
  try {
    if (!isSameOriginMutation(req)) {
      return res.status(403).json({ error: "Cross-origin request blocked." });
    }
    if (!req.user) {
      if (expectsJsonResponse(req)) {
        return res.status(401).json({
          error: "Please sign in to save bookmarks.",
          redirectTo: "/user/signin?reason=auth",
        });
      }
      return res.redirect("/user/signin?reason=auth");
    }

    const rawAction =
      forcedAction ||
      (req.body && typeof req.body.action === "string" ? req.body.action : "");
    const action =
      rawAction === "add" || rawAction === "remove" ? rawAction : "toggle";

    const exists = await Blog.existsById(req.params.id, { publishedOnly: true });
    if (!exists && action !== "remove") {
      if (expectsJsonResponse(req)) {
        return res.status(404).json({ error: "Writing not found." });
      }
      return res.status(404).send("Writing not found");
    }

    const result = await User.toggleBookmark(
      req.user._id,
      req.params.id,
      action
    );
    if (!result) {
      if (expectsJsonResponse(req)) {
        return res.status(404).json({ error: "Unable to update bookmark." });
      }
      return res.status(404).send("Unable to update bookmark");
    }

    if (expectsJsonResponse(req)) {
      return res.json({
        bookmarked: result.bookmarked,
        bookmarkCount: result.bookmarkCount,
      });
    }
    return res.redirect(getSafeReturnUrl(req, `/blog/${req.params.id}`));
  } catch (err) {
    return next(err);
  }
}

router.post("/:id/like", (req, res, next) =>
  handleLikeMutation(req, res, next, null)
);
router.delete("/:id/like", (req, res, next) =>
  handleLikeMutation(req, res, next, "unlike")
);

router.post("/:id/bookmark", (req, res, next) =>
  handleBookmarkMutation(req, res, next, null)
);
router.delete("/:id/bookmark", (req, res, next) =>
  handleBookmarkMutation(req, res, next, "remove")
);

router.get("/:id", async (req, res, next) => {
  try {
    const blog = await Blog.findById(req.params.id).populate(
      "createdBy",
      "fullName bio profileImageURL isEditorialAccount"
    );
    if (!blog) {
      return res.status(404).send("Writing not found");
    }

    const owner = isOwner(blog, req.user);
    if (blog.status === "draft" && !owner) {
      return res.status(404).send("Writing not found");
    }

    const [comments, bookmarkIds, otherBlogs] = await Promise.all([
      Comment.find({ blogId: req.params.id }).populate(
        "createdBy",
        "fullName profileImageURL isEditorialAccount"
      ),
      req.user ? User.getBookmarkIds(req.user._id) : Promise.resolve([]),
      Blog.find({ _id: { $ne: blog._id }, status: { $ne: "draft" } })
        .sort({ createdAt: -1 })
        .limit(30)
        .populate("createdBy", "fullName bio profileImageURL isEditorialAccount"),
    ]);

    const currentUserId = req.user ? req.user._id : null;
    const decoratedBlog = decorateStory(
      blog,
      currentUserId,
      new Set(bookmarkIds)
    );
    const decoratedOthers = decorateStories(
      otherBlogs,
      currentUserId,
      bookmarkIds
    );
    const relatedBlogs = findRelatedStories(decoratedBlog, decoratedOthers, 3);

    return res.render("blog", {
      user: req.user || null,
      blog: decoratedBlog,
      comments,
      relatedBlogs,
      isOwner: owner,
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/comment/:blogId", writeRateLimiter, async (req, res, next) => {
  try {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect(
        `/user/signin?next=${encodeURIComponent(`/blog/${req.params.blogId}`)}&reason=auth`
      );
    }
    if (req.rateLimitExceeded) {
      return res.status(429).send(req.rateLimitExceeded.message);
    }
    const blogExists = await Blog.existsById(req.params.blogId, {
      publishedOnly: true,
    });
    if (!blogExists) {
      return res.status(404).send("Writing not found");
    }
    const content =
      typeof req.body.content === "string" ? req.body.content.trim() : "";
    if (!content || content.length > MAX_COMMENT_LENGTH) {
      return res.redirect(`/blog/${req.params.blogId}#comments`);
    }
    await Comment.create({
      content,
      blogId: req.params.blogId,
      createdBy: req.user._id,
    });
    return res.redirect(`/blog/${req.params.blogId}#comments`);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
