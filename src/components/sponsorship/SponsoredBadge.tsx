import React from 'react';
import { Megaphone } from 'lucide-react';

interface SponsoredBadgeProps {
  label?: string;
  secondaryLabel?: string;
  className?: string;
}

export const SponsoredBadge: React.FC<SponsoredBadgeProps> = ({
  label = 'Sponsored',
  secondaryLabel,
  className = ''
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-[11px] font-mono uppercase tracking-wider font-semibold text-amber-950 ${className}`}
    >
      <Megaphone className="w-3 h-3 text-amber-800 shrink-0" aria-hidden="true" />
      <span>{label}</span>
      {secondaryLabel && (
        <>
          <span aria-hidden="true" className="text-amber-500">·</span>
          <span>{secondaryLabel}</span>
        </>
      )}
    </span>
  );
};
