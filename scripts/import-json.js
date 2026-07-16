const fs = require("fs/promises");
const path = require("path");
const config = require("../lib/config");
const mysqlStorage = require("../lib/mysql-storage");

const ROOT_DIR = path.resolve(__dirname, "..");
const LEGACY_PRODUCTS_FILE = path.join(ROOT_DIR, "data", "products.json");
const LEGACY_SETTINGS_FILE = path.join(ROOT_DIR, "data", "settings.json");

function parseArgs(argv = process.argv.slice(2)) {
  const options = {
    dryRun: false,
    updateExisting: false,
    forceOlder: false,
    skipProducts: false,
    skipSettings: false,
    productsFile: "",
    settingsFile: ""
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const [name, inlineValue] = arg.split("=", 2);
    const value = typeof inlineValue === "undefined" ? argv[index + 1] : inlineValue;
    if (name === "--dry-run") options.dryRun = true;
    else if (name === "--update-existing") options.updateExisting = true;
    else if (name === "--force-older") options.forceOlder = true;
    else if (name === "--skip-products") options.skipProducts = true;
    else if (name === "--skip-settings") options.skipSettings = true;
    else if (name === "--products-file") {
      if (!value || value.startsWith("--")) throw new Error("--products-file requires a path.");
      options.productsFile = value;
      if (typeof inlineValue === "undefined") index += 1;
    } else if (name === "--settings-file") {
      if (!value || value.startsWith("--")) throw new Error("--settings-file requires a path.");
      options.settingsFile = value;
      if (typeof inlineValue === "undefined") index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (options.forceOlder && !options.updateExisting) {
    throw new Error("--force-older can only be used with --update-existing.");
  }
  if (options.skipProducts && options.productsFile) {
    throw new Error("--skip-products cannot be combined with --products-file.");
  }
  if (options.skipSettings && options.settingsFile) {
    throw new Error("--skip-settings cannot be combined with --settings-file.");
  }
  return options;
}

function resolveSourcePath(cliPath, envName, fallback) {
  const selected = cliPath || process.env[envName] || fallback;
  return path.resolve(ROOT_DIR, selected);
}

function displayPath(filePath) {
  const relative = path.relative(ROOT_DIR, filePath);
  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) return relative;
  return path.basename(filePath);
}

async function readRequiredJson(filePath, label) {
  let raw = "";
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(`${label} source file is missing: ${displayPath(filePath)}`);
    }
    throw new Error(`${label} source file could not be read: ${error.message}`);
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(`${label} source file contains malformed JSON: ${error.message}`);
  }
}

function validateImagePath(product, key) {
  const value = product[key];
  if (!value) return;
  if (typeof value !== "string") throw new Error(`Product ${product.id} has invalid ${key}.`);
  if (/^https?:\/\//i.test(value)) {
    try {
      new URL(value);
      return;
    } catch {
      throw new Error(`Product ${product.id} has invalid external ${key}.`);
    }
  }
  if (!value.startsWith("/")) throw new Error(`Product ${product.id} ${key} must be a relative public path or http(s) URL.`);
  if (value.includes("\\") || value.includes("\0") || value.split("/").includes("..")) {
    throw new Error(`Product ${product.id} has unsafe ${key}.`);
  }
  if (!/^\/(uploads|assets)\//.test(value)) {
    throw new Error(`Product ${product.id} ${key} must start with /uploads/ or /assets/.`);
  }
}

function normalizeProductsJson(source) {
  if (Array.isArray(source)) return source;
  if (source && typeof source === "object") {
    for (const key of ["products", "items", "data"]) {
      if (Array.isArray(source[key])) return source[key];
    }
  }
  throw new Error("Products JSON must be an array or an object containing a products/items/data array.");
}

function validateProducts(source) {
  const products = normalizeProductsJson(source);
  const seen = new Set();
  products.forEach((product, index) => {
    if (!product || typeof product !== "object" || Array.isArray(product)) {
      throw new Error(`Product at index ${index} must be an object.`);
    }
    if (typeof product.id !== "string" || !product.id.trim()) {
      throw new Error(`Product at index ${index} must have a stable string id.`);
    }
    const id = product.id.trim();
    if (id.length > 64 || !/^[a-zA-Z0-9._:-]+$/.test(id)) {
      throw new Error(`Product id "${id}" contains unsupported characters or is too long.`);
    }
    if (seen.has(id)) throw new Error(`Duplicate product id in source: ${id}`);
    seen.add(id);
    validateImagePath(product, "image");
    validateImagePath(product, "image2");
  });
  return products;
}

function normalizeSettingsJson(source) {
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    throw new Error("Settings JSON must be a non-empty object.");
  }
  if (source.settings && typeof source.settings === "object" && !Array.isArray(source.settings)) {
    return source.settings;
  }
  return source;
}

function validateSettings(source) {
  const settings = normalizeSettingsJson(source);
  if (!settings || typeof settings !== "object" || Array.isArray(settings) || !Object.keys(settings).length) {
    throw new Error("Settings JSON must be a valid non-empty object.");
  }

  const optionalArrays = ["contactRows", "socialLinks", "workingHours", "repairServices", "repairBrands"];
  for (const key of optionalArrays) {
    if (typeof settings[key] !== "undefined" && !Array.isArray(settings[key])) {
      throw new Error(`settings.${key} must be an array when supplied.`);
    }
  }
  if (settings.catalogOrder && typeof settings.catalogOrder === "object") {
    if (settings.catalogOrder.brandIds && !Array.isArray(settings.catalogOrder.brandIds)) {
      throw new Error("settings.catalogOrder.brandIds must be an array when supplied.");
    }
    if (settings.catalogOrder.categoryIds && !Array.isArray(settings.catalogOrder.categoryIds)) {
      throw new Error("settings.catalogOrder.categoryIds must be an array when supplied.");
    }
  }
  return settings;
}

async function loadImportSources(options) {
  const sources = { products: null, settings: null };
  if (!options.skipProducts) {
    const productsPath = resolveSourcePath(options.productsFile, "PRODUCTS_IMPORT_FILE", LEGACY_PRODUCTS_FILE);
    sources.products = validateProducts(await readRequiredJson(productsPath, "Products"));
  }
  if (!options.skipSettings) {
    const settingsPath = resolveSourcePath(options.settingsFile, "SETTINGS_IMPORT_FILE", LEGACY_SETTINGS_FILE);
    sources.settings = validateSettings(await readRequiredJson(settingsPath, "Settings"));
  }
  if (options.skipProducts && options.skipSettings) {
    throw new Error("Nothing to import. Remove one skip flag or provide a selected source file.");
  }
  return sources;
}

function emptySummary() {
  return { inserted: 0, updated: 0, skippedExisting: 0, skippedNewer: 0, failed: 0 };
}

function printImportSummary(summary) {
  const products = summary.products || emptySummary();
  const settings = summary.settings || emptySummary();
  console.log("Products:");
  console.log(`  inserted: ${products.inserted}`);
  console.log(`  updated: ${products.updated}`);
  console.log(`  skipped existing: ${products.skippedExisting}`);
  console.log(`  skipped newer: ${products.skippedNewer}`);
  console.log(`  failed: ${products.failed}`);
  console.log("Settings:");
  console.log(`  inserted: ${settings.inserted}`);
  console.log(`  updated: ${settings.updated}`);
  console.log(`  skipped existing: ${settings.skippedExisting}`);
  console.log(`  skipped newer: ${settings.skippedNewer}`);
  console.log(`  failed: ${settings.failed}`);
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const sources = await loadImportSources(options);

  if (!mysqlStorage.isMysqlConfigured(config)) {
    throw new Error("MySQL is not configured. Set DATABASE_URL or MYSQL_HOST/MYSQL_USER/MYSQL_PASSWORD/MYSQL_DATABASE first.");
  }

  const pool = options.dryRun ? mysqlStorage.createPool(config) : await mysqlStorage.initMysqlStorage(config);
  try {
    const summary = await mysqlStorage.importLegacyJson(pool, sources, {
      dryRun: options.dryRun,
      updateExisting: options.updateExisting,
      forceOlder: options.forceOlder
    });
    console.log(options.dryRun ? "Dry run completed. No database rows were changed." : "JSON import completed.");
    printImportSummary(summary);
    if ((summary.products?.failed || 0) > 0 || (summary.settings?.failed || 0) > 0) process.exitCode = 1;
    return summary;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = {
  parseArgs,
  loadImportSources,
  validateProducts,
  validateSettings,
  main
};
