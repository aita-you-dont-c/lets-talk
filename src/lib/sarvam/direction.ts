import type { BridgeTurnRequest, LanguageCode, UserLanguage } from '@/types';
import { readerOf, SCRIPT_LETTERS } from '@/lib/i18n/languages';

/** Letters of each language's script. The danda (।) is left out: Bengali, Odia and others use it too. */
const SCRIPT: Record<LanguageCode, RegExp> = {
  'kn-IN': /[\u0C80-\u0CFF]/,
  'ta-IN': /[\u0B80-\u0BFF]/,
  'mr-IN': /[\u0900-\u0963\u0966-\u097F]/,
  'te-IN': /[\u0C00-\u0C7F]/,
  'hi-IN': /[\u0900-\u0963\u0966-\u097F]/,
  'bn-IN': /[\u0980-\u09FF]/,
  'ml-IN': /[\u0D00-\u0D7F]/,
  'gu-IN': /[\u0A80-\u0AFF]/,
  'pa-IN': /[\u0A00-\u0A7F]/,
  'od-IN': /[\u0B00-\u0B7F]/,
};
const ANY_INDIC = /[\u0900-\u0D7F]/;
const ANY_LETTER = /\p{L}/u;

/** Written in the local script, or with nothing in it to write, such as "₹15". */
export const inLocalScript = (text: string, lang: LanguageCode): boolean =>
  SCRIPT[lang].test(text) || (Boolean(text.trim()) && !ANY_LETTER.test(text));

/** The letters of the script this reader reads (Latin for English). */
export const readerLetters = (user: UserLanguage): RegExp => SCRIPT_LETTERS[readerOf(user).script];

const BLOCK_BASE: Partial<Record<string, number>> = {
  Deva: 0x0900, Beng: 0x0980, Guru: 0x0a00, Gujr: 0x0a80, Orya: 0x0b00, Taml: 0x0b80, Telu: 0x0c00, Knda: 0x0c80, Mlym: 0x0d00,
};

/**
 * The model sometimes slips a letter of another Indian script into a word, as in "इഡ്ली" for a Hindi reader.
 * Unicode lays these scripts out alike, so the letter's place gives the reader's one. Mostly foreign
 * text is not a slip, and is left alone. English readers' text is never changed.
 */
export function mendMeaning(text: string, user: UserLanguage): string {
  const base = BLOCK_BASE[readerOf(user).script];
  if (base === undefined) return text;
  const isOwn = (code: number) => code >= base && code < base + 0x80;
  const letters = [...text].map((c) => c.codePointAt(0) ?? 0).filter((code) => code >= 0x0900 && code <= 0x0d7f);
  const stray = letters.filter((code) => !isOwn(code)).length;
  const own = letters.length - stray;
  if (!stray || stray * 3 > own) return text;
  return text.replace(/[\u0900-\u0D7F]/g, (letter) => {
    const code = letter.charCodeAt(0);
    return isOwn(code) ? letter : String.fromCharCode(base + (code % 0x80));
  });
}

/** Can this user read it? A Hindi (or Tamil…) speaker may well write their language in Latin letters. */
export function fitsReader(text: string, user: UserLanguage): boolean {
  if (!text.trim()) return false;
  if (user === 'en-IN') return !ANY_INDIC.test(text);
  return !ANY_INDIC.test(text.replace(new RegExp(readerLetters(user), 'g'), ''));
}

/** A meaning written for this reader. Stricter than `fitsReader`: a Hindi meaning has to be in Devanagari, a Tamil one in Tamil. */
export const isMeaningFor = (text: string, user: UserLanguage): boolean =>
  fitsReader(text, user) && (user === 'en-IN' || readerLetters(user).test(text) || !ANY_LETTER.test(text));

export interface Direction {
  /** Said in the local language, by the local or by a user trying it out. */
  saidLocally: boolean;
  /** We have to work out the line in the local script. */
  needsNative: boolean;
  /** We have to work out what it means in the user's language. */
  needsMeaning: boolean;
}

/** What has to be worked out for this turn, so nothing else is asked of the model. */
export function directionOf(req: Pick<BridgeTurnRequest, 'speaker' | 'text' | 'languageCode' | 'userLanguage'>): Direction {
  const user = req.userLanguage ?? 'en-IN';
  const { text, languageCode: lang } = req;
  const local = SCRIPT[lang].test(text);
  // Words in the reader's own script are the reader's: a Tamil reader in Bengaluru writes Tamil, Kannada is
  // the local's. Marathi and Hindi share a script, so a Hindi reader's Devanagari in Mumbai is Hindi.
  const ownWords = user !== 'en-IN' && readerLetters(user).test(text);
  const saidLocally = req.speaker === 'local' || (local && !ownWords);

  // Reading the city's own language: nothing to work out.
  if (lang === user && local) {
    return { saidLocally, needsNative: false, needsMeaning: false };
  }
  return saidLocally
    ? { saidLocally, needsNative: !local, needsMeaning: true }
    : { saidLocally, needsNative: true, needsMeaning: !fitsReader(text, user) };
}
