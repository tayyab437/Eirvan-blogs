import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  Plus,
  ShoppingBag,
  Trash2
} from 'lucide-react';
import type { HeadingItem, ToolPlacementPosition } from '../../types/blog';
import type {
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct,
  AffiliateTemplateId,
  ArticleAffiliateSection
} from '../../types/affiliate';
import {
  AFFILIATE_TEMPLATE_OPTIONS,
  DEFAULT_AFFILIATE_PLATFORMS,
  DEFAULT_AFFILIATE_SETTINGS
} from '../../data/affiliateDefaults';
import { TOOL_POSITION_LABELS, VALID_TOOL_POSITIONS } from '../../utils/interactiveTools';
import { AffiliateService } from '../../services/affiliate-service';
import { sanitizeAffiliateId } from '../../utils/affiliateSecurity';
import { AffiliateSectionRenderer } from '../affiliate/AffiliateSectionRenderer';

interface ArticleAffiliateBuilderProps {
  sections: ArticleAffiliateSection[];
  headings: HeadingItem[];
  articleId?: string;
  onChangeSections: (next: ArticleAffiliateSection[]) => void;
}

export const ArticleAffiliateBuilder: React.FC<ArticleAffiliateBuilderProps> = ({
  sections,
  headings,
  articleId,
  onChangeSections
}) => {
  const [products, setProducts] = useState<AffiliateProduct[]>([]);
  const [offers, setOffers] = useState<AffiliateOffer[]>([]);
  const [platforms, setPlatforms] = useState<AffiliatePlatform[]>(DEFAULT_AFFILIATE_PLATFORMS);
  const [settings, setSettings] = useState<AffiliateGlobalSettings>(DEFAULT_AFFILIATE_SETTINGS);
  const [previewSectionId, setPreviewSectionId] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState('');

  useEffect(() => {
    const unsubP = AffiliateService.subscribeProducts(setProducts);
    const unsubO = AffiliateService.subscribeOffers(setOffers);
    const unsubPl = AffiliateService.subscribePlatforms(list => {
      if (list.length > 0) setPlatforms(list);
    });
    const unsubS = AffiliateService.subscribeSettings(setSettings);
    return () => {
      unsubP();
      unsubO();
      unsubPl();
      unsubS();
    };
  }, []);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter(
      p => !q || p.title.toLowerCase().includes(q) || p.categories.join(' ').toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const handleAddSection = () => {
    const nowIso = new Date().toISOString();
    const firstProd = products.find(p => p.status === 'published') || products[0];
    const nextSection: ArticleAffiliateSection = {
      id: sanitizeAffiliateId('', 'affsec'),
      title: settings.defaultRecommendationLabel || 'Recommended Gear',
      recommendationLabel: settings.defaultRecommendationLabel || 'Recommended Gear',
      productIds: firstProd ? [firstProd.id] : [],
      placement: 'after-intro',
      isEnabled: true,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    onChangeSections([...sections, nextSection]);
    setPreviewSectionId(nextSection.id);
  };

  const updateSection = (id: string, patch: Partial<ArticleAffiliateSection>) => {
    const nowIso = new Date().toISOString();
    onChangeSections(
      sections.map(s => (s.id === id ? { ...s, ...patch, updatedAt: nowIso } : s))
    );
  };

  const toggleProductInSection = (sectionId: string, productId: string) => {
    const target = sections.find(s => s.id === sectionId);
    if (!target) return;
    const exists = target.productIds.includes(productId);
    const nextIds = exists
      ? target.productIds.filter(id => id !== productId)
      : [...target.productIds, productId];
    updateSection(sectionId, { productIds: nextIds });
  };

  const moveProductOrder = (sectionId: string, productId: string, delta: -1 | 1) => {
    const target = sections.find(s => s.id === sectionId);
    if (!target) return;
    const idx = target.productIds.indexOf(productId);
    if (idx < 0) return;
    const swapIdx = idx + delta;
    if (swapIdx < 0 || swapIdx >= target.productIds.length) return;
    const nextIds = [...target.productIds];
    [nextIds[idx], nextIds[swapIdx]] = [nextIds[swapIdx], nextIds[idx]];
    updateSection(sectionId, { productIds: nextIds });
  };

  return (
    <div className="pt-4 border-t border-stone-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-stone-900 flex items-center gap-1.5 text-xs">
            <ShoppingBag className="w-4 h-4 text-blue-900" />
            <span>Affiliate Product Showcases ({sections.length})</span>
          </span>
          <p className="text-[11px] text-stone-500 mt-0.5">
            Insert reusable affiliate product blocks at specific placements in this article without modifying editorial prose or approval hash.
          </p>
        </div>

        <button
          type="button"
          onClick={handleAddSection}
          className="px-3 py-1.5 bg-stone-900 hover:bg-blue-900 text-white rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Product Showcase</span>
        </button>
      </div>

      {sections.map((section, idx) => {
        const isPreviewOpen = previewSectionId === section.id;
        return (
          <div
            key={section.id}
            className="p-4 bg-stone-50 rounded-xl border border-stone-200 space-y-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-stone-700">Showcase #{idx + 1}</span>
                <label className="inline-flex items-center gap-1 cursor-pointer text-[11px] text-stone-600">
                  <input
                    type="checkbox"
                    checked={section.isEnabled}
                    onChange={e => updateSection(section.id, { isEnabled: e.target.checked })}
                  />
                  <span>Enabled</span>
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewSectionId(isPreviewOpen ? null : section.id)}
                  className="px-2.5 py-1 rounded bg-white border border-stone-200 hover:border-blue-900 text-stone-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3 h-3" />
                  <span>{isPreviewOpen ? 'Hide Preview' : 'Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSections(sections.filter(s => s.id !== section.id))}
                  className="p-1 text-stone-400 hover:text-rose-700 cursor-pointer"
                  title="Remove showcase section"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Section Heading (optional)</span>
                <input
                  type="text"
                  value={section.title || ''}
                  onChange={e => updateSection(section.id, { title: e.target.value })}
                  placeholder="Recommended Tools"
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Badge Label</span>
                <input
                  type="text"
                  value={section.recommendationLabel || ''}
                  onChange={e =>
                    updateSection(section.id, { recommendationLabel: e.target.value })
                  }
                  placeholder={settings.defaultRecommendationLabel}
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Display Template Override</span>
                <select
                  value={section.templateOverride || ''}
                  onChange={e =>
                    updateSection(section.id, {
                      templateOverride: (e.target.value || undefined) as
                        | AffiliateTemplateId
                        | undefined
                    })
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
                >
                  <option value="">Inherit Product / Global ({settings.defaultBlogTemplate})</option>
                  {AFFILIATE_TEMPLATE_OPTIONS.map(opt => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Article Placement</span>
                <select
                  value={section.placement}
                  onChange={e =>
                    updateSection(section.id, {
                      placement: e.target.value as ToolPlacementPosition
                    })
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
                >
                  {VALID_TOOL_POSITIONS.map(pos => (
                    <option key={pos} value={pos}>
                      {TOOL_POSITION_LABELS[pos]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {section.placement === 'after-heading' && (
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Target Section Heading</span>
                <select
                  value={section.headingId || ''}
                  onChange={e => updateSection(section.id, { headingId: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg"
                >
                  <option value="">Select heading...</option>
                  {headings.map(h => (
                    <option key={h.id} value={h.id}>
                      H{h.level}: {h.text}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Selected Product Order */}
            {section.productIds.length > 0 && (
              <div className="space-y-1.5">
                <span className="font-semibold text-stone-700 block">
                  Selected Order ({section.productIds.length})
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {section.productIds.map((pid, pIdx) => {
                    const p = products.find(item => item.id === pid);
                    return (
                      <div
                        key={pid}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-stone-300 text-stone-800"
                      >
                        <span className="font-mono text-[10px] text-stone-400">#{pIdx + 1}</span>
                        <span className="font-medium truncate max-w-[180px]">
                          {p?.title || pid}
                        </span>
                        <button
                          type="button"
                          onClick={() => moveProductOrder(section.id, pid, -1)}
                          disabled={pIdx === 0}
                          className="text-stone-400 hover:text-stone-800 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveProductOrder(section.id, pid, 1)}
                          disabled={pIdx === section.productIds.length - 1}
                          className="text-stone-400 hover:text-stone-800 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Product Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-stone-700">Pick Products for this Showcase</span>
                <input
                  type="search"
                  value={productSearch}
                  onChange={e => setProductSearch(e.target.value)}
                  placeholder="Filter catalog..."
                  className="px-2.5 py-1 bg-white border border-stone-200 rounded w-44"
                />
              </div>
              {products.length === 0 ? (
                <p className="text-stone-500 italic">
                  No affiliate products created yet. Create one under Monetization &rarr; Affiliate Marketing.
                </p>
              ) : (
                <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {filteredProducts.map(prod => {
                    const checked = section.productIds.includes(prod.id);
                    const offerCount = offers.filter(o => o.productId === prod.id && o.isActive).length;
                    return (
                      <label
                        key={prod.id}
                        className={`p-2 rounded border flex items-center gap-2 cursor-pointer ${
                          checked ? 'bg-blue-50 border-blue-900' : 'bg-white border-stone-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleProductInSection(section.id, prod.id)}
                        />
                        <span className="truncate font-medium text-stone-800">{prod.title}</span>
                        <span className="ml-auto text-[10px] font-mono text-stone-400 shrink-0">
                          {prod.status} · {offerCount} offers
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {isPreviewOpen && (
              <div className="p-3 bg-white border border-stone-200 rounded-xl">
                <div className="text-[10px] font-mono uppercase text-stone-400 mb-2">
                  Live Section Preview
                </div>
                <AffiliateSectionRenderer
                  section={section}
                  products={products}
                  offers={offers}
                  platforms={platforms}
                  settings={settings}
                  articleId={articleId}
                  isPreview
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
