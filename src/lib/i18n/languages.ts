import type { Bi, BiKey, LanguageCode, UserLanguage } from '@/types';

/*
 * The languages a learner can read the app in: English, and every Indian language Sartha teaches.
 * Order is the order of the "You read" list, and the order of 11-tuples such as LINE_STATES
 * (index 0 = English, 1 = Hindi, as the older [en, hi] pairs were).
 */

export interface ReaderLanguage {
  code: UserLanguage;
  /** Key in a `Bi`. */
  key: BiKey;
  /** The language's name in its own script, as the picker shows it. */
  own: string;
  /** The English name, for prompts and logs. */
  english: string;
  /** BCP 47 base tag for `lang` attributes (Odia is `or`). Also the reader's curl. */
  tag: 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'mr' | 'bn' | 'ml' | 'gu' | 'pa' | 'or';
  /** ISO 15924 script code, for sound lines: `kn-Taml` is Kannada written in Tamil letters. */
  script: 'Latn' | 'Deva' | 'Knda' | 'Taml' | 'Telu' | 'Beng' | 'Mlym' | 'Gujr' | 'Guru' | 'Orya';
}

export const READER_LANGUAGES: readonly ReaderLanguage[] = [
  { code: 'en-IN', key: 'en', own: 'English', english: 'English', tag: 'en', script: 'Latn' },
  { code: 'hi-IN', key: 'hi', own: 'हिन्दी', english: 'Hindi', tag: 'hi', script: 'Deva' },
  { code: 'kn-IN', key: 'kn', own: 'ಕನ್ನಡ', english: 'Kannada', tag: 'kn', script: 'Knda' },
  { code: 'ta-IN', key: 'ta', own: 'தமிழ்', english: 'Tamil', tag: 'ta', script: 'Taml' },
  { code: 'te-IN', key: 'te', own: 'తెలుగు', english: 'Telugu', tag: 'te', script: 'Telu' },
  { code: 'mr-IN', key: 'mr', own: 'मराठी', english: 'Marathi', tag: 'mr', script: 'Deva' },
  { code: 'bn-IN', key: 'bn', own: 'বাংলা', english: 'Bengali', tag: 'bn', script: 'Beng' },
  { code: 'ml-IN', key: 'ml', own: 'മലയാളം', english: 'Malayalam', tag: 'ml', script: 'Mlym' },
  { code: 'gu-IN', key: 'gu', own: 'ગુજરાતી', english: 'Gujarati', tag: 'gu', script: 'Gujr' },
  { code: 'pa-IN', key: 'pa', own: 'ਪੰਜਾਬੀ', english: 'Punjabi', tag: 'pa', script: 'Guru' },
  { code: 'od-IN', key: 'od', own: 'ଓଡ଼ିଆ', english: 'Odia', tag: 'or', script: 'Orya' },
];

export const BI_KEYS: readonly BiKey[] = READER_LANGUAGES.map((l) => l.key);
export const USER_LANGUAGES: readonly UserLanguage[] = READER_LANGUAGES.map((l) => l.code);

const BY_CODE = new Map<string, ReaderLanguage>(READER_LANGUAGES.map((l) => [l.code, l]));
const BY_KEY = new Map<string, ReaderLanguage>(READER_LANGUAGES.map((l) => [l.key, l]));

export function isUserLanguage(value: unknown): value is UserLanguage {
  return typeof value === 'string' && BY_CODE.has(value);
}

export const readerOf = (user: UserLanguage): ReaderLanguage => BY_CODE.get(user) ?? READER_LANGUAGES[0];

/** 'ta-IN' -> 'ta'. Unknown values read as English. */
export const biKey = (user: UserLanguage): BiKey => readerOf(user).key;
/** 'ta' -> 'ta-IN'. */
export const userOfKey = (key: BiKey): UserLanguage => BY_KEY.get(key)?.code ?? 'en-IN';
/** Index into an 11-tuple ordered as READER_LANGUAGES (0 = English, 1 = Hindi). */
export const readerIndex = (user: UserLanguage): number => Math.max(0, READER_LANGUAGES.findIndex((l) => l.code === user));
/** The `lang` attribute (and curl) for text in the reader's language. */
export const readerTag = (user: UserLanguage) => readerOf(user).tag;
/** True for readers who read Devanagari (Hindi and Marathi). */
export const readsDevanagari = (user: UserLanguage) => readerOf(user).script === 'Deva';

/** The language a city speaks is the reader's own language (a Tamil reader in Chennai). */
export const sameLanguage = (user: UserLanguage, city: LanguageCode) => user === city;

/** Text in this reader's language: reader -> English -> Hindi -> any other language -> ''. Never undefined. */
export function pickBi(text: Bi | undefined | null, user: UserLanguage): string {
  if (!text) return '';
  const own = text[biKey(user)]?.trim();
  if (own) return own;
  if (text.en?.trim()) return text.en.trim();
  if (text.hi?.trim()) return text.hi.trim();
  for (const key of BI_KEYS) {
    const value = text[key]?.trim();
    if (value) return value;
  }
  return '';
}

/** True when the Bi has any non-blank text. */
export const hasAnyBi = (text: Bi | undefined | null): boolean => Boolean(text && BI_KEYS.some((k) => text[k]?.trim()));

/** The first reader whose text is stored (English first, then Hindi, then the rest). */
export function firstStoredReader(text: Bi | undefined | null): UserLanguage {
  const key = BI_KEYS.find((k) => text?.[k]?.trim());
  return key ? userOfKey(key) : 'en-IN';
}

/** Builds a Bi from an 11-tuple ordered as READER_LANGUAGES. Empty strings are left out. */
export function biFromTuple(values: readonly string[]): Bi {
  const out: Bi = {};
  BI_KEYS.forEach((key, i) => {
    if (values[i]) out[key] = values[i];
  });
  return out;
}

/** Letters of each script, by ISO 15924 code. */
export const SCRIPT_LETTERS: Record<ReaderLanguage['script'], RegExp> = {
  Latn: /[A-Za-z]/,
  Deva: /[\u0900-\u0963\u0966-\u097F]/,
  Beng: /[\u0980-\u09FF]/,
  Guru: /[\u0A00-\u0A7F]/,
  Gujr: /[\u0A80-\u0AFF]/,
  Orya: /[\u0B00-\u0B7F]/,
  Taml: /[\u0B80-\u0BFF]/,
  Telu: /[\u0C00-\u0C7F]/,
  Knda: /[\u0C80-\u0CFF]/,
  Mlym: /[\u0D00-\u0D7F]/,
};

/** The script a language is written in. */
export const scriptOfLanguage = (code: UserLanguage) => readerOf(code).script;

/** True when the text has letters of this reader's script. */
export const inReaderScript = (text: string, user: UserLanguage): boolean => SCRIPT_LETTERS[readerOf(user).script].test(text);

/** The script most of the text's letters are in, or undefined when it has none. */
export function mainScript(text: string): ReaderLanguage['script'] | undefined {
  const counts = new Map<ReaderLanguage['script'], number>();
  for (const char of text) {
    for (const [script, pattern] of Object.entries(SCRIPT_LETTERS) as Array<[ReaderLanguage['script'], RegExp]>) {
      if (pattern.test(char)) counts.set(script, (counts.get(script) ?? 0) + 1);
    }
  }
  let best: ReaderLanguage['script'] | undefined;
  let most = 0;
  counts.forEach((n, script) => {
    if (n > most) {
      most = n;
      best = script;
    }
  });
  return best;
}
