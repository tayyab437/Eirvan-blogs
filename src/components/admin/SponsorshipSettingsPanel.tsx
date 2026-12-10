import React, { useEffect, useState } from 'react';
import { Check, Loader2, Shield } from 'lucide-react';
import type {
  SponsorshipCardStyle,
  SponsorshipGlobalSettings
} from '../../types/sponsorship';
import { SPONSORSHIP_CARD_STYLES } from '../../data/sponsorshipDefaults';
import { SponsorshipService } from '../../services/sponsorship-service';

interface SponsorshipSettingsPanelProps {
  settings: SponsorshipGlobalSettings;
  onNotify: (msg: string) => void;
}

export const SponsorshipSettingsPanel: React.FC<SponsorshipSettingsPanelProps> = ({
  settings,
  onNotify
}) => {
  const [form, setForm] = useState<SponsorshipGlobalSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await SponsorshipService.saveSettings(form);
      onNotify('Saved global sponsorship settings (explicit campaign/placement overrides stay preserved).');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save sponsorship settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 text-xs">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3 text-blue-950">
        <Shield className="w-4 h-4 shrink-0 mt-0.5 text-blue-800" />
        <div>
          <strong>Precedence Rule:</strong> Global settings provide defaults only. Any campaign-level, article-level, or placement-level disclosure or card style override always takes priority and is never overwritten.
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl">
          {error}
        </div>
      )}

      <div className="bg-white border border-stone-200 rounded-2xl p-6 space-y-5">
        <h3 className="text-base font-serif font-bold text-stone-900 border-b border-stone-200 pb-3">
          Default Disclosures &amp; Presentation
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Default Sponsor Badge Label</span>
            <input
              type="text"
              required
              maxLength={60}
              value={form.defaultSponsoredLabel}
              onChange={e => setForm({ ...form, defaultSponsoredLabel: e.target.value })}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Default Sponsored Article Badge</span>
            <input
              type="text"
              required
              maxLength={60}
              value={form.defaultArticleBadge}
              onChange={e => setForm({ ...form, defaultArticleBadge: e.target.value })}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Default Placement Card Style</span>
            <select
              value={form.defaultCardStyle}
              onChange={e => setForm({ ...form, defaultCardStyle: e.target.value as SponsorshipCardStyle })}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            >
              {SPONSORSHIP_CARD_STYLES.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Storefront Section Headline</span>
            <input
              type="text"
              required
              maxLength={120}
              value={form.defaultStorePromoHeadline}
              onChange={e => setForm({ ...form, defaultStorePromoHeadline: e.target.value })}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Mobile Display Layout</span>
            <select
              value={form.mobileDisplayMode}
              onChange={e =>
                setForm({ ...form, mobileDisplayMode: e.target.value as 'stack' | 'compact' })
              }
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
            >
              <option value="stack">Vertical Stack (Readable Editorial Card)</option>
              <option value="compact">Compact Mobile Banner</option>
            </select>
          </label>
        </div>

        <label className="space-y-1 block">
          <span className="font-semibold text-stone-700 block">Default Disclosure Notice Copy</span>
          <textarea
            rows={3}
            required
            maxLength={1000}
            value={form.defaultDisclosureText}
            onChange={e => setForm({ ...form, defaultDisclosureText: e.target.value })}
            className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
          />
        </label>

        <div className="pt-4 border-t border-stone-200 space-y-2.5">
          <h4 className="font-semibold text-stone-800">Surface Controls &amp; Scheduling Behavior</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {(
              [
                ['enableSponsoredArticles', 'Show Sponsored Article Disclosures'],
                ['enableSponsoredProducts', 'Show Sponsored Products in Store'],
                ['enableHomepagePlacements', 'Show Homepage Sponsor Placements'],
                ['enableArticlePlacements', 'Show In-Article Sponsor Placements'],
                ['enableStorePlacements', 'Show Store Sponsor Placements'],
                ['hideExpiredAutomatically', 'Automatically Hide Expired Campaigns']
              ] as const
            ).map(([field, label]) => (
              <label
                key={field}
                className="flex items-center gap-2 p-2.5 bg-stone-50 border border-stone-200 rounded-lg cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(form[field])}
                  onChange={e => setForm({ ...form, [field]: e.target.checked })}
                />
                <span className="text-stone-700 font-medium">{label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 bg-stone-900 hover:bg-blue-900 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>Save Sponsorship Settings</span>
          </button>
        </div>
      </div>
    </form>
  );
};
