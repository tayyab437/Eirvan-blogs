import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Globe,
  PackageCheck,
  Sliders
} from 'lucide-react';
import type { Article, CategoryHubConfig, MediaAsset } from '../../types/blog';
import type {
  AffiliateClickEvent,
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct
} from '../../types/affiliate';
import { DEFAULT_AFFILIATE_SETTINGS } from '../../data/affiliateDefaults';
import { AffiliateService } from '../../services/affiliate-service';
import { AffiliateProductsEditor } from './AffiliateProductsEditor';
import { AffiliatePlatformsManager } from './AffiliatePlatformsManager';
import { AffiliateSettingsPanel } from './AffiliateSettingsPanel';
import { AffiliateAnalyticsView } from './AffiliateAnalyticsView';

interface AffiliateManagerProps {
  articles: Article[];
  categories: CategoryHubConfig[];
  mediaAssets: MediaAsset[];
  onMediaUploaded?: (asset: MediaAsset) => void;
  onNotify: (msg: string) => void;
}

export const AffiliateManager: React.FC<AffiliateManagerProps> = ({
  articles,
  categories,
  mediaAssets,
  onMediaUploaded,
  onNotify
}) => {
  const [subTab, setSubTab] = useState<'products' | 'platforms' | 'analytics' | 'settings'>('products');
  const [products, setProducts] = useState<AffiliateProduct[]>([]);
  const [offers, setOffers] = useState<AffiliateOffer[]>([]);
  const [platforms, setPlatforms] = useState<AffiliatePlatform[]>([]);
  const [settings, setSettings] = useState<AffiliateGlobalSettings>(DEFAULT_AFFILIATE_SETTINGS);
  const [clicks, setClicks] = useState<AffiliateClickEvent[]>([]);
  const [loadingClicks, setLoadingClicks] = useState(false);

  useEffect(() => {
    const unsubProducts = AffiliateService.subscribeProducts(setProducts);
    const unsubOffers = AffiliateService.subscribeOffers(setOffers);
    const unsubPlatforms = AffiliateService.subscribePlatforms(setPlatforms);
    const unsubSettings = AffiliateService.subscribeSettings(setSettings);
    return () => {
      unsubProducts();
      unsubOffers();
      unsubPlatforms();
      unsubSettings();
    };
  }, []);

  const loadClicks = async () => {
    setLoadingClicks(true);
    try {
      const rows = await AffiliateService.fetchClicks(1000);
      setClicks(rows);
    } finally {
      setLoadingClicks(false);
    }
  };

  useEffect(() => {
    if (subTab === 'analytics') {
      void loadClicks();
    }
  }, [subTab]);

  const navItems: Array<{
    id: typeof subTab;
    label: string;
    badge?: string | number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'products',
      label: 'Affiliate Products & Offers',
      badge: products.length,
      icon: <PackageCheck className="w-3.5 h-3.5" />
    },
    {
      id: 'platforms',
      label: 'Marketplaces & Auto-Detect',
      badge: platforms.length,
      icon: <Globe className="w-3.5 h-3.5" />
    },
    {
      id: 'analytics',
      label: 'Click Analytics',
      icon: <BarChart3 className="w-3.5 h-3.5" />
    },
    {
      id: 'settings',
      label: 'Global Display Settings',
      icon: <Sliders className="w-3.5 h-3.5" />
    }
  ];

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-2xl bg-white border border-stone-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider text-blue-900 font-semibold block">
            Phase 2 Monetization · Affiliate System
          </span>
          <h2 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
            Affiliate Products, Marketplaces &amp; Article Placements
          </h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {navItems.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer border ${
                subTab === item.id
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-[#FAF9F6] text-stone-700 border-stone-200 hover:border-stone-400'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    subTab === item.id ? 'bg-white/20 text-white' : 'bg-stone-200 text-stone-700'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'products' && (
        <AffiliateProductsEditor
          products={products}
          offers={offers}
          platforms={platforms}
          settings={settings}
          articles={articles}
          categories={categories}
          mediaAssets={mediaAssets}
          onMediaUploaded={onMediaUploaded}
          onNotify={onNotify}
        />
      )}

      {subTab === 'platforms' && (
        <AffiliatePlatformsManager platforms={platforms} onNotify={onNotify} />
      )}

      {subTab === 'analytics' && (
        <AffiliateAnalyticsView
          clicks={clicks}
          products={products}
          platforms={platforms}
          articles={articles}
          loading={loadingClicks}
          onRefresh={loadClicks}
        />
      )}

      {subTab === 'settings' && (
        <AffiliateSettingsPanel settings={settings} onNotify={onNotify} />
      )}
    </div>
  );
};
