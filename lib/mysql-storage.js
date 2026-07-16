const DEFAULT_TABLE_PREFIX = "easyfix";
let mysql = null;
let activeConfig = null;

function mysqlClient() {
  if (!mysql) mysql = require("mysql2/promise");
  return mysql;
}

function isMysqlEnabled(env = process.env) {
  return Boolean(env.DATABASE_URL || env.MYSQL_URL || env.MYSQL_HOST || env.DB_HOST);
}

function isMysqlConfigured(config) {
  return Boolean(config?.mysql?.configured);
}

function tableName(base) {
  const prefix = String(activeConfig?.mysql?.tablePrefix || process.env.MYSQL_TABLE_PREFIX || DEFAULT_TABLE_PREFIX)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "") || DEFAULT_TABLE_PREFIX;
  return `\`${prefix}_${base}\``;
}

function createPool(config) {
  activeConfig = config || activeConfig;
  const mysqlConfig = activeConfig?.mysql || {};
  const sslOptions = mysqlConfig.ssl
    ? {
        ca: mysqlConfig.sslCa || undefined,
        rejectUnauthorized: !mysqlConfig.sslAllowInsecure
      }
    : undefined;
  const connectionUri = mysqlConfig.url;
  if (connectionUri) {
    const parsed = new URL(connectionUri);
    const database = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
    if (!database) {
      throw new Error("DATABASE_URL must include a database name.");
    }
    return mysqlClient().createPool({
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username || ""),
      password: decodeURIComponent(parsed.password || ""),
      database,
      waitForConnections: true,
      connectionLimit: mysqlConfig.connectionLimit || 10,
      charset: "utf8mb4",
      ssl: sslOptions
    });
  }

  const database = mysqlConfig.database;
  if (!database) {
    throw new Error("MYSQL_DATABASE is required when DATABASE_URL is not used.");
  }

  return mysqlClient().createPool({
    host: mysqlConfig.host || "localhost",
    port: mysqlConfig.port || 3306,
    user: mysqlConfig.user || "",
    password: mysqlConfig.password || "",
    database,
    waitForConnections: true,
    connectionLimit: mysqlConfig.connectionLimit || 10,
    charset: "utf8mb4",
    ssl: sslOptions
  });
}

function parseJsonValue(value, fallback) {
  if (value === null || typeof value === "undefined") return fallback;
  if (Buffer.isBuffer(value)) value = value.toString("utf8");
  if (typeof value === "object") return value;
  try {
    return JSON.parse(String(value));
  } catch {
    return fallback;
  }
}

function toDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function timestampMs(value) {
  const date = toDate(value);
  return date ? date.getTime() : 0;
}

function numericOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : null;
}

function productRow(product, sortOrder = 0) {
  return [
    String(product.id),
    sortOrder,
    String(product.type || ""),
    String(product.brand || ""),
    String(product.category || ""),
    String(product.name || "").slice(0, 255),
    numericOrNull(product.price) || 0,
    numericOrNull(product.oldPrice),
    String(product.availability || "available"),
    toDate(product.createdAt),
    toDate(product.updatedAt),
    JSON.stringify(product)
  ];
}

function productUpdateValues(product) {
  return [
    String(product.type || ""),
    String(product.brand || ""),
    String(product.category || ""),
    String(product.name || "").slice(0, 255),
    numericOrNull(product.price) || 0,
    numericOrNull(product.oldPrice),
    String(product.availability || "available"),
    toDate(product.createdAt),
    toDate(product.updatedAt),
    JSON.stringify(product),
    String(product.id)
  ];
}

function legacyImportOrderValue(product, fallbackIndex) {
  const order = Number(product?.sortOrder ?? product?.sort_order ?? product?.displayOrder);
  return Number.isFinite(order) && order > 0 ? order : fallbackIndex + 1;
}

async function ensureMigrationTable(connection) {
  await connection.query(`CREATE TABLE IF NOT EXISTS ${tableName("schema_migrations")} (
    version INT NOT NULL PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
}

const MIGRATIONS = [
  {
    version: 1,
    name: "create_products_and_settings",
    up: async (connection) => {
      await connection.query(`CREATE TABLE IF NOT EXISTS ${tableName("products")} (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        sort_order INT NOT NULL DEFAULT 0,
        type VARCHAR(30) NOT NULL,
        brand VARCHAR(80) NOT NULL DEFAULT '',
        category VARCHAR(80) NOT NULL DEFAULT '',
        name VARCHAR(255) NOT NULL,
        price INT UNSIGNED NOT NULL DEFAULT 0,
        old_price INT UNSIGNED NULL,
        availability VARCHAR(30) NOT NULL DEFAULT 'available',
        created_at DATETIME(3) NULL,
        updated_at DATETIME(3) NULL,
        data JSON NOT NULL,
        INDEX idx_products_sort (sort_order),
        INDEX idx_products_type (type),
        INDEX idx_products_brand (brand),
        INDEX idx_products_category (category),
        INDEX idx_products_availability (availability)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);

      await connection.query(`CREATE TABLE IF NOT EXISTS ${tableName("settings")} (
        id VARCHAR(64) NOT NULL PRIMARY KEY,
        data JSON NOT NULL,
        updated_at DATETIME(3) NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    }
  },
  {
    version: 2,
    name: "create_admin_sessions",
    up: async (connection) => {
      await connection.query(`CREATE TABLE IF NOT EXISTS ${tableName("admin_sessions")} (
        token_hash CHAR(64) NOT NULL PRIMARY KEY,
        admin_id VARCHAR(128) NOT NULL,
        expires_at DATETIME(3) NOT NULL,
        revoked_at DATETIME(3) NULL,
        created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        last_used_at DATETIME(3) NULL,
        INDEX idx_admin_sessions_admin (admin_id),
        INDEX idx_admin_sessions_expires (expires_at),
        INDEX idx_admin_sessions_revoked (revoked_at)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    }
  },
  {
    version: 3,
    name: "create_login_attempts",
    up: async (connection) => {
      await connection.query(`CREATE TABLE IF NOT EXISTS ${tableName("login_attempts")} (
        attempt_key CHAR(64) NOT NULL PRIMARY KEY,
        username_hash CHAR(64) NOT NULL,
        ip_hash CHAR(64) NOT NULL,
        attempts INT UNSIGNED NOT NULL DEFAULT 0,
        reset_at DATETIME(3) NOT NULL,
        updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        INDEX idx_login_attempts_reset (reset_at),
        INDEX idx_login_attempts_user_ip (username_hash, ip_hash)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    }
  }
];

async function runMigrations(pool, config = null) {
  if (config) activeConfig = config;
  const connection = await pool.getConnection();
  const applied = [];
  try {
    await ensureMigrationTable(connection);
    const [rows] = await connection.query(`SELECT version FROM ${tableName("schema_migrations")}`);
    const appliedVersions = new Set(rows.map((row) => Number(row.version)));
    for (const migration of MIGRATIONS) {
      if (appliedVersions.has(migration.version)) continue;
      await connection.beginTransaction();
      try {
        await migration.up(connection);
        await connection.query(
          `INSERT INTO ${tableName("schema_migrations")} (version, name, applied_at) VALUES (?, ?, ?)`,
          [migration.version, migration.name, new Date()]
        );
        await connection.commit();
        applied.push(migration);
      } catch (error) {
        await connection.rollback();
        throw error;
      }
    }
  } finally {
    connection.release();
  }
  return applied;
}

async function initMysqlStorage(config) {
  const pool = createPool(config);
  await pool.query("SELECT 1");
  await runMigrations(pool, config);
  return pool;
}

async function ping(pool) {
  await pool.query("SELECT 1");
}

async function loadProducts(pool) {
  const [rows] = await pool.query(`SELECT data FROM ${tableName("products")} ORDER BY sort_order ASC, id ASC`);
  return rows.map((row) => parseJsonValue(row.data, null)).filter(Boolean);
}

async function saveProducts(pool, products) {
  const result = await importProducts(pool, products, { dryRun: false, updateExisting: true, forceOlder: true });
  if (result.failed > 0) {
    throw new Error("product_import_failed");
  }
  return result;
}

async function importProductsOnConnection(connection, products, { updateExisting = false, forceOlder = false } = {}) {
  const summary = { inserted: 0, updated: 0, skippedExisting: 0, skippedNewer: 0, failed: 0 };
  if (!Array.isArray(products)) throw new Error("products_json_must_be_array");

  const [[orderRow]] = await connection.query(`SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM ${tableName("products")}`);
  let nextOrder = Number(orderRow.maxOrder) || 0;
  const orderedProducts = [...products]
    .map((product, index) => ({ product, index }))
    .sort((a, b) => legacyImportOrderValue(a.product, a.index) - legacyImportOrderValue(b.product, b.index) || a.index - b.index)
    .map((item) => item.product);
  for (const product of orderedProducts) {
    if (!product || !product.id) {
      throw new Error("product_id_required");
    }
    const id = String(product.id);
    const [rows] = await connection.query(
      `SELECT sort_order, data, updated_at FROM ${tableName("products")} WHERE id = ? LIMIT 1`,
      [id]
    );
    const existing = rows[0] || null;
    if (existing && !updateExisting) {
      summary.skippedExisting += 1;
      continue;
    }
    if (existing && updateExisting && !forceOlder) {
      const existingProduct = parseJsonValue(existing.data, null) || {};
      const sourceUpdated = timestampMs(product.updatedAt);
      const dbUpdated = Math.max(timestampMs(existing.updated_at), timestampMs(existingProduct.updatedAt));
      if (sourceUpdated && dbUpdated && dbUpdated > sourceUpdated) {
        summary.skippedNewer += 1;
        continue;
      }
    }
    if (existing) {
      await connection.query(
        `UPDATE ${tableName("products")}
        SET type = ?, brand = ?, category = ?, name = ?, price = ?,
          old_price = ?, availability = ?, created_at = ?, updated_at = ?, data = ?
        WHERE id = ?`,
        productUpdateValues(product)
      );
    } else {
      nextOrder += 1;
      await connection.query(
        `INSERT INTO ${tableName("products")}
        (id, sort_order, type, brand, category, name, price, old_price, availability, created_at, updated_at, data)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        productRow(product, nextOrder)
      );
    }
    summary[existing ? "updated" : "inserted"] += 1;
  }
  return summary;
}

async function importProducts(pool, products, { dryRun = false, updateExisting = false, forceOlder = false } = {}) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const summary = await importProductsOnConnection(connection, products, { updateExisting, forceOlder });
    if (dryRun) await connection.rollback();
    else await connection.commit();
    return summary;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function addProduct(pool, product) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [[orderRow]] = await connection.query(`SELECT COALESCE(MIN(sort_order), 0) - 1 AS nextOrder FROM ${tableName("products")}`);
    await connection.query(
      `INSERT INTO ${tableName("products")}
      (id, sort_order, type, brand, category, name, price, old_price, availability, created_at, updated_at, data)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      productRow(product, Number(orderRow.nextOrder) || 0)
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function updateProduct(pool, product) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query(
      `UPDATE ${tableName("products")}
      SET type = ?, brand = ?, category = ?, name = ?, price = ?, old_price = ?,
        availability = ?, created_at = ?, updated_at = ?, data = ?
      WHERE id = ?`,
      productUpdateValues(product)
    );
    await connection.commit();
    return result.affectedRows > 0;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteProduct(pool, id) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query(`DELETE FROM ${tableName("products")} WHERE id = ?`, [String(id)]);
    await connection.commit();
    return result.affectedRows > 0;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function updateProductOrder(pool, orderedIds) {
  const rawIds = (Array.isArray(orderedIds) ? orderedIds : []).map((id) => String(id || "").trim()).filter(Boolean);
  const ids = [...new Set(rawIds)];
  if (rawIds.length !== ids.length) {
    const error = new Error("duplicate_product_ids");
    error.statusCode = 400;
    throw error;
  }
  if (!ids.length) {
    const error = new Error("missing_product_ids");
    error.statusCode = 400;
    throw error;
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query(`SELECT id FROM ${tableName("products")} ORDER BY sort_order ASC, id ASC`);
    const existingIds = rows.map((row) => String(row.id));
    const existing = new Set(existingIds);
    if (ids.some((id) => !existing.has(id))) {
      const error = new Error("product_not_found");
      error.statusCode = 404;
      throw error;
    }

    const requested = new Set(ids);
    const nextOrder = [...existingIds];
    const targetPositions = nextOrder
      .map((id, index) => (requested.has(id) ? index : -1))
      .filter((index) => index >= 0);
    ids.forEach((id, index) => {
      nextOrder[targetPositions[index]] = id;
    });

    for (const [index, id] of nextOrder.entries()) {
      await connection.query(
        `UPDATE ${tableName("products")} SET sort_order = ? WHERE id = ?`,
        [index + 1, id]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  return loadProducts(pool);
}

async function loadSettings(pool) {
  const [rows] = await pool.query(`SELECT data FROM ${tableName("settings")} WHERE id = 'main' LIMIT 1`);
  return rows.length ? parseJsonValue(rows[0].data, null) : null;
}

async function saveSettings(pool, settings) {
  await pool.query(
    `INSERT INTO ${tableName("settings")} (id, data, updated_at)
    VALUES ('main', ?, ?)
    ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
    [JSON.stringify(settings), toDate(settings.updatedAt) || new Date()]
  );
}

async function importSettingsOnConnection(connection, settings, { updateExisting = false, forceOlder = false } = {}) {
  const summary = { inserted: 0, updated: 0, skippedExisting: 0, skippedNewer: 0, failed: 0 };
  if (!settings || typeof settings !== "object" || Array.isArray(settings) || !Object.keys(settings).length) {
    throw new Error("settings_json_must_be_non_empty_object");
  }
  const [rows] = await connection.query(`SELECT data, updated_at FROM ${tableName("settings")} WHERE id = 'main' LIMIT 1`);
  const current = rows.length ? parseJsonValue(rows[0].data, null) : null;
  if (current && !updateExisting) {
    summary.skippedExisting = 1;
    return summary;
  }
  if (current && updateExisting && !forceOlder) {
    const sourceUpdated = timestampMs(settings.updatedAt);
    const dbUpdated = Math.max(timestampMs(rows[0].updated_at), timestampMs(current.updatedAt));
    if (sourceUpdated && dbUpdated && dbUpdated > sourceUpdated) {
      summary.skippedNewer = 1;
      return summary;
    }
  }
  await connection.query(
    `INSERT INTO ${tableName("settings")} (id, data, updated_at)
    VALUES ('main', ?, ?)
    ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
    [JSON.stringify(settings), toDate(settings.updatedAt) || new Date()]
  );
  summary[current ? "updated" : "inserted"] = 1;
  return summary;
}

async function importSettings(pool, settings, { dryRun = false, updateExisting = false, forceOlder = false } = {}) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const summary = await importSettingsOnConnection(connection, settings, { updateExisting, forceOlder });
    if (dryRun) await connection.rollback();
    else await connection.commit();
    return summary;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function importLegacyJson(pool, { products = null, settings = null } = {}, { dryRun = false, updateExisting = false, forceOlder = false } = {}) {
  const summary = {
    products: { inserted: 0, updated: 0, skippedExisting: 0, skippedNewer: 0, failed: 0 },
    settings: { inserted: 0, updated: 0, skippedExisting: 0, skippedNewer: 0, failed: 0 }
  };
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (products !== null) {
      summary.products = await importProductsOnConnection(connection, products, { updateExisting, forceOlder });
    }
    if (settings !== null) {
      summary.settings = await importSettingsOnConnection(connection, settings, { updateExisting, forceOlder });
    }
    if (dryRun) await connection.rollback();
    else await connection.commit();
    return summary;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function createAdminSession(pool, session) {
  await pool.query(
    `INSERT INTO ${tableName("admin_sessions")}
    (token_hash, admin_id, expires_at, created_at, last_used_at)
    VALUES (?, ?, ?, ?, ?)`,
    [session.tokenHash, session.adminId, toDate(session.expiresAt), new Date(), new Date()]
  );
}

async function getAdminSession(pool, tokenHash) {
  const [rows] = await pool.query(
    `SELECT token_hash, admin_id, expires_at
    FROM ${tableName("admin_sessions")}
    WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?
    LIMIT 1`,
    [String(tokenHash), new Date()]
  );
  if (!rows.length) return null;
  await pool.query(`UPDATE ${tableName("admin_sessions")} SET last_used_at = ? WHERE token_hash = ?`, [new Date(), String(tokenHash)]);
  const row = rows[0];
  return {
    tokenHash: row.token_hash,
    adminId: row.admin_id,
    expiresAt: toDate(row.expires_at)?.getTime() || 0
  };
}

async function revokeAdminSession(pool, tokenHash) {
  await pool.query(
    `UPDATE ${tableName("admin_sessions")} SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL`,
    [new Date(), String(tokenHash)]
  );
}

async function cleanupAdminSessions(pool) {
  await pool.query(`DELETE FROM ${tableName("admin_sessions")} WHERE expires_at <= ? OR revoked_at <= ?`, [new Date(), new Date(Date.now() - 24 * 60 * 60 * 1000)]);
}

async function getLoginAttempt(pool, attemptKey) {
  const [rows] = await pool.query(
    `SELECT attempts, reset_at FROM ${tableName("login_attempts")} WHERE attempt_key = ? LIMIT 1`,
    [String(attemptKey)]
  );
  if (!rows.length) return { attempts: 0, resetAt: Date.now() };
  const resetAt = toDate(rows[0].reset_at)?.getTime() || 0;
  if (resetAt <= Date.now()) return { attempts: 0, resetAt: Date.now() };
  return { attempts: Number(rows[0].attempts) || 0, resetAt };
}

async function recordLoginFailure(pool, attempt) {
  await pool.query(
    `INSERT INTO ${tableName("login_attempts")}
    (attempt_key, username_hash, ip_hash, attempts, reset_at, updated_at)
    VALUES (?, ?, ?, 1, ?, ?)
    ON DUPLICATE KEY UPDATE
      attempts = IF(reset_at <= VALUES(updated_at), 1, attempts + 1),
      reset_at = IF(reset_at <= VALUES(updated_at), VALUES(reset_at), reset_at),
      updated_at = VALUES(updated_at)`,
    [attempt.attemptKey, attempt.usernameHash, attempt.ipHash, toDate(attempt.resetAt), new Date()]
  );
}

async function clearLoginAttempt(pool, attemptKey) {
  await pool.query(`DELETE FROM ${tableName("login_attempts")} WHERE attempt_key = ?`, [String(attemptKey)]);
}

async function cleanupLoginAttempts(pool) {
  await pool.query(`DELETE FROM ${tableName("login_attempts")} WHERE reset_at <= ?`, [new Date()]);
}

module.exports = {
  isMysqlEnabled,
  isMysqlConfigured,
  createPool,
  initMysqlStorage,
  runMigrations,
  ping,
  loadProducts,
  saveProducts,
  importProducts,
  addProduct,
  updateProduct,
  deleteProduct,
  updateProductOrder,
  loadSettings,
  saveSettings,
  importSettings,
  importLegacyJson,
  createAdminSession,
  getAdminSession,
  revokeAdminSession,
  cleanupAdminSessions,
  getLoginAttempt,
  recordLoginFailure,
  clearLoginAttempt,
  cleanupLoginAttempts
};
