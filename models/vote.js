const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const {
  memoryStore,
  isDbConnected,
  generateId,
  persistMemoryStore,
} = require("../services/memoryStore");

const voteSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "user",
      required: true,
    },
    blogId: {
      type: Schema.Types.ObjectId,
      ref: "blog",
      required: true,
    },
    value: {
      type: Number,
      enum: [1, -1],
      required: true,
    },
  },
  { timestamps: true }
);

voteSchema.index({ userId: 1, blogId: 1 }, { unique: true });
voteSchema.index({ blogId: 1 });
voteSchema.index({ userId: 1, value: 1, updatedAt: -1 });

const MongooseVote = model("vote", voteSchema);

function computeSummaryFromList(votes, blogId, currentUserId) {
  const targetId = String(blogId);
  const viewerId = currentUserId ? String(currentUserId) : null;
  let upvotes = 0;
  let downvotes = 0;
  let userVote = 0;

  for (const v of votes) {
    if (String(v.blogId) !== targetId) continue;
    if (v.value === 1) upvotes += 1;
    else if (v.value === -1) downvotes += 1;
    if (viewerId && String(v.userId) === viewerId) {
      userVote = v.value;
    }
  }

  return {
    upvotes,
    downvotes,
    score: upvotes - downvotes,
    userVote,
  };
}

const Vote = {
  async setVote({ userId, blogId, direction }) {
    if (!userId || !blogId) return null;
    const targetUserId = String(userId);
    const targetBlogId = String(blogId);

    const desiredValue =
      direction === "up" ? 1 : direction === "down" ? -1 : 0;

    if (isDbConnected()) {
      if (
        !mongoose.isValidObjectId(targetUserId) ||
        !mongoose.isValidObjectId(targetBlogId)
      ) {
        return null;
      }

      const existing = await MongooseVote.findOne({
        userId: targetUserId,
        blogId: targetBlogId,
      }).lean();

      if (desiredValue === 0 || (existing && existing.value === desiredValue)) {
        if (existing) {
          await MongooseVote.deleteOne({ _id: existing._id });
        }
      } else {
        await MongooseVote.findOneAndUpdate(
          { userId: targetUserId, blogId: targetBlogId },
          { $set: { value: desiredValue } },
          { upsert: true, returnDocument: "after" }
        );
      }

      return this.getSummaryForBlog(targetBlogId, targetUserId);
    }

    const idx = memoryStore.votes.findIndex(
      (v) =>
        String(v.userId) === targetUserId && String(v.blogId) === targetBlogId
    );
    const existing = idx !== -1 ? memoryStore.votes[idx] : null;

    if (desiredValue === 0 || (existing && existing.value === desiredValue)) {
      if (idx !== -1) {
        memoryStore.votes.splice(idx, 1);
      }
    } else if (existing) {
      existing.value = desiredValue;
      existing.updatedAt = new Date();
    } else {
      memoryStore.votes.push({
        _id: generateId(),
        userId: targetUserId,
        blogId: targetBlogId,
        value: desiredValue,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    persistMemoryStore();
    return computeSummaryFromList(
      memoryStore.votes,
      targetBlogId,
      targetUserId
    );
  },

  async getSummaryForBlog(blogId, currentUserId = null) {
    if (!blogId) return { upvotes: 0, downvotes: 0, score: 0, userVote: 0 };
    const targetBlogId = String(blogId);

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(targetBlogId)) {
        return { upvotes: 0, downvotes: 0, score: 0, userVote: 0 };
      }
      const docs = await MongooseVote.find(
        { blogId: targetBlogId },
        "userId blogId value"
      ).lean();
      return computeSummaryFromList(docs, targetBlogId, currentUserId);
    }

    return computeSummaryFromList(memoryStore.votes, targetBlogId, currentUserId);
  },

  async getSummaryMapForBlogs(blogIds, currentUserId = null) {
    const result = new Map();
    if (!Array.isArray(blogIds) || blogIds.length === 0) return result;
    const normalizedIds = blogIds.map((id) => String(id));
    for (const id of normalizedIds) {
      result.set(id, { upvotes: 0, downvotes: 0, score: 0, userVote: 0 });
    }

    const viewerId = currentUserId ? String(currentUserId) : null;
    let voteDocs = [];

    if (isDbConnected()) {
      const validObjectIds = normalizedIds
        .filter((id) => mongoose.isValidObjectId(id))
        .map((id) => new mongoose.Types.ObjectId(id));
      if (validObjectIds.length === 0) return result;

      const viewerObjectId =
        viewerId && mongoose.isValidObjectId(viewerId)
          ? new mongoose.Types.ObjectId(viewerId)
          : null;

      const groupStage = {
        _id: "$blogId",
        upvotes: {
          $sum: { $cond: [{ $eq: ["$value", 1] }, 1, 0] },
        },
        downvotes: {
          $sum: { $cond: [{ $eq: ["$value", -1] }, 1, 0] },
        },
      };
      if (viewerObjectId) {
        groupStage.userVote = {
          $sum: {
            $cond: [{ $eq: ["$userId", viewerObjectId] }, "$value", 0],
          },
        };
      }

      const rows = await MongooseVote.aggregate([
        { $match: { blogId: { $in: validObjectIds } } },
        { $group: groupStage },
      ]);

      for (const row of rows) {
        const bId = String(row._id);
        const upvotes = Number(row.upvotes) || 0;
        const downvotes = Number(row.downvotes) || 0;
        const rawUserVote = Number(row.userVote) || 0;
        result.set(bId, {
          upvotes,
          downvotes,
          score: upvotes - downvotes,
          userVote: rawUserVote === 1 ? 1 : rawUserVote === -1 ? -1 : 0,
        });
      }
      return result;
    }

    const idSet = new Set(normalizedIds);
    voteDocs = memoryStore.votes.filter((v) => idSet.has(String(v.blogId)));

    for (const v of voteDocs) {
      const bId = String(v.blogId);
      const entry = result.get(bId);
      if (!entry) continue;
      if (v.value === 1) entry.upvotes += 1;
      else if (v.value === -1) entry.downvotes += 1;
      if (viewerId && String(v.userId) === viewerId) {
        entry.userVote = v.value;
      }
      entry.score = entry.upvotes - entry.downvotes;
    }

    return result;
  },

  async findBlogIdsByUser(userId, value) {
    if (!userId || (value !== 1 && value !== -1)) return [];
    const targetUserId = String(userId);

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(targetUserId)) return [];
      const docs = await MongooseVote.find(
        { userId: targetUserId, value },
        "blogId updatedAt"
      )
        .sort({ updatedAt: -1 })
        .limit(50)
        .lean();
      return docs.map((d) => String(d.blogId));
    }

    return memoryStore.votes
      .filter(
        (v) => String(v.userId) === targetUserId && Number(v.value) === value
      )
      .sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt || 0) -
          new Date(a.updatedAt || a.createdAt || 0)
      )
      .slice(0, 50)
      .map((v) => String(v.blogId));
  },

  async deleteByBlogId(blogId) {
    if (!blogId) return;
    const target = String(blogId);
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(target)) return;
      await MongooseVote.deleteMany({ blogId: target });
      return;
    }
    let removed = false;
    for (let i = memoryStore.votes.length - 1; i >= 0; i -= 1) {
      if (String(memoryStore.votes[i].blogId) === target) {
        memoryStore.votes.splice(i, 1);
        removed = true;
      }
    }
    if (removed) {
      persistMemoryStore();
    }
  },

  async migrateLegacyLikesToVotes(blogs) {
    if (!Array.isArray(blogs) || blogs.length === 0) {
      return { migrated: 0 };
    }
    let migrated = 0;

    if (isDbConnected()) {
      const ops = [];
      for (const blog of blogs) {
        if (!blog || !blog._id || !Array.isArray(blog.likes)) continue;
        const authorId = blog.createdBy ? String(blog.createdBy._id || blog.createdBy) : "";
        for (const likerId of blog.likes) {
          const uId = String(likerId);
          if (!uId || (authorId && uId === authorId)) continue;
          if (!mongoose.isValidObjectId(uId) || !mongoose.isValidObjectId(blog._id)) {
            continue;
          }
          ops.push({
            updateOne: {
              filter: { userId: uId, blogId: blog._id },
              update: { $setOnInsert: { userId: uId, blogId: blog._id, value: 1 } },
              upsert: true,
            },
          });
        }
      }
      if (ops.length > 0) {
        const bulkRes = await MongooseVote.bulkWrite(ops, { ordered: false });
        migrated = bulkRes && typeof bulkRes.upsertedCount === "number" ? bulkRes.upsertedCount : 0;
      }
      return { migrated };
    }

    for (const blog of blogs) {
      if (!blog || !blog._id || !Array.isArray(blog.likes)) continue;
      const authorId = blog.createdBy ? String(blog.createdBy._id || blog.createdBy) : "";
      for (const likerId of blog.likes) {
        const uId = String(likerId);
        if (!uId || (authorId && uId === authorId)) continue;
        const exists = memoryStore.votes.some(
          (v) => String(v.userId) === uId && String(v.blogId) === String(blog._id)
        );
        if (!exists) {
          memoryStore.votes.push({
            _id: generateId(),
            userId: uId,
            blogId: String(blog._id),
            value: 1,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          migrated += 1;
        }
      }
    }
    if (migrated > 0) {
      persistMemoryStore();
    }
    return { migrated };
  },
};

module.exports = Vote;
