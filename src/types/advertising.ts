export type AdNetworkProvider = 'adsense' | 'custom' | 'compatible';

export type AdNetworkStatus = 'draft' | 'configured' | 'active' | 'paused';

export type AdPlacementType =
  | 'header'
  | 'homepage'
  | 'article-top'
  | 'article-after-intro'
  | 'article-in-content'
  | 'article-after-heading'
  | 'article-before-conclusion'
  | 'article-after-content'
  | 'sidebar'
  | 'category-archive'
  | 'search-page'
  | 'store'
  | 'footer';

export type AdPlacementFormat =
  | 'auto'
  | 'fluid'
  | 'rectangle'
  | 'vertical'
  | 'horizontal';

export type AdPlacementResponsiveSize =
  | 'auto'
  | 'responsive-banner'
  | 'leaderboard'
  | 'rectangle'
  | 'vertical';

export type AdDeviceCategory = 'desktop' | 'tablet' | 'mobile';

export interface AdDeviceVisibility {
  desktop: boolean;
  tablet: boolean;
  mobile: boolean;
}

/**
 * Public-safe ad network record stored in `/advertisingNetworks/{networkId}`.
 * Private notes/reporting tokens live strictly in `/advertisingNetworkPrivate/{networkId}`.
 */
export interface AdNetworkConfig {
  id: string;
  name: string;
  provider: AdNetworkProvider;
  status: AdNetworkStatus;
  publisherId: string;
  scriptUrl: string;
  autoAdsEnabled: boolean;
  supportsNonPersonalizedAds: boolean;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Strictly Admin-only network configuration notes / reporting metadata.
 * Never fetched or exposed on public pages or REST bundles.
 */
export interface AdNetworkPrivateConfig {
  networkId: string;
  accountEmail?: string;
  reportingApiStatus: 'not_connected';
  adsTxtEntry?: string;
  internalNotes?: string;
  updatedAt: string;
}

export interface AdPlacementConfig {
  id: string;
  name: string;
  placementType: AdPlacementType;
  networkId: string;
  adUnitCode: string;
  adFormat: AdPlacementFormat;
  responsiveSize: AdPlacementResponsiveSize;
  minHeightPx: number;
  deviceVisibility: AdDeviceVisibility;
  enabled: boolean;
  displayOrder: number;
  allowedCategories?: string[];
  excludedArticleIds?: string[];
  excludedPageTypes?: string[];
  maxPerPage: number;
  headingId?: string;
  customContainerLabel?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdvertisingGlobalSettings {
  id: 'global';
  enabled: boolean;
  activeNetworkId: string;
  publisherId?: string;
  defaultDesktopEnabled: boolean;
  defaultTabletEnabled: boolean;
  defaultMobileEnabled: boolean;
  maxAdsPerArticle: number;
  minArticleWordCount: number;
  enableHomepageAds: boolean;
  enableArticleAds: boolean;
  enableCategoryAds: boolean;
  enableSearchAds: boolean;
  enableStoreAds: boolean;
  enableSidebarAds: boolean;
  enableFooterAds: boolean;
  previewMode: boolean;
  requireConsent: boolean;
  allowNonPersonalizedFallback: boolean;
  consentBannerTitle: string;
  consentBannerText: string;
  disclosureText: string;
  updatedAt: string;
}

export type AdConsentStatus = 'unset' | 'granted' | 'denied';

export interface AdConsentPreferences {
  status: AdConsentStatus;
  nonPersonalizedOnly: boolean;
  updatedAt: string;
  version: number;
}

export interface ArticleAdvertisingConfig {
  excludeAll?: boolean;
  excludedPlacementIds?: string[];
}

export type AdvertisingEventType =
  | 'render_attempt'
  | 'unit_initialized'
  | 'eligible_pageview';

export interface AdvertisingEvent {
  id: string;
  eventType: AdvertisingEventType;
  placementId: string;
  placementType: AdPlacementType | 'page';
  networkId: string;
  deviceCategory: AdDeviceCategory;
  routeType: string;
  articleId?: string;
  createdAt: string;
}

export interface PublicAdvertisingBundle {
  networks: AdNetworkConfig[];
  placements: AdPlacementConfig[];
  settings: AdvertisingGlobalSettings;
}

export interface AdvertisingAnalyticsSummary {
  totalEligiblePageviews: number;
  totalRenderAttempts: number;
  totalUnitsInitialized: number;
  initializationRatePct: number | null;
  networkReportingAvailable: false;
  networkReportingStatusLabel: string;
  byPlacement: Array<{
    placementId: string;
    name: string;
    placementType: string;
    renderAttempts: number;
    unitsInitialized: number;
  }>;
  byRouteType: Array<{
    routeType: string;
    eligiblePageviews: number;
    renderAttempts: number;
    unitsInitialized: number;
  }>;
  byDevice: Array<{
    deviceCategory: AdDeviceCategory;
    eligiblePageviews: number;
    renderAttempts: number;
    unitsInitialized: number;
  }>;
  dailyTrend: Array<{
    date: string;
    eligiblePageviews: number;
    renderAttempts: number;
    unitsInitialized: number;
  }>;
  recentEvents: AdvertisingEvent[];
}
