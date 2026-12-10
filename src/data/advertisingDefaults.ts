import type {
  AdNetworkConfig,
  AdPlacementConfig,
  AdPlacementResponsiveSize,
  AdPlacementType,
  AdvertisingGlobalSettings
} from '../types/advertising';

export const OFFICIAL_ADSENSE_SCRIPT_URL =
  'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

export const GOOGLE_CMP_CERTIFICATION_NOTICE =
  'Important Compliance Notice: EIRVAN’s built-in consent preference manager is a local first-party consent gate only. It is NOT a Google-certified TCF / Consent Management Platform (CMP). Publishers serving Google AdSense in the EEA, UK, or Switzerland must integrate a Google-certified CMP before enabling live AdSense delivery in those jurisdictions.';

export const AD_PLACEMENT_TYPE_META: Array<{
  type: AdPlacementType;
  label: string;
  description: string;
  defaultSize: AdPlacementResponsiveSize;
  defaultMinHeightPx: number;
}> = [
  {
    type: 'header',
    label: 'Header Leaderboard',
    description: 'Below top navigation on eligible public archives and landing views.',
    defaultSize: 'leaderboard',
    defaultMinHeightPx: 90
  },
  {
    type: 'homepage',
    label: 'Homepage Section',
    description: 'Between editorial briefing sections on the main dispatch index.',
    defaultSize: 'responsive-banner',
    defaultMinHeightPx: 120
  },
  {
    type: 'article-top',
    label: 'Article Top',
    description: 'Directly above main article prose after metadata and summary.',
    defaultSize: 'responsive-banner',
    defaultMinHeightPx: 100
  },
  {
    type: 'article-after-intro',
    label: 'Article After Intro',
    description: 'Cleanly inserted after the opening article paragraph.',
    defaultSize: 'responsive-banner',
    defaultMinHeightPx: 120
  },
  {
    type: 'article-in-content',
    label: 'Article Mid-Content',
    description: 'Inserted at the midpoint between top-level editorial blocks.',
    defaultSize: 'rectangle',
    defaultMinHeightPx: 250
  },
  {
    type: 'article-after-heading',
    label: 'Article After Heading',
    description: 'Targeted insertion after a specific section heading ID.',
    defaultSize: 'responsive-banner',
    defaultMinHeightPx: 120
  },
  {
    type: 'article-before-conclusion',
    label: 'Article Before Conclusion',
    description: 'Placed before the closing section or bibliography sources.',
    defaultSize: 'rectangle',
    defaultMinHeightPx: 250
  },
  {
    type: 'article-after-content',
    label: 'Article After Content',
    description: 'Placed after article prose, tools, and bibliography sources.',
    defaultSize: 'responsive-banner',
    defaultMinHeightPx: 120
  },
  {
    type: 'sidebar',
    label: 'Article Sidebar',
    description: 'Sticky sidebar companion unit alongside long-form articles.',
    defaultSize: 'vertical',
    defaultMinHeightPx: 280
  },
  {
    type: 'category-archive',
    label: 'Category Archive',
    description: 'Displayed on non-empty editorial category hub archive pages.',
    defaultSize: 'responsive-banner',
    defaultMinHeightPx: 120
  },
  {
    type: 'search-page',
    label: 'Search Archive',
    description: 'Non-intrusive unit on the dedicated /search results view.',
    defaultSize: 'responsive-banner',
    defaultMinHeightPx: 100
  },
  {
    type: 'store',
    label: 'Digital Store Catalog',
    description: 'Strictly shown on the /store catalog page — never checkout or product detail pages.',
    defaultSize: 'responsive-banner',
    defaultMinHeightPx: 100
  },
  {
    type: 'footer',
    label: 'Footer Banner',
    description: 'Above the global site footer on eligible public routes.',
    defaultSize: 'leaderboard',
    defaultMinHeightPx: 90
  }
];

export const DEFAULT_ADVERTISING_SETTINGS: AdvertisingGlobalSettings = {
  id: 'global',
  enabled: false,
  activeNetworkId: 'adsense-primary',
  publisherId: '',
  defaultDesktopEnabled: true,
  defaultTabletEnabled: true,
  defaultMobileEnabled: true,
  maxAdsPerArticle: 3,
  minArticleWordCount: 300,
  enableHomepageAds: true,
  enableArticleAds: true,
  enableCategoryAds: true,
  enableSearchAds: false,
  enableStoreAds: false,
  enableSidebarAds: true,
  enableFooterAds: true,
  previewMode: false,
  requireConsent: true,
  allowNonPersonalizedFallback: true,
  consentBannerTitle: 'Advertising & Privacy Preferences',
  consentBannerText:
    'EIRVAN respects your privacy. Choose whether optional display advertising scripts may load during this session.',
  disclosureText: 'Advertisement',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

export const DEFAULT_AD_NETWORKS: AdNetworkConfig[] = [
  {
    id: 'adsense-primary',
    name: 'Google AdSense',
    provider: 'adsense',
    status: 'draft',
    publisherId: '',
    scriptUrl: OFFICIAL_ADSENSE_SCRIPT_URL,
    autoAdsEnabled: false,
    supportsNonPersonalizedAds: true,
    description:
      'Primary Google AdSense adapter. Remains inactive in draft state until a verified ca-pub-XXXXXXXXXXXXXXXX publisher ID is configured and explicitly enabled.',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z'
  }
];

export const DEFAULT_AD_PLACEMENTS: AdPlacementConfig[] = [];
