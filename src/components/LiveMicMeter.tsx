'use client';

import { Loader2, Mic, MicOff, Volume2 } from 'lucide-react';

export type LiveMicVisualState =
  | 'off'
  | 'listening_quiet'
  | 'hearing_speech'
  | 'processing'
  | 'speaking_ai';

interface LiveMicMeterProps {
  state: LiveMicVisualState;
  bars: number[];
  statusLabel: string;
  subLabel?: string;
  elapsedText?: string;
  compact?: boolean;
}

export function LiveMicMeter({
  state,
  bars,
  statusLabel,
  subLabel,
  elapsedText,
  compact = false,
}: LiveMicMeterProps) {
  const safeBars = bars.length === 12 ? bars : Array(12).fill(0);

  const containerStyle =
    state === 'hearing_speech'
      ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
      : state === 'listening_quiet'
        ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
        : state === 'processing'
          ? 'border-amber-600 bg-amber-50 text-amber-950'
          : state === 'speaking_ai'
            ? 'border-sky-700 bg-sky-50 text-sky-950'
            : 'border-[#d4d4d4] bg-[#f5f5f4] text-[#525252]';

  const dotStyle =
    state === 'hearing_speech'
      ? 'bg-emerald-600 animate-ping'
      : state === 'listening_quiet'
        ? 'bg-emerald-600'
        : state === 'processing'
          ? 'bg-amber-600'
          : state === 'speaking_ai'
            ? 'bg-sky-600'
            : 'bg-[#a3a3a3]';

  const barColor =
    state === 'hearing_speech'
      ? 'bg-emerald-700'
      : state === 'listening_quiet'
        ? 'bg-emerald-600/80'
        : state === 'processing'
          ? 'bg-amber-600/70'
          : state === 'speaking_ai'
            ? 'bg-sky-700/80'
            : 'bg-[#d4d4d4]';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center justify-between gap-3 rounded-xl border-2 transition-colors ${containerStyle} ${
        compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="relative flex h-3 w-3 shrink-0 items-center justify-center">
          {state === 'hearing_speech' && (
            <span
              className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${dotStyle}`}
              aria-hidden="true"
            />
          )}
          <span
            className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
              state === 'hearing_speech'
                ? 'bg-emerald-700'
                : state === 'listening_quiet'
                  ? 'bg-emerald-600'
                  : state === 'processing'
                    ? 'bg-amber-600'
                    : state === 'speaking_ai'
                      ? 'bg-sky-700'
                      : 'bg-[#a3a3a3]'
            }`}
            aria-hidden="true"
          />
        </span>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13px] font-bold leading-tight">
            {state === 'processing' ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
            ) : state === 'speaking_ai' ? (
              <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : state === 'off' ? (
              <MicOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="leading-tight">{statusLabel}</span>
            {elapsedText && (
              <span className="shrink-0 font-mono text-[12px] font-semibold opacity-80">
                {elapsedText}
              </span>
            )}
          </div>
          {subLabel && (
            <p className="mt-0.5 text-[11px] font-medium leading-tight opacity-80">{subLabel}</p>
          )}
        </div>
      </div>

      {/* Live 12-Bar Audio Level Waveform */}
      <div
        aria-hidden="true"
        className="flex h-7 shrink-0 items-center gap-[3px]"
      >
        {safeBars.map((level, idx) => {
          const minPx = state === 'off' ? 4 : state === 'listening_quiet' ? 5 : 6;
          const heightPx =
            state === 'off'
              ? 4
              : state === 'processing'
                ? 6 + ((idx % 3) * 4)
                : state === 'speaking_ai'
                  ? 8 + ((idx % 4) * 4)
                  : Math.round(minPx + Math.min(1, level) * (28 - minPx));
          return (
            <span
              key={idx}
              style={{ height: `${heightPx}px` }}
              className={`w-[3px] rounded-full transition-[height] duration-75 ${barColor}`}
            />
          );
        })}
      </div>
    </div>
  );
}
