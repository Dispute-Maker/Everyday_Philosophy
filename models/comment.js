const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const { memoryStore, isDbConnected, generateId } = require("../services/memoryStore");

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
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
    },
  },
  { timestamps: true }
);

const MongooseComment = model("comment", commentSchema);

function populateComment(doc) {
  const author = memoryStore.users.find(
    (u) => String(u._id) === String(doc.createdBy)
  );
  return {
    ...doc,
    createdBy: author
      ? {
          _id: author._id,
          fullName: author.fullName,
          profileImageURL: author.profileImageURL || "/images/default.png",
        }
      : { fullName: "Unknown User", profileImageURL: "/images/default.png" },
  };
}

const Comment = {
  async create(data) {
    if (isDbConnected()) {
      return MongooseComment.create(data);
    }
    const doc = {
      _id: generateId(),
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryStore.comments.push(doc);
    return doc;
  },
  find(query = {}) {
    if (isDbConnected()) {
      if (
        query &&
        query.blogId !== undefined &&
        !mongoose.isValidObjectId(query.blogId)
      ) {
        return {
          populate: async () => [],
          then: (resolve, reject) => Promise.resolve([]).then(resolve, reject),
        };
      }
      return MongooseComment.find(query);
    }
    const matched = memoryStore.comments.filter((c) =>
      Object.entries(query).every(([k, v]) => String(c[k]) === String(v))
    );
    return {
      populate: async () => matched.map(populateComment),
      then: (resolve, reject) => Promise.resolve(matched).then(resolve, reject),
    };
  },
};

module.exports = Comment;