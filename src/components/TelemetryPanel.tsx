'use client';

import {
  Activity,
  Database,
  Gauge,
  RefreshCw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Users,
} from 'lucide-react';
import type { SarvamProduct, TelemetrySnapshot } from '@/types';

interface TelemetryPanelProps {
  telemetry: TelemetrySnapshot | null;
  isLoading: boolean;
  onRefresh: () => void;
  onLaunchSimStranger: () => void;
  onToggleMockMode?: (mockMode: boolean) => void;
}

const PRODUCT_LABELS: Record<SarvamProduct, string> = {
  sarvam_105b: 'Sarvam 105B',
  saaras_v4: 'Saaras v4 (STT)',
  bulbul_tts: 'Bulbul TTS',
  mayura_translate: 'Mayura Translate',
  sarvam_prism: 'Sarvam Prism',
};

export function TelemetryPanel({
  telemetry,
  isLoading,
  onRefresh,
  onLaunchSimStranger,
  onToggleMockMode,
}: TelemetryPanelProps) {
  const guardrails = telemetry?.guardrails;
  const dailyUsed = guardrails?.dailyCallsUsed ?? 0;
  const dailyCap = guardrails?.dailyCallCap ?? 200;
  const usagePct = dailyCap > 0 ? Math.min(100, Math.round((dailyUsed / dailyCap) * 100)) : 0;

  const warningColor =
    guardrails?.warningLevel === 'hard_stop'
      ? 'bg-red-600'
      : guardrails?.warningLevel === 'soft_warning'
        ? 'bg-amber-500'
        : 'bg-teal-600';

  const warningBadgeClass =
    guardrails?.warningLevel === 'hard_stop'
      ? 'bg-red-100 text-red-800 border-red-200'
      : guardrails?.warningLevel === 'soft_warning'
        ? 'bg-amber-100 text-amber-900 border-amber-200'
        : 'bg-emerald-50 text-emerald-800 border-emerald-200';

  return (
    <div className="flex flex-col gap-4 text-sm text-stone-800">
      {/* Header & Quick Sim Stranger CTA */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-stone-900">Insights &amp; Telemetry</h2>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          aria-label="Refresh telemetry"
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-stone-200 bg-white px-3 text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        onClick={onLaunchSimStranger}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-800 active:scale-[0.99]"
      >
        <Users className="h-4 w-4" aria-hidden="true" />
        <span>Launch Simulated Stranger</span>
      </button>

      {/* Mode & Usage Meter */}
      <section className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              guardrails?.mockMode
                ? 'border-stone-300 bg-stone-100 text-stone-800'
                : 'border-teal-200 bg-teal-50 text-teal-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {guardrails?.mockMode ? 'Mock Mode (0 credits)' : 'Live Sarvam Mode'}
          </span>

          {onToggleMockMode && guardrails && (
            <button
              type="button"
              onClick={() => onToggleMockMode(!guardrails.mockMode)}
              className="min-h-10 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              Switch to {guardrails.mockMode ? 'Live' : 'Mock'}
            </button>
          )}
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between text-xs font-medium text-stone-700">
            <span className="inline-flex items-center gap-1">
              <Gauge className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
              Daily API Cap
            </span>
            <span className="font-semibold text-stone-900">
              {dailyUsed} / {dailyCap} calls
            </span>
          </div>
          <div
            className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-stone-100"
            role="progressbar"
            aria-valuenow={usagePct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Daily API call usage"
          >
            <div
              className={`h-full rounded-full transition-all ${warningColor}`}
              style={{ width: `${usagePct}%` }}
            />
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-stone-50 p-2">
              <div className="text-stone-600">Session Calls</div>
              <div className="mt-0.5 font-semibold text-stone-900">
                {guardrails?.sessionCallsUsed ?? 0} / {guardrails?.sessionCallCap ?? 25}
              </div>
            </div>
            <div className="rounded-xl bg-stone-50 p-2">
              <div className="text-stone-600">Est. Credits</div>
              <div className="mt-0.5 font-semibold text-stone-900">
                {(guardrails?.estimatedCreditsUsed ?? 0).toFixed(2)}
              </div>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between text-xs">
            <span className={`rounded-full border px-2 py-0.5 font-medium ${warningBadgeClass}`}>
              Status: {guardrails?.warningLevel ?? 'ok'}
            </span>
            <span className="text-stone-600">
              Burst: {guardrails?.burstCallsLastMinute ?? 0}/{guardrails?.burstRpmCap ?? 15} rpm
            </span>
          </div>
        </div>
      </section>

      {/* Cache & Latency */}
      <section className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-3 text-center shadow-xs">
          <div className="flex items-center justify-center gap-1 text-[11px] font-medium text-stone-600">
            <Database className="h-3 w-3" aria-hidden="true" />
            Cache Hit
          </div>
          <div className="mt-1 text-base font-bold text-stone-900">
            {guardrails?.cacheHitRatePct ?? 0}%
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-3 text-center shadow-xs">
          <div className="text-[11px] font-medium text-stone-600">p50 Latency</div>
          <div className="mt-1 text-base font-bold text-stone-900">
            {telemetry?.p50LatencyMs ?? 0}ms
          </div>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-3 text-center shadow-xs">
          <div className="text-[11px] font-medium text-stone-600">p95 Latency</div>
          <div className="mt-1 text-base font-bold text-stone-900">
            {telemetry?.p95LatencyMs ?? 0}ms
          </div>
        </div>
      </section>

      {/* Sarvam Product Breakdown */}
      <section className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
          Model Stack Usage
        </h3>
        <div className="mt-2 space-y-1.5">
          {(Object.keys(PRODUCT_LABELS) as SarvamProduct[]).map((product) => (
            <div key={product} className="flex items-center justify-between text-xs">
              <span className="text-stone-700">{PRODUCT_LABELS[product]}</span>
              <span className="rounded-md bg-stone-100 px-2 py-0.5 font-semibold text-stone-900">
                {telemetry?.productCounts?.[product] ?? 0}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Funnel Events & Feedback */}
      <section className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
            Learning Funnel
          </h3>
          <div className="flex items-center gap-2 text-xs text-stone-700">
            <span className="inline-flex items-center gap-1">
              <ThumbsUp className="h-3 w-3 text-teal-700" aria-hidden="true" />
              {telemetry?.feedbackSummary?.up ?? 0}
            </span>
            <span className="inline-flex items-center gap-1">
              <ThumbsDown className="h-3 w-3 text-rose-700" aria-hidden="true" />
              {telemetry?.feedbackSummary?.down ?? 0}
            </span>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
          <div className="rounded-lg bg-stone-50 px-2 py-1.5">
            <span className="text-stone-600">Diaries:</span>{' '}
            <strong className="text-stone-900">{telemetry?.funnelCounts?.diary_created ?? 0}</strong>
          </div>
          <div className="rounded-lg bg-stone-50 px-2 py-1.5">
            <span className="text-stone-600">Prep plays:</span>{' '}
            <strong className="text-stone-900">
              {telemetry?.funnelCounts?.prep_phrase_played ?? 0}
            </strong>
          </div>
          <div className="rounded-lg bg-stone-50 px-2 py-1.5">
            <span className="text-stone-600">Live turns:</span>{' '}
            <strong className="text-stone-900">
              {telemetry?.funnelCounts?.bridge_turn_completed ?? 0}
            </strong>
          </div>
          <div className="rounded-lg bg-stone-50 px-2 py-1.5">
            <span className="text-stone-600">Captured:</span>{' '}
            <strong className="text-stone-900">
              {telemetry?.funnelCounts?.diary_item_auto_captured ?? 0}
            </strong>
          </div>
          <div className="col-span-2 rounded-lg bg-stone-50 px-2 py-1.5">
            <span className="text-stone-600">Practice drills:</span>{' '}
            <strong className="text-stone-900">
              {telemetry?.funnelCounts?.leisure_practice_completed ?? 0}
            </strong>
          </div>
        </div>
      </section>

      {/* Recent Request IDs & Warnings */}
      <section className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-600">
          Recent Requests &amp; Warnings
        </h3>
        {!telemetry?.recentCalls?.length ? (
          <p className="mt-2 text-xs text-stone-600">
            No API calls recorded yet in this session. Try playing a phrase or running a bridge turn.
          </p>
        ) : (
          <ul className="mt-2 max-h-48 space-y-2 overflow-y-auto pr-1">
            {telemetry.recentCalls.slice(0, 6).map((call) => (
              <li
                key={call.id}
                className="rounded-xl border border-stone-100 bg-stone-50 p-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2 font-medium text-stone-900">
                  <span className="truncate">{call.operation}</span>
                  <span className="shrink-0 text-stone-600">{call.latencyMs}ms</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-600">
                  <span className="font-mono">{call.requestId}</span>
                  {call.cached && (
                    <span className="rounded bg-teal-100 px-1.5 py-0.5 text-teal-800">cached</span>
                  )}
                  {call.mocked && (
                    <span className="rounded bg-stone-200 px-1.5 py-0.5 text-stone-800">mock</span>
                  )}
                </div>
                {call.warnings && (
                  <p className="mt-1 rounded bg-amber-50 px-1.5 py-1 text-[11px] text-amber-900">
                    {call.warnings}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
