import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Edit3,
  ExternalLink,
  FolderOpen,
  History,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type { MediaAsset } from '../../types/blog';
import type {
  Advertiser,
  SponsorshipCampaign,
  SponsorshipEvent
} from '../../types/sponsorship';
import { SponsorshipService } from '../../services/sponsorship-service';
import {
  sanitizeSponsorshipAssetUrl,
  sanitizeSponsorshipId,
  sanitizeSponsorshipSlug,
  validateSponsorshipUrl
} from '../../utils/sponsorshipSecurity';
import { FirebaseAdminService } from '../../services/firebase-admin';

interface AdvertisersManagerProps {
  advertisers: Advertiser[];
  campaigns: SponsorshipCampaign[];
  events: SponsorshipEvent[];
  mediaAssets: MediaAsset[];
  onMediaUploaded?: (asset: MediaAsset) => void;
  onNotify: (msg: string) => void;
}

export const AdvertisersManager: React.FC<AdvertisersManagerProps> = ({
  advertisers,
  campaigns,
  events,
  mediaAssets,
  onMediaUploaded,
  onNotify
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [showLogoPicker, setShowLogoPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [originalCreatedAt, setOriginalCreatedAt] = useState<string | undefined>(undefined);

  const imageAssets = useMemo(
    () => mediaAssets.filter(a => a.mediaType === 'image'),
    [mediaAssets]
  );

  const filteredAdvertisers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return advertisers.filter(adv => {
      if (statusFilter === 'active' && !adv.isActive) return false;
      if (statusFilter === 'inactive' && adv.isActive) return false;
      if (!q) return true;
      return (
        adv.name.toLowerCase().includes(q) ||
        adv.websiteUrl.toLowerCase().includes(q) ||
        adv.contactName.toLowerCase().includes(q) ||
        adv.contactEmail.toLowerCase().includes(q)
      );
    });
  }, [advertisers, search, statusFilter]);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setSlug('');
    setLogoUrl('');
    setWebsiteUrl('');
    setContactName('');
    setContactEmail('');
    setContactPhone('');
    setInternalNotes('');
    setIsActive(true);
    setOriginalCreatedAt(undefined);
    setError(null);
    setIsFormOpen(true);
  };

  const openEdit = (adv: Advertiser) => {
    setEditingId(adv.id);
    setName(adv.name);
    setSlug(adv.slug);
    setLogoUrl(adv.logoUrl || '');
    setWebsiteUrl(adv.websiteUrl);
    setContactName(adv.contactName);
    setContactEmail(adv.contactEmail);
    setContactPhone(adv.contactPhone || '');
    setInternalNotes(adv.internalNotes || '');
    setIsActive(adv.isActive);
    setOriginalCreatedAt(adv.createdAt);
    setError(null);
    setIsFormOpen(true);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Brand logo must be an image file (PNG, JPG, WebP, SVG, or AVIF).');
      return;
    }
    setUploadingLogo(true);
    setError(null);
    try {
      const asset = await FirebaseAdminService.uploadMediaFile(file, {
        alt: name ? `${name} logo` : 'Brand logo'
      });
      onMediaUploaded?.(asset);
      setLogoUrl(asset.url);
      onNotify(`Uploaded brand logo "${asset.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const urlCheck = validateSponsorshipUrl(websiteUrl);
    if (!urlCheck.valid) {
      setError(`Official website URL error: ${urlCheck.reason || 'Invalid https:// URL.'}`);
      return;
    }
    if (!name.trim()) {
      setError('Brand / Advertiser name is required.');
      return;
    }
    if (!contactName.trim() || !contactEmail.trim()) {
      setError('Primary contact name and email are required.');
      return;
    }

    const safeSlug = sanitizeSponsorshipSlug(slug || name);
    if (!safeSlug) {
      setError('Please enter a valid brand name or slug.');
      return;
    }

    const safeLogo = logoUrl.trim() ? sanitizeSponsorshipAssetUrl(logoUrl) : '';
    if (logoUrl.trim() && !safeLogo) {
      setError('Brand logo URL must be a valid https:// URL or relative site asset path.');
      return;
    }

    const nowIso = new Date().toISOString();
    const id = editingId || sanitizeSponsorshipId(`adv-${safeSlug}-${Date.now().toString(36)}`);
    if (!id) {
      setError('Unable to construct safe advertiser ID.');
      return;
    }

    setSaving(true);
    try {
      await SponsorshipService.saveAdvertiser({
        id,
        name: name.trim(),
        slug: safeSlug,
        ...(safeLogo ? { logoUrl: safeLogo } : {}),
        websiteUrl: urlCheck.normalizedUrl,
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim().toLowerCase(),
        ...(contactPhone.trim() ? { contactPhone: contactPhone.trim() } : {}),
        ...(internalNotes.trim() ? { internalNotes: internalNotes.trim() } : {}),
        isActive,
        createdAt: originalCreatedAt || nowIso,
        updatedAt: nowIso
      });
      onNotify(editingId ? `Updated advertiser "${name.trim()}".` : `Created advertiser "${name.trim()}".`);
      setIsFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save advertiser.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (adv: Advertiser) => {
    const linkedCampaigns = campaigns.filter(c => c.advertiserId === adv.id);
    if (linkedCampaigns.some(c => c.status === 'active')) {
      setError(`Cannot delete "${adv.name}" while it has active campaigns. Pause or archive them first.`);
      setConfirmDeleteId(null);
      return;
    }
    try {
      await SponsorshipService.deleteAdvertiser(adv.id);
      setConfirmDeleteId(null);
      onNotify(`Deleted advertiser "${adv.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete advertiser.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-950">
        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
        <div>
          <strong className="font-semibold">Admin-Only Privacy Isolation:</strong> Advertiser contact details (name, email, phone) and internal notes stay inside the restricted <code className="font-mono">/advertisers</code> collection and are never queried or exposed on public pages. Only approved public attribution (brand name, logo, official website URL) transfers to active campaigns.
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'active', 'inactive'] as const).map(st => (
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
              placeholder="Search brand, contact, domain..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-stone-200 rounded-lg w-56"
            />
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Advertiser</span>
          </button>
        </div>
      </div>

      {isFormOpen && (
        <form
          onSubmit={handleSave}
          className="bg-white border border-stone-300 rounded-2xl p-6 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <h3 className="text-base font-serif font-bold text-stone-900">
              {editingId ? 'Edit Brand / Advertiser' : 'Register New Brand Partner'}
            </h3>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Brand / Company Name *</span>
              <input
                type="text"
                required
                value={name}
                onChange={e => {
                  const val = e.target.value;
                  setName(val);
                  if (!editingId) setSlug(sanitizeSponsorshipSlug(val));
                }}
                placeholder="Acme Cloud Systems"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">URL Slug *</span>
              <input
                type="text"
                required
                value={slug}
                onChange={e => setSlug(sanitizeSponsorshipSlug(e.target.value))}
                placeholder="acme-cloud-systems"
                className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Official Website URL *</span>
              <input
                type="url"
                required
                value={websiteUrl}
                onChange={e => setWebsiteUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <div className="space-y-1">
              <span className="font-semibold text-stone-700 block">Brand Logo URL (optional)</span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={logoUrl}
                  onChange={e => setLogoUrl(e.target.value)}
                  placeholder="https://... or /uploads/media/..."
                  className="flex-1 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                />
                <label className="px-2.5 py-2 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg cursor-pointer inline-flex items-center gap-1 font-medium text-stone-700">
                  {uploadingLogo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>Upload</span>
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => setShowLogoPicker(v => !v)}
                  className="px-2.5 py-2 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg inline-flex items-center gap-1 font-medium text-stone-700 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Library</span>
                </button>
              </div>
              {logoUrl && (
                <div className="mt-1.5 flex items-center gap-2">
                  <img
                    src={logoUrl}
                    alt="Logo preview"
                    className="h-8 w-8 object-contain rounded border border-stone-200 bg-white p-0.5"
                  />
                  <span className="text-[11px] text-stone-500 truncate">{logoUrl}</span>
                </div>
              )}
            </div>
          </div>

          {showLogoPicker && (
            <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-stone-700">
                <span>Select Brand Logo from Media Library ({imageAssets.length})</span>
                <button type="button" onClick={() => setShowLogoPicker(false)} className="text-stone-500 underline cursor-pointer">
                  Close
                </button>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 max-h-40 overflow-y-auto">
                {imageAssets.map(img => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => {
                      setLogoUrl(img.url);
                      setShowLogoPicker(false);
                    }}
                    className={`p-1 rounded border bg-white cursor-pointer ${
                      logoUrl === img.url ? 'border-blue-900 ring-1 ring-blue-900' : 'border-stone-200'
                    }`}
                  >
                    <img src={img.url} alt={img.alt || img.name} className="w-full h-12 object-contain" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-stone-200 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Primary Contact Name * (Private)</span>
              <input
                type="text"
                required
                value={contactName}
                onChange={e => setContactName(e.target.value)}
                placeholder="Jordan Lee"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Contact Email * (Private)</span>
              <input
                type="email"
                required
                value={contactEmail}
                onChange={e => setContactEmail(e.target.value)}
                placeholder="partnerships@brand.com"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Phone / WhatsApp (Private)</span>
              <input
                type="text"
                value={contactPhone}
                onChange={e => setContactPhone(e.target.value)}
                placeholder="+1 555 0100"
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
              />
            </label>
          </div>

          <label className="space-y-1 block text-xs">
            <span className="font-semibold text-stone-700 block">Private Internal Notes (Admin-Only)</span>
            <textarea
              rows={3}
              value={internalNotes}
              onChange={e => setInternalNotes(e.target.value)}
              placeholder="Contract preferences, renewal cadence, billing contacts..."
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={e => setIsActive(e.target.checked)}
              />
              <span>Active Brand Partner Account</span>
            </label>

            <div className="flex items-center gap-2">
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
                className="px-5 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-blue-900 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{editingId ? 'Save Changes' : 'Create Advertiser'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4">
        {filteredAdvertisers.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-xs text-stone-500">
            No advertisers registered yet. Click &ldquo;New Advertiser&rdquo; to add a brand partner.
          </div>
        ) : (
          filteredAdvertisers.map(adv => {
            const advCampaigns = campaigns.filter(c => c.advertiserId === adv.id);
            const advEvents = events.filter(
              ev => ev.advertiserId === adv.id || advCampaigns.some(c => c.id === ev.campaignId)
            );
            const imps = advEvents.filter(e => e.eventType === 'impression').length;
            const clicks = advEvents.filter(e => e.eventType === 'click' || e.eventType === 'product_click').length;
            const isExpanded = expandedHistoryId === adv.id;

            return (
              <div
                key={adv.id}
                className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    {adv.logoUrl ? (
                      <img
                        src={adv.logoUrl}
                        alt={adv.name}
                        className="w-11 h-11 rounded-xl border border-stone-200 object-contain bg-stone-50 p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl border border-stone-200 bg-stone-100 flex items-center justify-center text-stone-500 shrink-0">
                        <Building2 className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-serif font-bold text-base text-stone-900 truncate">
                          {adv.name}
                        </h4>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${
                            adv.isActive
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-stone-100 text-stone-600 border border-stone-200'
                          }`}
                        >
                          {adv.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500 mt-0.5">
                        <a
                          href={adv.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-900 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{adv.websiteUrl.replace(/^https?:\/\//, '')}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <span>· Contact: {adv.contactName} ({adv.contactEmail})</span>
                        {adv.contactPhone && <span>· {adv.contactPhone}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                    <span className="px-2.5 py-1 bg-stone-50 border border-stone-200 rounded-lg font-mono text-[11px] text-stone-700">
                      {advCampaigns.length} campaigns · {imps} imps · {clicks} clicks
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryId(isExpanded ? null : adv.id)}
                      className="px-2.5 py-1.5 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg inline-flex items-center gap-1 text-stone-700 cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>History</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(adv)}
                      className="px-2.5 py-1.5 bg-stone-50 hover:bg-stone-100 border border-stone-200 rounded-lg inline-flex items-center gap-1 text-stone-700 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    {confirmDeleteId === adv.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(adv)}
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
                        onClick={() => setConfirmDeleteId(adv.id)}
                        className="p-1.5 text-stone-400 hover:text-rose-700 cursor-pointer"
                        title="Delete advertiser"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {adv.internalNotes && (
                  <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">
                    <span className="font-semibold text-stone-800">Private Notes: </span>
                    {adv.internalNotes}
                  </p>
                )}

                {isExpanded && (
                  <div className="pt-3 border-t border-stone-200 space-y-2 text-xs">
                    <h5 className="font-semibold text-stone-800">
                      Associated Campaigns ({advCampaigns.length})
                    </h5>
                    {advCampaigns.length === 0 ? (
                      <p className="text-stone-500 italic">No campaigns assigned to this brand yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {advCampaigns.map(c => (
                          <div
                            key={c.id}
                            className="p-3 bg-stone-50 border border-stone-200 rounded-xl flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-stone-900 truncate">{c.title}</div>
                              <div className="text-[11px] text-stone-500 font-mono">
                                {c.startDate.slice(0, 10)}
                                {c.endDate ? ` → ${c.endDate.slice(0, 10)}` : ' (Open-ended)'}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-white border border-stone-200 font-mono text-[10px] uppercase">
                              {c.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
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
