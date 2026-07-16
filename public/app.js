const app = document.querySelector("#app");
const modalRoot = document.querySelector("#modal-root");
const toast = document.querySelector("#toast");

if (window.location.protocol === "file:") {
  app.innerHTML = `
    <section class="empty-state">
      <h1>شغّل السيرفر أولا</h1>
      <p>لا تفتح ملف index.html مباشرة. شغّل تطبيق Node.js ثم افتح الرابط الذي يظهر في نافذة التشغيل.</p>
    </section>
  `;
  throw new Error("Easy-Fix must be opened through the Node.js server, not file://");
}

const state = {
  products: [],
  brands: [],
  categories: [],
  settings: null,
  authenticated: false,
  adminSessionExpiresAt: null,
  route: "home",
  showWorkingHours: false,
  maintenanceTab: "services",
  maintenancePartCategory: "all",
  phoneCondition: "all",
  phoneBrand: "all",
  phoneSearch: "",
  phonePriceMin: "",
  phonePriceMax: "",
  accessoryCategory: "all",
  accessorySection: "all",
  accessoryScreenBrand: "",
  accessorySearch: "",
  accessoryPriceMin: "",
  accessoryPriceMax: "",
  adminSection: "home",
  adminRepairTab: "services",
  adminRepairPartCategory: "",
  adminRepairPartBrand: "",
  adminRepairPartAction: "",
  adminRepairPartSearch: "",
  adminTab: "phones",
  adminBrand: "",
  adminPhoneAction: "",
  adminPhoneSearch: "",
  adminCategory: "",
  adminAccessoryAction: "",
  adminAccessorySearch: "",
  adminAccessoryBrand: "",
  adminChargerKind: "",
  adminScreenCoverage: "",
  adminAudioKind: "",
  editingId: null
};

let draggedRepairServiceRow = null;
let draggedProductRow = null;
let draggedCatalogOrderItem = null;
let draggedProductOrderSnapshot = "";
let draggedCatalogOrderSnapshot = "";
let adminSessionTimer = null;
let customerRefreshTimer = null;
let customerRefreshInFlight = false;

const CUSTOMER_REFRESH_INTERVAL_MS = 30000;

const defaultSettings = {
  contactRows: [
    { id: "phone1", label: "رقم 1", type: "phone", value: "", enabled: false, placeholder: "01234567891" },
    { id: "phone2", label: "رقم 2", type: "phone", value: "", enabled: false, placeholder: "01234567892" },
    { id: "phone3", label: "رقم 3", type: "phone", value: "", enabled: false, placeholder: "01234567893" },
    { id: "complaints", label: "رقم الشكاوى", type: "phone", value: "", enabled: false, placeholder: "01000000000" },
    { id: "address", label: "العنوان", type: "text", value: "", enabled: false, placeholder: "اكتب عنوان الفرع" },
    { id: "mapUrl", label: "الموقع الجغرافي", type: "url", value: "", enabled: false, placeholder: "https://maps.google.com/..." }
  ],
  socialLinks: [
    { id: "whatsapp", platform: "WhatsApp", url: "", enabled: false },
    { id: "gmail", platform: "Gmail", url: "", enabled: false },
    { id: "facebook", platform: "Facebook", url: "", enabled: false },
    { id: "instagram", platform: "Instagram", url: "", enabled: false },
    { id: "tiktok", platform: "TikTok", url: "", enabled: false }
  ],
  workingHours: [
    { day: 0, label: "الأحد", opensAt: "10:00", closesAt: "22:00" },
    { day: 1, label: "الإثنين", opensAt: "10:00", closesAt: "22:00" },
    { day: 2, label: "الثلاثاء", opensAt: "10:00", closesAt: "22:00" },
    { day: 3, label: "الأربعاء", opensAt: "10:00", closesAt: "22:00" },
    { day: 4, label: "الخميس", opensAt: "10:00", closesAt: "22:00" },
    { day: 5, label: "الجمعة", opensAt: "14:00", closesAt: "22:00" },
    { day: 6, label: "السبت", opensAt: "10:00", closesAt: "22:00" }
  ],
  branchStatus: {
    mode: "auto",
    manualStatus: "open"
  },
  repairServices: [
    { id: "screen-replacement", label: "تغيير شاشة", enabled: true, order: 1 },
    { id: "battery-replacement", label: "تغيير بطارية", enabled: true, order: 2 },
    { id: "charge-port", label: "صيانة سوكت شحن", enabled: true, order: 3 },
    { id: "software", label: "سوفت وير", enabled: true, order: 4 },
    { id: "audio-mic", label: "صيانة صوت ومايك", enabled: true, order: 5 },
    { id: "diagnostics", label: "فحص أعطال", enabled: true, order: 6 }
  ],
  repairBrands: [
    { id: "apple", enabled: true },
    { id: "samsung", enabled: true },
    { id: "xiaomi", enabled: true },
    { id: "oppo", enabled: true },
    { id: "realme", enabled: true },
    { id: "honor", enabled: true },
    { id: "vivo", enabled: true },
    { id: "huawei", enabled: true },
    { id: "others", enabled: false }
  ],
  repairParts: [
    { id: "screens", label: "شاشات", price: "", availability: "available", notes: "حسب الموديل", enabled: true },
    { id: "backs", label: "باغات", price: "", availability: "available", notes: "حسب اللون والموديل", enabled: true },
    { id: "batteries", label: "بطاريات", price: "", availability: "available", notes: "حسب الموديل", enabled: true },
    { id: "touch", label: "تاتش", price: "", availability: "available", notes: "حسب الموديل", enabled: true },
    { id: "charge-ports", label: "سوكت شحن", price: "", availability: "available", notes: "حسب نوع المدخل", enabled: true },
    { id: "charge-flex", label: "فلاتة شحن", price: "", availability: "available", notes: "حسب الموديل", enabled: true }
  ],
  catalogOrder: {
    brandIds: ["apple", "samsung", "xiaomi", "oppo", "realme", "honor", "vivo", "huawei", "others"],
    categoryIds: ["chargers", "audio", "powerbanks", "watches", "cases", "screen"]
  },
  updatedAt: ""
};

const socialMeta = {
  whatsapp: { label: "WhatsApp", className: "whatsapp" },
  gmail: { label: "Gmail", className: "gmail" },
  facebook: { label: "Facebook", className: "facebook" },
  instagram: { label: "Instagram", className: "instagram" },
  tiktok: { label: "TikTok", className: "tiktok" }
};

const fallbackImages = {
  phone: {
    apple: "/assets/products/phone-apple.png",
    samsung: "/assets/products/phone-samsung.png",
    xiaomi: "/assets/products/phone-xiaomi.png",
    oppo: "/assets/products/phone-oppo.png",
    realme: "/assets/products/phone-xiaomi.png",
    honor: "/assets/products/phone-samsung.png",
    vivo: "/assets/products/phone-oppo.png",
    huawei: "/assets/products/phone-samsung.png",
    others: "/assets/products/phone-samsung.png"
  },
  accessory: {
    cases: "/assets/products/accessory-case.png",
    chargers: "/assets/products/accessory-charger.png",
    audio: "/assets/products/accessory-earbuds.png",
    powerbanks: "/assets/products/accessory-powerbank.svg",
    screen: "/assets/products/accessory-case.png",
    watches: "/assets/products/accessory-watch.png",
    others: "/assets/products/accessory-case.png"
  }
};

const repairPartCategories = [
  { id: "screens", name: "شاشات", accent: "#0ea5e9" },
  { id: "backs", name: "باغات", accent: "#f97316" },
  { id: "batteries", name: "بطاريات", accent: "#16a34a" },
  { id: "touch", name: "تاتش", accent: "#8b5cf6" },
  { id: "charge-ports", name: "سوكت شحن", accent: "#dc2626" },
  { id: "charge-flex", name: "فلاتة شحن", accent: "#0f766e" }
];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function isValidHttpUrl(value) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return false;
  }
}

function whatsappDigits(value) {
  const raw = String(value || "").trim();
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

function whatsappDisplayNumber(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  try {
    const url = new URL(raw);
    if (url.hostname.includes("wa.me")) {
      return url.pathname.replace(/\D/g, "");
    }
    const phone = url.searchParams.get("phone");
    if (phone) return phone.replace(/\D/g, "");
  } catch {
    // Plain numbers are displayed as digits only.
  }

  return raw.replace(/\D/g, "");
}

function isValidEmail(value) {
  if (!value) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value).trim());
}

function cleanTime(value, fallback = "") {
  const text = String(value || "").trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : fallback;
}

function normalizeRepairServices(input = null) {
  const hasInput = Array.isArray(input);
  const source = hasInput ? input : defaultSettings.repairServices;
  const seen = new Set();
  const services = source
    .map((service, index) => {
      const fallback = defaultSettings.repairServices.find((item) => item.id === String(service.id || "").trim()) || defaultSettings.repairServices[index] || {};
      const id = String(service.id || fallback.id || `service-${index + 1}`)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "") || `service-${index + 1}`;
      const label = String(service.label || fallback.label || "").trim();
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

  return (services.length || hasInput ? services : defaultSettings.repairServices).map((service, index) => ({
    ...service,
    order: index + 1
  }));
}

function normalizeIdOrder(input, defaults) {
  const known = new Set(defaults);
  const ordered = Array.isArray(input)
    ? input.map((id) => String(id || "").trim()).filter((id) => known.has(id))
    : [];
  return [...new Set([...ordered, ...defaults])];
}

function normalizeSettings(input = {}) {
  const contactInput = Array.isArray(input.contactRows) ? input.contactRows : [];
  const socialInput = Array.isArray(input.socialLinks) ? input.socialLinks : [];
  const workingInput = Array.isArray(input.workingHours) ? input.workingHours : [];
  const repairServiceInput = Array.isArray(input.repairServices) ? input.repairServices : null;
  const repairBrandInput = Array.isArray(input.repairBrands) ? input.repairBrands : [];
  const repairPartInput = Array.isArray(input.repairParts) ? input.repairParts : [];
  const catalogOrderInput = input.catalogOrder || {};
  const contactById = new Map(contactInput.map((row) => [row.id, row]));
  const socialById = new Map(socialInput.map((link) => [link.id, link]));
  const workingByDay = new Map(workingInput.map((row) => [Number(row.day), row]));
  const repairBrandById = new Map(repairBrandInput.map((brand) => [brand.id, brand]));
  const repairPartById = new Map(repairPartInput.map((part) => [part.id, part]));
  const branchStatusInput = input.branchStatus || {};
  const mode = branchStatusInput.mode === "manual" ? "manual" : "auto";
  const manualStatus = ["open", "closed", "temporary"].includes(branchStatusInput.manualStatus)
    ? branchStatusInput.manualStatus
    : defaultSettings.branchStatus.manualStatus;

  return {
    contactRows: defaultSettings.contactRows.map((row) => ({
      ...row,
      value: String(contactById.get(row.id)?.value ?? row.value ?? "").trim(),
      enabled: Boolean(contactById.get(row.id)?.enabled)
    })),
    socialLinks: defaultSettings.socialLinks.map((link) => ({
      ...link,
      url: String(socialById.get(link.id)?.url ?? link.url ?? "").trim(),
      enabled: Boolean(socialById.get(link.id)?.enabled)
    })),
    workingHours: defaultSettings.workingHours.map((row) => {
      const next = workingByDay.get(row.day) || {};
      return {
        ...row,
        opensAt: cleanTime(next.opensAt, row.opensAt),
        closesAt: cleanTime(next.closesAt, row.closesAt)
      };
    }),
    branchStatus: { mode, manualStatus },
    repairServices: normalizeRepairServices(repairServiceInput),
    repairBrands: defaultSettings.repairBrands.map((brand) => {
      const next = repairBrandById.get(brand.id) || {};
      return {
        ...brand,
        enabled: Object.prototype.hasOwnProperty.call(next, "enabled") ? Boolean(next.enabled) : brand.enabled
      };
    }),
    repairParts: defaultSettings.repairParts.map((part) => {
      const next = repairPartById.get(part.id) || {};
      const availability = ["available", "unavailable"].includes(next.availability) ? next.availability : part.availability;
      return {
        ...part,
        label: String(next.label ?? part.label ?? "").trim() || part.label,
        price: String(next.price ?? part.price ?? "").trim(),
        availability,
        notes: String(next.notes ?? part.notes ?? "").trim(),
        enabled: Object.prototype.hasOwnProperty.call(next, "enabled") ? Boolean(next.enabled) : part.enabled
      };
    }),
    catalogOrder: {
      brandIds: normalizeIdOrder(catalogOrderInput.brandIds, defaultSettings.catalogOrder.brandIds),
      categoryIds: normalizeIdOrder(catalogOrderInput.categoryIds, defaultSettings.catalogOrder.categoryIds)
    },
    updatedAt: String(input.updatedAt || "")
  };
}

function settings() {
  if (!state.settings) state.settings = normalizeSettings(defaultSettings);
  return state.settings;
}

function contactRow(id) {
  return settings().contactRows.find((row) => row.id === id) || defaultSettings.contactRows.find((row) => row.id === id);
}

function phoneHref(value) {
  const digits = String(value || "").replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : "";
}

function socialIcon(id) {
  const icons = {
    whatsapp: `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="logo-fill" d="M12 2.8a9 9 0 0 0-7.6 13.8L3.2 21l4.5-1.2A9 9 0 1 0 12 2.8Zm5.2 12.7c-.2.7-1.2 1.4-1.9 1.5-.5.1-1.2.2-3.7-.8-3.1-1.3-5.1-4.5-5.3-4.7-.1-.2-1.3-1.7-1.3-3.3s.8-2.4 1.1-2.7c.3-.3.6-.4.9-.4h.7c.2 0 .5 0 .7.5.3.7.9 2.3 1 2.5.1.2.1.5 0 .7l-.5.7c-.2.2-.3.4-.1.7.2.3.8 1.4 1.8 2.2 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1l.8-1c.2-.3.5-.3.8-.2.3.1 2.1 1 2.5 1.2.3.2.6.3.7.4.1.2.1.8-.1 1.5Z"/></svg>`,
    gmail: `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#fff" d="M9.4 13.2h29.2c2 0 3.6 1.6 3.6 3.6v20c0 2-1.6 3.6-3.6 3.6H9.4c-2 0-3.6-1.6-3.6-3.6v-20c0-2 1.6-3.6 3.6-3.6Z"/><path fill="#4285f4" d="M10.5 39.3h6.8V25.1l-9.6-7.2v18.6c0 1.5 1.2 2.8 2.8 2.8Z"/><path fill="#34a853" d="M30.7 39.3h6.8c1.5 0 2.8-1.2 2.8-2.8V17.9l-9.6 7.2Z"/><path fill="#fbbc04" d="M30.7 25.1 24 30.1l-6.7-5V15.8l6.7 5 6.7-5Z"/><path fill="#ea4335" d="M7.7 17.9 17.3 25.1v-9.3L24 20.8l6.7-5v9.3l9.6-7.2v-1.2c0-3.2-3.7-5-6.2-3.1L24 21.1 13.9 13.6c-2.5-1.9-6.2-.1-6.2 3.1Z"/></svg>`,
    facebook: `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="logo-fill" d="M22 12.1C22 6.6 17.5 2 12 2S2 6.6 2 12.1c0 5 3.7 9.2 8.5 9.9v-7H8v-2.9h2.5V9.9c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6v1.9h2.8l-.4 2.9h-2.4v7c4.8-.8 8.4-4.9 8.4-10Z"/></svg>`,
    instagram: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect class="logo-stroke" x="4" y="4" width="16" height="16" rx="5"/><circle class="logo-stroke" cx="12" cy="12" r="3.6"/><circle class="logo-fill" cx="16.9" cy="7.1" r="1.15"/></svg>`,
    tiktok: `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="tiktok-shadow-one" d="M14.8 3.6v10.2a4.8 4.8 0 1 1-4.8-4.8"/><path class="tiktok-shadow-two" d="M14.8 3.6c.6 3.3 2.4 5.1 5.2 5.6"/><path class="logo-stroke" d="M13.8 4.6v10.2a4.8 4.8 0 1 1-4.8-4.8"/><path class="logo-stroke" d="M13.8 4.6c.6 3.3 2.4 5.1 5.2 5.6"/></svg>`
  };
  return icons[id] || `<span>${escapeHtml(socialMeta[id]?.label || "?")}</span>`;
}

function numberOrEmpty(value) {
  return value === null || typeof value === "undefined" ? "" : String(value);
}

function formatPrice(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
    useGrouping: true
  }).format(number);
}

function productSaveErrorMessage(error) {
  const messages = {
    invalid_image_file: "الصورة غير صالحة، جرّب صورة أخرى",
    invalid_image: "الصورة غير صالحة، جرّب صورة أخرى",
    image_processing_failed: "الصورة غير صالحة، جرّب صورة أخرى",
    image_source_too_large: "الصورة كبيرة جدًا، اختار صورة أقل من 18 ميجا",
    invalid_old_price: "السعر قبل الخصم لازم يكون أعلى من السعر بعد الخصم",
    missing_required_fields: "راجع اسم المنتج والسعر، فيه بيانات أساسية ناقصة",
    invalid_type: "نوع المنتج غير معروف للسيرفر. أعد تشغيل السيرفر ثم جرّب مرة أخرى",
    invalid_category: "القسم المختار غير معروف للسيرفر. أعد تشغيل السيرفر ثم جرّب مرة أخرى",
    invalid_brand: "براند الهاتف المختار غير معروف للسيرفر",
    invalid_availability: "حالة التوفر غير صحيحة",
    not_authenticated: "جلسة الإدارة انتهت، سجّل دخول مرة أخرى",
    body_too_large: "حجم البيانات كبير جدًا",
    invalid_json: "صيغة البيانات غير صحيحة"
  };
  return messages[error?.message] || "راجع البيانات وحاول مرة أخرى";
}

function routeFromPath(pathname = window.location.pathname) {
  if (pathname === "/" || pathname === "") return "home";
  if (pathname.startsWith("/maintenance")) return "maintenance";
  if (pathname.startsWith("/accessories")) return "accessories";
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/phones")) return "phones";
  return "home";
}

function maintenanceTabFromPath(pathname = window.location.pathname) {
  return pathname.startsWith("/maintenance/parts") ? "parts" : "services";
}

function updateActiveNav() {
  document.body.classList.toggle("admin-route", state.route === "admin");
  document.querySelectorAll(".site-nav a").forEach((link) => {
    link.classList.toggle("active", link.dataset.route === state.route);
  });
}

function brandById(id) {
  return state.brands.find((brand) => brand.id === id) || {
    id,
    name: id || "غير محدد",
    mark: "?",
    accent: "#374151",
    logo: ""
  };
}

function categoryById(id) {
  return state.categories.find((category) => category.id === id) || {
    id,
    name: id || "غير محدد",
    mark: "?",
    accent: "#374151"
  };
}

function accessoryCategoryName(id) {
  const category = categoryById(id);
  return id === "screen" ? "اسكرينات" : category.name;
}

function conditionText(value) {
  return value === "used" ? "مستعمل" : "جديد";
}

function conditionClass(value) {
  return value === "used" ? "condition-used" : "condition-new";
}

function availabilityText(value) {
  return value === "unavailable" ? "غير متوفر" : "متوفر";
}

function availabilityClass(value) {
  return value === "unavailable" ? "availability-unavailable" : "availability-available";
}

function productImage(product) {
  if (product.image) return product.image;
  if (product.type === "phone") return fallbackImages.phone[product.brand] || fallbackImages.phone.samsung;
  return fallbackImages.accessory[product.category] || fallbackImages.accessory.cases;
}

function productImages(product) {
  if (product.type === "accessory" && product.category === "screen") return [];
  return [productImage(product), product.image2].filter(Boolean);
}

function brandLogo(brand) {
  if (brand.logo) {
    return `<span class="brand-logo-box"><img src="${escapeAttr(brand.logo)}" alt="${escapeAttr(brand.name)}"></span>`;
  }
  return `<span>${escapeHtml(brand.mark)}</span>`;
}

function specValue(product, names) {
  const specs = product.specs || {};
  const normalizedNames = names.map((name) => String(name).toLowerCase());
  const entry = Object.entries(specs).find(([key]) => {
    const normalizedKey = String(key).toLowerCase();
    return normalizedNames.some((name) => normalizedKey.includes(name));
  });
  return entry?.[1] || "";
}

function phoneVersionLine(product) {
  if (product.type !== "phone") return "";
  const memory = specValue(product, ["الذاكرة", "المساحة", "storage", "memory"]);
  const ram = specValue(product, ["الرامات", "رام", "ram"]);
  if (memory && ram && !String(memory).toLowerCase().includes(String(ram).toLowerCase())) {
    return `${memory} / ${ram}`;
  }
  return memory || ram || "";
}

async function api(path, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (!["GET", "HEAD"].includes(method)) {
    const csrf = document.cookie
      .split(";")
      .map((item) => item.trim())
      .find((item) => item.startsWith("csrf_token="))
      ?.split("=")
      .slice(1)
      .join("=") || "";
    if (csrf) headers["X-CSRF-Token"] = decodeURIComponent(csrf);
  }
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "request_failed");
    error.status = response.status;
    if (error.message === "not_authenticated") {
      state.authenticated = false;
      state.adminSessionExpiresAt = null;
      clearAdminSessionTimer();
      if (state.route === "admin") {
        window.setTimeout(() => renderAdmin(), 0);
      }
    }
    throw error;
  }
  return payload;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("visible"), 2600);
}

async function loadMeta() {
  const payload = await api("/api/meta");
  state.brands = payload.brands || [];
  state.categories = payload.categories || [];
  state.adminBrand = "";
  state.adminCategory = "";
}

async function loadProducts() {
  const payload = await api("/api/products");
  state.products = payload.products || [];
}

function customerDataSnapshot(products = state.products, appSettings = settings()) {
  return JSON.stringify({
    products,
    settings: appSettings
  });
}

function shouldAutoRefreshCustomerView() {
  return state.route !== "admin" && document.visibilityState !== "hidden";
}

async function refreshCustomerData({ force = false } = {}) {
  if (state.route === "admin") return;
  if (!force && !shouldAutoRefreshCustomerView()) return;
  if (customerRefreshInFlight) return;
  customerRefreshInFlight = true;
  try {
    const before = customerDataSnapshot();
    const [productsPayload, settingsPayload] = await Promise.all([
      api("/api/products"),
      api("/api/settings")
    ]);
    state.products = productsPayload.products || [];
    state.settings = normalizeSettings(settingsPayload.settings || {});
    if (customerDataSnapshot() !== before && state.route !== "admin") {
      render();
    }
  } catch (error) {
    console.warn("customer_auto_refresh_failed", error);
  } finally {
    customerRefreshInFlight = false;
  }
}

function startCustomerAutoRefresh() {
  if (customerRefreshTimer) return;
  customerRefreshTimer = window.setInterval(() => {
    refreshCustomerData().catch(() => {});
  }, CUSTOMER_REFRESH_INTERVAL_MS);
}

function productIsVisible(product) {
  return product?.visible !== false;
}

function orderedProducts(products) {
  return [...products];
}

function customerProducts() {
  return orderedProducts(state.products.filter(productIsVisible));
}

function orderedBrands() {
  const order = settings().catalogOrder?.brandIds || defaultSettings.catalogOrder.brandIds;
  const byId = new Map(state.brands.map((brand) => [brand.id, brand]));
  return order.map((id) => byId.get(id)).filter(Boolean);
}

function orderedCategories() {
  const order = settings().catalogOrder?.categoryIds || defaultSettings.catalogOrder.categoryIds;
  const byId = new Map(state.categories.map((category) => [category.id, category]));
  return order.map((id) => byId.get(id)).filter(Boolean);
}

function orderedPhoneProducts(products) {
  const brandIds = orderedBrands().map((brand) => brand.id);
  return [...products]
    .map((product, index) => ({ product, index }))
    .sort((a, b) => {
      const brandA = state.phoneBrand === "all" ? brandIds.indexOf(a.product.brand) : 0;
      const brandB = state.phoneBrand === "all" ? brandIds.indexOf(b.product.brand) : 0;
      return (brandA === -1 ? 999 : brandA) - (brandB === -1 ? 999 : brandB)
        || a.index - b.index;
    })
    .map((item) => item.product);
}

function orderedAccessoryProducts(products) {
  const categoryIds = orderedCategories().map((category) => category.id);
  const shouldGroupByCategory = ["all", "offers"].includes(state.accessoryCategory);
  return [...products]
    .map((product, index) => ({ product, index }))
    .sort((a, b) => {
      const categoryA = shouldGroupByCategory ? categoryIds.indexOf(a.product.category) : 0;
      const categoryB = shouldGroupByCategory ? categoryIds.indexOf(b.product.category) : 0;
      return (categoryA === -1 ? 999 : categoryA) - (categoryB === -1 ? 999 : categoryB)
        || a.index - b.index;
    })
    .map((item) => item.product);
}

async function loadSettings() {
  const payload = await api("/api/settings");
  state.settings = normalizeSettings(payload.settings || {});
}

function clearAdminSessionTimer() {
  if (adminSessionTimer) {
    window.clearTimeout(adminSessionTimer);
    adminSessionTimer = null;
  }
}

function scheduleAdminSessionExpiry(expiresAt) {
  clearAdminSessionTimer();
  state.adminSessionExpiresAt = expiresAt || null;
  if (!expiresAt) return;
  const delay = Math.max(0, Number(expiresAt) - Date.now());
  adminSessionTimer = window.setTimeout(async () => {
    clearAdminSessionTimer();
    state.authenticated = false;
    state.adminSessionExpiresAt = null;
    state.editingId = null;
    await api("/api/logout", { method: "POST", body: "{}" }).catch(() => {});
    showToast("انتهت جلسة الإدارة، سجل دخول مرة أخرى");
    if (state.route === "admin") renderAdmin();
  }, delay);
}

async function loadSession() {
  const payload = await api("/api/session");
  state.authenticated = Boolean(payload.authenticated);
  scheduleAdminSessionExpiry(state.authenticated ? payload.expiresAt : null);
}

async function init() {
  state.route = routeFromPath();
  state.maintenanceTab = maintenanceTabFromPath();
  try {
    await Promise.all([loadMeta(), loadProducts(), loadSettings(), loadSession()]);
    render();
    startCustomerAutoRefresh();
  } catch (error) {
    app.innerHTML = `
      <section class="empty-state">
        <h1>تعذر تحميل الموقع</h1>
        <p>راجع تشغيل السيرفر ثم أعد المحاولة.</p>
      </section>
    `;
    console.error(error);
  }
}

function navigate(pathname) {
  window.history.pushState({}, "", pathname);
  state.route = routeFromPath(pathname);
  state.maintenanceTab = maintenanceTabFromPath(pathname);
  state.editingId = null;
  render();
  app.focus({ preventScroll: true });
}

function productHasDiscount(product) {
  const price = Number(product?.price);
  const oldPrice = Number(product?.oldPrice);
  return Number.isFinite(price) && Number.isFinite(oldPrice) && oldPrice > price;
}

function priceMarkup(product) {
  const price = Number(product.price);
  const oldPrice = Number(product.oldPrice);
  const hasDiscount = productHasDiscount(product);
  const discountPercent = hasDiscount ? Math.round(((oldPrice - price) / oldPrice) * 100) : 0;

  return `
    <div class="product-price ${hasDiscount ? "with-discount" : ""}">
      <div class="price-discount-row ${hasDiscount ? "" : "is-placeholder"}" dir="ltr" ${hasDiscount ? "" : 'aria-hidden="true"'}>
        ${hasDiscount ? `
          <span class="price-before">${formatPrice(oldPrice)}</span>
          <span class="discount-badge">-${discountPercent}%</span>
        ` : `
          <span class="price-before empty-price-slot">&nbsp;</span>
          <span class="discount-badge empty-discount-slot">&nbsp;</span>
        `}
      </div>
      <strong class="price-now" dir="ltr">${formatPrice(price)}</strong>
    </div>
  `;
}

function screenTablePriceCells(product) {
  return `
    <td class="screen-price-cell after" dir="ltr">${formatPrice(product.price)}</td>
    <td class="screen-price-cell before" dir="ltr">${productHasDiscount(product) ? formatPrice(product.oldPrice) : '<span class="empty-price-line"></span>'}</td>
  `;
}

function formatPercentInput(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return "";
  return String(Math.round(number * 100) / 100).replace(/\.?0+$/, "");
}

function productDiscountPercent(product) {
  if (!productHasDiscount(product)) return "";
  const price = Number(product.price);
  const oldPrice = Number(product.oldPrice);
  return formatPercentInput(((oldPrice - price) / oldPrice) * 100);
}

function priceDiscountFields(product) {
  return `
    <div class="price-discount-fields full-line">
      <label>
        <span>السعر بعد الخصم</span>
        <input name="price" type="number" min="0" required value="${escapeAttr(numberOrEmpty(product?.price))}">
      </label>
      <label>
        <span>السعر قبل الخصم</span>
        <input name="oldPrice" type="number" min="0" value="${escapeAttr(numberOrEmpty(product?.oldPrice))}">
      </label>
      <label class="suffix-field">
        <span>نسبة الخصم</span>
        <div class="suffix-input">
          <input name="discountPercent" type="number" min="0" max="99.99" step="0.01" inputmode="decimal" value="${escapeAttr(productDiscountPercent(product))}">
          <b>%</b>
        </div>
      </label>
    </div>
  `;
}

function productImagePreviewBlock(label, valueName, removeName, image = "") {
  const hasImage = Boolean(image);
  return `
    <div class="product-image-preview" data-product-image-preview="${escapeAttr(valueName)}">
      <button class="product-image-thumb" type="button" data-preview-product-image="${escapeAttr(image)}" hidden aria-label="عرض الصورة">
        <img src="${escapeAttr(image)}" alt="${escapeAttr(label)}">
      </button>
      <div class="product-image-preview-actions">
        <button class="ghost-btn" type="button" data-preview-product-image="${escapeAttr(image)}" ${hasImage ? "" : "disabled"}>عرض الصورة</button>
        <button class="danger-btn" type="button" data-remove-product-image="${escapeAttr(valueName)}" data-remove-product-image-flag="${escapeAttr(removeName)}" ${hasImage ? "" : "disabled"}>حذف الصورة</button>
      </div>
    </div>
  `;
}

function cssSelectorEscape(value) {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(String(value));
  return String(value).replace(/["\\]/g, "\\$&");
}

function productImageField(label, fileName, valueName, removeName, image = "", required = false) {
  return `
    <div class="product-image-field" data-product-image-field>
      <label>
        <span>${escapeHtml(label)}</span>
        <div class="product-image-input-row">
          <input
            name="${escapeAttr(fileName)}"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            ${required ? "required" : ""}
            data-product-image-input
            data-product-image-target="${escapeAttr(valueName)}"
            data-product-image-remove="${escapeAttr(removeName)}"
          >
          <button class="product-image-clear-btn" type="button" data-clear-product-image-input aria-label="مسح اختيار الصورة">×</button>
        </div>
      </label>
      ${productImagePreviewBlock(label, valueName, removeName, image)}
    </div>
  `;
}

function resetProductImageInput(field, message = "") {
  const fileInput = field?.querySelector("[data-product-image-input]");
  const targetName = fileInput?.dataset.productImageTarget;
  const form = fileInput?.closest("[data-product-form]");
  const savedImage = targetName ? form?.querySelector(`[name="${cssSelectorEscape(targetName)}"]`)?.value || "" : "";
  const preview = targetName
    ? field.querySelector(`[data-product-image-preview="${cssSelectorEscape(targetName)}"]`)
    : field.querySelector("[data-product-image-preview]");

  if (fileInput) fileInput.value = "";
  if (fileInput?.dataset.previewObjectUrl) {
    URL.revokeObjectURL(fileInput.dataset.previewObjectUrl);
    delete fileInput.dataset.previewObjectUrl;
  }

  preview?.querySelectorAll("[data-preview-product-image]").forEach((button) => {
    button.dataset.previewProductImage = savedImage;
    button.hidden = button.classList.contains("product-image-thumb");
    if (!button.classList.contains("product-image-thumb")) button.disabled = !savedImage;
  });
  const image = preview?.querySelector(".product-image-thumb img");
  if (image) image.src = savedImage;
  preview?.querySelectorAll("[data-remove-product-image]").forEach((button) => {
    button.disabled = !savedImage;
  });
  field?.classList.toggle("has-image", Boolean(savedImage));
  if (message) showToast(message);
}

function updateProductImageFieldFromFile(input) {
  const field = input.closest("[data-product-image-field]") || input.closest("[data-product-form]");
  const file = input.files?.[0];
  if (!field || !file) return;
  if (!String(file.type || "").startsWith("image/")) {
    resetProductImageInput(field, "الصورة غير صالحة، جرّب صورة أخرى");
    return;
  }
  const targetName = input.dataset.productImageTarget;
  const removeName = input.dataset.productImageRemove;
  const form = input.closest("[data-product-form]");
  const removeInput = removeName
    ? form?.querySelector(`[name="${cssSelectorEscape(removeName)}"]`) || field.querySelector(`[name="${cssSelectorEscape(removeName)}"]`)
    : field.querySelector("[data-product-image-remove]");
  const preview = targetName
    ? field.querySelector(`[data-product-image-preview="${cssSelectorEscape(targetName)}"]`)
    : field.querySelector("[data-product-image-preview]");
  const image = preview?.querySelector(".product-image-thumb img");
  const previewButtons = preview?.querySelectorAll("[data-preview-product-image]") || [];
  if (input.dataset.previewObjectUrl) URL.revokeObjectURL(input.dataset.previewObjectUrl);
  const objectUrl = URL.createObjectURL(file);
  input.dataset.previewObjectUrl = objectUrl;
  if (removeInput) removeInput.value = "0";
  if (image) image.src = objectUrl;
  previewButtons.forEach((button) => {
    button.dataset.previewProductImage = objectUrl;
    button.hidden = false;
    button.disabled = false;
  });
  preview?.querySelectorAll("[data-remove-product-image]").forEach((button) => {
    button.disabled = false;
  });
  if (preview) preview.hidden = false;
  field.classList.add("has-image");
}

function removeProductImageFromForm(button) {
  const form = button.closest("[data-product-form]");
  const valueName = button.dataset.removeProductImage;
  const removeName = button.dataset.removeProductImageFlag;
  if (!form || !valueName || !removeName) return;
  const valueInput = form.querySelector(`[name="${cssSelectorEscape(valueName)}"]`);
  const removeInput = form.querySelector(`[name="${cssSelectorEscape(removeName)}"]`);
  const fileInput = form.querySelector(`[data-product-image-target="${cssSelectorEscape(valueName)}"]`);
  const preview = form.querySelector(`[data-product-image-preview="${cssSelectorEscape(valueName)}"]`);
  const field = preview?.closest("[data-product-image-field]");
  if (fileInput) fileInput.value = "";
  if (fileInput?.dataset.previewObjectUrl) {
    URL.revokeObjectURL(fileInput.dataset.previewObjectUrl);
    delete fileInput.dataset.previewObjectUrl;
  }
  if (valueInput) valueInput.value = "";
  if (removeInput) removeInput.value = "1";
  if (preview) {
    preview.querySelectorAll("[data-preview-product-image]").forEach((previewButton) => {
      previewButton.dataset.previewProductImage = "";
      if (!previewButton.classList.contains("product-image-thumb")) previewButton.disabled = true;
    });
    preview.querySelectorAll("[data-remove-product-image]").forEach((removeButton) => {
      removeButton.disabled = true;
    });
  }
  field?.classList.remove("has-image");
}

function renderImagePreviewModal(image) {
  if (!image) return;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-modal-close>
      <section class="product-modal image-preview-modal" role="dialog" aria-modal="true" aria-label="معاينة الصورة">
        <button class="icon-btn close" type="button" data-modal-close aria-label="إغلاق">×</button>
        <div class="modal-media single-image-preview">
          <img src="${escapeAttr(image)}" alt="معاينة الصورة">
        </div>
      </section>
    </div>
  `;
  modalRoot.querySelector(".close")?.focus();
}

function chargerCardLabel(product) {
  const kind = chargerKind(product);
  if (kind === "شاحن كامل (رأس + وصلة)") return "شاحن كامل";
  if (kind === "وصلة شاحن") return "وصلة";
  if (kind === "رأس شاحن") return "رأس شاحن";
  return kind;
}

function accessoryCardLabel(product) {
  if (product.category === "chargers") return chargerCardLabel(product);
  if (product.category === "audio") return audioKind(product);
  if (product.category === "powerbanks") return "باور بانك";
  if (product.category === "watches") return "ساعة ذكية";
  if (product.category === "cases") return "جراب";
  if (product.category === "screen") return accessorySpec(product, ["نوع الحماية"], "حماية شاشة");
  return categoryById(product.category).name;
}

function screenPhoneBrand(product) {
  return accessorySpec(product, ["براند الهاتف", "Ø¨Ø±Ø§Ù†Ø¯ Ø§Ù„Ù‡Ø§ØªÙ"], "غير محدد");
}

function screenPhoneModel(product) {
  return accessorySpec(product, ["موديل الجهاز", "موديل الهاتف", "Ù…ÙˆØ¯ÙŠÙ„ Ø§Ù„Ù‡Ø§ØªÙ", "Ø§Ù„ØªÙˆØ§ÙÙ‚"], product?.name || "");
}

function casePhoneBrand(product) {
  return accessorySpec(product, ["براند الهاتف", "Ø¨Ø±Ø§Ù†Ø¯ Ø§Ù„Ù‡Ø§ØªÙ"], "غير محدد");
}

function casePhoneModel(product) {
  return accessorySpec(product, ["موديل الهاتف", "التوافق", "Ù…ÙˆØ¯ÙŠÙ„ Ø§Ù„Ù‡Ø§ØªÙ", "Ø§Ù„ØªÙˆØ§ÙÙ‚"], product?.name || "");
}

function screenProtectionType(product) {
  return accessorySpec(product, ["نوع الحماية", "Ø§Ù„Ø¬ÙˆØ¯Ø©", "Ø§Ù„Ù†ÙˆØ¹"], "زجاج");
}

function screenProtectorBrand(product) {
  return accessorySpec(product, ["براند الاسكرينة", "ماركة الاسكرينة", "Ø§Ù„Ù…Ø§Ø±ÙƒØ©"], "Generic");
}

function screenProductTitle(product) {
  return `${screenPhoneBrand(product)} ${screenPhoneModel(product)} - ${screenCoverage(product)}`;
}

function normalizedScreenCoverage(product) {
  const coverage = accessorySpec(product, ["قسم الاسكرينة", "Ù‚Ø³Ù… Ø§Ù„Ø§Ø³ÙƒØ±ÙŠÙ†Ø©", "مكان الحماية", "Ù…ÙƒØ§Ù† Ø§Ù„Ø­Ù…Ø§ÙŠØ©", "التغطية", "Ø§Ù„ØªØºØ·ÙŠØ©"], "اسكرينة شاشة");
  const aliases = {
    "وش": "اسكرينة شاشة",
    "ÙˆØ´": "اسكرينة شاشة",
    "ظهر": "اسكرينة ظهر",
    "Ø¸Ù‡Ø±": "اسكرينة ظهر",
    "وش + ظهر": "اسكرينة شاشة + ظهر",
    "ÙˆØ´ + Ø¸Ù‡Ø±": "اسكرينة شاشة + ظهر"
  };
  return aliases[coverage] || coverage;
}

function screenCoverage(product) {
  return normalizedScreenCoverage(product);
}

function accessoryCardSummary(product) {
  if (product.category === "chargers") {
    return [
      accessorySpec(product, ["الماركة", "البراند"]),
      accessorySpec(product, ["سرعة الشحن", "القدرة"]),
      accessorySpec(product, ["نوع مدخل الشاحن", "نوع المدخل", "المنفذ"])
    ].filter(Boolean).join(" / ");
  }
  return accessorySummaryLine(product);
}

function productCard(product) {
  const isPhone = product.type === "phone";
  const hasOffer = productHasDiscount(product);
  const badge = isPhone ? conditionText(product.condition) : accessoryCardLabel(product);
  const badgeClass = isPhone ? conditionClass(product.condition) : "category-badge";
  const summary = isPhone ? phoneVersionLine(product) : accessoryCardSummary(product);

  return `
    <article class="product-card ${isPhone ? "is-phone" : "is-accessory"} ${hasOffer ? "has-offer" : ""}" tabindex="0" role="button" data-open-product="${escapeAttr(product.id)}">
      <div class="product-media">
        <img class="product-image" src="${escapeAttr(productImage(product))}" alt="${escapeAttr(product.name)}" loading="lazy">
        ${hasOffer ? `<span class="offer-ribbon">خصم</span>` : ""}
      </div>
      <div class="product-info">
        <div class="product-topline">
          <span class="soft-pill ${badgeClass}">${escapeHtml(badge)}</span>
          <span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span>
        </div>
        <h3 class="product-title">${escapeHtml(product.name)}</h3>
        <p class="product-version">${escapeHtml(summary || " ")}</p>
        ${priceMarkup(product)}
      </div>
    </article>
  `;
}

function renderBrandStrip() {
  const chips = orderedBrands()
    .map((brand) => {
      const active = state.phoneBrand === brand.id ? "active" : "";
      return `
        <button
          type="button"
          class="logo-chip ${active}"
          style="--accent:${escapeAttr(brand.accent)}"
          data-brand-filter="${escapeAttr(brand.id)}"
        >
          ${brandLogo(brand)}
          <strong class="${brand.logo ? "brand-chip-name" : ""}">${escapeHtml(brand.name)}</strong>
        </button>
      `;
    })
    .join("");

  return `
    <div class="logo-strip" aria-label="فلتر البراند">
      <button type="button" class="logo-chip category-chip has-icon all ${state.phoneBrand === "all" ? "active" : ""}" data-brand-filter="all">
        ${categoryLogo("all")}
        <strong>الكل</strong>
      </button>
      ${chips}
    </div>
  `;
}

function categoryIcon(categoryId) {
  const icons = {
    all: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>`,
    offers: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7M3 7h18v5H3zM12 21V7M12 7H7.5A2.5 2.5 0 1 1 10 4.5L12 7zM12 7h4.5A2.5 2.5 0 1 0 14 4.5L12 7z"/></svg>`,
    chargers: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v5M16 3v5M7 8h10v5a5 5 0 0 1-10 0zM12 18v3"/></svg>`,
    audio: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13a7 7 0 0 1 14 0M5 13v4a3 3 0 0 0 3 3h1v-7H5zM19 13v4a3 3 0 0 1-3 3h-1v-7h4z"/></svg>`,
    powerbanks: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6h9a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM19 10h2v4h-2M9 10v4M12 9l-2 4h3l-1 3"/></svg>`,
    watches: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l1 4H8zM8 17h8l-1 4H9zM7 9a5 5 0 0 1 10 0v6a5 5 0 0 1-10 0z"/></svg>`,
    cases: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM10 6h4"/></svg>`,
    screen: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-5"/></svg>`
  };
  return icons[categoryId] || icons.all;
}

function categoryImageSource(categoryId) {
  if (!categoryId || categoryId === "all" || categoryId === "offers") return "";
  const categoryProduct = customerProducts().find((product) =>
    product.type === "accessory" &&
    product.category === categoryId &&
    (product.image || product.image2)
  );
  return categoryProduct?.image || categoryProduct?.image2 || fallbackImages.accessory[categoryId] || "";
}

function categoryLogo(categoryId) {
  if (categoryId !== "all" && categoryId !== "offers") return "";
  const image = categoryImageSource(categoryId);
  if (image) {
    return `
      <span class="category-icon category-image">
        <img src="${escapeAttr(image)}" alt="" loading="lazy">
      </span>
    `;
  }
  return `<span class="category-icon">${categoryIcon(categoryId)}</span>`;
}

function screenSectionButtonLabel(coverage) {
  const compactLabels = {
    "اسكرينة شاشة": "شاشة",
    "اسكرينة ظهر": "ظهر",
    "اسكرينة شاشة + ظهر": "شاشة + ظهر"
  };
  return compactLabels[coverage] || coverage;
}

function accessorySectionOptions(categoryId, compactLabels = false) {
  if (categoryId === "screen") {
    return screenCoverageOptions().map((coverage) => ({
      value: coverage,
      label: compactLabels ? screenSectionButtonLabel(coverage) : coverage
    }));
  }

  const sections = {
    chargers: [
      { value: "all", label: "كل الشواحن" },
      { value: "شاحن كامل (رأس + وصلة)", label: "شاحن كامل" },
      { value: "وصلة شاحن", label: "وصلات" },
      { value: "رأس شاحن", label: "رأس شاحن" }
    ],
    audio: [
      { value: "all", label: "كل السماعات" },
      { value: "سماعات سلك", label: "سماعات سلك" },
      { value: "Airbuds", label: "Airbuds" },
      { value: "سماعات رقبة", label: "سماعات رقبة" },
      { value: "headphones", label: "Headphones" }
    ]
  };
  return sections[categoryId] || [];
}

function accessorySectionLabel() {
  const options = accessorySectionOptions(state.accessoryCategory);
  if (!options.length || state.accessorySection === "all") return "";
  return options.find((option) => option.value === state.accessorySection)?.label || "";
}

function renderCategoryStrip() {
  const chips = orderedCategories()
    .map((category) => {
      const active = state.accessoryCategory === category.id ? "active" : "";
      const hasIcon = category.id === "all" || category.id === "offers" ? "has-icon" : "";
      return `
        <button
          type="button"
          class="logo-chip category-chip ${hasIcon} ${active}"
          style="--accent:${escapeAttr(category.accent)}"
          data-category-filter="${escapeAttr(category.id)}"
        >
          ${categoryLogo(category.id)}
          <strong>${escapeHtml(accessoryCategoryName(category.id))}</strong>
        </button>
      `;
    })
    .join("");

  return `
    <div class="logo-strip category-strip" aria-label="فلتر الأصناف">
      <button type="button" class="logo-chip category-chip has-icon all ${state.accessoryCategory === "all" ? "active" : ""}" data-category-filter="all">
        ${categoryLogo("all")}
        <strong>الكل</strong>
      </button>
      <button type="button" class="logo-chip category-chip has-icon offers ${state.accessoryCategory === "offers" ? "active" : ""}" style="--accent:#f97316" data-category-filter="offers">
        ${categoryLogo("offers")}
        <strong>العروض</strong>
      </button>
      ${chips}
    </div>
    ${state.accessoryCategory === "screen" ? renderScreenCustomerControls() : renderAccessorySectionStrip()}
  `;
}

function renderScreenCustomerControls() {
  const brandButtons = orderedBrands()
    .map((brand) => {
      const active = state.accessoryScreenBrand === brand.name ? "active" : "";
      return `
        <button
          type="button"
          class="logo-chip screen-brand-chip ${active}"
          style="--accent:${escapeAttr(brand.accent)}"
          data-accessory-screen-brand="${escapeAttr(brand.name)}"
        >
          ${brandLogo(brand)}
          <strong class="${brand.logo ? "brand-chip-name" : ""}">${escapeHtml(brand.name)}</strong>
        </button>
      `;
    })
    .join("");

  return `
    <div class="logo-strip screen-brand-strip" aria-label="فلتر براند الهاتف للاسكرينات">
      ${brandButtons}
    </div>
    ${state.accessoryScreenBrand ? renderAccessorySectionStrip() : ""}
  `;
}

function renderAccessorySectionStrip() {
  const sections = accessorySectionOptions(state.accessoryCategory, true);
  if (!sections.length) return "";
  return `
    <div class="subcategory-strip" aria-label="فلتر الأقسام">
      ${sections
        .map((section) => `
          <button
            type="button"
            class="section-chip ${state.accessorySection === section.value ? "active" : ""}"
            data-accessory-section="${escapeAttr(section.value)}"
          >
            ${escapeHtml(section.label)}
          </button>
        `)
        .join("")}
    </div>
  `;
}

function phoneMatches(product) {
  const min = Number(state.phonePriceMin);
  const max = Number(state.phonePriceMax);
  const query = state.phoneSearch.trim().toLowerCase();
  if (state.phoneCondition !== "all" && product.condition !== state.phoneCondition) return false;
  if (state.phoneBrand !== "all" && product.brand !== state.phoneBrand) return false;
  if (query && !phoneSearchText(product).includes(query)) return false;
  if (state.phonePriceMin && product.price < min) return false;
  if (state.phonePriceMax && product.price > max) return false;
  return true;
}

function phoneSearchText(product) {
  return [
    product.name,
    brandById(product.brand).name,
    phoneVersionLine(product),
    formatPrice(product.price),
    conditionText(product.condition),
    availabilityText(product.availability),
    ...Object.entries(product.specs || {}).flat()
  ]
    .join(" ")
    .toLowerCase();
}

function accessoryMatches(product) {
  const min = Number(state.accessoryPriceMin);
  const max = Number(state.accessoryPriceMax);
  const query = state.accessorySearch.trim().toLowerCase();
  if (query && !accessorySearchText(product).includes(query)) return false;
  if (state.accessoryCategory === "offers" && !productHasDiscount(product)) return false;
  if (state.accessoryCategory === "offers") {
    if (state.accessoryPriceMin && product.price < min) return false;
    if (state.accessoryPriceMax && product.price > max) return false;
    return true;
  }
  if (state.accessoryCategory === "all" && product.category === "screen") return false;
  if (state.accessoryCategory !== "all" && product.category !== state.accessoryCategory) return false;
  if (state.accessoryCategory === "screen") {
    if (state.accessoryScreenBrand && screenPhoneBrand(product) !== state.accessoryScreenBrand) return false;
    if (state.accessorySection && state.accessorySection !== "all" && screenCoverage(product) !== state.accessorySection) return false;
  }
  if (state.accessoryCategory === "chargers" && state.accessorySection !== "all" && chargerKind(product) !== state.accessorySection) return false;
  if (state.accessoryCategory === "audio" && state.accessorySection !== "all" && audioKind(product) !== state.accessorySection) return false;
  if (state.accessoryPriceMin && product.price < min) return false;
  if (state.accessoryPriceMax && product.price > max) return false;
  return true;
}

function accessorySearchText(product) {
  return [
    product.name,
    categoryById(product.category).name,
    accessorySummaryLine(product),
    formatPrice(product.price),
    availabilityText(product.availability),
    ...Object.entries(product.specs || {}).flat()
  ]
    .join(" ")
    .toLowerCase();
}

function renderSocialCards() {
  const links = settings().socialLinks.filter((link) =>
    link.enabled &&
    (link.id === "gmail" ? isValidEmail(link.url) : isValidHttpUrl(link.url))
  );
  return links
    .map((link) => {
      const meta = socialMeta[link.id] || { label: link.platform || link.id, className: "generic" };
      const isGmail = link.id === "gmail";
      const href = isGmail ? `mailto:${link.url}` : link.url;
      const cardContent = `
        <span class="social-card-copy">
          <strong>${escapeHtml(meta.label)}</strong>
          <small>${isGmail ? "إرسال بريد" : "افتح الصفحة"}</small>
        </span>
        <span class="social-icon ${escapeAttr(meta.className)}">${socialIcon(link.id)}</span>
      `;
      return `
        <a class="social-card ${escapeAttr(meta.className)}" href="${escapeAttr(href)}" ${isGmail ? "" : 'target="_blank" rel="noopener"'} data-entry-animation="social-card">
          ${cardContent}
        </a>
      `;
    })
    .join("");
}

function renderContactCards() {
  const phoneRows = settings().contactRows.filter((row) => row.type === "phone" && row.enabled && row.value);
  const addressRow = contactRow("address");
  const mapRow = contactRow("mapUrl");
  const address = addressRow?.enabled ? addressRow.value : "";
  const mapUrl = mapRow?.enabled ? mapRow.value : "";
  const cards = [
    ...phoneRows.map((row) => {
      const href = phoneHref(row.value);
      return `
        <a class="contact-card" href="${escapeAttr(href)}">
          <span>${escapeHtml(row.label)}</span>
          <strong dir="ltr">${escapeHtml(row.value)}</strong>
        </a>
      `;
    }),
    address
      ? `
        <div class="contact-card wide">
          <span>العنوان</span>
          <strong>${escapeHtml(address)}</strong>
        </div>
      `
      : "",
    isValidHttpUrl(mapUrl)
      ? `
        <a class="contact-card map-card" href="${escapeAttr(mapUrl)}" target="_blank" rel="noopener">
          <span>الموقع الجغرافي</span>
          <strong>فتح الخريطة</strong>
        </a>
      `
      : ""
  ].filter(Boolean);

  return cards.length ? `<div class="contact-grid">${cards.join("")}</div>` : "";
}

function timeToMinutes(value) {
  const match = String(value || "").match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  return (Number(match[1]) * 60) + Number(match[2]);
}

function workingDayForDate(date) {
  return settings().workingHours.find((row) => Number(row.day) === date.getDay()) || defaultSettings.workingHours[date.getDay()];
}

function isOpenAt(date, schedule) {
  const open = timeToMinutes(schedule?.opensAt);
  const close = timeToMinutes(schedule?.closesAt);
  if (open === null || close === null || open === close) return false;
  const now = (date.getHours() * 60) + date.getMinutes();
  return close > open
    ? now >= open && now < close
    : now >= open || now < close;
}

function branchStatus() {
  const config = settings().branchStatus || defaultSettings.branchStatus;
  if (config.mode === "manual") return config.manualStatus || "closed";
  return isOpenAt(new Date(), workingDayForDate(new Date())) ? "open" : "closed";
}

function branchStatusFromForm(form) {
  const mode = form?.elements?.branchMode?.value || "auto";
  const manualStatus = form?.elements?.manualStatus?.value || "open";
  if (mode === "manual") return manualStatus;

  const today = new Date().getDay();
  const schedule = {
    opensAt: form?.elements?.[`opensAt:${today}`]?.value,
    closesAt: form?.elements?.[`closesAt:${today}`]?.value
  };
  return isOpenAt(new Date(), schedule) ? "open" : "closed";
}

function branchStatusMeta(status = branchStatus()) {
  const meta = {
    open: { label: "مفتوح الآن", note: "الفرع متاح لاستقبال العملاء", className: "open" },
    closed: { label: "مغلق الآن", note: "راجع مواعيد العمل بالأسفل", className: "closed" },
    temporary: { label: "مغلق مؤقتا", note: "سيتم تحديث الحالة عند العودة", className: "temporary" }
  };
  return meta[status] || meta.closed;
}

function formatScheduleDate(date) {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function formatTimeAmPm(value) {
  const minutes = timeToMinutes(value);
  if (minutes === null) return "--";
  const hours24 = Math.floor(minutes / 60);
  const minutesPart = String(minutes % 60).padStart(2, "0");
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${minutesPart} ${suffix}`;
}

function renderWorkingHours() {
  const now = new Date();
  const status = branchStatusMeta();
  const isExpanded = Boolean(state.showWorkingHours);
  const rows = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setDate(now.getDate() + index);
    const schedule = workingDayForDate(date);
    const isToday = index === 0;
    return `
      <tr class="${isToday ? "is-today" : ""}">
        <td>
          <strong>${escapeHtml(schedule.label)}</strong>
          <span>${formatScheduleDate(date)}</span>
        </td>
        <td>
          <div class="working-hours-time">
            <span><small>من</small><strong dir="ltr">${formatTimeAmPm(schedule.opensAt)}</strong></span>
            <span><small>إلى</small><strong dir="ltr">${formatTimeAmPm(schedule.closesAt)}</strong></span>
          </div>
        </td>
      </tr>
    `;
  }).join("");

  return `
    <section class="home-section hours-section">
      <div class="section-title">
        <p class="eyebrow">مواعيدنا</p>
        <h2>مواعيد العمل</h2>
      </div>
      <div class="branch-status-card ${escapeAttr(status.className)}">
        <span>المركز ${escapeHtml(status.label)}</span>
        <strong>${escapeHtml(status.note)}</strong>
      </div>
      <button
        type="button"
        class="working-hours-toggle"
        data-working-hours-toggle
        aria-expanded="${isExpanded ? "true" : "false"}"
      >
        ${isExpanded ? "إخفاء جدول المواعيد" : "عرض جدول المواعيد"}
      </button>
      <div class="working-hours-card ${isExpanded ? "" : "is-collapsed"}" ${isExpanded ? "" : "hidden"}>
        <table class="working-hours-table">
          <thead>
            <tr>
              <th>اليوم</th>
              <th>مواعيد العمل</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
  `;
}

function loadHomeEntryAnimation() {
  if (state.route === "admin") return;
  const cssHref = "/styles/home-entry-animation.css?v=20260716-01";
  const scriptSrc = "/js/home-entry-animation.js?v=20260716-01";

  if (!document.querySelector('link[data-home-entry-animation]')) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = cssHref;
    link.dataset.homeEntryAnimation = "true";
    document.head.appendChild(link);
  }

  const play = () => {
    window.EasyFixHomeEntryAnimation?.play?.();
  };

  const existingScript = document.querySelector("script[data-home-entry-animation]");
  if (existingScript) {
    window.requestAnimationFrame(play);
    return;
  }

  const script = document.createElement("script");
  script.src = scriptSrc;
  script.defer = true;
  script.dataset.homeEntryAnimation = "true";
  script.addEventListener("load", play, { once: true });
  document.body.appendChild(script);
}

function renderHome() {
  const visibleProducts = customerProducts();
  const phones = visibleProducts.filter((product) => product.type === "phone").length;
  const accessories = visibleProducts.filter((product) => product.type === "accessory").length;
  const available = visibleProducts.filter((product) => product.availability !== "unavailable").length;
  const socialCards = renderSocialCards();
  const contactCards = renderContactCards();

  app.innerHTML = `
    <section class="home-hero">
      <img class="home-hero-bg" src="/assets/easy-fix-home-bg-original.jpg" alt="" aria-hidden="true" data-entry-animation="hero-image">
      <div class="home-hero-center" data-entry-animation="hero-content">
        <img class="home-logo" src="/assets/easy-fix-logo.svg" alt="Easy-Fix">
        <p class="home-caption">
          مركز صيانة هواتف واكسسوارات بخبرة مهندسين متخصصين، تشخيص دقيق، قطع مناسبة، وحلول عملية تحافظ على جهازك وتختصر عليك وقتك.
        </p>
        <div class="home-actions" data-entry-animation="hero-actions">
          <a class="primary-btn" href="/phones" data-link>تصفح الهواتف</a>
          <a class="ghost-btn" href="/accessories" data-link>الاكسسوارات</a>
        </div>
      </div>
      <div class="hero-metrics" aria-label="ملخص المتجر">
        <span><strong>${phones}</strong> هاتف</span>
        <span><strong>${accessories}</strong> اكسسوار</span>
        <span><strong>${available}</strong> متاح</span>
      </div>
    </section>

    ${renderWorkingHours()}

    ${socialCards ? `
      <section class="home-section social-section">
        <div class="section-title">
          <p class="eyebrow">تابعنا</p>
          <h2>روابط التواصل</h2>
        </div>
        <div class="social-grid">${socialCards}</div>
      </section>
    ` : ""}

    ${contactCards ? `
      <section class="home-section">
        <div class="section-title">
          <p class="eyebrow">تواصل معنا</p>
          <h2>العنوان وأرقام الهواتف</h2>
        </div>
        ${contactCards}
      </section>
    ` : ""}
  `;
  loadHomeEntryAnimation();
}

function renderPhones() {
  const phones = customerProducts().filter((product) => product.type === "phone");
  const filtered = orderedPhoneProducts(phones.filter(phoneMatches));
  const selectedBrand = state.phoneBrand === "all" ? "كل الهواتف" : brandById(state.phoneBrand).name;

  app.innerHTML = `
    <section class="page-head">
      <div>
        <p class="eyebrow">الهواتف</p>
        <h1>${escapeHtml(selectedBrand)}</h1>
      </div>
      <span class="count-badge"><strong>${filtered.length}</strong> منتج</span>
    </section>

    <section class="filter-band">
      <form class="filters" data-filter-form="phones">
        <fieldset>
          <legend>حالة الجهاز</legend>
          <div class="segmented">
            <button type="button" class="${state.phoneCondition === "all" ? "active" : ""}" data-condition="all">الكل</button>
            <button type="button" class="${state.phoneCondition === "new" ? "active" : ""}" data-condition="new">جديد</button>
            <button type="button" class="${state.phoneCondition === "used" ? "active" : ""}" data-condition="used">مستعمل</button>
          </div>
        </fieldset>
        <label class="filter-search-field">
          <span>بحث</span>
          <input name="search" type="search" value="${escapeAttr(state.phoneSearch)}">
        </label>
        <label>
          <span>السعر من</span>
          <input name="min" inputmode="numeric" type="number" min="0" value="${escapeAttr(state.phonePriceMin)}">
        </label>
        <label>
          <span>السعر إلى</span>
          <input name="max" inputmode="numeric" type="number" min="0" value="${escapeAttr(state.phonePriceMax)}">
        </label>
        <div class="filter-actions">
          <button type="submit" class="primary-btn">تطبيق</button>
          <button type="button" class="ghost-btn" data-clear-phone-filters>مسح</button>
        </div>
      </form>
      ${renderBrandStrip()}
    </section>

    ${filtered.length ? `<section class="product-grid">${filtered.map(productCard).join("")}</section>` : emptyProducts("لا توجد هواتف بهذه الفلاتر")}
  `;
}

function renderAccessories() {
  const accessories = customerProducts().filter((product) => product.type === "accessory");
  const filtered = orderedAccessoryProducts(accessories.filter(accessoryMatches));
  const isScreenView = state.accessoryCategory === "screen";
  const sectionLabel = accessorySectionLabel();
  const selectedCategory = sectionLabel || (
    state.accessoryCategory === "all"
      ? "كل الاكسسوارات"
      : state.accessoryCategory === "offers"
        ? "العروض"
        : accessoryCategoryName(state.accessoryCategory)
  );
  const emptyMessage = isScreenView
    ? "لا توجد اسكرينات بهذه الفلاتر"
    : "لا توجد اكسسوارات بهذه الفلاتر";

  app.innerHTML = `
    <section class="page-head">
      <div>
        <p class="eyebrow">الاكسسوارات</p>
        <h1>${escapeHtml(selectedCategory)}</h1>
      </div>
      <span class="count-badge"><strong>${filtered.length}</strong> منتج</span>
    </section>

    <section class="filter-band">
      <form class="filters accessory-filters" data-filter-form="accessories">
        <label class="filter-search-field">
          <span>بحث</span>
          <input name="search" type="search" value="${escapeAttr(state.accessorySearch)}">
        </label>
        <div class="price-filter-pair">
          <label>
            <span>السعر من</span>
            <input name="min" inputmode="numeric" type="number" min="0" value="${escapeAttr(state.accessoryPriceMin)}">
          </label>
          <label>
            <span>السعر إلى</span>
            <input name="max" inputmode="numeric" type="number" min="0" value="${escapeAttr(state.accessoryPriceMax)}">
          </label>
        </div>
        <div class="filter-actions">
          <button type="submit" class="primary-btn">تطبيق</button>
          <button type="button" class="ghost-btn" data-clear-accessory-filters>مسح</button>
        </div>
      </form>
      ${renderCategoryStrip()}
    </section>

    ${filtered.length ? `<section class="product-grid">${filtered.map(productCard).join("")}</section>` : emptyProducts(emptyMessage)}
  `;

  const screenProducts = filtered.filter((product) => product.category === "screen");
  const cardProducts = filtered.filter((product) => product.category !== "screen");
  if (screenProducts.length) {
    const productGrid = app.querySelector(".product-grid");
    if (productGrid) {
      const cardGrid = cardProducts.length ? `<section class="product-grid">${cardProducts.map(productCard).join("")}</section>` : "";
      productGrid.outerHTML = isScreenView ? renderScreenCustomerTable(screenProducts) : `${cardGrid}${renderScreenCustomerTable(screenProducts)}`;
    }
  }
}

function renderScreenCustomerTable(products) {
  const orderedCoverages = screenCoverageOptions();
  const groupedCoverages = [
    ...orderedCoverages,
    ...[...new Set(products.map(screenCoverage))].filter((coverage) => !orderedCoverages.includes(coverage))
  ];
  const brandOrder = orderedBrands().map((brand) => brand.name);
  const brandSorter = (a, b) => {
    const first = brandOrder.indexOf(a);
    const second = brandOrder.indexOf(b);
    if (first === -1 && second === -1) return a.localeCompare(b);
    if (first === -1) return 1;
    if (second === -1) return -1;
    return first - second;
  };

  return `
    <section class="screen-list-stack">
      ${groupedCoverages
        .map((coverage) => {
          const groupProducts = products.filter((product) => screenCoverage(product) === coverage);
          const groupBrands = [...new Set(groupProducts.map(screenPhoneBrand))].sort(brandSorter);
          if (!groupProducts.length) return "";
          return `
            <section class="screen-list-card">
              <div class="screen-list-head">
                <strong>${escapeHtml(coverage)}</strong>
              </div>
              <div class="screen-brand-tables">
                ${groupBrands.map((brand) => {
                  const brandProducts = groupProducts.filter((product) => screenPhoneBrand(product) === brand);
                  return `
                    <section class="screen-brand-table-card">
                      <header>
                        <strong>${escapeHtml(brand)}</strong>
                        <span>${brandProducts.length} موديل</span>
                      </header>
                      <div class="screen-table-wrap">
                        <table class="screen-products-table">
                          <thead>
                            <tr>
                              <th>الجهاز</th>
                              <th>البراند</th>
                              <th>النوع</th>
                              <th>التوفر</th>
                              <th>بعد الخصم</th>
                              <th>قبل الخصم</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${brandProducts.map((product) => `
                              <tr>
                                <td><strong>${escapeHtml(screenPhoneModel(product))}</strong></td>
                                <td>${escapeHtml(screenProtectorBrand(product))}</td>
                                <td>${escapeHtml(screenProtectionType(product))}</td>
                                <td><span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span></td>
                                ${screenTablePriceCells(product)}
                              </tr>
                            `).join("")}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  `;
                }).join("")}
              </div>
            </section>
          `;
        })
        .join("")}
    </section>
  `;
}

function repairBrandRows() {
  return settings().repairBrands
    .filter((row) => row.enabled)
    .map((row) => brandById(row.id))
    .filter((brand) => brand && brand.id);
}

function renderMaintenanceTabs() {
  return `
    <div class="maintenance-tabs" role="tablist" aria-label="أقسام الصيانة">
      <button type="button" class="${state.maintenanceTab === "services" ? "active" : ""}" data-maintenance-tab="services">الخدمات المتاحة</button>
      <button type="button" class="${state.maintenanceTab === "parts" ? "active" : ""}" data-maintenance-tab="parts">قطع الغيار</button>
    </div>
  `;
}

function renderMaintenanceServices() {
  const services = settings().repairServices.filter((service) => service.enabled);
  const brands = repairBrandRows();

  return `
    <section class="maintenance-overview">
      <article class="maintenance-panel service-panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">الخدمات</p>
            <h2>الخدمات المتاحة</h2>
          </div>
        </div>
        <div class="service-card-grid">
          ${services.length ? services.map((service) => `
            <article class="service-card">
              <span class="service-icon service-check" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-5"/></svg>
              </span>
              <strong>${escapeHtml(service.label)}</strong>
            </article>
          `).join("") : `<p class="muted">لم يتم تفعيل خدمات صيانة حاليا.</p>`}
        </div>
      </article>

      <article class="maintenance-panel brand-panel">
        <div class="panel-head">
          <div>
            <p class="eyebrow">البراندات</p>
            <h2>براندات بنشتغل فيها</h2>
          </div>
        </div>
        <div class="maintenance-brand-grid">
          ${brands.length ? brands.map((brand) => `
            <article class="maintenance-brand-card" style="--accent:${escapeAttr(brand.accent)}">
              ${brandLogo(brand)}
              <strong>${escapeHtml(brand.name)}</strong>
            </article>
          `).join("") : `<p class="muted">لم يتم تفعيل براندات حاليا.</p>`}
        </div>
      </article>
    </section>
  `;
}

function renderMaintenanceParts() {
  return `
    <section class="filter-band maintenance-parts-filter">
      <div class="logo-strip repair-parts-strip" aria-label="أنواع قطع الغيار">
        <button
          type="button"
          class="logo-chip category-chip all ${(state.maintenancePartCategory || "all") === "all" ? "active" : ""}"
          data-maintenance-part-category="all"
        >
          <strong>كل قطع الغيار</strong>
        </button>
        ${repairPartCategories.map((category) => `
          <button
            type="button"
            class="logo-chip category-chip repair-part-chip ${state.maintenancePartCategory === category.id ? "active" : ""}"
            style="--accent:${escapeAttr(category.accent)}"
            data-maintenance-part-category="${escapeAttr(category.id)}"
          >
            <span class="category-icon" aria-hidden="true"></span>
            <strong>${escapeHtml(category.name)}</strong>
          </button>
        `).join("")}
      </div>
    </section>
    ${renderRepairPartCustomerResults()}
  `;
}

function renderRepairPartCustomerResults() {
  const repairParts = customerProducts().filter((product) => product.type === "repairPart");
  const selectedCategory = state.maintenancePartCategory || "all";
  const filtered = selectedCategory === "all"
    ? repairParts
    : repairParts.filter((product) => product.category === selectedCategory);
  const selectedLabel = selectedCategory === "all"
    ? "كل قطع الغيار"
    : repairPartCategoryById(selectedCategory).name;

  return `
    <section class="parts-result-head">
      <span class="count-badge"><strong>${filtered.length}</strong> قطعة</span>
      <h2>${escapeHtml(selectedLabel)}</h2>
    </section>
    ${filtered.length ? renderRepairPartCustomerTables(filtered, selectedCategory) : emptyProducts("لا توجد قطع غيار مطابقة حاليا")}
  `;
}

function repairPartPriceCells(product) {
  return `
    <td class="screen-price-cell after" dir="ltr">${formatPrice(product.price)}</td>
    <td class="screen-price-cell before" dir="ltr">${productHasDiscount(product) ? formatPrice(product.oldPrice) : '<span class="empty-price-line"></span>'}</td>
  `;
}

function renderRepairPartCustomerTable(products) {
  const isBatteryTable = products.some((product) => isBatteryRepairPartCategory(product.category));
  const columns = isBatteryTable
    ? [
        { label: "الجهاز", cell: (product) => `<td><strong>${escapeHtml(repairPartModel(product) || product.name)}</strong></td>` },
        { label: "الخامة", cell: (product) => `<td>${escapeHtml(repairPartBatteryType(product))}</td>` },
        { label: "السعة", cell: (product) => `<td>${escapeHtml(repairPartBatteryCapacity(product))}</td>` },
        { label: "الجودة", cell: (product) => `<td>${escapeHtml(repairPartQuality(product))}</td>` },
        { label: "التوفر", cell: (product) => `<td><span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span></td>` },
        { label: "بعد الخصم", cell: (product) => `<td class="screen-price-cell after" dir="ltr">${formatPrice(product.price)}</td>` },
        { label: "قبل الخصم", cell: (product) => `<td class="screen-price-cell before" dir="ltr">${productHasDiscount(product) ? formatPrice(product.oldPrice) : '<span class="empty-price-line"></span>'}</td>` }
      ]
    : [
        { label: "الجهاز", cell: (product) => `<td><strong>${escapeHtml(repairPartModel(product) || product.name)}</strong></td>` },
        { label: "الجودة", cell: (product) => `<td>${escapeHtml(repairPartQuality(product))}</td>` },
        { label: "التوفر", cell: (product) => `<td><span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span></td>` },
        { label: "بعد الخصم", cell: (product) => `<td class="screen-price-cell after" dir="ltr">${formatPrice(product.price)}</td>` },
        { label: "قبل الخصم", cell: (product) => `<td class="screen-price-cell before" dir="ltr">${productHasDiscount(product) ? formatPrice(product.oldPrice) : '<span class="empty-price-line"></span>'}</td>` }
      ];

  return `
    <div class="screen-table-wrap repair-part-customer-table-wrap">
      <table class="screen-products-table repair-part-customer-table ${isBatteryTable ? "is-battery-table" : "is-basic-table"}">
        <thead>
          <tr>
            ${columns.map((column) => `<th>${column.label}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${products.map((product) => `
            <tr>
              ${columns.map((column) => column.cell(product).replace(/^<td/, `<td data-label="${escapeAttr(column.label)}"`)).join("")}
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderRepairPartCustomerTables(products, selectedCategory = "all") {
  const categories = selectedCategory === "all"
    ? repairPartCategories
    : repairPartCategories.filter((category) => category.id === selectedCategory);
  const brandOrder = orderedBrands().map((brand) => brand.id);
  const brandSorter = (a, b) => {
    const first = brandOrder.indexOf(a);
    const second = brandOrder.indexOf(b);
    if (first === -1 && second === -1) return a.localeCompare(b);
    if (first === -1) return 1;
    if (second === -1) return -1;
    return first - second;
  };

  return `
    <section class="screen-list-stack repair-part-list-stack">
      ${categories.map((category) => {
        const categoryProducts = products.filter((product) => product.category === category.id);
        if (!categoryProducts.length) return "";
        const brandIds = [...new Set(categoryProducts.map((product) => product.brand))].sort(brandSorter);
        return `
          <section class="screen-list-card repair-part-list-card" style="--accent:${escapeAttr(category.accent)}">
            <div class="screen-list-head">
              <strong>${escapeHtml(category.name)}</strong>
            </div>
            <div class="screen-brand-tables repair-part-brand-tables">
              ${brandIds.map((brandId) => {
                const brand = brandById(brandId);
                const brandProducts = categoryProducts.filter((product) => product.brand === brandId);
                return `
                  <section class="screen-brand-table-card repair-part-brand-card" style="--accent:${escapeAttr(brand.accent)}">
                    <header>
                      <strong>${escapeHtml(brand.name)}</strong>
                      <span>${brandProducts.length} موديل</span>
                    </header>
                    ${renderRepairPartCustomerTable(brandProducts)}
                  </section>
                `;
              }).join("")}
            </div>
          </section>
        `;
      }).join("")}
    </section>
  `;
}

function renderMaintenance() {
  const isParts = state.maintenanceTab === "parts";
  app.innerHTML = `
    <section class="page-head maintenance-head">
      <div>
        <p class="eyebrow">الصيانة</p>
        <h1>${isParts ? "قطع الغيار" : "الخدمات المتاحة"}</h1>
      </div>
    </section>
    ${renderMaintenanceTabs()}
    ${isParts ? renderMaintenanceParts() : renderMaintenanceServices()}
  `;
}

function emptyProducts(message) {
  return `
    <section class="empty-state">
      <h2>${escapeHtml(message)}</h2>
      <p>غير الفلتر أو أضف منتجات جديدة من لوحة الإدارة.</p>
    </section>
  `;
}

function renderLogin() {
  return `
    ${adminShellHeader(false)}
    <section class="admin-login">
      <form class="admin-panel login-panel" data-login-form>
        <p class="eyebrow">الإدارة</p>
        <h1>تسجيل الدخول</h1>
        <label>
          <span>اسم المستخدم</span>
          <input name="username" type="text" autocomplete="username" required value="admin">
        </label>
        <label>
          <span>كلمة المرور</span>
          <input name="password" type="password" autocomplete="current-password" required>
        </label>
        <button class="primary-btn wide" type="submit">دخول</button>
      </form>
    </section>
  `;
}

function adminShellHeader(showActions = true) {
  return `
    <header class="admin-shell-header">
      <a class="brand" href="/admin" data-link>
        <img class="brand-logo-mark" src="/assets/easy-fix-logo.svg" alt="Easy-Fix">
        <span class="brand-copy">
          <strong>Easy-Fix Admin</strong>
          <small>لوحة تحكم خاصة</small>
        </span>
      </a>
      ${
        showActions
          ? `<div class="admin-shell-actions">
              <a class="ghost-btn" href="/" target="_blank" rel="noopener">عرض المتجر</a>
              <button type="button" class="logout-btn" data-logout>خروج</button>
            </div>`
          : `<a class="ghost-btn" href="/" target="_blank" rel="noopener">عرض المتجر</a>`
      }
    </header>
  `;
}

function adminTabs() {
  return `
    <div class="admin-nav-shell">
      <button type="button" class="admin-nav-toggle" data-admin-nav-toggle aria-controls="admin-primary-tabs" aria-expanded="false">☰</button>
      <button type="button" class="admin-nav-backdrop" data-admin-nav-close aria-label="إغلاق القائمة"></button>
      <div class="admin-tabs" id="admin-primary-tabs" role="tablist" aria-label="أقسام الإدارة">
        <button type="button" class="admin-nav-close" data-admin-nav-close aria-label="إغلاق القائمة">×</button>
        <button type="button" class="${state.adminSection === "home" ? "active" : ""}" data-admin-section="home">إدارة الصفحة الرئيسية</button>
        <button type="button" class="${state.adminSection === "catalog" ? "active" : ""}" data-admin-section="catalog">إدارة الهواتف والاكسسوارات</button>
        <button type="button" class="${state.adminSection === "repair" ? "active" : ""}" data-admin-section="repair">إدارة الصيانة وقطع الغيار</button>
      </div>
    </div>
  `;
}

function setAdminNavOpen(open) {
  document.body.classList.toggle("admin-nav-open", open);
  const toggle = document.querySelector("[data-admin-nav-toggle]");
  if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
  if (open) document.querySelector("#admin-primary-tabs [data-admin-section]")?.focus();
}

function closeAdminNav() {
  setAdminNavOpen(false);
}

function productAdminTabs() {
  return `
    <div class="admin-tabs product-admin-tabs" role="tablist" aria-label="أقسام المنتجات">
      <button type="button" class="${state.adminTab === "phones" ? "active" : ""}" data-admin-tab="phones">الهواتف</button>
      <button type="button" class="${state.adminTab === "accessories" ? "active" : ""}" data-admin-tab="accessories">الاكسسوارات</button>
    </div>
  `;
}

function renderAdminBrandSelector() {
  const brands = orderedBrands()
    .map((brand) => `
      <button
        type="button"
        class="admin-brand-card ${state.adminBrand === brand.id ? "active" : ""}"
        style="--accent:${escapeAttr(brand.accent)}"
        data-admin-brand-select="${escapeAttr(brand.id)}"
        data-catalog-order-item="brand"
        data-catalog-order-id="${escapeAttr(brand.id)}"
        draggable="true"
        aria-label="${escapeAttr(brand.name)}"
        title="${escapeAttr(brand.name)}"
      >
        ${brandLogo(brand)}
      </button>
    `)
    .join("");

  return `
    <section class="admin-panel admin-brand-panel">
      <div class="panel-head compact">
        <div>
          <button type="button" class="eyebrow admin-reset-link" data-admin-phones-reset>الهواتف</button>
          <h2>اختر البراند</h2>
        </div>
        <span class="muted">اختر براند ثم نوع العملية</span>
      </div>
      <div class="admin-brand-grid" data-catalog-order-list="brand">${brands}</div>
    </section>
  `;
}

function renderPhoneActionButtons() {
  const actions = [
    { id: "add", label: "إضافة" },
    { id: "edit", label: "تعديل" },
    { id: "delete", label: "حذف" }
  ];

  return `
    <section class="admin-action-row" aria-label="إجراءات البراند">
      ${actions
        .map((action) => `
          <button
            type="button"
            class="${state.adminPhoneAction === action.id ? "active" : ""} ${action.id === "delete" ? "danger-outline" : ""}"
            data-admin-phone-action="${action.id}"
          >
            ${action.label}
          </button>
        `)
        .join("")}
    </section>
  `;
}

function optionList(values, selected) {
  return values
    .map((value) => `<option value="${escapeAttr(value)}" ${String(selected) === String(value) ? "selected" : ""}>${escapeHtml(value)}</option>`)
    .join("");
}

function numericOptionList(values, selected, suffix = "") {
  return values
    .map((value) => {
      const label = suffix ? `${value} ${suffix}` : String(value);
      return `<option value="${escapeAttr(label)}" ${String(selected) === String(label) ? "selected" : ""}>${escapeHtml(label)}</option>`;
    })
    .join("");
}

function optionMatch(options, rawValue, fallback) {
  const raw = String(rawValue || "");
  return options.find((option) => raw === option) || options.find((option) => raw.includes(option)) || fallback;
}

function warrantyOptions(rawValue = "") {
  const base = [
    "لا يوجد",
    "شهر واحد",
    "شهرين",
    ...Array.from({ length: 8 }, (_, index) => `${index + 3} شهور`),
    "11 شهر",
    "سنة",
    "سنتين",
    "3 سنوات"
  ];
  const raw = String(rawValue || "").trim();
  return raw && !base.includes(raw) ? [raw, ...base] : base;
}

function warrantySelect(name, label, rawValue = "", required = true) {
  const options = warrantyOptions(rawValue);
  const selected = optionMatch(options, rawValue, options[0]);
  return `
    <label>
      <span>${escapeHtml(label)}</span>
      <select name="${escapeAttr(name)}" ${required ? "required" : ""}>${optionList(options, selected)}</select>
    </label>
  `;
}

function storeWarrantyParts(rawValue = "") {
  const raw = String(rawValue || "").trim();
  if (!raw || raw === "لا يوجد") return { amount: "", unit: "لا يوجد" };
  const amount = raw.match(/\d+/)?.[0] || "";
  const unit = raw.includes("سنة") || raw.includes("سن") ? "سنة" : raw.includes("شهر") ? "شهر" : raw.includes("يوم") ? "يوم" : "لا يوجد";
  return {
    amount: unit === "لا يوجد" ? "" : amount,
    unit
  };
}

function storeWarrantyField(rawValue = "") {
  const { amount, unit } = storeWarrantyParts(rawValue);
  const isNone = unit === "لا يوجد";
  return `
    <label class="store-warranty-field" data-store-warranty-field data-unit="${escapeAttr(unit)}">
      <span>ضمان المحل</span>
      <div class="store-warranty-controls">
        <input
          class="store-warranty-number"
          name="storeWarrantyAmount"
          type="number"
          min="1"
          inputmode="numeric"
          ${isNone ? "" : "required"}
          value="${escapeAttr(amount)}"
        >
        <select name="storeWarrantyUnit" data-store-warranty-unit>
          ${optionList(["لا يوجد", "يوم", "شهر", "سنة"], unit)}
        </select>
      </div>
    </label>
  `;
}

function buildStoreWarrantyValue(formData) {
  const unit = String(formData.get("storeWarrantyUnit") || "لا يوجد").trim();
  if (unit === "لا يوجد") return "لا يوجد";
  const amount = String(formData.get("storeWarrantyAmount") || "").trim();
  return amount ? `${amount} ${unit}` : "";
}

function durationParts(rawValue = "") {
  const raw = String(rawValue || "").trim();
  const amount = raw.match(/\d+/)?.[0] || "";
  const unit = raw.includes("يوم") ? "يوم" : "ساعة";
  return { amount, unit };
}

function durationUnitField(rawValue = "") {
  const { amount, unit } = durationParts(rawValue);
  return `
    <label class="store-warranty-field combined-input-field">
      <span>مدة التشغيل</span>
      <div class="store-warranty-controls duration-controls">
        <input
          name="runtimeAmount"
          type="number"
          min="1"
          inputmode="numeric"
          required
          value="${escapeAttr(amount)}"
        >
        <select name="runtimeUnit">
          ${optionList(["ساعة", "يوم"], unit)}
        </select>
      </div>
    </label>
  `;
}

function buildDurationValue(formData) {
  const amount = String(formData.get("runtimeAmount") || "").trim();
  const unit = String(formData.get("runtimeUnit") || "ساعة").trim();
  return amount ? `${amount} ${unit}` : "";
}

function wirelessAudioFields(product = null) {
  const rangeValue = accessoryNumber(product, ["مدى الاتصال", "مسافة الاتصال", "نطاق الاتصال"]);
  const chargingPortOptions = ["USB Type-C", "Lightning", "Micro USB"];
  const chargingPortValue = optionMatch(chargingPortOptions, accessorySpec(product, ["مدخل الشحن"]), "USB Type-C");
  return `
    ${durationUnitField(accessorySpec(product, ["مدة التشغيل", "مدة الاتصال", "مدة الشحن"]))}
    <label class="suffix-field">
      <span>مدى الاتصال</span>
      <div class="suffix-input">
        <input name="connectionRange" type="number" min="0" inputmode="numeric" required value="${escapeAttr(rangeValue)}">
        <b>متر</b>
      </div>
    </label>
    <label>
      <span>مدخل الشحن</span>
      <select name="audioChargingPort" required>${optionList(chargingPortOptions, chargingPortValue)}</select>
    </label>
    <label>
      <span>الألوان المتاحة</span>
      <input name="availableColors" value="${escapeAttr(accessorySpec(product, ["الألوان المتاحة", "الالوان المتاحة", "الألوان", "اللون"]))}">
    </label>
  `;
}

function wirelessWatchFields(product = null) {
  const rangeValue = accessoryNumber(product, ["مدى الاتصال", "مسافة الاتصال", "نطاق الاتصال"]);
  const chargingPortOptions = ["شاحن مغناطيسي", "USB Type-C", "Micro USB"];
  const chargingPortValue = optionMatch(chargingPortOptions, accessorySpec(product, ["مدخل الشحن"]), "شاحن مغناطيسي");
  return `
    <label>
      <span>طريقة الاتصال</span>
      <input disabled value="Bluetooth">
      <input type="hidden" name="watchConnection" value="Bluetooth">
    </label>
    ${durationUnitField(accessorySpec(product, ["مدة التشغيل", "مدة الاتصال", "مدة الشحن"]))}
    <label class="suffix-field">
      <span>مدى الاتصال</span>
      <div class="suffix-input">
        <input name="connectionRange" type="number" min="0" inputmode="numeric" required value="${escapeAttr(rangeValue)}">
        <b>متر</b>
      </div>
    </label>
    <label>
      <span>مدخل الشحن</span>
      <select name="watchChargingPort" required>${optionList(chargingPortOptions, chargingPortValue)}</select>
    </label>
    <label>
      <span>الألوان المتاحة</span>
      <input name="availableColors" value="${escapeAttr(accessorySpec(product, ["الألوان المتاحة", "الالوان المتاحة", "الألوان", "اللون"]))}">
    </label>
  `;
}

function segmentedInput(name, value, options, extraClass = "") {
  return `
    <div class="admin-segmented ${extraClass}" data-segmented-field="${escapeAttr(name)}">
      ${options
        .map((option) => `
          <button
            type="button"
            class="${value === option.value ? "active" : ""} ${option.className || ""}"
            data-field-option="${escapeAttr(name)}"
            data-field-value="${escapeAttr(option.value)}"
          >
            ${escapeHtml(option.label)}
          </button>
        `)
        .join("")}
      <input type="hidden" name="${escapeAttr(name)}" value="${escapeAttr(value)}">
    </div>
  `;
}

function phoneSpec(product, names, fallback = "") {
  return specValue(product || {}, names) || fallback;
}

function exactPhoneSpec(product, key, fallbackNames = [], fallback = "") {
  const specs = product?.specs || {};
  if (Object.prototype.hasOwnProperty.call(specs, key)) return specs[key];
  return fallbackNames.length ? phoneSpec(product, fallbackNames, fallback) : fallback;
}

function cameraNumber(product, key, fallbackNames = []) {
  const value = exactPhoneSpec(product, key, fallbackNames);
  return String(value || "").replace(/[^\d.]/g, "");
}

function renderPhoneForm(mode, product = null) {
  const brand = brandById(product?.brand || state.adminBrand);
  const isEdit = mode === "edit";
  const storageOptions = ["32GB", "64GB", "128GB", "256GB", "512GB", "1TB"];
  const ramOptions = Array.from({ length: 12 }, (_, index) => `${(index + 1) * 2}GB RAM`);
  const androidOptions = Array.from({ length: 9 }, (_, index) => `Android ${index + 8}`);
  const iosOptions = Array.from({ length: 15 }, (_, index) => `iOS ${index + 12}`);
  const osOptions = brand.id === "apple" ? iosOptions : androidOptions;
  const storageValue = optionMatch(storageOptions, phoneSpec(product, ["الذاكرة", "المساحة"]), "128GB");
  const ramValue = optionMatch(ramOptions, phoneSpec(product, ["الرامات", "رام", "الذاكرة"]), "8GB RAM");
  const osValue = optionMatch(osOptions, phoneSpec(product, ["نظام التشغيل"]), brand.id === "apple" ? "iOS 18" : "Android 14");
  const battery = phoneSpec(product, ["البطارية"]).replace(/[^\d]/g, "");
  const screen = phoneSpec(product, ["الشاشة"]).replace(/[^\d.]/g, "");
  const simSlots = phoneSpec(product, ["مدخل الشريحة"], "2").replace(/[^\d]/g, "") || "2";
  const chargingSpeed = phoneSpec(product, ["سرعة الشحن"]).replace(/[^\d]/g, "");
  const chargingPortOptions = ["USB Type-C", "Lightning", "Micro USB", "Mini USB / مدخل دبوس رفيع"];
  const chargingPortValue = optionMatch(chargingPortOptions, phoneSpec(product, ["مدخل الشحن"]), brand.id === "apple" ? "Lightning" : "USB Type-C");
  const eSimValue = phoneSpec(product, ["e-sim", "esim"], "لا يدعم");
  const rearCamera1 = cameraNumber(product, "الكاميرا الخلفية 1", ["الكاميرا الخلفية", "الكاميرا"]);
  const rearCamera2 = cameraNumber(product, "الكاميرا الخلفية 2");
  const rearCamera3 = cameraNumber(product, "الكاميرا الخلفية 3");
  const frontCamera = cameraNumber(product, "الكاميرا الأمامية");
  const availableColors = phoneSpec(product, ["الألوان المتوفرة", "الألوان المتاحة", "الألوان", "اللون"]);

  return `
    <form class="phone-editor" data-product-form="phone" data-form-mode="${mode}">
      <input type="hidden" name="brand" value="${escapeAttr(brand.id)}">
      <input type="hidden" name="image" value="${escapeAttr(product?.image || "")}">
      <input type="hidden" name="removeImage" value="0">
      <input type="hidden" name="image2" value="${escapeAttr(product?.image2 || "")}">
      <input type="hidden" name="removeImage2" value="0">

      <div class="phone-editor-head">
        <div>
          <p class="eyebrow">${escapeHtml(brand.name)}</p>
          <h2>${isEdit ? "تعديل هاتف" : "إضافة هاتف"}</h2>
        </div>
        <button type="button" class="ghost-btn" data-cancel-phone-form>إلغاء</button>
      </div>

      <div class="phone-editor-grid">
        <section class="admin-form-card">
          <div class="form-card-title">
            <h3>بيانات الجهاز</h3>
          </div>

          <div class="form-grid two">
            <label class="full-line">
              <span>حالة الجهاز</span>
              ${segmentedInput("condition", product?.condition || "new", [
                { value: "new", label: "جديد", className: "condition-new" },
                { value: "used", label: "مستعمل", className: "condition-used" }
              ])}
            </label>
            <label class="full-line">
              <span>حالة التوفر</span>
              ${segmentedInput("availability", product?.availability || "available", [
                { value: "available", label: "متوفر", className: "availability-available" },
                { value: "unavailable", label: "غير متوفر", className: "availability-unavailable" }
              ])}
            </label>
            <label class="full-line">
              <span>اسم الجهاز</span>
              <input name="name" required value="${escapeAttr(product?.name || "")}">
            </label>
            ${productImageField("صورة الجهاز 1", "imageFile", "image", "removeImage", product?.image || "", !isEdit)}
            ${productImageField("صورة الجهاز 2", "imageFile2", "image2", "removeImage2", product?.image2 || "")}
            ${priceDiscountFields(product)}
            ${warrantySelect("agentWarranty", "ضمان الوكيل", phoneSpec(product, ["ضمان الوكيل"]))}
            ${storeWarrantyField(phoneSpec(product, ["ضمان المحل"]))}
            <label class="full-line">
              <span>التفاصيل</span>
              <textarea name="description" rows="4">${escapeHtml(product?.description || "")}</textarea>
            </label>
            <label class="full-line">
              <span>الألوان المتوفرة</span>
              <input name="availableColors" value="${escapeAttr(availableColors)}">
            </label>
          </div>
        </section>

        <section class="admin-form-card">
          <div class="form-card-title">
            <h3>مواصفات الجهاز</h3>
          </div>

          <div class="form-grid two">
            <label>
              <span>المعالج</span>
              <input name="processor" required value="${escapeAttr(phoneSpec(product, ["المعالج"]))}">
            </label>
            <label>
              <span>نظام التشغيل</span>
              <select name="os">${optionList(osOptions, osValue)}</select>
            </label>
            <label>
              <span>مساحة التخزين</span>
              <select name="storage">${optionList(storageOptions, storageValue)}</select>
            </label>
            <label>
              <span>الرامات</span>
              <select name="ram">${optionList(ramOptions, ramValue)}</select>
            </label>
            <label>
              <span>الكاميرا الخلفية 1</span>
              <div class="suffix-input">
                <input name="rearCamera1" type="number" min="0" step="0.1" inputmode="decimal" required value="${escapeAttr(rearCamera1)}">
                <b>MP</b>
              </div>
            </label>
            <label>
              <span>الكاميرا الخلفية 2</span>
              <div class="suffix-input">
                <input name="rearCamera2" type="number" min="0" step="0.1" inputmode="decimal" value="${escapeAttr(rearCamera2)}">
                <b>MP</b>
              </div>
            </label>
            <label>
              <span>الكاميرا الخلفية 3</span>
              <div class="suffix-input">
                <input name="rearCamera3" type="number" min="0" step="0.1" inputmode="decimal" value="${escapeAttr(rearCamera3)}">
                <b>MP</b>
              </div>
            </label>
            <label>
              <span>الكاميرا الأمامية</span>
              <div class="suffix-input">
                <input name="frontCamera" type="number" min="0" step="0.1" inputmode="decimal" required value="${escapeAttr(frontCamera)}">
                <b>MP</b>
              </div>
            </label>
            <label>
              <span>البطارية</span>
              <div class="suffix-input">
                <input name="battery" type="number" min="0" inputmode="numeric" required value="${escapeAttr(battery)}">
                <b>مللي أمبير</b>
              </div>
            </label>
            <label>
              <span>الشاشة</span>
              <div class="suffix-input">
                <input name="screen" type="number" min="0" step="0.1" inputmode="decimal" required value="${escapeAttr(screen)}">
                <b>بوصة</b>
              </div>
            </label>
            <label>
              <span>سرعة الشحن</span>
              <div class="suffix-input">
                <input name="chargingSpeed" type="number" min="0" inputmode="numeric" required value="${escapeAttr(chargingSpeed)}">
                <b>W</b>
              </div>
            </label>
            <label>
              <span>مدخل الشحن</span>
              <select name="chargingPort">${optionList(chargingPortOptions, chargingPortValue)}</select>
            </label>
            <label>
              <span>مدخل الشريحة</span>
              <select name="simSlots">${numericOptionList([1, 2], simSlots)}</select>
            </label>
            <label>
              <span>e-sim</span>
              <select name="eSim">${optionList(["يدعم", "لا يدعم"], eSimValue)}</select>
            </label>
          </div>
        </section>
      </div>

      <div class="form-actions end-actions">
        <button class="primary-btn ${isEdit ? "save-edit-btn" : ""}" type="submit" ${isEdit ? "disabled" : ""}>
          ${isEdit ? "حفظ التعديل" : "إضافة المنتج"}
        </button>
      </div>
    </form>
  `;
}

function brandPhones(brandId) {
  return orderedProducts(state.products.filter((product) => product.type === "phone" && product.brand === brandId));
}

function adminPhoneSearchBar() {
  return `
    <section class="admin-phone-search">
      <label>
        <span>بحث داخل الهواتف</span>
        <input name="adminPhoneSearch" type="search" value="${escapeAttr(state.adminPhoneSearch)}" data-admin-phone-search>
      </label>
      ${state.adminPhoneSearch ? `<button type="button" class="ghost-btn" data-clear-admin-phone-search>مسح البحث</button>` : ""}
    </section>
  `;
}

function phoneMatchesAdminSearch(product) {
  const query = state.adminPhoneSearch.trim().toLowerCase();
  if (!query) return true;
  return [
    product.name,
    phoneVersionLine(product),
    formatPrice(product.price),
    conditionText(product.condition),
    availabilityText(product.availability)
  ]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

function phoneMatchesAdminStat(product, statFilter = "all") {
  if (statFilter === "new") return product.condition === "new";
  if (statFilter === "used") return product.condition === "used";
  if (statFilter === "available") return product.availability !== "unavailable";
  if (statFilter === "unavailable") return product.availability === "unavailable";
  return true;
}

function adminPhoneScopedProducts() {
  return state.products
    .filter((product) => product.type === "phone")
    .filter((product) => !state.adminBrand || product.brand === state.adminBrand)
    .filter(phoneMatchesAdminSearch);
}

function adminPhoneStatDefinitions() {
  const products = adminPhoneScopedProducts();
  return [
    {
      id: "all",
      label: "كل الهواتف",
      description: "إجمالي الهواتف",
      count: products.length,
      className: "stat-total"
    },
    {
      id: "new",
      label: "جديد",
      description: "هواتف جديدة",
      count: products.filter((product) => product.condition === "new").length,
      className: "stat-new"
    },
    {
      id: "used",
      label: "مستعمل",
      description: "هواتف مستعملة",
      count: products.filter((product) => product.condition === "used").length,
      className: "stat-used"
    },
    {
      id: "available",
      label: "متوفر",
      description: "جاهز للعرض",
      count: products.filter((product) => product.availability !== "unavailable").length,
      className: "stat-available"
    },
    {
      id: "unavailable",
      label: "غير متوفر",
      description: "غير متاح حاليا",
      count: products.filter((product) => product.availability === "unavailable").length,
      className: "stat-unavailable"
    }
  ];
}

function adminPhoneStatsCards() {
  return `
    <section class="admin-phone-stats" aria-label="إحصائيات الهواتف">
      ${adminPhoneStatDefinitions()
        .map((stat) => `
          <article class="admin-stat-card ${stat.className}">
            <button type="button" data-admin-phone-stat="${escapeAttr(stat.id)}">${escapeHtml(stat.label)}</button>
            <strong>${stat.count}</strong>
            <span>${escapeHtml(stat.description)}</span>
          </article>
        `)
        .join("")}
    </section>
  `;
}

function adminPhoneStatById(id) {
  return adminPhoneStatDefinitions().find((stat) => stat.id === id) || adminPhoneStatDefinitions()[0];
}

function renderPhoneTables(action = "", options = {}) {
  const hasAction = action === "edit" || action === "delete";
  const actionLabel = action === "delete" ? "حذف" : "تعديل";
  const statFilter = options.statFilter || "all";
  const brandsToRender = state.adminBrand
    ? orderedBrands().filter((brand) => brand.id === state.adminBrand)
    : orderedBrands();
  const sections = brandsToRender
    .map((brand) => {
      const products = brandPhones(brand.id);
      const searchedProducts = products.filter(phoneMatchesAdminSearch);
      const visibleProducts = searchedProducts.filter((product) => phoneMatchesAdminStat(product, statFilter));
      if (!visibleProducts.length) return "";
      return `
        <section class="brand-table-card">
          <header style="--accent:${escapeAttr(brand.accent)}">
            <div>
              <p>${escapeHtml(brand.name)}</p>
              <strong>${visibleProducts.length}${state.adminPhoneSearch || statFilter !== "all" ? ` من ${searchedProducts.length}` : ""} هاتف</strong>
            </div>
            ${brandLogo(brand)}
          </header>
          <div class="admin-table-wrap">
            <table class="admin-products-table quick-reference-table phone-reference-table ${hasAction ? "has-action" : ""}">
              <thead>
                <tr>
                  <th>البراند</th>
                  <th>اسم الهاتف</th>
                  <th>النسخة</th>
                  <th>التوفر</th>
                  <th>السعر بعد الخصم</th>
                  <th>السعر قبل الخصم</th>
                  ${hasAction ? "<th>الإجراء</th>" : ""}
                  ${productAdminControlHeaders()}
                </tr>
              </thead>
              <tbody data-product-order-list>
                ${visibleProducts
                  .map((product, index) => `
                    <tr data-product-row="${escapeAttr(product.id)}">
                      <td class="brand-cell" data-label="البراند">${escapeHtml(brandById(product.brand).name)}</td>
                      <td class="name-cell" data-label="اسم الهاتف">${productNameLink(product)}</td>
                      <td class="version-cell" data-label="النسخة">${escapeHtml(phoneVersionLine(product) || "-")}</td>
                      <td class="status-cell" data-label="التوفر"><span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span></td>
                      <td class="price-cell" data-label="بعد الخصم">${formatPrice(product.price)}</td>
                      <td class="old-price-cell" data-label="قبل الخصم">${oldPriceCell(product)}</td>
                      ${
                        hasAction
                          ? `<td class="action-cell" data-label="الإجراء">
                              <button
                                type="button"
                                class="${action === "delete" ? "danger-btn" : "ghost-btn"}"
                                data-${action === "delete" ? "delete" : "edit"}-product="${escapeAttr(product.id)}"
                              >
                                ${actionLabel}
                              </button>
                            </td>`
                          : ""
                      }
                      ${productAdminControlCells(product, index)}
                    </tr>
                  `)
                  .join("")}
              </tbody>
            </table>
          </div>
        </section>
      `;
    })
    .join("");

  return sections || (state.adminPhoneSearch || statFilter !== "all" ? `
    <section class="empty-state compact-state">
      <h2>لا توجد نتائج</h2>
      <p>جرّب فلتر آخر أو امسح البحث.</p>
    </section>
  ` : `
    <section class="empty-state compact-state">
      <h2>لا توجد هواتف بعد</h2>
      <p>ابدأ بإضافة هاتف جديد من زر إضافة.</p>
    </section>
  `);
}

function renderAdminPhoneStatsModal(statId) {
  const stat = adminPhoneStatById(statId);
  const brandName = state.adminBrand ? brandById(state.adminBrand).name : "كل البراندات";

  modalRoot.innerHTML = `
    <div class="admin-stats-backdrop" data-admin-stats-backdrop>
      <section class="admin-stats-modal" role="dialog" aria-modal="true" aria-labelledby="admin-stats-title">
        <button class="icon-btn admin-stats-close" type="button" data-admin-stats-close aria-label="إغلاق">×</button>
        <header>
          <div>
            <p class="eyebrow">${escapeHtml(brandName)}</p>
            <h2 id="admin-stats-title">${escapeHtml(stat.label)}</h2>
          </div>
          <strong>${stat.count} هاتف</strong>
        </header>
        <div class="admin-stats-modal-body">
          ${renderPhoneTables("", { statFilter: stat.id })}
        </div>
      </section>
    </div>
  `;
  modalRoot.querySelector(".admin-stats-close")?.focus();
}

function renderAdminPhones() {
  const selectedBrand = state.adminBrand ? brandById(state.adminBrand) : null;
  const editingProduct = state.editingId ? state.products.find((product) => product.id === state.editingId) : null;
  let body = "";

  if (state.adminPhoneAction === "add" && selectedBrand) {
    body = renderPhoneForm("add");
  } else if (state.adminPhoneAction === "edit" && editingProduct) {
    body = renderPhoneForm("edit", editingProduct);
  } else if (state.adminPhoneAction === "edit") {
    body = renderPhoneTables("edit");
  } else if (state.adminPhoneAction === "delete") {
    body = renderPhoneTables("delete");
  } else {
    body = renderPhoneTables();
  }

  return `
    <section class="admin-workspace">
      ${renderAdminBrandSelector()}
      ${renderPhoneActionButtons()}
      ${state.adminPhoneAction === "add" || editingProduct ? "" : adminPhoneSearchBar()}
      ${state.adminPhoneAction === "add" || editingProduct ? "" : adminPhoneStatsCards()}
      ${body}
    </section>
  `;
}

function categoryAccessories(categoryId) {
  return orderedProducts(state.products.filter((product) => product.type === "accessory" && product.category === categoryId));
}

function accessorySpec(product, names, fallback = "") {
  return specValue(product || {}, names) || fallback;
}

function accessoryNumber(product, names) {
  return accessorySpec(product, names).replace(/[^\d.]/g, "");
}

function chargerBrand(product) {
  return accessorySpec(product, ["الماركة", "البراند"], "Others");
}

function chargerKind(product) {
  const kind = accessorySpec(product, ["نوع الشاحن", "نوع المنتج"], "شاحن كامل (رأس + وصلة)");
  const aliases = {
    "شاحن كامل": "شاحن كامل (رأس + وصلة)",
    "وصلة فقط": "وصلة شاحن",
    "رأس شاحن فقط": "رأس شاحن"
  };
  return aliases[kind] || kind;
}

function chargerKindOptions() {
  return ["شاحن كامل (رأس + وصلة)", "وصلة شاحن", "رأس شاحن"];
}

function screenCoverageOptions() {
  return ["اسكرينة شاشة", "اسكرينة ظهر", "اسكرينة شاشة + ظهر"];
}

function screenProtectorBrandOptions() {
  return ["Ghazala", "HD+"];
}

function audioBrand(product) {
  return accessorySpec(product, ["الماركة", "البراند"], "Others");
}

function audioKind(product) {
  const kind = accessorySpec(product, ["نوع السماعة", "نوع المنتج"], "");
  const aliases = {
    "بسلك": "سماعات سلك",
    "سلك": "سماعات سلك",
    "AirPods / TWS": "Airbuds",
    "ايربودز": "Airbuds",
    "سماعة رقبة Bluetooth": "سماعات رقبة",
    "سماعة رقبة": "سماعات رقبة",
    "Headset": "headphones",
    "Headphones": "headphones"
  };
  if (aliases[kind]) return aliases[kind];
  if (kind) return kind;
  const connection = accessorySpec(product, ["طريقة الاتصال", "الاتصال"]);
  return connection.toLowerCase().includes("bluetooth") ? "Airbuds" : "سماعات سلك";
}

function audioKindOptions() {
  return ["سماعات سلك", "Airbuds", "سماعات رقبة", "headphones"];
}

function powerBankBrand(product) {
  return accessorySpec(product, ["الماركة", "البراند"], "Others");
}

function powerBankBrandOptions() {
  return accessoryBrandOptions();
}

function accessorySummaryLine(product) {
  const specs = product.specs || {};
  const value = (names) => accessorySpec(product, names);
  const chargerSummary = chargerKind(product) === "وصلة شاحن"
    ? [
        value(["الماركة", "البراند"]),
        chargerKind(product),
        value(["نوع مدخل الشاحن 1", "مخرج الوصلة 1"]),
        value(["نوع مدخل الشاحن 2", "مخرج الوصلة 2"]),
        value(["طول السلك"])
      ]
    : [
        value(["الماركة", "البراند"]),
        chargerKind(product),
        value(["عدد مداخل الشاحن"]),
        value(["نوع مدخل الشاحن", "نوع المدخل", "المنفذ"]),
        value(["سرعة الشحن", "القدرة"])
      ];
  const lines = {
    chargers: chargerSummary,
    audio: [value(["الماركة", "البراند"]) || audioBrand(product), audioKind(product), value(["طريقة الاتصال", "الاتصال"])],
    powerbanks: [
      value(["الماركة", "البراند"]) || powerBankBrand(product),
      value(["السعة"]),
      value(["عدد المداخل"]),
      value(["الشحن المغناطيسى", "الشحن المغناطيسي"])
    ],
    watches: [value(["الماركة", "البراند"]), value(["طريقة الاتصال", "الاتصال"]), value(["مدة التشغيل"])],
    cases: [value(["براند الهاتف"]), value(["موديل الهاتف", "التوافق"]), value(["الخامة"]), value(["اللون"])],
    screen: [value(["براند الهاتف"]), value(["موديل الهاتف", "التوافق"]), value(["نوع الحماية", "النوع"])],
    others: [value(["نوع الاكسسوار"]), value(["الماركة", "البراند"]), value(["التوافق"])]
  };
  const summaryLimit = ["chargers", "powerbanks"].includes(product.category) ? 5 : 3;
  const summary = (lines[product.category] || Object.values(specs)).filter(Boolean).slice(0, summaryLimit);
  return summary.join(" / ");
}

function renderAdminCategorySelector() {
  const categories = orderedCategories()
    .map((category) => `
      <button
        type="button"
        class="admin-category-card ${state.adminCategory === category.id ? "active" : ""}"
        style="--accent:${escapeAttr(category.accent)}"
        data-admin-category-select="${escapeAttr(category.id)}"
        data-catalog-order-item="category"
        data-catalog-order-id="${escapeAttr(category.id)}"
        draggable="true"
      >
        <span class="category-card-accent" aria-hidden="true"></span>
        <strong>${escapeHtml(category.name)}</strong>
      </button>
    `)
    .join("");

  return `
    <section class="admin-panel admin-brand-panel">
      <div class="panel-head compact">
        <div>
          <button type="button" class="eyebrow admin-reset-link" data-admin-accessories-reset>الاكسسوارات</button>
          <h2>اختر الصنف</h2>
        </div>
        <span class="muted">اختار صنف ثم نوع العملية</span>
      </div>
      <div class="admin-category-grid" data-catalog-order-list="category">${categories}</div>
    </section>
  `;
}

function renderAccessoryActionButtons() {
  const actions = [
    { id: "add", label: "إضافة" },
    { id: "edit", label: "تعديل" },
    { id: "delete", label: "حذف" }
  ];

  return `
    <section class="admin-action-row" aria-label="إجراءات الصنف">
      ${actions
        .map((action) => `
          <button
            type="button"
            class="${state.adminAccessoryAction === action.id ? "active" : ""} ${action.id === "delete" ? "danger-outline" : ""}"
            data-admin-accessory-action="${action.id}"
          >
            ${action.label}
          </button>
        `)
        .join("")}
    </section>
  `;
}

function ensurePhoneAddDefaults() {
  if (!state.adminBrand) {
    state.adminBrand = orderedBrands()[0]?.id || "samsung";
  }
}

function ensureAccessoryAddDefaults() {
  if (!state.adminCategory) {
    state.adminCategory = orderedCategories()[0]?.id || "chargers";
  }

  if (state.adminCategory === "chargers") {
    if (!state.adminChargerKind) state.adminChargerKind = chargerKindOptions()[0];
    if (!state.adminAccessoryBrand) state.adminAccessoryBrand = chargerBrandOptions()[0];
  } else if (state.adminCategory === "audio") {
    if (!state.adminAudioKind) state.adminAudioKind = audioKindOptions()[0];
    if (!state.adminAccessoryBrand) state.adminAccessoryBrand = audioBrandOptions()[0];
  } else if (state.adminCategory === "powerbanks") {
    if (!state.adminAccessoryBrand) state.adminAccessoryBrand = powerBankBrandOptions()[0];
  } else if (state.adminCategory === "cases") {
    if (!state.adminAccessoryBrand) state.adminAccessoryBrand = phoneBrandNameOptions()[0] || "Samsung";
  }
}

function chargerBrandOptions() {
  return accessoryBrandOptions();
}

function brandByName(name) {
  const normalized = String(name || "").trim().toLowerCase();
  return state.brands.find((brand) => brand.name.toLowerCase() === normalized || brand.id.toLowerCase() === normalized);
}

function chargerBrandLogo(name) {
  const brand = brandByName(name);
  if (brand?.logo) return brandLogo(brand);
  return `<span class="charger-logo-text">${escapeHtml(name)}</span>`;
}

function renderChargerControls() {
  if (state.adminCategory !== "chargers") return "";

  const kindButtons = chargerKindOptions()
    .map((kind) => `
      <button
        type="button"
        class="admin-filter-card ${state.adminChargerKind === kind ? "active" : ""}"
        data-admin-charger-kind="${escapeAttr(kind)}"
      >
        ${escapeHtml(kind)}
      </button>
    `)
    .join("");

  const brandButtons = chargerBrandOptions()
    .map((brand) => `
      <button
        type="button"
        class="admin-brand-card charger-brand-card ${state.adminAccessoryBrand === brand ? "active" : ""}"
        data-admin-accessory-brand="${escapeAttr(brand)}"
        aria-label="${escapeAttr(brand)}"
        title="${escapeAttr(brand)}"
      >
        ${chargerBrandLogo(brand)}
      </button>
    `)
    .join("");

  return `
    <section class="admin-panel admin-charger-panel">
      <div class="panel-head compact">
        <div>
          <p class="eyebrow">شواحن + وصلات</p>
          <h2>نوع المنتج</h2>
        </div>
        <span class="muted">اختيار النوع يحدد الإضافة والتعديل والحذف</span>
      </div>
      <div class="admin-filter-grid">${kindButtons}</div>
      <div class="panel-head compact charger-brand-head">
        <div>
          <h2>براند الشاحن</h2>
        </div>
        <button type="button" class="ghost-btn" data-admin-accessory-brand="">كل البراندات</button>
      </div>
      <div class="admin-brand-grid charger-brand-grid">${brandButtons}</div>
    </section>
  `;
}

function audioBrandOptions() {
  return accessoryBrandOptions();
}

function renderAudioControls() {
  if (state.adminCategory !== "audio") return "";

  const kindButtons = audioKindOptions()
    .map((kind) => `
      <button
        type="button"
        class="admin-filter-card ${state.adminAudioKind === kind ? "active" : ""}"
        data-admin-audio-kind="${escapeAttr(kind)}"
      >
        ${escapeHtml(kind)}
      </button>
    `)
    .join("");

  const brandButtons = audioBrandOptions()
    .map((brand) => `
      <button
        type="button"
        class="admin-brand-card charger-brand-card ${state.adminAccessoryBrand === brand ? "active" : ""}"
        data-admin-accessory-brand="${escapeAttr(brand)}"
        aria-label="${escapeAttr(brand)}"
        title="${escapeAttr(brand)}"
      >
        ${chargerBrandLogo(brand)}
      </button>
    `)
    .join("");

  return `
    <section class="admin-panel admin-charger-panel admin-audio-panel">
      <div class="panel-head compact">
        <div>
          <p class="eyebrow">سماعات</p>
          <h2>نوع السماعة</h2>
        </div>
        <span class="muted">اختيار النوع والبراند يفتح الإضافة والتعديل والحذف</span>
      </div>
      <div class="admin-filter-grid">${kindButtons}</div>
      <div class="panel-head compact charger-brand-head">
        <div>
          <h2>براند السماعة</h2>
        </div>
        <button type="button" class="ghost-btn" data-admin-accessory-brand="">كل البراندات</button>
      </div>
      <div class="admin-brand-grid charger-brand-grid">${brandButtons}</div>
    </section>
  `;
}

function renderPowerBankControls() {
  if (state.adminCategory !== "powerbanks") return "";

  const brandButtons = powerBankBrandOptions()
    .map((brand) => `
      <button
        type="button"
        class="admin-brand-card charger-brand-card ${state.adminAccessoryBrand === brand ? "active" : ""}"
        data-admin-accessory-brand="${escapeAttr(brand)}"
        aria-label="${escapeAttr(brand)}"
        title="${escapeAttr(brand)}"
      >
        ${chargerBrandLogo(brand)}
      </button>
    `)
    .join("");

  return `
    <section class="admin-panel admin-charger-panel admin-powerbank-panel">
      <div class="panel-head compact">
        <div>
          <p class="eyebrow">باور بانك</p>
          <h2>براند الباور بانك</h2>
        </div>
        <button type="button" class="ghost-btn" data-admin-accessory-brand="">كل البراندات</button>
      </div>
      <p class="muted">اختيار البراند يفتح الإضافة والتعديل والحذف</p>
      <div class="admin-brand-grid charger-brand-grid">${brandButtons}</div>
    </section>
  `;
}

function renderCaseControls() {
  if (state.adminCategory !== "cases") return "";

  const brandButtons = phoneBrandNameOptions()
    .map((brand) => `
      <button
        type="button"
        class="admin-brand-card charger-brand-card ${state.adminAccessoryBrand === brand ? "active" : ""}"
        data-admin-accessory-brand="${escapeAttr(brand)}"
        aria-label="${escapeAttr(brand)}"
        title="${escapeAttr(brand)}"
      >
        ${chargerBrandLogo(brand)}
      </button>
    `)
    .join("");

  return `
    <section class="admin-panel admin-charger-panel admin-case-panel">
      <div class="panel-head compact">
        <div>
          <p class="eyebrow">جرابات</p>
          <h2>براند الهاتف</h2>
        </div>
        <button type="button" class="ghost-btn" data-admin-accessory-brand="">كل البراندات</button>
      </div>
      <p class="muted">اختار براند الهاتف قبل الإضافة أو التعديل.</p>
      <div class="admin-brand-grid charger-brand-grid">${brandButtons}</div>
    </section>
  `;
}

function renderScreenControls() {
  if (state.adminCategory !== "screen") return "";

  const brandButtons = phoneBrandNameOptions()
    .map((brand) => `
      <button
        type="button"
        class="admin-brand-card charger-brand-card ${state.adminAccessoryBrand === brand ? "active" : ""}"
        data-admin-accessory-brand="${escapeAttr(brand)}"
        aria-label="${escapeAttr(brand)}"
        title="${escapeAttr(brand)}"
      >
        ${chargerBrandLogo(brand)}
      </button>
    `)
    .join("");

  const coverageButtons = screenCoverageOptions()
    .map((coverage) => `
      <button
        type="button"
        class="admin-filter-card ${state.adminScreenCoverage === coverage ? "active" : ""}"
        data-admin-screen-coverage="${escapeAttr(coverage)}"
      >
        ${escapeHtml(coverage)}
      </button>
    `)
    .join("");

  return `
    <section class="admin-panel admin-charger-panel admin-screen-panel">
      <div class="panel-head compact">
        <div>
          <p class="eyebrow">اسكرينات</p>
          <h2>براند الهاتف</h2>
        </div>
        <button type="button" class="ghost-btn" data-admin-accessory-brand="">كل البراندات</button>
      </div>
      <p class="muted">اختار براند الهاتف ثم قسم الاسكرينة قبل الإضافة أو التعديل.</p>
      <div class="admin-brand-grid charger-brand-grid">${brandButtons}</div>
      <div class="panel-head compact charger-brand-head">
        <div>
          <h2>قسم الاسكرينة</h2>
        </div>
        <button type="button" class="ghost-btn" data-admin-screen-coverage="">كل الأقسام</button>
      </div>
      <div class="admin-filter-grid screen-coverage-grid">${coverageButtons}</div>
    </section>
  `;
}

function adminAccessorySearchBar() {
  return `
    <section class="admin-phone-search">
      <label>
        <span>بحث داخل الاكسسوارات</span>
        <input name="adminAccessorySearch" type="search" value="${escapeAttr(state.adminAccessorySearch)}" data-admin-accessory-search>
      </label>
      ${state.adminAccessorySearch ? `<button type="button" class="ghost-btn" data-clear-admin-accessory-search>مسح البحث</button>` : ""}
    </section>
  `;
}

function accessoryMatchesAdminSearch(product) {
  const query = state.adminAccessorySearch.trim().toLowerCase();
  if (!query) return true;
  return [
    product.name,
    categoryById(product.category).name,
    accessorySummaryLine(product),
    formatPrice(product.price),
    availabilityText(product.availability),
    ...Object.entries(product.specs || {}).flat()
  ]
    .join(" ")
    .toLowerCase()
    .includes(query);
}

function accessoryMatchesAdminStat(product, statFilter = "all") {
  if (statFilter === "available") return product.availability !== "unavailable";
  if (statFilter === "unavailable") return product.availability === "unavailable";
  if (statFilter === "offers") return productHasDiscount(product);
  if (statFilter.startsWith("category:")) return product.category === statFilter.replace("category:", "");
  return true;
}

function adminAccessoryScopedProducts() {
  return state.products
    .filter((product) => product.type === "accessory")
    .filter((product) => !state.adminCategory || product.category === state.adminCategory)
    .filter((product) => state.adminCategory !== "chargers" || !state.adminAccessoryBrand || chargerBrand(product) === state.adminAccessoryBrand)
    .filter((product) => state.adminCategory !== "chargers" || !state.adminChargerKind || chargerKind(product) === state.adminChargerKind)
    .filter((product) => state.adminCategory !== "audio" || !state.adminAccessoryBrand || audioBrand(product) === state.adminAccessoryBrand)
    .filter((product) => state.adminCategory !== "audio" || !state.adminAudioKind || audioKind(product) === state.adminAudioKind)
    .filter((product) => state.adminCategory !== "powerbanks" || !state.adminAccessoryBrand || powerBankBrand(product) === state.adminAccessoryBrand)
    .filter((product) => state.adminCategory !== "cases" || !state.adminAccessoryBrand || casePhoneBrand(product) === state.adminAccessoryBrand)
    .filter((product) => state.adminCategory !== "screen" || !state.adminAccessoryBrand || screenPhoneBrand(product) === state.adminAccessoryBrand)
    .filter((product) => state.adminCategory !== "screen" || !state.adminScreenCoverage || screenCoverage(product) === state.adminScreenCoverage)
    .filter(accessoryMatchesAdminSearch);
}

function adminAccessoryStatDefinitions() {
  const products = adminAccessoryScopedProducts();
  if (!state.adminCategory) {
    const stats = [
      {
        id: "all",
        label: "كل الاكسسوارات",
        description: "إجمالي المنتجات",
        count: products.length,
        className: "stat-total"
      }
    ];

    orderedCategories().forEach((category) => {
      stats.push({
        id: `category:${category.id}`,
        label: category.name,
        description: "داخل الصنف",
        count: products.filter((product) => product.category === category.id).length,
        className: "stat-total"
      });
    });

    stats.push({
      id: "offers",
      label: "عروض",
      description: "عليه خصم",
      count: products.filter(productHasDiscount).length,
      className: "stat-used"
    });

    return stats;
  }

  return [
    {
      id: "all",
      label: "كل المنتجات",
      description: "داخل التحديد",
      count: products.length,
      className: "stat-total"
    },
    {
      id: "available",
      label: "متوفر",
      description: "جاهز للعرض",
      count: products.filter((product) => product.availability !== "unavailable").length,
      className: "stat-available"
    },
    {
      id: "unavailable",
      label: "غير متوفر",
      description: "غير متاح حاليا",
      count: products.filter((product) => product.availability === "unavailable").length,
      className: "stat-unavailable"
    },
    {
      id: "offers",
      label: "عروض",
      description: "عليه خصم",
      count: products.filter(productHasDiscount).length,
      className: "stat-used"
    }
  ];
}

function adminAccessoryStatsCards() {
  const stats = adminAccessoryStatDefinitions();
  return `
    <section class="admin-phone-stats admin-accessory-stats" style="--stat-count:${stats.length}" aria-label="إحصائيات الاكسسوارات">
      ${stats
        .map((stat) => `
          <article class="admin-stat-card ${stat.className}">
            <button type="button" data-admin-accessory-stat="${escapeAttr(stat.id)}">${escapeHtml(stat.label)}</button>
            <strong>${stat.count}</strong>
            <span>${escapeHtml(stat.description)}</span>
          </article>
        `)
        .join("")}
    </section>
  `;
}

function adminAccessoryStatById(id) {
  return adminAccessoryStatDefinitions().find((stat) => stat.id === id) || adminAccessoryStatDefinitions()[0];
}

function renderAdminAccessoryStatsModal(statId) {
  const stat = adminAccessoryStatById(statId);
  const categoryName = state.adminCategory ? categoryById(state.adminCategory).name : "كل الاكسسوارات";

  modalRoot.innerHTML = `
    <div class="admin-stats-backdrop" data-admin-stats-backdrop>
      <section class="admin-stats-modal" role="dialog" aria-modal="true" aria-labelledby="admin-accessory-stats-title">
        <button class="icon-btn admin-stats-close" type="button" data-admin-stats-close aria-label="إغلاق">×</button>
        <header>
          <div>
            <p class="eyebrow">${escapeHtml(categoryName)}</p>
            <h2 id="admin-accessory-stats-title">${escapeHtml(stat.label)}</h2>
          </div>
          <strong>${stat.count} منتج</strong>
        </header>
        <div class="admin-stats-modal-body">
          ${renderAccessoryTables("", { statFilter: stat.id })}
        </div>
      </section>
    </div>
  `;
  modalRoot.querySelector(".admin-stats-close")?.focus();
}

function accessoryMatchesChargerScope(product) {
  if (product.category !== "chargers") return true;
  if (state.adminAccessoryBrand && chargerBrand(product) !== state.adminAccessoryBrand) return false;
  if (state.adminChargerKind && chargerKind(product) !== state.adminChargerKind) return false;
  return true;
}

function accessoryMatchesAudioScope(product) {
  if (product.category !== "audio") return true;
  if (state.adminAccessoryBrand && audioBrand(product) !== state.adminAccessoryBrand) return false;
  if (state.adminAudioKind && audioKind(product) !== state.adminAudioKind) return false;
  return true;
}

function accessoryMatchesPowerBankScope(product) {
  if (product.category !== "powerbanks") return true;
  if (state.adminAccessoryBrand && powerBankBrand(product) !== state.adminAccessoryBrand) return false;
  return true;
}

function accessoryMatchesCaseScope(product) {
  if (product.category !== "cases") return true;
  if (state.adminAccessoryBrand && casePhoneBrand(product) !== state.adminAccessoryBrand) return false;
  return true;
}

function orderedAccessoryCategories(categories = state.categories) {
  const orderedIds = orderedCategories().map((category) => category.id);
  return [...categories].sort((a, b) => orderedIds.indexOf(a.id) - orderedIds.indexOf(b.id));
}

function accessoryTableBrand(product) {
  if (product.category === "chargers") return chargerBrand(product);
  if (product.category === "audio") return audioBrand(product);
  if (product.category === "powerbanks") return powerBankBrand(product);
  if (product.category === "cases") return casePhoneBrand(product);
  return accessorySpec(product, ["الماركة", "البراند", "براند الهاتف"], categoryById(product.category).name);
}

function oldPriceCell(product) {
  return productHasDiscount(product)
    ? `<span class="discount-old-price">${formatPrice(product.oldPrice)}</span>`
    : `<span class="empty-price">_____</span>`;
}

function productNameLink(product, label = product.name) {
  return `
    <button type="button" class="admin-product-link" data-open-product="${escapeAttr(product.id)}">
      ${escapeHtml(label)}
    </button>
  `;
}

function productVisibilityCell(product) {
  return `
    <td class="visibility-cell" data-label="الظهور">
      <label class="toggle-check product-visibility-toggle" title="ظهور المنتج للعميل">
        <input
          type="checkbox"
          data-product-visible-toggle="${escapeAttr(product.id)}"
          ${productIsVisible(product) ? "checked" : ""}
          aria-label="ظهور المنتج للعميل"
        >
      </label>
    </td>
  `;
}

function productOrderCell(product, order) {
  return `
    <td class="product-order-cell" data-label="ترتيب الظهور">
      <div class="repair-order-control">
        <span
          class="repair-order-pill product-order-pill"
          role="button"
          tabindex="0"
          draggable="true"
          data-product-order-handle
          aria-label="اسحب لتغيير ترتيب ظهور المنتج"
        >
          <strong class="repair-order-number product-order-number">${escapeHtml(order)}</strong>
          <span class="repair-order-grip" aria-hidden="true">⋮⋮</span>
        </span>
        <span class="product-order-actions" aria-label="تغيير الترتيب">
          <button type="button" class="order-move-btn" data-product-order-move="up" data-product-order-id="${escapeAttr(product.id)}" aria-label="رفع المنتج">↑</button>
          <button type="button" class="order-move-btn" data-product-order-move="down" data-product-order-id="${escapeAttr(product.id)}" aria-label="تنزيل المنتج">↓</button>
        </span>
      </div>
    </td>
  `;
}

function productAdminControlHeaders() {
  return `
    <th>الظهور</th>
    <th>ترتيب الظهور</th>
  `;
}

function productAdminControlCells(product, index) {
  return `${productVisibilityCell(product)}${productOrderCell(product, index + 1)}`;
}

function renderAccessoryQuickTable(products, action = "") {
  const hasAction = action === "edit" || action === "delete";
  const actionLabel = action === "delete" ? "حذف" : "تعديل";
  return `
    <div class="admin-table-wrap">
      <table class="admin-products-table quick-reference-table ${hasAction ? "has-action" : ""}">
        <thead>
          <tr>
            <th>اسم المنتج</th>
            <th>البراند</th>
            <th>التوفر</th>
            <th>السعر بعد الخصم</th>
            <th>السعر قبل الخصم</th>
            ${hasAction ? `<th>الإجراء</th>` : ""}
            ${productAdminControlHeaders()}
          </tr>
        </thead>
        <tbody data-product-order-list>
          ${products
            .map((product, index) => `
              <tr data-product-row="${escapeAttr(product.id)}">
                <td class="name-cell" data-label="اسم المنتج">${productNameLink(product)}</td>
                <td class="brand-cell" data-label="البراند">${escapeHtml(accessoryTableBrand(product))}</td>
                <td class="status-cell" data-label="التوفر"><span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span></td>
                <td class="price-cell" data-label="بعد الخصم">${formatPrice(product.price)}</td>
                <td class="old-price-cell" data-label="قبل الخصم">${oldPriceCell(product)}</td>
                ${
                  hasAction
                    ? `<td class="action-cell" data-label="الإجراء"><button type="button" class="${action === "delete" ? "danger-btn" : "ghost-btn"}" data-${action === "delete" ? "delete" : "edit"}-product="${escapeAttr(product.id)}">${actionLabel}</button></td>`
                    : ""
                }
                ${productAdminControlCells(product, index)}
              </tr>
            `)
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderScreenAdminQuickTable(products, action = "") {
  const hasAction = action === "edit" || action === "delete";
  const actionLabel = action === "delete" ? "حذف" : "تعديل";
  return `
    <div class="admin-table-wrap">
      <table class="admin-products-table quick-reference-table screen-admin-table ${hasAction ? "has-action" : ""}">
        <thead>
          <tr>
            <th>براند الهاتف</th>
            <th>موديل الجهاز</th>
            <th>القسم</th>
            <th>نوع الحماية</th>
            <th>براند الاسكرينة</th>
            <th>التوفر</th>
            <th>السعر بعد الخصم</th>
            <th>السعر قبل الخصم</th>
            ${hasAction ? `<th>الإجراء</th>` : ""}
            ${productAdminControlHeaders()}
          </tr>
        </thead>
        <tbody data-product-order-list>
          ${products
            .map((product, index) => `
              <tr data-product-row="${escapeAttr(product.id)}">
                <td class="brand-cell" data-label="براند الهاتف">${escapeHtml(screenPhoneBrand(product))}</td>
                <td class="name-cell" data-label="موديل الجهاز">${productNameLink(product, screenPhoneModel(product))}</td>
                <td data-label="القسم">${escapeHtml(screenCoverage(product))}</td>
                <td data-label="نوع الحماية">${escapeHtml(screenProtectionType(product))}</td>
                <td data-label="براند الاسكرينة">${escapeHtml(screenProtectorBrand(product))}</td>
                <td class="status-cell" data-label="التوفر"><span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span></td>
                <td class="price-cell" data-label="بعد الخصم">${formatPrice(product.price)}</td>
                <td class="old-price-cell" data-label="قبل الخصم">${oldPriceCell(product)}</td>
                ${
                  hasAction
                    ? `<td class="action-cell" data-label="الإجراء"><button type="button" class="${action === "delete" ? "danger-btn" : "ghost-btn"}" data-${action === "delete" ? "delete" : "edit"}-product="${escapeAttr(product.id)}">${actionLabel}</button></td>`
                    : ""
                }
                ${productAdminControlCells(product, index)}
              </tr>
            `)
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderScreenAdminTable(action = "", statFilter = "all") {
  const products = categoryAccessories("screen");
  const scopedProducts = products
    .filter((product) => !state.adminAccessoryBrand || screenPhoneBrand(product) === state.adminAccessoryBrand)
    .filter((product) => !state.adminScreenCoverage || screenCoverage(product) === state.adminScreenCoverage);
  const searchedProducts = scopedProducts.filter(accessoryMatchesAdminSearch);
  const visibleProducts = searchedProducts.filter((product) => accessoryMatchesAdminStat(product, statFilter));
  if (!visibleProducts.length) return "";

  const category = categoryById("screen");
  return `
    <section class="brand-table-card accessory-table-card screen-admin-table-card">
      <header style="--accent:${escapeAttr(category.accent)}">
        <div>
          <p>${escapeHtml(category.name)}</p>
          <strong>${visibleProducts.length}${state.adminAccessorySearch || statFilter !== "all" ? ` من ${searchedProducts.length}` : ""} اسكرينة${state.adminAccessoryBrand ? ` - ${escapeHtml(state.adminAccessoryBrand)}` : ""}${state.adminScreenCoverage ? ` - ${escapeHtml(state.adminScreenCoverage)}` : ""}</strong>
        </div>
        <span class="category-mark" aria-hidden="true"></span>
      </header>
      ${renderScreenAdminQuickTable(visibleProducts, action)}
    </section>
  `;
}

function renderScreenAdminTablesByBrand(action = "", statFilter = "all") {
  const products = categoryAccessories("screen");
  const scopedProducts = products.filter((product) => !state.adminScreenCoverage || screenCoverage(product) === state.adminScreenCoverage);
  const searchedProducts = scopedProducts.filter(accessoryMatchesAdminSearch);
  const visibleProducts = searchedProducts.filter((product) => accessoryMatchesAdminStat(product, statFilter));
  if (!visibleProducts.length) return "";

  const category = categoryById("screen");
  const existingBrands = [...new Set(visibleProducts.map(screenPhoneBrand))];
  const knownBrands = phoneBrandNameOptions();
  const orderedBrands = [
    ...knownBrands.filter((brand) => existingBrands.includes(brand)),
    ...existingBrands.filter((brand) => !knownBrands.includes(brand))
  ];

  return orderedBrands
    .map((brand) => {
      const brandProducts = visibleProducts.filter((product) => screenPhoneBrand(product) === brand);
      if (!brandProducts.length) return "";
      return `
        <section class="brand-table-card accessory-table-card screen-admin-table-card">
          <header style="--accent:${escapeAttr(category.accent)}">
            <div>
              <p>${escapeHtml(brand)}</p>
              <strong>${brandProducts.length} اسكرينة${state.adminScreenCoverage ? ` - ${escapeHtml(state.adminScreenCoverage)}` : ""}</strong>
            </div>
            ${chargerBrandLogo(brand)}
          </header>
          ${renderScreenAdminQuickTable(brandProducts, action)}
        </section>
      `;
    })
    .join("");
}

function orderedChargerBrands(products) {
  const existingBrands = [...new Set(products.map(chargerBrand))];
  const ordered = chargerBrandOptions().filter((brand) => existingBrands.includes(brand));
  const extra = existingBrands.filter((brand) => !ordered.includes(brand));
  return state.adminAccessoryBrand ? [state.adminAccessoryBrand] : [...ordered, ...extra];
}

function orderedAudioBrands(products) {
  const existingBrands = [...new Set(products.map(audioBrand))];
  const ordered = audioBrandOptions().filter((brand) => existingBrands.includes(brand));
  const extra = existingBrands.filter((brand) => !ordered.includes(brand));
  return state.adminAccessoryBrand ? [state.adminAccessoryBrand] : [...ordered, ...extra];
}

function orderedPowerBankBrands(products) {
  const existingBrands = [...new Set(products.map(powerBankBrand))];
  const ordered = powerBankBrandOptions().filter((brand) => existingBrands.includes(brand));
  const extra = existingBrands.filter((brand) => !ordered.includes(brand));
  return state.adminAccessoryBrand ? [state.adminAccessoryBrand] : [...ordered, ...extra];
}

function orderedCaseBrands(products) {
  const existingBrands = [...new Set(products.map(casePhoneBrand))];
  const ordered = phoneBrandNameOptions().filter((brand) => existingBrands.includes(brand));
  const extra = existingBrands.filter((brand) => !ordered.includes(brand));
  return state.adminAccessoryBrand ? [state.adminAccessoryBrand] : [...ordered, ...extra];
}

function renderChargerTables(action = "", statFilter = "all") {
  const searchedProducts = categoryAccessories("chargers")
    .filter(accessoryMatchesAdminSearch)
    .filter(accessoryMatchesChargerScope)
    .filter((product) => accessoryMatchesAdminStat(product, statFilter));
  const brandNames = orderedChargerBrands(searchedProducts);

  return brandNames
    .map((brandName) => {
      const visibleProducts = searchedProducts.filter((product) => chargerBrand(product) === brandName);
      if (!visibleProducts.length) return "";
      return `
        <section class="brand-table-card accessory-table-card charger-table-card">
          <header style="--accent:#dc2626">
            <div>
              <p>${escapeHtml(brandName)}</p>
              <strong>${visibleProducts.length} شاحن${state.adminChargerKind ? ` - ${escapeHtml(state.adminChargerKind)}` : ""}</strong>
            </div>
            ${chargerBrandLogo(brandName)}
          </header>
          ${renderAccessoryQuickTable(visibleProducts, action)}
        </section>
      `;
    })
    .join("");
}

function renderAudioTables(action = "", statFilter = "all") {
  const searchedProducts = categoryAccessories("audio")
    .filter(accessoryMatchesAdminSearch)
    .filter(accessoryMatchesAudioScope)
    .filter((product) => accessoryMatchesAdminStat(product, statFilter));
  const brandNames = orderedAudioBrands(searchedProducts);

  return brandNames
    .map((brandName) => {
      const visibleProducts = searchedProducts.filter((product) => audioBrand(product) === brandName);
      if (!visibleProducts.length) return "";
      return `
        <section class="brand-table-card accessory-table-card charger-table-card">
          <header style="--accent:#2563eb">
            <div>
              <p>${escapeHtml(brandName)}</p>
              <strong>${visibleProducts.length} سماعة${state.adminAudioKind ? ` - ${escapeHtml(state.adminAudioKind)}` : ""}</strong>
            </div>
            ${chargerBrandLogo(brandName)}
          </header>
          ${renderAccessoryQuickTable(visibleProducts, action)}
        </section>
      `;
    })
    .join("");
}

function renderPowerBankTables(action = "", statFilter = "all") {
  const searchedProducts = categoryAccessories("powerbanks")
    .filter(accessoryMatchesAdminSearch)
    .filter(accessoryMatchesPowerBankScope)
    .filter((product) => accessoryMatchesAdminStat(product, statFilter));
  const brandNames = orderedPowerBankBrands(searchedProducts);

  return brandNames
    .map((brandName) => {
      const visibleProducts = searchedProducts.filter((product) => powerBankBrand(product) === brandName);
      if (!visibleProducts.length) return "";
      return `
        <section class="brand-table-card accessory-table-card charger-table-card">
          <header style="--accent:#0891b2">
            <div>
              <p>${escapeHtml(brandName)}</p>
              <strong>${visibleProducts.length} باور بانك</strong>
            </div>
            ${chargerBrandLogo(brandName)}
          </header>
          ${renderAccessoryQuickTable(visibleProducts, action)}
        </section>
      `;
    })
    .join("");
}

function renderCaseTables(action = "", statFilter = "all") {
  const searchedProducts = categoryAccessories("cases")
    .filter(accessoryMatchesAdminSearch)
    .filter(accessoryMatchesCaseScope)
    .filter((product) => accessoryMatchesAdminStat(product, statFilter));
  const brandNames = orderedCaseBrands(searchedProducts);

  return brandNames
    .map((brandName) => {
      const visibleProducts = searchedProducts.filter((product) => casePhoneBrand(product) === brandName);
      if (!visibleProducts.length) return "";
      return `
        <section class="brand-table-card accessory-table-card case-table-card">
          <header style="--accent:#0f766e">
            <div>
              <p>${escapeHtml(brandName)}</p>
              <strong>${visibleProducts.length} جراب</strong>
            </div>
            ${chargerBrandLogo(brandName)}
          </header>
          ${renderAccessoryQuickTable(visibleProducts, action)}
        </section>
      `;
    })
    .join("");
}

function renderAccessoryTables(action = "", options = {}) {
  const statFilter = options.statFilter || "all";
  let categoriesToRender = state.adminCategory
    ? orderedCategories().filter((category) => category.id === state.adminCategory)
    : orderedAccessoryCategories();

  if (statFilter.startsWith("category:")) {
    const categoryId = statFilter.replace("category:", "");
    categoriesToRender = orderedCategories().filter((category) => category.id === categoryId);
  }

  const sections = categoriesToRender
    .map((category) => {
      if (category.id === "chargers" && state.adminCategory === "chargers") {
        return renderChargerTables(action, statFilter);
      }

      if (category.id === "audio" && state.adminCategory === "audio") {
        return renderAudioTables(action, statFilter);
      }

      if (category.id === "powerbanks" && state.adminCategory === "powerbanks") {
        return renderPowerBankTables(action, statFilter);
      }

      if (category.id === "cases") {
        return renderCaseTables(action, statFilter);
      }

      if (category.id === "screen") {
        return renderScreenAdminTablesByBrand(action, statFilter);
      }

      const products = categoryAccessories(category.id);
      const searchedProducts = products.filter(accessoryMatchesAdminSearch);
      const visibleProducts = searchedProducts.filter((product) => accessoryMatchesAdminStat(product, statFilter));
      if (!visibleProducts.length) return "";

      return `
        <section class="brand-table-card accessory-table-card">
          <header style="--accent:${escapeAttr(category.accent)}">
            <div>
              <p>${escapeHtml(category.name)}</p>
              <strong>${visibleProducts.length}${state.adminAccessorySearch || statFilter !== "all" ? ` من ${searchedProducts.length}` : ""} منتج</strong>
            </div>
            <span class="category-mark" aria-hidden="true"></span>
          </header>
          ${renderAccessoryQuickTable(visibleProducts, action)}
        </section>
      `;
    })
    .join("");

  if (sections) return `<div class="admin-tables-stack">${sections}</div>`;

  return `
    <section class="admin-panel compact-state">
      <p class="muted">لا توجد اكسسوارات مطابقة حاليا.</p>
    </section>
  `;
}

function accessoryBrandOptions() {
  return ["Apple", "Samsung", "Xiaomi", "Oppo", "Realme", "Honor", "Vivo", "Huawei", "Anker", "Baseus", "Joyroom", "Oraimo", "Generic", "Others"];
}

function phoneBrandNameOptions() {
  return orderedBrands().map((brand) => brand.name);
}

function renderAccessorySpecFields(categoryId, product = null) {
  const brands = accessoryBrandOptions();
  const phoneBrands = phoneBrandNameOptions();
  const qualityOptions = ["Original", "High Copy", "Copy", "براند محلى / Local Brand"];
  const connectorOptions = ["USB", "Type-C"];
  const cableEndOptions = ["Type-C", "Lightning", "Micro USB", "Mini USB / مدخل دبوس رفيع"];
  const compatibilityOptions = ["الكل", "Android", "iPhone"];
  const yesNoOptions = ["يدعم", "لا يدعم"];
  const brandValue = optionMatch(brands, accessorySpec(product, ["الماركة", "البراند"]), state.adminAccessoryBrand || brands[0]);

  if (categoryId === "chargers") {
    const qualityValue = optionMatch(qualityOptions, accessorySpec(product, ["الجودة"]), "Original");
    const connectorValue = optionMatch(connectorOptions, accessorySpec(product, ["نوع مدخل الشاحن", "نوع المدخل", "المنفذ"]), "Type-C");
    const chargerKindValue = product ? chargerKind(product) : state.adminChargerKind;
    const isFullCharger = chargerKindValue === "شاحن كامل (رأس + وصلة)";
    const hasChargingHead = isFullCharger || chargerKindValue === "رأس شاحن";
    const portCountOptions = ["1", "2", "3"];
    const portCountValue = optionMatch(portCountOptions, accessorySpec(product, ["عدد مداخل الشاحن"]), "1");
    const cableOutput1 = optionMatch(connectorOptions, accessorySpec(product, ["مخرج الوصلة 1", "نوع مدخل الشاحن 1"]), "USB");
    const cableOutput2 = optionMatch(cableEndOptions, accessorySpec(product, ["مخرج الوصلة 2", "نوع مدخل الشاحن 2"]), "Type-C");
    const rawCableLength = accessorySpec(product, ["طول السلك"]);
    const cableLengthValue = rawCableLength === "غير محدد" ? "" : rawCableLength.replace(/[^\d.]/g, "");
    return `
      <label>
        <span>نوع الشاحن</span>
        <input disabled value="${escapeAttr(chargerKindValue)}">
        <input type="hidden" name="chargerKind" value="${escapeAttr(chargerKindValue)}">
      </label>
      ${
        hasChargingHead
          ? `
            <label>
              <span>عدد مداخل الشاحن</span>
              <select name="portCount" required>${optionList(portCountOptions, portCountValue)}</select>
            </label>
          `
          : `
            <label>
              <span>طول السلك</span>
              <div class="suffix-input">
                <input name="cableLength" inputmode="decimal" pattern="^(0|[1-9]\\d*)(\\.\\d)?$" title="اكتب رقم صحيح أو رقم عشري بخانة واحدة فقط" value="${escapeAttr(cableLengthValue)}">
                <b>متر</b>
              </div>
            </label>
          `
      }
      <label>
        <span>براند الإكسسوار</span>
        <input disabled value="${escapeAttr(brandValue)}">
        <input type="hidden" name="accessoryBrand" value="${escapeAttr(brandValue)}">
      </label>
      <label>
        <span>الجودة</span>
        <select name="quality" required>${optionList(qualityOptions, qualityValue)}</select>
      </label>
      ${
        hasChargingHead
          ? `
            <label>
              <span>نوع مدخل الشاحن</span>
              <select name="connector" required>${optionList(connectorOptions, connectorValue)}</select>
            </label>
            <label>
              <span>سرعة الشحن</span>
              <div class="suffix-input">
                <input name="wattage" type="number" min="0" inputmode="numeric" required value="${escapeAttr(accessoryNumber(product, ["سرعة الشحن", "القدرة"]))}">
                <b>W</b>
              </div>
            </label>
          `
          : `
            <label>
              <span>نوع مدخل الشاحن 1</span>
              <select name="cableConnector1" required>${optionList(connectorOptions, cableOutput1)}</select>
            </label>
            <label>
              <span>نوع مدخل الشاحن 2</span>
              <select name="cableConnector2" required>${optionList(cableEndOptions, cableOutput2)}</select>
            </label>
          `
      }
      ${
        isFullCharger
          ? `
            <label>
              <span>مخرج الوصلة 1</span>
              <select name="cableOutput1" required>${optionList(connectorOptions, cableOutput1)}</select>
            </label>
            <label>
              <span>مخرج الوصلة 2</span>
              <select name="cableOutput2" required>${optionList(cableEndOptions, cableOutput2)}</select>
            </label>
          `
          : ""
      }
    `;
  }

  if (categoryId === "audio") {
    const audioKindValue = product ? audioKind(product) : state.adminAudioKind;
    const connectionOptions = audioKindValue === "سماعات سلك"
      ? ["3.5mm", "USB Type-C", "Lightning"]
      : ["Bluetooth", "USB Type-C", "Lightning", "3.5mm"];
    const isWirelessAudio = ["Airbuds", "سماعات رقبة", "headphones"].includes(audioKindValue);
    const connectionValue = isWirelessAudio ? "Bluetooth" : optionMatch(connectionOptions, accessorySpec(product, ["طريقة الاتصال", "الاتصال"]), connectionOptions[0]);
    return `
      <label>
        <span>براند الإكسسوار</span>
        <input disabled value="${escapeAttr(brandValue)}">
        <input type="hidden" name="accessoryBrand" value="${escapeAttr(brandValue)}">
      </label>
      <label>
        <span>نوع السماعة</span>
        <input disabled value="${escapeAttr(audioKindValue)}">
        <input type="hidden" name="audioKind" value="${escapeAttr(audioKindValue)}">
      </label>
      <label>
        <span>طريقة الاتصال</span>
        ${
          isWirelessAudio
            ? `
              <input disabled value="Bluetooth">
              <input type="hidden" name="connection" value="Bluetooth">
            `
            : `<select name="connection" required>${optionList(connectionOptions, connectionValue)}</select>`
        }
      </label>
      <label>
        <span>الجودة</span>
        <select name="quality" required>${optionList(qualityOptions, optionMatch(qualityOptions, accessorySpec(product, ["الجودة"]), "Original"))}</select>
      </label>
      ${
        isWirelessAudio
          ? wirelessAudioFields(product)
          : audioKindValue === "سماعات سلك"
          ? ""
          : `
            <label class="full-line">
              <span>التوافق</span>
              <select name="compatibility" required>${optionList(compatibilityOptions, optionMatch(compatibilityOptions, accessorySpec(product, ["التوافق"]), "الكل"))}</select>
            </label>
          `
      }
    `;
  }

  if (categoryId === "powerbanks") {
    const qualityValue = optionMatch(qualityOptions, accessorySpec(product, ["الجودة"]), "Original");
    const portOptions = ["USB", "Type-C", "Lightning", "Micro USB"];
    const portCountOptions = ["2", "3", "4", "5", "6"];
    const portCountValue = optionMatch(portCountOptions, accessorySpec(product, ["عدد المداخل"]), "2");
    const selectedPortCount = Number(portCountValue);
    const magneticOptions = ["يدعم", "لا يدعم"];
    const magneticValue = optionMatch(magneticOptions, accessorySpec(product, ["الشحن المغناطيسى", "الشحن المغناطيسي"]), "لا يدعم");
    const hasCableSpecs = Boolean(accessorySpec(product, ["مخرج الوصلة 1"]) || accessorySpec(product, ["مخرج الوصلة 2"]));
    const includedCableOptions = ["لا يوجد", "يوجد"];
    const includedCableValue = optionMatch(
      includedCableOptions,
      accessorySpec(product, ["سلك مرفق بالعلبة"]),
      hasCableSpecs ? "يوجد" : "لا يوجد"
    );
    const hasIncludedCable = includedCableValue === "يوجد";
    const powerBankPorts = Array.from({ length: 6 })
      .map((_, index) => {
        const portIndex = index + 1;
        const isVisible = portIndex <= selectedPortCount;
        const portValue = optionMatch(portOptions, accessorySpec(product, [`مدخل ${portIndex}`, `منفذ ${portIndex}`]), portOptions[0]);
        return `
          <label class="dynamic-field" data-powerbank-port-field="${portIndex}" ${isVisible ? "" : "hidden"}>
            <span>مدخل ${portIndex}</span>
            <select name="powerBankPort${portIndex}" ${isVisible ? "required" : "disabled"}>${optionList(portOptions, portValue)}</select>
          </label>
        `;
      })
      .join("");

    return `
      <label>
        <span>براند الإكسسوار</span>
        <input disabled value="${escapeAttr(brandValue)}">
        <input type="hidden" name="accessoryBrand" value="${escapeAttr(brandValue)}">
      </label>
      <label>
        <span>الجودة</span>
        <select name="quality" required>${optionList(qualityOptions, qualityValue)}</select>
      </label>
      <label>
        <span>السعة</span>
        <div class="suffix-input">
          <input name="capacity" type="number" min="0" inputmode="numeric" required value="${escapeAttr(accessoryNumber(product, ["السعة"]))}">
          <b>مللي أمبير</b>
        </div>
      </label>
      <label>
        <span>عدد المداخل</span>
        <select name="powerBankPortCount" required>${optionList(portCountOptions, portCountValue)}</select>
      </label>
      ${powerBankPorts}
      <label>
        <span>الشحن المغناطيسى</span>
        <select name="magneticCharging" required>${optionList(magneticOptions, magneticValue)}</select>
      </label>
      <label>
        <span>سلك مرفق بالعلبة</span>
        <select name="includedCable" required>${optionList(includedCableOptions, includedCableValue)}</select>
      </label>
      <label class="dynamic-field" data-powerbank-cable-field ${hasIncludedCable ? "" : "hidden"}>
        <span>مخرج الوصلة 1</span>
        <select name="powerBankCableOutput1" ${hasIncludedCable ? "required" : "disabled"}>
          ${optionList(portOptions, optionMatch(portOptions, accessorySpec(product, ["مخرج الوصلة 1"]), portOptions[0]))}
        </select>
      </label>
      <label class="dynamic-field" data-powerbank-cable-field ${hasIncludedCable ? "" : "hidden"}>
        <span>مخرج الوصلة 2</span>
        <select name="powerBankCableOutput2" ${hasIncludedCable ? "required" : "disabled"}>
          ${optionList(portOptions, optionMatch(portOptions, accessorySpec(product, ["مخرج الوصلة 2"]), portOptions[1]))}
        </select>
      </label>
    `;
  }

  if (categoryId === "watches") {
    return `
      <label>
        <span>براند الإكسسوار</span>
        <select name="accessoryBrand" required>${optionList(brands, brandValue)}</select>
      </label>
      <label>
        <span>الجودة</span>
        <select name="quality" required>${optionList(qualityOptions, optionMatch(qualityOptions, accessorySpec(product, ["الجودة"]), "Original"))}</select>
      </label>
      <label>
        <span>المقاس</span>
        <input name="watchSize" value="${escapeAttr(accessorySpec(product, ["المقاس", "الشاشة"]))}">
      </label>
      <label>
        <span>التوافق</span>
        <select name="compatibility" required>${optionList(compatibilityOptions, optionMatch(compatibilityOptions, accessorySpec(product, ["التوافق"]), "الكل"))}</select>
      </label>
      <label>
        <span>دعم المكالمات</span>
        <select name="callSupport" required>${optionList(yesNoOptions, optionMatch(yesNoOptions, accessorySpec(product, ["دعم المكالمات"]), "يدعم"))}</select>
      </label>
      <label>
        <span>مقاومة الماء</span>
        <select name="waterResistance" required>${optionList(yesNoOptions, optionMatch(yesNoOptions, accessorySpec(product, ["مقاومة الماء", "المقاومة"]), "لا يدعم"))}</select>
      </label>
      <label>
        <span>البطارية</span>
        <input name="watchBattery" value="${escapeAttr(accessorySpec(product, ["البطارية"]))}">
      </label>
      ${wirelessWatchFields(product)}
    `;
  }

  if (categoryId === "cases") {
    const materialOptions = ["TPU", "Silicone", "Leather", "Plastic", "Hybrid"];
    const casePhoneBrandValue = product
      ? optionMatch(phoneBrands, casePhoneBrand(product), state.adminAccessoryBrand || phoneBrands[0] || "Samsung")
      : state.adminAccessoryBrand || phoneBrands[0] || "Samsung";
    return `
      <label>
        <span>براند الهاتف</span>
        <input disabled value="${escapeAttr(casePhoneBrandValue)}">
        <input type="hidden" name="phoneBrandSpec" value="${escapeAttr(casePhoneBrandValue)}">
      </label>
      <label>
        <span>موديل الهاتف</span>
        <input name="phoneModel" required value="${escapeAttr(casePhoneModel(product))}">
      </label>
      <label>
        <span>الخامة</span>
        <select name="material">${optionList(materialOptions, optionMatch(materialOptions, accessorySpec(product, ["الخامة"]), materialOptions[0]))}</select>
      </label>
      <label>
        <span>اللون</span>
        <input name="color" value="${escapeAttr(accessorySpec(product, ["اللون"]))}">
      </label>
    `;
  }

  return `
    <label>
      <span>نوع الاكسسوار</span>
      <input name="accessoryType" required value="${escapeAttr(accessorySpec(product, ["نوع الاكسسوار"]))}">
    </label>
    <label>
      <span>براند الإكسسوار</span>
      <input name="accessoryBrandText" required value="${escapeAttr(accessorySpec(product, ["الماركة", "البراند"]))}">
    </label>
    <label>
      <span>الجودة</span>
      <select name="quality" required>${optionList(qualityOptions, optionMatch(qualityOptions, accessorySpec(product, ["الجودة"]), "Original"))}</select>
    </label>
    <label class="full-line">
      <span>التوافق</span>
      <input name="compatibilityText" value="${escapeAttr(accessorySpec(product, ["التوافق"]))}">
    </label>
  `;
}

function renderAccessoryWarrantyFields(categoryId, product = null) {
  return `
    ${warrantySelect("agentWarranty", "ضمان الوكيل", accessorySpec(product, ["ضمان الوكيل"]))}
    ${storeWarrantyField(accessorySpec(product, ["ضمان المحل"]))}
  `;
}

function renderScreenAccessoryForm(mode, product = null) {
  const category = categoryById("screen");
  const isEdit = mode === "edit";
  const phoneBrands = phoneBrandNameOptions();
  const phoneBrandValue = product
    ? optionMatch(phoneBrands, screenPhoneBrand(product), state.adminAccessoryBrand || phoneBrands[0] || "Samsung")
    : state.adminAccessoryBrand || phoneBrands[0] || "Samsung";
  const coverageOptions = screenCoverageOptions();
  const coverageValue = product
    ? optionMatch(coverageOptions, screenCoverage(product), state.adminScreenCoverage || coverageOptions[0])
    : state.adminScreenCoverage || coverageOptions[0];
  const screenBrandOptions = screenProtectorBrandOptions();
  const screenBrandValue = optionMatch(screenBrandOptions, screenProtectorBrand(product), screenBrandOptions[0]);
  const protectionTypes = ["زجاج", "سيراميك", "جيلاتين", "Privacy", "Nano", "Full Glue"];

  return `
    <form class="phone-editor accessory-editor screen-editor" data-product-form="accessory" data-form-mode="${mode}">
      <input type="hidden" name="category" value="screen">
      <input type="hidden" name="name" value="${escapeAttr(product?.name || "")}">
      <input type="hidden" name="image" value="">
      <input type="hidden" name="image2" value="">
      <input type="hidden" name="phoneBrandSpec" value="${escapeAttr(phoneBrandValue)}">
      <input type="hidden" name="screenCoverage" value="${escapeAttr(coverageValue)}">

      <div class="phone-editor-head">
        <div>
          <p class="eyebrow">${escapeHtml(category.name)}</p>
          <h2>${isEdit ? "تعديل اسكرينة" : "إضافة اسكرينة"}</h2>
        </div>
        <button type="button" class="ghost-btn" data-cancel-accessory-form>إلغاء</button>
      </div>

      <div class="phone-editor-grid screen-editor-grid single">
        <section class="admin-form-card">
          <div class="form-card-title">
            <h3>بيانات الاسكرينة</h3>
          </div>

          <div class="form-grid two screen-form-grid">
            <label class="full-line">
              <span>حالة التوفر</span>
              ${segmentedInput("availability", product?.availability || "available", [
                { value: "available", label: "متوفر", className: "availability-available" },
                { value: "unavailable", label: "غير متوفر", className: "availability-unavailable" }
              ])}
            </label>
            <label class="screen-phone-brand-field">
              <span>براند الهاتف</span>
              <input disabled value="${escapeAttr(phoneBrandValue)}">
            </label>
            <label class="screen-model-field">
              <span>موديل الجهاز</span>
              <input name="phoneModel" required value="${escapeAttr(screenPhoneModel(product))}">
            </label>
            <label class="screen-coverage-field">
              <span>قسم الاسكرينة</span>
              <input disabled value="${escapeAttr(coverageValue)}">
            </label>
            <label class="screen-brand-field">
              <span>براند الاسكرينة</span>
              <select name="screenBrand" required>${optionList(screenBrandOptions, screenBrandValue)}</select>
            </label>
            <label class="screen-protection-field">
              <span>نوع الحماية</span>
              <select name="protectionType" required>${optionList(protectionTypes, optionMatch(protectionTypes, screenProtectionType(product), protectionTypes[0]))}</select>
            </label>
            ${priceDiscountFields(product)}
          </div>
        </section>
      </div>

      <div class="form-actions end-actions">
        <button class="primary-btn ${isEdit ? "save-edit-btn" : ""}" type="submit" ${isEdit ? "disabled" : ""}>
          ${isEdit ? "حفظ التعديل" : "إضافة الاسكرينة"}
        </button>
      </div>
    </form>
  `;
}

function renderAccessoryForm(mode, product = null) {
  const category = categoryById(product?.category || state.adminCategory || orderedCategories()[0]?.id || "others");
  const isEdit = mode === "edit";

  if (category.id === "screen") {
    return renderScreenAccessoryForm(mode, product);
  }

  return `
    <form class="phone-editor accessory-editor" data-product-form="accessory" data-form-mode="${mode}">
      <input type="hidden" name="category" value="${escapeAttr(category.id)}">
      <input type="hidden" name="image" value="${escapeAttr(product?.image || "")}">
      <input type="hidden" name="removeImage" value="0">
      <input type="hidden" name="image2" value="${escapeAttr(product?.image2 || "")}">
      <input type="hidden" name="removeImage2" value="0">

      <div class="phone-editor-head">
        <div>
          <p class="eyebrow">${escapeHtml(category.name)}</p>
          <h2>${isEdit ? "تعديل اكسسوار" : "إضافة اكسسوار"}</h2>
        </div>
        <button type="button" class="ghost-btn" data-cancel-accessory-form>إلغاء</button>
      </div>

      <div class="phone-editor-grid">
        <section class="admin-form-card">
          <div class="form-card-title">
            <h3>بيانات الاكسسوار</h3>
          </div>

          <div class="form-grid two">
            <label class="full-line">
              <span>حالة التوفر</span>
              ${segmentedInput("availability", product?.availability || "available", [
                { value: "available", label: "متوفر", className: "availability-available" },
                { value: "unavailable", label: "غير متوفر", className: "availability-unavailable" }
              ])}
            </label>
            <label class="full-line">
              <span>اسم المنتج</span>
              <input name="name" required value="${escapeAttr(product?.name || "")}">
            </label>
            ${priceDiscountFields(product)}
            ${productImageField("صورة الاكسسوار 1", "imageFile", "image", "removeImage", product?.image || "")}
            ${productImageField("صورة الاكسسوار 2", "imageFile2", "image2", "removeImage2", product?.image2 || "")}
            ${renderAccessoryWarrantyFields(category.id, product)}
            <label class="full-line">
              <span>التفاصيل</span>
              <textarea name="description" rows="4">${escapeHtml(product?.description || "")}</textarea>
            </label>
          </div>
        </section>

        <section class="admin-form-card">
          <div class="form-card-title">
            <h3>مواصفات ${escapeHtml(category.name)}</h3>
          </div>

          <div class="form-grid two">
            ${renderAccessorySpecFields(category.id, product)}
          </div>
        </section>
      </div>

      <div class="form-actions end-actions">
        <button class="primary-btn ${isEdit ? "save-edit-btn" : ""}" type="submit" ${isEdit ? "disabled" : ""}>
          ${isEdit ? "حفظ التعديل" : "إضافة المنتج"}
        </button>
      </div>
    </form>
  `;
}

function renderAdminAccessories() {
  const selectedCategory = state.adminCategory ? categoryById(state.adminCategory) : null;
  const editingProduct = state.editingId ? state.products.find((product) => product.id === state.editingId && product.type === "accessory") : null;
  let body = "";

  if (state.adminAccessoryAction === "add" && selectedCategory) {
    body = renderAccessoryForm("add");
  } else if (state.adminAccessoryAction === "edit" && editingProduct) {
    body = renderAccessoryForm("edit", editingProduct);
  } else if (state.adminAccessoryAction === "edit") {
    body = renderAccessoryTables("edit");
  } else if (state.adminAccessoryAction === "delete") {
    body = renderAccessoryTables("delete");
  } else {
    body = renderAccessoryTables();
  }

  return `
    <section class="admin-workspace">
      ${renderAdminCategorySelector()}
      ${renderChargerControls()}
      ${renderAudioControls()}
      ${renderPowerBankControls()}
      ${renderCaseControls()}
      ${renderScreenControls()}
      ${renderAccessoryActionButtons()}
      ${state.adminAccessoryAction === "add" || editingProduct ? "" : adminAccessorySearchBar()}
      ${state.adminAccessoryAction === "add" || editingProduct ? "" : adminAccessoryStatsCards()}
      ${body}
    </section>
  `;
}

function repairPartCategoryById(id) {
  return repairPartCategories.find((category) => category.id === id) || {
    id,
    name: id || "غير محدد",
    accent: "#374151"
  };
}

function isBatteryRepairPartCategory(categoryId) {
  return categoryId === "batteries";
}

function repairPartSpec(product, names, fallback = "") {
  return specValue(product || {}, names) || fallback;
}

function repairPartModel(product) {
  return repairPartSpec(product, ["موديل الجهاز", "موديل الهاتف"]);
}

function repairPartBatteryType(product) {
  return repairPartSpec(product, ["خامة البطارية", "نوع البطارية"]);
}

function repairPartBatteryCapacity(product) {
  return repairPartSpec(product, ["مساحة البطارية", "سعة البطارية"]);
}

function repairPartQuality(product) {
  return repairPartSpec(product, ["الجودة"]);
}

function repairPartPhoneBrand(product) {
  return brandById(product?.brand).name;
}

function repairPartProducts() {
  return orderedProducts(state.products.filter((product) => product.type === "repairPart"));
}

function repairPartMatchesAdminSearch(product) {
  const search = state.adminRepairPartSearch.trim().toLowerCase();
  if (!search) return true;
  return [
    product.name,
    repairPartCategoryById(product.category).name,
    repairPartPhoneBrand(product),
    repairPartModel(product),
    repairPartBatteryType(product),
    repairPartBatteryCapacity(product),
    repairPartQuality(product),
    availabilityText(product.availability)
  ]
    .filter(Boolean)
    .some((value) => String(value).toLowerCase().includes(search));
}

function scopedRepairPartProducts() {
  return repairPartProducts()
    .filter((product) => !state.adminRepairPartCategory || product.category === state.adminRepairPartCategory)
    .filter((product) => !state.adminRepairPartBrand || product.brand === state.adminRepairPartBrand)
    .filter(repairPartMatchesAdminSearch);
}

function renderRepairPartCategorySelector() {
  const cards = repairPartCategories
    .map((category) => {
      const count = repairPartProducts().filter((product) => product.category === category.id).length;
      return `
        <button
          type="button"
          class="admin-category-card repair-part-category-card ${state.adminRepairPartCategory === category.id ? "active" : ""}"
          style="--accent:${escapeAttr(category.accent)}"
          data-admin-repair-part-category="${escapeAttr(category.id)}"
        >
          <span class="category-card-accent" aria-hidden="true"></span>
          <strong>${escapeHtml(category.name)}</strong>
          <small>${count} منتج</small>
        </button>
      `;
    })
    .join("");

  return `
    <section class="admin-panel admin-brand-panel">
      <div class="panel-head compact">
        <div>
          <button type="button" class="eyebrow admin-reset-link" data-admin-repair-parts-reset>قطع الغيار</button>
          <h2>اختر نوع قطعة الغيار</h2>
        </div>
        <span class="muted">اختر نوع القطعة ثم براند الهاتف قبل الإضافة أو التعديل.</span>
      </div>
      <div class="admin-category-grid repair-part-category-grid">${cards}</div>
    </section>
  `;
}

function renderRepairPartBrandSelector() {
  const brands = orderedBrands()
    .map((brand) => {
      const count = repairPartProducts().filter((product) => product.brand === brand.id).length;
      return `
        <button
          type="button"
          class="admin-brand-card ${state.adminRepairPartBrand === brand.id ? "active" : ""}"
          style="--accent:${escapeAttr(brand.accent)}"
          data-admin-repair-part-brand="${escapeAttr(brand.id)}"
          aria-label="${escapeAttr(brand.name)}"
          title="${escapeAttr(brand.name)}"
        >
          ${brandLogo(brand)}
          <small>${count}</small>
        </button>
      `;
    })
    .join("");

  return `
    <section class="admin-panel admin-brand-panel">
      <div class="panel-head compact">
        <div>
          <p class="eyebrow">براند الهاتف</p>
          <h2>اختر البراند</h2>
        </div>
        <span class="muted">البراند يتم تثبيته داخل فورم قطعة الغيار.</span>
      </div>
      <div class="admin-brand-grid repair-part-brand-grid">${brands}</div>
    </section>
  `;
}

function renderRepairPartActionButtons() {
  const actions = [
    { id: "add", label: "إضافة" },
    { id: "edit", label: "تعديل" },
    { id: "delete", label: "حذف" }
  ];

  return `
    <section class="admin-action-row" aria-label="إجراءات قطع الغيار">
      ${actions
        .map((action) => `
          <button
            type="button"
            class="${state.adminRepairPartAction === action.id ? "active" : ""} ${action.id === "delete" ? "danger-outline" : ""}"
            data-admin-repair-part-action="${escapeAttr(action.id)}"
          >
            ${escapeHtml(action.label)}
          </button>
        `)
        .join("")}
    </section>
  `;
}

function ensureRepairPartAddDefaults() {
  if (!state.adminRepairPartCategory) {
    state.adminRepairPartCategory = repairPartCategories[0]?.id || "batteries";
  }
  if (!state.adminRepairPartBrand) {
    state.adminRepairPartBrand = orderedBrands()[0]?.id || "samsung";
  }
}

function adminRepairPartSearchBar() {
  return `
    <section class="admin-phone-search repair-part-search">
      <label>
        <span>بحث داخل قطع الغيار</span>
        <input name="adminRepairPartSearch" type="search" value="${escapeAttr(state.adminRepairPartSearch)}" data-admin-repair-part-search>
      </label>
      ${state.adminRepairPartSearch ? `<button type="button" class="ghost-btn" data-clear-admin-repair-part-search>مسح البحث</button>` : ""}
    </section>
  `;
}

function renderRepairPartForm(mode, product = null) {
  const isEdit = mode === "edit";
  const category = repairPartCategoryById(product?.category || state.adminRepairPartCategory || repairPartCategories[0]?.id);
  const brand = brandById(product?.brand || state.adminRepairPartBrand || orderedBrands()[0]?.id || "samsung");
  const batteryTypes = ["carbon", "Lion", "Li-ion", "Li-Po"];
  const qualityOptions = ["Orignal", "High Copy", "Copy"];
  const batteryTypeValue = optionMatch(batteryTypes, repairPartBatteryType(product), batteryTypes[0]);
  const qualityValue = optionMatch(qualityOptions, repairPartQuality(product), qualityOptions[0]);
  const capacityValue = repairPartBatteryCapacity(product).replace(/[^\d.]/g, "");
  const isBatteryCategory = isBatteryRepairPartCategory(category.id);

  return `
    <form class="phone-editor repair-part-editor" data-product-form="repairPart" data-form-mode="${mode}">
      <input type="hidden" name="category" value="${escapeAttr(category.id)}">
      <input type="hidden" name="brand" value="${escapeAttr(brand.id)}">
      <input type="hidden" name="name" value="${escapeAttr(product?.name || "")}">
      <input type="hidden" name="image" value="">
      <input type="hidden" name="image2" value="">

      <div class="phone-editor-head">
        <div>
          <p class="eyebrow">${escapeHtml(category.name)} - ${escapeHtml(brand.name)}</p>
          <h2>${isEdit ? "تعديل قطعة غيار" : "إضافة قطعة غيار"}</h2>
        </div>
        <button type="button" class="ghost-btn" data-cancel-repair-part-form>إلغاء</button>
      </div>

      <div class="phone-editor-grid single repair-part-editor-grid">
        <section class="admin-form-card">
          <div class="form-card-title">
            <h3>بيانات قطعة الغيار</h3>
          </div>

          <div class="form-grid two repair-part-form-grid">
            <label class="full-line">
              <span>حالة التوفر</span>
              ${segmentedInput("availability", product?.availability || "available", [
                { value: "available", label: "متوفر", className: "availability-available" },
                { value: "unavailable", label: "غير متوفر", className: "availability-unavailable" }
              ])}
            </label>
            <label>
              <span>براند الهاتف</span>
              <input disabled value="${escapeAttr(brand.name)}">
            </label>
            <label>
              <span>موديل الجهاز</span>
              <input name="phoneModel" required value="${escapeAttr(repairPartModel(product))}">
            </label>
            <label>
              <span>نوع قطعة الغيار</span>
              <input disabled value="${escapeAttr(category.name)}">
            </label>
            <label>
              <span>الجودة</span>
              <select name="quality" required>${optionList(qualityOptions, qualityValue)}</select>
            </label>
            ${isBatteryCategory ? `
            <label>
              <span>خامة البطارية</span>
              <select name="batteryType" required>${optionList(batteryTypes, batteryTypeValue)}</select>
            </label>
            <label>
              <span>مساحة البطارية</span>
              <div class="suffix-input">
                <input name="batteryCapacity" type="number" min="0" inputmode="numeric" required value="${escapeAttr(capacityValue)}">
                <b>ملى امبير</b>
              </div>
            </label>
            ` : ""}
            ${priceDiscountFields(product)}
          </div>
        </section>
      </div>

      <div class="form-actions end-actions">
        <button class="primary-btn ${isEdit ? "save-edit-btn" : ""}" type="submit" ${isEdit ? "disabled" : ""}>
          ${isEdit ? "حفظ التعديل" : "إضافة قطعة الغيار"}
        </button>
      </div>
    </form>
  `;
}

function renderRepairPartQuickTable(products, action = "") {
  const isBatteryTable = products.some((product) => isBatteryRepairPartCategory(product.category));
  const hasAction = action === "edit" || action === "delete";
  const actionLabel = action === "delete" ? "حذف" : "تعديل";
  return `
    <div class="admin-table-wrap">
      <table class="admin-products-table quick-reference-table repair-part-table ${isBatteryTable ? "" : "no-battery-columns"} ${hasAction ? "has-action" : ""}">
        <thead>
          <tr>
            <th>نوع القطعة</th>
            <th>براند الهاتف</th>
            <th>موديل الجهاز</th>
            <th>خامة البطارية</th>
            <th>مساحة البطارية</th>
            <th>الجودة</th>
            <th>التوفر</th>
            <th>السعر بعد الخصم</th>
            <th>السعر قبل الخصم</th>
            ${hasAction ? `<th>الإجراء</th>` : ""}
            ${productAdminControlHeaders()}
          </tr>
        </thead>
        <tbody data-product-order-list>
          ${products
            .map((product, index) => `
              <tr data-product-row="${escapeAttr(product.id)}">
                <td data-label="نوع القطعة">${escapeHtml(repairPartCategoryById(product.category).name)}</td>
                <td class="brand-cell" data-label="براند الهاتف">${escapeHtml(repairPartPhoneBrand(product))}</td>
                <td class="name-cell" data-label="موديل الجهاز">${escapeHtml(repairPartModel(product) || product.name)}</td>
                <td data-label="خامة البطارية">${escapeHtml(repairPartBatteryType(product))}</td>
                <td data-label="مساحة البطارية">${escapeHtml(repairPartBatteryCapacity(product))}</td>
                <td data-label="الجودة">${escapeHtml(repairPartQuality(product))}</td>
                <td class="status-cell" data-label="التوفر"><span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span></td>
                <td class="price-cell" data-label="بعد الخصم">${formatPrice(product.price)}</td>
                <td class="old-price-cell" data-label="قبل الخصم">${oldPriceCell(product)}</td>
                ${
                  hasAction
                    ? `<td class="action-cell" data-label="الإجراء"><button type="button" class="${action === "delete" ? "danger-btn" : "ghost-btn"}" data-${action === "delete" ? "delete" : "edit"}-product="${escapeAttr(product.id)}">${actionLabel}</button></td>`
                    : ""
                }
                ${productAdminControlCells(product, index)}
              </tr>
            `)
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderRepairPartTables(action = "") {
  const products = scopedRepairPartProducts();
  if (!products.length) {
    return `
      <section class="admin-panel compact-state">
        <p class="muted">لا توجد قطع غيار مطابقة حاليا.</p>
      </section>
    `;
  }

  const categories = state.adminRepairPartCategory
    ? repairPartCategories.filter((category) => category.id === state.adminRepairPartCategory)
    : repairPartCategories;

  const sections = categories
    .map((category) => {
      const categoryProducts = products.filter((product) => product.category === category.id);
      if (!categoryProducts.length) return "";
      const brandIds = [
        ...orderedBrands().map((brand) => brand.id).filter((id) => categoryProducts.some((product) => product.brand === id)),
        ...[...new Set(categoryProducts.map((product) => product.brand))].filter((id) => !orderedBrands().some((brand) => brand.id === id))
      ];

      return `
        <section class="brand-table-card repair-part-table-card" style="--accent:${escapeAttr(category.accent)}">
          <header style="--accent:${escapeAttr(category.accent)}">
            <div>
              <p>${escapeHtml(category.name)}</p>
              <strong>${categoryProducts.length} منتج</strong>
            </div>
            <span class="category-mark" aria-hidden="true"></span>
          </header>
          <div class="admin-tables-stack repair-part-brand-tables">
            ${brandIds
              .map((brandId) => {
                const brand = brandById(brandId);
                const brandProducts = categoryProducts.filter((product) => product.brand === brandId);
                if (!brandProducts.length) return "";
                return `
                  <section class="brand-table-card repair-part-brand-table" style="--accent:${escapeAttr(brand.accent)}">
                    <header style="--accent:${escapeAttr(brand.accent)}">
                      ${brandLogo(brand)}
                      <div>
                        <p>${escapeHtml(brand.name)}</p>
                        <strong>${brandProducts.length} قطعة</strong>
                      </div>
                    </header>
                    ${renderRepairPartQuickTable(brandProducts, action)}
                  </section>
                `;
              })
              .join("")}
          </div>
        </section>
      `;
    })
    .join("");

  return `<div class="admin-tables-stack repair-part-category-tables">${sections}</div>`;
}

function renderAdminRepairParts() {
  const editingProduct = state.editingId ? state.products.find((product) => product.id === state.editingId && product.type === "repairPart") : null;
  let body = "";

  if (state.adminRepairPartAction === "add" && state.adminRepairPartCategory && state.adminRepairPartBrand) {
    body = renderRepairPartForm("add");
  } else if (state.adminRepairPartAction === "edit" && editingProduct) {
    body = renderRepairPartForm("edit", editingProduct);
  } else if (state.adminRepairPartAction === "edit") {
    body = renderRepairPartTables("edit");
  } else if (state.adminRepairPartAction === "delete") {
    body = renderRepairPartTables("delete");
  } else {
    body = renderRepairPartTables();
  }

  return `
    <section class="admin-workspace repair-parts-admin">
      ${renderRepairPartCategorySelector()}
      ${renderRepairPartBrandSelector()}
      ${renderRepairPartActionButtons()}
      ${state.adminRepairPartAction === "add" || editingProduct ? "" : adminRepairPartSearchBar()}
      ${body}
    </section>
  `;
}

function renderAdminContactSettings() {
  const rows = settings().contactRows
    .map((row) => {
      const inputType = row.type === "url" ? "url" : row.type === "phone" ? "tel" : row.type === "email" ? "email" : "text";
      const fieldHint = row.type === "url"
        ? "اكتب رابط صحيح أو اترك الخانة فارغة."
        : row.type === "email"
          ? "اكتب بريد Gmail صحيح أو اترك الخانة فارغة."
          : "";
      const baseline = escapeAttr(JSON.stringify({ value: row.value, enabled: Boolean(row.enabled) }));
      return `
      <tr data-settings-row="${escapeAttr(row.id)}" data-settings-baseline="${baseline}">
        <td class="settings-label-cell"><strong>${escapeHtml(row.label)}</strong></td>
        <td>
          <input
            data-settings-value
            name="${escapeAttr(row.id)}"
            type="${inputType}"
            value="${escapeAttr(row.value)}"
            placeholder="${escapeAttr(row.placeholder)}"
            ${["phone", "email"].includes(row.type) ? 'dir="ltr"' : ""}
          >
          ${fieldHint ? `<small class="field-hint">${fieldHint}</small>` : ""}
        </td>
        <td class="settings-toggle-cell">
          <label class="switch-control">
            <input data-settings-enabled name="enabled:${escapeAttr(row.id)}" type="checkbox" ${row.enabled ? "checked" : ""}>
            <span>الظهور</span>
          </label>
        </td>
        <td class="settings-save-cell">
          <button type="submit" class="ghost-btn settings-save-btn" disabled>حفظ</button>
        </td>
      </tr>
    `;
    })
    .join("");

  return `
    <form class="admin-panel settings-panel" data-settings-form="contact">
      <div class="panel-head">
        <div>
          <p class="eyebrow">تظهر في الصفحة الرئيسية للعميل.</p>
          <h2>بيانات التواصل الأساسية</h2>
        </div>
      </div>
      <div class="admin-table-wrap">
        <table class="admin-products-table settings-table">
          <thead>
            <tr>
              <th>البيان</th>
              <th>القيمة</th>
              <th>الظهور</th>
              <th>الحفظ</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </form>
  `;
}

function renderAdminSocialSettings() {
  const rows = settings().socialLinks
    .map((link) => {
      const meta = socialMeta[link.id] || { label: link.platform || link.id, className: "generic" };
      const isWhatsApp = link.id === "whatsapp";
      const isGmail = link.id === "gmail";
      const displayValue = isWhatsApp ? whatsappDisplayNumber(link.url) : link.url;
      const baseline = escapeAttr(JSON.stringify({ value: displayValue, enabled: Boolean(link.enabled) }));
      const inputType = isWhatsApp ? "tel" : isGmail ? "email" : "url";
      const inputMode = isWhatsApp ? "numeric" : isGmail ? "email" : "url";
      const placeholder = isWhatsApp ? "01012345678" : isGmail ? "example@gmail.com" : "https://...";
      const hint = isWhatsApp
        ? "اكتب الرقم فقط وسيتم تحويله لرابط واتساب تلقائيا."
        : isGmail
          ? "اكتب بريد Gmail صحيح."
          : "اكتب رابط صحيح أو اترك الظهور غير مفعل.";
      return `
        <tr data-settings-row="${escapeAttr(link.id)}" data-settings-baseline="${baseline}">
          <td class="settings-platform-cell">
            <span class="social-icon ${escapeAttr(meta.className)}">${socialIcon(link.id)}</span>
            <strong>${escapeHtml(meta.label)}</strong>
          </td>
          <td>
            <input
              data-settings-value
              ${isWhatsApp ? "data-whatsapp-number" : ""}
              name="url:${escapeAttr(link.id)}"
              type="${inputType}"
              inputmode="${inputMode}"
              value="${escapeAttr(displayValue)}"
              placeholder="${placeholder}"
              dir="ltr"
            >
            <small class="field-hint">${hint}</small>
          </td>
          <td class="settings-toggle-cell">
            <label class="switch-control">
              <input data-settings-enabled name="enabled:${escapeAttr(link.id)}" type="checkbox" ${link.enabled ? "checked" : ""}>
              <span>الظهور</span>
            </label>
          </td>
          <td class="settings-save-cell">
            <button type="submit" class="ghost-btn settings-save-btn" disabled>حفظ</button>
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <form class="admin-panel settings-panel" data-settings-form="social">
      <div class="panel-head">
        <div>
          <p class="eyebrow">لا يمكن تفعيل ظهور أي منصة بدون رابط أو بريد صحيح.</p>
          <h2>روابط التواصل</h2>
        </div>
      </div>
      <div class="admin-table-wrap">
        <table class="admin-products-table settings-table social-settings-table">
          <thead>
            <tr>
              <th>المنصة</th>
              <th>الرابط</th>
              <th>الظهور</th>
              <th>الحفظ</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </form>
  `;
}

function workingHoursSnapshot(form) {
  const formData = new FormData(form);
  return JSON.stringify({
    branchMode: String(formData.get("branchMode") || "auto"),
    manualStatus: String(formData.get("manualStatus") || "open"),
    workingHours: settings().workingHours.map((row) => ({
      day: row.day,
      opensAt: String(formData.get(`opensAt:${row.day}`) || "").trim(),
      closesAt: String(formData.get(`closesAt:${row.day}`) || "").trim()
    }))
  });
}

function renderAdminWorkingHoursSettings() {
  const branch = settings().branchStatus || defaultSettings.branchStatus;
  const mode = branch.mode === "manual" ? "manual" : "auto";
  const manualStatus = ["open", "closed", "temporary"].includes(branch.manualStatus) ? branch.manualStatus : "open";
  const visibleStatus = branchStatusMeta(mode === "manual" ? manualStatus : branchStatus());
  const baseline = escapeAttr(JSON.stringify({
    branchMode: mode,
    manualStatus,
    workingHours: settings().workingHours.map((row) => ({
      day: row.day,
      opensAt: row.opensAt,
      closesAt: row.closesAt
    }))
  }));
  const rows = settings().workingHours.map((row) => `
    <tr>
      <td class="settings-label-cell"><strong>${escapeHtml(row.label)}</strong></td>
      <td>
        <input data-settings-value name="opensAt:${escapeAttr(row.day)}" type="time" value="${escapeAttr(row.opensAt)}" required>
      </td>
      <td>
        <input data-settings-value name="closesAt:${escapeAttr(row.day)}" type="time" value="${escapeAttr(row.closesAt)}" required>
      </td>
    </tr>
  `).join("");

  return `
    <form class="admin-panel settings-panel working-hours-settings" data-settings-form="workingHours" data-settings-baseline="${baseline}">
      <div class="panel-head">
        <div>
          <p class="eyebrow">تظهر في الصفحة الرئيسية وتتجدد التواريخ تلقائيا كل يوم.</p>
          <h2>مواعيد العمل وحالة الفرع</h2>
        </div>
        <button type="submit" class="ghost-btn settings-save-btn" disabled>حفظ</button>
      </div>

      <input type="hidden" name="branchMode" value="${escapeAttr(mode)}" data-branch-mode>
      <input type="hidden" name="manualStatus" value="${escapeAttr(manualStatus)}" data-manual-status>

      <div class="branch-admin-preview ${escapeAttr(visibleStatus.className)}" data-branch-status-preview>
        <span>الحالة الظاهرة في الموقع</span>
        <strong>المركز ${escapeHtml(visibleStatus.label)}</strong>
      </div>

      <div class="branch-admin-controls">
        <button type="button" class="branch-mode-btn ${mode === "auto" ? "active" : ""}" data-branch-mode-button="auto">التفعيل التلقائي</button>
        <button type="button" class="branch-status-btn status-open ${mode === "manual" && manualStatus === "open" ? "active" : ""}" data-branch-status-button="open">مفتوح</button>
        <button type="button" class="branch-status-btn status-closed ${mode === "manual" && manualStatus === "closed" ? "active" : ""}" data-branch-status-button="closed">مغلق</button>
        <button type="button" class="branch-status-btn status-temporary ${mode === "manual" && manualStatus === "temporary" ? "active" : ""}" data-branch-status-button="temporary">مغلق مؤقتا</button>
      </div>

      <div class="admin-table-wrap">
        <table class="admin-products-table settings-table working-hours-admin-table">
          <thead>
            <tr>
              <th>اليوم</th>
              <th>من</th>
              <th>إلى</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </form>
  `;
}

function renderAdminHomeSettings() {
  return `
    <section class="admin-workspace">
      ${renderAdminWorkingHoursSettings()}
      ${renderAdminContactSettings()}
      ${renderAdminSocialSettings()}
    </section>
  `;
}

function renderRepairServiceAdminRow(service, order, total = 1) {
  const id = service.id || `service-${Date.now()}`;
  const rowOrder = Number(service.order) || order || 1;
  const rowBaseline = service.isNew
    ? JSON.stringify({ id, label: "", enabled: false })
    : JSON.stringify({
      id,
      label: service.label || "",
      enabled: Boolean(service.enabled)
    });
  return `
    <tr data-repair-service-row="${escapeAttr(id)}" data-repair-service-baseline="${escapeAttr(rowBaseline)}">
      <td>
        <input name="serviceLabel:${escapeAttr(id)}" type="text" value="${escapeAttr(service.label || "")}" placeholder="اكتب اسم الخدمة" required>
      </td>
      <td class="settings-toggle-cell">
        <label class="toggle-check">
          <input name="serviceEnabled:${escapeAttr(id)}" type="checkbox" ${service.enabled ? "checked" : ""}>
        </label>
      </td>
      <td class="settings-save-cell">
        <button type="button" class="ghost-btn settings-save-btn repair-row-save-btn" data-save-repair-service-row disabled>حفظ</button>
      </td>
      <td class="settings-save-cell">
        <button type="button" class="ghost-btn danger-outline" data-delete-repair-service>حذف</button>
      </td>
      <td class="repair-order-cell">
        <div class="repair-order-control">
          <span class="repair-order-pill" role="button" tabindex="0" draggable="true" data-repair-order-handle aria-label="اسحب لتغيير ترتيب الخدمة">
            <strong class="repair-order-number">${escapeHtml(rowOrder)}</strong>
            <span class="repair-order-grip" aria-hidden="true">⋮⋮</span>
          </span>
        </div>
      </td>
    </tr>
  `;
}

function renderAdminRepairSettings() {
  const baseline = escapeAttr(repairSettingsBaselineSnapshot());
  const services = settings().repairServices
    .map((service, index, list) => renderRepairServiceAdminRow(service, index + 1, list.length))
    .join("");

  const brands = settings().repairBrands.map((row) => {
    const brand = brandById(row.id);
    return `
      <label class="repair-brand-toggle" style="--accent:${escapeAttr(brand.accent)}">
        <input name="repairBrand:${escapeAttr(row.id)}" type="checkbox" ${row.enabled ? "checked" : ""}>
        ${brandLogo(brand)}
        <strong>${escapeHtml(brand.name)}</strong>
      </label>
    `;
  }).join("");

  const isParts = state.adminRepairTab === "parts";
  return `
    <section class="admin-workspace">
      <div class="admin-tabs product-admin-tabs repair-admin-tabs" role="tablist" aria-label="أقسام إدارة الصيانة">
        <button type="button" class="${!isParts ? "active" : ""}" data-admin-repair-tab="services">الخدمات المتاحة</button>
        <button type="button" class="${isParts ? "active" : ""}" data-admin-repair-tab="parts">قطع الغيار</button>
      </div>

      ${isParts ? renderAdminRepairParts() : `
        <form class="settings-panel repair-settings-panel" data-settings-form="repair" data-settings-baseline="${baseline}">
          <section class="admin-panel repair-admin-box">
            <div class="panel-head">
              <div>
                <p class="eyebrow">الخدمات</p>
                <h2>الخدمات المتاحة</h2>
              </div>
              <div class="repair-panel-actions">
                <button type="button" class="primary-btn" data-add-repair-service>إضافة خدمة</button>
                <button type="submit" class="ghost-btn settings-save-btn" disabled>حفظ</button>
              </div>
            </div>
            <div class="admin-table-wrap">
              <table class="admin-products-table settings-table repair-services-admin-table">
                <thead>
                  <tr>
                    <th>اسم الخدمة</th>
                    <th>الظهور</th>
                    <th>الحفظ</th>
                    <th>الحذف</th>
                    <th>ترتيب الظهور</th>
                  </tr>
                </thead>
                <tbody data-repair-services-body>${services}</tbody>
              </table>
            </div>
          </section>

          <section class="admin-panel repair-admin-box">
            <div class="panel-head">
              <div>
                <p class="eyebrow">البراندات</p>
                <h2>براندات الصيانة</h2>
              </div>
              <button type="submit" class="ghost-btn settings-save-btn" disabled>حفظ</button>
            </div>
            <div class="repair-brand-admin-grid">${brands}</div>
          </section>
        </form>
      `}
    </section>
  `;
}

function renderAdminCatalog() {
  return `
    <section class="admin-workspace">
      ${productAdminTabs()}
      ${state.adminTab === "phones" ? renderAdminPhones() : renderAdminAccessories()}
    </section>
  `;
}

function renderAdmin() {
  if (!state.authenticated) {
    app.innerHTML = renderLogin();
    return;
  }

  const adminTitles = {
    home: "إدارة الصفحة الرئيسية",
    catalog: "إدارة الهواتف والاكسسوارات",
    repair: "إدارة الصيانة وقطع الغيار"
  };

  const adminBody = {
    home: renderAdminHomeSettings,
    catalog: renderAdminCatalog,
    repair: renderAdminRepairSettings
  }[state.adminSection] || renderAdminHomeSettings;

  app.innerHTML = `
    ${adminShellHeader(true)}
    <section class="page-head">
      <div>
        <p class="eyebrow">لوحة الإدارة</p>
        <h1>${escapeHtml(adminTitles[state.adminSection] || adminTitles.home)}</h1>
      </div>
    </section>
    ${adminTabs()}
    ${adminBody()}
  `;
}

function normalizedSpecName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[^\u0600-\u06ffa-z0-9]+/g, "");
}

function specNameMatches(key, terms) {
  const normalizedKey = normalizedSpecName(key);
  return terms.some((term) => normalizedKey.includes(normalizedSpecName(term)));
}

const SPEC_ICONS = {
  processor: `<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4"/></svg>`,
  storage: `<svg viewBox="0 0 24 24"><path d="M6 6h12l2 5v7H4v-7z"/><path d="M8 17h8M9 10h6"/></svg>`,
  ram: `<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="8" rx="2"/><path d="M7 8V5M11 8V5M15 8V5M19 8V5M7 16v3M11 16v3M15 16v3M19 16v3"/><path d="M7 12h2M12 12h2M17 12h1"/></svg>`,
  camera: `<svg viewBox="0 0 24 24"><path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="14" r="3"/></svg>`,
  battery: `<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M10 1h4M9 8h6M9 12h6M9 16h6"/></svg>`,
  charge: `<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 10-13h-7z"/></svg>`,
  port: `<svg viewBox="0 0 24 24"><path d="M7 7v5a5 5 0 0 0 10 0V7"/><path d="M5 3h4v4H5zM15 3h4v4h-4zM12 17v4"/></svg>`,
  screen: `<svg viewBox="0 0 24 24"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2M10 6h4"/></svg>`,
  sim: `<svg viewBox="0 0 24 24"><path d="M7 3h7l3 3v15H7z"/><path d="M10 11h4M10 15h4"/></svg>`,
  esim: `<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M10 9h5M10 12h4M10 15h5"/></svg>`,
  warranty: `<svg viewBox="0 0 24 24"><path d="M12 2l3 5 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z"/><path d="m9 12 2 2 4-5"/></svg>`,
  quality: `<svg viewBox="0 0 24 24"><path d="M12 3l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.4 7.2 18l.9-5.4-3.9-3.8 5.4-.8z"/></svg>`,
  color: `<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18h1.5a2 2 0 0 0 0-4H12a5 5 0 0 1 0-10h1a2 2 0 0 0 0-4z"/><circle cx="7.5" cy="10" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="10" r="1"/></svg>`,
  brand: `<svg viewBox="0 0 24 24"><path d="M4 7h16v10H4z"/><path d="M7 7V5h10v2M8 12h8"/></svg>`,
  generic: `<svg viewBox="0 0 24 24"><path d="M6 4h12v16H6z"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>`
};

function specIconName(key) {
  if (specNameMatches(key, ["e-sim", "esim"])) return "esim";
  if (specNameMatches(key, ["المعالج", "processor", "chip"])) return "processor";
  if (specNameMatches(key, ["الذاكرة", "المساحة", "التخزين", "storage", "memory"])) return "storage";
  if (specNameMatches(key, ["الرامات", "رام", "ram"])) return "ram";
  if (specNameMatches(key, ["كاميرا", "camera"])) return "camera";
  if (specNameMatches(key, ["البطارية", "battery"])) return "battery";
  if (specNameMatches(key, ["سرعة الشحن", "واط", "watt"])) return "charge";
  if (specNameMatches(key, ["مدخل الشحن", "مدخل", "مخرج الوصلة", "type", "usb", "lightning"])) return "port";
  if (specNameMatches(key, ["الشاشة", "screen", "display"])) return "screen";
  if (specNameMatches(key, ["مدخل الشريحة", "الشريحة", "sim"])) return "sim";
  if (specNameMatches(key, ["ضمان", "warranty"])) return "warranty";
  if (specNameMatches(key, ["الجودة", "quality"])) return "quality";
  if (specNameMatches(key, ["اللون", "الألوان", "color"])) return "color";
  if (specNameMatches(key, ["الماركة", "البراند", "brand"])) return "brand";
  return "generic";
}

function specIconMarkup(key) {
  return `<span class="spec-icon" aria-hidden="true">${SPEC_ICONS[specIconName(key)] || SPEC_ICONS.generic}</span>`;
}

function pullSpecs(entries, termsList, usedKeys) {
  return termsList
    .map((terms) => {
      const entry = entries.find(([key]) => !usedKeys.has(key) && specNameMatches(key, Array.isArray(terms) ? terms : [terms]));
      if (entry) usedKeys.add(entry[0]);
      return entry;
    })
    .filter(Boolean);
}

function specEntryMarkup([key, value]) {
  return `
    <div>
      <dt>${specIconMarkup(key)}<span>${escapeHtml(key)}</span></dt>
      <dd>${escapeHtml(value)}</dd>
    </div>
  `;
}

function specPanelMarkup(title, entries) {
  if (!entries.length) return "";
  return `
    <section class="spec-panel">
      <h3>${escapeHtml(title)}</h3>
      <dl class="spec-list">
        ${entries.map(specEntryMarkup).join("")}
      </dl>
    </section>
  `;
}

function warrantyMarkup(entries) {
  if (!entries.length) return "";
  return `
    <section class="warranty-row" aria-label="الضمان">
      ${entries.map(([key, value]) => `
        <article class="warranty-card">
          <span class="warranty-title">${specIconMarkup(key)}<span>${escapeHtml(key)}</span></span>
          <strong>${escapeHtml(value)}</strong>
        </article>
      `).join("")}
    </section>
  `;
}

function splitSpecEntries(entries) {
  const columns = [[], []];
  entries.forEach((entry, index) => columns[index % 2].push(entry));
  return columns;
}

function phoneSpecGroups(entries) {
  const usedKeys = new Set();
  const warranty = entries.filter(([key]) => specNameMatches(key, ["ضمان"]));
  warranty.forEach(([key]) => usedKeys.add(key));
  entries
    .filter(([key]) => specNameMatches(key, ["الألوان المتوفرة", "الألوان المتاحة", "الألوان", "اللون"]))
    .forEach(([key]) => usedKeys.add(key));

  const deviceSpecs = pullSpecs(entries, [
    ["الكاميرا الخلفية 1", "الكاميرا الخلفية"],
    ["الكاميرا الخلفية 2"],
    ["الكاميرا الخلفية 3"],
    ["الكاميرا الأمامية"],
    ["الشاشة"],
    ["مدخل الشريحة"],
    ["e-sim", "esim"]
  ], usedKeys);

  const systemPower = pullSpecs(entries, [
    ["المعالج"],
    ["الذاكرة", "المساحة", "storage", "memory"],
    ["الرامات", "رام", "ram"],
    ["البطارية"],
    ["سرعة الشحن"],
    ["مدخل الشحن"],
    ["نظام التشغيل", "ios", "android"]
  ], usedKeys);

  const extra = entries.filter(([key]) => !usedKeys.has(key));
  extra.forEach((entry, index) => {
    if (index % 2 === 0) deviceSpecs.push(entry);
    else systemPower.push(entry);
  });

  return {
    groups: [
      { title: "مواصفات الجهاز", entries: deviceSpecs },
      { title: "النظام و الطاقة", entries: systemPower }
    ],
    warranty
  };
}

function chargerSpecGroups(entries) {
  const usedKeys = new Set();
  const warranty = entries.filter(([key]) => specNameMatches(key, ["ضمان"]));
  warranty.forEach(([key]) => usedKeys.add(key));

  const productData = pullSpecs(entries, [
    ["نوع الشاحن"],
    ["الماركة", "البراند"],
    ["الجودة"],
    ["سرعة الشحن", "القدرة"]
  ], usedKeys);

  const technicalSpecs = pullSpecs(entries, [
    ["عدد مداخل الشاحن"],
    ["نوع مدخل الشاحن", "نوع المدخل", "المنفذ"],
    ["مخرج الوصلة 1", "نوع مدخل الشاحن 1"],
    ["مخرج الوصلة 2", "نوع مدخل الشاحن 2"]
  ], usedKeys);

  entries
    .filter(([key]) => !usedKeys.has(key))
    .forEach((entry) => technicalSpecs.push(entry));

  return {
    groups: [
      { title: "بيانات المنتج", entries: productData },
      { title: "المواصفات", entries: technicalSpecs }
    ],
    warranty
  };
}

function accessorySpecGroups(product, entries) {
  if (product.category === "chargers") {
    return chargerSpecGroups(entries);
  }

  const warranty = entries.filter(([key]) => specNameMatches(key, ["ضمان"]));
  const warrantyKeys = new Set(warranty.map(([key]) => key));
  const regularSpecs = entries.filter(([key]) => !warrantyKeys.has(key));
  const [first, second] = splitSpecEntries(regularSpecs);

  return {
    groups: [
      { title: "بيانات المنتج", entries: first },
      { title: "المواصفات", entries: second }
    ],
    warranty
  };
}

function renderModalSpecs(product) {
  const entries = Object.entries(product.specs || {}).filter(([, value]) => String(value ?? "").trim());
  if (!entries.length) return "";
  const { groups, warranty } = product.type === "phone" ? phoneSpecGroups(entries) : accessorySpecGroups(product, entries);

  return `
    <section class="modal-specs">
      <div class="modal-spec-grid">
        ${groups.map((group) => specPanelMarkup(group.title, group.entries)).join("")}
      </div>
      ${warrantyMarkup(warranty)}
    </section>
  `;
}

function renderModal(product) {
  const isPhone = product.type === "phone";
  const group = isPhone ? brandById(product.brand).name : categoryById(product.category).name;
  const meta = isPhone ? `${group} - ${conditionText(product.condition)}` : accessoryCardLabel(product);
  const metaClass = isPhone ? conditionClass(product.condition) : "category-badge";
  const images = productImages(product);
  const availableColors = isPhone ? phoneSpec(product, ["الألوان المتوفرة", "الألوان المتاحة", "الألوان", "اللون"]) : "";

  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-modal-close>
      <section class="product-modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
        <button class="icon-btn close" type="button" data-modal-close aria-label="إغلاق">×</button>
        ${images.length ? `
          <div class="modal-media ${images.length > 1 ? "multi" : ""}">
            ${images.map((image, index) => `<img src="${escapeAttr(image)}" alt="${escapeAttr(product.name)} ${index + 1}">`).join("")}
          </div>
        ` : ""}
        <div class="modal-content">
          <div class="modal-summary">
            <div class="modal-pill-row">
              <span class="soft-pill ${metaClass}">${escapeHtml(meta)}</span>
              <span class="soft-pill ${availabilityClass(product.availability)}">${availabilityText(product.availability)}</span>
            </div>
            <h2 id="product-modal-title">${escapeHtml(product.name)}</h2>
            ${priceMarkup(product)}
          </div>
          ${product.description ? `<p class="description">${escapeHtml(product.description)}</p>` : ""}
          ${availableColors ? `
            <p class="modal-colors-line">
              <span>الألوان المتوفرة</span>
              <strong>${escapeHtml(availableColors)}</strong>
            </p>
          ` : ""}
          ${renderModalSpecs(product)}
        </div>
      </section>
    </div>
  `;
  modalRoot.querySelector(".close")?.focus();
}

function closeModal() {
  modalRoot.innerHTML = "";
}

function render() {
  updateActiveNav();
  closeModal();
  if (state.route === "home") return renderHome();
  if (state.route === "maintenance") return renderMaintenance();
  if (state.route === "accessories") return renderAccessories();
  if (state.route === "admin") return renderAdmin();
  return renderPhones();
}

async function handleLogin(form) {
  const formData = new FormData(form);
  try {
    const payload = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({
        username: formData.get("username"),
        password: formData.get("password")
      })
    });
    state.authenticated = true;
    scheduleAdminSessionExpiry(payload.expiresAt);
    showToast("تم تسجيل الدخول");
    render();
  } catch {
    showToast("اسم المستخدم أو كلمة المرور غير صحيح");
  }
}

async function handleSettingsSave(form, section) {
  const formData = new FormData(form);
  const next = normalizeSettings(settings());

  try {
    if (section === "contact") {
      next.contactRows = next.contactRows.map((row) => {
        const value = String(formData.get(row.id) || "").trim();
        const enabled = formData.has(`enabled:${row.id}`);
        if (row.type === "url" && value && !isValidHttpUrl(value)) {
          throw Object.assign(new Error("invalid_contact_url"), { fieldId: row.id });
        }
        if (row.type === "email" && value && !isValidEmail(value)) {
          throw Object.assign(new Error("invalid_contact_email"), { fieldId: row.id });
        }
        return { ...row, value, enabled };
      });
    }

    if (section === "social") {
      next.socialLinks = next.socialLinks.map((link) => {
        const rawUrl = String(formData.get(`url:${link.id}`) || "").trim();
        const url = link.id === "whatsapp" ? whatsappUrl(rawUrl) : rawUrl;
        const enabled = formData.has(`enabled:${link.id}`);
        if (link.id === "gmail" && enabled && !isValidEmail(url)) {
          throw Object.assign(new Error("invalid_social_link"), { fieldId: `url:${link.id}` });
        }
        if (link.id !== "gmail" && enabled && (!url || !isValidHttpUrl(url))) {
          throw Object.assign(new Error("invalid_social_link"), { fieldId: `url:${link.id}` });
        }
        return { ...link, url, enabled };
      });
    }

    if (section === "workingHours") {
      next.workingHours = next.workingHours.map((row) => {
        const opensAt = cleanTime(formData.get(`opensAt:${row.day}`), "");
        const closesAt = cleanTime(formData.get(`closesAt:${row.day}`), "");
        if (!opensAt || !closesAt) {
          throw Object.assign(new Error("invalid_working_hours"), { fieldId: `opensAt:${row.day}` });
        }
        return { ...row, opensAt, closesAt };
      });
      const branchMode = String(formData.get("branchMode") || "auto");
      const manualStatus = String(formData.get("manualStatus") || "open");
      next.branchStatus = {
        mode: branchMode === "manual" ? "manual" : "auto",
        manualStatus: ["open", "closed", "temporary"].includes(manualStatus) ? manualStatus : "open"
      };
    }

    if (section === "repair") {
      next.repairServices = repairServicesFromForm(form);
      next.repairBrands = next.repairBrands.map((brand) => ({
        ...brand,
        enabled: formData.has(`repairBrand:${brand.id}`)
      }));
    }

    const payload = await api("/api/settings", { method: "PUT", body: JSON.stringify(next) });
    state.settings = normalizeSettings(payload.settings || {});
    if (section === "repair") {
      showToast("تم حفظ بيانات الصيانة");
      renderAdmin();
      return;
    }
    if (section === "workingHours") {
      showToast("تم حفظ مواعيد العمل وحالة الفرع");
      renderAdmin();
      return;
    }
    showToast(section === "contact" ? "تم حفظ بيانات التواصل" : "تم حفظ روابط التواصل");
    renderAdmin();
  } catch (error) {
    if (error.fieldId) {
      const field = form.elements[error.fieldId];
      field?.focus();
    }
    if (error.message === "invalid_contact_url") {
      showToast("رابط الموقع الجغرافي غير صحيح");
    } else if (error.message === "invalid_contact_email") {
      showToast("اكتب بريد Gmail صحيح");
    } else if (error.message === "invalid_social_link") {
      showToast("اكتب رابط صحيح أو رقم واتساب أو بريد Gmail صحيح قبل تفعيل الظهور");
    } else {
      showToast("تعذر حفظ البيانات، راجع القيم وحاول مرة أخرى");
    }
  }
}

async function saveRepairServiceOrder(form) {
  const savedById = new Map(settings().repairServices.map((service) => [service.id, service]));
  const orderedServices = [...form.querySelectorAll("[data-repair-service-row]")]
    .map((row) => savedById.get(row.dataset.repairServiceRow))
    .filter(Boolean)
    .map((service, index) => ({ ...service, order: index + 1 }));

  if (!orderedServices.length) return;

  const next = normalizeSettings(settings());
  next.repairServices = orderedServices;

  try {
    const payload = await api("/api/settings", { method: "PUT", body: JSON.stringify(next) });
    state.settings = normalizeSettings(payload.settings || {});
    form.dataset.settingsBaseline = repairSettingsBaselineSnapshot();
    updateSettingsDirtyState(form);
    showToast("تم تحديث ترتيب الخدمات");
  } catch (error) {
    showToast("تعذر حفظ ترتيب الخدمات");
    console.error(error);
  }
}

function refreshProductOrderRows(list) {
  if (!list) return;
  [...list.querySelectorAll("[data-product-row]")].forEach((row, index) => {
    const number = row.querySelector(".product-order-number");
    if (number) number.textContent = String(index + 1);
  });
}

function productOrderSignature(list) {
  return [...(list?.querySelectorAll("[data-product-row]") || [])]
    .map((row) => row.dataset.productRow)
    .filter(Boolean)
    .join("|");
}

function catalogOrderSignature(list) {
  return [...(list?.querySelectorAll("[data-catalog-order-id]") || [])]
    .map((item) => item.dataset.catalogOrderId)
    .filter(Boolean)
    .join("|");
}

async function saveProductOrder(list) {
  const ids = [...list.querySelectorAll("[data-product-row]")]
    .map((row) => row.dataset.productRow)
    .filter(Boolean);
  if (ids.length < 2) return;

  try {
    const payload = await api("/api/products/reorder", {
      method: "PATCH",
      body: JSON.stringify({ ids })
    });
    state.products = payload.products || state.products;
    refreshProductOrderRows(list);
    showToast("تم تحديث ترتيب المنتجات");
  } catch (error) {
    showToast("تعذر حفظ ترتيب المنتجات");
    console.error(error);
    await loadProducts().catch(() => {});
    renderAdmin();
  }
}

async function moveProductOrderRow(button) {
  const row = button.closest("[data-product-row]");
  const list = row?.closest("[data-product-order-list]");
  if (!row || !list) return;

  const direction = button.dataset.productOrderMove;
  const sibling = direction === "up" ? row.previousElementSibling : row.nextElementSibling;
  if (!sibling) return;

  const signatureBefore = productOrderSignature(list);
  if (direction === "up") {
    list.insertBefore(row, sibling);
  } else {
    list.insertBefore(sibling, row);
  }
  refreshProductOrderRows(list);

  if (productOrderSignature(list) !== signatureBefore) {
    await saveProductOrder(list);
  }
}

async function saveCatalogOrder(list) {
  const type = list.dataset.catalogOrderList;
  const ids = [...list.querySelectorAll("[data-catalog-order-id]")]
    .map((item) => item.dataset.catalogOrderId)
    .filter(Boolean);
  if (!["brand", "category"].includes(type) || ids.length < 2) return;

  const next = normalizeSettings(settings());
  next.catalogOrder = {
    ...(next.catalogOrder || {}),
    [type === "brand" ? "brandIds" : "categoryIds"]: ids
  };

  try {
    const payload = await api("/api/settings", { method: "PUT", body: JSON.stringify(next) });
    state.settings = normalizeSettings(payload.settings || {});
    if (type === "brand") state.brands = orderedBrands();
    if (type === "category") state.categories = orderedCategories();
    showToast(type === "brand" ? "تم تحديث ترتيب البراندات" : "تم تحديث ترتيب الأقسام");
  } catch (error) {
    showToast("تعذر حفظ ترتيب الكتالوج");
    console.error(error);
    await loadSettings().catch(() => {});
    renderAdmin();
  }
}

async function updateProductVisibility(input) {
  const productId = input.dataset.productVisibleToggle;
  const product = state.products.find((item) => item.id === productId);
  if (!product) return;
  const visible = input.checked;
  input.disabled = true;

  try {
    const payload = await api(`/api/products/${encodeURIComponent(productId)}/visibility`, {
      method: "PATCH",
      body: JSON.stringify({ visible })
    });
    const index = state.products.findIndex((item) => item.id === productId);
    if (index !== -1 && payload.product) state.products[index] = payload.product;
    showToast(visible ? "تم إظهار المنتج" : "تم إخفاء المنتج");
  } catch (error) {
    input.checked = productIsVisible(product);
    showToast("تعذر تحديث ظهور المنتج");
    console.error(error);
  } finally {
    input.disabled = false;
  }
}

async function saveRepairServiceRow(form, row) {
  const labelInput = row.querySelector('input[name^="serviceLabel:"]');
  if (!labelInput?.value.trim()) {
    labelInput?.focus();
    labelInput?.reportValidity();
    return;
  }

  const rowId = String(row.dataset.repairServiceRow || "").trim();
  const savedById = new Map(settings().repairServices.map((service) => [service.id, service]));
  const nextServices = [...form.querySelectorAll("[data-repair-service-row]")]
    .map((serviceRow, index) => {
      const id = String(serviceRow.dataset.repairServiceRow || "").trim();
      const saved = savedById.get(id);
      if (serviceRow !== row && !saved) return null;
      return {
        ...(saved || { id }),
        label: serviceRow === row ? labelInput.value.trim() : saved.label,
        enabled: serviceRow === row
          ? Boolean(serviceRow.querySelector('input[name^="serviceEnabled:"]')?.checked)
          : Boolean(saved.enabled),
        order: index + 1
      };
    })
    .filter(Boolean);

  const next = normalizeSettings(settings());
  next.repairServices = nextServices;

  try {
    const payload = await api("/api/settings", { method: "PUT", body: JSON.stringify(next) });
    state.settings = normalizeSettings(payload.settings || {});
    const savedRow = state.settings.repairServices.find((service) => service.id === rowId);
    if (savedRow) {
      row.dataset.repairServiceBaseline = JSON.stringify({
        id: savedRow.id,
        label: savedRow.label,
        enabled: Boolean(savedRow.enabled)
      });
    }
    form.dataset.settingsBaseline = repairSettingsBaselineSnapshot();
    updateSettingsDirtyState(form);
    showToast("تم حفظ الخدمة");
  } catch (error) {
    showToast("تعذر حفظ الخدمة");
    console.error(error);
  }
}

function settingsRowSnapshot(row) {
  const value = row.querySelector("[data-settings-value]")?.value?.trim() || "";
  const enabled = Boolean(row.querySelector("[data-settings-enabled]")?.checked);
  return JSON.stringify({ value, enabled });
}

function repairSettingsBaselineSnapshot() {
  return JSON.stringify({
    services: settings().repairServices.map((service) => ({
      id: service.id,
      label: service.label,
      enabled: Boolean(service.enabled),
      order: Number(service.order) || 1
    })),
    brands: settings().repairBrands.map((brand) => ({
      id: brand.id,
      enabled: Boolean(brand.enabled)
    }))
  });
}

function repairServiceRowSnapshot(row) {
  const id = String(row.dataset.repairServiceRow || "").trim();
  const label = row.querySelector('input[name^="serviceLabel:"]')?.value?.trim() || "";
  const enabled = Boolean(row.querySelector('input[name^="serviceEnabled:"]')?.checked);
  return JSON.stringify({
    id,
    label,
    enabled
  });
}

function refreshRepairServiceRows(form) {
  const rows = [...form.querySelectorAll("[data-repair-service-row]")];
  rows.forEach((row, index) => {
    row.querySelector(".repair-order-number").textContent = String(index + 1);
  });
}

function repairServicesFromForm(form) {
  return [...form.querySelectorAll("[data-repair-service-row]")]
    .map((row, index) => {
      const id = String(row.dataset.repairServiceRow || `service-${index + 1}`).trim();
      const label = row.querySelector('input[name^="serviceLabel:"]')?.value?.trim() || "";
      const enabled = Boolean(row.querySelector('input[name^="serviceEnabled:"]')?.checked);
      return {
        id,
        label,
        enabled,
        order: index + 1
      };
    })
    .filter((service) => service.id && service.label)
    .map((service, index) => ({ ...service, order: index + 1 }));
}

function repairSettingsSnapshot(form) {
  const data = new FormData(form);
  return JSON.stringify({
    services: repairServicesFromForm(form),
    brands: settings().repairBrands.map((brand) => ({
      id: brand.id,
      enabled: data.has(`repairBrand:${brand.id}`)
    }))
  });
}

function numberFromField(field) {
  const value = String(field?.value || "").trim();
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function setNumericField(field, value, decimals = 0) {
  if (!field) return;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    field.value = "";
    return;
  }
  const rounded = decimals > 0
    ? Math.round(number * (10 ** decimals)) / (10 ** decimals)
    : Math.round(number);
  const text = String(rounded);
  field.value = text.includes(".") ? text.replace(/\.?0+$/, "") : text;
}

function syncOfferFields(form, sourceName) {
  if (!form) return;
  const priceInput = form.elements.price;
  const oldPriceInput = form.elements.oldPrice;
  const discountInput = form.elements.discountPercent;
  const price = numberFromField(priceInput);
  const oldPrice = numberFromField(oldPriceInput);
  const discount = numberFromField(discountInput);

  if (sourceName === "discountPercent") {
    if (discount === null || discount < 0 || discount >= 100) {
      return;
    }
    if (oldPrice !== null) {
      setNumericField(priceInput, oldPrice * (1 - (discount / 100)));
    } else if (price !== null) {
      setNumericField(oldPriceInput, price / (1 - (discount / 100)));
    }
    clearOfferPriceValidation(form);
    return;
  }

  if (sourceName === "oldPrice") {
    if (oldPrice === null) {
      if (discountInput) discountInput.value = "";
      return;
    }
    if (discount !== null && discount >= 0 && discount < 100) {
      setNumericField(priceInput, oldPrice * (1 - (discount / 100)));
      clearOfferPriceValidation(form);
      return;
    }
    if (price === null || oldPrice <= price) {
      if (discountInput) discountInput.value = "";
      return;
    }
    setNumericField(discountInput, ((oldPrice - price) / oldPrice) * 100, 2);
    clearOfferPriceValidation(form);
    return;
  }

  if (sourceName === "price") {
    if (price === null || oldPrice === null || oldPrice <= price) {
      if (discountInput) discountInput.value = "";
      return;
    }
    setNumericField(discountInput, ((oldPrice - price) / oldPrice) * 100, 2);
    clearOfferPriceValidation(form);
  }
}

function updateSettingsDirtyState(form) {
  if (form.dataset.settingsForm === "workingHours") {
    const isClean = workingHoursSnapshot(form) === form.dataset.settingsBaseline;
    form.querySelectorAll(".settings-save-btn").forEach((button) => {
      button.disabled = isClean;
    });
    return;
  }

  if (form.dataset.settingsForm === "repair") {
    refreshRepairServiceRows(form);
    const isClean = repairSettingsSnapshot(form) === form.dataset.settingsBaseline;
    form.querySelectorAll(".settings-save-btn:not(.repair-row-save-btn)").forEach((button) => {
      button.disabled = isClean;
    });
    form.querySelectorAll("[data-repair-service-row]").forEach((row) => {
      const button = row.querySelector(".repair-row-save-btn");
      if (!button) return;
      button.disabled = repairServiceRowSnapshot(row) === row.dataset.repairServiceBaseline;
    });
    return;
  }

  form.querySelectorAll("[data-settings-row]").forEach((row) => {
    const button = row.querySelector(".settings-save-btn");
    if (!button) return;
    button.disabled = settingsRowSnapshot(row) === row.dataset.settingsBaseline;
  });
}

function refreshBranchAdminButtons(form) {
  const mode = form.elements.branchMode?.value || "auto";
  const manualStatus = form.elements.manualStatus?.value || "open";
  const preview = form.querySelector("[data-branch-status-preview]");
  const visibleStatus = branchStatusMeta(branchStatusFromForm(form));
  form.querySelectorAll("[data-branch-mode-button]").forEach((button) => {
    button.classList.toggle("active", mode === button.dataset.branchModeButton);
  });
  form.querySelectorAll("[data-branch-status-button]").forEach((button) => {
    button.classList.toggle("active", mode === "manual" && manualStatus === button.dataset.branchStatusButton);
  });
  if (preview) {
    preview.classList.remove("open", "closed", "temporary");
    preview.classList.add(visibleStatus.className);
    const label = preview.querySelector("strong");
    if (label) label.textContent = `المركز ${visibleStatus.label}`;
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadImageFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("invalid_image"));
    image.src = dataUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

async function normalizeProductImage(file) {
  const maxSourceSize = 18 * 1024 * 1024;
  const maxOutputEdge = 1200;
  const mimeType = "image/webp";
  const quality = 0.84;

  if (!file || !String(file.type || "").startsWith("image/")) {
    throw new Error("invalid_image_file");
  }

  if (file.size > maxSourceSize) {
    throw new Error("image_source_too_large");
  }

  const sourceDataUrl = await readFileAsDataUrl(file);
  const image = await loadImageFromDataUrl(sourceDataUrl);
  const scale = Math.min(1, maxOutputEdge / Math.max(image.naturalWidth, image.naturalHeight));
  const outputWidth = Math.max(1, Math.round(image.naturalWidth * scale));
  const outputHeight = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = outputWidth;
  canvas.height = outputHeight;

  const context = canvas.getContext("2d", { alpha: false });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, outputWidth, outputHeight);
  context.drawImage(image, 0, 0, outputWidth, outputHeight);

  let blob = await canvasToBlob(canvas, mimeType, quality);
  let extension = "webp";

  if (!blob) {
    blob = await canvasToBlob(canvas, "image/jpeg", 0.86);
    extension = "jpg";
  }

  if (!blob) throw new Error("image_processing_failed");

  return {
    dataUrl: await readFileAsDataUrl(blob),
    fileName: `${file.name.replace(/\.[^.]+$/, "") || "product"}.${extension}`
  };
}

async function buildProductPayload(form, type) {
  const formData = new FormData(form);
  const payload = {
    type,
    name: formData.get("name"),
    price: formData.get("price"),
    oldPrice: formData.get("oldPrice"),
    image: formData.get("image"),
    image2: formData.get("image2"),
    availability: formData.get("availability") || "available",
    description: formData.get("description"),
    specs: {}
  };

  if (type === "phone") {
    payload.brand = formData.get("brand") || state.adminBrand;
    payload.condition = formData.get("condition");
    const imageRemoved = formData.get("removeImage") === "1";
    const image2Removed = formData.get("removeImage2") === "1";
    if (!payload.image && !imageRemoved) payload.image = fallbackImages.phone[payload.brand] || fallbackImages.phone.samsung;
    if (image2Removed) payload.image2 = "";

    const imageFile = form.querySelector('input[name="imageFile"]')?.files?.[0];
    if (imageFile) {
      const optimizedImage = await normalizeProductImage(imageFile);
      payload.imageName = optimizedImage.fileName;
      payload.imageData = optimizedImage.dataUrl;
    }

    const imageFile2 = form.querySelector('input[name="imageFile2"]')?.files?.[0];
    if (imageFile2) {
      const optimizedImage2 = await normalizeProductImage(imageFile2);
      payload.imageName2 = optimizedImage2.fileName;
      payload.imageData2 = optimizedImage2.dataUrl;
    }

    const processor = String(formData.get("processor") || "").trim();
    const storage = String(formData.get("storage") || "").trim();
    const ram = String(formData.get("ram") || "").trim();
    const rearCamera1 = String(formData.get("rearCamera1") || "").trim();
    const rearCamera2 = String(formData.get("rearCamera2") || "").trim();
    const rearCamera3 = String(formData.get("rearCamera3") || "").trim();
    const frontCamera = String(formData.get("frontCamera") || "").trim();
    const os = String(formData.get("os") || "").trim();
    const battery = String(formData.get("battery") || "").trim();
    const chargingSpeed = String(formData.get("chargingSpeed") || "").trim();
    const chargingPort = String(formData.get("chargingPort") || "").trim();
    const screen = String(formData.get("screen") || "").trim();
    const simSlots = String(formData.get("simSlots") || "").trim();
    const eSim = String(formData.get("eSim") || "").trim();
    const availableColors = String(formData.get("availableColors") || "").trim();
    const agentWarranty = String(formData.get("agentWarranty") || "").trim();
    const storeWarranty = buildStoreWarrantyValue(formData);
    if (processor) payload.specs["المعالج"] = processor;
    if (storage) payload.specs["الذاكرة"] = storage;
    if (ram) payload.specs["الرامات"] = ram;
    if (rearCamera1) payload.specs["الكاميرا الخلفية 1"] = `${rearCamera1}MP`;
    payload.specs["الكاميرا الخلفية 2"] = rearCamera2 ? `${rearCamera2}MP` : "لا يوجد";
    payload.specs["الكاميرا الخلفية 3"] = rearCamera3 ? `${rearCamera3}MP` : "لا يوجد";
    if (frontCamera) payload.specs["الكاميرا الأمامية"] = `${frontCamera}MP`;
    if (os) payload.specs["نظام التشغيل"] = os;
    if (battery) payload.specs["البطارية"] = `${battery} مللي أمبير`;
    if (chargingSpeed) payload.specs["سرعة الشحن"] = `${chargingSpeed}W`;
    if (chargingPort) payload.specs["مدخل الشحن"] = chargingPort;
    if (screen) payload.specs["الشاشة"] = `${screen} بوصة`;
    if (simSlots) payload.specs["مدخل الشريحة"] = simSlots;
    if (eSim) payload.specs["e-sim"] = eSim;
    if (availableColors) payload.specs["الألوان المتوفرة"] = availableColors;
    if (agentWarranty) payload.specs["ضمان الوكيل"] = agentWarranty;
    if (storeWarranty) payload.specs["ضمان المحل"] = storeWarranty;
  } else if (type === "repairPart") {
    payload.category = formData.get("category") || state.adminRepairPartCategory;
    payload.brand = formData.get("brand") || state.adminRepairPartBrand;
    payload.image = "";
    payload.image2 = "";
    payload.description = "";

    const category = repairPartCategoryById(payload.category);
    const brand = brandById(payload.brand);
    const phoneModel = String(formData.get("phoneModel") || "").trim();
    let batteryType = String(formData.get("batteryType") || "").trim();
    let batteryCapacity = String(formData.get("batteryCapacity") || "").trim();
    const quality = String(formData.get("quality") || "").trim();
    const isBatteryCategory = isBatteryRepairPartCategory(payload.category);
    if (!isBatteryCategory) {
      batteryType = "";
      batteryCapacity = "";
    }
    const addSpec = (key, value, suffix = "") => {
      const cleanValue = String(value || "").trim();
      if (!cleanValue) return;
      payload.specs[key] = suffix ? `${cleanValue}${suffix}` : cleanValue;
    };

    addSpec("براند الهاتف", brand.name);
    addSpec("موديل الجهاز", phoneModel);
    addSpec("نوع قطعة الغيار", category.name);
    addSpec("خامة البطارية", batteryType);
    addSpec("مساحة البطارية", batteryCapacity, " ملى امبير");
    addSpec("الجودة", quality);
    payload.name = `${category.name} ${brand.name} ${phoneModel}`.trim();
  } else {
    payload.category = formData.get("category") || state.adminCategory;
    const isScreenProduct = payload.category === "screen";
    const imageRemoved = formData.get("removeImage") === "1";
    const image2Removed = formData.get("removeImage2") === "1";
    if (isScreenProduct) {
      payload.image = "";
      payload.image2 = "";
    } else if (!payload.image && !imageRemoved) {
      payload.image = fallbackImages.accessory[payload.category] || fallbackImages.accessory.cases;
    }
    if (image2Removed) payload.image2 = "";

    const imageFile = form.querySelector('input[name="imageFile"]')?.files?.[0];
    if (!isScreenProduct && imageFile) {
      const optimizedImage = await normalizeProductImage(imageFile);
      payload.imageName = optimizedImage.fileName;
      payload.imageData = optimizedImage.dataUrl;
    }

    const imageFile2 = form.querySelector('input[name="imageFile2"]')?.files?.[0];
    if (!isScreenProduct && imageFile2) {
      const optimizedImage2 = await normalizeProductImage(imageFile2);
      payload.imageName2 = optimizedImage2.fileName;
      payload.imageData2 = optimizedImage2.dataUrl;
    }

    const addSpec = (key, value, suffix = "") => {
      const cleanValue = String(value || "").trim();
      if (!cleanValue) return;
      payload.specs[key] = suffix ? `${cleanValue}${suffix}` : cleanValue;
    };

    if (payload.category === "chargers") {
      const selectedChargerKind = formData.get("chargerKind") || state.adminChargerKind;
      const hasChargingHead = selectedChargerKind === "شاحن كامل (رأس + وصلة)" || selectedChargerKind === "رأس شاحن";
      const isFullCharger = selectedChargerKind === "شاحن كامل (رأس + وصلة)";
      const isCable = selectedChargerKind === "وصلة شاحن";
      payload.brand = String(formData.get("accessoryBrand") || "").trim();
      addSpec("نوع الشاحن", selectedChargerKind);
      addSpec("الماركة", formData.get("accessoryBrand"));
      addSpec("الجودة", formData.get("quality"));
      if (hasChargingHead) {
        addSpec("عدد مداخل الشاحن", formData.get("portCount"));
        addSpec("نوع مدخل الشاحن", formData.get("connector"));
        addSpec("سرعة الشحن", formData.get("wattage"), "W");
      }
      if (isFullCharger) {
        addSpec("مخرج الوصلة 1", formData.get("cableOutput1"));
        addSpec("مخرج الوصلة 2", formData.get("cableOutput2"));
      }
      if (isCable) {
        addSpec("نوع مدخل الشاحن 1", formData.get("cableConnector1"));
        addSpec("نوع مدخل الشاحن 2", formData.get("cableConnector2"));
        const cableLength = String(formData.get("cableLength") || "").trim();
        addSpec("طول السلك", cableLength && Number(cableLength) > 0 ? `${cableLength} متر` : "غير محدد");
      }
      addSpec("ضمان الوكيل", formData.get("agentWarranty"));
      addSpec("ضمان المحل", buildStoreWarrantyValue(formData));
    } else if (payload.category === "audio") {
      const selectedAudioKind = formData.get("audioKind") || state.adminAudioKind;
      payload.brand = String(formData.get("accessoryBrand") || "").trim();
      addSpec("الماركة", formData.get("accessoryBrand"));
      addSpec("نوع السماعة", selectedAudioKind);
      addSpec("طريقة الاتصال", formData.get("connection"));
      addSpec("الجودة", formData.get("quality"));
      if (["Airbuds", "سماعات رقبة", "headphones"].includes(selectedAudioKind)) {
        addSpec("مدة التشغيل", buildDurationValue(formData));
        addSpec("مدى الاتصال", formData.get("connectionRange"), " متر");
        addSpec("مدخل الشحن", formData.get("audioChargingPort"));
        addSpec("الألوان المتاحة", String(formData.get("availableColors") || "").trim() || "غير محدد");
      } else if (selectedAudioKind !== "سماعات سلك") {
        addSpec("التوافق", formData.get("compatibility"));
      }
      addSpec("ضمان الوكيل", formData.get("agentWarranty"));
      addSpec("ضمان المحل", buildStoreWarrantyValue(formData));
    } else if (payload.category === "powerbanks") {
      const portCount = Number(formData.get("powerBankPortCount") || 2);
      const includedCable = String(formData.get("includedCable") || "لا يوجد").trim();
      payload.brand = String(formData.get("accessoryBrand") || "").trim();
      addSpec("الماركة", formData.get("accessoryBrand"));
      addSpec("الجودة", formData.get("quality"));
      addSpec("السعة", formData.get("capacity"), " مللي أمبير");
      addSpec("عدد المداخل", String(portCount));
      for (let index = 1; index <= portCount; index += 1) {
        addSpec(`مدخل ${index}`, formData.get(`powerBankPort${index}`));
      }
      addSpec("الشحن المغناطيسى", formData.get("magneticCharging"));
      addSpec("سلك مرفق بالعلبة", includedCable);
      if (includedCable === "يوجد") {
        addSpec("مخرج الوصلة 1", formData.get("powerBankCableOutput1"));
        addSpec("مخرج الوصلة 2", formData.get("powerBankCableOutput2"));
      }
      addSpec("ضمان الوكيل", formData.get("agentWarranty"));
      addSpec("ضمان المحل", buildStoreWarrantyValue(formData));
    } else if (payload.category === "watches") {
      payload.brand = String(formData.get("accessoryBrand") || "").trim();
      addSpec("الماركة", formData.get("accessoryBrand"));
      addSpec("الجودة", formData.get("quality"));
      addSpec("المقاس", formData.get("watchSize"));
      addSpec("التوافق", formData.get("compatibility"));
      addSpec("دعم المكالمات", formData.get("callSupport"));
      addSpec("مقاومة الماء", formData.get("waterResistance"));
      addSpec("البطارية", formData.get("watchBattery"));
      addSpec("طريقة الاتصال", formData.get("watchConnection") || "Bluetooth");
      addSpec("مدة التشغيل", buildDurationValue(formData));
      addSpec("مدى الاتصال", formData.get("connectionRange"), " متر");
      addSpec("مدخل الشحن", formData.get("watchChargingPort"));
      addSpec("الألوان المتاحة", String(formData.get("availableColors") || "").trim() || "غير محدد");
      addSpec("ضمان الوكيل", formData.get("agentWarranty"));
      addSpec("ضمان المحل", buildStoreWarrantyValue(formData));
    } else if (payload.category === "cases") {
      payload.brand = "";
      addSpec("براند الهاتف", formData.get("phoneBrandSpec"));
      addSpec("موديل الهاتف", formData.get("phoneModel"));
      addSpec("الخامة", formData.get("material"));
      addSpec("اللون", formData.get("color"));
      addSpec("ضمان الوكيل", formData.get("agentWarranty"));
      addSpec("ضمان المحل", buildStoreWarrantyValue(formData));
    } else if (payload.category === "screen") {
      const phoneBrand = String(formData.get("phoneBrandSpec") || "").trim();
      const phoneModel = String(formData.get("phoneModel") || "").trim();
      const coverage = String(formData.get("screenCoverage") || "").trim();
      const protectionType = String(formData.get("protectionType") || "").trim();
      const screenBrand = String(formData.get("screenBrand") || "").trim();
      payload.brand = screenBrand;
      addSpec("براند الهاتف", phoneBrand);
      addSpec("موديل الجهاز", phoneModel);
      addSpec("قسم الاسكرينة", coverage);
      addSpec("نوع الحماية", protectionType);
      addSpec("براند الاسكرينة", screenBrand);
      payload.name = `${phoneBrand} ${phoneModel} ${coverage}`.trim() || String(formData.get("name") || "").trim();
      payload.description = "";
    } else {
      payload.brand = String(formData.get("accessoryBrandText") || "").trim();
      addSpec("نوع الاكسسوار", formData.get("accessoryType"));
      addSpec("الماركة", formData.get("accessoryBrandText"));
      addSpec("الجودة", formData.get("quality"));
      addSpec("التوافق", formData.get("compatibilityText"));
      addSpec("ضمان الوكيل", formData.get("agentWarranty"));
      addSpec("ضمان المحل", buildStoreWarrantyValue(formData));
    }
  }

  return payload;
}

function clearOfferPriceValidation(form) {
  const oldPriceInput = form?.elements?.oldPrice;
  const discountInput = form?.elements?.discountPercent;
  if (oldPriceInput) oldPriceInput.setCustomValidity("");
  if (discountInput) discountInput.setCustomValidity("");
}

function updateStoreWarrantyField(field) {
  if (!field) return;
  const unit = field.querySelector('[name="storeWarrantyUnit"]')?.value || "لا يوجد";
  const numberInput = field.querySelector('[name="storeWarrantyAmount"]');
  field.dataset.unit = unit;
  if (!numberInput) return;
  const isNone = unit === "لا يوجد";
  numberInput.required = !isNone;
  if (isNone) numberInput.value = "";
}

function updatePowerBankDynamicFields(form) {
  if (!form) return;
  const portCount = Number(form.querySelector('[name="powerBankPortCount"]')?.value || 2);
  form.querySelectorAll("[data-powerbank-port-field]").forEach((field) => {
    const index = Number(field.dataset.powerbankPortField);
    const isVisible = index <= portCount;
    const select = field.querySelector("select");
    field.hidden = !isVisible;
    if (select) {
      select.required = isVisible;
      select.disabled = !isVisible;
    }
  });

  const hasIncludedCable = form.querySelector('[name="includedCable"]')?.value === "يوجد";
  form.querySelectorAll("[data-powerbank-cable-field]").forEach((field) => {
    const select = field.querySelector("select");
    field.hidden = !hasIncludedCable;
    if (select) {
      select.required = hasIncludedCable;
      select.disabled = !hasIncludedCable;
    }
  });
}

async function handleProductSave(form, type) {
  const endpoint = state.editingId ? `/api/products/${encodeURIComponent(state.editingId)}` : "/api/products";
  const method = state.editingId ? "PUT" : "POST";

  try {
    const price = Number(form.elements.price?.value || 0);
    const oldPriceInput = form.elements.oldPrice;
    const discountInput = form.elements.discountPercent;
    const oldPrice = oldPriceInput?.value ? Number(oldPriceInput.value) : null;
    const discount = discountInput?.value ? Number(discountInput.value) : null;
    if (discount !== null && (!Number.isFinite(discount) || discount < 0 || discount >= 100)) {
      const message = "نسبة الخصم لازم تكون أقل من 100%";
      discountInput.setCustomValidity(message);
      showToast(message);
      discountInput.reportValidity();
      discountInput.focus();
      return;
    }
    if (oldPrice !== null && oldPrice <= price) {
      const message = "السعر قبل الخصم لازم يكون أعلى من السعر بعد الخصم";
      oldPriceInput.setCustomValidity(message);
      showToast(message);
      oldPriceInput.reportValidity();
      oldPriceInput.focus();
      return;
    }

    if (method === "POST" && !window.confirm("تأكيد إضافة المنتج؟")) return;
    if (method === "PUT" && !window.confirm("حفظ التعديلات على المنتج؟")) return;
    const payload = await buildProductPayload(form, type);
    await api(endpoint, { method, body: JSON.stringify(payload) });
    const groupName = type === "phone"
      ? brandById(payload.brand).name
      : type === "repairPart"
      ? repairPartCategoryById(payload.category).name
      : categoryById(payload.category).name;
    state.editingId = null;
    state.adminPhoneAction = type === "phone" && method === "PUT" ? "edit" : state.adminPhoneAction;
    state.adminAccessoryAction = type === "accessory" && method === "PUT" ? "edit" : state.adminAccessoryAction;
    state.adminRepairPartAction = type === "repairPart" && method === "PUT" ? "edit" : state.adminRepairPartAction;
    await loadProducts();
    showToast(method === "PUT" ? `تم حفظ تعديل المنتج داخل ${groupName}` : `تمت إضافة المنتج داخل ${groupName}`);
    render();
  } catch (error) {
    showToast(productSaveErrorMessage(error));
    console.error(error);
    return;
    if (["invalid_image_file", "invalid_image", "image_processing_failed"].includes(error.message)) {
      showToast("الصورة غير صالحة، جرّب صورة أخرى");
    } else if (error.message === "image_source_too_large") {
      showToast("الصورة كبيرة جدًا، اختار صورة أقل من 18 ميجا");
    } else if (error.message === "invalid_old_price") {
      showToast("السعر قبل الخصم لازم يكون أعلى من السعر بعد الخصم");
    } else {
      showToast("راجع البيانات وحاول مرة أخرى");
    }
    console.error(error);
  }
}

document.addEventListener("click", async (event) => {
  const link = event.target.closest("[data-link]");
  if (link) {
    event.preventDefault();
    navigate(link.getAttribute("href"));
    return;
  }

  if (event.target.closest("[data-working-hours-toggle]")) {
    state.showWorkingHours = !state.showWorkingHours;
    renderHome();
    return;
  }

  const branchModeButton = event.target.closest("[data-branch-mode-button]");
  if (branchModeButton) {
    const form = branchModeButton.closest("[data-settings-form='workingHours']");
    if (form) {
      form.elements.branchMode.value = branchModeButton.dataset.branchModeButton || "auto";
      refreshBranchAdminButtons(form);
      updateSettingsDirtyState(form);
    }
    return;
  }

  const branchStatusButton = event.target.closest("[data-branch-status-button]");
  if (branchStatusButton) {
    const form = branchStatusButton.closest("[data-settings-form='workingHours']");
    if (form) {
      form.elements.branchMode.value = "manual";
      form.elements.manualStatus.value = branchStatusButton.dataset.branchStatusButton || "open";
      refreshBranchAdminButtons(form);
      updateSettingsDirtyState(form);
    }
    return;
  }

  const maintenanceTab = event.target.closest("[data-maintenance-tab]");
  if (maintenanceTab) {
    state.maintenanceTab = maintenanceTab.dataset.maintenanceTab === "parts" ? "parts" : "services";
    window.history.pushState({}, "", state.maintenanceTab === "parts" ? "/maintenance/parts" : "/maintenance");
    state.route = "maintenance";
    renderMaintenance();
    return;
  }

  const maintenancePartCategory = event.target.closest("[data-maintenance-part-category]");
  if (maintenancePartCategory) {
    state.maintenancePartCategory = maintenancePartCategory.dataset.maintenancePartCategory || "all";
    state.route = "maintenance";
    state.maintenanceTab = "parts";
    window.history.pushState({}, "", "/maintenance/parts");
    renderMaintenance();
    return;
  }

  const brandFilter = event.target.closest("[data-brand-filter]");
  if (brandFilter) {
    state.phoneBrand = brandFilter.dataset.brandFilter;
    if (state.route !== "phones") {
      window.history.pushState({}, "", "/phones");
      state.route = "phones";
    }
    render();
    return;
  }

  const categoryFilter = event.target.closest("[data-category-filter]");
  if (categoryFilter) {
    state.accessoryCategory = categoryFilter.dataset.categoryFilter;
    state.accessoryScreenBrand = "";
    state.accessorySection = state.accessoryCategory === "screen" ? "" : "all";
    if (state.route !== "accessories") {
      window.history.pushState({}, "", "/accessories");
      state.route = "accessories";
    }
    render();
    return;
  }

  const screenBrandFilter = event.target.closest("[data-accessory-screen-brand]");
  if (screenBrandFilter) {
    state.accessoryScreenBrand = screenBrandFilter.dataset.accessoryScreenBrand;
    state.accessorySection = "";
    renderAccessories();
    return;
  }

  const accessorySection = event.target.closest("[data-accessory-section]");
  if (accessorySection) {
    state.accessorySection = accessorySection.dataset.accessorySection;
    renderAccessories();
    return;
  }

  const condition = event.target.closest("[data-condition]");
  if (condition) {
    state.phoneCondition = condition.dataset.condition;
    renderPhones();
    return;
  }

  if (event.target.closest("[data-clear-phone-filters]")) {
    state.phoneCondition = "all";
    state.phoneBrand = "all";
    state.phoneSearch = "";
    state.phonePriceMin = "";
    state.phonePriceMax = "";
    renderPhones();
    return;
  }

  if (event.target.closest("[data-clear-accessory-filters]")) {
    state.accessoryCategory = "all";
    state.accessorySection = "all";
    state.accessoryScreenBrand = "";
    state.accessorySearch = "";
    state.accessoryPriceMin = "";
    state.accessoryPriceMax = "";
    renderAccessories();
    return;
  }

  const productCardButton = event.target.closest("[data-open-product]");
  if (productCardButton) {
    const product = state.products.find((item) => item.id === productCardButton.dataset.openProduct);
    if (product) renderModal(product);
    return;
  }

  const imagePreviewButton = event.target.closest("[data-preview-product-image]");
  if (imagePreviewButton) {
    renderImagePreviewModal(imagePreviewButton.dataset.previewProductImage);
    return;
  }

  const imageRemoveButton = event.target.closest("[data-remove-product-image]");
  if (imageRemoveButton) {
    removeProductImageFromForm(imageRemoveButton);
    markEditableFormDirty(imageRemoveButton);
    return;
  }

  const imageClearButton = event.target.closest("[data-clear-product-image-input]");
  if (imageClearButton) {
    resetProductImageInput(imageClearButton.closest("[data-product-image-field]"));
    markEditableFormDirty(imageClearButton);
    return;
  }

  const adminNavToggle = event.target.closest("[data-admin-nav-toggle]");
  if (adminNavToggle) {
    setAdminNavOpen(adminNavToggle.getAttribute("aria-expanded") !== "true");
    return;
  }

  if (event.target.closest("[data-admin-nav-close]")) {
    closeAdminNav();
    return;
  }

  const productModalCloseButton = event.target.closest(".product-modal [data-modal-close]");
  if (productModalCloseButton || event.target.matches(".modal-backdrop[data-modal-close]")) {
    closeModal();
    return;
  }

  const adminStatButton = event.target.closest("[data-admin-phone-stat]");
  if (adminStatButton) {
    renderAdminPhoneStatsModal(adminStatButton.dataset.adminPhoneStat);
    return;
  }

  const adminAccessoryStatButton = event.target.closest("[data-admin-accessory-stat]");
  if (adminAccessoryStatButton) {
    renderAdminAccessoryStatsModal(adminAccessoryStatButton.dataset.adminAccessoryStat);
    return;
  }

  if (event.target.closest("[data-admin-stats-close]") || event.target.matches("[data-admin-stats-backdrop]")) {
    closeModal();
    return;
  }

  if (event.target.closest("[data-admin-phones-reset]")) {
    state.adminSection = "catalog";
    state.adminTab = "phones";
    state.adminBrand = "";
    state.adminPhoneAction = "";
    state.adminPhoneSearch = "";
    state.editingId = null;
    closeModal();
    renderAdmin();
    return;
  }

  if (event.target.closest("[data-admin-accessories-reset]")) {
    state.adminSection = "catalog";
    state.adminTab = "accessories";
    state.adminCategory = "";
    state.adminAccessoryAction = "";
    state.adminAccessorySearch = "";
    state.adminAccessoryBrand = "";
    state.adminChargerKind = "";
    state.adminScreenCoverage = "";
    state.adminAudioKind = "";
    state.editingId = null;
    closeModal();
    renderAdmin();
    return;
  }

  if (event.target.closest("[data-admin-repair-parts-reset]")) {
    state.adminSection = "repair";
    state.adminRepairTab = "parts";
    state.adminRepairPartCategory = "";
    state.adminRepairPartBrand = "";
    state.adminRepairPartAction = "";
    state.adminRepairPartSearch = "";
    state.editingId = null;
    closeModal();
    renderAdmin();
    return;
  }

  const adminSection = event.target.closest("[data-admin-section]");
  if (adminSection) {
    closeAdminNav();
    state.adminSection = adminSection.dataset.adminSection;
    if (state.adminSection === "repair") {
      state.adminRepairTab = "services";
    }
    state.editingId = null;
    state.adminPhoneAction = "";
    state.adminPhoneSearch = "";
    state.adminAccessoryAction = "";
    state.adminAccessorySearch = "";
    state.adminAccessoryBrand = "";
    state.adminChargerKind = "";
    state.adminScreenCoverage = "";
    state.adminAudioKind = "";
    if (state.adminSection !== "repair") {
      state.adminRepairPartCategory = "";
      state.adminRepairPartBrand = "";
      state.adminRepairPartAction = "";
      state.adminRepairPartSearch = "";
    }
    renderAdmin();
    return;
  }

  const productOrderMoveButton = event.target.closest("[data-product-order-move]");
  if (productOrderMoveButton) {
    await moveProductOrderRow(productOrderMoveButton);
    return;
  }

  const adminRepairTab = event.target.closest("[data-admin-repair-tab]");
  if (adminRepairTab) {
    state.adminSection = "repair";
    state.adminRepairTab = adminRepairTab.dataset.adminRepairTab === "parts" ? "parts" : "services";
    state.editingId = null;
    state.adminRepairPartAction = "";
    state.adminRepairPartSearch = "";
    renderAdmin();
    return;
  }

  const repairPartCategorySelect = event.target.closest("[data-admin-repair-part-category]");
  if (repairPartCategorySelect) {
    state.adminSection = "repair";
    state.adminRepairTab = "parts";
    state.adminRepairPartCategory = repairPartCategorySelect.dataset.adminRepairPartCategory || "";
    state.adminRepairPartAction = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const repairPartBrandSelect = event.target.closest("[data-admin-repair-part-brand]");
  if (repairPartBrandSelect) {
    state.adminSection = "repair";
    state.adminRepairTab = "parts";
    state.adminRepairPartBrand = repairPartBrandSelect.dataset.adminRepairPartBrand || "";
    state.adminRepairPartAction = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const addRepairService = event.target.closest("[data-add-repair-service]");
  if (addRepairService) {
    const form = addRepairService.closest("[data-settings-form='repair']");
    const body = form?.querySelector("[data-repair-services-body]");
    if (!form || !body) return;
    const id = `service-${Date.now().toString(36)}`;
    const order = body.querySelectorAll("[data-repair-service-row]").length + 1;
    body.insertAdjacentHTML("beforeend", renderRepairServiceAdminRow({ id, label: "", enabled: true, order, isNew: true }, order, order));
    updateSettingsDirtyState(form);
    body.querySelector(`[data-repair-service-row="${id}"] input`)?.focus();
    return;
  }

  const saveRepairService = event.target.closest("[data-save-repair-service-row]");
  if (saveRepairService) {
    const form = saveRepairService.closest("[data-settings-form='repair']");
    const row = saveRepairService.closest("[data-repair-service-row]");
    if (!form || !row) return;
    await saveRepairServiceRow(form, row);
    return;
  }

  const deleteRepairService = event.target.closest("[data-delete-repair-service]");
  if (deleteRepairService) {
    const form = deleteRepairService.closest("[data-settings-form='repair']");
    deleteRepairService.closest("[data-repair-service-row]")?.remove();
    if (form) updateSettingsDirtyState(form);
    return;
  }

  const tab = event.target.closest("[data-admin-tab]");
  if (tab) {
    state.adminSection = "catalog";
    state.adminTab = tab.dataset.adminTab;
    state.editingId = null;
    state.adminPhoneAction = "";
    state.adminPhoneSearch = "";
    state.adminAccessoryAction = "";
    state.adminAccessorySearch = "";
    state.adminAccessoryBrand = "";
    state.adminChargerKind = "";
    state.adminScreenCoverage = "";
    state.adminAudioKind = "";
    renderAdmin();
    return;
  }

  const adminBrandSelect = event.target.closest("[data-admin-brand-select]");
  if (adminBrandSelect) {
    state.adminBrand = adminBrandSelect.dataset.adminBrandSelect;
    state.adminPhoneAction = "";
    state.adminPhoneSearch = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const adminCategorySelect = event.target.closest("[data-admin-category-select]");
  if (adminCategorySelect) {
    state.adminCategory = adminCategorySelect.dataset.adminCategorySelect;
    state.adminAccessoryAction = "";
    state.adminAccessorySearch = "";
    state.adminAccessoryBrand = "";
    state.adminChargerKind = "";
    state.adminScreenCoverage = "";
    state.adminAudioKind = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const chargerKindSelect = event.target.closest("[data-admin-charger-kind]");
  if (chargerKindSelect) {
    state.adminChargerKind = chargerKindSelect.dataset.adminChargerKind;
    state.adminAccessoryAction = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const audioKindSelect = event.target.closest("[data-admin-audio-kind]");
  if (audioKindSelect) {
    state.adminAudioKind = audioKindSelect.dataset.adminAudioKind;
    state.adminAccessoryAction = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const screenCoverageSelect = event.target.closest("[data-admin-screen-coverage]");
  if (screenCoverageSelect) {
    state.adminScreenCoverage = screenCoverageSelect.dataset.adminScreenCoverage;
    state.adminAccessoryAction = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const accessoryBrandSelect = event.target.closest("[data-admin-accessory-brand]");
  if (accessoryBrandSelect) {
    state.adminAccessoryBrand = accessoryBrandSelect.dataset.adminAccessoryBrand || "";
    state.adminAccessoryAction = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const phoneAction = event.target.closest("[data-admin-phone-action]");
  if (phoneAction) {
    state.adminPhoneAction = phoneAction.dataset.adminPhoneAction;
    if (state.adminPhoneAction === "add") ensurePhoneAddDefaults();
    state.adminPhoneSearch = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const accessoryAction = event.target.closest("[data-admin-accessory-action]");
  if (accessoryAction) {
    state.adminAccessoryAction = accessoryAction.dataset.adminAccessoryAction;
    if (state.adminAccessoryAction === "add") ensureAccessoryAddDefaults();
    state.adminAccessorySearch = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const repairPartAction = event.target.closest("[data-admin-repair-part-action]");
  if (repairPartAction) {
    state.adminSection = "repair";
    state.adminRepairTab = "parts";
    state.adminRepairPartAction = repairPartAction.dataset.adminRepairPartAction;
    if (state.adminRepairPartAction === "add") ensureRepairPartAddDefaults();
    state.adminRepairPartSearch = "";
    state.editingId = null;
    renderAdmin();
    return;
  }

  const fieldOption = event.target.closest("[data-field-option]");
  if (fieldOption) {
    const fieldName = fieldOption.dataset.fieldOption;
    const wrapper = fieldOption.closest("[data-segmented-field]");
    wrapper?.querySelectorAll("[data-field-option]").forEach((button) => {
      button.classList.toggle("active", button === fieldOption);
    });
    const input = wrapper?.querySelector('input[type="hidden"]');
    if (input) {
      input.value = fieldOption.dataset.fieldValue;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return;
  }

  const storeWarrantyUnit = event.target.closest("[data-store-warranty-unit]");
  if (storeWarrantyUnit) {
    updateStoreWarrantyField(storeWarrantyUnit.closest("[data-store-warranty-field]"));
    return;
  }

  if (event.target.closest("[data-cancel-phone-form]")) {
    state.editingId = null;
    state.adminPhoneAction = "";
    renderAdmin();
    return;
  }

  if (event.target.closest("[data-cancel-accessory-form]")) {
    state.editingId = null;
    state.adminAccessoryAction = "";
    renderAdmin();
    return;
  }

  if (event.target.closest("[data-cancel-repair-part-form]")) {
    state.editingId = null;
    state.adminRepairPartAction = "";
    renderAdmin();
    return;
  }

  if (event.target.closest("[data-clear-admin-phone-search]")) {
    state.adminPhoneSearch = "";
    renderAdmin();
    return;
  }

  if (event.target.closest("[data-clear-admin-accessory-search]")) {
    state.adminAccessorySearch = "";
    renderAdmin();
    return;
  }

  if (event.target.closest("[data-clear-admin-repair-part-search]")) {
    state.adminRepairPartSearch = "";
    renderAdmin();
    return;
  }

  const editButton = event.target.closest("[data-edit-product]");
  if (editButton) {
    const product = state.products.find((item) => item.id === editButton.dataset.editProduct);
    if (!product) return;
    state.editingId = product.id;
    state.adminSection = product.type === "repairPart" ? "repair" : "catalog";
    state.adminTab = product.type === "phone" ? "phones" : "accessories";
    if (product.type === "phone") {
      state.adminBrand = product.brand;
      state.adminPhoneAction = "edit";
    }
    if (product.type === "accessory") {
      state.adminCategory = product.category;
      state.adminAccessoryAction = "edit";
      state.adminAccessoryBrand = product.category === "chargers"
        ? chargerBrand(product)
        : product.category === "audio"
        ? audioBrand(product)
        : product.category === "powerbanks"
        ? powerBankBrand(product)
        : product.category === "screen"
        ? screenPhoneBrand(product)
        : "";
      state.adminChargerKind = product.category === "chargers" ? chargerKind(product) : "";
      state.adminScreenCoverage = product.category === "screen" ? screenCoverage(product) : "";
      state.adminAudioKind = product.category === "audio" ? audioKind(product) : "";
    }
    if (product.type === "repairPart") {
      state.adminRepairTab = "parts";
      state.adminRepairPartCategory = product.category;
      state.adminRepairPartBrand = product.brand;
      state.adminRepairPartAction = "edit";
    }
    renderAdmin();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  const deleteButton = event.target.closest("[data-delete-product]");
  if (deleteButton) {
    const product = state.products.find((item) => item.id === deleteButton.dataset.deleteProduct);
    if (!product) return;
    const ok = window.confirm(`حذف ${product.name}؟`);
    if (!ok) return;
    try {
      await api(`/api/products/${encodeURIComponent(product.id)}`, { method: "DELETE" });
      await loadProducts();
      showToast("تم حذف المنتج");
      if (state.adminTab === "phones") state.adminPhoneAction = "delete";
      if (state.adminTab === "accessories") state.adminAccessoryAction = "delete";
      if (state.adminSection === "repair" && state.adminRepairTab === "parts") state.adminRepairPartAction = "delete";
      renderAdmin();
    } catch (error) {
      showToast("تعذر الحذف");
      console.error(error);
    }
    return;
  }

  if (event.target.closest("[data-logout]")) {
    await api("/api/logout", { method: "POST", body: "{}" });
    state.authenticated = false;
    state.adminSessionExpiresAt = null;
    clearAdminSessionTimer();
    state.editingId = null;
    showToast("تم تسجيل الخروج");
    renderAdmin();
  }
});

document.addEventListener("dragstart", (event) => {
  const catalogItem = event.target.closest("[data-catalog-order-item]");
  if (catalogItem) {
    draggedCatalogOrderItem = catalogItem;
    draggedCatalogOrderSnapshot = catalogOrderSignature(catalogItem.closest("[data-catalog-order-list]"));
    draggedCatalogOrderItem.classList.add("is-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", catalogItem.dataset.catalogOrderId || "");
    return;
  }

  const productHandle = event.target.closest("[data-product-order-handle]");
  if (productHandle) {
    draggedProductRow = productHandle.closest("[data-product-row]");
    if (!draggedProductRow) return;
    draggedProductOrderSnapshot = productOrderSignature(draggedProductRow.closest("[data-product-order-list]"));
    draggedProductRow.classList.add("is-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", draggedProductRow.dataset.productRow || "");
    return;
  }

  const handle = event.target.closest("[data-repair-order-handle]");
  if (!handle) return;
  draggedRepairServiceRow = handle.closest("[data-repair-service-row]");
  if (!draggedRepairServiceRow) return;
  draggedRepairServiceRow.classList.add("is-dragging");
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", draggedRepairServiceRow.dataset.repairServiceRow || "");
});

document.addEventListener("dragover", (event) => {
  if (draggedCatalogOrderItem) {
    const targetItem = event.target.closest("[data-catalog-order-item]");
    if (!targetItem || targetItem === draggedCatalogOrderItem || targetItem.parentElement !== draggedCatalogOrderItem.parentElement) return;
    event.preventDefault();
    const rect = targetItem.getBoundingClientRect();
    const isRtl = window.getComputedStyle(targetItem.parentElement).direction === "rtl";
    const insertAfter = isRtl ? event.clientX < rect.left + (rect.width / 2) : event.clientX > rect.left + (rect.width / 2);
    targetItem.parentElement.insertBefore(draggedCatalogOrderItem, insertAfter ? targetItem.nextSibling : targetItem);
    return;
  }

  if (draggedProductRow) {
    const targetRow = event.target.closest("[data-product-row]");
    if (!targetRow || targetRow === draggedProductRow || targetRow.parentElement !== draggedProductRow.parentElement) return;
    event.preventDefault();
    const rect = targetRow.getBoundingClientRect();
    const insertAfter = event.clientY > rect.top + (rect.height / 2);
    targetRow.parentElement.insertBefore(draggedProductRow, insertAfter ? targetRow.nextSibling : targetRow);
    refreshProductOrderRows(targetRow.parentElement);
    return;
  }

  if (!draggedRepairServiceRow) return;
  const targetRow = event.target.closest("[data-repair-service-row]");
  if (!targetRow || targetRow === draggedRepairServiceRow || targetRow.parentElement !== draggedRepairServiceRow.parentElement) return;
  event.preventDefault();
  const rect = targetRow.getBoundingClientRect();
  const insertAfter = event.clientY > rect.top + (rect.height / 2);
  targetRow.parentElement.insertBefore(draggedRepairServiceRow, insertAfter ? targetRow.nextSibling : targetRow);
  const form = targetRow.closest("[data-settings-form='repair']");
  if (form) {
    refreshRepairServiceRows(form);
    updateSettingsDirtyState(form);
  }
});

document.addEventListener("drop", async (event) => {
  if (draggedCatalogOrderItem) {
    event.preventDefault();
    const item = draggedCatalogOrderItem;
    const list = item.closest("[data-catalog-order-list]");
    item.classList.remove("is-dragging");
    draggedCatalogOrderItem = null;
    const changed = list && catalogOrderSignature(list) !== draggedCatalogOrderSnapshot;
    draggedCatalogOrderSnapshot = "";
    if (changed) await saveCatalogOrder(list);
    return;
  }

  if (draggedProductRow) {
    event.preventDefault();
    const row = draggedProductRow;
    const list = row.closest("[data-product-order-list]");
    row.classList.remove("is-dragging");
    draggedProductRow = null;
    if (list) {
      refreshProductOrderRows(list);
      const changed = productOrderSignature(list) !== draggedProductOrderSnapshot;
      draggedProductOrderSnapshot = "";
      if (changed) await saveProductOrder(list);
    }
    return;
  }

  if (!draggedRepairServiceRow) return;
  event.preventDefault();
  const row = draggedRepairServiceRow;
  const form = row.closest("[data-settings-form='repair']");
  row.classList.remove("is-dragging");
  draggedRepairServiceRow = null;
  if (form) {
    refreshRepairServiceRows(form);
    updateSettingsDirtyState(form);
    await saveRepairServiceOrder(form);
  }
});

document.addEventListener("dragend", async () => {
  if (draggedCatalogOrderItem) {
    const list = draggedCatalogOrderItem.closest("[data-catalog-order-list]");
    draggedCatalogOrderItem.classList.remove("is-dragging");
    draggedCatalogOrderItem = null;
    const changed = list && catalogOrderSignature(list) !== draggedCatalogOrderSnapshot;
    draggedCatalogOrderSnapshot = "";
    if (changed) await saveCatalogOrder(list);
    return;
  }

  if (draggedProductRow) {
    const list = draggedProductRow.closest("[data-product-order-list]");
    draggedProductRow.classList.remove("is-dragging");
    draggedProductRow = null;
    if (list) {
      refreshProductOrderRows(list);
      const changed = productOrderSignature(list) !== draggedProductOrderSnapshot;
      draggedProductOrderSnapshot = "";
      if (changed) await saveProductOrder(list);
    }
    return;
  }

  if (!draggedRepairServiceRow) return;
  const form = draggedRepairServiceRow.closest("[data-settings-form='repair']");
  draggedRepairServiceRow.classList.remove("is-dragging");
  draggedRepairServiceRow = null;
  if (form) {
    refreshRepairServiceRows(form);
    updateSettingsDirtyState(form);
  }
});

document.addEventListener("submit", async (event) => {
  const loginForm = event.target.closest("[data-login-form]");
  if (loginForm) {
    event.preventDefault();
    await handleLogin(loginForm);
    return;
  }

  const phoneFilters = event.target.closest('[data-filter-form="phones"]');
  if (phoneFilters) {
    event.preventDefault();
    const formData = new FormData(phoneFilters);
    const search = String(formData.get("search") || "").trim();
    const min = String(formData.get("min") || "").trim();
    const max = String(formData.get("max") || "").trim();
    if (min && max && Number(min) > Number(max)) {
      showToast("السعر من لازم يكون أقل من السعر إلى");
      phoneFilters.elements.min?.focus();
      return;
    }
    state.phoneSearch = search;
    state.phonePriceMin = min;
    state.phonePriceMax = max;
    renderPhones();
    return;
  }

  const accessoryFilters = event.target.closest('[data-filter-form="accessories"]');
  if (accessoryFilters) {
    event.preventDefault();
    const formData = new FormData(accessoryFilters);
    const search = String(formData.get("search") || "").trim();
    const min = String(formData.get("min") || "").trim();
    const max = String(formData.get("max") || "").trim();
    if (min && max && Number(min) > Number(max)) {
      showToast("السعر من لازم يكون أقل من السعر إلى");
      accessoryFilters.elements.min?.focus();
      return;
    }
    state.accessorySearch = search;
    state.accessoryPriceMin = min;
    state.accessoryPriceMax = max;
    renderAccessories();
    return;
  }

  const settingsForm = event.target.closest("[data-settings-form]");
  if (settingsForm) {
    event.preventDefault();
    if (!settingsForm.checkValidity()) {
      settingsForm.reportValidity();
      return;
    }
    await handleSettingsSave(settingsForm, settingsForm.dataset.settingsForm);
    return;
  }

  const productForm = event.target.closest("[data-product-form]");
  if (productForm) {
    event.preventDefault();
    if (!productForm.checkValidity()) {
      productForm.reportValidity();
      return;
    }
    const type = productForm.dataset.productForm;
    await handleProductSave(productForm, type);
  }
});

function markEditableFormDirty(target) {
  const form = target.closest?.('[data-product-form][data-form-mode="edit"]');
  if (!form) return;
  const saveButton = form.querySelector(".save-edit-btn");
  if (saveButton) saveButton.disabled = false;
}

document.addEventListener("input", (event) => {
  markEditableFormDirty(event.target);

  if (event.target.matches("[data-whatsapp-number]")) {
    event.target.value = event.target.value.replace(/\D/g, "");
  }

  if (event.target.matches('[name="price"], [name="oldPrice"], [name="discountPercent"]')) {
    const form = event.target.closest("[data-product-form]");
    clearOfferPriceValidation(form);
    syncOfferFields(form, event.target.name);
  }

  const settingsForm = event.target.closest?.("[data-settings-form]");
  if (settingsForm) {
    if (settingsForm.dataset.settingsForm === "workingHours") refreshBranchAdminButtons(settingsForm);
    updateSettingsDirtyState(settingsForm);
  }
});

document.addEventListener("change", async (event) => {
  if (event.target.matches("[data-product-visible-toggle]")) {
    await updateProductVisibility(event.target);
    return;
  }

  if (event.target.matches("[data-product-image-input]")) {
    updateProductImageFieldFromFile(event.target);
  }

  markEditableFormDirty(event.target);
  const settingsForm = event.target.closest?.("[data-settings-form]");
  if (settingsForm) {
    if (settingsForm.dataset.settingsForm === "workingHours") refreshBranchAdminButtons(settingsForm);
    updateSettingsDirtyState(settingsForm);
  }
});

document.addEventListener("change", (event) => {
  if (event.target.matches('[name="powerBankPortCount"], [name="includedCable"]')) {
    updatePowerBankDynamicFields(event.target.closest("[data-product-form]"));
  }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-admin-phone-search]")) {
    state.adminPhoneSearch = event.target.value;
    renderAdmin();
    const input = document.querySelector("[data-admin-phone-search]");
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }

  if (event.target.matches("[data-admin-accessory-search]")) {
    state.adminAccessorySearch = event.target.value;
    renderAdmin();
    const input = document.querySelector("[data-admin-accessory-search]");
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }

  if (event.target.matches("[data-admin-repair-part-search]")) {
    state.adminRepairPartSearch = event.target.value;
    renderAdmin();
    const input = document.querySelector("[data-admin-repair-part-search]");
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    closeAdminNav();
  }
  const card = event.target.closest?.("[data-open-product]");
  if (card && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    const product = state.products.find((item) => item.id === card.dataset.openProduct);
    if (product) renderModal(product);
  }
});

window.addEventListener("resize", () => {
  if (window.innerWidth > 700) closeAdminNav();
});

window.addEventListener("popstate", () => {
  state.route = routeFromPath();
  state.maintenanceTab = maintenanceTabFromPath();
  state.editingId = null;
  render();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    refreshCustomerData({ force: true }).catch(() => {});
  }
});

init();
