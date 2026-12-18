const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const {
  memoryStore,
  isDbConnected,
  generateId,
  persistMemoryStore,
} = require("../services/memoryStore");
const {
  storyMatchesTopicSlug,
  slugToLooseMatchRegex,
} = require("../services/storyHelpers");

const blogSchema = new Schema(
  {
    title: {
      type: String,
      required: true,
    },
    body: {
      type: String,
      default: "",
    },
    topic: {
      type: String,
      trim: true,
      default: "Reflections",
    },
    topicSlug: {
      type: String,
      trim: true,
      default: "reflections",
    },
    tags: {
      type: [String],
      default: [],
    },
    slug: {
      type: String,
      trim: true,
      default: "",
    },
    excerpt: {
      type: String,
      trim: true,
      default: "",
    },
    coverImageURL: {
      type: String,
      default: "",
    },
    coverImageAlt: {
      type: String,
      trim: true,
      default: "",
    },
    authorIdentity: {
      type: String,
      enum: ["real", "pen"],
      default: "real",
    },
    isEditorial: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ["draft", "published"],
      default: "published",
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
    likes: {
      type: [{ type: Schema.Types.ObjectId, ref: "user" }],
      default: [],
    },
  },
  { timestamps: true }
);

blogSchema.index({ status: 1, createdAt: -1 });
blogSchema.index({ status: 1, topicSlug: 1, createdAt: -1 });
blogSchema.index({ createdBy: 1, createdAt: -1 });
blogSchema.index({ topic: 1 });
blogSchema.index({ title: "text", body: "text", topic: "text" });

const MongooseBlog = model("blog", blogSchema);

function normalizeStatus(rawStatus) {
  return rawStatus === "draft" ? "draft" : "published";
}

function isPublishedDoc(blog) {
  return Boolean(blog) && normalizeStatus(blog.status) !== "draft";
}

function populatePublicAuthor(doc) {
  if (!doc) return null;
  const author = memoryStore.users.find(
    (u) => String(u._id) === String(doc.createdBy)
  );
  return {
    ...doc,
    status: normalizeStatus(doc.status),
    topic: typeof doc.topic === "string" ? doc.topic : "",
    topicSlug: typeof doc.topicSlug === "string" ? doc.topicSlug : "",
    tags: Array.isArray(doc.tags) ? [...doc.tags] : [],
    slug: typeof doc.slug === "string" ? doc.slug : "",
    excerpt: typeof doc.excerpt === "string" ? doc.excerpt : "",
    coverImageAlt: typeof doc.coverImageAlt === "string" ? doc.coverImageAlt : "",
    authorIdentity: doc.authorIdentity === "pen" ? "pen" : "real",
    isEditorial: Boolean(doc.isEditorial),
    likes: Array.isArray(doc.likes) ? [...doc.likes] : [],
    createdBy: author
      ? {
          _id: author._id,
          fullName: author.fullName,
          penName: typeof author.penName === "string" ? author.penName : "",
          bio: typeof author.bio === "string" ? author.bio : "",
          profileImageURL: author.profileImageURL || "/images/default.png",
          isEditorialAccount: Boolean(author.isEditorialAccount),
        }
      : {
          fullName: "Everyday Philosophy Writer",
          penName: "",
          bio: "",
          profileImageURL: "/images/default.png",
          isEditorialAccount: false,
        },
  };
}

function matchesMemoryQuery(blog, queryEntries) {
  return queryEntries.every(([key, value]) => {
    const fieldValue = key === "status" ? normalizeStatus(blog.status) : blog[key];
    if (value && typeof value === "object") {
      if (Array.isArray(value.$in)) {
        const allowed = new Set(value.$in.map((v) => String(v)));
        return allowed.has(String(fieldValue));
      }
      if (Object.prototype.hasOwnProperty.call(value, "$ne")) {
        return String(fieldValue) !== String(value.$ne);
      }
    }
    return String(fieldValue) === String(value);
  });
}

const Blog = {
  async create(data) {
    const cleanStatus = normalizeStatus(data.status);
    const authorIdentity = data.authorIdentity === "pen" ? "pen" : "real";
    if (isDbConnected()) {
      return MongooseBlog.create({
        ...data,
        authorIdentity,
        status: cleanStatus,
      });
    }
    const createdAt = data.createdAt ? new Date(data.createdAt) : new Date();
    const doc = {
      _id: generateId(),
      ...data,
      authorIdentity,
      status: cleanStatus,
      topic: typeof data.topic === "string" ? data.topic : "Reflections",
      topicSlug: typeof data.topicSlug === "string" ? data.topicSlug : "reflections",
      tags: Array.isArray(data.tags) ? [...data.tags] : [],
      slug: typeof data.slug === "string" ? data.slug : "",
      excerpt: typeof data.excerpt === "string" ? data.excerpt : "",
      coverImageAlt: typeof data.coverImageAlt === "string" ? data.coverImageAlt : "",
      isEditorial: Boolean(data.isEditorial),
      likes: [],
      createdAt,
      updatedAt: data.updatedAt ? new Date(data.updatedAt) : createdAt,
    };
    memoryStore.blogs.push(doc);
    persistMemoryStore();
    return doc;
  },

  async updateById(id, updates) {
    if (!id) return null;
    const safeUpdates = {};
    if (typeof updates.title === "string") safeUpdates.title = updates.title.trim();
    if (typeof updates.body === "string") safeUpdates.body = updates.body;
    if (typeof updates.topic === "string") safeUpdates.topic = updates.topic;
    if (typeof updates.topicSlug === "string") safeUpdates.topicSlug = updates.topicSlug;
    if (Array.isArray(updates.tags)) safeUpdates.tags = updates.tags;
    if (typeof updates.coverImageURL === "string") {
      safeUpdates.coverImageURL = updates.coverImageURL;
    }
    if (typeof updates.coverImageAlt === "string") {
      safeUpdates.coverImageAlt = updates.coverImageAlt;
    }
    if (updates.authorIdentity === "pen" || updates.authorIdentity === "real") {
      safeUpdates.authorIdentity = updates.authorIdentity;
    }
    if (typeof updates.status === "string") {
      safeUpdates.status = normalizeStatus(updates.status);
    }

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      return MongooseBlog.findByIdAndUpdate(id, safeUpdates, {
        new: true,
        runValidators: true,
      });
    }

    const found = memoryStore.blogs.find((b) => String(b._id) === String(id));
    if (!found) return null;
    Object.assign(found, safeUpdates, { updatedAt: new Date() });
    persistMemoryStore();
    return {
      ...found,
      status: normalizeStatus(found.status),
    };
  },

  async deleteById(id) {
    if (!id) return null;
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      return MongooseBlog.findByIdAndDelete(id).lean();
    }
    const idx = memoryStore.blogs.findIndex((b) => String(b._id) === String(id));
    if (idx === -1) return null;
    const [removed] = memoryStore.blogs.splice(idx, 1);
    persistMemoryStore();
    return removed;
  },

  async findOneBySlugOrTitle(slug, title, createdBy) {
    if (isDbConnected()) {
      const clauses = [];
      if (slug) clauses.push({ slug });
      if (title && createdBy) clauses.push({ title, createdBy });
      if (clauses.length === 0) return null;
      return MongooseBlog.findOne({ $or: clauses }).lean();
    }
    return (
      memoryStore.blogs.find(
        (b) =>
          (slug && b.slug === slug) ||
          (title && createdBy && b.title === title && String(b.createdBy) === String(createdBy))
      ) || null
    );
  },

  find(query = {}) {
    if (isDbConnected()) {
      return MongooseBlog.find(query);
    }
    const queryEntries =
      query && typeof query === "object" ? Object.entries(query) : [];
    const results = memoryStore.blogs.filter((blog) =>
      matchesMemoryQuery(blog, queryEntries)
    );
    let shouldPopulate = false;
    let limitCount = null;
    const chain = {
      sort(sortSpec) {
        if (sortSpec && sortSpec.createdAt) {
          const dir = sortSpec.createdAt < 0 ? -1 : 1;
          results.sort(
            (a, b) =>
              dir * (new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
          );
        }
        return chain;
      },
      limit(n) {
        const parsed = Number(n);
        if (Number.isFinite(parsed) && parsed >= 0) {
          limitCount = parsed;
        }
        return chain;
      },
      populate() {
        shouldPopulate = true;
        return chain;
      },
      then(resolve, reject) {
        const sliced =
          limitCount !== null ? results.slice(0, limitCount) : results;
        const output = shouldPopulate
          ? sliced.map(populatePublicAuthor)
          : sliced.map((doc) => ({
              ...doc,
              status: normalizeStatus(doc.status),
              topic: typeof doc.topic === "string" ? doc.topic : "",
              topicSlug: typeof doc.topicSlug === "string" ? doc.topicSlug : "",
              tags: Array.isArray(doc.tags) ? [...doc.tags] : [],
              likes: Array.isArray(doc.likes) ? [...doc.likes] : [],
            }));
        return Promise.resolve(output).then(resolve, reject);
      },
    };
    return chain;
  },

  findById(id) {
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) {
        return {
          populate: async () => null,
          then: (resolve, reject) => Promise.resolve(null).then(resolve, reject),
        };
      }
      return MongooseBlog.findById(id);
    }
    const found =
      memoryStore.blogs.find((b) => String(b._id) === String(id)) || null;
    return {
      populate: async () => populatePublicAuthor(found),
      then: (resolve, reject) =>
        Promise.resolve(
          found
            ? {
                ...found,
                status: normalizeStatus(found.status),
                topic: typeof found.topic === "string" ? found.topic : "",
                topicSlug: typeof found.topicSlug === "string" ? found.topicSlug : "",
                tags: Array.isArray(found.tags) ? [...found.tags] : [],
                likes: Array.isArray(found.likes) ? [...found.likes] : [],
              }
            : null
        ).then(resolve, reject),
    };
  },

  async existsById(id, { publishedOnly = false } = {}) {
    if (!id || typeof id !== "string") return false;
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return false;
      const filter = publishedOnly
        ? { _id: id, status: { $ne: "draft" } }
        : { _id: id };
      const doc = await MongooseBlog.exists(filter);
      return Boolean(doc);
    }
    return memoryStore.blogs.some(
      (b) =>
        String(b._id) === String(id) &&
        (!publishedOnly || isPublishedDoc(b))
    );
  },

  async toggleLike(blogId, userId, action = "toggle") {
    if (!blogId || !userId) return null;
    const targetBlogId = String(blogId);
    const targetUserId = String(userId);

    if (isDbConnected()) {
      if (
        !mongoose.isValidObjectId(targetBlogId) ||
        !mongoose.isValidObjectId(targetUserId)
      ) {
        return null;
      }
      const existing = await MongooseBlog.findById(targetBlogId, "likes").lean();
      if (!existing) return null;

      const currentLikes = Array.isArray(existing.likes)
        ? existing.likes.map((id) => String(id))
        : [];
      const currentlyLiked = currentLikes.includes(targetUserId);
      const shouldLike =
        action === "like"
          ? true
          : action === "unlike"
            ? false
            : !currentlyLiked;

      const updateOp = shouldLike
        ? { $addToSet: { likes: targetUserId } }
        : { $pull: { likes: targetUserId } };

      const updated = await MongooseBlog.findByIdAndUpdate(
        targetBlogId,
        updateOp,
        { new: true, select: "likes" }
      ).lean();

      const updatedLikes = Array.isArray(updated && updated.likes)
        ? updated.likes
        : [];
      return {
        liked: shouldLike,
        likeCount: updatedLikes.length,
      };
    }

    const found = memoryStore.blogs.find(
      (b) => String(b._id) === targetBlogId
    );
    if (!found) return null;

    const unique = Array.from(
      new Set(
        (Array.isArray(found.likes) ? found.likes : []).map((id) => String(id))
      )
    );
    const currentlyLiked = unique.includes(targetUserId);
    const shouldLike =
      action === "like"
        ? true
        : action === "unlike"
          ? false
          : !currentlyLiked;

    if (shouldLike) {
      if (!currentlyLiked) {
        unique.push(targetUserId);
      }
    } else {
      const idx = unique.indexOf(targetUserId);
      if (idx !== -1) {
        unique.splice(idx, 1);
      }
    }

    found.likes = unique;
    found.updatedAt = new Date();
    persistMemoryStore();

    return {
      liked: shouldLike,
      likeCount: unique.length,
    };
  },

  async findByTopicSlug(topicSlug) {
    if (!topicSlug || typeof topicSlug !== "string") return [];
    const looseRegex = slugToLooseMatchRegex(topicSlug);

    if (isDbConnected()) {
      const candidates = await MongooseBlog.find({
        status: { $ne: "draft" },
        $or: looseRegex
          ? [{ topicSlug }, { topic: looseRegex }, { tags: looseRegex }]
          : [{ topicSlug }],
      })
        .sort({ createdAt: -1 })
        .populate("createdBy", "fullName penName bio profileImageURL isEditorialAccount");
      return candidates.filter((blog) => storyMatchesTopicSlug(blog, topicSlug));
    }

    return memoryStore.blogs
      .filter((blog) => isPublishedDoc(blog) && storyMatchesTopicSlug(blog, topicSlug))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .map(populatePublicAuthor);
  },

  async search({ regex = null, topicSlug = "", authorIds = [], page = 1, limit = 9 }) {
    const hasRegex = regex instanceof RegExp;
    const hasTopic = typeof topicSlug === "string" && topicSlug.length > 0;
    if (!hasRegex && !hasTopic) {
      return { blogs: [], totalCount: 0 };
    }
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(24, Math.max(1, Number(limit) || 9));
    const skip = (safePage - 1) * safeLimit;

    if (isDbConnected()) {
      const andClauses = [{ status: { $ne: "draft" } }];
      if (hasRegex) {
        const orClauses = [
          { title: regex },
          { body: regex },
          { topic: regex },
          { tags: regex },
        ];
        if (Array.isArray(authorIds) && authorIds.length > 0) {
          orClauses.push({ createdBy: { $in: authorIds } });
        }
        andClauses.push({ $or: orClauses });
      }

      const filter = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

      if (hasTopic) {
        const candidates = await MongooseBlog.find(filter)
          .sort({ createdAt: -1 })
          .populate("createdBy", "fullName penName bio profileImageURL isEditorialAccount");
        const exact = candidates.filter((blog) =>
          storyMatchesTopicSlug(blog, topicSlug)
        );
        return {
          blogs: exact.slice(skip, skip + safeLimit),
          totalCount: exact.length,
        };
      }

      const [totalCount, blogs] = await Promise.all([
        MongooseBlog.countDocuments(filter),
        MongooseBlog.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(safeLimit)
          .populate("createdBy", "fullName penName bio profileImageURL isEditorialAccount"),
      ]);
      return { blogs, totalCount };
    }

    const authorIdSet = new Set(
      (Array.isArray(authorIds) ? authorIds : []).map((id) => String(id))
    );
    const matched = memoryStore.blogs
      .filter((blog) => {
        if (!isPublishedDoc(blog)) {
          return false;
        }
        if (hasTopic && !storyMatchesTopicSlug(blog, topicSlug)) {
          return false;
        }
        if (!hasRegex) {
          return true;
        }
        const titleMatch =
          typeof blog.title === "string" && regex.test(blog.title);
        const bodyMatch =
          typeof blog.body === "string" && regex.test(blog.body);
        const topicMatch =
          typeof blog.topic === "string" && regex.test(blog.topic);
        const tagMatch =
          Array.isArray(blog.tags) &&
          blog.tags.some((tag) => typeof tag === "string" && regex.test(tag));
        const authorMatch = authorIdSet.has(String(blog.createdBy));
        return titleMatch || bodyMatch || topicMatch || tagMatch || authorMatch;
      })
      .sort(
        (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
      );

    const totalCount = matched.length;
    const paged = matched
      .slice(skip, skip + safeLimit)
      .map(populatePublicAuthor);

    return { blogs: paged, totalCount };
  },

  async findByIdsOrdered(ids) {
    if (!Array.isArray(ids) || ids.length === 0) return [];
    const normalizedIds = ids.map((id) => String(id));

    if (isDbConnected()) {
      const validIds = normalizedIds.filter((id) =>
        mongoose.isValidObjectId(id)
      );
      if (validIds.length === 0) return [];
      const docs = await MongooseBlog.find({
        _id: { $in: validIds },
        status: { $ne: "draft" },
      }).populate(
        "createdBy",
        "fullName penName bio profileImageURL isEditorialAccount"
      );
      const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
      return validIds.map((id) => byId.get(id)).filter(Boolean);
    }

    const byId = new Map(
      memoryStore.blogs
        .filter(isPublishedDoc)
        .map((doc) => [String(doc._id), populatePublicAuthor(doc)])
    );
    return normalizedIds.map((id) => byId.get(id)).filter(Boolean);
  },
};

module.exports = Blog;