const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs/promises");
const http = require("http");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const PNG_BUFFER = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAElFTkSuQmCC", "base64");

function imageDataUrl() {
  return `data:image/png;base64,${PNG_BUFFER.toString("base64")}`;
}

async function freePort() {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

function storeCookies(jar, response) {
  const cookies = response.headers.getSetCookie
    ? response.headers.getSetCookie()
    : (response.headers.get("set-cookie") ? response.headers.get("set-cookie").split(/,\s*(?=[^;]+=)/) : []);
  for (const cookie of cookies) {
    const pair = cookie.split(";")[0];
    const index = pair.indexOf("=");
    if (index > 0) jar.set(pair.slice(0, index), pair.slice(index + 1));
  }
}

async function request(baseUrl, jar, pathname, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (jar.size) headers.Cookie = cookieHeader(jar);
  const response = await fetch(`${baseUrl}${pathname}`, { ...options, headers });
  storeCookies(jar, response);
  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}

async function waitForHealth(baseUrl) {
  const started = Date.now();
  while (Date.now() - started < 8000) {
    try {
      const response = await fetch(`${baseUrl}/healthz`);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("server_start_timeout");
}

test("admin mutations require CSRF and uploaded images are cleaned up on delete", async (t) => {
  const port = await freePort();
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "easyfix-data-"));
  const uploadDir = path.join(dataDir, "uploads");
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: "127.0.0.1",
      NODE_ENV: "development",
      DATA_DIR: dataDir,
      UPLOAD_DIR: uploadDir,
      ALLOW_LEGACY_JSON_STORAGE: "true",
      ADMIN_USERNAME: "Easy_Admin_Fix",
      ADMIN_PASSWORD: "local-test-password",
      SESSION_SECRET: "test-session-secret-for-easy-fix-1234567890"
    },
    stdio: "ignore"
  });

  t.after(async () => {
    if (!child.killed) child.kill("SIGTERM");
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  await waitForHealth(baseUrl);
  const ready = await fetch(`${baseUrl}/readyz`);
  assert.equal(ready.status, 200);

  const jar = new Map();
  const session = await request(baseUrl, jar, "/api/session");
  assert.equal(session.response.status, 200);
  const csrf = decodeURIComponent(jar.get("csrf_token") || "");
  assert.match(csrf, /^[a-f0-9]{64}$/);

  const blocked = await request(baseUrl, jar, "/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: "{}"
  });
  assert.equal(blocked.response.status, 403);

  const unauthenticatedCreate = await request(baseUrl, jar, "/api/products", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: baseUrl },
    body: JSON.stringify({ type: "accessory", name: "Blocked without login", price: 10 })
  });
  assert.equal(unauthenticatedCreate.response.status, 401);

  const badOrigin = await request(baseUrl, jar, "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ username: "Easy_Admin_Fix", password: "local-test-password" })
  });
  assert.equal(badOrigin.response.status, 403);

  const login = await request(baseUrl, jar, "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: baseUrl },
    body: JSON.stringify({ username: "Easy_Admin_Fix", password: "local-test-password" })
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.payload.authenticated, true);

  const productPayload = {
    type: "accessory",
    category: "chargers",
    name: "Temporary security test charger",
    price: 100,
    availability: "available",
    imageData: imageDataUrl(),
    imageName: "Security Charger.png",
    specs: { "الماركة": "Easy-Fix" }
  };
  const created = await request(baseUrl, jar, "/api/products", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: baseUrl },
    body: JSON.stringify(productPayload)
  });
  assert.equal(created.response.status, 201);
  assert.equal(created.payload.product.brand, "Easy-Fix");
  assert.match(created.payload.product.image, /^\/uploads\/accessories\/chargers\/easy-fix\/security-charger-[a-f0-9]{10}\.png$/);
  assert.equal(created.payload.product.image.includes(uploadDir), false);
  assert.equal(/^[a-z]:\\/i.test(created.payload.product.image), false);
  assert.equal(/^https?:\/\//i.test(created.payload.product.image), false);

  const imagePath = path.join(uploadDir, created.payload.product.image.replace(/^\/uploads\//, ""));
  const unrelatedPath = path.join(uploadDir, "accessories", "chargers", "easy-fix", "unrelated.png");
  await fs.mkdir(path.dirname(unrelatedPath), { recursive: true });
  await fs.writeFile(unrelatedPath, PNG_BUFFER);
  await fs.access(imagePath);

  const duplicateOrder = await request(baseUrl, jar, "/api/products/reorder", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: baseUrl },
    body: JSON.stringify({ ids: [created.payload.product.id, created.payload.product.id] })
  });
  assert.equal(duplicateOrder.response.status, 400);

  const updated = await request(baseUrl, jar, `/api/products/${encodeURIComponent(created.payload.product.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: baseUrl },
    body: JSON.stringify({
      ...created.payload.product,
      price: 120,
      imageData: imageDataUrl()
    })
  });
  assert.equal(updated.response.status, 200);
  assert.notEqual(updated.payload.product.image, created.payload.product.image);
  await assert.rejects(fs.access(imagePath), /ENOENT/);
  const updatedImagePath = path.join(uploadDir, updated.payload.product.image.replace(/^\/uploads\//, ""));
  await fs.access(updatedImagePath);

  const deleted = await request(baseUrl, jar, `/api/products/${encodeURIComponent(updated.payload.product.id)}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Origin: baseUrl }
  });
  assert.equal(deleted.response.status, 200);
  await assert.rejects(fs.access(updatedImagePath), /ENOENT/);
  await fs.access(unrelatedPath);
});
