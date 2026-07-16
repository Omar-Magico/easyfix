const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const NODE = process.execPath;
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";

const REQUIRED_FILES = [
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

function hasMysqlTestConfig(env = process.env) {
  return Boolean(
    env.TEST_DATABASE_URL ||
    env.TEST_MYSQL_URL ||
    env.TEST_MYSQL_HOST ||
    env.TEST_MYSQL_DATABASE ||
    env.TEST_MYSQL_USER ||
    env.TEST_MYSQL_PASSWORD
  );
}

function run(command, args, options = {}) {
  let executable = command;
  let executableArgs = args;
  if (process.platform === "win32" && /\.cmd$/i.test(command)) {
    executable = process.env.ComSpec || "cmd.exe";
    executableArgs = ["/d", "/c", [command, ...args].join(" ")];
  }
  const result = spawnSync(executable, executableArgs, {
    cwd: ROOT,
    env: { ...process.env, ...(options.env || {}) },
    stdio: options.capture ? "pipe" : "inherit",
    encoding: "utf8"
  });
  return result;
}

function assertOk(condition, message, failures) {
  if (!condition) failures.push(message);
}

function readFile(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function scanForText(needles, skipDirs = new Set([".git", "node_modules", ".agents", ".local-data", "release", "coverage", "logs"])) {
  const matches = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!skipDirs.has(entry.name)) walk(path.join(dir, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      const filePath = path.join(dir, entry.name);
      const relative = path.relative(ROOT, filePath);
      if (/\.(png|jpe?g|webp|gif|ico|zip|gz|tar|pdf)$/i.test(entry.name)) continue;
      const text = fs.readFileSync(filePath, "utf8");
      for (const needle of needles) {
        if (text.includes(needle)) matches.push(relative);
      }
    }
  }
  walk(ROOT);
  return [...new Set(matches)];
}

function packageJson() {
  return JSON.parse(readFile("package.json"));
}

function checkNodeVersion(warnings) {
  const major = Number(process.versions.node.split(".")[0]);
  if (major !== 20 && major !== 22) {
    warnings.push(`Current Node.js ${process.versions.node} does not match package engines 20.x || 22.x. Use Node 20 or 22 in production.`);
  }
}

function checkRequiredFiles(failures) {
  for (const file of REQUIRED_FILES) {
    assertOk(fs.existsSync(path.join(ROOT, file)), `Required file missing: ${file}`, failures);
  }
  assertOk(fs.existsSync(path.join(ROOT, "data", "products.json")), "Legacy data/products.json is missing.", failures);
  assertOk(fs.existsSync(path.join(ROOT, "data", "settings.json")), "Legacy data/settings.json is missing.", failures);
}

function checkPackage(failures) {
  const pkg = packageJson();
  for (const script of ["check", "test", "test:mysql", "db:migrate", "db:import-json", "uploads:import", "uploads:reorganize:dry-run", "uploads:reorganize", "deploy:verify", "release:build"]) {
    assertOk(Boolean(pkg.scripts && pkg.scripts[script]), `package.json missing npm script: ${script}`, failures);
  }
}

function checkSecrets(failures, warnings) {
  if (fs.existsSync(path.join(ROOT, ".env"))) {
    warnings.push(".env exists locally and is ignored by Git/release packaging; do not upload it.");
  }
  const dangerousPassword = `Easy${"@Fix_1"}`;
  const badMatches = scanForText([dangerousPassword, `ADMIN_PASSWORD=${dangerousPassword}`]);
  assertOk(!badMatches.length, `Known plaintext admin password appears in source files: ${badMatches.join(", ")}`, failures);
  warnings.push("Secret scan is limited to known dangerous strings and release-staging checks; it cannot prove arbitrary secrets are absent.");
}

function checkConfigIntent(failures) {
  const configText = readFile("lib/config.js");
  assertOk(configText.includes("Production requires MySQL"), "Production MySQL requirement check is missing from lib/config.js.", failures);
  assertOk(configText.includes("ALLOW_LEGACY_JSON_STORAGE"), "Legacy JSON storage flag is missing from configuration.", failures);
  assertOk(configText.includes("MYSQL_SSL_ALLOW_INSECURE"), "MYSQL_SSL_ALLOW_INSECURE is missing from configuration.", failures);
  assertOk(configText.includes("isPlaceholderSecret"), "Placeholder secret rejection is missing from configuration.", failures);
  assertOk(configText.includes("require(\"./load-env\")"), ".env loader is not loaded before configuration is created.", failures);
}

function checkPlaceholderRejection(failures) {
  const result = run(NODE, ["-e", "require('./lib/config')"], {
    capture: true,
    env: {
      NODE_ENV: "production",
      DATABASE_URL: "",
      MYSQL_URL: "",
      MYSQL_HOST: "localhost",
      MYSQL_PORT: "3306",
      MYSQL_DATABASE: "easy_fix_release_check",
      MYSQL_USER: "easy_fix_user",
      MYSQL_PASSWORD: "change_me",
      DB_HOST: "",
      DB_DATABASE: "",
      DB_USER: "",
      DB_PASSWORD: "",
      UPLOAD_DIR: path.join(ROOT, ".release-check-uploads"),
      ADMIN_USERNAME: "Easy_Admin_Fix",
      ADMIN_PASSWORD_HASH: "pbkdf2-sha256$iterations$salt$hash",
      ADMIN_PASSWORD: "",
      SESSION_SECRET: "replace_with_at_least_32_random_characters",
      EASY_FIX_DOTENV_LOADED: "1"
    }
  });
  const output = `${result.stdout || ""}${result.stderr || ""}`;
  assertOk(result.status !== 0 && /placeholder|weak example/i.test(output), "Production placeholder secrets were not rejected.", failures);
}

function checkImportMissingFile(failures) {
  const missing = path.join(ROOT, ".definitely-missing-products.json");
  const result = run(NODE, ["scripts/import-json.js", `--products-file=${missing}`, "--skip-settings", "--dry-run"], {
    capture: true,
    env: {
      NODE_ENV: "development",
      DATA_DIR: "",
      PRODUCTS_IMPORT_FILE: "",
      SETTINGS_IMPORT_FILE: ""
    }
  });
  const output = `${result.stdout || ""}${result.stderr || ""}`;
  assertOk(result.status !== 0 && /source file is missing/.test(output), "Import script did not reject a missing selected products file.", failures);
}

function checkNoGeneratedRootFiles(failures) {
  assertOk(!fs.existsSync(path.join(ROOT, "node_modules", ".package-lock.json")) || fs.existsSync(path.join(ROOT, "node_modules")), "Unexpected node_modules state.", failures);
  const rootZips = fs.readdirSync(ROOT).filter((name) => /\.zip$/i.test(name));
  assertOk(rootZips.length === 0, `Unexpected ZIP archive in project root: ${rootZips.join(", ")}`, failures);
}

function runCommandChecks(failures, results, options) {
  if (options.skipTests) {
    results.push("Skipped npm run check and npm test because --skip-tests was supplied.");
    return;
  }

  let result = run(NPM, ["run", "check"]);
  assertOk(result.status === 0, "npm run check failed.", failures);
  results.push(`npm run check: ${result.status === 0 ? "passed" : "failed"}`);

  result = run(NPM, ["test"]);
  assertOk(result.status === 0, "npm test failed.", failures);
  results.push(`npm test: ${result.status === 0 ? "passed" : "failed"}`);

  if (hasMysqlTestConfig()) {
    result = run(NPM, ["run", "test:mysql"]);
    assertOk(result.status === 0, "npm run test:mysql failed.", failures);
    results.push(`npm run test:mysql: ${result.status === 0 ? "passed" : "failed"}`);
  } else {
    results.push("npm run test:mysql: skipped (no TEST_DATABASE_URL or TEST_MYSQL_* configuration supplied)");
  }
}

function main(argv = process.argv.slice(2)) {
  const options = { skipTests: argv.includes("--skip-tests") };
  const failures = [];
  const warnings = [];
  const results = [];

  checkNodeVersion(warnings);
  checkRequiredFiles(failures);
  checkPackage(failures);
  checkSecrets(failures, warnings);
  checkConfigIntent(failures);
  checkPlaceholderRejection(failures);
  checkImportMissingFile(failures);
  checkNoGeneratedRootFiles(failures);
  runCommandChecks(failures, results, options);

  console.log("\nRelease check results:");
  for (const line of results) console.log(`- ${line}`);
  for (const warning of warnings) console.log(`- warning: ${warning}`);

  if (failures.length) {
    console.error("\nRelease check failed:");
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log("\nRelease check passed.");
}

if (require.main === module) main();

module.exports = { hasMysqlTestConfig, main };
