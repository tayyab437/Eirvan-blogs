import type { AdConsentPreferences, AdvertisingGlobalSettings } from '../types/advertising';
import { GOOGLE_CMP_CERTIFICATION_NOTICE } from '../data/advertisingDefaults';

export const AD_CONSENT_STORAGE_KEY = 'eirvan_ad_consent_v1';
export const AD_CONSENT_EVENT_NAME = 'eirvan:ad-consent-changed';

export const DEFAULT_AD_CONSENT_PREFERENCES: AdConsentPreferences = {
  status: 'unset',
  nonPersonalizedOnly: true,
  updatedAt: '',
  version: 1
};

export function readAdConsentPreferences(): AdConsentPreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_AD_CONSENT_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(AD_CONSENT_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AD_CONSENT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AdConsentPreferences>;
    const status =
      parsed.status === 'granted' || parsed.status === 'denied' || parsed.status === 'unset'
        ? parsed.status
        : 'unset';
    return {
      status,
      nonPersonalizedOnly:
        typeof parsed.nonPersonalizedOnly === 'boolean' ? parsed.nonPersonalizedOnly : true,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      version: typeof parsed.version === 'number' ? parsed.version : 1
    };
  } catch {
    return { ...DEFAULT_AD_CONSENT_PREFERENCES };
  }
}

export function writeAdConsentPreferences(
  next: Pick<AdConsentPreferences, 'status' | 'nonPersonalizedOnly'>
): AdConsentPreferences {
  const clean: AdConsentPreferences = {
    status: next.status,
    nonPersonalizedOnly: Boolean(next.nonPersonalizedOnly),
    updatedAt: new Date().toISOString(),
    version: 1
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AD_CONSENT_STORAGE_KEY, JSON.stringify(clean));
      window.dispatchEvent(new CustomEvent(AD_CONSENT_EVENT_NAME, { detail: clean }));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts
    }
  }
  return clean;
}

export function resetAdConsentPreferences(): AdConsentPreferences {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(AD_CONSENT_STORAGE_KEY);
      const reset = { ...DEFAULT_AD_CONSENT_PREFERENCES };
      window.dispatchEvent(new CustomEvent(AD_CONSENT_EVENT_NAME, { detail: reset }));
      return reset;
    } catch {
      // Ignore
    }
  }
  return { ...DEFAULT_AD_CONSENT_PREFERENCES };
}

export function isAdConsentSatisfied(
  settings: Pick<AdvertisingGlobalSettings, 'requireConsent'>,
  consent: Pick<AdConsentPreferences, 'status'>
): boolean {
  if (!settings.requireConsent) return true;
  return consent.status === 'granted';
}

export function subscribeAdConsentPreferences(
  callback: (prefs: AdConsentPreferences) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<AdConsentPreferences>).detail;
    callback(detail || readAdConsentPreferences());
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === AD_CONSENT_STORAGE_KEY) {
      callback(readAdConsentPreferences());
    }
  };
  window.addEventListener(AD_CONSENT_EVENT_NAME, onCustom as EventListener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(AD_CONSENT_EVENT_NAME, onCustom as EventListener);
    window.removeEventListener('storage', onStorage);
  };
}

export { GOOGLE_CMP_CERTIFICATION_NOTICE };
