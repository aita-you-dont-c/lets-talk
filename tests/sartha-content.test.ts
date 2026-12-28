import { describe, expect, it } from 'vitest';
import { LOCAL, type LocalText } from '@/lib/content/local';
import { CITIES, KINDS, LANGUAGES } from '@/lib/content/people';
import { ANYONE, STARTERS, type StarterLine } from '@/lib/content/starters';
import { CITY_PRESETS } from '@/lib/storage/seed';
import type { LanguageCode } from '@/types/diary';

const SCRIPT: Record<LanguageCode, string> = {
  'kn-IN': '\\u0C80-\\u0CFF',
  'ta-IN': '\\u0B80-\\u0BFF',
  'mr-IN': '\\u0900-\\u097F',
  'te-IN': '\\u0C00-\\u0C7F',
  'hi-IN': '\\u0900-\\u097F',
  'bn-IN': '\\u0980-\\u09FF',
  'ml-IN': '\\u0D00-\\u0D7F',
  'gu-IN': '\\u0A80-\\u0AFF',
  'pa-IN': '\\u0A00-\\u0A7F',
  'od-IN': '\\u0B00-\\u0B7F',
};
const CODES = Object.keys(SCRIPT) as LanguageCode[];

// Also allowed: Latin loan names, digits, punctuation, joiners and the shared danda.
const onlyScript = (code: LanguageCode) =>
  new RegExp(`^[${SCRIPT[code]}\\u0964\\u0965\\u200C\\u200DA-Za-z0-9\\s.,?!’'₹-]+$`);
const hasScript = (code: LanguageCode) => new RegExp(`[${SCRIPT[code]}]`);

function checkLine(code: LanguageCode, line: StarterLine) {
  expect(line.native).toMatch(onlyScript(code));
  expect(line.native).toMatch(hasScript(code));
  expect(line.sound.en).toMatch(/^[A-Za-z ,?-]+$/);
  expect(line.sound.hi).toMatch(onlyScript('hi-IN'));
  expect(line.sound.hi).toMatch(hasScript('hi-IN'));
  expect(line.meaning.en).toMatch(/^[A-Za-z ’,?]+$/);
  expect(line.meaning.hi).toMatch(onlyScript('hi-IN'));
  if (code === 'hi-IN' || code === 'mr-IN') expect(line.sound.hi).toBe(line.native);
}

function checkUnique(lines: StarterLine[]) {
  const natives = lines.map((l) => l.native);
  expect(new Set(natives).size).toBe(natives.length);
}

describe('built-in words', () => {
  it('covers exactly the ten languages everywhere', () => {
    for (const table of [STARTERS, ANYONE, LOCAL, LANGUAGES]) {
      expect(Object.keys(table).sort()).toEqual([...CODES].sort());
    }
  });

  it.each(CODES)('%s: starter people and lines', (code) => {
    const people = STARTERS[code];
    expect(people.map((p) => p.kind)).toEqual([
      'tea',
      'auto',
      code === 'ta-IN' ? 'food' : 'veg',
      'landlord',
    ]);
    for (const person of people) {
      expect(person.lines.length).toBeGreaterThanOrEqual(3);
      person.lines.forEach((l) => checkLine(code, l));
      checkUnique(person.lines);
    }
    const [first, second] = people[0].lines;
    expect(first).toMatchObject({ who: 'you', meaning: { en: 'One tea, please' } });
    expect(second).toMatchObject({ who: 'them', meaning: { en: 'Shall I add sugar?' } });
  });

  it.each(CODES)('%s: lines for anyone', (code) => {
    expect(ANYONE[code].map((l) => l.meaning.en)).toEqual([
      'Hello',
      'A little slowly, please',
      'I don’t know',
      'Thank you',
    ]);
    ANYONE[code].forEach((l) => {
      expect(l.who).toBe('you');
      checkLine(code, l);
    });
    checkUnique(ANYONE[code]);
  });

  it.each(CODES)('%s: what the local reads or hears', (code) => {
    const keys: (keyof LocalText)[] = [
      'translates', 'speak', 'safe', 'wait', 'again', 'bye', 'yes', 'no', 'number', 'type', 'intro',
    ];
    expect(Object.keys(LOCAL[code]).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(LOCAL[code][key]).toMatch(onlyScript(code));
      expect(LOCAL[code][key]).toMatch(hasScript(code));
    }
    expect(LOCAL[code].translates.length).toBeLessThanOrEqual(42);
  });
});

describe('people, languages and cities', () => {
  it('names every kind in English and Hindi', () => {
    expect(KINDS.anyone.name.en).toBe('Anyone');
    for (const text of Object.values(KINDS)) {
      for (const value of [text.name, text.they, text.pretend]) {
        expect(value.en).toBeTruthy();
        expect(value.hi).toMatch(hasScript('hi-IN'));
      }
      expect(typeof text.where.en).toBe('string');
      expect(typeof text.where.hi).toBe('string');
      expect(Boolean(text.where.en)).toBe(Boolean(text.where.hi));
    }
  });

  it('gives each language its own tag', () => {
    expect(LANGUAGES['od-IN'].scriptTag).toBe('or');
    expect(LANGUAGES['kn-IN'].yours).toMatchObject({ en: 'Your Kannada', hi: 'आपकी कन्नड़' });
    // Every reader language has its own "Your Kannada".
    expect(Object.keys(LANGUAGES['kn-IN'].yours).length).toBeGreaterThanOrEqual(11);
    expect(new Set(CODES.map((c) => LANGUAGES[c].scriptTag)).size).toBe(CODES.length);
  });

  it('keeps every preset city, with unique ids', () => {
    const byId = new Map(CITIES.map((c) => [c.id, c]));
    expect(byId.size).toBe(CITIES.length);
    expect(CITY_PRESETS).toHaveLength(10);
    for (const preset of CITY_PRESETS) {
      expect(byId.get(preset.id)).toMatchObject({
        name: { en: preset.city },
        region: preset.stateRegion,
        languageCode: preset.languageCode,
      });
    }
    for (const c of CITIES) expect(c.name.hi).toMatch(hasScript('hi-IN'));
  });
});
