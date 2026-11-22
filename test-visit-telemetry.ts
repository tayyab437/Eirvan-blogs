import assert from 'node:assert/strict';
import {
  createVisitTracker,
  createArticleViewSyncCoordinator
} from './src/utils/visitTracker.js';
import { normalizeArticleRecord } from './src/services/storage.js';
import { SEED_ARTICLES } from './src/data/seedArticles.js';

function runVisitTelemetryTests() {
  console.log('=== EIRVAN VISIT TELEMETRY & COLD-LOAD RACE REGRESSION TESTS ===\n');

  // 1. Visit tracker deterministic single-count rules
  const tracker = createVisitTracker();

  // Never count admin routes
  assert.deepEqual(
    tracker.shouldRecord({
      visitSeq: 1,
      routeType: 'admin',
      pathname: '/admin',
      awaitingArticleResolution: false
    }),
    { record: false }
  );

  // Cold-load wait: do not count while awaiting article resolution, then count once resolved
  assert.deepEqual(
    tracker.shouldRecord({
      visitSeq: 1,
      routeType: 'article',
      pathname: '/articles/sample-post',
      awaitingArticleResolution: true
    }),
    { record: false }
  );
  const coldFirst = tracker.shouldRecord({
    visitSeq: 1,
    routeType: 'article',
    pathname: '/articles/sample-post',
    articleId: 'art-001',
    awaitingArticleResolution: false
  });
  assert.deepEqual(coldFirst, { record: true, targetKey: 'article:art-001' });

  // StrictMode double-effect & canonical replaceState/alias pathname changes in same visitSeq must NOT double-count
  assert.deepEqual(
    tracker.shouldRecord({
      visitSeq: 1,
      routeType: 'article',
      pathname: '/articles/sample-post',
      articleId: 'art-001',
      awaitingArticleResolution: false
    }),
    { record: false }
  );
  assert.deepEqual(
    tracker.shouldRecord({
      visitSeq: 1,
      routeType: 'article',
      pathname: '/articles/canonical-sample-post',
      articleId: 'art-001',
      awaitingArticleResolution: false
    }),
    { record: false }
  );

  // Leaving to home and returning to the same article in a new navigation MUST count cleanly
  assert.deepEqual(
    tracker.shouldRecord({
      visitSeq: 2,
      routeType: 'home',
      pathname: '/',
      awaitingArticleResolution: false
    }),
    { record: true, targetKey: 'route:home:/' }
  );
  assert.deepEqual(
    tracker.shouldRecord({
      visitSeq: 3,
      routeType: 'article',
      pathname: '/articles/canonical-sample-post',
      articleId: 'art-001',
      awaitingArticleResolution: false
    }),
    { record: true, targetKey: 'article:art-001' }
  );
  console.log('[PASS] 1. VisitTracker single-count, cold-load wait, canonical replaceState, StrictMode & admin exclusion verified.');

  // 2. Regression Test — Cold-load Race 1:
  // Cached article renders (views: 10), Effect 2 starts increment (UI -> 11) and Firestore write
  // commits & finishes BEFORE stale fetchArticlesOnce() (views: 10) resolves.
  const coord1 = createArticleViewSyncCoordinator();
  coord1.beginInitialFetch();

  let state1 = [{ id: 'art-1', views: 10 }, { id: 'art-2', views: 4 }];
  coord1.beginIncrement('art-1');
  state1 = state1.map(a => (a.id === 'art-1' ? { ...a, views: a.views + 1 } : a));
  assert.equal(state1[0].views, 11);

  // Increment finishes BEFORE fetchArticlesOnce resolves
  const earlyFinish = coord1.finishIncrement('art-1');
  assert.equal(earlyFinish.shouldRefreshAuthoritative, false);
  assert.equal(coord1.getInFlightCount('art-1'), 0);

  // Stale initial fetch resolves with pre-increment snapshot (views: 10)
  const freshStale1 = [{ id: 'art-1', views: 10 }, { id: 'art-2', views: 7 }];
  const immediateIds1 = coord1.completeInitialFetch(freshStale1);
  assert.deepEqual(immediateIds1, ['art-1']);

  // Simulate React StrictMode invoking state updater twice
  const pass1 = coord1.reconcileInitialArticles(state1, freshStale1);
  const pass2 = coord1.reconcileInitialArticles(state1, freshStale1);
  assert.equal(pass1.merged.find(a => a.id === 'art-1')?.views, 11, 'Race 1: stale initial fetch must NOT revert optimistic +1 back to 10');
  assert.equal(pass2.merged.find(a => a.id === 'art-1')?.views, 11, 'StrictMode double-invocation must produce identical view count');
  assert.equal(pass1.merged.find(a => a.id === 'art-2')?.views, 7, 'Uninvolved articles must adopt fresh server counts');

  // Authoritative single-doc read arrives with exact server count (e.g. 16 if another reader also visited)
  state1 = coord1.applyAuthoritativeArticleViews(pass1.merged, 'art-1', 16);
  assert.equal(state1.find(a => a.id === 'art-1')?.views, 16);
  console.log('[PASS] 2. Cold-load Race 1 regression verified (fast write before stale fetch preserves +1 and syncs server truth).');

  // 3. Regression Test — Cold-load Race 2:
  // Local cache was stale (views: 10 -> optimistic 11), while Firestore remote had 25.
  // fetchArticlesOnce() returns 25 WHILE updateDoc(increment(1)) is still in-flight (server becomes 26).
  const coord2 = createArticleViewSyncCoordinator();
  coord2.beginInitialFetch();

  let state2 = [{ id: 'art-1', views: 10 }];
  coord2.beginIncrement('art-1');
  state2 = state2.map(a => (a.id === 'art-1' ? { ...a, views: a.views + 1 } : a));

  const freshRemote2 = [{ id: 'art-1', views: 25 }];
  const immediateIds2 = coord2.completeInitialFetch(freshRemote2);
  assert.deepEqual(immediateIds2, [], 'Must defer authoritative refresh until in-flight increment commits');

  const reconciled2 = coord2.reconcileInitialArticles(state2, freshRemote2);
  state2 = reconciled2.merged;
  assert.equal(state2[0].views, 25);

  const finish2 = coord2.finishIncrement('art-1');
  assert.equal(finish2.shouldRefreshAuthoritative, true, 'Coordinator must trigger post-commit authoritative read after overlapping initial fetch');

  state2 = coord2.applyAuthoritativeArticleViews(state2, 'art-1', 26);
  assert.equal(state2[0].views, 26, 'UI must converge to authoritative 26 (25 + 1) immediately after write completes');
  console.log('[PASS] 3. Cold-load Race 2 regression verified (deferred authoritative read resolves remote baseline 25 -> 26).');

  // 4. Later navigation overlap guard:
  // A newer increment starts before an earlier authoritative read applies; stale read must not clobber newer optimistic +1.
  coord2.beginIncrement('art-1');
  state2 = state2.map(a => (a.id === 'art-1' ? { ...a, views: a.views + 1 } : a));
  assert.equal(state2[0].views, 27);

  const guarded = coord2.applyAuthoritativeArticleViews(state2, 'art-1', 26);
  assert.equal(guarded[0].views, 27, 'Must NOT clobber newer optimistic +1 while inFlight > 0');

  const finishLater = coord2.finishIncrement('art-1');
  assert.equal(finishLater.shouldRefreshAuthoritative, true, 'Should re-schedule authoritative read after newer increment commits');
  const finalState = coord2.applyAuthoritativeArticleViews(guarded, 'art-1', 27);
  assert.equal(finalState[0].views, 27);
  console.log('[PASS] 4. Later navigation overlap guard & StrictMode idempotency verified.');

  // 5. Normalization guard for view counts
  const negNormalized = normalizeArticleRecord({ ...SEED_ARTICLES[0], views: -5 });
  const nanNormalized = normalizeArticleRecord({ ...SEED_ARTICLES[0], views: Number.NaN });
  const floatNormalized = normalizeArticleRecord({ ...SEED_ARTICLES[0], views: 12.9 });
  assert.equal(negNormalized.views, 0);
  assert.equal(nanNormalized.views, 0);
  assert.equal(floatNormalized.views, 12);
  console.log('[PASS] 5. Article view normalization guards verified.');

  console.log('\nALL 5 VISIT TELEMETRY & COLD-LOAD RACE REGRESSION TESTS PASSED.');
}

runVisitTelemetryTests();
