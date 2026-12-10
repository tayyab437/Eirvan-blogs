import React from 'react';

interface AdDisclosureProps {
  label?: string;
  className?: string;
}

export const AdDisclosure: React.FC<AdDisclosureProps> = ({
  label = 'Advertisement',
  className = ''
}) => {
  const cleanLabel = (label || '').trim() || 'Advertisement';
  return (
    <div
      className={`flex items-center justify-between gap-2 px-3 py-1.5 border-b border-stone-200/80 bg-[#FAF9F6] text-[10px] font-mono uppercase tracking-[0.14em] text-stone-500 ${className}`}
    >
      <span>{cleanLabel}</span>
      <span className="text-[9px] text-stone-400">Display Notice</span>
    </div>
  );
};
