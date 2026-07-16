const config = require("../lib/config");
const mysqlStorage = require("../lib/mysql-storage");

async function main() {
  if (!mysqlStorage.isMysqlConfigured(config)) {
    throw new Error("MySQL is not configured. Set DATABASE_URL or MYSQL_HOST/MYSQL_USER/MYSQL_PASSWORD/MYSQL_DATABASE first.");
  }
  const pool = mysqlStorage.createPool(config);
  try {
    await pool.query("SELECT 1");
    const applied = await mysqlStorage.runMigrations(pool, config);
    if (!applied.length) {
      console.log("Database migrations are already up to date.");
      return;
    }
    console.log(`Applied ${applied.length} migration(s): ${applied.map((migration) => `${migration.version}:${migration.name}`).join(", ")}`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
