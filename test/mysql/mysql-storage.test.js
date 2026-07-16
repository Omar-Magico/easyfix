const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const mysqlStorage = require("../../lib/mysql-storage");

const TABLES = [
  "login_attempts",
  "admin_sessions",
  "settings",
  "products",
  "schema_migrations"
];

function parseBoolean(value) {
  return ["1", "true", "yes", "on"].includes(String(value || "").toLowerCase());
}

function sanitizePrefix(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
}

function testMysqlConfig() {
  const url = process.env.TEST_DATABASE_URL || process.env.TEST_MYSQL_URL || "";
  const host = process.env.TEST_MYSQL_HOST || "";
  const database = process.env.TEST_MYSQL_DATABASE || "";
  const user = process.env.TEST_MYSQL_USER || "";
  const password = process.env.TEST_MYSQL_PASSWORD || "";
  if (!url && !host && !database && !user && !password) return null;

  const databaseName = url ? decodeURIComponent(new URL(url).pathname.replace(/^\//, "")) : database;
  if (!databaseName) throw new Error("TEST MySQL configuration must include a database name.");
  if (!/test|ci|spec|tmp/i.test(databaseName) && !parseBoolean(process.env.TEST_MYSQL_ALLOW_NON_TEST_DATABASE)) {
    throw new Error("Refusing to run MySQL integration tests because the database name does not look test-only.");
  }

  return {
    mysql: {
      configured: true,
      url,
      host: host || "localhost",
      port: Number(process.env.TEST_MYSQL_PORT || 3306),
      database: databaseName,
      user,
      password,
      connectionLimit: 3,
      ssl: parseBoolean(process.env.TEST_MYSQL_SSL),
      sslAllowInsecure: parseBoolean(process.env.TEST_MYSQL_SSL_ALLOW_INSECURE),
      sslCa: "",
      tablePrefix: sanitizePrefix(`test_easyfix_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`)
    }
  };
}

function table(prefix, name) {
  return `\`${prefix}_${name}\``;
}

async function cleanupTables(pool, prefix) {
  for (const name of TABLES) {
    await pool.query(`DROP TABLE IF EXISTS ${table(prefix, name)}`);
  }
}

function product(id, updatedAt = "2026-01-01T00:00:00.000Z") {
  return {
    id,
    type: "phone",
    brand: "samsung",
    category: "",
    name: `Phone ${id}`,
    price: 100,
    availability: "available",
    createdAt: updatedAt,
    updatedAt
  };
}

const mysqlConfig = testMysqlConfig();

test("MySQL storage integration", { skip: mysqlConfig ? false : "No dedicated TEST_DATABASE_URL or TEST_MYSQL_* configuration supplied." }, async (t) => {
  const pool = mysqlStorage.createPool(mysqlConfig);
  const prefix = mysqlConfig.mysql.tablePrefix;
  t.after(async () => {
    await cleanupTables(pool, prefix);
    await pool.end();
  });

  await cleanupTables(pool, prefix);

  await t.test("migrations run on an empty test database and are idempotent", async () => {
    const first = await mysqlStorage.runMigrations(pool, mysqlConfig);
    assert.ok(first.length >= 3);
    const second = await mysqlStorage.runMigrations(pool, mysqlConfig);
    assert.equal(second.length, 0);
  });

  await t.test("re-running migrations preserves existing products and settings", async () => {
    await mysqlStorage.importLegacyJson(pool, {
      products: [product("keep-product")],
      settings: { contactRows: [], updatedAt: "2026-01-01T00:00:00.000Z" }
    });
    await mysqlStorage.runMigrations(pool, mysqlConfig);
    assert.equal((await mysqlStorage.loadProducts(pool)).length, 1);
    assert.deepEqual((await mysqlStorage.loadSettings(pool)).contactRows, []);
  });

  await t.test("dry-run import performs no writes", async () => {
    await mysqlStorage.importLegacyJson(pool, {
      products: [product("dry-run-product")],
      settings: { socialLinks: [], updatedAt: "2026-01-02T00:00:00.000Z" }
    }, { dryRun: true });
    assert.equal((await mysqlStorage.loadProducts(pool)).some((item) => item.id === "dry-run-product"), false);
  });

  await t.test("empty database startup helpers do not create settings rows", async () => {
    await pool.query(`DELETE FROM ${table(prefix, "settings")} WHERE id = 'main'`);
    const [beforeRows] = await pool.query(`SELECT COUNT(*) AS count FROM ${table(prefix, "settings")}`);
    assert.equal(Number(beforeRows[0].count), 0);
    assert.equal(await mysqlStorage.loadSettings(pool), null);
    const [afterRows] = await pool.query(`SELECT COUNT(*) AS count FROM ${table(prefix, "settings")}`);
    assert.equal(Number(afterRows[0].count), 0);
    const imported = await mysqlStorage.importLegacyJson(pool, {
      products: null,
      settings: { contactRows: [{ id: "phone1", enabled: true, value: "0100" }], updatedAt: "2026-03-01T00:00:00.000Z" }
    });
    assert.equal(imported.settings.inserted, 1);
  });

  await t.test("repeated default import skips existing records and creates no duplicates", async () => {
    const source = {
      products: [product("default-safe")],
      settings: { contactRows: [{ id: "phone1", enabled: true }], updatedAt: "2026-01-03T00:00:00.000Z" }
    };
    const first = await mysqlStorage.importLegacyJson(pool, source);
    const second = await mysqlStorage.importLegacyJson(pool, source);
    assert.equal(first.products.inserted, 1);
    assert.equal(second.products.skippedExisting, 1);
    assert.equal(second.settings.skippedExisting, 1);
    assert.equal((await mysqlStorage.loadProducts(pool)).filter((item) => item.id === "default-safe").length, 1);
  });

  await t.test("update-existing updates older rows and protects newer rows", async () => {
    await mysqlStorage.importLegacyJson(pool, {
      products: [product("update-target", "2026-01-01T00:00:00.000Z")],
      settings: null
    });
    const newer = { ...product("update-target", "2026-02-01T00:00:00.000Z"), price: 222 };
    const updated = await mysqlStorage.importLegacyJson(pool, { products: [newer], settings: null }, { updateExisting: true });
    assert.equal(updated.products.updated, 1);
    assert.equal((await mysqlStorage.loadProducts(pool)).find((item) => item.id === "update-target").price, 222);

    const older = { ...product("update-target", "2026-01-15T00:00:00.000Z"), price: 111 };
    const skipped = await mysqlStorage.importLegacyJson(pool, { products: [older], settings: null }, { updateExisting: true });
    assert.equal(skipped.products.skippedNewer, 1);
    assert.equal((await mysqlStorage.loadProducts(pool)).find((item) => item.id === "update-target").price, 222);
  });

  await t.test("empty settings are rejected", async () => {
    await assert.rejects(
      mysqlStorage.importLegacyJson(pool, { products: null, settings: {} }),
      /settings_json_must_be_non_empty_object/
    );
  });

  await t.test("admin sessions survive reinitialization, expire, revoke, and clean up", async () => {
    await mysqlStorage.createAdminSession(pool, {
      tokenHash: "valid-token",
      adminId: "admin",
      expiresAt: Date.now() + 60_000
    });
    assert.equal((await mysqlStorage.getAdminSession(pool, "valid-token")).adminId, "admin");
    await mysqlStorage.revokeAdminSession(pool, "valid-token");
    assert.equal(await mysqlStorage.getAdminSession(pool, "valid-token"), null);

    await mysqlStorage.createAdminSession(pool, {
      tokenHash: "expired-token",
      adminId: "admin",
      expiresAt: Date.now() - 1_000
    });
    assert.equal(await mysqlStorage.getAdminSession(pool, "expired-token"), null);
    await mysqlStorage.cleanupAdminSessions(pool);
  });

  await t.test("login attempts survive storage calls and clean up after reset", async () => {
    const attempt = {
      attemptKey: "attempt-key",
      usernameHash: "user-hash",
      ipHash: "ip-hash",
      resetAt: Date.now() + 60_000
    };
    await mysqlStorage.recordLoginFailure(pool, attempt);
    await mysqlStorage.recordLoginFailure(pool, attempt);
    assert.equal((await mysqlStorage.getLoginAttempt(pool, "attempt-key")).attempts, 2);
    await mysqlStorage.clearLoginAttempt(pool, "attempt-key");
    assert.equal((await mysqlStorage.getLoginAttempt(pool, "attempt-key")).attempts, 0);
  });

  await t.test("product reorder validates input and keeps unique sort order", async () => {
    await mysqlStorage.importLegacyJson(pool, {
      products: [product("order-a"), product("order-b"), product("order-c")],
      settings: null
    });
    await assert.rejects(mysqlStorage.updateProductOrder(pool, []), /missing_product_ids/);
    await assert.rejects(mysqlStorage.updateProductOrder(pool, ["order-a", "order-a"]), /duplicate_product_ids/);
    await assert.rejects(mysqlStorage.updateProductOrder(pool, ["unknown"]), /product_not_found/);
    await mysqlStorage.updateProductOrder(pool, ["order-c", "order-b", "order-a"]);
    const [rows] = await pool.query(`SELECT sort_order FROM ${table(prefix, "products")} WHERE id IN ('order-a','order-b','order-c')`);
    assert.equal(new Set(rows.map((row) => row.sort_order)).size, rows.length);
    assert.deepEqual((await mysqlStorage.loadProducts(pool)).filter((item) => item.id.startsWith("order-")).map((item) => item.id), ["order-c", "order-b", "order-a"]);

    const secondPool = mysqlStorage.createPool(mysqlConfig);
    try {
      assert.deepEqual((await mysqlStorage.loadProducts(secondPool)).filter((item) => item.id.startsWith("order-")).map((item) => item.id), ["order-c", "order-b", "order-a"]);
    } finally {
      await secondPool.end();
    }

    const countBefore = (await mysqlStorage.loadProducts(pool)).length;
    await mysqlStorage.updateProductOrder(pool, ["order-a", "order-b", "order-c"]);
    assert.equal((await mysqlStorage.loadProducts(pool)).length, countBefore);
  });

  await t.test("legacy displayOrder is only used for initial import and cannot override sort_order", async () => {
    await mysqlStorage.importLegacyJson(pool, {
      products: [
        { ...product("legacy-display-b"), displayOrder: 2 },
        { ...product("legacy-display-a"), displayOrder: 1 }
      ],
      settings: null
    });
    assert.deepEqual(
      (await mysqlStorage.loadProducts(pool)).filter((item) => item.id.startsWith("legacy-display-")).map((item) => item.id),
      ["legacy-display-a", "legacy-display-b"]
    );

    await mysqlStorage.updateProductOrder(pool, ["legacy-display-b", "legacy-display-a"]);
    await mysqlStorage.importLegacyJson(pool, {
      products: [
        { ...product("legacy-display-a", "2026-05-01T00:00:00.000Z"), displayOrder: 1, price: 333 },
        { ...product("legacy-display-b", "2026-05-01T00:00:00.000Z"), displayOrder: 2, price: 444 }
      ],
      settings: null
    }, { updateExisting: true });

    assert.deepEqual(
      (await mysqlStorage.loadProducts(pool)).filter((item) => item.id.startsWith("legacy-display-")).map((item) => item.id),
      ["legacy-display-b", "legacy-display-a"]
    );
  });
});
