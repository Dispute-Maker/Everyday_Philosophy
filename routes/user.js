const express = require("express");
const router = express.Router();
const User = require("../models/user");
const Blog = require("../models/blog");
const { requireAuthentication } = require("../middleware/authentication");
const {
  createTokenForUser,
  setAuthCookie,
  clearAuthCookies,
} = require("../services/authentication");
const {
  decorateStories,
  isSameOriginMutation,
  sanitizeMediaUrl,
  sanitizeRelativeNextUrl,
} = require("../services/storyHelpers");
const {
  createImageUploadMiddleware,
  cleanupUploadedFile,
  cleanupUploadedUrl,
  persistUploadedImage,
} = require("../services/uploadSecurity");
const { createRateLimiter } = require("../services/rateLimiter");

const handleProfileImageUpload = createImageUploadMiddleware(
  "profileImage",
  "Profile image"
);

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  message:
    "Too many authentication attempts. Please wait a few minutes and try again.",
});

const profileWriteRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  message:
    "Too many profile updates in a short period. Please wait a few minutes and try again.",
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;
const MAX_BIO_LENGTH = 240;

const DASHBOARD_NOTICES = {
  draft: "Your draft has been saved.",
  published: "Your writing is now published.",
  unpublished: "Moved back to your drafts.",
  deleted: "The writing has been removed.",
};

router.get("/signin", (req, res) => {
  const nextUrl = sanitizeRelativeNextUrl(req.query.next, "/explore");
  return res.render("signin", {
    user: req.user || null,
    nextUrl,
    authRequired: req.query.reason === "auth",
    accountCreated: req.query.created === "1",
  });
});

router.get("/signup", (req, res) => {
  const nextUrl = sanitizeRelativeNextUrl(req.query.next, "/explore");
  return res.render("signup", {
    user: req.user || null,
    nextUrl,
  });
});

router.post("/signup", authRateLimiter, async (req, res, next) => {
  const nextUrl = sanitizeRelativeNextUrl(req.body.next, "/explore");
  try {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }

    const fullName =
      typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const password =
      typeof req.body.password === "string" ? req.body.password : "";

    if (req.rateLimitExceeded) {
      return res.status(429).render("signup", {
        user: req.user || null,
        nextUrl,
        error: req.rateLimitExceeded.message,
        formValues: { fullName, email },
      });
    }

    if (!fullName || !email || !password) {
      return res.status(400).render("signup", {
        user: req.user || null,
        nextUrl,
        error: "Please fill in your name or pen name, email address, and password.",
        formValues: { fullName, email },
      });
    }

    if (fullName.length > 100) {
      return res.status(400).render("signup", {
        user: req.user || null,
        nextUrl,
        error: "Name or pen name must be 100 characters or fewer.",
        formValues: { fullName, email },
      });
    }

    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
      return res.status(400).render("signup", {
        user: req.user || null,
        nextUrl,
        error: "Please enter a valid email address.",
        formValues: { fullName, email },
      });
    }

    if (
      password.length < MIN_PASSWORD_LENGTH ||
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return res.status(400).render("signup", {
        user: req.user || null,
        nextUrl,
        error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
        formValues: { fullName, email },
      });
    }

    await User.create({
      fullName,
      email,
      password,
    });

    const params = new URLSearchParams({ created: "1" });
    if (nextUrl && nextUrl !== "/explore") {
      params.set("next", nextUrl);
    }
    return res.redirect(`/user/signin?${params.toString()}`);
  } catch (err) {
    if (err && (err.code === "DUPLICATE_EMAIL" || err.code === 11000)) {
      const fullName =
        typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
      const email =
        typeof req.body.email === "string"
          ? req.body.email.trim().toLowerCase()
          : "";
      return res.status(409).render("signup", {
        user: req.user || null,
        nextUrl,
        error: "An account with this email address already exists.",
        formValues: { fullName, email },
      });
    }
    return next(err);
  }
});

router.post("/signin", authRateLimiter, async (req, res) => {
  if (!isSameOriginMutation(req)) {
    return res.status(403).send("Cross-origin request blocked.");
  }

  const nextUrl = sanitizeRelativeNextUrl(req.body.next, "/explore");
  const email =
    typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const password =
    typeof req.body.password === "string" ? req.body.password : "";

  if (req.rateLimitExceeded) {
    return res.status(429).render("signin", {
      user: null,
      nextUrl,
      authRequired: false,
      accountCreated: false,
      error: req.rateLimitExceeded.message,
      formValues: { email },
    });
  }

  try {
    const token = await User.matchPasswordAndGenerateToken(email, password);
    setAuthCookie(res, req, token);
    return res.redirect(nextUrl);
  } catch {
    return res.status(401).render("signin", {
      user: null,
      nextUrl,
      authRequired: false,
      accountCreated: false,
      error: "Incorrect email or password.",
      formValues: { email },
    });
  }
});

router.get("/logout", (req, res) => {
  clearAuthCookies(res, req);
  return res.redirect("/");
});

router.get("/dashboard", requireAuthentication, async (req, res, next) => {
  try {
    const currentUser = await User.findById(
      req.user._id,
      "fullName bio profileImageURL createdAt"
    );

    const profileUser = currentUser || {
      _id: req.user._id,
      fullName: req.user.fullName,
      bio: "",
      profileImageURL: req.user.profileImageURL || "/images/default.png",
    };

    const [userBlogs, bookmarkIds] = await Promise.all([
      Blog.find({ createdBy: req.user._id }).sort({ createdAt: -1 }),
      User.getBookmarkIds(req.user._id),
    ]);

    const decoratedBlogs = decorateStories(
      userBlogs,
      req.user._id,
      bookmarkIds
    );

    const drafts = decoratedBlogs
      .filter((story) => story.isDraft)
      .sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt || 0) -
          new Date(a.updatedAt || a.createdAt || 0)
      );
    const publishedBlogs = decoratedBlogs
      .filter((story) => !story.isDraft)
      .sort(
        (a, b) =>
          new Date(b.createdAt || b.updatedAt || 0) -
          new Date(a.createdAt || a.updatedAt || 0)
      );

    const activeTab =
      req.query.tab === "drafts"
        ? "drafts"
        : req.query.tab === "published"
          ? "published"
          : publishedBlogs.length === 0 && drafts.length > 0
            ? "drafts"
            : "published";

    const noticeKey =
      typeof req.query.saved === "string" ? req.query.saved : "";
    const notice = DASHBOARD_NOTICES[noticeKey] || null;

    return res.render("dashboard", {
      user: req.user,
      profileUser,
      blogs: decoratedBlogs,
      publishedBlogs,
      drafts,
      activeTab,
      bookmarkCount: bookmarkIds.length,
      notice,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/bookmarks", requireAuthentication, async (req, res, next) => {
  try {
    const bookmarkIds = await User.getBookmarkIds(req.user._id);
    const orderedIds = [...bookmarkIds].reverse();
    const savedBlogs = await Blog.findByIdsOrdered(orderedIds);
    const decoratedBlogs = decorateStories(
      savedBlogs,
      req.user._id,
      bookmarkIds
    );

    return res.render("bookmarks", {
      user: req.user,
      blogs: decoratedBlogs,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/profile/edit", requireAuthentication, async (req, res, next) => {
  try {
    const currentUser = await User.findById(
      req.user._id,
      "fullName bio profileImageURL createdAt"
    );

    if (!currentUser) {
      return res.redirect("/user/signin?reason=auth");
    }

    return res.render("editProfile", {
      user: req.user,
      profileUser: currentUser,
      success:
        req.query.saved === "1" ? "Your profile changes have been saved." : null,
    });
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/profile/edit",
  profileWriteRateLimiter,
  (req, res, next) => {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect(
        "/user/signin?next=%2Fuser%2Fprofile%2Fedit&reason=auth"
      );
    }
    if (req.rateLimitExceeded) {
      return res.status(429).send(req.rateLimitExceeded.message);
    }
    return next();
  },
  handleProfileImageUpload,
  async (req, res, next) => {
    try {
      const currentUser = await User.findById(
        req.user._id,
        "fullName bio profileImageURL createdAt"
      );

      if (!currentUser) {
        cleanupUploadedFile(req.file);
        return res.redirect("/user/signin?reason=auth");
      }

      const plainCurrentUser =
        typeof currentUser.toObject === "function"
          ? currentUser.toObject()
          : currentUser;

      const fullName =
        typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";
      const bio =
        typeof req.body.bio === "string"
          ? req.body.bio.replace(/\s+/g, " ").trim()
          : "";

      if (req.uploadError) {
        return res.status(400).render("editProfile", {
          user: req.user,
          profileUser: {
            ...plainCurrentUser,
            fullName: fullName || plainCurrentUser.fullName,
            bio,
          },
          error: req.uploadError,
          success: null,
        });
      }

      if (!fullName || fullName.length > 100) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("editProfile", {
          user: req.user,
          profileUser: {
            ...plainCurrentUser,
            fullName,
            bio,
          },
          error: "Please enter a name or pen name between 1 and 100 characters.",
          success: null,
        });
      }

      if (bio.length > MAX_BIO_LENGTH) {
        cleanupUploadedFile(req.file);
        return res.status(400).render("editProfile", {
          user: req.user,
          profileUser: {
            ...plainCurrentUser,
            fullName,
            bio,
          },
          error: `Short bio must be ${MAX_BIO_LENGTH} characters or fewer.`,
          success: null,
        });
      }

      const previousProfileImageURL = plainCurrentUser.profileImageURL;
      const updates = { fullName, bio };

      let savedMediaUrl = "";
      let updatedUser = null;
      try {
        if (req.file) {
          savedMediaUrl =
            (await persistUploadedImage(req.file, req.user._id)) || "";
          if (!savedMediaUrl) {
            throw new Error("Unable to persist profile image.");
          }
          updates.profileImageURL = savedMediaUrl;
        } else if (req.body.removeProfileImage === "1") {
          updates.profileImageURL = "/images/default.png";
        }

        updatedUser = await User.findByIdAndUpdate(req.user._id, updates);

        if (!updatedUser) {
          cleanupUploadedFile(req.file);
          if (savedMediaUrl) {
            await cleanupUploadedUrl(savedMediaUrl);
          }
          return res.status(404).send("User not found");
        }
      } catch (err) {
        cleanupUploadedFile(req.file);
        if (savedMediaUrl) {
          await cleanupUploadedUrl(savedMediaUrl);
        }
        return next(err);
      }

      if (
        updates.profileImageURL &&
        previousProfileImageURL &&
        previousProfileImageURL !== updates.profileImageURL
      ) {
        cleanupUploadedUrl(previousProfileImageURL).catch(() => {});
      }

      const refreshedToken = createTokenForUser(updatedUser);
      setAuthCookie(res, req, refreshedToken);

      return res.redirect("/user/profile/edit?saved=1");
    } catch (err) {
      cleanupUploadedFile(req.file);
      return next(err);
    }
  }
);

router.all("/profile/:id/edit", requireAuthentication, (req, res) => {
  if (String(req.params.id) !== String(req.user._id)) {
    return res
      .status(403)
      .send("Forbidden: You can only edit your own profile.");
  }
  return res.redirect("/user/profile/edit");
});

router.all("/profile/:id/bookmarks", requireAuthentication, (req, res) => {
  if (String(req.params.id) !== String(req.user._id)) {
    return res
      .status(403)
      .send("Forbidden: You can only view your own bookmarks.");
  }
  return res.redirect("/user/bookmarks");
});

router.get("/profile/:id", async (req, res, next) => {
  try {
    const author = await User.findById(
      req.params.id,
      "fullName bio profileImageURL createdAt isEditorialAccount"
    );

    if (!author) {
      return res.status(404).send("Author not found");
    }

    const [authorBlogs, bookmarkIds] = await Promise.all([
      Blog.find({ createdBy: author._id, status: { $ne: "draft" } }).sort({
        createdAt: -1,
      }),
      req.user ? User.getBookmarkIds(req.user._id) : Promise.resolve([]),
    ]);

    const decoratedBlogs = decorateStories(
      authorBlogs,
      req.user ? req.user._id : null,
      bookmarkIds
    );

    const plainAuthor =
      typeof author.toObject === "function" ? author.toObject() : { ...author };
    plainAuthor.profileImageURL = sanitizeMediaUrl(
      plainAuthor.profileImageURL,
      "/images/default.png"
    );

    const isOwner = Boolean(
      req.user && String(req.user._id) === String(author._id)
    );

    return res.render("profile", {
      user: req.user || null,
      author: plainAuthor,
      blogs: decoratedBlogs,
      isOwner,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
