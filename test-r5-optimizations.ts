import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { User } from 'firebase/auth';
import {
  invalidateAdminVerificationCache,
  verifyAdminStatusDetailedWithAdapter,
  type AdminVerificationFirestoreAdapter
} from './src/services/auth-service';
import {
  ARTICLE_SUMMARY_FIELD_PATHS,
  fetchArticleBySlugRest,
  fetchPublishedArticlesRest,
  invalidatePublicFirestoreRestCache
} from './src/services/firestore-rest';
import {
  buildArticlesSnapshotSignature,
  createArticleViewSyncCoordinator,
  removeAdminDeletedArticle,
  upsertAdminCommittedArticle
} from './src/utils/visitTracker';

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

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function createFakeDocSnap(data: Record<string, unknown> | null) {
  return {
    exists: () => Boolean(data),
    data: () => data
  };
}

function createMockUser(overrides: Partial<User> = {}): User {
  return {
    uid: 'uid-editor-1',
    email: 'staff@example.com',
    emailVerified: true,
    displayName: 'Staff Editor',
    getIdTokenResult: async () => ({ claims: {} }),
    ...overrides
  } as unknown as User;
}

function createMockAdapter(
  docsByPath: Record<string, Record<string, unknown> | null>,
  options: {
    delayMs?: number;
    rejectPaths?: Record<string, Error>;
    onGetDoc?: (pathKey: string) => void;
    onSetDoc?: (pathKey: string, data: Record<string, unknown>) => void;
  } = {}
): AdminVerificationFirestoreAdapter {
  const delay = options.delayMs ?? 0;
  return {
    db: { kind: 'mock-db' },
    doc: (_db: unknown, ...segments: string[]) => segments.join('/'),
    getDoc: async (pathKey: string) => {
      options.onGetDoc?.(pathKey);
      if (delay > 0) {
        await new Promise(resolve => setTimeout(resolve, delay));
      }
      if (options.rejectPaths?.[pathKey]) {
        throw options.rejectPaths[pathKey];
      }
      return createFakeDocSnap(docsByPath[pathKey] ?? null);
    },
    setDoc: async (pathKey: string, data: Record<string, unknown>) => {
      options.onSetDoc?.(pathKey, data);
    }
  };
}

async function run() {
  // P0-1a: Parallel Firestore verification reads complete in ~1 RTT instead of 3 sequential RTTs
  await test('verifyAdminStatusDetailedWithAdapter executes adminUsers, adminEmails, and admins reads in parallel', async () => {
    invalidateAdminVerificationCache();
    const readOrder: string[] = [];
    let inflightReads = 0;
    let maxConcurrentReads = 0;
    const baseAdapter = createMockAdapter(
      {
        'adminUsers/uid-parallel-1': {
          uid: 'uid-parallel-1',
          email: 'parallel.admin@example.com',
          role: 'admin',
          status: 'active',
          canPublish: true
        },
        'adminEmails/parallel.admin@example.com': {
          email: 'parallel.admin@example.com',
          uid: 'uid-parallel-1',
          role: 'admin',
          status: 'active',
          canPublish: true
        },
        'admins/uid-parallel-1': null
      },
      {
        delayMs: 60,
        onGetDoc: pathKey => readOrder.push(pathKey)
      }
    );
    const adapter: AdminVerificationFirestoreAdapter = {
      ...baseAdapter,
      getDoc: async (pathKey: string) => {
        inflightReads++;
        maxConcurrentReads = Math.max(maxConcurrentReads, inflightReads);
        try {
          return await baseAdapter.getDoc(pathKey);
        } finally {
          inflightReads--;
        }
      }
    };

    const start = Date.now();
    const res = await verifyAdminStatusDetailedWithAdapter(
      createMockUser({ uid: 'uid-parallel-1', email: 'parallel.admin@example.com' }),
      { allowSessionCache: false },
      async () => adapter
    );
    const elapsedMs = Date.now() - start;

    assert.ok(res.admin, 'expected verified admin');
    assert.equal(res.admin.uid, 'uid-parallel-1');
    assert.equal(readOrder.length, 3, 'all 3 identity docs should be dispatched');
    assert.equal(maxConcurrentReads, 3, 'all 3 reads must run concurrently');
    assert.ok(elapsedMs < 150, `expected parallel ~1 RTT (<150ms vs >=180ms sequential), took ${elapsedMs}ms`);
  });

  // P0-1b: Strict revocation precedence beats active adminEmails & admins/{uid} rejection
  await test('verifyAdminStatusDetailedWithAdapter enforces adminUsers revocation precedence even when admins/{uid} rejects', async () => {
    invalidateAdminVerificationCache();
    const adapter = createMockAdapter(
      {
        'adminUsers/uid-revoked-1': {
          uid: 'uid-revoked-1',
          email: 'revoked.staff@example.com',
          role: 'admin',
          status: 'revoked'
        },
        'adminEmails/revoked.staff@example.com': {
          email: 'revoked.staff@example.com',
          uid: 'uid-revoked-1',
          role: 'admin',
          status: 'active'
        }
      },
      {
        rejectPaths: {
          'admins/uid-revoked-1': new Error('Missing or insufficient permissions')
        }
      }
    );

    const res = await verifyAdminStatusDetailedWithAdapter(
      createMockUser({
        uid: 'uid-revoked-1',
        email: 'revoked.staff@example.com',
        getIdTokenResult: async () => ({ claims: { admin: true, role: 'admin' } })
      } as unknown as Partial<User>),
      { allowSessionCache: false },
      async () => adapter
    );

    assert.equal(res.admin, null);
    assert.equal(res.denialReason, 'revoked');
  });

  // P0-1c: Scoped session cache reuses positive verification when allowSessionCache: true & clears on invalidation
  await test('verifyAdminStatusDetailedWithAdapter reuses scoped session cache for saves and clears on invalidation', async () => {
    invalidateAdminVerificationCache();
    let getDocCalls = 0;
    const adapter = createMockAdapter(
      {
        'adminUsers/uid-cache-1': {
          uid: 'uid-cache-1',
          email: 'cached.admin@example.com',
          role: 'admin_editor',
          status: 'active',
          canPublish: true
        },
        'adminEmails/cached.admin@example.com': {
          email: 'cached.admin@example.com',
          uid: 'uid-cache-1',
          role: 'admin_editor',
          status: 'active',
          canPublish: true
        },
        'admins/uid-cache-1': null
      },
      {
        onGetDoc: () => {
          getDocCalls++;
        }
      }
    );

    const user = createMockUser({ uid: 'uid-cache-1', email: 'cached.admin@example.com' });
    const first = await verifyAdminStatusDetailedWithAdapter(
      user,
      { allowSessionCache: true },
      async () => adapter
    );
    assert.ok(first.admin);
    assert.equal(first.admin.canonicalRole, 'admin_editor');
    assert.equal(getDocCalls, 3);

    const second = await verifyAdminStatusDetailedWithAdapter(
      user,
      { allowSessionCache: true },
      async () => adapter
    );
    assert.ok(second.admin);
    assert.equal(getDocCalls, 3, 'cached verification must skip redundant Firestore reads');

    // Fresh verification bypasses positive cache
    const fresh = await verifyAdminStatusDetailedWithAdapter(
      user,
      { allowSessionCache: false },
      async () => adapter
    );
    assert.ok(fresh.admin);
    assert.equal(getDocCalls, 6);

    // Explicit invalidation clears cache immediately
    invalidateAdminVerificationCache('uid-cache-1');
    const afterInvalidate = await verifyAdminStatusDetailedWithAdapter(
      user,
      { allowSessionCache: true },
      async () => adapter
    );
    assert.ok(afterInvalidate.admin);
    assert.equal(getDocCalls, 9);
    invalidateAdminVerificationCache();
  });

  // P0-2: Optimistic admin article commit/delete guards against stale overwrites and skips duplicate work
  await test('upsertAdminCommittedArticle & removeAdminDeletedArticle preserve newer snapshots and max views', () => {
    const initial = [
      {
        id: 'art-1',
        slug: 'story-one',
        title: 'Story One',
        status: 'draft',
        updatedAt: '2026-12-20T10:00:00.000Z',
        views: 15,
        contentHtml: '<p>v1</p>'
      },
      {
        id: 'art-2',
        slug: 'story-two',
        title: 'Story Two',
        status: 'published',
        updatedAt: '2026-12-20T09:00:00.000Z',
        views: 80,
        contentHtml: '<p>v1</p>'
      }
    ];

    const updatedSame = upsertAdminCommittedArticle(initial, {
      ...initial[0],
      title: 'Story One Revised',
      updatedAt: '2026-12-20T10:05:00.000Z',
      views: 12,
      contentHtml: '<p>v2 longer</p>'
    });
    assert.equal(updatedSame[0].title, 'Story One Revised');
    assert.equal(updatedSame[0].views, 15, 'views must never regress during optimistic commit');

    // Stale commit must not overwrite a newer snapshot
    const staleAttempt = upsertAdminCommittedArticle(updatedSame, {
      ...initial[0],
      title: 'Stale Overwrite',
      updatedAt: '2026-12-20T10:01:00.000Z',
      views: 1
    });
    assert.equal(staleAttempt, updatedSame, 'stale commit must return exact previous array reference');

    // New article prepended cleanly
    const added = upsertAdminCommittedArticle(updatedSame, {
      id: 'art-3',
      slug: 'story-three',
      title: 'Story Three',
      status: 'draft',
      updatedAt: '2026-12-20T10:10:00.000Z',
      views: 0,
      contentHtml: '<p>new</p>'
    });
    assert.equal(added.length, 3);
    assert.equal(added[0].id, 'art-3');

    // Signature detects changes cleanly and matches identical arrays
    const sig1 = buildArticlesSnapshotSignature(added);
    const sig2 = buildArticlesSnapshotSignature([...added]);
    assert.equal(sig1, sig2);

    const removed = removeAdminDeletedArticle(added, 'art-3');
    assert.equal(removed.length, 2);
    assert.equal(removeAdminDeletedArticle(removed, 'non-existent'), removed);
  });

  // P1-1: Public articles catalog uses structuredQuery.select summary projection & reconciles safely
  await test('fetchPublishedArticlesRest requests select summary mask omitting heavy body fields and reconciles by revision', async () => {
    invalidatePublicFirestoreRestCache();
    let capturedBody: any = null;
    const prevFetch = globalThis.fetch;
    (globalThis as { fetch: typeof fetch }).fetch = (async (_url: string, init?: RequestInit) => {
      capturedBody = init?.body ? JSON.parse(String(init.body)) : null;
      return new Response(
        JSON.stringify([
          {
            document: {
              name: 'projects/p/databases/d/documents/articles/art-sum-1',
              fields: {
                id: { stringValue: 'art-sum-1' },
                slug: { stringValue: 'summary-projected-story' },
                title: { stringValue: 'Summary Projected Story' },
                status: { stringValue: 'published' },
                updatedAt: { stringValue: '2026-12-20T10:00:00.000Z' },
                publishedAt: { stringValue: '2026-12-20T09:00:00.000Z' },
                category: { stringValue: 'Technology' },
                views: { integerValue: '42' }
              }
            }
          }
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const list = await fetchPublishedArticlesRest();
      assert.ok(list && list.length === 1);
      assert.ok(capturedBody?.structuredQuery?.select?.fields, 'structuredQuery.select.fields must be sent');
      const selectedFields = (capturedBody!.structuredQuery.select.fields as Array<{ fieldPath: string }>).map(
        f => f.fieldPath
      );
      assert.deepEqual(selectedFields, [...ARTICLE_SUMMARY_FIELD_PATHS]);
      for (const omittedField of ['contentHtml', 'headings', 'faqs', 'changelog', 'editorialNotes']) {
        assert.equal(
          selectedFields.includes(omittedField as any),
          false,
          `list mask must omit heavy/private field "${omittedField}"`
        );
      }

      const coordinator = createArticleViewSyncCoordinator();
      coordinator.beginInitialFetch();
      const sameRevisionPrev = [
        {
          id: 'art-sum-1',
          slug: 'summary-projected-story',
          title: 'Summary Projected Story',
          status: 'published',
          updatedAt: '2026-12-20T10:00:00.000Z',
          views: 40,
          contentHtml: '<p>Hydrated full content</p>',
          headings: [{ id: 'sec-1', text: 'Section 1', level: 2 }],
          faqs: [{ question: 'Q?', answer: 'A.' }]
        }
      ];
      const sameRev = coordinator.reconcileInitialArticles(sameRevisionPrev, list!);
      assert.equal(
        sameRev.merged[0].contentHtml,
        '<p>Hydrated full content</p>',
        'unchanged revision must retain already-loaded detail fields'
      );

      // Newer remote revision must drop stale contentHtml so detail query fetches updated body
      const newerSummary = [{ ...list![0], updatedAt: '2026-12-20T11:00:00.000Z' }];
      const newRev = coordinator.reconcileInitialArticles(sameRevisionPrev, newerSummary);
      assert.equal(
        Boolean(newRev.merged[0].contentHtml?.trim()),
        false,
        'newer remote revision must clear stale cached contentHtml'
      );
    } finally {
      globalThis.fetch = prevFetch;
      invalidatePublicFirestoreRestCache();
    }
  });

  // P1-2: Article detail cache hits, deduplicates, invalidates on articles:, and never caches errors
  await test('fetchArticleBySlugRest caches full detail for positive hits, invalidates on articles:, and never caches failures', async () => {
    invalidatePublicFirestoreRestCache();
    let fetchCount = 0;
    let mode: 'ok' | 'fail500' = 'fail500';
    const prevFetch = globalThis.fetch;
    (globalThis as { fetch: typeof fetch }).fetch = (async () => {
      fetchCount++;
      if (mode === 'fail500') {
        return new Response('server error', { status: 500 });
      }
      return new Response(
        JSON.stringify([
          {
            document: {
              name: 'projects/p/databases/d/documents/articles/art-detail-1',
              fields: {
                id: { stringValue: 'art-detail-1' },
                slug: { stringValue: 'detail-cache-story' },
                title: { stringValue: 'Detail Cache Story' },
                status: { stringValue: 'published' },
                contentHtml: { stringValue: '<p>Full body from REST</p>' },
                updatedAt: { stringValue: '2026-12-20T10:00:00.000Z' }
              }
            }
          }
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      const errRes = await fetchArticleBySlugRest('detail-cache-story');
      assert.equal(errRes, null);
      const callsAfterFail = fetchCount;

      // Subsequent attempt after 500 must NOT be negatively cached
      mode = 'ok';
      const [firstOk, dedupedOk] = await Promise.all([
        fetchArticleBySlugRest('detail-cache-story'),
        fetchArticleBySlugRest('detail-cache-story')
      ]);
      assert.ok(firstOk && dedupedOk);
      assert.equal(firstOk.contentHtml, '<p>Full body from REST</p>');
      assert.equal(fetchCount, callsAfterFail + 1, 'concurrent detail requests must deduplicate');

      // Warm cache hit must not trigger fetch
      const cachedHit = await fetchArticleBySlugRest('detail-cache-story');
      assert.ok(cachedHit);
      assert.equal(fetchCount, callsAfterFail + 1, 'warm detail cache hit must not call fetch');

      // Invalidating 'articles:' clears detail cache
      invalidatePublicFirestoreRestCache('articles:');
      const refetched = await fetchArticleBySlugRest('detail-cache-story');
      assert.ok(refetched);
      assert.equal(fetchCount, callsAfterFail + 2, 'articles: invalidation must expire cached article detail');
    } finally {
      globalThis.fetch = prevFetch;
      invalidatePublicFirestoreRestCache();
    }
  });

  // P1-3 & P2: Source wiring checks for App.tsx & AdminDashboard.tsx
  await test('App.tsx and AdminDashboard.tsx wire tab-scoped listeners, directory pagination, and deferred editor memos', () => {
    const appSrc = readSource('src/App.tsx');
    assert.ok(appSrc.includes('activeAdminTab'), 'App.tsx must track activeAdminTab');
    assert.ok(
      appSrc.includes("activeAdminTab === 'analytics'") &&
        appSrc.includes("activeAdminTab === 'ads'") &&
        appSrc.includes("activeAdminTab === 'media' || activeAdminTab === 'editor'"),
      'App.tsx must scope analytics, ads, and media listeners to active admin tabs'
    );
    assert.ok(
      appSrc.includes('hasLiveAdminSync={Boolean(adminUser?.uid && isAdminView)}'),
      'App.tsx must pass hasLiveAdminSync to AdminDashboard'
    );
    assert.ok(
      appSrc.includes('const targetRevisionKey = `${targetSlug}@${activeArticle?.updatedAt || \'\'}`'),
      'App.tsx must re-fetch article detail when a newer updatedAt revision arrives'
    );

    const adminSrc = readSource('src/components/admin/AdminDashboard.tsx');
    assert.ok(adminSrc.includes('useDeferredValue'), 'AdminDashboard must use useDeferredValue for editor body analysis');
    assert.ok(
      adminSrc.includes('ADMIN_ARTICLES_PAGE_SIZE = 20') && adminSrc.includes('paginatedArticles'),
      'AdminDashboard must paginate the Articles Directory'
    );
    assert.ok(adminSrc.includes('articleStatusCounts'), 'AdminDashboard must memoize article status counts');
    assert.ok(
      adminSrc.includes("if (activeTab !== 'admins')") &&
        adminSrc.includes("if (activeTab !== 'editor' && activeTab !== 'admins' && activeTab !== 'tools')"),
      'AdminDashboard must defer adminEmails and editorialReviewers listeners when inactive'
    );
    assert.ok(
      adminSrc.includes("activeTab === 'technical' ? generateSitemapXml(articles)") &&
        adminSrc.includes("activeTab === 'technical' ? generateRSSFeed(articles)"),
      'AdminDashboard must only compute sitemap/RSS previews on the technical tab'
    );

    const fbAdminSrc = readSource('src/services/firebase-admin.ts');
    assert.ok(
      fbAdminSrc.includes('allowSessionCache: true') &&
        fbAdminSrc.includes('invalidateAdminVerificationCache('),
      'firebase-admin.ts must use session-scoped auth cache on saves and invalidate on role updates'
    );
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exit(1);
  }
}

run();
