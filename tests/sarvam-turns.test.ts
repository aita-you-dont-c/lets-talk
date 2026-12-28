import { beforeEach, describe, expect, it } from 'vitest';
import { alignParts, soundLinesAgree } from '@/lib/sarvam/align';
import { directionOf } from '@/lib/sarvam/direction';
import {
  mockBridgeTurn,
  mockPracticeEval,
  mockPrepPack,
  mockScanDocument,
  mockSimulateStranger,
  mockStt,
  resetMockSpeech,
} from '@/lib/sarvam/mock';
import { unsureNumbers } from '@/lib/sarvam/numbers';
import { wordsOnly } from '@/lib/sarvam/shape';
import type { LanguageCode, UserLanguage } from '@/types';

const LANGUAGES: LanguageCode[] = [
  'kn-IN', 'ta-IN', 'mr-IN', 'te-IN', 'hi-IN', 'bn-IN', 'ml-IN', 'gu-IN', 'pa-IN', 'od-IN',
];
const READERS: UserLanguage[] = ['en-IN', 'hi-IN'];
const place = (languageCode: LanguageCode) => ({ city: 'Here', languageName: 'Local', languageCode });

describe('unsureNumbers', () => {
  it.each([
    ['120 ಆಗುತ್ತೆ', 'It will be ₹220', ['120', '220']],
    ['೧೨೦ ರೂಪಾಯಿ', '₹220', ['120', '220']],
    ['ಎರಡು ಟೀ 120', 'Two teas, 220', ['120', '220']],
    ['कल 8 बजे', 'at 9 tomorrow', ['8', '9']],
    ['100, 200', '100, 300', ['200', '300']],
  ])('asks about %s and %s', (heard, translated, candidates) => {
    expect(unsureNumbers(heard, translated)).toEqual(candidates);
  });

  it.each([
    ['೧೫ ರೂಪಾಯಿ', '₹15'],
    ['₹1,50,000', '150000'],
    ['1,500', '1500'],
    ['8:30 ಗಂಟೆಗೆ', '8.30 बजे'],
    ['98409 50950', '9840950950'],
    ['ನೂರಾ ಇಪ್ಪತ್ತು ಆಗುತ್ತೆ', 'It will be ₹120'],
    ['2 ಟೀ ನೂರಾ ಇಪ್ಪತ್ತು', 'Two teas, 120'],
    ['ನೂರೈವತ್ತು', '₹150'],
    ['5 ಸಾವಿರ', '5000'],
    ['ಸರಿ', 'Okay'],
  ])('is sure about %s and %s', (heard, translated) => {
    expect(unsureNumbers(heard, translated)).toEqual([]);
  });
});

describe('alignParts', () => {
  const hits = (target: string, heard: string, came = false) =>
    alignParts(target, heard, 'kn-IN', came).map((part) => part.hit);

  it('compares words by sound, across scripts and split words', () => {
    expect(hits('ಸ್ವಲ್ಪ ಸಕ್ಕರೆ ಹಾಕಿ', 'swalpa sakkare')).toEqual([true, true, false]);
    expect(hits('ಎಡಕ್ಕೆ ಹೋಗಿ', 'ಹೋಗಿ')).toEqual([false, true]);
  });

  it('agrees with the decision', () => {
    expect(hits('ಸ್ವಲ್ಪ ಹಾಕಿ', 'something else', true)).toEqual([true, true]);
    expect(hits('ಸ್ವಲ್ಪ ಹಾಕಿ', 'ಸ್ವಲ್ಪ ಹಾಕಿ')).toContain(false);
  });

  it('says what was heard instead, and handles one word and long lines', () => {
    expect(alignParts('ಒಂದು ಟೀ ಕೊಡಿ', 'ಒಂದು ಟೀ ಕುಡಿ', 'kn-IN', false).at(-1)).toEqual({
      target: 'ಕೊಡಿ', hit: false, heard: 'ಕುಡಿ',
    });
    expect(alignParts('ನಮಸ್ಕಾರ', 'x', 'kn-IN', false)).toHaveLength(1);
    const long = 'ಸರಿ '.repeat(120);
    const start = Date.now();
    expect(alignParts(long, long, 'kn-IN', false)).toHaveLength(120);
    expect(Date.now() - start).toBeLessThan(1500);
  });

  it('trusts another sound line only when it says the same words', () => {
    expect(soundLinesAgree('swalpa haaki', 'svalpa haki')).toBe(true);
    expect(soundLinesAgree('swalpa haaki', 'haaki')).toBe(false);
    expect(soundLinesAgree('neevu barteera', 'tumne barteera')).toBe(false);
  });
});

describe('directionOf', () => {
  const turn = (speaker: 'user' | 'local', text: string, languageCode: LanguageCode, userLanguage: UserLanguage) =>
    directionOf({ speaker, text, languageCode, userLanguage });

  it('asks only for what is missing', () => {
    expect(turn('user', 'One tea', 'kn-IN', 'en-IN')).toEqual({ saidLocally: false, needsNative: true, needsMeaning: false });
    expect(turn('user', 'एक चाय दीजिए', 'mr-IN', 'hi-IN')).toEqual({ saidLocally: false, needsNative: true, needsMeaning: false });
    expect(turn('user', 'ek chai dena', 'kn-IN', 'hi-IN')).toEqual({ saidLocally: false, needsNative: true, needsMeaning: false });
    expect(turn('user', 'ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'en-IN')).toEqual({ saidLocally: true, needsNative: false, needsMeaning: true });
    expect(turn('local', '150 aagutte sir', 'kn-IN', 'en-IN')).toEqual({ saidLocally: true, needsNative: true, needsMeaning: true });
    expect(turn('local', 'चीनी डालूँ?', 'hi-IN', 'hi-IN')).toEqual({ saidLocally: true, needsNative: false, needsMeaning: false });
  });
});

describe('Sample answers, in all ten languages and for both readers', () => {
  beforeEach(resetMockSpeech);

  it('carries common lines both ways', () => {
    for (const languageCode of LANGUAGES) {
      for (const [text, userLanguage] of [['One tea, please', 'en-IN'], ['एक चाय दीजिए', 'hi-IN']] as const) {
        const base = { diaryId: 'd', ...place(languageCode), userLanguage };
        const tea = mockBridgeTurn({ ...base, speaker: 'user', text });
        expect(tea.meaning).toBe(text);
        const howMuch = mockBridgeTurn({ ...base, speaker: 'user', text: userLanguage === 'hi-IN' ? 'कितना हुआ?' : 'How much?' });
        expect(howMuch.nativeScript).not.toBe(tea.nativeScript);
        // The same line comes back to the same meaning when a local says it.
        expect(mockBridgeTurn({ ...base, speaker: 'local', text: tea.nativeScript }).meaning).toBe(text);
      }
    }
  });

  it('takes turns when it does not know who is speaking, and the bridge understands each line', () => {
    for (const userLanguage of READERS) {
      resetMockSpeech();
      const heard = [1, 2, 3, 4].map(() => mockStt('unknown', 's', { userLanguage }));
      expect(heard.map((line) => line.languageCode)).toEqual(['kn-IN', userLanguage, 'kn-IN', userLanguage]);
      expect(new Set(heard.map((line) => line.transcript)).size).toBe(4);
      const sugar = mockBridgeTurn({
        diaryId: 'd', ...place('kn-IN'), userLanguage, speaker: 'local', text: heard[0].transcript,
      });
      expect(sugar.meaning).toBe(userLanguage === 'hi-IN' ? 'चीनी डालूँ?' : 'Shall I add sugar?');
    }
  });

  it('returns the practised line, a clipped one, or silence', () => {
    const line = 'ಸ್ವಲ್ಪ ಹಾಕಿ';
    const attempt = (expected: string) => mockStt('kn-IN', 's', { expected }).transcript;
    const judge = (spokenTranscript: string) =>
      mockPracticeEval({ ...place('kn-IN'), targetNative: line, targetRomanized: '', targetEnglish: '', spokenTranscript });
    expect(attempt(line)).toBe(line);
    expect(judge(attempt(line)).cameThrough).toBe(true);
    expect(attempt('-')).toBe('');
  });

  it('lets a miss be tried out in every language', () => {
    for (const languageCode of LANGUAGES) {
      for (const phrase of mockPrepPack({ ...place(languageCode), topic: 'Tea stall', category: 'food' }).phrases) {
        const { transcript } = mockStt(languageCode, 's', { expected: `~${phrase.nativeScript}` });
        const result = mockPracticeEval({
          ...place(languageCode), targetNative: phrase.nativeScript, targetRomanized: '', targetEnglish: '', spokenTranscript: transcript,
        });
        expect(result.cameThrough, `${languageCode}: ${phrase.nativeScript} / ${transcript}`).toBe(false);
        expect(result.parts.at(-1)?.hit).toBe(false);
      }
    }
  });

  it('keeps a pretend chat going without repeating itself', () => {
    for (const languageCode of LANGUAGES) {
      for (const userLanguage of READERS) {
        const recentTurns: Array<{ speaker: string; text: string }> = [];
        const replies: string[] = [];
        for (const said of ['One tea, please', 'Add a little', 'I don’t have change', 'Thank you']) {
          recentTurns.push({ speaker: 'user', text: said });
          const reply = mockSimulateStranger({
            ...place(languageCode), userLanguage, scenario: 'Tea stall', localRole: 'tea seller',
            userMessageEnglish: said, recentTurns,
          });
          expect(reply.suggestedReplies.length).toBeGreaterThanOrEqual(1);
          expect(reply.suggestedReplies.length).toBeLessThanOrEqual(2);
          recentTurns.push({ speaker: 'local', text: reply.localNativeScript });
          replies.push(reply.localNativeScript);
        }
        expect(new Set(replies).size).toBe(4);
      }
    }
  });

  it('writes meanings and sounds for the reader', () => {
    for (const languageCode of LANGUAGES) {
      for (const userLanguage of READERS) {
        const lines = [
          ...mockPrepPack({ ...place(languageCode), topic: 'Auto', category: 'transit', userLanguage }).phrases,
          ...mockScanDocument({ ...place(languageCode), userLanguage }).items,
        ];
        for (const { meaning, sound, nativeScript } of lines) {
          expect(nativeScript).toMatch(/[\u0900-\u0D7F]/);
          expect(meaning).toMatch(userLanguage === 'hi-IN' ? /[\u0900-\u097F]/ : /^[^\u0900-\u0D7F]+$/);
          expect(sound).toMatch(userLanguage === 'hi-IN' ? /^[^\u0980-\u0D7F]+$/ : /^[^\u0900-\u0D7F]+$/);
        }
      }
    }
  });
});

describe('wordsOnly', () => {
  it('leaves prices out of the words to say, and other numbers in', () => {
    expect(wordsOnly('ಕಾಫಿ ₹20', 'menu')).toBe('ಕಾಫಿ');
    expect(wordsOnly('ಕಾಫಿ - 20', 'menu')).toBe('ಕಾಫಿ');
    expect(wordsOnly('ಕಾಫಿ 20/-', 'signboard')).toBe('ಕಾಫಿ');
    expect(wordsOnly('ਸੈਕਟਰ 17', 'signboard')).toBe('ਸੈਕਟਰ 17');
    expect(wordsOnly('₹20', 'menu')).toBe('₹20');
  });
});

describe('attributeSpokenTurn (4-tier live Talk attribution)', () => {
  const youLines = [
    { id: 'l-tea', nativeScript: 'ಒಂದು ಟೀ ಕೊಡಿ' },
    { id: 'l-howmuch', nativeScript: 'ಎಷ್ಟು?' },
    { id: 'l-little', nativeScript: 'ಸ್ವಲ್ಪ ಹಾಕಿ' },
  ];
  const themLines = [
    { id: 'l-sugar', nativeScript: 'ಸಕ್ಕರೆ ಹಾಕಲಾ?' },
    { id: 'l-fifteen', nativeScript: 'ಹದಿನೈದು ರೂಪಾಯಿ' },
  ];

  it('Priority 1: attributes forced/pinned I-will-say line to you with peeked=true', async () => {
    const { attributeSpokenTurn } = await import('@/flows/talkFlow');
    const res = attributeSpokenTurn({
      transcript: 'ಒಂದು ಟೀ ಕೊಡಿ',
      detectedLanguageCode: 'kn-IN',
      languageCode: 'kn-IN',
      userLanguage: 'en-IN',
      forced: 'you',
      pinnedLine: youLines[0],
      personYouLines: youLines,
      cityThemLines: themLines,
      lastSpeaker: null,
    });
    expect(res).toEqual({
      kind: 'attributed',
      who: 'you',
      text: 'ಒಂದು ಟೀ ಕೊಡಿ',
      spokenIn: 'kn-IN',
      selfSpokenLocal: true,
      peeked: true,
      matchedLineId: 'l-tea',
      targetNative: 'ಒಂದು ಟೀ ಕೊಡಿ',
    });
  });

  it('Priority 2: attributes unforced self-spoken local line to you (peeked=false) when turn expects user speech', async () => {
    const { attributeSpokenTurn } = await import('@/flows/talkFlow');
    const res = attributeSpokenTurn({
      transcript: 'ಎಷ್ಟು?',
      detectedLanguageCode: 'kn-IN',
      languageCode: 'kn-IN',
      userLanguage: 'en-IN',
      personYouLines: youLines,
      cityThemLines: themLines,
      lastSpeaker: 'local',
    });
    expect(res).toEqual({
      kind: 'attributed',
      who: 'you',
      text: 'ಎಷ್ಟು?',
      spokenIn: 'kn-IN',
      selfSpokenLocal: true,
      peeked: false,
      matchedLineId: 'l-howmuch',
      targetNative: 'ಎಷ್ಟು?',
    });
  });

  it('Priority 3: keeps local seller replies on them and user English/Hindi on you', async () => {
    const { attributeSpokenTurn } = await import('@/flows/talkFlow');
    const seller = attributeSpokenTurn({
      transcript: 'ಸಕ್ಕರೆ ಹಾಕಲಾ?',
      detectedLanguageCode: 'kn-IN',
      languageCode: 'kn-IN',
      userLanguage: 'en-IN',
      personYouLines: youLines,
      cityThemLines: themLines,
      lastSpeaker: 'user',
    });
    expect(seller).toMatchObject({ kind: 'attributed', who: 'them', selfSpokenLocal: false });

    const english = attributeSpokenTurn({
      transcript: 'One tea, please',
      detectedLanguageCode: 'en-IN',
      languageCode: 'kn-IN',
      userLanguage: 'en-IN',
      personYouLines: youLines,
      cityThemLines: themLines,
      lastSpeaker: null,
    });
    expect(english).toMatchObject({ kind: 'attributed', who: 'you', selfSpokenLocal: false });
  });

  it('Priority 4: returns ambiguous for unknown-language Devanagari between Hindi reader and Marathi local', async () => {
    const { attributeSpokenTurn } = await import('@/flows/talkFlow');
    const amb = attributeSpokenTurn({
      transcript: 'किती झाले?',
      detectedLanguageCode: 'unknown',
      languageCode: 'mr-IN',
      userLanguage: 'hi-IN',
      personYouLines: [],
      cityThemLines: [],
      lastSpeaker: null,
    });
    expect(amb).toEqual({
      kind: 'ambiguous',
      transcript: 'किती झाले?',
      detectedLanguageCode: 'unknown',
    });
  });
});
