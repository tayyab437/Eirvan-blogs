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
