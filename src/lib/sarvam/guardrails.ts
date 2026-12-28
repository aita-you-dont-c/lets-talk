import type { GuardrailStatus } from '@/types';
import { getCacheStats } from './cache';
import { getSarvamConfig } from './env';

export type GuardrailErrorCode =
  | 'BURST_LIMIT'
  | 'DAILY_CAP'
  | 'SESSION_CAP'
  | 'PAYLOAD_TOO_LARGE';

export class GuardrailError extends Error {
  readonly code: GuardrailErrorCode;
  readonly status: 429 | 413;

  constructor(
    code: GuardrailErrorCode,
    message: string,
    status: 429 | 413 = code === 'PAYLOAD_TOO_LARGE' ? 413 : 429
  ) {
    super(message);
    this.name = 'GuardrailError';
    this.code = code;
    this.status = status;
  }
}

export const MAX_LIVE_CHAT_TOKENS = 250;
export const MAX_PREP_CHAT_TOKENS = 600;
export const MAX_CONVERSATION_TURNS = 8;
export const MAX_LIVE_TTS_CHARS = 350;
export const MAX_EXPRESSIVE_TTS_CHARS = 500;
export const MAX_STT_AUDIO_BYTES = 2 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

interface GuardrailState {
  dayKey: string;
  dailyCallsUsed: number;
  estimatedCreditsUsed: number;
  burstTimestamps: number[];
  sessionCalls: Map<string, number>;
}

const globalForGuardrails = globalThis as unknown as {
  __setuSarvamGuardrails?: GuardrailState;
};

function currentDayKey(): string {
  // Use IST (UTC+05:30) day boundary for India-first daily reset consistency
  const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return nowIst.toISOString().slice(0, 10);
}

function getState(): GuardrailState {
  const today = currentDayKey();
  if (!globalForGuardrails.__setuSarvamGuardrails) {
    globalForGuardrails.__setuSarvamGuardrails = {
      dayKey: today,
      dailyCallsUsed: 0,
      estimatedCreditsUsed: 0,
      burstTimestamps: [],
      sessionCalls: new Map<string, number>(),
    };
  }
  const state = globalForGuardrails.__setuSarvamGuardrails;
  if (state.dayKey !== today) {
    state.dayKey = today;
    state.dailyCallsUsed = 0;
    state.estimatedCreditsUsed = 0;
    state.sessionCalls.clear();
  }
  return state;
}

function pruneBurstWindow(state: GuardrailState, now: number): void {
  const cutoff = now - 60_000;
  while (state.burstTimestamps.length > 0 && state.burstTimestamps[0] <= cutoff) {
    state.burstTimestamps.shift();
  }
}

function normalizeSessionId(sessionId?: string): string {
  const clean = (sessionId ?? '').trim();
  return clean || 'anonymous-local';
}

export function clampChatTokens(
  requested: number | undefined,
  mode: 'live' | 'prep'
): number {
  const maxAllowed = mode === 'live' ? MAX_LIVE_CHAT_TOKENS : MAX_PREP_CHAT_TOKENS;
  if (requested === undefined || !Number.isFinite(requested)) {
    return maxAllowed;
  }
  return Math.max(1, Math.min(Math.floor(requested), maxAllowed));
}

export function clampConversationHistory<T>(
  turns: T[] | undefined,
  maxTurns: number = MAX_CONVERSATION_TURNS
): T[] {
  if (!Array.isArray(turns) || turns.length === 0) return [];
  const limit = Math.max(1, Math.floor(maxTurns));
  return turns.slice(-limit);
}

export function clampTtsText(
  text: string,
  mode: 'live' | 'expressive' = 'live'
): string {
  const maxChars = mode === 'expressive' ? MAX_EXPRESSIVE_TTS_CHARS : MAX_LIVE_TTS_CHARS;
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return normalized;

  const sliced = normalized.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > Math.floor(maxChars * 0.7)) {
    return sliced.slice(0, lastSpace).trim();
  }
  return sliced.trim();
}

export function validateSttAudioSize(bytes: number): void {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    throw new GuardrailError(
      'PAYLOAD_TOO_LARGE',
      'Recorded audio clip is empty. Please hold the mic a moment longer.',
      413
    );
  }
  if (bytes > MAX_STT_AUDIO_BYTES) {
    throw new GuardrailError(
      'PAYLOAD_TOO_LARGE',
      `Audio clip (${Math.ceil(bytes / 1024)} KB) exceeds the 2 MB safety limit (max ~20s).`,
      413
    );
  }
}

export function validateDocumentSize(bytes: number): void {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    throw new GuardrailError(
      'PAYLOAD_TOO_LARGE',
      'Uploaded image or document is empty. Please capture or choose a valid photo or PDF.',
      413
    );
  }
  if (bytes > MAX_DOCUMENT_BYTES) {
    throw new GuardrailError(
      'PAYLOAD_TOO_LARGE',
      `Document (${(bytes / (1024 * 1024)).toFixed(1)} MB) exceeds the 4 MB street-scan safety limit.`,
      413
    );
  }
}

export function getGuardrailStatus(sessionId?: string): GuardrailStatus {
  const config = getSarvamConfig();
  const state = getState();
  const now = Date.now();
  pruneBurstWindow(state, now);

  const sid = normalizeSessionId(sessionId);
  const sessionCallsUsed = state.sessionCalls.get(sid) ?? 0;
  const burstCallsLastMinute = state.burstTimestamps.length;
  const cacheStats = getCacheStats();

  let warningLevel: GuardrailStatus['warningLevel'] = 'ok';
  if (
    state.dailyCallsUsed >= config.dailyCallCap ||
    sessionCallsUsed >= config.sessionCallCap ||
    burstCallsLastMinute >= config.burstRpm
  ) {
    warningLevel = 'hard_stop';
  } else if (state.dailyCallsUsed >= Math.ceil(config.dailyCallCap * 0.75)) {
    warningLevel = 'soft_warning';
  }

  return {
    mockMode: config.mockMode,
    dailyCallsUsed: state.dailyCallsUsed,
    dailyCallCap: config.dailyCallCap,
    burstCallsLastMinute,
    burstRpmCap: config.burstRpm,
    sessionCallsUsed,
    sessionCallCap: config.sessionCallCap,
    warningLevel,
    estimatedCreditsUsed: state.estimatedCreditsUsed,
    cacheHits: cacheStats.hits,
    cacheMisses: cacheStats.misses,
    cacheHitRatePct: cacheStats.hitRatePct,
  };
}

export function checkAndConsumeQuota(
  sessionId: string,
  opts?: { mocked?: boolean; cached?: boolean }
): GuardrailStatus {
  const config = getSarvamConfig();
  const sid = normalizeSessionId(sessionId);

  if (opts?.mocked || opts?.cached || config.mockMode) {
    return getGuardrailStatus(sid);
  }

  const state = getState();
  const now = Date.now();
  pruneBurstWindow(state, now);

  if (state.dailyCallsUsed >= config.dailyCallCap) {
    throw new GuardrailError(
      'DAILY_CAP',
      `Daily live Sarvam API cap reached (${state.dailyCallsUsed}/${config.dailyCallCap}). Set SARVAM_MOCK_MODE=true for sample mode.`,
      429
    );
  }

  const currentSessionCalls = state.sessionCalls.get(sid) ?? 0;
  if (currentSessionCalls >= config.sessionCallCap) {
    throw new GuardrailError(
      'SESSION_CAP',
      `Per-session live API limit reached (${currentSessionCalls}/${config.sessionCallCap}). Please try again later or set SARVAM_MOCK_MODE=true for sample mode.`,
      429
    );
  }

  if (state.burstTimestamps.length >= config.burstRpm) {
    throw new GuardrailError(
      'BURST_LIMIT',
      `Rate limit reached (${config.burstRpm} live calls/minute). Please wait a few seconds and try again.`,
      429
    );
  }

  state.burstTimestamps.push(now);
  state.dailyCallsUsed += 1;
  state.estimatedCreditsUsed += 1;
  state.sessionCalls.set(sid, currentSessionCalls + 1);

  return getGuardrailStatus(sid);
}

export function resetGuardrails(): void {
  globalForGuardrails.__setuSarvamGuardrails = {
    dayKey: currentDayKey(),
    dailyCallsUsed: 0,
    estimatedCreditsUsed: 0,
    burstTimestamps: [],
    sessionCalls: new Map<string, number>(),
  };
}
