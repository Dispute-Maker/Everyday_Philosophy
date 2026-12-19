const mongoose = require("mongoose");
const { model, Schema } = mongoose;
const {
  memoryStore,
  isDbConnected,
  generateId,
  persistMemoryStore,
} = require("../services/memoryStore");

const REPORT_REASONS = [
  "harassment",
  "spam",
  "hate",
  "misinformation",
  "off-topic",
  "other",
];

const reportSchema = new Schema(
  {
    reporterId: {
      type: Schema.Types.ObjectId,
      ref: "user",
      required: true,
    },
    targetType: {
      type: String,
      enum: ["post", "comment"],
      required: true,
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    blogId: {
      type: Schema.Types.ObjectId,
      ref: "blog",
      required: true,
    },
    reason: {
      type: String,
      enum: REPORT_REASONS,
      required: true,
    },
    details: {
      type: String,
      trim: true,
      maxlength: 600,
      default: "",
    },
    status: {
      type: String,
      enum: ["pending", "resolved", "dismissed"],
      default: "pending",
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: "user",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    resolutionNote: {
      type: String,
      trim: true,
      maxlength: 400,
      default: "",
    },
  },
  { timestamps: true }
);

reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 });

const MongooseReport = model("report", reportSchema);

function hydrateMemoryReport(doc) {
  if (!doc) return null;
  const reporter = memoryStore.users.find(
    (u) => String(u._id) === String(doc.reporterId)
  );
  const reviewer = doc.reviewedBy
    ? memoryStore.users.find((u) => String(u._id) === String(doc.reviewedBy))
    : null;
  return {
    ...doc,
    reporterId: reporter
      ? { _id: reporter._id, fullName: reporter.fullName }
      : { _id: doc.reporterId, fullName: "Community Reader" },
    reviewedBy: reviewer
      ? { _id: reviewer._id, fullName: reviewer.fullName }
      : null,
  };
}

const Report = {
  REASONS: REPORT_REASONS,

  async create(data) {
    const payload = {
      reporterId: data.reporterId,
      targetType: data.targetType,
      targetId: data.targetId,
      blogId: data.blogId,
      reason: data.reason,
      details: typeof data.details === "string" ? data.details.trim().slice(0, 600) : "",
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      resolutionNote: "",
    };

    if (isDbConnected()) {
      return MongooseReport.create(payload);
    }

    const doc = {
      _id: generateId(),
      ...payload,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    memoryStore.reports.push(doc);
    persistMemoryStore();
    return doc;
  },

  async findPendingDuplicate({ reporterId, targetType, targetId }) {
    if (!reporterId || !targetType || !targetId) return null;
    if (isDbConnected()) {
      if (
        !mongoose.isValidObjectId(reporterId) ||
        !mongoose.isValidObjectId(targetId)
      ) {
        return null;
      }
      return MongooseReport.findOne({
        reporterId,
        targetType,
        targetId,
        status: "pending",
      }).lean();
    }
    return (
      memoryStore.reports.find(
        (r) =>
          String(r.reporterId) === String(reporterId) &&
          r.targetType === targetType &&
          String(r.targetId) === String(targetId) &&
          r.status === "pending"
      ) || null
    );
  },

  async listAll({ status = "" } = {}) {
    const filter =
      status === "pending" || status === "resolved" || status === "dismissed"
        ? { status }
        : {};

    if (isDbConnected()) {
      return MongooseReport.find(filter)
        .sort({ createdAt: -1 })
        .populate("reporterId", "fullName")
        .populate("reviewedBy", "fullName")
        .lean();
    }

    return memoryStore.reports
      .filter((r) => !filter.status || r.status === filter.status)
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .map(hydrateMemoryReport);
  },

  async findById(id) {
    if (!id) return null;
    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      return MongooseReport.findById(id)
        .populate("reporterId", "fullName")
        .populate("reviewedBy", "fullName")
        .lean();
    }
    const found = memoryStore.reports.find((r) => String(r._id) === String(id));
    return found ? hydrateMemoryReport(found) : null;
  },

  async updateStatus(id, { status, reviewedBy, resolutionNote = "" }) {
    if (!id) return null;
    const cleanStatus = status === "dismissed" ? "dismissed" : "resolved";
    const cleanNote =
      typeof resolutionNote === "string" ? resolutionNote.trim().slice(0, 400) : "";

    if (isDbConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      return MongooseReport.findByIdAndUpdate(
        id,
        {
          status: cleanStatus,
          reviewedBy: reviewedBy || null,
          reviewedAt: new Date(),
          resolutionNote: cleanNote,
        },
        { returnDocument: "after" }
      )
        .populate("reporterId", "fullName")
        .populate("reviewedBy", "fullName")
        .lean();
    }

    const found = memoryStore.reports.find((r) => String(r._id) === String(id));
    if (!found) return null;
    found.status = cleanStatus;
    found.reviewedBy = reviewedBy || null;
    found.reviewedAt = new Date();
    found.resolutionNote = cleanNote;
    found.updatedAt = new Date();
    persistMemoryStore();
    return hydrateMemoryReport(found);
  },
};

module.exports = Report;
