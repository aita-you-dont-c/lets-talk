'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Play, RotateCw, Square, WifiOff, X } from 'lucide-react';
import type { LanguageCode } from '@/types';
import { IndicText } from './IndicText';

interface FlipGlanceOverlayProps {
  nativeScript: string;
  languageCode: LanguageCode;
  audioCached: boolean;
  isOffline: boolean;
  isPlaying: boolean;
  onPlayNormal: () => void;
  onPlaySlow: () => void;
  onStopAudio: () => void;
  onClose: () => void;
}

export function FlipGlanceOverlay({
  nativeScript,
  languageCode,
  audioCached,
  isOffline,
  isPlaying,
  onPlayNormal,
  onPlaySlow,
  onStopAudio,
  onClose,
}: FlipGlanceOverlayProps) {
  const [rotated180, setRotated180] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const charLen = nativeScript.trim().length;
  const sizeClass =
    charLen <= 18 ? 'text-[36px]' : charLen <= 45 ? 'text-[32px]' : 'text-[28px]';
  const showOfflineStatic = isOffline && !audioCached;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Flip and Glance card for local counterpart"
      className="safe-top safe-bottom absolute inset-0 z-40 flex flex-col justify-between bg-white px-4 py-3 text-[#0a0a0a]"
    >
      {/* Minimal Corner Controls */}
      <div className="flex h-14 shrink-0 items-center justify-between gap-3">
        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Back to Live Bridge"
          className="inline-flex min-h-12 min-w-12 items-center justify-center gap-1 rounded-xl border-2 border-[#0a0a0a] bg-white px-3 text-[15px] font-bold text-[#0a0a0a]"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setRotated180((prev) => !prev)}
          aria-pressed={rotated180}
          aria-label="Rotate card 180 degrees"
          className={`inline-flex min-h-12 min-w-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[#0a0a0a] px-3 text-[15px] font-bold transition ${
            rotated180 ? 'bg-[#0a0a0a] text-white' : 'bg-white text-[#0a0a0a]'
          }`}
        >
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          <span>180°</span>
        </button>
      </div>

      {/* AAA High-Contrast Native Script Stage — ZERO English helper prose */}
      <div
        className={`flex flex-1 items-center justify-center px-2 py-6 text-center transition-transform duration-150 ${
          rotated180 ? 'rotate-180' : 'rotate-0'
        }`}
      >
        <div className="w-full rounded-2xl border-2 border-[#0a0a0a] bg-white px-4 py-8">
          <div className={`${sizeClass} font-bold text-[#0a0a0a]`}>
            <IndicText
              text={nativeScript}
              languageCode={languageCode}
              highlightKeyTokens
              boxClassName="inline-block rounded-lg border-[2.5px] border-[#0a0a0a] bg-[#f5f5f4] px-2 py-0.5 font-extrabold leading-[1.35] text-[#0a0a0a] mx-1"
            />
          </div>
        </div>
      </div>

      {/* Bottom Cached Replay Controls or Calm Offline Static Cue */}
      <div className="shrink-0 pt-2">
        {showOfflineStatic ? (
          <div className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#0a0a0a] bg-[#f5f5f4] px-4 text-[15px] font-bold text-[#0a0a0a]">
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Audio offline</span>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_96px] gap-3">
            <button
              type="button"
              onClick={isPlaying ? onStopAudio : onPlayNormal}
              className="inline-flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-[#0a0a0a] bg-[#0a0a0a] px-4 text-[16px] font-bold text-white"
            >
              {isPlaying ? (
                <>
                  <Square className="h-4 w-4" aria-hidden="true" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>1.0×</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={isPlaying ? onStopAudio : onPlaySlow}
              className="inline-flex min-h-14 items-center justify-center rounded-xl border-2 border-[#0a0a0a] bg-white px-3 text-[16px] font-bold text-[#0a0a0a]"
            >
              0.75×
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
