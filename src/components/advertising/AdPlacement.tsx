import React, { useEffect, useRef } from 'react';
import type {
  AdDeviceCategory,
  AdNetworkConfig,
  AdPlacementConfig
} from '../../types/advertising';
import {
  isAllowedAdScriptUrl,
  isValidAdSensePublisherId,
  isValidAdSenseSlotId
} from '../../utils/advertisingSecurity';
import { trackAdvertisingEventRest } from '../../services/firestore-rest';
import { ResponsiveAdContainer } from './ResponsiveAdContainer';
import { AdPreviewPlaceholder } from './AdPreviewPlaceholder';

interface AdPlacementProps {
  placement: AdPlacementConfig;
  network?: AdNetworkConfig | null;
  mode: 'live' | 'preview' | 'blocked';
  deviceCategory: AdDeviceCategory;
  routeType: string;
  articleId?: string;
  disclosureText?: string;
  nonPersonalized?: boolean;
  className?: string;
}

export const AdPlacement: React.FC<AdPlacementProps> = ({
  placement,
  network = null,
  mode,
  deviceCategory,
  routeType,
  articleId,
  disclosureText = 'Advertisement',
  nonPersonalized = true,
  className = ''
}) => {
  const unitRef = useRef<HTMLModElement | null>(null);
  const trackedAttemptRef = useRef<string | null>(null);
  const trackedInitRef = useRef<string | null>(null);

  const publisherId = (network?.publisherId || '').trim();
  const isAdSenseLive =
    mode === 'live' &&
    network?.provider === 'adsense' &&
    isValidAdSensePublisherId(publisherId) &&
    isValidAdSenseSlotId(placement.adUnitCode) &&
    isAllowedAdScriptUrl(network.scriptUrl, 'adsense').valid;

  const isCompatibleLive =
    mode === 'live' &&
    network &&
    network.provider !== 'adsense' &&
    Boolean(placement.adUnitCode) &&
    isAllowedAdScriptUrl(network.scriptUrl, network.provider).valid;

  useEffect(() => {
    if (mode !== 'live' || !network) return;
    if (!isAdSenseLive && !isCompatibleLive) return;

    const attemptKey = `${placement.id}:${routeType}:${articleId || ''}:${deviceCategory}`;
    if (trackedAttemptRef.current !== attemptKey) {
      trackedAttemptRef.current = attemptKey;
      void trackAdvertisingEventRest({
        eventType: 'render_attempt',
        placementId: placement.id,
        placementType: placement.placementType,
        networkId: network.id,
        deviceCategory,
        routeType,
        ...(articleId ? { articleId } : {})
      });
    }

    if (isAdSenseLive && unitRef.current) {
      const el = unitRef.current;
      if (el.dataset.eirvanAdInit === 'true') return;
      el.dataset.eirvanAdInit = 'true';
      try {
        const q = (window.adsbygoogle = window.adsbygoogle || []);
        if (nonPersonalized) {
          q.requestNonPersonalizedAds = 1;
        }
        q.push({});
        if (trackedInitRef.current !== attemptKey) {
          trackedInitRef.current = attemptKey;
          void trackAdvertisingEventRest({
            eventType: 'unit_initialized',
            placementId: placement.id,
            placementType: placement.placementType,
            networkId: network.id,
            deviceCategory,
            routeType,
            ...(articleId ? { articleId } : {})
          });
        }
      } catch {
        // Gracefully ignore blocked or failed third-party ad queue push
      }
    } else if (isCompatibleLive && trackedInitRef.current !== attemptKey) {
      trackedInitRef.current = attemptKey;
      void trackAdvertisingEventRest({
        eventType: 'unit_initialized',
        placementId: placement.id,
        placementType: placement.placementType,
        networkId: network.id,
        deviceCategory,
        routeType,
        ...(articleId ? { articleId } : {})
      });
    }
  }, [
    mode,
    network,
    isAdSenseLive,
    isCompatibleLive,
    placement.id,
    placement.placementType,
    placement.adUnitCode,
    routeType,
    articleId,
    deviceCategory,
    nonPersonalized
  ]);

  if (mode === 'blocked') {
    return null;
  }

  if (mode === 'preview') {
    return (
      <ResponsiveAdContainer
        label={disclosureText}
        minHeightPx={placement.minHeightPx}
        responsiveSize={placement.responsiveSize}
        containerLabel={placement.customContainerLabel || placement.name}
        className={className}
      >
        <AdPreviewPlaceholder
          placement={placement}
          network={network}
          deviceCategory={deviceCategory}
        />
      </ResponsiveAdContainer>
    );
  }

  if (!isAdSenseLive && !isCompatibleLive) {
    return null;
  }

  return (
    <ResponsiveAdContainer
      label={disclosureText}
      minHeightPx={placement.minHeightPx}
      responsiveSize={placement.responsiveSize}
      containerLabel={placement.customContainerLabel || placement.name}
      className={className}
    >
      {isAdSenseLive ? (
        <ins
          ref={unitRef}
          className="adsbygoogle block w-full"
          style={{ display: 'block', minHeight: `${Math.max(50, placement.minHeightPx)}px` }}
          data-ad-client={publisherId}
          data-ad-slot={placement.adUnitCode}
          data-ad-format={placement.adFormat}
          data-full-width-responsive="true"
        />
      ) : (
        <div
          className="w-full flex items-center justify-center"
          data-eirvan-compatible-ad-provider={network?.provider}
          data-eirvan-compatible-ad-unit={placement.adUnitCode}
          data-eirvan-compatible-ad-format={placement.adFormat}
          style={{ minHeight: `${Math.max(50, placement.minHeightPx)}px` }}
        />
      )}
    </ResponsiveAdContainer>
  );
};
