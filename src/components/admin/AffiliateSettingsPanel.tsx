import React, { useEffect, useState } from 'react';
import { Check, Loader2, Save } from 'lucide-react';
import type {
  AffiliateGlobalSettings,
  AffiliateMobileDisplayMode,
  AffiliateSpacingPreset,
  AffiliateTemplateId
} from '../../types/affiliate';
import { AFFILIATE_TEMPLATE_OPTIONS } from '../../data/affiliateDefaults';
import { AffiliateService } from '../../services/affiliate-service';

interface AffiliateSettingsPanelProps {
  settings: AffiliateGlobalSettings;
  onNotify: (msg: string) => void;
}

export const AffiliateSettingsPanel: React.FC<AffiliateSettingsPanelProps> = ({
  settings,
  onNotify
}) => {
  const [form, setForm] = useState<AffiliateGlobalSettings>(settings);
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
      await AffiliateService.saveSettings(form);
      onNotify('Global affiliate settings updated. Article-specific overrides remain preserved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save affiliate settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-serif font-bold text-stone-900">
            Global Affiliate Display &amp; Disclosure Settings
          </h3>
          <p className="text-xs text-stone-500">
            Controls fallback templates, Store grid density, optional pricing visibility, and site-wide affiliate disclosure copy. Explicit per-article section overrides are never overwritten.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>Save Global Settings</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4 text-xs">
          <h4 className="font-mono uppercase tracking-wider text-stone-500 font-semibold">
            Template &amp; Layout Defaults
          </h4>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">
              Default Blog Article Display Template
            </span>
            <select
              value={form.defaultBlogTemplate}
              onChange={e =>
                setForm(prev => ({
                  ...prev,
                  defaultBlogTemplate: e.target.value as AffiliateTemplateId
                }))
              }
              className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
            >
              {AFFILIATE_TEMPLATE_OPTIONS.map(opt => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">Default Store Display Template</span>
            <select
              value={form.defaultStoreTemplate}
              onChange={e =>
                setForm(prev => ({
                  ...prev,
                  defaultStoreTemplate: e.target.value as AffiliateTemplateId
                }))
              }
              className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
            >
              {AFFILIATE_TEMPLATE_OPTIONS.map(opt => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Store Grid Columns</span>
              <select
                value={form.productsPerRow}
                onChange={e =>
                  setForm(prev => ({
                    ...prev,
                    productsPerRow: Number(e.target.value) as 2 | 3 | 4
                  }))
                }
                className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
              >
                <option value={2}>2 Columns</option>
                <option value={3}>3 Columns</option>
                <option value={4}>4 Columns</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Card Spacing</span>
              <select
                value={form.spacingPreset}
                onChange={e =>
                  setForm(prev => ({
                    ...prev,
                    spacingPreset: e.target.value as AffiliateSpacingPreset
                  }))
                }
                className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
              >
                <option value="compact">Compact</option>
                <option value="comfortable">Comfortable</option>
                <option value="spacious">Spacious</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Mobile Mode</span>
              <select
                value={form.mobileDisplayMode}
                onChange={e =>
                  setForm(prev => ({
                    ...prev,
                    mobileDisplayMode: e.target.value as AffiliateMobileDisplayMode
                  }))
                }
                className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
              >
                <option value="stack">Vertical Stack</option>
                <option value="compact-cards">Compact Cards</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Default CTA Button Text</span>
              <input
                type="text"
                value={form.defaultButtonText}
                onChange={e => setForm(prev => ({ ...prev, defaultButtonText: e.target.value }))}
                className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-semibold text-stone-700 block">Default Recommendation Label</span>
              <input
                type="text"
                value={form.defaultRecommendationLabel}
                onChange={e =>
                  setForm(prev => ({ ...prev, defaultRecommendationLabel: e.target.value }))
                }
                className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg"
              />
            </label>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4 text-xs">
          <h4 className="font-mono uppercase tracking-wider text-stone-500 font-semibold">
            Visibility Toggles &amp; Disclosure Notice
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { key: 'showPrices', label: 'Show Current Prices (when set)' },
              { key: 'showOriginalPrices', label: 'Show Original / Strike Prices' },
              { key: 'showMarketplaceNames', label: 'Show Marketplace Names on Buttons' },
              { key: 'showMarketplaceLogos', label: 'Show Marketplace Logos (when set)' }
            ].map(item => {
              const checked = Boolean(form[item.key as keyof AffiliateGlobalSettings]);
              return (
                <label
                  key={item.key}
                  className="flex items-center gap-2.5 p-3 rounded-xl border border-stone-200 bg-[#FAF9F6] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={e =>
                      setForm(prev => ({
                        ...prev,
                        [item.key]: e.target.checked
                      }))
                    }
                    className="rounded border-stone-300"
                  />
                  <span className="font-medium text-stone-800">{item.label}</span>
                </label>
              );
            })}
          </div>

          <label className="space-y-1 block">
            <span className="font-semibold text-stone-700 block">
              Global Affiliate Disclosure Text
            </span>
            <textarea
              rows={4}
              value={form.affiliateDisclosureText}
              onChange={e =>
                setForm(prev => ({ ...prev, affiliateDisclosureText: e.target.value }))
              }
              className="w-full px-3 py-2 bg-[#FAF9F6] border border-stone-200 rounded-lg leading-relaxed"
            />
          </label>

          <div className="flex items-center gap-2 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>
              Shown automatically inside articles containing affiliate blocks, Store affiliate sections, and affiliate product detail pages.
            </span>
          </div>
        </div>
      </div>
    </form>
  );
};
