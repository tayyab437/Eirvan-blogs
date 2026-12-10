import type { ToolPlacementPosition } from '../types/blog';
import type {
  AffiliateClickSource,
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct,
  AffiliateProductSpec,
  AffiliateProductWithOffers,
  AffiliateResolvedOffer,
  AffiliateTemplateId,
  ArticleAffiliateSection
} from '../types/affiliate';
import {
  DEFAULT_AFFILIATE_DISCLOSURE,
  DEFAULT_AFFILIATE_PLATFORMS,
  DEFAULT_AFFILIATE_SETTINGS,
  VALID_AFFILIATE_TEMPLATES
} from '../data/affiliateDefaults';
import { VALID_TOOL_POSITIONS } from './interactiveTools';

export const MAX_AFFILIATE_SECTIONS_PER_ARTICLE = 2;
export const MAX_PRODUCTS_PER_AFFILIATE_SECTION = 12;

export function sanitizeAffiliateId(raw: unknown, prefix = 'aff'): string {
  if (typeof raw === 'string') {
    const cleaned = raw
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 128);
    if (cleaned.length >= 2) return cleaned;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`.slice(0, 128);
}

export function sanitizeAffiliateSlug(raw: unknown, fallbackTitle?: string): string {
  const source = typeof raw === 'string' && raw.trim() ? raw : fallbackTitle || '';
  const cleaned = source
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned || `affiliate-item-${Date.now().toString(36)}`;
}

export function sanitizeHexColor(raw: unknown, fallback = '#1c1917'): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) return trimmed.toLowerCase();
  }
  return fallback;
}

export function normalizeCurrencyCode(raw: unknown, fallback = 'USD'): string {
  if (typeof raw === 'string') {
    const code = raw.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
    if (code.length === 3) return code;
  }
  return fallback;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  // IPv4 literal check
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(n => Number(n));
    if (octets.some(o => o < 0 || o > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  // IPv6 loopback / private
  if (host === '::1' || host === '::' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }
  if (!host.includes('.')) return true;
  return false;
}

export function validateAffiliateUrl(rawUrl: unknown): {
  valid: boolean;
  normalizedUrl: string;
  hostname: string;
  reason?: string;
} {
  if (typeof rawUrl !== 'string') {
    return { valid: false, normalizedUrl: '', hostname: '', reason: 'Affiliate URL must be a string.' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', hostname: '', reason: 'Affiliate URL is required.' };
  }
  if (trimmed.length > 2000) {
    return { valid: false, normalizedUrl: '', hostname: '', reason: 'Affiliate URL exceeds 2,000 characters.' };
  }
  if (/[\r\n\t\x00-\x1f]/.test(trimmed)) {
    return { valid: false, normalizedUrl: '', hostname: '', reason: 'Affiliate URL contains invalid control characters.' };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return { valid: false, normalizedUrl: '', hostname: '', reason: 'Affiliate URL must begin with https:// or http://.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, normalizedUrl: '', hostname: '', reason: 'Only http:// and https:// affiliate URLs are allowed.' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, normalizedUrl: '', hostname: '', reason: 'Affiliate URL must not contain embedded credentials.' };
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return { valid: false, normalizedUrl: '', hostname: '', reason: 'Local or private network URLs cannot be used as affiliate destinations.' };
    }
    return {
      valid: true,
      normalizedUrl: parsed.toString(),
      hostname: parsed.hostname.toLowerCase()
    };
  } catch {
    return { valid: false, normalizedUrl: '', hostname: '', reason: 'Affiliate URL is malformed.' };
  }
}

export function sanitizeImageOrLogoUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim().slice(0, 1200);
  if (!trimmed || /[\r\n\x00-\x1f]/.test(trimmed)) return '';
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return '';
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function detectPlatformFromUrl(
  url: string,
  platforms: AffiliatePlatform[] = DEFAULT_AFFILIATE_PLATFORMS
): AffiliatePlatform | null {
  const check = validateAffiliateUrl(url);
  if (!check.valid || !check.hostname) return null;
  const host = check.hostname.replace(/^www\./, '');

  const ordered = [...platforms]
    .filter(p => p && Array.isArray(p.domainPatterns) && p.domainPatterns.length > 0)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  for (const platform of ordered) {
    for (const patternRaw of platform.domainPatterns) {
      const pattern = String(patternRaw || '').trim().toLowerCase().replace(/^www\./, '');
      if (!pattern) continue;
      if (host === pattern || host.endsWith(`.${pattern}`) || host.includes(pattern)) {
        return platform;
      }
    }
  }
  return null;
}

export function normalizeTemplateId(
  raw: unknown,
  fallback: AffiliateTemplateId = 'comparison-offers'
): AffiliateTemplateId {
  if (typeof raw === 'string' && VALID_AFFILIATE_TEMPLATES.includes(raw as AffiliateTemplateId)) {
    return raw as AffiliateTemplateId;
  }
  return fallback;
}

/**
 * Priority Order:
 * 1. Article-specific section template override
 * 2. Product preferred template
 * 3. Global default blog/store template
 */
export function resolveAffiliateTemplateId(options: {
  sectionOverride?: AffiliateTemplateId | null;
  productPreferred?: AffiliateTemplateId | null;
  globalDefault: AffiliateTemplateId;
}): AffiliateTemplateId {
  if (options.sectionOverride && VALID_AFFILIATE_TEMPLATES.includes(options.sectionOverride)) {
    return options.sectionOverride;
  }
  if (options.productPreferred && VALID_AFFILIATE_TEMPLATES.includes(options.productPreferred)) {
    return options.productPreferred;
  }
  return normalizeTemplateId(options.globalDefault, 'comparison-offers');
}

export function formatAffiliatePrice(
  amount: unknown,
  currency = 'USD'
): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }
  const code = normalizeCurrencyCode(currency, 'USD');
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

export function getEffectiveOfferOriginalPrice(
  currentPrice: unknown,
  originalPrice: unknown
): number | undefined {
  if (typeof originalPrice !== 'number' || !Number.isFinite(originalPrice) || originalPrice <= 0) {
    return undefined;
  }
  if (typeof currentPrice === 'number' && Number.isFinite(currentPrice) && currentPrice > 0) {
    return originalPrice > currentPrice ? originalPrice : undefined;
  }
  return originalPrice;
}

export function formatOfferCtaLabel(options: {
  platformName?: string;
  customButtonLabel?: string;
  platformDefaultButtonLabel?: string;
  globalDefaultButtonText?: string;
  showMarketplaceNames?: boolean;
}): string {
  const custom = (options.customButtonLabel || '').trim();
  const base =
    custom ||
    (options.platformDefaultButtonLabel || '').trim() ||
    (options.globalDefaultButtonText || '').trim() ||
    'Buy Now';
  const platformName = (options.platformName || '').trim();
  if (!platformName || options.showMarketplaceNames === false) {
    return base;
  }
  const lowerBase = base.toLowerCase();
  const lowerPlat = platformName.toLowerCase();
  if (lowerBase.includes(lowerPlat)) {
    return base;
  }
  return `${platformName} – ${base}`;
}

export function normalizeAffiliatePlatform(
  raw: unknown,
  fallbackOrder = 99
): AffiliatePlatform | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
  if (!name) return null;
  const nowIso = new Date().toISOString();
  const slug = sanitizeAffiliateSlug(obj.slug, name).slice(0, 64);
  const id = sanitizeAffiliateId(obj.id || slug, 'platform');
  const domainPatterns = Array.isArray(obj.domainPatterns)
    ? Array.from(
        new Set(
          obj.domainPatterns
            .map(d => String(d || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0])
            .filter(d => d.length >= 3 && d.length <= 120)
        )
      ).slice(0, 30)
    : [];

  return {
    id,
    name,
    slug,
    domainPatterns,
    defaultButtonLabel:
      typeof obj.defaultButtonLabel === 'string' && obj.defaultButtonLabel.trim()
        ? obj.defaultButtonLabel.trim().slice(0, 60)
        : 'Buy Now',
    accentColor: sanitizeHexColor(obj.accentColor, '#1c1917'),
    ...(sanitizeImageOrLogoUrl(obj.iconUrl) ? { iconUrl: sanitizeImageOrLogoUrl(obj.iconUrl) } : {}),
    isActive: typeof obj.isActive === 'boolean' ? obj.isActive : true,
    displayOrder:
      typeof obj.displayOrder === 'number' && Number.isFinite(obj.displayOrder)
        ? Math.max(0, Math.min(9999, Math.floor(obj.displayOrder)))
        : fallbackOrder,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt.trim() ? obj.createdAt.slice(0, 64) : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : nowIso
  };
}

export function normalizeAffiliateProduct(raw: unknown): AffiliateProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 220) : '';
  if (!title) return null;
  const nowIso = new Date().toISOString();
  const id = sanitizeAffiliateId(obj.id, 'affprod');
  const slug = sanitizeAffiliateSlug(obj.slug, title);

  const rawPrice =
    typeof obj.displayPrice === 'number' && Number.isFinite(obj.displayPrice) && obj.displayPrice > 0
      ? Math.round(obj.displayPrice * 100) / 100
      : undefined;
  const rawOrig =
    typeof obj.originalPrice === 'number' && Number.isFinite(obj.originalPrice) && obj.originalPrice > 0
      ? Math.round(obj.originalPrice * 100) / 100
      : undefined;
  const rawRating =
    typeof obj.rating === 'number' && Number.isFinite(obj.rating) && obj.rating >= 0.5 && obj.rating <= 5
      ? Math.round(obj.rating * 10) / 10
      : undefined;

  const specs: AffiliateProductSpec[] = Array.isArray(obj.specs)
    ? obj.specs
        .map(s => {
          if (!s || typeof s !== 'object') return null;
          const row = s as Record<string, unknown>;
          const label = typeof row.label === 'string' ? row.label.trim().slice(0, 120) : '';
          const value = typeof row.value === 'string' ? row.value.trim().slice(0, 300) : '';
          return label && value ? { label, value } : null;
        })
        .filter((s): s is AffiliateProductSpec => Boolean(s))
        .slice(0, 24)
    : [];

  const galleryImages = Array.isArray(obj.galleryImages)
    ? Array.from(
        new Set(obj.galleryImages.map(u => sanitizeImageOrLogoUrl(u)).filter(Boolean))
      ).slice(0, 12)
    : [];

  const keyFeatures = Array.isArray(obj.keyFeatures)
    ? obj.keyFeatures
        .map(f => String(f || '').trim().slice(0, 260))
        .filter(Boolean)
        .slice(0, 16)
    : [];

  const highlights = Array.isArray(obj.highlights)
    ? obj.highlights
        .map(h => String(h || '').trim().slice(0, 180))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const categories = Array.isArray(obj.categories)
    ? Array.from(new Set(obj.categories.map(c => String(c || '').trim().slice(0, 80)).filter(Boolean))).slice(0, 10)
    : [];

  const assignedArticleIds = Array.isArray(obj.assignedArticleIds)
    ? Array.from(new Set(obj.assignedArticleIds.map(a => String(a || '').trim().slice(0, 128)).filter(Boolean))).slice(0, 50)
    : [];

  const preferredTemplate =
    typeof obj.preferredTemplate === 'string' &&
    VALID_AFFILIATE_TEMPLATES.includes(obj.preferredTemplate as AffiliateTemplateId)
      ? (obj.preferredTemplate as AffiliateTemplateId)
      : undefined;

  return {
    id,
    title,
    slug,
    shortDescription: typeof obj.shortDescription === 'string' ? obj.shortDescription.trim().slice(0, 600) : '',
    fullDescription: typeof obj.fullDescription === 'string' ? obj.fullDescription.trim().slice(0, 8000) : '',
    mainImageUrl: sanitizeImageOrLogoUrl(obj.mainImageUrl),
    galleryImages,
    keyFeatures,
    specs,
    highlights,
    ...(rawPrice !== undefined ? { displayPrice: rawPrice } : {}),
    ...(rawOrig !== undefined ? { originalPrice: rawOrig } : {}),
    currency: normalizeCurrencyCode(obj.currency, 'USD'),
    ...(rawRating !== undefined ? { rating: rawRating } : {}),
    categories,
    featured: Boolean(obj.featured),
    status: obj.status === 'published' ? 'published' : 'draft',
    showInStore: Boolean(obj.showInStore),
    ...(preferredTemplate ? { preferredTemplate } : {}),
    assignedArticleIds,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt.trim() ? obj.createdAt.slice(0, 64) : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : nowIso
  };
}

export function normalizeAffiliateOffer(raw: unknown, fallbackOrder = 0): AffiliateOffer | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const productId = typeof obj.productId === 'string' ? obj.productId.trim().slice(0, 128) : '';
  const platformId = typeof obj.platformId === 'string' ? obj.platformId.trim().slice(0, 128) : '';
  const urlCheck = validateAffiliateUrl(obj.affiliateUrl);
  if (!productId || !platformId || !urlCheck.valid) return null;

  const nowIso = new Date().toISOString();
  const currentPrice =
    typeof obj.currentPrice === 'number' && Number.isFinite(obj.currentPrice) && obj.currentPrice > 0
      ? Math.round(obj.currentPrice * 100) / 100
      : undefined;
  const originalPrice =
    typeof obj.originalPrice === 'number' && Number.isFinite(obj.originalPrice) && obj.originalPrice > 0
      ? Math.round(obj.originalPrice * 100) / 100
      : undefined;

  return {
    id: sanitizeAffiliateId(obj.id, 'offer'),
    productId,
    platformId,
    ...(typeof obj.platformName === 'string' && obj.platformName.trim()
      ? { platformName: obj.platformName.trim().slice(0, 80) }
      : {}),
    affiliateUrl: urlCheck.normalizedUrl,
    ...(currentPrice !== undefined ? { currentPrice } : {}),
    ...(originalPrice !== undefined ? { originalPrice } : {}),
    currency: normalizeCurrencyCode(obj.currency, 'USD'),
    ...(typeof obj.availabilityText === 'string' && obj.availabilityText.trim()
      ? { availabilityText: obj.availabilityText.trim().slice(0, 120) }
      : {}),
    ...(typeof obj.offerNote === 'string' && obj.offerNote.trim()
      ? { offerNote: obj.offerNote.trim().slice(0, 200) }
      : {}),
    ...(typeof obj.customButtonLabel === 'string' && obj.customButtonLabel.trim()
      ? { customButtonLabel: obj.customButtonLabel.trim().slice(0, 60) }
      : {}),
    isActive: typeof obj.isActive === 'boolean' ? obj.isActive : true,
    displayOrder:
      typeof obj.displayOrder === 'number' && Number.isFinite(obj.displayOrder)
        ? Math.max(0, Math.min(9999, Math.floor(obj.displayOrder)))
        : fallbackOrder,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt.trim() ? obj.createdAt.slice(0, 64) : nowIso,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : nowIso
  };
}

export function normalizeAffiliateSettings(raw: unknown): AffiliateGlobalSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_AFFILIATE_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const perRow = obj.productsPerRow === 2 || obj.productsPerRow === 3 || obj.productsPerRow === 4
    ? obj.productsPerRow
    : DEFAULT_AFFILIATE_SETTINGS.productsPerRow;
  const spacingPreset =
    obj.spacingPreset === 'compact' || obj.spacingPreset === 'comfortable' || obj.spacingPreset === 'spacious'
      ? obj.spacingPreset
      : DEFAULT_AFFILIATE_SETTINGS.spacingPreset;
  const mobileDisplayMode =
    obj.mobileDisplayMode === 'stack' || obj.mobileDisplayMode === 'compact-cards'
      ? obj.mobileDisplayMode
      : DEFAULT_AFFILIATE_SETTINGS.mobileDisplayMode;

  return {
    id: 'global',
    defaultBlogTemplate: normalizeTemplateId(obj.defaultBlogTemplate, DEFAULT_AFFILIATE_SETTINGS.defaultBlogTemplate),
    defaultStoreTemplate: normalizeTemplateId(obj.defaultStoreTemplate, DEFAULT_AFFILIATE_SETTINGS.defaultStoreTemplate),
    productsPerRow: perRow,
    defaultButtonText:
      typeof obj.defaultButtonText === 'string' && obj.defaultButtonText.trim()
        ? obj.defaultButtonText.trim().slice(0, 60)
        : DEFAULT_AFFILIATE_SETTINGS.defaultButtonText,
    showPrices: typeof obj.showPrices === 'boolean' ? obj.showPrices : true,
    showOriginalPrices: typeof obj.showOriginalPrices === 'boolean' ? obj.showOriginalPrices : true,
    showMarketplaceNames: typeof obj.showMarketplaceNames === 'boolean' ? obj.showMarketplaceNames : true,
    showMarketplaceLogos: typeof obj.showMarketplaceLogos === 'boolean' ? obj.showMarketplaceLogos : true,
    defaultRecommendationLabel:
      typeof obj.defaultRecommendationLabel === 'string' && obj.defaultRecommendationLabel.trim()
        ? obj.defaultRecommendationLabel.trim().slice(0, 80)
        : DEFAULT_AFFILIATE_SETTINGS.defaultRecommendationLabel,
    affiliateDisclosureText:
      typeof obj.affiliateDisclosureText === 'string' && obj.affiliateDisclosureText.trim()
        ? obj.affiliateDisclosureText.trim().slice(0, 1000)
        : DEFAULT_AFFILIATE_DISCLOSURE,
    spacingPreset,
    mobileDisplayMode,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.slice(0, 64)
        : DEFAULT_AFFILIATE_SETTINGS.updatedAt
  };
}

export function normalizeArticleAffiliateSections(raw: unknown): ArticleAffiliateSection[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const normalized: ArticleAffiliateSection[] = [];
  const seenIds = new Set<string>();
  const nowIso = new Date().toISOString();

  for (let i = 0; i < Math.min(raw.length, MAX_AFFILIATE_SECTIONS_PER_ARTICLE); i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    let id = sanitizeAffiliateId(obj.id, `affsec-${i + 1}`);
    while (seenIds.has(id)) {
      id = `${id.slice(0, 118)}-${i + 1}`;
    }
    seenIds.add(id);

    const productIds = Array.isArray(obj.productIds)
      ? Array.from(
          new Set(obj.productIds.map(p => String(p || '').trim().slice(0, 128)).filter(Boolean))
        ).slice(0, MAX_PRODUCTS_PER_AFFILIATE_SECTION)
      : [];

    if (productIds.length === 0) continue;

    const rawPlacement = typeof obj.placement === 'string' ? obj.placement.trim() : 'after-intro';
    const placement: ToolPlacementPosition = VALID_TOOL_POSITIONS.includes(rawPlacement as ToolPlacementPosition)
      ? (rawPlacement as ToolPlacementPosition)
      : 'after-intro';

    const templateOverride =
      typeof obj.templateOverride === 'string' &&
      VALID_AFFILIATE_TEMPLATES.includes(obj.templateOverride as AffiliateTemplateId)
        ? (obj.templateOverride as AffiliateTemplateId)
        : undefined;

    const headingId =
      placement === 'after-heading' && typeof obj.headingId === 'string' && obj.headingId.trim()
        ? obj.headingId.trim().slice(0, 200)
        : undefined;

    normalized.push({
      id,
      ...(typeof obj.title === 'string' && obj.title.trim()
        ? { title: obj.title.trim().slice(0, 200) }
        : {}),
      ...(typeof obj.recommendationLabel === 'string' && obj.recommendationLabel.trim()
        ? { recommendationLabel: obj.recommendationLabel.trim().slice(0, 80) }
        : {}),
      productIds,
      ...(templateOverride ? { templateOverride } : {}),
      placement,
      ...(headingId ? { headingId } : {}),
      isEnabled: typeof obj.isEnabled === 'boolean' ? obj.isEnabled : true,
      createdAt: typeof obj.createdAt === 'string' && obj.createdAt.trim() ? obj.createdAt.slice(0, 64) : nowIso,
      updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt.trim() ? obj.updatedAt.slice(0, 64) : nowIso
    });
  }

  return normalized;
}

export function resolveAffiliateOffersForProduct(options: {
  productId: string;
  offers: AffiliateOffer[];
  platforms: AffiliatePlatform[];
  settings: AffiliateGlobalSettings;
  includeInactive?: boolean;
}): AffiliateResolvedOffer[] {
  const platformMap = new Map<string, AffiliatePlatform>();
  options.platforms.forEach(p => platformMap.set(p.id, p));

  return options.offers
    .filter(o => o.productId === options.productId && (options.includeInactive || o.isActive))
    .filter(o => validateAffiliateUrl(o.affiliateUrl).valid)
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map(offer => {
      const platform = platformMap.get(offer.platformId) || null;
      const displayPlatformName = offer.platformName || platform?.name || 'Merchant';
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
        accentColor: platform?.accentColor || '#1c1917',
        ...(options.settings.showMarketplaceLogos && platform?.iconUrl
          ? { platformLogoUrl: platform.iconUrl }
          : {})
      };
    });
}

export function filterPublicStoreAffiliateProducts(
  products: AffiliateProduct[],
  offers: AffiliateOffer[],
  platforms: AffiliatePlatform[],
  settings: AffiliateGlobalSettings
): AffiliateProductWithOffers[] {
  return products
    .filter(p => p.status === 'published' && p.showInStore)
    .map(product => ({
      product,
      offers: resolveAffiliateOffersForProduct({
        productId: product.id,
        offers,
        platforms,
        settings
      })
    }))
    .filter(bundle => bundle.offers.length > 0);
}

export function buildAffiliateOutboundHref(params: {
  productId: string;
  offerId: string;
  affiliateUrl: string;
  articleId?: string;
  placement?: string;
  template?: AffiliateTemplateId | 'store-detail';
  source: AffiliateClickSource;
}): string {
  const check = validateAffiliateUrl(params.affiliateUrl);
  if (!check.valid) return '#';
  const query = new URLSearchParams({
    productId: params.productId,
    offerId: params.offerId,
    source: params.source,
    mode: 'go'
  });
  if (params.articleId) query.set('articleId', params.articleId);
  if (params.placement) query.set('placement', params.placement);
  if (params.template) query.set('template', params.template);

  // In Vite local dev we use /api/affiliate-go; on IONOS static/PHP hosting we use /api/affiliate-click.php
  if (typeof window !== 'undefined' && import.meta.env.DEV) {
    return `/api/affiliate-go?${query.toString()}`;
  }
  return `/api/affiliate-click.php?${query.toString()}`;
}

export function buildAffiliateProductPath(slug: string): string {
  const clean = sanitizeAffiliateSlug(slug);
  return `/store/affiliate/${clean}`;
}
