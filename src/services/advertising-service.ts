import { getFirebaseDB } from './firebase-config';
import { handleFirestoreError } from './firebase-sync';
import type {
  AdDeviceCategory,
  AdNetworkConfig,
  AdNetworkPrivateConfig,
  AdPlacementConfig,
  AdvertisingAnalyticsSummary,
  AdvertisingEvent,
  AdvertisingGlobalSettings
} from '../types/advertising';
import { DEFAULT_AD_NETWORKS, DEFAULT_ADVERTISING_SETTINGS } from '../data/advertisingDefaults';
import {
  normalizeAdNetwork,
  normalizeAdPlacement,
  normalizeAdvertisingSettings,
  sanitizeAdvertisingId
} from '../utils/advertisingSecurity';

function stripUndefined<T extends Record<string, any>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

export function computeAdvertisingAnalyticsSummary(options: {
  events: AdvertisingEvent[];
  placements: AdPlacementConfig[];
  nowMs?: number;
}): AdvertisingAnalyticsSummary {
  const nowMs = options.nowMs ?? Date.now();
  const placementMap = new Map(options.placements.map(p => [p.id, p]));

  let totalEligiblePageviews = 0;
  let totalRenderAttempts = 0;
  let totalUnitsInitialized = 0;

  const placementAgg = new Map<
    string,
    { name: string; placementType: string; renderAttempts: number; unitsInitialized: number }
  >();
  const routeAgg = new Map<
    string,
    { eligiblePageviews: number; renderAttempts: number; unitsInitialized: number }
  >();
  const deviceAgg = new Map<
    AdDeviceCategory,
    { eligiblePageviews: number; renderAttempts: number; unitsInitialized: number }
  >([
    ['desktop', { eligiblePageviews: 0, renderAttempts: 0, unitsInitialized: 0 }],
    ['tablet', { eligiblePageviews: 0, renderAttempts: 0, unitsInitialized: 0 }],
    ['mobile', { eligiblePageviews: 0, renderAttempts: 0, unitsInitialized: 0 }]
  ]);

  const dayAgg = new Map<
    string,
    { eligiblePageviews: number; renderAttempts: number; unitsInitialized: number }
  >();
  for (let d = 13; d >= 0; d--) {
    const dt = new Date(nowMs - d * 24 * 60 * 60 * 1000);
    dayAgg.set(dt.toISOString().slice(0, 10), {
      eligiblePageviews: 0,
      renderAttempts: 0,
      unitsInitialized: 0
    });
  }

  const sortedEvents = [...options.events].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

  for (const ev of sortedEvents) {
    const isPageview = ev.eventType === 'eligible_pageview';
    const isAttempt = ev.eventType === 'render_attempt';
    const isInit = ev.eventType === 'unit_initialized';

    if (isPageview) totalEligiblePageviews++;
    if (isAttempt) totalRenderAttempts++;
    if (isInit) totalUnitsInitialized++;

    const ts = Date.parse(ev.createdAt);
    if (!Number.isNaN(ts)) {
      const dayKey = new Date(ts).toISOString().slice(0, 10);
      const dayRow = dayAgg.get(dayKey);
      if (dayRow) {
        if (isPageview) dayRow.eligiblePageviews++;
        if (isAttempt) dayRow.renderAttempts++;
        if (isInit) dayRow.unitsInitialized++;
      }
    }

    if (ev.placementId && ev.placementType !== 'page') {
      const plc = placementMap.get(ev.placementId);
      const cur = placementAgg.get(ev.placementId) || {
        name: plc?.name || ev.placementId,
        placementType: plc?.placementType || ev.placementType,
        renderAttempts: 0,
        unitsInitialized: 0
      };
      if (isAttempt) cur.renderAttempts++;
      if (isInit) cur.unitsInitialized++;
      placementAgg.set(ev.placementId, cur);
    }

    const rt = ev.routeType || 'other';
    const rCur = routeAgg.get(rt) || {
      eligiblePageviews: 0,
      renderAttempts: 0,
      unitsInitialized: 0
    };
    if (isPageview) rCur.eligiblePageviews++;
    if (isAttempt) rCur.renderAttempts++;
    if (isInit) rCur.unitsInitialized++;
    routeAgg.set(rt, rCur);

    const dCur = deviceAgg.get(ev.deviceCategory) || {
      eligiblePageviews: 0,
      renderAttempts: 0,
      unitsInitialized: 0
    };
    if (isPageview) dCur.eligiblePageviews++;
    if (isAttempt) dCur.renderAttempts++;
    if (isInit) dCur.unitsInitialized++;
    deviceAgg.set(ev.deviceCategory, dCur);
  }

  return {
    totalEligiblePageviews,
    totalRenderAttempts,
    totalUnitsInitialized,
    initializationRatePct:
      totalRenderAttempts > 0
        ? Math.round((totalUnitsInitialized / totalRenderAttempts) * 10000) / 100
        : null,
    networkReportingAvailable: false,
    networkReportingStatusLabel: 'Unavailable — Network Reporting API Not Connected',
    byPlacement: Array.from(placementAgg.entries())
      .map(([placementId, v]) => ({
        placementId,
        name: v.name,
        placementType: v.placementType,
        renderAttempts: v.renderAttempts,
        unitsInitialized: v.unitsInitialized
      }))
      .sort((a, b) => b.unitsInitialized - a.unitsInitialized || b.renderAttempts - a.renderAttempts),
    byRouteType: Array.from(routeAgg.entries())
      .map(([routeType, v]) => ({
        routeType,
        eligiblePageviews: v.eligiblePageviews,
        renderAttempts: v.renderAttempts,
        unitsInitialized: v.unitsInitialized
      }))
      .sort((a, b) => b.eligiblePageviews - a.eligiblePageviews),
    byDevice: (['desktop', 'tablet', 'mobile'] as AdDeviceCategory[]).map(deviceCategory => {
      const v = deviceAgg.get(deviceCategory)!;
      return {
        deviceCategory,
        eligiblePageviews: v.eligiblePageviews,
        renderAttempts: v.renderAttempts,
        unitsInitialized: v.unitsInitialized
      };
    }),
    dailyTrend: Array.from(dayAgg.entries()).map(([date, v]) => ({
      date,
      eligiblePageviews: v.eligiblePageviews,
      renderAttempts: v.renderAttempts,
      unitsInitialized: v.unitsInitialized
    })),
    recentEvents: sortedEvents.slice(0, 50)
  };
}

export const AdvertisingService = {
  subscribeNetworks(callback: (networks: AdNetworkConfig[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'advertisingNetworks'), limit(50));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: AdNetworkConfig[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeAdNetwork({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            callback(list.length > 0 ? list : [...DEFAULT_AD_NETWORKS]);
          },
          err => handleFirestoreError(err, 'LIST', 'advertisingNetworks')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'advertisingNetworks');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async saveNetwork(
    network: AdNetworkConfig,
    privateConfig?: Partial<AdNetworkPrivateConfig>
  ): Promise<AdNetworkConfig> {
    const clean = normalizeAdNetwork({
      ...network,
      updatedAt: new Date().toISOString()
    });
    if (!clean) {
      throw new Error(
        'Invalid ad network configuration. Check script URL allowlist and publisher ID format.'
      );
    }
    const [db, { doc, setDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await setDoc(doc(db, 'advertisingNetworks', clean.id), stripUndefined(clean));
    if (privateConfig) {
      const privPayload: AdNetworkPrivateConfig = {
        networkId: clean.id,
        reportingApiStatus: 'not_connected',
        ...(typeof privateConfig.accountEmail === 'string' && privateConfig.accountEmail.trim()
          ? { accountEmail: privateConfig.accountEmail.trim().slice(0, 160) }
          : {}),
        ...(typeof privateConfig.adsTxtEntry === 'string' && privateConfig.adsTxtEntry.trim()
          ? { adsTxtEntry: privateConfig.adsTxtEntry.trim().slice(0, 500) }
          : {}),
        ...(typeof privateConfig.internalNotes === 'string' && privateConfig.internalNotes.trim()
          ? { internalNotes: privateConfig.internalNotes.trim().slice(0, 2000) }
          : {}),
        updatedAt: new Date().toISOString()
      };
      await setDoc(doc(db, 'advertisingNetworkPrivate', clean.id), stripUndefined(privPayload));
    }
    return clean;
  },

  async fetchNetworkPrivate(networkId: string): Promise<AdNetworkPrivateConfig | null> {
    const safeId = sanitizeAdvertisingId(networkId);
    if (!safeId) return null;
    try {
      const [db, { doc, getDocFromServer }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const snap = await getDocFromServer(doc(db, 'advertisingNetworkPrivate', safeId));
      if (!snap.exists()) return null;
      const d = snap.data() as Record<string, any>;
      return {
        networkId: safeId,
        reportingApiStatus: 'not_connected',
        accountEmail: typeof d.accountEmail === 'string' ? d.accountEmail : '',
        adsTxtEntry: typeof d.adsTxtEntry === 'string' ? d.adsTxtEntry : '',
        internalNotes: typeof d.internalNotes === 'string' ? d.internalNotes : '',
        updatedAt: String(d.updatedAt || '')
      };
    } catch {
      return null;
    }
  },

  async deleteNetwork(networkId: string): Promise<void> {
    const safeId = sanitizeAdvertisingId(networkId);
    if (!safeId) throw new Error('Invalid network ID.');
    const [db, { doc, deleteDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await deleteDoc(doc(db, 'advertisingNetworks', safeId));
    await deleteDoc(doc(db, 'advertisingNetworkPrivate', safeId)).catch(() => {});
  },

  subscribePlacements(callback: (placements: AdPlacementConfig[]) => void): () => void {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    (async () => {
      try {
        const [db, { collection, onSnapshot, query, limit }] = await Promise.all([
          getFirebaseDB(),
          import('firebase/firestore')
        ]);
        if (!active) return;
        const q = query(collection(db, 'advertisingPlacements'), limit(200));
        unsubscribe = onSnapshot(
          q,
          snap => {
            if (!active) return;
            const list: AdPlacementConfig[] = [];
            snap.forEach(docSnap => {
              const norm = normalizeAdPlacement({ ...docSnap.data(), id: docSnap.id });
              if (norm) list.push(norm);
            });
            list.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
            callback(list);
          },
          err => handleFirestoreError(err, 'LIST', 'advertisingPlacements')
        );
      } catch (e) {
        handleFirestoreError(e, 'LIST', 'advertisingPlacements');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async savePlacement(placement: AdPlacementConfig): Promise<AdPlacementConfig> {
    const clean = normalizeAdPlacement({
      ...placement,
      updatedAt: new Date().toISOString()
    });
    if (!clean) {
      throw new Error(
        'Invalid ad placement. Name, placement slot, network ID, and a valid ad unit code (when enabled) are required.'
      );
    }
    const [db, { doc, setDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await setDoc(doc(db, 'advertisingPlacements', clean.id), stripUndefined(clean));
    return clean;
  },

  async deletePlacement(placementId: string): Promise<void> {
    const safeId = sanitizeAdvertisingId(placementId);
    if (!safeId) throw new Error('Invalid placement ID.');
    const [db, { doc, deleteDoc }] = await Promise.all([
      getFirebaseDB(),
      import('firebase/firestore')
    ]);
    await deleteDoc(doc(db, 'advertisingPlacements', safeId));
  },

  subscribeSettings(callback: (settings: AdvertisingGlobalSettings) => void): () => void {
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
          doc(db, 'advertisingSettings', 'global'),
          snap => {
            if (!active) return;
            if (snap.exists()) {
              callback(normalizeAdvertisingSettings(snap.data()));
            } else {
              callback({ ...DEFAULT_ADVERTISING_SETTINGS });
            }
          },
          err => handleFirestoreError(err, 'GET', 'advertisingSettings/global')
        );
      } catch (e) {
        handleFirestoreError(e, 'GET', 'advertisingSettings/global');
      }
    })();
    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  },

  async saveSettings(settings: AdvertisingGlobalSettings): Promise<AdvertisingGlobalSettings> {
    const clean = normalizeAdvertisingSettings({
      ...settings,
      id: 'global',
      updatedAt: new Date().toISOString()
    });
    const [db, { doc, setDoc }] = await Promise.all([getFirebaseDB(), import('firebase/firestore')]);
    await setDoc(doc(db, 'advertisingSettings', 'global'), stripUndefined(clean));
    void import('./firestore-rest')
      .then(m => {
        m.invalidatePublicFirestoreRestCache('advertisingSettings/');
        m.invalidatePublicFirestoreRestCache('bundle:advertising');
      })
      .catch(() => {});
    return clean;
  },

  async fetchEvents(maxRows: number = 1500): Promise<AdvertisingEvent[]> {
    try {
      const [db, { collection, getDocs, limit, orderBy, query }] = await Promise.all([
        getFirebaseDB(),
        import('firebase/firestore')
      ]);
      const q = query(
        collection(db, 'advertisingEvents'),
        orderBy('createdAt', 'desc'),
        limit(maxRows)
      );
      const snap = await getDocs(q);
      const events: AdvertisingEvent[] = [];
      snap.forEach(docSnap => {
        const d = docSnap.data() as Record<string, any>;
        if (!d?.eventType || !d?.placementId || !d?.networkId) return;
        events.push({
          id: docSnap.id,
          eventType: d.eventType,
          placementId: String(d.placementId),
          placementType: d.placementType || 'page',
          networkId: String(d.networkId),
          deviceCategory: d.deviceCategory || 'desktop',
          routeType: String(d.routeType || 'home'),
          ...(d.articleId ? { articleId: String(d.articleId) } : {}),
          createdAt: String(d.createdAt || '')
        });
      });
      return events;
    } catch (e) {
      handleFirestoreError(e, 'LIST', 'advertisingEvents');
      return [];
    }
  }
};
