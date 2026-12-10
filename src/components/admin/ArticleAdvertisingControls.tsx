import React, { useEffect, useState } from 'react';
import { EyeOff, Monitor } from 'lucide-react';
import type { ArticleAdvertisingConfig, AdPlacementConfig } from '../../types/advertising';
import { AdvertisingService } from '../../services/advertising-service';
import { normalizeArticleAdvertising } from '../../utils/advertisingSecurity';

interface ArticleAdvertisingControlsProps {
  advertising?: ArticleAdvertisingConfig;
  onChange: (next?: ArticleAdvertisingConfig) => void;
}

export const ArticleAdvertisingControls: React.FC<ArticleAdvertisingControlsProps> = ({
  advertising,
  onChange
}) => {
  const [placements, setPlacements] = useState<AdPlacementConfig[]>([]);

  useEffect(() => {
    const unsub = AdvertisingService.subscribePlacements(list => {
      setPlacements(
        list.filter(
          p =>
            p.placementType.startsWith('article-') ||
            p.placementType === 'sidebar' ||
            p.placementType === 'header' ||
            p.placementType === 'footer'
        )
      );
    });
    return () => unsub();
  }, []);

  const excludeAll = Boolean(advertising?.excludeAll);
  const excludedIds = advertising?.excludedPlacementIds || [];

  const toggleExcludeAll = (nextExclude: boolean) => {
    onChange(
      normalizeArticleAdvertising({
        excludeAll: nextExclude,
        excludedPlacementIds: excludedIds
      })
    );
  };

  const togglePlacement = (placementId: string) => {
    const exists = excludedIds.includes(placementId);
    const nextIds = exists
      ? excludedIds.filter(id => id !== placementId)
      : [...excludedIds, placementId].slice(0, 10);
    onChange(
      normalizeArticleAdvertising({
        excludeAll,
        excludedPlacementIds: nextIds
      })
    );
  };

  return (
    <div className="pt-4 border-t border-stone-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-stone-900 flex items-center gap-1.5 text-xs">
          <Monitor className="w-4 h-4 text-blue-900" />
          <span>Display Advertising Controls (Phase 4 · Non-Substantive)</span>
        </span>
        <span className="text-[11px] font-mono text-stone-500">
          Does not invalidate editorial approval
        </span>
      </div>

      <label className="flex items-start gap-2.5 p-3 rounded-xl bg-stone-50 border border-stone-200 cursor-pointer text-xs">
        <input
          type="checkbox"
          checked={excludeAll}
          onChange={e => toggleExcludeAll(e.target.checked)}
          className="mt-0.5 rounded border-stone-300"
        />
        <div>
          <div className="font-semibold text-stone-900 flex items-center gap-1.5">
            <EyeOff className="w-3.5 h-3.5 text-stone-600" />
            <span>Exclude all display ads from this article</span>
          </div>
          <p className="text-[11px] text-stone-500 mt-0.5">
            Prevents all Google AdSense or compatible display ad placements and third-party ad script loading on this article URL.
          </p>
        </div>
      </label>

      {!excludeAll && placements.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-mono uppercase tracking-wider text-stone-500">
            Exclude Specific Placements ({excludedIds.length}/10 max)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {placements.map(plc => {
              const isExcluded = excludedIds.includes(plc.id);
              return (
                <label
                  key={plc.id}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
                    isExcluded
                      ? 'bg-amber-50/70 border-amber-300 text-amber-950'
                      : 'bg-white border-stone-200 text-stone-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{plc.name}</div>
                    <div className="text-[10px] font-mono text-stone-500">{plc.placementType}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={isExcluded}
                    onChange={() => togglePlacement(plc.id)}
                    className="rounded border-stone-300 shrink-0"
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
