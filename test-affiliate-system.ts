import assert from 'node:assert/strict';
import {
  DEFAULT_AFFILIATE_PLATFORMS,
  DEFAULT_AFFILIATE_SETTINGS
} from './src/data/affiliateDefaults';
import {
  detectPlatformFromUrl,
  filterPublicStoreAffiliateProducts,
  formatAffiliatePrice,
  formatOfferCtaLabel,
  getEffectiveOfferOriginalPrice,
  normalizeAffiliateOffer,
  normalizeAffiliateProduct,
  normalizeArticleAffiliateSections,
  resolveAffiliateTemplateId,
  validateAffiliateUrl
} from './src/utils/affiliateSecurity';
import {
  buildArticleBodyWithAffiliateSegments,
  computeEffectiveArticleAffiliateSections
} from './src/utils/articleAffiliateSections';
import { computeAffiliateAnalyticsSummary } from './src/services/affiliate-service';
import { computeArticleRevisionHash } from './src/utils/editorialApproval';
import type { Article } from './src/types/blog';
import type { AffiliateClickEvent, AffiliateOffer, AffiliateProduct } from './src/types/affiliate';

async function runAffiliateSystemTests() {
  console.log('=== EIRVAN AFFILIATE MARKETING PHASE 2 TEST SUITE ===\n');

  // 1. Platform domain detection + fallback
  const amz = detectPlatformFromUrl('https://www.amazon.com/dp/B0EXAMPLE?tag=eirvan-20', DEFAULT_AFFILIATE_PLATFORMS);
  assert.equal(amz?.id, 'amazon', 'Amazon URL must auto-detect amazon platform');

  const daraz = detectPlatformFromUrl('https://www.daraz.pk/products/sample-item-i12345.html', DEFAULT_AFFILIATE_PLATFORMS);
  assert.equal(daraz?.id, 'daraz', 'Daraz URL must auto-detect daraz platform');

  const ebay = detectPlatformFromUrl('https://www.ebay.com/itm/1234567890', DEFAULT_AFFILIATE_PLATFORMS);
  assert.equal(ebay?.id, 'ebay', 'eBay URL must auto-detect ebay platform');

  const etsy = detectPlatformFromUrl('https://www.etsy.com/listing/99887766/leather-folio', DEFAULT_AFFILIATE_PLATFORMS);
  assert.equal(etsy?.id, 'etsy', 'Etsy URL must auto-detect etsy platform');

  const ali = detectPlatformFromUrl('https://www.aliexpress.com/item/1005001234.html', DEFAULT_AFFILIATE_PLATFORMS);
  assert.equal(ali?.id, 'aliexpress', 'AliExpress URL must auto-detect aliexpress platform');

  const walmart = detectPlatformFromUrl('https://www.walmart.com/ip/sample-item/123456', DEFAULT_AFFILIATE_PLATFORMS);
  assert.equal(walmart?.id, 'walmart', 'Walmart URL must auto-detect walmart platform');

  const customMerchant = detectPlatformFromUrl('https://store.custom-hardware.example/product/dac-1', DEFAULT_AFFILIATE_PLATFORMS);
  assert.equal(customMerchant, null, 'Unknown custom domain returns null so admin/fallback uses manual or Other');
  console.log('[PASS] 1. Domain auto-detection verified across supported marketplaces and custom merchant domains.');

  // 2. Strict affiliate URL validation (SSRF / open-redirect / XSS rejection)
  assert.equal(validateAffiliateUrl('https://amzn.to/3xyzABC').valid, true, 'Valid https shortlink accepted');
  assert.equal(validateAffiliateUrl('http://merchant.example.com/ref=123').valid, true, 'Valid http link accepted');
  assert.equal(validateAffiliateUrl('javascript:alert(1)').valid, false, 'javascript: URL must be rejected');
  assert.equal(validateAffiliateUrl('data:text/html,<script>alert(1)</script>').valid, false, 'data: URI must be rejected');
  assert.equal(validateAffiliateUrl('https://user:pass@amazon.com/dp/1').valid, false, 'Embedded credentials must be rejected');
  assert.equal(validateAffiliateUrl('http://127.0.0.1/admin').valid, false, 'Loopback IPv4 must be rejected');
  assert.equal(validateAffiliateUrl('http://169.254.169.254/latest/meta-data').valid, false, 'Link-local metadata IP must be rejected');
  assert.equal(validateAffiliateUrl('https://localhost:3000/test').valid, false, 'localhost URL must be rejected');
  assert.equal(validateAffiliateUrl('https://amazon.com/dp/1\r\nSet-Cookie: a=b').valid, false, 'CRLF header injection must be rejected');
  console.log('[PASS] 2. Affiliate URL security validation rejected all malicious/private/injected schemes.');

  // 3. Honest pricing & discount rules (never invent numbers)
  assert.equal(formatAffiliatePrice(undefined, 'USD'), null, 'Missing price must return null, never $0 or fake price');
  assert.equal(formatAffiliatePrice(0, 'USD'), null, 'Zero price must not render as $0');
  assert.equal(formatAffiliatePrice(-10, 'USD'), null, 'Negative price rejected');
  assert.equal(formatAffiliatePrice(199, 'USD'), '$199', 'Valid USD integer price formats cleanly');
  assert.equal(getEffectiveOfferOriginalPrice(199, 150), undefined, 'Original price lower than current price must not render fake strike-through');
  assert.equal(getEffectiveOfferOriginalPrice(199, 199), undefined, 'Equal original price must not render fake strike-through');
  assert.equal(getEffectiveOfferOriginalPrice(199, 249), 249, 'Higher original price renders genuine discount');
  console.log('[PASS] 3. No-fabricated-price & genuine-discount guards verified.');

  // 4. Template override hierarchy (sectionOverride > productPreferred > globalDefault) & non-overwriting global changes
  assert.equal(
    resolveAffiliateTemplateId({
      sectionOverride: 'comparison-table',
      productPreferred: 'featured-spotlight',
      globalDefault: 'product-grid'
    }),
    'comparison-table',
    'Article section override must win over product preferred & global default'
  );
  assert.equal(
    resolveAffiliateTemplateId({
      sectionOverride: undefined,
      productPreferred: 'featured-spotlight',
      globalDefault: 'product-grid'
    }),
    'featured-spotlight',
    'Product preferred template must win over global default when no section override exists'
  );
  assert.equal(
    resolveAffiliateTemplateId({
      sectionOverride: undefined,
      productPreferred: undefined,
      globalDefault: 'horizontal-card'
    }),
    'horizontal-card',
    'Global default must apply only when section & product have no override'
  );
  const label = formatOfferCtaLabel({
    platformName: 'Daraz',
    customButtonLabel: 'Check Price',
    globalDefaultButtonText: 'Buy Now',
    showMarketplaceNames: true
  });
  assert.equal(label, 'Daraz – Check Price');
  console.log('[PASS] 4. Template override precedence & CTA formatting verified.');

  // 5. Public store isolation: excludes drafts, showInStore=false, and products with zero active offers
  const pubStoreProd = normalizeAffiliateProduct({
    id: 'aff-pub-1',
    title: 'Dell UltraSharp 27 4K Monitor',
    slug: 'dell-ultrasharp-27',
    shortDescription: 'Color-calibrated IPS Black workspace display.',
    fullDescription: 'Long form summary.',
    mainImageUrl: 'https://cdn.example.com/dell.jpg',
    currency: 'USD',
    featured: true,
    status: 'published',
    showInStore: true
  })!;
  const draftProd = normalizeAffiliateProduct({
    id: 'aff-draft-1',
    title: 'Draft Camera Kit',
    slug: 'draft-camera-kit',
    shortDescription: 'Unpublished.',
    status: 'draft',
    showInStore: true
  })!;
  const articleOnlyProd = normalizeAffiliateProduct({
    id: 'aff-art-only',
    title: 'Article-Only Tripod',
    slug: 'article-only-tripod',
    shortDescription: 'Hidden from /store.',
    status: 'published',
    showInStore: false,
    assignedArticleIds: ['art-1']
  })!;
  const noOfferProd = normalizeAffiliateProduct({
    id: 'aff-no-offer',
    title: 'Monitor With Inactive Offers',
    slug: 'monitor-inactive',
    shortDescription: 'Should not appear publicly without active offer.',
    status: 'published',
    showInStore: true
  })!;

  const offers: AffiliateOffer[] = [
    normalizeAffiliateOffer({
      id: 'off-1',
      productId: 'aff-pub-1',
      platformId: 'amazon',
      platformName: 'Amazon',
      affiliateUrl: 'https://www.amazon.com/dp/B0DELL27',
      currentPrice: 549,
      currency: 'USD',
      isActive: true,
      displayOrder: 1
    })!,
    normalizeAffiliateOffer({
      id: 'off-draft',
      productId: 'aff-draft-1',
      platformId: 'amazon',
      affiliateUrl: 'https://www.amazon.com/dp/B0DRAFT',
      isActive: true
    })!,
    normalizeAffiliateOffer({
      id: 'off-art',
      productId: 'aff-art-only',
      platformId: 'ebay',
      affiliateUrl: 'https://www.ebay.com/itm/987654',
      isActive: true
    })!,
    normalizeAffiliateOffer({
      id: 'off-inactive',
      productId: 'aff-no-offer',
      platformId: 'amazon',
      affiliateUrl: 'https://www.amazon.com/dp/B0INACTIVE',
      isActive: false
    })!
  ];

  const storeVisible = filterPublicStoreAffiliateProducts(
    [pubStoreProd, draftProd, articleOnlyProd, noOfferProd],
    offers,
    DEFAULT_AFFILIATE_PLATFORMS,
    DEFAULT_AFFILIATE_SETTINGS
  );
  assert.equal(storeVisible.length, 1, 'Only published + showInStore=true + >=1 active offer products appear in /store');
  assert.equal(storeVisible[0].product.id, 'aff-pub-1');
  console.log('[PASS] 5. Public store visibility filter excluded drafts, hidden-from-store items, and inactive-offer items.');

  // 6. Article placement interleaving + auto-assignment + editorial approval hash invariance
  const baseArticle: Article = {
    id: 'art-1',
    slug: 'ergonomic-desk-architecture',
    title: 'Ergonomic Desk Architecture for Deep Analytical Work',
    metaTitle: 'Ergonomic Desk Architecture | EIRVAN',
    metaDescription: 'Evidence-backed ergonomic workstation guide.',
    canonicalUrl: 'https://eirvan.com/article/ergonomic-desk-architecture',
    category: 'Workspaces',
    author: { name: 'Ashfaq Tayyab', role: 'Lead Analyst', avatar: 'https://cdn.example.com/a.jpg' },
    publishedAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    readTimeMinutes: 6,
    featuredImage: 'https://cdn.example.com/desk.jpg',
    imageAlt: 'Ergonomic analyst desk setup',
    summary: 'Evidence-backed ergonomic workstation guide.',
    contentHtml: '<p>Introductory overview paragraph.</p><h2 id="display-ergonomics">Display Ergonomics</h2><p>Set top bezel near eye height.</p><p>Maintain neutral wrist angle.</p>',
    headings: [{ id: 'display-ergonomics', text: 'Display Ergonomics', level: 2 }],
    faqs: [],
    sources: [{ title: 'ISO 9241 Ergonomics', publisher: 'ISO', url: 'https://example.com/iso-9241' }],
    isFeatured: false,
    isTrending: false,
    status: 'published',
    targetKeywords: ['ergonomic desk'],
    tags: ['ergonomics'],
    views: 100
  };

  const hashBefore = await computeArticleRevisionHash(baseArticle);
  const sections = normalizeArticleAffiliateSections([
    {
      id: 'sec-intro',
      title: 'Top Workstation Display',
      productIds: ['aff-pub-1'],
      placement: 'after-intro',
      templateOverride: 'horizontal-card',
      isEnabled: true
    },
    {
      id: 'sec-bottom',
      title: 'Post-Reading Kit',
      productIds: ['aff-pub-1'],
      placement: 'bottom',
      isEnabled: true
    }
  ]);
  const withAffiliateArticle: Article = { ...baseArticle, affiliateSections: sections };
  const hashAfter = await computeArticleRevisionHash(withAffiliateArticle);
  assert.equal(hashAfter, hashBefore, 'Attaching affiliateSections must preserve editorial approval revision hash');

  const effectiveSections = computeEffectiveArticleAffiliateSections({
    article: withAffiliateArticle,
    affiliateProducts: [pubStoreProd, articleOnlyProd],
    offers,
    platforms: DEFAULT_AFFILIATE_PLATFORMS,
    settings: DEFAULT_AFFILIATE_SETTINGS
  });
  // Expect explicit sec-intro, explicit sec-bottom, AND auto-assigned articleOnlyProd (before-sources)
  assert.equal(effectiveSections.length, 3, 'Should merge explicit article sections and auto-assigned article products');

  const segmented = buildArticleBodyWithAffiliateSegments(
    withAffiliateArticle.contentHtml,
    withAffiliateArticle.tools,
    effectiveSections
  );
  assert.equal(segmented.hasRenderableAffiliateSections, true);
  assert.equal(segmented.afterSourcesAffiliateSections.length, 1);
  assert.equal(segmented.bodySegments.some(seg => seg.type === 'affiliate' && seg.section.id === 'sec-intro'), true);
  assert.equal(
    segmented.bodySegments.some(seg => seg.type === 'affiliate' && seg.section.placement === 'before-sources'),
    true
  );
  // Ensure existing HTML blocks remain intact
  const reconstructedHtml = segmented.bodySegments
    .filter((s): s is Extract<typeof s, { type: 'html' }> => s.type === 'html')
    .map(s => s.html)
    .join('\n');
  assert.ok(reconstructedHtml.includes('Display Ergonomics'), 'Existing article HTML headings must remain intact');
  assert.ok(reconstructedHtml.includes('neutral wrist angle'), 'Existing article paragraphs must remain intact');
  console.log('[PASS] 6. Article placement interleaving, auto-assigned article mapping & approval-hash invariance verified.');

  // 7. Analytics computation uses genuine click counts only (never fabricates metrics)
  const nowMs = Date.parse('2026-12-08T12:00:00Z');
  const clicks: AffiliateClickEvent[] = [
    {
      id: 'clk-1',
      productId: 'aff-pub-1',
      platformId: 'amazon',
      offerId: 'off-1',
      articleId: 'art-1',
      source: 'article',
      createdAt: '2026-12-08T10:00:00Z'
    },
    {
      id: 'clk-2',
      productId: 'aff-pub-1',
      platformId: 'amazon',
      offerId: 'off-1',
      source: 'store',
      createdAt: '2026-11-20T10:00:00Z'
    },
    {
      id: 'clk-3',
      productId: 'aff-art-only',
      platformId: 'ebay',
      offerId: 'off-art',
      articleId: 'art-1',
      source: 'article',
      createdAt: '2026-10-01T10:00:00Z'
    }
  ];

  const analytics = computeAffiliateAnalyticsSummary({
    clicks,
    products: [pubStoreProd, articleOnlyProd],
    platforms: DEFAULT_AFFILIATE_PLATFORMS,
    articles: [baseArticle],
    nowMs
  });
  assert.equal(analytics.totalClicks, 3);
  assert.equal(analytics.last7DaysClicks, 1);
  assert.equal(analytics.last30DaysClicks, 2);
  assert.equal(analytics.byProduct[0].productId, 'aff-pub-1');
  assert.equal(analytics.byProduct[0].clicks, 2);
  assert.equal(analytics.byPlatform.find(p => p.platformId === 'ebay')?.clicks, 1);
  assert.equal(analytics.byArticle[0].clicks, 2);
  assert.equal(analytics.dailyTrend.length, 14);
  assert.equal(analytics.dailyTrend[13].clicks, 1, 'Today UTC bucket must reflect 1 genuine click');
  console.log('[PASS] 7. Real-data affiliate click analytics summary verified.');

  console.log('\n=== ALL AFFILIATE SYSTEM PHASE 2 UNIT TESTS PASSED ===');
}

runAffiliateSystemTests().catch(err => {
  console.error('Affiliate system tests failed:', err);
  process.exit(1);
});
