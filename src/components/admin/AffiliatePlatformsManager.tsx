import React, { useState } from 'react';
import {
  Check,
  Edit3,
  Globe,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import type { AffiliatePlatform } from '../../types/affiliate';
import { AffiliateService } from '../../services/affiliate-service';
import { sanitizeAffiliateSlug, sanitizeHexColor } from '../../utils/affiliateSecurity';

interface AffiliatePlatformsManagerProps {
  platforms: AffiliatePlatform[];
  onNotify: (msg: string) => void;
}

export const AffiliatePlatformsManager: React.FC<AffiliatePlatformsManagerProps> = ({
  platforms,
  onNotify
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [domainText, setDomainText] = useState('');
  const [defaultButtonLabel, setDefaultButtonLabel] = useState('Buy Now');
  const [accentColor, setAccentColor] = useState('#1c1917');
  const [iconUrl, setIconUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [displayOrder, setDisplayOrder] = useState(platforms.length + 1);

  const openNewForm = () => {
    setError(null);
    setEditingId(null);
    setName('');
    setSlug('');
    setDomainText('');
    setDefaultButtonLabel('Buy Now');
    setAccentColor('#1e3a8a');
    setIconUrl('');
    setIsActive(true);
    setDisplayOrder(platforms.length + 1);
    setIsFormOpen(true);
  };

  const openEditForm = (plat: AffiliatePlatform) => {
    setError(null);
    setEditingId(plat.id);
    setName(plat.name);
    setSlug(plat.slug);
    setDomainText(plat.domainPatterns.join(', '));
    setDefaultButtonLabel(plat.defaultButtonLabel);
    setAccentColor(plat.accentColor);
    setIconUrl(plat.iconUrl || '');
    setIsActive(plat.isActive);
    setDisplayOrder(plat.displayOrder);
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Platform name is required.');
      return;
    }
    setSaving(true);
    try {
      const patterns = domainText
        .split(/[\n,]+/)
        .map(s => s.trim().toLowerCase())
        .filter(Boolean);
      const saved = await AffiliateService.savePlatform({
        id: editingId || sanitizeAffiliateSlug(slug, name),
        name: name.trim(),
        slug: sanitizeAffiliateSlug(slug, name),
        domainPatterns: patterns,
        defaultButtonLabel: defaultButtonLabel.trim() || 'Buy Now',
        accentColor: sanitizeHexColor(accentColor, '#1c1917'),
        iconUrl: iconUrl.trim(),
        isActive,
        displayOrder: Number(displayOrder) || 1
      });
      setIsFormOpen(false);
      onNotify(`Saved marketplace platform "${saved.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save platform.');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedDefaults = async () => {
    setSeeding(true);
    setError(null);
    try {
      await AffiliateService.seedDefaultPlatformsIfMissing(platforms);
      onNotify('Default marketplaces synced (Amazon, Daraz, eBay, Etsy, AliExpress, Walmart, Official Store).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to seed default platforms.');
    } finally {
      setSeeding(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await AffiliateService.deletePlatform(id);
      setConfirmDeleteId(null);
      onNotify('Marketplace platform deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete platform.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-serif font-bold text-stone-900">
            Marketplace Platforms &amp; Domain Auto-Detection
          </h3>
          <p className="text-xs text-stone-500">
            Configure partner marketplaces, URL domain patterns for automatic detection, CTA button defaults, and visual accents.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSeedDefaults}
            disabled={seeding}
            className="px-3.5 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-blue-900" />}
            <span>Seed Default Platforms</span>
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="px-3.5 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Platform</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs">
          {error}
        </div>
      )}

      {isFormOpen && (
        <form
          onSubmit={handleSave}
          className="p-5 rounded-2xl bg-[#FAF9F6] border border-stone-200 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <h4 className="text-sm font-serif font-bold text-stone-900">
              {editingId ? 'Edit Marketplace Platform' : 'New Marketplace Platform'}
            </h4>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="p-1 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Platform Name *</span>
              <input
                type="text"
                value={name}
                onChange={e => {
                  setName(e.target.value);
                  if (!editingId) setSlug(sanitizeAffiliateSlug(e.target.value));
                }}
                placeholder="e.g. Amazon"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                required
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Slug</span>
              <input
                type="text"
                value={slug}
                onChange={e => setSlug(e.target.value)}
                placeholder="amazon"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg font-mono"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Default Button Label</span>
              <input
                type="text"
                value={defaultButtonLabel}
                onChange={e => setDefaultButtonLabel(e.target.value)}
                placeholder="Buy Now"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block sm:col-span-2">
              <span className="font-semibold text-stone-700 block">
                Domain Patterns (comma-separated for URL auto-detection)
              </span>
              <input
                type="text"
                value={domainText}
                onChange={e => setDomainText(e.target.value)}
                placeholder="amazon.com, amzn.to, amazon.co.uk"
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg font-mono"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Accent Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={accentColor}
                    onChange={e => setAccentColor(e.target.value)}
                    className="h-9 w-10 rounded border border-stone-200 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={accentColor}
                    onChange={e => setAccentColor(e.target.value)}
                    className="w-full px-2 py-2 bg-white border border-stone-200 rounded-lg font-mono"
                  />
                </div>
              </label>

              <label className="space-y-1 block">
                <span className="font-semibold text-stone-700 block">Display Order</span>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={displayOrder}
                  onChange={e => setDisplayOrder(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg tabular-nums"
                />
              </label>
            </div>

            <label className="space-y-1 block sm:col-span-2">
              <span className="font-semibold text-stone-700 block">Logo / Icon URL (optional)</span>
              <input
                type="url"
                value={iconUrl}
                onChange={e => setIconUrl(e.target.value)}
                placeholder="https://eirvan.com/uploads/media/..."
                className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
              />
            </label>

            <label className="flex items-center gap-2 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={e => setIsActive(e.target.checked)}
                className="rounded border-stone-300"
              />
              <span className="font-semibold text-stone-800">Active Platform</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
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
              <span>Save Platform</span>
            </button>
          </div>
        </form>
      )}

      {platforms.length === 0 ? (
        <div className="p-8 text-center bg-white border border-stone-200 rounded-2xl space-y-3">
          <Globe className="w-7 h-7 text-stone-400 mx-auto" />
          <p className="text-sm text-stone-600">
            No marketplace platforms saved in Firestore yet. Click &ldquo;Seed Default Platforms&rdquo; to populate Amazon, Daraz, eBay, Etsy, AliExpress, Walmart, and Official Store.
          </p>
        </div>
      ) : (
        <div className="border border-stone-200 bg-white rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 bg-[#FAF9F6] text-[11px] font-mono uppercase tracking-wider text-stone-500">
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Platform</th>
                  <th className="py-3 px-4">Domains</th>
                  <th className="py-3 px-4">Button Default</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {platforms.map(plat => (
                  <tr key={plat.id} className="hover:bg-[#FAF9F6]/60">
                    <td className="py-3 px-4 font-mono tabular-nums text-stone-500">
                      #{plat.displayOrder}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: plat.accentColor }}
                        />
                        <span className="font-semibold text-stone-900">{plat.name}</span>
                        <span className="font-mono text-[11px] text-stone-400">/{plat.slug}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-stone-600 max-w-xs truncate">
                      {plat.domainPatterns.length > 0 ? plat.domainPatterns.join(', ') : 'Manual selection'}
                    </td>
                    <td className="py-3 px-4 text-stone-700">{plat.defaultButtonLabel}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[10px] uppercase ${
                          plat.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {plat.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditForm(plat)}
                        className="p-1.5 text-stone-600 hover:text-blue-900 hover:bg-blue-50 rounded cursor-pointer"
                        title="Edit platform"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteId === plat.id ? (
                        <span className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDelete(plat.id)}
                            className="px-2 py-1 bg-rose-700 text-white rounded text-[11px] cursor-pointer"
                          >
                            Confirm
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
                          onClick={() => setConfirmDeleteId(plat.id)}
                          className="p-1.5 text-stone-500 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                          title="Delete platform"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
