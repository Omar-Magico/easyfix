const fs = require("fs/promises");
const fsSync = require("fs");
const path = require("path");
const crypto = require("crypto");
const config = require("../lib/config");
const uploadStorage = require("../lib/upload-storage");

const ROOT_DIR = path.resolve(__dirname, "..");
const LEGACY_DATA_UPLOADS = path.join(ROOT_DIR, "data", "uploads");
const RELEASE_LEGACY_UPLOADS = path.join(ROOT_DIR, "legacy-data", "uploads");
const SUPPORTED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

function parseArgs(argv = process.argv.slice(2)) {
  const options = {
    dryRun: false,
    source: "",
    overwriteConflicts: false
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const [name, inlineValue] = arg.split("=", 2);
    const value = typeof inlineValue === "undefined" ? argv[index + 1] : inlineValue;
    if (name === "--dry-run") options.dryRun = true;
    else if (name === "--overwrite-conflicts") options.overwriteConflicts = true;
    else if (name === "--source") {
      if (!value || value.startsWith("--")) throw new Error("--source requires a path.");
      options.source = value;
      if (typeof inlineValue === "undefined") index += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

function resolveSourcePath(source = "") {
  if (source) return path.resolve(ROOT_DIR, source);
  if (!fsSync.existsSync(LEGACY_DATA_UPLOADS) && fsSync.existsSync(RELEASE_LEGACY_UPLOADS)) {
    return RELEASE_LEGACY_UPLOADS;
  }
  return LEGACY_DATA_UPLOADS;
}

function isInsideOrSame(parent, child) {
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function displayPath(filePath, root = ROOT_DIR) {
  const relative = path.relative(root, filePath);
  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) return relative.split(path.sep).join("/");
  return path.basename(filePath);
}

function sha256(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function assertDirectoryUsable(dir, label, mode = fsSync.constants.R_OK | fsSync.constants.W_OK) {
  let stat;
  try {
    stat = await fs.stat(dir);
  } catch (error) {
    if (error.code === "ENOENT") throw new Error(`${label} directory is missing: ${displayPath(dir)}`);
    throw new Error(`${label} directory could not be read.`);
  }
  if (!stat.isDirectory()) throw new Error(`${label} path is not a directory: ${displayPath(dir)}`);
  try {
    await fs.access(dir, mode);
  } catch {
    const accessLabel = mode & fsSync.constants.W_OK ? "readable and writable" : "readable";
    throw new Error(`${label} directory is not ${accessLabel}: ${displayPath(dir)}`);
  }
}

async function collectCandidateFiles(sourceRoot) {
  const files = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const filePath = path.join(dir, entry.name);
      const stat = await fs.lstat(filePath);
      if (stat.isSymbolicLink()) continue;
      if (stat.isDirectory()) {
        await walk(filePath);
        continue;
      }
      if (!stat.isFile()) continue;
      if (SUPPORTED_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) files.push(filePath);
    }
  }
  await walk(sourceRoot);
  return files.sort((a, b) => a.localeCompare(b));
}

async function importLegacyUploads(options = {}) {
  const sourceRoot = path.resolve(options.source || resolveSourcePath());
  const uploadDir = path.resolve(options.uploadDir || config.uploadDir || "");
  const dryRun = Boolean(options.dryRun);
  const overwriteConflicts = Boolean(options.overwriteConflicts);
  const summary = { copied: 0, skippedIdentical: 0, conflicts: 0, invalid: 0, failed: 0 };
  const details = [];

  if (!uploadDir) throw new Error("UPLOAD_DIR is required before importing legacy uploads.");
  await assertDirectoryUsable(sourceRoot, "Source", fsSync.constants.R_OK);
  await assertDirectoryUsable(uploadDir, "UPLOAD_DIR");

  if (isInsideOrSame(uploadDir, sourceRoot) || isInsideOrSame(sourceRoot, uploadDir)) {
    throw new Error("Source and UPLOAD_DIR must be separate directories.");
  }

  const files = await collectCandidateFiles(sourceRoot);
  for (const sourceFile of files) {
    const relativeKey = path.relative(sourceRoot, sourceFile).split(path.sep).join("/");
    if (!relativeKey || relativeKey.startsWith("../") || relativeKey.includes("\0")) {
      summary.failed += 1;
      details.push(`failed unsafe path: ${displayPath(sourceFile, sourceRoot)}`);
      continue;
    }

    let target;
    try {
      target = uploadStorage.resolveUploadPath(uploadDir, relativeKey).filePath;
      if (!isInsideOrSame(uploadDir, target)) throw new Error("outside_upload_dir");
    } catch {
      summary.failed += 1;
      details.push(`failed unsafe destination: ${relativeKey}`);
      continue;
    }

    try {
      const sourceBuffer = await fs.readFile(sourceFile);
      const image = uploadStorage.detectImageType(sourceBuffer, {
        maxWidth: config.maxImageWidth,
        maxHeight: config.maxImageHeight,
        maxPixels: config.maxImagePixels
      });
      if (!image) {
        summary.invalid += 1;
        details.push(`invalid: ${relativeKey}`);
        continue;
      }

      let existingBuffer = null;
      try {
        existingBuffer = await fs.readFile(target);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }

      if (existingBuffer) {
        if (sha256(existingBuffer) === sha256(sourceBuffer)) {
          summary.skippedIdentical += 1;
          continue;
        }
        summary.conflicts += 1;
        details.push(`conflict: ${relativeKey}`);
        if (!overwriteConflicts) continue;
      }

      summary.copied += 1;
      if (!dryRun) {
        await fs.mkdir(path.dirname(target), { recursive: true });
        const tempPath = `${target}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
        await fs.writeFile(tempPath, sourceBuffer, { mode: 0o600 });
        await fs.rename(tempPath, target);
      }
    } catch (error) {
      summary.failed += 1;
      details.push(`failed: ${relativeKey}`);
    }
  }

  return { summary, details, source: sourceRoot, uploadDir, dryRun };
}

function printResult(result) {
  const { summary, details, source, uploadDir, dryRun } = result;
  console.log(dryRun ? "Legacy uploads dry-run completed. No files were copied." : "Legacy uploads import completed.");
  console.log(`Source: ${displayPath(source)}`);
  console.log(`Destination: ${displayPath(uploadDir)}`);
  console.log(`copied: ${summary.copied}`);
  console.log(`skipped identical: ${summary.skippedIdentical}`);
  console.log(`conflicts: ${summary.conflicts}`);
  console.log(`invalid: ${summary.invalid}`);
  console.log(`failed: ${summary.failed}`);
  for (const line of details.slice(0, 30)) console.log(`- ${line}`);
  if (details.length > 30) console.log(`- ... ${details.length - 30} more item(s)`);
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  const result = await importLegacyUploads({
    dryRun: options.dryRun,
    source: resolveSourcePath(options.source),
    overwriteConflicts: options.overwriteConflicts
  });
  printResult(result);
  if (result.summary.conflicts > 0 && !options.overwriteConflicts) process.exitCode = 1;
  if (result.summary.failed > 0) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exit(1);
  });
}

module.exports = {
  importLegacyUploads,
  parseArgs,
  resolveSourcePath
};
