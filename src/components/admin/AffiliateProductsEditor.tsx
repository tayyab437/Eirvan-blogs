import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  ExternalLink,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Plus,
  Search,
  Smartphone,
  Star,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type { Article, CategoryHubConfig, MediaAsset } from '../../types/blog';
import type {
  AffiliateGlobalSettings,
  AffiliateOffer,
  AffiliatePlatform,
  AffiliateProduct,
  AffiliateProductSpec,
  AffiliateTemplateId
} from '../../types/affiliate';
import {
  AFFILIATE_TEMPLATE_OPTIONS,
  DEFAULT_AFFILIATE_PLATFORMS
} from '../../data/affiliateDefaults';
import {
  detectPlatformFromUrl,
  formatAffiliatePrice,
  resolveAffiliateOffersForProduct,
  resolveAffiliateTemplateId,
  sanitizeAffiliateId,
  sanitizeAffiliateSlug,
  validateAffiliateUrl
} from '../../utils/affiliateSecurity';
import { AffiliateService } from '../../services/affiliate-service';
import { FirebaseAdminService } from '../../services/firebase-admin';
import { AffiliateTemplateDisplay } from '../affiliate/AffiliateTemplates';

interface AffiliateProductsEditorProps {
  products: AffiliateProduct[];
  offers: AffiliateOffer[];
  platforms: AffiliatePlatform[];
  settings: AffiliateGlobalSettings;
  articles: Article[];
  categories: CategoryHubConfig[];
  mediaAssets: MediaAsset[];
  onMediaUploaded?: (asset: MediaAsset) => void;
  onNotify: (msg: string) => void;
}

interface OfferDraftRow {
  id: string;
  platformId: string;
  platformName?: string;
  affiliateUrl: string;
  currentPrice: string;
  originalPrice: string;
  currency: string;
  availabilityText: string;
  offerNote: string;
  customButtonLabel: string;
  isActive: boolean;
  displayOrder: number;
  autoDetectedName?: string;
}

export const AffiliateProductsEditor: React.FC<AffiliateProductsEditorProps> = ({
  products,
  offers,
  platforms,
  settings,
  articles,
  categories,
  mediaAssets,
  onMediaUploaded,
  onNotify
}) => {
  const activePlatformsList = useMemo(
    () => (platforms.length > 0 ? platforms : DEFAULT_AFFILIATE_PLATFORMS),
    [platforms]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'store'>('all');
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'main' | 'gallery' | null>(null);
  const [mediaPickerTarget, setMediaPickerTarget] = useState<'main' | 'gallery' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Live Preview Controls
  const [previewTemplate, setPreviewTemplate] = useState<AffiliateTemplateId | 'inherit'>('inherit');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');

  // Form Fields
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [mainImageUrl, setMainImageUrl] = useState('');
  const [galleryImages, setGalleryImages] = useState<string[]>([]);
  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [keyFeaturesText, setKeyFeaturesText] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [specs, setSpecs] = useState<AffiliateProductSpec[]>([]);
  const [displayPrice, setDisplayPrice] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [rating, setRating] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [featured, setFeatured] = useState(false);
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [showInStore, setShowInStore] = useState(true);
  const [preferredTemplate, setPreferredTemplate] = useState<AffiliateTemplateId | ''>('');
  const [assignedArticleIds, setAssignedArticleIds] = useState<string[]>([]);
  const [articleSearch, setArticleSearch] = useState('');
  const [offerRows, setOfferRows] = useState<OfferDraftRow[]>([]);
  const [removedOfferIds, setRemovedOfferIds] = useState<string[]>([]);
  const [createdAtOriginal, setCreatedAtOriginal] = useState<string | undefined>(undefined);

  const imageAssets = useMemo(
    () => mediaAssets.filter(m => m.mediaType === 'image'),
    [mediaAssets]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter(p => {
      if (statusFilter === 'published' && p.status !== 'published') return false;
      if (statusFilter === 'draft' && p.status !== 'draft') return false;
      if (statusFilter === 'store' && !(p.status === 'published' && p.showInStore)) return false;
      if (q) {
        const hay = `${p.title} ${p.slug} ${p.categories.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, searchQuery, statusFilter]);

  const makeEmptyOfferRow = (order: number): OfferDraftRow => ({
    id: sanitizeAffiliateId('', 'offer'),
    platformId: activePlatformsList[0]?.id || 'amazon',
    affiliateUrl: '',
    currentPrice: '',
    originalPrice: '',
    currency: currency || 'USD',
    availabilityText: '',
    offerNote: '',
    customButtonLabel: '',
    isActive: true,
    displayOrder: order
  });

  const openNewProduct = () => {
    setError(null);
    setEditingProductId(null);
    setCreatedAtOriginal(undefined);
    setTitle('');
    setSlug('');
    setShortDescription('');
    setFullDescription('');
    setMainImageUrl('');
    setGalleryImages([]);
    setGalleryUrlInput('');
    setKeyFeaturesText('');
    setHighlightsText('');
    setSpecs([]);
    setDisplayPrice('');
    setOriginalPrice('');
    setCurrency('USD');
    setRating('');
    setSelectedCategories([]);
    setCustomCategoryInput('');
    setFeatured(false);
    setStatus('draft');
    setShowInStore(true);
    setPreferredTemplate('');
    setAssignedArticleIds([]);
    setOfferRows([makeEmptyOfferRow(1)]);
    setRemovedOfferIds([]);
    setPreviewTemplate('inherit');
    setIsEditorOpen(true);
  };

  const openEditProduct = (prod: AffiliateProduct) => {
    setError(null);
    setEditingProductId(prod.id);
    setCreatedAtOriginal(prod.createdAt);
    setTitle(prod.title);
    setSlug(prod.slug);
    setShortDescription(prod.shortDescription);
    setFullDescription(prod.fullDescription);
    setMainImageUrl(prod.mainImageUrl);
    setGalleryImages(prod.galleryImages || []);
    setGalleryUrlInput('');
    setKeyFeaturesText((prod.keyFeatures || []).join('\n'));
    setHighlightsText((prod.highlights || []).join('\n'));
    setSpecs(prod.specs || []);
    setDisplayPrice(typeof prod.displayPrice === 'number' ? String(prod.displayPrice) : '');
    setOriginalPrice(typeof prod.originalPrice === 'number' ? String(prod.originalPrice) : '');
    setCurrency(prod.currency || 'USD');
    setRating(typeof prod.rating === 'number' ? String(prod.rating) : '');
    setSelectedCategories(prod.categories || []);
    setFeatured(prod.featured);
    setStatus(prod.status);
    setShowInStore(prod.showInStore);
    setPreferredTemplate(prod.preferredTemplate || '');
    setAssignedArticleIds(prod.assignedArticleIds || []);

    const linkedOffers = offers
      .filter(o => o.productId === prod.id)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    setOfferRows(
      linkedOffers.length > 0
        ? linkedOffers.map((o, idx) => ({
            id: o.id,
            platformId: o.platformId,
            platformName: o.platformName,
            affiliateUrl: o.affiliateUrl,
            currentPrice: typeof o.currentPrice === 'number' ? String(o.currentPrice) : '',
            originalPrice: typeof o.originalPrice === 'number' ? String(o.originalPrice) : '',
            currency: o.currency || prod.currency || 'USD',
            availabilityText: o.availabilityText || '',
            offerNote: o.offerNote || '',
            customButtonLabel: o.customButtonLabel || '',
            isActive: o.isActive,
            displayOrder: o.displayOrder || idx + 1
          }))
        : [makeEmptyOfferRow(1)]
    );
    setRemovedOfferIds([]);
    setPreviewTemplate('inherit');
    setIsEditorOpen(true);
  };

  const handleUploadImage = async (file: File, target: 'main' | 'gallery') => {
    setUploadingField(target);
    setError(null);
    try {
      const asset = await FirebaseAdminService.uploadMediaFile(file);
      onMediaUploaded?.(asset);
      if (target === 'main') {
        setMainImageUrl(asset.url);
      } else {
        setGalleryImages(prev => (prev.includes(asset.url) ? prev : [...prev, asset.url]));
      }
      onNotify(`Uploaded image "${asset.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleOfferUrlChange = (idx: number, nextUrl: string) => {
    const detected = detectPlatformFromUrl(nextUrl, activePlatformsList);
    setOfferRows(prev =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        return {
          ...row,
          affiliateUrl: nextUrl,
          ...(detected
            ? {
                platformId: detected.id,
                platformName: detected.name,
                autoDetectedName: detected.name
              }
            : { autoDetectedName: undefined })
        };
      })
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Product title is required.');
      return;
    }

    const numDisplayPrice = displayPrice.trim() ? Number(displayPrice) : undefined;
    const numOriginalPrice = originalPrice.trim() ? Number(originalPrice) : undefined;
    const numRating = rating.trim() ? Number(rating) : undefined;

    if (numDisplayPrice !== undefined && (!Number.isFinite(numDisplayPrice) || numDisplayPrice <= 0)) {
      setError('Display price must be a positive number or left blank.');
      return;
    }
    if (numRating !== undefined && (!Number.isFinite(numRating) || numRating < 0.5 || numRating > 5)) {
      setError('Rating must be between 0.5 and 5.0, or left blank.');
      return;
    }

    const nonEmptyOffers = offerRows.filter(r => r.affiliateUrl.trim().length > 0);
    for (let i = 0; i < nonEmptyOffers.length; i++) {
      const check = validateAffiliateUrl(nonEmptyOffers[i].affiliateUrl);
      if (!check.valid) {
        setError(`Offer #${i + 1}: ${check.reason || 'Invalid affiliate URL.'}`);
        return;
      }
    }

    setSaving(true);
    try {
      const targetId = editingProductId || sanitizeAffiliateId('', 'affprod');
      const finalSlug = sanitizeAffiliateSlug(slug, title);

      const preparedOffers: Array<Partial<AffiliateOffer>> = nonEmptyOffers.map((row, i) => {
        const plat = activePlatformsList.find(p => p.id === row.platformId);
        const cp = row.currentPrice.trim() ? Number(row.currentPrice) : undefined;
        const op = row.originalPrice.trim() ? Number(row.originalPrice) : undefined;
        return {
          id: row.id,
          productId: targetId,
          platformId: row.platformId,
          platformName: plat?.name || row.platformName,
          affiliateUrl: row.affiliateUrl.trim(),
          ...(cp && Number.isFinite(cp) && cp > 0 ? { currentPrice: cp } : {}),
          ...(op && Number.isFinite(op) && op > 0 ? { originalPrice: op } : {}),
          currency: row.currency || currency || 'USD',
          availabilityText: row.availabilityText.trim(),
          offerNote: row.offerNote.trim(),
          customButtonLabel: row.customButtonLabel.trim(),
          isActive: row.isActive,
          displayOrder: i + 1
        };
      });

      const saved = await AffiliateService.saveProductWithOffers({
        product: {
          id: targetId,
          title: title.trim(),
          slug: finalSlug,
          shortDescription: shortDescription.trim(),
          fullDescription: fullDescription.trim(),
          mainImageUrl: mainImageUrl.trim(),
          galleryImages,
          keyFeatures: keyFeaturesText
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean),
          highlights: highlightsText
            .split('\n')
            .map(s => s.trim())
            .filter(Boolean),
          specs: specs.filter(s => s.label.trim() && s.value.trim()),
          ...(numDisplayPrice !== undefined ? { displayPrice: numDisplayPrice } : {}),
          ...(numOriginalPrice !== undefined && numOriginalPrice > 0
            ? { originalPrice: numOriginalPrice }
            : {}),
          currency: currency || 'USD',
          ...(numRating !== undefined ? { rating: numRating } : {}),
          categories: selectedCategories,
          featured,
          status,
          showInStore,
          ...(preferredTemplate ? { preferredTemplate } : {}),
          assignedArticleIds,
          createdAt: createdAtOriginal
        },
        offers: preparedOffers,
        removedOfferIds
      });

      setIsEditorOpen(false);
      onNotify(
        `Saved affiliate product "${saved.product.title}" with ${saved.offers.length} offer(s).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save affiliate product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (prodId: string) => {
    try {
      await AffiliateService.deleteProduct(prodId, offers);
      setConfirmDeleteId(null);
      onNotify('Affiliate product and linked marketplace offers deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete affiliate product.');
    }
  };

  // Live Preview Bundle
  const previewItem = useMemo(() => {
    const tempId = editingProductId || 'preview-prod';
    const numPrice = displayPrice.trim() ? Number(displayPrice) : undefined;
    const numOrig = originalPrice.trim() ? Number(originalPrice) : undefined;
    const numRating = rating.trim() ? Number(rating) : undefined;
    const draftProduct: AffiliateProduct = {
      id: tempId,
      title: title.trim() || 'Sample Recommended Product Title',
      slug: sanitizeAffiliateSlug(slug, title || 'sample-product'),
      shortDescription:
        shortDescription.trim() ||
        'Concise editorial summary highlighting why this product fits reader workflows.',
      fullDescription: fullDescription.trim(),
      mainImageUrl: mainImageUrl.trim(),
      galleryImages,
      keyFeatures: keyFeaturesText
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean),
      highlights: highlightsText
        .split('\n')
        .map(s => s.trim())
        .filter(Boolean),
      specs: specs.filter(s => s.label.trim() && s.value.trim()),
      ...(numPrice && numPrice > 0 ? { displayPrice: numPrice } : {}),
      ...(numOrig && numOrig > 0 ? { originalPrice: numOrig } : {}),
      currency: currency || 'USD',
      ...(numRating && numRating > 0 ? { rating: numRating } : {}),
      categories: selectedCategories,
      featured,
      status,
      showInStore,
      ...(preferredTemplate ? { preferredTemplate } : {}),
      assignedArticleIds,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const previewOffers: AffiliateOffer[] = offerRows
      .filter(r => validateAffiliateUrl(r.affiliateUrl).valid && r.isActive)
      .map((r, i) => ({
        id: r.id,
        productId: tempId,
        platformId: r.platformId,
        platformName: activePlatformsList.find(p => p.id === r.platformId)?.name || r.platformName,
        affiliateUrl: r.affiliateUrl,
        ...(r.currentPrice.trim() && Number(r.currentPrice) > 0
          ? { currentPrice: Number(r.currentPrice) }
          : {}),
        ...(r.originalPrice.trim() && Number(r.originalPrice) > 0
          ? { originalPrice: Number(r.originalPrice) }
          : {}),
        currency: r.currency || currency || 'USD',
        availabilityText: r.availabilityText.trim(),
        offerNote: r.offerNote.trim(),
        customButtonLabel: r.customButtonLabel.trim(),
        isActive: r.isActive,
        displayOrder: i + 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }));

    if (previewOffers.length === 0) {
      previewOffers.push({
        id: 'preview-sample-offer',
        productId: tempId,
        platformId: activePlatformsList[0]?.id || 'amazon',
        platformName: activePlatformsList[0]?.name || 'Amazon',
        affiliateUrl: 'https://www.amazon.com/dp/B000000000',
        ...(numPrice && numPrice > 0 ? { currentPrice: numPrice } : {}),
        currency: currency || 'USD',
        availabilityText: 'Sample preview offer',
        isActive: true,
        displayOrder: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }

    return {
      product: draftProduct,
      offers: resolveAffiliateOffersForProduct({
        productId: tempId,
        offers: previewOffers,
        platforms: activePlatformsList,
        settings
      })
    };
  }, [
    editingProductId,
    title,
    slug,
    shortDescription,
    fullDescription,
    mainImageUrl,
    galleryImages,
    keyFeaturesText,
    highlightsText,
    specs,
    displayPrice,
    originalPrice,
    currency,
    rating,
    selectedCategories,
    featured,
    status,
    showInStore,
    preferredTemplate,
    assignedArticleIds,
    offerRows,
    activePlatformsList,
    settings
  ]);

  const effectivePreviewTemplate =
    previewTemplate !== 'inherit'
      ? previewTemplate
      : resolveAffiliateTemplateId({
          productPreferred: preferredTemplate || undefined,
          globalDefault: settings.defaultBlogTemplate
        });

  const filteredArticles = useMemo(() => {
    const q = articleSearch.trim().toLowerCase();
    return articles
      .filter(a => !q || a.title.toLowerCase().includes(q) || a.slug.toLowerCase().includes(q))
      .slice(0, 40);
  }, [articles, articleSearch]);

  if (isEditorOpen) {
    return (
      <form onSubmit={handleSave} className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <h3 className="text-lg font-serif font-bold text-stone-900">
              {editingProductId ? `Edit Affiliate Product: ${title}` : 'Create New Affiliate Product'}
            </h3>
            <p className="text-xs text-stone-500">
              One reusable product supports multiple marketplace offers, Store placement, and article embeds.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="px-4 py-2 rounded-lg border border-stone-200 bg-white text-xs font-semibold text-stone-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>Save Product &amp; Offers</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs">
            {error}
          </div>
        )}

        {/* Basic Info & Publishing Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 p-5 rounded-2xl bg-white border border-stone-200 space-y-4 text-xs">
            <h4 className="font-mono uppercase tracking-wider text-stone-500 font-semibold">
              1. Product Identity &amp; Editorial Copy
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Product Title *</span>
                <input
                  type="text"
                  value={title}
                  onChange={e => {
                    setTitle(e.target.value);
                    if (!editingProductId) setSlug(sanitizeAffiliateSlug(e.target.value));
                  }}
                  placeholder="e.g. Sony WH-1000XM5 Wireless Headphones"
                  className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
                  required
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">URL Slug (/store/affiliate/...)</span>
                <input
                  type="text"
                  value={slug}
                  onChange={e => setSlug(e.target.value)}
                  placeholder="sony-wh-1000xm5"
                  className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg font-mono"
                />
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Short Editorial Summary</span>
              <textarea
                rows={2}
                value={shortDescription}
                onChange={e => setShortDescription(e.target.value)}
                placeholder="1–2 sentences shown on cards inside articles and Store listings."
                className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Full Description (Detail Page)</span>
              <textarea
                rows={4}
                value={fullDescription}
                onChange={e => setFullDescription(e.target.value)}
                placeholder="Comprehensive evaluation notes for the Store product detail page."
                className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">
                  Key Features (one per line)
                </span>
                <textarea
                  rows={4}
                  value={keyFeaturesText}
                  onChange={e => setKeyFeaturesText(e.target.value)}
                  placeholder="Up to 30 hours battery life&#10;Multipoint Bluetooth pairing&#10;USB-C fast charging"
                  className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
                />
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">
                  Editorial Highlights / Badges (one per line)
                </span>
                <textarea
                  rows={4}
                  value={highlightsText}
                  onChange={e => setHighlightsText(e.target.value)}
                  placeholder="Best travel noise isolation tested&#10;Lightweight 250g carry weight"
                  className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
                />
              </label>
            </div>

            {/* Specs Repeater */}
            <div className="space-y-2 pt-2 border-t border-stone-100">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-stone-700">Specifications Table ({specs.length})</span>
                <button
                  type="button"
                  onClick={() => setSpecs(prev => [...prev, { label: '', value: '' }])}
                  className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Spec</span>
                </button>
              </div>
              {specs.map((row, idx) => (
                <div key={idx} className="grid grid-cols-11 gap-2 items-center">
                  <input
                    type="text"
                    value={row.label}
                    onChange={e =>
                      setSpecs(prev =>
                        prev.map((s, i) => (i === idx ? { ...s, label: e.target.value } : s))
                      )
                    }
                    placeholder="Label (e.g. Weight)"
                    className="col-span-5 px-2.5 py-1.5 bg-[#FAF9F6] border border-stone-200 rounded"
                  />
                  <input
                    type="text"
                    value={row.value}
                    onChange={e =>
                      setSpecs(prev =>
                        prev.map((s, i) => (i === idx ? { ...s, value: e.target.value } : s))
                      )
                    }
                    placeholder="Value (e.g. 250g)"
                    className="col-span-5 px-2.5 py-1.5 bg-[#FAF9F6] border border-stone-200 rounded"
                  />
                  <button
                    type="button"
                    onClick={() => setSpecs(prev => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 p-1.5 text-stone-400 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Visibility, Pricing, Categories & Template */}
          <div className="lg:col-span-4 space-y-5">
            <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4 text-xs">
              <h4 className="font-mono uppercase tracking-wider text-stone-500 font-semibold">
                2. Visibility &amp; Template
              </h4>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Publishing Status</span>
                <select
                  value={status}
                  onChange={e => setStatus(e.target.value as 'draft' | 'published')}
                  className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
                >
                  <option value="draft">Draft (Admin Preview Only)</option>
                  <option value="published">Published (Live)</option>
                </select>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInStore}
                  onChange={e => setShowInStore(e.target.checked)}
                />
                <span className="font-semibold text-stone-800">Show on Public Store (/store)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={e => setFeatured(e.target.checked)}
                />
                <span className="font-semibold text-stone-800">Mark as Featured Pick</span>
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">
                  Preferred Display Template
                </span>
                <select
                  value={preferredTemplate}
                  onChange={e => setPreferredTemplate(e.target.value as AffiliateTemplateId | '')}
                  className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
                >
                  <option value="">Inherit Global Default ({settings.defaultBlogTemplate})</option>
                  {AFFILIATE_TEMPLATE_OPTIONS.map(opt => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-stone-100">
                <label className="space-y-1 block">
                  <span className="font-semibold text-stone-700 block">Display Price</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={displayPrice}
                    onChange={e => setDisplayPrice(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-2.5 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg tabular-nums"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-semibold text-stone-700 block">Original Price</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={originalPrice}
                    onChange={e => setOriginalPrice(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-2.5 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg tabular-nums"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="font-semibold text-stone-700 block">Currency</span>
                  <input
                    type="text"
                    maxLength={3}
                    value={currency}
                    onChange={e => setCurrency(e.target.value.toUpperCase())}
                    placeholder="USD"
                    className="w-full px-2.5 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg font-mono uppercase"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Optional Editorial Rating (0.5 – 5.0)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="5"
                  value={rating}
                  onChange={e => setRating(e.target.value)}
                  placeholder="Leave empty if unrated"
                  className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg tabular-nums"
                />
              </label>
            </div>

            {/* Categories */}
            <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3 text-xs">
              <h4 className="font-mono uppercase tracking-wider text-stone-500 font-semibold">
                3. Categories
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(
                  new Set([...categories.map(c => c.name), ...selectedCategories])
                ).map(catName => {
                  const active = selectedCategories.includes(catName);
                  return (
                    <button
                      key={catName}
                      type="button"
                      onClick={() =>
                        setSelectedCategories(prev =>
                          active ? prev.filter(c => c !== catName) : [...prev, catName]
                        )
                      }
                      className={`px-2.5 py-1 rounded border cursor-pointer transition-colors ${
                        active
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-[#FAF9F6] text-stone-700 border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      {catName}
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customCategoryInput}
                  onChange={e => setCustomCategoryInput(e.target.value)}
                  placeholder="Add custom category..."
                  className="flex-1 px-2.5 py-1.5 bg-[#FAF9F6] border border-stone-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = customCategoryInput.trim();
                    if (clean && !selectedCategories.includes(clean)) {
                      setSelectedCategories(prev => [...prev, clean]);
                      setCustomCategoryInput('');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 font-semibold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Media & Gallery */}
        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4 text-xs">
          <h4 className="font-mono uppercase tracking-wider text-stone-500 font-semibold">
            4. Product Photography (Existing Media Library &amp; Upload)
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <span className="font-semibold text-stone-700 block">Main Product Image URL</span>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={mainImageUrl}
                  onChange={e => setMainImageUrl(e.target.value)}
                  placeholder="https://eirvan.com/uploads/media/..."
                  className="flex-1 min-w-[200px] px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
                />
                <label className="px-3 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  {uploadingField === 'main' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadImage(f, 'main');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setMediaPickerTarget('main')}
                  className="px-3 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Media Library</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <span className="font-semibold text-stone-700 block">
                Gallery Images ({galleryImages.length})
              </span>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={galleryUrlInput}
                  onChange={e => setGalleryUrlInput(e.target.value)}
                  placeholder="Paste additional image URL..."
                  className="flex-1 min-w-[180px] px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = galleryUrlInput.trim();
                    if (clean && !galleryImages.includes(clean)) {
                      setGalleryImages(prev => [...prev, clean]);
                      setGalleryUrlInput('');
                    }
                  }}
                  className="px-3 py-2 rounded-lg bg-stone-100 hover:bg-stone-200 font-semibold cursor-pointer"
                >
                  Add URL
                </button>
                <label className="px-3 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  {uploadingField === 'gallery' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadImage(f, 'gallery');
                      e.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setMediaPickerTarget('gallery')}
                  className="px-3 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Pick</span>
                </button>
              </div>
              {galleryImages.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {galleryImages.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="relative w-14 h-14 rounded-lg border border-stone-200 bg-[#FAF9F6] overflow-hidden"
                    >
                      <img src={url} alt="" className="w-full h-full object-contain p-1" />
                      <button
                        type="button"
                        onClick={() => setGalleryImages(prev => prev.filter((_, i) => i !== idx))}
                        className="absolute top-0.5 right-0.5 bg-stone-900/80 text-white rounded-full p-0.5 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Multi-Marketplace Offers Builder */}
        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-mono uppercase tracking-wider text-stone-500 font-semibold">
                5. Marketplace Affiliate Offers ({offerRows.length})
              </h4>
              <p className="text-[11px] text-stone-500 mt-0.5">
                Paste any affiliate link to auto-detect Amazon, Daraz, eBay, Etsy, AliExpress, or Walmart—or pick manually. Multiple offers per marketplace (e.g. Amazon US + Amazon UK) are supported.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOfferRows(prev => [...prev, makeEmptyOfferRow(prev.length + 1)])}
              className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-blue-900 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Offer</span>
            </button>
          </div>

          <div className="space-y-3">
            {offerRows.map((row, idx) => {
              const urlStatus = row.affiliateUrl.trim()
                ? validateAffiliateUrl(row.affiliateUrl)
                : null;
              return (
                <div
                  key={row.id}
                  className="p-4 rounded-xl bg-[#FAF9F6] border border-stone-200 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-stone-700">
                      Offer #{idx + 1}
                      {row.autoDetectedName && (
                        <span className="ml-2 text-emerald-700 font-normal">
                          · Auto-detected {row.autoDetectedName}
                        </span>
                      )}
                    </span>

                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={row.isActive}
                          onChange={e =>
                            setOfferRows(prev =>
                              prev.map((r, i) => (i === idx ? { ...r, isActive: e.target.checked } : r))
                            )
                          }
                        />
                        <span className="font-semibold text-stone-700">Active Offer</span>
                      </label>

                      {offerRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setRemovedOfferIds(prev => [...prev, row.id]);
                            setOfferRows(prev => prev.filter((_, i) => i !== idx));
                          }}
                          className="p-1 text-stone-400 hover:text-rose-700 cursor-pointer"
                          title="Remove offer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <label className="space-y-1 block sm:col-span-2">
                      <span className="font-semibold text-stone-700 block">
                        Affiliate URL * (auto-detects platform)
                      </span>
                      <input
                        type="url"
                        value={row.affiliateUrl}
                        onChange={e => handleOfferUrlChange(idx, e.target.value)}
                        placeholder="https://www.amazon.com/dp/...?tag=eirvan-20"
                        className={`w-full px-3 py-2 bg-white border rounded-lg ${
                          urlStatus && !urlStatus.valid ? 'border-rose-400' : 'border-stone-200'
                        }`}
                      />
                      {urlStatus && !urlStatus.valid && (
                        <span className="text-[11px] text-rose-700 block">{urlStatus.reason}</span>
                      )}
                    </label>

                    <label className="space-y-1 block">
                      <span className="font-semibold text-stone-700 block">Marketplace Platform</span>
                      <select
                        value={row.platformId}
                        onChange={e => {
                          const plat = activePlatformsList.find(p => p.id === e.target.value);
                          setOfferRows(prev =>
                            prev.map((r, i) =>
                              i === idx
                                ? { ...r, platformId: e.target.value, platformName: plat?.name }
                                : r
                            )
                          );
                        }}
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                      >
                        {activePlatformsList.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1 block">
                      <span className="font-semibold text-stone-700 block">Custom CTA Label (optional)</span>
                      <input
                        type="text"
                        value={row.customButtonLabel}
                        onChange={e =>
                          setOfferRows(prev =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, customButtonLabel: e.target.value } : r
                            )
                          )
                        }
                        placeholder="e.g. Check US Price"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                      />
                    </label>

                    <label className="space-y-1 block">
                      <span className="font-semibold text-stone-700 block">Offer Price (optional)</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.currentPrice}
                        onChange={e =>
                          setOfferRows(prev =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, currentPrice: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Leave blank if hidden"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg tabular-nums"
                      />
                    </label>

                    <label className="space-y-1 block">
                      <span className="font-semibold text-stone-700 block">Original Price</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={row.originalPrice}
                        onChange={e =>
                          setOfferRows(prev =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, originalPrice: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Optional"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg tabular-nums"
                      />
                    </label>

                    <label className="space-y-1 block">
                      <span className="font-semibold text-stone-700 block">Availability Label</span>
                      <input
                        type="text"
                        value={row.availabilityText}
                        onChange={e =>
                          setOfferRows(prev =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, availabilityText: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Optional (e.g. US Warehouse)"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                      />
                    </label>

                    <label className="space-y-1 block">
                      <span className="font-semibold text-stone-700 block">Offer Note</span>
                      <input
                        type="text"
                        value={row.offerNote}
                        onChange={e =>
                          setOfferRows(prev =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, offerNote: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Optional (e.g. Official seller store)"
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Assign to Blog Articles */}
        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-mono uppercase tracking-wider text-stone-500 font-semibold">
                6. Quick Article Assignment ({assignedArticleIds.length} selected)
              </h4>
              <p className="text-[11px] text-stone-500">
                Assign this product to articles automatically (before Sources), or build custom placements inside the Story Composer.
              </p>
            </div>
            <input
              type="search"
              value={articleSearch}
              onChange={e => setArticleSearch(e.target.value)}
              placeholder="Filter articles..."
              className="px-3 py-1.5 bg-[#FAF9F6] border border-stone-200 rounded-lg w-56"
            />
          </div>

          <div className="max-h-44 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
            {filteredArticles.map(art => {
              const checked = assignedArticleIds.includes(art.id);
              return (
                <label
                  key={art.id}
                  className={`p-2.5 rounded-lg border flex items-center gap-2.5 cursor-pointer ${
                    checked ? 'bg-blue-50/70 border-blue-900' : 'bg-[#FAF9F6] border-stone-200'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={e =>
                      setAssignedArticleIds(prev =>
                        e.target.checked ? [...prev, art.id] : prev.filter(id => id !== art.id)
                      )
                    }
                  />
                  <span className="truncate font-medium text-stone-800">{art.title}</span>
                  <span className="text-[10px] font-mono text-stone-400 shrink-0 ml-auto">
                    {art.status}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Live Responsive Template Preview */}
        <div className="p-5 rounded-2xl bg-[#FAF9F6] border border-stone-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3">
            <div className="text-xs font-mono uppercase tracking-wider text-stone-700 font-semibold">
              Live Template Preview ({effectivePreviewTemplate})
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={previewTemplate}
                onChange={e => setPreviewTemplate(e.target.value as AffiliateTemplateId | 'inherit')}
                className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg"
              >
                <option value="inherit">Resolved Default ({effectivePreviewTemplate})</option>
                {AFFILIATE_TEMPLATE_OPTIONS.map(opt => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="inline-flex rounded-lg border border-stone-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`px-2.5 py-1 rounded inline-flex items-center gap-1 cursor-pointer ${
                    previewDevice === 'desktop' ? 'bg-stone-900 text-white' : 'text-stone-600'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`px-2.5 py-1 rounded inline-flex items-center gap-1 cursor-pointer ${
                    previewDevice === 'mobile' ? 'bg-stone-900 text-white' : 'text-stone-600'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>
            </div>
          </div>

          <div
            className={`mx-auto transition-all ${
              previewDevice === 'mobile' ? 'max-w-[390px] border border-dashed border-stone-300 p-3 rounded-xl bg-white' : 'w-full'
            }`}
          >
            <AffiliateTemplateDisplay
              items={[previewItem]}
              template={effectivePreviewTemplate}
              settings={settings}
              recommendationLabel={settings.defaultRecommendationLabel}
              source="article"
              isPreview
            />
          </div>
        </div>

        {/* Media Picker Modal */}
        {mediaPickerTarget && (
          <div className="fixed inset-0 z-50 bg-stone-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-stone-200 max-w-3xl w-full max-h-[80vh] flex flex-col overflow-hidden">
              <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
                <h4 className="font-serif font-bold text-stone-900 text-base">
                  Select Image from Media Library
                </h4>
                <button
                  type="button"
                  onClick={() => setMediaPickerTarget(null)}
                  className="p-1 text-stone-500 hover:text-stone-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto grid grid-cols-2 sm:grid-cols-4 gap-3">
                {imageAssets.length === 0 ? (
                  <p className="col-span-full text-xs text-stone-500 py-8 text-center">
                    No uploaded images found in Media Library yet. Use the Upload button directly.
                  </p>
                ) : (
                  imageAssets.map(asset => (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => {
                        if (mediaPickerTarget === 'main') {
                          setMainImageUrl(asset.url);
                        } else {
                          setGalleryImages(prev =>
                            prev.includes(asset.url) ? prev : [...prev, asset.url]
                          );
                        }
                        setMediaPickerTarget(null);
                      }}
                      className="border border-stone-200 hover:border-blue-900 rounded-xl overflow-hidden text-left bg-[#FAF9F6] cursor-pointer"
                    >
                      <div className="aspect-square bg-white">
                        <img
                          src={asset.url}
                          alt={asset.alt || asset.name}
                          className="w-full h-full object-contain p-1.5"
                        />
                      </div>
                      <div className="px-2 py-1.5 text-[11px] font-medium text-stone-700 truncate">
                        {asset.name}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search affiliate products..."
              className="pl-8 pr-3 py-2 text-xs bg-white border border-stone-200 rounded-lg w-60"
            />
          </div>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
          >
            <option value="all">All ({products.length})</option>
            <option value="published">Published ({products.filter(p => p.status === 'published').length})</option>
            <option value="draft">Drafts ({products.filter(p => p.status === 'draft').length})</option>
            <option value="store">
              In Store ({products.filter(p => p.status === 'published' && p.showInStore).length})
            </option>
          </select>
        </div>

        <button
          type="button"
          onClick={openNewProduct}
          className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Affiliate Product</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs">
          {error}
        </div>
      )}

      {filteredProducts.length === 0 ? (
        <div className="p-10 text-center bg-white border border-stone-200 rounded-2xl space-y-3">
          <p className="text-sm text-stone-600">
            No affiliate products created yet. Add your first reusable product and attach Amazon, Daraz, eBay, or custom marketplace offers.
          </p>
          <button
            type="button"
            onClick={openNewProduct}
            className="px-4 py-2 bg-stone-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
          >
            Create First Affiliate Product
          </button>
        </div>
      ) : (
        <div className="border border-stone-200 bg-white rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 bg-[#FAF9F6] text-[11px] font-mono uppercase tracking-wider text-stone-500">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Offers</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">Status &amp; Store</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredProducts.map(prod => {
                  const linkedOffers = offers.filter(o => o.productId === prod.id);
                  const activeCount = linkedOffers.filter(o => o.isActive).length;
                  const priceStr = formatAffiliatePrice(prod.displayPrice, prod.currency);

                  return (
                    <tr key={prod.id} className="hover:bg-[#FAF9F6]/60">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-lg border border-stone-200 bg-[#FAF9F6] overflow-hidden shrink-0 flex items-center justify-center">
                            {prod.mainImageUrl ? (
                              <img
                                src={prod.mainImageUrl}
                                alt={prod.title}
                                className="w-full h-full object-contain p-1"
                              />
                            ) : (
                              <ImageIcon className="w-4 h-4 text-stone-300" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-stone-900 truncate max-w-xs">
                              {prod.title}
                            </div>
                            <div className="text-[11px] font-mono text-stone-400">
                              /{prod.slug}
                              {prod.featured && ' · Featured'}
                              {prod.rating ? ` · ★ ${prod.rating}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-stone-700">
                        {activeCount} active / {linkedOffers.length} total
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-stone-800">
                        {priceStr || <span className="text-stone-400">—</span>}
                      </td>
                      <td className="py-3 px-4 space-x-1.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10px] uppercase ${
                            prod.status === 'published'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {prod.status}
                        </span>
                        {prod.showInStore && (
                          <span className="px-2 py-0.5 rounded font-mono text-[10px] uppercase bg-blue-100 text-blue-900">
                            Store
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        {prod.status === 'published' && prod.showInStore && (
                          <a
                            href={`/store/affiliate/${prod.slug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex p-1.5 text-stone-500 hover:text-blue-900 rounded"
                            title="Open public affiliate product page"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditProduct(prod)}
                          className="p-1.5 text-stone-600 hover:text-blue-900 hover:bg-blue-50 rounded cursor-pointer"
                          title="Edit product & offers"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === prod.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(prod.id)}
                              className="px-2 py-1 bg-rose-700 text-white rounded text-[11px] cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 bg-stone-200 text-stone-700 rounded text-[11px] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(prod.id)}
                            className="p-1.5 text-stone-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                            title="Delete product"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
