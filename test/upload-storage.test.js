const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const uploadStorage = require("../lib/upload-storage");

const PNG_BUFFER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAElFTkSuQmCC", "base64");
const REAL_JPEG_BUFFER = require("fs").readFileSync(path.join(__dirname, "..", "public", "assets", "easy-fix-home-bg-original.jpg"));

const JPEG_BUFFER = Buffer.from([
  0xff, 0xd8,
  0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
  0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x00, 0x03, 0x00, 0x00, 0x3f, 0x00,
  0x00, 0xff, 0xd9
]);

const WEBP_BUFFER = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x16, 0x00, 0x00, 0x00,
  0x57, 0x45, 0x42, 0x50,
  0x56, 0x50, 0x38, 0x58, 0x0a, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00,
  0x00, 0x00, 0x00
]);

function findJpegMarker(buffer, marker) {
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) return -1;
    while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) return -1;
    const current = buffer[offset];
    offset += 1;
    if (current === marker) return offset - 1;
    if (current === 0xd9) return -1;
    if (current === 0x01 || (current >= 0xd0 && current <= 0xd7)) continue;
    if (offset + 2 > buffer.length) return -1;
    const length = buffer.readUInt16BE(offset);
    if (length < 2 || offset + length > buffer.length) return -1;
    if (current === 0xda) return -1;
    offset += length;
  }
  return -1;
}

function insertJpegApp1Exif(buffer) {
  const exifPayload = Buffer.from("Exif\0\0MM\0*\0\0\0\b\0\0", "binary");
  const segment = Buffer.alloc(4 + exifPayload.length);
  segment[0] = 0xff;
  segment[1] = 0xe1;
  segment.writeUInt16BE(exifPayload.length + 2, 2);
  exifPayload.copy(segment, 4);
  return Buffer.concat([buffer.subarray(0, 2), segment, buffer.subarray(2)]);
}

function progressiveMarkerVariant(buffer) {
  const next = Buffer.from(buffer);
  const sof = findJpegMarker(next, 0xc0);
  assert.notEqual(sof, -1);
  next[sof] = 0xc2;
  return next;
}

function invalidDimensionVariant(buffer) {
  const next = Buffer.from(buffer);
  const sof = findJpegMarker(next, 0xc0);
  assert.notEqual(sof, -1);
  const lengthOffset = sof + 1;
  const dataOffset = lengthOffset + 2;
  next.writeUInt16BE(0, dataOffset + 3);
  return next;
}

function pngDataUrl() {
  return `data:image/png;base64,${PNG_BUFFER.toString("base64")}`;
}

test("saves accepted images with readable unique safe names", async () => {
  const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "easyfix-upload-"));
  const saved = await uploadStorage.saveUploadedImage({
    dataUrl: pngDataUrl(),
    uploadDir,
    folderName: "../Samsung Phones",
    originalName: "Samsung A56 Front.png",
    maxBytes: 1024
  });

  assert.match(saved.publicPath, /^\/uploads\/samsung-phones\/samsung-a56-front-[a-f0-9]{10}\.png$/);
  assert.equal(saved.mime, "image/png");
  assert.equal(saved.width, 1);
  assert.equal(saved.height, 1);
  const { filePath } = uploadStorage.resolveUploadPath(uploadDir, saved.publicPath);
  assert.equal(await fs.readFile(filePath, "base64"), PNG_BUFFER.toString("base64"));
});

test("saves accepted images into trusted nested upload folders", async () => {
  const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "easyfix-upload-nested-"));
  const saved = await uploadStorage.saveUploadedImage({
    dataUrl: pngDataUrl(),
    uploadDir,
    folderSegments: ["accessories", "chargers", "samsung"],
    originalName: "Samsung Adaptor 45W.png",
    maxBytes: 1024
  });

  assert.match(saved.publicPath, /^\/uploads\/accessories\/chargers\/samsung\/samsung-adaptor-45w-[a-f0-9]{10}\.png$/);
  const { filePath } = uploadStorage.resolveUploadPath(uploadDir, saved.publicPath);
  assert.equal(await fs.readFile(filePath, "base64"), PNG_BUFFER.toString("base64"));
  assert.throws(
    () => uploadStorage.safeUploadSegments(["accessories", "../chargers", "samsung"]),
    /invalid_upload_folder/
  );
});

test("accepts complete JPEG, PNG, and WebP structures", () => {
  assert.equal(uploadStorage.decodeImageDataUrl(`data:image/png;base64,${PNG_BUFFER.toString("base64")}`, 1024).mime, "image/png");
  assert.equal(uploadStorage.decodeImageDataUrl(`data:image/jpeg;base64,${JPEG_BUFFER.toString("base64")}`, 1024).mime, "image/jpeg");
  assert.equal(uploadStorage.decodeImageDataUrl(`data:image/webp;base64,${WEBP_BUFFER.toString("base64")}`, 1024).mime, "image/webp");
});

test("accepts real-world baseline, EXIF, progressive-marker, and detailed JPEG files", () => {
  const baseline = uploadStorage.detectImageType(REAL_JPEG_BUFFER);
  assert.equal(baseline.mime, "image/jpeg");
  assert.ok(baseline.width > 100);
  assert.ok(baseline.height > 100);

  const exif = uploadStorage.detectImageType(insertJpegApp1Exif(REAL_JPEG_BUFFER));
  assert.equal(exif.mime, "image/jpeg");
  assert.equal(exif.width, baseline.width);
  assert.equal(exif.height, baseline.height);

  const progressive = uploadStorage.detectImageType(progressiveMarkerVariant(REAL_JPEG_BUFFER));
  assert.equal(progressive.mime, "image/jpeg");
  assert.equal(progressive.width, baseline.width);
  assert.equal(progressive.height, baseline.height);
});

test("rejects malformed real JPEG variants", () => {
  assert.equal(uploadStorage.detectImageType(REAL_JPEG_BUFFER.subarray(0, Math.floor(REAL_JPEG_BUFFER.length / 2))), null);
  assert.equal(uploadStorage.detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), null);
  assert.equal(uploadStorage.detectImageType(invalidDimensionVariant(REAL_JPEG_BUFFER)), null);
});

test("rejects mismatched or active-content uploads", () => {
  assert.throws(
    () => uploadStorage.decodeImageDataUrl(`data:image/jpeg;base64,${PNG_BUFFER.toString("base64")}`, 1024),
    /invalid_image_upload/
  );
  assert.throws(
    () => uploadStorage.decodeImageDataUrl(`data:image/png;base64,${Buffer.from("<svg><script>alert(1)</script></svg>").toString("base64")}`, 1024),
    /invalid_image_upload/
  );
  assert.throws(
    () => uploadStorage.decodeImageDataUrl(`data:image/png;base64,${PNG_BUFFER.toString("base64")}`, 8),
    /image_too_large/
  );
  assert.throws(
    () => uploadStorage.decodeImageDataUrl(`data:image/png;base64,${PNG_BUFFER.subarray(0, 24).toString("base64")}`, 1024),
    /invalid_image_upload/
  );
  assert.throws(
    () => uploadStorage.decodeImageDataUrl(`data:image/webp;base64,${WEBP_BUFFER.subarray(0, 20).toString("base64")}`, 1024),
    /invalid_image_upload/
  );
  assert.throws(
    () => uploadStorage.decodeImageDataUrl(`data:image/png;base64,${Buffer.from("PK\u0003\u0004fake").toString("base64")}`, 1024),
    /invalid_image_upload/
  );
});

test("rejects images above configured dimensions", () => {
  assert.throws(
    () => uploadStorage.decodeImageDataUrl(`data:image/png;base64,${PNG_BUFFER.toString("base64")}`, 1024, { maxWidth: 0 }),
    /invalid_image_upload/
  );
  assert.throws(
    () => uploadStorage.decodeImageDataUrl(`data:image/png;base64,${PNG_BUFFER.toString("base64")}`, 1024, { maxPixels: 0 }),
    /invalid_image_upload/
  );
});

test("prevents upload path traversal", () => {
  assert.throws(() => uploadStorage.resolveUploadPath(os.tmpdir(), "/uploads/../secret.png"), /invalid_upload_path/);
  assert.throws(() => uploadStorage.resolveUploadPath(os.tmpdir(), "/uploads/folder/../../secret.png"), /invalid_upload_path/);
});

test("does not delete an uploaded image that is still referenced", async () => {
  const uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "easyfix-delete-"));
  const saved = await uploadStorage.saveUploadedImage({
    dataUrl: pngDataUrl(),
    uploadDir,
    folderName: "phones",
    maxBytes: 1024
  });
  const { filePath } = uploadStorage.resolveUploadPath(uploadDir, saved.publicPath);

  const skipped = await uploadStorage.deleteUploadedImage({
    uploadDir,
    publicPath: saved.publicPath,
    isStillReferenced: async () => true
  });
  assert.equal(skipped, false);
  await fs.access(filePath);

  const deleted = await uploadStorage.deleteUploadedImage({ uploadDir, publicPath: saved.publicPath });
  assert.equal(deleted, true);
  await assert.rejects(fs.access(filePath), /ENOENT/);
});
