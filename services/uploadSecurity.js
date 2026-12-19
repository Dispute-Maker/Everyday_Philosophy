const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const MediaAsset = require("../models/mediaAsset");

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (stays safely under Vercel's 4.5 MB body limit)
const UPLOADS_DIR = path.resolve("./public/uploads");

const ALLOWED_IMAGE_TYPES = new Map([
  ["image/jpeg", { ext: ".jpg", aliases: new Set([".jpg", ".jpeg"]) }],
  ["image/png", { ext: ".png", aliases: new Set([".png"]) }],
  ["image/webp", { ext: ".webp", aliases: new Set([".webp"]) }],
  ["image/gif", { ext: ".gif", aliases: new Set([".gif"]) }],
]);

function isConfinedToUploadsDir(filePath) {
  if (typeof filePath !== "string" || !filePath) return false;
  const resolved = path.resolve(filePath);
  return resolved.startsWith(UPLOADS_DIR + path.sep);
}

function generateUploadFilename(mimeType) {
  const typeInfo = ALLOWED_IMAGE_TYPES.get(mimeType);
  const ext = typeInfo ? typeInfo.ext : ".bin";
  const randomToken = crypto.randomBytes(6).toString("hex");
  return `${Date.now()}-${randomToken}${ext}`;
}

function cleanupUploadedFile(file) {
  if (!file || typeof file.path !== "string") return;
  try {
    if (isConfinedToUploadsDir(file.path) && fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
  } catch (err) {
    console.warn("[Everyday Philosophy] Unable to remove temporary upload:", err.message);
  }
}

async function persistUploadedImage(file, userId = null) {
  if (!file) return null;

  const verification = verifyUploadedImageFile(file);
  if (!verification.valid) {
    return null;
  }

  let buffer = null;
  if (Buffer.isBuffer(file.buffer)) {
    buffer = file.buffer;
  } else if (typeof file.path === "string" && isConfinedToUploadsDir(file.path)) {
    buffer = fs.readFileSync(file.path);
  }

  if (!buffer || buffer.length === 0) {
    return null;
  }

  const filename =
    typeof file.filename === "string" && file.filename.trim()
      ? path.basename(file.filename.trim())
      : generateUploadFilename(verification.detectedMime);

  await MediaAsset.saveAsset({
    filename,
    mimeType: verification.detectedMime,
    size: buffer.length,
    data: buffer,
    createdBy: userId,
  });

  cleanupUploadedFile(file);
  return `/uploads/${filename}`;
}

async function cleanupUploadedUrl(publicUrl) {
  if (typeof publicUrl !== "string" || !publicUrl.startsWith("/uploads/")) {
    return false;
  }
  const fileName = path.basename(publicUrl);
  if (!fileName || fileName === ".gitkeep") return false;
  let dbDeleted = true;
  try {
    await MediaAsset.deleteByFilename(fileName);
  } catch (err) {
    dbDeleted = false;
    console.warn("[Everyday Philosophy] Unable to delete media asset:", err.message);
  }
  const candidatePath = path.resolve(UPLOADS_DIR, fileName);
  if (isConfinedToUploadsDir(candidatePath)) {
    try {
      if (fs.existsSync(candidatePath)) {
        fs.unlinkSync(candidatePath);
      }
    } catch (err) {
      console.warn("[Everyday Philosophy] Unable to clean up previous upload:", err.message);
    }
  }
  return dbDeleted;
}

function detectImageSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // GIF87a or GIF89a
  const gifHeader = buffer.subarray(0, 6).toString("ascii");
  if (gifHeader === "GIF87a" || gifHeader === "GIF89a") {
    return "image/gif";
  }

  // WebP: RIFF....WEBP
  const riff = buffer.subarray(0, 4).toString("ascii");
  const webp = buffer.subarray(8, 12).toString("ascii");
  if (riff === "RIFF" && webp === "WEBP") {
    return "image/webp";
  }

  return null;
}

function verifyUploadedImageFile(file) {
  if (!file) {
    return { valid: false, error: "Invalid image upload." };
  }

  if (Buffer.isBuffer(file.buffer)) {
    if (file.buffer.length < 12) {
      return {
        valid: false,
        error: "The uploaded file is not a valid JPG, PNG, WebP, or GIF image.",
      };
    }

    const detectedMime = detectImageSignature(file.buffer);
    if (!detectedMime || !ALLOWED_IMAGE_TYPES.has(detectedMime)) {
      return {
        valid: false,
        error: "Please upload a valid JPG, PNG, WebP, or GIF image.",
      };
    }

    return { valid: true, detectedMime };
  }

  if (typeof file.path !== "string") {
    return { valid: false, error: "Invalid image upload." };
  }

  if (!isConfinedToUploadsDir(file.path)) {
    return { valid: false, error: "Invalid upload destination." };
  }

  let fd;
  try {
    fd = fs.openSync(file.path, "r");
    const header = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, header, 0, header.length, 0);
    if (bytesRead < 12) {
      cleanupUploadedFile(file);
      return {
        valid: false,
        error: "The uploaded file is not a valid JPG, PNG, WebP, or GIF image.",
      };
    }

    const detectedMime = detectImageSignature(header);
    if (!detectedMime || !ALLOWED_IMAGE_TYPES.has(detectedMime)) {
      cleanupUploadedFile(file);
      return {
        valid: false,
        error: "Please upload a valid JPG, PNG, WebP, or GIF image.",
      };
    }

    return { valid: true, detectedMime };
  } catch {
    cleanupUploadedFile(file);
    return { valid: false, error: "Unable to verify uploaded image file." };
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {
        // Ignore close errors
      }
    }
  }
}

function createImageUploadMiddleware(fieldName, label) {
  const friendlyLabel = label || "Image";

  // Use in-memory storage so uploads work identically on Vercel's read-only
  // serverless filesystem and persist directly in MongoDB MediaAsset documents.
  const storage = multer.memoryStorage();

  const uploader = multer({
    storage,
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      files: 1,
    },
    fileFilter: function (req, file, cb) {
      const typeInfo = ALLOWED_IMAGE_TYPES.get(file.mimetype);
      const ext = path.extname(file.originalname || "").toLowerCase();
      if (!typeInfo || (ext && !typeInfo.aliases.has(ext))) {
        return cb(
          new Error(
            "Please upload a valid image file (JPG, PNG, WebP, or GIF)."
          )
        );
      }
      return cb(null, true);
    },
  });

  return function handleSingleImageUpload(req, res, next) {
    uploader.single(fieldName)(req, res, function (err) {
      if (err) {
        if (err.code === "LIMIT_FILE_SIZE") {
          req.uploadError = `${friendlyLabel} must be 4 MB or smaller.`;
        } else {
          req.uploadError =
            err.message || `Unable to upload ${friendlyLabel.toLowerCase()}.`;
        }
        return next();
      }

      if (req.file) {
        const verification = verifyUploadedImageFile(req.file);
        if (!verification.valid) {
          req.file = null;
          req.uploadError = verification.error;
        } else {
          req.file.detectedMime = verification.detectedMime;
          req.file.filename = generateUploadFilename(verification.detectedMime);
        }
      }

      return next();
    });
  };
}

module.exports = {
  MAX_UPLOAD_BYTES,
  UPLOADS_DIR,
  createImageUploadMiddleware,
  cleanupUploadedFile,
  cleanupUploadedUrl,
  persistUploadedImage,
  verifyUploadedImageFile,
  detectImageSignature,
};
