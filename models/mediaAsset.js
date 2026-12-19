const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const {
  memoryStore,
  isDbConnected,
  generateId,
  persistMemoryStore,
} = require("../services/memoryStore");

const mediaAssetSchema = new Schema(
  {
    filename: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    size: {
      type: Number,
      required: true,
    },
    data: {
      type: Buffer,
      required: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
      default: null,
    },
  },
  { timestamps: true }
);

const MongooseMediaAsset = model("mediaAsset", mediaAssetSchema);

const MediaAsset = {
  async saveAsset({ filename, mimeType, size, data, createdBy = null }) {
    if (!filename || !mimeType || !Buffer.isBuffer(data)) return null;
    if (isDbConnected()) {
      return MongooseMediaAsset.findOneAndUpdate(
        { filename },
        {
          $set: {
            mimeType,
            size: Number(size) || data.length,
            data,
            createdBy:
              createdBy && mongoose.isValidObjectId(createdBy)
                ? createdBy
                : null,
          },
        },
        { upsert: true, returnDocument: "after" }
      );
    }

    const existing = memoryStore.mediaAssets.find((a) => a.filename === filename);
    if (existing) {
      existing.mimeType = mimeType;
      existing.size = Number(size) || data.length;
      existing.data = data;
      existing.updatedAt = new Date();
      persistMemoryStore();
      return existing;
    }

    const doc = {
      _id: generateId(),
      filename,
      mimeType,
      size: Number(size) || data.length,
      data,
      createdBy: createdBy ? String(createdBy) : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryStore.mediaAssets.push(doc);
    persistMemoryStore();
    return doc;
  },

  async findByFilename(filename) {
    if (!filename || typeof filename !== "string") return null;
    if (isDbConnected()) {
      return MongooseMediaAsset.findOne({ filename }).lean();
    }
    return memoryStore.mediaAssets.find((a) => a.filename === filename) || null;
  },

  async deleteByFilename(filename) {
    if (!filename || typeof filename !== "string") return;
    if (isDbConnected()) {
      await MongooseMediaAsset.deleteOne({ filename });
      return;
    }
    const idx = memoryStore.mediaAssets.findIndex((a) => a.filename === filename);
    if (idx !== -1) {
      memoryStore.mediaAssets.splice(idx, 1);
      persistMemoryStore();
    }
  },
};

module.exports = MediaAsset;
