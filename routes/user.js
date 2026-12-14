const express = require("express");
const router = express.Router();
const User = require("../models/user");
const Blog = require("../models/blog");
const {
  createTokenForUser,
  getAuthCookieOptions,
  getClearCookieOptions,
} = require("../services/authentication");
const {
  decorateStories,
  isSameOriginMutation,
} = require("../services/storyHelpers");
const {
  createImageUploadMiddleware,
  cleanupUploadedFile,
} = require("../services/uploadSecurity");
const { createRateLimiter } = require("../services/rateLimiter");

const handleProfileImageUpload = createImageUploadMiddleware(
  "profileImage",
  "Profile image"
);

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  message: "Too many authentication attempts. Please wait a few minutes and try again.",
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

router.get("/signin", (req, res) => {
  return res.render("signin", {
    user: req.user || null,
  });
});

router.get("/signup", (req, res) => {
  return res.render("signup", {
    user: req.user || null,
  });
});

router.post("/signup", authRateLimiter, async (req, res, next) => {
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
        error: req.rateLimitExceeded.message,
        formValues: { fullName, email },
      });
    }

    if (!fullName || !email || !password) {
      return res.status(400).render("signup", {
        user: req.user || null,
        error: "Please fill in your full name, email address, and password.",
        formValues: { fullName, email },
      });
    }

    if (fullName.length > 100) {
      return res.status(400).render("signup", {
        user: req.user || null,
        error: "Full name must be 100 characters or fewer.",
        formValues: { fullName, email },
      });
    }

    if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
      return res.status(400).render("signup", {
        user: req.user || null,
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
        error: `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
        formValues: { fullName, email },
      });
    }

    await User.create({
      fullName,
      email,
      password,
    });
    return res.redirect("/user/signin");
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

  const email =
    typeof req.body.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";
  const password =
    typeof req.body.password === "string" ? req.body.password : "";

  if (req.rateLimitExceeded) {
    return res.status(429).render("signin", {
      user: null,
      error: req.rateLimitExceeded.message,
      formValues: { email },
    });
  }

  try {
    const token = await User.matchPasswordAndGenerateToken(email, password);
    return res.cookie("token", token, getAuthCookieOptions(req)).redirect("/");
  } catch {
    return res.status(401).render("signin", {
      user: null,
      error: "Incorrect Email or Password",
      formValues: { email },
    });
  }
});

router.get("/logout", (req, res) => {
  res.clearCookie("token", getClearCookieOptions(req)).redirect("/");
});

router.get("/dashboard", async (req, res, next) => {
  try {
    if (!req.user) {
      return res.redirect("/user/signin");
    }

    const currentUser = await User.findById(
      req.user._id,
      "fullName profileImageURL createdAt"
    );

    const profileUser = currentUser || {
      _id: req.user._id,
      fullName: req.user.fullName,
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

    return res.render("dashboard", {
      user: req.user,
      profileUser,
      blogs: decoratedBlogs,
      bookmarkCount: bookmarkIds.length,
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/bookmarks", async (req, res, next) => {
  try {
    if (!req.user) {
      return res.redirect("/user/signin");
    }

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

router.get("/profile/edit", async (req, res, next) => {
  try {
    if (!req.user) {
      return res.redirect("/user/signin");
    }

    const currentUser = await User.findById(
      req.user._id,
      "fullName profileImageURL createdAt"
    );

    if (!currentUser) {
      return res.redirect("/user/signin");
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
  (req, res, next) => {
    if (!isSameOriginMutation(req)) {
      return res.status(403).send("Cross-origin request blocked.");
    }
    if (!req.user) {
      return res.redirect("/user/signin");
    }
    return next();
  },
  handleProfileImageUpload,
  async (req, res, next) => {
    try {
      const currentUser = await User.findById(
        req.user._id,
        "fullName profileImageURL createdAt"
      );

      if (!currentUser) {
        cleanupUploadedFile(req.file);
        return res.redirect("/user/signin");
      }

      const plainCurrentUser =
        typeof currentUser.toObject === "function"
          ? currentUser.toObject()
          : currentUser;

      const fullName =
        typeof req.body.fullName === "string" ? req.body.fullName.trim() : "";

      if (req.uploadError) {
        return res.status(400).render("editProfile", {
          user: req.user,
          profileUser: {
            ...plainCurrentUser,
            fullName: fullName || plainCurrentUser.fullName,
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
          },
          error: "Please enter a full name between 1 and 100 characters.",
          success: null,
        });
      }

      const updates = { fullName };

      if (req.file) {
        updates.profileImageURL = `/uploads/${req.file.filename}`;
      } else if (req.body.removeProfileImage === "1") {
        updates.profileImageURL = "/images/default.png";
      }

      const updatedUser = await User.findByIdAndUpdate(req.user._id, updates);

      if (!updatedUser) {
        cleanupUploadedFile(req.file);
        return res.status(404).send("User not found");
      }

      const refreshedToken = createTokenForUser(updatedUser);
      res.cookie("token", refreshedToken, getAuthCookieOptions(req));

      return res.redirect("/user/profile/edit?saved=1");
    } catch (err) {
      cleanupUploadedFile(req.file);
      return next(err);
    }
  }
);

router.all("/profile/:id/edit", (req, res) => {
  if (!req.user) {
    return res.redirect("/user/signin");
  }
  if (String(req.params.id) !== String(req.user._id)) {
    return res
      .status(403)
      .send("Forbidden: You can only edit your own profile.");
  }
  return res.redirect("/user/profile/edit");
});

router.all("/profile/:id/bookmarks", (req, res) => {
  if (!req.user) {
    return res.redirect("/user/signin");
  }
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
      "fullName profileImageURL createdAt isEditorialAccount"
    );

    if (!author) {
      return res.status(404).send("Author not found");
    }

    const [authorBlogs, bookmarkIds] = await Promise.all([
      Blog.find({ createdBy: author._id }).sort({ createdAt: -1 }),
      req.user ? User.getBookmarkIds(req.user._id) : Promise.resolve([]),
    ]);

    const decoratedBlogs = decorateStories(
      authorBlogs,
      req.user ? req.user._id : null,
      bookmarkIds
    );

    const isOwner = Boolean(
      req.user && String(req.user._id) === String(author._id)
    );

    return res.render("profile", {
      user: req.user || null,
      author,
      blogs: decoratedBlogs,
      isOwner,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
