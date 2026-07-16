function legacyText(value) {
  return Buffer.from(String(value), "utf8").toString("latin1");
}

function aliases(values) {
  return values.flatMap((value) => [value, legacyText(value)]);
}

const ACCESSORY_BRAND_KEYS = aliases(["الماركة", "البراند", "براند الإكسسوار"]);
const SCREEN_BRAND_KEYS = aliases(["براند الاسكرينة", "براند الإسكرينة", "براند الاسكرين", "براند الإسكرين"]);

function specValue(specs = {}, keys = []) {
  if (!specs || typeof specs !== "object" || Array.isArray(specs)) return "";
  for (const key of keys) {
    const value = specs[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function normalizeHumanBrand(value = "") {
  const brand = String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!brand) return "";
  if (brand.includes("\0") || brand.includes("/") || brand.includes("\\") || brand === "." || brand === "..") {
    throw new Error("invalid_accessory_brand");
  }
  return brand;
}

function accessoryBrandFromProduct(product = {}, existing = null) {
  if (product.type !== "accessory") return normalizeHumanBrand(product.brand || existing?.brand || "");
  const directBrand = Object.prototype.hasOwnProperty.call(product, "brand") ? normalizeHumanBrand(product.brand) : "";
  if (directBrand) return directBrand;

  const specs = product.specs || {};
  const specBrand = product.category === "screen"
    ? specValue(specs, SCREEN_BRAND_KEYS)
    : specValue(specs, ACCESSORY_BRAND_KEYS);
  if (specBrand) return normalizeHumanBrand(specBrand);
  return normalizeHumanBrand(existing?.brand || "");
}

function slugSegment(value, fallback = "unbranded") {
  const raw = String(value || "");
  if (raw.includes("\0") || raw.includes("/") || raw.includes("\\") || raw === "." || raw === "..") {
    throw new Error("invalid_upload_segment");
  }
  const slug = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\+/g, " plus ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || fallback;
}

function buildProductUploadSegments(product = {}) {
  if (product.type === "phone") {
    return ["phones", slugSegment(product.brand, "unknown")];
  }
  if (product.type === "accessory") {
    const brand = accessoryBrandFromProduct(product);
    return ["accessories", slugSegment(product.category, "other"), slugSegment(brand, "unbranded")];
  }
  return ["products", "general"];
}

function productUploadPublicPath(product, currentPublicPath) {
  const value = String(currentPublicPath || "");
  if (!value.startsWith("/uploads/")) return value;
  const fileName = decodeURIComponent(value.slice("/uploads/".length)).split("/").pop();
  if (!fileName || fileName.includes("\0") || fileName.includes("/") || fileName.includes("\\")) {
    throw new Error("invalid_upload_filename");
  }
  const segments = buildProductUploadSegments(product);
  return `/uploads/${[...segments, fileName].map(encodeURIComponent).join("/")}`;
}

function normalizeProductUploadBrand(product = {}, existing = null) {
  if (product.type !== "accessory") return product;
  return {
    ...product,
    brand: accessoryBrandFromProduct(product, existing)
  };
}

module.exports = {
  ACCESSORY_BRAND_KEYS,
  SCREEN_BRAND_KEYS,
  accessoryBrandFromProduct,
  buildProductUploadSegments,
  legacyText,
  normalizeHumanBrand,
  normalizeProductUploadBrand,
  productUploadPublicPath,
  slugSegment,
  specValue
};
