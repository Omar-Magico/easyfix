const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const ACCEPTED_TYPES = {
  "image/jpeg": { ext: ".jpg", aliases: new Set(["image/jpeg", "image/jpg"]) },
  "image/png": { ext: ".png", aliases: new Set(["image/png"]) },
  "image/webp": { ext: ".webp", aliases: new Set(["image/webp"]) }
};

const DEFAULT_IMAGE_LIMITS = {
  maxWidth: 8000,
  maxHeight: 8000,
  maxPixels: 40000000
};

function httpError(message, statusCode) {
  return Object.assign(new Error(message), { statusCode });
}

function safeUploadFolder(folderName = "general") {
  return String(folderName || "general")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "general";
}

function safeUploadSegment(segment, fallback = "general") {
  const value = String(segment || fallback);
  if (value.includes("\0") || value.includes("/") || value.includes("\\") || path.isAbsolute(value)) {
    throw httpError("invalid_upload_folder", 400);
  }
  const safe = value.toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(safe) || safe === "." || safe === "..") {
    throw httpError("invalid_upload_folder", 400);
  }
  return safe.slice(0, 60);
}

function safeUploadSegments(segments, fallback = "general") {
  if (!Array.isArray(segments) || !segments.length) return [safeUploadFolder(fallback)];
  return segments.map((segment) => safeUploadSegment(segment));
}

function safeUploadFileBase(originalName = "", fallback = "product") {
  const rawName = path.basename(String(originalName || ""), path.extname(String(originalName || "")));
  const safeName = rawName
    .normalize("NFKC")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\+/g, " plus ")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
  return safeName || fallback;
}

function looksLikeActiveContent(buffer) {
  const head = buffer.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  if (head.startsWith("<svg") || head.startsWith("<?xml") || head.startsWith("<!doctype") || head.startsWith("<html")) return true;
  if (head.includes("<script")) return true;
  if (buffer.subarray(0, 2).toString("ascii") === "MZ") return true;
  if (buffer.subarray(0, 2).toString("ascii") === "PK") return true;
  return false;
}

function imageLimits(options = {}) {
  return {
    maxWidth: Number(options.maxWidth ?? DEFAULT_IMAGE_LIMITS.maxWidth),
    maxHeight: Number(options.maxHeight ?? DEFAULT_IMAGE_LIMITS.maxHeight),
    maxPixels: Number(options.maxPixels ?? DEFAULT_IMAGE_LIMITS.maxPixels)
  };
}

function dimensionsAreAllowed(width, height, options = {}) {
  const limits = imageLimits(options);
  if (!Number.isFinite(limits.maxWidth) || !Number.isFinite(limits.maxHeight) || !Number.isFinite(limits.maxPixels)) return false;
  if (limits.maxWidth < 1 || limits.maxHeight < 1 || limits.maxPixels < 1) return false;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return false;
  if (width > limits.maxWidth || height > limits.maxHeight) return false;
  if (width * height > limits.maxPixels) return false;
  return true;
}

function parsePng(buffer) {
  if (buffer.length < 45) return null;
  const hasSignature =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  if (!hasSignature) return null;

  const ihdrLength = buffer.readUInt32BE(8);
  const ihdrType = buffer.subarray(12, 16).toString("ascii");
  if (ihdrLength !== 13 || ihdrType !== "IHDR") return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);

  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const nextOffset = offset + 12 + length;
    if (nextOffset > buffer.length) return null;
    if (type === "IEND") return { mime: "image/png", ext: ".png", width, height };
    offset = nextOffset;
  }
  return null;
}

function isJpegSofMarker(marker) {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function parseJpeg(buffer) {
  if (buffer.length < 12 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  let width = 0;
  let height = 0;
  let sawScan = false;
  let pendingMarker = null;

  while (offset < buffer.length) {
    let marker = pendingMarker;
    pendingMarker = null;

    if (marker === null) {
      if (buffer[offset] !== 0xff) return null;
      while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
      if (offset >= buffer.length) return null;
      marker = buffer[offset];
      offset += 1;
    }

    if (marker === 0xd9) {
      return sawScan && width && height ? { mime: "image/jpeg", ext: ".jpg", width, height } : null;
    }
    if (marker === 0xd8 || marker === 0x00) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > buffer.length) return null;
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) return null;
    if (isJpegSofMarker(marker)) {
      if (segmentLength < 7) return null;
      height = buffer.readUInt16BE(offset + 3);
      width = buffer.readUInt16BE(offset + 5);
    }
    offset += segmentLength;

    if (marker === 0xda) {
      sawScan = true;
      while (offset < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
        if (offset >= buffer.length) return null;
        const scanMarker = buffer[offset];
        offset += 1;
        if (scanMarker === 0x00) continue;
        if (scanMarker >= 0xd0 && scanMarker <= 0xd7) continue;
        if (scanMarker === 0xd9) {
          return width && height ? { mime: "image/jpeg", ext: ".jpg", width, height } : null;
        }
        pendingMarker = scanMarker;
        break;
      }
      if (pendingMarker === null) return null;
    }
  }
  return null;
}

function readUInt24LE(buffer, offset) {
  return buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16);
}

function parseWebpDimensions(type, data) {
  if (type === "VP8X") {
    if (data.length < 10) return null;
    return {
      width: readUInt24LE(data, 4) + 1,
      height: readUInt24LE(data, 7) + 1
    };
  }
  if (type === "VP8L") {
    if (data.length < 5 || data[0] !== 0x2f) return null;
    return {
      width: 1 + (((data[2] & 0x3f) << 8) | data[1]),
      height: 1 + (((data[4] & 0x0f) << 10) | (data[3] << 2) | ((data[2] & 0xc0) >> 6))
    };
  }
  if (type === "VP8 ") {
    if (data.length < 10 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) return null;
    return {
      width: data.readUInt16LE(6) & 0x3fff,
      height: data.readUInt16LE(8) & 0x3fff
    };
  }
  return null;
}

function parseWebp(buffer) {
  if (buffer.length < 20) return null;
  if (buffer.subarray(0, 4).toString("ascii") !== "RIFF" || buffer.subarray(8, 12).toString("ascii") !== "WEBP") return null;
  const riffSize = buffer.readUInt32LE(4);
  if (riffSize < 12 || riffSize + 8 !== buffer.length) return null;

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const type = buffer.subarray(offset, offset + 4).toString("ascii");
    const length = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buffer.length) return null;
    const dimensions = parseWebpDimensions(type, buffer.subarray(dataStart, dataEnd));
    if (dimensions) return { mime: "image/webp", ext: ".webp", ...dimensions };
    offset = dataEnd + (length % 2);
  }
  return null;
}

function detectImageType(buffer, limits = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (looksLikeActiveContent(buffer)) return null;
  const detected = parseJpeg(buffer) || parsePng(buffer) || parseWebp(buffer);
  if (!detected) return null;
  if (!dimensionsAreAllowed(detected.width, detected.height, limits)) return null;
  return detected;
}

function decodeImageDataUrl(dataUrl, maxBytes, limits = {}) {
  const match = String(dataUrl || "").match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) throw httpError("invalid_image_upload", 400);

  const suppliedMime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  if (!Object.values(ACCEPTED_TYPES).some((type) => type.aliases.has(suppliedMime))) {
    throw httpError("invalid_image_upload", 400);
  }

  const base64 = match[2].replace(/\s/g, "");
  const approximateSize = Math.floor((base64.length * 3) / 4);
  if (approximateSize > maxBytes) throw httpError("image_too_large", 413);

  const buffer = Buffer.from(base64, "base64");
  if (!buffer.length || buffer.length > maxBytes) throw httpError("image_too_large", 413);
  const detected = detectImageType(buffer, limits);
  if (!detected || detected.mime !== suppliedMime) {
    throw httpError("invalid_image_upload", 400);
  }
  return { buffer, mime: detected.mime, ext: detected.ext, width: detected.width, height: detected.height };
}

function keyFromPublicPath(publicPath) {
  const value = String(publicPath || "");
  if (!value.startsWith("/uploads/")) return "";
  const key = decodeURIComponent(value.slice("/uploads/".length));
  if (!key || key.includes("\0") || key.includes("\\") || key.split("/").some((part) => part === ".." || part === "." || !part)) {
    return "";
  }
  return key;
}

function publicPathFromKey(key) {
  const safeKey = keyFromPublicPath(`/uploads/${key}`);
  if (!safeKey) throw httpError("invalid_upload_path", 400);
  return `/uploads/${safeKey.split("/").map(encodeURIComponent).join("/")}`;
}

function resolveUploadPath(uploadDir, publicPathOrKey) {
  const key = String(publicPathOrKey || "").startsWith("/uploads/")
    ? keyFromPublicPath(publicPathOrKey)
    : keyFromPublicPath(`/uploads/${publicPathOrKey}`);
  if (!key) throw httpError("invalid_upload_path", 400);
  const uploadRoot = path.resolve(uploadDir);
  const target = path.resolve(uploadRoot, key);
  const relative = path.relative(uploadRoot, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw httpError("invalid_upload_path", 400);
  }
  return { key, filePath: target };
}

async function saveUploadedImage({ dataUrl, uploadDir, folderName = "general", folderSegments = null, originalName = "", maxBytes, maxWidth, maxHeight, maxPixels }) {
  const image = decodeImageDataUrl(dataUrl, maxBytes, { maxWidth, maxHeight, maxPixels });
  const folders = safeUploadSegments(folderSegments, folderName);
  const fileName = `${safeUploadFileBase(originalName)}-${crypto.randomBytes(5).toString("hex")}${image.ext}`;
  const key = [...folders, fileName].join("/");
  const { filePath } = resolveUploadPath(uploadDir, key);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  await fs.writeFile(tempPath, image.buffer, { mode: 0o600 });
  await fs.rename(tempPath, filePath);
  return {
    key,
    publicPath: publicPathFromKey(key),
    mime: image.mime,
    size: image.buffer.length,
    width: image.width,
    height: image.height
  };
}

async function deleteUploadedImage({ uploadDir, publicPath, isStillReferenced = null }) {
  const key = keyFromPublicPath(publicPath);
  if (!key) return false;
  if (isStillReferenced && await isStillReferenced(publicPath)) return false;
  const { filePath } = resolveUploadPath(uploadDir, key);
  try {
    const stat = await fs.lstat(filePath);
    if (!stat.isFile() || stat.isSymbolicLink()) return false;
    await fs.unlink(filePath);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

module.exports = {
  decodeImageDataUrl,
  detectImageType,
  keyFromPublicPath,
  publicPathFromKey,
  resolveUploadPath,
  safeUploadFolder,
  safeUploadFileBase,
  safeUploadSegment,
  safeUploadSegments,
  saveUploadedImage,
  deleteUploadedImage
};
