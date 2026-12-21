import firebaseConfig from '../../firebase-applet-config.json';
import { Article, CategoryHubConfig } from '../types/blog';
import { AuthorProfile } from '../types/author';
import { DEFAULT_CATEGORY_HUBS, sanitizeCategoryHub } from '../data/categories';
import { DEFAULT_AUTHORS, sanitizeAuthorProfile } from '../data/authors';
import { PUBLIC_SEED_ARTICLES } from '../data/publicCatalog';
import { normalizeArticleRecord } from './storage';
import { startPerfSpan } from '../utils/perfMonitor';

const REST_TIMEOUT_MS = 4500;
const POSITIVE_CACHE_TTL_MS = 60_000;
const ARTICLE_DETAIL_CACHE_TTL_MS = 45_000;
const TAXONOMY_CACHE_TTL_MS = 5 * 60_000;
const MISSING_DOC_NEGATIVE_TTL_MS = 5 * 60_000;
const DENIED_NEGATIVE_TTL_MS = 60_000;
const NEG_STORAGE_PREFIX = 'eirvan_fs_neg:';

export const ARTICLE_SUMMARY_FIELD_PATHS = [
  'id',
  'slug',
  'previousSlugs',
  'title',
  'metaTitle',
  'metaDescription',
  'canonicalUrl',
  'category',
  'topicCluster',
  'tags',
  'author',
  'reviewer',
  'publishedAt',
  'updatedAt',
  'scheduledAt',
  'readTimeMinutes',
  'featuredImage',
  'socialImage',
  'imageAlt',
  'summary',
  'sources',
  'relatedArticleIds',
  'focusTopic',
  'secondaryTopics',
  'searchIntent',
  'articleType',
  'robotsDirective',
  'aiAssisted',
  'humanReviewed',
  'reviewedAt',
  'reviewedRevisionHash',
  'approval',
  'tools',
  'affiliateSections',
  'sponsorship',
  'advertising',
  'isFeatured',
  'isTrending',
  'status',
  'targetKeywords',
  'views',
  'reactions',
  'isBookmarked'
] as const;

type RestAuthScope = 'anon' | 'auth';

interface NegativeCacheEntry {
  expiresAt: number;
  status: 403 | 404;
  authScope: RestAuthScope;
}

let currentAuthScope: RestAuthScope = 'anon';
const positiveRestCache = new Map<string, { value: unknown; expiresAt: number }>();
const inflightRestRequests = new Map<string, Promise<unknown>>();
const memoryNegativeCache = new Map<string, NegativeCacheEntry>();

function removeSessionStorageNegByPrefix(prefix?: string): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const storageKey = window.sessionStorage.key(i);
      if (!storageKey || !storageKey.startsWith(NEG_STORAGE_PREFIX)) continue;
      const logicalKey = storageKey.slice(NEG_STORAGE_PREFIX.length);
      if (!prefix || logicalKey.startsWith(prefix)) {
        toRemove.push(storageKey);
      }
    }
    for (const k of toRemove) {
      window.sessionStorage.removeItem(k);
    }
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

export function getFirestoreRestAuthScope(): RestAuthScope {
  return currentAuthScope;
}

export function setFirestoreRestAuthScope(isAuthenticated: boolean): void {
  const nextScope: RestAuthScope = isAuthenticated ? 'auth' : 'anon';
  if (nextScope === currentAuthScope) return;
  currentAuthScope = nextScope;
  // Clear all 403 entries and any auth-scoped positive/negative caches immediately on auth transition
  for (const [key, entry] of memoryNegativeCache.entries()) {
    if (entry.status === 403 || entry.authScope !== nextScope) {
      memoryNegativeCache.delete(key);
    }
  }
  removeSessionStorageNegByPrefix();
  inflightRestRequests.clear();
}

export function isFirestoreRestNegativeCached(key: string): boolean {
  const now = Date.now();
  const memEntry = memoryNegativeCache.get(key);
  if (memEntry !== undefined) {
    if (memEntry.status === 403 && memEntry.authScope !== currentAuthScope) {
      memoryNegativeCache.delete(key);
    } else if (now < memEntry.expiresAt) {
      return true;
    } else {
      memoryNegativeCache.delete(key);
    }
  }
  // Only 404 (missing public optional doc) is restored from sessionStorage; 403 is strictly memory-only and auth-scoped
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    const raw = window.sessionStorage.getItem(`${NEG_STORAGE_PREFIX}${key}`);
    if (!raw) return false;
    let parsed: NegativeCacheEntry | null = null;
    if (raw.startsWith('{')) {
      const json = JSON.parse(raw) as Partial<NegativeCacheEntry>;
      if (json && json.status === 404 && typeof json.expiresAt === 'number') {
        parsed = { expiresAt: json.expiresAt, status: 404, authScope: 'anon' };
      }
    } else {
      // Legacy numeric entries cannot be trusted to distinguish 403 vs 404; purge them
      window.sessionStorage.removeItem(`${NEG_STORAGE_PREFIX}${key}`);
      return false;
    }
    if (!parsed || !Number.isFinite(parsed.expiresAt) || now >= parsed.expiresAt) {
      window.sessionStorage.removeItem(`${NEG_STORAGE_PREFIX}${key}`);
      return false;
    }
    memoryNegativeCache.set(key, parsed);
    return true;
  } catch {
    return false;
  }
}

export function markFirestoreRestNegativeCache(
  key: string,
  status: number,
  ttlMs?: number
): void {
  if (status !== 403 && status !== 404) return;
  const resolvedTtl =
    ttlMs ?? (status === 404 ? MISSING_DOC_NEGATIVE_TTL_MS : DENIED_NEGATIVE_TTL_MS);
  const entry: NegativeCacheEntry = {
    expiresAt: Date.now() + resolvedTtl,
    status,
    authScope: currentAuthScope
  };
  memoryNegativeCache.set(key, entry);
  // Persist ONLY 404 missing optional docs to sessionStorage; never persist auth-dependent 403 responses
  if (status === 404) {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(`${NEG_STORAGE_PREFIX}${key}`, JSON.stringify(entry));
      }
    } catch {
      // Ignore storage quota/privacy restrictions
    }
  }
}

export function invalidatePublicFirestoreRestCache(prefix?: string): void {
  if (!prefix) {
    positiveRestCache.clear();
    memoryNegativeCache.clear();
    inflightRestRequests.clear();
    removeSessionStorageNegByPrefix();
    return;
  }
  for (const key of positiveRestCache.keys()) {
    if (key.startsWith(prefix)) positiveRestCache.delete(key);
  }
  for (const key of memoryNegativeCache.keys()) {
    if (key.startsWith(prefix)) memoryNegativeCache.delete(key);
  }
  for (const key of inflightRestRequests.keys()) {
    if (key.startsWith(prefix)) inflightRestRequests.delete(key);
  }
  removeSessionStorageNegByPrefix(prefix);
}

function getPositiveCache<T>(key: string): T | undefined {
  const entry = positiveRestCache.get(key);
  if (!entry) return undefined;
  if (Date.now() >= entry.expiresAt) {
    positiveRestCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

function setPositiveCache<T>(key: string, value: T, ttlMs = POSITIVE_CACHE_TTL_MS): void {
  positiveRestCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function runDeduplicatedRest<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const existing = inflightRestRequests.get(key);
  if (existing) {
    const done = startPerfSpan(`dedup.${key}`);
    done({ deduped: true, phase: 'deduped' });
    return existing as Promise<T>;
  }
  let created: Promise<T>;
  created = loader().finally(() => {
    // Only remove if this promise is still the active entry (guards against invalidation + concurrent refetch)
    if (inflightRestRequests.get(key) === created) {
      inflightRestRequests.delete(key);
    }
  });
  inflightRestRequests.set(key, created);
  return created;
}

function getFirestoreRestBase(): string {
  const projectId = encodeURIComponent(firebaseConfig.projectId);
  const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents`;
}

export function isAutomatedCrawler(): boolean {
  if (typeof navigator === 'undefined') return true;
  if (navigator.webdriver) return true;
  const ua = navigator.userAgent || '';
  return /bot|googlebot|bingbot|yandex|baiduspider|duckduckbot|slurp|lighthouse|chrome-lighthouse|pagespeed|gtmetrix|headlesschrome|ptst/i.test(
    ua
  );
}

function decodeFirestoreValue(val: Record<string, any> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map((item: Record<string, any>) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v as Record<string, any>);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc(doc: Record<string, any>): Record<string, unknown> {
  const fields = doc.fields || {};
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    obj[k] = decodeFirestoreValue(v as Record<string, any>);
  }
  if (!obj.id && typeof doc.name === 'string') {
    obj.id = doc.name.split('/').pop();
  }
  return obj;
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = REST_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchPublishedArticlesRest(): Promise<Article[] | null> {
  const cacheKey = 'articles:published';
  const cached = getPositiveCache<Article[]>(cacheKey);
  if (cached) {
    const done = startPerfSpan('rest.articles.list');
    done({ cached: true, count: cached.length });
    return cached;
  }
  return runDeduplicatedRest(cacheKey, async () => {
    const done = startPerfSpan('rest.articles.list');
    try {
      const base = getFirestoreRestBase();
      const apiKey = encodeURIComponent(firebaseConfig.apiKey);
      const res = await fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            select: {
              fields: ARTICLE_SUMMARY_FIELD_PATHS.map(fieldPath => ({ fieldPath }))
            },
            from: [{ collectionId: 'articles' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'status' },
                op: 'EQUAL',
                value: { stringValue: 'published' }
              }
            }
          }
        })
      });

      if (!res.ok) {
        done({ ok: false, status: res.status });
        return null;
      }
      const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
      if (!Array.isArray(rows)) {
        done({ ok: false });
        return null;
      }

      const list: Article[] = [];
      for (const row of rows) {
        if (!row?.document) continue;
        const raw = decodeFirestoreDoc(row.document) as unknown as Article;
        if (raw && raw.id) {
          list.push(normalizeArticleRecord(raw));
        }
      }

      const result = list.length === 0
        ? PUBLIC_SEED_ARTICLES
        : list.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
      setPositiveCache(cacheKey, result, POSITIVE_CACHE_TTL_MS);
      done({ ok: true, count: result.length });
      return result;
    } catch {
      done({ ok: false });
      return null;
    }
  });
}

export async function fetchArticleBySlugRest(slug: string): Promise<Article | null> {
  const cleanSlug = (slug || '').trim().replace(/^\/+|\/+$/g, '');
  if (!cleanSlug) return null;

  const cacheKey = `articles:slug:${cleanSlug.toLowerCase()}`;
  const cached = getPositiveCache<Article>(cacheKey);
  if (cached) {
    const done = startPerfSpan('rest.articles.detail');
    done({ cached: true, count: 1 });
    return cached;
  }

  return runDeduplicatedRest(cacheKey, async () => {
    const done = startPerfSpan('rest.articles.detail');
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);

    const runTypedQuery = async (
      fieldPath: 'slug' | 'previousSlugs',
      op: 'EQUAL' | 'ARRAY_CONTAINS'
    ): Promise<{ article: Article | null; failed: boolean }> => {
      const res = await fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'articles' }],
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
                  {
                    fieldFilter: {
                      field: { fieldPath: 'status' },
                      op: 'EQUAL',
                      value: { stringValue: 'published' }
                    }
                  },
                  {
                    fieldFilter: {
                      field: { fieldPath },
                      op,
                      value: { stringValue: cleanSlug }
                    }
                  }
                ]
              }
            },
            limit: 5
          }
        })
      });
      if (!res.ok) return { article: null, failed: true };
      const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
      if (!Array.isArray(rows)) return { article: null, failed: true };
      for (const row of rows) {
        if (!row?.document) continue;
        const raw = decodeFirestoreDoc(row.document) as unknown as Article;
        if (raw && raw.id && raw.status === 'published') {
          return { article: normalizeArticleRecord(raw), failed: false };
        }
      }
      return { article: null, failed: false };
    };

    try {
      const bySlug = await runTypedQuery('slug', 'EQUAL');
      if (bySlug.article) {
        setPositiveCache(cacheKey, bySlug.article, ARTICLE_DETAIL_CACHE_TTL_MS);
        done({ ok: true, count: 1 });
        return bySlug.article;
      }

      const byPrevSlug = await runTypedQuery('previousSlugs', 'ARRAY_CONTAINS');
      if (byPrevSlug.article) {
        setPositiveCache(cacheKey, byPrevSlug.article, ARTICLE_DETAIL_CACHE_TTL_MS);
        done({ ok: true, count: 1 });
        return byPrevSlug.article;
      }

      done({ ok: !bySlug.failed && !byPrevSlug.failed, count: 0 });
      return null;
    } catch {
      done({ ok: false });
      return null;
    }
  });
}

export async function fetchArticleByIdRest(articleId: string): Promise<Article | null> {
  if (!articleId) return null;
  try {
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const res = await fetchWithTimeout(
      `${base}/articles/${encodeURIComponent(articleId)}?key=${apiKey}`
    );
    if (!res.ok) return null;
    const doc = (await res.json()) as Record<string, any>;
    if (!doc?.fields) return null;
    const raw = decodeFirestoreDoc(doc) as unknown as Article;
    if (!raw || raw.status !== 'published') return null;
    return normalizeArticleRecord(raw);
  } catch {
    return null;
  }
}

export async function fetchCategoriesRest(): Promise<CategoryHubConfig[] | null> {
  const cacheKey = 'categories';
  const cached = getPositiveCache<CategoryHubConfig[]>(cacheKey);
  if (cached) return cached;
  if (isFirestoreRestNegativeCached(cacheKey)) {
    const done = startPerfSpan('rest.categories');
    done({ negativeCached: true });
    return null;
  }
  return runDeduplicatedRest(cacheKey, async () => {
    const done = startPerfSpan('rest.categories');
    try {
      const base = getFirestoreRestBase();
      const apiKey = encodeURIComponent(firebaseConfig.apiKey);
      const res = await fetchWithTimeout(`${base}/categories?key=${apiKey}&pageSize=50`);
      if (!res.ok) {
        markFirestoreRestNegativeCache(cacheKey, res.status);
        done({ ok: false, status: res.status });
        return null;
      }
      const data = (await res.json()) as { documents?: Record<string, any>[] };
      const docs = Array.isArray(data.documents) ? data.documents : [];
      const parsed = docs
        .map((d, idx) => sanitizeCategoryHub(decodeFirestoreDoc(d) as Partial<CategoryHubConfig>, idx))
        .filter((c): c is CategoryHubConfig => Boolean(c));
      const result = parsed.length > 0 ? parsed : DEFAULT_CATEGORY_HUBS;
      setPositiveCache(cacheKey, result, TAXONOMY_CACHE_TTL_MS);
      done({ ok: true, count: result.length });
      return result;
    } catch {
      done({ ok: false });
      return null;
    }
  });
}

export async function fetchAuthorsRest(): Promise<AuthorProfile[] | null> {
  const cacheKey = 'authors';
  const cached = getPositiveCache<AuthorProfile[]>(cacheKey);
  if (cached) return cached;
  if (isFirestoreRestNegativeCached(cacheKey)) {
    const done = startPerfSpan('rest.authors');
    done({ negativeCached: true });
    return null;
  }
  return runDeduplicatedRest(cacheKey, async () => {
    const done = startPerfSpan('rest.authors');
    try {
      const base = getFirestoreRestBase();
      const apiKey = encodeURIComponent(firebaseConfig.apiKey);
      const res = await fetchWithTimeout(`${base}/authors?key=${apiKey}&pageSize=100`);
      if (!res.ok) {
        markFirestoreRestNegativeCache(cacheKey, res.status);
        done({ ok: false, status: res.status });
        return null;
      }
      const data = (await res.json()) as { documents?: Record<string, any>[] };
      const docs = Array.isArray(data.documents) ? data.documents : [];
      const parsed = docs
        .map((d, idx) => sanitizeAuthorProfile(decodeFirestoreDoc(d) as Partial<AuthorProfile>, idx))
        .filter((a): a is AuthorProfile => Boolean(a));
      const result = parsed.length > 0 ? parsed : DEFAULT_AUTHORS;
      setPositiveCache(cacheKey, result, TAXONOMY_CACHE_TTL_MS);
      done({ ok: true, count: result.length });
      return result;
    } catch {
      done({ ok: false });
      return null;
    }
  });
}

/**
 * Stateless single-request REST view counter increment (+1) for real human readers.
 * Avoids importing firebase/firestore WebChannel SDK and avoids Write/channel XHR streams.
 */
export async function incrementArticleViewRest(articleId?: string): Promise<void> {
  if (!articleId || isAutomatedCrawler()) return;
  try {
    const projectId = encodeURIComponent(firebaseConfig.projectId);
    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const docPath = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId || '(default)'}/documents/articles/${articleId}`;

    await fetchWithTimeout(
      `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:commit?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          writes: [
            {
              transform: {
                document: docPath,
                fieldTransforms: [
                  {
                    fieldPath: 'views',
                    increment: { integerValue: '1' }
                  }
                ]
              },
              currentDocument: { exists: true }
            }
          ]
        })
      }
    );
  } catch {
    // Non-blocking best-effort view counter
  }
}

export async function fetchPublishedDigitalProductsRest(): Promise<
  import('../types/products').DigitalProduct[] | null
> {
  try {
    const [{ normalizeDigitalProductRecord }] = await Promise.all([import('../data/products')]);
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const res = await fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'digitalProducts' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'published' }
            }
          },
          limit: 200
        }
      })
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
    if (!Array.isArray(rows)) return null;

    const nowMs = Date.now();
    const list: import('../types/products').DigitalProduct[] = [];
    for (const row of rows) {
      if (!row?.document) continue;
      const raw = decodeFirestoreDoc(row.document) as Record<string, any>;
      if (!raw?.id || raw.status !== 'published') continue;
      if (typeof raw.publishedAt === 'string' && raw.publishedAt.trim()) {
        const pubMs = Date.parse(raw.publishedAt);
        if (!Number.isNaN(pubMs) && pubMs > nowMs + 60000) continue;
      }
      list.push(normalizeDigitalProductRecord(raw as any));
    }

    list.sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt);
    });
    return list;
  } catch {
    return null;
  }
}

export async function fetchDigitalProductBySlugRest(
  slug: string
): Promise<import('../types/products').DigitalProduct | null> {
  const cleanSlug = (slug || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!cleanSlug) return null;
  try {
    const [{ normalizeDigitalProductRecord }] = await Promise.all([import('../data/products')]);
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const res = await fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'digitalProducts' }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: 'status' },
                    op: 'EQUAL',
                    value: { stringValue: 'published' }
                  }
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'slug' },
                    op: 'EQUAL',
                    value: { stringValue: cleanSlug }
                  }
                }
              ]
            }
          },
          limit: 2
        }
      })
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
    if (!Array.isArray(rows)) return null;
    for (const row of rows) {
      if (!row?.document) continue;
      const raw = decodeFirestoreDoc(row.document) as Record<string, any>;
      if (raw?.id && raw.status === 'published') {
        if (typeof raw.publishedAt === 'string' && raw.publishedAt.trim()) {
          const pubMs = Date.parse(raw.publishedAt);
          if (!Number.isNaN(pubMs) && pubMs > Date.now() + 60000) continue;
        }
        return normalizeDigitalProductRecord(raw as any);
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchPublicAffiliateCatalogRest(): Promise<
  import('../types/affiliate').PublicAffiliateCatalogBundle | null
> {
  const cacheKey = 'bundle:affiliate';
  const cached = getPositiveCache<import('../types/affiliate').PublicAffiliateCatalogBundle>(cacheKey);
  if (cached) return cached;

  return runDeduplicatedRest(cacheKey, async () => {
    const done = startPerfSpan('rest.affiliate');
    try {
      const [
        {
          normalizeAffiliateOffer,
          normalizeAffiliatePlatform,
          normalizeAffiliateProduct,
          normalizeAffiliateSettings
        },
        { DEFAULT_AFFILIATE_PLATFORMS, DEFAULT_AFFILIATE_SETTINGS }
      ] = await Promise.all([
        import('../utils/affiliateSecurity'),
        import('../data/affiliateDefaults')
      ]);

      const base = getFirestoreRestBase();
      const apiKey = encodeURIComponent(firebaseConfig.apiKey);

      const [productsRes, offersRes, platformsRes] = await Promise.all([
        fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'affiliateProducts' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'EQUAL',
                  value: { stringValue: 'published' }
                }
              },
              limit: 300
            }
          })
        }).catch(() => null),
        fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'affiliateOffers' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'isActive' },
                  op: 'EQUAL',
                  value: { booleanValue: true }
                }
              },
              limit: 600
            }
          })
        }).catch(() => null),
        fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'affiliatePlatforms' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'isActive' },
                  op: 'EQUAL',
                  value: { booleanValue: true }
                }
              },
              limit: 100
            }
          })
        }).catch(() => null)
      ]);

      const products: import('../types/affiliate').AffiliateProduct[] = [];
      if (productsRes && productsRes.ok) {
        const rows = (await productsRes.json()) as Array<{ document?: Record<string, any> }>;
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (!row?.document) continue;
            const norm = normalizeAffiliateProduct(decodeFirestoreDoc(row.document));
            if (norm && norm.status === 'published') products.push(norm);
          }
        }
      }

      const offers: import('../types/affiliate').AffiliateOffer[] = [];
      if (offersRes && offersRes.ok) {
        const rows = (await offersRes.json()) as Array<{ document?: Record<string, any> }>;
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (!row?.document) continue;
            const norm = normalizeAffiliateOffer(decodeFirestoreDoc(row.document));
            if (norm && norm.isActive) offers.push(norm);
          }
        }
      }

      const platforms: import('../types/affiliate').AffiliatePlatform[] = [];
      if (platformsRes && platformsRes.ok) {
        const rows = (await platformsRes.json()) as Array<{ document?: Record<string, any> }>;
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (!row?.document) continue;
            const norm = normalizeAffiliatePlatform(decodeFirestoreDoc(row.document));
            if (norm && norm.isActive) platforms.push(norm);
          }
        }
      }

      // Skip optional affiliateSettings/global read when no published affiliate items exist or doc is negative-cached (prevents unnecessary 404s)
      let settings = { ...DEFAULT_AFFILIATE_SETTINGS };
      const settingsKey = 'affiliateSettings/global';
      if (products.length > 0 && !isFirestoreRestNegativeCached(settingsKey)) {
        const settingsRes = await fetchWithTimeout(
          `${base}/affiliateSettings/global?key=${apiKey}`
        ).catch(() => null);
        if (settingsRes && settingsRes.ok) {
          const doc = (await settingsRes.json()) as Record<string, any>;
          if (doc?.fields) {
            settings = normalizeAffiliateSettings(decodeFirestoreDoc(doc));
          }
        } else if (settingsRes) {
          markFirestoreRestNegativeCache(settingsKey, settingsRes.status);
        }
      }

      products.sort((a, b) => {
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });
      offers.sort((a, b) => a.displayOrder - b.displayOrder);
      const resolvedPlatforms =
        platforms.length > 0
          ? platforms.sort((a, b) => a.displayOrder - b.displayOrder)
          : DEFAULT_AFFILIATE_PLATFORMS;

      const bundle = {
        products,
        offers,
        platforms: resolvedPlatforms,
        settings
      };
      setPositiveCache(cacheKey, bundle, POSITIVE_CACHE_TTL_MS);
      done({ ok: true, count: products.length });
      return bundle;
    } catch {
      done({ ok: false });
      return null;
    }
  });
}

export async function fetchAffiliateProductBySlugRest(
  slug: string
): Promise<import('../types/affiliate').AffiliateProduct | null> {
  const cleanSlug = (slug || '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!cleanSlug) return null;
  try {
    const [{ normalizeAffiliateProduct }] = await Promise.all([import('../utils/affiliateSecurity')]);
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const res = await fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'affiliateProducts' }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                {
                  fieldFilter: {
                    field: { fieldPath: 'status' },
                    op: 'EQUAL',
                    value: { stringValue: 'published' }
                  }
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'slug' },
                    op: 'EQUAL',
                    value: { stringValue: cleanSlug }
                  }
                }
              ]
            }
          },
          limit: 2
        }
      })
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
    if (!Array.isArray(rows)) return null;
    for (const row of rows) {
      if (!row?.document) continue;
      const norm = normalizeAffiliateProduct(decodeFirestoreDoc(row.document));
      if (norm && norm.status === 'published') return norm;
    }
    return null;
  } catch {
    return null;
  }
}

export async function trackAffiliateClickRest(payload: {
  productId: string;
  platformId: string;
  offerId: string;
  articleId?: string;
  placement?: string;
  template?: string;
  source: import('../types/affiliate').AffiliateClickSource;
}): Promise<void> {
  if (isAutomatedCrawler()) return;
  if (!payload.productId || !payload.offerId || !payload.platformId) return;

  try {
    const endpoint =
      typeof window !== 'undefined' && import.meta.env.DEV
        ? '/api/affiliate/click'
        : '/api/affiliate-click.php';
    const body = JSON.stringify({
      productId: payload.productId,
      platformId: payload.platformId,
      offerId: payload.offerId,
      ...(payload.articleId ? { articleId: payload.articleId } : {}),
      ...(payload.placement ? { placement: payload.placement } : {}),
      ...(payload.template ? { template: payload.template } : {}),
      source: payload.source
    });

    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true
    });
    if (res.ok) return;
  } catch {
    // Fallback to direct Firestore REST click log if server endpoint unavailable
  }

  try {
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const clickId = `clk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const nowIso = new Date().toISOString();
    const fields: Record<string, any> = {
      id: { stringValue: clickId },
      productId: { stringValue: payload.productId.slice(0, 128) },
      platformId: { stringValue: payload.platformId.slice(0, 128) },
      offerId: { stringValue: payload.offerId.slice(0, 128) },
      source: { stringValue: payload.source },
      createdAt: { stringValue: nowIso }
    };
    if (payload.articleId) fields.articleId = { stringValue: payload.articleId.slice(0, 128) };
    if (payload.placement) fields.placement = { stringValue: payload.placement.slice(0, 64) };
    if (payload.template) fields.template = { stringValue: payload.template.slice(0, 64) };

    await fetchWithTimeout(
      `${base}/affiliateClicks?documentId=${encodeURIComponent(clickId)}&key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
        keepalive: true
      }
    );
  } catch {
    // Never block outbound affiliate navigation on telemetry failure
  }
}

export async function fetchPublicSponsorshipBundleRest(): Promise<
  import('../types/sponsorship').PublicSponsorshipBundle | null
> {
  const cacheKey = 'bundle:sponsorship';
  const cached = getPositiveCache<import('../types/sponsorship').PublicSponsorshipBundle>(cacheKey);
  if (cached) return cached;

  return runDeduplicatedRest(cacheKey, async () => {
    const done = startPerfSpan('rest.sponsorship');
    try {
      const [{ DEFAULT_SPONSORSHIP_SETTINGS }, sec] = await Promise.all([
        import('../data/sponsorshipDefaults'),
        import('../utils/sponsorshipSecurity')
      ]);
      const base = getFirestoreRestBase();
      const apiKey = encodeURIComponent(firebaseConfig.apiKey);

      const [campsRes, productsRes, placementsRes] = await Promise.all([
        fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'sponsorshipCampaigns' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'EQUAL',
                  value: { stringValue: 'active' }
                }
              },
              limit: 200
            }
          })
        }).catch(() => null),
        fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'sponsoredProducts' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'EQUAL',
                  value: { stringValue: 'published' }
                }
              },
              limit: 200
            }
          })
        }).catch(() => null),
        fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'sponsoredPlacements' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'EQUAL',
                  value: { stringValue: 'active' }
                }
              },
              limit: 300
            }
          })
        }).catch(() => null)
      ]);

      const campRows = campsRes && campsRes.ok
        ? ((await campsRes.json()) as Array<{ document?: Record<string, any> }>)
        : [];
      const prodRows = productsRes && productsRes.ok
        ? ((await productsRes.json()) as Array<{ document?: Record<string, any> }>)
        : [];
      const plcRows = placementsRes && placementsRes.ok
        ? ((await placementsRes.json()) as Array<{ document?: Record<string, any> }>)
        : [];

      const hasAnyActiveDocs =
        (Array.isArray(campRows) && campRows.some(r => r?.document)) ||
        (Array.isArray(prodRows) && prodRows.some(r => r?.document)) ||
        (Array.isArray(plcRows) && plcRows.some(r => r?.document));

      // Skip optional sponsorshipSettings/global read when no active sponsor records exist or doc is negative-cached
      let settings = { ...DEFAULT_SPONSORSHIP_SETTINGS };
      const settingsKey = 'sponsorshipSettings/global';
      if (hasAnyActiveDocs && !isFirestoreRestNegativeCached(settingsKey)) {
        const settingsRes = await fetchWithTimeout(
          `${base}/sponsorshipSettings/global?key=${apiKey}`
        ).catch(() => null);
        if (settingsRes && settingsRes.ok) {
          const doc = (await settingsRes.json()) as Record<string, any>;
          if (doc?.fields) {
            settings = sec.normalizeSponsorshipSettings(decodeFirestoreDoc(doc));
          }
        } else if (settingsRes) {
          markFirestoreRestNegativeCache(settingsKey, settingsRes.status);
        }
      }

      const nowMs = Date.now();

      const campaigns: import('../types/sponsorship').SponsorshipCampaign[] = [];
      if (Array.isArray(campRows)) {
        for (const row of campRows) {
          if (!row?.document) continue;
          const norm = sec.normalizeSponsorshipCampaign(decodeFirestoreDoc(row.document));
          if (norm && sec.isCampaignCurrentlyEligible(norm, nowMs, settings.hideExpiredAutomatically)) {
            campaigns.push(norm);
          }
        }
      }
      const campMap = new Map(campaigns.map(c => [c.id, c]));

      const sponsoredProducts: import('../types/sponsorship').SponsoredProduct[] = [];
      if (Array.isArray(prodRows)) {
        for (const row of prodRows) {
          if (!row?.document) continue;
          const norm = sec.normalizeSponsoredProduct(decodeFirestoreDoc(row.document));
          if (norm && sec.isSponsoredProductCurrentlyEligible(norm, campMap, nowMs, settings)) {
            sponsoredProducts.push(norm);
          }
        }
      }

      const placements: import('../types/sponsorship').SponsoredPlacement[] = [];
      if (Array.isArray(plcRows)) {
        for (const row of plcRows) {
          if (!row?.document) continue;
          const norm = sec.normalizeSponsoredPlacement(decodeFirestoreDoc(row.document));
          if (norm && sec.isPlacementCurrentlyEligible(norm, campMap, nowMs, settings)) {
            placements.push(norm);
          }
        }
      }

      placements.sort((a, b) => b.priority - a.priority || a.displayOrder - b.displayOrder);
      sponsoredProducts.sort((a, b) => a.displayOrder - b.displayOrder);

      const bundle = {
        campaigns,
        sponsoredProducts,
        placements,
        settings
      };
      setPositiveCache(cacheKey, bundle, POSITIVE_CACHE_TTL_MS);
      done({ ok: true, count: placements.length });
      return bundle;
    } catch {
      done({ ok: false });
      return null;
    }
  });
}

export async function trackSponsorshipEventRest(payload: {
  eventType: import('../types/sponsorship').SponsorshipEventType;
  campaignId: string;
  advertiserId?: string;
  placementId?: string;
  placementSlot?: import('../types/sponsorship').SponsorshipPlacementSlot;
  articleId?: string;
  sponsoredProductId?: string;
  source: import('../types/sponsorship').SponsorshipEventSource;
}): Promise<void> {
  if (isAutomatedCrawler()) return;
  if (!payload.campaignId || !payload.eventType) return;

  try {
    const endpoint =
      typeof window !== 'undefined' && import.meta.env.DEV
        ? '/api/sponsorship/track'
        : '/api/sponsorship-track.php';
    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true
    });
    if (res.ok) return;
  } catch {
    // Fall back to direct Firestore REST event creation
  }

  try {
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const eventId = `spev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const fields: Record<string, any> = {
      id: { stringValue: eventId },
      eventType: { stringValue: payload.eventType },
      campaignId: { stringValue: payload.campaignId.slice(0, 128) },
      source: { stringValue: payload.source },
      createdAt: { stringValue: new Date().toISOString() }
    };
    if (payload.advertiserId) fields.advertiserId = { stringValue: payload.advertiserId.slice(0, 128) };
    if (payload.placementId) fields.placementId = { stringValue: payload.placementId.slice(0, 128) };
    if (payload.placementSlot) fields.placementSlot = { stringValue: payload.placementSlot.slice(0, 64) };
    if (payload.articleId) fields.articleId = { stringValue: payload.articleId.slice(0, 128) };
    if (payload.sponsoredProductId) {
      fields.sponsoredProductId = { stringValue: payload.sponsoredProductId.slice(0, 128) };
    }

    await fetchWithTimeout(
      `${base}/sponsorshipEvents?documentId=${encodeURIComponent(eventId)}&key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
        keepalive: true
      }
    );
  } catch {
    // Non-blocking first-party telemetry
  }
}

export async function submitSponsorshipInquiryRest(payload: {
  companyName: string;
  contactName: string;
  contactEmail: string;
  websiteUrl?: string;
  campaignType: string;
  budgetRange?: string;
  goals: string;
  message: string;
  honeypot?: string;
}): Promise<{ ok: boolean; inquiryId?: string; error?: string }> {
  const { validateSponsorshipInquiryPayload } = await import('../utils/sponsorshipSecurity');
  const check = validateSponsorshipInquiryPayload(payload);
  if (!check.valid || !check.sanitized) {
    return { ok: false, error: check.reason || 'Invalid inquiry submission.' };
  }

  try {
    const endpoint =
      typeof window !== 'undefined' && import.meta.env.DEV
        ? '/api/sponsorship/inquiry'
        : '/api/sponsorship-inquiry.php';
    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.ok) {
      return { ok: true, inquiryId: String(json.inquiryId || '') };
    }
    if (res.status >= 400 && res.status < 500 && json?.error) {
      return { ok: false, error: String(json.error) };
    }
  } catch {
    // Fall back to direct Firestore REST write if PHP endpoint unavailable
  }

  try {
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const inquiryId = `spinq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const nowIso = new Date().toISOString();
    const clean = check.sanitized;
    const fields: Record<string, any> = {
      id: { stringValue: inquiryId },
      companyName: { stringValue: clean.companyName },
      contactName: { stringValue: clean.contactName },
      contactEmail: { stringValue: clean.contactEmail },
      campaignType: { stringValue: clean.campaignType },
      goals: { stringValue: clean.goals },
      message: { stringValue: clean.message },
      status: { stringValue: 'new' },
      createdAt: { stringValue: nowIso },
      updatedAt: { stringValue: nowIso }
    };
    if (clean.websiteUrl) fields.websiteUrl = { stringValue: clean.websiteUrl };
    if (clean.budgetRange) fields.budgetRange = { stringValue: clean.budgetRange };

    const res = await fetchWithTimeout(
      `${base}/sponsorshipInquiries?documentId=${encodeURIComponent(inquiryId)}&key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields })
      }
    );
    if (!res.ok) {
      return { ok: false, error: 'Unable to record sponsorship inquiry right now. Please try again shortly.' };
    }
    return { ok: true, inquiryId };
  } catch {
    return { ok: false, error: 'Network error submitting sponsorship inquiry.' };
  }
}

export async function fetchPublicDisplayAdvertisingBundleRest(): Promise<
  import('../types/advertising').PublicAdvertisingBundle | null
> {
  const cacheKey = 'bundle:advertising';
  const cached = getPositiveCache<import('../types/advertising').PublicAdvertisingBundle>(cacheKey);
  if (cached) return cached;

  return runDeduplicatedRest(cacheKey, async () => {
    const done = startPerfSpan('rest.advertising');
    try {
      const base = getFirestoreRestBase();
      const apiKey = encodeURIComponent(firebaseConfig.apiKey);
      const [{ DEFAULT_AD_NETWORKS, DEFAULT_ADVERTISING_SETTINGS }, sec] = await Promise.all([
        import('../data/advertisingDefaults'),
        import('../utils/advertisingSecurity')
      ]);

      const runQueryUrl = `${base}:runQuery?key=${apiKey}`;
      const settingsKey = 'advertisingSettings/global';
      const skipSettingsFetch = isFirestoreRestNegativeCached(settingsKey);

      const [settingsRes, networksRes, placementsRes] = await Promise.all([
        skipSettingsFetch
          ? Promise.resolve(null)
          : fetchWithTimeout(`${base}/advertisingSettings/global?key=${apiKey}`).catch(() => null),
        fetchWithTimeout(runQueryUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'advertisingNetworks' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'EQUAL',
                  value: { stringValue: 'active' }
                }
              },
              limit: 20
            }
          })
        }).catch(() => null),
        fetchWithTimeout(runQueryUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'advertisingPlacements' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'enabled' },
                  op: 'EQUAL',
                  value: { booleanValue: true }
                }
              },
              limit: 100
            }
          })
        }).catch(() => null)
      ]);

      let settings = { ...DEFAULT_ADVERTISING_SETTINGS };
      if (settingsRes && settingsRes.ok) {
        const json = await settingsRes.json();
        if (json && json.fields) {
          settings = sec.normalizeAdvertisingSettings(decodeFirestoreDoc(json));
        }
      } else if (settingsRes) {
        markFirestoreRestNegativeCache(settingsKey, settingsRes.status);
      }

      const networks: import('../types/advertising').AdNetworkConfig[] = [];
      if (networksRes && networksRes.ok) {
        const rows = (await networksRes.json()) as Array<{ document?: Record<string, any> }>;
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (!row?.document) continue;
            const norm = sec.normalizeAdNetwork(decodeFirestoreDoc(row.document));
            if (norm && norm.status === 'active') {
              networks.push(norm);
            }
          }
        }
      }

      const placements: import('../types/advertising').AdPlacementConfig[] = [];
      if (placementsRes && placementsRes.ok) {
        const rows = (await placementsRes.json()) as Array<{ document?: Record<string, any> }>;
        if (Array.isArray(rows)) {
          for (const row of rows) {
            if (!row?.document) continue;
            const norm = sec.normalizeAdPlacement(decodeFirestoreDoc(row.document));
            if (norm && norm.enabled) {
              placements.push(norm);
            }
          }
        }
      }

      placements.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

      const bundle = {
        networks: networks.length > 0 ? networks : DEFAULT_AD_NETWORKS.filter(n => n.status === 'active'),
        placements,
        settings
      };
      setPositiveCache(cacheKey, bundle, POSITIVE_CACHE_TTL_MS);
      done({ ok: true, count: placements.length });
      return bundle;
    } catch {
      done({ ok: false });
      return null;
    }
  });
}

export async function trackAdvertisingEventRest(payload: {
  eventType: import('../types/advertising').AdvertisingEventType;
  placementId: string;
  placementType: import('../types/advertising').AdPlacementType | 'page';
  networkId: string;
  deviceCategory: import('../types/advertising').AdDeviceCategory;
  routeType: string;
  articleId?: string;
}): Promise<void> {
  if (isAutomatedCrawler()) return;
  try {
    const { validateAdvertisingEventPayload } = await import('../utils/advertisingSecurity');
    const check = validateAdvertisingEventPayload(payload);
    if (!check.valid || !check.sanitized) return;

    const clean = check.sanitized;
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const eventId = `adev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const fields: Record<string, any> = {
      id: { stringValue: eventId },
      eventType: { stringValue: clean.eventType },
      placementId: { stringValue: clean.placementId },
      placementType: { stringValue: clean.placementType },
      networkId: { stringValue: clean.networkId },
      deviceCategory: { stringValue: clean.deviceCategory },
      routeType: { stringValue: clean.routeType },
      createdAt: { stringValue: new Date().toISOString() }
    };
    if (clean.articleId) {
      fields.articleId = { stringValue: clean.articleId };
    }

    await fetchWithTimeout(
      `${base}/advertisingEvents?documentId=${encodeURIComponent(eventId)}&key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
        keepalive: true
      }
    );
  } catch {
    // Non-blocking zero-PII first-party telemetry
  }
}



