import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  ExternalLink,
  FolderOpen,
  Link2,
  Loader2,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type { CategoryHubConfig, MediaAsset } from '../../types/blog';
import type { AffiliateProduct } from '../../types/affiliate';
import type {
  SponsoredProduct,
  SponsoredProductStatus,
  SponsorshipCampaign,
  SponsorshipPlacementSlot
} from '../../types/sponsorship';
import {
  SPONSORSHIP_DISCLOSURE_PRESETS,
  SPONSORSHIP_PLACEMENT_OPTIONS
} from '../../data/sponsorshipDefaults';
import { SponsorshipService } from '../../services/sponsorship-service';
import { FirebaseAdminService } from '../../services/firebase-admin';
import {
  sanitizeSponsorshipAssetUrl,
  sanitizeSponsorshipId,
  sanitizeSponsorshipSlug,
  validateSponsorshipUrl
} from '../../utils/sponsorshipSecurity';

interface SponsoredProductsEditorProps {
  products: SponsoredProduct[];
  campaigns: SponsorshipCampaign[];
  affiliateProducts: AffiliateProduct[];
  categories: CategoryHubConfig[];
  mediaAssets: MediaAsset[];
  onMediaUploaded?: (asset: MediaAsset) => void;
  onNotify: (msg: string) => void;
}

const STORE_ELIGIBLE_SLOTS = SPONSORSHIP_PLACEMENT_OPTIONS.filter(
  o => o.surface === 'Store' || o.surface === 'Homepage' || o.surface === 'Sponsorship Hub'
);

export const SponsoredProductsEditor: React.FC<SponsoredProductsEditorProps> = ({
  products,
  campaigns,
  affiliateProducts,
  categories,
  mediaAssets,
  onMediaUploaded,
  onNotify
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SponsoredProductStatus>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form
  const [campaignId, setCampaignId] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [ctaText, setCtaText] = useState('Learn More');
  const [disclosureLabel, setDisclosureLabel] = useState('Promoted Product');
  const [category, setCategory] = useState('');
  const [linkedAffiliateProductId, setLinkedAffiliateProductId] = useState('');
  const [placementSlots, setPlacementSlots] = useState<SponsorshipPlacementSlot[]>(['store-featured']);
  const [status, setStatus] = useState<SponsoredProductStatus>('draft');
  const [isFeatured, setIsFeatured] = useState(false);
  const [displayOrder, setDisplayOrder] = useState('1');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [endDate, setEndDate] = useState('');
  const [originalCreatedAt, setOriginalCreatedAt] = useState<string | undefined>(undefined);

  const imageAssets = useMemo(() => mediaAssets.filter(m => m.mediaType === 'image'), [mediaAssets]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(p => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.advertiserName.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q)
      );
    });
  }, [products, search, statusFilter]);

  const openCreate = () => {
    const firstCamp = campaigns.find(c => c.status === 'active') || campaigns[0];
    setEditingId(null);
    setCampaignId(firstCamp?.id || '');
    setTitle('');
    setSlug('');
    setShortDescription('');
    setImageUrl('');
    setTargetUrl(firstCamp?.targetUrl || '');
    setCtaText('Learn More');
    setDisclosureLabel(firstCamp?.disclosureLabel || 'Promoted Product');
    setCategory(categories[0]?.name || '');
    setLinkedAffiliateProductId('');
    setPlacementSlots(['store-featured']);
    setStatus('draft');
    setIsFeatured(false);
    setDisplayOrder(String(products.length + 1));
    setStartDate(firstCamp?.startDate ? firstCamp.startDate.slice(0, 16) : new Date().toISOString().slice(0, 16));
    setEndDate(firstCamp?.endDate ? firstCamp.endDate.slice(0, 16) : '');
    setOriginalCreatedAt(undefined);
    setError(null);
    setIsFormOpen(true);
  };

  const openEdit = (prod: SponsoredProduct) => {
    setEditingId(prod.id);
    setCampaignId(prod.campaignId);
    setTitle(prod.title);
    setSlug(prod.slug);
    setShortDescription(prod.shortDescription);
    setImageUrl(prod.imageUrl || '');
    setTargetUrl(prod.targetUrl);
    setCtaText(prod.ctaText);
    setDisclosureLabel(prod.disclosureLabel || '');
    setCategory(prod.category || '');
    setLinkedAffiliateProductId(prod.linkedAffiliateProductId || '');
    setPlacementSlots(prod.placementSlots || []);
    setStatus(prod.status);
    setIsFeatured(prod.isFeatured);
    setDisplayOrder(String(prod.displayOrder));
    setStartDate(prod.startDate ? prod.startDate.slice(0, 16) : new Date().toISOString().slice(0, 16));
    setEndDate(prod.endDate ? prod.endDate.slice(0, 16) : '');
    setOriginalCreatedAt(prod.createdAt);
    setError(null);
    setIsFormOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) {
      setError('Select an image file (JPG, PNG, WebP, AVIF, SVG).');
      return;
    }
    setUploadingImg(true);
    setError(null);
    try {
      const asset = await FirebaseAdminService.uploadMediaFile(file, {
        alt: title || 'Sponsored product visual'
      });
      onMediaUploaded?.(asset);
      setImageUrl(asset.url);
      onNotify(`Uploaded "${asset.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const camp = campaigns.find(c => c.id === campaignId);
    if (!camp) {
      setError('Select a valid Sponsorship Campaign.');
      return;
    }
    const urlCheck = validateSponsorshipUrl(targetUrl);
    if (!urlCheck.valid) {
      setError(`Target URL invalid: ${urlCheck.reason || 'Must be a valid https:// URL.'}`);
      return;
    }
    const safeSlug = sanitizeSponsorshipSlug(slug || title);
    if (!safeSlug || !title.trim()) {
      setError('Product title and URL slug are required.');
      return;
    }
    const safeImg = imageUrl.trim() ? sanitizeSponsorshipAssetUrl(imageUrl) : '';
    if (imageUrl.trim() && !safeImg) {
      setError('Product image URL must be valid https:// or site-relative path.');
      return;
    }

    const nowIso = new Date().toISOString();
    const id = editingId || sanitizeSponsorshipId(`spprod-${safeSlug}-${Date.now().toString(36)}`);

    setSaving(true);
    try {
      await SponsorshipService.saveSponsoredProduct({
        id,
        campaignId: camp.id,
        advertiserId: camp.advertiserId,
        advertiserName: camp.advertiserName,
        ...(camp.brandLogoUrl ? { brandLogoUrl: camp.brandLogoUrl } : {}),
        title: title.trim(),
        slug: safeSlug,
        shortDescription: shortDescription.trim(),
        ...(safeImg ? { imageUrl: safeImg } : {}),
        targetUrl: urlCheck.normalizedUrl,
        ctaText: ctaText.trim() || 'Learn More',
        ...(disclosureLabel.trim() ? { disclosureLabel: disclosureLabel.trim() } : {}),
        ...(category.trim() ? { category: category.trim() } : {}),
        ...(linkedAffiliateProductId ? { linkedAffiliateProductId } : {}),
        placementSlots,
        status,
        isFeatured,
        displayOrder: Math.max(0, Math.round(Number(displayOrder) || 0)),
        startDate: new Date(startDate).toISOString(),
        ...(endDate ? { endDate: new Date(endDate).toISOString() } : {}),
        createdAt: originalCreatedAt || nowIso,
        updatedAt: nowIso
      });
      onNotify(editingId ? `Updated sponsored product "${title.trim()}".` : `Created sponsored product "${title.trim()}".`);
      setIsFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save sponsored product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (prod: SponsoredProduct) => {
    try {
      await SponsorshipService.deleteSponsoredProduct(prod.id);
      setConfirmDeleteId(null);
      onNotify(`Deleted sponsored product "${prod.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-stone-100 border border-stone-200 rounded-xl p-4 text-xs text-stone-700 leading-relaxed">
        <strong>Clear Separation from Affiliate Products:</strong> Sponsored products represent paid brand placements governed by sponsorship schedules and explicit <em>Sponsored / Promoted Product</em> disclosures. If you link an optional Affiliate Product below, both disclosures remain clearly separated so affiliate commissions are never mislabeled as paid sponsorships or vice versa.
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'published', 'paused', 'draft'] as const).map(st => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border capitalize cursor-pointer ${
                statusFilter === st
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-white text-stone-700 border-stone-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search sponsored products..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg w-56"
            />
          </div>
          <button
            type="button"
            onClick={openCreate}
            disabled={campaigns.length === 0}
            className="px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
            <span>New Sponsored Product</span>
          </button>
        </div>
      </div>

      {isFormOpen && (
        <form onSubmit={handleSave} className="bg-white border border-stone-300 rounded-2xl p-6 space-y-5 shadow-sm text-xs">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <h3 className="text-base font-serif font-bold text-stone-900">
              {editingId ? 'Edit Sponsored Product' : 'Add Sponsored Product / Service'}
            </h3>
            <button type="button" onClick={() => setIsFormOpen(false)} className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Parent Campaign *</span>
              <select
                required
                value={campaignId}
                onChange={e => setCampaignId(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Select campaign...</option>
                {campaigns.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.advertiserName}) · {c.status}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Product / Service Name *</span>
              <input
                type="text"
                required
                value={title}
                onChange={e => {
                  const val = e.target.value;
                  setTitle(val);
                  if (!editingId) setSlug(sanitizeSponsorshipSlug(val));
                }}
                placeholder="CloudVault Enterprise Suite"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Slug *</span>
              <input
                type="text"
                required
                value={slug}
                onChange={e => setSlug(sanitizeSponsorshipSlug(e.target.value))}
                className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Destination URL *</span>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={e => setTargetUrl(e.target.value)}
                placeholder="https://sponsor.example.com/product"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">CTA Button Label</span>
              <input
                type="text"
                value={ctaText}
                onChange={e => setCtaText(e.target.value)}
                placeholder="Explore Solution"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Disclosure Label</span>
              <select
                value={disclosureLabel}
                onChange={e => setDisclosureLabel(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Use Campaign / Global Default</option>
                {SPONSORSHIP_DISCLOSURE_PRESETS.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Store Category (optional)</span>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">All Categories</option>
                {categories.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">
                Link Existing Affiliate Product (Optional)
              </span>
              <select
                value={linkedAffiliateProductId}
                onChange={e => setLinkedAffiliateProductId(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">None (Pure Sponsored Promotion)</option>
                {affiliateProducts.map(ap => (
                  <option key={ap.id} value={ap.id}>
                    {ap.title} ({ap.status})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Status</span>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as SponsoredProductStatus)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="draft">Draft</option>
                <option value="published">Published (Live within Schedule)</option>
                <option value="paused">Paused</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Start Date *</span>
              <input
                type="datetime-local"
                required
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">End Date (optional)</span>
              <input
                type="datetime-local"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Display Order</span>
              <input
                type="number"
                min={0}
                value={displayOrder}
                onChange={e => setDisplayOrder(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>
          </div>

          <div className="space-y-1">
            <span className="font-semibold text-stone-700 block">Product Visual URL (optional)</span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={imageUrl}
                onChange={e => setImageUrl(e.target.value)}
                placeholder="https://... or /uploads/media/..."
                className="flex-1 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
              <label className="px-3 py-2 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg cursor-pointer inline-flex items-center gap-1">
                {uploadingImg ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>Upload</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => setShowPicker(v => !v)}
                className="px-3 py-2 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Library</span>
              </button>
            </div>
            {showPicker && (
              <div className="mt-2 p-2 bg-stone-50 border border-stone-200 rounded-xl grid grid-cols-4 sm:grid-cols-8 gap-2 max-h-36 overflow-y-auto">
                {imageAssets.map(img => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => {
                      setImageUrl(img.url);
                      setShowPicker(false);
                    }}
                    className="p-1 bg-white border border-stone-200 rounded cursor-pointer"
                  >
                    <img src={img.url} alt={img.alt || img.name} className="w-full h-12 object-cover rounded" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Promotional Copy *</span>
            <textarea
              required
              rows={2}
              value={shortDescription}
              onChange={e => setShortDescription(e.target.value)}
              placeholder="Concise sponsored value proposition shown in Store & brand cards..."
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            />
          </label>

          <div className="space-y-2">
            <span className="font-semibold text-stone-700 block">Storefront / Showcase Slots</span>
            <div className="flex flex-wrap gap-2">
              {STORE_ELIGIBLE_SLOTS.map(opt => {
                const checked = placementSlots.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer ${
                      checked ? 'bg-amber-50 border-amber-500 text-amber-950' : 'bg-stone-50 border-stone-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setPlacementSlots(
                          checked
                            ? placementSlots.filter(s => s !== opt.value)
                            : [...placementSlots, opt.value]
                        )
                      }
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-200">
            <label className="inline-flex items-center gap-2 font-medium text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={e => setIsFeatured(e.target.checked)}
              />
              <span>Feature Prominently in Store Sponsored Shelf</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-4 py-2 bg-stone-100 text-stone-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-stone-900 hover:bg-blue-900 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Save Product' : 'Create Product'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredProducts.length === 0 ? (
          <div className="col-span-full bg-white border border-stone-200 rounded-2xl p-8 text-center text-xs text-stone-500">
            No sponsored products configured yet.
          </div>
        ) : (
          filteredProducts.map(prod => (
            <div key={prod.id} className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  {prod.imageUrl && (
                    <img
                      src={prod.imageUrl}
                      alt={prod.title}
                      className="w-16 h-12 object-cover rounded-lg border border-stone-200 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-serif font-bold text-stone-900 truncate">{prod.title}</h4>
                      {prod.isFeatured && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono bg-amber-50 text-amber-800 border border-amber-200 px-1.5 py-0.5 rounded">
                          <Star className="w-2.5 h-2.5 fill-amber-600 text-amber-600" /> Featured
                        </span>
                      )}
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700">
                        {prod.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      Sponsor: <strong>{prod.advertiserName}</strong> · Order #{prod.displayOrder}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(prod)}
                    className="p-1.5 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg text-stone-700 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {confirmDeleteId === prod.id ? (
                    <button
                      type="button"
                      onClick={() => handleDelete(prod)}
                      className="px-2 py-1 bg-rose-700 text-white text-[11px] rounded-lg cursor-pointer"
                    >
                      Confirm
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(prod.id)}
                      className="p-1.5 text-stone-400 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs text-stone-600 line-clamp-2">{prod.shortDescription}</p>

              <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                {prod.linkedAffiliateProductId && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-900 rounded border border-blue-200 font-mono">
                    <Link2 className="w-3 h-3" /> Linked Affiliate Catalog
                  </span>
                )}
                <a
                  href={prod.targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-900 hover:underline truncate max-w-xs"
                >
                  <span>{prod.ctaText}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
