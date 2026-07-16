const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("child_process");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");

function runConfig(env) {
  return spawnSync(process.execPath, ["-e", "require('./lib/config'); console.log('ok')"], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: "",
      MYSQL_URL: "",
      DB_HOST: "",
      DB_DATABASE: "",
      DB_USER: "",
      DB_PASSWORD: "",
      ADMIN_PASSWORD: "",
      EASY_FIX_DOTENV_LOADED: "1",
      ...env
    },
    encoding: "utf8",
    stdio: "pipe"
  });
}

function productionEnv(overrides = {}) {
  return {
    NODE_ENV: "production",
    MYSQL_HOST: "localhost",
    MYSQL_PORT: "3306",
    MYSQL_DATABASE: "easy_fix_config_test",
    MYSQL_USER: "easy_fix_user",
    MYSQL_PASSWORD: "strong-mysql-password-47",
    UPLOAD_DIR: path.join(ROOT, ".config-test-uploads"),
    ADMIN_USERNAME: "Easy_Admin_Fix",
    ADMIN_PASSWORD_HASH: "pbkdf2-sha256$210000$realSaltForConfigTest$realHashForConfigTest123456",
    SESSION_SECRET: "real-session-secret-for-production-config-test-123456789",
    ...overrides
  };
}

test("production config accepts non-placeholder security values", () => {
  const result = runConfig(productionEnv());
  assert.equal(result.status, 0, result.stderr);
});

test("production config rejects documented placeholder secrets", () => {
  for (const [name, value] of [
    ["SESSION_SECRET", "replace_with_at_least_32_random_characters"],
    ["ADMIN_PASSWORD_HASH", "pbkdf2-sha256$iterations$salt$hash"],
    ["MYSQL_PASSWORD", "change_me"]
  ]) {
    const result = runConfig(productionEnv({ [name]: value }));
    assert.notEqual(result.status, 0, `${name} placeholder was accepted`);
    assert.match(`${result.stderr}${result.stdout}`, /placeholder|weak example/);
    assert.doesNotMatch(`${result.stderr}${result.stdout}`, /real-session-secret|strong-mysql-password/);
  }
});
