import assert from 'node:assert/strict';
import {
  DEFAULT_AFFILIATE_PLATFORMS,
  DEFAULT_AFFILIATE_SETTINGS
} from './src/data/affiliateDefaults';
import {
  buildAffiliateOutboundHref,
  detectPlatformFromUrl,
  filterPublicStoreAffiliateProducts,
  normalizeArticleAffiliateSections,
  validateAffiliateUrl
} from './src/utils/affiliateSecurity';
import { computeEffectiveArticleAffiliateSections } from './src/utils/articleAffiliateSections';
import { DEFAULT_SPONSORSHIP_SETTINGS } from './src/data/sponsorshipDefaults';
import {
  isArticleSponsorshipActive,
  selectActivePlacementsForSlot,
  validateSponsorshipInquiryPayload,
  validateSponsorshipUrl
} from './src/utils/sponsorshipSecurity';
import { computeEffectiveArticleSponsorItems } from './src/utils/articleSponsorshipSegments';
import { DEFAULT_AD_NETWORKS, DEFAULT_ADVERTISING_SETTINGS } from './src/data/advertisingDefaults';
import { applyAuthorizedApproval, validateEditorialApproval } from './src/utils/editorialApproval';
import { isPublicPublishedDigitalProduct } from './src/utils/seo';
import type { Article } from './src/types/blog';
import type { DigitalProduct } from './src/types/products';
import type { SponsoredPlacement, SponsorshipCampaign } from './src/types/sponsorship';

function runE2EMonetizationWorkflowTests() {
  console.log('=== E2E MONETIZATION WORKFLOW TESTS (PHASES 1-5) ===');

  // 1. Editorial Approval Integrity Baseline
  const baseArticle: Article = {
    id: 'art-e2e-1',
    title: 'Optical Switching in Frontier Clusters',
    slug: 'optical-switching-clusters',
    category: 'Technology',
    summary: 'Empirical benchmark of co-packaged optical switches.',
    metaTitle: 'Optical Switching in Frontier Clusters',
    metaDescription: 'Empirical benchmark of co-packaged optical switches.',
    canonicalUrl: '/articles/optical-switching-clusters',
    contentHtml:
      '<p>Co-packaged silicon photonics reduce serdes power.</p><h2 id="benchmarks">Benchmarks</h2><p>Measured 2.4x energy drop.</p>',
    author: { name: 'Dr. Elena Vance', role: 'Senior Hardware Editor', avatar: '/avatar.webp' },
    tags: ['Photonics'],
    targetKeywords: ['silicon photonics'],
    headings: [{ id: 'benchmarks', text: 'Benchmarks', level: 2 }],
    faqs: [],
    sources: [{ title: 'IEEE Optical Interconnects', url: 'https://ieee.org/optical', publisher: 'IEEE' }],
    readTimeMinutes: 6,
    featuredImage: '/hero.webp',
    imageAlt: 'Photonics switch',
    isFeatured: false,
    isTrending: false,
    status: 'published',
    publishedAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    humanReviewed: true,
    views: 10
  };
  const approvedArticle: Article = applyAuthorizedApproval(baseArticle, {
    uid: 'admin_001',
    email: 'ashfaqtayyab318@gmail.com',
    displayName: 'Ashfaq',
    role: 'superadmin',
    emailVerified: true
  });
  assert.equal(validateEditorialApproval(approvedArticle).valid, true);

  // 2. Affiliate Marketing E2E Flow: platform detection -> product -> offer -> Store separation -> article attachment preserving approval -> redirect link
  const detectedPlatform = detectPlatformFromUrl(
    'https://www.amazon.com/dp/B0E2ETEST?tag=eirvan-20',
    DEFAULT_AFFILIATE_PLATFORMS
  );
  assert.equal(detectedPlatform?.id, 'amazon');
  assert.equal(validateAffiliateUrl('javascript:alert(1)').valid, false);
  assert.equal(validateAffiliateUrl('http://127.0.0.1:8080/steal').valid, false);

  const affProd = {
    id: 'aff-e2e-1',
    title: 'Benchmark Hardware Kit',
    slug: 'benchmark-hardware-kit',
    shortDescription: 'Measurement kit',
    fullDescription: 'Full specs',
    mainImageUrl: 'https://cdn.example.com/kit.jpg',
    galleryImages: [],
    keyFeatures: ['Low noise'],
    specs: [{ label: 'Voltage', value: '5V' }],
    highlights: ['Calibrated'],
    displayPrice: 249,
    currency: 'USD',
    categories: ['Technology'],
    featured: true,
    status: 'published' as const,
    showInStore: true,
    assignedArticleIds: [approvedArticle.id],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z'
  };
  const affOffer = {
    id: 'off-e2e-1',
    productId: affProd.id,
    platformId: 'amazon',
    platformName: 'Amazon',
    affiliateUrl: 'https://www.amazon.com/dp/B0E2ETEST?tag=eirvan-20',
    currentPrice: 249,
    currency: 'USD',
    isActive: true,
    displayOrder: 1,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z'
  };

  // Store catalog filters affiliate vs digital cleanly
  const storeAffiliateItems = filterPublicStoreAffiliateProducts(
    [affProd],
    [affOffer],
    DEFAULT_AFFILIATE_PLATFORMS,
    DEFAULT_AFFILIATE_SETTINGS
  );
  assert.equal(storeAffiliateItems.length, 1);

  const digitalProd: DigitalProduct = {
    id: 'dig-e2e-1',
    slug: 'photonics-dataset',
    title: 'Photonics Dataset',
    shortDescription: 'Downloadable dataset',
    fullDescription: 'Full dataset',
    category: 'Technology',
    productType: 'resource-pack',
    coverImage: '/cover.webp',
    previewImages: [],
    highlights: [],
    accessType: 'free',
    price: 0,
    currency: 'USD',
    files: [],
    status: 'published',
    isFeatured: false,
    downloadCount: 0,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z'
  };
  assert.equal(isPublicPublishedDigitalProduct(digitalProd), true);

  // Attach affiliateSections and verify approval hash stays intact
  const attachedAffArticle: Article = {
    ...approvedArticle,
    affiliateSections: normalizeArticleAffiliateSections([
      {
        id: 'affsec-1',
        title: 'Recommended Gear',
        productIds: [affProd.id],
        templateOverride: 'comparison-offers',
        placement: 'after-intro',
        isEnabled: true
      }
    ])
  };
  assert.equal(validateEditorialApproval(attachedAffArticle).valid, true);

  const effectiveAffSections = computeEffectiveArticleAffiliateSections({
    article: attachedAffArticle,
    affiliateProducts: [affProd],
    offers: [affOffer],
    platforms: DEFAULT_AFFILIATE_PLATFORMS,
    settings: DEFAULT_AFFILIATE_SETTINGS
  });
  assert.equal(effectiveAffSections.length, 1);

  const outboundHref = buildAffiliateOutboundHref({
    productId: affProd.id,
    offerId: affOffer.id,
    affiliateUrl: affOffer.affiliateUrl,
    articleId: approvedArticle.id,
    source: 'article'
  });
  assert.ok(outboundHref.includes('productId=aff-e2e-1'));
  assert.ok(outboundHref.includes('offerId=off-e2e-1'));

  // 3. Sponsorships & Paid Promotions E2E Flow: campaign -> schedule -> placement -> article sponsorship (preserving approval) -> inquiry validation
  const nowMs = Date.parse('2026-12-10T12:00:00Z');
  const activeCamp: SponsorshipCampaign = {
    id: 'camp-e2e-1',
    advertiserId: 'adv-e2e',
    advertiserName: 'Acme Foundry',
    title: 'Q4 Foundry Launch',
    objective: 'Technical partner launch',
    targetUrl: 'https://acme-foundry.example.com',
    status: 'active',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    associatedArticleIds: [approvedArticle.id],
    associatedProductIds: [],
    placementSlots: ['article-after-intro'],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z'
  };
  const expiredCamp: SponsorshipCampaign = {
    ...activeCamp,
    id: 'camp-expired',
    startDate: '2025-01-01',
    endDate: '2025-12-31'
  };
  const placementActive: SponsoredPlacement = {
    id: 'plc-e2e-1',
    title: 'Acme PDK Partner Slot',
    campaignId: activeCamp.id,
    advertiserId: activeCamp.advertiserId,
    advertiserName: activeCamp.advertiserName,
    slot: 'article-after-intro',
    headline: 'Acme 2nm PDK',
    summary: 'Partner briefing',
    ctaText: 'Inspect PDK',
    targetUrl: 'https://acme-foundry.example.com/pdk',
    status: 'active',
    priority: 10,
    displayOrder: 1,
    startDate: '2026-12-01',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z'
  };
  const placementExpired: SponsoredPlacement = {
    ...placementActive,
    id: 'plc-expired',
    campaignId: expiredCamp.id
  };

  assert.equal(validateSponsorshipUrl('https://acme-foundry.example.com').valid, true);
  assert.equal(validateSponsorshipUrl('https://192.168.1.50/admin').valid, false);

  const selectedSlots = selectActivePlacementsForSlot({
    placements: [placementActive, placementExpired],
    campaigns: [activeCamp, expiredCamp],
    slot: 'article-after-intro',
    settings: DEFAULT_SPONSORSHIP_SETTINGS,
    nowMs
  });
  assert.deepEqual(
    selectedSlots.map(p => p.id),
    ['plc-e2e-1']
  );

  const sponsoredArticle: Article = {
    ...attachedAffArticle,
    sponsorship: {
      enabled: true,
      campaignId: activeCamp.id,
      advertiserId: activeCamp.advertiserId,
      advertiserName: activeCamp.advertiserName,
      disclosureLabel: 'Sponsored Article',
      updatedAt: '2026-12-05T00:00:00Z'
    }
  };
  assert.equal(validateEditorialApproval(sponsoredArticle).valid, true);
  assert.equal(
    isArticleSponsorshipActive(
      sponsoredArticle.sponsorship,
      new Map([[activeCamp.id, activeCamp]]),
      DEFAULT_SPONSORSHIP_SETTINGS,
      nowMs
    ),
    true
  );

  const articleSponsorItems = computeEffectiveArticleSponsorItems({
    articleId: sponsoredArticle.id,
    articleCategory: 'Technology',
    placements: [placementActive, placementExpired],
    campaigns: [activeCamp, expiredCamp],
    sponsoredProducts: [],
    settings: DEFAULT_SPONSORSHIP_SETTINGS,
    nowMs
  });
  assert.equal(articleSponsorItems.length, 1);

  const inquiryCheck = validateSponsorshipInquiryPayload({
    companyName: 'Acme Foundry',
    contactName: 'Dana Lee',
    contactEmail: 'dana@acme-foundry.example.com',
    websiteUrl: 'https://acme-foundry.example.com',
    campaignType: 'Sponsored Article',
    budgetRange: '$5,000 - $15,000',
    goals: 'Technical awareness',
    message: 'Requesting Q1 sponsorship calendar and media kit details.'
  });
  assert.equal(inquiryCheck.valid, true);

  // 4. Phase 4 Display Ads safe-by-default invariants preserved
  assert.equal(DEFAULT_ADVERTISING_SETTINGS.enabled, false);
  assert.equal(DEFAULT_AD_NETWORKS[0]?.status, 'draft');

  console.log('[PASS] End-to-End Monetization Workflows (Phases 1-5) verified.');
}

runE2EMonetizationWorkflowTests();
