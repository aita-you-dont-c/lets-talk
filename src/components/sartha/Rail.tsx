'use client';

import { useEffect, useState } from 'react';
import type { SarvamProduct, TelemetrySnapshot } from '@/types';
import { CALL_EVENT } from '@/lib/api';
import { loadClientTelemetryState, mergeTelemetrySnapshot } from '@/lib/clientTelemetry';
import { getOrCreateSessionId } from '@/lib/session';

const WIDE = '(min-width: 1100px)';

const PRODUCTS: Array<[SarvamProduct, string]> = [
  ['saaras_v4', 'Speech to text'],
  ['sarvam_105b', 'Translation and chat'],
  ['bulbul_tts', 'Voice'],
  ['mayura_translate', 'Translations'],
  ['sarvam_prism', 'Came through'],
  ['document_ai', 'Signs'],
];

/** For whoever runs the app: today's usage. Only beside the phone on a wide screen, never inside it. */
export function Rail() {
  const [wide, setWide] = useState(false);
  const [snapshot, setSnapshot] = useState<TelemetrySnapshot | null>(null);

  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const check = () => setWide(query.matches);
    check();
    query.addEventListener('change', check);
    return () => query.removeEventListener('change', check);
  }, []);

  useEffect(() => {
    if (!wide) return;
    let server: TelemetrySnapshot | null = null;
    const merge = () => setSnapshot(mergeTelemetrySnapshot(server, loadClientTelemetryState()));
    const ask = async () => {
      try {
        const response = await fetch(`/api/sarvam/telemetry?sessionId=${encodeURIComponent(getOrCreateSessionId())}`);
        if (response.ok) server = (await response.json()) as TelemetrySnapshot;
      } catch {
        // No signal: what this browser has seen is still worth showing.
      }
      merge();
    };
    void ask();
    window.addEventListener(CALL_EVENT, ask);
    return () => window.removeEventListener(CALL_EVENT, ask);
  }, [wide]);

  if (!wide || !snapshot) return null;
  const { guardrails, productCounts, p50LatencyMs, p95LatencyMs, recentCalls } = snapshot;
  return (
    <aside className="rail" aria-label="Usage" lang="en">
      <h2 className="h">Usage{guardrails.mockMode ? ' (sample answers, no credits)' : ''}</h2>
      <dl className="facts">
        <div>
          <dt>Today</dt>
          <dd>
            {guardrails.dailyCallsUsed} of {guardrails.dailyCallCap}
          </dd>
        </div>
        <div>
          <dt>This session</dt>
          <dd>
            {guardrails.sessionCallsUsed} of {guardrails.sessionCallCap}
          </dd>
        </div>
        <div>
          <dt>Half take under / nearly all</dt>
          <dd>
            {p50LatencyMs} / {p95LatencyMs} ms
          </dd>
        </div>
        <div>
          <dt>Answered from cache</dt>
          <dd>{guardrails.cacheHitRatePct}%</dd>
        </div>
      </dl>
      <h2 className="h">Calls by product</h2>
      <dl className="facts">
        {PRODUCTS.map(([id, label]) => (
          <div key={id}>
            <dt>{label}</dt>
            <dd>{productCounts[id]}</dd>
          </div>
        ))}
      </dl>
      <h2 className="h">Latest calls</h2>
      <ol className="facts">
        {recentCalls.slice(0, 6).map((c) => (
          <li key={c.id}>
            <span>{c.operation}</span>
            <span>
              {c.cached ? 'cache' : `${c.latencyMs} ms`}
              {c.warnings ? ' · warning' : ''}
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
