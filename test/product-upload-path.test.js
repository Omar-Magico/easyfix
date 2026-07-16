const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildProductUploadSegments,
  legacyText,
  normalizeProductUploadBrand,
  productUploadPublicPath
} = require("../lib/product-upload-path");

function specs(entries) {
  return Object.fromEntries(entries.map(([key, value]) => [legacyText(key), value]));
}

test("builds organized upload folders for phone brands", () => {
  assert.deepEqual(buildProductUploadSegments({ type: "phone", brand: "samsung" }), ["phones", "samsung"]);
  assert.deepEqual(buildProductUploadSegments({ type: "phone", brand: "apple" }), ["phones", "apple"]);
});

test("builds organized upload folders for accessory brands", () => {
  const samsungCharger = normalizeProductUploadBrand({
    type: "accessory",
    category: "chargers",
    specs: specs([["الماركة", "Samsung"]])
  });
  assert.equal(samsungCharger.brand, "Samsung");
  assert.deepEqual(buildProductUploadSegments(samsungCharger), ["accessories", "chargers", "samsung"]);

  const ankerAudio = normalizeProductUploadBrand({
    type: "accessory",
    category: "audio",
    specs: specs([["الماركة", "Anker"]])
  });
  assert.deepEqual(buildProductUploadSegments(ankerAudio), ["accessories", "audio", "anker"]);

  assert.deepEqual(
    buildProductUploadSegments({ type: "accessory", category: "powerbanks", brand: "" }),
    ["accessories", "powerbanks", "unbranded"]
  );
});

test("screen protectors use screen-protector brand rather than compatible phone brand", () => {
  const product = normalizeProductUploadBrand({
    type: "accessory",
    category: "screen",
    specs: specs([
      ["براند الهاتف", "Samsung"],
      ["براند الاسكرينة", "Ghazala"]
    ])
  });
  assert.equal(product.brand, "Ghazala");
  assert.deepEqual(buildProductUploadSegments(product), ["accessories", "screen", "ghazala"]);
});

test("malicious upload classification values cannot escape the upload root", () => {
  assert.throws(
    () => buildProductUploadSegments({ type: "accessory", category: "../chargers", brand: "Samsung" }),
    /invalid_upload_segment/
  );
  assert.throws(
    () => normalizeProductUploadBrand({ type: "accessory", category: "chargers", brand: "../evil" }),
    /invalid_accessory_brand/
  );
});

test("rewrites a product public path into the organized hierarchy", () => {
  const product = { type: "accessory", category: "chargers", brand: "Samsung" };
  assert.equal(
    productUploadPublicPath(product, "/uploads/chargers/example.webp"),
    "/uploads/accessories/chargers/samsung/example.webp"
  );
});
