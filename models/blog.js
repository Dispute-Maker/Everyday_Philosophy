const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const {
  memoryStore,
  isDbConnected,
  generateId,
  persistMemoryStore,
} = require("../services/memoryStore");
const {
  CANONICAL_THEMES,
  resolveCanonicalTheme,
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
          preferredAuthorIdentity:
            author.preferredAuthorIdentity === "pen" ? "pen" : "real",
          bio: typeof author.bio === "string" ? author.bio : "",
          profileImageURL: author.profileImageURL || "/images/default.png",
          isEditorialAccount: Boolean(author.isEditorialAccount),
        }
      : {
          fullName: "Former Writer",
          penName: "",
          preferredAuthorIdentity: "real",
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
        returnDocument: "after",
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

  find(query = {}, projection = null) {
    if (isDbConnected()) {
      return projection
        ? MongooseBlog.find(query, projection)
        : MongooseBlog.find(query);
    }
    const queryEntries =
      query && typeof query === "object" ? Object.entries(query) : [];
    const results = memoryStore.blogs.filter((blog) =>
      matchesMemoryQuery(blog, queryEntries)
    );
    let shouldPopulate = false;
    let skipCount = 0;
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
      skip(n) {
        const parsed = Number(n);
        if (Number.isFinite(parsed) && parsed > 0) {
          skipCount = parsed;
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
      lean() {
        return chain;
      },
      select() {
        return chain;
      },
      then(resolve, reject) {
        const sliced =
          limitCount !== null
            ? results.slice(skipCount, skipCount + limitCount)
            : results.slice(skipCount);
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

  async countDocuments(query = {}) {
    if (isDbConnected()) {
      return MongooseBlog.countDocuments(query);
    }
    const queryEntries =
      query && typeof query === "object" ? Object.entries(query) : [];
    return memoryStore.blogs.filter((blog) =>
      matchesMemoryQuery(blog, queryEntries)
    ).length;
  },

  async countByTopic() {
    const countsBySlug = new Map(
      CANONICAL_THEMES.map((theme) => [theme.slug, 0])
    );
    let totalPosts = 0;

    if (isDbConnected()) {
      const rows = await MongooseBlog.aggregate([
        { $match: { status: { $ne: "draft" } } },
        {
          $group: {
            _id: { topicSlug: "$topicSlug", topic: "$topic" },
            count: { $sum: 1 },
          },
        },
      ]);
      for (const row of rows) {
        const canonical = resolveCanonicalTheme(
          (row._id && (row._id.topicSlug || row._id.topic)) || "reflections",
          { strict: false }
        );
        const cnt = Number(row.count) || 0;
        countsBySlug.set(
          canonical.slug,
          (countsBySlug.get(canonical.slug) || 0) + cnt
        );
        totalPosts += cnt;
      }
    } else {
      for (const blog of memoryStore.blogs) {
        if (!isPublishedDoc(blog)) continue;
        const canonical = resolveCanonicalTheme(blog.topicSlug || blog.topic, {
          strict: false,
        });
        countsBySlug.set(
          canonical.slug,
          (countsBySlug.get(canonical.slug) || 0) + 1
        );
        totalPosts += 1;
      }
    }

    const themes = CANONICAL_THEMES.map((canonical) => {
      const count = countsBySlug.get(canonical.slug) || 0;
      return {
        slug: canonical.slug,
        label: canonical.label,
        description: canonical.description,
        count,
        primaryCount: count,
        isCanonical: true,
      };
    });

    return { themes, totalPosts };
  },

  findById(id) {
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) {
        return {
          populate() {
            return this;
          },
          lean() {
            return this;
          },
          then: (resolve, reject) => Promise.resolve(null).then(resolve, reject),
        };
      }
      return MongooseBlog.findById(id);
    }
    const found =
      memoryStore.blogs.find((b) => String(b._id) === String(id)) || null;
    let shouldPopulate = false;
    const chain = {
      populate() {
        shouldPopulate = true;
        return chain;
      },
      lean() {
        return chain;
      },
      then: (resolve, reject) => {
        const out = shouldPopulate
          ? populatePublicAuthor(found)
          : found
            ? {
                ...found,
                status: normalizeStatus(found.status),
                topic: typeof found.topic === "string" ? found.topic : "",
                topicSlug: typeof found.topicSlug === "string" ? found.topicSlug : "",
                tags: Array.isArray(found.tags) ? [...found.tags] : [],
                likes: Array.isArray(found.likes) ? [...found.likes] : [],
              }
            : null;
        return Promise.resolve(out).then(resolve, reject);
      },
    };
    return chain;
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
        { returnDocument: "after", select: "likes" }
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

  async findByIdsOrdered(ids, projection = null) {
    if (!Array.isArray(ids) || ids.length === 0) return [];
    const normalizedIds = ids.map((id) => String(id));

    if (isDbConnected()) {
      const validIds = normalizedIds.filter((id) =>
        mongoose.isValidObjectId(id)
      );
      if (validIds.length === 0) return [];
      const query = MongooseBlog.find(
        {
          _id: { $in: validIds },
          status: { $ne: "draft" },
        },
        projection || undefined
      )
        .populate(
          "createdBy",
          "fullName penName preferredAuthorIdentity bio profileImageURL isEditorialAccount"
        )
        .lean();
      const docs = await query;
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

  async findByIdsAnyStatus(ids, projection = "title createdBy status") {
    if (!Array.isArray(ids) || ids.length === 0) return [];
    const normalizedIds = ids.map((id) => String(id));
    if (isDbConnected()) {
      const validIds = normalizedIds.filter((id) =>
        mongoose.isValidObjectId(id)
      );
      if (validIds.length === 0) return [];
      return MongooseBlog.find({ _id: { $in: validIds } }, projection)
        .populate("createdBy", "fullName penName preferredAuthorIdentity")
        .lean();
    }
    const idSet = new Set(normalizedIds);
    return memoryStore.blogs
      .filter((doc) => idSet.has(String(doc._id)))
      .map(populatePublicAuthor);
  },
};

module.exports = Blog;