import React from 'react';
import type { PublicSponsorshipBundle } from '../../types/sponsorship';
import {
  isSponsoredProductCurrentlyEligible,
  selectActivePlacementsForSlot
} from '../../utils/sponsorshipSecurity';
import { SponsoredPlacementCard } from './SponsoredPlacementCard';

interface SponsoredStoreSectionProps {
  bundle: PublicSponsorshipBundle;
  variant: 'featured' | 'catalog';
  selectedCategory?: string;
}

export const SponsoredStoreSection: React.FC<SponsoredStoreSectionProps> = ({
  bundle,
  variant,
  selectedCategory
}) => {
  const { settings, campaigns, placements, sponsoredProducts } = bundle;
  if (!settings.enableStorePlacements) return null;

  const slot = variant === 'featured' ? 'store-featured' : 'store-category';
  const activePlacements = selectActivePlacementsForSlot({
    placements,
    campaigns,
    slot,
    category: selectedCategory,
    settings
  });

  const campaignMap = new Map(campaigns.map(c => [c.id, c]));
  const eligibleProducts =
    variant === 'catalog'
      ? sponsoredProducts.filter(
          sp =>
            sp.placementSlots.includes('store-category') &&
            isSponsoredProductCurrentlyEligible(sp, campaignMap, Date.now(), settings) &&
            (!selectedCategory ||
              selectedCategory === 'all' ||
              !sp.category ||
              sp.category.toLowerCase() === selectedCategory.toLowerCase())
        )
      : sponsoredProducts.filter(
          sp =>
            sp.placementSlots.includes('store-featured') &&
            isSponsoredProductCurrentlyEligible(sp, campaignMap, Date.now(), settings)
        );

  const coveredProductIds = new Set(
    activePlacements.map(p => p.sponsoredProductId).filter(Boolean)
  );
  const standaloneProducts = eligibleProducts.filter(sp => !coveredProductIds.has(sp.id));

  if (activePlacements.length === 0 && standaloneProducts.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={variant === 'featured' ? 'Featured Store Sponsors' : 'Sponsored Store Partners'}
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-stone-200 pb-3">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-widest text-amber-900 font-semibold block">
            {settings.defaultSponsoredLabel} · Commercial Showcase
          </span>
          <h2 className="text-xl font-serif font-bold text-stone-900 mt-0.5">
            {variant === 'featured'
              ? settings.defaultStorePromoHeadline
              : 'Sponsored Partner Solutions'}
          </h2>
        </div>
        <p className="text-xs text-stone-500 max-w-md">
          {settings.defaultDisclosureText}
        </p>
      </div>

      <div className="space-y-4">
        {activePlacements.map(plc => {
          const linkedProduct = plc.sponsoredProductId
            ? sponsoredProducts.find(sp => sp.id === plc.sponsoredProductId)
            : undefined;
          return (
            <SponsoredPlacementCard
              key={plc.id}
              placement={plc}
              product={linkedProduct}
              campaign={campaignMap.get(plc.campaignId)}
              settings={settings}
              source="store"
            />
          );
        })}

        {standaloneProducts.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {standaloneProducts.map(sp => (
              <SponsoredPlacementCard
                key={sp.id}
                product={sp}
                campaign={campaignMap.get(sp.campaignId)}
                settings={settings}
                source="store"
                className="my-0!"
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
