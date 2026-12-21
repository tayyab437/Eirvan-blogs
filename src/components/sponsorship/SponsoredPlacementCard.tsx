import React, { useEffect, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type {
  SponsoredPlacement,
  SponsoredProduct,
  SponsorshipCampaign,
  SponsorshipCardStyle,
  SponsorshipEventSource,
  SponsorshipGlobalSettings
} from '../../types/sponsorship';
import { DEFAULT_SPONSORSHIP_SETTINGS } from '../../data/sponsorshipDefaults';
import {
  resolveSponsoredCardStyle,
  resolveSponsoredDisclosureLabel
} from '../../utils/sponsorshipSecurity';
import { trackSponsorshipEventRest } from '../../services/firestore-rest';
import { SponsoredBadge } from './SponsoredBadge';

interface SponsoredPlacementCardProps {
  placement?: SponsoredPlacement;
  product?: SponsoredProduct;
  campaign?: SponsorshipCampaign;
  settings?: SponsorshipGlobalSettings;
  articleId?: string;
  source: SponsorshipEventSource;
  styleOverride?: SponsorshipCardStyle;
  forceMobilePreview?: boolean;
  disableTracking?: boolean;
  className?: string;
}

export const SponsoredPlacementCard: React.FC<SponsoredPlacementCardProps> = ({
  placement,
  product,
  campaign,
  settings = DEFAULT_SPONSORSHIP_SETTINGS,
  articleId,
  source,
  styleOverride,
  forceMobilePreview = false,
  disableTracking = false,
  className = ''
}) => {
  const cardRef = useRef<HTMLElement | null>(null);
  const impressionSentRef = useRef(false);

  const campaignId = placement?.campaignId || product?.campaignId || campaign?.id || '';
  const advertiserId = placement?.advertiserId || product?.advertiserId || campaign?.advertiserId || '';
  const advertiserName =
    placement?.advertiserName || product?.advertiserName || campaign?.advertiserName || 'Sponsor';
  const brandLogoUrl =
    placement?.brandLogoUrl || product?.brandLogoUrl || campaign?.brandLogoUrl;
  const headline = placement?.headline || product?.title || campaign?.title || '';
  const summary = placement?.summary || product?.shortDescription || campaign?.objective || '';
  const ctaText = placement?.ctaText || product?.ctaText || 'Learn More';
  const imageUrl = placement?.imageUrl || product?.imageUrl;
  const targetUrl = placement?.targetUrl || product?.targetUrl || campaign?.targetUrl || '';
  const placementId = placement?.id;
  const placementSlot = placement?.slot;
  const sponsoredProductId = product?.id || placement?.sponsoredProductId;

  const isDualAffiliate = Boolean(product?.linkedAffiliateProductId);
  const disclosureLabel = resolveSponsoredDisclosureLabel({
    explicitOverride: placement?.disclosureLabelOverride || product?.disclosureLabel,
    campaignDisclosure: campaign?.disclosureLabel,
    defaultLabel: settings.defaultSponsoredLabel
  });

  const effectiveStyle: SponsorshipCardStyle =
    styleOverride ||
    resolveSponsoredCardStyle({
      placement: placement || (product ? { cardStyleOverride: 'product-spotlight' } : null),
      campaign,
      settings
    });

  useEffect(() => {
    if (disableTracking || !campaignId || impressionSentRef.current) return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      impressionSentRef.current = true;
      void trackSponsorshipEventRest({
        eventType: 'impression',
        campaignId,
        advertiserId,
        placementId,
        placementSlot,
        articleId,
        sponsoredProductId,
        source
      });
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting) && !impressionSentRef.current) {
          impressionSentRef.current = true;
          observer.disconnect();
          void trackSponsorshipEventRest({
            eventType: 'impression',
            campaignId,
            advertiserId,
            placementId,
            placementSlot,
            articleId,
            sponsoredProductId,
            source
          });
        }
      },
      { threshold: 0.35 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [
    disableTracking,
    campaignId,
    advertiserId,
    placementId,
    placementSlot,
    articleId,
    sponsoredProductId,
    source
  ]);

  if (!headline || !targetUrl) return null;

  const trackEndpoint =
    typeof window !== 'undefined' && import.meta.env.DEV
      ? '/api/sponsorship-go'
      : '/api/sponsorship-track.php';

  const params = new URLSearchParams();
  if (campaignId) params.set('campaignId', campaignId);
  if (placementId) params.set('placementId', placementId);
  if (sponsoredProductId) params.set('sponsoredProductId', sponsoredProductId);
  if (placementSlot) params.set('placementSlot', placementSlot);
  if (articleId) params.set('articleId', articleId);
  params.set('eventType', sponsoredProductId && !placementId ? 'product_click' : 'click');
  params.set('source', source);
  params.set('mode', 'go');

  const href = disableTracking ? targetUrl : `${trackEndpoint}?${params.toString()}`;

  const handleLinkClick = () => {
    if (disableTracking || !campaignId) return;
    void trackSponsorshipEventRest({
      eventType: sponsoredProductId && !placementId ? 'product_click' : 'click',
      campaignId,
      advertiserId,
      placementId,
      placementSlot,
      articleId,
      sponsoredProductId,
      source
    });
  };

  const compactMobile = settings.mobileDisplayMode === 'compact';

  if (effectiveStyle === 'native-briefing') {
    return (
      <aside
        ref={cardRef}
        aria-label={`${disclosureLabel} placement from ${advertiserName}`}
        className={`my-6 rounded-xl border border-stone-200 bg-[#FAF9F6] p-5 sm:p-6 ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <SponsoredBadge
              label={disclosureLabel}
              secondaryLabel={isDualAffiliate ? 'Affiliate Link' : undefined}
            />
            <span className="text-xs font-medium text-stone-600">
              Partner: <strong className="text-stone-900">{advertiserName}</strong>
            </span>
          </div>
          {brandLogoUrl && (
            <img
              src={brandLogoUrl}
              alt={`${advertiserName} logo`}
              loading="lazy"
              className="h-6 w-auto max-w-[100px] object-contain opacity-90"
            />
          )}
        </div>

        <div
          className={`flex gap-4 ${
            forceMobilePreview
              ? 'flex-col'
              : compactMobile
                ? 'flex-col sm:flex-row sm:items-center'
                : 'flex-col sm:flex-row sm:items-start'
          }`}
        >
          {imageUrl && (
            <div
              className={`shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white ${
                forceMobilePreview ? 'w-full h-36' : 'w-full sm:w-32 h-36 sm:h-24'
              }`}
            >
              <img
                src={imageUrl}
                alt={headline}
                loading="lazy"
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <div className="flex-1 min-w-0 space-y-2">
            <h3 className="text-base sm:text-lg font-serif font-bold text-stone-900 leading-snug">
              {headline}
            </h3>
            {summary && (
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">{summary}</p>
            )}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={handleLinkClick}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold transition-colors"
              >
                <span>{ctaText}</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <span className="text-[11px] font-medium text-stone-700 dark:text-stone-300">
                Editorial separation preserved
              </span>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  if (effectiveStyle === 'store-banner') {
    return (
      <aside
        ref={cardRef}
        aria-label={`${disclosureLabel} showcase from ${advertiserName}`}
        className={`rounded-2xl border border-stone-200 bg-white p-6 sm:p-7 shadow-xs ${className}`}
      >
        <div
          className={`flex gap-6 ${
            forceMobilePreview
              ? 'flex-col'
              : 'flex-col md:flex-row md:items-center justify-between'
          }`}
        >
          <div className="flex items-start gap-4 flex-1 min-w-0">
            {imageUrl && (
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border border-stone-200 bg-stone-50 shrink-0">
                <img
                  src={imageUrl}
                  alt={headline}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <SponsoredBadge
                  label={disclosureLabel}
                  secondaryLabel={isDualAffiliate ? 'Affiliate Link' : undefined}
                />
                {brandLogoUrl && (
                  <img
                    src={brandLogoUrl}
                    alt={`${advertiserName} logo`}
                    loading="lazy"
                    className="h-5 w-auto max-w-[90px] object-contain"
                  />
                )}
                <span className="text-xs font-medium text-stone-600">{advertiserName}</span>
              </div>
              <h3 className="text-lg sm:text-xl font-serif font-bold text-stone-900 leading-tight">
                {headline}
              </h3>
              {summary && (
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed max-w-2xl">
                  {summary}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-start md:items-end gap-2">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer sponsored"
              onClick={handleLinkClick}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <span>{ctaText}</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <span className="text-[11px] font-mono font-medium text-stone-700 dark:text-stone-300">
              Paid Partner Placement
            </span>
          </div>
        </div>
      </aside>
    );
  }

  // Default: promotional-card / product-spotlight
  return (
    <aside
      ref={cardRef}
      aria-label={`${disclosureLabel} placement from ${advertiserName}`}
      className={`my-6 rounded-2xl border border-stone-200 bg-white overflow-hidden shadow-xs ${className}`}
    >
      <div className="px-5 py-3 border-b border-stone-100 bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <SponsoredBadge
            label={disclosureLabel}
            secondaryLabel={isDualAffiliate ? 'Affiliate Link' : undefined}
          />
          <span className="text-xs font-medium text-stone-700">
            By <strong className="text-stone-900">{advertiserName}</strong>
          </span>
        </div>
        {brandLogoUrl && (
          <img
            src={brandLogoUrl}
            alt={`${advertiserName} logo`}
            loading="lazy"
            className="h-5 w-auto max-w-[100px] object-contain"
          />
        )}
      </div>

      <div
        className={`p-5 sm:p-6 flex gap-5 ${
          forceMobilePreview ? 'flex-col' : 'flex-col sm:flex-row sm:items-center'
        }`}
      >
        {imageUrl && (
          <div
            className={`shrink-0 rounded-xl overflow-hidden border border-stone-200 bg-stone-50 ${
              forceMobilePreview ? 'w-full h-44' : 'w-full sm:w-44 h-44 sm:h-32'
            }`}
          >
            <img
              src={imageUrl}
              alt={headline}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div className="flex-1 min-w-0 space-y-2.5">
          <h3 className="text-lg sm:text-xl font-serif font-bold text-stone-900 leading-snug">
            {headline}
          </h3>
          {summary && (
            <p className="text-sm text-stone-600 leading-relaxed">{summary}</p>
          )}
          <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer sponsored"
              onClick={handleLinkClick}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-blue-900 hover:bg-stone-900 text-white text-xs font-semibold transition-colors"
            >
              <span>{ctaText}</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            {isDualAffiliate && (
              <span className="text-[11px] font-medium text-stone-700 dark:text-stone-300">
                Sponsored placement &amp; affiliate link
              </span>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};
