const express = require("express");
const router = express.Router();
const Blog = require("../models/blog");
const Comment = require("../models/comment");
const User = require("../models/user");
const {
  isSameOriginMutation,
  expectsJsonResponse,
  decorateStory,
  decorateStories,
  normalizeTopic,
  normalizeTags,
  findRelatedStories,
  getSafeReturnUrl,
} = require("../services/storyHelpers");
const {
  createImageUploadMiddleware,
  cleanupUploadedFile,
} = require("../services/uploadSecurity");

const handleCoverImageUpload = createImageUploadMiddleware(
  "coverImage",
  "Cover image"
);

const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 50000;
const MAX_COMMENT_LENGTH = 2000;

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

router.get("/add-new", (req, res) => {
  if (!req.user) {
    return res.redirect("/user/signin");
  }
  return res.render("addBlog", {
    user: req.user,
    formValues: { title: "", body: "", topic: "", tags: "" },
  });
});

router.post(
  "/",
  (req, res, next) => {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect("/user/signin");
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
      const title = rawTitle.trim();
      const body = rawBody.trim();
      const topic = normalizeTopic(rawTopic);
      const tags = normalizeTags(rawTags);
      const formValues = {
        title: rawTitle,
        body: rawBody,
        topic: rawTopic,
        tags: rawTags,
      };

      if (req.uploadError) {
        return res.status(400).render("addBlog", {
          user: req.user,
          error: req.uploadError,
          formValues,
        });
      }

      if (!title || !body) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          error: "Please enter both a story title and body before publishing.",
          formValues,
        });
      }

      if (title.length > MAX_TITLE_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          error: `Story title must be ${MAX_TITLE_LENGTH} characters or fewer.`,
          formValues,
        });
      }

      if (rawBody.length > MAX_BODY_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("addBlog", {
          user: req.user,
          error: "Story body exceeds the maximum supported length.",
          formValues,
        });
      }

      const blog = await Blog.create({
        title,
        body: rawBody,
        topic,
        tags,
        createdBy: req.user._id,
        coverImageURL: req.file
          ? `/uploads/${req.file.filename}`
          : "/images/default.png",
      });
      return res.redirect(`/blog/${blog._id}`);
    } catch (err) {
      cleanupUploadedFile(req.file);
      return next(err);
    }
  }
);

async function handleLikeMutation(req, res, next, forcedAction) {
  try {
    if (!isSameOriginMutation(req)) {
      return res.status(403).json({ error: "Cross-origin request blocked." });
    }
    if (!req.user) {
      if (expectsJsonResponse(req)) {
        return res.status(401).json({
          error: "Please sign in to like stories.",
          redirectTo: "/user/signin",
        });
      }
      return res.redirect("/user/signin");
    }

    const rawAction =
      forcedAction ||
      (req.body && typeof req.body.action === "string" ? req.body.action : "");
    const action =
      rawAction === "like" || rawAction === "unlike" ? rawAction : "toggle";

    const result = await Blog.toggleLike(req.params.id, req.user._id, action);
    if (!result) {
      if (expectsJsonResponse(req)) {
        return res.status(404).json({ error: "Story not found." });
      }
      return res.status(404).send("Blog not found");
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
          redirectTo: "/user/signin",
        });
      }
      return res.redirect("/user/signin");
    }

    const rawAction =
      forcedAction ||
      (req.body && typeof req.body.action === "string" ? req.body.action : "");
    const action =
      rawAction === "add" || rawAction === "remove" ? rawAction : "toggle";

    const exists = await Blog.existsById(req.params.id);
    if (!exists && action !== "remove") {
      if (expectsJsonResponse(req)) {
        return res.status(404).json({ error: "Story not found." });
      }
      return res.status(404).send("Blog not found");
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
      "fullName profileImageURL isEditorialAccount"
    );
    if (!blog) {
      return res.status(404).send("Blog not found");
    }

    const [comments, bookmarkIds, otherBlogs] = await Promise.all([
      Comment.find({ blogId: req.params.id }).populate(
        "createdBy",
        "fullName profileImageURL isEditorialAccount"
      ),
      req.user ? User.getBookmarkIds(req.user._id) : Promise.resolve([]),
      Blog.find({ _id: { $ne: blog._id } })
        .sort({ createdAt: -1 })
        .limit(30)
        .populate("createdBy", "fullName profileImageURL isEditorialAccount"),
    ]);

    const decoratedBlog = decorateStory(
      blog,
      req.user ? req.user._id : null,
      new Set(bookmarkIds)
    );
    const decoratedOthers = decorateStories(
      otherBlogs,
      req.user ? req.user._id : null,
      bookmarkIds
    );
    const relatedBlogs = findRelatedStories(decoratedBlog, decoratedOthers, 3);

    return res.render("blog", {
      user: req.user || null,
      blog: decoratedBlog,
      comments,
      relatedBlogs,
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/comment/:blogId", async (req, res, next) => {
  try {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect("/user/signin");
    }
    const blogExists = await Blog.existsById(req.params.blogId);
    if (!blogExists) {
      return res.status(404).send("Blog not found");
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
