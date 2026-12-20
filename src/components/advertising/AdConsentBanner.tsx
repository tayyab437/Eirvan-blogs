import React, { useEffect, useState } from 'react';
import { ShieldCheck, SlidersHorizontal, X, Check } from 'lucide-react';
import type { AdConsentPreferences, AdvertisingGlobalSettings } from '../../types/advertising';
import {
  GOOGLE_CMP_CERTIFICATION_NOTICE,
  readAdConsentPreferences,
  resetAdConsentPreferences,
  subscribeAdConsentPreferences,
  writeAdConsentPreferences
} from '../../utils/adConsent';
import { BLOCKED_AD_ROUTE_TYPES } from '../../utils/advertisingSecurity';
import { Link } from '../../utils/router';

interface AdConsentBannerProps {
  settings: AdvertisingGlobalSettings;
  consent: AdConsentPreferences;
  routeType: string;
  isLoginModalOpen?: boolean;
  hasFormOverlayOpen?: boolean;
  onConsentChange: (next: AdConsentPreferences) => void;
}

export const AdConsentBanner: React.FC<AdConsentBannerProps> = ({
  settings,
  consent,
  routeType,
  isLoginModalOpen = false,
  hasFormOverlayOpen = false,
  onConsentChange
}) => {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;
  if (BLOCKED_AD_ROUTE_TYPES.has(routeType) || isLoginModalOpen || hasFormOverlayOpen) return null;
  if (!settings.enabled || !settings.requireConsent) return null;
  if (consent.status !== 'unset') return null;

  return (
    <aside
      aria-label="Advertising & Privacy Preferences"
      className="fixed bottom-4 inset-x-4 z-40 max-w-3xl mx-auto bg-white border border-stone-300 rounded-2xl shadow-xl p-5 space-y-3"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-blue-900 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-sm font-serif font-bold text-stone-900">
              {settings.consentBannerTitle}
            </h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              {settings.consentBannerText}{' '}
              <Link href="/privacy" className="text-blue-900 underline font-medium">
                Privacy Policy
              </Link>
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={() =>
            onConsentChange(writeAdConsentPreferences({ status: 'denied', nonPersonalizedOnly: true }))
          }
          className="px-3.5 py-2 rounded-lg border border-stone-200 hover:border-stone-400 text-xs font-semibold text-stone-700 cursor-pointer transition-colors"
        >
          Decline Ads
        </button>
        <button
          type="button"
          onClick={() =>
            onConsentChange(writeAdConsentPreferences({ status: 'granted', nonPersonalizedOnly: true }))
          }
          className="px-3.5 py-2 rounded-lg border border-stone-300 bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-900 cursor-pointer transition-colors"
        >
          Allow Non-Personalized Ads
        </button>
        <button
          type="button"
          onClick={() =>
            onConsentChange(
              writeAdConsentPreferences({ status: 'granted', nonPersonalizedOnly: false })
            )
          }
          className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold cursor-pointer transition-colors"
        >
          Accept Display Ads
        </button>
      </div>
    </aside>
  );
};

interface AdConsentPreferencesPanelProps {
  compact?: boolean;
  onUpdated?: (prefs: AdConsentPreferences) => void;
}

export const AdConsentPreferencesPanel: React.FC<AdConsentPreferencesPanelProps> = ({
  compact = false,
  onUpdated
}) => {
  const [prefs, setPrefs] = useState<AdConsentPreferences>(() => readAdConsentPreferences());
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setPrefs(readAdConsentPreferences());
    return subscribeAdConsentPreferences(next => setPrefs(next));
  }, []);

  const applyChoice = (next: AdConsentPreferences) => {
    setPrefs(next);
    setSavedToast(true);
    onUpdated?.(next);
    setTimeout(() => setSavedToast(false), 3000);
  };

  return (
    <div
      className={`rounded-2xl border border-stone-200 bg-[#FAF9F6] ${compact ? 'p-4 space-y-3' : 'p-5 space-y-4'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-blue-900" aria-hidden="true" />
          <h3 className="text-sm font-serif font-bold text-stone-900">
            Display Advertising &amp; Consent Controls
          </h3>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white border border-stone-200 text-stone-700">
          Status:{' '}
          {prefs.status === 'granted'
            ? prefs.nonPersonalizedOnly
              ? 'Granted (Non-Personalized Only)'
              : 'Granted'
            : prefs.status === 'denied'
              ? 'Denied (Ad Scripts Blocked)'
              : 'Not Yet Selected'}
        </span>
      </div>

      <p className="text-xs text-stone-600 leading-relaxed">
        Third-party display advertising scripts remain blocked whenever consent is unset or declined. You can update or revoke your browser preference at any time.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() =>
            applyChoice(writeAdConsentPreferences({ status: 'granted', nonPersonalizedOnly: false }))
          }
          className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
            prefs.status === 'granted' && !prefs.nonPersonalizedOnly
              ? 'bg-stone-900 text-white border-stone-900'
              : 'bg-white text-stone-800 border-stone-200 hover:border-blue-900'
          }`}
        >
          Allow Display Ads
        </button>
        <button
          type="button"
          onClick={() =>
            applyChoice(writeAdConsentPreferences({ status: 'granted', nonPersonalizedOnly: true }))
          }
          className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
            prefs.status === 'granted' && prefs.nonPersonalizedOnly
              ? 'bg-stone-900 text-white border-stone-900'
              : 'bg-white text-stone-800 border-stone-200 hover:border-blue-900'
          }`}
        >
          Non-Personalized Ads Only
        </button>
        <button
          type="button"
          onClick={() =>
            applyChoice(writeAdConsentPreferences({ status: 'denied', nonPersonalizedOnly: true }))
          }
          className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
            prefs.status === 'denied'
              ? 'bg-stone-900 text-white border-stone-900'
              : 'bg-white text-stone-800 border-stone-200 hover:border-blue-900'
          }`}
        >
          Decline / Revoke Consent
        </button>
        <button
          type="button"
          onClick={() => applyChoice(resetAdConsentPreferences())}
          className="px-3 py-2 rounded-lg text-xs font-medium text-stone-600 hover:text-stone-900 underline cursor-pointer"
        >
          Reset Choice
        </button>
      </div>

      {savedToast && (
        <div className="text-[11px] font-medium text-emerald-700 inline-flex items-center gap-1">
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Browser advertising preference updated.</span>
        </div>
      )}

      <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3 leading-relaxed">
        {GOOGLE_CMP_CERTIFICATION_NOTICE}
      </p>
    </div>
  );
};

interface AdConsentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConsentChange?: (prefs: AdConsentPreferences) => void;
}

export const AdConsentPreferencesModal: React.FC<AdConsentModalProps> = ({
  isOpen,
  onClose,
  onConsentChange
}) => {
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Ad and Privacy Choices"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-xl shadow-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h2 className="text-lg font-serif font-bold text-stone-900">
            Ad &amp; Privacy Choices
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ad preferences"
            className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <AdConsentPreferencesPanel onUpdated={onConsentChange} />

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
