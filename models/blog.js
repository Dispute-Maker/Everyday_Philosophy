const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const { memoryStore, isDbConnected, generateId } = require("../services/memoryStore");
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
      required: true,
    },
    topic: {
      type: String,
      trim: true,
      default: "",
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
    },
    coverImageAlt: {
      type: String,
      trim: true,
      default: "",
    },
    isEditorial: {
      type: Boolean,
      default: false,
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

const MongooseBlog = model("blog", blogSchema);

function populatePublicAuthor(doc) {
  if (!doc) return null;
  const author = memoryStore.users.find(
    (u) => String(u._id) === String(doc.createdBy)
  );
  return {
    ...doc,
    topic: typeof doc.topic === "string" ? doc.topic : "",
    tags: Array.isArray(doc.tags) ? [...doc.tags] : [],
    slug: typeof doc.slug === "string" ? doc.slug : "",
    excerpt: typeof doc.excerpt === "string" ? doc.excerpt : "",
    coverImageAlt: typeof doc.coverImageAlt === "string" ? doc.coverImageAlt : "",
    isEditorial: Boolean(doc.isEditorial),
    likes: Array.isArray(doc.likes) ? [...doc.likes] : [],
    createdBy: author
      ? {
          _id: author._id,
          fullName: author.fullName,
          profileImageURL: author.profileImageURL || "/images/default.png",
          isEditorialAccount: Boolean(author.isEditorialAccount),
        }
      : {
          fullName: "Unknown Author",
          profileImageURL: "/images/default.png",
          isEditorialAccount: false,
        },
  };
}

function matchesMemoryQuery(blog, queryEntries) {
  return queryEntries.every(([key, value]) => {
    if (value && typeof value === "object") {
      if (Array.isArray(value.$in)) {
        const allowed = new Set(value.$in.map((v) => String(v)));
        return allowed.has(String(blog[key]));
      }
      if (Object.prototype.hasOwnProperty.call(value, "$ne")) {
        return String(blog[key]) !== String(value.$ne);
      }
    }
    return String(blog[key]) === String(value);
  });
}

const Blog = {
  async create(data) {
    if (isDbConnected()) {
      return MongooseBlog.create(data);
    }
    const createdAt = data.createdAt ? new Date(data.createdAt) : new Date();
    const doc = {
      _id: generateId(),
      ...data,
      topic: typeof data.topic === "string" ? data.topic : "",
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
    return doc;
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
              topic: typeof doc.topic === "string" ? doc.topic : "",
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
                topic: typeof found.topic === "string" ? found.topic : "",
                tags: Array.isArray(found.tags) ? [...found.tags] : [],
                likes: Array.isArray(found.likes) ? [...found.likes] : [],
              }
            : null
        ).then(resolve, reject),
    };
  },
  async existsById(id) {
    if (!id || typeof id !== "string") return false;
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return false;
      const doc = await MongooseBlog.exists({ _id: id });
      return Boolean(doc);
    }
    return memoryStore.blogs.some((b) => String(b._id) === String(id));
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

    return {
      liked: shouldLike,
      likeCount: unique.length,
    };
  },
  async findByTopicSlug(topicSlug) {
    if (!topicSlug || typeof topicSlug !== "string") return [];
    const looseRegex = slugToLooseMatchRegex(topicSlug);
    if (!looseRegex) return [];

    if (isDbConnected()) {
      const candidates = await MongooseBlog.find({
        $or: [{ topic: looseRegex }, { tags: looseRegex }],
      })
        .sort({ createdAt: -1 })
        .populate("createdBy", "fullName profileImageURL isEditorialAccount");
      return candidates.filter((blog) => storyMatchesTopicSlug(blog, topicSlug));
    }

    return memoryStore.blogs
      .filter((blog) => storyMatchesTopicSlug(blog, topicSlug))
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
      const andClauses = [];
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
      if (hasTopic) {
        const looseRegex = slugToLooseMatchRegex(topicSlug);
        if (!looseRegex) {
          return { blogs: [], totalCount: 0 };
        }
        andClauses.push({
          $or: [{ topic: looseRegex }, { tags: looseRegex }],
        });
      }

      const filter = andClauses.length === 1 ? andClauses[0] : { $and: andClauses };

      if (hasTopic) {
        const candidates = await MongooseBlog.find(filter)
          .sort({ createdAt: -1 })
          .populate("createdBy", "fullName profileImageURL isEditorialAccount");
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
          .populate("createdBy", "fullName profileImageURL isEditorialAccount"),
      ]);
      return { blogs, totalCount };
    }

    const authorIdSet = new Set(
      (Array.isArray(authorIds) ? authorIds : []).map((id) => String(id))
    );
    const matched = memoryStore.blogs
      .filter((blog) => {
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
      const docs = await MongooseBlog.find({ _id: { $in: validIds } }).populate(
        "createdBy",
        "fullName profileImageURL"
      );
      const byId = new Map(docs.map((doc) => [String(doc._id), doc]));
      return validIds.map((id) => byId.get(id)).filter(Boolean);
    }

    const byId = new Map(
      memoryStore.blogs.map((doc) => [String(doc._id), populatePublicAuthor(doc)])
    );
    return normalizedIds.map((id) => byId.get(id)).filter(Boolean);
  },
};

module.exports = Blog;