const fs = require("fs");
const path = require("path");
require("./load-env");

const ROOT_DIR = path.resolve(__dirname, "..");

function envValue(name, fallback = "") {
  const value = process.env[name];
  return typeof value === "undefined" || value === "" ? fallback : value;
}

function parseInteger(name, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = envValue(name, String(fallback));
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function parseBoolean(name, fallback = false) {
  const raw = String(envValue(name, String(fallback))).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(raw)) return true;
  if (["false", "0", "no", "off"].includes(raw)) return false;
  throw new Error(`${name} must be true or false.`);
}

function parseCsv(name) {
  return String(envValue(name, ""))
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function resolvePath(name, fallback) {
  const raw = envValue(name, fallback);
  if (!raw) return "";
  return path.resolve(ROOT_DIR, raw);
}

function validateUrl(name, value) {
  if (!value) return "";
  try {
    const parsed = new URL(value);
    if (!["mysql:", "mysql2:"].includes(parsed.protocol)) {
      throw new Error(`${name} must use mysql:// or mysql2://.`);
    }
    if (!parsed.pathname || parsed.pathname === "/") {
      throw new Error(`${name} must include a database name.`);
    }
    return value;
  } catch (error) {
    if (error.message.startsWith(`${name} must`)) throw error;
    throw new Error(`${name} must be a valid MySQL connection URL.`);
  }
}

const PLACEHOLDER_SECRET_VALUES = new Set([
  "change_me",
  "replace_me",
  "your_secret_here",
  "replace_with_at_least_32_random_characters",
  "example",
  "password",
  "admin123",
  "pbkdf2-sha256$iterations$salt$hash"
]);

function isObviouslyRepeatedSecret(value) {
  const text = String(value || "").trim();
  if (text.length < 12) return false;
  if (/^(.)\1+$/.test(text)) return true;
  for (let size = 2; size <= 4; size += 1) {
    if (text.length % size === 0) {
      const chunk = text.slice(0, size);
      if (chunk.repeat(text.length / size) === text) return true;
    }
  }
  return false;
}

function isPlaceholderSecret(value) {
  const text = String(value || "").trim();
  const lower = text.toLowerCase();
  if (!text) return false;
  if (PLACEHOLDER_SECRET_VALUES.has(lower)) return true;
  if (/^(<|{).*(>|})$/.test(text) && /secret|password|hash|token|example|replace/i.test(text)) return true;
  if (/^(your|replace|change)[_-]/i.test(text)) return true;
  return isObviouslyRepeatedSecret(text);
}

function productionSecretError(name) {
  return new Error(`${name} contains a placeholder or weak example value. Replace it with a real production secret.`);
}

function rejectProductionPlaceholder(name, value) {
  if (isPlaceholderSecret(value)) throw productionSecretError(name);
}

function databaseUrlPassword(value) {
  if (!value) return "";
  try {
    const parsed = new URL(value);
    return decodeURIComponent(parsed.password || "");
  } catch {
    return "";
  }
}

function loadSslCa(filePath) {
  if (!filePath) return "";
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    throw new Error("MYSQL_SSL_CA_PATH could not be read.");
  }
}

function createConfig() {
  const nodeEnv = envValue("NODE_ENV", "development");
  const isProduction = nodeEnv === "production";
  const port = parseInteger("PORT", 5055, { min: 1, max: 65535 });
  const host = envValue("HOST", "0.0.0.0");
  const databaseUrl = validateUrl("DATABASE_URL", envValue("DATABASE_URL", envValue("MYSQL_URL", "")));
  const mysqlHost = envValue("MYSQL_HOST", envValue("DB_HOST", ""));
  const mysqlDatabase = envValue("MYSQL_DATABASE", envValue("DB_DATABASE", envValue("MYSQL_DB", envValue("DB_NAME", ""))));
  const mysqlUser = envValue("MYSQL_USER", envValue("DB_USER", ""));
  const mysqlPassword = envValue("MYSQL_PASSWORD", envValue("DB_PASSWORD", ""));
  const mysqlConfigured = Boolean(databaseUrl || mysqlHost || mysqlDatabase || mysqlUser || mysqlPassword);
  const uploadDir = resolvePath("UPLOAD_DIR", isProduction ? "" : path.join(ROOT_DIR, "data", "uploads"));
  const dataDir = resolvePath("DATA_DIR", isProduction ? "" : path.join(ROOT_DIR, "data"));
  const maxUploadSizeMb = parseInteger("MAX_UPLOAD_SIZE_MB", 5, { min: 1, max: 50 });
  const sessionTtlMinutes = parseInteger(
    "SESSION_TTL_MINUTES",
    envValue("SESSION_TTL_HOURS") ? Number(envValue("SESSION_TTL_HOURS")) * 60 : 60,
    { min: 5, max: 10080 }
  );
  const adminUsername = envValue("ADMIN_USERNAME", "");
  const adminPasswordHash = envValue("ADMIN_PASSWORD_HASH", "");
  const legacyAdminPassword = envValue("ADMIN_PASSWORD", "");
  const sessionSecret = envValue("SESSION_SECRET", "");
  const mysqlSsl = parseBoolean("MYSQL_SSL", false);
  const mysqlSslAllowInsecure = parseBoolean("MYSQL_SSL_ALLOW_INSECURE", false);
  const mysqlSslCaPath = resolvePath("MYSQL_SSL_CA_PATH", "");
  const maxImageWidth = parseInteger("MAX_IMAGE_WIDTH", 8000, { min: 1, max: 50000 });
  const maxImageHeight = parseInteger("MAX_IMAGE_HEIGHT", 8000, { min: 1, max: 50000 });
  const maxImagePixels = parseInteger("MAX_IMAGE_PIXELS", 40000000, { min: 1, max: 500000000 });
  const securityCleanupIntervalHours = parseInteger("SECURITY_CLEANUP_INTERVAL_HOURS", 12, { min: 1, max: 168 });

  if (isProduction) {
    if (!mysqlConfigured) {
      throw new Error("Production requires MySQL. Set DATABASE_URL or MYSQL_HOST/MYSQL_USER/MYSQL_PASSWORD/MYSQL_DATABASE.");
    }
    if (!uploadDir) {
      throw new Error("UPLOAD_DIR is required in production.");
    }
    if (!adminUsername) {
      throw new Error("ADMIN_USERNAME is required in production.");
    }
    if (!adminPasswordHash) {
      throw new Error("ADMIN_PASSWORD_HASH is required in production. Generate it with npm run admin:hash-password.");
    }
    rejectProductionPlaceholder("ADMIN_PASSWORD_HASH", adminPasswordHash);
    if (legacyAdminPassword) {
      throw new Error("ADMIN_PASSWORD is not accepted in production. Use ADMIN_PASSWORD_HASH.");
    }
    if (!sessionSecret || sessionSecret.length < 32) {
      throw new Error("SESSION_SECRET must be at least 32 characters in production.");
    }
    rejectProductionPlaceholder("SESSION_SECRET", sessionSecret);
    rejectProductionPlaceholder("MYSQL_PASSWORD", databaseUrl ? databaseUrlPassword(databaseUrl) : mysqlPassword);
  } else if (isPlaceholderSecret(sessionSecret) || isPlaceholderSecret(adminPasswordHash) || isPlaceholderSecret(mysqlPassword)) {
    console.warn("Warning: placeholder security values are configured. Replace them before production.");
  }

  if (databaseUrl && (mysqlHost || mysqlDatabase || mysqlUser || mysqlPassword)) {
    process.env.EASY_FIX_DB_PRECEDENCE = "DATABASE_URL";
  }

  return Object.freeze({
    nodeEnv,
    isProduction,
    rootDir: ROOT_DIR,
    publicDir: path.join(ROOT_DIR, "public"),
    host,
    port,
    trustProxy: parseBoolean("TRUST_PROXY", false),
    allowedOrigins: parseCsv("ALLOWED_ORIGINS"),
    logLevel: envValue("LOG_LEVEL", "info"),
    dataDir,
    productsFile: envValue("PRODUCTS_FILE", dataDir ? path.join(dataDir, "products.json") : ""),
    settingsFile: envValue("SETTINGS_FILE", dataDir ? path.join(dataDir, "settings.json") : ""),
    uploadDir,
    maxUploadBytes: maxUploadSizeMb * 1024 * 1024,
    bodyLimitBytes: Math.ceil(maxUploadSizeMb * 1024 * 1024 * 1.6) + 1024 * 1024,
    maxImageWidth,
    maxImageHeight,
    maxImagePixels,
    securityCleanupIntervalMs: securityCleanupIntervalHours * 60 * 60 * 1000,
    allowLegacyJsonStorage: !isProduction && parseBoolean("ALLOW_LEGACY_JSON_STORAGE", false),
    adminUsername,
    adminPasswordHash,
    legacyAdminPassword,
    sessionSecret,
    sessionTtlMs: sessionTtlMinutes * 60 * 1000,
    sessionCookieMaxAge: sessionTtlMinutes * 60,
    mysql: {
      configured: mysqlConfigured,
      url: databaseUrl,
      urlPrecedence: "DATABASE_URL takes precedence over MYSQL_* when both are supplied.",
      host: mysqlHost || "localhost",
      port: parseInteger("MYSQL_PORT", Number(envValue("DB_PORT", 3306)), { min: 1, max: 65535 }),
      database: mysqlDatabase,
      user: mysqlUser,
      password: mysqlPassword,
      connectionLimit: parseInteger("MYSQL_CONNECTION_LIMIT", 10, { min: 1, max: 100 }),
      ssl: mysqlSsl,
      sslAllowInsecure: mysqlSslAllowInsecure,
      sslCaPath: mysqlSslCaPath,
      sslCa: mysqlSsl ? loadSslCa(mysqlSslCaPath) : "",
      tablePrefix: envValue("MYSQL_TABLE_PREFIX", "easyfix")
    }
  });
}

module.exports = createConfig();
