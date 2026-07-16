const http = require("http");
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
let config = null;
try {
  config = require("./lib/config");
} catch (error) {
  console.error(JSON.stringify({
    time: new Date().toISOString(),
    level: "error",
    message: "startup_failed",
    reason: error.message || "invalid_configuration"
  }));
  process.exit(1);
}
const logger = require("./lib/logger");
const mysqlStorage = require("./lib/mysql-storage");
const uploadStorage = require("./lib/upload-storage");
const productUploadPath = require("./lib/product-upload-path");

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;
const PUBLIC_DIR = config.publicDir;
const DATA_DIR = config.dataDir;
const PRODUCTS_FILE = config.productsFile;
const SETTINGS_FILE = config.settingsFile;
const UPLOAD_DIR = config.uploadDir;
const BODY_LIMIT = config.bodyLimitBytes;
const MYSQL_CONFIGURED = mysqlStorage.isMysqlConfigured(config);
const ALLOW_LEGACY_JSON_STORAGE = config.allowLegacyJsonStorage;
let dbPool = null;
let isShuttingDown = false;
let securityCleanupTimer = null;
let securityCleanupRunning = false;

const PHONE_BRANDS = [
  { id: "apple", name: "Apple", mark: "A", accent: "#111827", logo: "/assets/brands/apple.svg" },
  { id: "samsung", name: "Samsung", mark: "S", accent: "#1d4ed8", logo: "/assets/brands/samsung.svg" },
  { id: "xiaomi", name: "Xiaomi", mark: "Mi", accent: "#f97316", logo: "/assets/brands/xiaomi.svg" },
  { id: "oppo", name: "Oppo", mark: "O", accent: "#16a34a", logo: "/assets/brands/oppo.svg" },
  { id: "realme", name: "Realme", mark: "R", accent: "#eab308", logo: "/assets/brands/realme.svg" },
  { id: "honor", name: "Honor", mark: "H", accent: "#7c3aed", logo: "/assets/brands/honor.svg" },
  { id: "vivo", name: "Vivo", mark: "V", accent: "#2563eb", logo: "/assets/brands/vivo.svg" },
  { id: "huawei", name: "Huawei", mark: "H", accent: "#dc2626", logo: "/assets/brands/huawei.svg" },
  { id: "others", name: "Others", mark: "O", accent: "#475569", logo: "/assets/brands/others.svg" }
];

const ACCESSORY_CATEGORIES = [
  { id: "chargers", name: "شواحن + وصلات", mark: "", accent: "#dc2626" },
  { id: "audio", name: "سماعات", mark: "", accent: "#2563eb" },
  { id: "powerbanks", name: "باور بانك", mark: "", accent: "#0891b2" },
  { id: "watches", name: "ساعات ذكية", mark: "", accent: "#ca8a04" },
  { id: "cases", name: "جرابات", mark: "", accent: "#0f766e" },
  { id: "screen", name: "اسكرينات", mark: "", accent: "#9333ea" }
];

const DEFAULT_CONTACT_ROWS = [
  { id: "phone1", label: "رقم 1", type: "phone", value: "", enabled: false, placeholder: "01234567891" },
  { id: "phone2", label: "رقم 2", type: "phone", value: "", enabled: false, placeholder: "01234567892" },
  { id: "phone3", label: "رقم 3", type: "phone", value: "", enabled: false, placeholder: "01234567893" },
  { id: "complaints", label: "رقم الشكاوى", type: "phone", value: "", enabled: false, placeholder: "01000000000" },
  { id: "address", label: "العنوان", type: "text", value: "", enabled: false, placeholder: "اكتب عنوان الفرع" },
  { id: "mapUrl", label: "الموقع الجغرافي", type: "url", value: "", enabled: false, placeholder: "https://maps.google.com/..." }
];

const DEFAULT_SOCIAL_LINKS = [
  { id: "whatsapp", platform: "WhatsApp", url: "", enabled: false },
  { id: "gmail", platform: "Gmail", url: "", enabled: false },
  { id: "facebook", platform: "Facebook", url: "", enabled: false },
  { id: "instagram", platform: "Instagram", url: "", enabled: false },
  { id: "tiktok", platform: "TikTok", url: "", enabled: false }
];

const DEFAULT_WORKING_HOURS = [
  { day: 0, label: "الأحد", opensAt: "10:00", closesAt: "22:00" },
  { day: 1, label: "الإثنين", opensAt: "10:00", closesAt: "22:00" },
  { day: 2, label: "الثلاثاء", opensAt: "10:00", closesAt: "22:00" },
  { day: 3, label: "الأربعاء", opensAt: "10:00", closesAt: "22:00" },
  { day: 4, label: "الخميس", opensAt: "10:00", closesAt: "22:00" },
  { day: 5, label: "الجمعة", opensAt: "14:00", closesAt: "22:00" },
  { day: 6, label: "السبت", opensAt: "10:00", closesAt: "22:00" }
];

const DEFAULT_BRANCH_STATUS = {
  mode: "auto",
  manualStatus: "open"
};

const DEFAULT_REPAIR_SERVICES = [
  { id: "screen-replacement", label: "تغيير شاشة", enabled: true, order: 1 },
  { id: "battery-replacement", label: "تغيير بطارية", enabled: true, order: 2 },
  { id: "charge-port", label: "صيانة سوكت شحن", enabled: true, order: 3 },
  { id: "software", label: "سوفت وير", enabled: true, order: 4 },
  { id: "audio-mic", label: "صيانة صوت ومايك", enabled: true, order: 5 },
  { id: "diagnostics", label: "فحص أعطال", enabled: true, order: 6 }
];

const DEFAULT_REPAIR_BRANDS = PHONE_BRANDS.map((brand) => ({
  id: brand.id,
  enabled: ["apple", "samsung", "xiaomi", "oppo", "realme", "honor", "vivo", "huawei"].includes(brand.id)
}));

const DEFAULT_REPAIR_PARTS = [
  { id: "screens", label: "شاشات", price: "", availability: "available", notes: "حسب الموديل", enabled: true },
  { id: "backs", label: "باغات", price: "", availability: "available", notes: "حسب اللون والموديل", enabled: true },
  { id: "batteries", label: "بطاريات", price: "", availability: "available", notes: "حسب الموديل", enabled: true },
  { id: "touch", label: "تاتش", price: "", availability: "available", notes: "حسب الموديل", enabled: true },
  { id: "charge-ports", label: "سوكت شحن", price: "", availability: "available", notes: "حسب نوع المدخل", enabled: true },
  { id: "charge-flex", label: "فلاتة شحن", price: "", availability: "available", notes: "حسب الموديل", enabled: true }
];

const REPAIR_PART_CATEGORIES = DEFAULT_REPAIR_PARTS.map((part) => ({
  id: part.id,
  name: part.label
}));

const DEFAULT_CATALOG_ORDER = {
  brandIds: PHONE_BRANDS.map((brand) => brand.id),
  categoryIds: ACCESSORY_CATEGORIES.map((category) => category.id)
};

const sessions = new Map();
const loginAttempts = new Map();

function json(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function text(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(payload);
}

function requestId(req) {
  const supplied = String(req.headers["x-request-id"] || "").trim();
  return /^[a-zA-Z0-9_.:-]{8,80}$/.test(supplied) ? supplied : crypto.randomUUID();
}

function applyCommonHeaders(req, res, id) {
  res.setHeader("X-Request-Id", id);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
  );
  if (config.isProduction && isSecureRequest(req)) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  const origin = String(req.headers.origin || "").trim();
  if (origin && config.allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Request-Id, X-CSRF-Token");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  }
}

function protocolFromRequest(req) {
  if (config.trustProxy) {
    const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
    if (forwardedProto === "https" || forwardedProto === "http") return forwardedProto;
  }
  return req.socket.encrypted ? "https" : "http";
}

function isSecureRequest(req) {
  return protocolFromRequest(req) === "https";
}

function parseCookies(header = "") {
  return header.split(";").reduce((cookies, item) => {
    const index = item.indexOf("=");
    if (index === -1) return cookies;
    const key = item.slice(0, index).trim();
    const value = decodeURIComponent(item.slice(index + 1).trim());
    if (key) cookies[key] = value;
    return cookies;
  }, {});
}

function appendSetCookie(res, cookie) {
  const existing = res.getHeader("Set-Cookie");
  if (!existing) return res.setHeader("Set-Cookie", cookie);
  if (Array.isArray(existing)) return res.setHeader("Set-Cookie", [...existing, cookie]);
  return res.setHeader("Set-Cookie", [existing, cookie]);
}

function secureCookieFlag(req) {
  return config.isProduction && isSecureRequest(req) ? "; Secure" : "";
}

function isValidCsrfToken(value) {
  return /^[a-f0-9]{48,96}$/i.test(String(value || ""));
}

function ensureCsrfCookie(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  if (isValidCsrfToken(cookies.csrf_token)) return cookies.csrf_token;
  const token = crypto.randomBytes(32).toString("hex");
  appendSetCookie(res, `csrf_token=${encodeURIComponent(token)}; SameSite=Lax; Path=/; Max-Age=${config.sessionCookieMaxAge}${secureCookieFlag(req)}`);
  return token;
}

function expectedOrigin(req) {
  const host = config.trustProxy
    ? String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim()
    : String(req.headers.host || "").trim();
  return host ? `${protocolFromRequest(req)}://${host}` : "";
}

function validateOrigin(req) {
  const origin = String(req.headers.origin || "").trim();
  if (!origin) return true;
  return origin === expectedOrigin(req) || config.allowedOrigins.includes(origin);
}

function validateCsrf(req, url) {
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return;
  if (!url.pathname.startsWith("/api/")) return;
  if (!validateOrigin(req)) {
    throw Object.assign(new Error("invalid_origin"), { statusCode: 403 });
  }
  if (url.pathname === "/api/login") return;
  const cookies = parseCookies(req.headers.cookie);
  const supplied = String(req.headers["x-csrf-token"] || "");
  if (!isValidCsrfToken(cookies.csrf_token) || !timingSafeEqualText(cookies.csrf_token, supplied)) {
    throw Object.assign(new Error("invalid_csrf_token"), { statusCode: 403 });
  }
}

function clientIp(req) {
  if (!config.trustProxy) return req.socket.remoteAddress || "unknown";
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return forwarded || req.socket.remoteAddress || "unknown";
}

function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function tokenHash(token) {
  const secret = config.sessionSecret || "easy-fix-dev-session-secret";
  return crypto.createHmac("sha256", secret).update(String(token)).digest("hex");
}

function safeUploadLogKey(publicPath) {
  return uploadStorage.keyFromPublicPath(publicPath) || cleanString(publicPath, "", 200);
}

function loginAttemptKey(req, username = "") {
  const usernameHash = sha256Hex(cleanString(username).toLowerCase());
  const ipHash = sha256Hex(clientIp(req));
  return {
    usernameHash,
    ipHash,
    attemptKey: sha256Hex(`${usernameHash}:${ipHash}`)
  };
}

function readSessionToken(req) {
  const raw = cleanString(parseCookies(req.headers.cookie).admin_session);
  return /^[a-f0-9]{64}$/i.test(raw) ? raw : "";
}

async function getAdminSession(req) {
  const token = readSessionToken(req);
  if (!token) return null;
  const hash = tokenHash(token);
  if (dbPool) return mysqlStorage.getAdminSession(dbPool, hash);
  const session = sessions.get(hash);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(hash);
    return null;
  }
  return { tokenHash: hash, ...session };
}

async function isAdmin(req) {
  return Boolean(await getAdminSession(req));
}

function loginAttemptState(req, username = "") {
  const key = loginAttemptKey(req, username).attemptKey;
  const now = Date.now();
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) {
    const next = { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    loginAttempts.set(key, next);
    return { key, state: next };
  }
  return { key, state: current };
}

async function isLoginLimited(req, username) {
  const keys = loginAttemptKey(req, username);
  if (dbPool) {
    const state = await mysqlStorage.getLoginAttempt(dbPool, keys.attemptKey);
    return state.attempts >= LOGIN_MAX_ATTEMPTS;
  }
  const { state } = loginAttemptState(req, username);
  return state.count >= LOGIN_MAX_ATTEMPTS;
}

async function recordFailedLogin(req, username) {
  const keys = loginAttemptKey(req, username);
  if (dbPool) {
    await mysqlStorage.recordLoginFailure(dbPool, {
      ...keys,
      resetAt: new Date(Date.now() + LOGIN_WINDOW_MS)
    });
    return;
  }
  const { state } = loginAttemptState(req, username);
  state.count += 1;
}

async function clearLoginAttempts(req, username) {
  const keys = loginAttemptKey(req, username);
  if (dbPool) return mysqlStorage.clearLoginAttempt(dbPool, keys.attemptKey);
  loginAttempts.delete(keys.attemptKey);
}

function timingSafeEqualText(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) return false;
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

async function verifyPasswordHash(password, storedHash) {
  const parts = String(storedHash || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 100000) return false;
  const salt = parts[2];
  const expected = parts[3];
  const derived = await new Promise((resolve, reject) => {
    crypto.pbkdf2(String(password || ""), salt, iterations, 32, "sha256", (error, key) => {
      if (error) reject(error);
      else resolve(key.toString("base64url"));
    });
  });
  return timingSafeEqualText(derived, expected);
}

async function isValidAdminLogin(username, password) {
  if (!timingSafeEqualText(cleanString(username), config.adminUsername)) return false;
  if (config.adminPasswordHash) return verifyPasswordHash(password, config.adminPasswordHash);
  if (!config.isProduction && config.legacyAdminPassword) {
    return timingSafeEqualText(cleanString(password), config.legacyAdminPassword);
  }
  return false;
}

async function createSession(req, res) {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + config.sessionTtlMs;
  const hash = tokenHash(token);
  if (dbPool) {
    await mysqlStorage.createAdminSession(dbPool, {
      tokenHash: hash,
      adminId: config.adminUsername,
      expiresAt: new Date(expiresAt)
    });
  } else {
    sessions.set(hash, { expiresAt, adminId: config.adminUsername });
  }
  appendSetCookie(res, `admin_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${config.sessionCookieMaxAge}${secureCookieFlag(req)}`);
  return { token, expiresAt };
}

async function clearSession(req, res) {
  const token = readSessionToken(req);
  if (token) {
    const hash = tokenHash(token);
    if (dbPool) await mysqlStorage.revokeAdminSession(dbPool, hash);
    else sessions.delete(hash);
  }
  appendSetCookie(res, "admin_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
}

async function ensureDataFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(PRODUCTS_FILE);
  } catch {
    await fs.writeFile(PRODUCTS_FILE, "[]\n", "utf8");
  }
}

async function loadProducts() {
  if (dbPool) return mysqlStorage.loadProducts(dbPool);
  if (!ALLOW_LEGACY_JSON_STORAGE) {
    throw Object.assign(new Error("mysql_storage_required"), { statusCode: 503 });
  }
  await ensureDataFile();
  const raw = await fs.readFile(PRODUCTS_FILE, "utf8");
  const products = JSON.parse(raw || "[]");
  return Array.isArray(products) ? products : [];
}

async function saveProducts(products) {
  if (dbPool) return mysqlStorage.saveProducts(dbPool, products);
  if (!ALLOW_LEGACY_JSON_STORAGE) {
    throw Object.assign(new Error("mysql_storage_required"), { statusCode: 503 });
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${PRODUCTS_FILE}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(products, null, 2)}\n`, "utf8");
  await fs.rename(tmp, PRODUCTS_FILE);
}

async function addProduct(product) {
  if (dbPool) return mysqlStorage.addProduct(dbPool, product);
  if (!ALLOW_LEGACY_JSON_STORAGE) {
    throw Object.assign(new Error("mysql_storage_required"), { statusCode: 503 });
  }
  const products = await loadProducts();
  products.unshift(product);
  await saveProducts(products);
}

async function updateProduct(product) {
  if (dbPool) return mysqlStorage.updateProduct(dbPool, product);
  if (!ALLOW_LEGACY_JSON_STORAGE) {
    throw Object.assign(new Error("mysql_storage_required"), { statusCode: 503 });
  }
  const products = await loadProducts();
  const index = products.findIndex((item) => item.id === product.id);
  if (index === -1) return false;
  products[index] = product;
  await saveProducts(products);
  return true;
}

async function removeProduct(id) {
  if (dbPool) return mysqlStorage.deleteProduct(dbPool, id);
  if (!ALLOW_LEGACY_JSON_STORAGE) {
    throw Object.assign(new Error("mysql_storage_required"), { statusCode: 503 });
  }
  const products = await loadProducts();
  const index = products.findIndex((item) => item.id === id);
  if (index === -1) return false;
  products.splice(index, 1);
  await saveProducts(products);
  return true;
}

async function updateProductVisibility(id, visible) {
  const products = await loadProducts();
  const index = products.findIndex((item) => item.id === id);
  if (index === -1) return null;
  const product = {
    ...products[index],
    visible: Boolean(visible),
    updatedAt: new Date().toISOString()
  };
  await updateProduct(product);
  return product;
}

async function reorderProducts(orderedIds) {
  const rawIds = (Array.isArray(orderedIds) ? orderedIds : []).map((id) => cleanString(id)).filter(Boolean);
  const ids = [...new Set(rawIds)];
  if (rawIds.length !== ids.length) {
    throw Object.assign(new Error("duplicate_product_ids"), { statusCode: 400 });
  }
  if (!ids.length) {
    throw Object.assign(new Error("missing_product_ids"), { statusCode: 400 });
  }
  if (ids.length < 2) return loadProducts();
  if (dbPool) return mysqlStorage.updateProductOrder(dbPool, ids);

  const products = await loadProducts();
  const byId = new Map(products.map((product) => [product.id, product]));
  if (ids.some((id) => !byId.has(id))) {
    throw Object.assign(new Error("product_not_found"), { statusCode: 404 });
  }

  const orderedSubset = ids.map((id, index) => ({
    ...byId.get(id),
    displayOrder: index + 1,
    updatedAt: new Date().toISOString()
  }));
  let cursor = 0;
  const nextProducts = products.map((product) => {
    if (!ids.includes(product.id)) return product;
    return orderedSubset[cursor++];
  });
  await saveProducts(nextProducts);
  return nextProducts;
}

function isValidHttpUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return false;
  }
}

function whatsappDigits(value) {
  const raw = cleanString(value);
  if (!raw) return "";

  try {
    const url = new URL(raw);
    if (url.hostname.includes("wa.me")) {
      return whatsappDigits(url.pathname);
    }
    const phone = url.searchParams.get("phone");
    if (phone) return whatsappDigits(phone);
  } catch {
    // Plain numbers are accepted below.
  }

  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `20${digits.slice(1)}`;
  return digits.length >= 8 && digits.length <= 15 ? digits : "";
}

function whatsappUrl(value) {
  const digits = whatsappDigits(value);
  return digits ? `https://wa.me/${digits}` : "";
}

function isValidEmail(value) {
  if (!value) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function cleanTime(value, fallback = "") {
  const text = cleanString(value);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : fallback;
}

function normalizeRepairServices(input = null) {
  const hasInput = Array.isArray(input);
  const source = hasInput ? input : DEFAULT_REPAIR_SERVICES;
  const seen = new Set();
  const services = source
    .map((service, index) => {
      const fallback = DEFAULT_REPAIR_SERVICES.find((item) => item.id === cleanString(service.id)) || DEFAULT_REPAIR_SERVICES[index] || {};
      const id = cleanString(service.id || fallback.id || `service-${index + 1}`)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "") || `service-${index + 1}`;
      const label = cleanString(service.label || fallback.label);
      const rawOrder = Number(service.order);
      return {
        id,
        label,
        enabled: Object.prototype.hasOwnProperty.call(service, "enabled") ? Boolean(service.enabled) : Boolean(fallback.enabled ?? true),
        order: Number.isFinite(rawOrder) && rawOrder > 0 ? rawOrder : index + 1
      };
    })
    .filter((service) => service.id && service.label && !seen.has(service.id) && seen.add(service.id))
    .sort((a, b) => a.order - b.order);

  return (services.length || hasInput ? services : DEFAULT_REPAIR_SERVICES).map((service, index) => ({
    ...service,
    order: index + 1
  }));
}

function defaultSettings() {
  return {
    contactRows: DEFAULT_CONTACT_ROWS.map((row) => ({ ...row })),
    socialLinks: DEFAULT_SOCIAL_LINKS.map((link) => ({ ...link })),
    workingHours: DEFAULT_WORKING_HOURS.map((row) => ({ ...row })),
    branchStatus: { ...DEFAULT_BRANCH_STATUS },
    repairServices: DEFAULT_REPAIR_SERVICES.map((service) => ({ ...service })),
    repairBrands: DEFAULT_REPAIR_BRANDS.map((brand) => ({ ...brand })),
    repairParts: DEFAULT_REPAIR_PARTS.map((part) => ({ ...part })),
    catalogOrder: {
      brandIds: [...DEFAULT_CATALOG_ORDER.brandIds],
      categoryIds: [...DEFAULT_CATALOG_ORDER.categoryIds]
    },
    updatedAt: ""
  };
}

function normalizeIdOrder(input, defaults) {
  const known = new Set(defaults);
  const ordered = Array.isArray(input)
    ? input.map((id) => cleanString(id)).filter((id) => known.has(id))
    : [];
  return [...new Set([...ordered, ...defaults])];
}

function normalizeSettings(input = {}, stamp = false) {
  const settings = defaultSettings();
  const contactInput = Array.isArray(input.contactRows) ? input.contactRows : [];
  const socialInput = Array.isArray(input.socialLinks) ? input.socialLinks : [];
  const workingInput = Array.isArray(input.workingHours) ? input.workingHours : [];
  const repairServiceInput = Array.isArray(input.repairServices) ? input.repairServices : null;
  const repairBrandInput = Array.isArray(input.repairBrands) ? input.repairBrands : [];
  const repairPartInput = Array.isArray(input.repairParts) ? input.repairParts : [];
  const contactById = new Map(contactInput.map((row) => [cleanString(row.id), row]));
  const socialById = new Map(socialInput.map((link) => [cleanString(link.id), link]));
  const workingByDay = new Map(workingInput.map((row) => [Number(row.day), row]));
  const repairBrandById = new Map(repairBrandInput.map((brand) => [cleanString(brand.id), brand]));
  const repairPartById = new Map(repairPartInput.map((part) => [cleanString(part.id), part]));

  settings.contactRows = DEFAULT_CONTACT_ROWS.map((row) => {
    const next = contactById.get(row.id) || {};
    const value = cleanString(next.value);
    const enabled = Boolean(next.enabled);
    if (row.type === "url" && !isValidHttpUrl(value)) {
      throw Object.assign(new Error("invalid_contact_url"), { statusCode: 400 });
    }
    if (row.type === "email" && !isValidEmail(value)) {
      throw Object.assign(new Error("invalid_contact_email"), { statusCode: 400 });
    }
    return { ...row, value, enabled };
  });

  settings.socialLinks = DEFAULT_SOCIAL_LINKS.map((link) => {
    const next = socialById.get(link.id) || {};
    const url = link.id === "whatsapp" ? whatsappUrl(next.url) : cleanString(next.url);
    const enabled = Boolean(next.enabled);
    if (link.id === "gmail" && enabled && !isValidEmail(url)) {
      throw Object.assign(new Error("invalid_social_link"), { statusCode: 400 });
    }
    if (link.id !== "gmail" && enabled && (!url || !isValidHttpUrl(url))) {
      throw Object.assign(new Error("invalid_social_link"), { statusCode: 400 });
    }
    return { ...link, url, enabled };
  });

  settings.workingHours = DEFAULT_WORKING_HOURS.map((row) => {
    const next = workingByDay.get(row.day) || {};
    return {
      ...row,
      opensAt: cleanTime(next.opensAt, row.opensAt),
      closesAt: cleanTime(next.closesAt, row.closesAt)
    };
  });

  const statusInput = input.branchStatus || {};
  const mode = cleanString(statusInput.mode) === "manual" ? "manual" : "auto";
  const manualStatus = ["open", "closed", "temporary"].includes(cleanString(statusInput.manualStatus))
    ? cleanString(statusInput.manualStatus)
    : DEFAULT_BRANCH_STATUS.manualStatus;
  settings.branchStatus = { mode, manualStatus };

  settings.repairServices = normalizeRepairServices(repairServiceInput);

  settings.repairBrands = DEFAULT_REPAIR_BRANDS.map((brand) => {
    const next = repairBrandById.get(brand.id) || {};
    return {
      ...brand,
      enabled: Object.prototype.hasOwnProperty.call(next, "enabled") ? Boolean(next.enabled) : brand.enabled
    };
  });

  settings.repairParts = DEFAULT_REPAIR_PARTS.map((part) => {
    const next = repairPartById.get(part.id) || {};
    const availability = cleanString(next.availability || part.availability);
    return {
      ...part,
      label: cleanString(next.label || part.label),
      price: cleanString(next.price),
      availability: ["available", "unavailable"].includes(availability) ? availability : part.availability,
      notes: cleanString(next.notes || part.notes),
      enabled: Object.prototype.hasOwnProperty.call(next, "enabled") ? Boolean(next.enabled) : part.enabled
    };
  });

  const catalogOrderInput = input.catalogOrder || {};
  settings.catalogOrder = {
    brandIds: normalizeIdOrder(catalogOrderInput.brandIds, DEFAULT_CATALOG_ORDER.brandIds),
    categoryIds: normalizeIdOrder(catalogOrderInput.categoryIds, DEFAULT_CATALOG_ORDER.categoryIds)
  };

  settings.updatedAt = stamp ? new Date().toISOString() : cleanString(input.updatedAt);
  return settings;
}

async function ensureSettingsFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(SETTINGS_FILE);
  } catch {
    const settings = normalizeSettings(defaultSettings(), true);
    await fs.writeFile(SETTINGS_FILE, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  }
}

async function loadSettings() {
  if (dbPool) {
    const stored = await mysqlStorage.loadSettings(dbPool);
    if (stored) return normalizeSettings(stored);
    return normalizeSettings(defaultSettings());
  }
  if (!ALLOW_LEGACY_JSON_STORAGE) {
    throw Object.assign(new Error("mysql_storage_required"), { statusCode: 503 });
  }
  await ensureSettingsFile();
  const raw = await fs.readFile(SETTINGS_FILE, "utf8");
  const parsed = JSON.parse(raw || "{}");
  return normalizeSettings(parsed);
}

async function saveSettings(input) {
  if (dbPool) {
    const settings = normalizeSettings(input, true);
    await mysqlStorage.saveSettings(dbPool, settings);
    return settings;
  }
  if (!ALLOW_LEGACY_JSON_STORAGE) {
    throw Object.assign(new Error("mysql_storage_required"), { statusCode: 503 });
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  const settings = normalizeSettings(input, true);
  const tmp = `${SETTINGS_FILE}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  await fs.rename(tmp, SETTINGS_FILE);
  return settings;
}

async function saveUploadedImage(dataUrl, uploadSegments = ["general"], originalName = "") {
  const saved = await uploadStorage.saveUploadedImage({
    dataUrl,
    uploadDir: UPLOAD_DIR,
    folderSegments: uploadSegments,
    originalName,
    maxBytes: config.maxUploadBytes,
    maxWidth: config.maxImageWidth,
    maxHeight: config.maxImageHeight,
    maxPixels: config.maxImagePixels
  });
  return {
    path: saved.publicPath,
    metadata: {
      path: saved.publicPath,
      mime: saved.mime,
      size: saved.size,
      width: saved.width,
      height: saved.height
    }
  };
}

async function imageIsReferenced(imagePath, { excludeId = "" } = {}) {
  if (!uploadStorage.keyFromPublicPath(imagePath)) return false;
  const products = await loadProducts();
  return products.some((product) => {
    if (excludeId && product.id === excludeId) return false;
    return product.image === imagePath || product.image2 === imagePath;
  });
}

async function deleteUploadedImage(imagePath, options = {}) {
  try {
    return await uploadStorage.deleteUploadedImage({
      uploadDir: UPLOAD_DIR,
      publicPath: imagePath,
      isStillReferenced: (publicPath) => imageIsReferenced(publicPath, options)
    });
  } catch (error) {
    logger.warn("upload_cleanup_failed", {
      requestId: options.requestId,
      operation: options.operation || "delete_uploaded_image",
      productId: options.productId || options.excludeId || "",
      imageKey: safeUploadLogKey(imagePath),
      errorName: error.name,
      errorMessage: error.message
    });
    return false;
  }
}

async function cleanupSavedImages(savedImages, context = {}) {
  await Promise.all(savedImages.map(async (imagePath) => {
    try {
      await uploadStorage.deleteUploadedImage({ uploadDir: UPLOAD_DIR, publicPath: imagePath });
    } catch (error) {
      logger.warn("upload_cleanup_failed", {
        requestId: context.requestId,
        operation: context.operation || "rollback_saved_image",
        productId: context.productId || "",
        imageKey: safeUploadLogKey(imagePath),
        errorName: error.name,
        errorMessage: error.message
      });
    }
  }));
}

async function runSecurityCleanup(reason = "scheduled") {
  if (!dbPool || securityCleanupRunning) return;
  securityCleanupRunning = true;
  try {
    await Promise.all([
      mysqlStorage.cleanupAdminSessions(dbPool),
      mysqlStorage.cleanupLoginAttempts(dbPool)
    ]);
    logger.info("security_cleanup_complete", { reason });
  } catch (error) {
    logger.warn("security_cleanup_failed", {
      reason,
      errorName: error.name || "Error",
      errorMessage: error.message || "cleanup_failed"
    });
  } finally {
    securityCleanupRunning = false;
  }
}

function startSecurityCleanupTimer() {
  if (!dbPool || securityCleanupTimer) return;
  securityCleanupTimer = setInterval(() => {
    runSecurityCleanup("scheduled");
  }, config.securityCleanupIntervalMs);
  if (typeof securityCleanupTimer.unref === "function") securityCleanupTimer.unref();
}

function stopSecurityCleanupTimer() {
  if (!securityCleanupTimer) return;
  clearInterval(securityCleanupTimer);
  securityCleanupTimer = null;
}

async function validateUploadDirectory() {
  if (!UPLOAD_DIR) {
    throw new Error("UPLOAD_DIR is not configured.");
  }
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  const probe = path.join(UPLOAD_DIR, `.write-test-${process.pid}-${Date.now()}`);
  await fs.writeFile(probe, "ok", "utf8");
  await fs.unlink(probe).catch(() => {});
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw Object.assign(new Error("body_too_large"), { statusCode: 413 });
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("invalid_json"), { statusCode: 400 });
  }
}

function cleanString(value, fallback = "", maxLength = 1000) {
  return String(value ?? fallback).trim().slice(0, maxLength);
}

function cleanMoney(value) {
  if (value === "" || value === null || typeof value === "undefined") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.round(number);
}

function cleanOrder(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? Math.round(number) : fallback;
}

function cleanSpecs(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, val]) => [cleanString(key), cleanString(val)])
      .filter(([key, val]) => key && val)
  );
}

function cleanPublicImagePath(value) {
  const imagePath = cleanString(value);
  if (!imagePath) return "";
  if (uploadStorage.keyFromPublicPath(imagePath)) return imagePath;
  if (imagePath.startsWith("/assets/") && !imagePath.includes("\0") && !imagePath.includes("\\") && !imagePath.split("/").includes("..")) {
    return imagePath;
  }
  throw Object.assign(new Error("invalid_image_path"), { statusCode: 400 });
}

function cleanImageMetadata(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const pathValue = cleanPublicImagePath(value.path || value.publicPath || "");
  if (!pathValue || !uploadStorage.keyFromPublicPath(pathValue)) return null;
  const width = Number(value.width);
  const height = Number(value.height);
  const size = Number(value.size);
  const mime = cleanString(value.mime);
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return null;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return null;
  if (!Number.isInteger(size) || size <= 0) return null;
  return { path: pathValue, mime, size, width, height };
}

function normalizeProduct(input, existing) {
  const type = cleanString(input.type || existing?.type);
  if (!["phone", "accessory", "repairPart"].includes(type)) {
    throw Object.assign(new Error("invalid_type"), { statusCode: 400 });
  }

  const name = cleanString(input.name || existing?.name);
  const price = cleanMoney(input.price);
  if (!name || price === null) {
    throw Object.assign(new Error("missing_required_fields"), { statusCode: 400 });
  }

  const now = new Date().toISOString();
  const product = {
    id: existing?.id || crypto.randomUUID(),
    type,
    name,
    price,
    oldPrice: cleanMoney(input.oldPrice),
    image: cleanPublicImagePath(input.image),
    image2: Object.prototype.hasOwnProperty.call(input, "image2") ? cleanPublicImagePath(input.image2) : cleanPublicImagePath(existing?.image2),
    imageMeta: cleanImageMetadata(input.imageMeta || existing?.imageMeta),
    image2Meta: cleanImageMetadata(input.image2Meta || existing?.image2Meta),
    description: cleanString(input.description),
    availability: cleanString(input.availability || existing?.availability || "available"),
    visible: Object.prototype.hasOwnProperty.call(input, "visible") ? Boolean(input.visible) : Boolean(existing?.visible ?? true),
    displayOrder: cleanOrder(input.displayOrder, cleanOrder(existing?.displayOrder, 0)),
    specs: cleanSpecs(input.specs),
    createdAt: existing?.createdAt || now,
    updatedAt: now
  };

  if (product.oldPrice !== null && product.oldPrice <= product.price) {
    throw Object.assign(new Error("invalid_old_price"), { statusCode: 400 });
  }

  if (!product.image || product.imageMeta?.path !== product.image) product.imageMeta = null;
  if (!product.image2 || product.image2Meta?.path !== product.image2) product.image2Meta = null;

  if (!["available", "unavailable"].includes(product.availability)) {
    throw Object.assign(new Error("invalid_availability"), { statusCode: 400 });
  }

  if (type === "phone") {
    product.brand = cleanString(input.brand || existing?.brand);
    product.condition = cleanString(input.condition || existing?.condition || "new");
    if (!PHONE_BRANDS.some((brand) => brand.id === product.brand)) {
      throw Object.assign(new Error("invalid_brand"), { statusCode: 400 });
    }
    if (!["new", "used"].includes(product.condition)) {
      throw Object.assign(new Error("invalid_condition"), { statusCode: 400 });
    }
    product.category = "";
  } else if (type === "repairPart") {
    product.category = cleanString(input.category || existing?.category);
    product.brand = cleanString(input.brand || existing?.brand);
    product.condition = "";
    product.image = "";
    product.image2 = "";
    product.imageMeta = null;
    product.image2Meta = null;
    if (!REPAIR_PART_CATEGORIES.some((category) => category.id === product.category)) {
      throw Object.assign(new Error("invalid_category"), { statusCode: 400 });
    }
    if (!PHONE_BRANDS.some((brand) => brand.id === product.brand)) {
      throw Object.assign(new Error("invalid_brand"), { statusCode: 400 });
    }
  } else {
    product.category = cleanString(input.category || existing?.category);
    if (!ACCESSORY_CATEGORIES.some((category) => category.id === product.category)) {
      throw Object.assign(new Error("invalid_category"), { statusCode: 400 });
    }
    try {
      product.brand = productUploadPath.accessoryBrandFromProduct(
        Object.prototype.hasOwnProperty.call(input, "brand")
          ? { ...product, brand: input.brand }
          : product,
        existing
      );
    } catch {
      throw Object.assign(new Error("invalid_accessory_brand"), { statusCode: 400 });
    }
    product.condition = "";
  }

  return product;
}

function mimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml; charset=utf-8",
    ".ico": "image/x-icon"
  }[ext] || "application/octet-stream";
}

async function serveStatic(req, res, url) {
  let requestedPath = decodeURIComponent(url.pathname);
  if (requestedPath === "/") requestedPath = "/index.html";

  if (requestedPath.startsWith("/uploads/")) {
    let uploadPath = "";
    try {
      ({ filePath: uploadPath } = uploadStorage.resolveUploadPath(UPLOAD_DIR, requestedPath));
    } catch {
      return text(res, 403, "Forbidden");
    }
    try {
      const file = await fs.readFile(uploadPath);
      const type = uploadStorage.detectImageType(file);
      if (!type) return text(res, 404, "Not found");
      res.writeHead(200, {
        "Content-Type": type.mime,
        "Cache-Control": "public, max-age=31536000, immutable"
      });
      return res.end(file);
    } catch {
      return text(res, 404, "Not found");
    }
  }

  const spaRoutes = ["/phones", "/accessories", "/maintenance", "/maintenance/parts", "/admin"];
  if (spaRoutes.includes(requestedPath)) requestedPath = "/index.html";

  const safePath = path.normalize(requestedPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(PUBLIC_DIR, safePath);
  const relative = path.relative(PUBLIC_DIR, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return text(res, 403, "Forbidden");
  }

  try {
    const file = await fs.readFile(filePath);
    const noCache = !config.isProduction || requestedPath === "/index.html" || [".js", ".css"].includes(path.extname(filePath).toLowerCase());
    res.writeHead(200, {
      "Content-Type": mimeType(filePath),
      "Cache-Control": noCache ? "no-store, max-age=0" : "public, max-age=3600"
    });
    res.end(file);
  } catch (error) {
    if (path.extname(requestedPath)) return text(res, 404, "Not found");
    const index = await fs.readFile(path.join(PUBLIC_DIR, "index.html"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store, max-age=0" });
    res.end(index);
  }
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  validateCsrf(req, url);

  if (req.method === "GET" && pathname === "/api/health") {
    return json(res, 200, {
      ok: true,
      service: "easy-fix",
      environment: process.env.NODE_ENV || "development",
      storage: dbPool ? "mysql" : "legacy-json"
    });
  }

  if (req.method === "GET" && pathname === "/api/meta") {
    return json(res, 200, { brands: PHONE_BRANDS, categories: ACCESSORY_CATEGORIES, repairPartCategories: REPAIR_PART_CATEGORIES });
  }

  if (req.method === "GET" && pathname === "/api/session") {
    ensureCsrfCookie(req, res);
    const session = await getAdminSession(req);
    return json(res, 200, {
      authenticated: Boolean(session),
      expiresAt: session?.expiresAt || null
    });
  }

  if (req.method === "POST" && pathname === "/api/login") {
    ensureCsrfCookie(req, res);
    const body = await readBody(req);
    const username = cleanString(body.username);
    if (await isLoginLimited(req, username)) {
      return json(res, 429, { error: "too_many_login_attempts" });
    }
    if (!(await isValidAdminLogin(body.username, body.password))) {
      await recordFailedLogin(req, username);
      return json(res, 401, { error: "invalid_credentials" });
    }
    await clearLoginAttempts(req, username);
    const session = await createSession(req, res);
    return json(res, 200, { authenticated: true, expiresAt: session.expiresAt });
  }

  if (req.method === "POST" && pathname === "/api/logout") {
    await clearSession(req, res);
    return json(res, 200, { authenticated: false });
  }

  if (req.method === "GET" && pathname === "/api/settings") {
    const settings = await loadSettings();
    return json(res, 200, { settings });
  }

  if (req.method === "PUT" && pathname === "/api/settings") {
    if (!(await isAdmin(req))) return json(res, 401, { error: "not_authenticated" });
    const body = await readBody(req);
    const settings = await saveSettings(body);
    return json(res, 200, { settings });
  }

  if (req.method === "GET" && pathname === "/api/products") {
    const products = await loadProducts();
    const type = url.searchParams.get("type");
    const filtered = type ? products.filter((product) => product.type === type) : products;
    return json(res, 200, { products: filtered });
  }

  if (pathname === "/api/products" && req.method === "POST") {
    if (!(await isAdmin(req))) return json(res, 401, { error: "not_authenticated" });
    const body = await readBody(req);
    const product = normalizeProduct(body);
    const uploadSegments = productUploadPath.buildProductUploadSegments(product);
    const savedImages = [];
    try {
      if (body.imageData) {
        const saved = await saveUploadedImage(body.imageData, uploadSegments, body.imageName);
        product.image = saved.path;
        product.imageMeta = saved.metadata;
        savedImages.push(product.image);
      }
      if (body.imageData2) {
        const saved = await saveUploadedImage(body.imageData2, uploadSegments, body.imageName2);
        product.image2 = saved.path;
        product.image2Meta = saved.metadata;
        savedImages.push(product.image2);
      }
      await addProduct(product);
      return json(res, 201, { product });
    } catch (error) {
      await cleanupSavedImages(savedImages, { requestId: req.requestId, operation: "rollback_product_create", productId: product.id });
      throw error;
    }
  }

  if (req.method === "PATCH" && pathname === "/api/products/reorder") {
    if (!(await isAdmin(req))) return json(res, 401, { error: "not_authenticated" });
    const body = await readBody(req);
    const products = await reorderProducts(body.ids);
    return json(res, 200, { products });
  }

  const visibilityMatch = pathname.match(/^\/api\/products\/([^/]+)\/visibility$/);
  if (visibilityMatch && req.method === "PATCH") {
    if (!(await isAdmin(req))) return json(res, 401, { error: "not_authenticated" });
    const body = await readBody(req);
    const product = await updateProductVisibility(decodeURIComponent(visibilityMatch[1]), body.visible);
    if (!product) return json(res, 404, { error: "product_not_found" });
    return json(res, 200, { product });
  }

  const productMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
  if (productMatch && ["PUT", "DELETE"].includes(req.method)) {
    if (!(await isAdmin(req))) return json(res, 401, { error: "not_authenticated" });
    const id = decodeURIComponent(productMatch[1]);
    const products = await loadProducts();
    const index = products.findIndex((product) => product.id === id);
    if (index === -1) return json(res, 404, { error: "product_not_found" });

    if (req.method === "DELETE") {
      const deleted = products[index];
      const removed = await removeProduct(id);
      if (!removed) return json(res, 404, { error: "product_not_found" });
      await deleteUploadedImage(deleted.image, { requestId: req.requestId, operation: "delete_product_image", productId: id });
      await deleteUploadedImage(deleted.image2, { requestId: req.requestId, operation: "delete_product_image2", productId: id });
      return json(res, 200, { product: deleted });
    }

    const body = await readBody(req);
    const oldImage = products[index].image;
    const oldImage2 = products[index].image2;
    const product = normalizeProduct(body, products[index]);
    const uploadSegments = productUploadPath.buildProductUploadSegments(product);
    const savedImages = [];
    try {
      if (body.imageData) {
        const saved = await saveUploadedImage(body.imageData, uploadSegments, body.imageName);
        product.image = saved.path;
        product.imageMeta = saved.metadata;
        savedImages.push(product.image);
      }
      if (body.imageData2) {
        const saved = await saveUploadedImage(body.imageData2, uploadSegments, body.imageName2);
        product.image2 = saved.path;
        product.image2Meta = saved.metadata;
        savedImages.push(product.image2);
      }
      const updated = await updateProduct(product);
      if (!updated) {
        await cleanupSavedImages(savedImages, { requestId: req.requestId, operation: "rollback_product_update_not_found", productId: product.id });
        return json(res, 404, { error: "product_not_found" });
      }
      if (oldImage !== product.image) await deleteUploadedImage(oldImage, { excludeId: product.id, productId: product.id, requestId: req.requestId, operation: "replace_product_image" });
      if (oldImage2 !== product.image2) await deleteUploadedImage(oldImage2, { excludeId: product.id, productId: product.id, requestId: req.requestId, operation: "replace_product_image2" });
      return json(res, 200, { product });
    } catch (error) {
      await cleanupSavedImages(savedImages, { requestId: req.requestId, operation: "rollback_product_update", productId: product.id });
      throw error;
    }
  }

  return json(res, 404, { error: "api_not_found" });
}

const server = http.createServer(async (req, res) => {
  const id = requestId(req);
  req.requestId = id;
  applyCommonHeaders(req, res, id);
  try {
    if (isShuttingDown) {
      return json(res, 503, { error: "server_shutting_down", requestId: id });
    }
    if (req.method === "OPTIONS") {
      return res.writeHead(204).end();
    }
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (req.method === "GET" && url.pathname === "/healthz") {
      return json(res, 200, { ok: true });
    }
    if (req.method === "GET" && url.pathname === "/readyz") {
      try {
        if (dbPool) {
          await mysqlStorage.ping(dbPool);
        } else if (!ALLOW_LEGACY_JSON_STORAGE) {
          throw new Error("mysql_not_ready");
        }
        await validateUploadDirectory();
        return json(res, 200, { ok: true });
      } catch {
        return json(res, 503, { ok: false, error: "not_ready", requestId: id });
      }
    }
    if (url.pathname.startsWith("/api/")) {
      return await handleApi(req, res, url);
    }
    return await serveStatic(req, res, url);
  } catch (error) {
    const statusCode = error.statusCode || 500;
    if (statusCode >= 500) {
      logger.error("request_failed", {
        requestId: id,
        method: req.method,
        path: String(req.url || "").split("?")[0],
        statusCode,
        message: error.message || "server_error"
      });
      return json(res, statusCode, { error: "server_error", requestId: id });
    }
    return json(res, statusCode, { error: error.message || "bad_request", requestId: id });
  }
});

async function initializeStorage() {
  if (MYSQL_CONFIGURED) {
    dbPool = await mysqlStorage.initMysqlStorage(config);
    if (config.mysql.ssl && config.mysql.sslAllowInsecure) {
      logger.warn("mysql_ssl_insecure_enabled", {
        message: "MYSQL_SSL_ALLOW_INSECURE disables certificate verification. Use only for temporary compatibility."
      });
    }
    await validateUploadDirectory();
    await runSecurityCleanup("startup");
    startSecurityCleanupTimer();
    await loadSettings();
    return;
  }

  if (ALLOW_LEGACY_JSON_STORAGE) {
    logger.warn("legacy_json_storage_enabled");
    await Promise.all([ensureDataFile(), ensureSettingsFile(), validateUploadDirectory()]);
    return;
  }

  throw new Error("MySQL is required. Set DATABASE_URL or MYSQL_HOST/MYSQL_USER/MYSQL_PASSWORD/MYSQL_DATABASE.");
}

async function closeServer() {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info("shutdown_started", { signal });
  const forceTimer = setTimeout(() => {
    logger.error("shutdown_forced", { signal });
    process.exit(1);
  }, 10000);
  forceTimer.unref();
  try {
    stopSecurityCleanupTimer();
    await closeServer();
    if (dbPool) await dbPool.end();
    logger.info("shutdown_complete", { signal });
    process.exit(0);
  } catch (error) {
    logger.error("shutdown_failed", { signal, message: error.message });
    process.exit(1);
  }
}

async function start() {
  await initializeStorage();
  await new Promise((resolve) => {
    server.listen(config.port, config.host, resolve);
  });
  logger.info("server_started", {
    host: config.host,
    port: config.port,
    environment: config.nodeEnv,
    storage: dbPool ? "mysql" : "legacy-json",
    trustProxy: config.trustProxy
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

start().catch((error) => {
  logger.error("startup_failed", { message: error.message });
  process.exit(1);
});

