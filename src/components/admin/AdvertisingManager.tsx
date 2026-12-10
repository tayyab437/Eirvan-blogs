import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Eye,
  Globe,
  Layers,
  Monitor,
  Plus,
  Power,
  RefreshCw,
  Save,
  Settings as SettingsIcon,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2
} from 'lucide-react';
import type { Article, CategoryHubConfig } from '../../types/blog';
import type {
  AdDeviceCategory,
  AdNetworkConfig,
  AdNetworkPrivateConfig,
  AdNetworkProvider,
  AdNetworkStatus,
  AdPlacementConfig,
  AdPlacementFormat,
  AdPlacementResponsiveSize,
  AdPlacementType,
  AdvertisingEvent,
  AdvertisingGlobalSettings
} from '../../types/advertising';
import {
  AD_PLACEMENT_TYPE_META,
  DEFAULT_ADVERTISING_SETTINGS,
  DEFAULT_AD_NETWORKS,
  GOOGLE_CMP_CERTIFICATION_NOTICE,
  OFFICIAL_ADSENSE_SCRIPT_URL
} from '../../data/advertisingDefaults';
import {
  ALLOWED_AD_SCRIPT_HOSTS,
  isAllowedAdScriptUrl,
  isValidAdSensePublisherId,
  isValidAdSenseSlotId,
  isValidCustomPublisherOrUnitCode,
  sanitizeAdvertisingId
} from '../../utils/advertisingSecurity';
import {
  AdvertisingService,
  computeAdvertisingAnalyticsSummary
} from '../../services/advertising-service';
import { AdPlacement } from '../advertising/AdPlacement';

interface AdvertisingManagerProps {
  articles: Article[];
  categories: CategoryHubConfig[];
  onNotify: (msg: string) => void;
}

type AdvertisingSubTab =
  | 'overview'
  | 'networks'
  | 'placements'
  | 'settings'
  | 'analytics'
  | 'privacy';

export const AdvertisingManager: React.FC<AdvertisingManagerProps> = ({
  articles,
  categories,
  onNotify
}) => {
  const [subTab, setSubTab] = useState<AdvertisingSubTab>('overview');
  const [networks, setNetworks] = useState<AdNetworkConfig[]>(DEFAULT_AD_NETWORKS);
  const [placements, setPlacements] = useState<AdPlacementConfig[]>([]);
  const [settings, setSettings] = useState<AdvertisingGlobalSettings>(DEFAULT_ADVERTISING_SETTINGS);
  const [events, setEvents] = useState<AdvertisingEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

  // Network editor state
  const [editingNetworkId, setEditingNetworkId] = useState<string>('adsense-primary');
  const [netName, setNetName] = useState('Google AdSense');
  const [netProvider, setNetProvider] = useState<AdNetworkProvider>('adsense');
  const [netStatus, setNetStatus] = useState<AdNetworkStatus>('draft');
  const [netPublisherId, setNetPublisherId] = useState('');
  const [netScriptUrl, setNetScriptUrl] = useState(OFFICIAL_ADSENSE_SCRIPT_URL);
  const [netAutoAds, setNetAutoAds] = useState(false);
  const [netNpa, setNetNpa] = useState(true);
  const [netDescription, setNetDescription] = useState('');
  const [privEmail, setPrivEmail] = useState('');
  const [privAdsTxt, setPrivAdsTxt] = useState('');
  const [privNotes, setPrivNotes] = useState('');
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [savingNetwork, setSavingNetwork] = useState(false);

  // Placement editor state
  const [editingPlacementId, setEditingPlacementId] = useState<string | null>(null);
  const [plcName, setPlcName] = useState('');
  const [plcType, setPlcType] = useState<AdPlacementType>('article-in-content');
  const [plcNetworkId, setPlcNetworkId] = useState('adsense-primary');
  const [plcUnitCode, setPlcUnitCode] = useState('');
  const [plcFormat, setPlcFormat] = useState<AdPlacementFormat>('auto');
  const [plcSize, setPlcSize] = useState<AdPlacementResponsiveSize>('rectangle');
  const [plcMinHeight, setPlcMinHeight] = useState(250);
  const [plcDesktop, setPlcDesktop] = useState(true);
  const [plcTablet, setPlcTablet] = useState(true);
  const [plcMobile, setPlcMobile] = useState(true);
  const [plcEnabled, setPlcEnabled] = useState(false);
  const [plcOrder, setPlcOrder] = useState(10);
  const [plcMaxPerPage, setPlcMaxPerPage] = useState(1);
  const [plcHeadingId, setPlcHeadingId] = useState('');
  const [plcContainerLabel, setPlcContainerLabel] = useState('');
  const [plcAllowedCategories, setPlcAllowedCategories] = useState<string[]>([]);
  const [plcExcludedPageTypes, setPlcExcludedPageTypes] = useState<string>('');
  const [plcExcludedArticleIds, setPlcExcludedArticleIds] = useState<string>('');
  const [placementError, setPlacementError] = useState<string | null>(null);
  const [savingPlacement, setSavingPlacement] = useState(false);
  const [confirmDeletePlacementId, setConfirmDeletePlacementId] = useState<string | null>(null);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<AdvertisingGlobalSettings>(
    DEFAULT_ADVERTISING_SETTINGS
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Responsive preview state
  const [previewDevice, setPreviewDevice] = useState<AdDeviceCategory>('desktop');

  const refreshEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const list = await AdvertisingService.fetchEvents();
      setEvents(list);
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    const unsubNet = AdvertisingService.subscribeNetworks(list => {
      setNetworks(list);
    });
    const unsubPlc = AdvertisingService.subscribePlacements(setPlacements);
    const unsubSet = AdvertisingService.subscribeSettings(loaded => {
      setSettings(loaded);
      setSettingsForm(loaded);
    });
    void refreshEvents();
    return () => {
      unsubNet();
      unsubPlc();
      unsubSet();
    };
  }, [refreshEvents]);

  const loadNetworkIntoForm = useCallback(async (net: AdNetworkConfig) => {
    setNetworkError(null);
    setEditingNetworkId(net.id);
    setNetName(net.name);
    setNetProvider(net.provider);
    setNetStatus(net.status);
    setNetPublisherId(net.publisherId);
    setNetScriptUrl(net.scriptUrl);
    setNetAutoAds(net.autoAdsEnabled);
    setNetNpa(net.supportsNonPersonalizedAds);
    setNetDescription(net.description || '');
    const priv: AdNetworkPrivateConfig | null = await AdvertisingService.fetchNetworkPrivate(net.id);
    setPrivEmail(priv?.accountEmail || '');
    setPrivAdsTxt(priv?.adsTxtEntry || '');
    setPrivNotes(priv?.internalNotes || '');
  }, []);

  useEffect(() => {
    const current = networks.find(n => n.id === editingNetworkId) || networks[0];
    if (current) {
      void loadNetworkIntoForm(current);
    }
  }, [networks.length]);

  const handleSaveNetwork = async (e: React.FormEvent) => {
    e.preventDefault();
    setNetworkError(null);

    const safeId = sanitizeAdvertisingId(editingNetworkId);
    if (!safeId) {
      setNetworkError('Network ID must contain only letters, numbers, dashes, or underscores.');
      return;
    }

    const scriptCheck = isAllowedAdScriptUrl(netScriptUrl, netProvider);
    if (!scriptCheck.valid) {
      setNetworkError(scriptCheck.reason || 'Invalid ad network script URL.');
      return;
    }

    if ((netStatus === 'configured' || netStatus === 'active') && netProvider === 'adsense') {
      if (!isValidAdSensePublisherId(netPublisherId)) {
        setNetworkError(
          'Google AdSense requires a valid Publisher ID formatted as ca-pub-XXXXXXXXXXXXXXXX before moving out of draft/paused.'
        );
        return;
      }
    } else if (netStatus === 'configured' || netStatus === 'active') {
      if (!isValidCustomPublisherOrUnitCode(netPublisherId)) {
        setNetworkError('Compatible networks require a valid Publisher / Account ID.');
        return;
      }
    }

    setSavingNetwork(true);
    try {
      const existing = networks.find(n => n.id === safeId);
      const saved = await AdvertisingService.saveNetwork(
        {
          id: safeId,
          name: netName.trim(),
          provider: netProvider,
          status: netStatus,
          publisherId: netPublisherId.trim(),
          scriptUrl: scriptCheck.normalizedUrl,
          autoAdsEnabled: netAutoAds,
          supportsNonPersonalizedAds: netNpa,
          description: netDescription.trim(),
          createdAt: existing?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        },
        {
          accountEmail: privEmail,
          adsTxtEntry: privAdsTxt,
          internalNotes: privNotes
        }
      );
      onNotify(`Ad network "${saved.name}" (${saved.status}) saved cleanly.`);
    } catch (err) {
      setNetworkError(err instanceof Error ? err.message : 'Unable to save network.');
    } finally {
      setSavingNetwork(false);
    }
  };

  const resetPlacementForm = (type: AdPlacementType = 'article-in-content') => {
    const meta = AD_PLACEMENT_TYPE_META.find(m => m.type === type) || AD_PLACEMENT_TYPE_META[0];
    setEditingPlacementId(null);
    setPlcName('');
    setPlcType(type);
    setPlcNetworkId(settings.activeNetworkId || networks[0]?.id || 'adsense-primary');
    setPlcUnitCode('');
    setPlcFormat('auto');
    setPlcSize(meta.defaultSize);
    setPlcMinHeight(meta.defaultMinHeightPx);
    setPlcDesktop(true);
    setPlcTablet(true);
    setPlcMobile(true);
    setPlcEnabled(false);
    setPlcOrder(10);
    setPlcMaxPerPage(1);
    setPlcHeadingId('');
    setPlcContainerLabel('');
    setPlcAllowedCategories([]);
    setPlcExcludedPageTypes('');
    setPlcExcludedArticleIds('');
    setPlacementError(null);
  };

  const editPlacement = (plc: AdPlacementConfig) => {
    setEditingPlacementId(plc.id);
    setPlcName(plc.name);
    setPlcType(plc.placementType);
    setPlcNetworkId(plc.networkId);
    setPlcUnitCode(plc.adUnitCode);
    setPlcFormat(plc.adFormat);
    setPlcSize(plc.responsiveSize);
    setPlcMinHeight(plc.minHeightPx);
    setPlcDesktop(plc.deviceVisibility.desktop);
    setPlcTablet(plc.deviceVisibility.tablet);
    setPlcMobile(plc.deviceVisibility.mobile);
    setPlcEnabled(plc.enabled);
    setPlcOrder(plc.displayOrder);
    setPlcMaxPerPage(plc.maxPerPage);
    setPlcHeadingId(plc.headingId || '');
    setPlcContainerLabel(plc.customContainerLabel || '');
    setPlcAllowedCategories(plc.allowedCategories || []);
    setPlcExcludedPageTypes((plc.excludedPageTypes || []).join(', '));
    setPlcExcludedArticleIds((plc.excludedArticleIds || []).join(', '));
    setPlacementError(null);
  };

  const handleSavePlacement = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlacementError(null);

    const targetNet = networks.find(n => n.id === plcNetworkId);
    if (!plcName.trim()) {
      setPlacementError('Placement name is required.');
      return;
    }

    if (plcEnabled) {
      if (targetNet?.provider === 'adsense' && !isValidAdSenseSlotId(plcUnitCode)) {
        setPlacementError(
          'Enabled Google AdSense placements require a valid numeric Ad Unit Slot ID (5-20 digits).'
        );
        return;
      }
      if (!isValidCustomPublisherOrUnitCode(plcUnitCode)) {
        setPlacementError('Enabled placements require a valid Ad Unit Code.');
        return;
      }
    }

    setSavingPlacement(true);
    try {
      const id =
        editingPlacementId ||
        sanitizeAdvertisingId(`plc_${plcType}_${Date.now().toString(36)}`);
      const existing = placements.find(p => p.id === id);
      const saved = await AdvertisingService.savePlacement({
        id,
        name: plcName.trim(),
        placementType: plcType,
        networkId: plcNetworkId,
        adUnitCode: plcUnitCode.trim(),
        adFormat: plcFormat,
        responsiveSize: plcSize,
        minHeightPx: plcMinHeight,
        deviceVisibility: {
          desktop: plcDesktop,
          tablet: plcTablet,
          mobile: plcMobile
        },
        enabled: plcEnabled,
        displayOrder: plcOrder,
        maxPerPage: plcMaxPerPage,
        ...(plcHeadingId.trim() ? { headingId: plcHeadingId.trim() } : {}),
        ...(plcContainerLabel.trim() ? { customContainerLabel: plcContainerLabel.trim() } : {}),
        ...(plcAllowedCategories.length > 0 ? { allowedCategories: plcAllowedCategories } : {}),
        ...(plcExcludedPageTypes.trim()
          ? {
              excludedPageTypes: plcExcludedPageTypes
                .split(',')
                .map(s => s.trim())
                .filter(Boolean)
            }
          : {}),
        ...(plcExcludedArticleIds.trim()
          ? {
              excludedArticleIds: plcExcludedArticleIds
                .split(',')
                .map(s => s.trim())
                .filter(Boolean)
            }
          : {}),
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      onNotify(`Display placement "${saved.name}" saved.`);
      resetPlacementForm(plcType);
    } catch (err) {
      setPlacementError(err instanceof Error ? err.message : 'Unable to save placement.');
    } finally {
      setSavingPlacement(false);
    }
  };

  const handleDeletePlacement = async (id: string) => {
    await AdvertisingService.deletePlacement(id);
    setConfirmDeletePlacementId(null);
    if (editingPlacementId === id) resetPlacementForm();
    onNotify('Display ad placement deleted.');
  };

  const handleSaveSettings = async (nextSettings: AdvertisingGlobalSettings) => {
    setSavingSettings(true);
    try {
      const saved = await AdvertisingService.saveSettings(nextSettings);
      setSettings(saved);
      setSettingsForm(saved);
      onNotify('Display advertising global settings saved.');
    } finally {
      setSavingSettings(false);
    }
  };

  const analyticsSummary = useMemo(
    () => computeAdvertisingAnalyticsSummary({ events, placements }),
    [events, placements]
  );

  const activeNetwork = networks.find(n => n.id === settings.activeNetworkId) || networks[0] || null;
  const enabledPlacementsCount = placements.filter(p => p.enabled).length;

  const subTabs: Array<{
    id: AdvertisingSubTab;
    label: string;
    icon: React.ReactNode;
    badge?: string | number;
  }> = [
    { id: 'overview', label: 'Overview', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'networks', label: 'Ad Networks', icon: <Globe className="w-3.5 h-3.5" />, badge: networks.length },
    { id: 'placements', label: 'Placements', icon: <Layers className="w-3.5 h-3.5" />, badge: enabledPlacementsCount },
    { id: 'settings', label: 'Global Settings', icon: <SettingsIcon className="w-3.5 h-3.5" /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'privacy', label: 'Privacy & Consent', icon: <ShieldCheck className="w-3.5 h-3.5" /> }
  ];

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="bg-white border border-stone-200 rounded-2xl p-2 flex flex-wrap gap-1.5">
        {subTabs.map(t => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              subTab === t.id
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                  subTab === t.id ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-700'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-stone-900 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-xs font-mono uppercase tracking-wider text-amber-300 font-bold">
                Display Advertising Control Plane (Phase 4)
              </div>
              <h2 className="text-xl font-serif font-bold">
                {settings.enabled
                  ? settings.previewMode
                    ? 'Advertising Enabled — Layout Preview Mode Active'
                    : 'Display Advertising Active'
                  : settings.previewMode
                    ? 'Global Ads Disabled — Admin Preview Mode Active'
                    : 'Display Advertising Paused (Kill Switch Off)'}
              </h2>
              <p className="text-xs text-stone-300 max-w-2xl leading-relaxed">
                Supports Google AdSense initially alongside verified compatible display networks. Checkout, product detail pages, /admin routes, unapproved drafts, and empty archives are hard-blocked at both router and eligibility levels.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={savingSettings}
                onClick={() =>
                  void handleSaveSettings({
                    ...settingsForm,
                    previewMode: !settings.previewMode
                  })
                }
                className="px-4 py-2.5 rounded-lg border border-stone-600 hover:border-white text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{settings.previewMode ? 'Disable Preview' : 'Enable Preview Mode'}</span>
              </button>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() =>
                  void handleSaveSettings({
                    ...settingsForm,
                    enabled: !settings.enabled
                  })
                }
                className={`px-4 py-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  settings.enabled
                    ? 'bg-rose-700 hover:bg-rose-600 text-white'
                    : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>{settings.enabled ? 'Turn Global Ads Off' : 'Enable Global Ads'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-1">
              <span className="text-[11px] font-mono uppercase text-stone-500">Active Network</span>
              <div className="text-lg font-serif font-bold text-stone-900">
                {activeNetwork?.name || 'None'}
              </div>
              <div className="text-xs font-mono text-stone-500">
                Status: {activeNetwork?.status || 'draft'} ·{' '}
                {activeNetwork?.publisherId ? activeNetwork.publisherId : 'Publisher ID unset'}
              </div>
            </div>
            <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-1">
              <span className="text-[11px] font-mono uppercase text-stone-500">Placements</span>
              <div className="text-2xl font-serif font-bold text-stone-900 tabular-nums">
                {enabledPlacementsCount} / {placements.length}
              </div>
              <div className="text-xs text-stone-500">Enabled slots across 13 surface types</div>
            </div>
            <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-1">
              <span className="text-[11px] font-mono uppercase text-stone-500">
                Consent Gating
              </span>
              <div className="text-lg font-serif font-bold text-stone-900">
                {settings.requireConsent ? 'Required Before Scripts' : 'Consent Not Required'}
              </div>
              <div className="text-xs text-stone-500">
                Fallback: {settings.allowNonPersonalizedFallback ? 'Non-personalized' : 'Strict off'}
              </div>
            </div>
            <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-1">
              <span className="text-[11px] font-mono uppercase text-stone-500">
                1st-Party Diagnostics
              </span>
              <div className="text-2xl font-serif font-bold text-stone-900 tabular-nums">
                {analyticsSummary.totalUnitsInitialized.toLocaleString()}
              </div>
              <div className="text-xs text-stone-500">
                Slot initializations (Zero-PII local telemetry)
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">Official Network Reporting &amp; Consent Notice</div>
              <p className="leading-relaxed">
                Impressions, clicks, CTR, RPM, CPC, and revenue remain{' '}
                <strong>Unavailable — Network Reporting API Not Connected</strong> until connected directly inside your AdSense or external publisher console.{' '}
                {GOOGLE_CMP_CERTIFICATION_NOTICE}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* NETWORKS */}
      {subTab === 'networks' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-base font-serif font-bold text-stone-900">
                  Configured Ad Networks
                </h3>
                <p className="text-xs text-stone-500">
                  Extensible adapter registry (AdSense + allowlisted networks)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const newId = `custom-net-${Date.now().toString(36)}`;
                  setEditingNetworkId(newId);
                  setNetName('Compatible Display Network');
                  setNetProvider('compatible');
                  setNetStatus('draft');
                  setNetPublisherId('');
                  setNetScriptUrl('https://cdn.carbonads.com/carbon.js');
                  setNetAutoAds(false);
                  setNetNpa(true);
                  setNetDescription('');
                  setPrivEmail('');
                  setPrivAdsTxt('');
                  setPrivNotes('');
                  setNetworkError(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Network</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {networks.map(net => (
                <button
                  key={net.id}
                  type="button"
                  onClick={() => void loadNetworkIntoForm(net)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                    editingNetworkId === net.id
                      ? 'bg-blue-50/70 border-blue-900'
                      : 'bg-[#FAF9F6] border-stone-200 hover:border-stone-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-stone-900">{net.name}</span>
                    <span
                      className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-semibold ${
                        net.status === 'active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : net.status === 'configured'
                            ? 'bg-blue-100 text-blue-900'
                            : net.status === 'paused'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-stone-200 text-stone-700'
                      }`}
                    >
                      {net.status}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-stone-500">
                    Provider: {net.provider} · ID: {net.id}
                  </div>
                  <div className="text-[11px] font-mono text-stone-600 truncate">
                    Publisher: {net.publisherId || '(Not configured)'}
                  </div>
                </button>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-[11px] text-stone-600 space-y-1">
              <div className="font-semibold text-stone-800">Allowlisted Script Hosts:</div>
              <div className="font-mono leading-relaxed break-words">
                {Array.from(ALLOWED_AD_SCRIPT_HOSTS).join(', ')}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSaveNetwork}
            className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-4 text-xs"
          >
            <div className="border-b border-stone-100 pb-3">
              <h3 className="text-base font-serif font-bold text-stone-900">
                Network Adapter &amp; Private Metadata
              </h3>
              <p className="text-stone-500 mt-0.5">
                Public credentials sync to <code>/advertisingNetworks</code>; admin notes and account details isolate strictly inside <code>/advertisingNetworkPrivate</code>.
              </p>
            </div>

            {networkError && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                {networkError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="font-semibold text-stone-800 block mb-1">Network ID</label>
                <input
                  type="text"
                  value={editingNetworkId}
                  onChange={e => setEditingNetworkId(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-stone-800 block mb-1">Display Name</label>
                <input
                  type="text"
                  value={netName}
                  onChange={e => setNetName(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="font-semibold text-stone-800 block mb-1">Provider Adapter</label>
                <select
                  value={netProvider}
                  onChange={e => {
                    const p = e.target.value as AdNetworkProvider;
                    setNetProvider(p);
                    if (p === 'adsense') setNetScriptUrl(OFFICIAL_ADSENSE_SCRIPT_URL);
                  }}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                >
                  <option value="adsense">Google AdSense (adsense)</option>
                  <option value="compatible">Compatible Allowlisted Network (compatible)</option>
                  <option value="custom">Custom Verified HTTPS Network (custom)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-stone-800 block mb-1">Workflow Status</label>
                <select
                  value={netStatus}
                  onChange={e => setNetStatus(e.target.value as AdNetworkStatus)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                >
                  <option value="draft">Draft (Inactive)</option>
                  <option value="configured">Configured (Ready)</option>
                  <option value="active">Active (Live Eligible)</option>
                  <option value="paused">Paused</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="font-semibold text-stone-800 block mb-1">
                  {netProvider === 'adsense' ? 'AdSense Publisher ID (ca-pub-...)' : 'Publisher / Account ID'}
                </label>
                <input
                  type="text"
                  value={netPublisherId}
                  onChange={e => setNetPublisherId(e.target.value)}
                  placeholder={netProvider === 'adsense' ? 'ca-pub-XXXXXXXXXXXXXXXX' : 'publisher-account-id'}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="font-semibold text-stone-800 block mb-1">HTTPS Script Origin</label>
                <input
                  type="url"
                  value={netScriptUrl}
                  onChange={e => setNetScriptUrl(e.target.value)}
                  readOnly={netProvider === 'adsense'}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={netAutoAds}
                  onChange={e => setNetAutoAds(e.target.checked)}
                />
                <span>Allow network Auto-Ads (when active)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={netNpa}
                  onChange={e => setNetNpa(e.target.checked)}
                />
                <span>Supports Non-Personalized Ads fallback</span>
              </label>
            </div>

            <div>
              <label className="font-semibold text-stone-800 block mb-1">Description</label>
              <input
                type="text"
                value={netDescription}
                onChange={e => setNetDescription(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>

            {/* Admin-only Private Section */}
            <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-3">
              <div className="font-semibold text-amber-950 font-mono uppercase text-[11px]">
                Private Admin Config (/advertisingNetworkPrivate/{editingNetworkId})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-stone-700 block mb-1">
                    Account Email (Admin-Only)
                  </label>
                  <input
                    type="email"
                    value={privEmail}
                    onChange={e => setPrivEmail(e.target.value)}
                    placeholder="publisher@domain.com"
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold text-stone-700 block mb-1">
                    ads.txt Reference Line
                  </label>
                  <input
                    type="text"
                    value={privAdsTxt}
                    onChange={e => setPrivAdsTxt(e.target.value)}
                    placeholder="google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0"
                    className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-stone-700 block mb-1">
                  Internal Notes (Admin-Only)
                </label>
                <textarea
                  rows={2}
                  value={privNotes}
                  onChange={e => setPrivNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingNetwork}
                className="px-5 py-2.5 bg-stone-900 hover:bg-blue-900 text-white rounded-lg font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingNetwork ? 'Saving...' : 'Save Ad Network'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PLACEMENTS */}
      {subTab === 'placements' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                <div>
                  <h3 className="text-base font-serif font-bold text-stone-900">
                    Centralized Ad Placements ({placements.length})
                  </h3>
                  <p className="text-xs text-stone-500">
                    Manage all 13 public ad slots, device targeting, and page exclusions
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => resetPlacementForm()}
                  className="px-3 py-1.5 bg-stone-900 hover:bg-blue-900 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Slot</span>
                </button>
              </div>

              {placements.length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-500 border border-dashed border-stone-200 rounded-xl">
                  No display ad placements configured yet. Create a placement on the right to start previewing slots safely.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {placements.map(plc => (
                    <div
                      key={plc.id}
                      className={`p-3.5 rounded-xl border space-y-2 ${
                        editingPlacementId === plc.id
                          ? 'bg-blue-50/70 border-blue-900'
                          : 'bg-[#FAF9F6] border-stone-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => editPlacement(plc)}
                          className="text-left flex-1 cursor-pointer"
                        >
                          <div className="font-semibold text-sm text-stone-900">{plc.name}</div>
                          <div className="text-[11px] font-mono text-stone-500">
                            {plc.placementType} · Unit: {plc.adUnitCode || '(unset)'}
                          </div>
                        </button>
                        <span
                          className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded font-semibold ${
                            plc.enabled
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-stone-200 text-stone-700'
                          }`}
                        >
                          {plc.enabled ? 'Enabled' : 'Paused'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-stone-500 font-mono">
                        <span>
                          D:{plc.deviceVisibility.desktop ? '✓' : '×'} · T:
                          {plc.deviceVisibility.tablet ? '✓' : '×'} · M:
                          {plc.deviceVisibility.mobile ? '✓' : '×'} · Min {plc.minHeightPx}px
                        </span>
                        {confirmDeletePlacementId === plc.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeletePlacement(plc.id)}
                              className="px-2 py-0.5 rounded bg-rose-700 text-white font-semibold cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePlacementId(null)}
                              className="px-2 py-0.5 rounded bg-stone-200 text-stone-700 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePlacementId(plc.id)}
                            className="p-1 text-stone-400 hover:text-rose-700 cursor-pointer"
                            title="Delete placement"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleSavePlacement}
              className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-6 space-y-4 text-xs"
            >
              <div className="border-b border-stone-100 pb-3">
                <h3 className="text-base font-serif font-bold text-stone-900">
                  {editingPlacementId ? 'Edit Ad Placement' : 'Create Ad Placement'}
                </h3>
                <p className="text-stone-500 mt-0.5">
                  Configure container sizing (CLS protection), device visibility, and content/route filters.
                </p>
              </div>

              {placementError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                  {placementError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Placement Name</label>
                  <input
                    type="text"
                    value={plcName}
                    onChange={e => setPlcName(e.target.value)}
                    placeholder="e.g., Article Mid-Content Rectangle"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Placement Slot Type</label>
                  <select
                    value={plcType}
                    onChange={e => {
                      const next = e.target.value as AdPlacementType;
                      setPlcType(next);
                      const meta = AD_PLACEMENT_TYPE_META.find(m => m.type === next);
                      if (meta) {
                        setPlcSize(meta.defaultSize);
                        setPlcMinHeight(meta.defaultMinHeightPx);
                      }
                    }}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                  >
                    {AD_PLACEMENT_TYPE_META.map(m => (
                      <option key={m.type} value={m.type}>
                        {m.label} ({m.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Ad Network</label>
                  <select
                    value={plcNetworkId}
                    onChange={e => setPlcNetworkId(e.target.value)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                  >
                    {networks.map(n => (
                      <option key={n.id} value={n.id}>
                        {n.name} ({n.provider})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Ad Unit / Slot ID</label>
                  <input
                    type="text"
                    value={plcUnitCode}
                    onChange={e => setPlcUnitCode(e.target.value)}
                    placeholder="Numeric AdSense Slot ID e.g. 1234567890"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Format</label>
                  <select
                    value={plcFormat}
                    onChange={e => setPlcFormat(e.target.value as AdPlacementFormat)}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                  >
                    <option value="auto">auto</option>
                    <option value="fluid">fluid</option>
                    <option value="rectangle">rectangle</option>
                    <option value="vertical">vertical</option>
                    <option value="horizontal">horizontal</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Container Size</label>
                  <select
                    value={plcSize}
                    onChange={e => setPlcSize(e.target.value as AdPlacementResponsiveSize)}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                  >
                    <option value="auto">auto</option>
                    <option value="responsive-banner">responsive-banner</option>
                    <option value="leaderboard">leaderboard</option>
                    <option value="rectangle">rectangle</option>
                    <option value="vertical">vertical</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Min Height (px)</label>
                  <input
                    type="number"
                    min={50}
                    max={600}
                    value={plcMinHeight}
                    onChange={e => setPlcMinHeight(Number(e.target.value) || 100)}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Display Order</label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={plcOrder}
                    onChange={e => setPlcOrder(Number(e.target.value) || 10)}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">Max / Page</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={plcMaxPerPage}
                    onChange={e => setPlcMaxPerPage(Number(e.target.value) || 1)}
                    className="w-full px-2.5 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              {plcType === 'article-after-heading' && (
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">
                    Target Heading ID (optional)
                  </label>
                  <input
                    type="text"
                    value={plcHeadingId}
                    onChange={e => setPlcHeadingId(e.target.value)}
                    placeholder="e.g., key-architecture-benchmarks"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-stone-900">
                  <input
                    type="checkbox"
                    checked={plcEnabled}
                    onChange={e => setPlcEnabled(e.target.checked)}
                  />
                  <span>Placement Enabled</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={plcDesktop}
                    onChange={e => setPlcDesktop(e.target.checked)}
                  />
                  <span>Desktop</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={plcTablet}
                    onChange={e => setPlcTablet(e.target.checked)}
                  />
                  <span>Tablet</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={plcMobile}
                    onChange={e => setPlcMobile(e.target.checked)}
                  />
                  <span>Mobile</span>
                </label>
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-stone-800">
                  Allowed Categories (leave all unchecked for all categories)
                </div>
                <div className="flex flex-wrap gap-2">
                  {categories.map(cat => {
                    const checked = plcAllowedCategories.includes(cat.name);
                    return (
                      <label
                        key={cat.slug}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-stone-200 bg-stone-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setPlcAllowedCategories(prev =>
                              checked ? prev.filter(c => c !== cat.name) : [...prev, cat.name]
                            )
                          }
                        />
                        <span>{cat.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">
                    Excluded Article IDs (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={plcExcludedArticleIds}
                    onChange={e => setPlcExcludedArticleIds(e.target.value)}
                    placeholder="art-123, art-456"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                  />
                  {articles.length > 0 && (
                    <span className="text-[10px] text-stone-500 mt-1 block">
                      {articles.length} articles in catalog
                    </span>
                  )}
                </div>
                <div>
                  <label className="font-semibold text-stone-800 block mb-1">
                    Excluded Route Types (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={plcExcludedPageTypes}
                    onChange={e => setPlcExcludedPageTypes(e.target.value)}
                    placeholder="about, contact, products"
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                {editingPlacementId && (
                  <button
                    type="button"
                    onClick={() => resetPlacementForm()}
                    className="px-4 py-2 border border-stone-200 rounded-lg text-stone-700 cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingPlacement}
                  className="px-5 py-2.5 bg-stone-900 hover:bg-blue-900 text-white rounded-lg font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingPlacement ? 'Saving...' : 'Save Placement'}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Responsive Preview Sandbox */}
          <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
              <div>
                <h3 className="text-base font-serif font-bold text-stone-900">
                  Responsive Container Layout Preview
                </h3>
                <p className="text-xs text-stone-500">
                  Simulates desktop, tablet, and mobile framing cleanly using non-live preview placeholders.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-stone-200 bg-stone-50 p-1 gap-1 text-xs">
                {(
                  [
                    { id: 'desktop', label: 'Desktop', icon: <Monitor className="w-3.5 h-3.5" /> },
                    { id: 'tablet', label: 'Tablet', icon: <Tablet className="w-3.5 h-3.5" /> },
                    { id: 'mobile', label: 'Mobile', icon: <Smartphone className="w-3.5 h-3.5" /> }
                  ] as Array<{ id: AdDeviceCategory; label: string; icon: React.ReactNode }>
                ).map(d => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setPreviewDevice(d.id)}
                    className={`px-3 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      previewDevice === d.id
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {d.icon}
                    <span>{d.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div
              className={`mx-auto border border-stone-200 rounded-xl p-4 bg-[#FAF9F6] ${
                previewDevice === 'mobile'
                  ? 'max-w-[375px]'
                  : previewDevice === 'tablet'
                    ? 'max-w-[768px]'
                    : 'w-full'
              }`}
            >
              <AdPlacement
                placement={{
                  id: editingPlacementId || 'preview-slot',
                  name: plcName || 'Sample Placement Preview',
                  placementType: plcType,
                  networkId: plcNetworkId,
                  adUnitCode: plcUnitCode || 'PREVIEW-ONLY',
                  adFormat: plcFormat,
                  responsiveSize: plcSize,
                  minHeightPx: plcMinHeight,
                  deviceVisibility: {
                    desktop: plcDesktop,
                    tablet: plcTablet,
                    mobile: plcMobile
                  },
                  enabled: plcEnabled,
                  displayOrder: plcOrder,
                  maxPerPage: plcMaxPerPage,
                  createdAt: '',
                  updatedAt: ''
                }}
                network={networks.find(n => n.id === plcNetworkId) || activeNetwork}
                mode="preview"
                deviceCategory={previewDevice}
                routeType="article"
                disclosureText={settingsForm.disclosureText}
                className="my-0!"
              />
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {subTab === 'settings' && (
        <form
          onSubmit={e => {
            e.preventDefault();
            void handleSaveSettings(settingsForm);
          }}
          className="bg-white border border-stone-200 rounded-2xl p-6 space-y-6 text-xs"
        >
          <div className="border-b border-stone-100 pb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-serif font-bold text-stone-900">
                Global Display Advertising Controls
              </h3>
              <p className="text-stone-500 mt-0.5">
                Master kill switch, route surface toggles, article density caps, and preview mode.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="px-5 py-2.5 bg-stone-900 hover:bg-blue-900 text-white rounded-lg font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingSettings ? 'Saving...' : 'Save Global Settings'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="p-4 rounded-xl border border-stone-200 bg-[#FAF9F6] flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.enabled}
                onChange={e => setSettingsForm({ ...settingsForm, enabled: e.target.checked })}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-stone-900">Master Global Advertising Enabled</div>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  When unchecked, zero live third-party ad scripts or live slots execute anywhere.
                </p>
              </div>
            </label>
            <label className="p-4 rounded-xl border border-stone-200 bg-[#FAF9F6] flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.previewMode}
                onChange={e =>
                  setSettingsForm({ ...settingsForm, previewMode: e.target.checked })
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-stone-900">Safe Admin Preview Mode</div>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Renders non-live layout placeholders cleanly without loading external ad scripts.
                </p>
              </div>
            </label>
            <div>
              <label className="font-semibold text-stone-800 block mb-1">Active Network</label>
              <select
                value={settingsForm.activeNetworkId}
                onChange={e =>
                  setSettingsForm({ ...settingsForm, activeNetworkId: e.target.value })
                }
                className="w-full px-3 py-2.5 bg-stone-50 border border-stone-200 rounded-lg"
              >
                {networks.map(n => (
                  <option key={n.id} value={n.id}>
                    {n.name} ({n.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-semibold text-stone-800 block mb-1">
                Max Ads Per Article
              </label>
              <input
                type="number"
                min={0}
                max={8}
                value={settingsForm.maxAdsPerArticle}
                onChange={e =>
                  setSettingsForm({
                    ...settingsForm,
                    maxAdsPerArticle: Number(e.target.value) || 0
                  })
                }
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-stone-800 block mb-1">
                Min Article Word Count
              </label>
              <input
                type="number"
                min={0}
                max={5000}
                value={settingsForm.minArticleWordCount}
                onChange={e =>
                  setSettingsForm({
                    ...settingsForm,
                    minArticleWordCount: Number(e.target.value) || 0
                  })
                }
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-stone-800 block mb-1">
                Disclosure Label Text
              </label>
              <input
                type="text"
                value={settingsForm.disclosureText}
                onChange={e =>
                  setSettingsForm({ ...settingsForm, disclosureText: e.target.value })
                }
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-stone-900">Device &amp; Surface Controls</div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {[
                ['defaultDesktopEnabled', 'Desktop Enabled'],
                ['defaultTabletEnabled', 'Tablet Enabled'],
                ['defaultMobileEnabled', 'Mobile Enabled'],
                ['enableHomepageAds', 'Homepage Ads'],
                ['enableArticleAds', 'Article Body Ads'],
                ['enableSidebarAds', 'Sidebar Ads'],
                ['enableCategoryAds', 'Category Archive Ads'],
                ['enableSearchAds', 'Search Archive Ads'],
                ['enableStoreAds', 'Store Catalog Ads'],
                ['enableFooterAds', 'Footer Ads']
              ].map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-stone-200 bg-stone-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean((settingsForm as any)[key])}
                    onChange={e =>
                      setSettingsForm({ ...settingsForm, [key]: e.target.checked })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        </form>
      )}

      {/* ANALYTICS */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-serif font-bold text-stone-900">
                  First-Party Advertising Diagnostics vs. External Reporting
                </h3>
                <p className="text-xs text-stone-500">
                  Zero-PII first-party diagnostics from <code>/advertisingEvents</code>. Never mixes or fabricates external network impressions, clicks, CTR, RPM, or earnings.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshEvents()}
                disabled={loadingEvents}
                className="px-3.5 py-2 border border-stone-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingEvents ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-stone-200 bg-[#FAF9F6] space-y-3">
                <div className="text-xs font-mono uppercase tracking-wider text-stone-500 font-bold">
                  Measured First-Party Telemetry
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <div className="text-[11px] text-stone-500">Eligible Pageviews</div>
                    <div className="text-xl font-serif font-bold tabular-nums">
                      {analyticsSummary.totalEligiblePageviews.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-stone-500">Render Attempts</div>
                    <div className="text-xl font-serif font-bold tabular-nums">
                      {analyticsSummary.totalRenderAttempts.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-stone-500">Units Initialized</div>
                    <div className="text-xl font-serif font-bold tabular-nums">
                      {analyticsSummary.totalUnitsInitialized.toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/70 space-y-2">
                <div className="text-xs font-mono uppercase tracking-wider text-amber-900 font-bold">
                  Official Network Reporting Metrics
                </div>
                <div className="text-sm font-semibold text-stone-900">
                  {analyticsSummary.networkReportingStatusLabel}
                </div>
                <p className="text-xs text-stone-700 leading-relaxed">
                  Verified AdSense / network Impressions, Ad Clicks, CTR, RPM, CPC, and Revenue are intentionally marked unavailable in this local CMS rather than estimated or fabricated.
                </p>
              </div>
            </div>

            {analyticsSummary.byPlacement.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-t border-stone-200">
                  <thead>
                    <tr className="text-stone-500 font-mono uppercase border-b border-stone-200">
                      <th className="py-2.5 pr-4">Placement</th>
                      <th className="py-2.5 pr-4">Slot Type</th>
                      <th className="py-2.5 pr-4">Render Attempts</th>
                      <th className="py-2.5">Units Initialized</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {analyticsSummary.byPlacement.map(row => (
                      <tr key={row.placementId}>
                        <td className="py-2.5 pr-4 font-medium text-stone-900">{row.name}</td>
                        <td className="py-2.5 pr-4 font-mono text-stone-500">{row.placementType}</td>
                        <td className="py-2.5 pr-4 font-mono tabular-nums">{row.renderAttempts}</td>
                        <td className="py-2.5 font-mono tabular-nums">{row.unitsInitialized}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRIVACY & CONSENT */}
      {subTab === 'privacy' && (
        <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5 text-xs">
          <div className="border-b border-stone-100 pb-3">
            <h3 className="text-base font-serif font-bold text-stone-900">
              Consent Gating, Non-Personalized Fallback &amp; Regulatory Honesty
            </h3>
            <p className="text-stone-500 mt-0.5">
              Controls how reader consent affects third-party display ad script injection.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              <span>Regulatory Compliance Requirement (EEA, UK &amp; Switzerland)</span>
            </div>
            <p className="leading-relaxed">{GOOGLE_CMP_CERTIFICATION_NOTICE}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="p-4 rounded-xl border border-stone-200 bg-[#FAF9F6] flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.requireConsent}
                onChange={e =>
                  setSettingsForm({ ...settingsForm, requireConsent: e.target.checked })
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-stone-900">
                  Require Reader Consent Before Ad Scripts
                </div>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Blocks AdSense and compatible third-party scripts until reader status is granted.
                </p>
              </div>
            </label>
            <label className="p-4 rounded-xl border border-stone-200 bg-[#FAF9F6] flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settingsForm.allowNonPersonalizedFallback}
                onChange={e =>
                  setSettingsForm({
                    ...settingsForm,
                    allowNonPersonalizedFallback: e.target.checked
                  })
                }
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold text-stone-900">
                  Non-Personalized Ads Option
                </div>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  Passes <code>requestNonPersonalizedAds = 1</code> when non-personalized mode is chosen.
                </p>
              </div>
            </label>
          </div>

          <div className="space-y-3">
            <div>
              <label className="font-semibold text-stone-800 block mb-1">
                Consent Banner Title
              </label>
              <input
                type="text"
                value={settingsForm.consentBannerTitle}
                onChange={e =>
                  setSettingsForm({ ...settingsForm, consentBannerTitle: e.target.value })
                }
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
            <div>
              <label className="font-semibold text-stone-800 block mb-1">
                Consent Banner Copy
              </label>
              <textarea
                rows={2}
                value={settingsForm.consentBannerText}
                onChange={e =>
                  setSettingsForm({ ...settingsForm, consentBannerText: e.target.value })
                }
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
              <CheckCircle2 className="w-4 h-4" />
              <span>Footer &ldquo;Ad &amp; Privacy Choices&rdquo; link and /privacy panel stay active.</span>
            </div>
            <button
              type="button"
              disabled={savingSettings}
              onClick={() => void handleSaveSettings(settingsForm)}
              className="px-5 py-2.5 bg-stone-900 hover:bg-blue-900 text-white rounded-lg font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Consent Settings</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
