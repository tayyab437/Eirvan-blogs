import React, { useEffect } from 'react';
import type { Article } from '../../types/blog';
import type {
  AdConsentPreferences,
  AdNetworkConfig,
  AdvertisingGlobalSettings
} from '../../types/advertising';
import {
  isAllowedAdScriptUrl,
  shouldLoadAdNetworkScript
} from '../../utils/advertisingSecurity';
import { isAutomatedCrawler } from '../../services/firestore-rest';

interface AdNetworkLoaderProps {
  settings: AdvertisingGlobalSettings;
  network: AdNetworkConfig | null | undefined;
  consent: AdConsentPreferences;
  routeType: string;
  pathname: string;
  isLoginModalOpen?: boolean;
  hasFormOverlayOpen?: boolean;
  article?: Article | null;
  categoryArticlesCount?: number;
  onScriptError?: (reason: string) => void;
}

declare global {
  interface Window {
    adsbygoogle?: any[] & { requestNonPersonalizedAds?: number };
  }
}

export const AdNetworkLoader: React.FC<AdNetworkLoaderProps> = ({
  settings,
  network,
  consent,
  routeType,
  pathname,
  isLoginModalOpen = false,
  hasFormOverlayOpen = false,
  article = null,
  categoryArticlesCount,
  onScriptError
}) => {
  const isCrawler = typeof navigator !== 'undefined' && isAutomatedCrawler();

  const shouldLoad = shouldLoadAdNetworkScript({
    settings,
    network,
    consent,
    routeType,
    pathname,
    isLoginModalOpen,
    hasFormOverlayOpen,
    article,
    categoryArticlesCount,
    isCrawler
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!shouldLoad || !network) return;

    const scriptValidation = isAllowedAdScriptUrl(network.scriptUrl, network.provider);
    if (!scriptValidation.valid) return;

    const publisherId = (network.publisherId || settings.publisherId || '').trim();
    if (!publisherId) return;

    if (network.provider === 'adsense') {
      const adsQueue = (window.adsbygoogle = window.adsbygoogle || []);
      if (consent.nonPersonalizedOnly || (consent.status !== 'granted' && settings.allowNonPersonalizedFallback)) {
        adsQueue.requestNonPersonalizedAds = 1;
      } else {
        adsQueue.requestNonPersonalizedAds = 0;
      }
    }

    const finalSrc =
      network.provider === 'adsense'
        ? `${scriptValidation.normalizedUrl}?client=${encodeURIComponent(publisherId)}`
        : scriptValidation.normalizedUrl;

    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-eirvan-ad-network="${network.id}"]`
    );
    if (existing) return;

    const script = document.createElement('script');
    script.async = true;
    script.src = finalSrc;
    script.crossOrigin = 'anonymous';
    script.dataset.eirvanAdNetwork = network.id;
    script.dataset.eirvanAdProvider = network.provider;
    script.onerror = () => {
      onScriptError?.(`Ad script unavailable or blocked (${network.name}).`);
    };

    document.head.appendChild(script);
  }, [
    shouldLoad,
    network,
    settings.publisherId,
    settings.allowNonPersonalizedFallback,
    consent.nonPersonalizedOnly,
    consent.status,
    onScriptError
  ]);

  return null;
};
