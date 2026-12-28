import { describe, expect, it } from 'vitest';
import type { Diary, LanguageCode, Line, UserLanguage } from '@/types';
import { BI_KEYS, pickBi, READER_LANGUAGES, SCRIPT_LETTERS, readerOf } from '@/lib/i18n/languages';
import { LINE_STATES, MASTERY_STAGES, STRINGS, translate, type StringKey } from '@/lib/i18n/strings';
import { PACKS } from '@/lib/i18n/packs';
import { pickMeaning } from '@/lib/i18n/meanings';
import { soundFor } from '@/lib/script';
import { CITIES, KINDS, LANGUAGES } from '@/lib/content/people';
import { STARTERS } from '@/lib/content/starters';
import {
  addPerson,
  citiesFor,
  createCity,
  keepSpokenLine,
  meaningOf,
  moveDiaryAcross,
  soundOf,
} from '@/lib/storage/sartha';
import { everyLine, soundTag } from '@/lib/view';
import { directionOf, fitsReader, isMeaningFor, mendMeaning } from '@/lib/sarvam/direction';
import { splitSpeakers } from '@/lib/split-speakers';
import { attributeSpokenTurn } from '@/flows/talkFlow';
import { buildPrepPackPrompts, buildSimulateStrangerPrompts, readerLanguage } from '@/lib/sarvam/prompts';
import { personLinesFor } from '@/lib/sarvam/simulate';
import { mockBridgeTurn } from '@/lib/sarvam/mock';

const INDIC_READERS = READER_LANGUAGES.filter((r) => r.code !== 'en-IN').map((r) => r.code as LanguageCode);
const LANGS = Object.keys(LANGUAGES) as LanguageCode[];
const letters = (user: UserLanguage) => SCRIPT_LETTERS[readerOf(user).script];

describe('reader languages', () => {
  it('lists English and the ten taught languages, each named in its own script', () => {
    expect(READER_LANGUAGES.map((r) => r.code)).toEqual([
      'en-IN', 'hi-IN', 'kn-IN', 'ta-IN', 'te-IN', 'mr-IN', 'bn-IN', 'ml-IN', 'gu-IN', 'pa-IN', 'od-IN',
    ]);
    for (const reader of READER_LANGUAGES) expect(reader.own).toMatch(letters(reader.code));
    expect(READER_LANGUAGES.find((r) => r.code === 'ta-IN')?.own).toBe('தமிழ்');
  });

  it('has every UI string in all 11 languages, with the same arguments as English', () => {
    const keys = Object.keys(STRINGS) as StringKey[];
    expect(keys.length).toBeGreaterThanOrEqual(250);
    for (const key of BI_KEYS) {
      if (key === 'en' || key === 'hi') continue;
      const pack = PACKS[key];
      expect(pack, key).toBeTruthy();
      for (const k of keys) {
        const en = STRINGS[k][0];
        const value = pack!.strings[k] as unknown;
        expect(typeof value, `${key}.${k}`).toBe(typeof en);
        if (typeof en === 'function') expect((value as (...a: unknown[]) => string).length, `${key}.${k}`).toBe(en.length);
        else if (en) expect((value as string).trim().length, `${key}.${k}`).toBeGreaterThan(0);
      }
    }
  });

  it('translates into the reader language and falls back to English for an unknown key', () => {
    expect(translate('ta-IN', 'talk')).toMatch(letters('ta-IN'));
    expect(translate('en-IN', 'talk')).toBe('Talk');
    expect(translate('hi-IN', 'talk')).toBe('बात कीजिए');
    expect(translate('kn-IN', 'nLines', 3)).toMatch(/3/);
    expect(translate('ta-IN', 'nope' as StringKey)).toBe('nope');
  });

  it('keeps [0] English and [1] Hindi in LINE_STATES / MASTERY_STAGES and adds the rest', () => {
    expect(LINE_STATES.came_through[0]).toBe('Came through');
    expect(LINE_STATES.came_through[1]).toBe('समझ में आया');
    expect(LINE_STATES.came_through.length).toBe(11);
    expect(MASTERY_STAGES.known[3]).toMatch(letters('ta-IN'));
  });

  it('says the Home, practice and Talk words in each reader\'s own script', () => {
    for (const r of READER_LANGUAGES) {
      if (r.code === 'en-IN') continue;
      const own = letters(r.code as UserLanguage);
      expect(translate(r.code, 'firstAsk'), r.code).toMatch(own);
      expect(translate(r.code, 'firstTalk', 'X'), r.code).toMatch(own);
      expect(translate(r.code, 'homeCanSay', 2), r.code).toMatch(/2/);
      expect(translate(r.code, 'recapKept', 3), r.code).toMatch(own);
      expect(translate(r.code, 'whatDidTheySay'), r.code).toMatch(own);
      expect(translate(r.code, 'recallShort'), r.code).toMatch(own);
      expect(translate(r.code, 'showThem'), r.code).toMatch(own);
      expect(translate(r.code, 'or'), r.code).toMatch(own);
    }
    expect(translate('en-IN', 'or')).toBe(' or ');
  });

  it('names jobs, cities and languages in every reader language', () => {
    for (const key of BI_KEYS) {
      expect(KINDS.tea.name[key]?.trim(), key).toBeTruthy();
      expect(CITIES[0].name[key]?.trim(), key).toBeTruthy();
      expect(LANGUAGES['kn-IN'].yours[key]?.trim(), key).toBeTruthy();
    }
  });
});

describe('meanings in the reader language', () => {
  it('gives starter lines a meaning in all 11 languages', () => {
    for (const line of STARTERS['kn-IN'].flatMap((p) => p.lines)) {
      for (const key of BI_KEYS) expect(line.meaning[key]?.trim(), key).toBeTruthy();
    }
  });

  it('reads old { en, hi } data in Tamil when it is a starter meaning, English otherwise, never blank', () => {
    const old = { en: 'One tea, please', hi: 'एक चाय दीजिए' };
    expect(pickMeaning(old, 'ta-IN')).toMatch(letters('ta-IN'));
    expect(pickMeaning(old, 'en-IN')).toBe('One tea, please');
    expect(pickMeaning(old, 'hi-IN')).toBe('एक चाय दीजिए');
    expect(pickMeaning({ en: 'Something only typed once' }, 'ta-IN')).toBe('Something only typed once');
    expect(pickMeaning({ hi: 'केवल हिन्दी' }, 'bn-IN')).toBe('केवल हिन्दी');
    expect(pickBi({ ta: 'தமிழ் மட்டும்' }, 'en-IN')).toBe('தமிழ் மட்டும்');
  });

  it('loads a v2 diary saved with { en, hi } and shows no blank meaning or sound for any reader', () => {
    const fresh = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    // As an older app saved it: two languages only, no tries, no schema version.
    const v2: Diary = {
      ...fresh,
      schemaVersion: undefined,
      tries: undefined,
      lines: (fresh.lines ?? []).map((l) => ({ ...l, meaning: { en: l.meaning.en, hi: l.meaning.hi }, sound: { en: l.sound.en, hi: l.sound.hi } })),
    };
    const moved = moveDiaryAcross(JSON.parse(JSON.stringify(v2)));
    expect(moveDiaryAcross(moved)).toEqual(moved);
    expect(moved.lines!.length).toBeGreaterThan(0);
    for (const user of READER_LANGUAGES.map((r) => r.code)) {
      for (const line of moved.lines!) {
        expect(meaningOf(line, user).trim(), `${user} ${line.nativeScript}`).toBeTruthy();
        expect(soundOf(line, 'kn-IN', user).trim(), `${user} ${line.nativeScript}`).toBeTruthy();
      }
    }
    const tea = moved.lines!.find((l) => l.nativeScript === 'ಒಂದು ಟೀ ಕೊಡಿ')!;
    expect(meaningOf(tea, 'ta-IN')).toMatch(letters('ta-IN'));
    expect(soundOf(tea, 'kn-IN', 'ta-IN')).toMatch(letters('ta-IN'));
  });
});

describe('sounds in the reader script', () => {
  it('keeps English (Latin) and Hindi (Devanagari) as before', () => {
    expect(soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'en-IN')).toBe('ondu tea kodi');
    expect(soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'hi-IN')).toBe('ओंदु टी कोडि');
    expect(soundFor('एक कटिंग चहा द्या', 'mr-IN', 'hi-IN')).toBe('एक कटिंग चहा द्या');
  });

  it('writes every language in every Indic reader script, deterministically and fast', () => {
    const lines: Array<[string, LanguageCode]> = LANGS.map((code) => [STARTERS[code][0].lines[0].native, code]);
    const start = performance.now();
    let calls = 0;
    for (const user of INDIC_READERS) {
      for (const [native, code] of lines) {
        const sound = soundFor(native, code, user);
        calls += 1;
        expect(sound.trim(), `${code} for ${user}`).toBeTruthy();
        expect(sound, `${code} for ${user}`).toMatch(letters(user));
        // Nothing of the line's own script is left unless the reader reads that script.
        if (readerOf(user).script !== readerOf(code).script) {
          expect(sound, `${code} for ${user}`).not.toMatch(SCRIPT_LETTERS[readerOf(code).script]);
        }
        expect(soundFor(native, code, user)).toBe(sound);
      }
    }
    expect((performance.now() - start) / calls).toBeLessThan(1);
  });

  it('marks unsaid vowels for readers of southern scripts and Odia', () => {
    expect(soundFor('এক কাপ চা দিন', 'bn-IN', 'ta-IN')).toBe('ஏக் காப் சா தின்');
    expect(soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'ta-IN')).toBe('ஒன்து டீ கொடி');
    expect(soundFor('ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?', 'kn-IN', 'pa-IN')).toBe('ਸੱਕਰੇ ਹਾਕ੍ਲਾ?');
  });

  describe('short and long e and o', () => {
    it('keeps short e and o short for readers whose script has them', () => {
      // கோடி would read "crore"; the Kannada ಒ and ಕೊ are short.
      const tea = soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'ta-IN');
      expect(tea).toContain('ஒ');
      expect(tea).toContain('கொ');
      expect(tea).not.toMatch(/[ஓோ]/);
      expect(soundFor('ಸಕ್ಕರೆ', 'kn-IN', 'ta-IN')).toBe('ஸக்கரெ');
      expect(soundFor('ಸಕ್ಕರೆ', 'kn-IN', 'ta-IN').endsWith('\u0bc6')).toBe(true);
    });

    it('carries short vowels between southern scripts', () => {
      expect(soundFor('ஒரு டீ கொடுங்க', 'ta-IN', 'te-IN')).toBe('ఒరు టీ కొడుంగ');
      expect(soundFor('ഒന്ന് കൊടുക്കൂ', 'ml-IN', 'kn-IN')).toBe('ಒನ್ನು ಕೊಡುಕ್ಕೂ');
      expect(soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'ml-IN')).toBe('ഒന്ദു ടീ കൊഡി');
    });

    it('keeps long vowels long', () => {
      expect(soundFor('ಬೇಕು', 'kn-IN', 'ta-IN')).toBe('பேகு');
      expect(soundFor('ಬೇಕು', 'kn-IN', 'te-IN')).toBe('బేకు');
      expect(soundFor('ಹೋಗಿ', 'kn-IN', 'ta-IN')).toContain('ோ');
    });

    it('writes them long for scripts with no short e or o, and leaves English and Hindi as they were', () => {
      expect(soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'od-IN')).toBe('ଓଂଦୁ ଟୀ କୋଡି');
      expect(soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'bn-IN')).toBe('ওংদু টী কোডি');
      expect(soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'hi-IN')).toBe('ओंदु टी कोडि');
      expect(soundFor('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 'en-IN')).toBe('ondu tea kodi');
      for (const user of ['hi-IN', 'mr-IN', 'bn-IN', 'gu-IN', 'pa-IN', 'od-IN'] as const) {
        expect(soundFor('ಒಂದು ಕೊಡಿ ಸಕ್ಕರೆ', 'kn-IN', user)).not.toMatch(/[\u090e\u0912\u0946\u094a]/);
      }
    });
  });

  it('tags sound lines with the reader script', () => {
    expect(soundTag('kn-IN', 'en-IN')).toBe('kn-Latn');
    expect(soundTag('kn-IN', 'hi-IN')).toBe('kn-Deva');
    expect(soundTag('kn-IN', 'ta-IN')).toBe('kn-Taml');
  });
});

describe('same-language clash', () => {
  it('never offers a city that speaks the reader language', () => {
    for (const user of INDIC_READERS) {
      expect(citiesFor(user).some((c) => c.languageCode === user), user).toBe(false);
    }
    expect(citiesFor('ta-IN').map((c) => c.name.en)).not.toContain('Chennai');
    expect(citiesFor('en-IN')).toHaveLength(CITIES.length);
  });
});

describe('who spoke, for any reader and city', () => {
  it('Tamil reader in Bengaluru: Tamil is theirs, Kannada is the local', () => {
    const base = { languageCode: 'kn-IN' as const, userLanguage: 'ta-IN' as const };
    expect(directionOf({ ...base, speaker: 'user', text: 'எனக்கு ஒரு டீ வேண்டும்' })).toEqual({
      saidLocally: false,
      needsNative: true,
      needsMeaning: false,
    });
    expect(directionOf({ ...base, speaker: 'user', text: 'ಒಂದು ಟೀ ಕೊಡಿ' }).saidLocally).toBe(true);
    const parts = splitSpeakers('நான் ஸ்டேஷன் போகணும். ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?', 'kn-IN', 'ta-IN');
    expect(parts).toEqual([
      { who: 'you', text: 'நான் ஸ்டேஷன் போகணும்.' },
      { who: 'them', text: 'ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?' },
    ]);
    const said = attributeSpokenTurn({
      transcript: 'எனக்கு ஒரு டீ வேண்டும்',
      detectedLanguageCode: 'ta-IN',
      languageCode: 'kn-IN',
      userLanguage: 'ta-IN',
      personYouLines: [],
      cityThemLines: [],
      lastSpeaker: null,
    });
    expect(said).toMatchObject({ kind: 'attributed', who: 'you' });
    const local = attributeSpokenTurn({
      transcript: 'ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?',
      detectedLanguageCode: 'kn-IN',
      languageCode: 'kn-IN',
      userLanguage: 'ta-IN',
      personYouLines: [],
      cityThemLines: [],
      lastSpeaker: null,
    });
    expect(local).toMatchObject({ kind: 'attributed', who: 'them' });
  });

  it('Bengali reader in Mumbai: Bengali is theirs, Marathi is the local', () => {
    const base = { languageCode: 'mr-IN' as const, userLanguage: 'bn-IN' as const };
    expect(directionOf({ ...base, speaker: 'user', text: 'আমি স্টেশনে যাব' }).saidLocally).toBe(false);
    expect(directionOf({ ...base, speaker: 'user', text: 'स्टेशनला जायचं आहे' }).saidLocally).toBe(true);
    expect(splitSpeakers('আমি স্টেশনে যাব। कुठे जायचं आहे?', 'mr-IN', 'bn-IN')).toEqual([
      { who: 'you', text: 'আমি স্টেশনে যাব।' },
      { who: 'them', text: 'कुठे जायचं आहे?' },
    ]);
  });

  it('Marathi reader in Delhi shares a script, so it asks instead of guessing', () => {
    expect(splitSpeakers('मला स्टेशनला जायचं आहे. कहाँ जाना है?', 'hi-IN', 'mr-IN')).toBeNull();
    const asked = attributeSpokenTurn({
      transcript: 'कहाँ जाना है?',
      detectedLanguageCode: 'unknown',
      languageCode: 'hi-IN',
      userLanguage: 'mr-IN',
      personYouLines: [],
      cityThemLines: [],
      lastSpeaker: 'user',
    });
    expect(asked).toMatchObject({ kind: 'ambiguous' });
  });

  it('reads and mends meanings in each reader script', () => {
    expect(isMeaningFor('ஒரு டீ கொடுங்கள்', 'ta-IN')).toBe(true);
    expect(isMeaningFor('One tea', 'ta-IN')).toBe(false);
    expect(isMeaningFor('ஒரு டீ', 'bn-IN')).toBe(false);
    expect(fitsReader('chai please', 'ta-IN')).toBe(true);
    expect(mendMeaning('ஒரு டீ கொடுங்க\u0C95ள்', 'ta-IN')).not.toMatch(/[\u0C80-\u0CFF]/);
    // A Telugu letter slipped into Hindi is put back in Devanagari.
    expect(mendMeaning('एक టी दीजिए', 'hi-IN')).not.toMatch(/[\u0C00-\u0C7F]/);
    expect(mendMeaning('ஒரு டீ கொடுங்க\u0C95ள்', 'ta-IN')).toMatch(/[\u0B80-\u0BFF]/);
  });

  it('answers in the reader language in sample mode', () => {
    const res = mockBridgeTurn({
      speaker: 'local',
      text: 'ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?',
      languageCode: 'kn-IN',
      languageName: 'Kannada',
      city: 'Bengaluru',
      userLanguage: 'ta-IN',
    } as Parameters<typeof mockBridgeTurn>[0]);
    expect(res.meaning).toMatch(letters('ta-IN'));
    expect(res.sound).toMatch(letters('ta-IN'));
  });
});

describe('server prompts ask for the reader language', () => {
  it('names the reader language and script', () => {
    expect(readerLanguage('en-IN')).toBe('simple everyday English');
    expect(readerLanguage('hi-IN')).toMatch(/Hindi in Devanagari/);
    expect(readerLanguage('ta-IN')).toMatch(/Tamil in Tamil script/);
    expect(readerLanguage('od-IN')).toMatch(/Odia in Odia script/);
  });

  it('asks prep packs for a meaning in a third reader language', () => {
    const prompt = buildPrepPackPrompts({
      city: 'Bengaluru',
      languageName: 'Kannada',
      languageCode: 'kn-IN',
      category: 'food',
      topic: 'Tea',
      userLanguage: 'ta-IN',
    } as Parameters<typeof buildPrepPackPrompts>[0]);
    expect(prompt.system).toMatch(/meaningReader: .*Tamil/);
    expect(JSON.stringify(prompt.schema)).toMatch(/meaningReader/);
  });

  it('gives the pretend local the person’s lines and asks for short, consistent replies', () => {
    const req = {
      city: 'Bengaluru',
      languageName: 'Kannada',
      languageCode: 'kn-IN' as const,
      scenario: 'The tea stall',
      localRole: 'tea seller',
      userMessageEnglish: 'How much?',
      userMessage: 'ಎಷ್ಟು?',
      userLanguage: 'ta-IN' as const,
    };
    const lines = personLinesFor(req);
    expect(lines?.length).toBeGreaterThanOrEqual(3);
    expect(lines?.some((l) => /fifteen/i.test(l.meaning ?? ''))).toBe(true);
    const prompt = buildSimulateStrangerPrompts({ ...req, personLines: lines });
    expect(prompt.user).toContain('ಹದಿನೈದು ರೂಪಾಯಿ');
    expect(prompt.user).toMatch(/Fifteen rupees/);
    expect(prompt.system).toMatch(/6 words or fewer/);
    expect(prompt.system).toMatch(/₹15/);
    expect(prompt.system).toMatch(/Tamil in Tamil script/);
    // Lines the app sends win over the starter lines.
    const sent = personLinesFor({ ...req, personLines: [{ who: 'them', native: 'ಇಪ್ಪತ್ತು ರೂಪಾಯಿ', meaning: 'Twenty rupees' }] });
    expect(sent).toEqual([{ who: 'them', native: 'ಇಪ್ಪತ್ತು ರೂಪಾಯಿ', meaning: 'Twenty rupees' }]);
  });

  it('tells the pretend local what the learner said in the local language, with the meaning only as context', () => {
    const prompt = buildSimulateStrangerPrompts({
      city: 'Bengaluru',
      languageName: 'Kannada',
      languageCode: 'kn-IN',
      scenario: 'The tea stall',
      localRole: 'tea seller',
      userMessage: 'ಒಂದು ಟೀ ಕೊಡಿ',
      userMessageEnglish: 'ಒಂದು ಟೀ ಕೊಡಿ',
      userMeaning: 'ஒரு டீ கொடுங்கள்',
      userLanguage: 'ta-IN',
    });
    expect(prompt.user).toContain('The visitor JUST said to you:\nಒಂದು ಟೀ ಕೊಡಿ\n(It means: ஒரு டீ கொடுங்கள்)');
    // Free lines have no separate meaning, and no empty "(It means: )".
    const free = buildSimulateStrangerPrompts({
      city: 'Bengaluru', languageName: 'Kannada', languageCode: 'kn-IN', scenario: 'x', localRole: 'tea seller',
      userMessage: 'One tea please', userMessageEnglish: 'One tea please',
    });
    expect(free.user).not.toContain('It means');
  });
});

describe('lines kept in a practice chat (keptAt)', () => {
  const city = () => createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
  const teaOf = (d: Diary) => d.people!.find((p) => p.kind === 'tea')!.id;

  it('stamps keptAt on an existing starter line, with no try', () => {
    const d = city();
    const tea = teaOf(d);
    const starter = d.lines!.find((l) => l.nativeScript === 'ಒಂದು ಟೀ ಕೊಡಿ' && l.personIds?.includes(tea))!;
    expect(starter.keptAt).toBeUndefined();
    const { diary } = keepSpokenLine(d, tea, { who: 'you', nativeScript: 'ಒಂದು ಟೀ ಕೊಡಿ', meaning: 'One tea, please' }, 'en-IN');
    const kept = diary.lines!.find((l) => l.id === starter.id)!;
    expect(kept.keptAt).toBeTruthy();
    expect(diary.tries ?? []).toEqual(d.tries ?? []);
    expect(everyLine(diary).map((l) => l.id)).toContain(starter.id);
  });

  it('stamps keptAt on a new line, lists it in everyLine, and keeps it through migration', () => {
    const d = city();
    const { diary: withBarber, personId } = addPerson(d, { kind: 'other', label: 'Barber' });
    const { diary } = keepSpokenLine(
      withBarber,
      personId,
      { who: 'you', nativeScript: 'ಕೂದಲು ಸ್ವಲ್ಪ ಕತ್ತರಿಸಿ', meaning: { en: 'Cut the hair a little', ta: 'முடியைக் கொஞ்சம் வெட்டுங்கள்' } },
      'ta-IN'
    );
    const line = diary.lines!.find((l) => l.nativeScript === 'ಕೂದಲು ಸ್ವಲ್ಪ ಕತ್ತರಿಸಿ') as Line;
    expect(line.keptAt).toBeTruthy();
    expect(line.meaning.ta).toBe('முடியைக் கொஞ்சம் வெட்டுங்கள்');
    expect(everyLine(diary).map((l) => l.id)).toContain(line.id);
    expect((diary.tries ?? []).length).toBe((withBarber.tries ?? []).length);
    const moved = moveDiaryAcross(diary).lines!.find((l) => l.id === line.id)!;
    expect(moved.keptAt).toBe(line.keptAt);
    expect(moved.meaning.ta).toBe('முடியைக் கொஞ்சம் வெட்டுங்கள்');
  });
});
