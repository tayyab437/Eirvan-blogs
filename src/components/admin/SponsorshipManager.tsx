import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Building2,
  Inbox,
  LayoutGrid,
  Megaphone,
  Package,
  Settings as SettingsIcon
} from 'lucide-react';
import type { Article, CategoryHubConfig, MediaAsset } from '../../types/blog';
import type { AffiliateProduct } from '../../types/affiliate';
import type {
  Advertiser,
  SponsoredPlacement,
  SponsoredProduct,
  SponsorshipCampaign,
  SponsorshipDeal,
  SponsorshipEvent,
  SponsorshipGlobalSettings,
  SponsorshipInquiry
} from '../../types/sponsorship';
import { DEFAULT_SPONSORSHIP_SETTINGS } from '../../data/sponsorshipDefaults';
import { SponsorshipService } from '../../services/sponsorship-service';
import { AffiliateService } from '../../services/affiliate-service';
import { AdvertisersManager } from './AdvertisersManager';
import { SponsorshipCampaignsEditor } from './SponsorshipCampaignsEditor';
import { SponsoredProductsEditor } from './SponsoredProductsEditor';
import { SponsorshipPlacementsManager } from './SponsorshipPlacementsManager';
import { SponsorshipAnalyticsView } from './SponsorshipAnalyticsView';
import { SponsorshipDealsManager } from './SponsorshipDealsManager';
import { SponsorshipInquiriesManager } from './SponsorshipInquiriesManager';
import { SponsorshipSettingsPanel } from './SponsorshipSettingsPanel';

interface SponsorshipManagerProps {
  articles: Article[];
  categories: CategoryHubConfig[];
  mediaAssets: MediaAsset[];
  onMediaUploaded?: (asset: MediaAsset) => void;
  onNotify: (msg: string) => void;
}

type SponsorshipSubTab =
  | 'campaigns'
  | 'advertisers'
  | 'placements'
  | 'products'
  | 'analytics'
  | 'deals'
  | 'inquiries'
  | 'settings';

export const SponsorshipManager: React.FC<SponsorshipManagerProps> = ({
  articles,
  categories,
  mediaAssets,
  onMediaUploaded,
  onNotify
}) => {
  const [subTab, setSubTab] = useState<SponsorshipSubTab>('campaigns');
  const [advertisers, setAdvertisers] = useState<Advertiser[]>([]);
  const [campaigns, setCampaigns] = useState<SponsorshipCampaign[]>([]);
  const [products, setProducts] = useState<SponsoredProduct[]>([]);
  const [placements, setPlacements] = useState<SponsoredPlacement[]>([]);
  const [deals, setDeals] = useState<SponsorshipDeal[]>([]);
  const [inquiries, setInquiries] = useState<SponsorshipInquiry[]>([]);
  const [events, setEvents] = useState<SponsorshipEvent[]>([]);
  const [settings, setSettings] = useState<SponsorshipGlobalSettings>(DEFAULT_SPONSORSHIP_SETTINGS);
  const [affiliateProducts, setAffiliateProducts] = useState<AffiliateProduct[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

  const refreshEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const list = await SponsorshipService.fetchEvents();
      setEvents(list);
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    const unsubAdv = SponsorshipService.subscribeAdvertisers(setAdvertisers);
    const unsubCamp = SponsorshipService.subscribeCampaigns(setCampaigns);
    const unsubProd = SponsorshipService.subscribeSponsoredProducts(setProducts);
    const unsubPlc = SponsorshipService.subscribePlacements(setPlacements);
    const unsubDeals = SponsorshipService.subscribeDeals(setDeals);
    const unsubInq = SponsorshipService.subscribeInquiries(setInquiries);
    const unsubSet = SponsorshipService.subscribeSettings(setSettings);
    const unsubAff = AffiliateService.subscribeProducts(setAffiliateProducts);
    void refreshEvents();

    return () => {
      unsubAdv();
      unsubCamp();
      unsubProd();
      unsubPlc();
      unsubDeals();
      unsubInq();
      unsubSet();
      unsubAff();
    };
  }, [refreshEvents]);

  const unreadInquiries = inquiries.filter(i => i.status === 'new').length;
  const activeCampaignsCount = campaigns.filter(c => c.status === 'active').length;

  const tabs: Array<{
    id: SponsorshipSubTab;
    label: string;
    icon: React.ReactNode;
    badge?: string | number;
  }> = [
    { id: 'campaigns', label: 'Campaigns', icon: <Megaphone className="w-3.5 h-3.5" />, badge: activeCampaignsCount },
    { id: 'advertisers', label: 'Advertisers', icon: <Building2 className="w-3.5 h-3.5" />, badge: advertisers.length },
    { id: 'placements', label: 'Placements', icon: <LayoutGrid className="w-3.5 h-3.5" />, badge: placements.length },
    { id: 'products', label: 'Sponsored Products', icon: <Package className="w-3.5 h-3.5" />, badge: products.length },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'deals', label: 'Commercial Deals', icon: <Briefcase className="w-3.5 h-3.5" />, badge: deals.length },
    { id: 'inquiries', label: 'Inquiries', icon: <Inbox className="w-3.5 h-3.5" />, badge: unreadInquiries > 0 ? `${unreadInquiries} new` : inquiries.length },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon className="w-3.5 h-3.5" /> }
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-stone-200 rounded-2xl p-2 flex flex-wrap gap-1.5">
        {tabs.map(t => (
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
                  subTab === t.id
                    ? 'bg-white/20 text-white'
                    : 'bg-stone-100 text-stone-700'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {subTab === 'campaigns' && (
        <SponsorshipCampaignsEditor
          campaigns={campaigns}
          advertisers={advertisers}
          articles={articles}
          products={products}
          placements={placements}
          onNotify={onNotify}
        />
      )}

      {subTab === 'advertisers' && (
        <AdvertisersManager
          advertisers={advertisers}
          campaigns={campaigns}
          events={events}
          mediaAssets={mediaAssets}
          onMediaUploaded={onMediaUploaded}
          onNotify={onNotify}
        />
      )}

      {subTab === 'placements' && (
        <SponsorshipPlacementsManager
          placements={placements}
          campaigns={campaigns}
          products={products}
          articles={articles}
          categories={categories}
          settings={settings}
          onNotify={onNotify}
        />
      )}

      {subTab === 'products' && (
        <SponsoredProductsEditor
          products={products}
          campaigns={campaigns}
          affiliateProducts={affiliateProducts}
          categories={categories}
          mediaAssets={mediaAssets}
          onMediaUploaded={onMediaUploaded}
          onNotify={onNotify}
        />
      )}

      {subTab === 'analytics' && (
        <SponsorshipAnalyticsView
          events={events}
          campaigns={campaigns}
          placements={placements}
          advertisers={advertisers}
          loading={loadingEvents}
          onRefresh={refreshEvents}
        />
      )}

      {subTab === 'deals' && (
        <SponsorshipDealsManager
          deals={deals}
          advertisers={advertisers}
          campaigns={campaigns}
          onNotify={onNotify}
        />
      )}

      {subTab === 'inquiries' && (
        <SponsorshipInquiriesManager inquiries={inquiries} onNotify={onNotify} />
      )}

      {subTab === 'settings' && (
        <SponsorshipSettingsPanel settings={settings} onNotify={onNotify} />
      )}
    </div>
  );
};
