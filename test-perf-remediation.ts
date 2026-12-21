import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearPerfEntries,
  getPerfEntries,
  getPerfSummaryByLabel,
  isPerfMonitorEnabled,
  startPerfSpan
} from './src/utils/perfMonitor';
import { getDeviceCategoryFromWidth } from './src/utils/publicDevice';
import {
  invalidatePublicFirestoreRestCache,
  isFirestoreRestNegativeCached,
  markFirestoreRestNegativeCache
} from './src/services/firestore-rest';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(err);
    failed++;
  }
}

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

// 1. perfMonitor gating & PII stripping
test('perfMonitor is disabled by default outside DEV and without query/localStorage flag', () => {
  clearPerfEntries();
  assert.equal(isPerfMonitorEnabled(), false);
  const end = startPerfSpan('test.disabled');
  end({ status: 'ok', count: 1 });
  assert.equal(getPerfEntries().length, 0);
});

test('perfMonitor records durations and strips disallowed/PII keys when enabled via localStorage flag', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const store = new Map<string, string>([['eirvan_perf_debug', '1']]);
  (globalThis as { window?: unknown }).window = {
    location: { search: '' },
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null
    }
  };
  try {
    clearPerfEntries();
    assert.equal(isPerfMonitorEnabled(), true);
    const end = startPerfSpan('rest.articles.list');
    end({
      status: 'ok',
      count: 12,
      route: '/articles/sample?secret=abc#frag',
      email: 'admin@example.com',
      token: 'bearer-xyz',
      userId: 'uid-123'
    } as Record<string, string | number | boolean>);
    const recorded = getPerfEntries();
    assert.equal(recorded.length, 1);
    assert.equal(recorded[0].label, 'rest.articles.list');
    assert.equal(typeof recorded[0].durationMs, 'number');
    assert.equal(recorded[0].meta?.status, 'ok');
    assert.equal(recorded[0].meta?.count, 12);
    assert.equal(recorded[0].meta?.route, '/articles/sample');
    assert.equal('email' in (recorded[0].meta || {}), false);
    assert.equal('token' in (recorded[0].meta || {}), false);
    assert.equal('userId' in (recorded[0].meta || {}), false);
    const summary = getPerfSummaryByLabel();
    assert.equal(summary['rest.articles.list'].count, 1);
  } finally {
    clearPerfEntries();
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

// 2. publicDevice breakpoints
test('publicDevice maps viewport widths to expected ad device categories', () => {
  assert.equal(getDeviceCategoryFromWidth(320), 'mobile');
  assert.equal(getDeviceCategoryFromWidth(767), 'mobile');
  assert.equal(getDeviceCategoryFromWidth(768), 'tablet');
  assert.equal(getDeviceCategoryFromWidth(1023), 'tablet');
  assert.equal(getDeviceCategoryFromWidth(1024), 'desktop');
  assert.equal(getDeviceCategoryFromWidth(1440), 'desktop');
});

// 3. firestore-rest negative cache behavior
test('firestore-rest negative cache stores 403/404, ignores 500, and clears on invalidate', () => {
  invalidatePublicFirestoreRestCache();
  markFirestoreRestNegativeCache('test:missing-doc', 404, 60_000);
  markFirestoreRestNegativeCache('test:denied-col', 403, 60_000);
  markFirestoreRestNegativeCache('test:server-err', 500, 60_000);
  assert.equal(isFirestoreRestNegativeCached('test:missing-doc'), true);
  assert.equal(isFirestoreRestNegativeCached('test:denied-col'), true);
  assert.equal(isFirestoreRestNegativeCached('test:server-err'), false);
  invalidatePublicFirestoreRestCache('test:missing');
  assert.equal(isFirestoreRestNegativeCached('test:missing-doc'), false);
  assert.equal(isFirestoreRestNegativeCached('test:denied-col'), true);
  invalidatePublicFirestoreRestCache();
  assert.equal(isFirestoreRestNegativeCached('test:denied-col'), false);
});

// 4. Static architecture & regression assertions
test('App.tsx does not eagerly initialize Firebase Reader Auth on anonymous article routes', () => {
  const app = readSource('src/App.tsx');
  const needsReaderMatch = app.match(/const needsReaderAuth\s*=\s*[\s\S]*?;/);
  assert.ok(needsReaderMatch, 'needsReaderAuth declaration not found in src/App.tsx');
  assert.equal(
    needsReaderMatch[0].includes("route.routeType === 'article'"),
    false,
    'Anonymous article routes must not trigger eager Firebase Reader Auth initialization'
  );
  assert.ok(needsReaderMatch[0].includes("route.routeType === 'account'"));
  assert.ok(needsReaderMatch[0].includes('hasReaderSessionHint()'));
});

test('App.tsx lazy-loads non-critical UI bundles', () => {
  const app = readSource('src/App.tsx');
  assert.ok(app.includes('getLoadedToolsPage') && app.includes('loadToolsPage'), 'ToolsPage must load dynamically via toolsPageLoader');
  for (const mod of [
    'AdBanner',
    'FAQSection',
    'AdNetworkLoader',
    'AdPlacement',
    'AdConsentBanner',
    'AdConsentPreferencesModal'
  ]) {
    assert.ok(
      new RegExp(`const\\s+${mod}\\s*=\\s*lazyWithRetry\\(`).test(app),
      `${mod} must be lazy-loaded via lazyWithRetry in src/App.tsx`
    );
  }
});

test('ArticleView.tsx lazy-loads ArticleCommentsSection', () => {
  const src = readSource('src/components/ArticleView.tsx');
  assert.ok(
    /const\s+ArticleCommentsSection\s*=\s*React\.lazy\(/.test(src) ||
      /const\s+ArticleCommentsSection\s*=\s*lazy\(/.test(src),
    'ArticleCommentsSection must be lazy-loaded in ArticleView.tsx'
  );
});

test('AdDisclosure.tsx removes low-contrast text-stone-400 and includes dark-mode contrast classes', () => {
  const src = readSource('src/components/advertising/AdDisclosure.tsx');
  assert.equal(src.includes('text-stone-400'), false, 'AdDisclosure must not use low-contrast text-stone-400');
  assert.ok(src.includes('dark:text-'), 'AdDisclosure must include explicit dark-mode text contrast');
});

test('SponsoredPlacementCard.tsx and AdBanner.tsx use accessible contrast and touch targets', () => {
  const sponsored = readSource('src/components/sponsorship/SponsoredPlacementCard.tsx');
  const adBanner = readSource('src/components/AdBanner.tsx');
  assert.equal(sponsored.includes('text-stone-400'), false);
  assert.equal(adBanner.includes('text-stone-400'), false);
  assert.ok(sponsored.includes('min-h-[44px]'));
});

test('ArticleCard.tsx enforces 44px mobile touch targets without nested anchor tags', () => {
  const card = readSource('src/components/ArticleCard.tsx');
  assert.ok(card.includes('min-h-[44px]'), 'ArticleCard must use min-h-[44px] touch targets');
  assert.ok(card.includes('min-w-[44px]'), 'ArticleCard icon controls must use min-w-[44px] touch targets');
  const anchorDepthCheck = (html: string) => {
    const tokens = html.match(/<\/?a\b/g) || [];
    let depth = 0;
    for (const tok of tokens) {
      if (tok === '<a') {
        depth++;
        if (depth > 1) return false;
      } else {
        depth = Math.max(0, depth - 1);
      }
    }
    return true;
  };
  assert.equal(anchorDepthCheck(card), true, 'ArticleCard must not nest <a> elements');
});

test('firestore-rest.ts removes cache: no-store on advertising settings and skips optional empty global settings', () => {
  const src = readSource('src/services/firestore-rest.ts');
  assert.equal(
    src.includes("cache: 'no-store'"),
    false,
    'firestore-rest.ts must not force cache: no-store on public REST reads'
  );
  assert.ok(src.includes('isFirestoreRestNegativeCached'));
  assert.ok(src.includes('products.length > 0 && !isFirestoreRestNegativeCached(settingsKey)'));
  assert.ok(src.includes('hasAnyActiveDocs && !isFirestoreRestNegativeCached(settingsKey)'));
  assert.ok(src.includes('const skipSettingsFetch = isFirestoreRestNegativeCached(settingsKey)'));
});

test('AdminDashboard.tsx exposes accurate saving state and never fakes success on remote save failure', () => {
  const admin = readSource('src/components/admin/AdminDashboard.tsx');
  assert.ok(admin.includes('isSavingArticle'));
  assert.ok(admin.includes('disabled={isSavingArticle}'));
  assert.ok(admin.includes('Saving…'));
  assert.equal(
    admin.includes("console.warn('Firestore save notice', e)"),
    false,
    'handleSaveArticle must not swallow Firestore failures and pretend the story saved'
  );
  assert.ok(admin.includes('Changes were not confirmed as saved in Firestore'));
});

test('firebase-admin.ts deduplicates auth lookup, parallelizes article/private writes, and invalidates REST cache', () => {
  const src = readSource('src/services/firebase-admin.ts');
  const fnStart = src.indexOf('async saveArticle(');
  const fnEnd = src.indexOf('async deleteArticle(', fnStart);
  assert.ok(fnStart >= 0 && fnEnd > fnStart);
  const body = src.slice(fnStart, fnEnd);
  const authCalls = body.match(/getFirebaseAuth\(\)/g) || [];
  assert.equal(authCalls.length, 1, 'saveArticle should call getFirebaseAuth() at most once');
  assert.ok(body.includes('writeBatch(db)'), 'saveArticle should use atomic writeBatch(db)');
  assert.ok(body.includes('await batch.commit()'), 'saveArticle should commit atomically via batch.commit()');
  assert.ok(body.includes("invalidatePublicFirestoreRestCache('articles:')"));
});

test('comments-service.ts uses negative cache and removes cache: no-store', () => {
  const src = readSource('src/services/comments-service.ts');
  assert.equal(src.includes("cache: 'no-store'"), false);
  assert.ok(src.includes('NEGATIVE_CACHE') || src.includes('negative') || src.includes('404'));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  process.exit(1);
}
