import { getReaderFirebaseDB } from './firebase-config';
import type { Article } from '../types/blog';
import type {
  ReaderBookmark,
  ReaderReadingHistoryEntry,
  ReaderReadingList
} from '../types/community';
import {
  MAX_READING_LISTS_PER_READER,
  READER_HISTORY_COOLDOWN_MS
} from '../data/communityDefaults';
import {
  normalizeReadingListArticleIds,
  sanitizeCommunityId,
  sanitizePlainText,
  shouldRecordReaderHistoryVisit
} from '../utils/communitySecurity';

function makeBookmarkDocId(uid: string, articleId: string): string {
  return `${uid}__${articleId}`;
}

function makeHistoryDocId(uid: string, articleId: string): string {
  return `${uid}__${articleId}`;
}

export async function fetchReaderBookmarks(uid: string): Promise<ReaderBookmark[]> {
  const safeUid = sanitizeCommunityId(uid);
  if (!safeUid) return [];
  const [db, { collection, getDocs, query, where, limit }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const snap = await getDocs(
    query(collection(db, 'readerBookmarks'), where('uid', '==', safeUid), limit(200))
  );
  const items = snap.docs.map(d => d.data() as ReaderBookmark);
  items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return items;
}

export async function saveReaderBookmark(
  uid: string,
  article: Article
): Promise<ReaderBookmark> {
  const safeUid = sanitizeCommunityId(uid);
  const safeArticleId = sanitizeCommunityId(article.id);
  if (!safeUid || !safeArticleId) {
    throw new Error('Invalid reader or article identifier.');
  }
  const [db, { doc, setDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const id = makeBookmarkDocId(safeUid, safeArticleId);
  const nowIso = new Date().toISOString();
  const payload: ReaderBookmark = {
    id,
    uid: safeUid,
    articleId: safeArticleId,
    articleSlug: sanitizePlainText(article.slug, 180),
    articleTitle: sanitizePlainText(article.title, 240),
    category: sanitizePlainText(article.category, 80),
    ...(article.summary ? { summary: sanitizePlainText(article.summary, 400) } : {}),
    ...(article.featuredImage ? { featuredImage: sanitizePlainText(article.featuredImage, 500) } : {}),
    createdAt: nowIso,
    updatedAt: nowIso
  };
  await setDoc(doc(db, 'readerBookmarks', id), payload);
  return payload;
}

export async function removeReaderBookmark(
  uid: string,
  articleId: string
): Promise<void> {
  const safeUid = sanitizeCommunityId(uid);
  const safeArticleId = sanitizeCommunityId(articleId);
  if (!safeUid || !safeArticleId) return;
  const [db, { doc, deleteDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  await deleteDoc(doc(db, 'readerBookmarks', makeBookmarkDocId(safeUid, safeArticleId)));
}

export async function fetchReaderLists(uid: string): Promise<ReaderReadingList[]> {
  const safeUid = sanitizeCommunityId(uid);
  if (!safeUid) return [];
  const [db, { collection, getDocs, query, where, limit }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const snap = await getDocs(
    query(collection(db, 'readerLists'), where('uid', '==', safeUid), limit(MAX_READING_LISTS_PER_READER))
  );
  const lists = snap.docs.map(d => {
    const data = d.data() || {};
    return {
      id: d.id,
      uid: safeUid,
      title: sanitizePlainText(data.title, 100) || 'Reading List',
      ...(typeof data.description === 'string' && data.description.trim()
        ? { description: sanitizePlainText(data.description, 300) }
        : {}),
      articleIds: normalizeReadingListArticleIds(data.articleIds),
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString()
    };
  });
  lists.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  return lists;
}

export async function createReaderList(
  uid: string,
  input: { title: string; description?: string; articleIds?: string[] }
): Promise<ReaderReadingList> {
  const safeUid = sanitizeCommunityId(uid);
  if (!safeUid) throw new Error('Sign in required.');
  const title = sanitizePlainText(input.title, 100);
  if (title.length < 2) {
    throw new Error('Reading list title must be at least 2 characters.');
  }
  const [db, { doc, setDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const id = `list_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();
  const payload: ReaderReadingList = {
    id,
    uid: safeUid,
    title,
    ...(input.description && sanitizePlainText(input.description, 300)
      ? { description: sanitizePlainText(input.description, 300) }
      : {}),
    articleIds: normalizeReadingListArticleIds(input.articleIds || []),
    createdAt: nowIso,
    updatedAt: nowIso
  };
  await setDoc(doc(db, 'readerLists', id), payload);
  return payload;
}

export async function updateReaderListArticles(
  uid: string,
  listId: string,
  nextArticleIds: string[]
): Promise<ReaderReadingList | null> {
  const safeUid = sanitizeCommunityId(uid);
  const safeListId = sanitizeCommunityId(listId);
  if (!safeUid || !safeListId) return null;
  const [db, { doc, getDoc, updateDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const ref = doc(db, 'readerLists', safeListId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return null;
  const data = snap.data() || {};
  if (data.uid !== safeUid) throw new Error('Not authorized to edit this reading list.');
  const cleanIds = normalizeReadingListArticleIds(nextArticleIds);
  const nowIso = new Date().toISOString();
  await updateDoc(ref, {
    articleIds: cleanIds,
    updatedAt: nowIso
  });
  return {
    id: safeListId,
    uid: safeUid,
    title: sanitizePlainText(data.title, 100),
    ...(data.description ? { description: sanitizePlainText(data.description, 300) } : {}),
    articleIds: cleanIds,
    createdAt: String(data.createdAt || nowIso),
    updatedAt: nowIso
  };
}

export async function deleteReaderList(listId: string): Promise<void> {
  const safeListId = sanitizeCommunityId(listId);
  if (!safeListId) return;
  const [db, { doc, deleteDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  await deleteDoc(doc(db, 'readerLists', safeListId));
}

export async function fetchReaderReadingHistory(
  uid: string
): Promise<ReaderReadingHistoryEntry[]> {
  const safeUid = sanitizeCommunityId(uid);
  if (!safeUid) return [];
  const [db, { collection, getDocs, query, where, limit }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  const snap = await getDocs(
    query(collection(db, 'readerReadingHistory'), where('uid', '==', safeUid), limit(100))
  );
  const entries = snap.docs.map(d => d.data() as ReaderReadingHistoryEntry);
  entries.sort((a, b) => Date.parse(b.lastViewedAt) - Date.parse(a.lastViewedAt));
  return entries;
}

/**
 * Records a reader's article visit in /readerReadingHistory strictly independently from
 * articles.views, with a 5-minute cooldown between increments on the same article.
 */
export async function recordReaderHistoryVisit(
  uid: string,
  article: Article
): Promise<void> {
  const safeUid = sanitizeCommunityId(uid);
  const safeArticleId = sanitizeCommunityId(article.id);
  if (!safeUid || !safeArticleId) return;

  const [db, { doc, getDoc, setDoc, updateDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);

  const id = makeHistoryDocId(safeUid, safeArticleId);
  const ref = doc(db, 'readerReadingHistory', id);
  const snap = await getDoc(ref);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (!snap.exists()) {
    const payload: ReaderReadingHistoryEntry = {
      id,
      uid: safeUid,
      articleId: safeArticleId,
      articleSlug: sanitizePlainText(article.slug, 180),
      articleTitle: sanitizePlainText(article.title, 240),
      category: sanitizePlainText(article.category, 80),
      viewCount: 1,
      lastViewedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    await setDoc(ref, payload);
    return;
  }

  const prev = snap.data() as ReaderReadingHistoryEntry;
  if (!shouldRecordReaderHistoryVisit(prev?.lastViewedAt, nowMs, READER_HISTORY_COOLDOWN_MS)) {
    return;
  }

  await updateDoc(ref, {
    articleSlug: sanitizePlainText(article.slug, 180),
    articleTitle: sanitizePlainText(article.title, 240),
    category: sanitizePlainText(article.category, 80),
    viewCount: (Number(prev?.viewCount) || 0) + 1,
    lastViewedAt: nowIso,
    updatedAt: nowIso
  });
}

export async function removeReaderHistoryEntry(
  uid: string,
  articleId: string
): Promise<void> {
  const safeUid = sanitizeCommunityId(uid);
  const safeArticleId = sanitizeCommunityId(articleId);
  if (!safeUid || !safeArticleId) return;
  const [db, { doc, deleteDoc }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);
  await deleteDoc(doc(db, 'readerReadingHistory', makeHistoryDocId(safeUid, safeArticleId)));
}

export async function clearReaderHistory(uid: string): Promise<number> {
  const safeUid = sanitizeCommunityId(uid);
  if (!safeUid) return 0;
  const [db, { collection, getDocs, limit, query, where, writeBatch }] = await Promise.all([
    getReaderFirebaseDB(),
    import('firebase/firestore')
  ]);

  let deletedCount = 0;
  for (let pass = 0; pass < 10; pass++) {
    const snap = await getDocs(
      query(collection(db, 'readerReadingHistory'), where('uid', '==', safeUid), limit(200))
    );
    if (snap.empty) break;
    const batch = writeBatch(db);
    snap.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
    deletedCount += snap.size;
    if (snap.size < 200) break;
  }
  return deletedCount;
}

