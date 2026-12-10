var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/data/affiliateDefaults.ts
var VALID_AFFILIATE_TEMPLATES, DEFAULT_AFFILIATE_DISCLOSURE, DEFAULT_AFFILIATE_SETTINGS, DEFAULT_AFFILIATE_PLATFORMS;
var init_affiliateDefaults = __esm({
  "src/data/affiliateDefaults.ts"() {
    VALID_AFFILIATE_TEMPLATES = [
      "comparison-offers",
      "horizontal-card",
      "product-grid",
      "featured-spotlight",
      "comparison-table"
    ];
    DEFAULT_AFFILIATE_DISCLOSURE = "Affiliate Disclosure: Some product links in this guide are affiliate links. If you purchase through them, EIRVAN may earn a small commission at no additional cost to you.";
    DEFAULT_AFFILIATE_SETTINGS = {
      id: "global",
      defaultBlogTemplate: "comparison-offers",
      defaultStoreTemplate: "product-grid",
      productsPerRow: 3,
      defaultButtonText: "Buy Now",
      showPrices: true,
      showOriginalPrices: true,
      showMarketplaceNames: true,
      showMarketplaceLogos: true,
      defaultRecommendationLabel: "Recommended Gear",
      affiliateDisclosureText: DEFAULT_AFFILIATE_DISCLOSURE,
      spacingPreset: "comfortable",
      mobileDisplayMode: "stack",
      updatedAt: "2026-01-01T00:00:00.000Z"
    };
    DEFAULT_AFFILIATE_PLATFORMS = [
      {
        id: "amazon",
        name: "Amazon",
        slug: "amazon",
        domainPatterns: ["amazon.com", "amzn.to", "amazon.co.uk", "amazon.ca", "amazon.de", "amazon.in", "a.co"],
        defaultButtonLabel: "Buy Now",
        accentColor: "#92400e",
        iconUrl: "",
        isActive: true,
        displayOrder: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      {
        id: "daraz",
        name: "Daraz",
        slug: "daraz",
        domainPatterns: ["daraz.pk", "daraz.com.bd", "daraz.lk", "daraz.com.np", "click.daraz"],
        defaultButtonLabel: "Shop on Daraz",
        accentColor: "#c2410c",
        iconUrl: "",
        isActive: true,
        displayOrder: 2,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      {
        id: "ebay",
        name: "eBay",
        slug: "ebay",
        domainPatterns: ["ebay.com", "ebay.co.uk", "ebay.ca", "ebay.de", "ebay.us", "rover.ebay.com"],
        defaultButtonLabel: "View on eBay",
        accentColor: "#1e3a8a",
        iconUrl: "",
        isActive: true,
        displayOrder: 3,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      {
        id: "etsy",
        name: "Etsy",
        slug: "etsy",
        domainPatterns: ["etsy.com", "tidd.ly"],
        defaultButtonLabel: "View on Etsy",
        accentColor: "#9a3412",
        iconUrl: "",
        isActive: true,
        displayOrder: 4,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      {
        id: "aliexpress",
        name: "AliExpress",
        slug: "aliexpress",
        domainPatterns: ["aliexpress.com", "s.click.aliexpress.com", "aliexpress.us"],
        defaultButtonLabel: "Buy on AliExpress",
        accentColor: "#991b1b",
        iconUrl: "",
        isActive: true,
        displayOrder: 5,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      {
        id: "walmart",
        name: "Walmart",
        slug: "walmart",
        domainPatterns: ["walmart.com", "walmart.ca"],
        defaultButtonLabel: "Buy at Walmart",
        accentColor: "#1d4ed8",
        iconUrl: "",
        isActive: true,
        displayOrder: 6,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      },
      {
        id: "other",
        name: "Official Store",
        slug: "other",
        domainPatterns: [],
        defaultButtonLabel: "Check Offer",
        accentColor: "#1c1917",
        iconUrl: "",
        isActive: true,
        displayOrder: 7,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    ];
  }
});

// src/utils/interactiveTools.ts
var VALID_TOOL_POSITIONS;
var init_interactiveTools = __esm({
  "src/utils/interactiveTools.ts"() {
    VALID_TOOL_POSITIONS = [
      "top",
      "after-intro",
      "middle",
      "after-heading",
      "before-sources",
      "bottom"
    ];
  }
});

// src/utils/affiliateSecurity.ts
var affiliateSecurity_exports = {};
__export(affiliateSecurity_exports, {
  MAX_AFFILIATE_SECTIONS_PER_ARTICLE: () => MAX_AFFILIATE_SECTIONS_PER_ARTICLE,
  MAX_PRODUCTS_PER_AFFILIATE_SECTION: () => MAX_PRODUCTS_PER_AFFILIATE_SECTION,
  buildAffiliateOutboundHref: () => buildAffiliateOutboundHref,
  buildAffiliateProductPath: () => buildAffiliateProductPath,
  detectPlatformFromUrl: () => detectPlatformFromUrl,
  filterPublicStoreAffiliateProducts: () => filterPublicStoreAffiliateProducts,
  formatAffiliatePrice: () => formatAffiliatePrice,
  formatOfferCtaLabel: () => formatOfferCtaLabel,
  getEffectiveOfferOriginalPrice: () => getEffectiveOfferOriginalPrice,
  normalizeAffiliateOffer: () => normalizeAffiliateOffer,
  normalizeAffiliatePlatform: () => normalizeAffiliatePlatform,
  normalizeAffiliateProduct: () => normalizeAffiliateProduct,
  normalizeAffiliateSettings: () => normalizeAffiliateSettings,
  normalizeArticleAffiliateSections: () => normalizeArticleAffiliateSections,
  normalizeCurrencyCode: () => normalizeCurrencyCode,
  normalizeTemplateId: () => normalizeTemplateId,
  resolveAffiliateOffersForProduct: () => resolveAffiliateOffersForProduct,
  resolveAffiliateTemplateId: () => resolveAffiliateTemplateId,
  sanitizeAffiliateId: () => sanitizeAffiliateId,
  sanitizeAffiliateSlug: () => sanitizeAffiliateSlug,
  sanitizeHexColor: () => sanitizeHexColor,
  sanitizeImageOrLogoUrl: () => sanitizeImageOrLogoUrl,
  validateAffiliateUrl: () => validateAffiliateUrl
});
function sanitizeAffiliateId(raw, prefix = "aff") {
  if (typeof raw === "string") {
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "").slice(0, 128);
    if (cleaned.length >= 2) return cleaned;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`.slice(0, 128);
}
function sanitizeAffiliateSlug(raw, fallbackTitle) {
  const source = typeof raw === "string" && raw.trim() ? raw : fallbackTitle || "";
  const cleaned = source.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
  return cleaned || `affiliate-item-${Date.now().toString(36)}`;
}
function sanitizeHexColor(raw, fallback = "#1c1917") {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) return trimmed.toLowerCase();
  }
  return fallback;
}
function normalizeCurrencyCode(raw, fallback = "USD") {
  if (typeof raw === "string") {
    const code = raw.trim().toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
    if (code.length === 3) return code;
  }
  return fallback;
}
function isPrivateOrLocalHostname(hostname) {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number(n));
    if (octets.some((o) => o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (host === "::1" || host === "::" || host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")) {
    return true;
  }
  if (!host.includes(".")) return true;
  return false;
}
function validateAffiliateUrl(rawUrl) {
  if (typeof rawUrl !== "string") {
    return { valid: false, normalizedUrl: "", hostname: "", reason: "Affiliate URL must be a string." };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: "", hostname: "", reason: "Affiliate URL is required." };
  }
  if (trimmed.length > 2e3) {
    return { valid: false, normalizedUrl: "", hostname: "", reason: "Affiliate URL exceeds 2,000 characters." };
  }
  if (/[\r\n\t\x00-\x1f]/.test(trimmed)) {
    return { valid: false, normalizedUrl: "", hostname: "", reason: "Affiliate URL contains invalid control characters." };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return { valid: false, normalizedUrl: "", hostname: "", reason: "Affiliate URL must begin with https:// or http://." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { valid: false, normalizedUrl: "", hostname: "", reason: "Only http:// and https:// affiliate URLs are allowed." };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, normalizedUrl: "", hostname: "", reason: "Affiliate URL must not contain embedded credentials." };
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return { valid: false, normalizedUrl: "", hostname: "", reason: "Local or private network URLs cannot be used as affiliate destinations." };
    }
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      hostname: parsed.hostname.toLowerCase()
    };
  } catch {
    return { valid: false, normalizedUrl: "", hostname: "", reason: "Affiliate URL is malformed." };
  }
}
function sanitizeImageOrLogoUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim().slice(0, 1200);
  if (!trimmed || /[\r\n\x00-\x1f]/.test(trimmed)) return "";
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) return "";
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}
function detectPlatformFromUrl(url, platforms = DEFAULT_AFFILIATE_PLATFORMS) {
  const check = validateAffiliateUrl(url);
  if (!check.valid || !check.hostname) return null;
  const host = check.hostname.replace(/^www\./, "");
  const ordered = [...platforms].filter((p) => p && Array.isArray(p.domainPatterns) && p.domainPatterns.length > 0).sort((a, b) => a.displayOrder - b.displayOrder);
  for (const platform of ordered) {
    for (const patternRaw of platform.domainPatterns) {
      const pattern = String(patternRaw || "").trim().toLowerCase().replace(/^www\./, "");
      if (!pattern) continue;
      if (host === pattern || host.endsWith(`.${pattern}`) || host.includes(pattern)) {
        return platform;
      }
    }
  }
  return null;
}
function normalizeTemplateId(raw, fallback = "comparison-offers") {
  if (typeof raw === "string" && VALID_AFFILIATE_TEMPLATES.includes(raw)) {
    return raw;
  }
  return fallback;
}
function resolveAffiliateTemplateId(options) {
  if (options.sectionOverride && VALID_AFFILIATE_TEMPLATES.includes(options.sectionOverride)) {
    return options.sectionOverride;
  }
  if (options.productPreferred && VALID_AFFILIATE_TEMPLATES.includes(options.productPreferred)) {
    return options.productPreferred;
  }
  return normalizeTemplateId(options.globalDefault, "comparison-offers");
}
function formatAffiliatePrice(amount, currency = "USD") {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  const code = normalizeCurrencyCode(currency, "USD");
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}
function getEffectiveOfferOriginalPrice(currentPrice, originalPrice) {
  if (typeof originalPrice !== "number" || !Number.isFinite(originalPrice) || originalPrice <= 0) {
    return void 0;
  }
  if (typeof currentPrice === "number" && Number.isFinite(currentPrice) && currentPrice > 0) {
    return originalPrice > currentPrice ? originalPrice : void 0;
  }
  return originalPrice;
}
function formatOfferCtaLabel(options) {
  const custom = (options.customButtonLabel || "").trim();
  const base = custom || (options.platformDefaultButtonLabel || "").trim() || (options.globalDefaultButtonText || "").trim() || "Buy Now";
  const platformName = (options.platformName || "").trim();
  if (!platformName || options.showMarketplaceNames === false) {
    return base;
  }
  const lowerBase = base.toLowerCase();
  const lowerPlat = platformName.toLowerCase();
  if (lowerBase.includes(lowerPlat)) {
    return base;
  }
  return `${platformName} \u2013 ${base}`;
}
function normalizeAffiliatePlatform(raw, fallbackOrder = 99) {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw;
  const name = typeof obj.name === "string" ? obj.name.trim().slice(0, 80) : "";
  if (!name) return null;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const slug = sanitizeAffiliateSlug(obj.slug, name).slice(0, 64);
  const id = sanitizeAffiliateId(obj.id || slug, "platform");
  const domainPatterns = Array.isArray(obj.domainPatterns) ? Array.from(
    new Set(
      obj.domainPatterns.map((d) => String(d || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]).filter((d) => d.length >= 3 && d.length <= 120)
    )
  ).slice(0, 30) : [];
  return {
    id,
    name,
    slug,
    domainPatterns,
    defaultButtonLabel: typeof obj.defaultButtonLabel === "string" && obj.defaultButtonLabel.trim() ? obj.defaultButtonLabel.trim().slice(0, 60) : "Buy Now",
    accentColor: sanitizeHexColor(obj.accentColor, "#1c1917"),
    ...sanitizeImageOrLogoUrl(obj.iconUrl) ? { iconUrl: sanitizeImageOrLogoUrl(obj.iconUrl) } : {},
    isActive: typeof obj.isActive === "boolean" ? obj.isActive : true,
    displayOrder: typeof obj.displayOrder === "number" && Number.isFinite(obj.displayOrder) ? Math.max(0, Math.min(9999, Math.floor(obj.displayOrder))) : fallbackOrder,
    createdAt: typeof obj.createdAt === "string" && obj.createdAt.trim() ? obj.createdAt.slice(0, 64) : nowIso,
    updatedAt: typeof obj.updatedAt === "string" && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : nowIso
  };
}
function normalizeAffiliateProduct(raw) {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw;
  const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 220) : "";
  if (!title) return null;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const id = sanitizeAffiliateId(obj.id, "affprod");
  const slug = sanitizeAffiliateSlug(obj.slug, title);
  const rawPrice = typeof obj.displayPrice === "number" && Number.isFinite(obj.displayPrice) && obj.displayPrice > 0 ? Math.round(obj.displayPrice * 100) / 100 : void 0;
  const rawOrig = typeof obj.originalPrice === "number" && Number.isFinite(obj.originalPrice) && obj.originalPrice > 0 ? Math.round(obj.originalPrice * 100) / 100 : void 0;
  const rawRating = typeof obj.rating === "number" && Number.isFinite(obj.rating) && obj.rating >= 0.5 && obj.rating <= 5 ? Math.round(obj.rating * 10) / 10 : void 0;
  const specs = Array.isArray(obj.specs) ? obj.specs.map((s) => {
    if (!s || typeof s !== "object") return null;
    const row = s;
    const label = typeof row.label === "string" ? row.label.trim().slice(0, 120) : "";
    const value = typeof row.value === "string" ? row.value.trim().slice(0, 300) : "";
    return label && value ? { label, value } : null;
  }).filter((s) => Boolean(s)).slice(0, 24) : [];
  const galleryImages = Array.isArray(obj.galleryImages) ? Array.from(
    new Set(obj.galleryImages.map((u) => sanitizeImageOrLogoUrl(u)).filter(Boolean))
  ).slice(0, 12) : [];
  const keyFeatures = Array.isArray(obj.keyFeatures) ? obj.keyFeatures.map((f) => String(f || "").trim().slice(0, 260)).filter(Boolean).slice(0, 16) : [];
  const highlights = Array.isArray(obj.highlights) ? obj.highlights.map((h) => String(h || "").trim().slice(0, 180)).filter(Boolean).slice(0, 10) : [];
  const categories = Array.isArray(obj.categories) ? Array.from(new Set(obj.categories.map((c) => String(c || "").trim().slice(0, 80)).filter(Boolean))).slice(0, 10) : [];
  const assignedArticleIds = Array.isArray(obj.assignedArticleIds) ? Array.from(new Set(obj.assignedArticleIds.map((a) => String(a || "").trim().slice(0, 128)).filter(Boolean))).slice(0, 50) : [];
  const preferredTemplate = typeof obj.preferredTemplate === "string" && VALID_AFFILIATE_TEMPLATES.includes(obj.preferredTemplate) ? obj.preferredTemplate : void 0;
  return {
    id,
    title,
    slug,
    shortDescription: typeof obj.shortDescription === "string" ? obj.shortDescription.trim().slice(0, 600) : "",
    fullDescription: typeof obj.fullDescription === "string" ? obj.fullDescription.trim().slice(0, 8e3) : "",
    mainImageUrl: sanitizeImageOrLogoUrl(obj.mainImageUrl),
    galleryImages,
    keyFeatures,
    specs,
    highlights,
    ...rawPrice !== void 0 ? { displayPrice: rawPrice } : {},
    ...rawOrig !== void 0 ? { originalPrice: rawOrig } : {},
    currency: normalizeCurrencyCode(obj.currency, "USD"),
    ...rawRating !== void 0 ? { rating: rawRating } : {},
    categories,
    featured: Boolean(obj.featured),
    status: obj.status === "published" ? "published" : "draft",
    showInStore: Boolean(obj.showInStore),
    ...preferredTemplate ? { preferredTemplate } : {},
    assignedArticleIds,
    createdAt: typeof obj.createdAt === "string" && obj.createdAt.trim() ? obj.createdAt.slice(0, 64) : nowIso,
    updatedAt: typeof obj.updatedAt === "string" && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : nowIso
  };
}
function normalizeAffiliateOffer(raw, fallbackOrder = 0) {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw;
  const productId = typeof obj.productId === "string" ? obj.productId.trim().slice(0, 128) : "";
  const platformId = typeof obj.platformId === "string" ? obj.platformId.trim().slice(0, 128) : "";
  const urlCheck = validateAffiliateUrl(obj.affiliateUrl);
  if (!productId || !platformId || !urlCheck.valid) return null;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const currentPrice = typeof obj.currentPrice === "number" && Number.isFinite(obj.currentPrice) && obj.currentPrice > 0 ? Math.round(obj.currentPrice * 100) / 100 : void 0;
  const originalPrice = typeof obj.originalPrice === "number" && Number.isFinite(obj.originalPrice) && obj.originalPrice > 0 ? Math.round(obj.originalPrice * 100) / 100 : void 0;
  return {
    id: sanitizeAffiliateId(obj.id, "offer"),
    productId,
    platformId,
    ...typeof obj.platformName === "string" && obj.platformName.trim() ? { platformName: obj.platformName.trim().slice(0, 80) } : {},
    affiliateUrl: urlCheck.normalizedUrl,
    ...currentPrice !== void 0 ? { currentPrice } : {},
    ...originalPrice !== void 0 ? { originalPrice } : {},
    currency: normalizeCurrencyCode(obj.currency, "USD"),
    ...typeof obj.availabilityText === "string" && obj.availabilityText.trim() ? { availabilityText: obj.availabilityText.trim().slice(0, 120) } : {},
    ...typeof obj.offerNote === "string" && obj.offerNote.trim() ? { offerNote: obj.offerNote.trim().slice(0, 200) } : {},
    ...typeof obj.customButtonLabel === "string" && obj.customButtonLabel.trim() ? { customButtonLabel: obj.customButtonLabel.trim().slice(0, 60) } : {},
    isActive: typeof obj.isActive === "boolean" ? obj.isActive : true,
    displayOrder: typeof obj.displayOrder === "number" && Number.isFinite(obj.displayOrder) ? Math.max(0, Math.min(9999, Math.floor(obj.displayOrder))) : fallbackOrder,
    createdAt: typeof obj.createdAt === "string" && obj.createdAt.trim() ? obj.createdAt.slice(0, 64) : nowIso,
    updatedAt: typeof obj.updatedAt === "string" && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : nowIso
  };
}
function normalizeAffiliateSettings(raw) {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_AFFILIATE_SETTINGS };
  }
  const obj = raw;
  const perRow = obj.productsPerRow === 2 || obj.productsPerRow === 3 || obj.productsPerRow === 4 ? obj.productsPerRow : DEFAULT_AFFILIATE_SETTINGS.productsPerRow;
  const spacingPreset = obj.spacingPreset === "compact" || obj.spacingPreset === "comfortable" || obj.spacingPreset === "spacious" ? obj.spacingPreset : DEFAULT_AFFILIATE_SETTINGS.spacingPreset;
  const mobileDisplayMode = obj.mobileDisplayMode === "stack" || obj.mobileDisplayMode === "compact-cards" ? obj.mobileDisplayMode : DEFAULT_AFFILIATE_SETTINGS.mobileDisplayMode;
  return {
    id: "global",
    defaultBlogTemplate: normalizeTemplateId(obj.defaultBlogTemplate, DEFAULT_AFFILIATE_SETTINGS.defaultBlogTemplate),
    defaultStoreTemplate: normalizeTemplateId(obj.defaultStoreTemplate, DEFAULT_AFFILIATE_SETTINGS.defaultStoreTemplate),
    productsPerRow: perRow,
    defaultButtonText: typeof obj.defaultButtonText === "string" && obj.defaultButtonText.trim() ? obj.defaultButtonText.trim().slice(0, 60) : DEFAULT_AFFILIATE_SETTINGS.defaultButtonText,
    showPrices: typeof obj.showPrices === "boolean" ? obj.showPrices : true,
    showOriginalPrices: typeof obj.showOriginalPrices === "boolean" ? obj.showOriginalPrices : true,
    showMarketplaceNames: typeof obj.showMarketplaceNames === "boolean" ? obj.showMarketplaceNames : true,
    showMarketplaceLogos: typeof obj.showMarketplaceLogos === "boolean" ? obj.showMarketplaceLogos : true,
    defaultRecommendationLabel: typeof obj.defaultRecommendationLabel === "string" && obj.defaultRecommendationLabel.trim() ? obj.defaultRecommendationLabel.trim().slice(0, 80) : DEFAULT_AFFILIATE_SETTINGS.defaultRecommendationLabel,
    affiliateDisclosureText: typeof obj.affiliateDisclosureText === "string" && obj.affiliateDisclosureText.trim() ? obj.affiliateDisclosureText.trim().slice(0, 1e3) : DEFAULT_AFFILIATE_DISCLOSURE,
    spacingPreset,
    mobileDisplayMode,
    updatedAt: typeof obj.updatedAt === "string" && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : DEFAULT_AFFILIATE_SETTINGS.updatedAt
  };
}
function normalizeArticleAffiliateSections(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const normalized = [];
  const seenIds = /* @__PURE__ */ new Set();
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  for (let i = 0; i < Math.min(raw.length, MAX_AFFILIATE_SECTIONS_PER_ARTICLE); i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item;
    let id = sanitizeAffiliateId(obj.id, `affsec-${i + 1}`);
    while (seenIds.has(id)) {
      id = `${id.slice(0, 118)}-${i + 1}`;
    }
    seenIds.add(id);
    const productIds = Array.isArray(obj.productIds) ? Array.from(
      new Set(obj.productIds.map((p) => String(p || "").trim().slice(0, 128)).filter(Boolean))
    ).slice(0, MAX_PRODUCTS_PER_AFFILIATE_SECTION) : [];
    if (productIds.length === 0) continue;
    const rawPlacement = typeof obj.placement === "string" ? obj.placement.trim() : "after-intro";
    const placement = VALID_TOOL_POSITIONS.includes(rawPlacement) ? rawPlacement : "after-intro";
    const templateOverride = typeof obj.templateOverride === "string" && VALID_AFFILIATE_TEMPLATES.includes(obj.templateOverride) ? obj.templateOverride : void 0;
    const headingId = placement === "after-heading" && typeof obj.headingId === "string" && obj.headingId.trim() ? obj.headingId.trim().slice(0, 200) : void 0;
    normalized.push({
      id,
      ...typeof obj.title === "string" && obj.title.trim() ? { title: obj.title.trim().slice(0, 200) } : {},
      ...typeof obj.recommendationLabel === "string" && obj.recommendationLabel.trim() ? { recommendationLabel: obj.recommendationLabel.trim().slice(0, 80) } : {},
      productIds,
      ...templateOverride ? { templateOverride } : {},
      placement,
      ...headingId ? { headingId } : {},
      isEnabled: typeof obj.isEnabled === "boolean" ? obj.isEnabled : true,
      createdAt: typeof obj.createdAt === "string" && obj.createdAt.trim() ? obj.createdAt.slice(0, 64) : nowIso,
      updatedAt: typeof obj.updatedAt === "string" && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : nowIso
    });
  }
  return normalized;
}
function resolveAffiliateOffersForProduct(options) {
  const platformMap = /* @__PURE__ */ new Map();
  options.platforms.forEach((p) => platformMap.set(p.id, p));
  return options.offers.filter((o) => o.productId === options.productId && (options.includeInactive || o.isActive)).filter((o) => validateAffiliateUrl(o.affiliateUrl).valid).sort((a, b) => a.displayOrder - b.displayOrder).map((offer) => {
    const platform = platformMap.get(offer.platformId) || null;
    const displayPlatformName = offer.platformName || platform?.name || "Merchant";
    const buttonLabel = formatOfferCtaLabel({
      platformName: displayPlatformName,
      customButtonLabel: offer.customButtonLabel,
      platformDefaultButtonLabel: platform?.defaultButtonLabel,
      globalDefaultButtonText: options.settings.defaultButtonText,
      showMarketplaceNames: options.settings.showMarketplaceNames
    });
    return {
      offer,
      platform,
      displayPlatformName,
      buttonLabel,
      accentColor: platform?.accentColor || "#1c1917",
      ...options.settings.showMarketplaceLogos && platform?.iconUrl ? { platformLogoUrl: platform.iconUrl } : {}
    };
  });
}
function filterPublicStoreAffiliateProducts(products, offers, platforms, settings) {
  return products.filter((p) => p.status === "published" && p.showInStore).map((product) => ({
    product,
    offers: resolveAffiliateOffersForProduct({
      productId: product.id,
      offers,
      platforms,
      settings
    })
  })).filter((bundle) => bundle.offers.length > 0);
}
function buildAffiliateOutboundHref(params) {
  const check = validateAffiliateUrl(params.affiliateUrl);
  if (!check.valid) return "#";
  const query = new URLSearchParams({
    productId: params.productId,
    offerId: params.offerId,
    source: params.source,
    mode: "go"
  });
  if (params.articleId) query.set("articleId", params.articleId);
  if (params.placement) query.set("placement", params.placement);
  if (params.template) query.set("template", params.template);
  if (typeof window !== "undefined" && import.meta.env.DEV) {
    return `/api/affiliate-go?${query.toString()}`;
  }
  return `/api/affiliate-click.php?${query.toString()}`;
}
function buildAffiliateProductPath(slug) {
  const clean = sanitizeAffiliateSlug(slug);
  return `/store/affiliate/${clean}`;
}
var MAX_AFFILIATE_SECTIONS_PER_ARTICLE, MAX_PRODUCTS_PER_AFFILIATE_SECTION;
var init_affiliateSecurity = __esm({
  "src/utils/affiliateSecurity.ts"() {
    init_affiliateDefaults();
    init_interactiveTools();
    MAX_AFFILIATE_SECTIONS_PER_ARTICLE = 2;
    MAX_PRODUCTS_PER_AFFILIATE_SECTION = 12;
  }
});

// src/data/sponsorshipDefaults.ts
var DEFAULT_SPONSORSHIP_SETTINGS;
var init_sponsorshipDefaults = __esm({
  "src/data/sponsorshipDefaults.ts"() {
    DEFAULT_SPONSORSHIP_SETTINGS = {
      id: "global",
      defaultDisclosureText: "Sponsored content and paid brand placements on EIRVAN are clearly separated from independent editorial reporting and peer-reviewed research.",
      defaultSponsoredLabel: "Sponsored",
      defaultCardStyle: "promotional-card",
      defaultArticleBadge: "Sponsored Article",
      defaultStorePromoHeadline: "Featured Brand Partners",
      enableSponsoredArticles: true,
      enableSponsoredProducts: true,
      enableHomepagePlacements: true,
      enableArticlePlacements: true,
      enableStorePlacements: true,
      hideExpiredAutomatically: true,
      mobileDisplayMode: "stack",
      updatedAt: "2026-11-15T00:00:00.000Z"
    };
  }
});

// src/utils/sponsorshipSecurity.ts
var sponsorshipSecurity_exports = {};
__export(sponsorshipSecurity_exports, {
  VALID_CARD_STYLES: () => VALID_CARD_STYLES,
  VALID_PLACEMENT_SLOTS: () => VALID_PLACEMENT_SLOTS,
  isArticleSponsorshipActive: () => isArticleSponsorshipActive,
  isCampaignCurrentlyEligible: () => isCampaignCurrentlyEligible,
  isPlacementCurrentlyEligible: () => isPlacementCurrentlyEligible,
  isSponsoredProductCurrentlyEligible: () => isSponsoredProductCurrentlyEligible,
  isWithinScheduleWindow: () => isWithinScheduleWindow,
  normalizeAdvertiser: () => normalizeAdvertiser,
  normalizeArticleSponsorship: () => normalizeArticleSponsorship,
  normalizeSponsoredPlacement: () => normalizeSponsoredPlacement,
  normalizeSponsoredProduct: () => normalizeSponsoredProduct,
  normalizeSponsorshipCampaign: () => normalizeSponsorshipCampaign,
  normalizeSponsorshipDeal: () => normalizeSponsorshipDeal,
  normalizeSponsorshipInquiry: () => normalizeSponsorshipInquiry,
  normalizeSponsorshipSettings: () => normalizeSponsorshipSettings,
  parseSponsorshipTimestampMs: () => parseSponsorshipTimestampMs,
  resolveSponsoredCardStyle: () => resolveSponsoredCardStyle,
  resolveSponsoredDisclosureLabel: () => resolveSponsoredDisclosureLabel,
  sanitizeSponsorshipAssetUrl: () => sanitizeSponsorshipAssetUrl,
  sanitizeSponsorshipId: () => sanitizeSponsorshipId,
  sanitizeSponsorshipSlug: () => sanitizeSponsorshipSlug,
  selectActivePlacementsForSlot: () => selectActivePlacementsForSlot,
  stripPrivateAdvertiserFields: () => stripPrivateAdvertiserFields,
  validateSponsorshipInquiryPayload: () => validateSponsorshipInquiryPayload,
  validateSponsorshipUrl: () => validateSponsorshipUrl
});
function sanitizeSponsorshipId(raw) {
  const s = typeof raw === "string" ? raw.trim() : "";
  return SAFE_ID_RX.test(s) ? s : "";
}
function sanitizeSponsorshipSlug(raw) {
  const s = typeof raw === "string" ? raw.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "") : "";
  if (!s || s.length > 140) return "";
  return SAFE_SLUG_RX.test(s) ? s : "";
}
function validateSponsorshipUrl(rawUrl) {
  return validateAffiliateUrl(rawUrl);
}
function sanitizeSponsorshipAssetUrl(raw) {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s || s.length > 1200) return "";
  if (s.startsWith("/") && !s.startsWith("//") && !/[\r\n\t\0]/.test(s)) {
    return s;
  }
  const check = validateAffiliateUrl(s);
  return check.valid ? check.normalizedUrl : "";
}
function parseSponsorshipTimestampMs(iso) {
  if (!iso || typeof iso !== "string") return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  return Number.isNaN(ms) ? null : ms;
}
function isWithinScheduleWindow(startDate, endDate, nowMs = Date.now(), hideExpiredAutomatically = true) {
  const startMs = parseSponsorshipTimestampMs(startDate);
  if (startMs !== null && startMs > nowMs) {
    return false;
  }
  if (hideExpiredAutomatically) {
    const endMs = parseSponsorshipTimestampMs(endDate);
    if (endMs !== null && endMs < nowMs) {
      return false;
    }
  }
  return true;
}
function isCampaignCurrentlyEligible(campaign, nowMs = Date.now(), hideExpiredAutomatically = true) {
  if (!campaign) return false;
  if (campaign.status !== "active") return false;
  return isWithinScheduleWindow(campaign.startDate, campaign.endDate, nowMs, hideExpiredAutomatically);
}
function isSponsoredProductCurrentlyEligible(product, campaignsById, nowMs = Date.now(), settings = DEFAULT_SPONSORSHIP_SETTINGS) {
  if (!settings.enableSponsoredProducts) return false;
  if (!product || product.status !== "published") return false;
  if (!isWithinScheduleWindow(
    product.startDate,
    product.endDate,
    nowMs,
    settings.hideExpiredAutomatically
  )) {
    return false;
  }
  if (product.campaignId) {
    const camp = campaignsById.get(product.campaignId);
    if (camp && !isCampaignCurrentlyEligible(camp, nowMs, settings.hideExpiredAutomatically)) {
      return false;
    }
  }
  return true;
}
function isPlacementCurrentlyEligible(placement, campaignsById, nowMs = Date.now(), settings = DEFAULT_SPONSORSHIP_SETTINGS) {
  if (!placement || placement.status !== "active") return false;
  if (!isWithinScheduleWindow(
    placement.startDate,
    placement.endDate,
    nowMs,
    settings.hideExpiredAutomatically
  )) {
    return false;
  }
  const campaign = campaignsById.get(placement.campaignId);
  if (!isCampaignCurrentlyEligible(campaign, nowMs, settings.hideExpiredAutomatically)) {
    return false;
  }
  return true;
}
function selectActivePlacementsForSlot(options) {
  const settings = options.settings || DEFAULT_SPONSORSHIP_SETTINGS;
  const nowMs = options.nowMs ?? Date.now();
  if (options.slot.startsWith("homepage-") && !settings.enableHomepagePlacements || options.slot.startsWith("article-") && !settings.enableArticlePlacements || options.slot.startsWith("store-") && !settings.enableStorePlacements) {
    return [];
  }
  const campaignMap = /* @__PURE__ */ new Map();
  options.campaigns.forEach((c) => campaignMap.set(c.id, c));
  return options.placements.filter((p) => {
    if (p.slot !== options.slot) return false;
    if (!isPlacementCurrentlyEligible(p, campaignMap, nowMs, settings)) return false;
    if (options.articleId && Array.isArray(p.targetArticleIds) && p.targetArticleIds.length > 0 && !p.targetArticleIds.includes(options.articleId)) {
      return false;
    }
    if (options.category && p.targetCategory && p.targetCategory.trim().toLowerCase() !== options.category.trim().toLowerCase()) {
      return false;
    }
    return true;
  }).sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
    return Date.parse(b.updatedAt || "") - Date.parse(a.updatedAt || "");
  });
}
function resolveSponsoredCardStyle(options) {
  if (options.placement?.cardStyleOverride && VALID_CARD_STYLES.has(options.placement.cardStyleOverride)) {
    return options.placement.cardStyleOverride;
  }
  if (options.campaign?.cardStyleOverride && VALID_CARD_STYLES.has(options.campaign.cardStyleOverride)) {
    return options.campaign.cardStyleOverride;
  }
  if (options.settings?.defaultCardStyle && VALID_CARD_STYLES.has(options.settings.defaultCardStyle)) {
    return options.settings.defaultCardStyle;
  }
  return DEFAULT_SPONSORSHIP_SETTINGS.defaultCardStyle;
}
function resolveSponsoredDisclosureLabel(options) {
  const explicit = (options.explicitOverride || "").trim();
  if (explicit) return explicit.slice(0, 60);
  const camp = (options.campaignDisclosure || "").trim();
  if (camp) return camp.slice(0, 60);
  return (options.defaultLabel || DEFAULT_SPONSORSHIP_SETTINGS.defaultSponsoredLabel).slice(0, 60);
}
function isArticleSponsorshipActive(sponsorship, campaignsById, settings = DEFAULT_SPONSORSHIP_SETTINGS, nowMs = Date.now()) {
  if (!settings.enableSponsoredArticles) return false;
  if (!sponsorship || !sponsorship.enabled || !sponsorship.advertiserName?.trim()) return false;
  if (!isWithinScheduleWindow(
    sponsorship.startDate,
    sponsorship.endDate,
    nowMs,
    settings.hideExpiredAutomatically
  )) {
    return false;
  }
  if (campaignsById && sponsorship.campaignId && campaignsById.size > 0) {
    const camp = campaignsById.get(sponsorship.campaignId);
    if (camp && !isCampaignCurrentlyEligible(camp, nowMs, settings.hideExpiredAutomatically)) {
      return false;
    }
  }
  return true;
}
function stripPrivateAdvertiserFields(adv) {
  return {
    advertiserId: adv.id,
    advertiserName: adv.name,
    ...adv.logoUrl ? { brandLogoUrl: adv.logoUrl } : {},
    brandWebsiteUrl: adv.websiteUrl
  };
}
function normalizeAdvertiser(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = sanitizeSponsorshipId(raw.id);
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 140) : "";
  const slug = sanitizeSponsorshipSlug(raw.slug || name);
  if (!id || !name || !slug) return null;
  const websiteCheck = validateSponsorshipUrl(String(raw.websiteUrl || ""));
  const websiteUrl = websiteCheck.valid ? websiteCheck.normalizedUrl : "";
  if (!websiteUrl) return null;
  const contactName = typeof raw.contactName === "string" ? raw.contactName.trim().slice(0, 120) : "";
  const contactEmail = typeof raw.contactEmail === "string" ? raw.contactEmail.trim().toLowerCase().slice(0, 254) : "";
  if (!contactName || !SAFE_EMAIL_RX.test(contactEmail)) return null;
  const logoUrl = sanitizeSponsorshipAssetUrl(raw.logoUrl);
  const contactPhone = typeof raw.contactPhone === "string" ? raw.contactPhone.trim().slice(0, 60) : "";
  const internalNotes = typeof raw.internalNotes === "string" ? raw.internalNotes.trim().slice(0, 3e3) : "";
  return {
    id,
    name,
    slug,
    ...logoUrl ? { logoUrl } : {},
    websiteUrl,
    contactName,
    contactEmail,
    ...contactPhone ? { contactPhone } : {},
    ...internalNotes ? { internalNotes } : {},
    isActive: raw.isActive !== false,
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}
function normalizeSponsorshipCampaign(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = sanitizeSponsorshipId(raw.id);
  const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 180) : "";
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === "string" ? raw.advertiserName.trim().slice(0, 140) : "";
  const urlCheck = validateSponsorshipUrl(String(raw.targetUrl || ""));
  if (!id || !title || !advertiserId || !advertiserName || !urlCheck.valid) return null;
  const status = ["draft", "active", "paused", "archived"].includes(raw.status) ? raw.status : "draft";
  const brandLogoUrl = sanitizeSponsorshipAssetUrl(raw.brandLogoUrl);
  const brandWebsiteCheck = raw.brandWebsiteUrl ? validateSponsorshipUrl(String(raw.brandWebsiteUrl)) : null;
  const cardStyleOverride = VALID_CARD_STYLES.has(raw.cardStyleOverride) ? raw.cardStyleOverride : void 0;
  const disclosureLabel = typeof raw.disclosureLabel === "string" && raw.disclosureLabel.trim() ? raw.disclosureLabel.trim().slice(0, 60) : void 0;
  const placementSlots = Array.isArray(raw.placementSlots) ? Array.from(
    new Set(
      raw.placementSlots.filter(
        (s) => VALID_PLACEMENT_SLOTS.has(s)
      )
    )
  ).slice(0, 11) : [];
  return {
    id,
    title,
    advertiserId,
    advertiserName,
    ...brandLogoUrl ? { brandLogoUrl } : {},
    ...brandWebsiteCheck?.valid ? { brandWebsiteUrl: brandWebsiteCheck.normalizedUrl } : {},
    objective: typeof raw.objective === "string" ? raw.objective.trim().slice(0, 600) : "",
    targetUrl: urlCheck.normalizedUrl,
    ...disclosureLabel ? { disclosureLabel } : {},
    ...cardStyleOverride ? { cardStyleOverride } : {},
    status,
    startDate: typeof raw.startDate === "string" && raw.startDate.trim() ? raw.startDate.trim() : (/* @__PURE__ */ new Date()).toISOString(),
    ...typeof raw.endDate === "string" && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {},
    associatedArticleIds: Array.isArray(raw.associatedArticleIds) ? raw.associatedArticleIds.map(sanitizeSponsorshipId).filter(Boolean).slice(0, 40) : [],
    associatedProductIds: Array.isArray(raw.associatedProductIds) ? raw.associatedProductIds.map(sanitizeSponsorshipId).filter(Boolean).slice(0, 40) : [],
    placementSlots,
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}
function normalizeSponsoredProduct(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = sanitizeSponsorshipId(raw.id);
  const campaignId = sanitizeSponsorshipId(raw.campaignId);
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === "string" ? raw.advertiserName.trim().slice(0, 140) : "";
  const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 200) : "";
  const slug = sanitizeSponsorshipSlug(raw.slug || title);
  const urlCheck = validateSponsorshipUrl(String(raw.targetUrl || ""));
  if (!id || !campaignId || !advertiserId || !advertiserName || !title || !slug || !urlCheck.valid) {
    return null;
  }
  const brandLogoUrl = sanitizeSponsorshipAssetUrl(raw.brandLogoUrl);
  const imageUrl = sanitizeSponsorshipAssetUrl(raw.imageUrl);
  const linkedAffiliateProductId = sanitizeSponsorshipId(raw.linkedAffiliateProductId);
  const placementSlots = Array.isArray(raw.placementSlots) ? Array.from(
    new Set(
      raw.placementSlots.filter(
        (s) => VALID_PLACEMENT_SLOTS.has(s)
      )
    )
  ).slice(0, 11) : [];
  return {
    id,
    campaignId,
    advertiserId,
    advertiserName,
    ...brandLogoUrl ? { brandLogoUrl } : {},
    title,
    slug,
    shortDescription: typeof raw.shortDescription === "string" ? raw.shortDescription.trim().slice(0, 500) : "",
    ...imageUrl ? { imageUrl } : {},
    targetUrl: urlCheck.normalizedUrl,
    ctaText: typeof raw.ctaText === "string" && raw.ctaText.trim() ? raw.ctaText.trim().slice(0, 50) : "Explore Partner",
    ...typeof raw.disclosureLabel === "string" && raw.disclosureLabel.trim() ? { disclosureLabel: raw.disclosureLabel.trim().slice(0, 60) } : {},
    ...typeof raw.category === "string" && raw.category.trim() ? { category: raw.category.trim().slice(0, 80) } : {},
    ...linkedAffiliateProductId ? { linkedAffiliateProductId } : {},
    placementSlots,
    status: ["draft", "published", "paused"].includes(raw.status) ? raw.status : "draft",
    isFeatured: Boolean(raw.isFeatured),
    displayOrder: typeof raw.displayOrder === "number" && Number.isFinite(raw.displayOrder) ? Math.max(0, Math.min(9999, Math.floor(raw.displayOrder))) : 0,
    startDate: typeof raw.startDate === "string" && raw.startDate.trim() ? raw.startDate.trim() : (/* @__PURE__ */ new Date()).toISOString(),
    ...typeof raw.endDate === "string" && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {},
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}
function normalizeSponsoredPlacement(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = sanitizeSponsorshipId(raw.id);
  const campaignId = sanitizeSponsorshipId(raw.campaignId);
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === "string" ? raw.advertiserName.trim().slice(0, 140) : "";
  const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 160) : "";
  const headline = typeof raw.headline === "string" ? raw.headline.trim().slice(0, 200) : "";
  const slot = VALID_PLACEMENT_SLOTS.has(raw.slot) ? raw.slot : null;
  const urlCheck = validateSponsorshipUrl(String(raw.targetUrl || ""));
  if (!id || !campaignId || !advertiserId || !advertiserName || !title || !headline || !slot || !urlCheck.valid) {
    return null;
  }
  const brandLogoUrl = sanitizeSponsorshipAssetUrl(raw.brandLogoUrl);
  const imageUrl = sanitizeSponsorshipAssetUrl(raw.imageUrl);
  const sponsoredProductId = sanitizeSponsorshipId(raw.sponsoredProductId);
  const cardStyleOverride = VALID_CARD_STYLES.has(raw.cardStyleOverride) ? raw.cardStyleOverride : void 0;
  return {
    id,
    title,
    campaignId,
    advertiserId,
    advertiserName,
    ...brandLogoUrl ? { brandLogoUrl } : {},
    ...sponsoredProductId ? { sponsoredProductId } : {},
    slot,
    ...typeof raw.headingId === "string" && raw.headingId.trim() ? { headingId: raw.headingId.trim().slice(0, 120) } : {},
    headline,
    summary: typeof raw.summary === "string" ? raw.summary.trim().slice(0, 500) : "",
    ctaText: typeof raw.ctaText === "string" && raw.ctaText.trim() ? raw.ctaText.trim().slice(0, 50) : "Learn More",
    targetUrl: urlCheck.normalizedUrl,
    ...imageUrl ? { imageUrl } : {},
    ...cardStyleOverride ? { cardStyleOverride } : {},
    ...typeof raw.disclosureLabelOverride === "string" && raw.disclosureLabelOverride.trim() ? { disclosureLabelOverride: raw.disclosureLabelOverride.trim().slice(0, 60) } : {},
    ...Array.isArray(raw.targetArticleIds) && raw.targetArticleIds.length > 0 ? { targetArticleIds: raw.targetArticleIds.map(sanitizeSponsorshipId).filter(Boolean).slice(0, 40) } : {},
    ...typeof raw.targetCategory === "string" && raw.targetCategory.trim() ? { targetCategory: raw.targetCategory.trim().slice(0, 80) } : {},
    priority: typeof raw.priority === "number" && Number.isFinite(raw.priority) ? Math.max(0, Math.min(999, Math.floor(raw.priority))) : 10,
    displayOrder: typeof raw.displayOrder === "number" && Number.isFinite(raw.displayOrder) ? Math.max(0, Math.min(9999, Math.floor(raw.displayOrder))) : 0,
    startDate: typeof raw.startDate === "string" && raw.startDate.trim() ? raw.startDate.trim() : (/* @__PURE__ */ new Date()).toISOString(),
    ...typeof raw.endDate === "string" && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {},
    status: ["draft", "active", "paused"].includes(raw.status) ? raw.status : "draft",
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}
function normalizeArticleSponsorship(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const campaignId = sanitizeSponsorshipId(raw.campaignId);
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === "string" ? raw.advertiserName.trim().slice(0, 140) : "";
  if (!campaignId || !advertiserId || !advertiserName) return void 0;
  const brandLogoUrl = sanitizeSponsorshipAssetUrl(raw.brandLogoUrl);
  const brandWebsiteCheck = raw.brandWebsiteUrl ? validateSponsorshipUrl(String(raw.brandWebsiteUrl)) : null;
  return {
    enabled: raw.enabled !== false,
    campaignId,
    advertiserId,
    advertiserName,
    ...brandLogoUrl ? { brandLogoUrl } : {},
    ...brandWebsiteCheck?.valid ? { brandWebsiteUrl: brandWebsiteCheck.normalizedUrl } : {},
    disclosureLabel: typeof raw.disclosureLabel === "string" && raw.disclosureLabel.trim() ? raw.disclosureLabel.trim().slice(0, 60) : "Sponsored Article",
    ...typeof raw.campaignName === "string" && raw.campaignName.trim() ? { campaignName: raw.campaignName.trim().slice(0, 160) } : {},
    ...typeof raw.startDate === "string" && raw.startDate.trim() ? { startDate: raw.startDate.trim() } : {},
    ...typeof raw.endDate === "string" && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {},
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}
function normalizeSponsorshipSettings(raw) {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SPONSORSHIP_SETTINGS };
  return {
    id: "global",
    defaultDisclosureText: typeof raw.defaultDisclosureText === "string" && raw.defaultDisclosureText.trim() ? raw.defaultDisclosureText.trim().slice(0, 1e3) : DEFAULT_SPONSORSHIP_SETTINGS.defaultDisclosureText,
    defaultSponsoredLabel: typeof raw.defaultSponsoredLabel === "string" && raw.defaultSponsoredLabel.trim() ? raw.defaultSponsoredLabel.trim().slice(0, 60) : DEFAULT_SPONSORSHIP_SETTINGS.defaultSponsoredLabel,
    defaultCardStyle: VALID_CARD_STYLES.has(raw.defaultCardStyle) ? raw.defaultCardStyle : DEFAULT_SPONSORSHIP_SETTINGS.defaultCardStyle,
    defaultArticleBadge: typeof raw.defaultArticleBadge === "string" && raw.defaultArticleBadge.trim() ? raw.defaultArticleBadge.trim().slice(0, 60) : DEFAULT_SPONSORSHIP_SETTINGS.defaultArticleBadge,
    defaultStorePromoHeadline: typeof raw.defaultStorePromoHeadline === "string" && raw.defaultStorePromoHeadline.trim() ? raw.defaultStorePromoHeadline.trim().slice(0, 120) : DEFAULT_SPONSORSHIP_SETTINGS.defaultStorePromoHeadline,
    enableSponsoredArticles: raw.enableSponsoredArticles !== false,
    enableSponsoredProducts: raw.enableSponsoredProducts !== false,
    enableHomepagePlacements: raw.enableHomepagePlacements !== false,
    enableArticlePlacements: raw.enableArticlePlacements !== false,
    enableStorePlacements: raw.enableStorePlacements !== false,
    hideExpiredAutomatically: raw.hideExpiredAutomatically !== false,
    mobileDisplayMode: raw.mobileDisplayMode === "compact" ? "compact" : "stack",
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt.trim() ? raw.updatedAt.trim() : DEFAULT_SPONSORSHIP_SETTINGS.updatedAt
  };
}
function normalizeSponsorshipDeal(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = sanitizeSponsorshipId(raw.id);
  const advertiserId = sanitizeSponsorshipId(raw.advertiserId);
  const advertiserName = typeof raw.advertiserName === "string" ? raw.advertiserName.trim().slice(0, 140) : "";
  const amount = typeof raw.agreedAmount === "number" ? raw.agreedAmount : Number(raw.agreedAmount);
  if (!id || !advertiserId || !advertiserName || !Number.isFinite(amount) || amount < 0 || amount > 1e8) {
    return null;
  }
  const campaignId = sanitizeSponsorshipId(raw.campaignId);
  const currency = ["USD", "EUR", "GBP", "PKR"].includes(raw.currency) ? raw.currency : "USD";
  const dealType = ["sponsored-article", "product-placement", "site-sponsorship", "package", "custom"].includes(raw.dealType) ? raw.dealType : "custom";
  const paymentStatus = ["not-invoiced", "invoiced", "partially-paid", "paid", "cancelled"].includes(raw.paymentStatus) ? raw.paymentStatus : "not-invoiced";
  return {
    id,
    advertiserId,
    advertiserName,
    ...campaignId ? { campaignId } : {},
    ...typeof raw.campaignTitle === "string" && raw.campaignTitle.trim() ? { campaignTitle: raw.campaignTitle.trim().slice(0, 180) } : {},
    dealType,
    agreedAmount: Math.round(amount * 100) / 100,
    currency,
    startDate: typeof raw.startDate === "string" && raw.startDate.trim() ? raw.startDate.trim() : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
    ...typeof raw.endDate === "string" && raw.endDate.trim() ? { endDate: raw.endDate.trim() } : {},
    paymentStatus,
    ...typeof raw.internalNotes === "string" && raw.internalNotes.trim() ? { internalNotes: raw.internalNotes.trim().slice(0, 3e3) } : {},
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}
function validateSponsorshipInquiryPayload(raw) {
  if (!raw || typeof raw !== "object") {
    return { valid: false, reason: "Invalid inquiry request body." };
  }
  if (typeof raw.honeypot === "string" && raw.honeypot.trim().length > 0) {
    return { valid: false, reason: "Automated submission rejected." };
  }
  const companyName = typeof raw.companyName === "string" ? raw.companyName.trim() : "";
  const contactName = typeof raw.contactName === "string" ? raw.contactName.trim() : "";
  const contactEmail = typeof raw.contactEmail === "string" ? raw.contactEmail.trim().toLowerCase() : "";
  const campaignType = typeof raw.campaignType === "string" ? raw.campaignType.trim() : "";
  const budgetRange = typeof raw.budgetRange === "string" ? raw.budgetRange.trim() : "";
  const goals = typeof raw.goals === "string" ? raw.goals.trim() : "";
  const message = typeof raw.message === "string" ? raw.message.trim() : "";
  const rawWebsite = typeof raw.websiteUrl === "string" ? raw.websiteUrl.trim() : "";
  if (companyName.length < 2 || companyName.length > 140) {
    return { valid: false, reason: "Company or brand name must be between 2 and 140 characters." };
  }
  if (contactName.length < 2 || contactName.length > 120) {
    return { valid: false, reason: "Contact person name must be between 2 and 120 characters." };
  }
  if (!SAFE_EMAIL_RX.test(contactEmail) || contactEmail.length > 254) {
    return { valid: false, reason: "Please enter a valid contact email address." };
  }
  let websiteUrl;
  if (rawWebsite) {
    const check = validateSponsorshipUrl(rawWebsite);
    if (!check.valid) {
      return { valid: false, reason: check.reason || "Website URL must use https:// or http://." };
    }
    websiteUrl = check.normalizedUrl;
  }
  if (campaignType.length < 2 || campaignType.length > 120) {
    return { valid: false, reason: "Please select a desired campaign type." };
  }
  if (goals.length > 500) {
    return { valid: false, reason: "Goals field cannot exceed 500 characters." };
  }
  if (message.length < 10 || message.length > 3e3) {
    return { valid: false, reason: "Inquiry message must be between 10 and 3000 characters." };
  }
  return {
    valid: true,
    sanitized: {
      companyName,
      contactName,
      contactEmail,
      ...websiteUrl ? { websiteUrl } : {},
      campaignType,
      ...budgetRange ? { budgetRange: budgetRange.slice(0, 80) } : {},
      goals,
      message
    }
  };
}
function normalizeSponsorshipInquiry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = sanitizeSponsorshipId(raw.id);
  const companyName = typeof raw.companyName === "string" ? raw.companyName.trim().slice(0, 140) : "";
  const contactName = typeof raw.contactName === "string" ? raw.contactName.trim().slice(0, 120) : "";
  const contactEmail = typeof raw.contactEmail === "string" ? raw.contactEmail.trim().toLowerCase().slice(0, 254) : "";
  const campaignType = typeof raw.campaignType === "string" ? raw.campaignType.trim().slice(0, 120) : "";
  const message = typeof raw.message === "string" ? raw.message.trim().slice(0, 3e3) : "";
  if (!id || !companyName || !contactName || !SAFE_EMAIL_RX.test(contactEmail) || !campaignType || !message) {
    return null;
  }
  const status = ["new", "reviewing", "qualified", "archived"].includes(raw.status) ? raw.status : "new";
  return {
    id,
    companyName,
    contactName,
    contactEmail,
    ...typeof raw.websiteUrl === "string" && raw.websiteUrl.trim() ? { websiteUrl: raw.websiteUrl.trim().slice(0, 500) } : {},
    campaignType,
    ...typeof raw.budgetRange === "string" && raw.budgetRange.trim() ? { budgetRange: raw.budgetRange.trim().slice(0, 80) } : {},
    goals: typeof raw.goals === "string" ? raw.goals.trim().slice(0, 500) : "",
    message,
    status,
    ...typeof raw.internalNotes === "string" && raw.internalNotes.trim() ? { internalNotes: raw.internalNotes.trim().slice(0, 3e3) } : {},
    createdAt: typeof raw.createdAt === "string" && raw.createdAt ? raw.createdAt : (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: typeof raw.updatedAt === "string" && raw.updatedAt ? raw.updatedAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}
var SAFE_ID_RX, SAFE_SLUG_RX, SAFE_EMAIL_RX, VALID_PLACEMENT_SLOTS, VALID_CARD_STYLES;
var init_sponsorshipSecurity = __esm({
  "src/utils/sponsorshipSecurity.ts"() {
    init_sponsorshipDefaults();
    init_affiliateSecurity();
    SAFE_ID_RX = /^[a-zA-Z0-9_-]{1,128}$/;
    SAFE_SLUG_RX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
    SAFE_EMAIL_RX = /^[^\s@<>()[\]\\,;:\s]+@[^\s@<>()[\]\\,;:\s]+\.[^\s@<>()[\]\\,;:\s]{2,}$/;
    VALID_PLACEMENT_SLOTS = /* @__PURE__ */ new Set([
      "homepage-featured",
      "homepage-section",
      "article-top",
      "article-after-intro",
      "article-middle",
      "article-after-heading",
      "article-before-sources",
      "article-bottom",
      "store-featured",
      "store-category",
      "sponsored-hub"
    ]);
    VALID_CARD_STYLES = /* @__PURE__ */ new Set([
      "promotional-card",
      "native-briefing",
      "product-spotlight",
      "store-banner"
    ]);
  }
});

// server.ts
import express from "express";
import path2 from "path";
import fs2 from "fs";
import crypto2 from "crypto";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";

// src/utils/digitalProductSecurity.ts
var MAX_DIGITAL_PRODUCT_FILE_BYTES = 50 * 1024 * 1024;
var SUPPORTED_DIGITAL_PRODUCT_FORMATS = [
  {
    format: "pdf",
    label: "PDF Document (.pdf)",
    mimeTypes: ["application/pdf", "application/x-pdf"],
    downloadMime: "application/pdf"
  },
  {
    format: "doc",
    label: "Word Document (.doc)",
    mimeTypes: ["application/msword", "application/vnd.ms-office", "application/octet-stream"],
    downloadMime: "application/msword"
  },
  {
    format: "docx",
    label: "Word Document (.docx)",
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/zip",
      "application/octet-stream"
    ],
    downloadMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  },
  {
    format: "xls",
    label: "Excel Workbook (.xls)",
    mimeTypes: ["application/vnd.ms-excel", "application/vnd.ms-office", "application/octet-stream"],
    downloadMime: "application/vnd.ms-excel"
  },
  {
    format: "xlsx",
    label: "Excel Workbook (.xlsx)",
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/zip",
      "application/octet-stream"
    ],
    downloadMime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  },
  {
    format: "csv",
    label: "CSV Dataset (.csv)",
    mimeTypes: ["text/csv", "text/plain", "application/csv", "text/x-csv", "application/vnd.ms-excel"],
    downloadMime: "text/csv; charset=utf-8"
  },
  {
    format: "zip",
    label: "Resource Archive (.zip)",
    mimeTypes: ["application/zip", "application/x-zip-compressed", "application/octet-stream"],
    downloadMime: "application/zip"
  },
  {
    format: "ppt",
    label: "PowerPoint Deck (.ppt)",
    mimeTypes: ["application/vnd.ms-powerpoint", "application/vnd.ms-office", "application/octet-stream"],
    downloadMime: "application/vnd.ms-powerpoint"
  },
  {
    format: "pptx",
    label: "PowerPoint Deck (.pptx)",
    mimeTypes: [
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/zip",
      "application/octet-stream"
    ],
    downloadMime: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
  }
];
var BLOCKED_UPLOAD_MIME_TYPES = /* @__PURE__ */ new Set([
  "text/html",
  "application/xhtml+xml",
  "application/javascript",
  "text/javascript",
  "image/svg+xml",
  "application/x-httpd-php",
  "text/x-php",
  "application/x-sh",
  "application/x-msdownload",
  "application/x-dosexec",
  "application/x-executable"
]);
function sanitizeDigitalProductId(raw) {
  const clean = (raw || "").trim();
  return /^[a-zA-Z0-9_-]{1,128}$/.test(clean) ? clean : "";
}
function sanitizeDigitalProductSlug(raw) {
  return (raw || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 140);
}
function sanitizeStorageBasename(rawName, fallbackExt = "pdf") {
  const normalized = (rawName || "").replace(/\\/g, "/").split("/").pop() || "";
  const cleaned = normalized.replace(/[^a-zA-Z0-9._\- ]+/g, "-").replace(/^[ .-]+|[ .-]+$/g, "").slice(0, 180);
  return cleaned || `digital-product.${fallbackExt}`;
}
function validateDigitalProductBytes(input) {
  const baseName = (input.fileName || "").replace(/\\/g, "/").split("/").pop() || "";
  const dotIdx = baseName.lastIndexOf(".");
  if (dotIdx <= 0) {
    return { ok: false, reason: "File must have a supported extension (PDF, DOC, DOCX, XLS, XLSX, CSV, ZIP, PPT, PPTX)." };
  }
  const ext = baseName.slice(dotIdx + 1).toLowerCase();
  const formatRule = SUPPORTED_DIGITAL_PRODUCT_FORMATS.find((f) => f.format === ext);
  if (!formatRule) {
    return { ok: false, reason: `Unsupported file format ".${ext}". Allowed: PDF, DOC, DOCX, XLS, XLSX, CSV, ZIP, PPT, PPTX.` };
  }
  if (/\.(php\d*|phtml|phar|html?|svg|js|mjs|exe|bat|cmd|sh|cgi|pl|py)\./i.test(baseName)) {
    return { ok: false, reason: "Suspicious double-extension script or executable filename rejected." };
  }
  const cleanMime = (input.mimeType || "").split(";")[0].trim().toLowerCase();
  if (cleanMime && BLOCKED_UPLOAD_MIME_TYPES.has(cleanMime)) {
    return { ok: false, reason: `Blocked executable or active script MIME type (${cleanMime}).` };
  }
  if (cleanMime && !formatRule.mimeTypes.includes(cleanMime)) {
    return { ok: false, reason: `MIME type "${cleanMime}" does not match .${ext} file format.` };
  }
  const bytes = input.bytes;
  if (!bytes || bytes.length === 0) {
    return { ok: false, reason: "Uploaded file is empty." };
  }
  if (bytes.length > MAX_DIGITAL_PRODUCT_FILE_BYTES) {
    return { ok: false, reason: "File exceeds the 50 MB upload limit." };
  }
  if (ext === "pdf") {
    const head = new TextDecoder("ascii", { fatal: false }).decode(bytes.slice(0, 16)).trimStart();
    if (!head.startsWith("%PDF-")) {
      return { ok: false, reason: "Invalid PDF header signature (%PDF- expected)." };
    }
  } else if (ext === "zip" || ext === "docx" || ext === "xlsx" || ext === "pptx") {
    const isPk = bytes.length >= 4 && bytes[0] === 80 && bytes[1] === 75 && (bytes[2] === 3 && bytes[3] === 4 || bytes[2] === 5 && bytes[3] === 6);
    if (!isPk) {
      return { ok: false, reason: `Invalid ${ext.toUpperCase()} archive/Office container signature.` };
    }
  } else if (ext === "doc" || ext === "xls" || ext === "ppt") {
    const oleMagic = [208, 207, 17, 224, 161, 177, 26, 225];
    const matchesOle = bytes.length >= 8 && oleMagic.every((b, idx) => bytes[idx] === b);
    if (!matchesOle) {
      return { ok: false, reason: `Invalid legacy Office binary (.${ext}) signature.` };
    }
  } else if (ext === "csv") {
    for (let i = 0; i < Math.min(bytes.length, 4096); i++) {
      if (bytes[i] === 0) {
        return { ok: false, reason: "CSV files cannot contain binary null bytes." };
      }
    }
    const sample = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 4096));
    if (/<\?php|<\?=|<script\b|<iframe\b|<svg\b/i.test(sample)) {
      return { ok: false, reason: "Potentially unsafe script or markup detected inside CSV payload." };
    }
  }
  return {
    ok: true,
    format: ext,
    fileName: sanitizeStorageBasename(baseName, ext),
    downloadMime: formatRule.downloadMime,
    sizeBytes: bytes.length
  };
}

// src/utils/protectedStorageDev.ts
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
function assertNoSymlinkPath(targetPath, label = "path") {
  try {
    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Security refusal: symbolic link detected at ${label}.`);
    }
  } catch (err) {
    if (err?.code !== "ENOENT") {
      throw err;
    }
  }
}
function safeUnlinkProtectedFile(targetPath, allowedParentDir) {
  let stat;
  try {
    stat = fs.lstatSync(targetPath);
  } catch (err) {
    if (err?.code === "ENOENT") {
      return { deleted: false, missing: true };
    }
    throw err;
  }
  if (stat.isSymbolicLink()) {
    throw new Error(`Security refusal: will not delete symbolic link "${path.basename(targetPath)}".`);
  }
  if (!stat.isFile()) {
    throw new Error(`Refusing to delete non-file target "${path.basename(targetPath)}".`);
  }
  const realParent = fs.realpathSync(allowedParentDir);
  const realTarget = fs.realpathSync(targetPath);
  if (!realTarget.startsWith(realParent + path.sep)) {
    throw new Error("Security refusal: target file resolves outside allowed protected directory.");
  }
  fs.unlinkSync(realTarget);
  return { deleted: true, missing: false };
}
function atomicWriteFileSync(targetPath, data) {
  assertNoSymlinkPath(targetPath, path.basename(targetPath));
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.tmp-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
  try {
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
    }
    throw err;
  }
}
function readProtectedManifestSafe(manifestPath, productId) {
  let stat;
  try {
    stat = fs.lstatSync(manifestPath);
  } catch (err) {
    if (err?.code === "ENOENT") {
      return { productId, updatedAt: "", files: [] };
    }
    throw err;
  }
  if (stat.isSymbolicLink()) {
    throw new Error("Security refusal: manifest path is a symbolic link.");
  }
  const raw = fs.readFileSync(manifestPath, "utf8");
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.files)) {
    throw new Error("Corrupt protected product manifest JSON.");
  }
  return {
    productId: typeof parsed.productId === "string" && parsed.productId ? parsed.productId : productId,
    updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    files: parsed.files
  };
}
function commitProtectedProductUpload(params) {
  const {
    filesDir,
    manifestDir,
    productId,
    fileId,
    replaceFileId,
    storageKey,
    fileBytes,
    entry,
    isPrimary,
    manifestWriter = atomicWriteFileSync
  } = params;
  fs.mkdirSync(filesDir, { recursive: true });
  fs.mkdirSync(manifestDir, { recursive: true });
  const manifestPath = path.join(manifestDir, `${productId}.json`);
  const existingManifest = readProtectedManifestSafe(manifestPath, productId);
  const newBinaryPath = path.join(filesDir, path.basename(storageKey));
  atomicWriteFileSync(newBinaryPath, fileBytes);
  const nextFiles = [];
  const oldStorageKeysToDelete = [];
  for (const existing of existingManifest.files) {
    if (!existing?.id) continue;
    if (existing.id === fileId || replaceFileId && existing.id === replaceFileId) {
      if (typeof existing.storageKey === "string" && existing.storageKey) {
        if (path.basename(existing.storageKey) !== path.basename(storageKey)) {
          oldStorageKeysToDelete.push(path.basename(existing.storageKey));
        }
      }
      continue;
    }
    nextFiles.push(isPrimary ? { ...existing, isPrimary: false } : existing);
  }
  nextFiles.push(entry);
  const nextManifest = {
    productId,
    updatedAt: entry.uploadedAt,
    files: nextFiles
  };
  try {
    manifestWriter(manifestPath, JSON.stringify(nextManifest, null, 2));
  } catch (err) {
    try {
      safeUnlinkProtectedFile(newBinaryPath, filesDir);
    } catch {
    }
    throw err;
  }
  const deletedOldKeys = [];
  for (const oldKey of oldStorageKeysToDelete) {
    const oldTarget = path.join(filesDir, path.basename(oldKey));
    const res = safeUnlinkProtectedFile(oldTarget, filesDir);
    if (res.deleted) deletedOldKeys.push(oldKey);
  }
  return { manifest: nextManifest, deletedOldKeys };
}
function deleteProtectedProductEntries(params) {
  const { filesDir, manifestDir, productId, fileId, deleteAll } = params;
  const manifestPath = path.join(manifestDir, `${productId}.json`);
  let stat;
  try {
    stat = fs.lstatSync(manifestPath);
  } catch (err) {
    if (err?.code === "ENOENT") {
      return { deletedKeys: [], deletedManifest: false };
    }
    throw err;
  }
  if (stat.isSymbolicLink()) {
    throw new Error("Security refusal: manifest path is a symbolic link.");
  }
  const manifest = readProtectedManifestSafe(manifestPath, productId);
  const remaining = [];
  const keysToDelete = [];
  for (const entry of manifest.files) {
    if (deleteAll || fileId && entry.id === fileId) {
      if (typeof entry.storageKey === "string" && entry.storageKey) {
        keysToDelete.push(path.basename(entry.storageKey));
      }
      continue;
    }
    remaining.push(entry);
  }
  if (!deleteAll) {
    const updatedManifest = {
      productId,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      files: remaining
    };
    atomicWriteFileSync(manifestPath, JSON.stringify(updatedManifest, null, 2));
  } else {
    for (const key of keysToDelete) {
      assertNoSymlinkPath(path.join(filesDir, key), key);
    }
  }
  const deletedKeys = [];
  for (const key of keysToDelete) {
    const target = path.join(filesDir, key);
    const res = safeUnlinkProtectedFile(target, filesDir);
    if (res.deleted) deletedKeys.push(key);
  }
  let deletedManifest = false;
  if (deleteAll) {
    const mRes = safeUnlinkProtectedFile(manifestPath, manifestDir);
    deletedManifest = mRes.deleted;
  }
  return { deletedKeys, deletedManifest };
}

// server.ts
var __dirname = path2.dirname(fileURLToPath(import.meta.url));
var PUBLIC_MEDIA_DIR = path2.resolve(__dirname, "public", "uploads", "media");
var DIST_MEDIA_DIR = path2.resolve(__dirname, "dist", "uploads", "media");
var PROTECTED_PRODUCTS_DIR = path2.resolve(__dirname, "public", "protected-products");
var PROTECTED_FILES_DIR = path2.join(PROTECTED_PRODUCTS_DIR, "files");
var PROTECTED_MANIFEST_DIR = path2.join(PROTECTED_PRODUCTS_DIR, "manifest");
var ALLOWED_MEDIA_MIME_TO_EXT = {
  "image/jpeg": { ext: ".jpg", mediaType: "image", maxBytes: 15 * 1024 * 1024 },
  "image/png": { ext: ".png", mediaType: "image", maxBytes: 15 * 1024 * 1024 },
  "image/webp": { ext: ".webp", mediaType: "image", maxBytes: 15 * 1024 * 1024 },
  "image/avif": { ext: ".avif", mediaType: "image", maxBytes: 15 * 1024 * 1024 },
  "image/gif": { ext: ".gif", mediaType: "image", maxBytes: 15 * 1024 * 1024 },
  "video/mp4": { ext: ".mp4", mediaType: "video", maxBytes: 50 * 1024 * 1024 },
  "video/webm": { ext: ".webm", mediaType: "video", maxBytes: 50 * 1024 * 1024 },
  "video/quicktime": { ext: ".mov", mediaType: "video", maxBytes: 50 * 1024 * 1024 },
  "video/ogg": { ext: ".ogv", mediaType: "video", maxBytes: 50 * 1024 * 1024 }
};
var EXT_TO_MIME = {
  ".jpg": { mimeType: "image/jpeg", mediaType: "image" },
  ".jpeg": { mimeType: "image/jpeg", mediaType: "image" },
  ".png": { mimeType: "image/png", mediaType: "image" },
  ".webp": { mimeType: "image/webp", mediaType: "image" },
  ".avif": { mimeType: "image/avif", mediaType: "image" },
  ".gif": { mimeType: "image/gif", mediaType: "image" },
  ".mp4": { mimeType: "video/mp4", mediaType: "video" },
  ".webm": { mimeType: "video/webm", mediaType: "video" },
  ".mov": { mimeType: "video/quicktime", mediaType: "video" },
  ".ogv": { mimeType: "video/ogg", mediaType: "video" }
};
var AUTHORIZED_ADMIN_EMAILS = /* @__PURE__ */ new Set([
  "ashfaqtayyab318@gmail.com",
  "admin@eirvan.com",
  "admin@chroniclepulse.com"
]);
function getAdminFirebaseConfig() {
  try {
    const cfgPath = path2.resolve(__dirname, "firebase-applet-config.json");
    if (!fs2.existsSync(cfgPath)) return null;
    const cfg = JSON.parse(fs2.readFileSync(cfgPath, "utf8"));
    if (!cfg.projectId || cfg.projectId === "remixed-project-id") return null;
    return {
      projectId: cfg.projectId,
      databaseId: cfg.firestoreDatabaseId || "(default)"
    };
  } catch {
    return null;
  }
}
async function isEmailInFirestoreAdminWhitelist(projectId, databaseId, emailLower, idToken) {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/adminEmails/${encodeURIComponent(emailLower)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` }
    });
    if (!res.ok) return false;
    const docData = await res.json();
    const storedEmail = docData?.fields?.email?.stringValue?.trim().toLowerCase();
    return storedEmail === emailLower;
  } catch {
    return false;
  }
}
async function verifyAdminBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return null;
  const fbConfig = getAdminFirebaseConfig();
  if (!fbConfig) return null;
  const adminApp = getAdminApps().length > 0 ? getAdminApp() : initializeAdminApp({ projectId: fbConfig.projectId });
  const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
  if (!decoded || !decoded.email || decoded.email_verified !== true) return null;
  const emailLower = decoded.email.trim().toLowerCase();
  const isStaticOrClaimAdmin = decoded.admin === true || AUTHORIZED_ADMIN_EMAILS.has(emailLower);
  if (!isStaticOrClaimAdmin) {
    const isDynamicAdmin = await isEmailInFirestoreAdminWhitelist(
      fbConfig.projectId,
      fbConfig.databaseId,
      emailLower,
      token
    );
    if (!isDynamicAdmin) return null;
  }
  return { uid: decoded.uid, email: decoded.email };
}
function getFullAdminFirebaseConfig() {
  try {
    const cfgPath = path2.resolve(__dirname, "firebase-applet-config.json");
    if (!fs2.existsSync(cfgPath)) return null;
    const cfg = JSON.parse(fs2.readFileSync(cfgPath, "utf8"));
    if (!cfg.projectId || !cfg.apiKey || cfg.projectId === "remixed-project-id") return null;
    return {
      projectId: cfg.projectId,
      databaseId: cfg.firestoreDatabaseId || "(default)",
      apiKey: cfg.apiKey
    };
  } catch {
    return null;
  }
}
async function verifyBearerUser(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return null;
  const fbConfig = getAdminFirebaseConfig();
  if (!fbConfig) return null;
  try {
    const adminApp = getAdminApps().length > 0 ? getAdminApp() : initializeAdminApp({ projectId: fbConfig.projectId });
    const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
    if (!decoded || !decoded.uid) return null;
    return {
      uid: decoded.uid,
      email: String(decoded.email || ""),
      emailVerified: decoded.email_verified === true,
      idToken: token
    };
  } catch {
    return null;
  }
}
function decodeFsRestVal(val) {
  if (!val || typeof val !== "object") return void 0;
  if ("stringValue" in val) return String(val.stringValue);
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("timestampValue" in val) return String(val.timestampValue);
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    return (Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : []).map(decodeFsRestVal);
  }
  if ("mapValue" in val) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      out[k] = decodeFsRestVal(v);
    }
    return out;
  }
  return void 0;
}
function decodeFsRestDoc(doc) {
  const out = {};
  for (const [k, v] of Object.entries(doc?.fields || {})) {
    out[k] = decodeFsRestVal(v);
  }
  if (!out.id && typeof doc?.name === "string") {
    out.id = doc.name.split("/").pop();
  }
  return out;
}
function generateServerFallbackOutline(topic, category, targetKeywords) {
  const cleanTopic = topic.trim() || "Next-Generation Technological Paradigms";
  const slug = cleanTopic.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const primaryKw = targetKeywords[0] || cleanTopic.toLowerCase();
  const keywords = [
    primaryKw,
    `${cleanTopic.toLowerCase()} architecture`,
    "2026 industry breakthrough",
    "deep technical analysis"
  ];
  return {
    title: `${cleanTopic}: Architecture, Benchmarks & 2026 Industry Analysis`,
    slug,
    metaTitle: `${cleanTopic} Explained: 2026 Architecture & Benchmarks`,
    metaDescription: `An empirical investigation into ${cleanTopic}. Dissecting performance thresholds, thermodynamic efficiencies, and enterprise production readiness.`,
    category: category || "Technology & AI",
    targetKeywords: keywords,
    readTimeMinutes: 7,
    summary: `As computational and operational boundaries tighten, ${cleanTopic} represents a decisive departure from legacy architectures. This dossier provides an empirical examination of its operational mechanics, quantitative throughput, and real-world deployment viability.`,
    headings: [
      { id: "architectural-overview", text: `The Architectural Genesis of ${cleanTopic}`, level: 2 },
      { id: "empirical-benchmarks", text: "Empirical Benchmarks: Performance, Latency & Thermodynamic Yield", level: 2 },
      { id: "production-constraints", text: "Production Implementation Constraints & Scaling Bottlenecks", level: 2 },
      { id: "comparative-topologies", text: "Comparative Topology Evaluation Across Leading Foundries", level: 3 },
      { id: "future-implications", text: "Commercial Deployment Roadmaps: 2026 through 2028", level: 2 }
    ],
    faqs: [
      {
        question: `What distinguishes ${cleanTopic} from previous generations?`,
        answer: `Unlike legacy implementations constrained by thermal dissipation and bus latency, modern approaches integrate direct co-designed hardware memory paths and adaptive micro-architectures that yield up to 10x throughput gains.`
      },
      {
        question: `When is production-grade commercial deployment projected?`,
        answer: `Pilot fabrication runs are currently undergoing multi-tenant validation, with broad enterprise commercial availability anticipated across major cloud and edge platforms starting Q3 2026.`
      }
    ],
    contentHtml: `
      <p class="first-letter:text-5xl first-letter:font-serif first-letter:font-bold first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:text-stone-900 dark:first-letter:text-stone-100 leading-relaxed text-stone-700 dark:text-stone-300">
        Over the past eighteen months, the rapid acceleration of high-performance systems has forced an urgent re-evaluation of how we architect scalable solutions for ${cleanTopic}. What began as an experimental prototype has matured into a foundational paradigm.
      </p>

      <p class="mt-6 leading-relaxed text-stone-700 dark:text-stone-300">
        Empirical telemetry gathered across enterprise production clusters reveals significant efficiency dividends: throughput increases by an average of <strong>3.8x</strong> while reducing idle energy draw across high-density nodes.
      </p>

      <h2 id="architectural-overview" class="text-2xl lg:text-3xl font-serif font-semibold text-stone-900 dark:text-stone-100 mt-12 mb-4 tracking-tight">
        The Architectural Genesis of ${cleanTopic}
      </h2>
      <p class="leading-relaxed text-stone-700 dark:text-stone-300">
        By co-locating critical execution primitives and minimizing inter-chip interconnect serialization, systems leverage micro-burst parallel channels that bypass traditional bus contention points entirely.
      </p>

      <blockquote class="my-8 py-4 px-6 border-y border-stone-200 dark:border-stone-800 text-stone-800 dark:text-stone-200 font-serif italic text-xl text-center">
        "Efficiency is no longer about raw clock frequency; it is about eliminating unforced latency at the physics layer."
      </blockquote>

      <h2 id="empirical-benchmarks" class="text-2xl lg:text-3xl font-serif font-semibold text-stone-900 dark:text-stone-100 mt-10 mb-4 tracking-tight">
        Empirical Benchmarks: Performance, Latency &amp; Thermodynamic Yield
      </h2>
      <p class="leading-relaxed text-stone-700 dark:text-stone-300">
        Rigorous stress testing demonstrates sustained 99.9th percentile latency guarantees under stochastic peak workloads, verifying that this architecture can withstand unpredictable production demands without degradation.
      </p>

      <h2 id="production-constraints" class="text-2xl lg:text-3xl font-serif font-semibold text-stone-900 dark:text-stone-100 mt-10 mb-4 tracking-tight">
        Production Implementation Constraints &amp; Scaling Bottlenecks
      </h2>
      <p class="leading-relaxed text-stone-700 dark:text-stone-300">
        While the benefits are profound, engineering teams must account for legacy interface translation layers and ensure telemetry monitoring maintains sub-millisecond precision.
      </p>
    `
  };
}
async function createServer() {
  const app = express();
  app.use((req, res, next) => {
    res.setHeader("X-Frame-Options", "ALLOWALL");
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data: https://apis.google.com https://www.gstatic.com https://gen-lang-client-0804123492.firebaseapp.com https://*.firebaseapp.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://images.unsplash.com https://*.googleusercontent.com /assets/",
      "media-src 'self' blob: data:",
      "connect-src 'self' * https://firestore.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://gen-lang-client-0804123492.firebaseapp.com https://www.googleapis.com https://apis.google.com",
      "frame-src 'self' https://gen-lang-client-0804123492.firebaseapp.com https://*.firebaseapp.com",
      "object-src 'none'",
      "base-uri 'self'"
    ].join("; ");
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.use("/protected-products", (_req, res) => {
    return res.status(403).json({ error: "Direct access to protected digital product files is forbidden." });
  });
  app.post(
    "/api/media/upload",
    express.raw({ type: () => true, limit: "55mb" }),
    async (req, res) => {
      try {
        const caller = await verifyAdminBearerToken(req).catch(() => null);
        if (!caller) {
          return res.status(403).json({ error: "Verified administrator authentication required." });
        }
        const mimeType = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
        const rule = ALLOWED_MEDIA_MIME_TO_EXT[mimeType];
        if (!rule) {
          return res.status(400).json({ error: `Unsupported media MIME type: ${mimeType || "unknown"}` });
        }
        const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buffer.length === 0) {
          return res.status(400).json({ error: "Empty upload payload." });
        }
        if (buffer.length > rule.maxBytes) {
          return res.status(413).json({
            error: `File exceeds ${Math.round(rule.maxBytes / (1024 * 1024))} MB limit.`
          });
        }
        const rawHeaderName = String(req.headers["x-media-filename"] || "media");
        let decodedName = "media";
        try {
          decodedName = decodeURIComponent(rawHeaderName);
        } catch {
          decodedName = rawHeaderName;
        }
        const rawBaseName = path2.basename(decodedName, path2.extname(decodedName));
        const safeSlug = rawBaseName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "media";
        const uniqueSuffix = `${Date.now()}-${crypto2.randomBytes(3).toString("hex")}`;
        const fileName = `${safeSlug}-${uniqueSuffix}${rule.ext}`;
        const mediaId = `media-${uniqueSuffix}`;
        fs2.mkdirSync(PUBLIC_MEDIA_DIR, { recursive: true });
        fs2.writeFileSync(path2.join(PUBLIC_MEDIA_DIR, fileName), buffer);
        if (fs2.existsSync(path2.resolve(__dirname, "dist"))) {
          fs2.mkdirSync(DIST_MEDIA_DIR, { recursive: true });
          fs2.writeFileSync(path2.join(DIST_MEDIA_DIR, fileName), buffer);
        }
        return res.status(201).json({
          id: mediaId,
          name: path2.basename(decodedName).slice(0, 200) || fileName,
          url: `/uploads/media/${fileName}`,
          mediaType: rule.mediaType,
          mimeType,
          sizeBytes: buffer.length
        });
      } catch (err) {
        return res.status(500).json({ error: err?.message || "Failed to store uploaded media." });
      }
    }
  );
  app.get("/api/media/list", async (req, res) => {
    try {
      const caller = await verifyAdminBearerToken(req).catch(() => null);
      if (!caller) {
        return res.status(403).json({ error: "Verified administrator authentication required." });
      }
      if (!fs2.existsSync(PUBLIC_MEDIA_DIR)) {
        return res.json({ files: [] });
      }
      const files = fs2.readdirSync(PUBLIC_MEDIA_DIR).map((fileName) => {
        const ext = path2.extname(fileName).toLowerCase();
        const info = EXT_TO_MIME[ext];
        if (!info) return null;
        const stat = fs2.statSync(path2.join(PUBLIC_MEDIA_DIR, fileName));
        if (!stat.isFile()) return null;
        const stem = path2.basename(fileName, ext).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 100);
        return {
          id: `disk-${stem}`,
          name: fileName,
          url: `/uploads/media/${fileName}`,
          mediaType: info.mediaType,
          mimeType: info.mimeType,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString()
        };
      }).filter(Boolean);
      return res.json({ files });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to list media files." });
    }
  });
  app.delete("/api/media/:filename", async (req, res) => {
    try {
      const caller = await verifyAdminBearerToken(req).catch(() => null);
      if (!caller) {
        return res.status(403).json({ error: "Verified administrator authentication required." });
      }
      const fileName = String(req.params.filename || "").trim();
      if (!/^[a-z0-9][a-z0-9._-]{1,160}\.(jpg|jpeg|png|webp|avif|gif|mp4|webm|mov|ogv)$/i.test(fileName)) {
        return res.status(400).json({ error: "Invalid media filename." });
      }
      for (const baseDir of [PUBLIC_MEDIA_DIR, DIST_MEDIA_DIR]) {
        const target = path2.join(baseDir, fileName);
        if (fs2.existsSync(target) && fs2.statSync(target).isFile()) {
          fs2.unlinkSync(target);
        }
      }
      return res.json({ deleted: true });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete media file." });
    }
  });
  app.post(
    "/api/products/upload",
    express.raw({ type: () => true, limit: "55mb" }),
    async (req, res) => {
      try {
        const caller = await verifyAdminBearerToken(req).catch(() => null);
        if (!caller) {
          return res.status(403).json({ error: "Verified administrator authentication required." });
        }
        const productId = sanitizeDigitalProductId(String(req.headers["x-product-id"] || ""));
        if (!productId) {
          return res.status(400).json({ error: "Valid X-Product-Id header is required." });
        }
        const requestedFileId = sanitizeDigitalProductId(String(req.headers["x-file-id"] || ""));
        const fileId = requestedFileId || `file-${Date.now()}-${crypto2.randomBytes(3).toString("hex")}`;
        const replaceFileId = sanitizeDigitalProductId(String(req.headers["x-replace-file-id"] || ""));
        const isSample = ["1", "true"].includes(String(req.headers["x-file-sample"] || "").toLowerCase());
        const isPrimary = ["1", "true"].includes(String(req.headers["x-file-primary"] || "").toLowerCase());
        const rawNameHdr = String(req.headers["x-file-filename"] || "product-file.pdf");
        let decodedName = rawNameHdr;
        try {
          decodedName = decodeURIComponent(rawNameHdr);
        } catch {
          decodedName = rawNameHdr;
        }
        const rawLabelHdr = String(req.headers["x-file-label"] || "");
        let decodedLabel = rawLabelHdr;
        try {
          decodedLabel = decodeURIComponent(rawLabelHdr);
        } catch {
          decodedLabel = rawLabelHdr;
        }
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const validation = validateDigitalProductBytes({
          fileName: decodedName,
          mimeType: String(req.headers["content-type"] || ""),
          bytes: new Uint8Array(buf)
        });
        if (!validation.ok) {
          return res.status(400).json({ error: validation.reason });
        }
        const sha256 = crypto2.createHash("sha256").update(buf).digest("hex");
        const storageKey = `${productId.slice(0, 48)}-${fileId.slice(0, 48)}-${crypto2.randomBytes(6).toString("hex")}.${validation.format}.dat`;
        const nowIso = (/* @__PURE__ */ new Date()).toISOString();
        const label = decodedLabel.trim().slice(0, 200) || validation.fileName;
        const privateFile = {
          id: fileId,
          fileName: validation.fileName,
          storageKey,
          sha256,
          mimeType: validation.downloadMime,
          sizeBytes: validation.sizeBytes,
          isSample,
          isPrimary,
          uploadedAt: nowIso
        };
        const publicFile = {
          id: fileId,
          fileName: validation.fileName,
          label,
          format: validation.format,
          mimeType: validation.downloadMime,
          sizeBytes: validation.sizeBytes,
          isSample,
          isPrimary,
          uploadedAt: nowIso
        };
        commitProtectedProductUpload({
          filesDir: PROTECTED_FILES_DIR,
          manifestDir: PROTECTED_MANIFEST_DIR,
          productId,
          fileId,
          replaceFileId: replaceFileId || void 0,
          storageKey,
          fileBytes: buf,
          entry: { ...privateFile, label, format: validation.format, uploadedByUid: caller.uid },
          isPrimary
        });
        return res.status(201).json({ file: publicFile, privateFile });
      } catch (err) {
        return res.status(500).json({ error: err?.message || "Failed to upload digital product file." });
      }
    }
  );
  app.get("/api/products/download", async (req, res) => {
    try {
      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: "Firebase configuration missing." });
      }
      const productId = sanitizeDigitalProductId(String(req.query.productId || ""));
      const slug = sanitizeDigitalProductSlug(String(req.query.slug || ""));
      const requestedFileId = sanitizeDigitalProductId(String(req.query.fileId || ""));
      const requestedSample = String(req.query.sample || "") === "1";
      const orderId = sanitizeDigitalProductId(String(req.query.orderId || ""));
      if (!productId && !slug) {
        return res.status(400).json({ error: "A valid productId or slug parameter is required." });
      }
      const callerAdmin = await verifyAdminBearerToken(req).catch(() => null);
      const callerUser = await verifyBearerUser(req);
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
      const authHeaders = callerUser?.idToken ? { Authorization: `Bearer ${callerUser.idToken}` } : {};
      let product = null;
      if (productId) {
        const docRes = await fetch(`${fsBase}/digitalProducts/${encodeURIComponent(productId)}?key=${encodeURIComponent(cfg.apiKey)}`, {
          headers: authHeaders
        });
        if (docRes.ok) {
          const json = await docRes.json();
          if (json?.fields) product = decodeFsRestDoc(json);
        }
      } else if (slug) {
        const qRes = await fetch(`${fsBase}:runQuery?key=${encodeURIComponent(cfg.apiKey)}`, {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: "digitalProducts" }],
              where: {
                fieldFilter: {
                  field: { fieldPath: "slug" },
                  op: "EQUAL",
                  value: { stringValue: slug }
                }
              },
              limit: 2
            }
          })
        });
        if (qRes.ok) {
          const rows = await qRes.json();
          const hit = Array.isArray(rows) ? rows.find((r) => r?.document?.fields) : void 0;
          if (hit?.document) product = decodeFsRestDoc(hit.document);
        }
      }
      if (!product || !product.id) {
        return res.status(404).json({ error: "Digital product not found." });
      }
      const resolvedId = sanitizeDigitalProductId(String(product.id));
      if (!resolvedId) {
        return res.status(404).json({ error: "Digital product unavailable." });
      }
      if (product.status !== "published" && !callerAdmin) {
        return res.status(403).json({ error: "This digital product is not publicly available." });
      }
      const publicFiles = Array.isArray(product.files) ? product.files : [];
      let targetPublicFile = requestedFileId ? publicFiles.find((f) => f?.id === requestedFileId) : requestedSample ? publicFiles.find((f) => Boolean(f?.isSample)) : publicFiles.find((f) => Boolean(f?.isPrimary) && !f?.isSample) || publicFiles.find((f) => !f?.isSample);
      if (!targetPublicFile || !targetPublicFile.id) {
        return res.status(404).json({ error: "Requested downloadable file was not found for this product." });
      }
      const isSampleFile = Boolean(targetPublicFile.isSample);
      if (!callerAdmin && !isSampleFile && product.accessType !== "free") {
        if (!callerUser || !callerUser.emailVerified || !orderId) {
          return res.status(403).json({ error: "Verified paid purchase is required before downloading this product." });
        }
        const orderRes = await fetch(
          `${fsBase}/digitalProductOrders/${encodeURIComponent(orderId)}?key=${encodeURIComponent(cfg.apiKey)}`,
          { headers: { Authorization: `Bearer ${callerUser.idToken}` } }
        );
        if (!orderRes.ok) {
          return res.status(403).json({ error: "Order verification failed." });
        }
        const order = decodeFsRestDoc(await orderRes.json());
        if (order.productId !== resolvedId || order.customerUid !== callerUser.uid || order.status !== "paid") {
          return res.status(403).json({ error: "Payment settlement is required before download." });
        }
      }
      const manifestPath = path2.join(PROTECTED_MANIFEST_DIR, `${resolvedId}.json`);
      if (!fs2.existsSync(manifestPath)) {
        return res.status(404).json({ error: "Protected storage manifest not found." });
      }
      const manifest = readProtectedManifestSafe(manifestPath, resolvedId);
      const mf = manifest.files?.find((entry) => entry.id === targetPublicFile?.id);
      if (!mf?.storageKey) {
        return res.status(404).json({ error: "Protected binary missing from manifest." });
      }
      const candidatePath = path2.join(PROTECTED_FILES_DIR, path2.basename(String(mf.storageKey)));
      if (!fs2.existsSync(candidatePath)) {
        return res.status(404).json({ error: "Protected file binary missing from storage volume." });
      }
      if (fs2.lstatSync(candidatePath).isSymbolicLink()) {
        return res.status(403).json({ error: "Symbolic link access rejected for protected storage." });
      }
      const diskPath = fs2.realpathSync(candidatePath);
      const realFilesDir = fs2.realpathSync(PROTECTED_FILES_DIR);
      if (!diskPath.startsWith(realFilesDir + path2.sep)) {
        return res.status(403).json({ error: "Protected file resolves outside storage volume." });
      }
      if (!callerAdmin && product.status === "published") {
        void fetch(`${fsBase}:commit?key=${encodeURIComponent(cfg.apiKey)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            writes: [
              {
                transform: {
                  document: `projects/${cfg.projectId}/databases/${cfg.databaseId}/documents/digitalProducts/${resolvedId}`,
                  fieldTransforms: [{ fieldPath: "downloadCount", increment: { integerValue: "1" } }]
                },
                currentDocument: { exists: true }
              }
            ]
          })
        }).catch(() => {
        });
      }
      const safeDownloadName = path2.basename(String(targetPublicFile.fileName || mf.fileName || "download")).replace(/"/g, "");
      res.setHeader("Content-Type", String(targetPublicFile.mimeType || mf.mimeType || "application/octet-stream"));
      res.setHeader("Content-Disposition", `attachment; filename="${safeDownloadName}"`);
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.setHeader("X-Content-Type-Options", "nosniff");
      return res.sendFile(diskPath);
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Download verification error." });
    }
  });
  app.use(express.json());
  app.post("/api/products/file-delete", async (req, res) => {
    try {
      const caller = await verifyAdminBearerToken(req).catch(() => null);
      if (!caller) {
        return res.status(403).json({ error: "Verified administrator authentication required." });
      }
      const productId = sanitizeDigitalProductId(String(req.body?.productId || ""));
      const fileId = sanitizeDigitalProductId(String(req.body?.fileId || ""));
      const deleteAll = Boolean(req.body?.deleteAll);
      if (!productId) {
        return res.status(400).json({ error: "Valid productId is required." });
      }
      deleteProtectedProductEntries({
        filesDir: PROTECTED_FILES_DIR,
        manifestDir: PROTECTED_MANIFEST_DIR,
        productId,
        fileId: fileId || void 0,
        deleteAll
      });
      return res.json({ deleted: true, productId, fileId });
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Failed to delete protected product file." });
    }
  });
  const affiliateRateWindow = /* @__PURE__ */ new Map();
  const handleAffiliateClickOrGo = async (req, res) => {
    try {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const ipKey = String(req.ip || req.socket.remoteAddress || "local");
      const now = Date.now();
      const recentHits = (affiliateRateWindow.get(ipKey) || []).filter((t) => now - t < 6e4);
      if (recentHits.length >= 90) {
        return res.status(429).json({ error: "Too many requests." });
      }
      recentHits.push(now);
      affiliateRateWindow.set(ipKey, recentHits);
      const src = req.method === "POST" ? req.body || {} : req.query || {};
      const productId = sanitizeDigitalProductId(String(src.productId || ""));
      const offerId = sanitizeDigitalProductId(String(src.offerId || ""));
      const articleId = sanitizeDigitalProductId(String(src.articleId || ""));
      const placement = String(src.placement || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
      const template = String(src.template || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
      const rawSource = String(src.source || (req.method === "GET" ? "redirect" : "article"));
      const allowedSources = ["article", "store", "product-detail", "redirect"];
      const clickSource = allowedSources.includes(rawSource) ? rawSource : "article";
      const mode = String(src.mode || (req.method === "GET" ? "go" : "track")) === "track" ? "track" : "go";
      if (!productId || !offerId) {
        return res.status(400).json({ error: "Valid productId and offerId are required." });
      }
      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: "Firebase configuration not available." });
      }
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
      const [prodRes, offRes] = await Promise.all([
        fetch(`${fsBase}/affiliateProducts/${encodeURIComponent(productId)}?key=${encodeURIComponent(cfg.apiKey)}`),
        fetch(`${fsBase}/affiliateOffers/${encodeURIComponent(offerId)}?key=${encodeURIComponent(cfg.apiKey)}`)
      ]);
      if (!prodRes.ok || !offRes.ok) {
        return res.status(404).json({ error: "Affiliate product or offer unavailable." });
      }
      const [prodDoc, offDoc] = await Promise.all([prodRes.json(), offRes.json()]);
      const prodStatus = prodDoc?.fields?.status?.stringValue;
      const offProdId = offDoc?.fields?.productId?.stringValue;
      const offPlatformId = sanitizeDigitalProductId(String(offDoc?.fields?.platformId?.stringValue || ""));
      const offActive = Boolean(offDoc?.fields?.isActive?.booleanValue);
      const rawAffiliateUrl = String(offDoc?.fields?.affiliateUrl?.stringValue || "").trim();
      if (prodStatus !== "published" || offProdId !== productId || !offActive || !offPlatformId) {
        return res.status(404).json({ error: "Affiliate offer is inactive or unpublished." });
      }
      const { validateAffiliateUrl: validateAffiliateUrl2 } = await Promise.resolve().then(() => (init_affiliateSecurity(), affiliateSecurity_exports));
      const urlCheck = validateAffiliateUrl2(rawAffiliateUrl);
      if (!urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.reason || "Invalid affiliate destination URL." });
      }
      const clickId = `clk_${Date.now().toString(36)}_${crypto2.randomBytes(5).toString("hex")}`;
      const createdAt = (/* @__PURE__ */ new Date()).toISOString();
      const fields = {
        id: { stringValue: clickId },
        productId: { stringValue: productId },
        platformId: { stringValue: offPlatformId },
        offerId: { stringValue: offerId },
        source: { stringValue: clickSource },
        createdAt: { stringValue: createdAt }
      };
      if (articleId) fields.articleId = { stringValue: articleId };
      if (placement) fields.placement = { stringValue: placement };
      if (template) fields.template = { stringValue: template };
      await fetch(
        `${fsBase}/affiliateClicks?documentId=${encodeURIComponent(clickId)}&key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fields })
        }
      ).catch(() => {
      });
      if (mode === "track" || req.method === "POST") {
        return res.json({ ok: true, clickId, createdAt });
      }
      return res.redirect(302, urlCheck.normalizedUrl);
    } catch (err) {
      return res.status(500).json({ error: err?.message || "Affiliate redirect verification error." });
    }
  };
  app.get(["/api/affiliate-go", "/api/affiliate-click.php", "/api/affiliate/click"], handleAffiliateClickOrGo);
  app.post(["/api/affiliate/click", "/api/affiliate-click.php"], handleAffiliateClickOrGo);
  const sponsorTrackRateWindow = /* @__PURE__ */ new Map();
  const handleSponsorshipTrackOrGo = async (req, res) => {
    try {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const ipKey = String(req.ip || req.socket.remoteAddress || "local");
      const now = Date.now();
      const recentHits = (sponsorTrackRateWindow.get(ipKey) || []).filter((t) => now - t < 6e4);
      if (recentHits.length >= 120) {
        return res.status(429).json({ error: "Too many requests." });
      }
      recentHits.push(now);
      sponsorTrackRateWindow.set(ipKey, recentHits);
      const src = req.method === "POST" ? req.body || {} : req.query || {};
      const { sanitizeSponsorshipId: sanitizeSponsorshipId2, validateSponsorshipUrl: validateSponsorshipUrl2, isWithinScheduleWindow: isWithinScheduleWindow2 } = await Promise.resolve().then(() => (init_sponsorshipSecurity(), sponsorshipSecurity_exports));
      const campaignId = sanitizeSponsorshipId2(String(src.campaignId || ""));
      const placementId = sanitizeSponsorshipId2(String(src.placementId || ""));
      const sponsoredProductId = sanitizeSponsorshipId2(String(src.sponsoredProductId || ""));
      const articleId = sanitizeSponsorshipId2(String(src.articleId || ""));
      let placementSlot = String(src.placementSlot || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
      const allowedTypes = ["impression", "click", "article_view", "product_click"];
      const rawType = String(src.eventType || (req.method === "GET" ? "click" : "impression")).trim();
      const eventType = allowedTypes.includes(rawType) ? rawType : "";
      const allowedSources = ["homepage", "article", "store", "advertise", "redirect"];
      const rawSource = String(src.source || (req.method === "GET" ? "redirect" : "homepage")).trim();
      const source = allowedSources.includes(rawSource) ? rawSource : "homepage";
      const mode = String(src.mode || (req.method === "GET" ? "go" : "track")) === "track" ? "track" : "go";
      if (!campaignId || !eventType) {
        return res.status(400).json({ error: "Valid campaignId and eventType are required." });
      }
      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: "Firebase configuration not available." });
      }
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
      const campRes = await fetch(`${fsBase}/sponsorshipCampaigns/${encodeURIComponent(campaignId)}?key=${encodeURIComponent(cfg.apiKey)}`);
      if (!campRes.ok) {
        return res.status(404).json({ error: "Sponsorship campaign unavailable." });
      }
      const campDoc = decodeFsRestDoc(await campRes.json());
      if (campDoc.status !== "active" || !isWithinScheduleWindow2(campDoc.startDate, campDoc.endDate, Date.now(), true)) {
        return res.status(404).json({ error: "Sponsorship campaign is inactive or expired." });
      }
      let resolvedTargetUrl = String(campDoc.targetUrl || "");
      const advertiserId = sanitizeSponsorshipId2(String(campDoc.advertiserId || ""));
      if (placementId) {
        const plcRes = await fetch(`${fsBase}/sponsoredPlacements/${encodeURIComponent(placementId)}?key=${encodeURIComponent(cfg.apiKey)}`);
        if (!plcRes.ok) {
          return res.status(404).json({ error: "Sponsored placement unavailable." });
        }
        const plcDoc = decodeFsRestDoc(await plcRes.json());
        if (plcDoc.campaignId !== campaignId || plcDoc.status !== "active" || !isWithinScheduleWindow2(plcDoc.startDate, plcDoc.endDate, Date.now(), true)) {
          return res.status(404).json({ error: "Sponsored placement is inactive or expired." });
        }
        if (plcDoc.targetUrl) resolvedTargetUrl = String(plcDoc.targetUrl);
        if (!placementSlot && plcDoc.slot) {
          placementSlot = String(plcDoc.slot).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
        }
      }
      if (sponsoredProductId) {
        const spRes = await fetch(`${fsBase}/sponsoredProducts/${encodeURIComponent(sponsoredProductId)}?key=${encodeURIComponent(cfg.apiKey)}`);
        if (!spRes.ok) {
          return res.status(404).json({ error: "Sponsored product unavailable." });
        }
        const spDoc = decodeFsRestDoc(await spRes.json());
        if (spDoc.campaignId !== campaignId || spDoc.status !== "published" || !isWithinScheduleWindow2(spDoc.startDate, spDoc.endDate, Date.now(), true)) {
          return res.status(404).json({ error: "Sponsored product is inactive or expired." });
        }
        if (!placementId && spDoc.targetUrl) resolvedTargetUrl = String(spDoc.targetUrl);
      }
      const urlCheck = validateSponsorshipUrl2(resolvedTargetUrl);
      if (mode === "go" && !urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.reason || "Invalid target URL." });
      }
      const eventId = `spev_${Date.now().toString(36)}_${crypto2.randomBytes(5).toString("hex")}`;
      const createdAt = (/* @__PURE__ */ new Date()).toISOString();
      const fields = {
        id: { stringValue: eventId },
        eventType: { stringValue: eventType },
        campaignId: { stringValue: campaignId },
        source: { stringValue: source },
        createdAt: { stringValue: createdAt }
      };
      if (advertiserId) fields.advertiserId = { stringValue: advertiserId };
      if (placementId) fields.placementId = { stringValue: placementId };
      if (placementSlot) fields.placementSlot = { stringValue: placementSlot };
      if (articleId) fields.articleId = { stringValue: articleId };
      if (sponsoredProductId) fields.sponsoredProductId = { stringValue: sponsoredProductId };
      const writeRes = await fetch(
        `${fsBase}/sponsorshipEvents?documentId=${encodeURIComponent(eventId)}&key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ fields })
        }
      );
      const writeDoc = await writeRes.json().catch(() => null);
      const writeAccepted = writeRes.ok && writeDoc && typeof writeDoc.name === "string" && writeDoc.name.endsWith(`/documents/sponsorshipEvents/${eventId}`) && writeDoc.fields && typeof writeDoc.fields === "object";
      if (!writeAccepted) {
        return res.status(502).json({ error: "Unable to record sponsorship event right now." });
      }
      if (mode === "track" || req.method === "POST") {
        return res.json({ ok: true, eventId, createdAt });
      }
      return res.redirect(302, urlCheck.normalizedUrl);
    } catch {
      return res.status(500).json({ error: "Sponsorship tracking error." });
    }
  };
  app.get(["/api/sponsorship-go", "/api/sponsorship-track.php", "/api/sponsorship/track"], handleSponsorshipTrackOrGo);
  app.post(["/api/sponsorship/track", "/api/sponsorship-track.php"], handleSponsorshipTrackOrGo);
  const sponsorInquiryRateWindow = /* @__PURE__ */ new Map();
  app.post(["/api/sponsorship/inquiry", "/api/sponsorship-inquiry.php"], async (req, res) => {
    try {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Robots-Tag", "noindex, nofollow");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      const ipKey = String(req.ip || req.socket.remoteAddress || "local");
      const now = Date.now();
      const recentHits = (sponsorInquiryRateWindow.get(ipKey) || []).filter((t) => now - t < 36e5);
      if (recentHits.length >= 5) {
        return res.status(429).json({ error: "Inquiry rate limit reached for this hour." });
      }
      recentHits.push(now);
      sponsorInquiryRateWindow.set(ipKey, recentHits);
      const { validateSponsorshipInquiryPayload: validateSponsorshipInquiryPayload2 } = await Promise.resolve().then(() => (init_sponsorshipSecurity(), sponsorshipSecurity_exports));
      const check = validateSponsorshipInquiryPayload2(req.body);
      if (!check.valid || !check.sanitized) {
        return res.status(400).json({ error: check.reason || "Invalid inquiry submission." });
      }
      const cfg = getFullAdminFirebaseConfig();
      if (!cfg) {
        return res.status(500).json({ error: "Firebase configuration not available." });
      }
      const fsBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId)}/documents`;
      const inquiryId = `spinq_${Date.now().toString(36)}_${crypto2.randomBytes(5).toString("hex")}`;
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      const clean = check.sanitized;
      const fields = {
        id: { stringValue: inquiryId },
        companyName: { stringValue: clean.companyName },
        contactName: { stringValue: clean.contactName },
        contactEmail: { stringValue: clean.contactEmail },
        campaignType: { stringValue: clean.campaignType },
        goals: { stringValue: clean.goals },
        message: { stringValue: clean.message },
        status: { stringValue: "new" },
        createdAt: { stringValue: nowIso },
        updatedAt: { stringValue: nowIso }
      };
      if (clean.websiteUrl) fields.websiteUrl = { stringValue: clean.websiteUrl };
      if (clean.budgetRange) fields.budgetRange = { stringValue: clean.budgetRange };
      const writeRes = await fetch(
        `${fsBase}/sponsorshipInquiries?documentId=${encodeURIComponent(inquiryId)}&key=${encodeURIComponent(cfg.apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fields })
        }
      );
      if (!writeRes.ok) {
        return res.status(502).json({ error: "Unable to record inquiry in Firestore." });
      }
      return res.status(201).json({ ok: true, inquiryId, createdAt: nowIso });
    } catch {
      return res.status(500).json({ error: "Failed to submit inquiry." });
    }
  });
  app.get(["/rss.xml", "/feed.xml"], (req, res) => {
    const rssPath = path2.resolve(__dirname, "public", "rss.xml");
    if (fs2.existsSync(rssPath)) {
      res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=3600");
      return res.sendFile(rssPath);
    }
    res.status(404).send("RSS Feed Not Found");
  });
  app.get(["/.well-known/ard.json", "/.well-known/ai-catalog.json"], (req, res) => {
    const ardPath = path2.resolve(__dirname, "public", ".well-known", "ard.json");
    const distArdPath = path2.resolve(__dirname, "dist", ".well-known", "ard.json");
    const targetFile = fs2.existsSync(ardPath) ? ardPath : fs2.existsSync(distArdPath) ? distArdPath : null;
    if (targetFile) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, max-age=3600");
      return res.sendFile(targetFile);
    }
    res.status(404).json({ error: "ARD manifest not found" });
  });
  app.get(["/.well-known/llms.txt", "/llms.txt", "/llms-full.txt"], (req, res) => {
    const reqFile = req.path.includes("llms-full") ? "llms-full.txt" : "llms.txt";
    const filePath = path2.resolve(__dirname, "public", reqFile);
    if (fs2.existsSync(filePath)) {
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, max-age=3600");
      return res.sendFile(filePath);
    }
    res.status(404).send("Not found");
  });
  app.post("/api/ai/outline", async (req, res) => {
    try {
      const { topic, category = "Technology & AI", targetKeywords = [] } = req.body || {};
      if (!topic || typeof topic !== "string") {
        return res.status(400).json({ error: "A valid topic is required" });
      }
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.json(generateServerFallbackOutline(topic, category, targetKeywords));
      }
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `You are the Lead Editorial Director and SEO Architect for EIRVAN, an elite publication analyzing deep technology, quantitative finance, neuro-productivity, and biotechnology.
Generate a comprehensive, publication-ready article outline and draft structure in JSON format for the topic: "${topic}".
Category: "${category}".
Target keywords requested: ${JSON.stringify(targetKeywords)}.

Return ONLY valid JSON matching this schema:
{
  "title": "string (compelling, authoritative headline under 65 chars)",
  "slug": "string (kebab-case URL slug)",
  "metaTitle": "string (optimal 35-65 chars for Google SERP)",
  "metaDescription": "string (optimal 120-160 chars with strong search intent hook)",
  "category": "string",
  "targetKeywords": ["string", "string", "string"],
  "readTimeMinutes": 7,
  "summary": "string (2-3 sentences executive summary with analytical tone)",
  "headings": [
    { "id": "kebab-case-id-1", "text": "H2 heading text", "level": 2 },
    { "id": "kebab-case-id-2", "text": "H2 heading text", "level": 2 },
    { "id": "kebab-case-id-3", "text": "H3 sub-heading text", "level": 3 },
    { "id": "kebab-case-id-4", "text": "H2 heading text", "level": 2 }
  ],
  "faqs": [
    { "question": "Clear conversational search question?", "answer": "Empirical, authoritative answer for the visible editorial FAQ accordion." },
    { "question": "Second key analytical question?", "answer": "Detailed answer with practical enterprise takeaway." }
  ],
  "contentHtml": "string (Complete, high-authority article draft HTML with first-letter drop cap paragraph, <h2> section markers matching headings, <strong> emphasized takeaways, a <blockquote>, and analytical depth totaling 600+ words)"
}`;
      const timeoutPromise = new Promise(
        (_, reject) => setTimeout(() => reject(new Error("AI generation timed out")), 5e3)
      );
      const aiResponse = await Promise.race([
        ai.models.generateContent({
          model: "gemini-3.8-flash",
          contents: prompt,
          config: {
            responseMimeType: "application/json"
          }
        }),
        timeoutPromise
      ]);
      const responseText = aiResponse.text?.trim() || "";
      try {
        const parsed = JSON.parse(responseText);
        return res.json(parsed);
      } catch (parseErr) {
        console.warn("Gemini response JSON parsing fallback", parseErr);
        return res.json(generateServerFallbackOutline(topic, category, targetKeywords));
      }
    } catch (err) {
      console.warn("Gemini outline generation error, using fallback:", err?.message);
      return res.json(generateServerFallbackOutline(req.body?.topic || "Next-Gen Systems", req.body?.category || "Technology & AI", req.body?.targetKeywords || []));
    }
  });
  app.post("/api/ai/translate", async (req, res) => {
    try {
      const { text, targetLang = "es" } = req.body || {};
      if (!text || typeof text !== "string") {
        return res.status(400).json({ error: "Text to translate is required" });
      }
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.json({ translatedText: text, targetLang });
      }
      const ai = new GoogleGenAI({ apiKey });
      const prompt = `Translate the following editorial text into ${targetLang}. Maintain journalistic rigor, technical accuracy, and preserve any HTML markup intact:

${text}`;
      const timeoutPromise = new Promise(
        (_, reject) => setTimeout(() => reject(new Error("AI translation timed out")), 4e3)
      );
      const aiResponse = await Promise.race([
        ai.models.generateContent({
          model: "gemini-3.8-flash",
          contents: prompt
        }),
        timeoutPromise
      ]);
      return res.json({
        translatedText: aiResponse.text?.trim() || text,
        targetLang
      });
    } catch (e) {
      return res.json({ translatedText: req.body?.text || "", targetLang: req.body?.targetLang || "es" });
    }
  });
  app.use(express.static(path2.resolve(__dirname, "public"), {
    dotfiles: "allow",
    maxAge: 3600 * 1e3,
    setHeaders: (res) => {
      res.setHeader("Cache-Control", "public, max-age=3600");
    }
  }));
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false
      },
      appType: "custom"
    });
    app.use(vite.middlewares);
    app.use("*", async (req, res, next) => {
      const url = req.originalUrl;
      try {
        let template = fs2.readFileSync(path2.resolve(__dirname, "index.html"), "utf-8");
        template = await vite.transformIndexHtml(url, template);
        const hmrSuppressScript = `<script>
(function() {
  var origConsoleError = console.error;
  console.error = function() {
    var firstArg = arguments[0];
    if (typeof firstArg === 'string' && (firstArg.indexOf('[vite]') !== -1 || firstArg.indexOf('WebSocket') !== -1 || firstArg.indexOf('websocket') !== -1)) {
      return;
    }
    return origConsoleError.apply(console, arguments);
  };

  var NativeWS = window.WebSocket;
  if (NativeWS) {
    function DummyWS() {
      this.readyState = 3;
      this.bufferedAmount = 0;
      this.extensions = '';
      this.protocol = '';
      this.binaryType = 'blob';
    }
    DummyWS.prototype.addEventListener = function() {};
    DummyWS.prototype.removeEventListener = function() {};
    DummyWS.prototype.dispatchEvent = function() { return true; };
    DummyWS.prototype.send = function() {};
    DummyWS.prototype.close = function() {};

    var WrappedWS = function(url, protocols) {
      var protoStr = Array.isArray(protocols) ? protocols.join(',') : String(protocols || '');
      var urlStr = String(url || '');
      if (protoStr.indexOf('vite-hmr') !== -1 || urlStr.indexOf('vite-hmr') !== -1) {
        return new DummyWS();
      }
      var ws = protocols ? new NativeWS(url, protocols) : new NativeWS(url);
      ws.addEventListener('error', function(e) { if (e.preventDefault) e.preventDefault(); });
      return ws;
    };
    WrappedWS.prototype = NativeWS.prototype;
    WrappedWS.CONNECTING = NativeWS.CONNECTING;
    WrappedWS.OPEN = NativeWS.OPEN;
    WrappedWS.CLOSING = NativeWS.CLOSING;
    WrappedWS.CLOSED = NativeWS.CLOSED;
    Object.assign(WrappedWS, NativeWS);
    window.WebSocket = WrappedWS;
  }

  function shouldIgnore(msg, stack, file) {
    var str = String(msg || '') + ' ' + String(stack || '') + ' ' + String(file || '');
    return /websocket|WebSocket|@vite/client|vite-hmr/i.test(str);
  }
  window.addEventListener('unhandledrejection', function(e) {
    var reason = e && (e.reason || e);
    var msg = reason && (reason.message || reason.stack || String(reason));
    if (shouldIgnore(msg, reason && reason.stack)) {
      e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      if (e.stopPropagation) e.stopPropagation();
    }
  }, true);
  window.addEventListener('error', function(e) {
    var msg = e && (e.message || (e.error && e.error.message) || '');
    var file = e && (e.filename || '');
    var stack = e && e.error && e.error.stack || '';
    if (shouldIgnore(msg, stack, file)) {
      e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      if (e.stopPropagation) e.stopPropagation();
    }
  }, true);
})();
</script>`;
        template = template.replace("<head>", "<head>\n" + hmrSuppressScript);
        res.status(200).set({ "Content-Type": "text/html" }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e);
        next(e);
      }
    });
  } else {
    app.use(express.static(path2.resolve(__dirname, "dist"), {
      dotfiles: "allow",
      maxAge: 3600 * 1e3,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("registerSW.js") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.webmanifest")) {
          res.setHeader("Cache-Control", "public, max-age=0, no-cache, no-store, must-revalidate");
        } else if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "public, max-age=3600, must-revalidate");
        } else {
          res.setHeader("Cache-Control", "public, max-age=3600");
        }
      }
    }));
    app.get("*", (req, res) => {
      res.sendFile(path2.resolve(__dirname, "dist", "index.html"), {
        headers: {
          "Cache-Control": "public, max-age=3600, must-revalidate"
        }
      });
    });
  }
  const port = process.env.PORT || 3e3;
  app.listen(Number(port), "0.0.0.0", () => {
    console.log(`Server running at http://0.0.0.0:${port}`);
  });
}
createServer();
