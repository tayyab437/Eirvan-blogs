import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  ImageOff,
  Star
} from 'lucide-react';
import type {
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct
} from '../../types/affiliate';
import {
  buildAffiliateOutboundHref,
  buildAffiliateProductPath,
  filterPublicStoreAffiliateProducts,
  formatAffiliatePrice,
  getEffectiveOfferOriginalPrice,
  resolveAffiliateOffersForProduct
} from '../../utils/affiliateSecurity';
import { AffiliateDisclosureNotice } from './AffiliateDisclosureNotice';
import { AffiliateTemplateDisplay } from './AffiliateTemplates';
import { Link } from '../../utils/router';

interface AffiliateProductDetailViewProps {
  product: AffiliateProduct;
  allProducts: AffiliateProduct[];
  offers: AffiliateOffer[];
  platforms: AffiliatePlatform[];
  settings: AffiliateGlobalSettings;
  onBack: () => void;
  onSelectAffiliateProduct: (slug: string) => void;
}

export const AffiliateProductDetailView: React.FC<AffiliateProductDetailViewProps> = ({
  product,
  allProducts,
  offers,
  platforms,
  settings,
  onBack,
  onSelectAffiliateProduct
}) => {
  const gallery = useMemo(() => {
    const urls = [product.mainImageUrl, ...(product.galleryImages || [])].filter(Boolean);
    return Array.from(new Set(urls));
  }, [product.mainImageUrl, product.galleryImages]);

  const [activeImage, setActiveImage] = useState<string>(gallery[0] || '');
  const [imageError, setImageError] = useState(false);

  const activeOffers = useMemo(
    () =>
      resolveAffiliateOffersForProduct({
        productId: product.id,
        offers,
        platforms,
        settings
      }),
    [product.id, offers, platforms, settings]
  );

  const relatedBundles = useMemo(() => {
    return filterPublicStoreAffiliateProducts(allProducts, offers, platforms, settings)
      .filter(b => b.product.id !== product.id)
      .slice(0, 3);
  }, [allProducts, offers, platforms, settings, product.id]);

  const primaryOffer = activeOffers[0];
  const displayCurrentPrice = primaryOffer?.offer.currentPrice ?? product.displayPrice;
  const displayOriginalPrice = primaryOffer?.offer.originalPrice ?? product.originalPrice;
  const displayCurrency = primaryOffer?.offer.currency || product.currency;
  const formattedPrice = settings.showPrices
    ? formatAffiliatePrice(displayCurrentPrice, displayCurrency)
    : null;
  const validOriginal = settings.showOriginalPrices
    ? getEffectiveOfferOriginalPrice(displayCurrentPrice, displayOriginalPrice)
    : undefined;
  const formattedOriginal =
    settings.showPrices && validOriginal ? formatAffiliatePrice(validOriginal, displayCurrency) : null;

  const shownPhoto = activeImage || gallery[0] || '';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 hover:text-blue-900 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Store</span>
        </button>

        <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
          Partner Recommendation · External Marketplace Links
        </span>
      </div>

      {/* Main Product Hero */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Gallery */}
        <div className="lg:col-span-5 space-y-3">
          <div className="aspect-4/3 w-full rounded-2xl border border-stone-200 bg-white overflow-hidden flex items-center justify-center">
            {shownPhoto && !imageError ? (
              <img
                src={shownPhoto}
                alt={product.title}
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
                className="w-full h-full object-contain p-5"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-stone-400">
                <ImageOff className="w-8 h-8 mb-1.5" aria-hidden="true" />
                <span className="text-xs font-mono uppercase">Image Unavailable</span>
              </div>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {gallery.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => {
                    setImageError(false);
                    setActiveImage(url);
                  }}
                  className={`w-16 h-16 rounded-lg border overflow-hidden bg-white cursor-pointer ${
                    shownPhoto === url ? 'border-blue-900 ring-2 ring-blue-900/20' : 'border-stone-200'
                  }`}
                >
                  <img
                    src={url}
                    alt={`${product.title} thumbnail ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-1"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Details & Active Offers */}
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono uppercase tracking-wider text-stone-500">
              {product.categories.length > 0 && <span>{product.categories.join(' · ')}</span>}
              {product.rating ? (
                <>
                  {product.categories.length > 0 && <span aria-hidden="true">·</span>}
                  <span className="inline-flex items-center gap-1 text-stone-800 font-semibold">
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                    <span>{product.rating.toFixed(1)}/5</span>
                  </span>
                </>
              ) : null}
            </div>

            <h1 className="text-2xl sm:text-4xl font-serif font-bold text-stone-900 leading-tight">
              {product.title}
            </h1>

            {(formattedPrice || formattedOriginal) && (
              <div className="flex items-baseline gap-3 tabular-nums pt-1">
                {formattedPrice && (
                  <span className="text-2xl font-bold text-stone-900">{formattedPrice}</span>
                )}
                {formattedOriginal && (
                  <span className="text-sm text-stone-400 line-through">{formattedOriginal}</span>
                )}
              </div>
            )}

            {product.shortDescription && (
              <p className="text-base text-stone-700 leading-relaxed">{product.shortDescription}</p>
            )}
          </div>

          {product.highlights.length > 0 && (
            <div className="p-4 rounded-xl bg-[#FAF9F6] border border-stone-200 space-y-2">
              <div className="text-xs font-mono uppercase tracking-wider text-stone-500 font-semibold">
                Why We Recommend It
              </div>
              <ul className="space-y-1.5">
                {product.highlights.map((hl, i) => (
                  <li key={i} className="text-sm text-stone-800 flex items-start gap-2">
                    <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{hl}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Marketplace Offers Box */}
          <div className="border border-stone-200 bg-white rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAF9F6] border-b border-stone-200 flex items-center justify-between">
              <h2 className="text-xs font-mono uppercase tracking-wider font-semibold text-stone-800">
                Available Marketplace Offers ({activeOffers.length})
              </h2>
              <span className="text-[11px] font-mono text-stone-500">Opens partner checkout</span>
            </div>

            {activeOffers.length === 0 ? (
              <div className="p-5 text-xs text-stone-500">
                No active merchant offers are currently listed for this product.
              </div>
            ) : (
              <div className="divide-y divide-stone-100">
                {activeOffers.map(resolved => {
                  const rowPrice = settings.showPrices
                    ? formatAffiliatePrice(resolved.offer.currentPrice, resolved.offer.currency || product.currency)
                    : null;
                  const rowValidOrig = settings.showOriginalPrices
                    ? getEffectiveOfferOriginalPrice(resolved.offer.currentPrice, resolved.offer.originalPrice)
                    : undefined;
                  const rowOrig =
                    settings.showPrices && rowValidOrig
                      ? formatAffiliatePrice(rowValidOrig, resolved.offer.currency || product.currency)
                      : null;
                  const href = buildAffiliateOutboundHref({
                    productId: product.id,
                    offerId: resolved.offer.id,
                    affiliateUrl: resolved.offer.affiliateUrl,
                    template: 'store-detail',
                    source: 'product-detail'
                  });

                  return (
                    <div
                      key={resolved.offer.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: resolved.accentColor }}
                            aria-hidden="true"
                          />
                          {settings.showMarketplaceNames && (
                            <span className="text-sm font-semibold text-stone-900">
                              {resolved.displayPlatformName}
                            </span>
                          )}
                        </div>
                        {(resolved.offer.availabilityText || resolved.offer.offerNote) && (
                          <p className="text-xs text-stone-500 pl-4.5">
                            {[resolved.offer.availabilityText, resolved.offer.offerNote]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        {(rowPrice || rowOrig) && (
                          <div className="flex items-baseline gap-2 tabular-nums">
                            {rowPrice && (
                              <span className="text-base font-bold text-stone-900">{rowPrice}</span>
                            )}
                            {rowOrig && (
                              <span className="text-xs text-stone-400 line-through">{rowOrig}</span>
                            )}
                          </div>
                        )}
                        <a
                          href={href}
                          target="_blank"
                          rel="nofollow sponsored noopener noreferrer"
                          style={{ backgroundColor: resolved.accentColor }}
                          className="px-4 py-2 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
                        >
                          <span>{resolved.buttonLabel}</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <AffiliateDisclosureNotice text={settings.affiliateDisclosureText} />
        </div>
      </div>

      {/* Overview, Key Features & Specs */}
      {(product.fullDescription || product.keyFeatures.length > 0 || product.specs.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6 border-t border-stone-200">
          <div className="lg:col-span-7 space-y-6">
            {product.fullDescription && (
              <section className="space-y-3">
                <h2 className="text-xl font-serif font-bold text-stone-900">Product Overview</h2>
                <div className="text-sm sm:text-base text-stone-700 leading-relaxed whitespace-pre-line">
                  {product.fullDescription}
                </div>
              </section>
            )}

            {product.keyFeatures.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xl font-serif font-bold text-stone-900">Key Features</h2>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {product.keyFeatures.map((feat, idx) => (
                    <li
                      key={idx}
                      className="p-3 rounded-xl border border-stone-200 bg-white text-xs sm:text-sm text-stone-800 flex items-start gap-2"
                    >
                      <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {product.specs.length > 0 && (
            <aside className="lg:col-span-5">
              <div className="border border-stone-200 bg-white rounded-2xl overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAF9F6] border-b border-stone-200">
                  <h2 className="text-xs font-mono uppercase tracking-wider font-semibold text-stone-800">
                    Specifications
                  </h2>
                </div>
                <dl className="divide-y divide-stone-100 text-xs sm:text-sm">
                  {product.specs.map((spec, idx) => (
                    <div key={idx} className="px-5 py-3 flex items-start justify-between gap-4">
                      <dt className="text-stone-500 font-medium">{spec.label}</dt>
                      <dd className="text-stone-900 font-semibold text-right">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Related Affiliate Products */}
      {relatedBundles.length > 0 && (
        <section className="pt-8 border-t border-stone-200 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-serif font-bold text-stone-900">
              More Partner Recommendations
            </h2>
            <Link href="/store" className="text-xs font-semibold text-blue-900 hover:underline">
              Browse Full Store
            </Link>
          </div>

          <AffiliateTemplateDisplay
            items={relatedBundles}
            template="product-grid"
            settings={{ ...settings, productsPerRow: 3 }}
            source="product-detail"
            onSelectProductDetail={onSelectAffiliateProduct}
          />
        </section>
      )}
    </div>
  );
};
