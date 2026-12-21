import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SEED_ARTICLES } from './src/data/seedArticles.js';
import { PUBLIC_SEED_ARTICLES } from './src/data/publicCatalog.js';
import { AUTHORS } from './src/data/authors.js';
import { CATEGORY_HUBS, normalizeCategoryName } from './src/data/categories.js';
import { parseRoute, getArticlePath } from './src/utils/router.js';
import {
  buildRouteHeadMetadata,
  generateArticleSchema,
  getOptimizedImageUrl,
  getWebSiteSchema,
  isIndexableRobotsDirective,
  isPublicIndexableArticle,
  isPublicPublishedArticle,
  remediateLegacyExternalImageUrl
} from './src/utils/seo.js';
import { auditArticleSEO } from './src/utils/seoAudit.js';
import { generateSitemapXml } from './src/utils/sitemap.js';
import { generateRSSFeed } from './src/utils/rss.js';
import { validateAndNormalizeArticleImageUrl } from './src/utils/articleImages.js';
import { FirebaseAdminService } from './src/services/firebase-admin.js';
import { normalizeArticleRecord } from './src/services/storage.js';
import { reconcileArticleCatalog } from './src/utils/reconcileCatalog.js';
import {
  applyAuthorizedApproval,
  computeArticleRevisionHash,
  invalidateApprovalOnSubstantiveChange,
  validateEditorialApproval
} from './src/utils/editorialApproval.js';
import { generateStaticSeoSite } from './scripts/build-static-seo.js';
import { extractPublicToolsDirectoryEntries } from './src/utils/interactiveTools.js';

const DIST_DIR = path.join(process.cwd(), 'dist');
const PUBLIC_DIR = path.join(process.cwd(), 'public');
const EXPECTED_GSC_TOKEN = '2FXIRjx9IQVyHM4q5jOs7ORKPBpVVwRL3NjSBxP5ZXQ';
const TRUST_STATIC_ROUTES = [
  'about',
  'editorial-policy',
  'corrections-policy',
  'contact',
  'advertise',
  'privacy',
  'terms'
] as const;

function walkDir(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkDir(fullPath));
    } else {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Deterministic simulator for our generated .htaccess rewrite rules
 * honoring DirectorySlash Off and Apache [R=301,L] / [L] evaluation order.
 */
function simulateHtaccessRequest(
  htaccessContent: string,
  methodUrl: string
): { status: number; location?: string; servedFile?: string } {
  const parsed = new URL(methodUrl);
  const host = parsed.host.toLowerCase();
  const isHttps = parsed.protocol === 'https:';
  const relPath = parsed.pathname.replace(/^\/+/, '');

  const lines = htaccessContent
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'));

  assert.ok(lines.includes('DirectorySlash Off'), '.htaccess must explicitly disable mod_dir DirectorySlash');

  const resolveDistFile = (p: string): boolean => {
    const clean = p.replace(/^\/+/, '');
    if (!clean) return false;
    const candidate = path.join(DIST_DIR, clean);
    return fs.existsSync(candidate) && fs.statSync(candidate).isFile();
  };

  const resolveDistDir = (p: string): boolean => {
    const clean = p.replace(/^\/+|\/+$/g, '');
    const candidate = path.join(DIST_DIR, clean);
    return fs.existsSync(candidate) && fs.statSync(candidate).isDirectory();
  };

  if (host === 'www.eirvan.com') {
    return { status: 301, location: `https://eirvan.com/${relPath}` };
  }
  if (!isHttps && host === 'eirvan.com') {
    return { status: 301, location: `https://eirvan.com/${relPath}` };
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith('RewriteRule ')) continue;

    const conds: string[] = [];
    let j = i - 1;
    while (j >= 0 && lines[j].startsWith('RewriteCond ')) {
      conds.unshift(lines[j]);
      j--;
    }

    if (conds.some(c => c.includes('%{HTTP_HOST}') || c.includes('%{HTTPS}'))) {
      continue;
    }

    const match = line.match(/^RewriteRule\s+(\S+)\s+(\S+)(?:\s+\[([^\]]+)\])?$/);
    if (!match) continue;
    const [, pattern, target, flags = ''] = match;

    let condsOk = true;
    for (const c of conds) {
      if (c.includes('%{REQUEST_FILENAME} !-f')) {
        if (resolveDistFile(relPath)) condsOk = false;
      } else if (c.includes('%{REQUEST_FILENAME} -f')) {
        if (!resolveDistFile(relPath)) condsOk = false;
      } else if (c.includes('%{REQUEST_FILENAME} -d')) {
        if (!resolveDistDir(relPath)) condsOk = false;
      } else if (c.includes('%{REQUEST_FILENAME}/index.html !-f')) {
        const cleanDir = relPath.replace(/\/+$/, '');
        if (resolveDistFile(`${cleanDir}/index.html`)) condsOk = false;
      } else if (c.includes('%{REQUEST_FILENAME}/index.html -f')) {
        const cleanDir = relPath.replace(/\/+$/, '');
        if (!resolveDistFile(`${cleanDir}/index.html`)) condsOk = false;
      }
    }
    if (!condsOk) continue;

    const regex = new RegExp(pattern);
    const rxMatch = relPath.match(regex);
    if (!rxMatch) continue;

    const expandedTarget = target.replace(/\$(\d+)/g, (_, idx) => rxMatch[Number(idx)] ?? '');

    if (flags.split(',').includes('F')) {
      return { status: 403 };
    }

    if (flags.includes('R=301')) {
      return {
        status: 301,
        location: expandedTarget.startsWith('http')
          ? expandedTarget
          : `https://eirvan.com${expandedTarget.startsWith('/') ? '' : '/'}${expandedTarget}`
      };
    }

    if (target === '-') {
      return { status: 200, servedFile: relPath };
    }

    return { status: 200, servedFile: expandedTarget.replace(/^\/+/, '') };
  }

  return { status: 404, servedFile: '404.html' };
}

function signTestArticle(article: (typeof SEED_ARTICLES)[number]) {
  return applyAuthorizedApproval(
    {
      ...article,
      status: 'published' as const
    },
    {
      uid: 'uid-admin-ashfaq',
      email: 'ashfaqtayyab318@gmail.com',
      emailVerified: true,
      displayName: 'Ashfaq Tayyab',
      role: 'Chief Editorial Administrator',
      verifiedInAdmins: true
    },
    '2026-11-13T12:00:00Z'
  );
}

async function runSeoVerification() {
  console.log('=== EIRVAN PHASE 3D PUBLIC RELEASE ISOLATION, GOVERNANCE & SEO VERIFICATION ===\n');

  assert.ok(fs.existsSync(DIST_DIR), 'dist/ directory must exist (run npm run build first)');

  // 1. Verify Public Client Catalog Is Empty & All 10 Candidate Seeds Are Honestly Unapproved + Source-Reconciled
  assert.equal(PUBLIC_SEED_ARTICLES.length, 0, 'Client publicCatalog must ship ZERO unapproved seed articles');
  assert.equal(SEED_ARTICLES.length, 10, 'Editorial seed catalog must retain 10 candidate articles for internal staging/reconciliation');

  for (const seed of SEED_ARTICLES) {
    assert.equal(seed.status, 'in_review', `${seed.id} must remain in_review until authorized human approval`);
    assert.equal(seed.aiAssisted, true, `${seed.id} must honestly preserve aiAssisted: true`);
    assert.equal(seed.humanReviewed, false, `${seed.id} must NOT spoof humanReviewed: true`);
    assert.equal(seed.reviewer, undefined, `${seed.id} must NOT contain invented reviewer identity`);
    assert.equal(seed.reviewedAt, undefined, `${seed.id} must NOT contain invented reviewedAt timestamp`);
    assert.equal(seed.approval, undefined, `${seed.id} must NOT contain unverified approval block`);
    assert.equal(isPublicPublishedArticle(seed), false, `${seed.id} must not evaluate as public published`);
    assert.equal(isPublicIndexableArticle(seed), false, `${seed.id} must not evaluate as public indexable`);

    for (const src of seed.sources || []) {
      assert.equal(src.accessedAt, '2026-11-13', `${seed.id} source "${src.title}" must keep accessedAt separate`);
      if (src.dateStatus === 'undated-evergreen') {
        assert.equal(src.publishedDate, undefined, `${seed.id} undated evergreen source "${src.title}" must omit invented publishedDate`);
        assert.equal(src.year, undefined, `${seed.id} undated evergreen source "${src.title}" must omit invented year`);
      } else {
        assert.ok(src.publishedDate && /^\d{4}-\d{2}-\d{2}$/.test(src.publishedDate), `${seed.id} source "${src.title}" must record primary YYYY-MM-DD publishedDate`);
      }
    }
  }

  // Verify Factual Resolutions in Revised art-007, art-008, art-009, art-010 Source Data
  const art007 = SEED_ARTICLES.find(a => a.id === 'art-007')!;
  for (const doi of [
    'https://doi.org/10.1126/science.275.5306.1593',
    'https://doi.org/10.1038/nrn.2016.57',
    'https://doi.org/10.1016/j.obhdp.2009.04.002',
    'https://doi.org/10.1145/1357054.1357072',
    'https://doi.org/10.1086/691462'
  ]) {
    assert.ok(art007.contentHtml.includes(doi) || art007.sources?.some(s => s.url === doi), `art-007 missing verified citation ${doi}`);
  }
  assert.ok(art007.contentHtml.includes('ADHD') && art007.contentHtml.includes('pharmacological sense'), 'art-007 must preserve non-medical boundary');
  assert.ok(art007.previousSlugs?.includes('dopamine-baseline-neuroscience-flow-state-architecture'), 'art-007 must preserve previousSlug');

  const art008 = SEED_ARTICLES.find(a => a.id === 'art-008')!;
  assert.equal(art008.contentHtml.includes('hepatic hepatocyte'), false, 'art-008 must not repeat "hepatic hepatocyte"');
  assert.ok(art008.contentHtml.includes('hepatocyte') && art008.contentHtml.includes('KRAB') && art008.contentHtml.includes('DNMT3A-DNMT3L') && art008.contentHtml.includes('TET1'));
  assert.ok(art008.sources?.some(s => s.url === 'https://doi.org/10.1016/j.cell.2021.03.025' && s.publishedDate === '2021-04-09'));
  assert.ok(art008.sources?.some(s => s.url === 'https://doi.org/10.1038/s43587-023-00539-2' && s.publishedDate === '2023-12-15'));
  assert.ok(art008.sources?.some(s => s.url === 'https://doi.org/10.1016/j.cell.2016.11.052' && s.publishedDate === '2016-12-15'));

  const art009 = SEED_ARTICLES.find(a => a.id === 'art-009')!;
  assert.equal(art009.contentHtml.includes('twelve HBM stacks'), false, 'art-009 must remove unverified twelve HBM stacks claim');
  assert.ok(art009.sources?.some(s => s.url === 'https://ec.europa.eu/commission/presscorner/detail/en/ip_24_4287'), 'art-009 must use verified EC ip_24_4287 URL');
  for (const needle of ['CoWoS-S', 'CoWoS-L', 'EMIB', 'Amkor', '$407 million', 'end of 2027', 'mid-2027', 'early 2028', 'not yet operational', 'Dresden', 'EUR 5 billion', 'Kumamoto']) {
    assert.ok(art009.contentHtml.includes(needle), `art-009 missing reconciled fact: ${needle}`);
  }

  const art010 = SEED_ARTICLES.find(a => a.id === 'art-010')!;
  assert.equal(art010.contentHtml.includes('80% of available operational hours'), false, 'art-010 must remove unverified 80% hours claim');
  assert.equal(art010.contentHtml.includes('sifma.org/'), false, 'art-010 must cite DTCC after-action URL');
  assert.ok(art010.contentHtml.includes('scheduled future transition date of October 11, 2027'), 'art-010 must describe Oct 11, 2027 as a scheduled future transition');
  assert.ok(art010.contentHtml.includes('no numerical affirmation-percentage safe harbor'), 'art-010 must clarify Rule 15c6-2 has no numerical safe harbor');
  for (const srcUrl of [
    'https://www.sec.gov/files/rules/final/2023/34-96930.pdf',
    'https://www.dtcc.com/news/2024/september/12/sifma-ici-and-dtcc-release-t1-after-action-report',
    'https://www.esma.europa.eu/press-news/esma-news/esma-proposes-move-t1-october-2027',
    'https://www.gov.uk/government/publications/accelerated-settlement-t1',
    'https://www.fca.org.uk/news/statements/final-report-accelerated-settlement-taskforce-uk-markets-move-t1'
  ]) {
    assert.ok(art010.sources?.some(s => s.url === srcUrl), `art-010 missing verified source ${srcUrl}`);
  }
  console.log('[PASS] 1. Public seed isolation (0 client seeds), evergreen source date separation, and Phase 3D factual checks verified.');

  // 2. Strict Zero-Leakage & Structural Audit on Built dist/ (Catalog-Count Agnostic)
  const allDistFiles = walkDir(DIST_DIR);
  const forbiddenExtensions = allDistFiles.filter(
    f => /\.(tsx?|env|pem|key)$/.test(f) || ['server.js', '_headers', '_redirects'].includes(path.basename(f))
  );
  assert.equal(forbiddenExtensions.length, 0, `Forbidden source/map/sidecar/secret files in dist/: ${forbiddenExtensions.join(', ')}`);

  const distArticlesDir = path.join(DIST_DIR, 'articles');
  const distArticleSlugs = fs.existsSync(distArticlesDir)
    ? fs.readdirSync(distArticlesDir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
    : [];

  const textFiles = allDistFiles.filter(f => /\.(html|js|css|json|xml|txt|webmanifest)$/.test(f) || path.basename(f) === '.htaccess');
  for (const tf of textFiles) {
    const content = fs.readFileSync(tf, 'utf8');
    const rel = path.relative(DIST_DIR, tf);

    assert.equal(
      content.includes('BEGIN PRIVATE KEY') || content.includes('GEMINI_API_KEY') || content.includes('FIREBASE_PRIVATE_KEY'),
      false,
      `Potential secret leaked in dist/${rel}`
    );
    for (const seed of SEED_ARTICLES) {
      assert.equal(content.includes(seed.slug), false, `Unapproved draft slug "${seed.slug}" leaked in dist/${rel}`);
      assert.equal(content.includes(seed.title), false, `Unapproved draft title "${seed.title}" leaked in dist/${rel}`);
      for (const prevSlug of seed.previousSlugs || []) {
        assert.equal(content.includes(prevSlug), false, `Unapproved previousSlug "${prevSlug}" leaked in dist/${rel}`);
      }
    }
    if (/\.(html|xml|json|txt)$/.test(tf)) {
      assert.equal(content.includes('editorialNotes'), false, `Private editorialNotes leaked in public static artifact dist/${rel}`);
    }
  }

  for (const slug of distArticleSlugs) {
    const artHtmlPath = path.join(distArticlesDir, slug, 'index.html');
    assert.ok(fs.existsSync(artHtmlPath), `Missing index.html for built dist/articles/${slug}`);
    const artHtml = fs.readFileSync(artHtmlPath, 'utf8');
    assert.ok(artHtml.includes(`<link rel="canonical" href="https://eirvan.com/articles/${slug}"`), `Built article ${slug} missing canonical`);
    assert.ok(artHtml.includes('<h1'), `Built article ${slug} missing visible H1`);
    assert.equal(artHtml.includes('SearchAction'), false, `Built article ${slug} must not emit SearchAction`);
    assert.equal(artHtml.includes('FAQPage'), false, `Built article ${slug} must not emit FAQPage schema`);
  }
  console.log(`[PASS] 2. Strict dist/ filesystem scan passed across ${allDistFiles.length} files (${distArticleSlugs.length} live approved articles, 0 unapproved seed/secret leaks).`);

  // 3. Built dist/ Metadata, Discovery Artifacts & Apache Cache Header Order
  const homeHtml = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
  assert.ok(homeHtml.includes('<h1'), 'Homepage must render visible H1 without JS');
  assert.ok(homeHtml.includes('<link rel="canonical" href="https://eirvan.com"'), 'Homepage canonical must match https://eirvan.com');
  assert.ok(homeHtml.includes(EXPECTED_GSC_TOKEN), 'Homepage must preserve Google Search Console verification tag');
  assert.ok(homeHtml.includes('"@type": "Organization"') && homeHtml.includes('"@type": "WebSite"'));
  assert.equal(homeHtml.includes('SearchAction'), false, 'Homepage must NOT emit deprecated SearchAction schema');
  if (distArticleSlugs.length === 0) {
    assert.ok(homeHtml.includes('<meta name="robots" content="noindex, follow"'), 'Empty homepage MUST carry noindex, follow');
    assert.equal(homeHtml.includes('href="/articles/'), false, 'Empty homepage must NOT expose /articles/ links');
  } else {
    assert.ok(homeHtml.includes('<meta name="robots" content="index, follow'), 'Populated homepage MUST carry index, follow');
  }

  for (const staticRoute of TRUST_STATIC_ROUTES) {
    const pFile = path.join(DIST_DIR, staticRoute, 'index.html');
    assert.ok(fs.existsSync(pFile), `Missing static HTML for /${staticRoute}`);
    const html = fs.readFileSync(pFile, 'utf8');
    assert.ok(html.includes('<meta name="robots" content="index, follow'), `Trust page /${staticRoute} must remain index, follow`);
    assert.ok(html.includes(`https://eirvan.com/${staticRoute}`), `Trust page /${staticRoute} missing canonical`);
  }

  for (const dirRoute of ['tools', 'store'] as const) {
    const pFile = path.join(DIST_DIR, dirRoute, 'index.html');
    assert.ok(fs.existsSync(pFile), `Missing static HTML for /${dirRoute}`);
    const html = fs.readFileSync(pFile, 'utf8');
    assert.ok(html.includes(`https://eirvan.com/${dirRoute}`), `Directory page /${dirRoute} missing canonical`);
  }

  const notFoundHtml = fs.readFileSync(path.join(DIST_DIR, '404.html'), 'utf8');
  assert.ok(notFoundHtml.includes('content="noindex, follow"'), '404.html must carry noindex, follow directive');
  assert.ok(notFoundHtml.includes('<title>Page Not Found (404) | EIRVAN</title>'), '404.html must carry dedicated 404 title');

  const sitemapXml = fs.readFileSync(path.join(DIST_DIR, 'sitemap.xml'), 'utf8');
  const rssXml = fs.readFileSync(path.join(DIST_DIR, 'rss.xml'), 'utf8');
  const feedXml = fs.readFileSync(path.join(DIST_DIR, 'feed.xml'), 'utf8');
  const robotsTxt = fs.readFileSync(path.join(DIST_DIR, 'robots.txt'), 'utf8');
  const llmsTxt = fs.readFileSync(path.join(DIST_DIR, 'llms.txt'), 'utf8');
  const wellKnownLlmsTxt = fs.readFileSync(path.join(DIST_DIR, '.well-known', 'llms.txt'), 'utf8');
  const ardJson = JSON.parse(fs.readFileSync(path.join(DIST_DIR, '.well-known', 'ard.json'), 'utf8'));
  const aiCatalogJson = JSON.parse(fs.readFileSync(path.join(DIST_DIR, '.well-known', 'ai-catalog.json'), 'utf8'));
  const htaccess = fs.readFileSync(path.join(DIST_DIR, '.htaccess'), 'utf8');

  assert.equal(rssXml, feedXml, 'rss.xml and feed.xml must be identical');
  assert.equal(llmsTxt, wellKnownLlmsTxt, 'llms.txt and .well-known/llms.txt must be identical');
  assert.ok(robotsTxt.includes('Sitemap: https://eirvan.com/sitemap.xml') && robotsTxt.includes('Disallow: /admin'));
  assert.equal(ardJson.specVersion, '1.0');
  assert.ok(Array.isArray(ardJson.entries) && ardJson.entries.length >= 2, 'ARD manifest must contain entries');
  const ardUrnPattern = /^urn:air:[a-zA-Z0-9.-]+(:[a-zA-Z0-9._-]+)+$/;
  for (const entry of ardJson.entries) {
    assert.match(
      entry.identifier,
      ardUrnPattern,
      `ARD entry identifier "${entry.identifier}" must match urn:air URN pattern`
    );
    assert.ok(
      Array.isArray(entry.representativeQueries) && entry.representativeQueries.length >= 2,
      `ARD entry "${entry.identifier}" must define representativeQueries for semantic discovery`
    );
    for (const q of entry.representativeQueries) {
      assert.ok(typeof q === 'string' && q.trim().length > 0, 'ARD representativeQuery must be a non-empty string');
    }
  }
  assert.deepEqual(ardJson, aiCatalogJson, '.well-known/ard.json and .well-known/ai-catalog.json must match');

  // Verify every sitemap <loc> resolves cleanly in dist/
  const locMatches = [...sitemapXml.matchAll(/<loc>(https:\/\/eirvan\.com[^<]*)<\/loc>/g)].map(m => m[1]);
  assert.ok(locMatches.length >= TRUST_STATIC_ROUTES.length);
  for (const loc of locMatches) {
    const pathname = new URL(loc).pathname.replace(/^\/+/, '');
    const expectedHtml = pathname ? path.join(DIST_DIR, pathname, 'index.html') : path.join(DIST_DIR, 'index.html');
    assert.ok(fs.existsSync(expectedHtml), `Sitemap <loc> ${loc} has no corresponding dist file (${expectedHtml})`);
  }

  // Verify .htaccess sw.js no-cache rule is placed AFTER generic .js immutable cache rule
  const swCachePos = htaccess.indexOf('(sw\\.js|registerSW\\.js|manifest\\.webmanifest)');
  const immutableJsPos = htaccess.indexOf('\\.(js|css|avif|webp|png|jpg|jpeg|jfif|gif|svg|ico|woff|woff2)$');
  assert.ok(swCachePos > -1 && immutableJsPos > -1 && swCachePos > immutableJsPos, '.htaccess must place sw.js no-cache block AFTER generic .js immutable block');
  console.log('[PASS] 3. Live dist/ structural audit, sitemap URL correspondence, and .htaccess sw.js cache precedence verified.');

  // 4. Isolated Output Fixture Tests (Case A: Empty Approved Catalog & Case B: Non-Empty Mixed Catalog)
  const baseTemplateHtml = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
  const tmpEmptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eirvan-seo-empty-'));
  const tmpPopulatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eirvan-seo-populated-'));

  try {
    // Case A: Empty approved catalog (in_review seeds + draft + rejected + future scheduled + unapproved legacy)
    const unapprovedDraftFixture = {
      ...SEED_ARTICLES[0],
      id: 'fixture-draft-1',
      slug: 'fixture-secret-draft-story',
      title: 'Confidential Fixture Draft Title',
      canonicalUrl: 'https://eirvan.com/articles/fixture-secret-draft-story',
      status: 'draft' as const,
      editorialNotes: 'CONFIDENTIAL_DRAFT_MEMO_CASE_A'
    };
    const unapprovedRejectedFixture = {
      ...SEED_ARTICLES[1],
      id: 'fixture-rejected-1',
      slug: 'fixture-rejected-story',
      title: 'Rejected Fixture Story Title',
      canonicalUrl: 'https://eirvan.com/articles/fixture-rejected-story',
      status: 'rejected' as any,
      editorialNotes: 'CONFIDENTIAL_REJECTED_MEMO_CASE_A'
    };
    const unapprovedFutureFixture = {
      ...SEED_ARTICLES[2],
      id: 'fixture-sched-1',
      slug: 'fixture-future-embargo-story',
      title: 'Scheduled Future Embargo Story',
      canonicalUrl: 'https://eirvan.com/articles/fixture-future-embargo-story',
      status: 'scheduled' as const,
      scheduledAt: '2099-01-01T00:00:00.000Z',
      editorialNotes: 'CONFIDENTIAL_SCHEDULED_MEMO_CASE_A'
    };
    const unapprovedLegacyPublishedFixture = {
      ...SEED_ARTICLES[3],
      id: 'fixture-legacy-unapproved',
      slug: 'fixture-legacy-unapproved-story',
      title: 'Legacy Unapproved Spoof Story',
      canonicalUrl: 'https://eirvan.com/articles/fixture-legacy-unapproved-story',
      status: 'in_review' as const,
      humanReviewed: false,
      approval: undefined,
      editorialNotes: 'CONFIDENTIAL_LEGACY_MEMO_CASE_A'
    };

    const emptyBuild = await generateStaticSeoSite({
      outDir: tmpEmptyDir,
      templateHtml: baseTemplateHtml,
      articles: [
        ...SEED_ARTICLES,
        unapprovedDraftFixture,
        unapprovedRejectedFixture,
        unapprovedFutureFixture,
        unapprovedLegacyPublishedFixture
      ],
      syncPublicDir: false,
      sourceLabel: 'fixture-empty-approved'
    });
    assert.equal(emptyBuild.publishedArticles.length, 0);
    assert.equal(fs.existsSync(path.join(tmpEmptyDir, 'articles')), false, 'Case A: articles/ MUST NOT exist when 0 approved published articles exist');
    assert.equal(fs.existsSync(path.join(tmpEmptyDir, 'images', 'articles')), false, 'Case A: images/articles/ MUST NOT exist');

    const emptyHome = fs.readFileSync(path.join(tmpEmptyDir, 'index.html'), 'utf8');
    assert.ok(emptyHome.includes('<meta name="robots" content="index, follow'));
    assert.ok(emptyHome.includes('Editorial Governance Gate Active'));
    assert.equal(emptyHome.includes('href="/articles/'), false);

    for (const hub of CATEGORY_HUBS) {
      const catHtml = fs.readFileSync(path.join(tmpEmptyDir, 'category', hub.slug, 'index.html'), 'utf8');
      assert.ok(catHtml.includes('<meta name="robots" content="noindex, follow"'));
      assert.ok(catHtml.includes('"@type": "CollectionPage"'));
      assert.equal(catHtml.includes('FAQPage'), false);
    }
    for (const author of AUTHORS) {
      const authHtml = fs.readFileSync(path.join(tmpEmptyDir, 'author', author.slug, 'index.html'), 'utf8');
      assert.ok(authHtml.includes('<meta name="robots" content="noindex, follow"'));
      assert.ok(authHtml.includes('Published Dispatches (0)'));
    }

    const emptyToolsHtml = fs.readFileSync(path.join(tmpEmptyDir, 'tools', 'index.html'), 'utf8');
    const emptyStoreHtml = fs.readFileSync(path.join(tmpEmptyDir, 'store', 'index.html'), 'utf8');
    assert.ok(emptyToolsHtml.includes('<meta name="robots" content="noindex, follow"'), 'Case A: empty /tools must emit noindex, follow');
    assert.ok(emptyStoreHtml.includes('<meta name="robots" content="noindex, follow"'), 'Case A: empty /store must emit noindex, follow');
    assert.equal(emptyStoreHtml.includes('Loading store...'), false, 'Case A: static /store/index.html must never ship Suspense loading fallback');
    assert.ok(
      emptyStoreHtml.includes('EIRVAN Digital Store') && emptyStoreHtml.includes('<h1'),
      'Case A: static /store/index.html must ship synchronous <h1> storefront shell'
    );

    const emptySitemap = fs.readFileSync(path.join(tmpEmptyDir, 'sitemap.xml'), 'utf8');
    const emptyRss = fs.readFileSync(path.join(tmpEmptyDir, 'rss.xml'), 'utf8');
    const emptyLocs = [...emptySitemap.matchAll(/<loc>(https:\/\/eirvan\.com[^<]*)<\/loc>/g)];
    assert.equal(emptyLocs.length, TRUST_STATIC_ROUTES.length, 'Case A: 0-article/0-tool/0-product sitemap must list only trust routes');
    assert.equal(emptySitemap.includes('https://eirvan.com/tools</loc>'), false, 'Case A: empty sitemap must exclude /tools');
    assert.equal(emptySitemap.includes('https://eirvan.com/store</loc>'), false, 'Case A: empty sitemap must exclude /store');
    assert.equal(emptySitemap.includes('/articles/'), false);
    assert.equal(emptyRss.includes('<item>'), false);

    for (const tf of walkDir(tmpEmptyDir)) {
      const c = fs.readFileSync(tf, 'utf8');
      for (const secret of [
        'fixture-secret-draft-story',
        'fixture-rejected-story',
        'fixture-future-embargo-story',
        'fixture-legacy-unapproved-story',
        'CONFIDENTIAL_DRAFT_MEMO_CASE_A',
        'CONFIDENTIAL_REJECTED_MEMO_CASE_A',
        'CONFIDENTIAL_SCHEDULED_MEMO_CASE_A',
        'CONFIDENTIAL_LEGACY_MEMO_CASE_A',
        'editorialNotes'
      ]) {
        assert.equal(c.includes(secret), false, `Case A leaked "${secret}" in ${path.relative(tmpEmptyDir, tf)}`);
      }
    }

    // Case B: Non-empty approved catalog (2 approved published articles mixed with excluded drafts/rejected/scheduled/unapproved)
    const approvedOne = {
      ...signTestArticle({
        ...SEED_ARTICLES[0],
        tools: [
          {
            id: 'tool-enabled-alpha',
            title: 'Enabled Alpha Calculator',
            description: 'First enabled calculator in published article.',
            html: '<div>Alpha</div>',
            css: '',
            js: 'console.log(1);',
            position: 'after-intro' as const,
            isEnabled: true,
            createdAt: '2026-11-13T12:00:00Z',
            updatedAt: '2026-11-13T12:00:00Z'
          },
          {
            id: 'tool-enabled-beta',
            title: 'Enabled Beta Estimator',
            description: 'Second enabled tool in same published article.',
            html: '<div>Beta</div>',
            css: '',
            js: '',
            position: 'bottom' as const,
            isEnabled: true,
            createdAt: '2026-11-13T12:00:00Z',
            updatedAt: '2026-11-13T12:00:00Z'
          },
          {
            id: 'tool-disabled-hidden',
            title: 'SECRET_DISABLED_TOOL_MUST_NOT_SHOW',
            description: 'Disabled tool.',
            html: '<div>Hidden</div>',
            css: '',
            js: '',
            position: 'middle' as const,
            isEnabled: false,
            createdAt: '2026-11-13T12:00:00Z',
            updatedAt: '2026-11-13T12:00:00Z'
          }
        ]
      }),
      editorialNotes: 'CONFIDENTIAL_APPROVED_PRIVATE_NOTE_SHOULD_BE_STRIPPED'
    };
    const approvedTwo = signTestArticle(SEED_ARTICLES[8]);

    // Seed isolated images/articles directory to test image hygiene
    const tmpImgDir = path.join(tmpPopulatedDir, 'images', 'articles');
    fs.mkdirSync(tmpImgDir, { recursive: true });
    const stemMatch = approvedOne.featuredImage.match(/\/images\/articles\/([a-z0-9-]+?)(?:-(?:400|800|1200)\.)/i);
    if (stemMatch?.[1]) {
      fs.writeFileSync(path.join(tmpImgDir, `${stemMatch[1]}-800.webp`), 'ok');
    }
    fs.writeFileSync(path.join(tmpImgDir, 'unapproved-draft-banner-800.webp'), 'stale');

    const unapprovedInReviewFixture = {
      ...SEED_ARTICLES[4],
      id: 'fixture-in-review-1',
      slug: 'fixture-in-review-blocked-story',
      title: 'Fixture In Review Blocked Story',
      canonicalUrl: 'https://eirvan.com/articles/fixture-in-review-blocked-story',
      status: 'in_review' as const,
      editorialNotes: 'CONFIDENTIAL_IN_REVIEW_MEMO_CASE_B',
      tools: [
        {
          id: 'tool-unapproved-draft',
          title: 'SECRET_UNAPPROVED_TOOL_MUST_NOT_SHOW',
          description: 'Tool on in-review article.',
          html: '<div>Draft</div>',
          css: '',
          js: '',
          position: 'top' as const,
          isEnabled: true,
          createdAt: '2026-11-13T12:00:00Z',
          updatedAt: '2026-11-13T12:00:00Z'
        }
      ]
    };

    const publishedProductFixture = {
      id: 'prod-pub-1',
      slug: 'published-guide-2026',
      title: 'Published Architecture Playbook 2026',
      shortDescription: 'Comprehensive research playbook and editable templates.',
      category: 'Technology',
      productType: 'pdf-guide' as const,
      accessType: 'paid' as const,
      price: 24,
      salePrice: 19,
      currency: 'USD' as const,
      files: [
        {
          id: 'file-pub-1',
          fileName: 'playbook-2026.pdf',
          label: 'Playbook PDF',
          format: 'pdf' as const,
          mimeType: 'application/pdf',
          sizeBytes: 2048000,
          isSample: false,
          isPrimary: true,
          uploadedAt: '2026-11-13T12:00:00Z'
        }
      ],
      status: 'published' as const,
      isFeatured: true,
      publishedAt: '2026-11-13T12:00:00Z',
      createdAt: '2026-11-13T12:00:00Z',
      updatedAt: '2026-11-13T12:00:00Z',
      downloadCount: 0
    };

    const draftProductFixture = {
      id: 'prod-draft-1',
      slug: 'secret-draft-ebook-2026',
      title: 'SECRET_DRAFT_PRODUCT_MUST_NOT_LEAK',
      shortDescription: 'Draft ebook not ready for public.',
      category: 'Business',
      productType: 'ebook' as const,
      accessType: 'free' as const,
      price: 0,
      currency: 'USD' as const,
      files: [],
      status: 'draft' as const,
      isFeatured: false,
      createdAt: '2026-11-13T12:00:00Z',
      updatedAt: '2026-11-13T12:00:00Z',
      downloadCount: 0
    };

    const populatedBuild = await generateStaticSeoSite({
      outDir: tmpPopulatedDir,
      templateHtml: baseTemplateHtml,
      articles: [
        approvedOne,
        approvedTwo,
        {
          ...unapprovedDraftFixture,
          tools: [
            {
              id: 'tool-draft-article',
              title: 'SECRET_DRAFT_ARTICLE_TOOL_MUST_NOT_SHOW',
              description: 'Draft article tool.',
              html: '<div>Draft</div>',
              css: '',
              js: '',
              position: 'top' as const,
              isEnabled: true,
              createdAt: '2026-11-13T12:00:00Z',
              updatedAt: '2026-11-13T12:00:00Z'
            }
          ]
        },
        unapprovedRejectedFixture,
        unapprovedFutureFixture,
        unapprovedLegacyPublishedFixture,
        unapprovedInReviewFixture
      ],
      products: [publishedProductFixture, draftProductFixture],
      syncPublicDir: false,
      sourceLabel: 'fixture-populated-mixed'
    });
    assert.equal(populatedBuild.publishedArticles.length, 2, 'Case B: strictly 2 approved published articles should be emitted');
    assert.equal(populatedBuild.publishedProducts.length, 1, 'Case B: strictly 1 published digital product should be emitted');
    assert.equal(populatedBuild.imgPruneStats.removed, 1, 'Case B: unapproved article image should be pruned');

    const emittedSlugs = fs
      .readdirSync(path.join(tmpPopulatedDir, 'articles'), { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name)
      .sort();
    assert.deepEqual(emittedSlugs, [approvedOne.slug, approvedTwo.slug].sort());

    for (const art of [approvedOne, approvedTwo]) {
      const artHtml = fs.readFileSync(path.join(tmpPopulatedDir, 'articles', art.slug, 'index.html'), 'utf8');
      assert.ok(artHtml.includes(`<link rel="canonical" href="https://eirvan.com/articles/${art.slug}"`));
      assert.ok(artHtml.includes(`<meta property="og:url" content="https://eirvan.com/articles/${art.slug}"`));
      assert.ok(artHtml.includes('<meta name="robots" content="index, follow'));
      assert.ok(artHtml.includes('<h1'));
      assert.ok(artHtml.includes('"@type": "BreadcrumbList"'));
      assert.ok(
        artHtml.includes('"@type": "Article"') ||
          artHtml.includes('"@type": "TechArticle"') ||
          artHtml.includes('"@type": "NewsArticle"')
      );
      assert.equal(artHtml.includes('FAQPage'), false);
      assert.equal(artHtml.includes('SearchAction'), false);
    }

    const popHome = fs.readFileSync(path.join(tmpPopulatedDir, 'index.html'), 'utf8');
    assert.ok(popHome.includes('<meta name="robots" content="index, follow'));
    assert.ok(popHome.includes(`/articles/${approvedOne.slug}`));
    assert.ok(popHome.includes(`/articles/${approvedTwo.slug}`));

    const popTools = fs.readFileSync(path.join(tmpPopulatedDir, 'tools', 'index.html'), 'utf8');
    assert.ok(popTools.includes('<link rel="canonical" href="https://eirvan.com/tools"'));
    assert.ok(popTools.includes('<meta name="robots" content="index, follow'), 'Case B: populated /tools must emit index, follow');
    assert.ok(popTools.includes('Enabled Alpha Calculator'), 'Case B: /tools must display first enabled tool');
    assert.ok(popTools.includes('Enabled Beta Estimator'), 'Case B: /tools must display second enabled tool on same article');
    assert.ok(popTools.includes(`/articles/${approvedOne.slug}#tool-tool-enabled-alpha`), 'Case B: /tools must link directly to tool anchor in article');
    assert.equal(popTools.includes('SECRET_DISABLED_TOOL_MUST_NOT_SHOW'), false, 'Case B: /tools must exclude disabled tools');
    assert.equal(popTools.includes('SECRET_UNAPPROVED_TOOL_MUST_NOT_SHOW'), false, 'Case B: /tools must exclude in_review article tools');
    assert.equal(popTools.includes('SECRET_DRAFT_ARTICLE_TOOL_MUST_NOT_SHOW'), false, 'Case B: /tools must exclude draft article tools');

    const popStore = fs.readFileSync(path.join(tmpPopulatedDir, 'store', 'index.html'), 'utf8');
    assert.ok(popStore.includes('<link rel="canonical" href="https://eirvan.com/store"'));
    assert.ok(popStore.includes('<meta name="robots" content="index, follow'), 'Case B: populated /store must emit index, follow');
    assert.ok(popStore.includes('Published Architecture Playbook 2026'), 'Case B: /store must display published digital product');
    assert.equal(fs.existsSync(path.join(tmpPopulatedDir, 'store', 'published-guide-2026', 'index.html')), true, 'Case B: published product detail HTML must exist');
    assert.equal(fs.existsSync(path.join(tmpPopulatedDir, 'store', 'secret-draft-ebook-2026')), false, 'Case B: draft product detail folder must NOT exist');
    const popProdHtml = fs.readFileSync(path.join(tmpPopulatedDir, 'store', 'published-guide-2026', 'index.html'), 'utf8');
    assert.ok(popProdHtml.includes('<link rel="canonical" href="https://eirvan.com/store/published-guide-2026"'));
    assert.ok(popProdHtml.includes('"@type": "Product"') && popProdHtml.includes('"price": "19.00"'));

    const popSitemap = fs.readFileSync(path.join(tmpPopulatedDir, 'sitemap.xml'), 'utf8');
    const popRss = fs.readFileSync(path.join(tmpPopulatedDir, 'rss.xml'), 'utf8');
    assert.ok(popSitemap.includes('https://eirvan.com/tools</loc>'));
    assert.ok(popSitemap.includes('https://eirvan.com/store</loc>'));
    assert.ok(popSitemap.includes('https://eirvan.com/store/published-guide-2026</loc>'));
    assert.equal(popSitemap.includes('secret-draft-ebook-2026'), false, 'Sitemap must exclude draft products');
    assert.ok(popSitemap.includes(`https://eirvan.com/articles/${approvedOne.slug}</loc>`));
    assert.ok(popSitemap.includes(`https://eirvan.com/articles/${approvedTwo.slug}</loc>`));
    assert.ok(popRss.includes(`<link>https://eirvan.com/articles/${approvedOne.slug}</link>`));

    for (const tf of walkDir(tmpPopulatedDir)) {
      if (!/\.(html|xml|json|txt)$/.test(tf) && path.basename(tf) !== '.htaccess') continue;
      const c = fs.readFileSync(tf, 'utf8');
      for (const blocked of [
        unapprovedDraftFixture.slug,
        unapprovedRejectedFixture.slug,
        unapprovedFutureFixture.slug,
        unapprovedLegacyPublishedFixture.slug,
        unapprovedInReviewFixture.slug,
        'secret-draft-ebook-2026',
        'SECRET_DRAFT_PRODUCT_MUST_NOT_LEAK',
        'CONFIDENTIAL_APPROVED_PRIVATE_NOTE_SHOULD_BE_STRIPPED',
        'CONFIDENTIAL_DRAFT_MEMO_CASE_A',
        'CONFIDENTIAL_REJECTED_MEMO_CASE_A',
        'CONFIDENTIAL_SCHEDULED_MEMO_CASE_A',
        'CONFIDENTIAL_LEGACY_MEMO_CASE_A',
        'CONFIDENTIAL_IN_REVIEW_MEMO_CASE_B',
        'SECRET_DISABLED_TOOL_MUST_NOT_SHOW',
        'SECRET_UNAPPROVED_TOOL_MUST_NOT_SHOW',
        'SECRET_DRAFT_ARTICLE_TOOL_MUST_NOT_SHOW',
        'editorialNotes'
      ]) {
        assert.equal(c.includes(blocked), false, `Case B leaked "${blocked}" in ${path.relative(tmpPopulatedDir, tf)}`);
      }
    }
    assert.equal(fs.existsSync(path.join(tmpImgDir, 'unapproved-draft-banner-800.webp')), false);
  } finally {
    fs.rmSync(tmpEmptyDir, { recursive: true, force: true });
    fs.rmSync(tmpPopulatedDir, { recursive: true, force: true });
  }

  // Verify buildRouteHeadMetadata switches cleanly to index, follow when published articles >= 1, while keeping admin/search noindex
  assert.ok(
    buildRouteHeadMetadata({ path: '/', pathname: '/', search: '', queryParams: {}, routeType: 'home', page: 1 }, { homeArticleCount: 0 }).robots.startsWith('index, follow')
  );
  assert.ok(
    buildRouteHeadMetadata({ path: '/', pathname: '/', search: '', queryParams: {}, routeType: 'home', page: 1 }, { homeArticleCount: 3 }).robots.startsWith('index, follow')
  );
  assert.equal(
    buildRouteHeadMetadata({ path: '/category/technology', pathname: '/category/technology', search: '', queryParams: {}, routeType: 'category', param: 'technology', page: 1 }, { categoryArticleCount: 0 }).robots,
    'noindex, follow'
  );
  assert.ok(
    buildRouteHeadMetadata({ path: '/category/technology', pathname: '/category/technology', search: '', queryParams: {}, routeType: 'category', param: 'technology', page: 1 }, { categoryArticleCount: 2 }).robots.startsWith('index, follow')
  );
  const unknownCatHead = buildRouteHeadMetadata(
    { path: '/category/does-not-exist', pathname: '/category/does-not-exist', search: '', queryParams: {}, routeType: 'category', param: 'does-not-exist', page: 1 },
    { categoryArticleCount: 0 }
  );
  assert.equal(unknownCatHead.robots, 'noindex, nofollow');
  assert.equal(unknownCatHead.canonicalUrl, 'https://eirvan.com/404.html');
  assert.equal(unknownCatHead.title, 'Page Not Found (404) | EIRVAN');
  const outOfRangeCatHead = buildRouteHeadMetadata(
    { path: '/category/technology/page/99', pathname: '/category/technology/page/99', search: '', queryParams: {}, routeType: 'category', param: 'technology', page: 99 },
    { categoryArticleCount: 2, totalPages: 1 }
  );
  assert.equal(outOfRangeCatHead.robots, 'noindex, nofollow');
  assert.equal(outOfRangeCatHead.canonicalUrl, 'https://eirvan.com/404.html');
  const dynamicCustomCatHub = {
    ...CATEGORY_HUBS[0],
    id: 'cat-climate-systems',
    slug: 'climate-systems',
    name: 'Climate Systems',
    shortLabel: 'Climate'
  };
  const dynamicCustomCatHead = buildRouteHeadMetadata(
    { path: '/category/climate-systems', pathname: '/category/climate-systems', search: '', queryParams: {}, routeType: 'category', param: 'climate-systems', page: 1 },
    { categoryArticleCount: 1, totalPages: 1, categories: [...CATEGORY_HUBS, dynamicCustomCatHub] }
  );
  assert.equal(dynamicCustomCatHead.canonicalUrl, 'https://eirvan.com/category/climate-systems');
  assert.ok(dynamicCustomCatHead.robots.startsWith('index, follow'));
  assert.equal(
    buildRouteHeadMetadata({ path: '/author/evelyn-vance', pathname: '/author/evelyn-vance', search: '', queryParams: {}, routeType: 'author', param: 'evelyn-vance' }, { author: AUTHORS[0], authorArticleCount: 0 }).robots,
    'noindex, follow'
  );
  assert.ok(
    buildRouteHeadMetadata({ path: '/author/evelyn-vance', pathname: '/author/evelyn-vance', search: '', queryParams: {}, routeType: 'author', param: 'evelyn-vance' }, { author: AUTHORS[0], authorArticleCount: 1 }).robots.startsWith('index, follow')
  );
  const emptyToolsHead = buildRouteHeadMetadata(
    { path: '/tools', pathname: '/tools', search: '', queryParams: {}, routeType: 'tools' },
    { toolCount: 0 }
  );
  assert.equal(emptyToolsHead.robots, 'noindex, follow');

  const toolsHead = buildRouteHeadMetadata(
    { path: '/tools', pathname: '/tools', search: '', queryParams: {}, routeType: 'tools' },
    { toolCount: 1 }
  );
  assert.equal(toolsHead.canonicalUrl, 'https://eirvan.com/tools');
  assert.ok(toolsHead.robots.startsWith('index, follow'));
  assert.ok(toolsHead.schemas.some((s: any) => s?.['@type'] === 'CollectionPage'));
  assert.ok(toolsHead.schemas.some((s: any) => s?.['@type'] === 'BreadcrumbList'));

  const emptyStoreHead = buildRouteHeadMetadata(
    { path: '/store', pathname: '/store', search: '', queryParams: {}, routeType: 'products' },
    { storeItemCount: 0 }
  );
  assert.equal(emptyStoreHead.robots, 'noindex, follow');

  const storeHead = buildRouteHeadMetadata(
    { path: '/store', pathname: '/store', search: '', queryParams: {}, routeType: 'products' },
    { storeItemCount: 1, productCount: 1 }
  );
  assert.equal(storeHead.canonicalUrl, 'https://eirvan.com/store');
  assert.ok(storeHead.robots.startsWith('index, follow'));
  assert.ok(storeHead.schemas.some((s: any) => s?.['@type'] === 'CollectionPage'));

  const draftProductHead = buildRouteHeadMetadata(
    {
      path: '/store/secret-draft',
      pathname: '/store/secret-draft',
      search: '',
      queryParams: {},
      routeType: 'product',
      param: 'secret-draft'
    },
    { product: null }
  );
  assert.equal(draftProductHead.robots, 'noindex, follow');

  assert.equal(
    buildRouteHeadMetadata({ path: '/admin', pathname: '/admin', search: '', queryParams: {}, routeType: 'admin' }).robots,
    'noindex, follow'
  );
  console.log('[PASS] 4. Isolated Case A (0 approved) & Case B (non-empty mixed catalog) static SEO builds, structured data, image pruning, and zero-leakage verified.');

  // 5. Populated/Signed Catalog Behavior & Exclusion Edge Cases (In-Memory)
  const signedArticles = SEED_ARTICLES.map(signTestArticle);
  assert.equal(signedArticles.length, 10);
  for (const signed of signedArticles) {
    assert.equal(signed.aiAssisted, true, 'Signing must preserve truthful aiAssisted disclosure');
    assert.equal(isPublicIndexableArticle(signed, Date.parse('2026-11-13T12:05:00Z')), true);
  }

  const approvedSitemap = generateSitemapXml(signedArticles);
  const approvedRss = generateRSSFeed(signedArticles);
  const approvedImgLocs = [...approvedSitemap.matchAll(/<image:loc>(https:\/\/eirvan\.com[^<]*)<\/image:loc>/g)].map(m => m[1]);
  assert.equal(approvedImgLocs.length, 10, 'Signed published catalog must emit 10 <image:loc> entries in sitemap');
  for (const imgLoc of approvedImgLocs) {
    const relImg = new URL(imgLoc).pathname.replace(/^\/+/, '');
    assert.ok(fs.existsSync(path.join(PUBLIC_DIR, relImg)), `Approved sitemap <image:loc> source ${imgLoc} missing in public/`);
  }
  assert.ok(approvedSitemap.includes('https://eirvan.com/</loc>'));
  assert.ok(approvedSitemap.includes('https://eirvan.com/category/technology'));
  assert.ok(approvedSitemap.includes('https://eirvan.com/author/evelyn-vance'));
  assert.ok(approvedRss.includes('<item>'), 'Approved catalog must emit RSS items');

  const customSitemap = generateSitemapXml(
    [
      ...signedArticles,
      {
        ...signedArticles[0],
        id: 'art-custom-cat-test',
        slug: 'custom-category-dispatch',
        category: 'Climate Systems',
        canonicalUrl: 'https://eirvan.com/articles/custom-category-dispatch'
      }
    ],
    {
      categories: [
        ...CATEGORY_HUBS,
        {
          ...CATEGORY_HUBS[0],
          id: 'cat-climate-systems',
          slug: 'climate-systems',
          name: 'Climate Systems',
          shortLabel: 'Climate'
        }
      ]
    }
  );
  assert.ok(
    customSitemap.includes('https://eirvan.com/category/climate-systems</loc>'),
    'Dynamic custom category with published article must appear in sitemap'
  );

  assert.equal(isIndexableRobotsDirective('index, follow'), true);
  assert.equal(isIndexableRobotsDirective('NOINDEX, FOLLOW'), false);
  assert.equal(isIndexableRobotsDirective('noindex'), false);
  assert.equal(isIndexableRobotsDirective('none'), false);
  assert.equal('potentialAction' in getWebSiteSchema(), false, 'getWebSiteSchema() must not emit SearchAction');
  assert.equal(
    generateArticleSchema(signedArticles[0]).some((s: any) => s?.['@type'] === 'FAQPage'),
    false,
    'generateArticleSchema() must not emit FAQPage JSON-LD'
  );

  const mixedArticles = [
    ...signedArticles,
    {
      ...signedArticles[0],
      id: 'art-draft-test',
      slug: 'unpublished-draft-secret',
      title: 'Unpublished Draft Story',
      canonicalUrl: 'https://eirvan.com/articles/unpublished-draft-secret',
      status: 'draft' as const
    },
    {
      ...signedArticles[0],
      id: 'art-future-test',
      slug: 'future-scheduled-story',
      title: 'Future Scheduled Story',
      canonicalUrl: 'https://eirvan.com/articles/future-scheduled-story',
      status: 'published' as const,
      scheduledAt: '2099-01-01T00:00:00.000Z'
    },
    {
      ...signedArticles[0],
      id: 'art-noindex-test',
      slug: 'hidden-noindex-story',
      title: 'Noindex Published Story',
      canonicalUrl: 'https://eirvan.com/articles/hidden-noindex-story',
      robotsDirective: 'NOINDEX, FOLLOW' as unknown as 'noindex, follow'
    }
  ];

  const mixedSitemap = generateSitemapXml(mixedArticles);
  const mixedRss = generateRSSFeed(mixedArticles);
  assert.equal(mixedSitemap.includes('unpublished-draft-secret'), false, 'Sitemap must exclude drafts');
  assert.equal(mixedSitemap.includes('future-scheduled-story'), false, 'Sitemap must exclude future scheduledAt posts');
  assert.equal(mixedSitemap.includes('hidden-noindex-story'), false, 'Sitemap must exclude NOINDEX posts');
  assert.equal(mixedSitemap.includes('/admin'), false, 'Sitemap must exclude /admin');
  assert.equal(mixedRss.includes('unpublished-draft-secret'), false, 'RSS must exclude drafts');
  assert.equal(mixedRss.includes('hidden-noindex-story'), false, 'RSS must exclude NOINDEX posts');
  assert.equal(isPublicIndexableArticle(mixedArticles[mixedArticles.length - 1]), false);
  console.log('[PASS] 5. Populated signed catalog sitemap/RSS, NOINDEX/NONE, future scheduledAt, and draft exclusions verified.');

  // 6. Apache .htaccess Rewrite & DirectorySlash Off Verification
  assert.ok(htaccess.includes('ErrorDocument 404 /404.html'));
  assert.ok(htaccess.includes('DirectorySlash Off'));
  assert.equal(htaccess.includes('images.unsplash.com'), false);

  assert.deepEqual(simulateHtaccessRequest(htaccess, 'http://eirvan.com/about'), {
    status: 301,
    location: 'https://eirvan.com/about'
  });
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://www.eirvan.com/about'), {
    status: 301,
    location: 'https://eirvan.com/about'
  });
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/article/sample-slug/'), {
    status: 301,
    location: 'https://eirvan.com/articles/sample-slug'
  });

  // All 5 legacy category slugs in 1 hop
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/technology-ai/'), {
    status: 301,
    location: 'https://eirvan.com/category/technology'
  });
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/global-markets-finance/page/2'), {
    status: 301,
    location: 'https://eirvan.com/category/business/page/2'
  });
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/biotech-longevity'), {
    status: 301,
    location: 'https://eirvan.com/category/lifestyle'
  });
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/productivity-mindset'), {
    status: 301,
    location: 'https://eirvan.com/category/education'
  });
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/future-of-work'), {
    status: 301,
    location: 'https://eirvan.com/category/education'
  });

  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'article-ssr.php')), 'dist/api/article-ssr.php must exist for newly published Firestore articles');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'category-ssr.php')), 'dist/api/category-ssr.php must exist for dynamic Firestore categories');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'author-ssr.php')), 'dist/api/author-ssr.php must exist for dynamic Firestore author fallback');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'lib', 'categories-firestore.php')), 'dist/api/lib/categories-firestore.php must exist for PHP SSR category resolution');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'tools-ssr.php')), 'dist/api/tools-ssr.php must exist for live public interactive tools SSR');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'product-ssr.php')), 'dist/api/product-ssr.php must exist for live Digital Store SSR');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'product-upload.php')), 'dist/api/product-upload.php must exist');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'product-download.php')), 'dist/api/product-download.php must exist');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'product-file-delete.php')), 'dist/api/product-file-delete.php must exist');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'lib', 'firebase-auth.php')), 'dist/api/lib/firebase-auth.php must exist');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'lib', 'media-security.php')), 'dist/api/lib/media-security.php must exist');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'list.php')), 'dist/api/list.php must exist');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'upload.php')), 'dist/api/upload.php must exist');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'delete.php')), 'dist/api/delete.php must exist');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'feed-dynamic.php')), 'dist/api/feed-dynamic.php must exist for live sitemaps/RSS');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'sponsorship-track.php')), 'dist/api/sponsorship-track.php must exist for sponsorship click tracking');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'sponsorship-inquiry.php')), 'dist/api/sponsorship-inquiry.php must exist for public partner inquiries');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'api', 'firebase-public-config.json')), 'dist/api/firebase-public-config.json must exist for PHP Firestore queries');
  const distMediaHtaccessPath = path.join(DIST_DIR, 'uploads', 'media', '.htaccess');
  assert.ok(fs.existsSync(distMediaHtaccessPath), 'dist/uploads/media/.htaccess must exist for script execution protection');
  const distMediaHtaccess = fs.readFileSync(distMediaHtaccessPath, 'utf8');
  assert.equal(distMediaHtaccess.toLowerCase().includes('noindex'), false, 'uploads/media/.htaccess must preserve public image search indexing');

  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/').status, 200);
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/protected-products/files/test/doc.pdf').status, 403);
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/uploads/media/shell.php').status, 403);
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/uploads/media/2026/12/payload.php.jpg').status, 403);
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/uploads/media/.htaccess').status, 403);
  for (const mediaSampleUrl of [
    'https://eirvan.com/uploads/media/2026/12/hero-photo.jpg',
    'https://eirvan.com/uploads/media/2026/12/legacy-photo.jfif',
    'https://eirvan.com/uploads/media/2026/12/diagram.webp',
    'https://eirvan.com/uploads/media/2026/12/clip.mp4'
  ]) {
    assert.notEqual(
      simulateHtaccessRequest(htaccess, mediaSampleUrl).status,
      403,
      `Public media asset ${mediaSampleUrl} must not be blocked by root .htaccess`
    );
  }
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/products'), {
    status: 301,
    location: 'https://eirvan.com/store'
  });
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/product/sample-pack'), {
    status: 301,
    location: 'https://eirvan.com/store/sample-pack'
  });
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/store').servedFile, 'api/product-ssr.php');
  assert.equal(
    simulateHtaccessRequest(htaccess, 'https://eirvan.com/store/affiliate/sample-item').servedFile,
    'api/product-ssr.php?type=affiliate&slug=sample-item'
  );
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/store/sample-pack').servedFile, 'api/product-ssr.php?slug=sample-pack');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/tools').servedFile, 'api/tools-ssr.php');
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/tools/'), {
    status: 301,
    location: 'https://eirvan.com/tools'
  });
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/technology').servedFile, 'category/technology/index.html');
  assert.equal(
    simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/dynamic-custom-desk').servedFile,
    'api/category-ssr.php?slug=dynamic-custom-desk'
  );
  assert.equal(
    simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/dynamic-custom-desk/page/2').servedFile,
    'api/category-ssr.php?slug=dynamic-custom-desk&page=2'
  );
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/category/dynamic-custom-desk/'), {
    status: 301,
    location: 'https://eirvan.com/category/dynamic-custom-desk'
  });
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/about').servedFile, 'about/index.html');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/advertise').servedFile, 'advertise/index.html');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/sponsor').servedFile, 'index.html');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/sponsorships').servedFile, 'index.html');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/admin').servedFile, 'index.html');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/sitemap.xml').servedFile, 'api/feed-dynamic.php?type=sitemap');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/rss.xml').servedFile, 'api/feed-dynamic.php?type=rss');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/api/article-ssr.php').servedFile, 'api/article-ssr.php');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/api/category-ssr.php').servedFile, 'api/category-ssr.php');
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/api/author-ssr.php').servedFile, 'api/author-ssr.php');
  assert.equal(
    simulateHtaccessRequest(htaccess, 'https://eirvan.com/author/dynamic-contributor-profile').servedFile,
    'api/author-ssr.php?slug=dynamic-contributor-profile'
  );
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/api/tools-ssr.php').servedFile, 'api/tools-ssr.php');
  if (distArticleSlugs.length > 0) {
    assert.equal(
      simulateHtaccessRequest(htaccess, `https://eirvan.com/articles/${distArticleSlugs[0]}`).servedFile,
      `articles/${distArticleSlugs[0]}/index.html`
    );
  }
  assert.equal(
    simulateHtaccessRequest(htaccess, 'https://eirvan.com/articles/newly-published-dynamic-article').servedFile,
    'api/article-ssr.php?slug=newly-published-dynamic-article'
  );
  assert.deepEqual(simulateHtaccessRequest(htaccess, 'https://eirvan.com/articles/newly-published-dynamic-article/'), {
    status: 301,
    location: 'https://eirvan.com/articles/newly-published-dynamic-article'
  });
  assert.equal(simulateHtaccessRequest(htaccess, 'https://eirvan.com/unknown-random-url').status, 404);
  const authRulePos = htaccess.indexOf('RewriteRule ^api/ - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]');
  const apiPassthroughPos = htaccess.indexOf('RewriteRule ^api/ - [L]');
  assert.ok(
    htaccess.includes('RewriteCond %{HTTP:Authorization} .') &&
      authRulePos > -1 &&
      apiPassthroughPos > -1 &&
      authRulePos < apiPassthroughPos,
    '.htaccess must forward Authorization header on /api/ requests before the /api/ passthrough rule'
  );
  assert.ok(
    htaccess.includes('SetEnvIfNoCase ^Authorization$ "(.+)" HTTP_AUTHORIZATION=$1'),
    '.htaccess must include mod_setenvif Authorization fallback'
  );
  assert.equal(
    /Header\s+(?:always\s+)?(?:set|add|append)\s+Authorization/i.test(htaccess),
    false,
    '.htaccess must never emit Authorization headers on responses'
  );
  const publicHtaccess = fs.readFileSync(path.join(PUBLIC_DIR, '.htaccess'), 'utf8');
  assert.equal(publicHtaccess, htaccess, 'public/.htaccess and dist/.htaccess must stay synchronized');
  console.log('[PASS] 6. Apache .htaccess single-hop 301s, DirectorySlash Off, zero draft slug leakage, dynamic article SSR fallback, Authorization passthrough, direct 200s, and true 404 verified.');

  // 7. Editorial Approval Security, Forged Payload Rejection, Invalidation & Save Gates
  assert.equal(normalizeCategoryName('Technology & AI'), 'Technology');
  assert.equal(normalizeCategoryName('Global Markets & Finance'), 'Business');
  assert.equal(normalizeCategoryName('Biotech & Longevity'), 'Lifestyle');
  assert.equal(normalizeCategoryName('Productivity & Mindset'), 'Education');
  assert.equal(parseRoute('/tools').routeType, 'tools');
  assert.equal(parseRoute('/articles/foo-bar').routeType, 'article');
  assert.equal(parseRoute('/category/technology').routeType, 'category');
  assert.equal(parseRoute('/category/technology/page/2').page, 2);
  assert.equal(parseRoute('/unknown-random-url').routeType, 'not-found');
  assert.equal(getArticlePath('sample-slug'), '/articles/sample-slug');
  assert.equal(
    extractPublicToolsDirectoryEntries([
      { ...signedArticles[0], status: 'published', tools: [{ id: 't1', title: 'T1', description: 'D1', html: '<b>1</b>', css: '', js: '', position: 'top', isEnabled: true, createdAt: '2026-11-13T00:00:00Z', updatedAt: '2026-11-13T00:00:00Z' }, { id: 't2', title: 'T2', description: 'D2', html: '<b>2</b>', css: '', js: '', position: 'bottom', isEnabled: false, createdAt: '2026-11-13T00:00:00Z', updatedAt: '2026-11-13T00:00:00Z' }] },
      { ...signedArticles[1], status: 'draft', tools: [{ id: 't3', title: 'T3', description: 'D3', html: '<b>3</b>', css: '', js: '', position: 'top', isEnabled: true, createdAt: '2026-11-13T00:00:00Z', updatedAt: '2026-11-13T00:00:00Z' }] }
    ]).map(e => e.tool.id).join(','),
    't1',
    'extractPublicToolsDirectoryEntries must strictly return only enabled tools on published non-future articles'
  );

  // Block bare boolean humanReviewed=true without cryptographically bound revision proof
  const spoofedBareBoolean = {
    ...SEED_ARTICLES[0],
    status: 'published' as const,
    humanReviewed: true,
    reviewer: { name: 'EIRVAN Editorial Desk', role: 'Desk' }
  };
  assert.equal(validateEditorialApproval(spoofedBareBoolean).valid, false, 'Bare humanReviewed=true must fail editorial approval validation');

  // Forged approval with self-asserted reviewerVerifiedInAdmins flag & untrusted email MUST fail
  const forgedAdminSelfAssert = {
    ...SEED_ARTICLES[0],
    status: 'published' as const,
    humanReviewed: true,
    reviewedAt: '2026-11-13T12:00:00Z',
    reviewedRevisionHash: computeArticleRevisionHash(SEED_ARTICLES[0]),
    approval: {
      reviewerUid: 'attacker-uid-123',
      reviewerEmail: 'attacker@evil.com',
      reviewerName: 'Forged Reviewer',
      reviewerRole: 'Forged Role',
      reviewedAt: '2026-11-13T12:00:00Z',
      reviewedRevisionHash: computeArticleRevisionHash(SEED_ARTICLES[0]),
      aiAssistedAtReview: true,
      reviewerVerifiedInAdmins: true
    }
  };
  const forgedCheck = validateEditorialApproval(forgedAdminSelfAssert, { nowMs: Date.parse('2026-11-13T12:05:00Z') });
  assert.equal(forgedCheck.valid, false, 'Forged approval asserting reviewerVerifiedInAdmins=true must be rejected');
  assert.ok(forgedCheck.missingFields.includes('authorizedReviewerEmail'));

  // Forged approval with mismatched article.reviewer vs approval block MUST fail
  const signed0 = signTestArticle(SEED_ARTICLES[0]);
  const mismatchedReviewerPayload = {
    ...signed0,
    reviewer: {
      name: 'Impersonated Editor',
      role: 'Senior Editor',
      email: 'fake@evil.com',
      uid: 'uid-forged-999'
    }
  };
  const mismatchCheck = validateEditorialApproval(mismatchedReviewerPayload, { nowMs: Date.parse('2026-11-13T12:05:00Z') });
  assert.equal(mismatchCheck.valid, false, 'Mismatched article.reviewer vs approval signer must be rejected');
  assert.ok(mismatchCheck.missingFields.some(f => f.startsWith('forgedOrMismatched(')));

  // Unauthorized & unverified reviewers rejected by applyAuthorizedApproval
  assert.throws(
    () =>
      applyAuthorizedApproval(SEED_ARTICLES[0], {
        uid: 'uid-random',
        email: 'unauthorized@example.com',
        emailVerified: true,
        displayName: 'Random User'
      }),
    /Editorial Approval Denied/
  );
  assert.throws(
    () =>
      applyAuthorizedApproval(SEED_ARTICLES[0], {
        uid: 'uid-admin-ashfaq',
        email: 'ashfaqtayyab318@gmail.com',
        emailVerified: false,
        displayName: 'Ashfaq Tayyab'
      }),
    /verified email address/
  );
  assert.throws(
    () =>
      applyAuthorizedApproval(SEED_ARTICLES[0], {
        uid: 'uid-admin-ashfaq',
        email: 'ashfaqtayyab318@gmail.com',
        emailVerified: true,
        displayName: 'EIRVAN Editorial Desk'
      }),
    /Named individual reviewer identity is required/
  );

  // Authorized approval binds exact revision hash and preserves aiAssisted: true
  const validationOk = validateEditorialApproval(signed0, { nowMs: Date.parse('2026-11-13T12:05:00Z') });
  assert.equal(validationOk.valid, true, 'Authorized approval must pass validation');
  assert.equal(validationOk.currentHash, computeArticleRevisionHash(signed0));
  assert.equal(signed0.aiAssisted, true, 'Authorized approval must preserve truthful aiAssisted=true disclosure');

  const signedAudit = auditArticleSEO(signed0, [signed0]);
  assert.equal(signedAudit.checks.find(c => c.id === 'trust-sources')?.status, 'pass');

  // Substantive edits (body, author, image, sources) invalidate prior approval
  for (const mutated of [
    { ...signed0, contentHtml: `${signed0.contentHtml}<p>Unreviewed claim added after sign-off.</p>` },
    { ...signed0, author: { ...signed0.author, name: 'Different Author' } },
    { ...signed0, featuredImage: '/images/articles/different-image-1200.webp' },
    { ...signed0, robotsDirective: 'noindex, follow' as const }
  ]) {
    const staleCheck = validateEditorialApproval(mutated, { nowMs: Date.parse('2026-11-13T12:05:00Z') });
    assert.equal(staleCheck.valid, false, 'Substantive edit after sign-off must invalidate prior approval');
    assert.equal(staleCheck.stale, true, 'Validator must flag stale hash mismatch');
  }

  const editedContentWithoutResign = {
    ...signed0,
    contentHtml: `${signed0.contentHtml}<p>Unreviewed factual claim added after approval.</p>`
  };
  const invalidated = invalidateApprovalOnSubstantiveChange(signed0, editedContentWithoutResign);
  assert.equal(invalidated.status, 'in_review');
  assert.equal(invalidated.humanReviewed, false);
  assert.equal(invalidated.approval, undefined);
  assert.equal(invalidated.reviewedAt, undefined);
  assert.equal(invalidated.reviewer, undefined);
  assert.equal(invalidated.aiAssisted, true, 'Invalidation must preserve aiAssisted flag');

  // FirebaseAdminService.saveArticle must reject unapproved, spoofed, forged, or stale-edited saves
  for (const blockedStatus of ['approved', 'scheduled', 'published'] as const) {
    await assert.rejects(
      FirebaseAdminService.saveArticle({
        ...SEED_ARTICLES[0],
        status: blockedStatus,
        humanReviewed: false
      }),
      /Editorial Gate Blocked/
    );
    await assert.rejects(
      FirebaseAdminService.saveArticle({
        ...spoofedBareBoolean,
        status: blockedStatus
      }),
      /Editorial Gate Blocked/
    );
    await assert.rejects(
      FirebaseAdminService.saveArticle({
        ...forgedAdminSelfAssert,
        status: blockedStatus
      }),
      /Editorial Gate Blocked/
    );
    await assert.rejects(
      FirebaseAdminService.saveArticle({
        ...mismatchedReviewerPayload,
        status: blockedStatus
      }),
      /Editorial Gate Blocked/
    );
    await assert.rejects(
      FirebaseAdminService.saveArticle({ ...editedContentWithoutResign, status: blockedStatus }, signed0),
      /Editorial Gate Blocked/
    );
  }

  // Catalog reconciliation blocks unapproved seeds and promotes only cryptographically verified articles
  const unapprovedReconcile = reconcileArticleCatalog([], SEED_ARTICLES, { mode: 'reconcile-curated-verified' });
  assert.equal(unapprovedReconcile.publishedArticles.length, 0, 'Unapproved in_review seeds must yield 0 publishedArticles');
  assert.equal(unapprovedReconcile.blockedUncertainCount, 10);

  const staleRemoteDoc = {
    ...SEED_ARTICLES[0],
    title: 'Legacy Unverified Title',
    category: 'Technology & AI',
    featuredImage: '/src/assets/images/old.jpg',
    sources: [],
    humanReviewed: false,
    updatedAt: '2026-03-01T00:00:00Z'
  };
  const verifiedSeedReconcile = reconcileArticleCatalog(
    [staleRemoteDoc],
    [signed0, signTestArticle(SEED_ARTICLES[8])],
    {
      mode: 'reconcile-curated-verified',
      nowMs: Date.parse('2026-11-13T12:05:00Z')
    }
  );
  assert.equal(verifiedSeedReconcile.entries[0].conflictStatus, 'REMOTE_STALE_AND_INCOMPLETE');
  assert.equal(verifiedSeedReconcile.entries[1].conflictStatus, 'REMOTE_MISSING_UNSYNCED');
  assert.equal(verifiedSeedReconcile.publishedArticles.length, 2, 'Only cryptographically approved records promote in reconciliation');

  const newerSignedRemote = normalizeArticleRecord({
    ...signed0,
    updatedAt: '2026-12-01T00:00:00Z'
  });
  assert.equal(newerSignedRemote.approval?.reviewerEmail, 'ashfaqtayyab318@gmail.com');

  console.log('[PASS] 7. Editorial approval security, forged-payload rejection, substantive invalidation, and reconciliation verified.');

  // 8. R5 SEO & SSR Remediation Verification (RSS UTF-8, Store SSR/Static, Author SSR, Sitemap <lastmod>, External Image Remediation, --affected Build)
  // 8a. RSS Unicode, C0 control-char stripping, CDATA splitting & PHP mojibake normalizer
  const unicodeSample = {
    ...signed0,
    title: 'Long-Form — Typographic Quotes “Alpha” & ‘Beta’ · €420\u0007',
    summary: 'Em-dash — en-dash – ellipsis… CDATA closer ]]> test\u0000'
  };
  const unicodeRss = generateRSSFeed([unicodeSample]);
  assert.ok(unicodeRss.includes('encoding="UTF-8"'), 'RSS XML header must declare UTF-8');
  assert.ok(unicodeRss.includes('Long-Form — Typographic Quotes “Alpha” &amp; ‘Beta’ · €420'), 'RSS must preserve genuine UTF-8 punctuation');
  assert.equal(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(unicodeRss), false, 'RSS must strip invalid XML C0 control chars');
  assert.equal(unicodeRss.includes('\u00E2\u20AC\u201D'), false, 'RSS must never emit Windows-1252 mojibake sequences');

  const feedPhp = fs.readFileSync(path.join(PUBLIC_DIR, 'api', 'feed-dynamic.php'), 'utf8');
  const sharedPhp = fs.readFileSync(path.join(PUBLIC_DIR, 'api', 'lib', 'categories-firestore.php'), 'utf8');
  const productSsrPhp = fs.readFileSync(path.join(PUBLIC_DIR, 'api', 'product-ssr.php'), 'utf8');
  const authorSsrPhp = fs.readFileSync(path.join(PUBLIC_DIR, 'api', 'author-ssr.php'), 'utf8');
  assert.ok(sharedPhp.includes('function eirvanNormalizeUtf8'), 'categories-firestore.php must define eirvanNormalizeUtf8()');
  assert.ok(
    feedPhp.includes('eirvanNormalizeUtf8(') && feedPhp.includes('ENT_XML1'),
    'feed-dynamic.php must normalize UTF-8 / mojibake and escape via ENT_XML1'
  );
  assert.ok(
    feedPhp.includes('eirvanMaxLastMod(') && !feedPhp.includes("<lastmod>{$today}</lastmod>"),
    'feed-dynamic.php must derive bucket <lastmod> from true max(updatedAt, publishedAt), not artificial $today'
  );
  assert.ok(
    feedPhp.includes('for ($p = 2; $p <= $totalHomePages; $p++)') &&
      feedPhp.includes('for ($p = 2; $p <= $totalCatPages; $p++)') &&
      !/for\s*\([^)]*;\s*p\+\+\s*\)/.test(feedPhp),
    'feed-dynamic.php pagination loops must use valid $p++ variable sigils for PHP 8.5'
  );
  assert.ok(
    !/(?<!if\s*\(\s*PHP_VERSION_ID\s*<\s*80000\s*\)\s*\{\s*)curl_close\s*\(/.test(feedPhp) &&
      feedPhp.includes('if (PHP_VERSION_ID < 80000)'),
    'feed-dynamic.php must guard curl_close() behind PHP_VERSION_ID < 80000 for clean PHP 8.5 execution'
  );
  assert.ok(
    productSsrPhp.includes('__EIRVAN_SSR_ROOT_START__') &&
      productSsrPhp.includes('Digital Store Catalog Is Preparing First Releases') &&
      productSsrPhp.includes('X-Robots-Tag: noindex, follow') &&
      productSsrPhp.includes('404.html'),
    'product-ssr.php must wrap storefront/detail pages in the styled index.html template, handle 0-item noindex, and emit 404.html'
  );
  assert.ok(
    authorSsrPhp.includes('eirvanFindAuthorBySlug(') &&
      authorSsrPhp.includes('X-Robots-Tag: noindex, follow') &&
      authorSsrPhp.includes('404.html'),
    'author-ssr.php must serve ProfilePage SSR for valid Firestore authors and true 404 for unknown slugs'
  );

  // 8b. Static dist/store/index.html rendered storefront check (not Suspense fallback)
  const distStoreHtml = fs.readFileSync(path.join(DIST_DIR, 'store', 'index.html'), 'utf8');
  assert.equal(distStoreHtml.includes('Loading store...'), false, 'dist/store/index.html must never contain Loading store... Suspense fallback');
  assert.ok(distStoreHtml.includes('id="eirvan-inline-css"'), 'dist/store/index.html must include compiled inline CSS');
  assert.ok(distStoreHtml.includes('<h1'), 'dist/store/index.html must contain semantic <h1> heading');

  // 8c. Sitemap bucket <lastmod> exactness (must reflect max article/product timestamp, not build Date)
  const fixedOlderOne = {
    ...signed0,
    publishedAt: '2026-02-10T08:00:00Z',
    updatedAt: '2026-02-12T10:30:00Z'
  };
  const fixedOlderTwo = {
    ...signTestArticle(SEED_ARTICLES[8]),
    publishedAt: '2026-03-01T09:00:00Z',
    updatedAt: '2026-03-05T15:45:00Z'
  };
  const fixedSitemap = generateSitemapXml([fixedOlderOne, fixedOlderTwo], { pageSize: 6 });
  const homeUrlBlock = fixedSitemap.match(/<url>\s*<loc>https:\/\/eirvan\.com\/<\/loc>[\s\S]*?<\/url>/)?.[0] || '';
  assert.ok(
    homeUrlBlock.includes('<lastmod>2026-03-05T15:45:00.000Z</lastmod>'),
    'Homepage <lastmod> must equal max(updatedAt, publishedAt) of indexable articles, not today date'
  );

  // 8d. Legacy external Google thumbnail image remediation (without loosening editor validation)
  const legacyGstaticUrl = 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQGYt0nlzWwf5CijP5hjPkjwiPEvpyqcZ4_bsyxnJPy0A&s=10';
  const remediatedInfo = remediateLegacyExternalImageUrl(
    legacyGstaticUrl,
    'What Is Spirituality Meaning Practices and How to Begin',
    'What Is Spirituality Meaning Practices and How to Begin'
  );
  assert.equal(remediatedInfo.remediated, true);
  assert.equal(remediatedInfo.url, '/images/articles/spirituality-mindfulness-1200.webp');
  assert.notEqual(
    remediatedInfo.alt,
    'What Is Spirituality Meaning Practices and How to Begin',
    'Remediated image alt must upgrade away from plain title duplication'
  );
  assert.equal(
    getOptimizedImageUrl(legacyGstaticUrl, 800),
    'https://eirvan.com/images/articles/spirituality-mindfulness-800.webp',
    'getOptimizedImageUrl must map remediated legacy external URL to responsive self-hosted width variant'
  );
  assert.equal(
    validateAndNormalizeArticleImageUrl(legacyGstaticUrl).valid,
    false,
    'Strict editor/publisher image validator must still reject external URLs'
  );

  // 8e. Targeted incremental (--affected) build mode updates only changed articles & cleans removed ones
  const tmpIncDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eirvan-seo-inc-'));
  const tmpIncCache = path.join(os.tmpdir(), `eirvan-seo-cache-${Date.now()}.json`);
  try {
    const incTemplate = fs
      .readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8')
      .replace(/<!-- __EIRVAN_SSR_ROOT_START__ -->[\s\S]*?<!-- __EIRVAN_SSR_ROOT_END__ -->/, '<div id="root"></div>');
    const incArtA = signTestArticle({ ...SEED_ARTICLES[0], updatedAt: '2026-11-14T10:00:00Z' });
    const incArtB = signTestArticle({ ...SEED_ARTICLES[8], updatedAt: '2026-11-14T11:00:00Z' });

    const firstRun = await generateStaticSeoSite({
      outDir: tmpIncDir,
      templateHtml: incTemplate,
      articles: [incArtA, incArtB],
      syncPublicDir: false,
      cacheFilePath: tmpIncCache
    });
    assert.equal(firstRun.modeExecuted, 'full');
    assert.equal(firstRun.regeneratedArticleSlugs.length, 2);

    // Edit incArtA title/summary while leaving incArtB identical -> incremental run must skip incArtB
    const editedArtA = signTestArticle({
      ...SEED_ARTICLES[0],
      title: 'Quantum Neuromorphic Silicon Updated Title',
      summary: 'Updated concise summary for targeted incremental build test.',
      updatedAt: '2026-12-01T12:00:00Z'
    });
    const secondRun = await generateStaticSeoSite({
      outDir: tmpIncDir,
      templateHtml: incTemplate,
      articles: [editedArtA, incArtB],
      syncPublicDir: false,
      mode: 'affected',
      cacheFilePath: tmpIncCache
    });
    assert.equal(secondRun.modeExecuted, 'affected');
    assert.deepEqual(secondRun.regeneratedArticleSlugs, [incArtA.slug]);
    assert.deepEqual(secondRun.skippedArticleSlugs, [incArtB.slug]);
    assert.ok(
      fs.readFileSync(path.join(tmpIncDir, 'articles', incArtA.slug, 'index.html'), 'utf8').includes('Quantum Neuromorphic Silicon Updated Title'),
      'Incremental build must update modified article HTML'
    );

    // Archive incArtB -> incremental run must remove deleted/unpublished article HTML directory
    const thirdRun = await generateStaticSeoSite({
      outDir: tmpIncDir,
      templateHtml: incTemplate,
      articles: [editedArtA],
      syncPublicDir: false,
      mode: 'affected',
      cacheFilePath: tmpIncCache
    });
    assert.equal(thirdRun.modeExecuted, 'affected');
    assert.deepEqual(thirdRun.removedArticleSlugs, [incArtB.slug]);
    assert.equal(fs.existsSync(path.join(tmpIncDir, 'articles', incArtB.slug)), false, 'Incremental build must remove deleted/archived article route');
  } finally {
    fs.rmSync(tmpIncDir, { recursive: true, force: true });
    fs.rmSync(tmpIncCache, { force: true });
  }

  console.log('[PASS] 8. R5 SEO & SSR remediations (RSS UTF-8, Store SSR, Author SSR, Sitemap <lastmod>, External Image Remediation, --affected Build) verified.\n');
  console.log('ALL 8 PHASE 3D & R5 SEO REMEDIATION CHECKS PASSED.');
}

runSeoVerification().catch(err => {
  console.error('[SEO TEST FAILURE]', err);
  process.exit(1);
});
