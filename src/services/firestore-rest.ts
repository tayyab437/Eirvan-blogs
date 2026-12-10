import firebaseConfig from '../../firebase-applet-config.json';
import { Article, CategoryHubConfig } from '../types/blog';
import { AuthorProfile } from '../types/author';
import { DEFAULT_CATEGORY_HUBS, sanitizeCategoryHub } from '../data/categories';
import { DEFAULT_AUTHORS, sanitizeAuthorProfile } from '../data/authors';
import { PUBLIC_SEED_ARTICLES } from '../data/publicCatalog';
import { normalizeArticleRecord } from './storage';

const REST_TIMEOUT_MS = 4500;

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
  try {
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const res = await fetchWithTimeout(`${base}:runQuery?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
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

    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
    if (!Array.isArray(rows)) return null;

    const list: Article[] = [];
    for (const row of rows) {
      if (!row?.document) continue;
      const raw = decodeFirestoreDoc(row.document) as unknown as Article;
      if (raw && raw.id) {
        list.push(normalizeArticleRecord(raw));
      }
    }

    if (list.length === 0) return PUBLIC_SEED_ARTICLES;
    list.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
    return list;
  } catch {
    return null;
  }
}

export async function fetchArticleBySlugRest(slug: string): Promise<Article | null> {
  const cleanSlug = (slug || '').trim().replace(/^\/+|\/+$/g, '');
  if (!cleanSlug) return null;

  const base = getFirestoreRestBase();
  const apiKey = encodeURIComponent(firebaseConfig.apiKey);

  const runTypedQuery = async (fieldPath: 'slug' | 'previousSlugs', op: 'EQUAL' | 'ARRAY_CONTAINS'): Promise<Article | null> => {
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
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
    if (!Array.isArray(rows)) return null;
    for (const row of rows) {
      if (!row?.document) continue;
      const raw = decodeFirestoreDoc(row.document) as unknown as Article;
      if (raw && raw.id && raw.status === 'published') {
        return normalizeArticleRecord(raw);
      }
    }
    return null;
  };

  try {
    const bySlug = await runTypedQuery('slug', 'EQUAL');
    if (bySlug) return bySlug;

    const byPrevSlug = await runTypedQuery('previousSlugs', 'ARRAY_CONTAINS');
    if (byPrevSlug) return byPrevSlug;

    return null;
  } catch {
    return null;
  }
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
  try {
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const res = await fetchWithTimeout(`${base}/categories?key=${apiKey}&pageSize=50`);
    if (!res.ok) return null;
    const data = (await res.json()) as { documents?: Record<string, any>[] };
    const docs = Array.isArray(data.documents) ? data.documents : [];
    const parsed = docs
      .map((d, idx) => sanitizeCategoryHub(decodeFirestoreDoc(d) as Partial<CategoryHubConfig>, idx))
      .filter((c): c is CategoryHubConfig => Boolean(c));
    return parsed.length > 0 ? parsed : DEFAULT_CATEGORY_HUBS;
  } catch {
    return null;
  }
}

export async function fetchAuthorsRest(): Promise<AuthorProfile[] | null> {
  try {
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const res = await fetchWithTimeout(`${base}/authors?key=${apiKey}&pageSize=100`);
    if (!res.ok) return null;
    const data = (await res.json()) as { documents?: Record<string, any>[] };
    const docs = Array.isArray(data.documents) ? data.documents : [];
    const parsed = docs
      .map((d, idx) => sanitizeAuthorProfile(decodeFirestoreDoc(d) as Partial<AuthorProfile>, idx))
      .filter((a): a is AuthorProfile => Boolean(a));
    return parsed.length > 0 ? parsed : DEFAULT_AUTHORS;
  } catch {
    return null;
  }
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

    const [productsRes, offersRes, platformsRes, settingsRes] = await Promise.all([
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
      }).catch(() => null),
      fetchWithTimeout(`${base}/affiliateSettings/global?key=${apiKey}`).catch(() => null)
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

    let settings = { ...DEFAULT_AFFILIATE_SETTINGS };
    if (settingsRes && settingsRes.ok) {
      const doc = (await settingsRes.json()) as Record<string, any>;
      if (doc?.fields) {
        settings = normalizeAffiliateSettings(decodeFirestoreDoc(doc));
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

    return {
      products,
      offers,
      platforms: resolvedPlatforms,
      settings
    };
  } catch {
    return null;
  }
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
  try {
    const [{ DEFAULT_SPONSORSHIP_SETTINGS }, sec] = await Promise.all([
      import('../data/sponsorshipDefaults'),
      import('../utils/sponsorshipSecurity')
    ]);
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);

    const [campsRes, productsRes, placementsRes, settingsRes] = await Promise.all([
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
      }).catch(() => null),
      fetchWithTimeout(`${base}/sponsorshipSettings/global?key=${apiKey}`).catch(() => null)
    ]);

    let settings = { ...DEFAULT_SPONSORSHIP_SETTINGS };
    if (settingsRes && settingsRes.ok) {
      const doc = (await settingsRes.json()) as Record<string, any>;
      if (doc?.fields) {
        settings = sec.normalizeSponsorshipSettings(decodeFirestoreDoc(doc));
      }
    }

    const nowMs = Date.now();

    const campaigns: import('../types/sponsorship').SponsorshipCampaign[] = [];
    if (campsRes && campsRes.ok) {
      const rows = (await campsRes.json()) as Array<{ document?: Record<string, any> }>;
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (!row?.document) continue;
          const norm = sec.normalizeSponsorshipCampaign(decodeFirestoreDoc(row.document));
          if (norm && sec.isCampaignCurrentlyEligible(norm, nowMs, settings.hideExpiredAutomatically)) {
            campaigns.push(norm);
          }
        }
      }
    }
    const campMap = new Map(campaigns.map(c => [c.id, c]));

    const sponsoredProducts: import('../types/sponsorship').SponsoredProduct[] = [];
    if (productsRes && productsRes.ok) {
      const rows = (await productsRes.json()) as Array<{ document?: Record<string, any> }>;
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (!row?.document) continue;
          const norm = sec.normalizeSponsoredProduct(decodeFirestoreDoc(row.document));
          if (norm && sec.isSponsoredProductCurrentlyEligible(norm, campMap, nowMs, settings)) {
            sponsoredProducts.push(norm);
          }
        }
      }
    }

    const placements: import('../types/sponsorship').SponsoredPlacement[] = [];
    if (placementsRes && placementsRes.ok) {
      const rows = (await placementsRes.json()) as Array<{ document?: Record<string, any> }>;
      if (Array.isArray(rows)) {
        for (const row of rows) {
          if (!row?.document) continue;
          const norm = sec.normalizeSponsoredPlacement(decodeFirestoreDoc(row.document));
          if (norm && sec.isPlacementCurrentlyEligible(norm, campMap, nowMs, settings)) {
            placements.push(norm);
          }
        }
      }
    }

    placements.sort((a, b) => b.priority - a.priority || a.displayOrder - b.displayOrder);
    sponsoredProducts.sort((a, b) => a.displayOrder - b.displayOrder);

    return {
      campaigns,
      sponsoredProducts,
      placements,
      settings
    };
  } catch {
    return null;
  }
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
  try {
    const base = getFirestoreRestBase();
    const apiKey = encodeURIComponent(firebaseConfig.apiKey);
    const [{ DEFAULT_AD_NETWORKS, DEFAULT_ADVERTISING_SETTINGS }, sec] = await Promise.all([
      import('../data/advertisingDefaults'),
      import('../utils/advertisingSecurity')
    ]);

    const runQueryUrl = `${base}:runQuery?key=${apiKey}`;

    const [settingsRes, networksRes, placementsRes] = await Promise.all([
      fetchWithTimeout(`${base}/advertisingSettings/global?key=${apiKey}`, { cache: 'no-store' }).catch(
        () => null
      ),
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

    return {
      networks: networks.length > 0 ? networks : DEFAULT_AD_NETWORKS.filter(n => n.status === 'active'),
      placements,
      settings
    };
  } catch {
    return null;
  }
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



