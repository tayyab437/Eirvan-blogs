import assert from 'node:assert/strict';
import {
  buildSubscribersCsv,
  canSubmitReplyToComment,
  computeCommunityAnalytics,
  computePersonalizedRecommendations,
  containsDangerousHtmlOrScript,
  escapeCsvCell,
  normalizeCommunitySettings,
  normalizeReadingListArticleIds,
  resolveArticleIdsAgainstLiveCatalog,
  resolveSavedArticlesWithLiveCatalog,
  sanitizePlainText,
  shouldRecordReaderHistoryVisit,
  validateCommentSubmission,
  validateNewsletterEmail
} from './src/utils/communitySecurity';
import { DEFAULT_COMMUNITY_SETTINGS } from './src/data/communityDefaults';
import { DEFAULT_AFFILIATE_PLATFORMS, DEFAULT_AFFILIATE_SETTINGS } from './src/data/affiliateDefaults';
import { DEFAULT_SPONSORSHIP_SETTINGS } from './src/data/sponsorshipDefaults';
import { buildRouteHeadMetadata, isPublicPublishedArticle } from './src/utils/seo';
import { isRouteEligibleForDisplayAds } from './src/utils/advertisingSecurity';
import { parseRoute } from './src/utils/router';
import type { Article } from './src/types/blog';

function makeArticle(overrides: Partial<Article>): Article {
  const slug = overrides.slug || 'silicon-photonics-scaling';
  return {
    id: overrides.id || 'art-1',
    title: overrides.title || 'Silicon Photonics Scaling',
    slug,
    category: overrides.category || 'Technology',
    summary: overrides.summary || 'Summary',
    metaTitle: overrides.metaTitle || overrides.title || 'Silicon Photonics Scaling',
    metaDescription: overrides.metaDescription || 'Summary description for SEO test.',
    canonicalUrl: overrides.canonicalUrl || `/articles/${slug}`,
    contentHtml: overrides.contentHtml || '<p>Content</p>',
    author: { name: 'Dr. Elena Vance', role: 'Senior Hardware Editor', avatar: '/avatar.webp' },
    tags: ['Photonics'],
    targetKeywords: overrides.targetKeywords || ['photonics'],
    headings: overrides.headings || [],
    faqs: overrides.faqs || [],
    sources: overrides.sources || [{ title: 'IEEE Paper', url: 'https://ieee.org/paper', publisher: 'IEEE' }],
    readTimeMinutes: 7,
    featuredImage: '/hero.webp',
    imageAlt: 'Hero',
    isFeatured: Boolean(overrides.isFeatured),
    isTrending: Boolean(overrides.isTrending),
    status: overrides.status || 'published',
    publishedAt: overrides.publishedAt || '2026-12-01T00:00:00Z',
    updatedAt: overrides.updatedAt || '2026-12-01T00:00:00Z',
    humanReviewed: overrides.humanReviewed ?? true,
    views: 0,
    ...overrides
  };
}

function runPhase5CommunityTests() {
  console.log('=== PHASE 5 READER COMMUNITY & PERSONALIZATION TESTS ===');

  // 1. Plain-text & XSS prevention on comments/profiles
  assert.equal(containsDangerousHtmlOrScript('<script>alert(1)</script>'), true);
  assert.equal(containsDangerousHtmlOrScript('<img src=x onerror=alert(1)>'), true);
  assert.equal(containsDangerousHtmlOrScript('Clean plain text insight.'), false);
  assert.equal(sanitizePlainText('<b>Bold</b> insights\0\x01', 100), 'Bold insights');

  const xssCommentCheck = validateCommentSubmission({
    body: 'Thoughtful piece <script>fetch("https://evil.test")</script>',
    articleId: 'art-1',
    authorUid: 'user_1',
    authorDisplayName: 'Alex'
  });
  assert.equal(xssCommentCheck.valid, false);

  const validCommentCheck = validateCommentSubmission({
    body: 'Co-packaged optics materially alter switch power envelopes.',
    articleId: 'art-1',
    authorUid: 'user_1',
    authorDisplayName: 'Alex'
  });
  assert.equal(validCommentCheck.valid, true);

  // 2. Reply threading: strictly 1-level on approved parent comments only
  assert.equal(
    canSubmitReplyToComment({ status: 'pending' }).allowed,
    false,
    'Replies on pending comments must fail'
  );
  assert.equal(
    canSubmitReplyToComment({ status: 'approved', parentCommentId: 'cmt_root' }).allowed,
    false,
    'Depth-2 replies must fail'
  );
  assert.equal(canSubmitReplyToComment({ status: 'approved' }).allowed, true);

  // 3. Reading history cooldown (5 min)
  const baseMs = Date.parse('2026-12-11T10:00:00Z');
  assert.equal(shouldRecordReaderHistoryVisit('2026-12-11T09:59:00Z', baseMs), false);
  assert.equal(shouldRecordReaderHistoryVisit('2026-12-11T09:54:59Z', baseMs), true);

  // 4. Saved library & reading lists prune deleted/draft/unapproved/scheduled/archived articles against live catalog
  const liveCatalog: Article[] = [
    makeArticle({ id: 'art-live', slug: 'live', status: 'published', humanReviewed: true }),
    makeArticle({ id: 'art-draft', slug: 'draft', status: 'draft' }),
    makeArticle({ id: 'art-unreviewed', slug: 'unreviewed', status: 'in_review', humanReviewed: false }),
    makeArticle({
      id: 'art-future',
      slug: 'future',
      status: 'published',
      scheduledAt: '2099-01-01T00:00:00Z',
      publishedAt: '2099-01-01T00:00:00Z'
    })
  ];
  assert.equal(isPublicPublishedArticle(liveCatalog[0], baseMs), true);
  assert.equal(isPublicPublishedArticle(liveCatalog[1], baseMs), false);
  assert.equal(isPublicPublishedArticle(liveCatalog[2], baseMs), false);
  assert.equal(isPublicPublishedArticle(liveCatalog[3], baseMs), false);

  const bkResolution = resolveSavedArticlesWithLiveCatalog(
    [
      { articleId: 'art-live' },
      { articleId: 'art-draft' },
      { articleId: 'art-deleted' }
    ],
    liveCatalog,
    baseMs
  );
  assert.deepEqual(
    bkResolution.liveArticles.map(a => a.id),
    ['art-live']
  );
  assert.deepEqual(bkResolution.staleArticleIds, ['art-draft', 'art-deleted']);

  const listResolution = resolveArticleIdsAgainstLiveCatalog(
    normalizeReadingListArticleIds(['art-live', 'art-draft', 'art-live', 'bad/id']),
    liveCatalog,
    baseMs
  );
  assert.deepEqual(listResolution.validIds, ['art-live']);

  // 5. Newsletter validation, formula-injection-safe CSV export & honest SMTP default
  const emailRes = validateNewsletterEmail('Reader.Test@Example.COM');
  assert.equal(emailRes.valid, true);
  assert.equal(emailRes.email, 'reader.test@example.com');
  assert.equal(emailRes.emailHash.length, 64);

  assert.equal(escapeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
  assert.equal(escapeCsvCell('+SUM(A1:A2)'), '"\'+SUM(A1:A2)"');
  assert.equal(escapeCsvCell('-1+1'), '"\'-1+1"');
  assert.equal(escapeCsvCell('@evil()'), '"\'@evil()"');

  const csvOut = buildSubscribersCsv([
    {
      id: emailRes.emailHash,
      email: '=evil@example.com',
      emailHash: emailRes.emailHash,
      status: 'pending',
      verified: false,
      consentGranted: true,
      source: 'footer',
      preferredTopics: ['Technology'],
      createdAt: '2026-12-11T10:00:00Z',
      updatedAt: '2026-12-11T10:00:00Z'
    }
  ]);
  assert.ok(csvOut.includes('"\'=evil@example.com"'));
  assert.equal(DEFAULT_COMMUNITY_SETTINGS.smtpConfigured, false);
  assert.equal(normalizeCommunitySettings({ maxCommentLength: 99999 }).maxCommentLength, 1500);
  assert.equal(normalizeCommunitySettings({ maxCommentLength: 1800 }).maxCommentLength, 1800);

  // 6. Routing, SEO noindex & Display Ad blocking on /account and form overlays
  const accountRoute = parseRoute('/account');
  assert.equal(accountRoute.routeType, 'account');
  const accountSeo = buildRouteHeadMetadata(accountRoute);
  assert.equal(accountSeo.robots, 'noindex, nofollow');
  assert.equal(isRouteEligibleForDisplayAds({ routeType: 'account', pathname: '/account' }), false);
  assert.equal(
    isRouteEligibleForDisplayAds({
      routeType: 'home',
      pathname: '/',
      hasFormOverlayOpen: true
    }),
    false
  );

  // 7. Personalized recommendations integrating Articles + Affiliate Marketing + Active Sponsorships
  const recs = computePersonalizedRecommendations({
    articles: [
      makeArticle({ id: 'art-biz', slug: 'biz', category: 'Business', title: 'Liquidity' }),
      makeArticle({ id: 'art-tech', slug: 'tech', category: 'Technology', title: 'Optics' })
    ],
    preferredCategories: ['Technology'],
    history: [],
    bookmarkedArticleIds: [],
    affiliateData: {
      platforms: DEFAULT_AFFILIATE_PLATFORMS,
      products: [
        {
          id: 'aff-1',
          title: 'Keychron Q1 Pro',
          slug: 'keychron-q1-pro',
          shortDescription: 'Keyboard',
          fullDescription: 'Full',
          mainImageUrl: 'https://cdn.example.com/k.jpg',
          galleryImages: [],
          keyFeatures: [],
          specs: [],
          highlights: [],
          currency: 'USD',
          categories: ['Technology'],
          featured: true,
          status: 'published',
          showInStore: true,
          assignedArticleIds: [],
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ],
      offers: [
        {
          id: 'off-1',
          productId: 'aff-1',
          platformId: 'amazon',
          affiliateUrl: 'https://www.amazon.com/dp/B0TEST',
          currency: 'USD',
          isActive: true,
          displayOrder: 1,
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ],
      settings: DEFAULT_AFFILIATE_SETTINGS
    },
    sponsorshipData: {
      campaigns: [
        {
          id: 'camp-1',
          advertiserId: 'adv-1',
          advertiserName: 'Acme Labs',
          title: 'Acme Campaign',
          objective: 'Brand sponsorship',
          targetUrl: 'https://acme.example.com',
          status: 'active',
          startDate: '2026-01-01',
          endDate: '2027-01-01',
          associatedArticleIds: [],
          associatedProductIds: [],
          placementSlots: ['article-after-intro'],
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ],
      placements: [
        {
          id: 'plc-1',
          title: 'Acme Partner Card',
          campaignId: 'camp-1',
          advertiserId: 'adv-1',
          advertiserName: 'Acme Labs',
          slot: 'article-after-intro',
          headline: 'Acme Research Compute',
          summary: 'Summary',
          ctaText: 'Explore',
          targetUrl: 'https://acme.example.com',
          status: 'active',
          targetCategory: 'Technology',
          priority: 10,
          displayOrder: 1,
          startDate: '2026-01-01',
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z'
        }
      ],
      sponsoredProducts: [],
      settings: DEFAULT_SPONSORSHIP_SETTINGS
    },
    nowMs: baseMs
  });

  assert.equal(recs.recommendedArticles[0]?.id, 'art-tech');
  assert.equal(recs.affiliateRecommendations.length, 1);
  assert.equal(recs.sponsoredPlacements.length, 1);

  // 8. Admin Engagement Analytics breakdown
  const analytics = computeCommunityAnalytics({
    comments: [
      {
        id: 'c1',
        articleId: 'art-tech',
        articleSlug: 'tech',
        articleTitle: 'Optics',
        authorUid: 'u1',
        authorDisplayName: 'Alex',
        body: 'Great analysis',
        status: 'approved',
        createdAt: '2026-12-11T10:00:00Z',
        updatedAt: '2026-12-11T10:00:00Z'
      },
      {
        id: 'c2',
        articleId: 'art-tech',
        articleSlug: 'tech',
        articleTitle: 'Optics',
        authorUid: 'u2',
        authorDisplayName: 'Sam',
        body: 'Follow-up question',
        status: 'pending',
        createdAt: '2026-12-11T10:05:00Z',
        updatedAt: '2026-12-11T10:05:00Z'
      }
    ],
    subscribers: [
      {
        id: emailRes.emailHash,
        email: 'reader@example.com',
        emailHash: emailRes.emailHash,
        status: 'verified',
        verified: true,
        consentGranted: true,
        source: 'account',
        preferredTopics: ['Technology'],
        createdAt: '2026-12-11T10:00:00Z',
        updatedAt: '2026-12-11T10:00:00Z'
      },
      {
        id: 'b'.repeat(64),
        email: 'optedout@example.com',
        emailHash: 'b'.repeat(64),
        status: 'unsubscribed',
        verified: false,
        consentGranted: true,
        source: 'footer',
        preferredTopics: [],
        createdAt: '2026-12-11T10:00:00Z',
        updatedAt: '2026-12-11T10:00:00Z'
      }
    ],
    preferredCategoryLists: [['Technology', 'Business'], ['Technology']]
  });
  assert.equal(analytics.commentApprovalRatePct, 100);
  assert.equal(analytics.topDiscussedArticles[0]?.articleId, 'art-tech');
  assert.equal(analytics.newsletterBySource.find(s => s.source === 'account')?.count, 1);
  assert.equal(analytics.newsletterBySource.find(s => s.source === 'footer')?.count, 0);
  assert.equal(analytics.topReaderTopics[0]?.topic, 'Technology');
  assert.equal(analytics.topReaderTopics[0]?.readerCount, 2);

  console.log('[PASS] Phase 5 community, CSV safety, analytics, personalization & ad-isolation checks passed.');
}

runPhase5CommunityTests();
