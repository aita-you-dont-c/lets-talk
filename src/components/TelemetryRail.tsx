'use client';

import { ArrowRight, FlaskConical, Lock, Radio, RefreshCw, RotateCcw } from 'lucide-react';
import type { Diary, SimulatedScenario, TelemetrySnapshot } from '@/types';
import { getPresetForDiary } from '@/lib/storage';

interface TelemetryRailProps {
  diary: Diary;
  telemetry: TelemetrySnapshot | null;
  onRefreshTelemetry: () => void;
  onToggleMockMode: (mockMode: boolean) => void;
  onLaunchScenario: (scenario: SimulatedScenario) => void;
  onResetSeedData: () => void;
}

function MeterBar({ label, used, cap }: { label: string; used: number; cap: number }) {
  const pct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs font-semibold text-[#111111]">
        <span>{label}</span>
        <span>
          {used} / {cap}
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={cap}
        aria-valuenow={used}
        className="h-2.5 w-full overflow-hidden rounded-full border border-[#111111] bg-[#f5f5f4]"
      >
        <div
          className="h-full bg-[#111111] transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function TelemetryRail({
  diary,
  telemetry,
  onRefreshTelemetry,
  onToggleMockMode,
  onLaunchScenario,
  onResetSeedData,
}: TelemetryRailProps) {
  const preset = getPresetForDiary(diary);
  const scenarios = preset?.simulatedScenarios ?? [];
  const guardrails = telemetry?.guardrails;
  const mockMode = guardrails?.mockMode ?? false;
  const latestTtsLabel =
    telemetry?.expressiveTtsLabel && telemetry.expressiveTtsLabel !== 'Bulbul v4 Flash'
      ? "Sarvam's latest TTS model"
      : 'Bulbul v4 Flash';

  return (
    <div className="flex flex-col gap-4 text-[#111111]">
      {/* Simulated Local Stranger Quick Launcher */}
      <section className="flex flex-col gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
          Simulated Local Stranger ({diary.city})
        </h3>
        <div className="flex flex-col gap-2">
          {scenarios.length > 0 ? (
            scenarios.map((scenario, idx) => (
              <button
                key={scenario.id}
                type="button"
                onClick={() => onLaunchScenario(scenario)}
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 py-2 text-left text-[13px] font-semibold text-[#111111] transition hover:border-[#111111]"
              >
                <span className="truncate">
                  {idx + 1}. {scenario.title}
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            ))
          ) : (
            <button
              type="button"
              onClick={() =>
                onLaunchScenario({
                  id: `sim-generic-${diary.id}`,
                  title: `${diary.city} Street Exchange`,
                  locationLabel: diary.city,
                  localRole: 'Local shopkeeper',
                  openingLocalNative: diary.prepPhrases[0]?.nativeScript ?? 'Hello',
                  openingLocalRomanized: diary.prepPhrases[0]?.romanized ?? 'Hello',
                  openingEnglish: diary.prepPhrases[0]?.english ?? 'Hello, how can I help?',
                  suggestedUserReplies: [
                    'How much is this?',
                    'Can you speak slowly please?',
                    'Thank you very much!',
                  ],
                })
              }
              className="flex min-h-12 w-full items-center justify-between rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-[13px] font-semibold text-[#111111]"
            >
              <span>Start Simulated Chat</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      <hr className="border-[#d4d4d4]" />

      {/* Live vs Sample Mode & Guardrail Meters */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
            Mode &amp; Guardrails
          </h3>
          <button
            type="button"
            onClick={onRefreshTelemetry}
            aria-label="Refresh telemetry"
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-[#d4d4d4] bg-white text-[#111111]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] p-1">
          <button
            type="button"
            aria-pressed={!mockMode}
            onClick={() => onToggleMockMode(false)}
            className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
              !mockMode ? 'bg-[#111111] text-white' : 'text-[#525252] hover:text-[#111111]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live</span>
          </button>
          <button
            type="button"
            aria-pressed={mockMode}
            onClick={() => onToggleMockMode(true)}
            className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
              mockMode ? 'bg-[#111111] text-white' : 'text-[#525252] hover:text-[#111111]'
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sample (0 cr)</span>
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <MeterBar
            label="Daily live calls"
            used={guardrails?.dailyCallsUsed ?? 0}
            cap={guardrails?.dailyCallCap ?? 200}
          />
          <MeterBar
            label="Session calls"
            used={guardrails?.sessionCallsUsed ?? 0}
            cap={guardrails?.sessionCallCap ?? 25}
          />
          <MeterBar
            label="Burst (per min)"
            used={guardrails?.burstCallsLastMinute ?? 0}
            cap={guardrails?.burstRpmCap ?? 15}
          />
        </div>
      </section>

      <hr className="border-[#d4d4d4]" />

      {/* AI Ops Telemetry (Zero PII) */}
      <section className="flex flex-col gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
          AI Ops Telemetry (Zero PII)
        </h3>
        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] p-2">
            <p className="text-[11px] text-[#525252]">Cache Hit</p>
            <p className="text-[14px] font-bold">{guardrails?.cacheHitRatePct ?? 0}%</p>
          </div>
          <div className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] p-2">
            <p className="text-[11px] text-[#525252]">p50</p>
            <p className="text-[14px] font-bold">{telemetry?.p50LatencyMs ?? 0}ms</p>
          </div>
          <div className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] p-2">
            <p className="text-[11px] text-[#525252]">p95</p>
            <p className="text-[14px] font-bold">{telemetry?.p95LatencyMs ?? 0}ms</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-[#d4d4d4] bg-white p-2.5 text-xs">
          <span className="text-[#525252]">Sarvam 105B</span>
          <span className="text-right font-bold">{telemetry?.productCounts.sarvam_105b ?? 0}</span>
          <span className="text-[#525252]">Saaras v4</span>
          <span className="text-right font-bold">{telemetry?.productCounts.saaras_v4 ?? 0}</span>
          <span className="text-[#525252]">Bulbul v4 Flash</span>
          <span className="text-right font-bold">{telemetry?.productCounts.bulbul_tts ?? 0}</span>
          <span className="text-[#525252]">Mayura Translate</span>
          <span className="text-right font-bold">
            {telemetry?.productCounts.mayura_translate ?? 0}
          </span>
          <span className="text-[#525252]">Sarvam Prism</span>
          <span className="text-right font-bold">{telemetry?.productCounts.sarvam_prism ?? 0}</span>
          <span className="text-[#525252]">Document AI (Vision)</span>
          <span className="text-right font-bold">{telemetry?.productCounts.document_ai ?? 0}</span>
          <span className="col-span-2 mt-1 border-t border-[#d4d4d4] pt-1 text-[11px] text-[#525252]">
            Expressive TTS: <strong className="text-[#111111]">{latestTtsLabel}</strong>
          </span>
        </div>

        {telemetry && (telemetry.feedbackSummary.up > 0 || telemetry.feedbackSummary.down > 0) && (
          <p className="text-xs font-medium text-[#525252]">
            Feedback: {telemetry.feedbackSummary.up} helpful · {telemetry.feedbackSummary.down}{' '}
            flagged
          </p>
        )}
      </section>

      {/* Recent Request IDs & Warnings */}
      {telemetry && telemetry.recentCalls.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#525252]">
            Recent Requests
          </h3>
          <div className="flex max-h-36 flex-col gap-1 overflow-y-auto">
            {telemetry.recentCalls.slice(0, 6).map((call) => (
              <div
                key={call.id}
                className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] px-2.5 py-1.5 font-mono text-[11px] text-[#111111]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{call.requestId.slice(0, 12)}</span>
                  <span>
                    {call.cached ? 'cache' : call.mocked ? 'sample' : `${call.latencyMs}ms`}
                  </span>
                </div>
                <div className="truncate text-[#525252]">
                  {call.operation}
                  {call.warnings ? ` · warn: ${call.warnings}` : ''}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <hr className="border-[#d4d4d4]" />

      {/* Privacy badge & Reset seed utility */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-[#737373] bg-[#ebebea] px-2.5 py-2 text-xs font-semibold text-[#111111]">
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Zero raw audio or photos stored</span>
        </div>

        <button
          type="button"
          onClick={onResetSeedData}
          className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-[#d4d4d4] bg-white px-3 text-xs font-semibold text-[#525252] hover:border-[#111111] hover:text-[#111111]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset Seed Data</span>
        </button>
      </div>
    </div>
  );
}
