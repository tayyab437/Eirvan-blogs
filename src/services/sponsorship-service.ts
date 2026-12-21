import { getFirebaseDB } from './firebase-config';
import { handleFirestoreError } from './firebase-sync';
import type {
  Advertiser,
  SponsoredPlacement,
  SponsoredProduct,
  SponsorshipAnalyticsSummary,
  SponsorshipCampaign,
  SponsorshipDeal,
  SponsorshipEvent,
  SponsorshipGlobalSettings,
  SponsorshipInquiry,
  SponsorshipInquiryStatus
} from '../types/sponsorship';
import { DEFAULT_SPONSORSHIP_SETTINGS } from '../data/sponsorshipDefaults';
import {
  normalizeAdvertiser,
  normalizeSponsoredPlacement,
  normalizeSponsoredProduct,
  normalizeSponsorshipCampaign,
  normalizeSponsorshipDeal,
  normalizeSponsorshipInquiry,
  normalizeSponsorshipSettings,
  sanitizeSponsorshipId
} from '../utils/sponsorshipSecurity';

function stripUndefined<T extends Record<string, any>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export function computeSponsorshipAnalyticsSummary(options: {
  events: SponsorshipEvent[];
  campaigns: SponsorshipCampaign[];
  placements: SponsoredPlacement[];
  advertisers: Advertiser[];
  nowMs?: number;
}): SponsorshipAnalyticsSummary {
  const nowMs = options.nowMs ?? Date.now();
  const campaignMap = new Map<string, SponsorshipCampaign>();
  options.campaigns.forEach(c => campaignMap.set(c.id, c));
  const placementMap = new Map<string, SponsoredPlacement>();
  options.placements.forEach(p => placementMap.set(p.id, p));
  const advertiserMap = new Map<string, Advertiser>();
  options.advertisers.forEach(a => advertiserMap.set(a.id, a));

  let totalImpressions = 0;
  let totalClicks = 0;
  let sponsoredArticleViews = 0;
  let sponsoredProductClicks = 0;

  const campaignAgg = new Map<
    string,
    { impressions: number; clicks: number; articleViews: number; advertiserName: string; title: string }
  >();
  const placementAgg = new Map<
    string,
    { impressions: number; clicks: number; title: string; slot: string }
  >();
  const advertiserAgg = new Map<
    string,
    { advertiserName: string; impressions: number; clicks: number; campaigns: Set<string> }
  >();
  const dayAgg = new Map<string, { impressions: number; clicks: number }>();

  for (let d = 13; d >= 0; d--) {
    const dt = new Date(nowMs - d * 24 * 60 * 60 * 1000);
    dayAgg.set(dt.toISOString().slice(0, 10), { impressions: 0, clicks: 0 });
  }

  const sortedEvents = [...options.events].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

  for (const ev of sortedEvents) {
    const isImp = ev.eventType === 'impression';
    const isClick = ev.eventType === 'click' || ev.eventType === 'product_click';
    const isArtView = ev.eventType === 'article_view';

    if (isImp) totalImpressions++;
    if (isClick) totalClicks++;
    if (isArtView) sponsoredArticleViews++;
    if (ev.eventType === 'product_click') sponsoredProductClicks++;

    const ts = Date.parse(ev.createdAt);
    if (!Number.isNaN(ts)) {
      const dayKey = new Date(ts).toISOString().slice(0, 10);
      const dayEntry = dayAgg.get(dayKey);
      if (dayEntry) {
        if (isImp) dayEntry.impressions++;
        if (isClick) dayEntry.clicks++;
      }
    }

    if (ev.campaignId) {
      const camp = campaignMap.get(ev.campaignId);
      const cur = campaignAgg.get(ev.campaignId) || {
        impressions: 0,
        clicks: 0,
        articleViews: 0,
        title: camp?.title || ev.campaignId,
        advertiserName: camp?.advertiserName || ev.advertiserId || 'Sponsor'
      };
      if (isImp) cur.impressions++;
      if (isClick) cur.clicks++;
      if (isArtView) cur.articleViews++;
      campaignAgg.set(ev.campaignId, cur);
    }

    if (ev.placementId) {
      const plc = placementMap.get(ev.placementId);
      const cur = placementAgg.get(ev.placementId) || {
        impressions: 0,
        clicks: 0,
        title: plc?.title || plc?.headline || ev.placementId,
        slot: plc?.slot || ev.placementSlot || 'placement'
      };
      if (isImp) cur.impressions++;
      if (isClick) cur.clicks++;
      placementAgg.set(ev.placementId, cur);
    }

    const advId = ev.advertiserId || campaignMap.get(ev.campaignId)?.advertiserId || '';
    if (advId) {
      const adv = advertiserMap.get(advId);
      const camp = campaignMap.get(ev.campaignId);
      const cur = advertiserAgg.get(advId) || {
        advertiserName: adv?.name || camp?.advertiserName || advId,
        impressions: 0,
        clicks: 0,
        campaigns: new Set<string>()
      };
      if (isImp) cur.impressions++;
      if (isClick) cur.clicks++;
      if (ev.campaignId) cur.campaigns.add(ev.campaignId);
      advertiserAgg.set(advId, cur);
    }
  }

  const calcCtr = (clicks: number, impressions: number): number | null => {
    if (impressions <= 0) return null;
    return Math.round((clicks / impressions) * 10000) / 100;
  };

  const byCampaign = Array.from(campaignAgg.entries())
    .map(([campaignId, v]) => ({
      campaignId,
      title: v.title,
      advertiserName: v.advertiserName,
      impressions: v.impressions,
      clicks: v.clicks,
      ctrPct: calcCtr(v.clicks, v.impressions),
      articleViews: v.articleViews
    }))
    .sort((a, b) => b.impressions + b.clicks * 3 - (a.impressions + a.clicks * 3));

  const byPlacement = Array.from(placementAgg.entries())
    .map(([placementId, v]) => ({
      placementId,
      title: v.title,
      slot: v.slot,
      impressions: v.impressions,
      clicks: v.clicks,
      ctrPct: calcCtr(v.clicks, v.impressions)
    }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);

  const byAdvertiser = Array.from(advertiserAgg.entries())
    .map(([advertiserId, v]) => ({
      advertiserId,
      advertiserName: v.advertiserName,
      impressions: v.impressions,
      clicks: v.clicks,
      campaignCount: v.campaigns.size
    }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);

  const dailyTrend = Array.from(dayAgg.entries()).map(([date, v]) => ({
    date,
    impressions: v.impressions,
    clicks: v.clicks
  }));

  return {
    totalImpressions,
    totalClicks,
    measuredCtrPct: calcCtr(totalClicks, totalImpressions),
    sponsoredArticleViews,
    sponsoredProductClicks,
    byCampaign,
    byPlacement,
    byAdvertiser,
    dailyTrend,
    recentEvents: sortedEvents.slice(0, 50)
  };
}

export const SponsorshipService = {
  subscribeAdvertisers(callback: (advertisers: Advertiser[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'advertisers'), limit(200));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: Advertiser[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeAdvertiser({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => a.name.localeCompare(b.name));
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'advertisers')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'advertisers');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async saveAdvertiser(advertiser: Advertiser): Promise<Advertiser> {
    const clean = normalizeAdvertiser({
      ...advertiser,
      updatedAt: new Date().toISOString()
    });
    if (!clean) {
      throw new Error('Invalid advertiser details. Name, valid website URL, and contact email are required.');
    }
    const [db, { doc, setDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await setDoc(doc(db, 'advertisers', clean.id), stripUndefined(clean));
    return clean;
  },

  async deleteAdvertiser(advertiserId: string): Promise<void> {
    const safeId = sanitizeSponsorshipId(advertiserId);
    if (!safeId) throw new Error('Invalid advertiser ID.');
    const [db, { doc, deleteDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await deleteDoc(doc(db, 'advertisers', safeId));
  },

  subscribeCampaigns(callback: (campaigns: SponsorshipCampaign[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'sponsorshipCampaigns'), limit(300));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: SponsorshipCampaign[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeSponsorshipCampaign({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'sponsorshipCampaigns')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'sponsorshipCampaigns');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async saveCampaign(campaign: SponsorshipCampaign, internalNotes?: string): Promise<SponsorshipCampaign> {
    const clean = normalizeSponsorshipCampaign({
      ...campaign,
      updatedAt: new Date().toISOString()
    });
    if (!clean) {
      throw new Error('Invalid campaign record. Title, advertiser, and valid target URL are required.');
    }
    const [db, { doc, setDoc, deleteDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await setDoc(doc(db, 'sponsorshipCampaigns', clean.id), stripUndefined(clean));
    if (typeof internalNotes === 'string') {
      const trimmed = internalNotes.trim().slice(0, 3000);
      if (trimmed) {
        await setDoc(doc(db, 'sponsorshipCampaignPrivate', clean.id), {
          campaignId: clean.id,
          internalNotes: trimmed,
          updatedAt: new Date().toISOString()
        });
      } else {
        await deleteDoc(doc(db, 'sponsorshipCampaignPrivate', clean.id)).catch(() => {});
      }
    }
    return clean;
  },

  async fetchCampaignPrivateNotes(campaignId: string): Promise<string> {
    const safeId = sanitizeSponsorshipId(campaignId);
    if (!safeId) return '';
    try {
      const [db, { doc, getDocFromServer }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snap = await getDocFromServer(doc(db, 'sponsorshipCampaignPrivate', safeId));
      if (!snap.exists()) return '';
      const val = snap.data()?.internalNotes;
      return typeof val === 'string' ? val : '';
    } catch {
      return '';
    }
  },

  async deleteCampaign(campaignId: string): Promise<void> {
    const safeId = sanitizeSponsorshipId(campaignId);
    if (!safeId) throw new Error('Invalid campaign ID.');
    const [db, { doc, deleteDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await deleteDoc(doc(db, 'sponsorshipCampaigns', safeId));
    await deleteDoc(doc(db, 'sponsorshipCampaignPrivate', safeId)).catch(() => {});
  },

  subscribeSponsoredProducts(callback: (products: SponsoredProduct[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'sponsoredProducts'), limit(300));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: SponsoredProduct[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeSponsoredProduct({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => a.displayOrder - b.displayOrder || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'sponsoredProducts')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'sponsoredProducts');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async saveSponsoredProduct(product: SponsoredProduct): Promise<SponsoredProduct> {
    const clean = normalizeSponsoredProduct({
      ...product,
      updatedAt: new Date().toISOString()
    });
    if (!clean) {
      throw new Error('Invalid sponsored product. Campaign, title, slug, and valid URL are required.');
    }
    const [db, { doc, setDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await setDoc(doc(db, 'sponsoredProducts', clean.id), stripUndefined(clean));
    return clean;
  },

  async deleteSponsoredProduct(productId: string): Promise<void> {
    const safeId = sanitizeSponsorshipId(productId);
    if (!safeId) throw new Error('Invalid sponsored product ID.');
    const [db, { doc, deleteDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await deleteDoc(doc(db, 'sponsoredProducts', safeId));
  },

  subscribePlacements(callback: (placements: SponsoredPlacement[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'sponsoredPlacements'), limit(400));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: SponsoredPlacement[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeSponsoredPlacement({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => b.priority - a.priority || a.displayOrder - b.displayOrder);
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'sponsoredPlacements')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'sponsoredPlacements');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async savePlacement(placement: SponsoredPlacement): Promise<SponsoredPlacement> {
    const clean = normalizeSponsoredPlacement({
      ...placement,
      updatedAt: new Date().toISOString()
    });
    if (!clean) {
      throw new Error('Invalid placement. Title, headline, campaign, slot, and valid destination URL are required.');
    }
    const [db, { doc, setDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await setDoc(doc(db, 'sponsoredPlacements', clean.id), stripUndefined(clean));
    return clean;
  },

  async deletePlacement(placementId: string): Promise<void> {
    const safeId = sanitizeSponsorshipId(placementId);
    if (!safeId) throw new Error('Invalid placement ID.');
    const [db, { doc, deleteDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await deleteDoc(doc(db, 'sponsoredPlacements', safeId));
  },

  subscribeSettings(callback: (settings: SponsorshipGlobalSettings) => void): () => void {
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
          doc(db, 'sponsorshipSettings', 'global'),
          snap => {
            if (!active) return;
            if (snap.exists()) {
              callback(normalizeSponsorshipSettings(snap.data()));
            } else {
              callback({ ...DEFAULT_SPONSORSHIP_SETTINGS });
            }
          },
          err => handleFirestoreError(err, 'GET', 'sponsorshipSettings/global')
        );
      } catch (e) {
        handleFirestoreError(e, 'GET', 'sponsorshipSettings/global');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async saveSettings(settings: SponsorshipGlobalSettings): Promise<SponsorshipGlobalSettings> {
    const clean = normalizeSponsorshipSettings({
      ...settings,
      id: 'global',
      updatedAt: new Date().toISOString()
    });
    const [db, { doc, setDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await setDoc(doc(db, 'sponsorshipSettings', 'global'), clean);
    void import('./firestore-rest')
      .then(m => {
        m.invalidatePublicFirestoreRestCache('sponsorshipSettings/');
        m.invalidatePublicFirestoreRestCache('bundle:sponsorship');
      })
      .catch(() => {});
    return clean;
  },

  subscribeDeals(callback: (deals: SponsorshipDeal[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'sponsorshipDeals'), limit(300));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: SponsorshipDeal[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeSponsorshipDeal({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'sponsorshipDeals')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'sponsorshipDeals');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async saveDeal(deal: SponsorshipDeal): Promise<SponsorshipDeal> {
    const clean = normalizeSponsorshipDeal({
      ...deal,
      updatedAt: new Date().toISOString()
    });
    if (!clean) {
      throw new Error('Invalid commercial deal record. Advertiser and valid non-negative amount are required.');
    }
    const [db, { doc, setDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await setDoc(doc(db, 'sponsorshipDeals', clean.id), stripUndefined(clean));
    return clean;
  },

  async deleteDeal(dealId: string): Promise<void> {
    const safeId = sanitizeSponsorshipId(dealId);
    if (!safeId) throw new Error('Invalid deal ID.');
    const [db, { doc, deleteDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await deleteDoc(doc(db, 'sponsorshipDeals', safeId));
  },

  subscribeInquiries(callback: (inquiries: SponsorshipInquiry[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'sponsorshipInquiries'), limit(300));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: SponsorshipInquiry[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeSponsorshipInquiry({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'sponsorshipInquiries')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'sponsorshipInquiries');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async updateInquiry(
    inquiryId: string,
    updates: { status?: SponsorshipInquiryStatus; internalNotes?: string }
  ): Promise<void> {
    const safeId = sanitizeSponsorshipId(inquiryId);
    if (!safeId) throw new Error('Invalid inquiry ID.');
    const [db, { doc, updateDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    const payload: Record<string, any> = {
      updatedAt: new Date().toISOString()
    };
    if (updates.status && ['new', 'reviewing', 'qualified', 'archived'].includes(updates.status)) {
      payload.status = updates.status;
    }
    if (typeof updates.internalNotes === 'string') {
      payload.internalNotes = updates.internalNotes.trim().slice(0, 3000);
    }
    await updateDoc(doc(db, 'sponsorshipInquiries', safeId), payload);
  },

  async fetchEvents(maxRows: number = 1500): Promise<SponsorshipEvent[]> {
    try {
      const [db, { collection, getDocs, limit, orderBy, query }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const q = query(
        collection(db, 'sponsorshipEvents'),
        orderBy('createdAt', 'desc'),
        limit(maxRows)
      );
      const snap = await getDocs(q);
      const events: SponsorshipEvent[] = [];
      snap.forEach(docSnap => {
        const d = docSnap.data() as Record<string, any>;
        if (!d?.campaignId || !d?.eventType) return;
        events.push({
          id: docSnap.id,
          eventType: d.eventType,
          campaignId: String(d.campaignId),
          ...(d.advertiserId ? { advertiserId: String(d.advertiserId) } : {}),
          ...(d.placementId ? { placementId: String(d.placementId) } : {}),
          ...(d.placementSlot ? { placementSlot: d.placementSlot } : {}),
          ...(d.articleId ? { articleId: String(d.articleId) } : {}),
          ...(d.sponsoredProductId ? { sponsoredProductId: String(d.sponsoredProductId) } : {}),
          source: d.source || 'homepage',
          createdAt: String(d.createdAt || '')
        });
      });
      return events;
    } catch (e) {
      handleFirestoreError(e, 'LIST', 'sponsorshipEvents');
      return [];
    }
  }
};
