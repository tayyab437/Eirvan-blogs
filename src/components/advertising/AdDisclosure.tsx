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
      className={`flex items-center justify-between gap-2 px-3 py-1.5 border-b border-stone-200/80 dark:border-stone-700 bg-[#FAF9F6] dark:bg-stone-900 text-[10px] font-mono uppercase tracking-[0.14em] text-stone-700 dark:text-stone-200 ${className}`}
    >
      <span className="font-semibold">{cleanLabel}</span>
      <span className="text-[10px] text-stone-600 dark:text-stone-300">Display Notice</span>
    </div>
  );
};
