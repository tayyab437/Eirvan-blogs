import React from 'react';
import type { AdPlacementResponsiveSize } from '../../types/advertising';
import { AdDisclosure } from './AdDisclosure';

interface ResponsiveAdContainerProps {
  label?: string;
  minHeightPx: number;
  responsiveSize: AdPlacementResponsiveSize;
  containerLabel?: string;
  className?: string;
  children: React.ReactNode;
}

const SIZE_CLASSES: Record<AdPlacementResponsiveSize, string> = {
  auto: 'w-full',
  'responsive-banner': 'w-full max-w-4xl mx-auto',
  leaderboard: 'w-full max-w-[728px] mx-auto',
  rectangle: 'w-full max-w-[336px] mx-auto',
  vertical: 'w-full max-w-[300px] mx-auto'
};

export const ResponsiveAdContainer: React.FC<ResponsiveAdContainerProps> = ({
  label,
  minHeightPx,
  responsiveSize,
  containerLabel,
  className = '',
  children
}) => {
  const safeMinHeight = Math.max(50, Math.min(600, Math.round(minHeightPx || 100)));
  const sizeClass = SIZE_CLASSES[responsiveSize] || SIZE_CLASSES.auto;

  return (
    <aside
      aria-label={containerLabel || label || 'Advertisement'}
      data-eirvan-display-ad="true"
      className={`${sizeClass} rounded-xl border border-stone-200/90 bg-white overflow-hidden my-6 ${className}`}
    >
      <AdDisclosure label={label} />
      <div
        className="w-full flex items-center justify-center p-2 sm:p-3 bg-white overflow-hidden"
        style={{ minHeight: `${safeMinHeight}px` }}
      >
        {children}
      </div>
    </aside>
  );
};
