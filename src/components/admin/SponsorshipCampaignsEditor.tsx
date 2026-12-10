import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Edit3,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  X
} from 'lucide-react';
import type { Article } from '../../types/blog';
import type {
  Advertiser,
  SponsoredPlacement,
  SponsoredProduct,
  SponsorshipCampaign,
  SponsorshipCampaignStatus,
  SponsorshipCardStyle,
  SponsorshipPlacementSlot
} from '../../types/sponsorship';
import {
  SPONSORSHIP_CARD_STYLES,
  SPONSORSHIP_DISCLOSURE_PRESETS,
  SPONSORSHIP_PLACEMENT_OPTIONS
} from '../../data/sponsorshipDefaults';
import { SponsorshipService } from '../../services/sponsorship-service';
import {
  isCampaignCurrentlyEligible,
  sanitizeSponsorshipId,
  sanitizeSponsorshipSlug,
  validateSponsorshipUrl
} from '../../utils/sponsorshipSecurity';

interface SponsorshipCampaignsEditorProps {
  campaigns: SponsorshipCampaign[];
  advertisers: Advertiser[];
  articles: Article[];
  products: SponsoredProduct[];
  placements: SponsoredPlacement[];
  onNotify: (msg: string) => void;
}

const STATUS_BADGE: Record<SponsorshipCampaignStatus, string> = {
  active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  paused: 'bg-amber-50 text-amber-800 border-amber-200',
  draft: 'bg-stone-100 text-stone-700 border-stone-200',
  archived: 'bg-stone-200 text-stone-600 border-stone-300'
};

export const SponsorshipCampaignsEditor: React.FC<SponsorshipCampaignsEditorProps> = ({
  campaigns,
  advertisers,
  articles,
  products,
  placements,
  onNotify
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SponsorshipCampaignStatus>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [advertiserId, setAdvertiserId] = useState('');
  const [objective, setObjective] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [disclosureLabel, setDisclosureLabel] = useState('');
  const [cardStyleOverride, setCardStyleOverride] = useState<SponsorshipCardStyle | ''>('');
  const [status, setStatus] = useState<SponsorshipCampaignStatus>('draft');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [endDate, setEndDate] = useState('');
  const [associatedArticleIds, setAssociatedArticleIds] = useState<string[]>([]);
  const [associatedProductIds, setAssociatedProductIds] = useState<string[]>([]);
  const [placementSlots, setPlacementSlots] = useState<SponsorshipPlacementSlot[]>([]);
  const [internalNotes, setInternalNotes] = useState('');
  const [articleSearch, setArticleSearch] = useState('');
  const [originalCreatedAt, setOriginalCreatedAt] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!editingId) return;
    let active = true;
    void SponsorshipService.fetchCampaignPrivateNotes(editingId).then(note => {
      if (active) setInternalNotes(note);
    });
    return () => {
      active = false;
    };
  }, [editingId]);

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return campaigns.filter(c => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.advertiserName.toLowerCase().includes(q) ||
        c.objective.toLowerCase().includes(q)
      );
    });
  }, [campaigns, search, statusFilter]);

  const filteredArticles = useMemo(() => {
    const q = articleSearch.trim().toLowerCase();
    return articles.filter(a => !q || a.title.toLowerCase().includes(q) || a.slug.toLowerCase().includes(q));
  }, [articles, articleSearch]);

  const openCreate = () => {
    const firstAdv = advertisers.find(a => a.isActive) || advertisers[0];
    setEditingId(null);
    setTitle('');
    setAdvertiserId(firstAdv?.id || '');
    setObjective('');
    setTargetUrl(firstAdv?.websiteUrl || '');
    setDisclosureLabel('');
    setCardStyleOverride('');
    setStatus('draft');
    setStartDate(new Date().toISOString().slice(0, 16));
    setEndDate('');
    setAssociatedArticleIds([]);
    setAssociatedProductIds([]);
    setPlacementSlots([]);
    setInternalNotes('');
    setOriginalCreatedAt(undefined);
    setError(null);
    setIsFormOpen(true);
  };

  const openEdit = (camp: SponsorshipCampaign) => {
    setEditingId(camp.id);
    setTitle(camp.title);
    setAdvertiserId(camp.advertiserId);
    setObjective(camp.objective);
    setTargetUrl(camp.targetUrl);
    setDisclosureLabel(camp.disclosureLabel || '');
    setCardStyleOverride(camp.cardStyleOverride || '');
    setStatus(camp.status);
    setStartDate(camp.startDate ? camp.startDate.slice(0, 16) : new Date().toISOString().slice(0, 16));
    setEndDate(camp.endDate ? camp.endDate.slice(0, 16) : '');
    setAssociatedArticleIds(camp.associatedArticleIds || []);
    setAssociatedProductIds(camp.associatedProductIds || []);
    setPlacementSlots(camp.placementSlots || []);
    setInternalNotes('');
    setOriginalCreatedAt(camp.createdAt);
    setError(null);
    setIsFormOpen(true);
  };

  const toggleItem = <T extends string>(list: T[], val: T, setter: (next: T[]) => void) => {
    setter(list.includes(val) ? list.filter(item => item !== val) : [...list, val]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const selectedAdv = advertisers.find(a => a.id === advertiserId);
    if (!selectedAdv) {
      setError('Select a registered Brand / Advertiser first.');
      return;
    }
    const urlCheck = validateSponsorshipUrl(targetUrl);
    if (!urlCheck.valid) {
      setError(`Campaign destination URL invalid: ${urlCheck.reason || 'Must be a valid https:// URL.'}`);
      return;
    }
    if (!title.trim()) {
      setError('Campaign title is required.');
      return;
    }

    const startIso = new Date(startDate).toISOString();
    const endIso = endDate ? new Date(endDate).toISOString() : undefined;
    if (endIso && Date.parse(endIso) <= Date.parse(startIso)) {
      setError('Campaign end date must be after start date.');
      return;
    }

    const nowIso = new Date().toISOString();
    const slugPart = sanitizeSponsorshipSlug(title) || 'campaign';
    const id = editingId || sanitizeSponsorshipId(`camp-${slugPart}-${Date.now().toString(36)}`);

    setSaving(true);
    try {
      await SponsorshipService.saveCampaign(
        {
          id,
          title: title.trim(),
          advertiserId: selectedAdv.id,
          advertiserName: selectedAdv.name,
          ...(selectedAdv.logoUrl ? { brandLogoUrl: selectedAdv.logoUrl } : {}),
          ...(selectedAdv.websiteUrl ? { brandWebsiteUrl: selectedAdv.websiteUrl } : {}),
          objective: objective.trim(),
          targetUrl: urlCheck.normalizedUrl,
          ...(disclosureLabel.trim() ? { disclosureLabel: disclosureLabel.trim() } : {}),
          ...(cardStyleOverride ? { cardStyleOverride } : {}),
          status,
          startDate: startIso,
          ...(endIso ? { endDate: endIso } : {}),
          associatedArticleIds,
          associatedProductIds,
          placementSlots,
          createdAt: originalCreatedAt || nowIso,
          updatedAt: nowIso
        },
        internalNotes
      );
      onNotify(editingId ? `Updated campaign "${title.trim()}".` : `Created campaign "${title.trim()}".`);
      setIsFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save campaign.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (camp: SponsorshipCampaign, nextStatus: SponsorshipCampaignStatus) => {
    try {
      await SponsorshipService.saveCampaign({
        ...camp,
        status: nextStatus
      });
      onNotify(`Campaign "${camp.title}" set to ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update campaign status.');
    }
  };

  const handleDelete = async (camp: SponsorshipCampaign) => {
    try {
      await SponsorshipService.deleteCampaign(camp.id);
      setConfirmDeleteId(null);
      onNotify(`Deleted campaign "${camp.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete campaign.');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'active', 'paused', 'draft', 'archived'] as const).map(st => (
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
              placeholder="Filter campaigns or sponsors..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg w-56"
            />
          </div>
          <button
            type="button"
            onClick={openCreate}
            disabled={advertisers.length === 0}
            className="px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Plus className="w-4 h-4" />
            <span>New Campaign</span>
          </button>
        </div>
      </div>

      {advertisers.length === 0 && (
        <div className="p-4 bg-stone-100 border border-stone-200 rounded-xl text-xs text-stone-600">
          Create an Advertiser in the <strong>Advertisers</strong> tab before creating campaigns.
        </div>
      )}

      {isFormOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-stone-300 rounded-2xl p-6 space-y-5 shadow-sm text-xs"
        >
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <h3 className="text-base font-serif font-bold text-stone-900">
              {editingId ? 'Edit Sponsorship Campaign' : 'Create Sponsorship Campaign'}
            </h3>
            <button type="button" onClick={() => setIsFormOpen(false)} className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Campaign Title *</span>
              <input
                type="text"
                required
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Q4 Infrastructure Security Spotlight"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Brand / Advertiser *</span>
              <select
                required
                value={advertiserId}
                onChange={e => {
                  const nextId = e.target.value;
                  setAdvertiserId(nextId);
                  const found = advertisers.find(a => a.id === nextId);
                  if (found && !targetUrl.trim()) {
                    setTargetUrl(found.websiteUrl);
                  }
                }}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Select advertiser...</option>
                {advertisers.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name} {!a.isActive ? '(Inactive)' : ''}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Campaign Status *</span>
              <select
                value={status}
                onChange={e => setStatus(e.target.value as SponsorshipCampaignStatus)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="draft">Draft</option>
                <option value="active">Active (Respects Start/End Window)</option>
                <option value="paused">Paused (Immediately Hidden)</option>
                <option value="archived">Archived</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Start Date &amp; Time *</span>
              <input
                type="datetime-local"
                required
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">End Date &amp; Time (optional)</span>
              <input
                type="datetime-local"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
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
                placeholder="https://sponsor.example.com/campaign"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Disclosure Override (optional)</span>
              <select
                value={disclosureLabel}
                onChange={e => setDisclosureLabel(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Use Global Default</option>
                {SPONSORSHIP_DISCLOSURE_PRESETS.map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Card Style Override (optional)</span>
              <select
                value={cardStyleOverride}
                onChange={e => setCardStyleOverride(e.target.value as SponsorshipCardStyle | '')}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              >
                <option value="">Use Global Default</option>
                {SPONSORSHIP_CARD_STYLES.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Campaign Objective</span>
              <input
                type="text"
                value={objective}
                onChange={e => setObjective(e.target.value)}
                placeholder="Brand awareness across AI Infrastructure briefings"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>
          </div>

          {/* Target Slots */}
          <div className="space-y-2 pt-2 border-t border-stone-200">
            <span className="font-semibold text-stone-700 block">Intended Placement Surfaces</span>
            <div className="flex flex-wrap gap-2">
              {SPONSORSHIP_PLACEMENT_OPTIONS.map(opt => {
                const checked = placementSlots.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    className={`px-2.5 py-1.5 rounded-lg border inline-flex items-center gap-1.5 cursor-pointer ${
                      checked ? 'bg-blue-50 border-blue-900 text-blue-950' : 'bg-stone-50 border-stone-200 text-stone-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem(placementSlots, opt.value, setPlacementSlots)}
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Associated Articles & Products */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-stone-200">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-stone-700">
                  Associated Articles ({associatedArticleIds.length})
                </span>
                <input
                  type="search"
                  value={articleSearch}
                  onChange={e => setArticleSearch(e.target.value)}
                  placeholder="Filter articles..."
                  className="px-2 py-1 bg-stone-50 border border-stone-200 rounded w-40"
                />
              </div>
              <div className="max-h-36 overflow-y-auto space-y-1 border border-stone-200 rounded-lg p-2 bg-stone-50">
                {filteredArticles.map(art => (
                  <label key={art.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={associatedArticleIds.includes(art.id)}
                      onChange={() => toggleItem(associatedArticleIds, art.id, setAssociatedArticleIds)}
                    />
                    <span className="truncate font-medium text-stone-800">{art.title}</span>
                    <span className="ml-auto font-mono text-[10px] text-stone-400">{art.status}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="font-semibold text-stone-700 block">
                Associated Sponsored Products ({associatedProductIds.length})
              </span>
              <div className="max-h-36 overflow-y-auto space-y-1 border border-stone-200 rounded-lg p-2 bg-stone-50">
                {products.length === 0 ? (
                  <p className="text-stone-500 italic">No sponsored products added yet.</p>
                ) : (
                  products.map(prod => (
                    <label key={prod.id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={associatedProductIds.includes(prod.id)}
                        onChange={() => toggleItem(associatedProductIds, prod.id, setAssociatedProductIds)}
                      />
                      <span className="truncate font-medium text-stone-800">{prod.title}</span>
                      <span className="ml-auto font-mono text-[10px] text-stone-400">{prod.status}</span>
                    </label>
                  ))
                )}
              </div>
            </div>
          </div>

          <label className="space-y-1 block pt-2 border-t border-stone-200">
            <span className="font-semibold text-stone-700 block">
              Private Campaign Internal Notes (Stored exclusively in admin-only collection)
            </span>
            <textarea
              rows={2}
              value={internalNotes}
              onChange={e => setInternalNotes(e.target.value)}
              placeholder="Approval milestones, deliverable dates, creative review comments..."
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            />
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-stone-700 bg-stone-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-blue-900 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>{editingId ? 'Save Campaign' : 'Create Campaign'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {filteredCampaigns.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-xs text-stone-500">
            No campaigns match your current filter.
          </div>
        ) : (
          filteredCampaigns.map(camp => {
            const eligibleNow = isCampaignCurrentlyEligible(camp);
            const activePlcCount = placements.filter(
              p => p.campaignId === camp.id && p.status === 'active'
            ).length;

            return (
              <div
                key={camp.id}
                className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-serif font-bold text-base text-stone-900 truncate">
                      {camp.title}
                    </h4>
                    <span
                      className={`px-2 py-0.5 rounded border font-mono text-[10px] uppercase font-bold ${STATUS_BADGE[camp.status]}`}
                    >
                      {camp.status}
                    </span>
                    {camp.status === 'active' && !eligibleNow && (
                      <span className="px-2 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-600 font-mono text-[10px]">
                        Outside Schedule Window
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-stone-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold text-stone-800">{camp.advertiserName}</span>
                    {camp.objective && <span>· {camp.objective}</span>}
                    <span className="font-mono text-[11px] text-stone-500">
                      {camp.startDate.slice(0, 10)}
                      {camp.endDate ? ` → ${camp.endDate.slice(0, 10)}` : ' → Ongoing'}
                    </span>
                    <span className="font-mono text-[11px] text-stone-500">
                      · {activePlcCount} active placements · {camp.associatedArticleIds.length} articles
                    </span>
                  </div>
                  <a
                    href={camp.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-blue-900 hover:underline"
                  >
                    <span className="truncate max-w-md">{camp.targetUrl}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                  {camp.status === 'active' ? (
                    <button
                      type="button"
                      onClick={() => handleQuickStatus(camp, 'paused')}
                      className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </button>
                  ) : (
                    camp.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(camp, 'active')}
                        className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Activate</span>
                      </button>
                    )
                  )}
                  {camp.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => handleQuickStatus(camp, 'archived')}
                      className="px-2.5 py-1.5 bg-stone-50 hover:bg-stone-100 border border-stone-200 text-stone-700 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Archive</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(camp)}
                    className="px-2.5 py-1.5 bg-stone-50 hover:bg-stone-100 border border-stone-200 text-stone-700 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  {confirmDeleteId === camp.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDelete(camp)}
                        className="px-2.5 py-1.5 bg-rose-700 text-white rounded-lg font-semibold cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 bg-stone-100 text-stone-700 rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(camp.id)}
                      className="p-1.5 text-stone-400 hover:text-rose-700 cursor-pointer"
                      title="Delete campaign"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
