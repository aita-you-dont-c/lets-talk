import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockCompletionsV2 = vi.fn();
const mockTransliterate = vi.fn();
const mockTranslate = vi.fn();
const mockDecisionsCreate = vi.fn();
const mockTtsConvert = vi.fn();
const mockSttTranscribe = vi.fn();

vi.mock('sarvamai', async () => {
  const actual = await vi.importActual<typeof import('sarvamai')>('sarvamai');
  return {
    ...actual,
    SarvamAIClient: vi.fn().mockImplementation(() => ({
      chat: {
        completionsV2: mockCompletionsV2,
      },
      text: {
        transliterate: mockTransliterate,
        translate: mockTranslate,
      },
      decisions: {
        create: mockDecisionsCreate,
      },
      textToSpeech: {
        convert: mockTtsConvert,
      },
      speechToText: {
        transcribe: mockSttTranscribe,
      },
    })),
  };
});

import { SarvamAIClient, SarvamAIError } from 'sarvamai';
import {
  clearClientTelemetryState,
  createEmptyClientTelemetryState,
  loadClientTelemetryState,
  mergeTelemetrySnapshot,
  persistAndRecordClientCall,
  recordClientApiResponse,
  recordClientObservedCall,
} from '@/lib/clientTelemetry';
import { resetCaches } from '@/lib/sarvam/cache';
import {
  evaluatePractice,
  generatePrepPack,
  runBridgeTurn,
  runSimulatedStranger,
  runSoundLine,
  SarvamGatewayError,
  synthesizeSpeech,
  transcribeSpeech,
} from '@/lib/sarvam/client';
import { setRuntimeMockModeOverride } from '@/lib/sarvam/env';
import { checkAndConsumeQuota, resetGuardrails } from '@/lib/sarvam/guardrails';
import { mockBridgeTurn, mockSimulateStranger } from '@/lib/sarvam/mock';
import {
  buildSimulateStrangerPrompts,
  containsIndicScript,
  isEchoingUserMessage,
} from '@/lib/sarvam/prompts';
import { resetTelemetry } from '@/lib/sarvam/telemetry';
import type { LanguageCode, TelemetrySnapshot } from '@/types';

function makeRawResponse<T>(data: T, requestId = 'req_test_1') {
  return {
    withRawResponse: async () => ({
      data,
      rawResponse: {
        headers: new Headers({ 'x-request-id': requestId }),
      },
    }),
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe('Playtest Backlog Backend Fixes (UX-04, UX-05, UX-06, Practice Coach, UX-10)', () => {
  const savedEnv = {
    SARVAM_API_KEY: process.env.SARVAM_API_KEY,
    SARVAM_MOCK_MODE: process.env.SARVAM_MOCK_MODE,
    SARVAM_EXPRESSIVE_TTS_MODEL: process.env.SARVAM_EXPRESSIVE_TTS_MODEL,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    resetCaches();
    resetGuardrails();
    resetTelemetry();
    setRuntimeMockModeOverride(null);
    delete process.env.SARVAM_API_KEY;
    delete process.env.SARVAM_MOCK_MODE;
    delete process.env.SARVAM_EXPRESSIVE_TTS_MODEL;
  });

  afterEach(() => {
    setRuntimeMockModeOverride(null);
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  });

  describe('Prep packs', () => {
    const ask = {
      city: 'Bengaluru',
      languageName: 'Kannada',
      languageCode: 'kn-IN' as const,
      topic: 'asking for directions',
      category: 'polite' as const,
      sessionId: 'sess-prep',
    };
    const answer = (content: string) =>
      mockCompletionsV2.mockReturnValue(makeRawResponse({ choices: [{ message: { content } }] }));

    it('asks for four bidirectional lines (3 you + 1 them) through a strict schema and works out soundBi itself', async () => {
      process.env.SARVAM_API_KEY = 'test-key';
      answer(
        JSON.stringify({
          phrases: [
            { who: 'you', nativeScript: 'ಸ್ವಲ್ಪ ಹಾಕಿ', meaningEn: 'Add a little', meaningHi: 'थोड़ा डालिए' },
            { who: 'you', nativeScript: 'ಎಷ್ಟು?', meaningEn: 'How much?', meaningHi: 'कितना हुआ?' },
            { who: 'you', nativeScript: 'ಧನ್ಯವಾದ', meaningEn: 'Thank you', meaningHi: 'धन्यवाद' },
            { who: 'them', nativeScript: 'ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?', meaningEn: 'Shall I add sugar?', meaningHi: 'चीनी डालूँ?' },
          ],
        })
      );

      const pack = await generatePrepPack({
        ...ask,
        role: 'Tea seller',
        situation: 'Less sugar',
        userLanguage: 'hi-IN',
      });
      expect(pack.phrases).toHaveLength(4);
      expect(pack.phrases.filter((p) => p.who === 'you')).toHaveLength(3);
      expect(pack.phrases.filter((p) => p.who === 'them')).toHaveLength(1);
      expect(pack.phrases[0]).toMatchObject({
        who: 'you',
        meaning: 'थोड़ा डालिए',
        sound: 'स्वल्पा हाकि',
        soundBi: { en: 'swalpa haaki', hi: 'स्वल्पा हाकि' },
        meaningBi: { en: 'Add a little', hi: 'थोड़ा डालिए' },
        situation: 'Less sugar',
        culturalTip: '',
      });
      expect(mockTransliterate).not.toHaveBeenCalled();

      const { response_format: format, max_tokens } = mockCompletionsV2.mock.calls[0][0];
      expect(max_tokens).toBe(600);
      expect(format.json_schema.strict).toBe(true);
      const list = format.json_schema.schema.properties.phrases;
      expect([list.minItems, list.maxItems]).toEqual([4, 4]);
      expect(list.items.required).toEqual(['who', 'nativeScript', 'meaningEn', 'meaningHi']);

      // Another reader must not be given the Hindi pack.
      await generatePrepPack({ ...ask, role: 'Tea seller', situation: 'Less sugar', userLanguage: 'hi-IN' });
      expect(mockCompletionsV2).toHaveBeenCalledTimes(1);
      answer(
        JSON.stringify({
          phrases: [
            { who: 'you', nativeScript: 'ಸ್ವಲ್ಪ ಹಾಕಿ', meaningEn: 'Add a little', meaningHi: 'थोड़ा डालिए' },
            { who: 'you', nativeScript: 'ಎಷ್ಟು?', meaningEn: 'How much?', meaningHi: 'कितना हुआ?' },
            { who: 'you', nativeScript: 'ಧನ್ಯವಾದ', meaningEn: 'Thank you', meaningHi: 'धन्यवाद' },
            { who: 'them', nativeScript: 'ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?', meaningEn: 'Shall I add sugar?', meaningHi: 'चीनी डालूँ?' },
          ],
        })
      );
      expect((await generatePrepPack({ ...ask, role: 'Tea seller', situation: 'Less sugar' })).phrases[0].meaning).toBe('Add a little');
    });

    it('still parses legacy { nativeScript, meaning } stubs and keeps finished cut-off lines', async () => {
      process.env.SARVAM_API_KEY = 'test-key';
      answer('{"phrases":[{"nativeScript":"ನಮಸ್ಕಾರ","meaning":"Hello"},{"nativeScript":"ಎಷ್ಟು?","mean');
      expect((await generatePrepPack(ask)).phrases.map((p) => p.meaning)).toEqual(['Hello']);

      answer('sorry');
      await expect(generatePrepPack(ask)).rejects.toMatchObject({
        status: 502,
        code: 'UPSTREAM_INVALID',
      });
    });
  });

  describe('UX-04: 3-line turn fidelity & authoritative transliteration', () => {
    it('returns distinct nativeScript, romanized, and non-Indic englishMeaning for user and local mockBridgeTurn calls', () => {
      const cases: Array<{ lang: LanguageCode; city: string; name: string; text: string }> = [
        { lang: 'kn-IN', city: 'Bengaluru', name: 'Kannada', text: 'Go to Indiranagar station please' },
        { lang: 'ta-IN', city: 'Chennai', name: 'Tamil', text: 'How much to Mylapore?' },
        { lang: 'ta-IN', city: 'Chennai', name: 'Tamil', text: 'வணக்கம்' },
        { lang: 'kn-IN', city: 'Bengaluru', name: 'Kannada', text: 'Namaskara' },
      ];

      for (const speaker of ['user', 'local'] as const) {
        for (const c of cases) {
          const res = mockBridgeTurn({
            diaryId: 'd1',
            city: c.city,
            languageName: c.name,
            languageCode: c.lang,
            speaker,
            text: c.text,
          });

          expect(res.nativeScript.trim().length).toBeGreaterThan(0);
          expect(res.romanized.trim().length).toBeGreaterThan(0);
          expect(res.englishMeaning.trim().length).toBeGreaterThan(0);
          expect(containsIndicScript(res.englishMeaning)).toBe(false);
          expect(res.englishMeaning.toLowerCase()).not.toBe(res.nativeScript.toLowerCase());
          expect(res.englishMeaning.toLowerCase()).not.toBe(res.romanized.toLowerCase());
          expect(res.nativeScript.toLowerCase()).not.toBe(res.romanized.toLowerCase());
          expect(res.extractedVocab.length).toBeGreaterThanOrEqual(1);
          expect(containsIndicScript(res.extractedVocab[0].english)).toBe(false);

          if (speaker === 'local') {
            expect(containsIndicScript(res.translatedText)).toBe(false);
            expect(res.translatedText).toBe(res.englishMeaning);
          } else {
            // Backward compatibility: user translatedText holds the target-language phrase
            expect(res.translatedText).toBe(res.nativeScript);
          }
        }
      }
    });

    const chat = (content: object | string) =>
      mockCompletionsV2.mockReturnValue(
        makeRawResponse(
          { id: 'req_turn', choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }] },
          'req_turn'
        )
      );
    const turn = {
      diaryId: 'd1',
      city: 'Bengaluru',
      languageName: 'Kannada',
      languageCode: 'kn-IN' as const,
      speaker: 'user' as const,
      text: 'One tea, please',
      sessionId: 'sess-turn',
    };
    const goLive = () => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      setRuntimeMockModeOverride(false);
    };

    it('answers with one call when the sound can come later, and never asks for a politeness score', async () => {
      goLive();
      chat({ translation: 'ಒಂದು ಟೀ ಕೊಡಿ' });
      const res = await runBridgeTurn({ ...turn, sound: 'later' });

      expect(res).toMatchObject({
        nativeScript: 'ಒಂದು ಟೀ ಕೊಡಿ',
        meaning: 'One tea, please',
        romanized: 'ondu tea kodi',
        isTip: false,
        unsureNumbers: [],
        extractedCityNotes: [],
      });
      expect(res.recordedCalls).toHaveLength(1);
      expect(mockTransliterate).not.toHaveBeenCalled();
      expect(mockDecisionsCreate).not.toHaveBeenCalled();
      const { response_format: format } = mockCompletionsV2.mock.calls[0][0];
      expect(format.json_schema.schema.required).toEqual(['translation']);
    });

    it('computes deterministic sound and soundBi inline without calling Mayura transliterate', async () => {
      goLive();
      chat({ translation: 'ಸ್ವಲ್ಪ ಹಾಕಿ' });
      const res = await runBridgeTurn({ ...turn, text: 'Add a little' });
      expect(res.romanized).toBe('swalpa haaki');
      expect(res.sound).toBe('swalpa haaki');
      expect(res.soundBi).toEqual({ en: 'swalpa haaki', hi: 'स्वल्पा हाकि' });
      expect(mockTransliterate).not.toHaveBeenCalled();
      expect(vi.mocked(SarvamAIClient)).toHaveBeenCalledWith(
        expect.objectContaining({ maxRetries: 0, timeoutInSeconds: 10 })
      );
    });

    it('runs /sound deterministically at 0 credits even without quota or API calls', async () => {
      goLive();
      const line = { text: 'ಸ್ವಲ್ಪ ಹಾಕಿ', languageCode: 'kn-IN' as const, sessionId: 'spent' };
      for (let i = 0; i < 30; i += 1) checkAndConsumeQuota('spent');

      const enRes = await runSoundLine(line);
      expect(enRes).toMatchObject({
        sound: 'swalpa haaki',
        soundBi: { en: 'swalpa haaki', hi: 'स्वल्पा हाकि' },
        recordedCalls: [],
        mocked: false,
      });
      const hiRes = await runSoundLine({ ...line, userLanguage: 'hi-IN' });
      expect(hiRes).toMatchObject({ sound: 'स्वल्पा हाकि', recordedCalls: [] });
      expect(mockTransliterate).not.toHaveBeenCalled();
    });

    it('configures STT with maxRetries: 0, timeoutInSeconds: 10 and records zero-PII audio diagnostics', async () => {
      goLive();
      mockSttTranscribe.mockReturnValue(
        makeRawResponse({ request_id: 'req_stt_fast', transcript: 'ಎಷ್ಟು?', language_code: 'kn-IN' }, 'req_stt_fast')
      );
      const res = await transcribeSpeech({
        audioBuffer: Buffer.alloc(128),
        mimeType: 'audio/webm;codecs=opus',
        languageCode: 'kn-IN',
        sessionId: 'sess-stt',
      });
      expect(vi.mocked(SarvamAIClient)).toHaveBeenCalledWith(
        expect.objectContaining({ maxRetries: 0, timeoutInSeconds: 10 })
      );
      expect(res.detectedLanguageCode).toBe('kn-IN');
      expect(res.recordedCalls?.[0]).toMatchObject({
        product: 'saaras_v4',
        audioBytes: 128,
        audioMime: 'audio/webm',
      });
      expect(typeof res.recordedCalls?.[0]?.sarvamElapsedMs).toBe('number');
    });

    it('translates what a local says for a Hindi reader, and flags a number that changed', async () => {
      goLive();
      chat({ meaning: '₹220 होंगे', isTip: false });
      const res = await runBridgeTurn({
        ...turn, speaker: 'local', text: '120 ರೂಪಾಯಿ ಆಗುತ್ತೆ', userLanguage: 'hi-IN', sound: 'later',
      });
      expect(res).toMatchObject({ nativeScript: '120 ರೂಪಾಯಿ ಆಗುತ್ತೆ', meaning: '₹220 होंगे', unsureNumbers: ['120', '220'] });
      expect(mockCompletionsV2.mock.calls[0][0].response_format.json_schema.schema.required).toEqual(['meaning', 'isTip']);
      expect(mockCompletionsV2.mock.calls[0][0].messages[0].content).toMatch(/Hindi in Devanagari/);
    });

    it('uses the other languages of Mayura when the answer cannot be used, then fails rather than inventing a meaning', async () => {
      goLive();
      chat('nothing useful');
      mockTranslate.mockReturnValueOnce(makeRawResponse({ translated_text: 'चीनी डालूँ?' }));
      const local = { ...turn, speaker: 'local' as const, text: 'ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?', userLanguage: 'hi-IN' as const, sound: 'later' as const };
      expect((await runBridgeTurn(local)).meaning).toBe('चीनी डालूँ?');
      expect(mockTranslate.mock.calls[0][0]).toMatchObject({ source_language_code: 'kn-IN', target_language_code: 'hi-IN' });

      resetCaches();
      mockTranslate.mockReturnValueOnce(makeRawResponse({ translated_text: '' }));
      await expect(runBridgeTurn(local)).rejects.toBeInstanceOf(SarvamGatewayError);

      mockTranslate.mockReturnValueOnce(makeRawResponse({ translated_text: 'ಒಂದು ಟೀ ಕೊಡಿ' }));
      const said = await runBridgeTurn({ ...turn, text: 'एक चाय दीजिए', userLanguage: 'hi-IN', sound: 'later' });
      expect(said).toMatchObject({ meaning: 'एक चाय दीजिए', nativeScript: 'ಒಂದು ಟೀ ಕೊಡಿ' });
      expect(mockTranslate.mock.calls.at(-1)?.[0]).toMatchObject({ source_language_code: 'hi-IN', target_language_code: 'kn-IN' });
    });

    it('needs no call at all when a Hindi reader is in a Hindi-speaking city', async () => {
      goLive();
      const res = await runBridgeTurn({
        ...turn, languageCode: 'hi-IN', languageName: 'Hindi', userLanguage: 'hi-IN', speaker: 'local', text: 'चीनी डालूँ?',
      });
      expect(res).toMatchObject({ nativeScript: 'चीनी डालूँ?', meaning: 'चीनी डालूँ?', romanized: 'चीनी डालूँ?' });
      expect(mockCompletionsV2).not.toHaveBeenCalled();
    });
  });

  describe('UX-05: Simulated Local Stranger speaker-role lock & anti-echo safeguard', () => {
    it('locks speaker role in prompt and never echoes passenger fare question in mockSimulateStranger', () => {
      const prompt = buildSimulateStrangerPrompts({
        city: 'Chennai',
        languageName: 'Tamil',
        languageCode: 'ta-IN',
        scenario: 'Auto to Kapaleeshwarar Temple',
        localRole: 'Auto driver',
        userMessageEnglish: 'How much will it be to Mylapore, brother?',
      });
      expect(prompt.system).toMatch(/IN CHARACTER as the Auto driver/);
      expect(prompt.system).toMatch(/NEVER repeat, translate or echo/);

      const allLangs: LanguageCode[] = [
        'kn-IN',
        'ta-IN',
        'mr-IN',
        'te-IN',
        'hi-IN',
        'bn-IN',
        'ml-IN',
        'gu-IN',
        'pa-IN',
        'od-IN',
      ];
      for (const lang of allLangs) {
        const fareReply = mockSimulateStranger({
          city: 'Chennai',
          languageName: 'Tamil',
          languageCode: lang,
          scenario: 'Auto ride',
          localRole: 'Auto driver',
          userMessageEnglish: 'How much will it be to Mylapore, brother?',
        });
        expect(fareReply.englishMeaning.toLowerCase()).not.toContain('how much');
        expect(fareReply.englishMeaning.toLowerCase()).toMatch(/₹120|rupee|meter/);
        expect(isEchoingUserMessage(['How much will it be to Mylapore, brother?'], fareReply.englishMeaning)).toBe(
          false
        );
        expect(fareReply.extractedVocab.length).toBeGreaterThanOrEqual(1);
        expect(fareReply.cached).toBe(false);
        expect(fareReply.warnings).toBeNull();
      }
    });

    it('detects fare echoes and >75% token overlap while permitting legitimate replies', () => {
      expect(
        isEchoingUserMessage(
          ['How much will it be to Mylapore, brother?'],
          'How much will it be to Mylapore, brother?'
        )
      ).toBe(true);
      expect(
        isEchoingUserMessage(
          ['Hello, how much to Mylapore please?'],
          'How much will it be to Mylapore, brother?'
        )
      ).toBe(true);
      expect(
        isEchoingUserMessage(
          ['How much will it be to Indiranagar?'],
          'How much will it be to Indiranagar sir?'
        )
      ).toBe(true);
      expect(
        isEchoingUserMessage(
          ['How much will it be to Mylapore, brother?'],
          'It will be 100 rupees to Mylapore, sir—please hop in.'
        )
      ).toBe(false);
    });

    it('retries once with strict prompt on echoed live simulation reply, then throws 502 instead of silent mock', async () => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      setRuntimeMockModeOverride(false);

      mockCompletionsV2.mockReturnValue(
        makeRawResponse(
          {
            id: 'req_sim_echo',
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    reply: 'மயிலாப்பூருக்கு எவ்வளவு ஆகும் அண்ணா?',
                    meaning: 'How much will it be to Mylapore, brother?',
                    replies: [{ native: 'சரி', meaning: 'Okay' }],
                  }),
                },
              },
            ],
          },
          'req_sim_echo'
        )
      );

      await expect(
        runSimulatedStranger({
          city: 'Chennai',
          languageName: 'Tamil',
          languageCode: 'ta-IN',
          scenario: 'Auto to Kapaleeshwarar Temple',
          localRole: 'Auto driver',
          userMessageEnglish: 'How much will it be to Mylapore, brother?',
          recentTurns: [{ speaker: 'user', text: 'How much will it be to Mylapore, brother?' }],
          sessionId: 'sess-sim-echo',
        })
      ).rejects.toMatchObject({
        status: 502,
        code: 'UPSTREAM_INVALID',
        requestId: 'req_sim_echo',
      });
      expect(mockCompletionsV2).toHaveBeenCalledTimes(2);
      expect(mockTransliterate).not.toHaveBeenCalled();
    });

    it('succeeds when the strict retry returns a valid non-echo reply', async () => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      setRuntimeMockModeOverride(false);

      mockCompletionsV2
        .mockReturnValueOnce(
          makeRawResponse(
            {
              id: 'req_sim_1',
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      reply: 'மயிலாப்பூருக்கு எவ்வளவு ஆகும்?',
                      meaning: 'How much will it be to Mylapore?',
                      replies: [{ native: 'சரி', meaning: 'Okay' }],
                    }),
                  },
                },
              ],
            },
            'req_sim_1'
          )
        )
        .mockReturnValueOnce(
          makeRawResponse(
            {
              id: 'req_sim_2',
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      reply: '120 ரூபாய் ஆகும் வாங்க',
                      meaning: 'It will be ₹120, hop in',
                      replies: [{ native: 'சரி', meaning: 'Okay' }],
                    }),
                  },
                },
              ],
            },
            'req_sim_2'
          )
        );

      const res = await runSimulatedStranger({
        city: 'Chennai',
        languageName: 'Tamil',
        languageCode: 'ta-IN',
        scenario: 'Auto to Kapaleeshwarar Temple',
        localRole: 'Auto driver',
        userMessage: 'How much will it be to Mylapore?',
        userMessageEnglish: 'How much will it be to Mylapore?',
        sessionId: 'sess-sim-retry-ok',
      });
      expect(mockCompletionsV2).toHaveBeenCalledTimes(2);
      expect(res.mocked).toBe(false);
      expect(res.meaning).toBe('It will be ₹120, hop in');
      expect(res.reply).toMatchObject({ nativeScript: '120 ரூபாய் ஆகும் வாங்க', meaning: 'It will be ₹120, hop in' });
    });

    it('gives the reply and what to say next in the user\'s language, even when the answer is cut off', async () => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      setRuntimeMockModeOverride(false);
      mockCompletionsV2.mockReturnValue(
        makeRawResponse({
          choices: [{ message: { content:
            '{"reply":"ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?","meaning":"चीनी डालूँ?","replies":[{"native":"ಸ್ವಲ್ಪ ಹಾಕಿ","meaning":"थोड़ी डालिए"},{"native":"ಸಾ' } }],
        })
      );
      const res = await runSimulatedStranger({
        city: 'Bengaluru', languageName: 'Kannada', languageCode: 'kn-IN', userLanguage: 'hi-IN',
        scenario: 'Tea stall', localRole: 'tea seller', userMessageEnglish: 'एक चाय दीजिए', sessionId: 'sess-sim-hi',
      });
      expect(res).toMatchObject({ meaning: 'चीनी डालूँ?', sound: 'सक्करे हाक्ला?', extractedCityNotes: [], setuCulturalNote: '' });
      expect(res.suggestedReplies).toEqual([{ nativeScript: 'ಸ್ವಲ್ಪ ಹಾಕಿ', sound: 'स्वल्पा हाकि', meaning: 'थोड़ी डालिए' }]);
      expect(res.recordedCalls).toHaveLength(1);
    });
  });

  describe('Practice: Sarvam Prism decides', () => {
    const attempt = {
      city: 'Bengaluru',
      languageName: 'Kannada',
      languageCode: 'kn-IN' as const,
      targetNative: 'ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ',
      targetRomanized: 'swalpa kadime maadi',
      targetEnglish: 'Please reduce it a little',
      spokenTranscript: 'swalpa kadime',
      sessionId: 'sess-prac',
    };
    const decide = (noul: number) =>
      mockDecisionsCreate.mockReturnValue(
        makeRawResponse({ answers: { came_through: { type: 'noul', noul } } }, 'req_prism')
      );
    beforeEach(() => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      setRuntimeMockModeOverride(false);
    });

    it('makes one call and marks the word that was missed', async () => {
      decide(0.3);
      const res = await evaluatePractice(attempt);
      expect(res.cameThrough).toBe(false);
      expect(res.parts.map((part) => part.hit)).toEqual([true, true, false]);
      expect(res.recordedCalls).toHaveLength(1);
      expect(mockCompletionsV2).not.toHaveBeenCalled();
    });

    it('never lets the words contradict the decision', async () => {
      decide(0.9);
      expect((await evaluatePractice(attempt)).parts.every((part) => part.hit)).toBe(true);
      decide(0.2);
      const res = await evaluatePractice({ ...attempt, spokenTranscript: attempt.targetNative });
      expect(res.parts.filter((part) => !part.hit)).toHaveLength(1);
    });

    it('judges a street line without a target', async () => {
      decide(0.8);
      const res = await evaluatePractice({
        ...attempt, mode: 'street', targetNative: '', targetRomanized: '', targetEnglish: '', spokenTranscript: 'ಸಕ್ಕರೆ ಬೇಡ',
      });
      expect(res).toMatchObject({ cameThrough: true, parts: [{ target: 'ಸಕ್ಕರೆ', hit: true }, { target: 'ಬೇಡ', hit: true }] });
      expect(mockDecisionsCreate.mock.calls[0][0].state).not.toHaveProperty('target');
    });

    it('returns calibrated mastered / uncertain / keep_practicing verdicts and heardSummary', async () => {
      decide(0.85);
      expect(await evaluatePractice(attempt)).toMatchObject({
        cameThrough: true,
        verdict: 'mastered',
        heardSummary: 'swalpa kadime',
      });

      decide(0.55);
      expect(await evaluatePractice(attempt)).toMatchObject({
        cameThrough: false,
        verdict: 'uncertain',
        heardSummary: 'swalpa kadime',
      });

      decide(0.3);
      expect(await evaluatePractice(attempt)).toMatchObject({
        cameThrough: false,
        verdict: 'keep_practicing',
        heardSummary: 'swalpa kadime',
      });
    });

    it('fails when no decision comes back, instead of guessing one', async () => {
      mockDecisionsCreate.mockReturnValue(makeRawResponse({ answers: {} }));
      await expect(evaluatePractice(attempt)).rejects.toMatchObject({
        status: 502,
        code: 'UPSTREAM_INVALID',
      });
    });
  });

  describe('UX-10: Expressive TTS speaker resolution & serverless-resilient client telemetry', () => {
    it('resolves speaker for expressive TTS and retries without speaker on HTTP 400 while masking raw model ID', async () => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      process.env.SARVAM_EXPRESSIVE_TTS_MODEL = 'custom-expressive-test-model';
      setRuntimeMockModeOverride(false);

      mockTtsConvert
        .mockImplementationOnce(() => ({
          withRawResponse: async () => {
            throw new SarvamAIError({
              message: 'Unsupported speaker',
              statusCode: 400,
            });
          },
        }))
        .mockReturnValueOnce(
          makeRawResponse(
            {
              request_id: 'req_tts_exp_retry',
              audios: ['UklGRg=='],
            },
            'req_tts_exp_retry'
          )
        );

      const res = await synthesizeSpeech({
        text: 'வணக்கம்',
        languageCode: 'ta-IN',
        pace: 0.9,
        mode: 'expressive',
        sessionId: 'sess-tts-exp',
      });

      expect(mockTtsConvert).toHaveBeenCalledTimes(2);
      const firstCallArg = mockTtsConvert.mock.calls[0][0] as { speaker?: string };
      const secondCallArg = mockTtsConvert.mock.calls[1][0] as { speaker?: string };
      expect(firstCallArg.speaker).toBe('gokul_ta_narration');
      expect(secondCallArg.speaker).toBeUndefined();
      expect(res.modelLabel).toBe("Sarvam's latest TTS model");
      expect(res.modelLabel).not.toContain('custom-expressive-test-model');
      expect(res.recordedCalls).toHaveLength(1);
    });

    it('merges client-observed calls and latencies with cold-start zeroed server snapshots', () => {
      const storage = createMemoryStorage();
      let state = createEmptyClientTelemetryState();

      state = recordClientObservedCall(state, {
        product: 'sarvam_105b',
        latencyMs: 320,
        cached: false,
        mocked: false,
        requestId: 'req_1',
        dailyUsed: 7,
        sessionUsed: 4,
      });
      state = recordClientObservedCall(state, {
        product: 'bulbul_tts',
        latencyMs: 140,
        cached: true,
        mocked: false,
        requestId: 'req_2',
        dailyUsed: 7,
        sessionUsed: 4,
      });
      // Re-recording the exact same call should deduplicate product counts
      state = recordClientObservedCall(state, {
        product: 'bulbul_tts',
        latencyMs: 140,
        cached: true,
        mocked: false,
        requestId: 'req_2',
        dailyUsed: 8,
        sessionUsed: 5,
      });

      state = recordClientApiResponse(state, 'sarvam_prism', {
        requestId: 'req_3',
        latencyMs: 110,
        cached: false,
        mocked: false,
        guardrailStatus: {
          mockMode: false,
          dailyCallsUsed: 9,
          dailyCallCap: 200,
          burstCallsLastMinute: 2,
          burstRpmCap: 15,
          sessionCallsUsed: 6,
          sessionCallCap: 25,
          warningLevel: 'ok',
          estimatedCreditsUsed: 9,
          cacheHits: 1,
          cacheMisses: 2,
          cacheHitRatePct: 33.3,
        },
      });

      const coldServerSnapshot: TelemetrySnapshot = {
        guardrails: {
          mockMode: false,
          dailyCallsUsed: 0,
          dailyCallCap: 200,
          burstCallsLastMinute: 0,
          burstRpmCap: 15,
          sessionCallsUsed: 0,
          sessionCallCap: 25,
          warningLevel: 'ok',
          estimatedCreditsUsed: 0,
          cacheHits: 0,
          cacheMisses: 0,
          cacheHitRatePct: 0,
        },
        productCounts: {
          sarvam_105b: 0,
          saaras_v4: 0,
          bulbul_tts: 0,
          mayura_translate: 0,
          sarvam_prism: 0,
          document_ai: 0,
        },
        funnelCounts: {
          diary_created: 1,
          prep_phrase_played: 0,
          bridge_turn_completed: 1,
          diary_item_auto_captured: 0,
          leisure_practice_completed: 0,
          sign_scanned: 0,
          feedback_submitted: 0,
        },
        p50LatencyMs: 0,
        p95LatencyMs: 0,
        recentCalls: [],
        feedbackSummary: { up: 0, down: 0, recent: [] },
        expressiveTtsLabel: 'Bulbul v4 Flash',
      };

      const merged = mergeTelemetrySnapshot(coldServerSnapshot, state);
      expect(merged.guardrails.dailyCallsUsed).toBe(9);
      expect(merged.guardrails.sessionCallsUsed).toBe(6);
      expect(merged.productCounts.sarvam_105b).toBe(1);
      expect(merged.productCounts.bulbul_tts).toBe(1);
      expect(merged.productCounts.sarvam_prism).toBe(1);
      expect(merged.p50LatencyMs).toBe(140);
      expect(merged.p95LatencyMs).toBe(320);
      expect(merged.recentCalls).toHaveLength(3);
      expect(merged.funnelCounts.diary_created).toBe(1);

      // Verify storage helper round-trip
      persistAndRecordClientCall(
        {
          product: 'saaras_v4',
          latencyMs: 280,
          cached: false,
          mocked: false,
          requestId: 'req_stt_1',
          dailyUsed: 10,
          sessionUsed: 7,
        },
        storage
      );
      const loaded = loadClientTelemetryState(storage);
      expect(loaded.productCounts.saaras_v4).toBe(1);
      expect(loaded.maxDailyCallsUsed).toBe(10);
      clearClientTelemetryState(storage);
      expect(loadClientTelemetryState(storage).productCounts.saaras_v4).toBe(0);
    });
  });
});
