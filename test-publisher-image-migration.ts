import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';

import {
  analyzeArticleImageSyncState,
  getArticleAssetKey,
  toAbsoluteArticleImageUrl,
  validateAndNormalizeArticleImageUrl
} from './src/utils/articleImages.js';
import { parseAndMapArticleJson } from './src/utils/articleJsonImport.js';
import {
  applyAuthorizedApproval,
  computeArticleRevisionHash,
  invalidateApprovalOnSubstantiveChange,
  validateEditorialApproval
} from './src/utils/editorialApproval.js';
import { buildRouteHeadMetadata, generateArticleSchema } from './src/utils/seo.js';
import { normalizeArticleRecord } from './src/services/storage.js';
import { FirebaseAdminService } from './src/services/firebase-admin.js';
import { SERPPreviewModal } from './src/components/SERPPreviewModal.js';
import { SEED_ARTICLES } from './src/data/seedArticles.js';
import { LIVE_ARTICLE_DRAFT_PATCHES } from './draft-updates/live-article-patches.js';
import { generateStaticSeoSite } from './scripts/build-static-seo.js';
import { Article } from './src/types/blog.js';

function signAsChiefAdmin(article: Article, reviewedAt = '2026-12-17T12:00:00Z'): Article {
  return applyAuthorizedApproval(
    { ...article, status: 'published' },
    {
      uid: 'uid-admin-ashfaq',
      email: 'ashfaqtayyab318@gmail.com',
      emailVerified: true,
      displayName: 'Ashfaq Tayyab',
      role: 'Chief Editorial Administrator',
      verifiedInAdmins: true
    },
    reviewedAt
  );
}

async function runPublisherImageMigrationTests() {
  console.log('=== EIRVAN PUBLISHER STUDIO IMAGE MIGRATION SUPPORT VERIFICATION ===\n');

  // ---------------------------------------------------------------------------
  // 1. Strict URL validation & canonical normalization
  // ---------------------------------------------------------------------------
  const absCanonical = validateAndNormalizeArticleImageUrl(
    '  https://eirvan.com/images/articles/web-hosting-provider-1200.jpg  '
  );
  assert.equal(absCanonical.valid, true);
  assert.equal(
    absCanonical.normalized,
    'https://eirvan.com/images/articles/web-hosting-provider-1200.jpg'
  );
  assert.equal(
    absCanonical.absoluteUrl,
    'https://eirvan.com/images/articles/web-hosting-provider-1200.jpg'
  );

  const absWwwCanonical = validateAndNormalizeArticleImageUrl(
    'https://www.eirvan.com/images/articles/ielts-band-score-1200.webp'
  );
  assert.equal(absWwwCanonical.valid, true);
  assert.equal(
    absWwwCanonical.normalized,
    'https://eirvan.com/images/articles/ielts-band-score-1200.webp'
  );

  const relArticles = validateAndNormalizeArticleImageUrl(
    '/images//articles/domain-name-vs-web-hosting-1200.webp'
  );
  assert.equal(relArticles.valid, true);
  assert.equal(relArticles.normalized, '/images/articles/domain-name-vs-web-hosting-1200.webp');
  assert.equal(
    relArticles.absoluteUrl,
    'https://eirvan.com/images/articles/domain-name-vs-web-hosting-1200.webp'
  );

  const relUploads = validateAndNormalizeArticleImageUrl('/uploads/media/2026/12/hero-photo.webp');
  assert.equal(relUploads.valid, true);
  assert.equal(relUploads.normalized, '/uploads/media/2026/12/hero-photo.webp');
  assert.equal(relUploads.absoluteUrl, 'https://eirvan.com/uploads/media/2026/12/hero-photo.webp');

  const clearedSocial = validateAndNormalizeArticleImageUrl('   ', { allowEmpty: true });
  assert.equal(clearedSocial.valid, true);
  assert.equal(clearedSocial.normalized, '');
  assert.equal(clearedSocial.absoluteUrl, '');

  const requiredFeaturedEmpty = validateAndNormalizeArticleImageUrl('   ', { allowEmpty: false });
  assert.equal(requiredFeaturedEmpty.valid, false);

  const invalidUrls = [
    'javascript:alert(1)',
    'JAVASCRIPT:fetch("//evil.test")',
    'data:image/png;base64,iVBORw0KGgo=',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'blob:https://eirvan.com/1234',
    'http://eirvan.com/images/articles/web-hosting-provider-1200.jpg',
    '//eirvan.com/images/articles/web-hosting-provider-1200.jpg',
    'https://evil.example/images/hack.jpg',
    'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTest',
    'https://eirvan.com/api/list.php',
    '/images/../protected-products/ebook.pdf',
    '/images/articles/%2e%2e/secret.jpg',
    'images/no-leading-slash.webp',
    '/images/articles/has space.webp',
    '/images/articles/xss"onload="alert(1).webp',
    'https://user:pass@eirvan.com/images/articles/a.webp',
    'https://eirvan.com:8443/images/articles/a.webp'
  ];

  for (const badUrl of invalidUrls) {
    const check = validateAndNormalizeArticleImageUrl(badUrl, { allowEmpty: true });
    assert.equal(check.valid, false, `Unsafe/malformed URL should be rejected: ${badUrl}`);

    await assert.rejects(
      FirebaseAdminService.saveArticle({
        ...SEED_ARTICLES[0],
        status: 'draft',
        featuredImage: badUrl
      }),
      /Editorial Gate Blocked: Invalid featuredImage URL/,
      `FirebaseAdminService.saveArticle must reject invalid featuredImage: ${badUrl}`
    );

    await assert.rejects(
      FirebaseAdminService.saveArticle({
        ...SEED_ARTICLES[0],
        status: 'draft',
        socialImage: badUrl
      }),
      /Editorial Gate Blocked: Invalid socialImage URL/,
      `FirebaseAdminService.saveArticle must reject invalid socialImage: ${badUrl}`
    );

    const jsonBadFeatured = parseAndMapArticleJson(
      JSON.stringify({
        title: 'Valid Headline For Security Test Article',
        category: 'Technology',
        summary: 'A concise valid summary for testing strict JSON image import validation checks.',
        contentHtml: '<h2>Context</h2><p>Body paragraph with enough detail for import validation.</p>',
        featuredImage: badUrl
      })
    );
    assert.equal(
      jsonBadFeatured.success,
      false,
      `JSON import must reject invalid featuredImage: ${badUrl}`
    );
  }
  console.log('[PASS] 1. URL validation, www canonicalization, slash normalization, and unsafe protocol rejection verified.');

  // ---------------------------------------------------------------------------
  // 2. Non-overwriting socialImage, Copy Featured Absolute URL, & Stale Warning
  // ---------------------------------------------------------------------------
  const legacyFeatured = '/uploads/media/2026/12/legacy-hero.jfif';
  const legacySocial = 'https://eirvan.com/uploads/media/2026/12/legacy-social.jfif';
  const newFeatured = '/images/articles/web-hosting-provider-1200.webp';

  // Changing featuredImage alone while keeping legacySocial flags divergence + stale after change
  const staleSync = analyzeArticleImageSyncState({
    featuredImage: newFeatured,
    socialImage: legacySocial,
    previousFeaturedImage: legacyFeatured,
    previousSocialImage: legacySocial
  });
  assert.equal(staleSync.isDivergent, true);
  assert.equal(staleSync.isStaleAfterFeaturedChange, true);
  assert.ok(
    staleSync.warningMessage && staleSync.warningMessage.includes('Featured Image changed'),
    'Must emit actionable warning when featuredImage changes while socialImage remains on old URL'
  );

  // Explicit copy of featuredImage absolute URL resolves divergence cleanly
  const copiedAbsoluteSocial = toAbsoluteArticleImageUrl(newFeatured);
  assert.equal(
    copiedAbsoluteSocial,
    'https://eirvan.com/images/articles/web-hosting-provider-1200.webp'
  );
  const alignedExact = analyzeArticleImageSyncState({
    featuredImage: newFeatured,
    socialImage: copiedAbsoluteSocial,
    previousFeaturedImage: legacyFeatured,
    previousSocialImage: legacySocial
  });
  assert.equal(alignedExact.isDivergent, false);
  assert.equal(alignedExact.isStaleAfterFeaturedChange, false);
  assert.equal(alignedExact.status, 'aligned');

  // Same stem (.webp hero + .jpg social) also counts as aligned
  const alignedJpgSocial = analyzeArticleImageSyncState({
    featuredImage: '/images/articles/web-hosting-provider-1200.webp',
    socialImage: 'https://eirvan.com/images/articles/web-hosting-provider-1200.jpg',
    previousFeaturedImage: legacyFeatured,
    previousSocialImage: legacySocial
  });
  assert.equal(alignedJpgSocial.isDivergent, false);
  assert.equal(alignedJpgSocial.status, 'aligned');
  assert.equal(
    getArticleAssetKey('https://eirvan.com/images/articles/web-hosting-provider-1200.jpg'),
    '/images/articles/web-hosting-provider'
  );

  // Independent custom socialImage pointing to a different asset works and surfaces non-stale custom notice
  const customOverride = analyzeArticleImageSyncState({
    featuredImage: '/images/articles/web-hosting-provider-1200.webp',
    socialImage: 'https://eirvan.com/images/articles/business-email-hosting-1200.jpg'
  });
  assert.equal(customOverride.isDivergent, true);
  assert.equal(customOverride.isStaleAfterFeaturedChange, false);

  // Empty socialImage resolves to clean fallback mode
  const emptyFallback = analyzeArticleImageSyncState({
    featuredImage: newFeatured,
    socialImage: ''
  });
  assert.equal(emptyFallback.status, 'fallback');
  assert.equal(emptyFallback.isDivergent, false);
  assert.equal(emptyFallback.warningMessage, null);

  // Verify AdminDashboard source structure (adjacent Social Image input, Copy button, no silent overwrites, Firebase deleteField)
  const adminSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/admin/AdminDashboard.tsx'),
    'utf8'
  );
  assert.ok(adminSrc.includes('id="editor-featured-image"'));
  assert.ok(adminSrc.includes('id="editor-social-image"'));
  assert.ok(adminSrc.includes('Copy Featured Absolute URL'));
  assert.equal(
    adminSrc.includes('socialImage: isDefaultSocial ? asset.url : prev.socialImage'),
    false,
    'Upload/media handlers must never silently overwrite existing socialImage'
  );

  const firebaseAdminSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/services/firebase-admin.ts'),
    'utf8'
  );
  assert.ok(
    firebaseAdminSrc.includes('hadSocialImagePreviously') &&
      firebaseAdminSrc.includes('socialImage: deleteField()'),
    'FirebaseAdminService.saveArticle must deleteField() cleared socialImage when updating an existing article'
  );
  console.log('[PASS] 2. Non-overwriting socialImage flow, explicit Copy Featured Absolute URL, stale detection, and deleteField() verified.');

  // ---------------------------------------------------------------------------
  // 3. Editorial approval invalidation, re-approval, and metadata preservation
  // ---------------------------------------------------------------------------
  const richlyPopulatedBase: Article = {
    ...SEED_ARTICLES[0],
    id: 'art-rich-migration-test',
    slug: 'rich-migration-test-article',
    featuredImage: '/images/editorial/about-library-1200.webp',
    socialImage: 'https://eirvan.com/images/editorial/about-library-1200.jpg',
    imageAlt: 'Initial editorial library photograph',
    views: 4821,
    reactions: { helpful: 42, fire: 17, insightful: 31 },
    editorialNotes: 'CONFIDENTIAL_MIGRATION_CHECKLIST_NOTE',
    affiliateSections: [
      {
        id: 'aff-sec-1',
        title: 'Recommended Benchmarks',
        placement: 'bottom',
        productIds: ['prod-workstation-1'],
        isEnabled: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z'
      }
    ],
    sponsorship: {
      enabled: true,
      campaignId: 'camp-1',
      advertiserId: 'adv-1',
      advertiserName: 'ACME Labs',
      disclosureLabel: 'Sponsored',
      updatedAt: '2026-12-01T00:00:00Z'
    },
    advertising: {
      excludeAll: false,
      excludedPlacementIds: ['ad-sidebar-1']
    }
  };

  const approvedOriginal = signAsChiefAdmin(richlyPopulatedBase, '2026-12-17T10:00:00Z');
  assert.equal(
    validateEditorialApproval(approvedOriginal, { nowMs: Date.parse('2026-12-17T10:05:00Z') }).valid,
    true
  );

  // Changes to featuredImage, socialImage, OR imageAlt MUST invalidate approval
  for (const mutation of [
    { ...approvedOriginal, featuredImage: '/images/articles/web-hosting-provider-1200.webp' },
    {
      ...approvedOriginal,
      socialImage: 'https://eirvan.com/images/articles/web-hosting-provider-1200.jpg'
    },
    {
      ...approvedOriginal,
      imageAlt: 'Updated accessible alt description for migrated hosting illustration'
    }
  ]) {
    assert.notEqual(
      computeArticleRevisionHash(mutation),
      approvedOriginal.reviewedRevisionHash,
      'Image/alt change must alter computeArticleRevisionHash'
    );
    const invalidated = invalidateApprovalOnSubstantiveChange(approvedOriginal, mutation);
    assert.equal(invalidated.status, 'in_review');
    assert.equal(invalidated.humanReviewed, false);
    assert.equal(invalidated.approval, undefined);

    await assert.rejects(
      FirebaseAdminService.saveArticle({ ...mutation, status: 'published' }, approvedOriginal),
      /Editorial Gate Blocked/,
      'Publishing stale image-edited article without re-approval must be blocked'
    );
  }

  // Migrate both featuredImage + socialImage + imageAlt, re-sign, and verify preservation of all unrelated fields
  const migratedDraft: Article = {
    ...approvedOriginal,
    featuredImage: '/images/articles/web-hosting-provider-1200.webp',
    socialImage: 'https://eirvan.com/images/articles/web-hosting-provider-1200.jpg',
    imageAlt: 'Enterprise server racks along an illuminated hosting data center aisle'
  };
  const invalidatedBeforeSign = invalidateApprovalOnSubstantiveChange(approvedOriginal, migratedDraft);
  assert.equal(invalidatedBeforeSign.status, 'in_review');

  const reapprovedMigrated = signAsChiefAdmin(invalidatedBeforeSign, '2026-12-17T12:10:00Z');
  assert.equal(reapprovedMigrated.status, 'published');
  assert.equal(reapprovedMigrated.humanReviewed, true);
  assert.equal(
    validateEditorialApproval(reapprovedMigrated, { nowMs: Date.parse('2026-12-17T12:15:00Z') }).valid,
    true
  );

  // Confirm all unrelated fields survived approval/normalization intact
  assert.equal(reapprovedMigrated.views, 4821);
  assert.deepEqual(reapprovedMigrated.reactions, { helpful: 42, fire: 17, insightful: 31 });
  assert.equal(reapprovedMigrated.editorialNotes, 'CONFIDENTIAL_MIGRATION_CHECKLIST_NOTE');
  assert.equal(reapprovedMigrated.sources?.length, SEED_ARTICLES[0].sources?.length);
  assert.equal(reapprovedMigrated.faqs?.length, SEED_ARTICLES[0].faqs?.length);
  assert.equal(reapprovedMigrated.affiliateSections?.[0]?.id, 'aff-sec-1');
  assert.equal(reapprovedMigrated.sponsorship?.advertiserName, 'ACME Labs');
  assert.deepEqual(reapprovedMigrated.advertising?.excludedPlacementIds, ['ad-sidebar-1']);

  const publicNormalized = normalizeArticleRecord(reapprovedMigrated);
  assert.equal('editorialNotes' in publicNormalized, false, 'Public normalizer still strips private notes');
  assert.equal(
    publicNormalized.socialImage,
    'https://eirvan.com/images/articles/web-hosting-provider-1200.jpg'
  );
  console.log('[PASS] 3. Approval invalidation, re-approval, and full metadata preservation verified.');

  // ---------------------------------------------------------------------------
  // 4. SERPPreviewModal & Static HTML / Metadata / Hygiene Verification
  // ---------------------------------------------------------------------------
  const serpHtml = renderToString(
    React.createElement(SERPPreviewModal, {
      article: reapprovedMigrated,
      allArticles: [reapprovedMigrated],
      onClose: () => {}
    })
  );
  assert.ok(serpHtml.includes('Featured Hero &amp; Social / Open Graph Image Metadata'));
  assert.ok(serpHtml.includes('https://eirvan.com/images/articles/web-hosting-provider-1200.webp'));
  assert.ok(serpHtml.includes('https://eirvan.com/images/articles/web-hosting-provider-1200.jpg'));

  const divergentSerpHtml = renderToString(
    React.createElement(SERPPreviewModal, {
      article: {
        ...reapprovedMigrated,
        socialImage: legacySocial
      },
      allArticles: [reapprovedMigrated],
      onClose: () => {}
    })
  );
  assert.ok(
    divergentSerpHtml.includes('Social Image points to a different asset than Featured Image')
  );

  // Build isolated 9-article site in os.tmpdir() mimicking post-migration output + verify exact kept=81 removed=90 hygiene
  assert.equal(LIVE_ARTICLE_DRAFT_PATCHES.length, 9);
  const isolatedOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eirvan-img-migration-test-'));
  try {
    const srcArticlesImgDir = path.join(process.cwd(), 'public', 'images', 'articles');
    const dstArticlesImgDir = path.join(isolatedOutDir, 'images', 'articles');
    fs.mkdirSync(dstArticlesImgDir, { recursive: true });
    for (const fileName of fs.readdirSync(srcArticlesImgDir)) {
      fs.copyFileSync(path.join(srcArticlesImgDir, fileName), path.join(dstArticlesImgDir, fileName));
    }

    const signedNineArticles: Article[] = LIVE_ARTICLE_DRAFT_PATCHES.map((patch, idx) => {
      const templateSeed = SEED_ARTICLES[idx % SEED_ARTICLES.length];
      const absSocialUrl = toAbsoluteArticleImageUrl(patch.proposedFields.socialImage);
      const art: Article = {
        ...templateSeed,
        id: patch.articleId,
        slug: patch.slug,
        title: `Migrated Article ${idx + 1}: ${patch.slug}`,
        metaTitle: `Migrated Article ${idx + 1}: ${patch.slug}`,
        metaDescription:
          'Verified post-migration metadata check covering first-party responsive featured images, Open Graph images, and JSON-LD output.',
        canonicalUrl: `https://eirvan.com/articles/${patch.slug}`,
        category: patch.category,
        topicCluster: patch.proposedFields.topicCluster,
        featuredImage: patch.proposedFields.featuredImage,
        socialImage: absSocialUrl,
        imageAlt: patch.proposedFields.imageAlt,
        publishedAt: `2026-12-0${(idx % 9) + 1}T10:00:00Z`,
        updatedAt: '2026-12-17T12:00:00Z'
      };
      return signAsChiefAdmin(art, '2026-12-17T12:00:00Z');
    });

    const minimalTemplateHtml =
      '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>Placeholder</title></head><body><div id="root"></div></body></html>';

    const buildSummary = await generateStaticSeoSite({
      outDir: isolatedOutDir,
      syncPublicDir: false,
      templateHtml: minimalTemplateHtml,
      articles: signedNineArticles,
      sourceLabel: 'isolated_9_migrated_articles_fixture'
    });

    assert.equal(buildSummary.publishedArticles.length, 9);
    assert.equal(
      buildSummary.imgPruneStats.kept,
      81,
      `Expected exact 81 kept responsive image variants for 9 migrated articles, got ${buildSummary.imgPruneStats.kept}`
    );
    assert.equal(
      buildSummary.imgPruneStats.removed,
      90,
      `Expected exact 90 removed draft image variants (art-001..art-010), got ${buildSummary.imgPruneStats.removed}`
    );

    for (const art of signedNineArticles) {
      const htmlPath = path.join(isolatedOutDir, 'articles', art.slug, 'index.html');
      assert.ok(fs.existsSync(htmlPath), `Missing prerendered article HTML: ${htmlPath}`);
      const html = fs.readFileSync(htmlPath, 'utf8');

      const expectedMeta = buildRouteHeadMetadata(
        {
          path: `/articles/${art.slug}`,
          pathname: `/articles/${art.slug}`,
          search: '',
          queryParams: {},
          routeType: 'article',
          param: art.slug
        },
        { article: art }
      );
      const expectedSchema = generateArticleSchema(art);
      const expectedHeroPreload = `https://eirvan.com${art.featuredImage}`;

      assert.ok(
        html.includes(`<meta property="og:image" content="${expectedMeta.ogImage}" />`),
        `og:image mismatch in ${art.slug}`
      );
      assert.ok(
        html.includes(`<meta name="twitter:image" content="${expectedMeta.ogImage}" />`),
        `twitter:image mismatch in ${art.slug}`
      );
      assert.ok(
        html.includes(`<link rel="preload" as="image" href="${expectedHeroPreload}"`),
        `hero preload href mismatch in ${art.slug}`
      );
      const jsonLdMatches = Array.from(
        html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)
      );
      const parsedSchemas = jsonLdMatches.map(m => JSON.parse(m[1]));
      const articleJsonLd = parsedSchemas.find(
        node => node && typeof node === 'object' && 'headline' in node
      ) as { image?: string[] } | undefined;
      assert.deepEqual(
        articleJsonLd?.image,
        (expectedSchema[0] as { image: string[] }).image,
        `JSON-LD Article.image mismatch in ${art.slug}`
      );
      assert.equal(html.includes('.jfif'), false, `Legacy .jfif must not appear in ${art.slug}`);
      assert.equal(
        html.includes('about-library-1200'),
        false,
        `Placeholder about-library-1200 must not appear in migrated ${art.slug}`
      );
    }
  } finally {
    fs.rmSync(isolatedOutDir, { recursive: true, force: true });
  }
  console.log('[PASS] 4. SERPPreviewModal, static HTML og:image / twitter:image / JSON-LD / preload, and kept=81 removed=90 hygiene verified.');
  console.log('\nALL PUBLISHER STUDIO IMAGE MIGRATION TESTS PASSED.');
}

runPublisherImageMigrationTests().catch(err => {
  console.error('[IMAGE MIGRATION TEST FAILURE]', err);
  process.exit(1);
});
