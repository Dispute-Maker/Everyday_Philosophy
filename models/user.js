const mongoose = require("mongoose");
const {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} = require("crypto");
const { createTokenForUser } = require("../services/authentication");
const {
  memoryStore,
  isDbConnected,
  generateId,
  persistMemoryStore,
} = require("../services/memoryStore");
const { model, Schema } = mongoose;

const SCRYPT_PREFIX = "scrypt$";
const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 };

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function hashPasswordScrypt(plainPassword, existingSalt) {
  const salt = existingSalt || randomBytes(16).toString("hex");
  const derived = scryptSync(
    plainPassword,
    salt,
    SCRYPT_KEYLEN,
    SCRYPT_OPTIONS
  ).toString("hex");
  return {
    salt,
    hash: `${SCRYPT_PREFIX}${derived}`,
  };
}

function safeHexEqual(aHex, bHex) {
  if (typeof aHex !== "string" || typeof bHex !== "string") return false;
  const bufA = Buffer.from(aHex, "utf8");
  const bufB = Buffer.from(bHex, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function verifyPasswordRecord(plainPassword, storedHash, storedSalt) {
  if (
    typeof plainPassword !== "string" ||
    typeof storedHash !== "string" ||
    typeof storedSalt !== "string"
  ) {
    return { valid: false, needsUpgrade: false };
  }

  if (storedHash.startsWith(SCRYPT_PREFIX)) {
    const expectedHex = storedHash.slice(SCRYPT_PREFIX.length);
    const candidateHex = scryptSync(
      plainPassword,
      storedSalt,
      SCRYPT_KEYLEN,
      SCRYPT_OPTIONS
    ).toString("hex");
    return {
      valid: safeHexEqual(expectedHex, candidateHex),
      needsUpgrade: false,
    };
  }

  const legacyCandidate = createHmac("sha256", storedSalt)
    .update(plainPassword)
    .digest("hex");
  return {
    valid: safeHexEqual(storedHash, legacyCandidate),
    needsUpgrade: true,
  };
}

const userSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    penName: {
      type: String,
      trim: true,
      default: "",
      maxlength: 80,
    },
    preferredAuthorIdentity: {
      type: String,
      enum: ["real", "pen"],
      default: "real",
    },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    password: {
      type: String,
      required: true,
    },
    salt: {
      type: String,
    },
    profileImageURL: {
      type: String,
      default: "/images/default.png",
    },
    bio: {
      type: String,
      trim: true,
      default: "",
      maxlength: 240,
    },
    role: {
      type: String,
      enum: ["USER", "ADMIN"],
      default: "USER",
    },
    isEditorialAccount: {
      type: Boolean,
      default: false,
    },
    bookmarks: {
      type: [{ type: Schema.Types.ObjectId, ref: "blog" }],
      default: [],
    },
    tokenVersion: {
      type: Number,
      default: 0,
    },
    resetPasswordTokenHash: {
      type: String,
      default: null,
    },
    resetPasswordExpiresAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

userSchema.pre("save", function () {
  const user = this;

  if (user.isModified("email") && typeof user.email === "string") {
    user.email = normalizeEmail(user.email);
  }

  if (!user.isModified("password")) return;
  if (typeof user.password === "string" && user.password.startsWith(SCRYPT_PREFIX)) {
    return;
  }

  const { salt, hash } = hashPasswordScrypt(user.password);
  this.salt = salt;
  this.password = hash;
});

userSchema.static("matchPasswordAndGenerateToken", async function (email, password) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || typeof password !== "string" || !password) {
    throw new Error("Incorrect Email or Password");
  }

  let user;
  if (isDbConnected()) {
    user = await this.findOne({ email: normalizedEmail });
    if (!user && typeof email === "string" && email.trim() !== normalizedEmail) {
      user = await this.findOne({ email: email.trim() });
    }
  } else {
    user = memoryStore.users.find(
      (u) => normalizeEmail(u.email) === normalizedEmail
    );
  }

  if (!user || user.isEditorialAccount) {
    throw new Error("Incorrect Email or Password");
  }

  const verification = verifyPasswordRecord(password, user.password, user.salt);
  if (!verification.valid) {
    throw new Error("Incorrect Email or Password");
  }

  if (verification.needsUpgrade) {
    const upgraded = hashPasswordScrypt(password);
    if (isDbConnected()) {
      await this.updateOne(
        { _id: user._id },
        {
          $set: {
            salt: upgraded.salt,
            password: upgraded.hash,
            email: normalizedEmail,
          },
        }
      );
    } else {
      user.salt = upgraded.salt;
      user.password = upgraded.hash;
      user.email = normalizedEmail;
      user.updatedAt = new Date();
      persistMemoryStore();
    }
  }

  return createTokenForUser(user);
});

const MongooseUser = model("user", userSchema);

function hashResetToken(rawToken) {
  return createHash("sha256").update(String(rawToken || "")).digest("hex");
}

function stripSensitiveFields(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete plain.password;
  delete plain.salt;
  delete plain.resetPasswordTokenHash;
  delete plain.resetPasswordExpiresAt;
  return plain;
}

function applyProjection(doc, projection) {
  if (!doc) return null;
  if (!projection || typeof projection !== "string") {
    return stripSensitiveFields(doc);
  }
  const fields = projection.trim().split(/\s+/).filter(Boolean);
  if (fields.length === 0) {
    return stripSensitiveFields(doc);
  }

  const isExclusionOnly = fields.every((field) => field.startsWith("-"));
  if (isExclusionOnly) {
    const plain = stripSensitiveFields(doc);
    for (const field of fields) {
      const name = field.slice(1);
      if (name && name !== "_id") {
        delete plain[name];
      }
    }
    return plain;
  }

  const projected = { _id: doc._id };
  for (const field of fields) {
    if (
      field.startsWith("-") ||
      field === "password" ||
      field === "salt" ||
      field === "resetPasswordTokenHash" ||
      field === "resetPasswordExpiresAt"
    ) {
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(doc, field)) {
      projected[field] = doc[field];
    }
  }
  return projected;
}

const User = {
  async create({ fullName, email, password, penName = "", preferredAuthorIdentity = "real" }) {
    const normalizedEmail = normalizeEmail(email);
    const cleanName = typeof fullName === "string" ? fullName.trim() : "";
    const cleanPenName = typeof penName === "string" ? penName.trim().slice(0, 80) : "";
    const identity = preferredAuthorIdentity === "pen" && cleanPenName ? "pen" : "real";

    if (isDbConnected()) {
      const existing = await MongooseUser.findOne(
        { email: normalizedEmail },
        "_id"
      ).lean();
      if (existing) {
        const err = new Error("An account with this email already exists.");
        err.code = "DUPLICATE_EMAIL";
        throw err;
      }
      const created = await MongooseUser.create({
        fullName: cleanName,
        penName: cleanPenName,
        preferredAuthorIdentity: identity,
        email: normalizedEmail,
        password,
        role: "USER",
      });
      return stripSensitiveFields(created);
    }

    const existingMemory = memoryStore.users.find(
      (u) => normalizeEmail(u.email) === normalizedEmail
    );
    if (existingMemory) {
      const err = new Error("An account with this email already exists.");
      err.code = "DUPLICATE_EMAIL";
      throw err;
    }

    const { salt, hash } = hashPasswordScrypt(password);
    const doc = {
      _id: generateId(),
      fullName: cleanName,
      penName: cleanPenName,
      preferredAuthorIdentity: identity,
      email: normalizedEmail,
      password: hash,
      salt,
      profileImageURL: "/images/default.png",
      bio: "",
      role: "USER",
      isEditorialAccount: false,
      bookmarks: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryStore.users.push(doc);
    persistMemoryStore();
    return stripSensitiveFields(doc);
  },

  async findOrCreateEditorialAccount({ fullName, email, profileImageURL, bio }) {
    const normalizedEmail = normalizeEmail(email);
    const cleanName = typeof fullName === "string" ? fullName.trim() : "Everyday Philosophy";
    const cleanBio = typeof bio === "string" ? bio.trim().slice(0, 240) : "";
    const avatar =
      typeof profileImageURL === "string" && profileImageURL.trim()
        ? profileImageURL.trim()
        : "/images/editorial/everyday-philosophy-mark.svg";

    if (isDbConnected()) {
      const existing = await MongooseUser.findOneAndUpdate(
        { email: normalizedEmail },
        {
          $setOnInsert: {
            fullName: cleanName,
            penName: "",
            preferredAuthorIdentity: "real",
            email: normalizedEmail,
            password: randomBytes(32).toString("hex"),
            salt: "",
            profileImageURL: avatar,
            bio: cleanBio,
            role: "USER",
            isEditorialAccount: true,
          },
        },
        { upsert: true, returnDocument: "after", select: "-password -salt" }
      ).lean();

      if (existing && (!existing.isEditorialAccount || existing.profileImageURL !== avatar || (cleanBio && existing.bio !== cleanBio))) {
        const patch = {
          isEditorialAccount: true,
          profileImageURL: avatar,
        };
        if (cleanBio) patch.bio = cleanBio;
        const patched = await MongooseUser.findByIdAndUpdate(
          existing._id,
          { $set: patch },
          { returnDocument: "after", select: "-password -salt" }
        ).lean();
        return stripSensitiveFields(patched || existing);
      }
      return stripSensitiveFields(existing);
    }

    const existingMemory = memoryStore.users.find(
      (u) => normalizeEmail(u.email) === normalizedEmail
    );
    if (existingMemory) {
      let changed = false;
      if (!existingMemory.isEditorialAccount) {
        existingMemory.isEditorialAccount = true;
        changed = true;
      }
      if (existingMemory.profileImageURL !== avatar) {
        existingMemory.profileImageURL = avatar;
        changed = true;
      }
      if (cleanBio && existingMemory.bio !== cleanBio) {
        existingMemory.bio = cleanBio;
        changed = true;
      }
      if (changed) {
        persistMemoryStore();
      }
      return stripSensitiveFields(existingMemory);
    }

    const { salt, hash } = hashPasswordScrypt(randomBytes(32).toString("hex"));
    const doc = {
      _id: generateId(),
      fullName: cleanName,
      penName: "",
      preferredAuthorIdentity: "real",
      email: normalizedEmail,
      password: hash,
      salt,
      profileImageURL: avatar,
      bio: cleanBio,
      role: "USER",
      isEditorialAccount: true,
      bookmarks: [],
      createdAt: new Date("2026-01-15T09:00:00Z"),
      updatedAt: new Date("2026-01-15T09:00:00Z"),
    };
    memoryStore.users.push(doc);
    persistMemoryStore();
    return stripSensitiveFields(doc);
  },

  async findOne(query) {
    if (isDbConnected()) {
      return MongooseUser.findOne(
        query,
        "-password -salt -resetPasswordTokenHash -resetPasswordExpiresAt"
      );
    }
    const found =
      memoryStore.users.find((u) =>
        Object.entries(query).every(([k, v]) => u[k] === v)
      ) || null;
    return stripSensitiveFields(found);
  },

  async findById(id, projection) {
    if (typeof id !== "string" && !mongoose.isValidObjectId(id)) {
      return null;
    }
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      const safeProjection =
        typeof projection === "string" && projection.trim()
          ? projection
          : "-password -salt -resetPasswordTokenHash -resetPasswordExpiresAt";
      return MongooseUser.findById(id, safeProjection);
    }
    const found =
      memoryStore.users.find((u) => String(u._id) === String(id)) || null;
    return applyProjection(found, projection);
  },

  async findByIdAndUpdate(id, updates) {
    const safeUpdates = {};
    if (typeof updates.fullName === "string") {
      safeUpdates.fullName = updates.fullName.trim();
    }
    if (typeof updates.penName === "string") {
      safeUpdates.penName = updates.penName.trim().slice(0, 80);
    }
    if (
      updates.preferredAuthorIdentity === "real" ||
      updates.preferredAuthorIdentity === "pen"
    ) {
      safeUpdates.preferredAuthorIdentity = updates.preferredAuthorIdentity;
    }
    if (typeof updates.profileImageURL === "string") {
      safeUpdates.profileImageURL = updates.profileImageURL;
    }
    if (typeof updates.bio === "string") {
      safeUpdates.bio = updates.bio.trim().slice(0, 240);
    }

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      return MongooseUser.findByIdAndUpdate(id, safeUpdates, {
        returnDocument: "after",
        runValidators: true,
        select: "-password -salt",
      });
    }
    const found = memoryStore.users.find((u) => String(u._id) === String(id));
    if (!found) return null;
    Object.assign(found, safeUpdates, { updatedAt: new Date() });
    persistMemoryStore();
    return stripSensitiveFields(found);
  },

  async updatePassword(userId, currentPassword, newPassword) {
    if (!userId || typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return { ok: false, error: "Invalid password update request." };
    }

    let user;
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(userId)) {
        return { ok: false, error: "User not found." };
      }
      user = await MongooseUser.findById(userId);
    } else {
      user = memoryStore.users.find((u) => String(u._id) === String(userId));
    }

    if (!user || user.isEditorialAccount) {
      return { ok: false, error: "Account not found." };
    }

    const verification = verifyPasswordRecord(currentPassword, user.password, user.salt);
    if (!verification.valid) {
      return { ok: false, error: "Current password is incorrect." };
    }

    const { salt, hash } = hashPasswordScrypt(newPassword);
    let nextTokenVersion = 1;
    if (isDbConnected()) {
      const updated = await MongooseUser.findByIdAndUpdate(
        user._id,
        {
          $set: {
            salt,
            password: hash,
            resetPasswordTokenHash: null,
            resetPasswordExpiresAt: null,
          },
          $inc: { tokenVersion: 1 },
        },
        {
          returnDocument: "after",
          select: "-password -salt -resetPasswordTokenHash -resetPasswordExpiresAt",
        }
      ).lean();
      return { ok: true, user: stripSensitiveFields(updated || user) };
    } else {
      nextTokenVersion =
        (typeof user.tokenVersion === "number" && Number.isFinite(user.tokenVersion)
          ? user.tokenVersion
          : 0) + 1;
      user.salt = salt;
      user.password = hash;
      user.tokenVersion = nextTokenVersion;
      user.resetPasswordTokenHash = null;
      user.resetPasswordExpiresAt = null;
      user.updatedAt = new Date();
      persistMemoryStore();
    }

    return { ok: true, user: stripSensitiveFields(user) };
  },

  async createPasswordResetToken(email, ttlMs = 30 * 60 * 1000) {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) return null;

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + ttlMs);

    if (isDbConnected()) {
      const updated = await MongooseUser.findOneAndUpdate(
        { email: normalizedEmail, isEditorialAccount: { $ne: true } },
        {
          $set: {
            resetPasswordTokenHash: tokenHash,
            resetPasswordExpiresAt: expiresAt,
          },
        },
        {
          returnDocument: "after",
          select: "_id fullName email",
        }
      ).lean();
      if (!updated) return null;
      return {
        user: {
          _id: String(updated._id),
          fullName: updated.fullName,
          email: updated.email,
        },
        token: rawToken,
        expiresAt,
      };
    }

    const found = memoryStore.users.find(
      (u) => normalizeEmail(u.email) === normalizedEmail && !u.isEditorialAccount
    );
    if (!found) return null;
    found.resetPasswordTokenHash = tokenHash;
    found.resetPasswordExpiresAt = expiresAt;
    found.updatedAt = new Date();
    persistMemoryStore();
    return {
      user: {
        _id: String(found._id),
        fullName: found.fullName,
        email: found.email,
      },
      token: rawToken,
      expiresAt,
    };
  },

  async verifyPasswordResetToken(rawToken) {
    if (typeof rawToken !== "string" || rawToken.trim().length < 32) {
      return false;
    }
    const tokenHash = hashResetToken(rawToken.trim());
    const now = new Date();

    if (isDbConnected()) {
      const doc = await MongooseUser.findOne(
        {
          resetPasswordTokenHash: tokenHash,
          resetPasswordExpiresAt: { $gt: now },
          isEditorialAccount: { $ne: true },
        },
        "_id resetPasswordTokenHash"
      ).lean();
      if (!doc || typeof doc.resetPasswordTokenHash !== "string") return false;
      return safeHexEqual(doc.resetPasswordTokenHash, tokenHash);
    }

    const found = memoryStore.users.find(
      (u) =>
        !u.isEditorialAccount &&
        typeof u.resetPasswordTokenHash === "string" &&
        u.resetPasswordExpiresAt &&
        new Date(u.resetPasswordExpiresAt) > now &&
        safeHexEqual(u.resetPasswordTokenHash, tokenHash)
    );
    return Boolean(found);
  },

  async consumePasswordResetToken(rawToken, newPassword) {
    if (
      typeof rawToken !== "string" ||
      rawToken.trim().length < 32 ||
      typeof newPassword !== "string" ||
      !newPassword
    ) {
      return { ok: false, error: "Invalid or expired reset link." };
    }

    const tokenHash = hashResetToken(rawToken.trim());
    const now = new Date();
    const { salt, hash } = hashPasswordScrypt(newPassword);

    if (isDbConnected()) {
      const updated = await MongooseUser.findOneAndUpdate(
        {
          resetPasswordTokenHash: tokenHash,
          resetPasswordExpiresAt: { $gt: now },
          isEditorialAccount: { $ne: true },
        },
        {
          $set: {
            salt,
            password: hash,
            resetPasswordTokenHash: null,
            resetPasswordExpiresAt: null,
          },
          $inc: { tokenVersion: 1 },
        },
        {
          returnDocument: "after",
          select: "_id email fullName tokenVersion",
        }
      ).lean();

      if (!updated) {
        return {
          ok: false,
          error:
            "This password reset link is invalid or has expired. Please request a new one.",
        };
      }
      return { ok: true, userId: String(updated._id) };
    }

    const found = memoryStore.users.find(
      (u) =>
        !u.isEditorialAccount &&
        typeof u.resetPasswordTokenHash === "string" &&
        u.resetPasswordExpiresAt &&
        new Date(u.resetPasswordExpiresAt) > now &&
        safeHexEqual(u.resetPasswordTokenHash, tokenHash)
    );
    if (!found) {
      return {
        ok: false,
        error:
          "This password reset link is invalid or has expired. Please request a new one.",
      };
    }

    found.salt = salt;
    found.password = hash;
    found.tokenVersion =
      (typeof found.tokenVersion === "number" && Number.isFinite(found.tokenVersion)
        ? found.tokenVersion
        : 0) + 1;
    found.resetPasswordTokenHash = null;
    found.resetPasswordExpiresAt = null;
    found.updatedAt = new Date();
    persistMemoryStore();
    return { ok: true, userId: String(found._id) };
  },

  async findIdsByNameRegex(regex) {
    if (!(regex instanceof RegExp)) return [];
    if (isDbConnected()) {
      const docs = await MongooseUser.find(
        { $or: [{ fullName: regex }, { penName: regex }] },
        "_id"
      ).lean();
      return docs.map((d) => d._id);
    }
    return memoryStore.users
      .filter(
        (u) =>
          (typeof u.fullName === "string" && regex.test(u.fullName)) ||
          (typeof u.penName === "string" && regex.test(u.penName))
      )
      .map((u) => u._id);
  },

  async getBookmarkIds(userId) {
    if (!userId) return [];
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(userId)) return [];
      const doc = await MongooseUser.findById(userId, "bookmarks").lean();
      return Array.isArray(doc && doc.bookmarks)
        ? doc.bookmarks.map((id) => String(id))
        : [];
    }
    const found = memoryStore.users.find(
      (u) => String(u._id) === String(userId)
    );
    return Array.isArray(found && found.bookmarks)
      ? found.bookmarks.map((id) => String(id))
      : [];
  },

  async toggleBookmark(userId, blogId, action = "toggle") {
    if (!userId || !blogId) return null;
    const targetBlogId = String(blogId);

    if (isDbConnected()) {
      if (
        !mongoose.isValidObjectId(userId) ||
        !mongoose.isValidObjectId(targetBlogId)
      ) {
        return null;
      }
      const existing = await MongooseUser.findById(userId, "bookmarks").lean();
      if (!existing) return null;

      const currentBookmarks = Array.isArray(existing.bookmarks)
        ? existing.bookmarks.map((id) => String(id))
        : [];
      const currentlyBookmarked = currentBookmarks.includes(targetBlogId);
      const shouldBookmark =
        action === "add"
          ? true
          : action === "remove"
            ? false
            : !currentlyBookmarked;

      const updateOp = shouldBookmark
        ? { $addToSet: { bookmarks: targetBlogId } }
        : { $pull: { bookmarks: targetBlogId } };

      const updated = await MongooseUser.findByIdAndUpdate(userId, updateOp, {
        returnDocument: "after",
        select: "bookmarks",
      }).lean();

      const updatedList = Array.isArray(updated && updated.bookmarks)
        ? updated.bookmarks
        : [];
      return {
        bookmarked: shouldBookmark,
        bookmarkCount: updatedList.length,
      };
    }

    const found = memoryStore.users.find(
      (u) => String(u._id) === String(userId)
    );
    if (!found) return null;

    const unique = Array.from(
      new Set(
        (Array.isArray(found.bookmarks) ? found.bookmarks : []).map((id) =>
          String(id)
        )
      )
    );
    const currentlyBookmarked = unique.includes(targetBlogId);
    const shouldBookmark =
      action === "add"
        ? true
        : action === "remove"
          ? false
          : !currentlyBookmarked;

    if (shouldBookmark) {
      if (!currentlyBookmarked) {
        unique.push(targetBlogId);
      }
    } else {
      const idx = unique.indexOf(targetBlogId);
      if (idx !== -1) {
        unique.splice(idx, 1);
      }
    }

    found.bookmarks = unique;
    found.updatedAt = new Date();
    persistMemoryStore();

    return {
      bookmarked: shouldBookmark,
      bookmarkCount: unique.length,
    };
  },

  async removeBookmarkEverywhere(blogId) {
    if (!blogId) return;
    const targetBlogId = String(blogId);

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(targetBlogId)) return;
      await MongooseUser.updateMany(
        { bookmarks: targetBlogId },
        { $pull: { bookmarks: targetBlogId } }
      );
      return;
    }

    let changed = false;
    for (const u of memoryStore.users) {
      if (!Array.isArray(u.bookmarks) || u.bookmarks.length === 0) continue;
      const filtered = u.bookmarks.filter((id) => String(id) !== targetBlogId);
      if (filtered.length !== u.bookmarks.length) {
        u.bookmarks = filtered;
        changed = true;
      }
    }
    if (changed) {
      persistMemoryStore();
    }
  },

  async matchPasswordAndGenerateToken(email, password) {
    return MongooseUser.matchPasswordAndGenerateToken(email, password);
  },
};

module.exports = User;
