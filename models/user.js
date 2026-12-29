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
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

function hashResetToken(rawToken) {
  if (typeof rawToken !== "string" || !rawToken.trim()) return "";
  return createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
}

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
      required: false,
      default: null,
    },
    salt: {
      type: String,
      default: "",
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
      default: undefined,
    },
    authProvider: {
      type: String,
      enum: ["local", "google"],
      default: "local",
    },
    emailVerified: {
      type: Boolean,
      default: false,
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
  if (typeof user.password !== "string" || !user.password) return;
  if (user.password.startsWith(SCRYPT_PREFIX)) {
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

  if (!user || user.isEditorialAccount || !user.password || !user.salt) {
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

function stripSensitiveFields(doc) {
  if (!doc) return null;
  const plain = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  delete plain.password;
  delete plain.salt;
  delete plain.googleId;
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
      field === "googleId" ||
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
      authProvider: "local",
      emailVerified: false,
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

  async findOrCreateGoogleUser({
    googleId,
    email,
    fullName,
    profileImageURL,
    emailVerified,
  }) {
    const cleanGoogleId = typeof googleId === "string" ? googleId.trim() : "";
    const normalizedEmail = normalizeEmail(email);
    const cleanName =
      typeof fullName === "string" && fullName.trim()
        ? fullName.trim().slice(0, 100)
        : normalizedEmail
          ? normalizedEmail.split("@")[0].slice(0, 100)
          : "Reader";
    const avatar =
      typeof profileImageURL === "string" && profileImageURL.trim()
        ? profileImageURL.trim()
        : "/images/default.png";

    if (!cleanGoogleId || !normalizedEmail) {
      return { ok: false, code: "INVALID_GOOGLE_PROFILE" };
    }
    if (emailVerified !== true) {
      return { ok: false, code: "GOOGLE_EMAIL_UNVERIFIED" };
    }

    if (isDbConnected()) {
      // 1. Existing user matched by immutable Google subject ID
      const byGoogleId = await MongooseUser.findOne({ googleId: cleanGoogleId });
      if (byGoogleId) {
        if (byGoogleId.isEditorialAccount) {
          return { ok: false, code: "ACCOUNT_CONFLICT" };
        }
        const shouldFillAvatar =
          (!byGoogleId.profileImageURL ||
            byGoogleId.profileImageURL === "/images/default.png") &&
          avatar &&
          avatar !== "/images/default.png";
        if (shouldFillAvatar) {
          const updated = await MongooseUser.findByIdAndUpdate(
            byGoogleId._id,
            { $set: { profileImageURL: avatar } },
            {
              returnDocument: "after",
              select: "-password -salt -googleId -resetPasswordTokenHash -resetPasswordExpiresAt",
            }
          ).lean();
          return { ok: true, user: stripSensitiveFields(updated || byGoogleId), isNew: false };
        }
        return { ok: true, user: stripSensitiveFields(byGoogleId), isNew: false };
      }

      // 2. Check existing account with same email — never auto-link local password accounts
      const byEmail = await MongooseUser.findOne(
        { email: normalizedEmail },
        "email googleId authProvider isEditorialAccount"
      ).lean();
      if (byEmail) {
        if (byEmail.isEditorialAccount) {
          return { ok: false, code: "ACCOUNT_CONFLICT" };
        }
        if (byEmail.googleId && byEmail.googleId !== cleanGoogleId) {
          return { ok: false, code: "GOOGLE_ACCOUNT_MISMATCH" };
        }
        return { ok: false, code: "EMAIL_EXISTS_LOCAL" };
      }

      // 3. Create new Google-only account without a local password
      try {
        const created = await MongooseUser.create({
          fullName: cleanName,
          penName: "",
          preferredAuthorIdentity: "real",
          email: normalizedEmail,
          googleId: cleanGoogleId,
          authProvider: "google",
          emailVerified: true,
          password: null,
          salt: "",
          profileImageURL: avatar,
          bio: "",
          role: "USER",
          isEditorialAccount: false,
        });
        return { ok: true, user: stripSensitiveFields(created), isNew: true };
      } catch (err) {
        if (err && err.code === 11000) {
          const raced = await MongooseUser.findOne({ googleId: cleanGoogleId });
          if (raced && !raced.isEditorialAccount) {
            return { ok: true, user: stripSensitiveFields(raced), isNew: false };
          }
          return { ok: false, code: "EMAIL_EXISTS_LOCAL" };
        }
        throw err;
      }
    }

    // Fallback memory store (local dev / automated tests)
    const byGoogleMemory = memoryStore.users.find(
      (u) => u.googleId && String(u.googleId) === cleanGoogleId
    );
    if (byGoogleMemory) {
      if (byGoogleMemory.isEditorialAccount) {
        return { ok: false, code: "ACCOUNT_CONFLICT" };
      }
      if (
        (!byGoogleMemory.profileImageURL ||
          byGoogleMemory.profileImageURL === "/images/default.png") &&
        avatar &&
        avatar !== "/images/default.png"
      ) {
        byGoogleMemory.profileImageURL = avatar;
        byGoogleMemory.updatedAt = new Date();
        persistMemoryStore();
      }
      return { ok: true, user: stripSensitiveFields(byGoogleMemory), isNew: false };
    }

    const byEmailMemory = memoryStore.users.find(
      (u) => normalizeEmail(u.email) === normalizedEmail
    );
    if (byEmailMemory) {
      if (byEmailMemory.isEditorialAccount) {
        return { ok: false, code: "ACCOUNT_CONFLICT" };
      }
      if (byEmailMemory.googleId && byEmailMemory.googleId !== cleanGoogleId) {
        return { ok: false, code: "GOOGLE_ACCOUNT_MISMATCH" };
      }
      return { ok: false, code: "EMAIL_EXISTS_LOCAL" };
    }

    const doc = {
      _id: generateId(),
      fullName: cleanName,
      penName: "",
      preferredAuthorIdentity: "real",
      email: normalizedEmail,
      googleId: cleanGoogleId,
      authProvider: "google",
      emailVerified: true,
      password: null,
      salt: "",
      profileImageURL: avatar,
      bio: "",
      role: "USER",
      isEditorialAccount: false,
      bookmarks: [],
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryStore.users.push(doc);
    persistMemoryStore();
    return { ok: true, user: stripSensitiveFields(doc), isNew: true };
  },

  async linkGoogleToLocalUser({ userId, googleId, email, profileImageURL }) {
    const cleanGoogleId = typeof googleId === "string" ? googleId.trim() : "";
    const normalizedEmail = normalizeEmail(email);
    const avatar =
      typeof profileImageURL === "string" && profileImageURL.trim()
        ? profileImageURL.trim()
        : "/images/default.png";

    if (!userId || !cleanGoogleId || !normalizedEmail) {
      return { ok: false, code: "INVALID_LINK_REQUEST" };
    }

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(userId)) {
        return { ok: false, code: "ACCOUNT_NOT_FOUND" };
      }

      const targetUser = await MongooseUser.findById(userId);
      if (!targetUser || targetUser.isEditorialAccount) {
        return { ok: false, code: "ACCOUNT_NOT_FOUND" };
      }
      if (normalizeEmail(targetUser.email) !== normalizedEmail) {
        return { ok: false, code: "EMAIL_MISMATCH" };
      }
      if (targetUser.googleId && targetUser.googleId !== cleanGoogleId) {
        return { ok: false, code: "GOOGLE_ACCOUNT_MISMATCH" };
      }

      const otherOwner = await MongooseUser.findOne(
        { googleId: cleanGoogleId, _id: { $ne: targetUser._id } },
        "_id"
      ).lean();
      if (otherOwner) {
        return { ok: false, code: "DUPLICATE_GOOGLE_ID" };
      }

      const shouldFillAvatar =
        (!targetUser.profileImageURL ||
          targetUser.profileImageURL === "/images/default.png") &&
        avatar &&
        avatar !== "/images/default.png";

      const patch = {
        googleId: cleanGoogleId,
        emailVerified: true,
      };
      if (shouldFillAvatar) {
        patch.profileImageURL = avatar;
      }

      try {
        const updated = await MongooseUser.findByIdAndUpdate(
          targetUser._id,
          { $set: patch },
          {
            returnDocument: "after",
            select: "-password -salt -googleId -resetPasswordTokenHash -resetPasswordExpiresAt",
          }
        ).lean();
        return {
          ok: true,
          user: stripSensitiveFields(updated || targetUser),
          alreadyLinked: targetUser.googleId === cleanGoogleId,
        };
      } catch (err) {
        if (err && err.code === 11000) {
          return { ok: false, code: "DUPLICATE_GOOGLE_ID" };
        }
        throw err;
      }
    }

    // Memory store path (local dev / automated tests)
    const targetMemory = memoryStore.users.find(
      (u) => String(u._id) === String(userId)
    );
    if (!targetMemory || targetMemory.isEditorialAccount) {
      return { ok: false, code: "ACCOUNT_NOT_FOUND" };
    }
    if (normalizeEmail(targetMemory.email) !== normalizedEmail) {
      return { ok: false, code: "EMAIL_MISMATCH" };
    }
    if (targetMemory.googleId && targetMemory.googleId !== cleanGoogleId) {
      return { ok: false, code: "GOOGLE_ACCOUNT_MISMATCH" };
    }
    const otherMemory = memoryStore.users.find(
      (u) =>
        u.googleId &&
        String(u.googleId) === cleanGoogleId &&
        String(u._id) !== String(targetMemory._id)
    );
    if (otherMemory) {
      return { ok: false, code: "DUPLICATE_GOOGLE_ID" };
    }

    const alreadyLinked = targetMemory.googleId === cleanGoogleId;
    targetMemory.googleId = cleanGoogleId;
    targetMemory.emailVerified = true;
    if (
      (!targetMemory.profileImageURL ||
        targetMemory.profileImageURL === "/images/default.png") &&
      avatar &&
      avatar !== "/images/default.png"
    ) {
      targetMemory.profileImageURL = avatar;
    }
    targetMemory.updatedAt = new Date();
    persistMemoryStore();
    return {
      ok: true,
      user: stripSensitiveFields(targetMemory),
      alreadyLinked,
    };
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
        "-password -salt -googleId -resetPasswordTokenHash -resetPasswordExpiresAt"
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
          : "-password -salt -googleId -resetPasswordTokenHash -resetPasswordExpiresAt";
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
    if (!user.password || !user.salt) {
      return {
        ok: false,
        error: "This account signs in with Google and does not have a local password.",
      };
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

  async issuePasswordResetToken(email) {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) {
      return { ok: false, code: "INVALID_EMAIL" };
    }

    let user;
    if (isDbConnected()) {
      user = await MongooseUser.findOne({ email: normalizedEmail });
    } else {
      user = memoryStore.users.find(
        (u) => normalizeEmail(u.email) === normalizedEmail
      );
    }

    if (!user || user.isEditorialAccount || !user.password || !user.salt) {
      return { ok: false, code: "NO_LOCAL_ACCOUNT" };
    }

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    if (isDbConnected()) {
      await MongooseUser.updateOne(
        { _id: user._id },
        {
          $set: {
            resetPasswordTokenHash: tokenHash,
            resetPasswordExpiresAt: expiresAt,
          },
        }
      );
    } else {
      user.resetPasswordTokenHash = tokenHash;
      user.resetPasswordExpiresAt = expiresAt;
      user.updatedAt = new Date();
      persistMemoryStore();
    }

    return {
      ok: true,
      user: stripSensitiveFields(user),
      rawToken,
      expiresAt,
      expiresMinutes: Math.round(RESET_TOKEN_TTL_MS / 60000),
    };
  },

  async clearPasswordResetToken(userId) {
    if (!userId) return;
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(userId)) return;
      await MongooseUser.updateOne(
        { _id: userId },
        {
          $set: {
            resetPasswordTokenHash: null,
            resetPasswordExpiresAt: null,
          },
        }
      );
      return;
    }
    const found = memoryStore.users.find((u) => String(u._id) === String(userId));
    if (!found) return;
    found.resetPasswordTokenHash = null;
    found.resetPasswordExpiresAt = null;
    persistMemoryStore();
  },

  async findUserByValidResetToken(rawToken) {
    const cleanToken = typeof rawToken === "string" ? rawToken.trim() : "";
    if (!cleanToken || !/^[a-f0-9]{64}$/i.test(cleanToken)) {
      return { ok: false, code: "INVALID_OR_EXPIRED_TOKEN" };
    }
    const tokenHash = hashResetToken(cleanToken);
    const now = new Date();

    if (isDbConnected()) {
      const user = await MongooseUser.findOne({
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: { $gt: now },
        isEditorialAccount: { $ne: true },
      }).lean();
      if (!user || !user.password || !user.salt) {
        return { ok: false, code: "INVALID_OR_EXPIRED_TOKEN" };
      }
      if (!safeHexEqual(user.resetPasswordTokenHash, tokenHash)) {
        return { ok: false, code: "INVALID_OR_EXPIRED_TOKEN" };
      }
      return { ok: true, user: stripSensitiveFields(user) };
    }

    const found = memoryStore.users.find((u) => {
      if (!u || u.isEditorialAccount || !u.password || !u.salt) return false;
      if (typeof u.resetPasswordTokenHash !== "string") return false;
      if (!u.resetPasswordExpiresAt) return false;
      const expMs = new Date(u.resetPasswordExpiresAt).getTime();
      if (!Number.isFinite(expMs) || expMs <= now.getTime()) return false;
      return safeHexEqual(u.resetPasswordTokenHash, tokenHash);
    });
    if (!found) {
      return { ok: false, code: "INVALID_OR_EXPIRED_TOKEN" };
    }
    return { ok: true, user: stripSensitiveFields(found) };
  },

  async resetPasswordWithToken(rawToken, newPassword) {
    const cleanToken = typeof rawToken === "string" ? rawToken.trim() : "";
    if (!cleanToken || !/^[a-f0-9]{64}$/i.test(cleanToken)) {
      return { ok: false, code: "INVALID_OR_EXPIRED_TOKEN" };
    }
    if (typeof newPassword !== "string" || !newPassword) {
      return { ok: false, code: "INVALID_PASSWORD" };
    }

    const tokenHash = hashResetToken(cleanToken);
    const now = new Date();
    const { salt, hash } = hashPasswordScrypt(newPassword);

    if (isDbConnected()) {
      const updated = await MongooseUser.findOneAndUpdate(
        {
          resetPasswordTokenHash: tokenHash,
          resetPasswordExpiresAt: { $gt: now },
          isEditorialAccount: { $ne: true },
          password: { $ne: null },
        },
        {
          $set: {
            salt,
            password: hash,
            emailVerified: true,
            resetPasswordTokenHash: null,
            resetPasswordExpiresAt: null,
          },
          $inc: { tokenVersion: 1 },
        },
        {
          returnDocument: "after",
          select: "-password -salt -googleId -resetPasswordTokenHash -resetPasswordExpiresAt",
        }
      ).lean();

      if (!updated) {
        return { ok: false, code: "INVALID_OR_EXPIRED_TOKEN" };
      }
      return { ok: true, user: stripSensitiveFields(updated) };
    }

    const found = memoryStore.users.find((u) => {
      if (!u || u.isEditorialAccount || !u.password || !u.salt) return false;
      if (typeof u.resetPasswordTokenHash !== "string") return false;
      if (!u.resetPasswordExpiresAt) return false;
      const expMs = new Date(u.resetPasswordExpiresAt).getTime();
      if (!Number.isFinite(expMs) || expMs <= now.getTime()) return false;
      return safeHexEqual(u.resetPasswordTokenHash, tokenHash);
    });
    if (!found) {
      return { ok: false, code: "INVALID_OR_EXPIRED_TOKEN" };
    }

    found.salt = salt;
    found.password = hash;
    found.emailVerified = true;
    found.resetPasswordTokenHash = null;
    found.resetPasswordExpiresAt = null;
    found.tokenVersion =
      (typeof found.tokenVersion === "number" && Number.isFinite(found.tokenVersion)
        ? found.tokenVersion
        : 0) + 1;
    found.updatedAt = new Date();
    persistMemoryStore();

    return { ok: true, user: stripSensitiveFields(found) };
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
