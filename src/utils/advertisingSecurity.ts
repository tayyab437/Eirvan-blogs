import type { Article } from '../types/blog';
import type {
  AdDeviceCategory,
  AdNetworkConfig,
  AdNetworkProvider,
  AdNetworkStatus,
  AdPlacementConfig,
  AdPlacementFormat,
  AdPlacementResponsiveSize,
  AdPlacementType,
  AdvertisingEvent,
  AdvertisingEventType,
  AdvertisingGlobalSettings,
  AdConsentPreferences,
  ArticleAdvertisingConfig
} from '../types/advertising';
import {
  DEFAULT_ADVERTISING_SETTINGS,
  OFFICIAL_ADSENSE_SCRIPT_URL
} from '../data/advertisingDefaults';
import { isPublicPublishedArticle } from './seo';

const SAFE_ID_RX = /^[a-zA-Z0-9_-]{1,128}$/;
const ADSENSE_PUB_ID_RX = /^ca-pub-\d{10,20}$/;
const ADSENSE_SLOT_ID_RX = /^\d{5,20}$/;
const CUSTOM_UNIT_CODE_RX = /^[a-zA-Z0-9_.:/-]{3,80}$/;

export const ALLOWED_AD_SCRIPT_HOSTS = new Set<string>([
  'pagead2.googlesyndication.com',
  'securepubads.g.doubleclick.net',
  'www.googletagservices.com',
  'contextual.media.net',
  'cdn.carbonads.com',
  'srv.carbonads.net',
  'scripts.mediavine.com',
  'ads.adthrive.com',
  'a.pub.network',
  'go.ezodn.com',
  'www.ezojs.com',
  'ads.pubmatic.com',
  'static.criteo.net'
]);

export const VALID_AD_PROVIDERS = new Set<AdNetworkProvider>([
  'adsense',
  'custom',
  'compatible'
]);

export const VALID_AD_NETWORK_STATUSES = new Set<AdNetworkStatus>([
  'draft',
  'configured',
  'active',
  'paused'
]);

export const VALID_AD_PLACEMENT_TYPES = new Set<AdPlacementType>([
  'header',
  'homepage',
  'article-top',
  'article-after-intro',
  'article-in-content',
  'article-after-heading',
  'article-before-conclusion',
  'article-after-content',
  'sidebar',
  'category-archive',
  'search-page',
  'store',
  'footer'
]);

export const VALID_AD_FORMATS = new Set<AdPlacementFormat>([
  'auto',
  'fluid',
  'rectangle',
  'vertical',
  'horizontal'
]);

export const VALID_RESPONSIVE_SIZES = new Set<AdPlacementResponsiveSize>([
  'auto',
  'responsive-banner',
  'leaderboard',
  'rectangle',
  'vertical'
]);

export const VALID_ADVERTISING_EVENT_TYPES = new Set<AdvertisingEventType>([
  'render_attempt',
  'unit_initialized',
  'eligible_pageview'
]);

export const VALID_DEVICE_CATEGORIES = new Set<AdDeviceCategory>([
  'desktop',
  'tablet',
  'mobile'
]);

/**
 * Strictly forbidden route types where Display Ads & ad scripts must NEVER execute.
 */
export const BLOCKED_AD_ROUTE_TYPES = new Set<string>([
  'admin',
  'checkout-cart',
  'checkout-details',
  'checkout-payment',
  'checkout-confirmation',
  'product', // Digital product detail / download routes (/store/:slug)
  'not-found',
  'bookmarks',
  'account'
]);

export const ALLOWED_AD_ROUTE_TYPES = new Set<string>([
  'home',
  'article',
  'category',
  'search',
  'products', // /store catalog listing only
  'tools',
  'about',
  'advertise',
  'editorial-policy',
  'corrections-policy',
  'contact',
  'terms',
  'privacy',
  'author',
  'affiliate-product'
]);

export const FORBIDDEN_TELEMETRY_KEYS = [
  'email',
  'name',
  'uid',
  'ip',
  'userAgent',
  'useragent',
  'cookie',
  'cookies',
  'sessionToken',
  'phone'
];

export function sanitizeAdvertisingId(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return SAFE_ID_RX.test(s) ? s : '';
}

export function isValidAdSensePublisherId(raw: unknown): boolean {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return ADSENSE_PUB_ID_RX.test(s);
}

export function isValidAdSenseSlotId(raw: unknown): boolean {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return ADSENSE_SLOT_ID_RX.test(s);
}

export function isValidCustomPublisherOrUnitCode(raw: unknown): boolean {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return false;
  if (/<|>|javascript:|data:|on\w+=/i.test(s)) return false;
  return CUSTOM_UNIT_CODE_RX.test(s);
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return true;
  if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function isAllowedAdScriptUrl(
  rawUrl: string,
  provider: AdNetworkProvider
): { valid: boolean; normalizedUrl: string; reason?: string } {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', reason: 'Ad script URL is required.' };
  }
  if (trimmed.length > 500 || /[\r\n\t\0<>'"`]/.test(trimmed)) {
    return { valid: false, normalizedUrl: '', reason: 'Ad script URL contains invalid characters.' };
  }
  if (/^(javascript|data|vbscript|file|blob):/i.test(trimmed)) {
    return { valid: false, normalizedUrl: '', reason: 'Dangerous script URL scheme rejected.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, normalizedUrl: '', reason: 'Invalid ad script URL format.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, normalizedUrl: '', reason: 'Only HTTPS ad network scripts are permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, normalizedUrl: '', reason: 'Embedded URL credentials are forbidden.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrLoopbackHost(host)) {
    return { valid: false, normalizedUrl: '', reason: 'Loopback or private IP ad script hosts are forbidden.' };
  }

  if (provider === 'adsense') {
    if (
      host !== 'pagead2.googlesyndication.com' ||
      parsed.pathname !== '/pagead/js/adsbygoogle.js'
    ) {
      return {
        valid: false,
        normalizedUrl: '',
        reason: `AdSense scripts must match ${OFFICIAL_ADSENSE_SCRIPT_URL}.`
      };
    }
    return { valid: true, normalizedUrl: OFFICIAL_ADSENSE_SCRIPT_URL };
  }

  if (!ALLOWED_AD_SCRIPT_HOSTS.has(host)) {
    return {
      valid: false,
      normalizedUrl: '',
      reason: `Host "${host}" is not on the verified display ad network script allowlist.`
    };
  }

  if (!parsed.pathname || parsed.pathname === '/' || !/\.js$/i.test(parsed.pathname)) {
    return {
      valid: false,
      normalizedUrl: '',
      reason: 'Compatible ad network script URLs must reference a valid .js resource.'
    };
  }

  return {
    valid: true,
    normalizedUrl: `https://${host}${parsed.pathname}${parsed.search}`
  };
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\0\r]/g, '').trim().slice(0, maxLen);
}

function cleanStringList(raw: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim().slice(0, maxLen);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeAdNetwork(raw: any): AdNetworkConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeAdvertisingId(raw.id);
  const name = cleanText(raw.name, 100);
  const provider: AdNetworkProvider = VALID_AD_PROVIDERS.has(raw.provider)
    ? raw.provider
    : 'adsense';
  const status: AdNetworkStatus = VALID_AD_NETWORK_STATUSES.has(raw.status)
    ? raw.status
    : 'draft';

  if (!id || !name) return null;

  const publisherId = cleanText(raw.publisherId, 80);
  const candidateScript =
    provider === 'adsense'
      ? cleanText(raw.scriptUrl, 500) || OFFICIAL_ADSENSE_SCRIPT_URL
      : cleanText(raw.scriptUrl, 500);

  const scriptCheck = isAllowedAdScriptUrl(candidateScript, provider);
  // Active or configured networks MUST have valid script URL and valid publisher ID
  if (status === 'active' || status === 'configured') {
    if (!scriptCheck.valid) return null;
    if (provider === 'adsense' && !isValidAdSensePublisherId(publisherId)) return null;
    if (provider !== 'adsense' && !isValidCustomPublisherOrUnitCode(publisherId)) return null;
  } else {
    // Even draft/paused networks reject unsafe scripts if provided
    if (candidateScript && !scriptCheck.valid) return null;
  }

  return {
    id,
    name,
    provider,
    status,
    publisherId,
    scriptUrl: scriptCheck.valid ? scriptCheck.normalizedUrl : OFFICIAL_ADSENSE_SCRIPT_URL,
    autoAdsEnabled: Boolean(raw.autoAdsEnabled),
    supportsNonPersonalizedAds:
      typeof raw.supportsNonPersonalizedAds === 'boolean'
        ? raw.supportsNonPersonalizedAds
        : true,
    ...(cleanText(raw.description, 400) ? { description: cleanText(raw.description, 400) } : {}),
    createdAt: cleanText(raw.createdAt, 64) || new Date().toISOString(),
    updatedAt: cleanText(raw.updatedAt, 64) || new Date().toISOString()
  };
}

export function normalizeAdPlacement(raw: any): AdPlacementConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeAdvertisingId(raw.id);
  const name = cleanText(raw.name, 120);
  const placementType: AdPlacementType | null = VALID_AD_PLACEMENT_TYPES.has(raw.placementType)
    ? raw.placementType
    : null;
  const networkId = sanitizeAdvertisingId(raw.networkId);
  if (!id || !name || !placementType || !networkId) return null;

  const adUnitCode = cleanText(raw.adUnitCode, 100);
  const enabled = Boolean(raw.enabled);
  if (enabled && !isValidCustomPublisherOrUnitCode(adUnitCode)) {
    return null;
  }

  const adFormat: AdPlacementFormat = VALID_AD_FORMATS.has(raw.adFormat)
    ? raw.adFormat
    : 'auto';
  const responsiveSize: AdPlacementResponsiveSize = VALID_RESPONSIVE_SIZES.has(raw.responsiveSize)
    ? raw.responsiveSize
    : 'auto';

  const rawMinHeight = Number(raw.minHeightPx);
  const minHeightPx =
    Number.isFinite(rawMinHeight) && rawMinHeight >= 50 && rawMinHeight <= 600
      ? Math.round(rawMinHeight)
      : 100;

  const rawMaxPerPage = Number(raw.maxPerPage);
  const maxPerPage =
    Number.isFinite(rawMaxPerPage) && rawMaxPerPage >= 1 && rawMaxPerPage <= 5
      ? Math.round(rawMaxPerPage)
      : 1;

  const rawDisplayOrder = Number(raw.displayOrder);
  const displayOrder =
    Number.isFinite(rawDisplayOrder) && rawDisplayOrder >= 0 && rawDisplayOrder <= 9999
      ? Math.round(rawDisplayOrder)
      : 10;

  const dv = raw.deviceVisibility && typeof raw.deviceVisibility === 'object' ? raw.deviceVisibility : {};
  const allowedCategories = cleanStringList(raw.allowedCategories, 20, 80);
  const excludedArticleIds = cleanStringList(raw.excludedArticleIds, 25, 128).filter(x =>
    SAFE_ID_RX.test(x)
  );
  const excludedPageTypes = cleanStringList(raw.excludedPageTypes, 20, 64);
  const headingId = cleanText(raw.headingId, 120);
  const customContainerLabel = cleanText(raw.customContainerLabel, 80);

  return {
    id,
    name,
    placementType,
    networkId,
    adUnitCode,
    adFormat,
    responsiveSize,
    minHeightPx,
    deviceVisibility: {
      desktop: typeof dv.desktop === 'boolean' ? dv.desktop : true,
      tablet: typeof dv.tablet === 'boolean' ? dv.tablet : true,
      mobile: typeof dv.mobile === 'boolean' ? dv.mobile : true
    },
    enabled,
    displayOrder,
    ...(allowedCategories.length > 0 ? { allowedCategories } : {}),
    ...(excludedArticleIds.length > 0 ? { excludedArticleIds } : {}),
    ...(excludedPageTypes.length > 0 ? { excludedPageTypes } : {}),
    maxPerPage,
    ...(headingId ? { headingId } : {}),
    ...(customContainerLabel ? { customContainerLabel } : {}),
    createdAt: cleanText(raw.createdAt, 64) || new Date().toISOString(),
    updatedAt: cleanText(raw.updatedAt, 64) || new Date().toISOString()
  };
}

export function normalizeAdvertisingSettings(raw: any): AdvertisingGlobalSettings {
  const d = raw && typeof raw === 'object' ? raw : {};
  const pubRaw = cleanText(d.publisherId, 80);
  const maxAdsRaw = Number(d.maxAdsPerArticle);
  const minWordsRaw = Number(d.minArticleWordCount);

  return {
    id: 'global',
    enabled: typeof d.enabled === 'boolean' ? d.enabled : DEFAULT_ADVERTISING_SETTINGS.enabled,
    activeNetworkId:
      sanitizeAdvertisingId(d.activeNetworkId) || DEFAULT_ADVERTISING_SETTINGS.activeNetworkId,
    ...(pubRaw ? { publisherId: pubRaw } : {}),
    defaultDesktopEnabled:
      typeof d.defaultDesktopEnabled === 'boolean'
        ? d.defaultDesktopEnabled
        : DEFAULT_ADVERTISING_SETTINGS.defaultDesktopEnabled,
    defaultTabletEnabled:
      typeof d.defaultTabletEnabled === 'boolean'
        ? d.defaultTabletEnabled
        : DEFAULT_ADVERTISING_SETTINGS.defaultTabletEnabled,
    defaultMobileEnabled:
      typeof d.defaultMobileEnabled === 'boolean'
        ? d.defaultMobileEnabled
        : DEFAULT_ADVERTISING_SETTINGS.defaultMobileEnabled,
    maxAdsPerArticle:
      Number.isFinite(maxAdsRaw) && maxAdsRaw >= 0 && maxAdsRaw <= 8
        ? Math.round(maxAdsRaw)
        : DEFAULT_ADVERTISING_SETTINGS.maxAdsPerArticle,
    minArticleWordCount:
      Number.isFinite(minWordsRaw) && minWordsRaw >= 0 && minWordsRaw <= 5000
        ? Math.round(minWordsRaw)
        : DEFAULT_ADVERTISING_SETTINGS.minArticleWordCount,
    enableHomepageAds:
      typeof d.enableHomepageAds === 'boolean'
        ? d.enableHomepageAds
        : DEFAULT_ADVERTISING_SETTINGS.enableHomepageAds,
    enableArticleAds:
      typeof d.enableArticleAds === 'boolean'
        ? d.enableArticleAds
        : DEFAULT_ADVERTISING_SETTINGS.enableArticleAds,
    enableCategoryAds:
      typeof d.enableCategoryAds === 'boolean'
        ? d.enableCategoryAds
        : DEFAULT_ADVERTISING_SETTINGS.enableCategoryAds,
    enableSearchAds:
      typeof d.enableSearchAds === 'boolean'
        ? d.enableSearchAds
        : DEFAULT_ADVERTISING_SETTINGS.enableSearchAds,
    enableStoreAds:
      typeof d.enableStoreAds === 'boolean'
        ? d.enableStoreAds
        : DEFAULT_ADVERTISING_SETTINGS.enableStoreAds,
    enableSidebarAds:
      typeof d.enableSidebarAds === 'boolean'
        ? d.enableSidebarAds
        : DEFAULT_ADVERTISING_SETTINGS.enableSidebarAds,
    enableFooterAds:
      typeof d.enableFooterAds === 'boolean'
        ? d.enableFooterAds
        : DEFAULT_ADVERTISING_SETTINGS.enableFooterAds,
    previewMode:
      typeof d.previewMode === 'boolean' ? d.previewMode : DEFAULT_ADVERTISING_SETTINGS.previewMode,
    requireConsent:
      typeof d.requireConsent === 'boolean'
        ? d.requireConsent
        : DEFAULT_ADVERTISING_SETTINGS.requireConsent,
    allowNonPersonalizedFallback:
      typeof d.allowNonPersonalizedFallback === 'boolean'
        ? d.allowNonPersonalizedFallback
        : DEFAULT_ADVERTISING_SETTINGS.allowNonPersonalizedFallback,
    consentBannerTitle:
      cleanText(d.consentBannerTitle, 120) || DEFAULT_ADVERTISING_SETTINGS.consentBannerTitle,
    consentBannerText:
      cleanText(d.consentBannerText, 400) || DEFAULT_ADVERTISING_SETTINGS.consentBannerText,
    disclosureText:
      cleanText(d.disclosureText, 40) || DEFAULT_ADVERTISING_SETTINGS.disclosureText,
    updatedAt: cleanText(d.updatedAt, 64) || new Date().toISOString()
  };
}

export function normalizeArticleAdvertising(raw: unknown): ArticleAdvertisingConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const excludeAll = Boolean(obj.excludeAll);
  const excludedPlacementIds = cleanStringList(obj.excludedPlacementIds, 10, 128).filter(id =>
    SAFE_ID_RX.test(id)
  );
  if (!excludeAll && excludedPlacementIds.length === 0) return undefined;
  return {
    ...(excludeAll ? { excludeAll: true } : {}),
    ...(excludedPlacementIds.length > 0 ? { excludedPlacementIds } : {})
  };
}

export function getDeviceCategoryFromWidth(widthPx: number): AdDeviceCategory {
  if (!Number.isFinite(widthPx) || widthPx <= 0) return 'desktop';
  if (widthPx < 768) return 'mobile';
  if (widthPx < 1024) return 'tablet';
  return 'desktop';
}

export function countPlainWordsFromHtml(html?: string | null): number {
  if (!html || typeof html !== 'string') return 0;
  const text = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .trim();
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

export function isRouteEligibleForDisplayAds(options: {
  routeType: string;
  pathname?: string;
  isLoginModalOpen?: boolean;
  hasFormOverlayOpen?: boolean;
  article?: Article | null;
  categoryArticlesCount?: number;
  nowMs?: number;
}): boolean {
  if (options.isLoginModalOpen || options.hasFormOverlayOpen) return false;
  const path = (options.pathname || '').toLowerCase();
  if (
    path.startsWith('/admin') ||
    path.startsWith('/checkout') ||
    path.startsWith('/bookmarks') ||
    path.startsWith('/account')
  ) {
    return false;
  }
  // Explicitly block `/store/:slug` digital product pages (while allowing `/store` and `/store/affiliate/:slug`)
  if (/^\/(?:store|product)\/[^/]+$/.test(path) && !path.startsWith('/store/affiliate/')) {
    return false;
  }

  if (BLOCKED_AD_ROUTE_TYPES.has(options.routeType)) return false;
  if (!ALLOWED_AD_ROUTE_TYPES.has(options.routeType)) return false;

  if (options.routeType === 'article') {
    if (!options.article) return false;
    if (!isPublicPublishedArticle(options.article, options.nowMs ?? Date.now())) return false;
    if (options.article.advertising?.excludeAll) return false;
  }

  if (options.routeType === 'category' && options.categoryArticlesCount === 0) {
    return false;
  }

  return true;
}

export function isAdNetworkConfiguredAndActive(
  network: AdNetworkConfig | null | undefined,
  settings: AdvertisingGlobalSettings
): boolean {
  if (!settings.enabled || !network) return false;
  if (network.status !== 'active') return false;
  if (settings.activeNetworkId && network.id !== settings.activeNetworkId) return false;
  const scriptOk = isAllowedAdScriptUrl(network.scriptUrl, network.provider).valid;
  if (!scriptOk) return false;
  if (network.provider === 'adsense') {
    return isValidAdSensePublisherId(network.publisherId || settings.publisherId);
  }
  return isValidCustomPublisherOrUnitCode(network.publisherId);
}

export function isConsentGateSatisfied(
  settings: AdvertisingGlobalSettings,
  consent: AdConsentPreferences
): boolean {
  if (!settings.requireConsent) return true;
  return consent.status === 'granted';
}

export function shouldLoadAdNetworkScript(options: {
  settings: AdvertisingGlobalSettings;
  network: AdNetworkConfig | null | undefined;
  consent: AdConsentPreferences;
  routeType: string;
  pathname?: string;
  isLoginModalOpen?: boolean;
  hasFormOverlayOpen?: boolean;
  article?: Article | null;
  categoryArticlesCount?: number;
  isCrawler?: boolean;
}): boolean {
  if (options.isCrawler) return false;
  if (options.settings.previewMode) return false;
  if (!isAdNetworkConfiguredAndActive(options.network, options.settings)) return false;
  if (!isConsentGateSatisfied(options.settings, options.consent)) return false;
  return isRouteEligibleForDisplayAds({
    routeType: options.routeType,
    pathname: options.pathname,
    isLoginModalOpen: options.isLoginModalOpen,
    hasFormOverlayOpen: options.hasFormOverlayOpen,
    article: options.article,
    categoryArticlesCount: options.categoryArticlesCount
  });
}

export function isSurfaceEnabledInSettings(
  placementType: AdPlacementType,
  settings: AdvertisingGlobalSettings
): boolean {
  if (placementType === 'homepage') return settings.enableHomepageAds;
  if (placementType === 'category-archive') return settings.enableCategoryAds;
  if (placementType === 'search-page') return settings.enableSearchAds;
  if (placementType === 'store') return settings.enableStoreAds;
  if (placementType === 'sidebar') return settings.enableSidebarAds;
  if (placementType === 'footer') return settings.enableFooterAds;
  if (placementType === 'header') return true;
  if (placementType.startsWith('article-')) return settings.enableArticleAds;
  return false;
}

export function isDeviceAllowedForPlacement(
  placement: AdPlacementConfig,
  deviceCategory: AdDeviceCategory,
  settings: AdvertisingGlobalSettings
): boolean {
  if (deviceCategory === 'desktop') {
    return settings.defaultDesktopEnabled && placement.deviceVisibility.desktop;
  }
  if (deviceCategory === 'tablet') {
    return settings.defaultTabletEnabled && placement.deviceVisibility.tablet;
  }
  return settings.defaultMobileEnabled && placement.deviceVisibility.mobile;
}

export function resolveEligiblePlacementsForSurface(options: {
  placements: AdPlacementConfig[];
  networks: AdNetworkConfig[];
  settings: AdvertisingGlobalSettings;
  consent: AdConsentPreferences;
  placementTypes: AdPlacementType[];
  routeType: string;
  pathname?: string;
  deviceCategory: AdDeviceCategory;
  category?: string;
  article?: Article | null;
  categoryArticlesCount?: number;
  isLoginModalOpen?: boolean;
  hasFormOverlayOpen?: boolean;
  alreadyRenderedIds?: Set<string>;
  nowMs?: number;
}): {
  mode: 'live' | 'preview' | 'blocked';
  placements: AdPlacementConfig[];
  network: AdNetworkConfig | null;
  nonPersonalized: boolean;
} {
  const { settings, consent } = options;
  const networkMap = new Map(options.networks.map(n => [n.id, n]));
  const activeNetwork = networkMap.get(settings.activeNetworkId) || null;

  const routeOk = isRouteEligibleForDisplayAds({
    routeType: options.routeType,
    pathname: options.pathname,
    isLoginModalOpen: options.isLoginModalOpen,
    hasFormOverlayOpen: options.hasFormOverlayOpen,
    article: options.article,
    categoryArticlesCount: options.categoryArticlesCount,
    nowMs: options.nowMs
  });

  if (!routeOk) {
    return { mode: 'blocked', placements: [], network: null, nonPersonalized: true };
  }

  // Word-count threshold for in-article placements (and sidebar on article pages)
  if (options.routeType === 'article' && options.article) {
    const words = countPlainWordsFromHtml(options.article.contentHtml);
    if (words < settings.minArticleWordCount) {
      return { mode: 'blocked', placements: [], network: null, nonPersonalized: true };
    }
  }

  const isPreview = settings.previewMode && !settings.enabled;
  const isLive =
    isAdNetworkConfiguredAndActive(activeNetwork, settings) &&
    isConsentGateSatisfied(settings, consent);

  // If previewMode is true while live delivery isn't active/enabled, show preview placeholders safely without loading external scripts
  const effectivePreview = settings.previewMode && !isLive;

  if (!isLive && !effectivePreview && !isPreview) {
    return { mode: 'blocked', placements: [], network: null, nonPersonalized: true };
  }

  const wantedTypes = new Set<AdPlacementType>(options.placementTypes);
  const articleExcludedIds = new Set<string>(options.article?.advertising?.excludedPlacementIds || []);
  const categoryLower = (options.category || options.article?.category || '').trim().toLowerCase();

  const candidates = options.placements
    .filter(p => {
      if (!wantedTypes.has(p.placementType)) return false;
      if (!effectivePreview && !p.enabled) return false;
      if (!effectivePreview && !isSurfaceEnabledInSettings(p.placementType, settings)) return false;
      if (!isDeviceAllowedForPlacement(p, options.deviceCategory, settings)) return false;
      if (!effectivePreview && p.networkId !== activeNetwork?.id) return false;

      if (options.alreadyRenderedIds?.has(p.id)) return false;

      if (
        Array.isArray(p.excludedPageTypes) &&
        p.excludedPageTypes.some(pt => pt.trim().toLowerCase() === options.routeType.toLowerCase())
      ) {
        return false;
      }

      if (
        options.article &&
        Array.isArray(p.excludedArticleIds) &&
        p.excludedArticleIds.includes(options.article.id)
      ) {
        return false;
      }

      if (articleExcludedIds.has(p.id)) {
        return false;
      }

      if (
        Array.isArray(p.allowedCategories) &&
        p.allowedCategories.length > 0 &&
        (!categoryLower ||
          !p.allowedCategories.some(cat => cat.trim().toLowerCase() === categoryLower))
      ) {
        return false;
      }

      if (!effectivePreview && activeNetwork?.provider === 'adsense') {
        if (!isValidAdSenseSlotId(p.adUnitCode)) return false;
      }

      return true;
    })
    .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

  // Apply per-slot `maxPerPage` cap and deduplication
  const perTypeCounts = new Map<AdPlacementType, number>();
  const finalPlacements: AdPlacementConfig[] = [];

  for (const plc of candidates) {
    const used = perTypeCounts.get(plc.placementType) || 0;
    if (used >= plc.maxPerPage) continue;
    perTypeCounts.set(plc.placementType, used + 1);
    finalPlacements.push(plc);
  }

  return {
    mode: isLive ? 'live' : effectivePreview ? 'preview' : 'blocked',
    placements: finalPlacements,
    network: activeNetwork,
    nonPersonalized: consent.nonPersonalizedOnly || consent.status !== 'granted'
  };
}

export function validateAdvertisingEventPayload(raw: any): {
  valid: boolean;
  sanitized?: Omit<AdvertisingEvent, 'id' | 'createdAt'>;
  reason?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, reason: 'Invalid event payload.' };
  }

  for (const key of FORBIDDEN_TELEMETRY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, key) && raw[key] !== undefined) {
      return { valid: false, reason: `PII field "${key}" is strictly forbidden in ad telemetry.` };
    }
  }

  const eventType: AdvertisingEventType | null = VALID_ADVERTISING_EVENT_TYPES.has(raw.eventType)
    ? raw.eventType
    : null;
  if (!eventType) {
    return { valid: false, reason: 'Unsupported advertising eventType.' };
  }

  const placementId = sanitizeAdvertisingId(raw.placementId);
  const networkId = sanitizeAdvertisingId(raw.networkId);
  const placementTypeRaw = cleanText(raw.placementType, 64);
  const placementType =
    placementTypeRaw === 'page' || VALID_AD_PLACEMENT_TYPES.has(placementTypeRaw as AdPlacementType)
      ? (placementTypeRaw as AdPlacementType | 'page')
      : null;

  const deviceCategory: AdDeviceCategory = VALID_DEVICE_CATEGORIES.has(raw.deviceCategory)
    ? raw.deviceCategory
    : 'desktop';
  const routeType = cleanText(raw.routeType, 48).replace(/[^a-z0-9_-]/gi, '');

  if (!placementId || !networkId || !placementType || !routeType) {
    return { valid: false, reason: 'Missing required telemetry identifiers.' };
  }

  const articleId = raw.articleId ? sanitizeAdvertisingId(raw.articleId) : '';
  if (raw.articleId && !articleId) {
    return { valid: false, reason: 'Invalid articleId in advertising telemetry.' };
  }

  return {
    valid: true,
    sanitized: {
      eventType,
      placementId,
      placementType,
      networkId,
      deviceCategory,
      routeType,
      ...(articleId ? { articleId } : {})
    }
  };
}
