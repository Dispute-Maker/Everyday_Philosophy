const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const {
  memoryStore,
  isDbConnected,
  generateId,
  persistMemoryStore,
} = require("../services/memoryStore");

const themeSchema = new Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    tone: {
      type: String,
      trim: true,
      default: "terracotta",
    },
    order: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

const MongooseTheme = model("theme", themeSchema);

const Theme = {
  async syncCanonicalThemes(canonicalThemes = []) {
    if (!Array.isArray(canonicalThemes) || canonicalThemes.length === 0) {
      return [];
    }

    if (isDbConnected()) {
      const results = [];
      for (let i = 0; i < canonicalThemes.length; i += 1) {
        const item = canonicalThemes[i];
        const doc = await MongooseTheme.findOneAndUpdate(
          { slug: item.slug },
          {
            $set: {
              slug: item.slug,
              name: item.label,
              description: item.description || "",
              tone: item.tone || "terracotta",
              order: i + 1,
            },
          },
          { upsert: true, returnDocument: "after" }
        ).lean();
        results.push(doc);
      }
      const validSlugs = canonicalThemes.map((t) => t.slug);
      await MongooseTheme.deleteMany({ slug: { $nin: validSlugs } });
      return results;
    }

    const existingBySlug = new Map(
      memoryStore.themes.map((item) => [item.slug, item])
    );
    memoryStore.themes = canonicalThemes.map((item, idx) => {
      const existing = existingBySlug.get(item.slug);
      return {
        _id: existing ? existing._id : generateId(),
        slug: item.slug,
        name: item.label,
        description: item.description || "",
        tone: item.tone || "terracotta",
        order: idx + 1,
        createdAt: existing && existing.createdAt ? existing.createdAt : new Date(),
        updatedAt: new Date(),
      };
    });
    persistMemoryStore();
    return memoryStore.themes;
  },

  async listAll() {
    if (isDbConnected()) {
      return MongooseTheme.find({}).sort({ order: 1, name: 1 }).lean();
    }
    return [...memoryStore.themes].sort((a, b) => (a.order || 0) - (b.order || 0));
  },
};

module.exports = Theme;
