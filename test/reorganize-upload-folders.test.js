const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");
const { reorganizeJsonUploads } = require("../scripts/reorganize-upload-folders");
const { legacyText } = require("../lib/product-upload-path");

const PNG_BUFFER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAElFTkSuQmCC", "base64");

function specs(entries) {
  return Object.fromEntries(entries.map(([key, value]) => [legacyText(key), value]));
}

async function writeFixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "easyfix-reorganize-"));
  const uploadDir = path.join(root, "uploads");
  const productsFile = path.join(root, "products.json");
  await fs.mkdir(path.join(uploadDir, "chargers"), { recursive: true });
  await fs.writeFile(path.join(uploadDir, "chargers", "charger.png"), PNG_BUFFER);
  const products = [
    {
      id: "charger-1",
      type: "accessory",
      category: "chargers",
      brand: "",
      name: "Samsung charger",
      price: 100,
      image: "/uploads/chargers/charger.png",
      imageMeta: { path: "/uploads/chargers/charger.png", mime: "image/png", size: PNG_BUFFER.length, width: 1, height: 1 },
      image2: "",
      image2Meta: null,
      specs: specs([["الماركة", "Samsung"]])
    }
  ];
  await fs.writeFile(productsFile, JSON.stringify(products, null, 2), "utf8");
  return { root, uploadDir, productsFile };
}

test("upload reorganization dry-run performs no writes", async (t) => {
  const fixture = await writeFixture();
  t.after(() => fs.rm(fixture.root, { recursive: true, force: true }));

  const result = await reorganizeJsonUploads({ ...fixture, dryRun: true });
  assert.equal(result.summary.planned, 1);
  assert.equal(result.summary.moved, 0);
  assert.equal(result.summary.updatedReferences, 0);
  await assert.rejects(
    fs.access(path.join(fixture.uploadDir, "accessories", "chargers", "samsung", "charger.png")),
    /ENOENT/
  );
  const products = JSON.parse(await fs.readFile(fixture.productsFile, "utf8"));
  assert.equal(products[0].image, "/uploads/chargers/charger.png");
});

test("upload reorganization is repeatable and leaves products readable", async (t) => {
  const fixture = await writeFixture();
  t.after(() => fs.rm(fixture.root, { recursive: true, force: true }));

  const first = await reorganizeJsonUploads({ ...fixture, dryRun: false });
  assert.equal(first.summary.planned, 1);
  assert.equal(first.summary.moved, 1);
  assert.equal(first.summary.updatedReferences, 1);

  const targetPath = path.join(fixture.uploadDir, "accessories", "chargers", "samsung", "charger.png");
  assert.equal(await fs.readFile(targetPath, "base64"), PNG_BUFFER.toString("base64"));
  const products = JSON.parse(await fs.readFile(fixture.productsFile, "utf8"));
  assert.equal(products[0].brand, "Samsung");
  assert.equal(products[0].image, "/uploads/accessories/chargers/samsung/charger.png");
  assert.equal(products[0].imageMeta.path, "/uploads/accessories/chargers/samsung/charger.png");

  const second = await reorganizeJsonUploads({ ...fixture, dryRun: false });
  assert.equal(second.summary.planned, 0);
  assert.equal(second.summary.moved, 0);
  assert.equal(second.summary.updatedReferences, 0);
  assert.equal(await fs.readFile(targetPath, "base64"), PNG_BUFFER.toString("base64"));
});
