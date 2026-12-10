import React from 'react';
import { Info } from 'lucide-react';
import { DEFAULT_AFFILIATE_DISCLOSURE } from '../../data/affiliateDefaults';

interface AffiliateDisclosureNoticeProps {
  text?: string;
  compact?: boolean;
  className?: string;
}

export const AffiliateDisclosureNotice: React.FC<AffiliateDisclosureNoticeProps> = ({
  text,
  compact = false,
  className = ''
}) => {
  const cleanText = (text || '').trim() || DEFAULT_AFFILIATE_DISCLOSURE;
  return (
    <aside
      aria-label="Affiliate disclosure"
      className={`border border-stone-200 bg-[#FAF9F6] rounded-xl text-stone-600 flex items-start gap-2.5 ${
        compact ? 'px-3.5 py-2.5 text-[11px]' : 'px-4 py-3 text-xs'
      } ${className}`}
    >
      <Info className="w-3.5 h-3.5 text-stone-500 shrink-0 mt-0.5" aria-hidden="true" />
      <p className="leading-relaxed">{cleanText}</p>
    </aside>
  );
};
