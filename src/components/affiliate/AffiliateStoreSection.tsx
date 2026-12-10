import React, { useMemo, useState } from 'react';
import { ExternalLink, Search, Sparkles } from 'lucide-react';
import type {
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct
} from '../../types/affiliate';
import {
  buildAffiliateProductPath,
  filterPublicStoreAffiliateProducts,
  formatAffiliatePrice
} from '../../utils/affiliateSecurity';
import { AffiliateTemplateDisplay } from './AffiliateTemplates';
import { AffiliateDisclosureNotice } from './AffiliateDisclosureNotice';
import { Link } from '../../utils/router';

interface AffiliateStoreSectionProps {
  products: AffiliateProduct[];
  offers: AffiliateOffer[];
  platforms: AffiliatePlatform[];
  settings: AffiliateGlobalSettings;
  onSelectAffiliateProduct?: (slug: string) => void;
}

export const AffiliateStoreSection: React.FC<AffiliateStoreSectionProps> = ({
  products,
  offers,
  platforms,
  settings,
  onSelectAffiliateProduct
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const storeBundles = useMemo(
    () => filterPublicStoreAffiliateProducts(products, offers, platforms, settings),
    [products, offers, platforms, settings]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    storeBundles.forEach(({ product }) => {
      product.categories.forEach(c => {
        if (c) set.add(c);
      });
    });
    return Array.from(set).sort();
  }, [storeBundles]);

  const featuredBundles = useMemo(
    () => storeBundles.filter(({ product }) => product.featured),
    [storeBundles]
  );

  const recentlyAdded = useMemo(
    () =>
      [...storeBundles]
        .sort((a, b) => Date.parse(b.product.createdAt) - Date.parse(a.product.createdAt))
        .slice(0, 4),
    [storeBundles]
  );

  const filteredBundles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return storeBundles.filter(({ product }) => {
      if (selectedCategory !== 'all' && !product.categories.includes(selectedCategory)) {
        return false;
      }
      if (q) {
        const hay = `${product.title} ${product.shortDescription} ${product.categories.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [storeBundles, searchQuery, selectedCategory]);

  if (storeBundles.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Recommended Products and Partner Offers"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 pt-4 space-y-10"
    >
      <div className="border-t border-stone-200 pt-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2.5 max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-blue-900 font-semibold">
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Curated Partner Gear · External Marketplace Offers</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-serif font-bold text-stone-900 tracking-tight">
            {settings.defaultRecommendationLabel || 'Recommended Gear & Tools'}
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Independently selected books, workstation hardware, and field equipment available directly through verified external retail partners. Separate from EIRVAN&apos;s own instant digital downloads above.
          </p>
        </div>

        {/* Search & Category Controls */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search partner picks..."
              aria-label="Search recommended affiliate products"
              className="pl-8 pr-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-blue-900 w-52"
            />
          </div>

          {categories.length > 0 && (
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              aria-label="Filter affiliate products by category"
              className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-blue-900"
            >
              <option value="all">All Categories ({storeBundles.length})</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Disclosure Banner */}
      <AffiliateDisclosureNotice text={settings.affiliateDisclosureText} />

      {/* Featured Spotlight Shelf (when no active search/filter) */}
      {!searchQuery.trim() && selectedCategory === 'all' && featuredBundles.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-stone-500">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
            <span>Featured Recommendations</span>
          </div>
          <AffiliateTemplateDisplay
            items={featuredBundles.slice(0, 2)}
            template="featured-spotlight"
            settings={settings}
            recommendationLabel="Featured Selection"
            source="store"
            onSelectProductDetail={onSelectAffiliateProduct}
          />
        </div>
      )}

      {/* Main Affiliate Store Catalog */}
      {filteredBundles.length === 0 ? (
        <div className="p-10 text-center bg-white border border-stone-200 rounded-2xl space-y-3">
          <p className="text-sm text-stone-600">
            No recommended affiliate products match your current filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('all');
            }}
            className="px-4 py-2 bg-stone-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <AffiliateTemplateDisplay
          items={filteredBundles}
          template={settings.defaultStoreTemplate}
          settings={settings}
          recommendationLabel={settings.defaultRecommendationLabel}
          source="store"
          onSelectProductDetail={onSelectAffiliateProduct}
        />
      )}

      {/* Recently Added Strip */}
      {recentlyAdded.length > 1 && !searchQuery.trim() && selectedCategory === 'all' && (
        <div className="border-t border-stone-200 pt-8 space-y-4">
          <div className="text-xs font-mono uppercase tracking-wider text-stone-500">
            Recently Added Recommendations
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {recentlyAdded.map(({ product, offers: prodOffers }) => {
              const firstPrice = prodOffers[0]?.offer.currentPrice ?? product.displayPrice;
              const firstCurrency = prodOffers[0]?.offer.currency || product.currency;
              const priceLabel = settings.showPrices
                ? formatAffiliatePrice(firstPrice, firstCurrency)
                : null;
              const detailHref = buildAffiliateProductPath(product.slug);

              return (
                <Link
                  key={`recent-${product.id}`}
                  href={detailHref}
                  onClick={e => {
                    if (onSelectAffiliateProduct) {
                      e.preventDefault();
                      onSelectAffiliateProduct(product.slug);
                    }
                  }}
                  className="p-4 bg-white border border-stone-200 hover:border-blue-900 rounded-xl transition-colors flex flex-col justify-between gap-2"
                >
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-stone-500">
                      {product.categories[0] || 'Recommendation'}
                    </span>
                    <h3 className="text-sm font-serif font-bold text-stone-900 line-clamp-2">
                      {product.title}
                    </h3>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-stone-100">
                    <span className="font-mono text-stone-500 tabular-nums">
                      {prodOffers.length} {prodOffers.length === 1 ? 'offer' : 'offers'}
                    </span>
                    {priceLabel && (
                      <span className="font-semibold text-stone-900 tabular-nums">{priceLabel}</span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
