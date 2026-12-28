import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE_NAME, signSessionId, verifySignedSessionCookie } from '@/app/api/sarvam/_shared';
import { POST as bridge } from '@/app/api/sarvam/bridge/route';
import { POST as practice } from '@/app/api/sarvam/practice/route';
import { POST as prep } from '@/app/api/sarvam/prep/route';
import { POST as scan } from '@/app/api/sarvam/scan/route';
import { POST as simulate } from '@/app/api/sarvam/simulate/route';
import { POST as sound } from '@/app/api/sarvam/sound/route';
import { POST as stt } from '@/app/api/sarvam/stt/route';
import { POST as telemetry } from '@/app/api/sarvam/telemetry/route';
import { POST as tts } from '@/app/api/sarvam/tts/route';
import { getGuardrailStatus, isMockMode, resetCaches, resetGuardrails, setRuntimeMockModeOverride } from '@/lib/sarvam';
import { resetMockSpeech } from '@/lib/sarvam/mock';

type Route = (req: NextRequest) => Promise<Response>;

async function send(route: Route, body: object | FormData, headers?: Record<string, string>) {
  const response = await route(
    new NextRequest('http://localhost/api', {
      method: 'POST',
      headers,
      body: body instanceof FormData ? body : JSON.stringify(body),
    })
  );
  return { status: response.status, data: await response.json(), headers: response.headers };
}

function form(fields: Record<string, string | Blob>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([key, value]) => data.append(key, value));
  return data;
}

const hindi = { languageCode: 'kn-IN', languageName: 'Kannada', city: 'Bengaluru', userLanguage: 'hi-IN', sessionId: 's' };

describe('Routes, for a Hindi reader', () => {
  beforeEach(() => {
    setRuntimeMockModeOverride(true);
    resetGuardrails();
    resetCaches();
    resetMockSpeech();
  });
  afterEach(() => {
    setRuntimeMockModeOverride(null);
    vi.unstubAllEnvs();
  });

  it('carries a line with deterministic soundBi, and gives 0-credit sound', async () => {
    const carried = await send(bridge, { ...hindi, speaker: 'user', text: 'एक चाय दीजिए', sound: 'later' });
    expect(carried).toMatchObject({
      status: 200,
      data: {
        meaning: 'एक चाय दीजिए',
        nativeScript: 'ಒಂದು ಟೀ ಕೊಡಿ',
        soundBi: { en: expect.any(String), hi: expect.any(String) },
      },
    });
    const said = await send(sound, { ...hindi, text: 'ಸ್ವಲ್ಪ ಹಾಕಿ' });
    expect(said).toMatchObject({
      status: 200,
      data: {
        sound: 'स्वल्पा हाकि',
        soundBi: { en: 'swalpa haaki', hi: 'स्वल्पा हाकि' },
        recordedCalls: [],
      },
    });
  });

  it('answers every other route in Hindi with v3 fields', async () => {
    const devanagari = expect.stringMatching(/[\u0900-\u097F]/);
    expect((await send(simulate, { ...hindi, userMessage: 'The tap in my kitchen is leaking' })).data).toMatchObject({
      meaning: devanagari,
      sound: devanagari,
      reply: expect.objectContaining({ meaning: devanagari, sound: devanagari }),
      mocked: true,
      suggestedReplies: expect.arrayContaining([expect.objectContaining({ meaning: devanagari })]),
    });

    const prepRes = (
      await send(prep, {
        city: 'Bhubaneswar',
        languageName: 'Odia',
        languageCode: 'od-IN',
        userLanguage: 'hi-IN',
        role: 'Barber',
        situation: 'Short on the sides, trim a little',
        category: 'polite',
      })
    ).data;
    expect(prepRes.phrases).toHaveLength(4);
    expect(prepRes.phrases.filter((p: { who?: string }) => p.who === 'you')).toHaveLength(3);
    expect(prepRes.phrases.filter((p: { who?: string }) => p.who === 'them')).toHaveLength(1);
    expect(prepRes.phrases[0]).toMatchObject({
      meaning: devanagari,
      sound: devanagari,
      culturalTip: '',
      soundBi: { en: expect.any(String), hi: devanagari },
      meaningBi: { en: expect.any(String), hi: devanagari },
      nativeScript: expect.stringMatching(/[\u0B00-\u0B7F]/),
    });

    const file = new File([new Uint8Array(64)], 'sign.jpg', { type: 'image/jpeg' });
    expect((await send(scan, form({ ...hindi, file }))).data).toMatchObject({ headline: devanagari });
    const audio = new File([new Uint8Array(64)], 'speech.wav', { type: 'audio/wav' });
    const heard = await send(stt, form({ ...hindi, languageCode: 'kn-IN', audio, expected: 'ಸ್ವಲ್ಪ ಹಾಕಿ' }));
    expect(heard.data).toMatchObject({ transcript: 'ಸ್ವಲ್ಪ ಹಾಕಿ', detectedLanguageCode: 'kn-IN' });
    const judged = await send(practice, { ...hindi, targetNative: 'ಸ್ವಲ್ಪ ಹಾಕಿ', spokenTranscript: heard.data.transcript });
    expect(judged.data).toMatchObject({
      cameThrough: true,
      verdict: 'mastered',
      heardSummary: 'ಸ್ವಲ್ಪ ಹಾಕಿ',
      parts: [{ hit: true }, { hit: true }],
    });
  });

  it('reads a meaning aloud in English or any of the ten reader languages, and nothing else', async () => {
    const readers = ['en-IN', 'hi-IN', 'kn-IN', 'ta-IN', 'te-IN', 'mr-IN', 'bn-IN', 'ml-IN', 'gu-IN', 'pa-IN', 'od-IN'];
    for (const languageCode of readers) {
      const said = await send(tts, { ...hindi, languageCode, text: 'It will be ready in ten minutes' });
      expect(said.status, languageCode).toBe(200);
      expect(said.data.audioBase64).toBeTruthy();
    }
    for (const languageCode of ['fr-FR', 'en-US', 'en']) {
      expect((await send(tts, { ...hindi, languageCode, text: 'Hello' })).status, languageCode).toBe(400);
    }
  });

  it('refuses what it cannot use', async () => {
    const line = { ...hindi, speaker: 'user', text: 'नमस्ते' };
    const bad: Array<[Route, object | FormData]> = [
      [bridge, { ...line, languageCode: 'fr-FR' }],
      [bridge, { ...line, userLanguage: 'fr-FR' }],
      [bridge, { ...line, userLanguage: 'ta' }],
      [bridge, { ...line, text: 'a'.repeat(501) }],
      [bridge, { ...line, text: 42 }],
      [bridge, []],
      [sound, { ...hindi, text: ' ' }],
      [tts, { ...hindi, text: 'a'.repeat(501) }],
      [simulate, { ...hindi, userMessageEnglish: '' }],
      [practice, { ...hindi, targetNative: 'ಸರಿ', spokenTranscript: '' }],
      [practice, { ...hindi, spokenTranscript: 'ಸರಿ' }],
      [prep, { ...hindi, languageCode: 'xx' }],
      [stt, form({ ...hindi })],
      [scan, form({ ...hindi, file: new File(['x'], 'a.txt', { type: 'text/plain' }) })],
    ];
    for (const [route, body] of bad) {
      const { status, data } = await send(route, body);
      expect(status).toBe(400);
      expect(data.error).toBeTruthy();
    }
  });

  it('returns honest 503 MISSING_API_KEY when live mode has no key, while /sound stays 0-credit', async () => {
    vi.stubEnv('SARVAM_API_KEY', '');
    vi.stubEnv('SARVAM_MOCK_MODE', 'false');
    setRuntimeMockModeOverride(null);

    const file = new File([new Uint8Array(64)], 'sign.jpg', { type: 'image/jpeg' });
    const audio = new File([new Uint8Array(64)], 'speech.wav', { type: 'audio/wav' });
    const liveRoutes: Array<[Route, object | FormData]> = [
      [bridge, { ...hindi, speaker: 'user', text: 'One tea' }],
      [stt, form({ ...hindi, languageCode: 'kn-IN', audio })],
      [tts, { ...hindi, text: 'ನಮಸ್ಕಾರ' }],
      [prep, { ...hindi, role: 'Barber', situation: 'Trim' }],
      [practice, { ...hindi, targetNative: 'ಸರಿ', spokenTranscript: 'ಸರಿ' }],
      [simulate, { ...hindi, userMessage: 'My kitchen tap is leaking' }],
      [scan, form({ ...hindi, file })],
    ];

    for (const [route, body] of liveRoutes) {
      const { status, data } = await send(route, body);
      expect(status).toBe(503);
      expect(data.code).toBe('MISSING_API_KEY');
      expect(data.error).toMatch(/SARVAM_API_KEY/);
    }
    expect(getGuardrailStatus('s').dailyCallsUsed).toBe(0);

    const soundRes = await send(sound, { ...hindi, text: 'ಸ್ವಲ್ಪ ಹಾಕಿ' });
    expect(soundRes.status).toBe(200);
    expect(soundRes.data).toMatchObject({ sound: 'स्वल्पा हाकि', mocked: false, recordedCalls: [] });
  });

  it('issues an HMAC-signed HttpOnly sartha_sid cookie and ignores spoofed body.sessionId', async () => {
    vi.stubEnv('SARVAM_API_KEY', 'test-key');
    vi.stubEnv('SARVAM_SESSION_CALL_CAP', '1');
    setRuntimeMockModeOverride(false);

    const first = await send(sound, { ...hindi, text: 'ಎಷ್ಟು?' });
    const setCookie = first.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie.toLowerCase()).toContain('samesite=lax');

    const signed = signSessionId('real-cookie-sid');
    expect(verifySignedSessionCookie(signed)).toBe('real-cookie-sid');
    expect(verifySignedSessionCookie(`${signed.slice(0, -1)}x`)).toBeNull();
    expect(verifySignedSessionCookie('forged.00000000000000000000000000000000')).toBeNull();

    const { checkAndConsumeQuota } = await import('@/lib/sarvam/guardrails');
    checkAndConsumeQuota('real-cookie-sid');

    // Client tries spoofing body.sessionId='fresh-fake', but verified cookie wins!
    const blocked = await send(
      bridge,
      { ...hindi, sessionId: 'fresh-fake', speaker: 'user', text: 'नमस्ते' },
      { cookie: `${SESSION_COOKIE_NAME}=${signed}` }
    );
    expect(blocked.status).toBe(429);
    expect(blocked.data.code).toBe('SESSION_CAP');
  });

  it('tells the app which limit was reached', async () => {
    vi.stubEnv('SARVAM_API_KEY', 'test-key');
    vi.stubEnv('SARVAM_SESSION_CALL_CAP', '1');
    setRuntimeMockModeOverride(false);
    const { checkAndConsumeQuota } = await import('@/lib/sarvam/guardrails');
    checkAndConsumeQuota('s');
    const { status, data } = await send(bridge, { ...hindi, speaker: 'user', text: 'नमस्ते' });
    expect(status).toBe(429);
    expect(data.code).toBe('SESSION_CAP');
  });

  it('lets no visitor switch a live server to sample mode, or back', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('SARVAM_MOCK_MODE', 'true');
    await send(telemetry, { mockMode: false });
    expect(isMockMode()).toBe(true);
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('SARVAM_API_KEY', 'test-key');
    vi.stubEnv('SARVAM_MOCK_MODE', 'false');
    await send(telemetry, { mockMode: false });
    expect(isMockMode()).toBe(false);
  });
});
