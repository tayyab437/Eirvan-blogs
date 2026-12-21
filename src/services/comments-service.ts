import firebaseConfig from '../../firebase-applet-config.json';
import { getFirebaseDB, getReaderFirebaseDB } from './firebase-config';
import type {
  ArticleComment,
  CommentModerationStatus,
  CommentReport,
  CommentReportReason,
  CommunitySettings
} from '../types/community';
import { DEFAULT_COMMUNITY_SETTINGS } from '../data/communityDefaults';
import {
  normalizeCommunitySettings,
  normalizeReaderDisplayName,
  sanitizeCommunityId,
  sanitizePlainText,
  validateCommentSubmission
} from '../utils/communitySecurity';

function getRestBaseUrl(): string {
  const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${dbId}/documents`;
}

function decodeRestValue(val: any): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : []).map(decodeRestValue);
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      out[k] = decodeRestValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeRestDoc(doc: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(doc?.fields || {})) {
    out[k] = decodeRestValue(v);
  }
  if (doc?.name && !out.id) {
    out.id = String(doc.name).split('/').pop() || '';
  }
  return out;
}

function mapArticleComment(id: string, data: Record<string, any>): ArticleComment {
  return {
    id,
    articleId: sanitizeCommunityId(data.articleId),
    ...(typeof data.articleSlug === 'string' && data.articleSlug.trim()
      ? { articleSlug: sanitizePlainText(data.articleSlug, 180) }
      : {}),
    ...(typeof data.articleTitle === 'string' && data.articleTitle.trim()
      ? { articleTitle: sanitizePlainText(data.articleTitle, 240) }
      : {}),
    authorUid: sanitizeCommunityId(data.authorUid),
    authorDisplayName: normalizeReaderDisplayName(data.authorDisplayName),
    body: sanitizePlainText(data.body, 2000),
    ...(typeof data.parentCommentId === 'string' && sanitizeCommunityId(data.parentCommentId)
      ? { parentCommentId: sanitizeCommunityId(data.parentCommentId) }
      : {}),
    status:
      data.status === 'approved' || data.status === 'rejected'
        ? data.status
        : 'pending',
    ...(typeof data.moderationNote === 'string' && data.moderationNote.trim()
      ? { moderationNote: sanitizePlainText(data.moderationNote, 300) }
      : {}),
    ...(typeof data.moderatedByUid === 'string' && data.moderatedByUid.trim()
      ? { moderatedByUid: sanitizeCommunityId(data.moderatedByUid) }
      : {}),
    ...(typeof data.moderatedAt === 'string' && data.moderatedAt.trim()
      ? { moderatedAt: data.moderatedAt }
      : {}),
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString()
  };
}

const COMMUNITY_SETTINGS_CACHE_KEY = 'communitySettings/global';
const COMMUNITY_SETTINGS_POSITIVE_TTL_MS = 60_000;
const COMMUNITY_SETTINGS_MISSING_TTL_MS = 5 * 60_000;
const COMMUNITY_SETTINGS_DENIED_TTL_MS = 60_000;
let cachedCommunitySettings: { value: CommunitySettings; expiresAt: number } | null = null;
let deniedCommunitySettings: { expiresAt: number; authScope: 'anon' | 'auth' } | null = null;
let currentCommunityAuthScope: 'anon' | 'auth' = 'anon';
let inflightCommunitySettings: Promise<CommunitySettings> | null = null;

export function clearCommunitySettingsCache(opts?: { onlyDenied?: boolean }): void {
  deniedCommunitySettings = null;
  if (opts?.onlyDenied) return;
  cachedCommunitySettings = null;
  inflightCommunitySettings = null;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(`eirvan_fs_neg:${COMMUNITY_SETTINGS_CACHE_KEY}`);
    }
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

export function setCommunitySettingsAuthScope(isAuthenticated: boolean): void {
  const nextScope: 'anon' | 'auth' = isAuthenticated ? 'auth' : 'anon';
  if (nextScope === currentCommunityAuthScope) return;
  currentCommunityAuthScope = nextScope;
  clearCommunitySettingsCache({ onlyDenied: true });
}

function isCommunitySettingsNegativelyCached(): boolean {
  const now = Date.now();
  if (deniedCommunitySettings) {
    if (
      deniedCommunitySettings.authScope === currentCommunityAuthScope &&
      now < deniedCommunitySettings.expiresAt
    ) {
      return true;
    }
    deniedCommunitySettings = null;
  }
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    const raw = window.sessionStorage.getItem(`eirvan_fs_neg:${COMMUNITY_SETTINGS_CACHE_KEY}`);
    if (!raw) return false;
    if (!raw.startsWith('{')) {
      // Purge legacy numeric entries that didn't distinguish 403 vs 404
      window.sessionStorage.removeItem(`eirvan_fs_neg:${COMMUNITY_SETTINGS_CACHE_KEY}`);
      return false;
    }
    const parsed = JSON.parse(raw) as { status?: number; expiresAt?: number };
    if (parsed.status !== 404 || typeof parsed.expiresAt !== 'number' || now >= parsed.expiresAt) {
      window.sessionStorage.removeItem(`eirvan_fs_neg:${COMMUNITY_SETTINGS_CACHE_KEY}`);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function markCommunitySettingsNegativeCache(status: number): void {
  if (status === 403) {
    deniedCommunitySettings = {
      expiresAt: Date.now() + COMMUNITY_SETTINGS_DENIED_TTL_MS,
      authScope: currentCommunityAuthScope
    };
    return;
  }
  if (status !== 404) return;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(
        `eirvan_fs_neg:${COMMUNITY_SETTINGS_CACHE_KEY}`,
        JSON.stringify({ status: 404, expiresAt: Date.now() + COMMUNITY_SETTINGS_MISSING_TTL_MS })
      );
    }
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

/**
 * Fetches global community settings via Firestore REST so public articles do not open WebChannel streams.
 * Uses 60s positive cache, 5-minute 404 negative cache, auth-scoped 60s memory-only 403 cache,
 * and never caches 500 or network errors.
 */
export async function fetchCommunitySettings(): Promise<CommunitySettings> {
  if (cachedCommunitySettings && Date.now() < cachedCommunitySettings.expiresAt) {
    return cachedCommunitySettings.value;
  }
  if (isCommunitySettingsNegativelyCached()) {
    return { ...DEFAULT_COMMUNITY_SETTINGS };
  }
  if (inflightCommunitySettings) {
    return inflightCommunitySettings;
  }

  let activePromise: Promise<CommunitySettings> | null = null;
  activePromise = (async () => {
    try {
      const res = await fetch(
        `${getRestBaseUrl()}/communitySettings/global?key=${encodeURIComponent(
          firebaseConfig.apiKey
        )}`
      );
      if (!res.ok) {
        if (res.status === 403 || res.status === 404) {
          markCommunitySettingsNegativeCache(res.status);
        }
        // Never cache 500 or transient error responses so subsequent calls can retry immediately
        return { ...DEFAULT_COMMUNITY_SETTINGS };
      }
      const docJson = await res.json();
      const normalized = docJson?.fields
        ? normalizeCommunitySettings(decodeRestDoc(docJson))
        : { ...DEFAULT_COMMUNITY_SETTINGS };
      cachedCommunitySettings = {
        value: normalized,
        expiresAt: Date.now() + COMMUNITY_SETTINGS_POSITIVE_TTL_MS
      };
      return normalized;
    } catch {
      return { ...DEFAULT_COMMUNITY_SETTINGS };
    } finally {
      if (inflightCommunitySettings === activePromise) {
        inflightCommunitySettings = null;
      }
    }
  })();

  inflightCommunitySettings = activePromise;
  return activePromise;
}

/**
 * Fetches ONLY approved comments for an article via Firestore REST (zero WebChannel overhead).
 */
export async function fetchApprovedCommentsForArticle(
  articleId: string
): Promise<ArticleComment[]> {
  const safeArticleId = sanitizeCommunityId(articleId);
  if (!safeArticleId) return [];
  try {
    const res = await fetch(
      `${getRestBaseUrl()}:runQuery?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'articleComments' }],
            where: {
              compositeFilter: {
                op: 'AND',
                filters: [
                  {
                    fieldFilter: {
                      field: { fieldPath: 'articleId' },
                      op: 'EQUAL',
                      value: { stringValue: safeArticleId }
                    }
                  },
                  {
                    fieldFilter: {
                      field: { fieldPath: 'status' },
                      op: 'EQUAL',
                      value: { stringValue: 'approved' }
                    }
                  }
                ]
              }
            },
            limit: 150
          }
        })
      }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ document?: Record<string, any> }>;
    if (!Array.isArray(rows)) return [];
    const list: ArticleComment[] = [];
    for (const row of rows) {
      if (!row?.document) continue;
      const raw = decodeRestDoc(row.document);
      if (raw.id && raw.status === 'approved') {
        list.push(mapArticleComment(raw.id, raw));
      }
    }
    list.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    return list;
  } catch {
    return [];
  }
}

export async function fetchMyCommentsForArticle(
  uid: string,
  articleId: string
): Promise<ArticleComment[]> {
  const safeUid = sanitizeCommunityId(uid);
  const safeArticleId = sanitizeCommunityId(articleId);
  if (!safeUid || !safeArticleId) return [];
  try {
    const [db, { collection, getDocs, query, where, limit }] = await Promise.all([
      getReaderFirebaseDB(),
      import('firebase/firestore')
    ]);
    const snap = await getDocs(
      query(
        collection(db, 'articleComments'),
        where('authorUid', '==', safeUid),
        where('articleId', '==', safeArticleId),
        limit(50)
      )
    );
    const items = snap.docs.map(d => mapArticleComment(d.id, d.data() || {}));
    items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return items;
  } catch {
    return [];
  }
}

export async function submitArticleComment(params: {
  articleId: string;
  articleSlug?: string;
  articleTitle?: string;
  authorUid: string;
  authorDisplayName: string;
  body: string;
  parentCommentId?: string;
  parentComment?: ArticleComment | null;
  settings?: CommunitySettings;
}): Promise<ArticleComment> {
  const check = validateCommentSubmission(params);
  if (!check.valid) {
    throw new Error(check.reason || 'Unable to submit comment.');
  }

  const [db, { doc, setDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);

  const id = `cmt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();
  const payload: ArticleComment = {
    id,
    articleId: sanitizeCommunityId(params.articleId),
    ...(params.articleSlug ? { articleSlug: sanitizePlainText(params.articleSlug, 180) } : {}),
    ...(params.articleTitle ? { articleTitle: sanitizePlainText(params.articleTitle, 240) } : {}),
    authorUid: sanitizeCommunityId(params.authorUid),
    authorDisplayName: check.cleanDisplayName,
    body: check.cleanBody,
    ...(check.cleanParentId ? { parentCommentId: check.cleanParentId } : {}),
    status: 'pending',
    createdAt: nowIso,
    updatedAt: nowIso
  };

  await setDoc(doc(db, 'articleComments', id), payload);
  return payload;
}

export async function deleteOwnComment(commentId: string): Promise<void> {
  const safeId = sanitizeCommunityId(commentId);
  if (!safeId) return;
  const [db, { doc, deleteDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  await deleteDoc(doc(db, 'articleComments', safeId));
}

export async function submitCommentReport(params: {
  commentId: string;
  articleId: string;
  reporterUid: string;
  reason: CommentReportReason;
  details?: string;
}): Promise<CommentReport> {
  const commentId = sanitizeCommunityId(params.commentId);
  const articleId = sanitizeCommunityId(params.articleId);
  const reporterUid = sanitizeCommunityId(params.reporterUid);
  if (!commentId || !articleId || !reporterUid) {
    throw new Error('Valid comment and signed-in reader required.');
  }

  const [db, { doc, setDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const id = `rpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();
  const cleanDetails = sanitizePlainText(params.details || '', 400);
  const payload: CommentReport = {
    id,
    commentId,
    articleId,
    reporterUid,
    reason: params.reason,
    ...(cleanDetails ? { details: cleanDetails } : {}),
    status: 'open',
    createdAt: nowIso,
    updatedAt: nowIso
  };
  await setDoc(doc(db, 'commentReports', id), payload);
  return payload;
}

// ==========================================
// Admin Moderation Operations
// ==========================================

export async function fetchAllCommentsAdmin(): Promise<ArticleComment[]> {
  const [db, { collection, getDocs, orderBy, query, limit }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  const snap = await getDocs(
    query(collection(db, 'articleComments'), orderBy('createdAt', 'desc'), limit(250))
  );
  return snap.docs.map(d => mapArticleComment(d.id, d.data() || {}));
}

export async function moderateCommentAdmin(params: {
  commentId: string;
  status: CommentModerationStatus;
  moderationNote?: string;
  moderatorUid: string;
}): Promise<void> {
  const safeId = sanitizeCommunityId(params.commentId);
  if (!safeId) throw new Error('Invalid comment ID.');
  const [db, { doc, updateDoc }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, 'articleComments', safeId), {
    status: params.status,
    moderationNote: sanitizePlainText(params.moderationNote || '', 300),
    moderatedByUid: sanitizeCommunityId(params.moderatorUid),
    moderatedAt: nowIso,
    updatedAt: nowIso
  });
}

export async function deleteCommentAdmin(commentId: string): Promise<void> {
  const safeId = sanitizeCommunityId(commentId);
  if (!safeId) return;
  const [db, { doc, deleteDoc }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  await deleteDoc(doc(db, 'articleComments', safeId));
}

export async function fetchCommentReportsAdmin(): Promise<CommentReport[]> {
  const [db, { collection, getDocs, orderBy, query, limit }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  const snap = await getDocs(
    query(collection(db, 'commentReports'), orderBy('createdAt', 'desc'), limit(250))
  );
  return snap.docs.map(d => {
    const data = d.data() || {};
    return {
      id: d.id,
      commentId: sanitizeCommunityId(data.commentId),
      articleId: sanitizeCommunityId(data.articleId),
      reporterUid: sanitizeCommunityId(data.reporterUid),
      reason: data.reason || 'other',
      ...(data.details ? { details: sanitizePlainText(data.details, 400) } : {}),
      status: data.status || 'open',
      ...(data.resolvedByUid ? { resolvedByUid: sanitizeCommunityId(data.resolvedByUid) } : {}),
      ...(data.resolvedAt ? { resolvedAt: String(data.resolvedAt) } : {}),
      createdAt: String(data.createdAt || ''),
      updatedAt: String(data.updatedAt || '')
    };
  });
}

export async function resolveCommentReportAdmin(params: {
  reportId: string;
  status: 'resolved' | 'dismissed';
  adminUid: string;
}): Promise<void> {
  const safeId = sanitizeCommunityId(params.reportId);
  if (!safeId) return;
  const [db, { doc, updateDoc }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  const nowIso = new Date().toISOString();
  await updateDoc(doc(db, 'commentReports', safeId), {
    status: params.status,
    resolvedByUid: sanitizeCommunityId(params.adminUid),
    resolvedAt: nowIso,
    updatedAt: nowIso
  });
}

export async function saveCommunitySettingsAdmin(
  settings: CommunitySettings
): Promise<CommunitySettings> {
  const normalized = normalizeCommunitySettings({
    ...settings,
    updatedAt: new Date().toISOString()
  });
  const [db, { doc, setDoc }] = await Promise.all([
    getFirebaseDB(),
    import('firebase/firestore')
  ]);
  await setDoc(doc(db, 'communitySettings', 'global'), normalized);
  clearCommunitySettingsCache();
  return normalized;
}
