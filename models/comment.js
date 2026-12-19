const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const {
  memoryStore,
  isDbConnected,
  generateId,
  persistMemoryStore,
} = require("../services/memoryStore");

const commentSchema = new Schema(
  {
    content: {
      type: String,
      required: true,
      trim: true,
    },
    blogId: {
      type: Schema.Types.ObjectId,
      ref: "blog",
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
      required: true,
    },
    parentCommentId: {
      type: Schema.Types.ObjectId,
      ref: "comment",
      default: null,
    },
  },
  { timestamps: true }
);

commentSchema.index({ blogId: 1, createdAt: 1 });
commentSchema.index({ blogId: 1, parentCommentId: 1, createdAt: 1 });
commentSchema.index({ createdBy: 1, createdAt: -1 });

const MongooseComment = model("comment", commentSchema);

function populateComment(doc) {
  const author = memoryStore.users.find(
    (u) => String(u._id) === String(doc.createdBy)
  );
  return {
    ...doc,
    parentCommentId: doc.parentCommentId ? String(doc.parentCommentId) : null,
    createdBy: author
      ? {
          _id: author._id,
          fullName: author.fullName,
          penName: typeof author.penName === "string" ? author.penName : "",
          preferredAuthorIdentity:
            author.preferredAuthorIdentity === "pen" ? "pen" : "real",
          profileImageURL: author.profileImageURL || "/images/default.png",
          isEditorialAccount: Boolean(author.isEditorialAccount),
        }
      : {
          fullName: "Former Writer",
          penName: "",
          preferredAuthorIdentity: "real",
          profileImageURL: "/images/default.png",
          isEditorialAccount: false,
        },
  };
}

const Comment = {
  async create(data) {
    const payload = {
      content: data.content,
      blogId: data.blogId,
      createdBy: data.createdBy,
      parentCommentId: data.parentCommentId || null,
    };
    if (isDbConnected()) {
      const created = await MongooseComment.create(payload);
      return MongooseComment.findById(created._id)
        .populate(
          "createdBy",
          "fullName penName preferredAuthorIdentity profileImageURL isEditorialAccount"
        )
        .lean();
    }
    const doc = {
      _id: generateId(),
      ...payload,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryStore.comments.push(doc);
    persistMemoryStore();
    return populateComment(doc);
  },

  async findById(id) {
    if (!id) return null;
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      return MongooseComment.findById(id)
        .populate(
          "createdBy",
          "fullName penName preferredAuthorIdentity profileImageURL isEditorialAccount"
        )
        .lean();
    }
    const found = memoryStore.comments.find((c) => String(c._id) === String(id));
    return found ? populateComment(found) : null;
  },

  async findByIds(ids) {
    if (!Array.isArray(ids) || ids.length === 0) return [];
    const normalized = ids.map((id) => String(id));
    if (isDbConnected()) {
      const validIds = normalized.filter((id) => mongoose.isValidObjectId(id));
      if (validIds.length === 0) return [];
      return MongooseComment.find({ _id: { $in: validIds } })
        .populate(
          "createdBy",
          "fullName penName preferredAuthorIdentity profileImageURL isEditorialAccount"
        )
        .lean();
    }
    const idSet = new Set(normalized);
    return memoryStore.comments
      .filter((c) => idSet.has(String(c._id)))
      .map(populateComment);
  },

  async updateContent(commentId, content) {
    if (!commentId || typeof content !== "string") return null;
    const trimmed = content.trim();
    if (!trimmed) return null;

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(commentId)) return null;
      return MongooseComment.findByIdAndUpdate(
        commentId,
        { $set: { content: trimmed } },
        { returnDocument: "after", runValidators: true }
      )
        .populate(
          "createdBy",
          "fullName penName preferredAuthorIdentity profileImageURL isEditorialAccount"
        )
        .lean();
    }

    const found = memoryStore.comments.find((c) => String(c._id) === String(commentId));
    if (!found) return null;
    found.content = trimmed;
    found.updatedAt = new Date();
    persistMemoryStore();
    return populateComment(found);
  },

  find(query = {}) {
    if (isDbConnected()) {
      if (
        query &&
        query.blogId !== undefined &&
        !mongoose.isValidObjectId(query.blogId)
      ) {
        return {
          sort() {
            return this;
          },
          populate() {
            return this;
          },
          lean() {
            return this;
          },
          then: (resolve, reject) => Promise.resolve([]).then(resolve, reject),
        };
      }
      return MongooseComment.find(query);
    }
    const matched = memoryStore.comments.filter((c) =>
      Object.entries(query).every(([k, v]) => {
        if (v === null) return !c[k];
        return String(c[k]) === String(v);
      })
    );
    let shouldPopulate = false;
    const chain = {
      sort(sortSpec) {
        if (sortSpec && sortSpec.createdAt) {
          const dir = sortSpec.createdAt < 0 ? -1 : 1;
          matched.sort(
            (a, b) =>
              dir * (new Date(a.createdAt || 0) - new Date(b.createdAt || 0))
          );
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
      then: (resolve, reject) =>
        Promise.resolve(
          shouldPopulate ? matched.map(populateComment) : matched
        ).then(resolve, reject),
    };
    return chain;
  },

  async countMapForBlogs(blogIds) {
    const map = new Map();
    if (!Array.isArray(blogIds) || blogIds.length === 0) return map;
    const normalized = blogIds.map((id) => String(id));
    for (const id of normalized) map.set(id, 0);

    if (isDbConnected()) {
      const validIds = normalized
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));
      if (validIds.length === 0) return map;
      const rows = await MongooseComment.aggregate([
        { $match: { blogId: { $in: validIds } } },
        { $group: { _id: "$blogId", count: { $sum: 1 } } },
      ]);
      for (const row of rows) {
        map.set(String(row._id), row.count);
      }
      return map;
    }

    const idSet = new Set(normalized);
    for (const c of memoryStore.comments) {
      const bId = String(c.blogId);
      if (idSet.has(bId)) {
        map.set(bId, (map.get(bId) || 0) + 1);
      }
    }
    return map;
  },

  async findByUser(userId) {
    if (!userId) return [];
    const targetUserId = String(userId);

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(targetUserId)) return [];
      const docs = await MongooseComment.find({ createdBy: targetUserId })
        .sort({ createdAt: -1 })
        .limit(60)
        .populate("blogId", "title topic topicSlug status")
        .populate(
          "createdBy",
          "fullName penName preferredAuthorIdentity profileImageURL isEditorialAccount"
        )
        .lean();

      return docs
        .filter(
          (doc) =>
            doc.blogId &&
            typeof doc.blogId === "object" &&
            doc.blogId.status !== "draft"
        )
        .map((doc) => ({
          ...doc,
          _id: String(doc._id),
          blog: {
            _id: String(doc.blogId._id),
            title: doc.blogId.title || "Untitled writing",
            topic: doc.blogId.topic || "",
            topicSlug: doc.blogId.topicSlug || "",
          },
          blogId: String(doc.blogId._id),
          parentCommentId: doc.parentCommentId
            ? String(doc.parentCommentId)
            : null,
        }));
    }

    const blogMap = new Map(
      memoryStore.blogs
        .filter((b) => b && b.status !== "draft")
        .map((b) => [String(b._id), b])
    );

    return memoryStore.comments
      .filter(
        (c) =>
          String(c.createdBy) === targetUserId && blogMap.has(String(c.blogId))
      )
      .sort(
        (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
      )
      .slice(0, 60)
      .map((c) => {
        const blog = blogMap.get(String(c.blogId));
        const populated = populateComment(c);
        return {
          ...populated,
          _id: String(populated._id),
          blogId: String(blog._id),
          blog: {
            _id: String(blog._id),
            title: blog.title || "Untitled writing",
            topic: blog.topic || "",
            topicSlug: blog.topicSlug || "",
          },
        };
      });
  },

  async deleteWithReplies(commentId) {
    if (!commentId) return { deletedCount: 0 };
    const target = String(commentId);
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(target)) return { deletedCount: 0 };
      const res = await MongooseComment.deleteMany({
        $or: [{ _id: target }, { parentCommentId: target }],
      });
      return { deletedCount: res.deletedCount || 0 };
    }
    let deletedCount = 0;
    for (let i = memoryStore.comments.length - 1; i >= 0; i -= 1) {
      const item = memoryStore.comments[i];
      if (
        String(item._id) === target ||
        String(item.parentCommentId || "") === target
      ) {
        memoryStore.comments.splice(i, 1);
        deletedCount += 1;
      }
    }
    if (deletedCount > 0) {
      persistMemoryStore();
    }
    return { deletedCount };
  },

  async deleteByBlogId(blogId) {
    if (!blogId) return;
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(blogId)) return;
      await MongooseComment.deleteMany({ blogId });
      return;
    }
    const target = String(blogId);
    let removed = false;
    for (let i = memoryStore.comments.length - 1; i >= 0; i -= 1) {
      if (String(memoryStore.comments[i].blogId) === target) {
        memoryStore.comments.splice(i, 1);
        removed = true;
      }
    }
    if (removed) {
      persistMemoryStore();
    }
  },
};

module.exports = Comment;