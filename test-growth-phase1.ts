import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';

import {
  buildRouteHeadMetadata,
  generateArticleSchema,
  getAuthorPersonSchema,
  getOptimizedImageUrl,
  getResponsiveImageSet
} from './src/utils/seo.js';
import {
  demoteEmbeddedH1Tags,
  sanitizeArticleHtml
} from './src/utils/sanitize.js';
import { generateSitemapXml } from './src/utils/sitemap.js';
import { AUTHORS, EDITORIAL_DESK_PROFILE } from './src/data/authors.js';
import { CATEGORY_HUBS } from './src/data/categories.js';
import { PUBLIC_SEED_ARTICLES } from './src/data/publicCatalog.js';
import { SEED_ARTICLES } from './src/data/seedArticles.js';
import {
  buildToolSandboxSrcDoc,
  normalizeArticleTools,
  validateInteractiveToolDraft
} from './src/utils/interactiveTools.js';
import {
  calculateIeltsResult,
  clampRawIeltsScore,
  createIeltsCalculatorTool,
  normalizeHalfStepBand,
  rawScoreToBandListening,
  rawScoreToBandReading,
  roundIeltsOverallBand
} from './src/utils/ieltsCalculator.js';
import { LIVE_ARTICLE_DRAFT_PATCHES } from './draft-updates/live-article-patches.js';
import { PrivacyPage } from './src/components/PrivacyPage.js';
import { Navbar } from './src/components/Navbar.js';
import { Footer } from './src/components/Footer.js';
import { LanguageProvider } from './src/i18n/LanguageContext.js';

function runGrowthPhase1Checks() {
  console.log('=== EIRVAN GROWTH PHASE 1 (P0 + P1 + P2) VERIFICATION ===\n');

  // 1. P0: Responsive image URL matching for local vs external vs brand paths
  const localRel = getResponsiveImageSet('/images/articles/web-hosting-provider-1200.webp');
  assert.equal(localRel.isLocalResponsive, true);
  assert.equal(localRel.fallbackSrc, '/images/articles/web-hosting-provider-800.jpg');
  assert.ok(localRel.webpSrcSet?.includes('/images/articles/web-hosting-provider-400.webp 400w'));
  assert.ok(localRel.avifSrcSet?.includes('/images/articles/web-hosting-provider-1200.avif 1200w'));

  const sameOriginAbs = getResponsiveImageSet('https://eirvan.com/images/articles/ielts-band-score-1200.webp');
  assert.equal(sameOriginAbs.isLocalResponsive, true);
  assert.ok(sameOriginAbs.webpSrcSet?.includes('/images/articles/ielts-band-score-800.webp 800w'));
  assert.equal(
    getOptimizedImageUrl('https://eirvan.com/images/articles/ielts-band-score-1200.webp', 800),
    'https://eirvan.com/images/articles/ielts-band-score-800.webp'
  );

  const wwwAbs = getResponsiveImageSet('https://www.eirvan.com/images/editorial/about-library-1200.webp');
  assert.equal(wwwAbs.isLocalResponsive, true);
  assert.ok(wwwAbs.webpSrcSet?.includes('/images/editorial/about-library-600.webp 600w'));

  const authorImg = getResponsiveImageSet('/images/authors/evelyn-vance-400.webp');
  assert.equal(authorImg.isLocalResponsive, true);
  assert.ok(authorImg.avifSrcSet?.includes('/images/authors/evelyn-vance-160.avif 160w'));

  const externalUrl = getResponsiveImageSet('https://images.unsplash.com/photo-12345');
  assert.equal(externalUrl.isLocalResponsive, false);
  assert.equal(externalUrl.fallbackSrc, 'https://images.unsplash.com/photo-12345?auto=format&fit=crop&w=1200&q=75&fm=webp');

  const genericExternal = getResponsiveImageSet('https://cdn.example.com/photo-12345.jpg');
  assert.equal(genericExternal.isLocalResponsive, false);
  assert.equal(genericExternal.fallbackSrc, 'https://cdn.example.com/photo-12345.jpg');

  const brandImg = getResponsiveImageSet('/images/brand/eirvan-icon-192.webp');
  assert.equal(brandImg.isLocalResponsive, false);

  // Verify all 81 replacement image variants (9 live articles x 3 widths x 3 formats) exist in public/images/articles/
  for (const stem of [
    'web-hosting-provider',
    'ielts-band-score',
    'spirituality-mindfulness',
    'online-courses-uk',
    'domain-name-vs-web-hosting',
    'ielts-speaking-descriptors',
    'free-online-courses-uk',
    'email-marketing-small-business',
    'business-email-hosting'
  ]) {
    for (const width of [400, 800, 1200]) {
      for (const ext of ['avif', 'webp', 'jpg']) {
        const assetPath = path.join(process.cwd(), 'public', 'images', 'articles', `${stem}-${width}.${ext}`);
        assert.ok(fs.existsSync(assetPath), `Missing responsive image asset: ${assetPath}`);
      }
    }
  }
  console.log('[PASS] 1. P0 local responsive image matching & 81 replacement asset files (9 stems x 3 widths x 3 formats) verified.');

  // 2. P0: H1 demotion & single-H1 sanitization
  const rawWithH1 = '<h1 id="intro"><strong>Main Title Inside Body</strong></h1><p>Paragraph text.</p><H1>Second</H1>';
  const demoted = demoteEmbeddedH1Tags(rawWithH1);
  assert.equal(demoted.includes('<h1'), false);
  assert.equal(demoted.includes('<H1'), false);
  assert.ok(demoted.includes('<h2 id="intro"><strong>Main Title Inside Body</strong></h2>'));
  assert.ok(demoted.includes('<h2>Second</h2>'));
  const sanitizedSsr = sanitizeArticleHtml(rawWithH1);
  assert.equal(/<h1\b/i.test(sanitizedSsr), false);
  console.log('[PASS] 2. P0 embedded <h1> demotion verified.');

  // 3. P0: PrivacyPage honest disclosure alignment
  const privacyHtml = renderToString(React.createElement(PrivacyPage, { onBackToHome: () => {} }));
  assert.equal(privacyHtml.includes('No Reader Accounts Required'), false, 'Legacy false privacy claim must not appear');
  assert.ok(privacyHtml.includes('Last Updated: December 12, 2026'));
  assert.ok(privacyHtml.includes('Firebase Authentication'));
  assert.ok(privacyHtml.includes('/api/newsletter.php'));
  assert.ok(privacyHtml.includes('privacy@eirvan.com'));
  console.log('[PASS] 3. P0 PrivacyPolicy honest disclosures verified.');

  // 4. P1: /tools & /store empty-index controls & sitemap parity
  const toolsEmpty = buildRouteHeadMetadata(
    { path: '/tools', pathname: '/tools', search: '', queryParams: {}, routeType: 'tools' },
    { toolCount: 0 }
  );
  assert.equal(toolsEmpty.robots, 'noindex, follow');
  const toolsPopulated = buildRouteHeadMetadata(
    { path: '/tools', pathname: '/tools', search: '', queryParams: {}, routeType: 'tools' },
    { toolCount: 1 }
  );
  assert.ok(toolsPopulated.robots.startsWith('index, follow'));

  const storeEmpty = buildRouteHeadMetadata(
    { path: '/store', pathname: '/store', search: '', queryParams: {}, routeType: 'products' },
    { storeItemCount: 0 }
  );
  assert.equal(storeEmpty.robots, 'noindex, follow');
  const storeAffiliateOnly = buildRouteHeadMetadata(
    { path: '/store', pathname: '/store', search: '', queryParams: {}, routeType: 'products' },
    { storeItemCount: 2, productCount: 0 }
  );
  assert.ok(storeAffiliateOnly.robots.startsWith('index, follow'));

  const emptySitemap = generateSitemapXml([]);
  assert.equal(emptySitemap.includes('/tools</loc>'), false);
  assert.equal(emptySitemap.includes('/store</loc>'), false);
  const affiliateStoreSitemap = generateSitemapXml([], { storeAffiliateCount: 1 });
  assert.ok(affiliateStoreSitemap.includes('https://eirvan.com/store</loc>'));
  console.log('[PASS] 4. P1 empty vs populated /tools & /store noindex/sitemap rules verified.');

  // 5. P1: Navigation hiding empty categories, removing Studio button from public navbar, preserving Footer /admin link
  const navHtml = renderToString(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Navbar, {
        currentCategory: 'all',
        onSelectCategory: () => {},
        onOpenAdmin: () => {},
        onOpenSearch: () => {},
        onOpenSubscribe: () => {},
        isAdminView: false,
        onGoHome: () => {},
        bookmarkCount: 0,
        onToggleBookmarksView: () => {},
        isBookmarksView: false,
        categoryArticleCounts: {
          technology: 1,
          business: 0,
          education: 2,
          lifestyle: 1,
          news: 0
        }
      })
    )
  );
  assert.ok(navHtml.includes('/category/technology'));
  assert.ok(navHtml.includes('/category/education'));
  assert.ok(navHtml.includes('/category/lifestyle'));
  assert.equal(navHtml.includes('/category/business'), false, 'Navbar must hide 0-article Business category');
  assert.equal(navHtml.includes('/category/news'), false, 'Navbar must hide 0-article News category');
  assert.equal(navHtml.includes('/admin'), false, 'Public Navbar must not expose /admin Studio button');

  const footerHtml = renderToString(
    React.createElement(
      LanguageProvider,
      null,
      React.createElement(Footer, {
        onSelectCategory: () => {},
        onOpenAdmin: () => {}
      })
    )
  );
  assert.ok(footerHtml.includes('href="/admin"'), 'Footer Publisher Studio link must remain accessible');
  assert.ok(footerHtml.includes('Practical, evidence-based guides, useful tools, and analytical explainers'));
  console.log('[PASS] 5. P1 Navbar category filtering, public Studio removal, and Footer accessibility verified.');

  // 6. P1 + P2: Collective Author Schema, Truthful Bios, and Free Product Schema
  const deskSchema = getAuthorPersonSchema(EDITORIAL_DESK_PROFILE);
  assert.equal(deskSchema['@type'], 'Organization');
  assert.equal('jobTitle' in deskSchema, false);

  for (const author of AUTHORS) {
    assert.equal(author.bio.includes('PhD'), false, `${author.slug} must not include fabricated PhD`);
    assert.equal(author.bio.includes('Stanford'), false, `${author.slug} must not claim unverified institution`);
    assert.equal(author.bio.includes('Harvard'), false, `${author.slug} must not claim unverified institution`);
    if (author.slug !== 'editorial-desk') {
      assert.equal(author.socialLinks.twitter, undefined, `${author.slug} must not reuse company Twitter URL`);
      assert.equal(author.socialLinks.linkedin, undefined, `${author.slug} must not reuse company LinkedIn URL`);
    }
  }
  assert.equal(CATEGORY_HUBS.length, 5);

  const sampleArticleSchema = generateArticleSchema({
    ...SEED_ARTICLES[0],
    author: { name: 'EIRVAN Editorial Desk', role: 'Editorial Staff', slug: 'editorial-desk' }
  });
  const mainNode = sampleArticleSchema[0] as Record<string, any>;
  assert.equal(mainNode.author['@type'], 'Organization');

  const freeProductMeta = buildRouteHeadMetadata(
    { path: '/store/free-checklist', pathname: '/store/free-checklist', search: '', queryParams: {}, routeType: 'product', param: 'free-checklist' },
    {
      product: {
        id: 'prod-free-1',
        slug: 'free-checklist',
        title: 'Free Hosting Checklist',
        shortDescription: 'Free interactive checklist',
        category: 'Technology',
        productType: 'checklist',
        accessType: 'free',
        price: 0,
        currency: 'USD',
        files: [
          {
            id: 'f1',
            fileName: 'checklist.pdf',
            label: 'PDF',
            format: 'pdf',
            mimeType: 'application/pdf',
            sizeBytes: 12000,
            isSample: false,
            isPrimary: true,
            uploadedAt: '2026-12-01T00:00:00Z'
          }
        ],
        status: 'published',
        isFeatured: false,
        publishedAt: '2026-12-01T00:00:00Z',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
        downloadCount: 0
      }
    }
  );
  assert.equal((freeProductMeta.schemas[0] as Record<string, any>).isAccessibleForFree, true);
  console.log('[PASS] 6. Collective Editorial Desk Organization schema & Free Product schema verified.');

  // 7. P1: IELTS Calculator methodology, edge boundaries, rounding, and sandbox compatibility
  assert.equal(rawScoreToBandListening(0), 0.0);
  assert.equal(rawScoreToBandListening(16), 5.0);
  assert.equal(rawScoreToBandListening(23), 6.0);
  assert.equal(rawScoreToBandListening(30), 7.0);
  assert.equal(rawScoreToBandListening(35), 8.0);
  assert.equal(rawScoreToBandListening(39), 9.0);
  assert.equal(rawScoreToBandListening(40), 9.0);

  assert.equal(rawScoreToBandReading(15, 'academic'), 5.0);
  assert.equal(rawScoreToBandReading(23, 'academic'), 6.0);
  assert.equal(rawScoreToBandReading(30, 'academic'), 7.0);
  assert.equal(rawScoreToBandReading(35, 'academic'), 8.0);
  assert.equal(rawScoreToBandReading(39, 'academic'), 9.0);

  assert.equal(rawScoreToBandReading(23, 'general-training'), 5.0);
  assert.equal(rawScoreToBandReading(30, 'general-training'), 6.0);
  assert.equal(rawScoreToBandReading(34, 'general-training'), 7.0);
  assert.equal(rawScoreToBandReading(37, 'general-training'), 8.0);
  assert.equal(rawScoreToBandReading(40, 'general-training'), 9.0);

  assert.equal(roundIeltsOverallBand(6.125).overall, 6.0);
  assert.equal(roundIeltsOverallBand(6.25).overall, 6.5);
  assert.equal(roundIeltsOverallBand(6.375).overall, 6.5);
  assert.equal(roundIeltsOverallBand(6.5).overall, 6.5);
  assert.equal(roundIeltsOverallBand(6.625).overall, 6.5);
  assert.equal(roundIeltsOverallBand(6.75).overall, 7.0);
  assert.equal(roundIeltsOverallBand(6.875).overall, 7.0);

  const exactTest1 = calculateIeltsResult({
    mode: 'band',
    testType: 'academic',
    listening: 6.5,
    reading: 6.5,
    writing: 6.0,
    speaking: 6.0,
    targetOverall: 6.5,
    targetMinimumSkill: 6.0
  });
  assert.equal(exactTest1.arithmeticMean, 6.25);
  assert.equal(exactTest1.overallBand, 6.5);
  assert.equal(exactTest1.meetsTarget, true);

  const exactTest2 = calculateIeltsResult({
    mode: 'band',
    testType: 'academic',
    listening: 7.0,
    reading: 7.0,
    writing: 6.5,
    speaking: 6.5,
    targetOverall: 7.0,
    targetMinimumSkill: 7.0
  });
  assert.equal(exactTest2.arithmeticMean, 6.75);
  assert.equal(exactTest2.overallBand, 7.0);
  assert.equal(exactTest2.meetsTarget, false, 'Target check must enforce per-skill floor even when Overall meets 7.0');

  assert.equal(clampRawIeltsScore(55), 40);
  assert.equal(clampRawIeltsScore(-3), 0);
  assert.equal(normalizeHalfStepBand(11), 9.0);

  const calcTool = createIeltsCalculatorTool();
  assert.equal(validateInteractiveToolDraft(calcTool).length, 0, 'IELTS calculator tool must pass draft validation');
  const normalizedTools = normalizeArticleTools([calcTool]);
  assert.equal(normalizedTools.length, 1);
  const srcDoc = buildToolSandboxSrcDoc(normalizedTools[0], 'test-token-1');
  assert.ok(srcDoc.includes("connect-src 'none'"));
  assert.ok(srcDoc.includes('IELTS Band Score Calculator'));
  assert.ok(srcDoc.includes('out-input-feedback'), 'IELTS calculator must expose live invalid/boundary input feedback element');
  assert.ok(srcDoc.includes('Academic Reading') && srcDoc.includes('General Training'));
  assert.ok(srcDoc.includes('no /40 raw score'), 'Writing & Speaking must explain examiner scoring vs raw tables');
  console.log('[PASS] 7. IELTS Calculator conversions, rounding rules (.25/.75), UX feedback & sandbox verified.');

  // 8. Non-destructive local draft patches verification (all 9 live articles; must NOT leak to dist/ or publicCatalog)
  assert.equal(PUBLIC_SEED_ARTICLES.length, 0);
  assert.equal(SEED_ARTICLES.length, 10, '10 existing seed articles must remain intact');
  assert.equal(LIVE_ARTICLE_DRAFT_PATCHES.length, 9, 'All 9 live published articles must have local draft patches');
  const patchIdSet = new Set(LIVE_ARTICLE_DRAFT_PATCHES.map(p => p.articleId));
  for (const patch of LIVE_ARTICLE_DRAFT_PATCHES) {
    assert.ok(patch.proposedFields.featuredImage.startsWith('/images/articles/'));
    assert.ok(patch.proposedFields.imageAlt.length > 20, `${patch.slug} must have descriptive imageAlt`);
    const heroRel = patch.proposedFields.featuredImage.replace(/^\//, '');
    assert.ok(fs.existsSync(path.join(process.cwd(), 'public', heroRel)), `Missing patch hero asset: ${heroRel}`);
    for (const relId of patch.proposedFields.relatedArticleIds) {
      assert.ok(patchIdSet.has(relId), `Patch ${patch.slug} references unknown relatedArticleId ${relId}`);
    }
  }
  const ieltsPatch = LIVE_ARTICLE_DRAFT_PATCHES.find(p => p.articleId === 'art-1796323250162')!;
  assert.equal(ieltsPatch.proposedFields.tools?.[0].id, 'ielts-band-score-calculator');
  assert.equal(ieltsPatch.proposedFields.topicCluster, 'IELTS Preparation & Scoring');
  const ukPatch = LIVE_ARTICLE_DRAFT_PATCHES.find(p => p.articleId === 'art-1795198003137')!;
  assert.equal(ukPatch.proposedFields.topicCluster, 'Online Courses & Certifications');
  const emailPatch = LIVE_ARTICLE_DRAFT_PATCHES.find(p => p.articleId === 'art-1797099587530')!;
  assert.equal(emailPatch.proposedFields.topicCluster, 'Digital Marketing & Business Email');

  // Verify spirituality article patch converts all 4 plain-text reference URLs into semantic external links
  const spiritualityPatch = LIVE_ARTICLE_DRAFT_PATCHES.find(p => p.articleId === 'art-1795943083316')!;
  assert.ok(
    spiritualityPatch.proposedBodyReplacements && spiritualityPatch.proposedBodyReplacements.length === 1,
    'Spirituality patch must include exact reference link replacement'
  );
  const spRep = spiritualityPatch.proposedBodyReplacements[0];
  const expectedRefUrls = [
    'https://pmc.ncbi.nlm.nih.gov/articles/PMC8462234/',
    'https://www.wpanet.org/',
    'https://www.ptsd.va.gov/professional/treat/care/spirituality_trauma.asp',
    'https://www.who.int/tools/whoqol'
  ];
  for (const url of expectedRefUrls) {
    assert.ok(spRep.findHtml.includes(`<p>${url}</p>`), `Expected legacy plain-text <p>${url}</p> in findHtml`);
    const escapedUrl = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const anchorRegex = new RegExp(
      `<a\\s+href="${escapedUrl}"[^>]*rel="[^"]*noopener[^"]*noreferrer[^"]*"[^>]*>([^<]+)<\\/a>`,
      'i'
    );
    const match = spRep.replaceHtml.match(anchorRegex);
    assert.ok(match, `Expected semantic <a> link with rel="noopener noreferrer" for ${url}`);
    assert.ok(
      match[1].trim().length > 10 && !match[1].trim().startsWith('http'),
      `Expected descriptive non-URL anchor text for ${url}, got "${match[1]}"`
    );
  }
  const strippedAnchorReplace = spRep.replaceHtml.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, '').replace(/\bhref="[^"]*"/gi, '');
  assert.equal(/https?:\/\//i.test(strippedAnchorReplace), false, 'No bare plain-text URLs may remain in replaceHtml');
  const sanitizedRefHtml = sanitizeArticleHtml(spRep.replaceHtml);
  for (const url of expectedRefUrls) {
    assert.ok(sanitizedRefHtml.includes(`href="${url}"`), `Sanitized HTML must retain reference link ${url}`);
  }

  const distArticlesDir = path.join(process.cwd(), 'dist', 'articles');
  if (fs.existsSync(distArticlesDir)) {
    for (const entry of fs.readdirSync(distArticlesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const html = fs.readFileSync(path.join(distArticlesDir, entry.name, 'index.html'), 'utf8');
      const h1Matches = html.match(/<h1\b/gi) || [];
      assert.equal(h1Matches.length, 1, `Built dist/articles/${entry.name}/index.html must contain exactly 1 <h1> (found ${h1Matches.length})`);
    }
  }
  console.log('[PASS] 8. Local draft update package & built dist/ article single-H1 invariant verified.\n');
  console.log('ALL GROWTH PHASE 1 CHECKS PASSED.');
}

runGrowthPhase1Checks();
