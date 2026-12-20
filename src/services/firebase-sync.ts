import { getFirebaseDB, getReaderFirebaseDB } from './firebase-config';
import {
  Article,
  PublicAdSlot,
  AdMetrics,
  VisitorAnalytics,
  MediaAsset,
  CategoryHubConfig,
  AdminEmailRecord,
  EditorialReviewerRecord
} from '../types/blog';
import { AuthorProfile } from '../types/author';
import type { DigitalProduct, DigitalProductOrder } from '../types/products';
import { PUBLIC_SEED_ARTICLES, DEFAULT_AD_SLOTS } from '../data/publicCatalog';
import { DEFAULT_CATEGORY_HUBS, sanitizeCategoryHub, setActiveCategoryHubs } from '../data/categories';
import { DEFAULT_AUTHORS, sanitizeAuthorProfile, setActiveAuthors } from '../data/authors';
import { normalizeDigitalProductRecord } from '../data/products';
import { StorageService, toPublicAdSlot, normalizeArticleRecord } from './storage';
import {
  setDynamicAuthorizedReviewerEmails,
  setDynamicAuthorizedReviewersMeta
} from '../utils/editorialApproval';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function handleFirestoreError(error: unknown, operationType: string, path: string | null) {
  const errMsg = error instanceof Error ? error.message : String(error);
  if (
    errMsg.includes('offline') ||
    errMsg.includes('ERR_TIMED_OUT') ||
    errMsg.includes('unavailable') ||
    errMsg.includes('deadline-exceeded') ||
    errMsg.includes('permission-denied') ||
    errMsg.includes('Failed to fetch')
  ) {
    return;
  }
  console.warn('Firestore Operation Notice: ', JSON.stringify({ error: errMsg, operationType, path }));
}

/**
 * Validates connection to Firestore using getDocFromServer per Firebase skill specification
 */
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    const [db, { doc, getDocFromServer }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      return false;
    }
    return true;
  }
}

export const FirebaseSyncService = {
  /**
   * One-time non-streaming fetch for public reader sessions.
   * Completely avoids opening persistent WebChannel Listen streams that cause ERR_TIMED_OUT.
   */
  async fetchArticlesOnce(): Promise<Article[] | null> {
    try {
      const [db, { collection, getDocs, query, where }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snapshot = await getDocs(
        query(collection(db, 'articles'), where('status', '==', 'published'))
      );
      if (snapshot.empty) {
        return PUBLIC_SEED_ARTICLES;
      }
      const list: Article[] = [];
      snapshot.forEach(docSnap => {
        const data = docSnap.data() as Article;
        if (data && (data.id || docSnap.id)) {
          list.push(normalizeArticleRecord({ ...data, id: data.id || docSnap.id }));
        }
      });
      if (list.length === 0) return PUBLIC_SEED_ARTICLES;

      list.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
      return list;
    } catch (e) {
      handleFirestoreError(e, 'LIST', 'articles');
      return null;
    }
  },

  /**
   * Authoritative single-document server read used to reconcile view counts
   * after an overlapping cold-load visit increment commits.
   */
  async fetchArticleByIdOnce(articleId: string): Promise<Article | null> {
    if (!articleId) return null;
    try {
      const [db, { doc, getDocFromServer }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snap = await getDocFromServer(doc(db, 'articles', articleId));
      if (!snap.exists()) return null;
      const data = snap.data() as Article;
      if (!data || data.status !== 'published') return null;
      return normalizeArticleRecord({ ...data, id: data.id || snap.id });
    } catch (e) {
      handleFirestoreError(e, 'GET', `articles/${articleId}`);
      return null;
    }
  },

  /**
   * Real-time subscription for authenticated Admin Studio sessions only
   */
  async subscribeArticles(onUpdate: (articles: Article[]) => void): Promise<() => void> {
    const [db, { collection, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const articlesCol = collection(db, 'articles');
    return onSnapshot(
      articlesCol,
      (snapshot) => {
        if (snapshot.empty) {
          onUpdate(PUBLIC_SEED_ARTICLES);
        } else {
          const list: Article[] = [];
          snapshot.forEach(docSnap => {
            const data = docSnap.data() as Article;
            if (data && (data.id || docSnap.id)) {
              list.push(normalizeArticleRecord({ ...data, id: data.id || docSnap.id }));
            }
          });
          list.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
          onUpdate(list);
        }
      },
      (error) => {
        handleFirestoreError(error, 'LIST', 'articles');
        onUpdate(PUBLIC_SEED_ARTICLES);
      }
    );
  },

  async fetchAdSlotsOnce(): Promise<PublicAdSlot[] | null> {
    try {
      const [db, { doc, getDoc }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const results = await Promise.allSettled(
        DEFAULT_AD_SLOTS.map(def => getDoc(doc(db, 'adSlots', def.id)))
      );

      const allRejected = results.every(r => r.status === 'rejected');
      if (allRejected) {
        const firstErr = (results[0] as PromiseRejectedResult | undefined)?.reason;
        handleFirestoreError(firstErr, 'GET', 'adSlots');
        return null;
      }

      const list: PublicAdSlot[] = DEFAULT_AD_SLOTS.map((def, idx) => {
        const res = results[idx];
        if (res.status === 'fulfilled' && res.value.exists()) {
          const data = res.value.data();
          if (data && (data.id || res.value.id)) {
            return toPublicAdSlot({ ...data, id: data.id || res.value.id });
          }
        }
        return toPublicAdSlot(def);
      });

      return list;
    } catch (e) {
      handleFirestoreError(e, 'GET', 'adSlots');
      return null;
    }
  },

  async subscribeAdSlots(onUpdate: (slots: PublicAdSlot[]) => void): Promise<() => void> {
    const [db, { collection, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const adSlotsCol = collection(db, 'adSlots');
    return onSnapshot(
      adSlotsCol,
      (snapshot) => {
        if (snapshot.empty) {
          onUpdate(DEFAULT_AD_SLOTS.map(toPublicAdSlot));
        } else {
          const list: PublicAdSlot[] = [];
          snapshot.forEach(docSnap => {
            const data = docSnap.data();
            if (data && (data.id || docSnap.id)) {
              list.push(toPublicAdSlot({ ...data, id: data.id || docSnap.id }));
            }
          });
          const idMap = new Map<string, PublicAdSlot>();
          DEFAULT_AD_SLOTS.forEach(s => idMap.set(s.id, toPublicAdSlot(s)));
          list.forEach(s => idMap.set(s.id, s));
          onUpdate(Array.from(idMap.values()));
        }
      },
      (error) => {
        handleFirestoreError(error, 'LIST', 'adSlots');
        onUpdate(DEFAULT_AD_SLOTS.map(toPublicAdSlot));
      }
    );
  },

  /**
   * Admin-only fetch of private performance metrics from /adMetrics.
   * Distinguishes genuine empty/zero results from missing fields and permission-denied / unavailable errors.
   */
  async fetchAdMetricsOnce(): Promise<{
    status: 'ready' | 'permission-denied' | 'unavailable';
    metrics: Record<string, AdMetrics>;
    errorMessage?: string;
  }> {
    try {
      const [db, { collection, getDocs }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snapshot = await getDocs(collection(db, 'adMetrics'));
      const metricsMap: Record<string, AdMetrics> = {};
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        const id = data?.id || docSnap.id;
        const hasImpressions = typeof data?.impressions === 'number';
        const hasClicks = typeof data?.clicks === 'number';
        const hasRevenue = typeof data?.revenue === 'number';
        metricsMap[id] = {
          id,
          impressions: hasImpressions ? data.impressions : null,
          clicks: hasClicks ? data.clicks : null,
          impressionsStatus: hasImpressions ? 'actual' : 'missing',
          clicksStatus: hasClicks ? 'actual' : 'missing',
          revenue: hasRevenue ? data.revenue : null,
          revenueStatus: hasRevenue ? 'actual' : 'missing',
          ...(!hasRevenue && typeof data?.estimatedRevenue === 'number'
            ? {
                estimatedRevenue: data.estimatedRevenue,
                revenueEstimateStatus: 'estimated' as const,
                ...(typeof data?.revenueEstimateFormula === 'string'
                  ? { revenueEstimateFormula: data.revenueEstimateFormula }
                  : {})
              }
            : {}),
          ...(typeof data?.ctr === 'number' ? { ctr: data.ctr } : {}),
          ...(data?.campaignPerformance !== undefined ? { campaignPerformance: data.campaignPerformance } : {}),
          ...(data?.internalTracking !== undefined ? { internalTracking: data.internalTracking } : {}),
          ...(data?.lastUpdated ? { lastUpdated: String(data.lastUpdated) } : {})
        };
      });
      return { status: 'ready', metrics: metricsMap };
    } catch (e) {
      const errCode = (e as { code?: string })?.code || '';
      const errMsg = e instanceof Error ? e.message : String(e);
      handleFirestoreError(e, 'LIST', 'adMetrics');
      const isPermDenied = errCode === 'permission-denied' || errMsg.includes('permission-denied') || errMsg.includes('Missing or insufficient permissions');
      return {
        status: isPermDenied ? 'permission-denied' : 'unavailable',
        metrics: {},
        errorMessage: errMsg
      };
    }
  },

  /**
   * Real-time subscription to private /adMetrics collection for authenticated Admin Studio sessions only.
   * Reports explicit load status so permission-denied during rollout is never displayed as real 0 metrics.
   */
  async subscribeAdMetrics(
    onUpdate: (metrics: Record<string, AdMetrics>) => void,
    onStatusChange?: (status: 'ready' | 'permission-denied' | 'unavailable', errorMessage?: string) => void
  ): Promise<() => void> {
    const [db, { collection, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const adMetricsCol = collection(db, 'adMetrics');
    return onSnapshot(
      adMetricsCol,
      (snapshot) => {
        const metricsMap: Record<string, AdMetrics> = {};
        snapshot.forEach(docSnap => {
          const data = docSnap.data();
          const id = data?.id || docSnap.id;
          const hasImpressions = typeof data?.impressions === 'number';
          const hasClicks = typeof data?.clicks === 'number';
          const hasRevenue = typeof data?.revenue === 'number';
          metricsMap[id] = {
            id,
            impressions: hasImpressions ? data.impressions : null,
            clicks: hasClicks ? data.clicks : null,
            impressionsStatus: hasImpressions ? 'actual' : 'missing',
            clicksStatus: hasClicks ? 'actual' : 'missing',
            revenue: hasRevenue ? data.revenue : null,
            revenueStatus: hasRevenue ? 'actual' : 'missing',
            ...(!hasRevenue && typeof data?.estimatedRevenue === 'number'
              ? {
                  estimatedRevenue: data.estimatedRevenue,
                  revenueEstimateStatus: 'estimated' as const,
                  ...(typeof data?.revenueEstimateFormula === 'string'
                    ? { revenueEstimateFormula: data.revenueEstimateFormula }
                    : {})
                }
              : {}),
            ...(typeof data?.ctr === 'number' ? { ctr: data.ctr } : {}),
            ...(data?.campaignPerformance !== undefined ? { campaignPerformance: data.campaignPerformance } : {}),
            ...(data?.internalTracking !== undefined ? { internalTracking: data.internalTracking } : {}),
            ...(data?.lastUpdated ? { lastUpdated: String(data.lastUpdated) } : {})
          };
        });
        onUpdate(metricsMap);
        onStatusChange?.('ready');
      },
      (error) => {
        const errCode = (error as { code?: string })?.code || '';
        const errMsg = error instanceof Error ? error.message : String(error);
        handleFirestoreError(error, 'LIST', 'adMetrics');
        const isPermDenied = errCode === 'permission-denied' || errMsg.includes('permission-denied') || errMsg.includes('Missing or insufficient permissions');
        onStatusChange?.(isPermDenied ? 'permission-denied' : 'unavailable', errMsg);
      }
    );
  },

  async subscribeAnalytics(onUpdate: (analytics: VisitorAnalytics) => void): Promise<() => void> {
    const [db, { doc, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const docRef = doc(db, 'analytics', 'live_telemetry');
    return onSnapshot(
      docRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const liveData = snapshot.data();
          const currentLocal = StorageService.getAnalytics();
          onUpdate({
            ...currentLocal,
            totalPageviews:
              typeof liveData.totalPageviews === 'number'
                ? liveData.totalPageviews
                : currentLocal.totalPageviews,
            // Add other live fields if recorded in Firestore
          });
        }
      },
      (error) => {
        handleFirestoreError(error, 'GET', 'analytics/live_telemetry');
      }
    );
  },

  async subscribeMedia(onUpdate: (items: MediaAsset[]) => void): Promise<() => void> {
    const [db, { collection, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const mediaCol = collection(db, 'media');
    return onSnapshot(
      mediaCol,
      (snapshot) => {
        const list: MediaAsset[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as Partial<MediaAsset>;
          if (data && typeof data.url === 'string' && data.url.length > 0) {
            list.push({
              id: data.id || docSnap.id,
              name: String(data.name || docSnap.id),
              url: data.url,
              mediaType: data.mediaType === 'video' ? 'video' : 'image',
              mimeType: String(data.mimeType || (data.mediaType === 'video' ? 'video/mp4' : 'image/webp')),
              sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : 0,
              ...(typeof data.alt === 'string' ? { alt: data.alt } : {}),
              ...(typeof data.width === 'number' ? { width: data.width } : {}),
              ...(typeof data.height === 'number' ? { height: data.height } : {}),
              createdAt: String(data.createdAt || new Date().toISOString()),
              uploadedByUid: String(data.uploadedByUid || ''),
              uploadedByEmail: String(data.uploadedByEmail || '')
            });
          }
        });
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        onUpdate(list);
      },
      (error) => {
        handleFirestoreError(error, 'LIST', 'media');
      }
    );
  },

  async fetchCategoriesOnce(): Promise<CategoryHubConfig[] | null> {
    try {
      const [db, { collection, getDocs }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snapshot = await getDocs(collection(db, 'categories'));
      if (snapshot.empty) {
        return null;
      }
      const list: CategoryHubConfig[] = [];
      let idx = 0;
      snapshot.forEach(docSnap => {
        const data = docSnap.data() as Partial<CategoryHubConfig>;
        const clean = sanitizeCategoryHub({ ...data, id: data?.id || docSnap.id }, idx);
        if (clean) list.push(clean);
        idx += 1;
      });
      if (list.length === 0) return null;
      return setActiveCategoryHubs(list);
    } catch (e) {
      handleFirestoreError(e, 'LIST', 'categories');
      return null;
    }
  },

  async subscribeCategories(
    onUpdate: (categories: CategoryHubConfig[], meta: { fromFirestore: boolean }) => void
  ): Promise<() => void> {
    const [db, { collection, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const catCol = collection(db, 'categories');
    return onSnapshot(
      catCol,
      (snapshot) => {
        if (snapshot.empty) {
          onUpdate(setActiveCategoryHubs(DEFAULT_CATEGORY_HUBS), { fromFirestore: false });
          return;
        }
        const list: CategoryHubConfig[] = [];
        let idx = 0;
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as Partial<CategoryHubConfig>;
          const clean = sanitizeCategoryHub({ ...data, id: data?.id || docSnap.id }, idx);
          if (clean) list.push(clean);
          idx += 1;
        });
        onUpdate(setActiveCategoryHubs(list), { fromFirestore: list.length > 0 });
      },
      (error) => {
        handleFirestoreError(error, 'LIST', 'categories');
      }
    );
  },

  async fetchAuthorsOnce(): Promise<AuthorProfile[] | null> {
    try {
      const [db, { collection, getDocs }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snapshot = await getDocs(collection(db, 'authors'));
      if (snapshot.empty) {
        return null;
      }
      const list: AuthorProfile[] = [];
      let idx = 0;
      snapshot.forEach(docSnap => {
        const data = docSnap.data() as Partial<AuthorProfile>;
        const clean = sanitizeAuthorProfile({ ...data, id: data?.id || docSnap.id }, idx);
        if (clean) list.push(clean);
        idx += 1;
      });
      if (list.length === 0) return null;
      return setActiveAuthors(list);
    } catch (e) {
      handleFirestoreError(e, 'LIST', 'authors');
      return null;
    }
  },

  async subscribeAuthors(
    onUpdate: (authors: AuthorProfile[], meta: { fromFirestore: boolean }) => void
  ): Promise<() => void> {
    const [db, { collection, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const authorsCol = collection(db, 'authors');
    return onSnapshot(
      authorsCol,
      (snapshot) => {
        if (snapshot.empty) {
          onUpdate(setActiveAuthors(DEFAULT_AUTHORS), { fromFirestore: false });
          return;
        }
        const list: AuthorProfile[] = [];
        let idx = 0;
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as Partial<AuthorProfile>;
          const clean = sanitizeAuthorProfile({ ...data, id: data?.id || docSnap.id }, idx);
          if (clean) list.push(clean);
          idx += 1;
        });
        onUpdate(setActiveAuthors(list), { fromFirestore: list.length > 0 });
      },
      (error) => {
        handleFirestoreError(error, 'LIST', 'authors');
      }
    );
  },

  async subscribeAdminEmails(
    onUpdate: (admins: AdminEmailRecord[]) => void,
    onStatusChange?: (status: 'ready' | 'permission-denied' | 'unavailable', errorMessage?: string) => void
  ): Promise<() => void> {
    const [db, { collection, query, limit, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const adminEmailsQuery = query(collection(db, 'adminEmails'), limit(100));
    return onSnapshot(
      adminEmailsQuery,
      (snapshot) => {
        const list: AdminEmailRecord[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as Partial<AdminEmailRecord>;
          const normalized = typeof data?.email === 'string'
            ? data.email.trim().toLowerCase()
            : docSnap.id.trim().toLowerCase();
          if (!normalized) return;
          const role =
            data?.role === 'editor'
              ? 'editor'
              : data?.role === 'admin_editor'
                ? 'admin_editor'
                : 'admin';
          const status =
            data?.status === 'revoked' || data?.status === 'invited' || data?.status === 'active'
              ? data.status
              : data?.uid
                ? 'active'
                : 'active';
          const canPublish = role === 'editor' ? Boolean(data?.canPublish) : true;
          const canManageMedia =
            role === 'editor'
              ? Boolean(data?.canManageMedia || data?.canUploadMedia)
              : true;
          list.push({
            email: normalized,
            role,
            ...(typeof data?.uid === 'string' && data.uid.trim() ? { uid: data.uid.trim() } : {}),
            status,
            canPublish,
            canManageMedia,
            canUploadMedia: canManageMedia,
            ...(typeof data?.name === 'string' && data.name.trim() ? { name: data.name.trim() } : {}),
            ...(typeof data?.note === 'string' && data.note.trim() ? { note: data.note.trim() } : {}),
            addedByUid: String(data?.addedByUid || ''),
            addedByEmail: String(data?.addedByEmail || ''),
            ...(typeof data?.activatedAt === 'string' && data.activatedAt ? { activatedAt: data.activatedAt } : {}),
            ...(typeof data?.revokedAt === 'string' && data.revokedAt ? { revokedAt: data.revokedAt } : {}),
            ...(typeof data?.revokedByUid === 'string' && data.revokedByUid ? { revokedByUid: data.revokedByUid } : {}),
            createdAt: String(data?.createdAt || ''),
            updatedAt: String(data?.updatedAt || data?.createdAt || '')
          });
        });
        list.sort((a, b) => a.email.localeCompare(b.email));
        setDynamicAuthorizedReviewersMeta(
          list.map(item => ({
            email: item.email,
            uid: item.uid,
            role: item.role,
            canPublish: item.canPublish,
            status: item.status
          }))
        );
        setDynamicAuthorizedReviewerEmails(
          list
            .filter(item => item.status !== 'revoked' && item.canPublish !== false)
            .map(item => item.email)
        );
        onUpdate(list);
        onStatusChange?.('ready');
      },
      (error) => {
        const errCode = (error as { code?: string })?.code || '';
        const errMsg = error instanceof Error ? error.message : String(error);
        handleFirestoreError(error, OperationType.LIST, 'adminEmails');
        const isPermDenied =
          errCode === 'permission-denied' ||
          errMsg.includes('permission-denied') ||
          errMsg.includes('Missing or insufficient permissions');
        onStatusChange?.(isPermDenied ? 'permission-denied' : 'unavailable', errMsg);
      }
    );
  },

  async subscribeEditorialReviewers(
    onUpdate: (reviewers: EditorialReviewerRecord[]) => void
  ): Promise<() => void> {
    const [db, { collection, query, limit, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    return onSnapshot(
      query(collection(db, 'editorialReviewers'), limit(100)),
      (snapshot) => {
        const list: EditorialReviewerRecord[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as Partial<EditorialReviewerRecord>;
          const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
          const uid = typeof data?.uid === 'string' && data.uid.trim() ? data.uid.trim() : docSnap.id;
          if (!email || !uid) return;
          const role =
            data?.role === 'super_admin' || data?.role === 'admin_editor' || data?.role === 'editor'
              ? data.role
              : 'admin';
          const status =
            data?.status === 'revoked' || data?.status === 'invited' ? data.status : 'active';
          const canPublish = role !== 'editor' ? true : Boolean(data?.canPublish);
          const canManageMedia =
            role !== 'editor'
              ? true
              : Boolean(data?.canManageMedia);
          const canUploadMedia =
            canManageMedia || Boolean(data?.canUploadMedia);
          list.push({
            uid,
            email,
            name: typeof data?.name === 'string' && data.name.trim() ? data.name.trim() : email.split('@')[0],
            role,
            canPublish,
            canManageMedia,
            canUploadMedia,
            status,
            updatedAt: String(data?.updatedAt || '')
          });
        });
        setDynamicAuthorizedReviewersMeta(
          list.map(item => ({
            email: item.email,
            uid: item.uid,
            role: item.role,
            canPublish: item.canPublish,
            status: item.status
          }))
        );
        onUpdate(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'editorialReviewers');
      }
    );
  },

  async fetchDigitalProductsOnce(): Promise<DigitalProduct[] | null> {
    try {
      const [db, { collection, getDocs, query, where, limit }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snap = await getDocs(
        query(collection(db, 'digitalProducts'), where('status', '==', 'published'), limit(200))
      );
      const list: DigitalProduct[] = [];
      snap.forEach(docSnap => {
        const data = docSnap.data() as Partial<DigitalProduct>;
        if (data) {
          list.push(normalizeDigitalProductRecord({ ...data, id: data.id || docSnap.id }));
        }
      });
      list.sort((a, b) => {
        if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
        return Date.parse(b.publishedAt || b.updatedAt) - Date.parse(a.publishedAt || a.updatedAt);
      });
      return list;
    } catch (e) {
      handleFirestoreError(e, OperationType.LIST, 'digitalProducts');
      return null;
    }
  },

  async subscribeDigitalProducts(
    onUpdate: (products: DigitalProduct[]) => void,
    onError?: (msg: string) => void
  ): Promise<() => void> {
    const [db, { collection, query, limit, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    return onSnapshot(
      query(collection(db, 'digitalProducts'), limit(200)),
      (snapshot) => {
        const list: DigitalProduct[] = [];
        snapshot.forEach(docSnap => {
          const data = docSnap.data() as Partial<DigitalProduct>;
          if (data) {
            list.push(normalizeDigitalProductRecord({ ...data, id: data.id || docSnap.id }));
          }
        });
        list.sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));
        onUpdate(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'digitalProducts');
        onError?.(error instanceof Error ? error.message : String(error));
      }
    );
  },

  async subscribeCustomerOrders(
    customerUid: string,
    onUpdate: (orders: DigitalProductOrder[]) => void
  ): Promise<() => void> {
    if (!customerUid) {
      onUpdate([]);
      return () => {};
    }
    const [db, { collection, query, where, limit, onSnapshot }] = await Promise.all([
      getReaderFirebaseDB(),
      import('firebase/firestore')
    ]);
    return onSnapshot(
      query(collection(db, 'digitalProductOrders'), where('customerUid', '==', customerUid), limit(50)),
      (snapshot) => {
        const list: DigitalProductOrder[] = [];
        snapshot.forEach(docSnap => {
          const d = docSnap.data() as DigitalProductOrder;
          if (d) {
            list.push({ ...d, id: d.id || docSnap.id });
          }
        });
        list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        onUpdate(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'digitalProductOrders');
      }
    );
  },

  async subscribeAllOrders(
    onUpdate: (orders: DigitalProductOrder[]) => void
  ): Promise<() => void> {
    const [db, { collection, query, limit, onSnapshot }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    return onSnapshot(
      query(collection(db, 'digitalProductOrders'), limit(200)),
      (snapshot) => {
        const list: DigitalProductOrder[] = [];
        snapshot.forEach(docSnap => {
          const d = docSnap.data() as DigitalProductOrder;
          if (d) {
            list.push({ ...d, id: d.id || docSnap.id });
          }
        });
        list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        onUpdate(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'digitalProductOrders');
      }
    );
  }
};
