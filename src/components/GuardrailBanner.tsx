'use client';

import { AlertTriangle, Clock, FlaskConical, Lock, WifiOff } from 'lucide-react';
import type { GuardrailStatus } from '@/types';

interface GuardrailBannerProps {
  isOffline: boolean;
  guardrails?: GuardrailStatus;
  rateLimitSecondsLeft?: number;
  compact?: boolean;
}

export function GuardrailBanner({
  isOffline,
  guardrails,
  rateLimitSecondsLeft = 0,
  compact = false,
}: GuardrailBannerProps) {
  if (isOffline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`pattern-offline mx-4 mt-2 flex shrink-0 items-center gap-2.5 rounded-xl px-3 text-[#111111] ${
          compact ? 'min-h-10 py-1.5 text-xs' : 'min-h-11 py-2 text-[13px]'
        }`}
      >
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium leading-snug">
          Offline — saved phrases, notes, and cached chips still work.
        </p>
      </div>
    );
  }

  if (rateLimitSecondsLeft > 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`pattern-warn mx-4 mt-2 flex shrink-0 items-center gap-2.5 rounded-xl px-3 text-[#111111] ${
          compact ? 'min-h-10 py-1.5 text-xs' : 'min-h-11 py-2 text-[13px]'
        }`}
      >
        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium leading-snug">
          Paused briefly — live calls ready in {rateLimitSecondsLeft}s. Cached phrases stay active.
        </p>
      </div>
    );
  }

  if (!guardrails) return null;

  if (guardrails.sessionCallsUsed >= guardrails.sessionCallCap) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`pattern-cap mx-4 mt-2 flex shrink-0 items-center gap-2.5 rounded-xl px-3 text-[#111111] ${
          compact ? 'min-h-10 py-1.5 text-xs' : 'min-h-11 py-2 text-[13px]'
        }`}
      >
        <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium leading-snug">
          Session cap reached ({guardrails.sessionCallsUsed}/{guardrails.sessionCallCap}). Saved
          phrases and diary browsing still work.
        </p>
      </div>
    );
  }

  if (
    guardrails.warningLevel === 'hard_stop' ||
    guardrails.dailyCallsUsed >= guardrails.dailyCallCap
  ) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`pattern-cap mx-4 mt-2 flex shrink-0 items-center gap-2.5 rounded-xl px-3 text-[#111111] ${
          compact ? 'min-h-10 py-1.5 text-xs' : 'min-h-11 py-2 text-[13px]'
        }`}
      >
        <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium leading-snug">
          Daily cap reached ({guardrails.dailyCallsUsed}/{guardrails.dailyCallCap}). Cached audio &amp;
          quick chips still work at 0 credits.
        </p>
      </div>
    );
  }

  if (guardrails.mockMode) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`pattern-warn mx-4 mt-2 flex shrink-0 items-center gap-2.5 rounded-xl px-3 text-[#111111] ${
          compact ? 'min-h-10 py-1.5 text-xs' : 'min-h-11 py-2 text-[13px]'
        }`}
      >
        <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium leading-snug">
          Sample mode · 0 API credits used. Switch to Live in Insights anytime.
        </p>
      </div>
    );
  }

  if (guardrails.warningLevel === 'soft_warning') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`pattern-warn mx-4 mt-2 flex shrink-0 items-center gap-2.5 rounded-xl px-3 text-[#111111] ${
          compact ? 'min-h-10 py-1.5 text-xs' : 'min-h-11 py-2 text-[13px]'
        }`}
      >
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="font-medium leading-snug">
          {guardrails.dailyCallsUsed}/{guardrails.dailyCallCap} daily live calls used — cached replays
          stay free.
        </p>
      </div>
    );
  }

  return null;
}
