import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  JSON_MAKER_PROMPT,
  parseAndMapArticleJson,
  SAMPLE_IMPORT_ARTICLE_JSON
} from './src/utils/articleJsonImport.js';
import { CATEGORY_HUBS } from './src/data/categories.js';
import { DEFAULT_AUTHORS } from './src/data/authors.js';
import {
  enhanceEditorialTables,
  sanitizeArticleHtml,
  unwrapEditorialTables
} from './src/utils/sanitize.js';
import {
  isAdminStudioShortcut,
  isEditableKeyboardTarget
} from './src/utils/adminShortcut.js';
import type { Article } from './src/types/blog.js';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== Group A: PHP Encoding, Strict Types & Dynamic Feed Parity ===');

const apiDir = path.join(process.cwd(), 'public', 'api');
function listPhp(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listPhp(full));
    else if (entry.name.endsWith('.php')) out.push(full);
  }
  return out.sort();
}

const phpFiles = listPhp(apiDir);
test('All public/api/**/*.php files have zero UTF-8 BOM and valid strict_types header', () => {
  assert.ok(phpFiles.length >= 19, `Expected >= 19 PHP files, found ${phpFiles.length}`);
  for (const file of phpFiles) {
    const buf = fs.readFileSync(file);
    assert.ok(
      !(buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf),
      `UTF-8 BOM detected in ${path.relative(process.cwd(), file)}`
    );
    const head = buf.subarray(0, 64).toString('utf8');
    assert.match(
      head,
      /^<\?php\s*declare\s*\(\s*strict_types\s*=\s*1\s*\)\s*;/,
      `Missing/misplaced declare(strict_types=1); in ${path.relative(process.cwd(), file)}`
    );
  }
});

test('public/api/feed-dynamic.php excludes drafts/future/noindex, has UTF-8 em dash, and reuses eirvanHttpRequest fallback', () => {
  const php = fs.readFileSync(path.join(apiDir, 'feed-dynamic.php'), 'utf8');
  assert.match(php, /status.*published/);
  assert.match(php, /scheduledAt/);
  assert.match(php, /noindex\|none/);
  assert.match(php, /serveStaticFallback/);
  assert.match(php, /application\/xml; charset=utf-8/);
  assert.match(php, /application\/rss\+xml; charset=utf-8/);
  assert.ok(php.includes('— Explore, Learn & Stay Informed'), 'RSS title must contain proper UTF-8 em dash');
  assert.ok(!php.includes('â€'), 'PHP feed must not contain UTF-8 mojibake');
  assert.ok(
    (php.match(/eirvanHttpRequest\(/g) || []).length >= 2,
    'digitalProducts and affiliateProducts queries should reuse eirvanHttpRequest() for non-cURL stream fallback'
  );
});

test('public/.htaccess preserves dynamic sitemap.xml, rss.xml, and feed.xml rewrites', () => {
  const ht = fs.readFileSync(path.join(process.cwd(), 'public', '.htaccess'), 'utf8');
  assert.match(ht, /RewriteRule \^sitemap\\\.xml\$ \/api\/feed-dynamic\.php\?type=sitemap \[L\]/);
  assert.match(ht, /RewriteRule \^\(rss\|feed\)\\\.xml\$ \/api\/feed-dynamic\.php\?type=rss \[L\]/);
});

console.log('\n=== Group B: JSON Importer, Structured Blocks & Validation ===');

test('SAMPLE_IMPORT_ARTICLE_JSON imports cleanly with semantic table and clears approval', () => {
  const res = parseAndMapArticleJson(SAMPLE_IMPORT_ARTICLE_JSON);
  assert.equal(res.success, true, `Sample failed: ${res.errors.join('; ')}`);
  assert.ok(res.mappedForm?.contentHtml?.includes('<table>'), 'Sample should include semantic <table>');
  assert.equal(res.mappedForm?.humanReviewed, false);
  assert.equal(res.mappedForm?.approval, undefined);
  assert.ok((res.summary?.headingsCount || 0) >= 2);
});

test('Structured contentBlocks converts headings, paragraphs, lists, quotes, images, and tables', () => {
  const payload = JSON.stringify({
    title: 'NVMe Storage Comparison Guide',
    category: 'Technology',
    topicCluster: 'Web Hosting & Cloud',
    author: 'Evelyn Vance',
    status: 'published',
    contentBlocks: [
      { type: 'heading', level: 2, text: 'Benchmark Methodology' },
      { type: 'paragraph', text: 'Measured 4K random read/write latency across two hosting tiers.' },
      {
        type: 'table',
        caption: 'Latency Summary',
        headers: ['Tier', 'P99 Write (ms)'],
        rows: [
          ['NVMe VPS', '1.8'],
          ['Bare Metal', '0.6']
        ]
      },
      { type: 'list', ordered: true, items: ['Warm up cache', 'Run 60s steady load'] },
      { type: 'blockquote', text: 'Tail latency matters more than peak throughput.', citation: 'Lab Notes' },
      { type: 'image', src: '/images/articles/web-hosting-provider-1200.webp', alt: 'Server rack photo', caption: 'Test rig' }
    ]
  });

  const res = parseAndMapArticleJson(payload);
  assert.equal(res.success, true, `contentBlocks import failed: ${res.errors.join('; ')}`);
  assert.equal(res.mappedForm?.status, 'in_review', 'Published status must stage as in_review');
  const html = res.mappedForm?.contentHtml || '';
  assert.match(html, /<h2 id="benchmark-methodology">Benchmark Methodology<\/h2>/);
  assert.match(html, /<table><caption>Latency Summary<\/caption>/);
  assert.match(html, /<th scope="col">Tier<\/th>/);
  assert.match(html, /<ol><li>Warm up cache<\/li><li>Run 60s steady load<\/li><\/ol>/);
  assert.match(html, /<blockquote>/);
  assert.match(html, /<figure><img src="\/images\/articles\/web-hosting-provider-1200\.webp"/);
});

test('Unsupported block type is rejected explicitly (never silently dropped)', () => {
  const payload = JSON.stringify({
    title: 'Bad Block Test',
    contentBlocks: [{ type: 'raw_iframe_widget', html: '<iframe src="https://evil.test"></iframe>' }]
  });
  const res = parseAndMapArticleJson(payload);
  assert.equal(res.success, false);
  assert.ok(res.errors.some(e => /Unsupported block type "raw_iframe_widget"/i.test(e)));
});

test('Unknown top-level JSON keys trigger explicit warnings instead of silent drop', () => {
  const payload = JSON.stringify({
    title: 'Unknown Key Test Article',
    contentHtml: '<h2>Overview</h2><p>Body paragraph.</p>',
    madeUpCustomKey: 'abc',
    extraFlag: true
  });
  const res = parseAndMapArticleJson(payload);
  assert.equal(res.success, true);
  assert.ok(
    res.warnings.some(w => w.includes('madeUpCustomKey') && w.includes('extraFlag')),
    `Expected warning naming unknown keys, got: ${JSON.stringify(res.warnings)}`
  );
});

test('Updating existing article preserves id, views, and all omitted optional metadata while clearing approval', () => {
  const existing: Article = {
    id: 'art-existing-99',
    slug: 'existing-slug',
    title: 'Existing Title',
    metaTitle: 'Existing Meta Title Here For SEO',
    metaDescription: 'Existing meta description long enough for verification checks in tests and editorial auditing.',
    canonicalUrl: 'https://eirvan.com/articles/existing-slug',
    category: 'Business',
    topicCluster: 'Operations & Pricing',
    tags: ['Cloud', 'Pricing'],
    targetKeywords: ['unit economics'],
    focusTopic: 'unit economics',
    secondaryTopics: ['Margin Analysis'],
    previousSlugs: ['old-slug'],
    relatedArticleIds: ['art-001'],
    articleType: 'BlogPosting',
    robotsDirective: 'noindex, follow',
    searchIntent: 'commercial',
    aiAssisted: true,
    author: { name: 'Marcus Sterling', slug: 'marcus-sterling', role: 'Editor' },
    publishedAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
    readTimeMinutes: 5,
    featuredImage: '/images/articles/existing-hero-1200.webp',
    socialImage: 'https://eirvan.com/images/articles/existing-hero-1200.jpg',
    imageAlt: 'Existing verified hero illustration',
    summary: 'Existing summary preserved across partial updates.',
    contentHtml: '<h2>Old</h2><p>Old body</p>',
    headings: [{ id: 'old', text: 'Old', level: 2 }],
    sources: [{ title: 'Source', publisher: 'Pub', url: 'https://example.org', year: '2026', dateStatus: 'published' }],
    faqs: [{ question: 'Q?', answer: 'A.' }],
    changelog: [{ date: '2026-10-02', note: 'Initial.' }],
    isFeatured: true,
    isTrending: true,
    status: 'published',
    views: 4321
  };
  const res = parseAndMapArticleJson(
    JSON.stringify({
      title: 'Updated Title',
      contentHtml: '<h2>New</h2><p>Updated body copy.</p>'
    }),
    { existingArticle: existing }
  );
  assert.equal(res.success, true);
  assert.equal(res.mappedForm?.id, 'art-existing-99');
  assert.equal(res.mappedForm?.slug, 'existing-slug');
  assert.equal(res.mappedForm?.category, 'Business');
  assert.equal(res.mappedForm?.topicCluster, 'Operations & Pricing');
  assert.equal(res.mappedForm?.author?.slug, 'marcus-sterling');
  assert.equal(res.mappedForm?.articleType, 'BlogPosting');
  assert.equal(res.mappedForm?.robotsDirective, 'noindex, follow');
  assert.equal(res.mappedForm?.searchIntent, 'commercial');
  assert.equal(res.mappedForm?.aiAssisted, true);
  assert.equal(res.mappedForm?.isFeatured, true);
  assert.equal(res.mappedForm?.isTrending, true);
  assert.equal(res.mappedForm?.summary, existing.summary);
  assert.equal(res.mappedForm?.metaTitle, existing.metaTitle);
  assert.equal(res.mappedForm?.metaDescription, existing.metaDescription);
  assert.deepEqual(res.mappedForm?.tags, existing.tags);
  assert.deepEqual(res.mappedForm?.targetKeywords, existing.targetKeywords);
  assert.deepEqual(res.mappedForm?.previousSlugs, existing.previousSlugs);
  assert.deepEqual(res.mappedForm?.relatedArticleIds, existing.relatedArticleIds);
  assert.deepEqual(res.mappedForm?.sources, existing.sources);
  assert.deepEqual(res.mappedForm?.faqs, existing.faqs);
  assert.deepEqual(res.mappedForm?.changelog, existing.changelog);
  assert.equal(res.mappedForm?.views, 4321);
  assert.equal(res.mappedForm?.featuredImage, existing.featuredImage);
  assert.equal(res.mappedForm?.socialImage, existing.socialImage);
  assert.equal(res.mappedForm?.imageAlt, existing.imageAlt);
  assert.equal(res.mappedForm?.status, 'in_review');
  assert.equal(res.mappedForm?.humanReviewed, false);
  assert.equal(res.mappedForm?.approval, undefined);
});

console.log('\n=== Group C: Table Sanitization, Responsive Wrapping & Editorial CSS ===');

test('Sanitize strips inline style, script, and event handlers from tables while preserving structure', () => {
  const dirty = '<table style="width:9999px;background:red" onclick="alert(1)"><thead><tr><th scope="col" style="color:lime">Name</th></tr></thead><tbody><tr><td onmouseover="x()">Item<script>alert(2)</script></td></tr></tbody></table>';
  const clean = sanitizeArticleHtml(dirty);
  assert.ok(!/style=/i.test(clean), 'Inline style must be stripped');
  assert.ok(!/onclick=|onmouseover=/i.test(clean), 'Event handlers must be stripped');
  assert.ok(!/<script/i.test(clean), 'Script tags must be stripped');
  assert.match(clean, /<table\b/);
  assert.match(clean, /<th scope="col">Name<\/th>/);
});

test('enhanceEditorialTables wraps tables once (idempotent) and unwrapEditorialTables restores raw table', () => {
  const raw = '<table><thead><tr><th scope="col">A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>';
  const once = enhanceEditorialTables(raw);
  assert.equal((once.match(/editorial-table-wrap/g) || []).length, 1);
  assert.match(once, /role="region"/);
  assert.match(once, /tabindex="0"/);
  const twice = enhanceEditorialTables(once);
  assert.equal((twice.match(/editorial-table-wrap/g) || []).length, 1, 'Must never double-wrap');
  const unwrapped = unwrapEditorialTables(twice);
  assert.equal(unwrapped, raw);
});

test('src/index.css defines Premium Editorial table styling & mobile overflow containment', () => {
  const css = fs.readFileSync(path.join(process.cwd(), 'src', 'index.css'), 'utf8');
  assert.match(css, /\.editorial-table-wrap\s*\{[\s\S]*overflow-x:\s*auto/);
  assert.match(css, /\.prose-editorial thead th/);
  assert.match(css, /\.prose-editorial tbody tr:nth-child\(even\)/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /\.dark \.editorial-table-wrap/);
});

test('public/api/article-ssr.php applies wrapEditorialTablesPhp and prose-editorial parity', () => {
  const ssr = fs.readFileSync(path.join(apiDir, 'article-ssr.php'), 'utf8');
  assert.match(ssr, /function wrapEditorialTablesPhp/);
  assert.match(ssr, /editorial-table-wrap/);
  assert.match(ssr, /prose-editorial/);
});

console.log('\n=== Group D: Admin Studio Keyboard Shortcut (Alt + Shift + A) ===');

test('isAdminStudioShortcut matches Alt+Shift+A strictly and rejects modifiers/repeats/inputs', () => {
  assert.equal(isAdminStudioShortcut({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code: 'KeyA', key: 'A' }), true);
  assert.equal(isAdminStudioShortcut({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code: 'KeyA', key: 'a', repeat: true }), false);
  assert.equal(isAdminStudioShortcut({ altKey: true, shiftKey: true, ctrlKey: true, metaKey: false, code: 'KeyA', key: 'A' }), false);
  assert.equal(isAdminStudioShortcut({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: true, code: 'KeyA', key: 'A' }), false);
  assert.equal(isAdminStudioShortcut({ altKey: false, shiftKey: true, ctrlKey: false, metaKey: false, code: 'KeyA', key: 'A' }), false);
  assert.equal(isAdminStudioShortcut({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code: 'KeyB', key: 'B' }), false);

  const inputEl = { tagName: 'INPUT' } as unknown as EventTarget;
  const textareaEl = { tagName: 'TEXTAREA' } as unknown as EventTarget;
  const selectEl = { tagName: 'SELECT' } as unknown as EventTarget;
  const editableEl = { tagName: 'DIV', isContentEditable: true } as unknown as EventTarget;
  assert.equal(isEditableKeyboardTarget(inputEl), true);
  assert.equal(isEditableKeyboardTarget(textareaEl), true);
  assert.equal(isEditableKeyboardTarget(selectEl), true);
  assert.equal(isEditableKeyboardTarget(editableEl), true);

  assert.equal(
    isAdminStudioShortcut({ altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, code: 'KeyA', key: 'A', target: editableEl }),
    false
  );
});

test('App.tsx wires Alt+Shift+A through existing /admin auth gate and Footer exposes hint', () => {
  const appTsx = fs.readFileSync(path.join(process.cwd(), 'src', 'App.tsx'), 'utf8');
  assert.match(appTsx, /isAdminStudioShortcut/);
  assert.match(appTsx, /addEventListener\('keydown'/);
  assert.match(appTsx, /removeEventListener\('keydown'/);
  const footerTsx = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'Footer.tsx'), 'utf8');
  assert.match(footerTsx, /aria-keyshortcuts="Alt\+Shift\+A"/);
});

console.log('\n=== Group E: Copy JSON Prompt & Guide Synchronization ===');

test('JSON_MAKER_PROMPT matches Section 2 of JSON_ARTICLE_IMPORT_GUIDE.md verbatim and includes live schema', () => {
  const guide = fs.readFileSync(path.join(process.cwd(), 'JSON_ARTICLE_IMPORT_GUIDE.md'), 'utf8');
  const promptMatch = guide.match(/## 2\. Copy-Ready JSON Maker Prompt[\s\S]*?```text\n([\s\S]*?)\n```/);
  assert.ok(promptMatch?.[1], 'Missing fenced text prompt in Section 2 of JSON_ARTICLE_IMPORT_GUIDE.md');
  assert.equal(promptMatch[1], JSON_MAKER_PROMPT, 'JSON_MAKER_PROMPT drifted from JSON_ARTICLE_IMPORT_GUIDE.md');

  // Verify self-contained: no dangling section cross-references inside prompt
  assert.equal(/Section \d+\.\d+/i.test(JSON_MAKER_PROMPT), false);
  // Verify no contradictory external http:// image URL claim in guide
  assert.equal(guide.includes('or external `https://...` / `http://...` URLs'), false);
  // Verify H1 is not falsely listed as an allowed sanitized tag
  assert.equal(guide.includes('Headings: `h1`, `h2`'), false);

  // Every active category and all topic clusters must appear in JSON_MAKER_PROMPT
  for (const hub of CATEGORY_HUBS) {
    assert.ok(JSON_MAKER_PROMPT.includes(`"${hub.name}"`), `Missing category "${hub.name}"`);
    for (const cluster of hub.clusters) {
      assert.ok(JSON_MAKER_PROMPT.includes(`"${cluster}"`), `Missing cluster "${cluster}"`);
    }
  }
  // Every canonical author name and slug must appear in JSON_MAKER_PROMPT
  for (const author of DEFAULT_AUTHORS) {
    assert.ok(JSON_MAKER_PROMPT.includes(`"${author.name}"`), `Missing author "${author.name}"`);
    assert.ok(JSON_MAKER_PROMPT.includes(`"${author.slug}"`), `Missing author slug "${author.slug}"`);
  }
  // All 8 contentBlocks types and protected fields must be present
  for (const blockType of ['heading', 'paragraph', 'list', 'blockquote', 'image', 'code', 'table', 'divider']) {
    assert.ok(JSON_MAKER_PROMPT.includes(`"type": "${blockType}"`), `Missing block type "${blockType}"`);
  }
  assert.ok(JSON_MAKER_PROMPT.includes('reviewedAt'));
  assert.ok(JSON_MAKER_PROMPT.includes('"tools"'));
});

test('All JSON examples in JSON_ARTICLE_IMPORT_GUIDE.md pass parseAndMapArticleJson with zero errors', () => {
  const guide = fs.readFileSync(path.join(process.cwd(), 'JSON_ARTICLE_IMPORT_GUIDE.md'), 'utf8');
  const blocks = [...guide.matchAll(/```json\n([\s\S]*?)\n```/g)];
  assert.ok(blocks.length >= 6, `Expected >= 6 JSON examples, found ${blocks.length}`);
  blocks.forEach((m, idx) => {
    const res = parseAndMapArticleJson(m[1]);
    assert.equal(res.success, true, `Guide example #${idx + 1} failed: ${res.errors.join('; ')}`);
    assert.equal(res.errors.length, 0);
  });
});

test('AdminDashboard.tsx exposes Copy JSON Prompt using JSON_MAKER_PROMPT alongside Copy JSON Guide', () => {
  const adminTsx = fs.readFileSync(path.join(process.cwd(), 'src', 'components', 'admin', 'AdminDashboard.tsx'), 'utf8');
  assert.match(adminTsx, /JSON_MAKER_PROMPT/);
  assert.match(adminTsx, /handleCopyJsonPrompt/);
  assert.match(adminTsx, /Copy JSON Prompt/);
  assert.match(adminTsx, /handleCopyJsonGuide/);
  assert.match(adminTsx, /Copy JSON Guide/);
  assert.match(adminTsx, /Copy Full Guide/);
});

test('Prompt-conforming contentBlocks payload imports cleanly with table and zero unknown-key warnings', () => {
  const payload = JSON.stringify({
    title: 'Choosing Business Email Hosting for Small Teams',
    slug: 'choosing-business-email-hosting-small-teams',
    metaTitle: 'Choosing Business Email Hosting for Small Teams (2026)',
    metaDescription: 'Practical comparison of custom-domain business email hosting covering SPF, DKIM, DMARC deliverability, mailbox storage, pricing, and migration controls.',
    summary: 'An editorial guide comparing custom-domain business email platforms across security, storage, and administrative reliability.',
    category: 'Technology',
    topicCluster: 'Web Hosting & Cloud',
    author: 'Evelyn Vance',
    status: 'draft',
    articleType: 'Article',
    robotsDirective: 'index, follow',
    searchIntent: 'commercial',
    aiAssisted: false,
    featuredImage: 'https://www.eirvan.com/images/articles/business-email-hosting-1200.webp',
    socialImage: '/images/articles/business-email-hosting-1200.jpg',
    imageAlt: 'Business email hosting architecture comparison with SPF DKIM and DMARC records',
    tags: ['Business Email', 'DNS Security'],
    targetKeywords: ['business email hosting', 'spf dkim dmarc'],
    focusTopic: 'business email hosting',
    contentBlocks: [
      { type: 'heading', level: 2, id: 'core-criteria', text: 'Core Deliverability and Storage Criteria' },
      { type: 'paragraph', html: 'Teams migrating off free mailboxes should review our <a href="/articles/business-email-hosting">business email setup checklist</a> and <a href="/editorial-policy">editorial standards</a>.' },
      {
        type: 'table',
        caption: 'Business Email Plan Comparison',
        headers: ['Feature', 'Starter Tier', 'Growth Tier'],
        rows: [
          ['Storage per Mailbox', '15 GB', '50 GB'],
          ['DMARC Reporting', 'Basic', 'Automated']
        ]
      },
      { type: 'image', src: '/images/articles/business-email-hosting-800.webp', alt: 'Custom domain email routing diagram for small teams', caption: 'DNS authentication records govern inbox placement.' },
      { type: 'list', ordered: false, items: ['Enable 2FA for all admins.', 'Verify SPF, DKIM, and DMARC alignment.'] },
      { type: 'blockquote', text: 'DNS authentication must pass before bulk mailbox migration begins.', citation: 'EIRVAN Editorial Desk' },
      { type: 'divider' }
    ],
    sources: [
      {
        title: 'DMARC Overview and Specification',
        publisher: 'DMARC.org',
        url: 'https://dmarc.org/',
        dateStatus: 'undated-evergreen',
        accessedAt: '2026-12-20'
      }
    ],
    faqs: [{ question: 'Why is DMARC required?', answer: 'DMARC instructs receiving mail servers how to handle messages failing SPF or DKIM checks.' }],
    changelog: [{ date: '2026-12-20', note: 'Initial comparison draft.' }]
  });
  const res = parseAndMapArticleJson(payload);
  assert.equal(res.success, true, res.errors.join('; '));
  assert.equal(res.mappedForm?.featuredImage, 'https://eirvan.com/images/articles/business-email-hosting-1200.webp');
  assert.ok(res.mappedForm?.contentHtml?.includes('<table><caption>Business Email Plan Comparison</caption>'));
  assert.equal(res.mappedForm?.contentHtml?.includes('editorial-table-wrap'), false);
  assert.equal(
    res.warnings.some((w) => w.includes('Unsupported/unrecognized JSON field')),
    false
  );
  const wrapped = enhanceEditorialTables(sanitizeArticleHtml(res.mappedForm!.contentHtml!));
  assert.equal((wrapped.match(/editorial-table-wrap/g) || []).length, 1);
});

console.log(`\nAll ${passed} reconciliation & editorial regression test(s) PASSED.`);

