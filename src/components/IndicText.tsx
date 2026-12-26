'use client';

import type { LanguageCode } from '@/types';
import { getBcp47Lang, getIndicClass, splitHighlightTokens } from '@/lib/uiHelpers';

interface IndicTextProps {
  text: string;
  languageCode: LanguageCode;
  className?: string;
  highlightKeyTokens?: boolean;
  boxClassName?: string;
}

export function IndicText({
  text,
  languageCode,
  className = '',
  highlightKeyTokens = false,
  boxClassName = 'inline-block rounded-md border-[1.5px] border-[#111111] bg-[#f5f5f4] px-1.5 py-0.5 font-bold leading-[1.35] text-[#0a0a0a] mx-0.5',
}: IndicTextProps) {
  const lang = getBcp47Lang(languageCode);
  const indicClass = getIndicClass(languageCode);

  if (!highlightKeyTokens) {
    return (
      <span lang={lang} className={`${indicClass} ${className}`}>
        {text}
      </span>
    );
  }

  const segments = splitHighlightTokens(text);
  return (
    <span lang={lang} className={`${indicClass} ${className}`}>
      {segments.map((seg, idx) =>
        seg.highlight ? (
          <strong key={idx} className={boxClassName}>
            {seg.text}
          </strong>
        ) : (
          <span key={idx}>{seg.text}</span>
        )
      )}
    </span>
  );
}
