const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { importLegacyUploads } = require("../scripts/import-legacy-uploads");

const PNG_BUFFER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAElFTkSuQmCC", "base64");

async function tempDir(name) {
  return fs.mkdtemp(path.join(os.tmpdir(), name));
}

test("legacy upload import dry-run performs no copies", async () => {
  const source = await tempDir("easyfix-legacy-source-");
  const uploadDir = await tempDir("easyfix-legacy-dest-");
  await fs.mkdir(path.join(source, "phones"), { recursive: true });
  await fs.writeFile(path.join(source, "phones", "a.png"), PNG_BUFFER);

  const result = await importLegacyUploads({ source, uploadDir, dryRun: true });
  assert.equal(result.summary.copied, 1);
  await assert.rejects(fs.access(path.join(uploadDir, "phones", "a.png")), /ENOENT/);
});

test("legacy upload import copies valid images and rejects invalid images", async () => {
  const source = await tempDir("easyfix-legacy-source-");
  const uploadDir = await tempDir("easyfix-legacy-dest-");
  await fs.mkdir(path.join(source, "chargers"), { recursive: true });
  await fs.writeFile(path.join(source, "chargers", "ok.png"), PNG_BUFFER);
  await fs.writeFile(path.join(source, "chargers", "fake.jpg"), Buffer.from([0xff, 0xd8, 0x00, 0x00]));

  const result = await importLegacyUploads({ source, uploadDir });
  assert.equal(result.summary.copied, 1);
  assert.equal(result.summary.invalid, 1);
  assert.equal(await fs.readFile(path.join(uploadDir, "chargers", "ok.png"), "base64"), PNG_BUFFER.toString("base64"));
  await assert.rejects(fs.access(path.join(uploadDir, "chargers", "fake.jpg")), /ENOENT/);
});

test("legacy upload import skips identical files and refuses conflicts", async () => {
  const source = await tempDir("easyfix-legacy-source-");
  const uploadDir = await tempDir("easyfix-legacy-dest-");
  await fs.mkdir(path.join(source, "audio"), { recursive: true });
  await fs.mkdir(path.join(uploadDir, "audio"), { recursive: true });
  await fs.writeFile(path.join(source, "audio", "same.png"), PNG_BUFFER);
  await fs.writeFile(path.join(uploadDir, "audio", "same.png"), PNG_BUFFER);
  await fs.writeFile(path.join(source, "audio", "conflict.png"), PNG_BUFFER);
  await fs.writeFile(path.join(uploadDir, "audio", "conflict.png"), Buffer.from("different"));

  const result = await importLegacyUploads({ source, uploadDir });
  assert.equal(result.summary.skippedIdentical, 1);
  assert.equal(result.summary.conflicts, 1);
  assert.equal(await fs.readFile(path.join(uploadDir, "audio", "conflict.png"), "utf8"), "different");
});

test("legacy upload import fails clearly when source or destination is missing", async () => {
  const source = await tempDir("easyfix-legacy-source-");
  const uploadDir = await tempDir("easyfix-legacy-dest-");
  await assert.rejects(
    importLegacyUploads({ source: path.join(source, "missing"), uploadDir }),
    /Source directory is missing/
  );
  await assert.rejects(
    importLegacyUploads({ source, uploadDir: path.join(uploadDir, "missing") }),
    /UPLOAD_DIR directory is missing/
  );
});
