const fs = require("fs/promises");
const fsSync = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../lib/config");
const mysqlStorage = require("../lib/mysql-storage");
const uploadStorage = require("../lib/upload-storage");
const {
  normalizeProductUploadBrand,
  productUploadPublicPath
} = require("../lib/product-upload-path");

const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv = process.argv.slice(2)) {
  return {
    dryRun: argv.includes("--dry-run")
  };
}

function isInsideOrSame(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function displayPath(filePath, root = ROOT) {
  const relative = path.relative(root, filePath);
  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) return relative.split(path.sep).join("/");
  return filePath;
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

async function writeJsonWithBackup(filePath, value) {
  const backup = `${filePath}.bak-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  await fs.copyFile(filePath, backup);
  const temp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await fs.rename(temp, filePath);
  return backup;
}

function uploadKey(publicPath) {
  return uploadStorage.keyFromPublicPath(publicPath);
}

function imageFields(product) {
  return [
    ["image", "imageMeta"],
    ["image2", "image2Meta"]
  ].filter(([key]) => product[key] && uploadKey(product[key]));
}

async function planProductImages(products, uploadDir) {
  const plans = [];
  const summary = {
    planned: 0,
    moved: 0,
    updatedReferences: 0,
    skipped: 0,
    conflicts: 0,
    missing: 0,
    failed: 0
  };

  for (const product of products) {
    const normalized = normalizeProductUploadBrand(product);
    for (const [field, metaField] of imageFields(product)) {
      let targetPublicPath = "";
      try {
        targetPublicPath = productUploadPublicPath(normalized, product[field]);
      } catch {
        summary.failed += 1;
        plans.push({ status: "failed", productId: product.id, field, reason: "invalid_target_path" });
        continue;
      }

      if (targetPublicPath === product[field]) {
        summary.skipped += 1;
        continue;
      }

      const sourceKey = uploadKey(product[field]);
      const targetKey = uploadKey(targetPublicPath);
      let sourcePath = "";
      let targetPath = "";
      try {
        sourcePath = uploadStorage.resolveUploadPath(uploadDir, sourceKey).filePath;
        targetPath = uploadStorage.resolveUploadPath(uploadDir, targetKey).filePath;
        if (!isInsideOrSame(uploadDir, sourcePath) || !isInsideOrSame(uploadDir, targetPath)) throw new Error("outside_upload_dir");
      } catch {
        summary.failed += 1;
        plans.push({ status: "failed", productId: product.id, field, reason: "unsafe_path" });
        continue;
      }

      let sourceBuffer;
      try {
        sourceBuffer = await fs.readFile(sourcePath);
      } catch (error) {
        if (error.code === "ENOENT") {
          summary.missing += 1;
          plans.push({ status: "missing", productId: product.id, field, source: product[field] });
          continue;
        }
        summary.failed += 1;
        plans.push({ status: "failed", productId: product.id, field, reason: "read_failed" });
        continue;
      }

      let existingBuffer = null;
      try {
        existingBuffer = await fs.readFile(targetPath);
      } catch (error) {
        if (error.code !== "ENOENT") {
          summary.failed += 1;
          plans.push({ status: "failed", productId: product.id, field, reason: "destination_read_failed" });
          continue;
        }
      }

      if (existingBuffer && sha256(existingBuffer) !== sha256(sourceBuffer)) {
        summary.conflicts += 1;
        plans.push({ status: "conflict", productId: product.id, field, source: product[field], target: targetPublicPath });
        continue;
      }

      summary.planned += 1;
      plans.push({
        status: existingBuffer ? "reuse" : "move",
        productId: product.id,
        field,
        metaField,
        sourcePath,
        targetPath,
        sourcePublicPath: product[field],
        targetPublicPath,
        product,
        normalized
      });
    }
  }

  return { plans, summary };
}

async function applyPlans(plans, summary, { dryRun }) {
  if (dryRun) return;

  for (const plan of plans) {
    if (!["move", "reuse"].includes(plan.status)) continue;
    if (plan.status === "move") {
      await fs.mkdir(path.dirname(plan.targetPath), { recursive: true });
      const temp = `${plan.targetPath}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
      await fs.copyFile(plan.sourcePath, temp);
      await fs.rename(temp, plan.targetPath);
      summary.moved += 1;
    } else {
      summary.skipped += 1;
    }
    plan.product.brand = plan.normalized.brand;
    plan.product[plan.field] = plan.targetPublicPath;
    if (plan.product[plan.metaField]?.path) plan.product[plan.metaField].path = plan.targetPublicPath;
    summary.updatedReferences += 1;
  }
}

async function reorganizeJsonUploads({ productsFile = config.productsFile, uploadDir = config.uploadDir, dryRun = false } = {}) {
  const resolvedProductsFile = path.resolve(productsFile);
  const resolvedUploadDir = path.resolve(uploadDir);
  const products = await readJson(resolvedProductsFile, []);
  if (!Array.isArray(products)) throw new Error("products_json_must_be_array");
  if (!fsSync.existsSync(resolvedUploadDir)) throw new Error(`UPLOAD_DIR is missing: ${displayPath(resolvedUploadDir)}`);

  const { plans, summary } = await planProductImages(products, resolvedUploadDir);
  await applyPlans(plans, summary, { dryRun });
  let backup = "";
  if (!dryRun && summary.updatedReferences > 0) {
    backup = await writeJsonWithBackup(resolvedProductsFile, products);
  }
  return { storage: "json", productsFile: resolvedProductsFile, uploadDir: resolvedUploadDir, dryRun, backup, summary, plans };
}

async function reorganizeMysqlUploads({ uploadDir = config.uploadDir, dryRun = false } = {}) {
  if (!mysqlStorage.isMysqlConfigured(config)) return null;
  const pool = await mysqlStorage.initMysqlStorage(config);
  try {
    const products = await mysqlStorage.loadProducts(pool);
    const { plans, summary } = await planProductImages(products, path.resolve(uploadDir));
    await applyPlans(plans, summary, { dryRun });
    if (!dryRun && summary.updatedReferences > 0) await mysqlStorage.saveProducts(pool, products);
    return { storage: "mysql", uploadDir: path.resolve(uploadDir), dryRun, summary, plans };
  } finally {
    await pool.end();
  }
}

async function reorganizeUploads(options = {}) {
  const jsonResult = await reorganizeJsonUploads(options);
  const mysqlResult = await reorganizeMysqlUploads(options);
  return { json: jsonResult, mysql: mysqlResult };
}

function printSummary(result) {
  for (const entry of [result.json, result.mysql].filter(Boolean)) {
    const { summary } = entry;
    console.log(`${entry.storage} upload folder reorganization ${entry.dryRun ? "dry-run" : "completed"}.`);
    console.log(`planned: ${summary.planned}`);
    console.log(`moved: ${summary.moved}`);
    console.log(`updated references: ${summary.updatedReferences}`);
    console.log(`skipped: ${summary.skipped}`);
    console.log(`conflicts: ${summary.conflicts}`);
    console.log(`missing: ${summary.missing}`);
    console.log(`failed: ${summary.failed}`);
    if (entry.backup) console.log(`backup: ${displayPath(entry.backup)}`);
  }
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const result = await reorganizeUploads(options);
  printSummary(result);
  const summaries = [result.json?.summary, result.mysql?.summary].filter(Boolean);
  if (summaries.some((summary) => summary.conflicts > 0 || summary.failed > 0)) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = {
  planProductImages,
  reorganizeJsonUploads,
  reorganizeMysqlUploads,
  reorganizeUploads
};
