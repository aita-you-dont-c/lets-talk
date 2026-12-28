import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCaches, ttsCache } from '@/lib/sarvam/cache';
import { setRuntimeMockModeOverride } from '@/lib/sarvam/env';
import {
  checkAndConsumeQuota,
  clampChatTokens,
  clampConversationHistory,
  clampTtsText,
  getGuardrailStatus,
  GuardrailError,
  MAX_CONVERSATION_TURNS,
  MAX_EXPRESSIVE_TTS_CHARS,
  MAX_LIVE_CHAT_TOKENS,
  MAX_LIVE_TTS_CHARS,
  MAX_PREP_CHAT_TOKENS,
  MAX_STT_AUDIO_BYTES,
  resetGuardrails,
  validateSttAudioSize,
} from '@/lib/sarvam/guardrails';

describe('Sarvam Guardrails', () => {
  const savedEnv = {
    SARVAM_DAILY_CALL_CAP: process.env.SARVAM_DAILY_CALL_CAP,
    SARVAM_BURST_RPM: process.env.SARVAM_BURST_RPM,
    SARVAM_SESSION_CALL_CAP: process.env.SARVAM_SESSION_CALL_CAP,
    SARVAM_MOCK_MODE: process.env.SARVAM_MOCK_MODE,
  };

  beforeEach(() => {
    resetGuardrails();
    resetCaches();
    delete process.env.SARVAM_DAILY_CALL_CAP;
    delete process.env.SARVAM_BURST_RPM;
    delete process.env.SARVAM_SESSION_CALL_CAP;
    delete process.env.SARVAM_MOCK_MODE;
    setRuntimeMockModeOverride(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    setRuntimeMockModeOverride(null);
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  });

  it('does not consume daily/burst/session quota or credits for mocked calls and cached hits', () => {
    setRuntimeMockModeOverride(true);
    for (let i = 0; i < 30; i += 1) {
      const status = checkAndConsumeQuota('session-mock-env');
      expect(status.dailyCallsUsed).toBe(0);
      expect(status.burstCallsLastMinute).toBe(0);
      expect(status.sessionCallsUsed).toBe(0);
      expect(status.estimatedCreditsUsed).toBe(0);
    }

    setRuntimeMockModeOverride(false);
    const mockedOptStatus = checkAndConsumeQuota('session-opts', { mocked: true });
    expect(mockedOptStatus.dailyCallsUsed).toBe(0);
    expect(mockedOptStatus.burstCallsLastMinute).toBe(0);
    expect(mockedOptStatus.sessionCallsUsed).toBe(0);
    expect(mockedOptStatus.estimatedCreditsUsed).toBe(0);

    ttsCache.set('sample-tts-key', {
      audioBase64: 'UklGRg==',
      mimeType: 'audio/wav',
      modelLabel: 'Bulbul v4 Flash',
      requestId: 'req_cached',
      warnings: null,
    });
    const cachedHit = ttsCache.get('sample-tts-key');
    expect(cachedHit).toBeDefined();

    const cachedOptStatus = checkAndConsumeQuota('session-opts', { cached: true });
    expect(cachedOptStatus.dailyCallsUsed).toBe(0);
    expect(cachedOptStatus.burstCallsLastMinute).toBe(0);
    expect(cachedOptStatus.sessionCallsUsed).toBe(0);
    expect(cachedOptStatus.estimatedCreditsUsed).toBe(0);
    expect(cachedOptStatus.cacheHits).toBe(1);
  });

  it('defaults to 250 daily / 30 burst RPM / 60 session caps and honest mockMode=false without SARVAM_API_KEY', () => {
    setRuntimeMockModeOverride(null);
    delete process.env.SARVAM_API_KEY;
    delete process.env.SARVAM_MOCK_MODE;

    const status = getGuardrailStatus('defaults-session');
    expect(status.dailyCallCap).toBe(250);
    expect(status.burstRpmCap).toBe(30);
    expect(status.sessionCallCap).toBe(60);
    expect(status.mockMode).toBe(false);

    process.env.SARVAM_MOCK_MODE = 'true';
    expect(getGuardrailStatus('defaults-session').mockMode).toBe(true);
  });

  it('enforces the 30 req/min burst rate limit with BURST_LIMIT (429)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:00:00.000Z'));

    for (let i = 0; i < 30; i += 1) {
      const status = checkAndConsumeQuota(`burst-session-${i}`);
      expect(status.burstCallsLastMinute).toBe(i + 1);
    }

    let caught: unknown;
    try {
      checkAndConsumeQuota('burst-session-overflow');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GuardrailError);
    expect((caught as GuardrailError).code).toBe('BURST_LIMIT');
    expect((caught as GuardrailError).status).toBe(429);

    // After 60s window expires, burst quota resets
    vi.advanceTimersByTime(60_001);
    const recovered = checkAndConsumeQuota('burst-session-after-window');
    expect(recovered.burstCallsLastMinute).toBe(1);
  });

  it('enforces the 60 calls/session cap with SESSION_CAP (429)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:05:00.000Z'));

    const sessionId = 'public-demo-session';
    for (let i = 0; i < 30; i += 1) {
      checkAndConsumeQuota(sessionId);
    }

    vi.advanceTimersByTime(61_000);
    for (let i = 0; i < 30; i += 1) {
      const status = checkAndConsumeQuota(sessionId);
      expect(status.sessionCallsUsed).toBe(30 + i + 1);
    }

    let caught: unknown;
    try {
      checkAndConsumeQuota(sessionId);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GuardrailError);
    expect((caught as GuardrailError).code).toBe('SESSION_CAP');
    expect((caught as GuardrailError).status).toBe(429);

    // Different session can still proceed once the 60s burst window resets
    vi.advanceTimersByTime(61_000);
    const otherStatus = checkAndConsumeQuota('fresh-session');
    expect(otherStatus.sessionCallsUsed).toBe(1);
  });

  it('triggers 75% soft_warning and 100% hard_stop / DAILY_CAP (429) on global daily cap', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:15:00.000Z'));

    process.env.SARVAM_DAILY_CALL_CAP = '20';
    process.env.SARVAM_BURST_RPM = '50';
    process.env.SARVAM_SESSION_CALL_CAP = '50';

    for (let i = 0; i < 14; i += 1) {
      const status = checkAndConsumeQuota('daily-session');
      expect(status.warningLevel).toBe('ok');
    }

    // 15 / 20 = 75% -> soft_warning
    const softStatus = checkAndConsumeQuota('daily-session');
    expect(softStatus.dailyCallsUsed).toBe(15);
    expect(softStatus.warningLevel).toBe('soft_warning');

    for (let i = 0; i < 4; i += 1) {
      const status = checkAndConsumeQuota('daily-session');
      expect(status.warningLevel).toBe('soft_warning');
    }

    // 20 / 20 = 100% -> hard_stop
    const hardStatus = checkAndConsumeQuota('daily-session');
    expect(hardStatus.dailyCallsUsed).toBe(20);
    expect(hardStatus.warningLevel).toBe('hard_stop');
    expect(getGuardrailStatus('daily-session').warningLevel).toBe('hard_stop');

    // 21st call throws DAILY_CAP (429)
    let caught: unknown;
    try {
      checkAndConsumeQuota('daily-session-2');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(GuardrailError);
    expect((caught as GuardrailError).code).toBe('DAILY_CAP');
    expect((caught as GuardrailError).status).toBe(429);
  });

  it('clamps chat tokens, conversation history, TTS text, and validates STT audio size', () => {
    // clampChatTokens
    expect(clampChatTokens(undefined, 'live')).toBe(MAX_LIVE_CHAT_TOKENS);
    expect(clampChatTokens(999, 'live')).toBe(MAX_LIVE_CHAT_TOKENS);
    expect(clampChatTokens(120, 'live')).toBe(120);
    expect(clampChatTokens(0, 'live')).toBe(1);
    expect(clampChatTokens(undefined, 'prep')).toBe(MAX_PREP_CHAT_TOKENS);
    expect(clampChatTokens(1200, 'prep')).toBe(MAX_PREP_CHAT_TOKENS);
    expect(clampChatTokens(450, 'prep')).toBe(450);

    // clampConversationHistory (keeps last 8 turns by default)
    expect(clampConversationHistory(undefined)).toEqual([]);
    const turns = Array.from({ length: 12 }, (_, idx) => ({
      speaker: idx % 2 === 0 ? 'user' : 'local',
      text: `Turn ${idx + 1}`,
    }));
    const clampedTurns = clampConversationHistory(turns);
    expect(clampedTurns).toHaveLength(MAX_CONVERSATION_TURNS);
    expect(clampedTurns[0].text).toBe('Turn 5');
    expect(clampedTurns[7].text).toBe('Turn 12');

    // clampTtsText
    const longSentence = 'Namaskara '.repeat(70).trim();
    const liveClamped = clampTtsText(longSentence, 'live');
    const expressiveClamped = clampTtsText(longSentence, 'expressive');
    expect(liveClamped.length).toBeLessThanOrEqual(MAX_LIVE_TTS_CHARS);
    expect(expressiveClamped.length).toBeLessThanOrEqual(MAX_EXPRESSIVE_TTS_CHARS);
    expect(expressiveClamped.length).toBeGreaterThan(liveClamped.length);

    // validateSttAudioSize
    expect(() => validateSttAudioSize(1024)).not.toThrow();
    expect(() => validateSttAudioSize(MAX_STT_AUDIO_BYTES)).not.toThrow();

    let emptyErr: unknown;
    try {
      validateSttAudioSize(0);
    } catch (err) {
      emptyErr = err;
    }
    expect(emptyErr).toBeInstanceOf(GuardrailError);
    expect((emptyErr as GuardrailError).code).toBe('PAYLOAD_TOO_LARGE');
    expect((emptyErr as GuardrailError).status).toBe(413);

    let oversizeErr: unknown;
    try {
      validateSttAudioSize(MAX_STT_AUDIO_BYTES + 1);
    } catch (err) {
      oversizeErr = err;
    }
    expect(oversizeErr).toBeInstanceOf(GuardrailError);
    expect((oversizeErr as GuardrailError).code).toBe('PAYLOAD_TOO_LARGE');
    expect((oversizeErr as GuardrailError).status).toBe(413);
  });
});
