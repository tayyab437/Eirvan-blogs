import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Article } from './src/types/blog';
import type {
  AdNetworkConfig,
  AdPlacementConfig,
  AdPlacementType,
  AdvertisingGlobalSettings,
  AdConsentPreferences
} from './src/types/advertising';
import {
  AD_PLACEMENT_TYPE_META,
  DEFAULT_AD_NETWORKS,
  DEFAULT_ADVERTISING_SETTINGS,
  GOOGLE_CMP_CERTIFICATION_NOTICE,
  OFFICIAL_ADSENSE_SCRIPT_URL
} from './src/data/advertisingDefaults';
import {
  FORBIDDEN_TELEMETRY_KEYS,
  isAllowedAdScriptUrl,
  isRouteEligibleForDisplayAds,
  isValidAdSensePublisherId,
  isValidAdSenseSlotId,
  normalizeAdNetwork,
  normalizeAdPlacement,
  normalizeArticleAdvertising,
  resolveEligiblePlacementsForSurface,
  shouldLoadAdNetworkScript,
  validateAdvertisingEventPayload
} from './src/utils/advertisingSecurity';
import { computeArticleRevisionHash } from './src/utils/editorialApproval';
import { buildArticleBodyWithMonetizationSegments } from './src/utils/articleSponsorshipSegments';
import { computeAdvertisingAnalyticsSummary } from './src/services/advertising-service';
import { isAdConsentSatisfied } from './src/utils/adConsent';

function makePublishedArticle(overrides: Partial<Article> = {}): Article {
  const longParagraph = Array.from({ length: 140 }, (_, i) => `word${i}`).join(' ');
  return {
    id: 'art-pub-adv-1',
    slug: 'verified-nutrition-benchmark',
    title: 'Verified Nutrition Benchmark',
    metaTitle: 'Verified Nutrition Benchmark | EIRVAN',
    metaDescription: 'Benchmark guide for display advertising eligibility checks.',
    canonicalUrl: 'https://eirvan.com/articles/verified-nutrition-benchmark',
    category: 'Nutrition',
    tags: ['Nutrition'],
    author: {
      name: 'Dr. Elena Vance',
      role: 'Chief Nutrition Editor',
      avatar: '/images/authors/elena.webp',
      slug: 'elena-vance',
      verified: true
    },
    publishedAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    readTimeMinutes: 6,
    featuredImage: '/images/editorial/about-library-1200.webp',
    imageAlt: 'Library benchmark',
    summary: 'Evidence summary.',
    contentHtml: `<p>${longParagraph}</p><h2 id="sec-methods">Methods</h2><p>${longParagraph}</p><h2 id="sec-conclusion">Conclusion</h2><p>${longParagraph}</p>`,
    headings: [
      { id: 'sec-methods', text: 'Methods', level: 2 },
      { id: 'sec-conclusion', text: 'Conclusion', level: 2 }
    ],
    faqs: [],
    sources: [
      {
        title: 'WHO Guidance',
        url: 'https://www.who.int/publications',
        publisher: 'WHO'
      }
    ],
    humanReviewed: true,
    reviewedAt: '2026-12-01T00:00:00Z',
    reviewedRevisionHash: 'a'.repeat(64),
    approval: {
      reviewerUid: 'admin_001',
      reviewerEmail: 'ashfaqtayyab318@gmail.com',
      reviewerName: 'Ashfaq Tayyab',
      reviewerRole: 'Super Admin',
      reviewedAt: '2026-12-01T00:00:00Z',
      reviewedRevisionHash: 'a'.repeat(64),
      aiAssistedAtReview: false,
      reviewerVerifiedInAdmins: true
    },
    isFeatured: false,
    isTrending: false,
    status: 'published',
    targetKeywords: ['nutrition'],
    views: 10,
    ...overrides
  };
}

function makePlacement(
  id: string,
  placementType: AdPlacementType,
  overrides: Partial<AdPlacementConfig> = {}
): AdPlacementConfig {
  return {
    id,
    name: `Placement ${id}`,
    placementType,
    networkId: 'adsense-primary',
    adUnitCode: '1234567890',
    adFormat: 'auto',
    responsiveSize: 'responsive-banner',
    minHeightPx: 120,
    deviceVisibility: { desktop: true, tablet: true, mobile: true },
    enabled: true,
    displayOrder: 10,
    maxPerPage: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides
  };
}

const activeAdSenseNetwork: AdNetworkConfig = {
  id: 'adsense-primary',
  name: 'Google AdSense',
  provider: 'adsense',
  status: 'active',
  publisherId: 'ca-pub-1234567890123456',
  scriptUrl: OFFICIAL_ADSENSE_SCRIPT_URL,
  autoAdsEnabled: false,
  supportsNonPersonalizedAds: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z'
};

const activeSettings: AdvertisingGlobalSettings = {
  ...DEFAULT_ADVERTISING_SETTINGS,
  enabled: true,
  activeNetworkId: 'adsense-primary',
  publisherId: 'ca-pub-1234567890123456',
  previewMode: false,
  requireConsent: true
};

const grantedConsent: AdConsentPreferences = {
  status: 'granted',
  nonPersonalizedOnly: false,
  updatedAt: '2026-12-10T00:00:00Z',
  version: 1
};

const deniedConsent: AdConsentPreferences = {
  status: 'denied',
  nonPersonalizedOnly: true,
  updatedAt: '2026-12-10T00:00:00Z',
  version: 1
};

const unsetConsent: AdConsentPreferences = {
  status: 'unset',
  nonPersonalizedOnly: true,
  updatedAt: '',
  version: 1
};

function runDisplayAdvertisingTests() {
  console.log('=== RUNNING PHASE 4 DISPLAY ADVERTISING SYSTEM TESTS ===');

  // 1. Network Script & Publisher/Slot Validation
  assert.equal(isValidAdSensePublisherId('ca-pub-1234567890123456'), true);
  assert.equal(isValidAdSensePublisherId('pub-1234567890123456'), false);
  assert.equal(isValidAdSenseSlotId('9876543210'), true);
  assert.equal(isValidAdSenseSlotId('bad-slot-id'), false);

  assert.equal(isAllowedAdScriptUrl(OFFICIAL_ADSENSE_SCRIPT_URL, 'adsense').valid, true);
  assert.equal(
    isAllowedAdScriptUrl('https://evil.example.com/adsbygoogle.js', 'adsense').valid,
    false
  );
  assert.equal(
    isAllowedAdScriptUrl('http://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', 'adsense').valid,
    false
  );
  assert.equal(isAllowedAdScriptUrl('javascript:alert(1)', 'custom').valid, false);
  assert.equal(isAllowedAdScriptUrl('data:text/javascript,alert(1)', 'custom').valid, false);
  assert.equal(isAllowedAdScriptUrl('https://127.0.0.1/ads.js', 'compatible').valid, false);
  assert.equal(isAllowedAdScriptUrl('https://192.168.1.5/ads.js', 'compatible').valid, false);
  assert.equal(isAllowedAdScriptUrl('https://cdn.carbonads.com/carbon.js', 'compatible').valid, true);
  assert.equal(isAllowedAdScriptUrl('https://untrusted.adnet.invalid/ad.js', 'compatible').valid, false);

  assert.equal(
    normalizeAdNetwork({
      ...activeAdSenseNetwork,
      publisherId: 'invalid-pub'
    }),
    null,
    'Active AdSense network without ca-pub- ID must be rejected'
  );
  assert.equal(DEFAULT_AD_NETWORKS[0].status, 'draft', 'Default AdSense adapter must start as draft');
  assert.equal(DEFAULT_ADVERTISING_SETTINGS.enabled, false, 'Master kill switch must default to false');

  // 2. Private Network Separation
  const restSource = fs.readFileSync(path.join(process.cwd(), 'src/services/firestore-rest.ts'), 'utf8');
  assert.equal(
    restSource.includes('advertisingNetworkPrivate'),
    false,
    'Public Firestore REST module must never query or reference advertisingNetworkPrivate'
  );

  // 3. Global Kill Switch, Network Status & Preview Mode Safety
  const article = makePublishedArticle();
  assert.equal(
    shouldLoadAdNetworkScript({
      settings: DEFAULT_ADVERTISING_SETTINGS,
      network: activeAdSenseNetwork,
      consent: grantedConsent,
      routeType: 'article',
      article
    }),
    false,
    'Script must not load when master kill switch is disabled'
  );
  assert.equal(
    shouldLoadAdNetworkScript({
      settings: { ...activeSettings, previewMode: true },
      network: activeAdSenseNetwork,
      consent: grantedConsent,
      routeType: 'article',
      article
    }),
    false,
    'Script must never load during safe previewMode'
  );
  assert.equal(
    shouldLoadAdNetworkScript({
      settings: activeSettings,
      network: { ...activeAdSenseNetwork, status: 'paused' },
      consent: grantedConsent,
      routeType: 'article',
      article
    }),
    false,
    'Script must not load when network is paused/draft'
  );
  assert.equal(
    shouldLoadAdNetworkScript({
      settings: activeSettings,
      network: activeAdSenseNetwork,
      consent: grantedConsent,
      routeType: 'article',
      article,
      isCrawler: true
    }),
    false,
    'Script must not load for automated crawlers'
  );

  const previewResolved = resolveEligiblePlacementsForSurface({
    placements: [makePlacement('plc_top', 'article-top', { enabled: false, adUnitCode: '' })],
    networks: [DEFAULT_AD_NETWORKS[0]],
    settings: { ...DEFAULT_ADVERTISING_SETTINGS, previewMode: true },
    consent: unsetConsent,
    placementTypes: ['article-top'],
    routeType: 'article',
    deviceCategory: 'desktop',
    article
  });
  assert.equal(previewResolved.mode, 'preview');
  assert.equal(previewResolved.placements.length, 1, 'Preview mode should surface layout containers without scripts');

  // 4. All 13 Placements + Device Targeting + Category/Article Exclusions + Deduplication
  assert.equal(AD_PLACEMENT_TYPE_META.length, 13, 'All 13 architectural placement types must be registered');
  const allPlacements = [
    makePlacement('plc_hdr', 'header', { deviceVisibility: { desktop: true, tablet: false, mobile: false } }),
    makePlacement('plc_art_top', 'article-top', { allowedCategories: ['Nutrition'] }),
    makePlacement('plc_art_tech_only', 'article-in-content', { allowedCategories: ['AI & Tech'] }),
    makePlacement('plc_art_heading', 'article-after-heading', { headingId: 'sec-methods' }),
    makePlacement('plc_art_excluded', 'article-before-conclusion', { excludedArticleIds: ['art-pub-adv-1'] })
  ];
  const alreadyRendered = new Set<string>(['plc_hdr']);
  const artSurface = resolveEligiblePlacementsForSurface({
    placements: allPlacements,
    networks: [activeAdSenseNetwork],
    settings: activeSettings,
    consent: grantedConsent,
    placementTypes: ['header', 'article-top', 'article-in-content', 'article-after-heading', 'article-before-conclusion'],
    routeType: 'article',
    deviceCategory: 'desktop',
    article,
    alreadyRenderedIds: alreadyRendered
  });
  assert.equal(artSurface.mode, 'live');
  assert.deepEqual(
    artSurface.placements.map(p => p.id).sort(),
    ['plc_art_heading', 'plc_art_top'],
    'Must enforce deduplication, category allowlist, and excludedArticleIds'
  );

  // Mobile visibility check
  const hdrMobile = resolveEligiblePlacementsForSurface({
    placements: allPlacements,
    networks: [activeAdSenseNetwork],
    settings: activeSettings,
    consent: grantedConsent,
    placementTypes: ['header'],
    routeType: 'home',
    deviceCategory: 'mobile'
  });
  assert.equal(hdrMobile.placements.length, 0, 'Desktop-only placement must hide on mobile');

  // 5. Hard Route, Word Count, Empty Category & Non-Published Exclusions
  const blockedRoutes: Array<{ routeType: string; pathname?: string; isLoginModalOpen?: boolean }> = [
    { routeType: 'admin', pathname: '/admin' },
    { routeType: 'checkout-cart', pathname: '/checkout' },
    { routeType: 'checkout-payment', pathname: '/checkout/payment' },
    { routeType: 'product', pathname: '/store/nutrition-handbook' },
    { routeType: 'not-found', pathname: '/missing-page' },
    { routeType: 'bookmarks', pathname: '/bookmarks' },
    { routeType: 'home', pathname: '/', isLoginModalOpen: true }
  ];
  for (const b of blockedRoutes) {
    assert.equal(
      isRouteEligibleForDisplayAds(b),
      false,
      `Blocked route ${b.routeType} (${b.pathname || 'modal'}) must never be ad-eligible`
    );
  }
  assert.equal(
    isRouteEligibleForDisplayAds({ routeType: 'products', pathname: '/store' }),
    true,
    'Public /store index route should be eligible for store ad slot'
  );
  assert.equal(
    isRouteEligibleForDisplayAds({
      routeType: 'category',
      pathname: '/category/nutrition',
      categoryArticlesCount: 0
    }),
    false,
    'Empty category archive (noindex, follow) must block display ads'
  );
  assert.equal(
    isRouteEligibleForDisplayAds({
      routeType: 'article',
      article: makePublishedArticle({ status: 'draft' })
    }),
    false,
    'Draft articles must block display ads'
  );
  assert.equal(
    isRouteEligibleForDisplayAds({
      routeType: 'article',
      article: makePublishedArticle({ advertising: { excludeAll: true } })
    }),
    false,
    'Per-article excludeAll must block display ads'
  );

  const shortArticle = makePublishedArticle({
    contentHtml: '<p>Brief 10 word editorial note without full length.</p>'
  });
  const shortRes = resolveEligiblePlacementsForSurface({
    placements: [makePlacement('plc_short', 'article-top')],
    networks: [activeAdSenseNetwork],
    settings: { ...activeSettings, minArticleWordCount: 300 },
    consent: grantedConsent,
    placementTypes: ['article-top'],
    routeType: 'article',
    deviceCategory: 'desktop',
    article: shortArticle
  });
  assert.equal(shortRes.mode, 'blocked', 'Articles below minArticleWordCount must block ads');

  // 6. Editorial Revision Hash Invariance for Non-Substantive Article.advertising
  const hashBefore = computeArticleRevisionHash(article);
  const articleWithAdsExclusion = makePublishedArticle({
    advertising: normalizeArticleAdvertising({
      excludeAll: true,
      excludedPlacementIds: ['plc_top', 'plc_sidebar']
    })
  });
  const hashAfter = computeArticleRevisionHash(articleWithAdsExclusion);
  assert.equal(
    hashBefore,
    hashAfter,
    'Toggling per-article advertising exclusions must NOT alter editorial revision hash'
  );

  // 7. Article HTML Interleaving, Heading Anchoring, After-Content & Max Ads Cap
  const segments = buildArticleBodyWithMonetizationSegments({
    sanitizedHtml: article.contentHtml,
    tools: [],
    affiliateSections: [],
    sponsorItems: [],
    displayAdPlacements: [
      makePlacement('plc_1', 'article-top'),
      makePlacement('plc_2', 'article-after-intro'),
      makePlacement('plc_3', 'article-after-heading', { headingId: 'sec-methods' }),
      makePlacement('plc_4', 'article-before-conclusion'),
      makePlacement('plc_5', 'article-after-content')
    ],
    maxAdsPerArticle: 3
  });
  const bodyAdCount = segments.bodySegments.filter(s => s.type === 'ad').length;
  const afterContentAdCount = segments.afterSourcesDisplayAds.length;
  assert.equal(
    bodyAdCount + afterContentAdCount,
    3,
    'Total article display ads across body + after-content must obey maxAdsPerArticle cap (3)'
  );
  assert.equal(
    segments.bodySegments.some(
      s => s.type === 'ad' && s.placement.id === 'plc_3'
    ),
    true,
    'article-after-heading placement should anchor after matching heading'
  );

  // 8. Privacy Consent Gating & Explicit Non-CMP Honesty Disclosure
  assert.equal(isAdConsentSatisfied({ requireConsent: true }, unsetConsent), false);
  assert.equal(isAdConsentSatisfied({ requireConsent: true }, deniedConsent), false);
  assert.equal(isAdConsentSatisfied({ requireConsent: true }, grantedConsent), true);
  assert.equal(
    GOOGLE_CMP_CERTIFICATION_NOTICE.toLowerCase().includes('not a google-certified'),
    true,
    'Compliance notice must clearly state the local gate is NOT a Google-certified TCF/CMP'
  );
  assert.equal(
    shouldLoadAdNetworkScript({
      settings: activeSettings,
      network: activeAdSenseNetwork,
      consent: deniedConsent,
      routeType: 'article',
      article
    }),
    false,
    'Denied consent with requireConsent=true must block ad script execution'
  );

  // 9. Zero-PII Telemetry & Honest Analytics Reporting
  for (const piiKey of FORBIDDEN_TELEMETRY_KEYS) {
    const check = validateAdvertisingEventPayload({
      eventType: 'render_attempt',
      placementId: 'plc_1',
      placementType: 'article-top',
      networkId: 'adsense-primary',
      deviceCategory: 'desktop',
      routeType: 'article',
      [piiKey]: 'sensitive-value'
    });
    assert.equal(check.valid, false, `Telemetry validator must reject PII key "${piiKey}"`);
  }
  const summary = computeAdvertisingAnalyticsSummary({
    events: [
      {
        id: 'ev1',
        eventType: 'eligible_pageview',
        placementId: 'page_eligibility',
        placementType: 'page',
        networkId: 'adsense-primary',
        deviceCategory: 'desktop',
        routeType: 'article',
        createdAt: new Date().toISOString()
      },
      {
        id: 'ev2',
        eventType: 'render_attempt',
        placementId: 'plc_1',
        placementType: 'article-top',
        networkId: 'adsense-primary',
        deviceCategory: 'desktop',
        routeType: 'article',
        createdAt: new Date().toISOString()
      },
      {
        id: 'ev3',
        eventType: 'unit_initialized',
        placementId: 'plc_1',
        placementType: 'article-top',
        networkId: 'adsense-primary',
        deviceCategory: 'desktop',
        routeType: 'article',
        createdAt: new Date().toISOString()
      }
    ],
    placements: [makePlacement('plc_1', 'article-top')]
  });
  assert.equal(summary.networkReportingAvailable, false);
  assert.match(summary.networkReportingStatusLabel, /Unavailable/i);
  assert.equal(summary.initializationRatePct, 100);

  // 10. Apache .htaccess CSP Verification
  const staticBuilderSource = fs.readFileSync(
    path.join(process.cwd(), 'scripts/build-static-seo.ts'),
    'utf8'
  );
  assert.equal(
    staticBuilderSource.includes('https://pagead2.googlesyndication.com') &&
      staticBuilderSource.includes('https://googleads.g.doubleclick.net') &&
      staticBuilderSource.includes('https://ep2.adtrafficquality.google'),
    true,
    'Static SEO .htaccess CSP must allowlist required AdSense script, connect, and frame origins'
  );
  assert.equal(
    normalizeAdPlacement({
      id: 'plc_good',
      name: 'Header Banner',
      placementType: 'header',
      networkId: 'adsense-primary',
      adUnitCode: '1234567890',
      enabled: true
    }) !== null,
    true
  );

  console.log('[PASS] All Phase 4 Display Advertising tests passed cleanly.');
}

runDisplayAdvertisingTests();
