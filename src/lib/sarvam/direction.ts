import type { BridgeTurnRequest, LanguageCode, UserLanguage } from '@/types';

const SCRIPT: Record<LanguageCode, RegExp> = {
  'kn-IN': /[\u0C80-\u0CFF]/,
  'ta-IN': /[\u0B80-\u0BFF]/,
  'mr-IN': /[\u0900-\u097F]/,
  'te-IN': /[\u0C00-\u0C7F]/,
  'hi-IN': /[\u0900-\u097F]/,
  'bn-IN': /[\u0980-\u09FF]/,
  'ml-IN': /[\u0D00-\u0D7F]/,
  'gu-IN': /[\u0A80-\u0AFF]/,
  'pa-IN': /[\u0A00-\u0A7F]/,
  'od-IN': /[\u0B00-\u0B7F]/,
};
const ANY_INDIC = /[\u0900-\u0D7F]/;
const DEVANAGARI = /[\u0900-\u097F]/;
const ANY_LETTER = /\p{L}/u;

/** Written in the local script, or with nothing in it to write, such as "₹15". */
export const inLocalScript = (text: string, lang: LanguageCode): boolean =>
  SCRIPT[lang].test(text) || (Boolean(text.trim()) && !ANY_LETTER.test(text));

/**
 * The model sometimes slips a letter of another Indian script into a Hindi word, as in "इഡ്ली".
 * Unicode lays these scripts out alike, so the letter's place gives the Hindi one. Mostly foreign
 * text is not a slip, and is left alone.
 */
export function mendMeaning(text: string, user: UserLanguage): string {
  if (user !== 'hi-IN') return text;
  const stray = text.match(/[\u0980-\u0D7F]/g)?.length ?? 0;
  const hindi = text.match(/[\u0900-\u097F]/g)?.length ?? 0;
  if (!stray || stray * 3 > hindi) return text;
  return text.replace(/[\u0980-\u0D7F]/g, (letter) => String.fromCharCode(0x0900 + (letter.charCodeAt(0) % 0x80)));
}

/** Can this user read it? A Hindi speaker may well write Hindi in Latin letters. */
export function fitsReader(text: string, user: UserLanguage): boolean {
  if (!text.trim()) return false;
  if (user === 'en-IN') return !ANY_INDIC.test(text);
  return !ANY_INDIC.test(text.replace(new RegExp(DEVANAGARI, 'g'), ''));
}

/** A meaning written for this reader. Stricter than `fitsReader`: Hindi has to be in Devanagari. */
export const isMeaningFor = (text: string, user: UserLanguage): boolean =>
  fitsReader(text, user) && (user === 'en-IN' || DEVANAGARI.test(text) || !ANY_LETTER.test(text));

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
  // Marathi and Hindi share a script. A Hindi reader's own words in it are Hindi.
  const ownWords = user === 'hi-IN' && DEVANAGARI.test(text);
  const saidLocally = req.speaker === 'local' || (local && !ownWords);

  if (lang === 'hi-IN' && user === 'hi-IN' && local) {
    return { saidLocally, needsNative: false, needsMeaning: false };
  }
  return saidLocally
    ? { saidLocally, needsNative: !local, needsMeaning: true }
    : { saidLocally, needsNative: true, needsMeaning: !fitsReader(text, user) };
}
