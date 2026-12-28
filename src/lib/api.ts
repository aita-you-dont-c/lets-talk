'use client';

import { useSyncExternalStore } from 'react';
import type {
  BridgeTurnRequest,
  BridgeTurnResponse,
  LanguageCode,
  PracticeEvalRequest,
  PracticeEvalResponse,
  PrepPackRequest,
  PrepPackResponse,
  SarvamProduct,
  SignScanResponse,
  SimulateStrangerRequest,
  SimulateStrangerResponse,
  SoundRequest,
  SoundResponse,
  SttResponse,
  TelemetrySnapshot,
  TtsRequest,
  TtsResponse,
  UserLanguage,
} from '@/types';
import {
  loadClientTelemetryState,
  recordClientApiResponse,
  saveClientTelemetryState,
  type ApiResponseTelemetryPayload,
} from '@/lib/clientTelemetry';
import { getOrCreateSessionId } from '@/lib/session';
import { clipKey, playClip, saveClip, savedClip } from '@/lib/audio';
import {
  getCachedTtsClip,
  hasCachedTtsForText,
  hydrateAudioCacheIndex,
  putCachedTtsClip,
  ttsCacheKey,
} from '@/lib/audioCache';

/* Every call to our own server. Screens get data or a plain reason, never an exception. */

/**
 * limit: no more calls today or in this session.
 * busy: too many this minute, so wait and try again.
 * missing_key: server has SARVAM_MOCK_MODE=false and no SARVAM_API_KEY configured (HTTP 503).
 */
export type Reason = 'offline' | 'limit' | 'busy' | 'missing_key' | 'failed';
export type Result<T> = { ok: true; data: T } | { ok: false; reason: Reason; scope?: 'day' | 'session' };

interface CallOptions {
  signal?: AbortSignal;
  /** Wait out a busy minute instead of failing. Called once, when the wait starts. */
  onWait?: () => void;
}

const TIMEOUT_MS = 45_000;
const BUSY_RETRY_MS = 5_000;
const BUSY_TRIES = 13;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The desktop side rail listens for this. */
export const CALL_EVENT = 'sartha:call';

/* ---- reactive Sample Mode flag (true iff server answers with mocked: true) ---- */

let sampleModeFlag = false;
let sampleModeProbed = false;
const sampleModeListeners = new Set<() => void>();

export function setSampleMode(next: boolean): void {
  if (sampleModeFlag === next) return;
  sampleModeFlag = next;
  sampleModeListeners.forEach((fn) => fn());
}

export function isSampleMode(): boolean {
  return sampleModeFlag;
}

export function useSampleMode(): boolean {
  return useSyncExternalStore(
    (fn) => {
      sampleModeListeners.add(fn);
      return () => sampleModeListeners.delete(fn);
    },
    () => sampleModeFlag,
    () => false
  );
}

/** Checks server mode once on app boot so the top Sample-mode hairline appears immediately when SARVAM_MOCK_MODE=true. */
export async function probeServerMode(): Promise<void> {
  if (sampleModeProbed || typeof window === 'undefined') return;
  sampleModeProbed = true;
  void hydrateAudioCacheIndex();
  try {
    const res = await fetch('/api/sarvam/telemetry', { method: 'GET', credentials: 'same-origin' });
    if (!res.ok) return;
    const snap = (await res.json()) as Partial<TelemetrySnapshot>;
    if (typeof snap?.guardrails?.mockMode === 'boolean') {
      setSampleMode(snap.guardrails.mockMode);
    }
  } catch {
    // Offline on boot: keep default false until first response arrives
  }
}

function note(product: SarvamProduct, response: ApiResponseTelemetryPayload) {
  if (typeof response.mocked === 'boolean') {
    setSampleMode(response.mocked);
  } else if (typeof response.guardrailStatus?.mockMode === 'boolean') {
    setSampleMode(response.guardrailStatus.mockMode);
  }
  saveClientTelemetryState(recordClientApiResponse(loadClientTelemetryState(), product, response));
  window.dispatchEvent(new Event(CALL_EVENT));
}

async function call<T extends ApiResponseTelemetryPayload>(
  route: string,
  product: SarvamProduct,
  body: object | FormData,
  { signal, onWait }: CallOptions = {}
): Promise<Result<T>> {
  for (let attempt = 0; ; attempt += 1) {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`/api/sarvam/${route}`, {
        method: 'POST',
        credentials: 'same-origin',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        ...(body instanceof FormData
          ? { body }
          : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
      });
    } catch {
      return { ok: false, reason: timeout.aborted || signal?.aborted ? 'failed' : 'offline' };
    }
    if (response.ok) {
      try {
        const data = (await response.json()) as T;
        note(product, data);
        return { ok: true, data };
      } catch {
        return { ok: false, reason: 'failed' };
      }
    }
    const errPayload = await response
      .json()
      .then((e: { code?: string; guardrailStatus?: { mockMode?: boolean } }) => e)
      .catch(() => ({ code: undefined, guardrailStatus: undefined }));
    if (typeof errPayload.guardrailStatus?.mockMode === 'boolean') {
      setSampleMode(errPayload.guardrailStatus.mockMode);
    }
    const code = errPayload.code;
    if (code === 'MISSING_API_KEY' || response.status === 503) {
      return { ok: false, reason: code === 'MISSING_API_KEY' ? 'missing_key' : 'failed' };
    }
    if (code === 'DAILY_CAP') return { ok: false, reason: 'limit', scope: 'day' };
    if (code === 'SESSION_CAP') return { ok: false, reason: 'limit', scope: 'session' };
    if (code !== 'BURST_LIMIT') return { ok: false, reason: 'failed' };
    if (!onWait || attempt >= BUSY_TRIES || signal?.aborted) return { ok: false, reason: 'busy' };
    if (attempt === 0) onWait();
    await pause(BUSY_RETRY_MS);
    if (signal?.aborted) return { ok: false, reason: 'failed' };
  }
}

type NoSession<T> = Omit<T, 'sessionId'>;
const withSession = <T extends object>(body: T) => ({ ...body, sessionId: getOrCreateSessionId() });

export const api = {
  hear(
    audio: Blob,
    languageCode: LanguageCode | UserLanguage | 'unknown',
    userLanguage: UserLanguage,
    options?: CallOptions & { expected?: string }
  ) {
    const form = new FormData();
    form.append('audio', audio, 'speech.wav');
    form.append('languageCode', languageCode);
    form.append('userLanguage', userLanguage);
    form.append('sessionId', getOrCreateSessionId());
    if (options?.expected) form.append('expected', options.expected);
    return call<SttResponse>('stt', 'saaras_v4', form, options);
  },
  carry: (body: NoSession<BridgeTurnRequest>, options?: CallOptions) =>
    call<BridgeTurnResponse>('bridge', 'sarvam_105b', withSession(body), options),
  sound: (body: NoSession<SoundRequest>, options?: CallOptions) =>
    call<SoundResponse>('sound', 'mayura_translate', withSession(body), options),
  judge: (body: NoSession<PracticeEvalRequest>, options?: CallOptions) =>
    call<PracticeEvalResponse>('practice', 'sarvam_prism', withSession(body), options),
  pretend: (body: NoSession<SimulateStrangerRequest>, options?: CallOptions) =>
    call<SimulateStrangerResponse>('simulate', 'sarvam_105b', withSession(body), options),
  prepare: (body: NoSession<PrepPackRequest>, options?: CallOptions) =>
    call<PrepPackResponse>('prep', 'sarvam_105b', withSession(body), options),
  readSign(
    photo: Blob,
    place: { city: string; languageName: string; languageCode: LanguageCode },
    userLanguage: UserLanguage,
    options?: CallOptions
  ) {
    const form = new FormData();
    form.append('file', photo, 'sign.jpg');
    form.append('city', place.city);
    form.append('languageName', place.languageName);
    form.append('languageCode', place.languageCode);
    form.append('userLanguage', userLanguage);
    form.append('sessionId', getOrCreateSessionId());
    return call<SignScanResponse>('scan', 'document_ai', form, options);
  },
};

/**
 * Says something in the local language (or, for the meaning of what a local said, the reader's own),
 * reading/populating the 60-clip offline `sartha-tts-v1` cache.
 */
export async function speak(
  text: string,
  languageCode: UserLanguage,
  {
    pace = 1,
    mode = 'live',
    signal,
    onStart,
  }: {
    pace?: number;
    mode?: TtsRequest['mode'];
    signal?: AbortSignal;
    onStart?: () => void;
  } = {}
): Promise<Result<null>> {
  const effectiveMode = mode ?? 'live';
  const memKey = clipKey(text, languageCode, pace, effectiveMode);
  const diskKey = ttsCacheKey(text, languageCode, pace, effectiveMode);

  let audio = savedClip(memKey);
  if (!audio) {
    const fromDisk = await getCachedTtsClip(diskKey);
    if (fromDisk) {
      audio = fromDisk;
      saveClip(memKey, fromDisk);
    }
  }

  if (!audio && typeof navigator !== 'undefined' && !navigator.onLine) {
    const fallbackCandidates: Array<[number, 'live' | 'expressive']> = [
      [pace, effectiveMode === 'expressive' ? 'live' : 'expressive'],
      [1, 'expressive'],
      [1, 'live'],
    ];
    for (const [altPace, altMode] of fallbackCandidates) {
      const altMem = savedClip(clipKey(text, languageCode, altPace, altMode));
      if (altMem) {
        audio = altMem;
        break;
      }
      const altDisk = await getCachedTtsClip(ttsCacheKey(text, languageCode, altPace, altMode));
      if (altDisk) {
        audio = altDisk;
        break;
      }
    }
  }

  if (!audio) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { ok: false, reason: 'offline' };
    }
    const made = await call<TtsResponse>(
      'tts',
      'bulbul_tts',
      withSession({ text, languageCode, pace, mode: effectiveMode }),
      { signal }
    );
    if (!made.ok) return made;
    if (!made.data.audioBase64) return { ok: false, reason: 'failed' };
    audio = made.data;
    saveClip(memKey, audio);
    void putCachedTtsClip(diskKey, audio, { text, languageCode });
  } else {
    void putCachedTtsClip(diskKey, audio, { text, languageCode });
  }

  if (signal?.aborted) return { ok: false, reason: 'failed' };
  onStart?.();
  return (await playClip(audio, signal)) ? { ok: true, data: null } : { ok: false, reason: 'failed' };
}

/** Quietly warms offline `sartha-tts-v1` cache when a line is kept so Catch-it & Before-you-go work offline. */
export async function precacheLineAudio(text: string, languageCode: LanguageCode): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  await hydrateAudioCacheIndex();
  if (hasCachedTtsForText(trimmed, languageCode)) return;

  const mode = 'expressive' as const;
  const pace = 1.0;
  const diskKey = ttsCacheKey(trimmed, languageCode, pace, mode);
  const existing = await getCachedTtsClip(diskKey);
  if (existing) return;

  const made = await call<TtsResponse>('tts', 'bulbul_tts', withSession({ text: trimmed, languageCode, pace, mode }));
  if (made.ok && made.data.audioBase64) {
    saveClip(clipKey(trimmed, languageCode, pace, mode), made.data);
    await putCachedTtsClip(diskKey, made.data, { text: trimmed, languageCode });
  }
}
