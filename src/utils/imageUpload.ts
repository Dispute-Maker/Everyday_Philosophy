export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (safely below Vercel's 4.5 MB limit)
const TARGET_COMPRESSED_BYTES = 2.5 * 1024 * 1024; // Target ~2.5 MB after client optimization
const MAX_SAFE_CLIENT_BYTES = 3.8 * 1024 * 1024; // Leave multipart overhead headroom for Vercel

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export interface PreparedImageResult {
  file: File | null;
  error: string | null;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
}

export interface PrepareImageOptions {
  maxDimension?: number;
  label?: string;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode the selected image file."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function renameWithExtension(originalName: string, mimeType: string): string {
  const ext = MIME_TO_EXT[mimeType] || ".jpg";
  const base = originalName.replace(/\.[^.]+$/, "").trim() || "image";
  return `${base}${ext}`;
}

/**
 * Validates and optimizes JPG/PNG/WebP images client-side so uploads stay comfortably
 * under Vercel's 4.5 MB request body limit. GIFs are passed through untouched to
 * preserve animation, with strict size validation.
 */
export async function prepareImageForUpload(
  file: File,
  options: PrepareImageOptions = {}
): Promise<PreparedImageResult> {
  const label = options.label || "Image";
  const maxDimension = options.maxDimension || 1600;
  const originalBytes = file.size;

  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    return {
      file: null,
      error: `Please choose a JPG, PNG, WebP, or GIF image for your ${label.toLowerCase()}.`,
      compressed: false,
      originalBytes,
      finalBytes: 0,
    };
  }

  // Preserve animated/static GIFs untouched — never run them through canvas.
  if (file.type === "image/gif") {
    if (file.size > MAX_SAFE_CLIENT_BYTES) {
      return {
        file: null,
        error: `GIF ${label.toLowerCase()}s must be 3.8 MB or smaller so they can upload reliably.`,
        compressed: false,
        originalBytes,
        finalBytes: 0,
      };
    }
    return {
      file,
      error: null,
      compressed: false,
      originalBytes,
      finalBytes: file.size,
    };
  }

  // Small already-compatible images can be checked cleanly; only re-encode when
  // oversized or very large in dimensions (or always resize huge photos).
  const needsOptimization = file.size > TARGET_COMPRESSED_BYTES;

  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    if (file.size > MAX_SAFE_CLIENT_BYTES) {
      return {
        file: null,
        error: `${label} must be 3.8 MB or smaller.`,
        compressed: false,
        originalBytes,
        finalBytes: 0,
      };
    }
    return {
      file,
      error: null,
      compressed: false,
      originalBytes,
      finalBytes: file.size,
    };
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageElement(file);
  } catch {
    return {
      file: null,
      error: `The selected ${label.toLowerCase()} could not be read. Please try a different JPG, PNG, WebP, or GIF file.`,
      compressed: false,
      originalBytes,
      finalBytes: 0,
    };
  }

  const exceedsDimensions = img.naturalWidth > maxDimension || img.naturalHeight > maxDimension;
  if (!needsOptimization && !exceedsDimensions && file.size <= MAX_SAFE_CLIENT_BYTES) {
    return {
      file,
      error: null,
      compressed: false,
      originalBytes,
      finalBytes: file.size,
    };
  }

  let scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const preferredMime =
    file.type === "image/png" ? "image/webp" : file.type === "image/webp" ? "image/webp" : "image/jpeg";
  const candidateMimes =
    preferredMime === "image/webp" ? ["image/webp", "image/jpeg"] : ["image/jpeg"];
  const qualitySteps = [0.86, 0.76, 0.66, 0.56, 0.46];

  let bestBlob: Blob | null = null;
  let bestMime = preferredMime;

  for (let pass = 0; pass < 3; pass += 1) {
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) break;

    // Draw a subtle background only when exporting JPEG so transparent PNGs don't turn black.
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const mime of candidateMimes) {
      if (mime === "image/jpeg") {
        ctx.save();
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = "#faf8f4";
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      for (const quality of qualitySteps) {
        const blob = await canvasToBlob(canvas, mime, quality);
        if (!blob || blob.size === 0) continue;
        // Note: Safari/older browsers may return image/png when webp encoding is unsupported.
        const actualMime = ALLOWED_IMAGE_MIMES.has(blob.type) ? blob.type : mime;
        if (!bestBlob || blob.size < bestBlob.size) {
          bestBlob = blob;
          bestMime = actualMime;
        }
        if (blob.size <= TARGET_COMPRESSED_BYTES) {
          const optimized = new File([blob], renameWithExtension(file.name, actualMime), {
            type: actualMime,
            lastModified: Date.now(),
          });
          return {
            file: optimized,
            error: null,
            compressed: true,
            originalBytes,
            finalBytes: optimized.size,
          };
        }
      }
    }

    scale *= 0.75;
  }

  if (bestBlob && bestBlob.size <= MAX_SAFE_CLIENT_BYTES) {
    const optimized = new File([bestBlob], renameWithExtension(file.name, bestMime), {
      type: bestMime,
      lastModified: Date.now(),
    });
    return {
      file: optimized,
      error: null,
      compressed: true,
      originalBytes,
      finalBytes: optimized.size,
    };
  }

  if (file.size <= MAX_SAFE_CLIENT_BYTES) {
    return {
      file,
      error: null,
      compressed: false,
      originalBytes,
      finalBytes: file.size,
    };
  }

  return {
    file: null,
    error: `${label} is too large even after optimization. Please choose a smaller image (under 4 MB).`,
    compressed: false,
    originalBytes,
    finalBytes: 0,
  };
}
