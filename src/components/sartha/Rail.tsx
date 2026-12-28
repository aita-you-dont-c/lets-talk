'use client';

import { useEffect, useState } from 'react';
import type { SarvamProduct, TelemetrySnapshot } from '@/types';
import { CALL_EVENT } from '@/lib/api';
import { loadClientTelemetryState, mergeTelemetrySnapshot } from '@/lib/clientTelemetry';
import { getOrCreateSessionId } from '@/lib/session';
import { lineStateLabel, type StringKey } from '@/lib/i18n/strings';
import { useApp } from './app-context';

const WIDE = '(min-width: 1100px)';

/** What each Sarvam product does here, in the reader's language. Prism's is the line state it decides. */
const PRODUCTS: Array<[SarvamProduct, StringKey | 'came_through']> = [
  ['saaras_v4', 'railSpeech'],
  ['sarvam_105b', 'railChat'],
  ['bulbul_tts', 'railVoice'],
  ['mayura_translate', 'railTranslations'],
  ['sarvam_prism', 'came_through'],
  ['document_ai', 'railSigns'],
];

/** For whoever runs the app: today's usage. Only beside the phone on a wide screen, never inside it. */
export function Rail() {
  const { t, user, uiLang } = useApp();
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
    <aside className="rail" aria-label={t('railUsage')} lang={uiLang}>
      <h2 className="h">
        {t('railUsage')}
        {guardrails.mockMode ? t('railSample') : ''}
      </h2>
      <dl className="facts">
        <div>
          <dt>{t('railToday')}</dt>
          <dd>{t('railOf', guardrails.dailyCallsUsed, guardrails.dailyCallCap)}</dd>
        </div>
        <div>
          <dt>{t('railSession')}</dt>
          <dd>{t('railOf', guardrails.sessionCallsUsed, guardrails.sessionCallCap)}</dd>
        </div>
        <div>
          <dt>{t('railSpeed')}</dt>
          <dd>
            {p50LatencyMs} / {p95LatencyMs} ms
          </dd>
        </div>
        <div>
          <dt>{t('railCache')}</dt>
          <dd>{guardrails.cacheHitRatePct}%</dd>
        </div>
      </dl>
      <h2 className="h">{t('railByProduct')}</h2>
      <dl className="facts">
        {PRODUCTS.map(([id, label]) => (
          <div key={id}>
            <dt>{label === 'came_through' ? lineStateLabel('came_through', user) : t(label)}</dt>
            <dd>{productCounts[id]}</dd>
          </div>
        ))}
      </dl>
      <h2 className="h">{t('railLatest')}</h2>
      <ol className="facts">
        {recentCalls.slice(0, 6).map((c) => (
          <li key={c.id}>
            <span lang="en">{c.operation}</span>
            <span>
              {c.cached ? t('railCached') : `${c.latencyMs} ms`}
              {c.warnings ? t('railWarning') : ''}
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
