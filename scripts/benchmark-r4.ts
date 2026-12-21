import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  clearPerfEntries,
  getPerfEntries,
  isPerfMonitorEnabled
} from '../src/utils/perfMonitor';
import {
  fetchArticleBySlugRest,
  fetchAuthorsRest,
  fetchCategoriesRest,
  fetchPublishedArticlesRest,
  invalidatePublicFirestoreRestCache,
  setFirestoreRestAuthScope
} from '../src/services/firestore-rest';
import {
  clearCommunitySettingsCache,
  fetchCommunitySettings,
  setCommunitySettingsAuthScope
} from '../src/services/comments-service';
import { normalizeArticleRecord } from '../src/services/storage';
import type { Article } from '../src/types/blog';

/**
 * EIRVAN R4 — Repeatable Local Performance Benchmark Harness
 *
 * SAFETY:
 * - Zero production writes.
 * - Zero live network requests (uses local fetch stub with deterministic delays).
 * - Zero article content, credentials, tokens, or personal data logged.
 * - Clearly separates local measured compute/cache timings from modeled network waterfalls.
 */

const ITERATIONS = 20;

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function summarize(samples: number[]) {
  const sum = samples.reduce((a, b) => a + b, 0);
  return {
    n: samples.length,
    min: Math.round(Math.min(...samples) * 100) / 100,
    p50: percentile(samples, 50),
    p95: percentile(samples, 95),
    avg: Math.round((sum / samples.length) * 100) / 100,
    max: Math.round(Math.max(...samples) * 100) / 100
  };
}

function createMockStorage() {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    key(i: number) { return Array.from(map.keys())[i] ?? null; },
    getItem(k: string) { return map.get(k) ?? null; },
    setItem(k: string, v: string) { map.set(k, String(v)); },
    removeItem(k: string) { map.delete(k); },
    clear() { map.clear(); }
  };
}

function buildSyntheticArticle(index: number, bodyBytes = 8000): Article {
  const bodyChunk = '<p>Synthetic editorial benchmark paragraph for serialization profiling.</p>';
  const repeats = Math.max(1, Math.ceil(bodyBytes / bodyChunk.length));
  return {
    id: `bench-art-${index}`,
    slug: `bench-article-${index}`,
    title: `Benchmark Article ${index}`,
    metaTitle: `Benchmark Article ${index} | EIRVAN`,
    metaDescription: 'Synthetic metadata for local serialization benchmark.',
    canonicalUrl: `https://eirvan.com/articles/bench-article-${index}`,
    category: 'Technology',
    topicCluster: 'Cloud',
    tags: ['benchmark', 'perf'],
    author: {
      name: 'Benchmark Author',
      role: 'Editor',
      avatar: '/images/editorial/about-library-1200.webp',
      slug: 'benchmark-author',
      verified: true
    },
    publishedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    readTimeMinutes: 6,
    featuredImage: '/images/editorial/about-library-1200.webp',
    imageAlt: 'Benchmark image',
    summary: 'Synthetic summary text for local benchmarking.',
    contentHtml: bodyChunk.repeat(repeats),
    headings: [],
    faqs: [],
    sources: [],
    relatedArticleIds: [],
    previousSlugs: [],
    status: 'published',
    views: 0,
    reactions: { helpful: 0, fire: 0, insightful: 0 },
    isFeatured: index === 0,
    isTrending: index < 3,
    targetKeywords: ['benchmark']
  } as Article;
}

function measureDistRoute(label: string, relHtml: string) {
  const full = path.resolve(process.cwd(), relHtml);
  if (!fs.existsSync(full)) return null;
  const html = fs.readFileSync(full, 'utf8');
  const jsRefs = Array.from(
    new Set(
      [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map(m => m[1])
    )
  ).sort();
  let rawJs = 0;
  let gzJs = 0;
  for (const ref of jsRefs) {
    const fp = path.resolve(process.cwd(), 'dist', ref.replace(/^\//, ''));
    if (!fs.existsSync(fp)) continue;
    const buf = fs.readFileSync(fp);
    rawJs += buf.length;
    gzJs += zlib.gzipSync(buf, { level: 6 }).length;
  }
  const inlineCssMatch = html.match(/<style[^>]*id="eirvan-inline-css"[^>]*>([\s\S]*?)<\/style>/);
  const inlineCssBytes = inlineCssMatch ? Buffer.byteLength(inlineCssMatch[1], 'utf8') : 0;
  return {
    route: label,
    htmlBytes: Buffer.byteLength(html, 'utf8'),
    jsFiles: jsRefs.length,
    rawJsBytes: rawJs,
    gzipJsBytes: gzJs,
    inlineCssBytes,
    totalTransferredGzipApprox: gzJs + zlib.gzipSync(Buffer.from(html, 'utf8'), { level: 6 }).length
  };
}

function measureAssetChunk(pattern: RegExp) {
  const dir = path.resolve(process.cwd(), 'dist', 'assets');
  if (!fs.existsSync(dir)) return null;
  const matches = fs.readdirSync(dir).filter(f => pattern.test(f));
  let raw = 0;
  let gz = 0;
  for (const f of matches) {
    const buf = fs.readFileSync(path.join(dir, f));
    raw += buf.length;
    gz += zlib.gzipSync(buf, { level: 6 }).length;
  }
  return { files: matches.length, rawBytes: raw, gzipBytes: gz };
}

async function run() {
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as { window?: unknown }).window;
  const mockLocal = createMockStorage();
  const mockSession = createMockStorage();

  // Enable existing eirvanPerf=1 opt-in instrumentation locally
  (globalThis as { window?: unknown }).window = {
    location: { search: '?eirvanPerf=1' },
    localStorage: mockLocal,
    sessionStorage: mockSession
  };

  try {
    // 1. Verify opt-in perfMonitor activation
    const perfEnabled = isPerfMonitorEnabled();
    clearPerfEntries();

    // 2. Build artifact route payload measurements
    const sampleArticleDir = fs.existsSync('dist/articles')
      ? fs.readdirSync('dist/articles').sort()[0]
      : null;

    const routePayloads = [
      measureDistRoute('/', 'dist/index.html'),
      sampleArticleDir
        ? measureDistRoute(`/articles/${sampleArticleDir}`, `dist/articles/${sampleArticleDir}/index.html`)
        : null,
      measureDistRoute('/tools/', 'dist/tools/index.html')
    ].filter(Boolean);

    const deferredChunks = {
      adminDashboard: measureAssetChunk(/^AdminDashboard-.*\.js$/),
      firebaseAdmin: measureAssetChunk(/^firebase-admin-.*\.js$/),
      firebaseFirestore: measureAssetChunk(/^firebase-firestore-.*\.js$/),
      firebaseAuth: measureAssetChunk(/^firebase-auth-.*\.js$/),
      firebaseApp: measureAssetChunk(/^firebase-app-.*\.js$/),
      articleComments: measureAssetChunk(/^ArticleCommentsSection-.*\.js$/),
      toolsPage: measureAssetChunk(/^ToolsPage-.*\.js$/),
      adPlacement: measureAssetChunk(/^AdPlacement-.*\.js$/),
      adBanner: measureAssetChunk(/^AdBanner-.*\.js$/),
      adConsentBanner: measureAssetChunk(/^AdConsentBanner-.*\.js$/)
    };

    // 3. Deterministic fetch stub (0ms wire overhead to isolate pure client/cache CPU cost)
    const stubArticlesJson = JSON.stringify(
      Array.from({ length: 9 }, (_, i) => ({
        document: {
          name: `projects/p/databases/d/documents/articles/bench-${i}`,
          fields: {
            id: { stringValue: `bench-${i}` },
            slug: { stringValue: `bench-${i}` },
            title: { stringValue: `Bench ${i}` },
            status: { stringValue: 'published' },
            category: { stringValue: 'Technology' },
            publishedAt: { stringValue: '2026-12-01T00:00:00.000Z' },
            featuredImage: { stringValue: '/images/editorial/about-library-1200.webp' },
            contentHtml: { stringValue: '<p>Synthetic body.</p>'.repeat(200) }
          }
        }
      }))
    );

    const stubFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('communitySettings/global')) {
        return new Response('{}', { status: 404 });
      }
      if (url.includes('/categories') || url.includes('/authors')) {
        return new Response(JSON.stringify({ documents: [] }), { status: 200 });
      }
      return new Response(stubArticlesJson, {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }) as typeof fetch;
    globalThis.fetch = stubFetch;

    // 4. Measure cold vs warm vs deduped local execution (20 iterations each)
    const coldArticlesMs: number[] = [];
    const warmArticlesMs: number[] = [];
    const dedupArticlesMs: number[] = [];
    const coldSlugMs: number[] = [];
    const repeatSlugMs: number[] = [];
    const coldCategoriesMs: number[] = [];
    const warmCategoriesMs: number[] = [];
    const coldAuthorsMs: number[] = [];
    const warmAuthorsMs: number[] = [];
    const coldCommunity404Ms: number[] = [];
    const negCachedCommunity404Ms: number[] = [];

    for (let i = 0; i < ITERATIONS; i++) {
      // Cold articles
      invalidatePublicFirestoreRestCache();
      setFirestoreRestAuthScope(false);
      let t0 = performance.now();
      await fetchPublishedArticlesRest();
      coldArticlesMs.push(performance.now() - t0);

      // Warm articles (cache hit)
      t0 = performance.now();
      await fetchPublishedArticlesRest();
      warmArticlesMs.push(performance.now() - t0);

      // In-flight deduplication (5 concurrent cold callers)
      invalidatePublicFirestoreRestCache('articles:');
      t0 = performance.now();
      await Promise.all([
        fetchPublishedArticlesRest(),
        fetchPublishedArticlesRest(),
        fetchPublishedArticlesRest(),
        fetchPublishedArticlesRest(),
        fetchPublishedArticlesRest()
      ]);
      dedupArticlesMs.push(performance.now() - t0);

      // Article by slug cold & repeat (no positive cache)
      t0 = performance.now();
      await fetchArticleBySlugRest('bench-0');
      coldSlugMs.push(performance.now() - t0);
      t0 = performance.now();
      await fetchArticleBySlugRest('bench-0');
      repeatSlugMs.push(performance.now() - t0);

      // Categories cold & warm
      invalidatePublicFirestoreRestCache('categories');
      t0 = performance.now();
      await fetchCategoriesRest();
      coldCategoriesMs.push(performance.now() - t0);
      t0 = performance.now();
      await fetchCategoriesRest();
      warmCategoriesMs.push(performance.now() - t0);

      // Authors cold & warm
      invalidatePublicFirestoreRestCache('authors');
      t0 = performance.now();
      await fetchAuthorsRest();
      coldAuthorsMs.push(performance.now() - t0);
      t0 = performance.now();
      await fetchAuthorsRest();
      warmAuthorsMs.push(performance.now() - t0);

      // Community settings 404 cold vs negative-cached
      clearCommunitySettingsCache();
      setCommunitySettingsAuthScope(false);
      t0 = performance.now();
      await fetchCommunitySettings();
      coldCommunity404Ms.push(performance.now() - t0);
      t0 = performance.now();
      await fetchCommunitySettings();
      negCachedCommunity404Ms.push(performance.now() - t0);
    }

    // 5. Local CPU benchmark: normalizeArticleRecord + localStorage JSON serialization scaling
    const scalingResults: Record<string, { payloadBytes: number; serializeMs: ReturnType<typeof summarize>; normalizeMs: ReturnType<typeof summarize> }> = {};
    for (const count of [9, 50, 100]) {
      const list = Array.from({ length: count }, (_, i) => buildSyntheticArticle(i, 8000));
      const serTimes: number[] = [];
      const normTimes: number[] = [];
      let payloadBytes = 0;
      for (let r = 0; r < ITERATIONS; r++) {
        const s0 = performance.now();
        const raw = JSON.stringify(list);
        JSON.parse(raw);
        serTimes.push(performance.now() - s0);
        payloadBytes = Buffer.byteLength(raw, 'utf8');

        const n0 = performance.now();
        for (const a of list) normalizeArticleRecord(a);
        normTimes.push(performance.now() - n0);
      }
      scalingResults[`${count}_articles_8KB_each`] = {
        payloadBytes,
        serializeMs: summarize(serTimes),
        normalizeMs: summarize(normTimes)
      };
    }

    // 6. Modeled sequential RTT waterfalls (EXPLICITLY labeled as analytical model, NOT live data)
    const rttTiers = [50, 150, 300, 500];
    const modeledWaterfalls = rttTiers.map(rttMs => ({
      assumedRttMs: rttMs,
      // verifyAdminStatusDetailed: adminUsers + adminEmails + legacy admins (sequential) + token check (cached)
      adminAuthVerifySequential3RttMs: rttMs * 3,
      adminAuthVerifyParallel1RttMs: rttMs * 1,
      // saveArticle: verifyAdminStatus (3 seq RTT) + writeBatch.commit (1 RTT)
      saveArticleCurrentSeqMs: rttMs * 4,
      saveArticleIfParallelAuthMs: rttMs * 2,
      saveArticleIfCachedAuthMs: rttMs * 1,
      // Open editor: fetchArticlePrivateNotes getDocFromServer (1 RTT async)
      editorOpenPrivateNotesMs: rttMs * 1,
      // Cold Admin dashboard mount: auth verify (3 seq) + 7 parallel onSnapshot initial reads (1 RTT)
      adminDashboardMountMs: rttMs * 4
    }));

    const perfEntryCount = getPerfEntries().length;
    const output = {
      benchmark: 'EIRVAN R4 Local Performance Benchmark',
      timestamp: new Date().toISOString(),
      environment: 'local-container-node-no-browser',
      eirvanPerfEnabled: perfEnabled,
      perfEntriesRecorded: perfEntryCount,
      iterations: ITERATIONS,
      routePayloads,
      deferredChunks,
      localExecutionMs: {
        articlesCold: summarize(coldArticlesMs),
        articlesWarmCache: summarize(warmArticlesMs),
        articlesInflightDedup5x: summarize(dedupArticlesMs),
        articleBySlugCold: summarize(coldSlugMs),
        articleBySlugRepeatNoCache: summarize(repeatSlugMs),
        categoriesCold: summarize(coldCategoriesMs),
        categoriesWarmCache: summarize(warmCategoriesMs),
        authorsCold: summarize(coldAuthorsMs),
        authorsWarmCache: summarize(warmAuthorsMs),
        communitySettings404Cold: summarize(coldCommunity404Ms),
        communitySettings404NegCached: summarize(negCachedCommunity404Ms)
      },
      adminMainThreadScaling: scalingResults,
      modeledNetworkWaterfallsNotLiveData: modeledWaterfalls,
      productionUnverifiedMetrics: [
        'Live TTFB / Time to First Content (IONOS Apache + HTTP/1.1)',
        'Live LCP / INP / CLS (requires headless Chromium/Lighthouse or real CrUX/field data)',
        'Live Firestore REST & WebChannel RTT across geographic regions',
        'Live Admin login / save / publish / propagation latency with real auth tokens',
        'Live GTM (GTM-P4KM2MB3) execution & main-thread blocking time'
      ]
    };

    console.log(JSON.stringify(output, null, 2));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
    clearPerfEntries();
  }
}

void run();
