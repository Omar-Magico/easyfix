const fs = require("fs/promises");
const fsSync = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const REQUIRED_TABLES = ["schema_migrations", "products", "settings", "admin_sessions", "login_attempts"];
const REQUIRED_MIGRATIONS = [1, 2, 3];

function sanitizePrefix(value) {
  return String(value || "easyfix").toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "easyfix";
}

function tableName(config, base) {
  return `${sanitizePrefix(config.mysql.tablePrefix)}_${base}`;
}

function quotedTable(config, base) {
  return `\`${tableName(config, base)}\``;
}

function addError(errors, message) {
  errors.push(message);
}

function addWarning(warnings, message) {
  warnings.push(message);
}

function isSafePublicImagePath(value) {
  if (!value) return true;
  if (typeof value !== "string") return false;
  if (/^https?:\/\//i.test(value)) return true;
  if (!value.startsWith("/uploads/") && !value.startsWith("/assets/")) return false;
  return !value.includes("\\") && !value.includes("\0") && !value.split("/").includes("..");
}

function loadConfig(errors) {
  try {
    return require("../lib/config");
  } catch (error) {
    addError(errors, `Production configuration is invalid: ${error.message || error}`);
    return null;
  }
}

function verifyNodeVersion(errors) {
  const major = Number(process.versions.node.split(".")[0]);
  if (major !== 20 && major !== 22) {
    addError(errors, `Unsupported Node.js ${process.versions.node}. Use Node.js 20.x or 22.x.`);
  }
}

function verifyPlaceholderRejection(errors) {
  const env = {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: "",
    MYSQL_URL: "",
    MYSQL_HOST: "localhost",
    MYSQL_PORT: "3306",
    MYSQL_DATABASE: "easy_fix_placeholder_check",
    MYSQL_USER: "easy_fix_user",
    MYSQL_PASSWORD: "change_me",
    DB_HOST: "",
    DB_DATABASE: "",
    DB_USER: "",
    DB_PASSWORD: "",
    UPLOAD_DIR: path.join(ROOT_DIR, ".placeholder-upload-dir"),
    ADMIN_USERNAME: "Easy_Admin_Fix",
    ADMIN_PASSWORD_HASH: "pbkdf2-sha256$iterations$salt$hash",
    ADMIN_PASSWORD: "",
    SESSION_SECRET: "replace_with_at_least_32_random_characters",
    EASY_FIX_DOTENV_LOADED: "1"
  };
  const result = spawnSync(process.execPath, ["-e", "require('./lib/config')"], {
    cwd: ROOT_DIR,
    env,
    encoding: "utf8",
    stdio: "pipe"
  });
  const output = `${result.stderr || ""}${result.stdout || ""}`;
  if (result.status === 0 || !/placeholder|weak example/i.test(output)) {
    addError(errors, "Production placeholder-secret rejection check failed.");
  }
}

async function verifyUploadDir(config, errors) {
  if (!config.uploadDir) {
    addError(errors, "UPLOAD_DIR is missing.");
    return;
  }
  let stat;
  try {
    stat = await fs.stat(config.uploadDir);
  } catch {
    addError(errors, "UPLOAD_DIR is missing or cannot be read.");
    return;
  }
  if (!stat.isDirectory()) {
    addError(errors, "UPLOAD_DIR is not a directory.");
    return;
  }
  try {
    await fs.access(config.uploadDir, fsSync.constants.R_OK | fsSync.constants.W_OK);
  } catch {
    addError(errors, "UPLOAD_DIR is not readable and writable.");
    return;
  }
  const tempName = `.deploy-verify-${process.pid}-${crypto.randomBytes(8).toString("hex")}.tmp`;
  const tempPath = path.join(config.uploadDir, tempName);
  const relative = path.relative(path.resolve(config.uploadDir), path.resolve(tempPath));
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    addError(errors, "UPLOAD_DIR temporary-file path failed safety validation.");
    return;
  }
  try {
    await fs.writeFile(tempPath, "easy-fix-deploy-verify\n", { mode: 0o600 });
    await fs.unlink(tempPath);
  } catch {
    addError(errors, "UPLOAD_DIR temporary write/delete check failed.");
  }
}

async function tableExists(pool, name) {
  const [rows] = await pool.query("SHOW TABLES LIKE ?", [name]);
  return rows.length > 0;
}

async function verifyDatabase(config, mysqlStorage, errors, warnings) {
  if (!mysqlStorage.isMysqlConfigured(config)) {
    addError(errors, "MySQL is not configured.");
    return;
  }

  const pool = mysqlStorage.createPool(config);
  try {
    await pool.query("SELECT 1");

    for (const base of REQUIRED_TABLES) {
      const exists = await tableExists(pool, tableName(config, base));
      if (!exists) addError(errors, `Required MySQL table is missing: ${tableName(config, base)}`);
    }
    if (errors.some((error) => /Required MySQL table is missing/.test(error))) return;

    const [migrationRows] = await pool.query(`SELECT version FROM ${quotedTable(config, "schema_migrations")}`);
    const applied = new Set(migrationRows.map((row) => Number(row.version)));
    for (const version of REQUIRED_MIGRATIONS) {
      if (!applied.has(version)) addError(errors, `Required migration is not applied: ${version}`);
    }

    const [productRows] = await pool.query(`SELECT id, sort_order, data FROM ${quotedTable(config, "products")} ORDER BY sort_order ASC, id ASC`);
    const ids = productRows.map((row) => String(row.id));
    if (new Set(ids).size !== ids.length) addError(errors, "Product IDs are not unique.");

    const [duplicateOrderRows] = await pool.query(
      `SELECT sort_order, COUNT(*) AS count FROM ${quotedTable(config, "products")} GROUP BY sort_order HAVING COUNT(*) > 1 LIMIT 10`
    );
    if (duplicateOrderRows.length) addError(errors, "Duplicate product sort_order values exist.");

    for (const row of productRows) {
      const data = typeof row.data === "object" ? row.data : JSON.parse(String(row.data || "{}"));
      for (const key of ["image", "image2"]) {
        const value = data[key];
        if (!isSafePublicImagePath(value)) {
          addError(errors, `Product ${row.id} has an unsafe ${key} public path.`);
          continue;
        }
        if (typeof value === "string" && value.startsWith("/uploads/")) {
          const imageKey = decodeURIComponent(value.slice("/uploads/".length));
          const imagePath = path.resolve(config.uploadDir, imageKey);
          const relative = path.relative(path.resolve(config.uploadDir), imagePath);
          if (relative.startsWith("..") || path.isAbsolute(relative)) {
            addError(errors, `Product ${row.id} has an upload path outside UPLOAD_DIR.`);
            continue;
          }
          try {
            await fs.access(imagePath, fsSync.constants.R_OK);
          } catch {
            addWarning(warnings, `Product ${row.id} references a missing uploaded image (${key}).`);
          }
        }
      }
    }

    const [settingsRows] = await pool.query(`SELECT data FROM ${quotedTable(config, "settings")} WHERE id = 'main' LIMIT 1`);
    if (!settingsRows.length) {
      console.log("Settings state: missing");
    } else {
      const settings = typeof settingsRows[0].data === "object" ? settingsRows[0].data : JSON.parse(String(settingsRows[0].data || "{}"));
      const state = settings && Object.keys(settings).length ? "imported" : "present";
      console.log(`Settings state: ${state}`);
    }

    console.log(`Products readable: ${productRows.length}`);
  } finally {
    await pool.end();
  }
}

async function verifyHttp(warnings) {
  const baseUrl = process.env.DEPLOY_VERIFY_BASE_URL || "";
  if (!baseUrl) {
    addWarning(warnings, "HTTP /healthz and /readyz were not checked. Set DEPLOY_VERIFY_BASE_URL when the server is already running.");
    return;
  }
  for (const endpoint of ["/healthz", "/readyz"]) {
    try {
      const response = await fetch(new URL(endpoint, baseUrl));
      if (!response.ok) addWarning(warnings, `${endpoint} returned HTTP ${response.status}.`);
    } catch {
      addWarning(warnings, `${endpoint} could not be reached.`);
    }
  }
}

async function main() {
  const errors = [];
  const warnings = [];

  verifyNodeVersion(errors);
  verifyPlaceholderRejection(errors);
  const config = loadConfig(errors);
  if (config) {
    let mysqlStorage = null;
    try {
      mysqlStorage = require("../lib/mysql-storage");
    } catch (error) {
      addError(errors, `Unable to load MySQL storage module: ${error.message || error}`);
    }
    await verifyUploadDir(config, errors);
    if (mysqlStorage) await verifyDatabase(config, mysqlStorage, errors, warnings);
    await verifyHttp(warnings);
  }

  for (const warning of warnings) console.log(`WARNING: ${warning}`);
  for (const error of errors) console.error(`ERROR: ${error}`);

  if (errors.length) {
    console.log("NOT READY");
    process.exit(1);
  }
  if (warnings.length) {
    console.log("READY WITH WARNINGS");
    return;
  }
  console.log("READY");
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`ERROR: ${error.message || error}`);
    console.log("NOT READY");
    process.exit(1);
  });
}
