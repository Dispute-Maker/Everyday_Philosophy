const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const MediaAsset = require("../models/mediaAsset");

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB
const UPLOADS_DIR = path.resolve("./public/uploads");

const ALLOWED_IMAGE_TYPES = new Map([
  ["image/jpeg", { ext: ".jpg", aliases: new Set([".jpg", ".jpeg"]) }],
  ["image/png", { ext: ".png", aliases: new Set([".png"]) }],
  ["image/webp", { ext: ".webp", aliases: new Set([".webp"]) }],
  ["image/gif", { ext: ".gif", aliases: new Set([".gif"]) }],
]);

function ensureUploadsDir() {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function isConfinedToUploadsDir(filePath) {
  if (typeof filePath !== "string" || !filePath) return false;
  const resolved = path.resolve(filePath);
  return resolved.startsWith(UPLOADS_DIR + path.sep);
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
  if (!file || typeof file.path !== "string" || !file.filename) return null;
  const verification = verifyUploadedImageFile(file);
  if (!verification.valid) {
    return null;
  }
  const buffer = fs.readFileSync(file.path);
  await MediaAsset.saveAsset({
    filename: file.filename,
    mimeType: verification.detectedMime,
    size: buffer.length,
    data: buffer,
    createdBy: userId,
  });
  return `/uploads/${file.filename}`;
}

function cleanupUploadedUrl(publicUrl) {
  if (typeof publicUrl !== "string" || !publicUrl.startsWith("/uploads/")) {
    return;
  }
  const fileName = path.basename(publicUrl);
  if (!fileName || fileName === ".gitkeep") return;
  MediaAsset.deleteByFilename(fileName).catch((err) => {
    console.warn("[Everyday Philosophy] Unable to delete media asset:", err.message);
  });
  const candidatePath = path.resolve(UPLOADS_DIR, fileName);
  if (!isConfinedToUploadsDir(candidatePath)) return;
  try {
    if (fs.existsSync(candidatePath)) {
      fs.unlinkSync(candidatePath);
    }
  } catch (err) {
    console.warn("[Everyday Philosophy] Unable to clean up previous upload:", err.message);
  }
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
  if (!file || typeof file.path !== "string") {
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

  const storage = multer.diskStorage({
    destination: function (req, file, cb) {
      ensureUploadsDir();
      cb(null, UPLOADS_DIR);
    },
    filename: function (req, file, cb) {
      const typeInfo = ALLOWED_IMAGE_TYPES.get(file.mimetype);
      const ext = typeInfo ? typeInfo.ext : ".bin";
      const randomToken = crypto.randomBytes(6).toString("hex");
      cb(null, `${Date.now()}-${randomToken}${ext}`);
    },
  });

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
          req.uploadError = `${friendlyLabel} must be 8 MB or smaller.`;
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
