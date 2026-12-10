import React from 'react';
import type {
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct,
  AffiliateProductWithOffers,
  ArticleAffiliateSection
} from '../../types/affiliate';
import {
  resolveAffiliateOffersForProduct,
  resolveAffiliateTemplateId
} from '../../utils/affiliateSecurity';
import { AffiliateTemplateDisplay } from './AffiliateTemplates';

interface AffiliateSectionRendererProps {
  section: ArticleAffiliateSection;
  products: AffiliateProduct[];
  offers: AffiliateOffer[];
  platforms: AffiliatePlatform[];
  settings: AffiliateGlobalSettings;
  articleId?: string;
  isPreview?: boolean;
  onSelectProductDetail?: (slug: string) => void;
}

export const AffiliateSectionRenderer: React.FC<AffiliateSectionRendererProps> = ({
  section,
  products,
  offers,
  platforms,
  settings,
  articleId,
  isPreview = false,
  onSelectProductDetail
}) => {
  if (!section.isEnabled && !isPreview) return null;

  const productMap = new Map<string, AffiliateProduct>();
  products.forEach(p => productMap.set(p.id, p));

  const resolvedItems: AffiliateProductWithOffers[] = [];
  for (const pid of section.productIds) {
    const prod = productMap.get(pid);
    if (!prod) continue;
    if (!isPreview && prod.status !== 'published') continue;
    const activeOffers = resolveAffiliateOffersForProduct({
      productId: prod.id,
      offers,
      platforms,
      settings,
      includeInactive: false
    });
    if (activeOffers.length === 0) continue;
    resolvedItems.push({ product: prod, offers: activeOffers });
  }

  if (resolvedItems.length === 0) return null;

  // Priority: Section template override > first product's preferred template > Global Blog default
  const firstProductPreferred = resolvedItems[0]?.product.preferredTemplate;
  const resolvedTemplate = resolveAffiliateTemplateId({
    sectionOverride: section.templateOverride,
    productPreferred: firstProductPreferred,
    globalDefault: settings.defaultBlogTemplate
  });

  const label = (section.recommendationLabel || '').trim() || settings.defaultRecommendationLabel;

  return (
    <section
      aria-label={section.title || label || 'Recommended products'}
      className="my-8 space-y-4"
    >
      {section.title && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 pb-2">
          <h3 className="text-lg sm:text-xl font-serif font-bold text-stone-900">
            {section.title}
          </h3>
          {label && (
            <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
              {label}
            </span>
          )}
        </div>
      )}

      <AffiliateTemplateDisplay
        items={resolvedItems}
        template={resolvedTemplate}
        settings={settings}
        recommendationLabel={label}
        source="article"
        articleId={articleId}
        placement={section.placement}
        isPreview={isPreview}
        onSelectProductDetail={onSelectProductDetail}
      />
    </section>
  );
};
