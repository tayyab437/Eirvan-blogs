import { getFirebaseDB } from './firebase-config';
import { handleFirestoreError } from './firebase-sync';
import type { Article } from '../types/blog';
import type {
  AffiliateAnalyticsSummary,
  AffiliateClickEvent,
  AffiliateClickSource,
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct
} from '../types/affiliate';
import {
  DEFAULT_AFFILIATE_PLATFORMS,
  DEFAULT_AFFILIATE_SETTINGS
} from '../data/affiliateDefaults';
import {
  normalizeAffiliateOffer,
  normalizeAffiliatePlatform,
  normalizeAffiliateProduct,
  normalizeAffiliateSettings,
  sanitizeAffiliateId,
  sanitizeAffiliateSlug,
  validateAffiliateUrl
} from '../utils/affiliateSecurity';

function stripUndefined<T extends Record<string, any>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export function computeAffiliateAnalyticsSummary(options: {
  clicks: AffiliateClickEvent[];
  products: AffiliateProduct[];
  platforms: AffiliatePlatform[];
  articles: Article[];
  nowMs?: number;
}): AffiliateAnalyticsSummary {
  const nowMs = options.nowMs ?? Date.now();
  const ms7d = 7 * 24 * 60 * 60 * 1000;
  const ms30d = 30 * 24 * 60 * 60 * 1000;

  const productMap = new Map<string, AffiliateProduct>();
  options.products.forEach(p => productMap.set(p.id, p));
  const platformMap = new Map<string, AffiliatePlatform>();
  options.platforms.forEach(p => platformMap.set(p.id, p));
  const articleMap = new Map<string, Article>();
  options.articles.forEach(a => articleMap.set(a.id, a));

  const productCounts = new Map<string, number>();
  const platformCounts = new Map<string, number>();
  const articleCounts = new Map<string, number>();
  const sourceCounts = new Map<AffiliateClickSource, number>();
  const dayCounts = new Map<string, number>();

  // Prepare last 14 days baseline keys (UTC ISO YYYY-MM-DD)
  for (let d = 13; d >= 0; d--) {
    const dt = new Date(nowMs - d * 24 * 60 * 60 * 1000);
    const key = dt.toISOString().slice(0, 10);
    dayCounts.set(key, 0);
  }

  let last7DaysClicks = 0;
  let last30DaysClicks = 0;

  const sortedClicks = [...options.clicks].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

  for (const clk of sortedClicks) {
    const ts = Date.parse(clk.createdAt);
    if (!Number.isNaN(ts)) {
      if (nowMs - ts <= ms7d) last7DaysClicks++;
      if (nowMs - ts <= ms30d) last30DaysClicks++;
      const dayKey = new Date(ts).toISOString().slice(0, 10);
      if (dayCounts.has(dayKey)) {
        dayCounts.set(dayKey, (dayCounts.get(dayKey) || 0) + 1);
      }
    }

    productCounts.set(clk.productId, (productCounts.get(clk.productId) || 0) + 1);
    platformCounts.set(clk.platformId, (platformCounts.get(clk.platformId) || 0) + 1);
    if (clk.articleId) {
      articleCounts.set(clk.articleId, (articleCounts.get(clk.articleId) || 0) + 1);
    }
    const src: AffiliateClickSource = clk.source || 'article';
    sourceCounts.set(src, (sourceCounts.get(src) || 0) + 1);
  }

  const totalClicks = sortedClicks.length;

  const byProduct = Array.from(productCounts.entries())
    .map(([productId, clicks]) => ({
      productId,
      title: productMap.get(productId)?.title || productId,
      clicks,
      sharePct: totalClicks > 0 ? Math.round((clicks / totalClicks) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.clicks - a.clicks);

  const byPlatform = Array.from(platformCounts.entries())
    .map(([platformId, clicks]) => {
      const plat = platformMap.get(platformId);
      return {
        platformId,
        name: plat?.name || platformId,
        accentColor: plat?.accentColor || '#1c1917',
        clicks,
        sharePct: totalClicks > 0 ? Math.round((clicks / totalClicks) * 1000) / 10 : 0
      };
    })
    .sort((a, b) => b.clicks - a.clicks);

  const byArticle = Array.from(articleCounts.entries())
    .map(([articleId, clicks]) => {
      const art = articleMap.get(articleId);
      return {
        articleId,
        title: art?.title || articleId,
        slug: art?.slug || '',
        clicks
      };
    })
    .sort((a, b) => b.clicks - a.clicks);

  const bySource = Array.from(sourceCounts.entries())
    .map(([source, clicks]) => ({ source, clicks }))
    .sort((a, b) => b.clicks - a.clicks);

  const dailyTrend = Array.from(dayCounts.entries()).map(([date, clicks]) => ({
    date,
    clicks
  }));

  return {
    totalClicks,
    last7DaysClicks,
    last30DaysClicks,
    byProduct,
    byPlatform,
    byArticle,
    bySource,
    dailyTrend,
    recentClicks: sortedClicks.slice(0, 50)
  };
}

export const AffiliateService = {
  subscribePlatforms(callback: (platforms: AffiliatePlatform[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'affiliatePlatforms'), limit(100));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: AffiliatePlatform[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeAffiliatePlatform({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => a.displayOrder - b.displayOrder);
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'affiliatePlatforms')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'affiliatePlatforms');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  subscribeProducts(callback: (products: AffiliateProduct[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'affiliateProducts'), limit(300));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: AffiliateProduct[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeAffiliateProduct({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'affiliateProducts')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'affiliateProducts');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  subscribeOffers(callback: (offers: AffiliateOffer[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'affiliateOffers'), limit(800));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: AffiliateOffer[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeAffiliateOffer({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => a.displayOrder - b.displayOrder);
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'affiliateOffers')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'affiliateOffers');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  subscribeSettings(callback: (settings: AffiliateGlobalSettings) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { doc, onSnapshot }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        unsubscribe = onSnapshot(
          doc(db, 'affiliateSettings', 'global'),
          snap => {
            if (!active) return;
            if (!snap.exists()) {
              callback({ ...DEFAULT_AFFILIATE_SETTINGS });
              return;
            }
            callback(normalizeAffiliateSettings(snap.data()));
          },
          err => {
            handleFirestoreError(err, 'GET', 'affiliateSettings/global');
            if (active) callback({ ...DEFAULT_AFFILIATE_SETTINGS });
          }
        );
      } catch (e) {
        handleFirestoreError(e, 'GET', 'affiliateSettings/global');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async fetchClicks(maxRows = 1000): Promise<AffiliateClickEvent[]> {
    try {
      const [db, { collection, getDocs, limit, orderBy, query }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const q = query(
        collection(db, 'affiliateClicks'),
        orderBy('createdAt', 'desc'),
        limit(Math.max(10, Math.min(2000, maxRows)))
      );
      const snap = await getDocs(q);
      const list: AffiliateClickEvent[] = [];
      snap.forEach(docSnap => {
        const d = docSnap.data() as Record<string, any>;
        if (!d || typeof d.productId !== 'string' || typeof d.offerId !== 'string') return;
        const rawTemplate = typeof d.template === 'string' && d.template ? (d.template as AffiliateClickEvent['template']) : undefined;
        list.push({
          id: docSnap.id,
          productId: d.productId,
          platformId: String(d.platformId || ''),
          offerId: d.offerId,
          ...(typeof d.articleId === 'string' && d.articleId ? { articleId: d.articleId } : {}),
          ...(typeof d.placement === 'string' && d.placement ? { placement: d.placement } : {}),
          ...(rawTemplate ? { template: rawTemplate } : {}),
          source: (d.source as AffiliateClickSource) || 'article',
          createdAt: String(d.createdAt || '')
        });
      });
      return list;
    } catch (e) {
      handleFirestoreError(e, 'LIST', 'affiliateClicks');
      return [];
    }
  },

  async seedDefaultPlatformsIfMissing(existingPlatforms: AffiliatePlatform[]): Promise<AffiliatePlatform[]> {
    const existingIds = new Set(existingPlatforms.map(p => p.id));
    const missing = DEFAULT_AFFILIATE_PLATFORMS.filter(p => !existingIds.has(p.id));
    if (missing.length === 0) return existingPlatforms;

    const [db, { doc, writeBatch }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();
    missing.forEach(p => {
      const clean = stripUndefined({ ...p, updatedAt: nowIso });
      batch.set(doc(db, 'affiliatePlatforms', p.id), clean, { merge: true });
    });
    await batch.commit();
    return [...existingPlatforms, ...missing].sort((a, b) => a.displayOrder - b.displayOrder);
  },

  async savePlatform(platform: Partial<AffiliatePlatform>): Promise<AffiliatePlatform> {
    const nowIso = new Date().toISOString();
    const id = sanitizeAffiliateId(platform.id || platform.slug || platform.name, 'plat');
    const normalized = normalizeAffiliatePlatform({
      ...platform,
      id,
      slug: sanitizeAffiliateSlug(platform.slug, platform.name),
      createdAt: platform.createdAt || nowIso,
      updatedAt: nowIso
    });
    if (!normalized) {
      throw new Error('Platform name is required.');
    }
    const [db, { doc, setDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await setDoc(doc(db, 'affiliatePlatforms', normalized.id), stripUndefined(normalized));
    return normalized;
  },

  async deletePlatform(platformId: string): Promise<void> {
    const cleanId = sanitizeAffiliateId(platformId, 'plat');
    const [db, { doc, deleteDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await deleteDoc(doc(db, 'affiliatePlatforms', cleanId));
  },

  async saveProductWithOffers(options: {
    product: Partial<AffiliateProduct>;
    offers: Array<Partial<AffiliateOffer>>;
    removedOfferIds?: string[];
  }): Promise<{ product: AffiliateProduct; offers: AffiliateOffer[] }> {
    const nowIso = new Date().toISOString();
    const productId = sanitizeAffiliateId(options.product.id, 'affprod');
    const slug = sanitizeAffiliateSlug(options.product.slug, options.product.title);

    const normalizedProduct = normalizeAffiliateProduct({
      ...options.product,
      id: productId,
      slug,
      createdAt: options.product.createdAt || nowIso,
      updatedAt: nowIso
    });
    if (!normalizedProduct) {
      throw new Error('Product title is required.');
    }

    // Validate every offer before committing batch
    const normalizedOffers: AffiliateOffer[] = [];
    for (let i = 0; i < options.offers.length; i++) {
      const rawOffer = options.offers[i];
      const urlCheck = validateAffiliateUrl(rawOffer.affiliateUrl);
      if (!urlCheck.valid) {
        throw new Error(`Offer #${i + 1}: ${urlCheck.reason || 'Invalid affiliate URL'}`);
      }
      if (!rawOffer.platformId) {
        throw new Error(`Offer #${i + 1}: Select a marketplace platform.`);
      }
      const offerId = sanitizeAffiliateId(rawOffer.id, 'offer');
      const norm = normalizeAffiliateOffer(
        {
          ...rawOffer,
          id: offerId,
          productId: normalizedProduct.id,
          displayOrder: typeof rawOffer.displayOrder === 'number' ? rawOffer.displayOrder : i + 1,
          createdAt: rawOffer.createdAt || nowIso,
          updatedAt: nowIso
        },
        i + 1
      );
      if (!norm) {
        throw new Error(`Offer #${i + 1} failed validation.`);
      }
      normalizedOffers.push(norm);
    }

    if (normalizedProduct.status === 'published' && normalizedOffers.filter(o => o.isActive).length === 0) {
      throw new Error('Add at least one active marketplace offer before publishing an affiliate product.');
    }

    const [db, { doc, writeBatch }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const batch = writeBatch(db);
    batch.set(doc(db, 'affiliateProducts', normalizedProduct.id), stripUndefined(normalizedProduct));
    for (const offer of normalizedOffers) {
      batch.set(doc(db, 'affiliateOffers', offer.id), stripUndefined(offer));
    }
    for (const removedId of options.removedOfferIds || []) {
      const cleanRemoved = sanitizeAffiliateId(removedId, 'offer');
      if (cleanRemoved && !normalizedOffers.some(o => o.id === cleanRemoved)) {
        batch.delete(doc(db, 'affiliateOffers', cleanRemoved));
      }
    }
    await batch.commit();
    return { product: normalizedProduct, offers: normalizedOffers };
  },

  async deleteProduct(productId: string, existingOffers: AffiliateOffer[]): Promise<void> {
    const cleanId = sanitizeAffiliateId(productId, 'affprod');
    const linkedOffers = existingOffers.filter(o => o.productId === cleanId);
    const [db, { doc, writeBatch }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'affiliateProducts', cleanId));
    for (const off of linkedOffers) {
      batch.delete(doc(db, 'affiliateOffers', off.id));
    }
    await batch.commit();
  },

  async saveSettings(settings: Partial<AffiliateGlobalSettings>): Promise<AffiliateGlobalSettings> {
    const nowIso = new Date().toISOString();
    const normalized = normalizeAffiliateSettings({
      ...settings,
      id: 'global',
      updatedAt: nowIso
    });
    const [db, { doc, setDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await setDoc(doc(db, 'affiliateSettings', 'global'), stripUndefined(normalized));
    void import('./firestore-rest')
      .then(m => {
        m.invalidatePublicFirestoreRestCache('affiliateSettings/');
        m.invalidatePublicFirestoreRestCache('bundle:affiliate');
      })
      .catch(() => {});
    return normalized;
  }
};
