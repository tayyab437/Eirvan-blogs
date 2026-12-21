import React from 'react';
import type { AdDeviceCategory, AdNetworkConfig, AdPlacementConfig } from '../../types/advertising';
import { AD_PLACEMENT_TYPE_META } from '../../data/advertisingDefaults';

interface AdPreviewPlaceholderProps {
  placement: AdPlacementConfig;
  network?: AdNetworkConfig | null;
  deviceCategory: AdDeviceCategory;
}

export const AdPreviewPlaceholder: React.FC<AdPreviewPlaceholderProps> = ({
  placement,
  network,
  deviceCategory
}) => {
  const slotMeta = AD_PLACEMENT_TYPE_META.find(m => m.type === placement.placementType);
  return (
    <div className="w-full h-full flex flex-col items-center justify-center text-center px-4 py-3 rounded-lg border border-dashed border-stone-300 dark:border-stone-600 bg-[#FAF9F6] dark:bg-stone-900 text-stone-700 dark:text-stone-200 space-y-1">
      <div className="text-[11px] font-mono uppercase tracking-wider font-semibold text-blue-900 dark:text-blue-200">
        Display Ad Preview · {slotMeta?.label || placement.placementType}
      </div>
      <div className="text-xs font-medium text-stone-800 dark:text-stone-100">
        {placement.name}{' '}
        <span className="text-stone-600 dark:text-stone-300 font-mono">({placement.responsiveSize} / {placement.adFormat})</span>
      </div>
      <div className="text-[11px] font-mono text-stone-600 dark:text-stone-300 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
        <span>Network: {network?.name || placement.networkId}</span>
        <span>·</span>
        <span>Device: {deviceCategory}</span>
        <span>·</span>
        <span>Min-H: {placement.minHeightPx}px</span>
        {placement.adUnitCode && (
          <>
            <span>·</span>
            <span>Unit: {placement.adUnitCode}</span>
          </>
        )}
      </div>
      <div className="text-[10px] text-stone-600 dark:text-stone-300">
        Preview Mode Active — Live external ad scripts suppressed
      </div>
    </div>
  );
};
