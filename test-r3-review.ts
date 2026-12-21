import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearPerfEntries,
  getPerfEntries,
  startPerfSpan
} from './src/utils/perfMonitor';
import {
  fetchCategoriesRest,
  fetchPublishedArticlesRest,
  getFirestoreRestAuthScope,
  invalidatePublicFirestoreRestCache,
  isFirestoreRestNegativeCached,
  markFirestoreRestNegativeCache,
  setFirestoreRestAuthScope
} from './src/services/firestore-rest';
import {
  clearCommunitySettingsCache,
  fetchCommunitySettings,
  setCommunitySettingsAuthScope
} from './src/services/comments-service';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}`);
    console.error(err);
    failed++;
  }
}

function createMockSessionStorage() {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
    removeItem(k: string) {
      map.delete(k);
    },
    clear() {
      map.clear();
    },
    _dump() {
      return Object.fromEntries(map.entries());
    }
  };
}

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

async function run() {
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as { window?: unknown }).window;

  try {
    // -----------------------------------------------------------------------
    // 1. FIRESTORE WRITE ATOMICITY (Static + Simulated Failure Semantics)
    // -----------------------------------------------------------------------
    await test('saveArticle and deleteArticle use atomic writeBatch (never non-atomic Promise.all)', () => {
      const src = readSource('src/services/firebase-admin.ts');
      const saveStart = src.indexOf('async saveArticle(');
      const delStart = src.indexOf('async deleteArticle(', saveStart);
      const endDel = src.indexOf('async recordAdInteraction(', delStart);
      assert.ok(saveStart >= 0 && delStart > saveStart && endDel > delStart);

      const saveBody = src.slice(saveStart, delStart);
      assert.ok(saveBody.includes('writeBatch(db)'), 'saveArticle must use writeBatch(db)');
      assert.ok(saveBody.includes("batch.set(doc(db, 'articles'"), 'saveArticle must batch public article write');
      assert.ok(saveBody.includes("batch.set(\n          doc(db, 'articlePrivate'"), 'saveArticle must batch articlePrivate write');
      assert.ok(saveBody.includes("batch.delete(doc(db, 'articlePrivate'"), 'saveArticle must batch articlePrivate delete');
      assert.ok(saveBody.includes('await batch.commit()'), 'saveArticle must commit atomically');
      assert.equal(saveBody.includes('await Promise.all(writeOps)'), false, 'saveArticle must not use non-atomic Promise.all');

      // Invalidation must happen strictly after batch.commit()
      const commitIdx = saveBody.indexOf('await batch.commit()');
      const invIdx = saveBody.indexOf("invalidatePublicFirestoreRestCache('articles:')");
      assert.ok(commitIdx >= 0 && invIdx > commitIdx, 'cache invalidation must follow batch.commit()');

      // Network commit timing is separated from total save timing
      assert.ok(saveBody.includes("startPerfSpan('admin.article.save.commit')"));
      assert.ok(saveBody.includes("phase: 'network'"));
      assert.ok(saveBody.includes("phase: 'total'"));

      const delBody = src.slice(delStart, endDel);
      assert.ok(delBody.includes('writeBatch(db)'), 'deleteArticle must use writeBatch(db)');
      assert.ok(delBody.includes("batch.delete(doc(db, 'articles', articleId))"));
      assert.ok(delBody.includes("batch.delete(doc(db, 'articlePrivate', articleId))"));
      assert.ok(delBody.includes('await batch.commit()'));
      assert.ok(delBody.includes("invalidatePublicFirestoreRestCache('articles:')"));
    });

    await test('Simulated writeBatch rollback leaves both articles and articlePrivate unchanged on failure', () => {
      // Mirrors Firestore writeBatch semantics: writes are staged in ops[] and only applied on commit().
      const dbState = {
        articles: new Map<string, Record<string, unknown>>([
          ['art-1', { id: 'art-1', title: 'Original Title', status: 'published' }]
        ]),
        articlePrivate: new Map<string, Record<string, unknown>>([
          ['art-1', { articleId: 'art-1', editorialNotes: 'Original Notes' }]
        ])
      };
      let cacheInvalidated = false;

      const runAtomicSave = (failOnPrivate: boolean) => {
        const staged: Array<() => void> = [];
        staged.push(() => {
          dbState.articles.set('art-1', { id: 'art-1', title: 'Updated Title', status: 'published' });
        });
        staged.push(() => {
          if (failOnPrivate) throw new Error('PERMISSION_DENIED on articlePrivate/art-1');
          dbState.articlePrivate.set('art-1', { articleId: 'art-1', editorialNotes: 'Updated Notes' });
        });
        // Atomic commit: if validation/rules fail on any op, commit throws and NO staged state is applied.
        if (failOnPrivate) {
          throw new Error('PERMISSION_DENIED on articlePrivate/art-1');
        }
        staged.forEach(apply => apply());
        cacheInvalidated = true;
      };

      assert.throws(() => runAtomicSave(true), /PERMISSION_DENIED/);
      assert.equal(dbState.articles.get('art-1')?.title, 'Original Title');
      assert.equal(dbState.articlePrivate.get('art-1')?.editorialNotes, 'Original Notes');
      assert.equal(cacheInvalidated, false);

      runAtomicSave(false);
      assert.equal(dbState.articles.get('art-1')?.title, 'Updated Title');
      assert.equal(dbState.articlePrivate.get('art-1')?.editorialNotes, 'Updated Notes');
      assert.equal(cacheInvalidated, true);
    });

    await test('Taxonomy & settings mutations invalidate their corresponding REST caches', () => {
      const adminSrc = readSource('src/services/firebase-admin.ts');
      assert.ok((adminSrc.match(/invalidatePublicFirestoreRestCache\('categories'\)/g) || []).length >= 3);
      assert.ok((adminSrc.match(/invalidatePublicFirestoreRestCache\('authors'\)/g) || []).length >= 3);
      assert.ok(readSource('src/services/advertising-service.ts').includes("invalidatePublicFirestoreRestCache('bundle:advertising')"));
      assert.ok(readSource('src/services/sponsorship-service.ts').includes("invalidatePublicFirestoreRestCache('bundle:sponsorship')"));
      assert.ok(readSource('src/services/affiliate-service.ts').includes("invalidatePublicFirestoreRestCache('bundle:affiliate')"));
      assert.ok(readSource('src/services/comments-service.ts').includes('clearCommunitySettingsCache()'));
    });

    // -----------------------------------------------------------------------
    // 2. CACHE FRESHNESS & INVALIDATION (Scenarios A–H)
    // -----------------------------------------------------------------------
    const mockStorage = createMockSessionStorage();
    (globalThis as { window?: unknown }).window = {
      location: { search: '' },
      localStorage: createMockSessionStorage(),
      sessionStorage: mockStorage
    };

    await test('Scenarios A/B/C: Admin article edit/publish/unpublish invalidates cached articles immediately', async () => {
      invalidatePublicFirestoreRestCache();
      setFirestoreRestAuthScope(false);
      let callCount = 0;
      globalThis.fetch = (async () => {
        callCount++;
        const title = callCount === 1 ? 'First Edition' : 'Published Second Edition';
        return new Response(
          JSON.stringify([
            {
              document: {
                name: 'projects/p/databases/d/documents/articles/art-1',
                fields: {
                  id: { stringValue: 'art-1' },
                  slug: { stringValue: 'first-edition' },
                  title: { stringValue: title },
                  status: { stringValue: 'published' },
                  category: { stringValue: 'Technology' },
                  publishedAt: { stringValue: '2026-12-01T00:00:00.000Z' },
                  featuredImage: { stringValue: '/images/editorial/about-library-1200.webp' }
                }
              }
            }
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof fetch;

      const first = await fetchPublishedArticlesRest();
      assert.equal(first?.[0]?.title, 'First Edition');
      assert.equal(callCount, 1);

      // Within 60s TTL, second read hits cache
      const cached = await fetchPublishedArticlesRest();
      assert.equal(cached?.[0]?.title, 'First Edition');
      assert.equal(callCount, 1);

      // Admin saves/publishes/unpublishes -> invalidates 'articles:'
      invalidatePublicFirestoreRestCache('articles:');
      const refreshed = await fetchPublishedArticlesRest();
      assert.equal(refreshed?.[0]?.title, 'Published Second Edition');
      assert.equal(callCount, 2);
    });

    await test('Scenario D: Category mutation clears both positive and sessionStorage negative cache', async () => {
      invalidatePublicFirestoreRestCache();
      mockStorage.clear();
      markFirestoreRestNegativeCache('categories', 404, 60_000);
      assert.ok(mockStorage.getItem('eirvan_fs_neg:categories'), '404 should persist in sessionStorage');
      assert.equal(isFirestoreRestNegativeCached('categories'), true);

      invalidatePublicFirestoreRestCache('categories');
      assert.equal(mockStorage.getItem('eirvan_fs_neg:categories'), null, 'sessionStorage must be cleared on invalidate');
      assert.equal(isFirestoreRestNegativeCached('categories'), false);
    });

    await test('Scenario F: Unauthenticated 403 is memory-only and cleared immediately when user signs in', async () => {
      invalidatePublicFirestoreRestCache();
      mockStorage.clear();
      setFirestoreRestAuthScope(false);
      assert.equal(getFirestoreRestAuthScope(), 'anon');

      markFirestoreRestNegativeCache('categories', 403);
      assert.equal(isFirestoreRestNegativeCached('categories'), true);
      assert.equal(
        mockStorage.getItem('eirvan_fs_neg:categories'),
        null,
        '403 responses must never persist in sessionStorage'
      );

      // User signs in -> auth scope transitions to 'auth' and clears stale 403 immediately
      setFirestoreRestAuthScope(true);
      assert.equal(getFirestoreRestAuthScope(), 'auth');
      assert.equal(isFirestoreRestNegativeCached('categories'), false);

      // Verify categories fetch actually hits network again right after sign-in
      let fetchedAfterLogin = false;
      globalThis.fetch = (async () => {
        fetchedAfterLogin = true;
        return new Response(JSON.stringify({ documents: [] }), { status: 200 });
      }) as typeof fetch;
      const cats = await fetchCategoriesRest();
      assert.equal(fetchedAfterLogin, true);
      assert.ok(Array.isArray(cats) && cats.length > 0);
    });

    await test('Scenario G: Optional missing settings doc (404) clears immediately on cache invalidation', async () => {
      clearCommunitySettingsCache();
      mockStorage.clear();
      setCommunitySettingsAuthScope(false);

      let hits = 0;
      globalThis.fetch = (async () => {
        hits++;
        if (hits === 1) return new Response('{}', { status: 404 });
        return new Response(
          JSON.stringify({ fields: { commentsEnabled: { booleanValue: true } } }),
          { status: 200 }
        );
      }) as typeof fetch;

      await fetchCommunitySettings();
      assert.equal(hits, 1);
      assert.ok(mockStorage.getItem('eirvan_fs_neg:communitySettings/global'));

      // Second read inside negative-cache window skips duplicate 404
      await fetchCommunitySettings();
      assert.equal(hits, 1);

      // Admin creates communitySettings/global -> clears cache + sessionStorage
      clearCommunitySettingsCache();
      assert.equal(mockStorage.getItem('eirvan_fs_neg:communitySettings/global'), null);
      const updated = await fetchCommunitySettings();
      assert.equal(hits, 2);
      assert.equal(updated.commentsEnabled, true);
    });

    await test('Scenario H: 500 server errors and network errors are NEVER cached', async () => {
      invalidatePublicFirestoreRestCache();
      clearCommunitySettingsCache();
      mockStorage.clear();

      let restHits = 0;
      globalThis.fetch = (async () => {
        restHits++;
        if (restHits === 1) return new Response('Server Error', { status: 500 });
        if (restHits === 2) throw new Error('Network unreachable');
        return new Response(JSON.stringify({ documents: [] }), { status: 200 });
      }) as typeof fetch;

      const r1 = await fetchCategoriesRest();
      assert.equal(r1, null);
      assert.equal(isFirestoreRestNegativeCached('categories'), false);
      const r2 = await fetchCategoriesRest();
      assert.equal(r2, null);
      assert.equal(isFirestoreRestNegativeCached('categories'), false);
      const r3 = await fetchCategoriesRest();
      assert.ok(Array.isArray(r3) && restHits === 3);

      // Community settings must also never cache 500 or network failures
      let commHits = 0;
      globalThis.fetch = (async () => {
        commHits++;
        if (commHits === 1) return new Response('Server Error', { status: 500 });
        if (commHits === 2) throw new Error('Offline');
        return new Response(
          JSON.stringify({ fields: { commentsEnabled: { booleanValue: false } } }),
          { status: 200 }
        );
      }) as typeof fetch;

      await fetchCommunitySettings();
      await fetchCommunitySettings();
      const recovered = await fetchCommunitySettings();
      assert.equal(commHits, 3, '500 and network errors must not be cached in communitySettings');
      assert.equal(recovered.commentsEnabled, false);
    });

    await test('Legacy numeric sessionStorage negative cache entries are safely purged', () => {
      mockStorage.clear();
      mockStorage.setItem('eirvan_fs_neg:authors', String(Date.now() + 600_000));
      assert.equal(isFirestoreRestNegativeCached('authors'), false);
      assert.equal(mockStorage.getItem('eirvan_fs_neg:authors'), null);
    });

    // -----------------------------------------------------------------------
    // 3. AUTHENTICATION, SINGLETON FIREBASE APP & AD CLS REGRESSION CHECKS
    // -----------------------------------------------------------------------
    await test('firebase-config.ts prevents duplicate Firebase app instances', () => {
      const cfg = readSource('src/services/firebase-config.ts');
      assert.ok(cfg.includes("getApps().find(app => app.name === '[DEFAULT]')"));
      assert.ok(cfg.includes('getApps().find(app => app.name === READER_FIREBASE_APP_NAME)'));
      assert.ok(cfg.includes('firebaseConfig.firestoreDatabaseId'));
    });

    await test('App.tsx guards auth scope transitions with prevAuthScopeRef and keeps all AdPlacement slots in Suspense with reserved minHeightPx', () => {
      const app = readSource('src/App.tsx');
      assert.ok(app.includes('prevAuthScopeRef'));
      assert.ok(app.includes('setFirestoreRestAuthScope(isAuthenticated)'));
      assert.ok(app.includes('setCommunitySettingsAuthScope(isAuthenticated)'));

      const adPlacements = app.match(/<AdPlacement\b/g) || [];
      assert.equal(adPlacements.length, 4, 'Expected 4 AdPlacement mount points (header, store, home, footer)');
      const reservedFallbacks = app.match(/style=\{\{ minHeight: `\$\{Math\.max\(50, Math\.min\(600, Math\.round\(plc\.minHeightPx \|\| 100\)\)\) \+ 44\}px` \}\}/g) || [];
      assert.equal(reservedFallbacks.length, 4, 'All 4 AdPlacement Suspense boundaries must reserve minHeightPx');
    });

    await test('perfMonitor accepts phase metadata and strips PII', () => {
      const store = new Map<string, string>([['eirvan_perf_debug', '1']]);
      (globalThis as { window?: unknown }).window = {
        location: { search: '' },
        localStorage: { getItem: (k: string) => store.get(k) ?? null },
        sessionStorage: mockStorage
      };
      clearPerfEntries();
      const end = startPerfSpan('admin.article.save.commit');
      end({ status: 'ok', phase: 'network', email: 'leak@example.com' } as Record<string, string | number | boolean>);
      const list = getPerfEntries();
      assert.equal(list.length, 1);
      assert.equal(list[0].meta?.phase, 'network');
      assert.equal('email' in (list[0].meta || {}), false);
      clearPerfEntries();
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void run();
