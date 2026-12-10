import React, { useState } from 'react';
import {
  Check,
  ExternalLink,
  ImageOff,
  Star,
  Store as StoreIcon
} from 'lucide-react';
import type {
  AffiliateClickSource,
  AffiliateGlobalSettings,
  AffiliateProductWithOffers,
  AffiliateResolvedOffer,
  AffiliateTemplateId
} from '../../types/affiliate';
import {
  buildAffiliateOutboundHref,
  buildAffiliateProductPath,
  formatAffiliatePrice,
  getEffectiveOfferOriginalPrice
} from '../../utils/affiliateSecurity';
import { Link } from '../../utils/router';

export interface AffiliateTemplateRenderProps {
  items: AffiliateProductWithOffers[];
  template: AffiliateTemplateId;
  settings: AffiliateGlobalSettings;
  recommendationLabel?: string;
  source: AffiliateClickSource;
  articleId?: string;
  placement?: string;
  isPreview?: boolean;
  onSelectProductDetail?: (slug: string) => void;
}

const ProductPhoto: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-stone-100 text-stone-400 ${className}`}
        aria-label={alt}
      >
        <ImageOff className="w-6 h-6 mb-1" aria-hidden="true" />
        <span className="text-[10px] font-mono uppercase tracking-wider">No Image</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

const PlatformBadge: React.FC<{
  resolved: AffiliateResolvedOffer;
  settings: AffiliateGlobalSettings;
}> = ({ resolved, settings }) => {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      {settings.showMarketplaceLogos && resolved.platformLogoUrl && !logoFailed ? (
        <img
          src={resolved.platformLogoUrl}
          alt={resolved.displayPlatformName}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setLogoFailed(true)}
          className="w-4 h-4 object-contain shrink-0 rounded-xs"
        />
      ) : (
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: resolved.accentColor }}
          aria-hidden="true"
        />
      )}
      {settings.showMarketplaceNames && (
        <span className="text-xs font-semibold text-stone-900 truncate">
          {resolved.displayPlatformName}
        </span>
      )}
    </span>
  );
};

const OfferPriceReadout: React.FC<{
  currentPrice?: number;
  originalPrice?: number;
  currency: string;
  settings: AffiliateGlobalSettings;
  align?: 'left' | 'right';
}> = ({ currentPrice, originalPrice, currency, settings, align = 'left' }) => {
  if (!settings.showPrices) return null;
  const formattedCurrent = formatAffiliatePrice(currentPrice, currency);
  const validOrig = settings.showOriginalPrices
    ? getEffectiveOfferOriginalPrice(currentPrice, originalPrice)
    : undefined;
  const formattedOrig = validOrig ? formatAffiliatePrice(validOrig, currency) : null;

  if (!formattedCurrent && !formattedOrig) return null;

  return (
    <div
      className={`inline-flex items-baseline gap-2 tabular-nums ${
        align === 'right' ? 'justify-end' : ''
      }`}
    >
      {formattedCurrent && (
        <span className="text-sm sm:text-base font-bold text-stone-900">
          {formattedCurrent}
        </span>
      )}
      {formattedOrig && (
        <span className="text-xs text-stone-400 line-through">{formattedOrig}</span>
      )}
    </div>
  );
};

const RatingReadout: React.FC<{ rating?: number }> = ({ rating }) => {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating <= 0) {
    return null;
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-xs font-mono text-stone-700 tabular-nums"
      aria-label={`Rated ${rating} out of 5`}
    >
      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
      <span>{rating.toFixed(1)}/5</span>
    </span>
  );
};

const OfferCtaAnchor: React.FC<{
  productId: string;
  resolved: AffiliateResolvedOffer;
  source: AffiliateClickSource;
  articleId?: string;
  placement?: string;
  template: AffiliateTemplateId;
  isPreview?: boolean;
  fullWidth?: boolean;
  compact?: boolean;
}> = ({
  productId,
  resolved,
  source,
  articleId,
  placement,
  template,
  isPreview = false,
  fullWidth = false,
  compact = false
}) => {
  const href = isPreview
    ? resolved.offer.affiliateUrl
    : buildAffiliateOutboundHref({
        productId,
        offerId: resolved.offer.id,
        affiliateUrl: resolved.offer.affiliateUrl,
        articleId,
        placement,
        template,
        source
      });

  return (
    <a
      href={href}
      target="_blank"
      rel="nofollow sponsored noopener noreferrer"
      onClick={e => {
        if (isPreview) {
          e.preventDefault();
        }
      }}
      style={{ backgroundColor: resolved.accentColor }}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg text-white font-semibold transition-opacity hover:opacity-90 whitespace-nowrap ${
        compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs'
      } ${fullWidth ? 'w-full' : ''}`}
    >
      <span>{resolved.buttonLabel}</span>
      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
    </a>
  );
};

function getSpacingGapClass(preset: AffiliateGlobalSettings['spacingPreset']): string {
  if (preset === 'compact') return 'space-y-4';
  if (preset === 'spacious') return 'space-y-8';
  return 'space-y-6';
}

/* -------------------------------------------------------------------------- */
/* Template 1: Marketplace Comparison Offers                                  */
/* -------------------------------------------------------------------------- */
const ComparisonOffersTemplate: React.FC<AffiliateTemplateRenderProps> = ({
  items,
  settings,
  recommendationLabel,
  source,
  articleId,
  placement,
  template,
  isPreview,
  onSelectProductDetail
}) => {
  const gapClass = getSpacingGapClass(settings.spacingPreset);

  return (
    <div className={gapClass}>
      {items.map(({ product, offers }) => {
        const metaParts: string[] = [];
        if (recommendationLabel) metaParts.push(recommendationLabel);
        if (product.categories[0]) metaParts.push(product.categories[0]);
        const detailHref = buildAffiliateProductPath(product.slug);

        return (
          <article
            key={product.id}
            className="border border-stone-200 bg-white rounded-2xl overflow-hidden"
          >
            <div className="p-5 sm:p-6 flex flex-col md:flex-row gap-5 border-b border-stone-100">
              <div className="w-full md:w-40 h-44 md:h-36 shrink-0 rounded-xl border border-stone-200 bg-[#FAF9F6] overflow-hidden">
                <ProductPhoto
                  src={product.mainImageUrl}
                  alt={product.title}
                  className="w-full h-full object-contain p-2"
                />
              </div>

              <div className="flex-1 min-w-0 space-y-2.5">
                {(metaParts.length > 0 || product.rating) && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-stone-500">
                    {metaParts.length > 0 && <span>{metaParts.join(' · ')}</span>}
                    {product.rating ? (
                      <>
                        {metaParts.length > 0 && <span aria-hidden="true">·</span>}
                        <RatingReadout rating={product.rating} />
                      </>
                    ) : null}
                  </div>
                )}

                <div className="flex flex-wrap items-start justify-between gap-3">
                  <h4 className="text-lg sm:text-xl font-serif font-bold text-stone-900 leading-snug">
                    {product.showInStore && product.status === 'published' && !isPreview ? (
                      <Link
                        href={detailHref}
                        onClick={e => {
                          if (onSelectProductDetail) {
                            e.preventDefault();
                            onSelectProductDetail(product.slug);
                          }
                        }}
                        className="hover:text-blue-900 hover:underline"
                      >
                        {product.title}
                      </Link>
                    ) : (
                      product.title
                    )}
                  </h4>
                  <OfferPriceReadout
                    currentPrice={product.displayPrice}
                    originalPrice={product.originalPrice}
                    currency={product.currency}
                    settings={settings}
                    align="right"
                  />
                </div>

                {product.shortDescription && (
                  <p className="text-sm text-stone-600 leading-relaxed">{product.shortDescription}</p>
                )}

                {product.keyFeatures.length > 0 && (
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {product.keyFeatures.slice(0, 4).map((feat, i) => (
                      <li key={i} className="text-xs text-stone-700 flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Active Marketplace Offers List */}
            <div className="divide-y divide-stone-100 bg-[#FAF9F6]/60">
              {offers.map(resolved => (
                <div
                  key={resolved.offer.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 min-w-0">
                    <PlatformBadge resolved={resolved} settings={settings} />
                    {(resolved.offer.availabilityText || resolved.offer.offerNote) && (
                      <span className="text-xs text-stone-500 truncate">
                        {[resolved.offer.availabilityText, resolved.offer.offerNote]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <OfferPriceReadout
                      currentPrice={resolved.offer.currentPrice}
                      originalPrice={resolved.offer.originalPrice}
                      currency={resolved.offer.currency || product.currency}
                      settings={settings}
                      align="right"
                    />
                    <OfferCtaAnchor
                      productId={product.id}
                      resolved={resolved}
                      source={source}
                      articleId={articleId}
                      placement={placement}
                      template={template}
                      isPreview={isPreview}
                      compact
                    />
                  </div>
                </div>
              ))}
            </div>
          </article>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Template 2: Editorial Horizontal Product Card                              */
/* -------------------------------------------------------------------------- */
const HorizontalCardTemplate: React.FC<AffiliateTemplateRenderProps> = ({
  items,
  settings,
  recommendationLabel,
  source,
  articleId,
  placement,
  template,
  isPreview,
  onSelectProductDetail
}) => {
  const gapClass = getSpacingGapClass(settings.spacingPreset);

  return (
    <div className={gapClass}>
      {items.map(({ product, offers }) => {
        const detailHref = buildAffiliateProductPath(product.slug);
        const primaryOffer = offers[0];
        const headlinePrice = primaryOffer?.offer.currentPrice ?? product.displayPrice;
        const headlineOriginal = primaryOffer?.offer.originalPrice ?? product.originalPrice;
        const headlineCurrency = primaryOffer?.offer.currency || product.currency;

        return (
          <article
            key={product.id}
            className="border border-stone-200 bg-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row gap-6 items-stretch"
          >
            <div className="w-full sm:w-48 h-52 sm:h-auto shrink-0 rounded-xl border border-stone-200 bg-[#FAF9F6] overflow-hidden flex items-center justify-center">
              <ProductPhoto
                src={product.mainImageUrl}
                alt={product.title}
                className="w-full h-full object-contain p-3 max-h-56"
              />
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-blue-900 font-semibold">
                    {[recommendationLabel || settings.defaultRecommendationLabel, product.categories[0]]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                  <RatingReadout rating={product.rating} />
                </div>

                <h4 className="text-xl font-serif font-bold text-stone-900 leading-snug">
                  {product.showInStore && product.status === 'published' && !isPreview ? (
                    <Link
                      href={detailHref}
                      onClick={e => {
                        if (onSelectProductDetail) {
                          e.preventDefault();
                          onSelectProductDetail(product.slug);
                        }
                      }}
                      className="hover:text-blue-900 hover:underline"
                    >
                      {product.title}
                    </Link>
                  ) : (
                    product.title
                  )}
                </h4>

                {product.shortDescription && (
                  <p className="text-sm text-stone-600 leading-relaxed">{product.shortDescription}</p>
                )}

                {product.specs.length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-2 border-t border-stone-100 text-xs">
                    {product.specs.slice(0, 4).map((spec, idx) => (
                      <div key={idx} className="truncate">
                        <dt className="inline text-stone-500">{spec.label}: </dt>
                        <dd className="inline font-semibold text-stone-800">{spec.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>

              <div className="pt-3 border-t border-stone-100 flex flex-col gap-3">
                <OfferPriceReadout
                  currentPrice={headlinePrice}
                  originalPrice={headlineOriginal}
                  currency={headlineCurrency}
                  settings={settings}
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  {offers.map(resolved => (
                    <OfferCtaAnchor
                      key={resolved.offer.id}
                      productId={product.id}
                      resolved={resolved}
                      source={source}
                      articleId={articleId}
                      placement={placement}
                      template={template}
                      isPreview={isPreview}
                    />
                  ))}
                  {product.showInStore && product.status === 'published' && !isPreview && (
                    <Link
                      href={detailHref}
                      onClick={e => {
                        if (onSelectProductDetail) {
                          e.preventDefault();
                          onSelectProductDetail(product.slug);
                        }
                      }}
                      className="px-3.5 py-2 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:border-stone-400 transition-colors"
                    >
                      Full Specs
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Template 3: Product Card Grid (2 / 3 / 4 columns)                          */
/* -------------------------------------------------------------------------- */
const ProductGridTemplate: React.FC<AffiliateTemplateRenderProps> = ({
  items,
  settings,
  recommendationLabel,
  source,
  articleId,
  placement,
  template,
  isPreview,
  onSelectProductDetail
}) => {
  const colsClass =
    source === 'article' || settings.productsPerRow === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : settings.productsPerRow === 4
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div className={`grid ${colsClass} gap-5`}>
      {items.map(({ product, offers }) => {
        const detailHref = buildAffiliateProductPath(product.slug);
        const primaryOffer = offers[0];
        const headlinePrice = primaryOffer?.offer.currentPrice ?? product.displayPrice;
        const headlineOriginal = primaryOffer?.offer.originalPrice ?? product.originalPrice;
        const headlineCurrency = primaryOffer?.offer.currency || product.currency;

        return (
          <article
            key={product.id}
            className="border border-stone-200 bg-white rounded-2xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              <div className="aspect-4/3 w-full bg-[#FAF9F6] border-b border-stone-100 overflow-hidden">
                <ProductPhoto
                  src={product.mainImageUrl}
                  alt={product.title}
                  className="w-full h-full object-contain p-4"
                />
              </div>

              <div className="p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-wider text-stone-500">
                  <span className="truncate">
                    {product.categories[0] || recommendationLabel || settings.defaultRecommendationLabel}
                  </span>
                  <RatingReadout rating={product.rating} />
                </div>

                <h4 className="text-base sm:text-lg font-serif font-bold text-stone-900 leading-snug">
                  {product.showInStore && product.status === 'published' && !isPreview ? (
                    <Link
                      href={detailHref}
                      onClick={e => {
                        if (onSelectProductDetail) {
                          e.preventDefault();
                          onSelectProductDetail(product.slug);
                        }
                      }}
                      className="hover:text-blue-900 hover:underline"
                    >
                      {product.title}
                    </Link>
                  ) : (
                    product.title
                  )}
                </h4>

                {product.shortDescription && (
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed line-clamp-3">
                    {product.shortDescription}
                  </p>
                )}
              </div>
            </div>

            <div className="px-5 pb-5 pt-3 border-t border-stone-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <OfferPriceReadout
                  currentPrice={headlinePrice}
                  originalPrice={headlineOriginal}
                  currency={headlineCurrency}
                  settings={settings}
                />
                {offers.length > 1 && (
                  <span className="text-[11px] font-mono text-stone-500">
                    {offers.length} offers
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {offers.slice(0, 3).map(resolved => (
                  <OfferCtaAnchor
                    key={resolved.offer.id}
                    productId={product.id}
                    resolved={resolved}
                    source={source}
                    articleId={articleId}
                    placement={placement}
                    template={template}
                    isPreview={isPreview}
                    fullWidth
                    compact
                  />
                ))}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Template 4: Featured Recommendation / Editor's Choice Spotlight            */
/* -------------------------------------------------------------------------- */
const FeaturedSpotlightTemplate: React.FC<AffiliateTemplateRenderProps> = ({
  items,
  settings,
  recommendationLabel,
  source,
  articleId,
  placement,
  template,
  isPreview,
  onSelectProductDetail
}) => {
  const gapClass = getSpacingGapClass(settings.spacingPreset);

  return (
    <div className={gapClass}>
      {items.map(({ product, offers }) => {
        const detailHref = buildAffiliateProductPath(product.slug);
        const primaryOffer = offers[0];
        const headlinePrice = primaryOffer?.offer.currentPrice ?? product.displayPrice;
        const headlineOriginal = primaryOffer?.offer.originalPrice ?? product.originalPrice;
        const headlineCurrency = primaryOffer?.offer.currency || product.currency;

        return (
          <article
            key={product.id}
            className="border-2 border-stone-900 bg-[#FAF9F6] rounded-2xl overflow-hidden"
          >
            <div className="px-5 sm:px-6 py-3 bg-stone-900 text-white flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-widest font-semibold">
                {recommendationLabel || settings.defaultRecommendationLabel || "Editor's Choice"}
              </span>
              <div className="flex items-center gap-3 text-xs font-mono text-stone-300">
                {product.categories[0] && <span>{product.categories[0]}</span>}
                {product.rating && <span className="text-amber-300 font-semibold">{product.rating.toFixed(1)}/5</span>}
              </div>
            </div>

            <div className="p-5 sm:p-7 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-5 rounded-xl border border-stone-200 bg-white overflow-hidden aspect-4/3">
                <ProductPhoto
                  src={product.mainImageUrl}
                  alt={product.title}
                  className="w-full h-full object-contain p-4"
                />
              </div>

              <div className="md:col-span-7 space-y-4">
                <div className="space-y-2">
                  <h4 className="text-xl sm:text-2xl font-serif font-bold text-stone-900 leading-tight">
                    {product.showInStore && product.status === 'published' && !isPreview ? (
                      <Link
                        href={detailHref}
                        onClick={e => {
                          if (onSelectProductDetail) {
                            e.preventDefault();
                            onSelectProductDetail(product.slug);
                          }
                        }}
                        className="hover:text-blue-900 hover:underline"
                      >
                        {product.title}
                      </Link>
                    ) : (
                      product.title
                    )}
                  </h4>
                  <OfferPriceReadout
                    currentPrice={headlinePrice}
                    originalPrice={headlineOriginal}
                    currency={headlineCurrency}
                    settings={settings}
                  />
                </div>

                {product.shortDescription && (
                  <p className="text-sm text-stone-700 leading-relaxed">{product.shortDescription}</p>
                )}

                {product.highlights.length > 0 && (
                  <ul className="space-y-1.5 border-l-2 border-blue-900 pl-3.5">
                    {product.highlights.slice(0, 4).map((hl, idx) => (
                      <li key={idx} className="text-xs sm:text-sm text-stone-800 font-medium">
                        {hl}
                      </li>
                    ))}
                  </ul>
                )}

                {product.keyFeatures.length > 0 && product.highlights.length === 0 && (
                  <ul className="space-y-1.5">
                    {product.keyFeatures.slice(0, 4).map((feat, idx) => (
                      <li key={idx} className="text-xs text-stone-700 flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="pt-2 flex flex-wrap items-center gap-2.5">
                  {offers.map(resolved => (
                    <OfferCtaAnchor
                      key={resolved.offer.id}
                      productId={product.id}
                      resolved={resolved}
                      source={source}
                      articleId={articleId}
                      placement={placement}
                      template={template}
                      isPreview={isPreview}
                    />
                  ))}
                  {product.showInStore && product.status === 'published' && !isPreview && (
                    <Link
                      href={detailHref}
                      onClick={e => {
                        if (onSelectProductDetail) {
                          e.preventDefault();
                          onSelectProductDetail(product.slug);
                        }
                      }}
                      className="px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-800 hover:border-stone-500 transition-colors"
                    >
                      Details &amp; Specs
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Template 5: Marketplace Comparison Table (Desktop Table + Mobile Cards)    */
/* -------------------------------------------------------------------------- */
const ComparisonTableTemplate: React.FC<AffiliateTemplateRenderProps> = ({
  items,
  settings,
  recommendationLabel,
  source,
  articleId,
  placement,
  template,
  isPreview,
  onSelectProductDetail
}) => {
  const gapClass = getSpacingGapClass(settings.spacingPreset);

  return (
    <div className={gapClass}>
      {items.map(({ product, offers }) => {
        const detailHref = buildAffiliateProductPath(product.slug);

        return (
          <article
            key={product.id}
            className="border border-stone-200 bg-white rounded-2xl overflow-hidden"
          >
            <div className="p-5 border-b border-stone-200 bg-[#FAF9F6] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 shrink-0 rounded-lg border border-stone-200 bg-white overflow-hidden">
                  <ProductPhoto
                    src={product.mainImageUrl}
                    alt={product.title}
                    className="w-full h-full object-contain p-1.5"
                  />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-stone-500">
                    <span>{recommendationLabel || settings.defaultRecommendationLabel}</span>
                    {product.rating ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <RatingReadout rating={product.rating} />
                      </>
                    ) : null}
                  </div>
                  <h4 className="text-lg font-serif font-bold text-stone-900 truncate">
                    {product.showInStore && product.status === 'published' && !isPreview ? (
                      <Link
                        href={detailHref}
                        onClick={e => {
                          if (onSelectProductDetail) {
                            e.preventDefault();
                            onSelectProductDetail(product.slug);
                          }
                        }}
                        className="hover:text-blue-900 hover:underline"
                      >
                        {product.title}
                      </Link>
                    ) : (
                      product.title
                    )}
                  </h4>
                </div>
              </div>

              {product.showInStore && product.status === 'published' && !isPreview && (
                <Link
                  href={detailHref}
                  onClick={e => {
                    if (onSelectProductDetail) {
                      e.preventDefault();
                      onSelectProductDetail(product.slug);
                    }
                  }}
                  className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline"
                >
                  <StoreIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>View Product Page</span>
                </Link>
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200 bg-white text-[11px] font-mono uppercase tracking-wider text-stone-500">
                    <th className="py-3 px-5 font-semibold">Marketplace</th>
                    <th className="py-3 px-4 font-semibold">Offer Notes / Availability</th>
                    {settings.showPrices && <th className="py-3 px-4 font-semibold">Price</th>}
                    <th className="py-3 px-5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 text-sm">
                  {offers.map(resolved => (
                    <tr key={resolved.offer.id} className="hover:bg-[#FAF9F6]/60 transition-colors">
                      <td className="py-3.5 px-5">
                        <PlatformBadge resolved={resolved} settings={settings} />
                      </td>
                      <td className="py-3.5 px-4 text-xs text-stone-600">
                        {[resolved.offer.availabilityText, resolved.offer.offerNote]
                          .filter(Boolean)
                          .join(' · ') || 'Direct marketplace listing'}
                      </td>
                      {settings.showPrices && (
                        <td className="py-3.5 px-4">
                          <OfferPriceReadout
                            currentPrice={resolved.offer.currentPrice}
                            originalPrice={resolved.offer.originalPrice}
                            currency={resolved.offer.currency || product.currency}
                            settings={settings}
                          />
                        </td>
                      )}
                      <td className="py-3.5 px-5 text-right">
                        <OfferCtaAnchor
                          productId={product.id}
                          resolved={resolved}
                          source={source}
                          articleId={articleId}
                          placement={placement}
                          template={template}
                          isPreview={isPreview}
                          compact
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-stone-100">
              {offers.map(resolved => (
                <div key={resolved.offer.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <PlatformBadge resolved={resolved} settings={settings} />
                    <OfferPriceReadout
                      currentPrice={resolved.offer.currentPrice}
                      originalPrice={resolved.offer.originalPrice}
                      currency={resolved.offer.currency || product.currency}
                      settings={settings}
                      align="right"
                    />
                  </div>
                  {(resolved.offer.availabilityText || resolved.offer.offerNote) && (
                    <p className="text-xs text-stone-500">
                      {[resolved.offer.availabilityText, resolved.offer.offerNote]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                  <OfferCtaAnchor
                    productId={product.id}
                    resolved={resolved}
                    source={source}
                    articleId={articleId}
                    placement={placement}
                    template={template}
                    isPreview={isPreview}
                    fullWidth
                    compact
                  />
                </div>
              ))}
            </div>
          </article>
        );
      })}
    </div>
  );
};

export const AffiliateTemplateDisplay: React.FC<AffiliateTemplateRenderProps> = props => {
  if (!props.items || props.items.length === 0) return null;

  switch (props.template) {
    case 'horizontal-card':
      return <HorizontalCardTemplate {...props} />;
    case 'product-grid':
      return <ProductGridTemplate {...props} />;
    case 'featured-spotlight':
      return <FeaturedSpotlightTemplate {...props} />;
    case 'comparison-table':
      return <ComparisonTableTemplate {...props} />;
    case 'comparison-offers':
    default:
      return <ComparisonOffersTemplate {...props} />;
  }
};
