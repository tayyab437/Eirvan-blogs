import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Eye,
  Loader2,
  Monitor,
  Pause,
  Play,
  Plus,
  Smartphone,
  Trash2,
  X
} from 'lucide-react';
import type { Article, CategoryHubConfig } from '../../types/blog';
import type {
  SponsoredPlacement,
  SponsoredProduct,
  SponsorshipCampaign,
  SponsorshipCardStyle,
  SponsorshipGlobalSettings,
  SponsorshipPlacementSlot,
  SponsorshipPlacementStatus
} from '../../types/sponsorship';
import {
  SPONSORSHIP_CARD_STYLES,
  SPONSORSHIP_DISCLOSURE_PRESETS,
  SPONSORSHIP_PLACEMENT_OPTIONS
} from '../../data/sponsorshipDefaults';
import { SponsorshipService } from '../../services/sponsorship-service';
import {
  isPlacementCurrentlyEligible,
  sanitizeSponsorshipAssetUrl,
  sanitizeSponsorshipId,
  sanitizeSponsorshipSlug,
  validateSponsorshipUrl
} from '../../utils/sponsorshipSecurity';
import { SponsoredPlacementCard } from '../sponsorship/SponsoredPlacementCard';

interface SponsorshipPlacementsManagerProps {
  placements: SponsoredPlacement[];
  campaigns: SponsorshipCampaign[];
  products: SponsoredProduct[];
  articles: Article[];
  categories: CategoryHubConfig[];
  settings: SponsorshipGlobalSettings;
  onNotify: (msg: string) => void;
}

export const SponsorshipPlacementsManager: React.FC<SponsorshipPlacementsManagerProps> = ({
  placements,
  campaigns,
  products,
  articles,
  categories,
  settings,
  onNotify
}) => {
  const [slotFilter, setSlotFilter] = useState<'all' | SponsorshipPlacementSlot>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SponsorshipPlacementStatus>('all');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [sponsoredProductId, setSponsoredProductId] = useState('');
  const [slot, setSlot] = useState<SponsorshipPlacementSlot>('homepage-featured');
  const [headingId, setHeadingId] = useState('');
  const [headline, setHeadline] = useState('');
  const [summary, setSummary] = useState('');
  const [ctaText, setCtaText] = useState('Learn More');
  const [targetUrl, setTargetUrl] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [cardStyleOverride, setCardStyleOverride] = useState<SponsorshipCardStyle | ''>('');
  const [disclosureLabelOverride, setDisclosureLabelOverride] = useState('');
  const [targetCategory, setTargetCategory] = useState('');
  const [targetArticleIds, setTargetArticleIds] = useState<string[]>([]);
  const [priority, setPriority] = useState('10');
  const [displayOrder, setDisplayOrder] = useState('1');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<SponsorshipPlacementStatus>('draft');
  const [originalCreatedAt, setOriginalCreatedAt] = useState<string | undefined>(undefined);

  const campaignMap = useMemo(() => {
    const m = new Map<string, SponsorshipCampaign>();
    campaigns.forEach(c => m.set(c.id, c));
    return m;
  }, [campaigns]);

  const filteredPlacements = useMemo(() => {
    return placements.filter(p => {
      if (slotFilter !== 'all' && p.slot !== slotFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      return true;
    });
  }, [placements, slotFilter, statusFilter]);

  const openCreate = () => {
    const firstCamp = campaigns.find(c => c.status === 'active') || campaigns[0];
    setEditingId(null);
    setTitle('');
    setCampaignId(firstCamp?.id || '');
    setSponsoredProductId('');
    setSlot('homepage-featured');
    setHeadingId('');
    setHeadline('');
    setSummary('');
    setCtaText('Explore Partner');
    setTargetUrl(firstCamp?.targetUrl || '');
    setImageUrl('');
    setCardStyleOverride('');
    setDisclosureLabelOverride('');
    setTargetCategory('');
    setTargetArticleIds([]);
    setPriority('10');
    setDisplayOrder(String(placements.length + 1));
    setStartDate(firstCamp?.startDate ? firstCamp.startDate.slice(0, 16) : new Date().toISOString().slice(0, 16));
    setEndDate(firstCamp?.endDate ? firstCamp.endDate.slice(0, 16) : '');
    setStatus('draft');
    setOriginalCreatedAt(undefined);
    setError(null);
    setIsFormOpen(true);
  };

  const openEdit = (plc: SponsoredPlacement) => {
    setEditingId(plc.id);
    setTitle(plc.title);
    setCampaignId(plc.campaignId);
    setSponsoredProductId(plc.sponsoredProductId || '');
    setSlot(plc.slot);
    setHeadingId(plc.headingId || '');
    setHeadline(plc.headline);
    setSummary(plc.summary);
    setCtaText(plc.ctaText);
    setTargetUrl(plc.targetUrl);
    setImageUrl(plc.imageUrl || '');
    setCardStyleOverride(plc.cardStyleOverride || '');
    setDisclosureLabelOverride(plc.disclosureLabelOverride || '');
    setTargetCategory(plc.targetCategory || '');
    setTargetArticleIds(plc.targetArticleIds || []);
    setPriority(String(plc.priority));
    setDisplayOrder(String(plc.displayOrder));
    setStartDate(plc.startDate ? plc.startDate.slice(0, 16) : new Date().toISOString().slice(0, 16));
    setEndDate(plc.endDate ? plc.endDate.slice(0, 16) : '');
    setStatus(plc.status);
    setOriginalCreatedAt(plc.createdAt);
    setError(null);
    setIsFormOpen(true);
  };

  const applySponsoredProductDefaults = (prodId: string) => {
    setSponsoredProductId(prodId);
    const prod = products.find(p => p.id === prodId);
    if (!prod) return;
    if (!title.trim()) setTitle(`${prod.title} — ${slot}`);
    if (!headline.trim()) setHeadline(prod.title);
    if (!summary.trim()) setSummary(prod.shortDescription);
    if (!targetUrl.trim()) setTargetUrl(prod.targetUrl);
    if (!imageUrl.trim() && prod.imageUrl) setImageUrl(prod.imageUrl);
    if (prod.ctaText) setCtaText(prod.ctaText);
    if (prod.campaignId) setCampaignId(prod.campaignId);
  };

  const draftPreviewPlacement: SponsoredPlacement | null = useMemo(() => {
    if (!isFormOpen || !headline.trim()) return null;
    const camp = campaignMap.get(campaignId);
    return {
      id: editingId || 'preview-placement',
      title: title || headline,
      campaignId: campaignId || 'preview-camp',
      advertiserId: camp?.advertiserId || 'preview-adv',
      advertiserName: camp?.advertiserName || 'Sponsor Brand',
      brandLogoUrl: camp?.brandLogoUrl,
      ...(sponsoredProductId ? { sponsoredProductId } : {}),
      slot,
      headline: headline.trim(),
      summary: summary.trim(),
      ctaText: ctaText.trim() || 'Learn More',
      targetUrl: targetUrl.trim() || 'https://eirvan.com/advertise',
      ...(imageUrl.trim() ? { imageUrl: imageUrl.trim() } : {}),
      ...(cardStyleOverride ? { cardStyleOverride } : {}),
      ...(disclosureLabelOverride.trim() ? { disclosureLabelOverride: disclosureLabelOverride.trim() } : {}),
      priority: Number(priority) || 0,
      displayOrder: Number(displayOrder) || 0,
      startDate: new Date().toISOString(),
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }, [
    isFormOpen,
    editingId,
    title,
    campaignId,
    campaignMap,
    sponsoredProductId,
    slot,
    headline,
    summary,
    ctaText,
    targetUrl,
    imageUrl,
    cardStyleOverride,
    disclosureLabelOverride,
    priority,
    displayOrder
  ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const camp = campaignMap.get(campaignId);
    if (!camp) {
      setError('Select an existing Sponsorship Campaign.');
      return;
    }
    const urlCheck = validateSponsorshipUrl(targetUrl);
    if (!urlCheck.valid) {
      setError(`Destination URL invalid: ${urlCheck.reason || 'Must be a valid https:// URL.'}`);
      return;
    }
    if (!headline.trim()) {
      setError('Headline copy is required.');
      return;
    }

    const safeImg = imageUrl.trim() ? sanitizeSponsorshipAssetUrl(imageUrl) : '';
    if (imageUrl.trim() && !safeImg) {
      setError('Image URL must be a valid https:// URL or relative asset path.');
      return;
    }

    const nowIso = new Date().toISOString();
    const id =
      editingId ||
      sanitizeSponsorshipId(`plc-${sanitizeSponsorshipSlug(slot)}-${Date.now().toString(36)}`);

    setSaving(true);
    try {
      await SponsorshipService.savePlacement({
        id,
        title: (title.trim() || headline.trim()).slice(0, 180),
        campaignId: camp.id,
        advertiserId: camp.advertiserId,
        advertiserName: camp.advertiserName,
        ...(camp.brandLogoUrl ? { brandLogoUrl: camp.brandLogoUrl } : {}),
        ...(sponsoredProductId ? { sponsoredProductId } : {}),
        slot,
        ...(slot === 'article-after-heading' && headingId.trim() ? { headingId: headingId.trim() } : {}),
        headline: headline.trim(),
        summary: summary.trim(),
        ctaText: ctaText.trim() || 'Learn More',
        targetUrl: urlCheck.normalizedUrl,
        ...(safeImg ? { imageUrl: safeImg } : {}),
        ...(cardStyleOverride ? { cardStyleOverride } : {}),
        ...(disclosureLabelOverride.trim() ? { disclosureLabelOverride: disclosureLabelOverride.trim() } : {}),
        ...(targetArticleIds.length > 0 ? { targetArticleIds } : {}),
        ...(targetCategory.trim() ? { targetCategory: targetCategory.trim() } : {}),
        priority: Math.round(Number(priority) || 0),
        displayOrder: Math.max(0, Math.round(Number(displayOrder) || 0)),
        startDate: new Date(startDate).toISOString(),
        ...(endDate ? { endDate: new Date(endDate).toISOString() } : {}),
        status,
        createdAt: originalCreatedAt || nowIso,
        updatedAt: nowIso
      });
      onNotify(editingId ? 'Updated placement.' : 'Created sponsorship placement.');
      setIsFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save placement.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (plc: SponsoredPlacement) => {
    const nextStatus: SponsorshipPlacementStatus = plc.status === 'active' ? 'paused' : 'active';
    await SponsorshipService.savePlacement({ ...plc, status: nextStatus });
    onNotify(`Placement "${plc.title}" ${nextStatus}.`);
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={slotFilter}
            onChange={e => setSlotFilter(e.target.value as 'all' | SponsorshipPlacementSlot)}
            className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg"
          >
            <option value="all">All Slots ({placements.length})</option>
            {SPONSORSHIP_PLACEMENT_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>
                {o.surface}: {o.label}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as 'all' | SponsorshipPlacementStatus)}
            className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="draft">Draft</option>
          </select>

          <div className="inline-flex rounded-lg border border-stone-200 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              className={`px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer ${
                previewDevice === 'desktop' ? 'bg-stone-900 text-white' : 'text-stone-600'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Desktop</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              className={`px-2.5 py-1.5 inline-flex items-center gap-1 cursor-pointer ${
                previewDevice === 'mobile' ? 'bg-stone-900 text-white' : 'text-stone-600'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          disabled={campaigns.length === 0}
          className="px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
        >
          <Plus className="w-4 h-4" />
          <span>New Placement</span>
        </button>
      </div>

      {isFormOpen && (
        <form onSubmit={handleSave} className="bg-white border border-stone-300 rounded-2xl p-6 space-y-5 shadow-sm text-xs">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <h3 className="text-base font-serif font-bold text-stone-900">
              {editingId ? 'Edit Placement Slot' : 'Configure New Placement'}
            </h3>
            <button type="button" onClick={() => setIsFormOpen(false)} className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Campaign *</span>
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
              <span className="font-semibold text-stone-700 block">Slot Location *</span>
              <select
                value={slot}
                onChange={e => setSlot(e.target.value as SponsorshipPlacementSlot)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                {SPONSORSHIP_PLACEMENT_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>
                    {o.surface}: {o.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Link Sponsored Product (Optional)</span>
              <select
                value={sponsoredProductId}
                onChange={e => applySponsoredProductDefaults(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Custom Brand Creative</option>
                {products.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.advertiserName})
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Internal Placement Name</span>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Home Spotlight — Q4 Cloud"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Public Headline *</span>
              <input
                type="text"
                required
                value={headline}
                onChange={e => setHeadline(e.target.value)}
                placeholder="Zero-Trust Architecture Whitepaper"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">CTA Button Text *</span>
              <input
                type="text"
                required
                value={ctaText}
                onChange={e => setCtaText(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Destination URL *</span>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={e => setTargetUrl(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Creative Image URL (optional)</span>
              <input
                type="text"
                value={imageUrl}
                onChange={e => setImageUrl(e.target.value)}
                placeholder="https://... or /uploads/media/..."
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Status</span>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as SponsorshipPlacementStatus)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="draft">Draft</option>
                <option value="active">Active (Live in Slot)</option>
                <option value="paused">Paused</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Card Style Override</span>
              <select
                value={cardStyleOverride}
                onChange={e => setCardStyleOverride(e.target.value as SponsorshipCardStyle | '')}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Inherit Campaign / Global Default</option>
                {SPONSORSHIP_CARD_STYLES.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Disclosure Override</span>
              <select
                value={disclosureLabelOverride}
                onChange={e => setDisclosureLabelOverride(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Inherit Campaign / Global Default</option>
                {SPONSORSHIP_DISCLOSURE_PRESETS.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Priority (Higher First)</span>
                <input
                  type="number"
                  value={priority}
                  onChange={e => setPriority(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                />
              </label>
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Order (Lower First)</span>
                <input
                  type="number"
                  min={0}
                  value={displayOrder}
                  onChange={e => setDisplayOrder(e.target.value)}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                />
              </label>
            </div>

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
              <span className="font-semibold text-stone-700 block">Target Category (optional)</span>
              <select
                value={targetCategory}
                onChange={e => setTargetCategory(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">All Categories</option>
                {categories.map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </label>
          </div>

          {slot === 'article-after-heading' && (
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Target Heading ID (inside article HTML)</span>
              <input
                type="text"
                value={headingId}
                onChange={e => setHeadingId(e.target.value)}
                placeholder="e.g. key-findings"
                className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>
          )}

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Promotional Summary Copy</span>
            <textarea
              rows={2}
              value={summary}
              onChange={e => setSummary(e.target.value)}
              placeholder="Concise, informative sponsor copy displayed inside the card..."
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            />
          </label>

          {slot.startsWith('article-') && articles.length > 0 && (
            <div className="space-y-1.5">
              <span className="font-semibold text-stone-700 block">
                Restrict to Specific Articles (Leave all unchecked to match any article in target category)
              </span>
              <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 border border-stone-200 rounded-lg p-2 bg-stone-50">
                {articles.map(art => (
                  <label key={art.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={targetArticleIds.includes(art.id)}
                      onChange={() =>
                        setTargetArticleIds(
                          targetArticleIds.includes(art.id)
                            ? targetArticleIds.filter(id => id !== art.id)
                            : [...targetArticleIds, art.id]
                        )
                      }
                    />
                    <span className="truncate">{art.title}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {draftPreviewPlacement && (
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono text-stone-500">
                <span>Live {previewDevice.toUpperCase()} Preview (Overrides Inherited)</span>
              </div>
              <div className={previewDevice === 'mobile' ? 'max-w-sm mx-auto' : 'w-full'}>
                <SponsoredPlacementCard
                  placement={draftPreviewPlacement}
                  campaign={campaignMap.get(campaignId)}
                  settings={settings}
                  source={
                    slot.startsWith('store-')
                      ? 'store'
                      : slot.startsWith('article-')
                      ? 'article'
                      : slot === 'sponsored-hub'
                      ? 'advertise'
                      : 'homepage'
                  }
                  disableTracking
                  forceMobilePreview={previewDevice === 'mobile'}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button type="button" onClick={() => setIsFormOpen(false)} className="px-4 py-2 bg-stone-100 text-stone-700 rounded-lg cursor-pointer">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-stone-900 hover:bg-blue-900 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{editingId ? 'Save Placement' : 'Create Placement'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {filteredPlacements.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-xs text-stone-500">
            No sponsorship placements configured yet.
          </div>
        ) : (
          filteredPlacements.map(plc => {
            const camp = campaignMap.get(plc.campaignId);
            const liveNow = isPlacementCurrentlyEligible(plc, campaignMap, Date.now(), settings);
            const isPreviewOpen = previewId === plc.id;

            return (
              <div key={plc.id} className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-serif font-bold text-stone-900 truncate">{plc.title}</h4>
                      <span className="px-2 py-0.5 rounded bg-stone-100 border border-stone-200 font-mono text-[10px]">
                        {plc.slot}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border font-mono text-[10px] uppercase font-bold ${
                          liveNow
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-900 border-amber-200'
                        }`}
                      >
                        {liveNow ? 'Live' : plc.status}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600">
                      Sponsor: <strong>{plc.advertiserName}</strong> · Priority {plc.priority} · Order #{plc.displayOrder}
                      {camp && camp.status !== 'active' ? ` · Campaign ${camp.status} (hidden)` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewId(isPreviewOpen ? null : plc.id)}
                      className="px-2.5 py-1.5 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isPreviewOpen ? 'Hide' : 'Preview'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickToggle(plc)}
                      className="px-2.5 py-1.5 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      {plc.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{plc.status === 'active' ? 'Pause' : 'Activate'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(plc)}
                      className="px-2.5 py-1.5 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    {confirmDeleteId === plc.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await SponsorshipService.deletePlacement(plc.id);
                          setConfirmDeleteId(null);
                          onNotify(`Deleted placement "${plc.title}".`);
                        }}
                        className="px-2.5 py-1.5 bg-rose-700 text-white rounded-lg font-semibold cursor-pointer"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(plc.id)}
                        className="p-1.5 text-stone-400 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {isPreviewOpen && (
                  <div className="pt-3 border-t border-stone-200">
                    <div className={previewDevice === 'mobile' ? 'max-w-sm mx-auto' : 'w-full'}>
                      <SponsoredPlacementCard
                        placement={plc}
                        campaign={camp}
                        settings={settings}
                        source={
                          plc.slot.startsWith('store-')
                            ? 'store'
                            : plc.slot.startsWith('article-')
                            ? 'article'
                            : plc.slot === 'sponsored-hub'
                            ? 'advertise'
                            : 'homepage'
                        }
                        disableTracking
                        forceMobilePreview={previewDevice === 'mobile'}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
