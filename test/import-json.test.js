const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const importJson = require("../scripts/import-json");

test("legacy JSON importer rejects missing selected files before database access", async () => {
  const missing = path.join(os.tmpdir(), `missing-easyfix-${Date.now()}.json`);
  await assert.rejects(
    importJson.loadImportSources({
      dryRun: true,
      updateExisting: false,
      forceOlder: false,
      skipProducts: false,
      skipSettings: true,
      productsFile: missing,
      settingsFile: ""
    }),
    /Products source file is missing/
  );
});

test("legacy JSON importer validates products and settings safely", async () => {
  assert.throws(
    () => importJson.validateProducts([{ id: "one" }, { id: "one" }]),
    /Duplicate product id/
  );
  assert.throws(
    () => importJson.validateProducts([{ id: "bad id with spaces" }]),
    /unsupported characters/
  );
  assert.throws(
    () => importJson.validateProducts([{ id: "ok", image: "C:\\secret\\file.png" }]),
    /relative public path/
  );
  assert.throws(
    () => importJson.validateSettings({}),
    /non-empty object/
  );
  assert.deepEqual(importJson.validateProducts({ products: [{ id: "ok-id", image: "/uploads/a/b.png" }] })[0].id, "ok-id");
  assert.equal(importJson.validateSettings({ settings: { socialLinks: [] } }).socialLinks.length, 0);
});

test("legacy JSON importer accepts explicit source files without using empty fallbacks", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "easyfix-import-"));
  const productsFile = path.join(dir, "products.json");
  const settingsFile = path.join(dir, "settings.json");
  await fs.writeFile(productsFile, JSON.stringify([{ id: "product-1", image: "/assets/products/phone.png" }]), "utf8");
  await fs.writeFile(settingsFile, JSON.stringify({ contactRows: [], catalogOrder: { brandIds: [], categoryIds: [] } }), "utf8");

  try {
    const sources = await importJson.loadImportSources({
      dryRun: true,
      updateExisting: false,
      forceOlder: false,
      skipProducts: false,
      skipSettings: false,
      productsFile,
      settingsFile
    });
    assert.equal(sources.products.length, 1);
    assert.equal(sources.settings.contactRows.length, 0);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
