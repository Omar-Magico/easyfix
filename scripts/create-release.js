const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const uploadStorage = require("../lib/upload-storage");
const {
  normalizeProductUploadBrand,
  productUploadPublicPath
} = require("../lib/product-upload-path");

const ROOT = path.resolve(__dirname, "..");
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const RELEASE_DIR = path.join(ROOT, "release");
const STAGING_DIR = path.join(RELEASE_DIR, "staging", "easy-fix");

const EXCLUDED_DIRS = new Set([
  ".git",
  ".agents",
  ".local-data",
  ".qa",
  "node_modules",
  "coverage",
  "logs",
  "release",
  "test"
]);

const EXCLUDED_ROOT_FILES = new Set([
  ".env",
  "start-dev.bat",
  "start-server.bat",
  "start-local-isolated-node24.bat",
  "server-test.out.log",
  "server-test.err.log"
]);

const EXCLUDED_FILE_PATTERNS = [
  /\.log$/i,
  /^npm-debug\.log/i,
  /^yarn-debug\.log/i,
  /^yarn-error\.log/i,
  /^Thumbs\.db$/i,
  /^\.DS_Store$/i,
  /\.tmp$/i,
  /\.bak-/i,
  /\.zip$/i,
  /\.sql$/i,
  /\.sql\.gz$/i,
  /\.tar$/i,
  /\.tar\.gz$/i
];

const REQUIRED_RELEASE_FILES = [
  "package.json",
  "package-lock.json",
  "server.js",
  "lib/config.js",
  "lib/mysql-storage.js",
  "lib/upload-storage.js",
  "lib/product-upload-path.js",
  "scripts/import-json.js",
  "scripts/import-legacy-uploads.js",
  "scripts/reorganize-upload-folders.js",
  "scripts/deploy-verify.js",
  "scripts/migrate.js",
  ".env.example",
  "README.md",
  "CPANEL_DEPLOY.md",
  "VPS_DEPLOY.md",
  "RELEASE_DEPLOY.md",
  "BACKUP_RESTORE.md",
  "MYSQL_SETUP.md"
];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function runReleaseCheck() {
  let executable = NPM;
  let args = ["run", "release:check"];
  if (process.platform === "win32" && /\.cmd$/i.test(NPM)) {
    executable = process.env.ComSpec || "cmd.exe";
    args = ["/d", "/c", `${NPM} run release:check`];
  }
  const result = spawnSync(executable, args, {
    cwd: ROOT,
    stdio: "inherit"
  });
  if (result.status !== 0) process.exit(result.status || 1);
}

function shouldExclude(relativePath, entry) {
  const normalized = relativePath.split(path.sep).join("/");
  if (!normalized) return false;
  const first = normalized.split("/")[0];
  if (entry.isDirectory() && EXCLUDED_DIRS.has(entry.name)) return true;
  if (EXCLUDED_DIRS.has(first)) return true;
  if (first === "data" && (normalized === "data/uploads" || normalized.startsWith("data/uploads/"))) return true;
  if (EXCLUDED_ROOT_FILES.has(normalized)) return true;
  if (/^\.env(\.|$)/.test(normalized) && normalized !== ".env.example") return true;
  return EXCLUDED_FILE_PATTERNS.some((pattern) => pattern.test(entry.name));
}

function copyReleaseFiles(sourceDir, targetDir, baseDir = sourceDir) {
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    const sourcePath = path.join(sourceDir, entry.name);
    const relativePath = path.relative(baseDir, sourcePath);
    if (shouldExclude(relativePath, entry)) continue;
    const targetPath = path.join(targetDir, relativePath);
    if (entry.isDirectory()) {
      fs.mkdirSync(targetPath, { recursive: true });
      copyReleaseFiles(sourcePath, targetDir, baseDir);
      continue;
    }
    if (!entry.isFile()) continue;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.copyFileSync(sourcePath, targetPath);
  }
}

function copyLegacyUploads(targetDir) {
  const sourceDir = path.join(ROOT, "data", "uploads");
  const stagedProductsFile = path.join(targetDir, "data", "products.json");
  if (!fs.existsSync(sourceDir) || !fs.existsSync(stagedProductsFile)) return 0;

  const products = JSON.parse(fs.readFileSync(stagedProductsFile, "utf8") || "[]");
  const copied = new Set();
  for (const product of products) {
    const normalized = normalizeProductUploadBrand(product);
    for (const field of ["image", "image2"]) {
      const key = uploadStorage.keyFromPublicPath(product[field]);
      if (!key) continue;
      const nextPublicPath = productUploadPublicPath(normalized, product[field]);
      const nextKey = uploadStorage.keyFromPublicPath(nextPublicPath);
      if (!nextKey) continue;

      const sourcePath = uploadStorage.resolveUploadPath(sourceDir, key).filePath;
      if (!fs.existsSync(sourcePath)) continue;
      const targetPath = path.join(targetDir, "legacy-data", "uploads", nextKey);
      if (!copied.has(nextKey)) {
        fs.mkdirSync(path.dirname(targetPath), { recursive: true });
        fs.copyFileSync(sourcePath, targetPath);
        copied.add(nextKey);
      }

      product.brand = normalized.brand;
      product[field] = nextPublicPath;
      const metaField = field === "image" ? "imageMeta" : "image2Meta";
      if (product[metaField]?.path) product[metaField].path = nextPublicPath;
    }
  }
  fs.writeFileSync(stagedProductsFile, `${JSON.stringify(products, null, 2)}\n`, "utf8");
  return copied.size;
}

function collectFiles(dir, baseDir = dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) collectFiles(filePath, baseDir, files);
    else if (entry.isFile()) files.push(filePath);
  }
  return files.sort((a, b) => path.relative(baseDir, a).localeCompare(path.relative(baseDir, b)));
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { dosTime, dosDate };
}

function localHeader(nameBuffer, data, crc, time, date) {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x0800, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(time, 10);
  header.writeUInt16LE(date, 12);
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(nameBuffer.length, 26);
  header.writeUInt16LE(0, 28);
  return header;
}

function centralHeader(nameBuffer, data, crc, time, date, offset) {
  const header = Buffer.alloc(46);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(20, 6);
  header.writeUInt16LE(0x0800, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(time, 12);
  header.writeUInt16LE(date, 14);
  header.writeUInt32LE(crc, 16);
  header.writeUInt32LE(data.length, 20);
  header.writeUInt32LE(data.length, 24);
  header.writeUInt16LE(nameBuffer.length, 28);
  header.writeUInt16LE(0, 30);
  header.writeUInt16LE(0, 32);
  header.writeUInt16LE(0, 34);
  header.writeUInt16LE(0, 36);
  header.writeUInt32LE(0, 38);
  header.writeUInt32LE(offset, 42);
  return header;
}

function createZip(sourceDir, archivePath) {
  const files = collectFiles(sourceDir);
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const filePath of files) {
    const relativeName = path.relative(sourceDir, filePath).split(path.sep).join("/");
    const nameBuffer = Buffer.from(relativeName, "utf8");
    const data = fs.readFileSync(filePath);
    const crc = crc32(data);
    const stat = fs.statSync(filePath);
    const { dosTime, dosDate } = dosDateTime(stat.mtime);
    const local = localHeader(nameBuffer, data, crc, dosTime, dosDate);
    const central = centralHeader(nameBuffer, data, crc, dosTime, dosDate, offset);
    localParts.push(local, nameBuffer, data);
    centralParts.push(central, nameBuffer);
    offset += local.length + nameBuffer.length + data.length;
  }

  const centralOffset = offset;
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(centralOffset, 16);
  eocd.writeUInt16LE(0, 20);
  fs.writeFileSync(archivePath, Buffer.concat([...localParts, ...centralParts, eocd]));
  return files;
}

function timestamp() {
  const fixed = process.env.RELEASE_TIMESTAMP || "";
  if (/^\d{8}-\d{6}$/.test(fixed)) return fixed;
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function verifyStaging() {
  for (const file of REQUIRED_RELEASE_FILES) {
    if (!fs.existsSync(path.join(STAGING_DIR, file))) throw new Error(`Release staging missing required file: ${file}`);
  }
  const forbidden = [".env", ".git", ".agents", ".local-data", "node_modules", "coverage", "logs", "test", "data/uploads"];
  for (const item of forbidden) {
    if (fs.existsSync(path.join(STAGING_DIR, item))) throw new Error(`Release staging contains forbidden item: ${item}`);
  }
  const suspicious = collectFiles(STAGING_DIR).filter((filePath) => {
    const relative = path.relative(STAGING_DIR, filePath).split(path.sep).join("/");
    if (relative === ".env.example" || relative === "scripts/hash-password.js") return false;
    return /^\.env(\.|$)/.test(relative) || /passwords?|secret|credential/i.test(path.basename(relative));
  });
  if (suspicious.length) {
    throw new Error(`Release staging contains suspicious credential-like files: ${suspicious.map((file) => path.relative(STAGING_DIR, file)).join(", ")}`);
  }
}

function main() {
  runReleaseCheck();
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  fs.rmSync(path.join(RELEASE_DIR, "staging"), { recursive: true, force: true });
  fs.mkdirSync(STAGING_DIR, { recursive: true });
  copyReleaseFiles(ROOT, STAGING_DIR);
  const legacyUploadCount = copyLegacyUploads(STAGING_DIR);
  verifyStaging();

  const archiveName = `easy-fix-final-${timestamp()}.zip`;
  const archivePath = path.join(RELEASE_DIR, archiveName);
  if (fs.existsSync(archivePath)) throw new Error(`Release archive already exists: ${archiveName}`);
  const files = createZip(STAGING_DIR, archivePath);
  const sizeMb = fs.statSync(archivePath).size / (1024 * 1024);
  fs.rmSync(path.join(RELEASE_DIR, "staging"), { recursive: true, force: true });

  console.log("\nRelease archive created:");
  console.log(`- ${path.relative(ROOT, archivePath)}`);
  console.log(`- ${files.length} files`);
  console.log(`- ${sizeMb.toFixed(2)} MB`);
  console.log(`- legacy upload migration assets: ${legacyUploadCount} file(s)`);
  console.log("\nExcluded categories:");
  console.log("- node_modules, .git, .agents, .local-data, .env, local BAT launchers, logs, coverage, tests, release archives, SQL dumps, runtime data/uploads");
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message || error);
    process.exit(1);
  }
}
