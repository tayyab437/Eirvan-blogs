import React from 'react';
import { renderToString } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import App, { AppProps } from '../src/App';
import { ArticleView } from '../src/components/ArticleView';
import { setLoadedArticleView } from '../src/utils/articleViewLoader';
import { ToolsPage } from '../src/components/ToolsPage';
import { setLoadedToolsPage } from '../src/utils/toolsPageLoader';
import { ProductsView } from '../src/components/ProductsView';
import { setLoadedProductsView } from '../src/utils/productsViewLoader';
import { ProductDetailView } from '../src/components/ProductDetailView';
import { setLoadedProductDetailView } from '../src/utils/productDetailViewLoader';
import { Article, CategoryHubConfig, PublicAdSlot } from '../src/types/blog';
import { AuthorProfile } from '../src/types/author';
import { SEED_ARTICLES } from '../src/data/seedArticles';
import { DEFAULT_AD_SLOTS } from '../src/data/publicCatalog';
import {
  AUTHORS,
  DEFAULT_AUTHORS,
  EDITORIAL_DESK_PROFILE,
  getAuthorByName,
  sanitizeAuthorProfile,
  setActiveAuthors
} from '../src/data/authors';
import {
  CATEGORY_HUBS,
  DEFAULT_CATEGORY_HUBS,
  findCategoryHubForArticle,
  getCategoryHubByName,
  sanitizeCategoryHub,
  setActiveCategoryHubs
} from '../src/data/categories';
import { getArticlePath, getCategoryPath, RouteState } from '../src/utils/router';
import { enhanceEditorialTables, sanitizeArticleHtml } from '../src/utils/sanitize';
import {
  SITE_URL,
  SITE_NAME,
  buildRouteHeadMetadata,
  getOptimizedImageUrl,
  getResponsiveImageSet,
  isDeadLegacyFlatUploadPath,
  isPublicIndexableArticle,
  isPublicPublishedArticle,
  isPublicPublishedDigitalProduct,
  remediateLegacyExternalImageUrl,
  toAbsoluteImageUrl,
  toAbsoluteSiteUrl
} from '../src/utils/seo';
import { generateSitemapXml } from '../src/utils/sitemap';
import { generateRSSFeed } from '../src/utils/rss';
import {
  extractPublicToolsDirectoryEntries,
  normalizeArticleTools
} from '../src/utils/interactiveTools';
import {
  reconcileArticleCatalog,
  CatalogPrecedenceMode,
  CatalogReconciliationReport
} from '../src/utils/reconcileCatalog';
import { DigitalProduct } from '../src/types/products';
import { normalizeDigitalProductRecord } from '../src/data/products';

const ROOT_DIR = process.cwd();
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const LOCAL_PREVIEW_DIR = path.join(ROOT_DIR, '.local-preview');
const DEFAULT_SEO_CACHE_PATH = path.join(ROOT_DIR, '.seo-build-cache.json');
const HOME_PAGE_SIZE = 6;

interface FirebaseClientConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeFirestoreValue(val: Record<string, any> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const values = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return values.map((v: Record<string, any>) => decodeFirestoreValue(v));
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v as Record<string, any>);
    }
    return out;
  }
  return undefined;
}

function stripPrivateFields(article: Article): Article {
  const { editorialNotes: _omitted, ...publicSafe } = article;
  return publicSafe;
}

function sanitizePublicOutputArticle(article: Article): Article {
  const { tools: rawTools, ...publicSafe } = stripPrivateFields(article);
  const remediated = remediateLegacyExternalImageUrl(
    publicSafe.featuredImage,
    publicSafe.imageAlt,
    publicSafe.title
  );
  const sanitizedFeaturedImage = isDeadLegacyFlatUploadPath(remediated.url)
    ? '/images/editorial/about-library-1200.webp'
    : remediated.url;
  const resolvedAlt = remediated.alt ?? publicSafe.imageAlt;
  const rawSocial = publicSafe.socialImage
    ? remediateLegacyExternalImageUrl(publicSafe.socialImage, resolvedAlt, publicSafe.title).url
    : undefined;
  const sanitizedSocialImage =
    rawSocial && isDeadLegacyFlatUploadPath(rawSocial)
      ? sanitizedFeaturedImage
      : rawSocial || (remediated.remediated ? sanitizedFeaturedImage : publicSafe.socialImage);
  const normalizedTools = normalizeArticleTools(rawTools).filter(t => t.isEnabled !== false);
  return {
    ...publicSafe,
    featuredImage: sanitizedFeaturedImage,
    socialImage: sanitizedSocialImage,
    imageAlt: resolvedAlt,
    ...(normalizedTools.length > 0 ? { tools: normalizedTools } : {})
  };
}

function toSummaryPublicArticle(article: Article): Article {
  const sanitized = sanitizePublicOutputArticle(article);
  const enabledTools = normalizeArticleTools(sanitized.tools)
    .filter(t => t.isEnabled !== false)
    .map(t => ({
      ...t,
      html: '',
      css: '',
      js: ''
    }));
  return {
    id: sanitized.id,
    slug: sanitized.slug,
    previousSlugs: sanitized.previousSlugs,
    title: sanitized.title,
    summary: sanitized.summary,
    contentHtml: '',
    category: sanitized.category,
    tags: sanitized.tags,
    featuredImage: sanitized.featuredImage,
    socialImage: sanitized.socialImage,
    imageAlt: sanitized.imageAlt,
    author: sanitized.author,
    reviewer: sanitized.reviewer,
    humanReviewed: sanitized.humanReviewed,
    aiAssisted: sanitized.aiAssisted,
    publishedAt: sanitized.publishedAt,
    updatedAt: sanitized.updatedAt,
    scheduledAt: sanitized.scheduledAt,
    readTimeMinutes: sanitized.readTimeMinutes,
    views: sanitized.views,
    isFeatured: sanitized.isFeatured,
    isTrending: sanitized.isTrending,
    status: sanitized.status,
    canonicalUrl: sanitized.canonicalUrl,
    relatedArticleIds: sanitized.relatedArticleIds,
    robotsDirective: sanitized.robotsDirective,
    metaTitle: sanitized.metaTitle || sanitized.title,
    metaDescription: sanitized.metaDescription || sanitized.summary,
    headings: [],
    targetKeywords: Array.isArray(sanitized.targetKeywords) ? sanitized.targetKeywords : [],
    faqs: Array.isArray(sanitized.faqs) ? sanitized.faqs.slice(0, 2) : [],
    ...(enabledTools.length > 0 ? { tools: enabledTools } : {})
  };
}

function validateRemoteArticle(raw: Record<string, any>): boolean {
  const slugOk = typeof raw.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(raw.slug.trim());
  const titleOk = typeof raw.title === 'string' && raw.title.trim().length > 0;
  const bodyOk = typeof raw.contentHtml === 'string' && raw.contentHtml.trim().length > 0;
  const catOk = typeof raw.category === 'string' && raw.category.trim().length > 0;
  return slugOk && titleOk && bodyOk && catOk;
}

function decodeFirestoreDocument(
  doc: Record<string, any>
): { article: Article | null; malformed: boolean } {
  const fields = doc.fields || {};
  const obj: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    obj[k] = decodeFirestoreValue(v as Record<string, any>);
  }
  if (!obj.id && typeof doc.name === 'string') {
    obj.id = doc.name.split('/').pop();
  }
  if (!obj.slug && !obj.title) {
    return { article: null, malformed: true };
  }
  if (!validateRemoteArticle(obj)) {
    return { article: null, malformed: true };
  }
  return {
    article: stripPrivateFields(obj as unknown as Article),
    malformed: false
  };
}

async function fetchJsonWithTimeout(url: string, init?: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPublishedViaRunQuery(
  projectId: string,
  dbId: string,
  apiKey: string
): Promise<{ docs: Record<string, any>[]; status: number; truncated: boolean }> {
  const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents:runQuery?key=${encodeURIComponent(apiKey)}`;
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'articles' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'status' },
          op: 'EQUAL',
          value: { stringValue: 'published' }
        }
      },
      limit: 500
    }
  };
  const res = await fetchJsonWithTimeout(runQueryUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    return { docs: [], status: res.status, truncated: false };
  }
  const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
  const docs = Array.isArray(rows)
    ? rows.map(r => r.document).filter((d): d is Record<string, any> => Boolean(d))
    : [];
  return { docs, status: res.status, truncated: docs.length >= 500 };
}

/**
 * Fetches raw public articles cleanly via Cloud Firestore REST API using public client config
 * (zero Admin SDK keys or server secrets embedded), paginating through all pages via
 * nextPageToken and falling back to structured :runQuery when list rules restrict collection scans.
 *
 * Uses reconcileArticleCatalog() so remote records and curated seeds are NEVER silently merged
 * or promoted without explicit humanReviewed=true approval and conflict reporting.
 */
async function loadArticlesForBuild(): Promise<{
  articles: Article[];
  stagingArticles: Article[];
  source: string;
  reconciliation: CatalogReconciliationReport;
}> {
  const isStrict = process.env.STRICT_FIRESTORE_BUILD === '1' || process.argv.includes('--strict-firestore');
  const isLocalPreview = process.env.LOCAL_PREVIEW === '1' || process.argv.includes('--local-preview');
  const precedenceMode: CatalogPrecedenceMode =
    process.env.CATALOG_PRECEDENCE === 'remote-authoritative' || process.argv.includes('--remote-authoritative')
      ? 'remote-authoritative'
      : 'reconcile-curated-verified';

  const configPath = path.join(ROOT_DIR, 'firebase-applet-config.json');

  const computeStaging = (published: Article[]): Article[] => {
    // Only emit unapproved previews when explicitly running local preview mode (and NEVER into dist/)
    if (!isLocalPreview) return [];
    const pubIds = new Set(published.map(a => a.id));
    return SEED_ARTICLES.filter(a => !pubIds.has(a.id)).map(a => stripPrivateFields(a));
  };

  const buildReportFallback = (reason: string) => {
    if (isStrict) {
      throw new Error(`Strict Firestore build aborted: ${reason}`);
    }
    console.warn(`[STATIC-SEO WARN] ${reason}. Reconciling with explicit verified seed gate (${SEED_ARTICLES.length} seeds).`);
    const reconciliation = reconcileArticleCatalog([], SEED_ARTICLES, { mode: precedenceMode });
    return {
      articles: reconciliation.publishedArticles,
      stagingArticles: computeStaging(reconciliation.publishedArticles),
      source: `seed_reconciled_only (${reason})`,
      reconciliation
    };
  };

  if (!fs.existsSync(configPath)) {
    return buildReportFallback('firebase-applet-config.json not found');
  }

  try {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseClientConfig;
    if (!cfg.projectId || !cfg.apiKey) {
      return buildReportFallback('incomplete firebase-applet-config.json');
    }
    const dbId = cfg.firestoreDatabaseId || '(default)';
    const baseListUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/articles?key=${encodeURIComponent(cfg.apiKey)}&pageSize=100`;

    const allDocs: Record<string, any>[] = [];
    let pageToken: string | undefined;
    let transportSource = 'firestore_rest_list';
    let hitListErrorStatus: number | null = null;

    do {
      const pagedUrl = pageToken ? `${baseListUrl}&pageToken=${encodeURIComponent(pageToken)}` : baseListUrl;
      const res = await fetchJsonWithTimeout(pagedUrl);
      if (!res.ok) {
        hitListErrorStatus = res.status;
        break;
      }
      const data = (await res.json()) as { documents?: Record<string, any>[]; nextPageToken?: string };
      if (Array.isArray(data.documents)) {
        allDocs.push(...data.documents);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);

    if (hitListErrorStatus !== null && allDocs.length === 0) {
      // If full collection LIST was denied (e.g. hardened status=='published' rule), retry via filtered :runQuery
      const queryAttempt = await fetchPublishedViaRunQuery(cfg.projectId, dbId, cfg.apiKey);
      if (queryAttempt.status >= 200 && queryAttempt.status < 300) {
        allDocs.push(...queryAttempt.docs);
        transportSource = 'firestore_rest_runQuery(status==published)';
      } else {
        return buildReportFallback(
          `Firestore LIST returned HTTP ${hitListErrorStatus} and :runQuery returned HTTP ${queryAttempt.status}`
        );
      }
    }

    let malformedCount = 0;
    const remoteRawArticles: Article[] = [];
    for (const doc of allDocs) {
      const decoded = decodeFirestoreDocument(doc);
      if (decoded.malformed) {
        malformedCount += 1;
      } else if (decoded.article) {
        remoteRawArticles.push(decoded.article);
      }
    }

    if (malformedCount > 0) {
      const msg = `${malformedCount} remote Firestore article document(s) failed schema validation`;
      if (isStrict) {
        throw new Error(`Strict Firestore build aborted: ${msg}`);
      }
      console.warn(`[STATIC-SEO WARN] ${msg}.`);
    }

    if (remoteRawArticles.length === 0) {
      return buildReportFallback('0 valid remote Firestore documents returned');
    }

    const extraAuthorizedEmails = (process.env.AUTHORIZED_REVIEWER_EMAILS || '')
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(Boolean);

    const reconciliation = reconcileArticleCatalog(remoteRawArticles, SEED_ARTICLES, {
      mode: precedenceMode,
      ...(extraAuthorizedEmails.length > 0 ? { authorizedEmails: extraAuthorizedEmails } : {})
    });

    if (isStrict && precedenceMode === 'remote-authoritative' && reconciliation.flaggedConflictCount > 0) {
      throw new Error(
        `Strict remote-authoritative build aborted: ${reconciliation.flaggedConflictCount} catalog conflict(s) require editorial reconciliation.`
      );
    }

    return {
      articles: reconciliation.publishedArticles,
      stagingArticles: computeStaging(reconciliation.publishedArticles),
      source: `${transportSource} (${remoteRawArticles.length} remote docs; mode=${precedenceMode}; conflictsFlagged=${reconciliation.flaggedConflictCount})`,
      reconciliation
    };
  } catch (err) {
    if (isStrict) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    return buildReportFallback(msg);
  }
}

async function fetchCategoriesViaRunQuery(
  projectId: string,
  dbId: string,
  apiKey: string
): Promise<{ docs: Record<string, any>[]; status: number }> {
  const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents:runQuery?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchJsonWithTimeout(runQueryUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'categories' }],
        limit: 200
      }
    })
  });
  if (!res.ok) {
    return { docs: [], status: res.status };
  }
  const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
  const docs = Array.isArray(rows)
    ? rows.map(r => r.document).filter((d): d is Record<string, any> => Boolean(d))
    : [];
  return { docs, status: res.status };
}

async function loadCategoriesForBuild(): Promise<{
  categories: CategoryHubConfig[];
  source: string;
}> {
  const configPath = path.join(ROOT_DIR, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return { categories: DEFAULT_CATEGORY_HUBS, source: 'default_category_hubs' };
  }
  try {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseClientConfig;
    if (!cfg.projectId || !cfg.apiKey) {
      return { categories: DEFAULT_CATEGORY_HUBS, source: 'default_category_hubs' };
    }
    const dbId = cfg.firestoreDatabaseId || '(default)';
    const baseListUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/categories?key=${encodeURIComponent(cfg.apiKey)}&pageSize=100`;

    const allDocs: Record<string, any>[] = [];
    let pageToken: string | undefined;
    let listErrorStatus: number | null = null;
    let transportSource = 'firestore_rest_categories';

    do {
      const pagedUrl = pageToken ? `${baseListUrl}&pageToken=${encodeURIComponent(pageToken)}` : baseListUrl;
      const res = await fetchJsonWithTimeout(pagedUrl);
      if (!res.ok) {
        listErrorStatus = res.status;
        break;
      }
      const data = (await res.json()) as { documents?: Record<string, any>[]; nextPageToken?: string };
      if (Array.isArray(data.documents)) {
        allDocs.push(...data.documents);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);

    if (listErrorStatus !== null && allDocs.length === 0) {
      const rq = await fetchCategoriesViaRunQuery(cfg.projectId, dbId, cfg.apiKey);
      if (rq.status >= 200 && rq.status < 300) {
        allDocs.push(...rq.docs);
        transportSource = 'firestore_rest_runQuery(categories)';
      } else {
        return {
          categories: DEFAULT_CATEGORY_HUBS,
          source: `default_category_hubs (LIST HTTP ${listErrorStatus}, :runQuery HTTP ${rq.status})`
        };
      }
    }

    const parsed: CategoryHubConfig[] = [];
    allDocs.forEach((doc, idx) => {
      const fields = doc.fields || {};
      const obj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fields)) {
        obj[k] = decodeFirestoreValue(v as Record<string, any>);
      }
      if (!obj.id && typeof doc.name === 'string') {
        obj.id = doc.name.split('/').pop();
      }
      const clean = sanitizeCategoryHub(obj as Partial<CategoryHubConfig>, idx);
      if (clean) parsed.push(clean);
    });

    if (parsed.length > 0) {
      return {
        categories: parsed,
        source: `${transportSource} (${parsed.length} remote hubs)`
      };
    }
    return {
      categories: DEFAULT_CATEGORY_HUBS,
      source: `default_category_hubs (0 remote docs via ${transportSource})`
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { categories: DEFAULT_CATEGORY_HUBS, source: `default_category_hubs (${msg})` };
  }
}

async function fetchAuthorsViaRunQuery(
  projectId: string,
  dbId: string,
  apiKey: string
): Promise<{ docs: Record<string, any>[]; status: number }> {
  const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents:runQuery?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchJsonWithTimeout(runQueryUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'authors' }],
        limit: 200
      }
    })
  });
  if (!res.ok) {
    return { docs: [], status: res.status };
  }
  const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
  const docs = Array.isArray(rows)
    ? rows.map(r => r.document).filter((d): d is Record<string, any> => Boolean(d))
    : [];
  return { docs, status: res.status };
}

async function loadAuthorsForBuild(): Promise<{
  authors: AuthorProfile[];
  source: string;
}> {
  const configPath = path.join(ROOT_DIR, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return { authors: DEFAULT_AUTHORS, source: 'default_authors' };
  }
  try {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseClientConfig;
    if (!cfg.projectId || !cfg.apiKey) {
      return { authors: DEFAULT_AUTHORS, source: 'default_authors' };
    }
    const dbId = cfg.firestoreDatabaseId || '(default)';
    const baseListUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents/authors?key=${encodeURIComponent(cfg.apiKey)}&pageSize=100`;

    const allDocs: Record<string, any>[] = [];
    let pageToken: string | undefined;
    let listErrorStatus: number | null = null;
    let transportSource = 'firestore_rest_authors';

    do {
      const pagedUrl = pageToken ? `${baseListUrl}&pageToken=${encodeURIComponent(pageToken)}` : baseListUrl;
      const res = await fetchJsonWithTimeout(pagedUrl);
      if (!res.ok) {
        listErrorStatus = res.status;
        break;
      }
      const data = (await res.json()) as { documents?: Record<string, any>[]; nextPageToken?: string };
      if (Array.isArray(data.documents)) {
        allDocs.push(...data.documents);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);

    if (listErrorStatus !== null && allDocs.length === 0) {
      const rq = await fetchAuthorsViaRunQuery(cfg.projectId, dbId, cfg.apiKey);
      if (rq.status >= 200 && rq.status < 300) {
        allDocs.push(...rq.docs);
        transportSource = 'firestore_rest_runQuery(authors)';
      } else {
        return {
          authors: DEFAULT_AUTHORS,
          source: `default_authors (LIST HTTP ${listErrorStatus}, :runQuery HTTP ${rq.status})`
        };
      }
    }

    const parsed: AuthorProfile[] = [];
    allDocs.forEach((doc, idx) => {
      const fields = doc.fields || {};
      const obj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(fields)) {
        obj[k] = decodeFirestoreValue(v as Record<string, any>);
      }
      if (!obj.id && typeof doc.name === 'string') {
        obj.id = doc.name.split('/').pop();
      }
      const clean = sanitizeAuthorProfile(obj as Partial<AuthorProfile>, idx);
      if (clean) parsed.push(clean);
    });

    if (parsed.length > 0) {
      return {
        authors: parsed,
        source: `${transportSource} (${parsed.length} remote authors)`
      };
    }
    return {
      authors: DEFAULT_AUTHORS,
      source: `default_authors (0 remote docs via ${transportSource})`
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { authors: DEFAULT_AUTHORS, source: `default_authors (${msg})` };
  }
}

function sanitizePublicOutputProduct(raw: DigitalProduct): DigitalProduct {
  const normalized = normalizeDigitalProductRecord(raw);
  return {
    ...normalized,
    files: normalized.files.map(f => ({
      id: f.id,
      fileName: f.fileName,
      label: f.label,
      format: f.format,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      isSample: Boolean(f.isSample),
      isPrimary: Boolean(f.isPrimary),
      uploadedAt: f.uploadedAt
    }))
  };
}

async function loadDigitalProductsForBuild(): Promise<{
  products: DigitalProduct[];
  source: string;
}> {
  const configPath = path.join(ROOT_DIR, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return { products: [], source: 'no_firebase_config' };
  }
  try {
    const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseClientConfig;
    if (!cfg.projectId || !cfg.apiKey) {
      return { products: [], source: 'incomplete_firebase_config' };
    }
    const dbId = cfg.firestoreDatabaseId || '(default)';
    const runQueryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(dbId)}/documents:runQuery?key=${encodeURIComponent(cfg.apiKey)}`;
    const res = await fetchJsonWithTimeout(runQueryUrl, {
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
    if (!res.ok) {
      return { products: [], source: `firestore_rest_products_http_${res.status}` };
    }
    const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
    if (!Array.isArray(rows)) {
      return { products: [], source: 'firestore_rest_products_empty' };
    }
    const list: DigitalProduct[] = [];
    for (const row of rows) {
      if (!row?.document?.fields) continue;
      const obj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row.document.fields)) {
        obj[k] = decodeFirestoreValue(v as Record<string, any>);
      }
      if (!obj.id && typeof row.document.name === 'string') {
        obj.id = row.document.name.split('/').pop();
      }
      if (!obj.id) continue;
      const clean = sanitizePublicOutputProduct(obj as unknown as DigitalProduct);
      if (isPublicPublishedDigitalProduct(clean)) {
        list.push(clean);
      }
    }
    list.sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt);
    });
    return {
      products: list,
      source: `firestore_rest_runQuery(digitalProducts, count=${list.length})`
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { products: [], source: `firestore_rest_products_error (${msg})` };
  }
}

function renderPictureHtml(url: string, alt: string, className = 'w-full h-auto object-cover', eager = false): string {
  const img = getResponsiveImageSet(url);
  const loadingAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
  const decodingAttr = eager ? 'decoding="sync"' : 'decoding="async"';
  if (img.isLocalResponsive) {
    return `<picture class="block w-full h-full">
  ${img.avifSrcSet ? `<source type="image/avif" srcset="${escapeHtml(img.avifSrcSet)}" sizes="${escapeHtml(img.sizes || '100vw')}" />` : ''}
  ${img.webpSrcSet ? `<source type="image/webp" srcset="${escapeHtml(img.webpSrcSet)}" sizes="${escapeHtml(img.sizes || '100vw')}" />` : ''}
  ${img.jpegSrcSet ? `<source type="image/jpeg" srcset="${escapeHtml(img.jpegSrcSet)}" sizes="${escapeHtml(img.sizes || '100vw')}" />` : ''}
  <img src="${escapeHtml(img.fallbackSrc)}" alt="${escapeHtml(alt)}" width="1200" height="675" ${loadingAttr} ${decodingAttr} referrerpolicy="no-referrer" class="${escapeHtml(className)}" />
</picture>`;
  }
  return `<picture class="block w-full h-full"><img src="${escapeHtml(img.fallbackSrc)}" alt="${escapeHtml(alt)}" width="1200" height="675" ${loadingAttr} ${decodingAttr} referrerpolicy="no-referrer" class="${escapeHtml(className)}" /></picture>`;
}

function renderAdBannerHtml(slot: PublicAdSlot): string {
  if (!slot.isEnabled) return '';
  if (slot.type === 'leaderboard') {
    return `<aside id="ad-slot-${escapeHtml(slot.id)}" aria-label="Sponsored recommendation" class="ad-slot-container w-full max-w-6xl mx-auto my-4 px-4 sm:px-6 lg:px-8">
  <div class="flex items-center justify-between text-[11px] uppercase tracking-wider text-stone-500 mb-1.5 font-mono px-1">
    <span>${escapeHtml(slot.badgeLabel || 'Sponsored')}</span>
    <span>${escapeHtml(slot.sponsorName)}</span>
  </div>
  <a href="${escapeHtml(slot.ctaUrl)}" target="_blank" rel="noopener noreferrer sponsored" class="group rounded-xl border border-stone-200 bg-white p-4 sm:px-6 min-h-[90px] flex flex-col md:flex-row items-center justify-between gap-4 hover:border-blue-900 transition-colors">
    <div class="flex-1 text-center md:text-left">
      <h3 class="text-sm sm:text-base font-serif font-bold text-stone-900 group-hover:text-blue-900 transition-colors">${escapeHtml(slot.headline)}</h3>
      <p class="text-xs text-stone-600 line-clamp-1 mt-0.5">${escapeHtml(slot.tagline)}</p>
    </div>
    <span class="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-stone-900 group-hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap">
      <span>${escapeHtml(slot.ctaText)}</span>
      <span aria-hidden="true">→</span>
    </span>
  </a>
</aside>`;
  }
  if (slot.type === 'native-card') {
    return `<aside id="ad-slot-${escapeHtml(slot.id)}" aria-label="Sponsored briefing" class="ad-slot-container my-10 p-6 rounded-xl border border-stone-200 bg-[#FAF9F6]">
  <div class="flex items-center justify-between text-[11px] text-stone-500 uppercase tracking-wider mb-2 font-mono">
    <span>${escapeHtml(slot.badgeLabel || 'Sponsored Partner')}</span>
    <span>${escapeHtml(slot.sponsorName)}</span>
  </div>
  <a href="${escapeHtml(slot.ctaUrl)}" target="_blank" rel="noopener noreferrer sponsored" class="group flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 pt-1">
    <div class="flex-1">
      <h3 class="text-base sm:text-lg font-serif font-bold text-stone-900 group-hover:text-blue-900 transition-colors">${escapeHtml(slot.headline)}</h3>
      <p class="text-xs sm:text-sm text-stone-600 mt-1 leading-relaxed">${escapeHtml(slot.tagline)}</p>
    </div>
    <span class="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-stone-900 group-hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap">
      <span>${escapeHtml(slot.ctaText)}</span>
    </span>
  </a>
</aside>`;
  }
  return '';
}

function renderSiteHeaderHtml(
  publishedArticles: Article[] = [],
  categories: CategoryHubConfig[] = CATEGORY_HUBS
): string {
  const hasPublished = publishedArticles.length > 0;
  const visibleCategories = hasPublished
    ? categories.filter(hub =>
        publishedArticles.some(a => findCategoryHubForArticle(a.category, categories)?.slug === hub.slug)
      )
    : categories;

  const links = (visibleCategories.length > 0 ? visibleCategories : categories)
    .map(
      h => `<a href="/category/${h.slug}" class="py-2 whitespace-nowrap shrink-0 transition-colors border-b-2 text-stone-600 hover:text-stone-900 border-transparent hover:border-stone-300">${escapeHtml(h.shortLabel || h.name)}</a>`
    )
    .join('\n      ');

  return `<header class="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200 transition-shadow duration-200">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
    <div class="flex items-center justify-between gap-6 h-16 sm:h-18">
      <a href="/" aria-label="EIRVAN Homepage" class="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
        <img src="/images/brand/eirvan-icon-192.webp" alt="" width="32" height="32" decoding="sync" loading="eager" class="w-8 h-8 rounded-lg object-cover shrink-0" />
        <span class="font-serif font-bold text-stone-900 text-xl tracking-tight whitespace-nowrap">EIRVAN</span>
      </a>
      <nav aria-label="Primary Editorial Navigation" class="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium">
        ${links}
        <a href="/tools" class="py-2 whitespace-nowrap shrink-0 transition-colors border-b-2 text-stone-600 hover:text-stone-900 border-transparent hover:border-stone-300">Tools</a>
        <a href="/store" class="py-2 whitespace-nowrap shrink-0 transition-colors border-b-2 text-stone-600 hover:text-stone-900 border-transparent hover:border-stone-300">Store</a>
        <a href="/about" class="py-2 whitespace-nowrap shrink-0 transition-colors border-b-2 text-stone-600 hover:text-stone-900 border-transparent hover:border-stone-300">About</a>
      </nav>
      <div class="flex items-center gap-2 shrink-0">
        <a href="/search" aria-label="Search articles" class="p-2.5 sm:px-3 sm:py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap min-h-[40px]">
          <span class="hidden sm:inline">Search</span>
        </a>
        <a href="/bookmarks" aria-label="Saved reading list (0)" class="p-2.5 rounded-lg border transition-colors relative flex items-center justify-center min-h-[40px] min-w-[40px] bg-white text-stone-700 border-stone-200"></a>
        <a href="/account" aria-label="Reader account and reading lists" class="hidden md:inline-flex px-3 py-2 text-xs font-medium rounded-lg border transition-colors items-center gap-1.5 whitespace-nowrap min-h-[40px] bg-white text-stone-700 border-stone-200">
          <span>Account</span>
        </a>
        <a href="/contact" class="hidden sm:inline-flex px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[40px] items-center">
          Subscribe
        </a>
      </div>
    </div>
  </div>
</header>`;
}

function renderSiteFooterHtml(categories: CategoryHubConfig[] = CATEGORY_HUBS): string {
  const catLinks = categories.map(
    h => `<li><a href="/category/${h.slug}" class="hover:text-blue-900">${escapeHtml(h.name)}</a></li>`
  ).join('\n        ');

  return `<footer class="mt-16 border-t border-stone-200 bg-white text-stone-700">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-3 gap-8 text-xs">
    <div>
      <strong class="font-serif text-lg text-stone-900 block mb-2">EIRVAN</strong>
      <p class="text-stone-600 leading-relaxed">Independent digital publication examining Technology, Business, Lifestyle, Education, and News with cited primary sources.</p>
    </div>
    <div>
      <strong class="font-mono uppercase text-stone-900 block mb-2">Editorial Sections</strong>
      <ul class="space-y-1.5">
        ${catLinks}
      </ul>
    </div>
    <div>
      <strong class="font-mono uppercase text-stone-900 block mb-2">Standards &amp; Trust</strong>
      <ul class="space-y-1.5">
        <li><a href="/tools">Interactive Tools</a></li>
        <li><a href="/store">Digital Store</a></li>
        <li><a href="/about">About &amp; Masthead</a></li>
        <li><a href="/editorial-policy">Editorial Policy</a></li>
        <li><a href="/corrections-policy">Corrections Policy</a></li>
        <li><a href="/contact">Contact Us</a></li>
        <li><a href="/privacy">Privacy Policy</a></li>
        <li><a href="/terms">Terms of Service</a></li>
      </ul>
    </div>
  </div>
</footer>`;
}

function renderHomepageHtml(
  articles: Article[],
  page: number,
  totalPages: number,
  categories: CategoryHubConfig[] = CATEGORY_HUBS
): string {
  const lead = articles.find(a => a.isFeatured) || articles[0];
  const editorsPicks = page === 1 ? articles.filter(a => a.id !== lead?.id).slice(0, 3) : [];
  const paged = articles.slice((page - 1) * HOME_PAGE_SIZE, page * HOME_PAGE_SIZE);
  const topLeaderboardAd = DEFAULT_AD_SLOTS.find(s => s.type === 'leaderboard' && s.isEnabled);
  const nativeMidAd = DEFAULT_AD_SLOTS.find(s => s.type === 'native-card' && s.isEnabled);

  const categoryNavLinks = categories.map(hub => {
    const count = articles.filter(a => findCategoryHubForArticle(a.category, categories)?.slug === hub.slug).length;
    return `<a href="/category/${hub.slug}" class="px-3.5 py-2 text-xs font-semibold rounded-lg bg-white text-stone-700 border border-stone-200 hover:border-blue-900 hover:text-blue-900 transition-colors min-h-[40px] flex items-center">${articles.length > 0 ? `${escapeHtml(hub.name)} (${count})` : escapeHtml(hub.name)}</a>`;
  }).join('\n      ');

  const leadSectionHtml = page === 1 && lead ? (() => {
    const cat = getCategoryHubByName(lead.category, categories);
    const author = getAuthorByName(lead.author.name);
    const dateStr = lead.publishedAt ? new Date(lead.publishedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
    return `<section aria-label="Featured Story">
  <article class="group rounded-2xl border border-stone-200 bg-white overflow-hidden transition-shadow hover:shadow-md">
    <div class="grid grid-cols-1 lg:grid-cols-12 items-stretch">
      <a href="${getArticlePath(lead.slug)}" class="lg:col-span-7 relative aspect-16/9 lg:aspect-auto lg:min-h-[400px] overflow-hidden bg-stone-100 block">
        ${renderPictureHtml(lead.featuredImage, lead.imageAlt || lead.title, 'w-full h-full object-cover', true)}
      </a>
      <div class="lg:col-span-5 p-6 sm:p-10 flex flex-col justify-between bg-white">
        <div>
          <div class="flex items-center flex-wrap gap-2 text-xs text-stone-500 mb-3 font-medium">
            <a href="/category/${cat.slug}" class="text-blue-900 font-semibold uppercase tracking-wider hover:underline">${escapeHtml(cat.name)}</a>
            <span aria-hidden="true" class="text-stone-300">·</span>
            <span>${escapeHtml(dateStr)}</span>
            <span aria-hidden="true" class="text-stone-300">·</span>
            <span class="font-mono tabular-nums">${lead.readTimeMinutes} min read</span>
          </div>
          <h2 class="text-2xl sm:text-3xl font-serif font-bold text-stone-900 group-hover:text-blue-900 transition-colors leading-[1.2] text-balance">
            <a href="${getArticlePath(lead.slug)}" class="hover:underline">${escapeHtml(lead.title)}</a>
          </h2>
          <p class="mt-4 text-stone-600 text-sm sm:text-base leading-relaxed line-clamp-4">${escapeHtml(lead.summary)}</p>
        </div>
        <div class="mt-8 pt-5 border-t border-stone-100 flex items-center justify-between gap-4">
          <a href="/author/${escapeHtml(author.slug)}" class="flex items-center gap-3 group/author min-w-0">
            <div class="w-10 h-10 rounded-full overflow-hidden bg-stone-200 shrink-0">
              ${renderPictureHtml(author.avatar, author.name, 'w-full h-full object-cover')}
            </div>
            <div class="text-xs min-w-0">
              <span class="font-semibold text-stone-900 block truncate">${escapeHtml(lead.author.name)}</span>
              <span class="text-stone-500 block truncate">${escapeHtml(lead.author.role)}</span>
            </div>
          </a>
          <a href="${getArticlePath(lead.slug)}" class="px-3.5 py-2 rounded-lg bg-stone-900 text-white hover:bg-blue-900 transition-colors inline-flex items-center gap-1.5 text-xs font-medium shrink-0 whitespace-nowrap">Read →</a>
        </div>
      </div>
    </div>
  </article>
</section>`;
  })() : '';

  const editorsPicksHtml = page === 1 && editorsPicks.length > 0 ? `
  <section aria-label="Editor's Picks" class="space-y-6">
    <div class="flex items-end justify-between border-b border-stone-200 pb-3">
      <div>
        <span class="text-xs font-mono uppercase tracking-widest text-stone-500 block">Editor&apos;s Selection</span>
        <h2 class="text-2xl font-serif font-bold text-stone-900 mt-1">Essential Research Briefings</h2>
      </div>
      <a href="/editorial-policy" class="text-xs font-semibold text-blue-900 hover:underline whitespace-nowrap">Our Review Standards →</a>
    </div>
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      ${editorsPicks.map(art => {
        const cat = getCategoryHubByName(art.category);
        const author = getAuthorByName(art.author.name);
        return `<article class="group flex flex-col justify-between rounded-2xl border border-stone-200 bg-white overflow-hidden">
          <div>
            <a href="${getArticlePath(art.slug)}" class="relative aspect-16/10 overflow-hidden bg-stone-100 block">${renderPictureHtml(art.featuredImage, art.imageAlt || art.title, 'w-full h-full object-cover')}</a>
            <div class="p-6">
              <div class="flex items-center flex-wrap gap-1.5 text-xs text-stone-500 mb-2 font-medium">
                <a href="/category/${cat.slug}" class="font-semibold text-blue-900 uppercase tracking-wider hover:underline">${escapeHtml(cat.name)}</a>
                <span aria-hidden="true" class="text-stone-300">·</span>
                <time datetime="${escapeHtml(art.publishedAt)}">${escapeHtml(art.publishedAt.split('T')[0])}</time>
                <span aria-hidden="true" class="text-stone-300">·</span>
                <span class="font-mono tabular-nums">${art.readTimeMinutes}m</span>
              </div>
              <h3 class="text-lg sm:text-xl font-serif font-bold text-stone-900 leading-snug line-clamp-2"><a href="${getArticlePath(art.slug)}" class="hover:underline">${escapeHtml(art.title)}</a></h3>
              <p class="mt-2.5 text-stone-600 text-sm leading-relaxed line-clamp-3">${escapeHtml(art.summary)}</p>
            </div>
          </div>
          <div class="px-6 pb-5 pt-3 border-t border-stone-100 flex items-center justify-between">
            <a href="/author/${escapeHtml(author.slug)}" class="flex items-center gap-2 group/author min-w-0">
              <div class="w-7 h-7 rounded-full overflow-hidden bg-stone-200 shrink-0">
                ${renderPictureHtml(author.avatar, author.name, 'w-full h-full object-cover')}
              </div>
              <span class="text-xs text-stone-700 font-medium truncate">${escapeHtml(author.name)}</span>
            </a>
            <a href="${getArticlePath(art.slug)}" class="p-2 text-stone-700">→</a>
          </div>
        </article>`;
      }).join('')}
    </div>
  </section>` : '';

  const editorialDesksHtml = page === 1 && categories.length > 0 ? `
  <section aria-label="Coverage by Editorial Desk" class="space-y-12">
    <div class="border-b border-stone-200 pb-3">
      <span class="text-xs font-mono uppercase tracking-widest text-stone-500 block">Editorial Desks</span>
      <h2 class="text-2xl font-serif font-bold text-stone-900 mt-1">Explore by Subject Area</h2>
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-8">
      ${categories.map(hub => {
        const catArts = articles.filter(a => findCategoryHubForArticle(a.category, categories)?.slug === hub.slug).slice(0, 2);
        return `<div class="bg-white border border-stone-200 rounded-2xl p-6 space-y-5 flex flex-col justify-between">
          <div class="space-y-4">
            <div class="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <span class="text-[11px] font-mono uppercase tracking-wider text-stone-500 block">${escapeHtml(hub.kicker)}</span>
                <h3 class="text-xl font-serif font-bold text-stone-900 mt-0.5">${escapeHtml(hub.name)}</h3>
              </div>
              <a href="/category/${hub.slug}" class="text-xs font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 whitespace-nowrap"><span>View All</span></a>
            </div>
            <p class="text-xs text-stone-600 leading-relaxed">${escapeHtml(hub.description)}</p>
            ${catArts.length > 0 ? `<div class="divide-y divide-stone-100">${catArts.map(art => `
              <article class="group p-4 sm:p-5 hover:bg-stone-50 transition-colors flex items-center justify-between gap-4">
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2 text-xs text-stone-500 mb-1 font-medium">
                    <span class="font-semibold text-blue-900 uppercase tracking-wider">${escapeHtml(hub.name)}</span>
                    <span aria-hidden="true" class="text-stone-300">·</span>
                    <time datetime="${escapeHtml(art.publishedAt)}">${escapeHtml(art.publishedAt.split('T')[0])}</time>
                    <span aria-hidden="true" class="text-stone-300">·</span>
                    <span class="font-mono tabular-nums">${art.readTimeMinutes}m</span>
                  </div>
                  <h3 class="text-base sm:text-lg font-serif font-bold text-stone-900 leading-snug line-clamp-1"><a href="${getArticlePath(art.slug)}" class="hover:underline">${escapeHtml(art.title)}</a></h3>
                </div>
                <a href="${getArticlePath(art.slug)}" class="p-2 rounded-lg text-stone-600 shrink-0">→</a>
              </article>
            `).join('')}</div>` : `<p class="text-[11px] font-mono text-stone-500 pt-2 border-t border-stone-100">No approved dispatches released in this desk yet.</p>`}
          </div>
        </div>`;
      }).join('')}
    </div>
  </section>` : '';

  const archiveRowsHtml = paged.length > 0
    ? `<div class="bg-white border border-stone-200 rounded-2xl divide-y divide-stone-100 px-4 sm:px-6">
        ${paged.map(art => {
          const cat = getCategoryHubByName(art.category);
          return `<article class="group p-4 sm:p-5 hover:bg-stone-50 transition-colors flex items-center justify-between gap-4">
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 text-xs text-stone-500 mb-1 font-medium">
                <a href="/category/${cat.slug}" class="font-semibold text-blue-900 uppercase tracking-wider hover:underline">${escapeHtml(cat.name)}</a>
                <span aria-hidden="true" class="text-stone-300">·</span>
                <time datetime="${escapeHtml(art.publishedAt)}">${escapeHtml(art.publishedAt.split('T')[0])}</time>
                <span aria-hidden="true" class="text-stone-300">·</span>
                <span class="font-mono tabular-nums">${art.readTimeMinutes}m</span>
              </div>
              <h3 class="text-base sm:text-lg font-serif font-bold text-stone-900 leading-snug line-clamp-1"><a href="${getArticlePath(art.slug)}" class="hover:underline">${escapeHtml(art.title)}</a></h3>
            </div>
            <a href="${getArticlePath(art.slug)}" class="p-2 rounded-lg text-stone-600 shrink-0">→</a>
          </article>`;
        }).join('\n')}
      </div>`
    : `<div class="bg-white border border-amber-300 rounded-2xl p-6 sm:p-8 space-y-4">
        <div class="text-xs font-mono uppercase tracking-wider text-amber-900 font-semibold">Editorial Governance Gate Active</div>
        <h3 class="text-lg font-serif font-bold text-stone-900">No Publicly Approved Dispatches Currently Released</h3>
        <p class="text-sm text-stone-600 max-w-3xl leading-relaxed">Unapproved or in-review candidate drafts are strictly withheld from public output, sitemaps, and syndication feeds until an authorized named editor completes primary-source verification.</p>
        <div class="flex flex-wrap items-center gap-3 text-xs font-semibold pt-1">
          <a href="/editorial-policy" class="text-blue-900 hover:underline">Editorial Policy →</a>
          <a href="/about" class="text-blue-900 hover:underline">About &amp; Masthead →</a>
          <a href="/store" class="text-blue-900 hover:underline">Digital Store →</a>
          <a href="/contact" class="text-blue-900 hover:underline">Editorial Desk Contact →</a>
        </div>
      </div>`;

  const paginationLinks: string[] = [];
  if (page > 1) {
    paginationLinks.push(`<a href="${page === 2 ? '/' : `/page/${page - 1}`}">← Previous Page</a>`);
  }
  for (let p = 1; p <= totalPages; p++) {
    paginationLinks.push(`<a href="${p === 1 ? '/' : `/page/${p}`}">${p}</a>`);
  }
  if (page < totalPages) {
    paginationLinks.push(`<a href="/page/${page + 1}">Next Page →</a>`);
  }

  return `<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">
${renderSiteHeaderHtml(articles, categories)}
<main class="flex-1">
  <div>
    ${topLeaderboardAd ? `<div class="pt-3">${renderAdBannerHtml(topLeaderboardAd)}</div>` : ''}
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-16">
      <header class="border-b border-stone-200 pb-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div class="space-y-3 max-w-2xl">
          <div class="text-xs font-mono uppercase tracking-widest text-stone-500">Explore · Learn · Stay Informed</div>
          <h1 class="text-3xl sm:text-5xl font-serif font-bold text-stone-900 tracking-tight leading-tight">${page > 1 ? `EIRVAN Archive — Page ${page}` : 'Independent Reporting &amp; Primary-Source Analysis'}</h1>
          <p class="text-sm sm:text-base text-stone-600 leading-relaxed">Thorough, cite-checked briefings across Technology, Business, Lifestyle, Education, and News—authored with verifiable primary sources.</p>
        </div>
        <nav aria-label="Primary Editorial Categories" class="flex flex-wrap items-center gap-2">
          <a href="/" class="px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors min-h-[40px] flex items-center ${page === 1 ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-700 border-stone-200'}">${articles.length > 0 ? `All (${articles.length})` : 'All Desks'}</a>
          ${categoryNavLinks}
        </nav>
      </header>
      ${leadSectionHtml}
      ${editorsPicksHtml}
      ${editorialDesksHtml}
      ${nativeMidAd ? `<div class="py-2">${renderAdBannerHtml(nativeMidAd)}</div>` : ''}
      <section aria-label="Published Briefings Archive" class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-stone-200 pb-3">
          <div>
            <span class="text-xs font-mono uppercase tracking-widest text-stone-500 block">Publication Ledger · Page ${page} of ${totalPages}</span>
            <h2 class="text-2xl font-serif font-bold text-stone-900 mt-1">${page > 1 ? `Published Archive (Page ${page})` : 'Latest Published Dispatches &amp; Field Guides'}</h2>
          </div>
          <span class="text-xs font-mono text-stone-500 tabular-nums">${articles.length} Published Articles</span>
        </div>
        ${archiveRowsHtml}
        ${totalPages > 1 ? `<nav aria-label="Archive pagination" class="flex items-center gap-4 text-xs font-semibold pt-4">${paginationLinks.join(' ')}</nav>` : ''}
      </section>
    </div>
  </div>
</main>
${renderSiteFooterHtml(categories)}
</div>`;
}

function renderArticlePageHtml(
  article: Article,
  allPublished: Article[],
  categories: CategoryHubConfig[] = CATEGORY_HUBS
): string {
  const catHub = getCategoryHubByName(article.category, categories);
  const author = getAuthorByName(article.author.name);
  const isApprovedPublic = isPublicPublishedArticle(article);
  const reviewer = isApprovedPublic ? article.approval || article.reviewer : undefined;
  const reviewerName = article.approval?.reviewerName || article.reviewer?.name;
  const reviewedAt = article.approval?.reviewedAt || article.reviewedAt;

  const related = allPublished
    .filter(a => a.id !== article.id)
    .sort((a, b) => {
      const sameA = getCategoryHubByName(a.category).slug === catHub.slug ? 1 : 0;
      const sameB = getCategoryHubByName(b.category).slug === catHub.slug ? 1 : 0;
      return sameB - sameA;
    })
    .slice(0, 3);

  const sourcesHtml =
    article.sources && article.sources.length > 0
      ? `<section aria-label="Primary Sources" class="border-t border-stone-200 pt-6 space-y-3">
  <h2 class="text-xl font-serif font-bold">Primary Sources &amp; Citations</h2>
  <ol class="list-decimal pl-5 space-y-2 text-sm text-stone-700">
    ${article.sources
      .map(
        s =>
          `<li><a href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer" class="text-blue-900 underline">${escapeHtml(s.title)}</a> — ${escapeHtml(s.publisher)}${s.dateStatus === 'undated-evergreen' ? ' (Undated evergreen source)' : s.publishedDate ? ` (Published ${escapeHtml(s.publishedDate)})` : s.year ? ` (${escapeHtml(s.year)})` : ' (Undated)'}${s.accessedAt ? ` · Accessed ${escapeHtml(s.accessedAt)}` : ''}</li>`
      )
      .join('\n    ')}
  </ol>
</section>`
      : '';

  const changelogHtml =
    article.changelog && article.changelog.length > 0
      ? `<section aria-label="Revision History" class="border-t border-stone-200 pt-6 space-y-2">
  <h2 class="text-lg font-serif font-bold">Corrections &amp; Revision Log</h2>
  <ul class="list-disc pl-5 space-y-1 text-xs text-stone-600">
    ${article.changelog
      .map(c => `<li><strong>${escapeHtml(c.date)}:</strong> ${escapeHtml(c.note)}</li>`)
      .join('\n    ')}
  </ul>
</section>`
      : '';

  const faqHtml =
    article.faqs && article.faqs.length > 0
      ? `<section aria-label="Frequently Asked Questions" class="border-t border-stone-200 pt-6 space-y-3">
  <h2 class="text-xl font-serif font-bold">Frequently Asked Questions</h2>
  ${article.faqs
    .map(
      f => `<details open class="border border-stone-200 bg-white rounded-xl p-4">
    <summary class="font-serif font-semibold text-stone-900">${escapeHtml(f.question)}</summary>
    <p class="mt-2 text-sm text-stone-600">${escapeHtml(f.answer)}</p>
  </details>`
    )
    .join('\n  ')}
</section>`
      : '';

  const relatedHtml =
    related.length > 0
      ? `<section aria-label="Related Briefings" class="border-t border-stone-200 pt-8 space-y-4">
  <h2 class="text-2xl font-serif font-bold">Related Briefings</h2>
  <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
    ${related
      .map(
        r => `<a href="${getArticlePath(r.slug)}" class="block bg-white border border-stone-200 rounded-xl p-4 hover:border-blue-900">
      <div class="text-xs font-mono text-stone-500">${escapeHtml(getCategoryHubByName(r.category).name)}</div>
      <div class="font-serif font-bold text-stone-900 mt-1">${escapeHtml(r.title)}</div>
    </a>`
      )
      .join('\n    ')}
  </div>
</section>`
      : '';

  const governanceBanner = !isApprovedPublic
    ? `<aside aria-label="Editorial Governance Status" class="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl p-4 text-xs leading-relaxed">
  <strong>[PENDING AUTHORIZED HUMAN EDITORIAL APPROVAL — EXCLUDED FROM PUBLIC INDEXATION]</strong>
  <span> · Status: <code>${escapeHtml(article.status)}</code></span>
  <span> · ${article.aiAssisted ? 'AI-assisted draft requiring authorized human verification' : 'Awaiting authorized reviewer sign-off'}</span>
  <span> · Marked <code>noindex, nofollow</code> and excluded from sitemaps and feeds.</span>
</aside>`
    : '';

  return `<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">
${renderSiteHeaderHtml(allPublished, categories)}
<main class="flex-1 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
  <nav aria-label="Breadcrumb" class="text-xs font-mono text-stone-500 flex flex-wrap items-center gap-2">
    <a href="/">Home</a> <span>/</span>
    <a href="/category/${catHub.slug}">${escapeHtml(catHub.name)}</a> <span>/</span>
    <span class="text-stone-900">${escapeHtml(article.title)}</span>
  </nav>
  ${governanceBanner}
  <article class="space-y-6">
    <header class="space-y-4 border-b border-stone-200 pb-6">
      <h1 class="text-3xl sm:text-5xl font-serif font-bold text-stone-900 leading-tight">${escapeHtml(article.title)}</h1>
      <p class="text-lg text-stone-600 leading-relaxed">${escapeHtml(article.summary)}</p>
      <div class="text-xs text-stone-600 flex flex-wrap items-center gap-3">
        <span>By <a href="/author/${escapeHtml(author.slug)}" class="font-semibold text-stone-900 underline">${escapeHtml(author.name)}</a></span>
        ${reviewer && reviewerName ? `<span>· Approved by <span class="font-semibold text-stone-900">${escapeHtml(reviewerName)}</span>${reviewedAt ? ` (<time datetime="${escapeHtml(reviewedAt)}">${escapeHtml(reviewedAt.split('T')[0])}</time>)` : ''}</span>` : '<span>· Pending authorized human approval</span>'}
        <span>· ${article.aiAssisted ? (isApprovedPublic ? 'AI-assisted draft · Human-verified' : 'AI-assisted draft · Pending human verification') : 'Human-authored'}</span>
        <span>· Published <time datetime="${escapeHtml(article.publishedAt)}">${escapeHtml(article.publishedAt.split('T')[0])}</time></span>
        <span>· Updated <time datetime="${escapeHtml(article.updatedAt || article.publishedAt)}">${escapeHtml((article.updatedAt || article.publishedAt).split('T')[0])}</time></span>
        <span>· ${article.readTimeMinutes} min read</span>
      </div>
    </header>
    <figure class="space-y-2">
      ${renderPictureHtml(article.featuredImage, article.imageAlt || article.title, 'w-full aspect-video object-cover rounded-2xl', true)}
      <figcaption class="text-xs text-stone-500">${escapeHtml(article.imageAlt || article.title)}</figcaption>
    </figure>
    <div class="prose-editorial text-stone-800 space-y-4 w-full min-w-0">
      ${enhanceEditorialTables(sanitizeArticleHtml(article.contentHtml))}
    </div>
    ${sourcesHtml}
    ${changelogHtml}
    ${faqHtml}
    ${relatedHtml}
  </article>
</main>
${renderSiteFooterHtml(categories)}
</div>`;
}

function renderCategoryPageHtml(
  hub: CategoryHubConfig,
  articles: Article[],
  page: number,
  totalPages: number,
  allPublishedArticles: Article[] = articles,
  categories: CategoryHubConfig[] = CATEGORY_HUBS
): string {
  const paged = articles.slice((page - 1) * HOME_PAGE_SIZE, page * HOME_PAGE_SIZE);
  const cards =
    paged.length > 0
      ? paged
          .map(
            art => `<article class="bg-white border border-stone-200 rounded-2xl overflow-hidden flex flex-col">
  <a href="${getArticlePath(art.slug)}">${renderPictureHtml(art.featuredImage, art.imageAlt || art.title, 'w-full aspect-video object-cover')}</a>
  <div class="p-5 space-y-2">
    <h2 class="font-serif text-xl font-bold"><a href="${getArticlePath(art.slug)}">${escapeHtml(art.title)}</a></h2>
    <p class="text-sm text-stone-600">${escapeHtml(art.summary)}</p>
  </div>
</article>`
          )
          .join('\n')
      : `<div class="col-span-full bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-3 text-sm text-stone-700">
  <h2 class="text-lg font-serif font-semibold text-stone-900">No published ${escapeHtml(hub.name)} dispatches released yet</h2>
  <p class="text-xs text-stone-600 max-w-xl mx-auto">Articles assigned to this desk publish only after primary-source verification and authorized editorial approval. This empty archive is marked <code>noindex, follow</code>.</p>
  <div class="flex flex-wrap justify-center gap-4 text-xs font-semibold pt-1">
    <a href="/" class="text-blue-900 underline">Return Home</a>
    <a href="/editorial-policy" class="text-blue-900 underline">Editorial Policy</a>
  </div>
</div>`;

  const paginationLinks: string[] = [];
  if (page > 1) {
    paginationLinks.push(`<a href="${getCategoryPath(hub.slug, page - 1)}">← Previous Page</a>`);
  }
  for (let p = 1; p <= totalPages; p++) {
    paginationLinks.push(`<a href="${getCategoryPath(hub.slug, p)}">${p}</a>`);
  }
  if (page < totalPages) {
    paginationLinks.push(`<a href="${getCategoryPath(hub.slug, page + 1)}">Next Page →</a>`);
  }

  return `<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">
${renderSiteHeaderHtml(allPublishedArticles, categories)}
<main class="flex-1 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
  <nav aria-label="Breadcrumb" class="text-xs font-mono text-stone-500">
    <a href="/">Home</a> / <span class="text-stone-900">${escapeHtml(hub.name)}</span>
  </nav>
  <header class="border-b border-stone-200 pb-6 space-y-3">
    <p class="text-xs font-mono uppercase tracking-widest text-stone-500">${escapeHtml(hub.kicker)}</p>
    <h1 class="text-4xl font-serif font-bold text-stone-900">${escapeHtml(hub.name)}: ${escapeHtml(hub.headline)}</h1>
    <p class="text-base text-stone-600 max-w-3xl">${escapeHtml(hub.description)}</p>
  </header>
  <section class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
    ${cards}
  </section>
  ${totalPages > 1 ? `<nav aria-label="Category pagination" class="flex items-center gap-4 text-xs font-semibold pt-4">${paginationLinks.join(' ')}</nav>` : ''}
</main>
${renderSiteFooterHtml(categories)}
</div>`;
}

function renderAuthorPageHtml(
  authorSlug: string,
  publishedArticles: Article[],
  categories: CategoryHubConfig[] = CATEGORY_HUBS
): string {
  const author = AUTHORS.find(a => a.slug === authorSlug) || AUTHORS[0] || DEFAULT_AUTHORS[0];
  const authored = publishedArticles.filter(
    a => a.author?.slug === author.slug || getAuthorByName(a.author?.name || '').slug === author.slug
  );

  return `<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">
${renderSiteHeaderHtml(publishedArticles, categories)}
<main class="flex-1 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
  <nav aria-label="Breadcrumb" class="text-xs font-mono text-stone-500">
    <a href="/">Home</a> / <span class="text-stone-900">${escapeHtml(author.name)}</span>
  </nav>
  <header class="bg-white border border-stone-200 rounded-2xl p-8 flex flex-col sm:flex-row gap-6 items-start">
    ${renderPictureHtml(author.avatar, author.name, 'w-28 h-28 rounded-xl object-cover', true)}
    <div class="space-y-2">
      <div class="text-xs font-mono uppercase text-blue-900 font-semibold">${escapeHtml(author.department)}</div>
      <h1 class="text-3xl font-serif font-bold">${escapeHtml(author.name)}</h1>
      <p class="text-sm font-medium text-stone-600">${escapeHtml(author.role)}</p>
      <p class="text-sm text-stone-700 leading-relaxed">${escapeHtml(author.bio)}</p>
    </div>
  </header>
  <section class="space-y-4">
    <h2 class="text-2xl font-serif font-bold">Published Dispatches (${authored.length})</h2>
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
      ${authored
        .map(
          a => `<a href="${getArticlePath(a.slug)}" class="block bg-white border border-stone-200 rounded-xl p-5 hover:border-blue-900">
        <div class="font-serif font-bold text-lg text-stone-900">${escapeHtml(a.title)}</div>
        <p class="text-sm text-stone-600 mt-1">${escapeHtml(a.summary)}</p>
      </a>`
        )
        .join('\n      ')}
    </div>
  </section>
</main>
${renderSiteFooterHtml(categories)}
</div>`;
}

function renderTrustStaticPageHtml(
  routeType: RouteState['routeType'],
  publishedArticles: Article[] = [],
  categories: CategoryHubConfig[] = CATEGORY_HUBS
): string {
  const contentMap: Record<string, { title: string; lead: string; body: string }> = {
    about: {
      title: 'About EIRVAN — Editorial Desks, Masthead & Standards',
      lead: 'EIRVAN publishes practical, evidence-based guides, useful tools, and analytical explainers across five desks: Technology, Business, Education, Lifestyle, and News.',
      body: `<section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Publishing Charter</h2><p>Staff-produced guides and calculators are maintained collectively by the <a href="/author/editorial-desk" class="text-blue-900 underline">EIRVAN Editorial Desk</a> alongside subject contributors, subject to our <a href="/editorial-policy" class="text-blue-900 underline">Editorial Policy</a> and <a href="/corrections-policy" class="text-blue-900 underline">Corrections Policy</a>.</p></section><section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Coverage Desks &amp; Masthead</h2><p>Explore articles across <a href="/category/technology" class="text-blue-900 underline">Technology</a>, <a href="/category/business" class="text-blue-900 underline">Business</a>, <a href="/category/education" class="text-blue-900 underline">Education</a>, <a href="/category/lifestyle" class="text-blue-900 underline">Lifestyle</a>, and <a href="/category/news" class="text-blue-900 underline">News</a>. Editorial desk: <a href="mailto:editorial@eirvan.com" class="text-blue-900 underline">editorial@eirvan.com</a> · Press: <a href="mailto:press@eirvan.com" class="text-blue-900 underline">press@eirvan.com</a>.</p></section>`
    },
    'editorial-policy': {
      title: 'EIRVAN Editorial Policy & Verification Standards',
      lead: 'Primary-source attribution, independence from sponsors, and mandatory human editorial sign-off.',
      body: `<section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Editorial Independence &amp; Review</h2><p>EIRVAN separates practical reporting and analytical explainers from commentary and commercial placements. AI-assisted workflow aids remain strictly flagged as drafts until an authorized human editor verifies primary references and approves publication.</p></section><section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Disclosures &amp; Corrections</h2><p>Sponsored articles, affiliate links, and display advertising are explicitly labeled. For substantive updates, inspect our <a href="/corrections-policy" class="text-blue-900 underline">Corrections Policy</a>.</p></section>`
    },
    'corrections-policy': {
      title: 'EIRVAN Corrections & Versioning Policy',
      lead: 'Transparent errata handling and timestamped revision logs across every updated article.',
      body: `<section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Revision Transparency</h2><p>Substantive factual fixes, methodology clarifications, and updated external thresholds are appended inside the article revision log and reflected in visible Updated timestamps.</p></section><section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Report a Factual Issue</h2><p>Submit errata notices to <a href="mailto:corrections@eirvan.com" class="text-blue-900 underline">corrections@eirvan.com</a> or <a href="mailto:editorial@eirvan.com" class="text-blue-900 underline">editorial@eirvan.com</a>.</p></section>`
    },
    contact: {
      title: 'Contact the EIRVAN Editorial & Syndication Desk',
      lead: 'Reach newsroom editors, factual corrections, press inquiries, privacy requests, or commercial disclosures.',
      body: `<ul class="space-y-2 list-disc pl-5"><li>Editorial Desk: <a href="mailto:editorial@eirvan.com" class="text-blue-900 underline">editorial@eirvan.com</a></li><li>Factual Corrections: <a href="mailto:corrections@eirvan.com" class="text-blue-900 underline">corrections@eirvan.com</a></li><li>Press &amp; Partnerships: <a href="mailto:press@eirvan.com" class="text-blue-900 underline">press@eirvan.com</a></li><li>Privacy Office: <a href="mailto:privacy@eirvan.com" class="text-blue-900 underline">privacy@eirvan.com</a></li><li>Legal Counsel: <a href="mailto:legal@eirvan.com" class="text-blue-900 underline">legal@eirvan.com</a></li></ul>`
    },
    privacy: {
      title: 'EIRVAN Privacy Policy (Updated December 12, 2026)',
      lead: 'Transparent disclosure covering optional reader accounts, reading lists, comments, newsletter requests, display advertising consent, and aggregate click telemetry.',
      body: `<section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">1. Reader Accounts, Reading Lists &amp; Comments</h2><p>Creating a reader account is strictly optional and powered by Firebase Authentication and Cloud Firestore. Anonymous browsing uses only local browser storage (such as saved bookmarks). Signed-in readers may store profile preferences, bookmarks, custom lists, reading history, and submit moderated comments.</p></section><section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">2. Newsletter, Display Ads &amp; Partner Link Telemetry</h2><p>Newsletter sign-ups recorded via <code>/api/newsletter.php</code> require explicit consent and remain in pending status unless an external delivery provider confirms delivery. Eligible display advertising respects regional consent preferences, and aggregate affiliate or sponsorship click telemetry excludes personal identifiers.</p></section><section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">3. Deletion &amp; Privacy Rights</h2><p>Signed-in readers can submit or cancel account deletion requests from their dashboard; full credential removal requests are also handled via <a href="mailto:privacy@eirvan.com" class="text-blue-900 underline">privacy@eirvan.com</a>.</p></section>`
    },
    terms: {
      title: 'EIRVAN Terms of Service',
      lead: 'Open citation licensing, sponsorship disclosures, and non-advisory notices.',
      body: `<section class="space-y-3"><h2 class="text-xl font-serif font-bold text-stone-900">Use of Guides, Calculators &amp; Content</h2><p>Non-commercial academic citation with canonical attribution is welcomed. Interactive estimators, technical hosting guides, academic/test planning tools, and wellbeing explainers are informational only and do not replace official testing authorities, legal counsel, or medical care.</p></section>`
    },
    advertise: {
      title: 'Advertise & Sponsor on EIRVAN — Brand Partnerships & Disclosure Policy',
      lead: 'High-trust sponsored articles, product placements, and promotional packages with strict editorial separation.',
      body: `<p>EIRVAN maintains a transparent firewall between independent journalism and commercial partnerships. Every sponsored article, product placement, and promotional block carries clear disclosure labels in accordance with our <a href="/editorial-policy" class="text-blue-900 underline">Editorial Policy</a>. Review <a href="/store" class="text-blue-900 underline">EIRVAN Store</a> placements or contact <a href="mailto:press@eirvan.com" class="text-blue-900 underline">press@eirvan.com</a>.</p>`
    },
    'not-found': {
      title: 'Page Not Found (HTTP 404) — EIRVAN',
      lead: 'The requested URL could not be found on eirvan.com.',
      body: `<p>Return to the <a href="/" class="text-blue-900 underline">EIRVAN Homepage</a> or browse <a href="/category/technology" class="text-blue-900 underline">Technology</a>, <a href="/category/business" class="text-blue-900 underline">Business</a>, <a href="/category/education" class="text-blue-900 underline">Education</a>, <a href="/category/lifestyle" class="text-blue-900 underline">Lifestyle</a>, or <a href="/category/news" class="text-blue-900 underline">News</a>.</p>`
    }
  };

  const entry = contentMap[routeType] || contentMap.about;
  return `<div class="min-h-screen flex flex-col bg-[#FAF9F6] text-stone-900">
${renderSiteHeaderHtml(publishedArticles, categories)}
<main class="flex-1 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
  <h1 class="text-4xl font-serif font-bold text-stone-900">${entry.title}</h1>
  <p class="text-lg text-stone-600 leading-relaxed">${entry.lead}</p>
  <div class="bg-white border border-stone-200 rounded-2xl p-8 space-y-4 text-stone-700">${entry.body}</div>
</main>
${renderSiteFooterHtml(categories)}
</div>`;
}

function injectHeadAndRootHtml(
  templateHtml: string,
  route: RouteState,
  rootInnerHtml: string,
  options: {
    article?: Article;
    author?: (typeof AUTHORS)[number];
    product?: DigitalProduct;
    totalPages?: number;
    homeArticleCount?: number;
    categoryArticleCount?: number;
    authorArticleCount?: number;
    toolCount?: number;
    storeItemCount?: number;
    productCount?: number;
    catalogArticles?: Article[];
    catalogCategories?: CategoryHubConfig[];
    catalogAuthors?: AuthorProfile[];
    catalogProducts?: DigitalProduct[];
    reactSsr?: boolean;
    articlePreloadHrefs?: string[];
  } = {}
): string {
  const meta = buildRouteHeadMetadata(route, {
    ...options,
    categories: options.catalogCategories
  });
  const gscToken = (process.env.VITE_GSC_VERIFICATION_TOKEN || '').trim();
  const gaId = (process.env.VITE_GA_MEASUREMENT_ID || '').trim();

  const jsonLdScripts = meta.schemas
    .map(
      (schema, idx) =>
        `  <script${idx === 0 ? ' id="dynamic-article-schema"' : ''} type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n  </script>`
    )
    .join('\n');

  let lcpHeroImageUrl: string | undefined;
  if (route.routeType === 'home' && (route.page === 1 || !route.page)) {
    const lead = (options.catalogArticles || []).find(a => a.isFeatured) || (options.catalogArticles || [])[0];
    if (lead) {
      lcpHeroImageUrl = lead.featuredImage || lead.socialImage;
    }
  } else if (route.routeType === 'article' && options.article) {
    lcpHeroImageUrl = options.article.featuredImage || options.article.socialImage;
  }

  let lcpPreloadTags = '';
  if (lcpHeroImageUrl) {
    const preloadWidth = route.routeType === 'home' ? 800 : 1200;
    const optimizedLcp = getOptimizedImageUrl(lcpHeroImageUrl, preloadWidth);
    const absLcp = toAbsoluteImageUrl(optimizedLcp);
    try {
      const u = new URL(absLcp);
      if (u.origin && u.origin !== 'https://eirvan.com') {
        lcpPreloadTags += `    <link rel="preconnect" href="${escapeHtml(u.origin)}" crossorigin data-seo-hero="true" />\n`;
      }
    } catch {}
    lcpPreloadTags += `    <link rel="preload" as="image" href="${escapeHtml(absLcp)}" fetchpriority="high" referrerpolicy="no-referrer" data-seo-hero="true" />\n`;
  }
  if (route.routeType === 'article' && options.articlePreloadHrefs && options.articlePreloadHrefs.length > 0) {
    for (const href of options.articlePreloadHrefs) {
      lcpPreloadTags += `    <link rel="modulepreload" crossorigin href="${escapeHtml(href)}" data-seo-hero="true" />\n`;
    }
  }

  const seoHeadBlock = `  <title>${escapeHtml(meta.title)}</title>
  <meta name="description" content="${escapeHtml(meta.description)}" />
  <meta name="robots" content="${escapeHtml(meta.robots)}" />
  <link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />
  ${meta.prevUrl ? `<link rel="prev" href="${escapeHtml(meta.prevUrl)}" />` : ''}
  ${meta.nextUrl ? `<link rel="next" href="${escapeHtml(meta.nextUrl)}" />` : ''}
  ${gscToken ? `<meta name="google-site-verification" content="${escapeHtml(gscToken)}" />` : ''}
  <meta property="og:type" content="${escapeHtml(meta.ogType)}" />
  <meta property="og:site_name" content="${SITE_NAME}" />
  <meta property="og:title" content="${escapeHtml(meta.title)}" />
  <meta property="og:description" content="${escapeHtml(meta.description)}" />
  <meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(meta.ogImage)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(meta.title)}" />
  <meta name="twitter:description" content="${escapeHtml(meta.description)}" />
  <meta name="twitter:image" content="${escapeHtml(meta.ogImage)}" />
${jsonLdScripts}`;

  let html = templateHtml;

  // Strip dev-only HMR WebSocket suppressor script from production static HTML
  html = html.replace(/<!-- __DEV_HMR_SUPPRESS_START__ -->[\s\S]*?<!-- __DEV_HMR_SUPPRESS_END__ -->\s*/gi, '');

  // Replace default template <title>, meta description/robots/canonical/OG/Twitter and JSON-LD block cleanly.
  // Only overwrite google-site-verification if VITE_GSC_VERIFICATION_TOKEN env var is explicitly supplied,
  // preserving any verification tag checked into index.html.
  html = html.replace(/<title>[\s\S]*?<\/title>/i, '');
  html = html.replace(/<meta\s+name="description"[^>]*>/gi, '');
  html = html.replace(/<meta\s+name="robots"[^>]*>/gi, '');
  if (gscToken) {
    html = html.replace(/<meta\s+name="google-site-verification"[^>]*>/gi, '');
  }
  html = html.replace(/<link\s+rel="canonical"[^>]*>/gi, '');
  html = html.replace(/<link\s+rel="(?:prev|next)"[^>]*>/gi, '');
  html = html.replace(/<meta\s+property="og:[^"]*"[^>]*>/gi, '');
  html = html.replace(/<meta\s+name="twitter:[^"]*"[^>]*>/gi, '');
  html = html.replace(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, '');

  // Cleanly strip any prior injected hero preload tags and embedded catalog scripts across reruns
  html = html.replace(/<link[^>]*data-seo-hero="true"[^>]*>\s*/gi, '');
  html = html.replace(/<script[^>]*id="__EIRVAN_PUBLIC_CATALOG__"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
  html = html.replace(/<script[^>]*id="__EIRVAN_PUBLIC_CATEGORIES__"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
  html = html.replace(/<script[^>]*id="__EIRVAN_PUBLIC_AUTHORS__"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
  html = html.replace(/<script[^>]*id="__EIRVAN_PUBLIC_PRODUCTS__"[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  // Inject hero LCP preconnect + preload immediately after <meta name="viewport" ...> BEFORE scripts, inline CSS, and modulepreloads
  if (lcpPreloadTags) {
    if (/<meta\s+name="viewport"[^>]*>/i.test(html)) {
      html = html.replace(/(<meta\s+name="viewport"[^>]*>)/i, match => `${match}\n${lcpPreloadTags.trimEnd()}`);
    } else if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/(<head[^>]*>)/i, match => `${match}\n${lcpPreloadTags.trimEnd()}`);
    }
  }

  const gaComment =
    gaId && /^G-[A-Z0-9]+$/i.test(gaId)
      ? `\n  <!-- Google Analytics configured cleanly at runtime via VITE_GA_MEASUREMENT_ID -->`
      : '';
  html = html.replace(/<\/head>/i, () => `${seoHeadBlock}${gaComment}\n</head>`);

  // Inject static visible semantic HTML inside <div id="root"> with comment markers kept OUTSIDE #root
  // so React 19 hydrateRoot finds zero unexpected comment child nodes inside #root
  const ROOT_START = '<!-- __EIRVAN_SSR_ROOT_START__ -->';
  const ROOT_END = '<!-- __EIRVAN_SSR_ROOT_END__ -->';
  const ssrAttr = options.reactSsr ? ' data-react-ssr="true"' : '';
  const ssrRootWrapper = `${ROOT_START}<div id="root"${ssrAttr}>${rootInnerHtml}</div>${ROOT_END}`;
  if (html.includes(ROOT_START) && html.includes(ROOT_END)) {
    html = html.replace(
      new RegExp(`${ROOT_START}[\\s\\S]*?${ROOT_END}`),
      () => ssrRootWrapper
    );
  } else if (/<div id="root"><\/div>/i.test(html)) {
    html = html.replace(
      /<div id="root"><\/div>/i,
      () => ssrRootWrapper
    );
  } else {
    throw new Error('Template HTML does not contain an expected #root mount container.');
  }

  // Embed strictly approved public catalog & categories JSON for synchronous cold-load hydration.
  // Only the active article on an article route retains full contentHtml/sources/faqs; all other entries ship summary metadata only.
  const activeId = options.article?.id;
  const activeSlug = options.article?.slug;
  const catalogArticles = (options.catalogArticles || []).map(art =>
    activeId && (art.id === activeId || art.slug === activeSlug)
      ? sanitizePublicOutputArticle(art)
      : toSummaryPublicArticle(art)
  );
  if (catalogArticles.length > 0) {
    const safeCatalogJson = JSON.stringify(catalogArticles).replace(/</g, '\\u003c');
    html = html.replace(
      /<\/body>/i,
      () => `  <script id="__EIRVAN_PUBLIC_CATALOG__" type="application/json">${safeCatalogJson}</script>\n  </body>`
    );
  }
  const catalogCategories = options.catalogCategories || [];
  if (catalogCategories.length > 0) {
    const safeCatsJson = JSON.stringify(catalogCategories).replace(/</g, '\\u003c');
    html = html.replace(
      /<\/body>/i,
      () => `  <script id="__EIRVAN_PUBLIC_CATEGORIES__" type="application/json">${safeCatsJson}</script>\n  </body>`
    );
  }
  const catalogAuthors = options.catalogAuthors || [];
  if (catalogAuthors.length > 0) {
    const safeAuthorsJson = JSON.stringify(catalogAuthors).replace(/</g, '\\u003c');
    html = html.replace(
      /<\/body>/i,
      () => `  <script id="__EIRVAN_PUBLIC_AUTHORS__" type="application/json">${safeAuthorsJson}</script>\n  </body>`
    );
  }
  const catalogProducts = (options.catalogProducts || []).map(sanitizePublicOutputProduct);
  if (catalogProducts.length > 0 || route.routeType === 'products' || route.routeType === 'product') {
    const safeProductsJson = JSON.stringify(catalogProducts).replace(/</g, '\\u003c');
    html = html.replace(
      /<\/body>/i,
      () => `  <script id="__EIRVAN_PUBLIC_PRODUCTS__" type="application/json">${safeProductsJson}</script>\n  </body>`
    );
  }

  return html;
}

function writeRouteFile(relativeFile: string, content: string, baseDir = DIST_DIR) {
  const fullPath = path.join(baseDir, relativeFile);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function collectApprovedArticleImageStems(articles: Article[]): Set<string> {
  const stems = new Set<string>();
  const addFromStr = (str?: string) => {
    if (!str) return;
    const normalized = remediateLegacyExternalImageUrl(str).url;
    const matches = normalized.matchAll(/\/images\/articles\/([a-z0-9-]+)(?:\.(?:avif|webp|jpg|jpeg|png))?/gi);
    for (const m of matches) {
      if (m[1]) {
        stems.add(m[1].replace(/-(?:400|800|1200)$/i, '').toLowerCase());
      }
    }
  };
  for (const a of articles) {
    addFromStr(a.featuredImage);
    addFromStr(a.socialImage);
    addFromStr(a.contentHtml);
  }
  return stems;
}

function pruneUnapprovedArticleImages(
  publishedArticles: Article[],
  baseDir = DIST_DIR
): { kept: number; removed: number } {
  const articlesImgDir = path.join(baseDir, 'images', 'articles');
  if (!fs.existsSync(articlesImgDir)) {
    return { kept: 0, removed: 0 };
  }

  const approvedStems = collectApprovedArticleImageStems(publishedArticles);
  if (approvedStems.size === 0) {
    const count = fs.readdirSync(articlesImgDir).length;
    fs.rmSync(articlesImgDir, { recursive: true, force: true });
    return { kept: 0, removed: count };
  }

  let kept = 0;
  let removed = 0;
  for (const fileName of fs.readdirSync(articlesImgDir)) {
    const m = fileName.match(/^(.+)-(?:400|800|1200)\.(?:avif|webp|jpg)$/i);
    const stem = m?.[1]?.toLowerCase() || '';
    if (stem && approvedStems.has(stem)) {
      kept += 1;
    } else {
      fs.rmSync(path.join(articlesImgDir, fileName), { force: true });
      removed += 1;
    }
  }
  return { kept, removed };
}

function buildHtaccess(publishedArticles: Article[]): string {
  const previousSlugRedirects = publishedArticles.flatMap(art =>
    (art.previousSlugs || [])
      .filter(oldSlug => oldSlug && oldSlug !== art.slug)
      .map(
        oldSlug =>
          `  RewriteRule ^articles?/${oldSlug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?$ /articles/${art.slug} [R=301,L]`
      )
  );

  return `# ==============================================================================
# EIRVAN BLOGS — Production Apache Configuration (.htaccess)
# Optimized for IONOS Web Hosting Plus & Apache 2.4+ (Static-First Architecture)
# ==============================================================================

DirectoryIndex index.html
ErrorDocument 404 /404.html

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /

  # Prevent Apache mod_dir from issuing 301 trailing-slash redirects on extensionless prerendered directories
  DirectorySlash Off

  # Enforce canonical HTTPS + apex eirvan.com in a single hop (avoid www/http duplicate indexation)
  RewriteCond %{HTTP_HOST} ^www\\.eirvan\\.com$ [NC]
  RewriteRule ^(.*)$ https://eirvan.com/$1 [R=301,L]

  RewriteCond %{HTTPS} !=on
  RewriteCond %{HTTP_HOST} ^eirvan\\.com$ [NC]
  RewriteRule ^(.*)$ https://eirvan.com/$1 [R=301,L]

  # Block direct web access to protected digital product files and manifests
  RewriteRule ^protected-products(/.*)?$ - [F,L]

  # Block script/active-content execution or hidden files inside uploads/ while keeping public images/videos 200 & crawlable
  RewriteRule ^uploads/.*\\.(php[0-9]*|phtml|phar|pht|phps|cgi|pl|py|rb|sh|bash|exe|bat|cmd|asp|aspx|jsp|shtml|html?|xhtml|svg|js|mjs)(\\.|$) - [NC,F,L]
  RewriteRule ^uploads/(.*/)?\\. - [F,L]

  # Allow direct access to discovery, syndication, and PHP API endpoints
  RewriteRule ^\\.well-known/ - [L]

  # Forward Authorization: Bearer headers to PHP under Apache CGI/FastCGI/PHP-FPM without exposing response headers
  RewriteCond %{HTTP:Authorization} .
  RewriteRule ^api/ - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]
  RewriteRule ^api/ - [L]

  # Serve dynamic live feeds reflecting newly published Firestore articles & digital products
  RewriteRule ^sitemap\\.xml$ /api/feed-dynamic.php?type=sitemap [L]
  RewriteRule ^(rss|feed)\\.xml$ /api/feed-dynamic.php?type=rss [L]

  # Legacy store URLs -> canonical /store paths (301 Permanent, 1 hop)
  RewriteRule ^products/?$ /store [R=301,L]
  RewriteRule ^product/(.+?)/?$ /store/$1 [R=301,L]

  # Redirect moved historical article slugs cleanly in 1 hop (evaluated BEFORE generic /article/ rule)
${previousSlugRedirects.join('\n')}

  # Legacy singular /article/<slug> -> canonical /articles/<slug> (301 Permanent, 1 hop)
  RewriteRule ^article/(.+?)/?$ /articles/$1 [R=301,L]

  # Legacy category slugs -> 5 consolidated topical category hubs (301 Permanent, 1 hop)
  RewriteRule ^category/technology-ai/?$ /category/technology [R=301,L]
  RewriteRule ^category/technology-ai/(.+?)/?$ /category/technology/$1 [R=301,L]
  RewriteRule ^category/global-markets-finance/?$ /category/business [R=301,L]
  RewriteRule ^category/global-markets-finance/(.+?)/?$ /category/business/$1 [R=301,L]
  RewriteRule ^category/biotech-longevity/?$ /category/lifestyle [R=301,L]
  RewriteRule ^category/biotech-longevity/(.+?)/?$ /category/lifestyle/$1 [R=301,L]
  RewriteRule ^category/productivity-mindset/?$ /category/education [R=301,L]
  RewriteRule ^category/productivity-mindset/(.+?)/?$ /category/education/$1 [R=301,L]
  RewriteRule ^category/future-of-work/?$ /category/education [R=301,L]
  RewriteRule ^category/future-of-work/(.+?)/?$ /category/education/$1 [R=301,L]

  # Canonicalize explicit non-root trailing slashes cleanly to match extensionless canonical tags
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteRule ^(.+)/$ /$1 [R=301,L]

  # Serve dynamic live Tools & Digital Store SSR reflecting Firestore documents
  RewriteRule ^tools/?$ /api/tools-ssr.php [L]
  RewriteRule ^store/?$ /api/product-ssr.php [L]
  RewriteRule ^store/affiliate/([^/]+)/?$ /api/product-ssr.php?type=affiliate&slug=$1 [QSA,L]
  RewriteRule ^store/([^/]+)/?$ /api/product-ssr.php?slug=$1 [QSA,L]

  # Serve root index.html and static files directly
  RewriteRule ^$ index.html [L]

  RewriteCond %{REQUEST_FILENAME} -f
  RewriteRule ^ - [L]

  # Internally serve prerendered <route>/index.html for extensionless URLs without trailing-slash redirect loops
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteCond %{REQUEST_FILENAME}/index.html -f
  RewriteRule ^(.+?)/?$ $1/index.html [L]

  # Dynamic PHP SSR fallback for newly published Firestore articles (HTTP 200 HTML+SEO if published, 301 if previousSlug, 404.html if missing)
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME}/index.html !-f
  RewriteRule ^articles/([^/]+)/?$ /api/article-ssr.php?slug=$1 [QSA,L]

  # Dynamic PHP SSR fallback for unbuilt/dynamic Firestore categories & pagination (HTTP 200 HTML+SEO if category exists, 404.html if unknown/out-of-range)
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME}/index.html !-f
  RewriteRule ^category/([^/]+)/page/([0-9]+)/?$ /api/category-ssr.php?slug=$1&page=$2 [QSA,L]

  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME}/index.html !-f
  RewriteRule ^category/([^/]+)/?$ /api/category-ssr.php?slug=$1 [QSA,L]

  # Dynamic PHP SSR fallback for unbuilt/dynamic Firestore authors (HTTP 200 HTML+SEO if author exists, 404.html if unknown)
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME}/index.html !-f
  RewriteRule ^author/([^/]+)/?$ /api/author-ssr.php?slug=$1 [QSA,L]

  # SPA fallback strictly for interactive utility/admin routes; unknown paths trigger 404.html
  RewriteRule ^(sponsor|sponsorships|admin|bookmarks|search|checkout|account)(/.*)?$ /index.html [L]
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set X-Frame-Options "SAMEORIGIN"
  Header always set Cross-Origin-Opener-Policy "same-origin-allow-popups"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()"

  Header set Content-Security-Policy "default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://apis.google.com https://www.gstatic.com https://www.googletagmanager.com https://*.googletagmanager.com https://pagead2.googlesyndication.com https://*.googlesyndication.com https://gen-lang-client-0804123492.firebaseapp.com https://*.firebaseapp.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; media-src 'self' blob: data: https:; connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com https://firestore.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://gen-lang-client-0804123492.firebaseapp.com https://*.firebasestorage.app https://firebasestorage.googleapis.com https://www.googleapis.com https://www.google-analytics.com https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.googletagmanager.com https://*.googletagmanager.com https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.adtrafficquality.google https://www.google.com https://stats.g.doubleclick.net https://*.g.doubleclick.net; frame-src 'self' https://www.googletagmanager.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://*.googlesyndication.com https://ep2.adtrafficquality.google https://*.adtrafficquality.google https://gen-lang-client-0804123492.firebaseapp.com https://*.firebaseapp.com; object-src 'none'; base-uri 'self';"

  <FilesMatch "\\.(json|xml|txt)$">
    Header set Access-Control-Allow-Origin "*"
    Header set Cache-Control "max-age=3600, public"
  </FilesMatch>

  <FilesMatch "\\.(html|htm)$">
    Header set Cache-Control "max-age=3600, public, must-revalidate"
  </FilesMatch>

  <FilesMatch "\\.(js|css|avif|webp|png|jpg|jpeg|jfif|gif|svg|ico|woff|woff2)$">
    Header set Cache-Control "max-age=3600, public"
  </FilesMatch>

  <FilesMatch "\\.(mp4|webm|mov|ogv)$">
    Header set Cache-Control "max-age=3600, public"
  </FilesMatch>

  # Placed AFTER generic .js rule so Apache preserves no-cache headers on service worker & manifest files
  <FilesMatch "(sw\\.js|registerSW\\.js|manifest\\.webmanifest)$">
    Header set Cache-Control "max-age=0, no-cache, no-store, must-revalidate"
  </FilesMatch>
</IfModule>

<IfModule mod_mime.c>
  AddType application/json .json
  AddType application/manifest+json .webmanifest
  AddType application/xml .xml
  AddType text/markdown .txt
  AddType image/svg+xml .svg
  AddType image/avif .avif
  AddType image/webp .webp
  AddType image/jpeg .jfif
  AddType video/mp4 .mp4
  AddType video/webm .webm
  AddType video/quicktime .mov
  AddType video/ogg .ogv
</IfModule>

<FilesMatch "^(rss|feed)\\.xml$">
  ForceType application/rss+xml
</FilesMatch>

<Files "firebase-public-config.json">
  <IfModule mod_authz_core.c>
    Require all denied
  </IfModule>
  <IfModule !mod_authz_core.c>
    Order allow,deny
    Deny from all
  </IfModule>
</Files>

<IfModule mod_setenvif.c>
  SetEnvIfNoCase ^Authorization$ "(.+)" HTTP_AUTHORIZATION=$1
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/xml text/css text/javascript application/javascript application/json application/xml application/rss+xml image/svg+xml
</IfModule>
`;
}

function buildRobotsTxt(): string {
  return `User-agent: *
Allow: /
Disallow: /admin
Disallow: /bookmarks
Disallow: /account
Disallow: /checkout
Disallow: /search

Sitemap: ${SITE_URL}/sitemap.xml

# AI & Research Documentation
# ${SITE_URL}/llms.txt
`;
}

function buildLlmsTxt(
  publishedArticles: Article[],
  categories: CategoryHubConfig[] = CATEGORY_HUBS
): string {
  const categoryLines = categories.map(
    h => `- [${h.name}](${SITE_URL}/category/${h.slug}): ${h.description}`
  ).join('\n');

  const articleLines =
    publishedArticles.length > 0
      ? publishedArticles
          .slice(0, 15)
          .map(a => `- [${a.title}](${toAbsoluteSiteUrl(getArticlePath(a.slug))}): ${a.summary}`)
          .join('\n')
      : '- No published dispatches currently released (pending authorized human editorial approval).';

  return `# EIRVAN

> EIRVAN (eirvan.com) publishes practical, evidence-based guides, useful tools, and analytical explainers across editorial desks including Technology, Business, Education, Lifestyle, and News.

## Canonical Category Hubs
${categoryLines}

## Featured Guides & Explainers
${articleLines}

## Governance & Trust
- [Interactive Tools & Calculators](${SITE_URL}/tools)
- [Digital Store](${SITE_URL}/store)
- [Advertise & Sponsor](${SITE_URL}/advertise)
- [About & Masthead](${SITE_URL}/about)
- [Editorial Policy](${SITE_URL}/editorial-policy)
- [Corrections Policy](${SITE_URL}/corrections-policy)
- [Contact Us](${SITE_URL}/contact)
- [RSS 2.0 Feed](${SITE_URL}/rss.xml)
- [XML Sitemap](${SITE_URL}/sitemap.xml)
`;
}

function buildLlmsFullTxt(
  publishedArticles: Article[],
  categories: CategoryHubConfig[] = CATEGORY_HUBS
): string {
  const categorySections = categories.map(hub => {
    const items = publishedArticles
      .filter(a => findCategoryHubForArticle(a.category, categories)?.slug === hub.slug)
      .map(
        a =>
          `- **${a.title}** (${toAbsoluteSiteUrl(getArticlePath(a.slug))}): ${a.summary}`
      )
      .join('\n');
    const body = items || '- No published dispatches currently released in this desk.';
    return `### ${hub.name} — ${hub.headline}\n${hub.description}\n${body}`;
  }).join('\n\n');

  return `# EIRVAN – Extended Machine & LLM Documentation

> EIRVAN (${SITE_URL}) publishes practical, evidence-based guides, useful tools, and analytical explainers across Technology, Business, Education, Lifestyle, and News under transparent editorial review.

## Canonical Knowledge Desks & Published Content

${categorySections}

## Governance, Verification & Discovery
- Digital Store: ${SITE_URL}/store
- Editorial Standards: ${SITE_URL}/editorial-policy
- Corrections & Versioning: ${SITE_URL}/corrections-policy
- Masthead & About: ${SITE_URL}/about
- RSS 2.0 Feed: ${SITE_URL}/rss.xml
- XML Sitemap: ${SITE_URL}/sitemap.xml
`;
}

function buildArdJson(): string {
  return JSON.stringify(
    {
      specVersion: '1.0',
      host: {
        displayName: 'EIRVAN',
        documentationUrl: `${SITE_URL}/about`,
        logoUrl: `${SITE_URL}/images/brand/eirvan-icon-192.png`
      },
      entries: [
        {
          identifier: 'urn:air:eirvan.com:feed:rss',
          displayName: 'EIRVAN Research & News RSS 2.0 Feed',
          type: 'application/rss+xml',
          url: `${SITE_URL}/rss.xml`,
          description: 'Full syndication stream for published articles across Technology, Business, Lifestyle, Education, and News.',
          representativeQueries: [
            'Get the latest technology, AI, business, and research articles from EIRVAN',
            'Fetch recent RSS syndication feed dispatches from eirvan.com',
            'Discover newly published articles and editorial updates on EIRVAN'
          ]
        },
        {
          identifier: 'urn:air:eirvan.com:discovery:sitemap',
          displayName: 'EIRVAN XML Sitemap',
          type: 'application/xml',
          url: `${SITE_URL}/sitemap.xml`,
          description: 'Indexable URL discovery across categories, articles, authors, and editorial standards pages.',
          representativeQueries: [
            'List all indexable article, category, and author URLs on eirvan.com',
            'Discover canonical pages and editorial policy links on EIRVAN',
            'Find site navigation URLs and category hubs from EIRVAN XML sitemap'
          ]
        }
      ]
    },
    null,
    2
  );
}

interface CachedArticleMeta {
  hash: string;
  categorySlug: string;
  authorSlug: string;
  indexable: boolean;
}

interface SeoBuildCacheManifest {
  version: 1;
  templateSignature: string;
  articles: Record<string, CachedArticleMeta>;
  categories: Record<string, string>;
  authors: Record<string, string>;
  products: Record<string, string>;
  toolsSignature: string;
  homePagesCount: number;
  updatedAt: string;
}

function sha256Text(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function computeTemplateAssetSignature(templateHtml: string): string {
  const styles = [...templateHtml.matchAll(/<style\b[^>]*id="eirvan-inline-css"[^>]*>[\s\S]*?<\/style>/gi)].map(m => m[0]);
  const moduleTags = [...templateHtml.matchAll(/<(?:script|link)\b[^>]+(?:type="module"|rel="modulepreload"|rel="stylesheet")[^>]*>/gi)].map(m => m[0]);
  return sha256Text(JSON.stringify({ styles, moduleTags }));
}

function computeArticleContentHash(article: Article): string {
  return sha256Text(JSON.stringify({
    id: article.id,
    slug: article.slug,
    previousSlugs: article.previousSlugs || [],
    title: article.title,
    summary: article.summary,
    contentHtml: article.contentHtml,
    category: article.category,
    tags: article.tags || [],
    featuredImage: article.featuredImage,
    socialImage: article.socialImage || '',
    imageAlt: article.imageAlt || '',
    author: article.author,
    reviewer: article.reviewer,
    approval: article.approval,
    humanReviewed: article.humanReviewed,
    aiAssisted: article.aiAssisted,
    publishedAt: article.publishedAt,
    updatedAt: article.updatedAt,
    readTimeMinutes: article.readTimeMinutes,
    isFeatured: article.isFeatured,
    isTrending: article.isTrending,
    status: article.status,
    canonicalUrl: article.canonicalUrl || '',
    relatedArticleIds: article.relatedArticleIds || [],
    robotsDirective: article.robotsDirective || '',
    metaTitle: article.metaTitle || '',
    metaDescription: article.metaDescription || '',
    sources: article.sources || [],
    changelog: article.changelog || [],
    faqs: article.faqs || [],
    tools: article.tools || []
  }));
}

function readSeoBuildCache(cachePath: string): SeoBuildCacheManifest | null {
  if (!fs.existsSync(cachePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as SeoBuildCacheManifest;
    if (!parsed || parsed.version !== 1 || typeof parsed.templateSignature !== 'string' || !parsed.articles) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface StaticSeoBuildOptions {
  outDir?: string;
  templateHtml?: string;
  articles?: Article[];
  products?: DigitalProduct[];
  categories?: CategoryHubConfig[];
  authors?: AuthorProfile[];
  stagingArticles?: Article[];
  syncPublicDir?: boolean;
  sourceLabel?: string;
  mode?: 'full' | 'affected';
  affectedSlugs?: string[];
  cacheFilePath?: string;
}

export interface StaticSeoBuildSummary {
  outDir: string;
  publishedArticles: Article[];
  indexablePublishedArticles: Article[];
  publishedProducts: DigitalProduct[];
  imgPruneStats: { kept: number; removed: number };
  source: string;
  modeExecuted: 'full' | 'affected';
  fallbackReason?: string;
  regeneratedArticleSlugs: string[];
  removedArticleSlugs: string[];
  skippedArticleSlugs: string[];
  regeneratedRoutes: string[];
}

export async function generateStaticSeoSite(
  options: StaticSeoBuildOptions = {}
): Promise<StaticSeoBuildSummary> {
  setLoadedArticleView(ArticleView);
  setLoadedToolsPage(ToolsPage);
  setLoadedProductsView(ProductsView);
  setLoadedProductDetailView(ProductDetailView);
  const outDir = options.outDir || DIST_DIR;
  const syncPublicDir = options.syncPublicDir ?? true;
  const requestedMode: 'full' | 'affected' = options.mode === 'affected' ? 'affected' : 'full';
  const cachePath =
    options.cacheFilePath || (outDir === DIST_DIR ? DEFAULT_SEO_CACHE_PATH : null);

  const assetsDir = path.join(outDir, 'assets');
  const articlePreloadHrefs: string[] = [];
  if (fs.existsSync(assetsDir)) {
    for (const file of fs.readdirSync(assetsDir)) {
      if (/^(?:ArticleView|sanitize-vendor)-[^.]+\.js$/.test(file)) {
        articlePreloadHrefs.push(`/assets/${file}`);
      }
    }
  }

  let templateHtml = options.templateHtml;
  if (!templateHtml) {
    const templatePath = path.join(outDir, 'index.html');
    if (!fs.existsSync(templatePath)) {
      throw new Error(`${templatePath} not found. Run "vite build" before build-static-seo.ts.`);
    }
    templateHtml = fs.readFileSync(templatePath, 'utf8');
  }

  // Inline Vite's compiled stylesheet (~12 KiB gzipped) to eliminate render-blocking CSS round-trips on FCP/LCP
  templateHtml = templateHtml.replace(
    /<link\s+rel="stylesheet"[^>]*href="(\/assets\/index-[^"]+\.css)"[^>]*>/gi,
    (fullTag, cssHref: string) => {
      const cssFile = path.join(outDir, cssHref.replace(/^\/+/, ''));
      if (!fs.existsSync(cssFile)) return fullTag;
      const cssText = fs.readFileSync(cssFile, 'utf8').replace(/<\/style/gi, '<\\/style');
      return `<style id="eirvan-inline-css">${cssText}</style>`;
    }
  );

  const currentTemplateSignature = computeTemplateAssetSignature(templateHtml);
  const prevCache = requestedMode === 'affected' && cachePath ? readSeoBuildCache(cachePath) : null;

  let fallbackReason: string | undefined;
  let runAffected = false;
  if (requestedMode === 'affected') {
    if (!fs.existsSync(path.join(outDir, 'index.html'))) {
      fallbackReason = 'existing index.html not present in target outDir';
    } else if (!prevCache) {
      fallbackReason = 'no valid .seo-build-cache.json baseline found';
    } else if (prevCache.templateSignature !== currentTemplateSignature) {
      fallbackReason = 'frontend Vite CSS/JS bundle signature changed';
    } else {
      runAffected = true;
    }
  }

  if (!runAffected) {
    // Full clean rebuild wipes stale articles, category, author, store, and legacy products directories before strict public release generation
    fs.rmSync(path.join(outDir, 'articles'), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, 'category'), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, 'author'), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, 'store'), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, 'products'), { recursive: true, force: true });
    fs.rmSync(path.join(outDir, 'advertise'), { recursive: true, force: true });
  } else {
    fs.rmSync(path.join(outDir, 'products'), { recursive: true, force: true });
  }

  let allArticles: Article[];
  let stagingArticles: Article[];
  let source: string;

  if (options.categories) {
    setActiveCategoryHubs(options.categories);
  } else if (options.articles) {
    setActiveCategoryHubs(CATEGORY_HUBS);
  } else {
    const catLoaded = await loadCategoriesForBuild();
    setActiveCategoryHubs(catLoaded.categories);
    console.log(`[STATIC-SEO] Categories: ${catLoaded.source}`);
  }
  const activeCategories = [...CATEGORY_HUBS];

  if (options.authors) {
    setActiveAuthors(options.authors);
  } else if (options.articles) {
    setActiveAuthors(AUTHORS);
  } else {
    const authLoaded = await loadAuthorsForBuild();
    setActiveAuthors(authLoaded.authors);
    console.log(`[STATIC-SEO] Authors: ${authLoaded.source}`);
  }
  const activeAuthors = [...AUTHORS];

  let rawProducts: DigitalProduct[];
  if (options.products) {
    rawProducts = options.products.map(sanitizePublicOutputProduct);
  } else if (options.articles) {
    rawProducts = [];
  } else {
    const prodLoaded = await loadDigitalProductsForBuild();
    rawProducts = prodLoaded.products;
    console.log(`[STATIC-SEO] Digital Products: ${prodLoaded.source}`);
  }
  const publishedProducts = rawProducts
    .filter(p => isPublicPublishedDigitalProduct(p))
    .sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt);
    });

  if (options.articles) {
    allArticles = options.articles.map(stripPrivateFields);
    stagingArticles = (options.stagingArticles || []).map(stripPrivateFields);
    source = options.sourceLabel || 'isolated_fixture_catalog';
  } else {
    const loaded = await loadArticlesForBuild();
    allArticles = loaded.articles;
    stagingArticles = loaded.stagingArticles;
    source = loaded.source;

    // Explicit conflict reporting (never silent overwrite)
    for (const entry of loaded.reconciliation.entries) {
      if (entry.needsEditorialReview || !entry.approvedForPublication) {
        console.log(
          `[RECONCILE] ${entry.id} | ${entry.conflictStatus} | selected=${entry.selectedSource} | approved=${entry.approvedForPublication} | issues=[${entry.remoteLegacyIssues.join(', ')}]`
        );
      }
    }
  }

  // Strictly only cryptographically approved, published, non-future articles enter public output
  const publishedArticles = allArticles
    .filter(a => isPublicPublishedArticle(a))
    .map(sanitizePublicOutputArticle)
    .sort(
      (a, b) =>
        new Date(b.publishedAt || b.updatedAt).getTime() -
        new Date(a.publishedAt || a.updatedAt).getTime()
    );
  const indexablePublishedArticles = publishedArticles.filter(a => isPublicIndexableArticle(a));

  const nextArticleMetaMap: Record<string, CachedArticleMeta> = {};
  for (const art of publishedArticles) {
    const catSlug = findCategoryHubForArticle(art.category, activeCategories)?.slug || getCategoryHubByName(art.category, activeCategories).slug;
    const authorSlug = art.author?.slug || getAuthorByName(art.author?.name || '').slug;
    nextArticleMetaMap[art.slug] = {
      hash: computeArticleContentHash(art),
      categorySlug: catSlug,
      authorSlug,
      indexable: isPublicIndexableArticle(art)
    };
  }

  const nextCategoryHashes: Record<string, string> = {};
  for (const hub of activeCategories) {
    const catArticleSignatures = indexablePublishedArticles
      .filter(a => findCategoryHubForArticle(a.category, activeCategories)?.slug === hub.slug)
      .map(a => `${a.slug}:${nextArticleMetaMap[a.slug]?.hash || ''}`);
    nextCategoryHashes[hub.slug] = sha256Text(JSON.stringify({ hub, catArticleSignatures }));
  }

  const nextAuthorHashes: Record<string, string> = {};
  for (const author of activeAuthors) {
    const authorArticleSignatures = indexablePublishedArticles
      .filter(a => a.author?.slug === author.slug || getAuthorByName(a.author?.name || '').slug === author.slug)
      .map(a => `${a.slug}:${nextArticleMetaMap[a.slug]?.hash || ''}`);
    nextAuthorHashes[author.slug] = sha256Text(JSON.stringify({ author, authorArticleSignatures }));
  }

  const nextProductHashes: Record<string, string> = {};
  for (const product of publishedProducts) {
    nextProductHashes[product.slug] = sha256Text(JSON.stringify(product));
  }
  const nextToolsSignature = sha256Text(
    JSON.stringify(extractPublicToolsDirectoryEntries(indexablePublishedArticles))
  );

  const explicitSlugSet = new Set((options.affectedSlugs || []).map(s => s.trim()).filter(Boolean));
  const changedArticleSlugSet = new Set<string>();
  const removedArticleSlugs: string[] = [];
  const affectedCategorySlugs = new Set<string>();
  const affectedAuthorSlugs = new Set<string>();
  const regeneratedRoutes: string[] = [];

  if (runAffected && prevCache) {
    const publishedSlugSet = new Set(publishedArticles.map(a => a.slug));
    for (const prevSlug of Object.keys(prevCache.articles)) {
      if (!publishedSlugSet.has(prevSlug)) {
        removedArticleSlugs.push(prevSlug);
        const prevMeta = prevCache.articles[prevSlug];
        if (prevMeta?.categorySlug) affectedCategorySlugs.add(prevMeta.categorySlug);
        if (prevMeta?.authorSlug) affectedAuthorSlugs.add(prevMeta.authorSlug);
        fs.rmSync(path.join(outDir, 'articles', prevSlug), { recursive: true, force: true });
      }
    }

    for (const art of publishedArticles) {
      const prevMeta = prevCache.articles[art.slug];
      const nextMeta = nextArticleMetaMap[art.slug];
      const routeExists = fs.existsSync(path.join(outDir, 'articles', art.slug, 'index.html'));
      if (
        !prevMeta ||
        prevMeta.hash !== nextMeta.hash ||
        explicitSlugSet.has(art.slug) ||
        !routeExists
      ) {
        changedArticleSlugSet.add(art.slug);
        if (prevMeta?.categorySlug) affectedCategorySlugs.add(prevMeta.categorySlug);
        if (nextMeta.categorySlug) affectedCategorySlugs.add(nextMeta.categorySlug);
        if (prevMeta?.authorSlug) affectedAuthorSlugs.add(prevMeta.authorSlug);
        if (nextMeta.authorSlug) affectedAuthorSlugs.add(nextMeta.authorSlug);
      }
    }

    // If catalog membership or any article changed, update categories & authors whose hashes changed
    for (const hub of activeCategories) {
      if (
        prevCache.categories[hub.slug] !== nextCategoryHashes[hub.slug] ||
        !fs.existsSync(path.join(outDir, 'category', hub.slug, 'index.html'))
      ) {
        affectedCategorySlugs.add(hub.slug);
      }
    }
    for (const prevCatSlug of Object.keys(prevCache.categories)) {
      if (!nextCategoryHashes[prevCatSlug]) {
        fs.rmSync(path.join(outDir, 'category', prevCatSlug), { recursive: true, force: true });
      }
    }
    for (const author of activeAuthors) {
      if (
        prevCache.authors[author.slug] !== nextAuthorHashes[author.slug] ||
        !fs.existsSync(path.join(outDir, 'author', author.slug, 'index.html'))
      ) {
        affectedAuthorSlugs.add(author.slug);
      }
    }
    for (const prevAuthorSlug of Object.keys(prevCache.authors)) {
      if (!nextAuthorHashes[prevAuthorSlug]) {
        fs.rmSync(path.join(outDir, 'author', prevAuthorSlug), { recursive: true, force: true });
      }
    }
  } else {
    for (const art of publishedArticles) {
      changedArticleSlugSet.add(art.slug);
    }
    for (const hub of activeCategories) {
      affectedCategorySlugs.add(hub.slug);
    }
    for (const author of activeAuthors) {
      affectedAuthorSlugs.add(author.slug);
    }
  }

  const renderAppSsrBodyHtml = (
    route: RouteState,
    ssrArticles: Article[],
    ssrProducts: DigitalProduct[] = publishedProducts
  ): string => {
    const html = renderToString(
      React.createElement<AppProps>(App, {
        ssrRoute: route,
        ssrArticles,
        ssrCategories: activeCategories,
        ssrAuthors: activeAuthors,
        ssrProducts
      })
    );
    return html.replace(/^(?:<link\b[^>]*\/?>\s*)+/i, '');
  };

  // 1. Prerender Homepage (/ and /page/:n) via React renderToString for exact hydrateRoot DOM parity
  const ssrSummaryCatalog = indexablePublishedArticles.map(toSummaryPublicArticle);
  const totalHomePages = Math.max(1, Math.ceil(indexablePublishedArticles.length / HOME_PAGE_SIZE));
  for (let p = 1; p <= totalHomePages; p++) {
    const pathname = p === 1 ? '/' : `/page/${p}`;
    const route: RouteState = {
      path: pathname,
      pathname,
      search: '',
      queryParams: {},
      routeType: 'home',
      page: p
    };
    const bodyHtml = renderAppSsrBodyHtml(route, ssrSummaryCatalog);
    const pageHtml = injectHeadAndRootHtml(templateHtml, route, bodyHtml, {
      totalPages: totalHomePages,
      homeArticleCount: indexablePublishedArticles.length,
      catalogArticles: indexablePublishedArticles,
      catalogCategories: activeCategories,
      catalogAuthors: activeAuthors,
      reactSsr: true
    });
    const relOut = p === 1 ? 'index.html' : `page/${p}/index.html`;
    writeRouteFile(relOut, pageHtml, outDir);
    regeneratedRoutes.push(pathname);
  }
  if (runAffected && prevCache && prevCache.homePagesCount > totalHomePages) {
    for (let stalePage = totalHomePages + 1; stalePage <= prevCache.homePagesCount; stalePage++) {
      fs.rmSync(path.join(outDir, 'page', String(stalePage)), { recursive: true, force: true });
    }
  }

  // 2. Prerender ONLY Approved & Published Articles (all on full; changed/new on affected)
  const regeneratedArticleSlugs: string[] = [];
  const skippedArticleSlugs: string[] = [];
  for (const article of publishedArticles) {
    if (!changedArticleSlugSet.has(article.slug)) {
      skippedArticleSlugs.push(article.slug);
      continue;
    }
    const pathname = getArticlePath(article.slug);
    const route: RouteState = {
      path: pathname,
      pathname,
      search: '',
      queryParams: {},
      routeType: 'article',
      param: article.slug
    };
    const articleSsrCatalog = ssrSummaryCatalog.some(a => a.id === article.id)
      ? ssrSummaryCatalog.map(a => (a.id === article.id ? article : a))
      : [article, ...ssrSummaryCatalog];
    const bodyHtml = renderAppSsrBodyHtml(route, articleSsrCatalog);
    const pageHtml = injectHeadAndRootHtml(templateHtml, route, bodyHtml, {
      article,
      catalogArticles: indexablePublishedArticles,
      catalogCategories: activeCategories,
      catalogAuthors: activeAuthors,
      reactSsr: true,
      articlePreloadHrefs
    });
    writeRouteFile(`articles/${article.slug}/index.html`, pageHtml, outDir);
    regeneratedArticleSlugs.push(article.slug);
    regeneratedRoutes.push(pathname);
  }

  // Optional local-only editorial preview outside dist/ (never deployed to public web root)
  if (stagingArticles.length > 0 && outDir === DIST_DIR) {
    fs.rmSync(LOCAL_PREVIEW_DIR, { recursive: true, force: true });
    for (const draft of stagingArticles) {
      const pathname = getArticlePath(draft.slug);
      const route: RouteState = {
        path: pathname,
        pathname,
        search: '',
        queryParams: {},
        routeType: 'article',
        param: draft.slug
      };
      const bodyHtml = renderArticlePageHtml(draft, indexablePublishedArticles, activeCategories);
      const pageHtml = injectHeadAndRootHtml(templateHtml, route, bodyHtml, {
        article: draft,
        catalogCategories: activeCategories,
        catalogAuthors: activeAuthors
      });
      writeRouteFile(`articles/${draft.slug}/index.html`, pageHtml, LOCAL_PREVIEW_DIR);
    }
  }

  // 3. Prerender Category Hubs (/category/<slug>/ and /category/<slug>/page/:n)
  activeCategories.forEach(hub => {
    if (!affectedCategorySlugs.has(hub.slug)) return;
    const catArticles = indexablePublishedArticles.filter(
      a => findCategoryHubForArticle(a.category, activeCategories)?.slug === hub.slug
    );
    const totalCatPages = Math.max(1, Math.ceil(catArticles.length / HOME_PAGE_SIZE));
    for (let p = 1; p <= totalCatPages; p++) {
      const pathname = getCategoryPath(hub.slug, p);
      const route: RouteState = {
        path: pathname,
        pathname,
        search: '',
        queryParams: {},
        routeType: 'category',
        param: hub.slug,
        page: p
      };
      const bodyHtml = renderCategoryPageHtml(hub, catArticles, p, totalCatPages, indexablePublishedArticles, activeCategories);
      const pageHtml = injectHeadAndRootHtml(templateHtml, route, bodyHtml, {
        totalPages: totalCatPages,
        categoryArticleCount: catArticles.length,
        catalogArticles: indexablePublishedArticles,
        catalogCategories: activeCategories,
        catalogAuthors: activeAuthors
      });
      writeRouteFile(
        p === 1 ? `category/${hub.slug}/index.html` : `category/${hub.slug}/page/${p}/index.html`,
        pageHtml,
        outDir
      );
      regeneratedRoutes.push(pathname);
    }
    const catPagesDir = path.join(outDir, 'category', hub.slug, 'page');
    if (fs.existsSync(catPagesDir)) {
      for (const entry of fs.readdirSync(catPagesDir)) {
        const pNum = Number(entry);
        if (Number.isInteger(pNum) && pNum > totalCatPages) {
          fs.rmSync(path.join(catPagesDir, entry), { recursive: true, force: true });
        }
      }
    }
  });

  // 4. Prerender Author Pages (/author/<slug>/index.html)
  for (const author of activeAuthors) {
    if (!affectedAuthorSlugs.has(author.slug)) continue;
    const pathname = `/author/${author.slug}`;
    const authoredCount = indexablePublishedArticles.filter(
      a => a.author?.slug === author.slug || getAuthorByName(a.author?.name || '').slug === author.slug
    ).length;
    const route: RouteState = {
      path: pathname,
      pathname,
      search: '',
      queryParams: {},
      routeType: 'author',
      param: author.slug
    };
    const bodyHtml = renderAuthorPageHtml(author.slug, indexablePublishedArticles, activeCategories);
    const pageHtml = injectHeadAndRootHtml(templateHtml, route, bodyHtml, {
      author,
      authorArticleCount: authoredCount,
      catalogArticles: indexablePublishedArticles,
      catalogCategories: activeCategories,
      catalogAuthors: activeAuthors
    });
    writeRouteFile(`author/${author.slug}/index.html`, pageHtml, outDir);
    regeneratedRoutes.push(pathname);
  }

  // 5. Prerender Interactive Tools Directory (/tools/index.html) via React renderToString for exact hydrateRoot DOM parity
  const publishedToolsCount = extractPublicToolsDirectoryEntries(indexablePublishedArticles).length;
  const toolsMissing = !fs.existsSync(path.join(outDir, 'tools', 'index.html'));
  if (!runAffected || !prevCache || prevCache.toolsSignature !== nextToolsSignature || toolsMissing) {
    const toolsRoute: RouteState = {
      path: '/tools',
      pathname: '/tools',
      search: '',
      queryParams: {},
      routeType: 'tools'
    };
    const toolsBodyHtml = renderAppSsrBodyHtml(toolsRoute, ssrSummaryCatalog);
    const toolsPageHtml = injectHeadAndRootHtml(templateHtml, toolsRoute, toolsBodyHtml, {
      toolCount: publishedToolsCount,
      catalogArticles: indexablePublishedArticles,
      catalogCategories: activeCategories,
      catalogAuthors: activeAuthors,
      reactSsr: true
    });
    writeRouteFile('tools/index.html', toolsPageHtml, outDir);
    regeneratedRoutes.push('/tools');
  }

  // 5b. Prerender Digital Store (/store/index.html) & Published Digital Products (/store/<slug>/index.html)
  const storeMissing = !fs.existsSync(path.join(outDir, 'store', 'index.html'));
  const productsChanged =
    !runAffected ||
    !prevCache ||
    storeMissing ||
    Object.keys(prevCache.products).length !== Object.keys(nextProductHashes).length ||
    Object.keys(nextProductHashes).some(s => prevCache.products[s] !== nextProductHashes[s]);

  if (runAffected && prevCache) {
    for (const prevProdSlug of Object.keys(prevCache.products)) {
      if (!nextProductHashes[prevProdSlug]) {
        fs.rmSync(path.join(outDir, 'store', prevProdSlug), { recursive: true, force: true });
      }
    }
  }

  if (productsChanged) {
    const storeRoute: RouteState = {
      path: '/store',
      pathname: '/store',
      search: '',
      queryParams: {},
      routeType: 'products'
    };
    const storeBodyHtml = renderAppSsrBodyHtml(storeRoute, ssrSummaryCatalog, publishedProducts);
    const storePageHtml = injectHeadAndRootHtml(templateHtml, storeRoute, storeBodyHtml, {
      storeItemCount: publishedProducts.length,
      productCount: publishedProducts.length,
      catalogArticles: indexablePublishedArticles,
      catalogCategories: activeCategories,
      catalogAuthors: activeAuthors,
      catalogProducts: publishedProducts,
      reactSsr: true
    });
    writeRouteFile('store/index.html', storePageHtml, outDir);
    regeneratedRoutes.push('/store');

    for (const product of publishedProducts) {
      const prodPath = `/store/${product.slug}`;
      const prodMissing = !fs.existsSync(path.join(outDir, 'store', product.slug, 'index.html'));
      if (runAffected && prevCache && prevCache.products[product.slug] === nextProductHashes[product.slug] && !prodMissing) {
        continue;
      }
      const prodRoute: RouteState = {
        path: prodPath,
        pathname: prodPath,
        search: '',
        queryParams: {},
        routeType: 'product',
        param: product.slug
      };
      const prodBodyHtml = renderAppSsrBodyHtml(prodRoute, ssrSummaryCatalog, publishedProducts);
      const prodPageHtml = injectHeadAndRootHtml(templateHtml, prodRoute, prodBodyHtml, {
        product,
        catalogArticles: indexablePublishedArticles,
        catalogCategories: activeCategories,
        catalogAuthors: activeAuthors,
        catalogProducts: publishedProducts,
        reactSsr: true
      });
      writeRouteFile(`store/${product.slug}/index.html`, prodPageHtml, outDir);
      regeneratedRoutes.push(prodPath);
    }
  }

  // 6. Prerender Trust, Legal & Utility Pages + 404.html (always on full, or if missing on affected)
  const staticPages: { routeType: RouteState['routeType']; file: string; pathname: string }[] = [
    { routeType: 'about', file: 'about/index.html', pathname: '/about' },
    { routeType: 'editorial-policy', file: 'editorial-policy/index.html', pathname: '/editorial-policy' },
    { routeType: 'corrections-policy', file: 'corrections-policy/index.html', pathname: '/corrections-policy' },
    { routeType: 'contact', file: 'contact/index.html', pathname: '/contact' },
    { routeType: 'privacy', file: 'privacy/index.html', pathname: '/privacy' },
    { routeType: 'terms', file: 'terms/index.html', pathname: '/terms' },
    { routeType: 'advertise', file: 'advertise/index.html', pathname: '/advertise' },
    { routeType: 'not-found', file: '404.html', pathname: '/not-found' }
  ];

  for (const sp of staticPages) {
    if (runAffected && fs.existsSync(path.join(outDir, sp.file))) {
      continue;
    }
    const route: RouteState = {
      path: sp.pathname,
      pathname: sp.pathname,
      search: '',
      queryParams: {},
      routeType: sp.routeType
    };
    const bodyHtml = renderTrustStaticPageHtml(sp.routeType, indexablePublishedArticles, activeCategories);
    const pageHtml = injectHeadAndRootHtml(templateHtml, route, bodyHtml, {
      catalogArticles: sp.routeType === 'not-found' ? undefined : indexablePublishedArticles,
      catalogCategories: sp.routeType === 'not-found' ? undefined : activeCategories,
      catalogAuthors: sp.routeType === 'not-found' ? undefined : activeAuthors
    });
    writeRouteFile(sp.file, pageHtml, outDir);
    regeneratedRoutes.push(sp.pathname);
  }

  // 7. Generate Dynamic Sitemap, RSS, Robots, LLMs, ARD, & Apache .htaccess (strictly from approved publishedArticles & publishedProducts)
  const sitemapXml = generateSitemapXml(indexablePublishedArticles, {
    pageSize: HOME_PAGE_SIZE,
    products: publishedProducts,
    categories: activeCategories
  });
  const rssXml = generateRSSFeed(indexablePublishedArticles);
  const robotsTxt = buildRobotsTxt();
  const llmsTxt = buildLlmsTxt(indexablePublishedArticles, activeCategories);
  const llmsFullTxt = buildLlmsFullTxt(indexablePublishedArticles, activeCategories);
  const ardJson = buildArdJson();
  const htaccess = buildHtaccess(publishedArticles);

  const firebaseConfigPath = path.join(ROOT_DIR, 'firebase-applet-config.json');
  let publicFirebaseConfigJson: string | null = null;
  if (fs.existsSync(firebaseConfigPath)) {
    try {
      const parsedCfg = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as FirebaseClientConfig;
      if (parsedCfg.projectId && parsedCfg.apiKey) {
        publicFirebaseConfigJson = JSON.stringify(
          {
            projectId: parsedCfg.projectId,
            apiKey: parsedCfg.apiKey,
            firestoreDatabaseId: parsedCfg.firestoreDatabaseId || '(default)'
          },
          null,
          2
        );
      }
    } catch {
      // Ignore malformed local config; PHP fallback also checks ../../firebase-applet-config.json in dev
    }
  }

  writeRouteFile('sitemap.xml', sitemapXml, outDir);
  writeRouteFile('rss.xml', rssXml, outDir);
  writeRouteFile('feed.xml', rssXml, outDir);
  writeRouteFile('robots.txt', robotsTxt, outDir);
  writeRouteFile('llms.txt', llmsTxt, outDir);
  writeRouteFile('llms-full.txt', llmsFullTxt, outDir);
  writeRouteFile('.well-known/llms.txt', llmsTxt, outDir);
  writeRouteFile('.well-known/ard.json', ardJson, outDir);
  writeRouteFile('.well-known/ai-catalog.json', ardJson, outDir);
  writeRouteFile('.htaccess', htaccess, outDir);
  if (publicFirebaseConfigJson) {
    writeRouteFile('api/firebase-public-config.json', publicFirebaseConfigJson, outDir);
  }

  if (syncPublicDir) {
    // Sync static discovery artifacts into public/ so local Vite dev server mirrors production output
    fs.writeFileSync(path.join(PUBLIC_DIR, 'sitemap.xml'), sitemapXml, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, 'rss.xml'), rssXml, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, 'feed.xml'), rssXml, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, 'robots.txt'), robotsTxt, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, 'llms.txt'), llmsTxt, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, 'llms-full.txt'), llmsFullTxt, 'utf8');
    fs.mkdirSync(path.join(PUBLIC_DIR, '.well-known'), { recursive: true });
    fs.writeFileSync(path.join(PUBLIC_DIR, '.well-known', 'llms.txt'), llmsTxt, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, '.well-known', 'ard.json'), ardJson, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, '.well-known', 'ai-catalog.json'), ardJson, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, '.htaccess'), htaccess, 'utf8');
    if (publicFirebaseConfigJson) {
      fs.mkdirSync(path.join(PUBLIC_DIR, 'api'), { recursive: true });
      fs.writeFileSync(path.join(PUBLIC_DIR, 'api', 'firebase-public-config.json'), publicFirebaseConfigJson, 'utf8');
    }
  }

  // Remove unapproved draft images, non-Apache sidecar files, scratch aistudio assets, and move hidden source maps out of dist/
  const imgPruneStats = pruneUnapprovedArticleImages(publishedArticles, outDir);
  for (const unusedSidecar of ['_headers', '_redirects']) {
    fs.rmSync(path.join(outDir, unusedSidecar), { force: true });
  }
  fs.rmSync(path.join(outDir, 'assets', 'aistudio'), { recursive: true, force: true });

  const privateSourceMapDir = path.join(ROOT_DIR, '.sourcemaps');
  if (outDir === DIST_DIR && !runAffected) {
    fs.rmSync(privateSourceMapDir, { recursive: true, force: true });
  }
  for (const relSubDir of ['', 'assets']) {
    const targetDir = relSubDir ? path.join(outDir, relSubDir) : outDir;
    if (!fs.existsSync(targetDir)) continue;
    for (const entry of fs.readdirSync(targetDir)) {
      if (!entry.endsWith('.map')) continue;
      const srcMapPath = path.join(targetDir, entry);
      if (outDir === DIST_DIR) {
        const destMapPath = path.join(privateSourceMapDir, relSubDir, entry);
        fs.mkdirSync(path.dirname(destMapPath), { recursive: true });
        fs.renameSync(srcMapPath, destMapPath);
      } else {
        fs.rmSync(srcMapPath, { force: true });
      }
    }
  }

  if (cachePath) {
    const nextCache: SeoBuildCacheManifest = {
      version: 1,
      templateSignature: currentTemplateSignature,
      articles: nextArticleMetaMap,
      categories: nextCategoryHashes,
      authors: nextAuthorHashes,
      products: nextProductHashes,
      toolsSignature: nextToolsSignature,
      homePagesCount: totalHomePages,
      updatedAt: new Date().toISOString()
    };
    fs.writeFileSync(cachePath, JSON.stringify(nextCache, null, 2), 'utf8');
  }

  return {
    outDir,
    publishedArticles,
    indexablePublishedArticles,
    publishedProducts,
    imgPruneStats,
    source,
    modeExecuted: runAffected ? 'affected' : 'full',
    fallbackReason,
    regeneratedArticleSlugs,
    removedArticleSlugs,
    skippedArticleSlugs,
    regeneratedRoutes
  };
}

function parseCliBuildArgs(argv: string[]): { mode: 'full' | 'affected'; affectedSlugs: string[] } {
  const mode: 'full' | 'affected' = argv.includes('--affected') ? 'affected' : 'full';
  const slugArg = argv.find(a => a.startsWith('--slugs='));
  const affectedSlugs = slugArg
    ? slugArg
        .slice('--slugs='.length)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : [];
  return { mode, affectedSlugs };
}

async function runStaticSeoBuild() {
  const cli = parseCliBuildArgs(process.argv.slice(2));
  const summary = await generateStaticSeoSite({
    outDir: DIST_DIR,
    syncPublicDir: true,
    mode: cli.mode,
    affectedSlugs: cli.affectedSlugs
  });
  console.log(`[STATIC-SEO] Source: ${summary.source}`);
  if (summary.modeExecuted === 'affected') {
    console.log(
      `[STATIC-SEO] Incremental (--affected): regenerated=${summary.regeneratedArticleSlugs.length} article(s), removed=${summary.removedArticleSlugs.length} article(s), skipped=${summary.skippedArticleSlugs.length} unchanged article(s), updated ${summary.regeneratedRoutes.length} route(s); image hygiene kept=${summary.imgPruneStats.kept} removed=${summary.imgPruneStats.removed}.`
    );
  } else {
    if (summary.fallbackReason) {
      console.log(`[STATIC-SEO] --affected fallback to full rebuild (${summary.fallbackReason}).`);
    }
    console.log(
      `[STATIC-SEO] Prerendered ${summary.publishedArticles.length} public approved articles into dist/ (0 local-only previews in .local-preview/), ${CATEGORY_HUBS.length} active category hubs, ${AUTHORS.length} authors, 8 static/404 pages; article image hygiene kept=${summary.imgPruneStats.kept} removed=${summary.imgPruneStats.removed}.`
    );
  }
}

const isMainModule =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  runStaticSeoBuild().catch(err => {
    console.error('[STATIC-SEO ERROR]', err);
    process.exit(1);
  });
}
