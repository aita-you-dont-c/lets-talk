import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockCompletionsV2 = vi.fn();
const mockTransliterate = vi.fn();
const mockTranslate = vi.fn();
const mockDecisionsCreate = vi.fn();
const mockTtsConvert = vi.fn();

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
    })),
  };
});

import { SarvamAIError } from 'sarvamai';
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
  synthesizeSpeech,
} from '@/lib/sarvam/client';
import { setRuntimeMockModeOverride } from '@/lib/sarvam/env';
import { resetGuardrails } from '@/lib/sarvam/guardrails';
import { mockBridgeTurn, mockSimulateStranger } from '@/lib/sarvam/mock';
import {
  buildBridgePrompts,
  buildPracticeCoachPrompts,
  buildSimulateStrangerPrompts,
  containsIndicScript,
  isEchoingUserMessage,
} from '@/lib/sarvam/prompts';
import { resetTelemetry } from '@/lib/sarvam/telemetry';
import {
  createSeededBengaluruDiary,
  createSeededDormantChennaiDiary,
} from '@/lib/storage';
import {
  buildBridgeTurnFromResponse,
  buildFallbackCapturedPhrasesFromTurns,
  getTurnEnglishMeaning,
} from '@/lib/uiHelpers';
import type { BridgeTurn, LanguageCode, TelemetrySnapshot } from '@/types';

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

  describe('Custom prep packs', () => {
    it('requires four complete phrases through a strict JSON schema', async () => {
      process.env.SARVAM_API_KEY = 'test-key';
      const phrases = [1, 2, 3, 4].map((n) => ({
        category: 'polite',
        english: `Phrase ${n}`,
        nativeScript: 'ನಮಸ್ಕಾರ',
        romanized: 'Namaskara',
        culturalTip: 'Say it warmly.',
      }));
      mockCompletionsV2.mockReturnValue(
        makeRawResponse({ choices: [{ message: { content: JSON.stringify({ phrases }) } }] })
      );

      const pack = await generatePrepPack({
        city: 'Bengaluru',
        languageName: 'Kannada',
        languageCode: 'kn-IN',
        topic: 'asking for directions',
        category: 'polite',
      });

      expect(pack.phrases).toHaveLength(4);
      const { response_format: format } = mockCompletionsV2.mock.calls[0][0];
      expect(format.type).toBe('json_schema');
      expect(format.json_schema.strict).toBe(true);
      const list = format.json_schema.schema.properties.phrases;
      expect([list.minItems, list.maxItems]).toEqual([4, 4]);
      expect(list.items.required).toEqual(
        expect.arrayContaining(['english', 'nativeScript', 'romanized', 'culturalTip'])
      );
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

    it('populates distinct non-Indic englishMeaning on seeded turns and legacy helper fallback', () => {
      for (const diary of [createSeededBengaluruDiary(), createSeededDormantChennaiDiary()]) {
        for (const turn of diary.encounters[0].turns) {
          const meaning = getTurnEnglishMeaning(turn);
          expect(meaning.length).toBeGreaterThan(0);
          expect(containsIndicScript(meaning)).toBe(false);
          expect(meaning).not.toBe(turn.nativeScript);
        }
      }

      // Legacy user turn missing englishMeaning where translatedText duplicated Kannada
      const legacyUserTurn: BridgeTurn = {
        id: 'legacy-1',
        speaker: 'user',
        originalText: 'Please stop near the metro gate.',
        originalLanguage: 'en-IN',
        translatedText: 'ಮೆಟ್ರೋ ಗೇಟ್ ಹತ್ತಿರ ನಿಲ್ಲಿಸಿ.',
        nativeScript: 'ಮೆಟ್ರೋ ಗೇಟ್ ಹತ್ತಿರ ನಿಲ್ಲಿಸಿ.',
        romanized: 'Metro gate hattira nillisi.',
        setuIntermediaryNote: 'Clear drop-off cue.',
        timestamp: '2026-12-25T10:00:00.000Z',
      };
      expect(getTurnEnglishMeaning(legacyUserTurn)).toBe('Please stop near the metro gate.');

      const built = buildBridgeTurnFromResponse({
        id: 'new-1',
        speaker: 'user',
        originalText: 'How much to Mylapore?',
        languageCode: 'ta-IN',
        response: mockBridgeTurn({
          diaryId: 'd-ta',
          city: 'Chennai',
          languageName: 'Tamil',
          languageCode: 'ta-IN',
          speaker: 'user',
          text: 'How much to Mylapore?',
        }),
      });
      expect(built.englishMeaning).toBe('How much to Mylapore?');
      expect(containsIndicScript(built.englishMeaning ?? '')).toBe(false);
    });

    it('uses Mayura text.transliterate authoritatively in live runBridgeTurn, caches it, and extracts fallback vocab when LLM returns []', async () => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      setRuntimeMockModeOverride(false);

      mockCompletionsV2.mockReturnValue(
        makeRawResponse(
          {
            id: 'req_bridge_live_1',
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    translatedText: 'ಕಾಫಿ ಶಾಪ್ ಹತ್ತಿರ ನಿಲ್ಲಿಸಿ',
                    nativeScript: 'ಕಾಫಿ ಶಾಪ್ ಹತ್ತಿರ ನಿಲ್ಲಿಸಿ',
                    romanized: 'coffee shop nadu nillisi', // intentionally mismatched LLM hallucination
                    setuIntermediaryNote: 'Polite stop cue in Bengaluru.',
                    politenessScore: 90,
                    extractedVocab: [], // intentionally empty to test UX-06 fallback
                    extractedCityNotes: [],
                  }),
                },
              },
            ],
          },
          'req_bridge_live_1'
        )
      );

      mockTransliterate.mockReturnValue(
        makeRawResponse(
          {
            request_id: 'req_translit_1',
            transliterated_text: 'kaafi shaap hattira nillisi',
          },
          'req_translit_1'
        )
      );

      mockDecisionsCreate.mockReturnValue(
        makeRawResponse(
          { answers: { politeness: { type: 'score', score: 3.6 } } },
          'req_prism_1'
        )
      );

      const prompt = buildBridgePrompts({
        diaryId: 'd1',
        city: 'Bengaluru',
        languageName: 'Kannada',
        languageCode: 'kn-IN',
        speaker: 'user',
        text: 'Stop near the coffee shop',
      });
      expect(prompt.system).toMatch(/EXACT word-for-word phonetic Latin transliteration/i);
      expect(prompt.system).toMatch(/englishMeaning/);

      const first = await runBridgeTurn({
        diaryId: 'd1',
        city: 'Bengaluru',
        languageName: 'Kannada',
        languageCode: 'kn-IN',
        speaker: 'user',
        text: 'Stop near the coffee shop',
        sessionId: 'sess-ux04',
      });

      expect(mockTransliterate).toHaveBeenCalledTimes(1);
      expect(first.romanized).toBe('kaafi shaap hattira nillisi');
      expect(first.englishMeaning).toBe('Stop near the coffee shop');
      expect(containsIndicScript(first.englishMeaning)).toBe(false);
      expect(first.translatedText).toBe('ಕಾಫಿ ಶಾಪ್ ಹತ್ತಿರ ನಿಲ್ಲಿಸಿ');
      // UX-06 deterministic fallback vocab from turn
      expect(first.extractedVocab).toHaveLength(1);
      expect(first.extractedVocab[0].romanized).toBe('kaafi shaap hattira nillisi');
      expect(first.extractedVocab[0].english).toBe('Stop near the coffee shop');
      expect(first.recordedCalls?.length).toBeGreaterThanOrEqual(3);

      // Second identical turn hits transliteration cache (0 extra mockTransliterate calls)
      const second = await runBridgeTurn({
        diaryId: 'd1',
        city: 'Bengaluru',
        languageName: 'Kannada',
        languageCode: 'kn-IN',
        speaker: 'user',
        text: 'Stop near the coffee shop',
        sessionId: 'sess-ux04',
      });
      expect(mockTransliterate).toHaveBeenCalledTimes(1);
      expect(second.romanized).toBe('kaafi shaap hattira nillisi');
    });

    it('falls back to LLM romanized when Mayura transliteration throws or returns Indic unchanged', async () => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      setRuntimeMockModeOverride(false);

      mockCompletionsV2.mockReturnValue(
        makeRawResponse(
          {
            id: 'req_bridge_fb',
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    translatedText: 'மயிலாப்பூருக்கு பக்கத்துலயே',
                    nativeScript: 'மயிலாப்பூருக்கு பக்கத்துலயே',
                    romanized: 'Mylapore-ukku pakkathulaye',
                    setuIntermediaryNote: 'Friendly local direction.',
                    politenessScore: 86,
                    extractedVocab: [],
                    extractedCityNotes: [],
                  }),
                },
              },
            ],
          },
          'req_bridge_fb'
        )
      );

      // Returns Indic script unchanged
      mockTransliterate.mockReturnValue(
        makeRawResponse(
          {
            request_id: 'req_translit_unchanged',
            transliterated_text: 'மயிலாப்பூருக்கு பக்கத்துலயே',
          },
          'req_translit_unchanged'
        )
      );
      mockDecisionsCreate.mockReturnValue(
        makeRawResponse({ answers: { politeness: { type: 'score', score: 3.4 } } }, 'req_p')
      );

      const res = await runBridgeTurn({
        diaryId: 'd-ta',
        city: 'Chennai',
        languageName: 'Tamil',
        languageCode: 'ta-IN',
        speaker: 'user',
        text: 'Right next to Mylapore',
        sessionId: 'sess-fb',
      });
      expect(res.romanized).toBe('Mylapore-ukku pakkathulaye');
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
      expect(prompt.system).toMatch(/SPEAKER-ROLE LOCK/i);
      expect(prompt.system).toMatch(/NEVER repeat, translate, paraphrase, or echo/i);
      expect(prompt.user).toMatch(/Auto driver/);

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
        expect(fareReply.englishMeaning.toLowerCase()).toMatch(/rupee|meter/);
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

    it('replaces echoed live LLM simulation replies with contextual in-character fallback preserving mocked:false and metadata', async () => {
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
                    localNativeScript: 'மயிலாப்பூருக்கு எவ்வளவு ஆகும் அண்ணா?',
                    localRomanized: 'Mylapore-ukku evvalavu aagum anna?',
                    englishMeaning: 'How much will it be to Mylapore, brother?',
                    setuCulturalNote: 'Echoed line.',
                    extractedVocab: [],
                    extractedCityNotes: [],
                    suggestedUserReplies: ['Yes', 'No'],
                  }),
                },
              },
            ],
          },
          'req_sim_echo'
        )
      );

      const res = await runSimulatedStranger({
        city: 'Chennai',
        languageName: 'Tamil',
        languageCode: 'ta-IN',
        scenario: 'Auto to Kapaleeshwarar Temple',
        localRole: 'Auto driver',
        userMessageEnglish: 'How much will it be to Mylapore, brother?',
        recentTurns: [{ speaker: 'user', text: 'How much will it be to Mylapore, brother?' }],
        sessionId: 'sess-sim-echo',
      });

      expect(res.mocked).toBe(false);
      expect(res.requestId).toBe('req_sim_echo');
      expect(res.englishMeaning.toLowerCase()).not.toContain('how much');
      expect(res.englishMeaning.toLowerCase()).toContain('100 rupees');
      expect(res.extractedVocab.length).toBeGreaterThanOrEqual(1);
      expect(mockTransliterate).not.toHaveBeenCalled();
    });
  });

  describe('UX-06: Deterministic fallback phrase extraction', () => {
    it('extracts >= 1 valid captured phrase from a 1-turn encounter and skips superseded turns', () => {
      const oneTurn: BridgeTurn[] = [
        {
          id: 'superseded-turn',
          speaker: 'user',
          originalText: 'Old draft',
          originalLanguage: 'en-IN',
          translatedText: 'Old',
          nativeScript: 'Old',
          romanized: 'Old',
          setuIntermediaryNote: 'Ignore',
          superseded: true,
          timestamp: '2026-12-25T10:00:00.000Z',
        },
        {
          id: 'turn-only',
          speaker: 'local',
          originalText: 'மயிலாப்பூருக்கு நூறு ரூபாய் ஆகும்.',
          originalLanguage: 'ta-IN',
          translatedText: 'மயிலாப்பூருக்கு நூறு ரூபாய் ஆகும்.', // legacy bug where translatedText held Indic
          nativeScript: 'மயிலாப்பூருக்கு நூறு ரூபாய் ஆகும்.',
          romanized: 'Mylapore-ukku nooru roobaai aagum.',
          setuIntermediaryNote: 'Common Chennai auto quote.',
          timestamp: '2026-12-25T10:01:00.000Z',
        },
      ];

      const phrases = buildFallbackCapturedPhrasesFromTurns(oneTurn, 'Chennai', 'Tamil');
      expect(phrases).toHaveLength(1);
      expect(phrases[0].nativeScript).toBe('மயிலாப்பூருக்கு நூறு ரூபாய் ஆகும்.');
      expect(phrases[0].romanized).toBe('Mylapore-ukku nooru roobaai aagum.');
      expect(phrases[0].english).toBe('Useful Tamil phrase for Chennai');
      expect(phrases[0].culturalNote).toBe('Common Chennai auto quote.');

      // Duplicate turn does not yield duplicates
      const dupPhrases = buildFallbackCapturedPhrasesFromTurns(
        [oneTurn[1], { ...oneTurn[1], id: 'turn-dup' }],
        'Chennai',
        'Tamil'
      );
      expect(dupPhrases).toHaveLength(1);
    });
  });

  describe('Practice Coach English Tip', () => {
    it('prompts strictly for English coaching tips and rejects native-script-only tips at runtime', async () => {
      process.env.SARVAM_API_KEY = 'test-key-placeholder';
      setRuntimeMockModeOverride(false);

      const coachPrompt = buildPracticeCoachPrompts(
        {
          city: 'Bengaluru',
          languageName: 'Kannada',
          languageCode: 'kn-IN',
          targetNative: 'ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ',
          targetRomanized: 'Swalpa kadime maadi',
          targetEnglish: 'Please reduce it a little',
          spokenTranscript: 'swalpa kadime',
        },
        0.72,
        0.8
      );
      expect(coachPrompt.system).toMatch(/English ONLY/i);
      expect(coachPrompt.system).toMatch(/NEVER write feedbackTip in Kannada native script/i);

      mockDecisionsCreate.mockReturnValue(
        makeRawResponse(
          {
            answers: {
              mastery: { type: 'score', score: 3.2 },
              politeness: { type: 'score', score: 3.1 },
            },
          },
          'req_prism_prac'
        )
      );
      mockCompletionsV2.mockReturnValue(
        makeRawResponse(
          {
            id: 'req_coach_kn_only',
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    feedbackTip: 'ಬಹಳ ಚೆನ್ನಾಗಿ ಹೇಳಿದ್ರಿ! ಇನ್ನೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸಿ.',
                    naturalAlternative: 'ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ',
                  }),
                },
              },
            ],
          },
          'req_coach_kn_only'
        )
      );

      const res = await evaluatePractice({
        city: 'Bengaluru',
        languageName: 'Kannada',
        languageCode: 'kn-IN',
        targetNative: 'ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ',
        targetRomanized: 'Swalpa kadime maadi',
        targetEnglish: 'Please reduce it a little',
        spokenTranscript: 'swalpa kadime maadi',
        sessionId: 'sess-prac',
      });

      expect(containsIndicScript(res.feedbackTip)).toBe(false);
      expect(res.feedbackTip.length).toBeGreaterThan(10);
      expect(res.cached).toBe(false);
      expect(res.warnings).toBeNull();
      expect(res.recordedCalls?.length).toBe(2);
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
