import type { LanguageCode } from '@/types';
import { latinDigit } from '@/lib/script';

/* A wrong fare is the costliest mistake a translation can make, so numbers are compared by rule,
   not by a model. Digits decide. Number words only ever explain a difference away. */

const INDIC_DIGITS =
  /[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/g;

/** Common number words in English and the ten languages. "One" is left out: it is often just "a". */
const NUMBER_WORDS: Array<[number, string]> = [
  [2, 'two दो दोन ಎರಡು ರೆಂಡು ரெண்டு இரண்டு రెండు দুই দুটো രണ്ട് બે ਦੋ ଦୁଇ'],
  [3, 'three तीन ಮೂರು மூணு மூன்று మూడు তিন മൂന്ന് ત્રણ ਤਿੰਨ ତିନି'],
  [4, 'four चार ನಾಲ್ಕು நாலு நான்கு నాలుగు চার നാല് ચાર ਚਾਰ ଚାରି'],
  [5, 'five पांच पाँच पाच ಐದು அஞ்சு ஐந்து ఐదు পাঁচ അഞ്ച് પાંચ ਪੰਜ ପାଞ୍ଚ'],
  [6, 'six छह छः सहा ಆರು ஆறு ఆరు ছয় ആറ് છ ਛੇ ଛଅ'],
  [7, 'seven सात ಏಳು ஏழு ఏడు সাত ഏഴ് સાત ਸੱਤ ସାତ'],
  [8, 'eight आठ ಎಂಟು எட்டு ఎనిమిది আট എട്ട് આઠ ਅੱਠ ଆଠ'],
  [9, 'nine नौ नऊ ಒಂಬತ್ತು ஒன்பது తొమ్మిది নয় ഒമ്പത് નવ ਨੌਂ ନଅ'],
  [10, 'ten दस दहा ಹತ್ತು ಹತ್ತಕ್ಕೆ பத்து పది দশ പത്ത് દસ ਦਸ ଦଶ'],
  [15, 'fifteen पंद्रह पन्द्रह पंधरा ಹದಿನೈದು பதினஞ்சு పదిహేను পনেরো പതിനഞ്ച് પંદર ਪੰਦਰਾਂ ପନ୍ଦର'],
  [20, 'twenty बीस वीस ಇಪ್ಪತ್ತು இருபது ఇరవై কুড়ি বিশ ഇരുപത് વીસ ਵੀਹ କୋଡ଼ିଏ'],
  [30, 'thirty तीस ಮೂವತ್ತು முப்பது ముప్పై ত্রিশ മുപ്പത് ત્રીસ ਤੀਹ ତିରିଶ'],
  [40, 'forty चालीस चाळीस ನಲವತ್ತು நாற்பது நாப்பது నలభై চল্লিশ നാല്പത് ચાલીસ ਚਾਲੀ ଚାଳିଶ'],
  [50, 'fifty पचास पन्नास ಐವತ್ತು ஐம்பது அம்பது యాభై পঞ্চাশ അമ്പത് પચાસ ਪੰਜਾਹ ପଚାଶ'],
  [60, 'sixty साठ ಅರವತ್ತು அறுபது అరవై ষাট അറുപത് સાઠ ਸੱਠ ଷାଠିଏ'],
  [70, 'seventy सत्तर ಎಪ್ಪತ್ತು எழுபது డెబ్బై সত্তর എഴുപത് સિત્તેર ਸੱਤਰ ସତୁରି'],
  [80, 'eighty अस्सी ऐंशी ಎಂಬತ್ತು எண்பது ఎనభై আশি എൺപത് એંસી ਅੱਸੀ ଅଶୀ'],
  [90, 'ninety नब्बे नव्वद ತೊಂಬತ್ತು தொண்ணூறு తొంభై নব্বই തൊണ്ണൂറ് નેવું ਨੱਬੇ ନବେ'],
  [100, 'hundred सौ शंभर ನೂರು ನೂರಾ ನೂರ நூறு நூத்தி వంద నూట একশো একশ শো നൂറ് സോ സൗ સો ਸੌ ଶହେ'],
  [1000, 'thousand हज़ार हजार ಸಾವಿರ ஆயிரம் వెయ్యి হাজার ആയിരം હજાર ਹਜ਼ਾਰ ହଜାର'],
  [100000, 'lakh लाख ಲಕ್ಷ லட்சம் లక్ష লাখ ലക്ഷം લાખ ਲੱਖ ଲକ୍ଷ'],
  // Halves and dozens: seen, but never worked out.
  [NaN, 'half dozen eleven twelve thirteen fourteen sixteen seventeen eighteen nineteen आधा डेढ़ ढाई सवा साढ़े दीड ಅರ್ಧ ಒಂದೂವರೆ அரை అర ਅੱਧਾ ਡੇਢ દોઢ দেড় ആര ଅଧା ଦେଢ଼'],
];

const strip = (word: string) => word.normalize('NFC').replace(/[\u200c\u200d]/g, '');
const WORD_VALUES = new Map(
  NUMBER_WORDS.flatMap(([value, words]) => words.split(' ').map((word) => [strip(word), value] as const))
);
const LONG_WORDS = [...WORD_VALUES].filter(([word]) => word.length >= 4 && !/^[a-z]/.test(word));

/** What a single number word is worth. NaN: it is a number, but not one we can work out. */
export function numberWordValue(word: string): number | undefined {
  const clean = strip(word.toLowerCase());
  if (WORD_VALUES.has(clean)) return WORD_VALUES.get(clean);
  // Endings are added to the word itself: ఎనిమిదికి is "at eight".
  const stem = LONG_WORDS.find(([known]) => clean.startsWith(known));
  return stem ? (clean.length - stem[0].length <= 3 ? stem[1] : NaN) : undefined;
}

const ONE: Record<LanguageCode, string> = {
  'kn-IN': 'ಒಂದು', 'ta-IN': 'ஒரு', 'te-IN': 'ఒక', 'mr-IN': 'एक', 'hi-IN': 'एक',
  'bn-IN': 'একটা', 'ml-IN': 'ഒരു', 'gu-IN': 'એક', 'pa-IN': 'ਇੱਕ', 'od-IN': 'ଗୋଟିଏ',
};
const ONE_WORDS = new Set([...Object.values(ONE), 'one', 'ஒண்ணு', 'ఒకటి', 'ഒന്ന്', 'এক', 'ਇਕ', 'ଏକ'].map(strip));

export const isOne = (word: string) => ONE_WORDS.has(strip(word.toLowerCase()));

/**
 * Saaras writes "ondu tea" as "1 tea". Someone learning the line needs the word, so a 1 that counts
 * the word after it is put back. Prices, times and longer numbers stay in digits.
 */
export function wordForOne(line: string, language: LanguageCode): string {
  return line.replace(/(^|\s)1(?=\s+\p{L})/gu, (whole, space: string, at: number) =>
    /[\p{Nd}₹][.,:]?$/u.test(line.slice(0, at)) ? whole : `${space}${ONE[language]}`
  );
}

export interface NumbersIn {
  digits: string[];
  words: number[];
}

/** Numbers in a line, in order, as plain digits: "₹1,50,000" is "150000" and "೧೫" is "15". */
export function numbersIn(text: string): NumbersIn {
  const clean = text
    .normalize('NFC')
    .replace(INDIC_DIGITS, latinDigit)
    .replace(/(\d),(?=\d{2,3}(?!\d)|\d{2},)/g, '$1');
  const tokens = clean.match(/\d+(?:[.:]\d+)*|[\p{L}\p{M}\u200c\u200d]+/gu) ?? [];

  const digits: string[] = [];
  const words: number[] = [];
  let run: number[] = [];
  const endRun = () => {
    if (run.length === 0) return;
    words.push(
      run.reduce((sum, value) => (value >= 100 ? (sum % value || 1) * value + (sum - (sum % value)) : sum + value), 0)
    );
    run = [];
  };

  tokens.forEach((token) => {
    if (/^\d/.test(token)) {
      endRun();
      digits.push(token.replace(/:/g, '.').replace(/\.0+$/, '').replace(/^0+(?=\d)/, ''));
      return;
    }
    const value = numberWordValue(token);
    if (value === undefined) endRun();
    else run.push(value);
  });
  endRun();
  return { digits, words };
}

function leftOver<T>(mine: T[], theirs: T[]): T[] {
  const rest = [...theirs];
  return mine.filter((item) => {
    const at = rest.findIndex((other) => Object.is(other, item));
    if (at < 0) return true;
    rest.splice(at, 1);
    return false;
  });
}

/**
 * The numbers to ask about when what was heard and its translation disagree: [heard, translated].
 * Empty when they agree, or when a number may simply be written as a word on one side.
 */
export function unsureNumbers(heard: string, translated: string): string[] {
  const a = numbersIn(heard);
  const b = numbersIn(translated);
  // The same phone number, grouped differently.
  if (a.digits.join('').replace(/\D/g, '') === b.digits.join('').replace(/\D/g, '')) return [];

  const digitsA = leftOver(a.digits, b.digits);
  const digitsB = leftOver(b.digits, a.digits);
  const wordsA = leftOver(a.words, b.words);
  const wordsB = leftOver(b.words, a.words);
  const heardOnly = leftOver(digitsA, wordsB.map(String));
  const translatedOnly = leftOver(digitsB, wordsA.map(String));
  if (heardOnly.length === 0 || translatedOnly.length === 0) return [];

  const explained = (words: number[], digits: string[]) => words.every((word) => digits.includes(String(word)));
  if (!explained(wordsA, digitsB) || !explained(wordsB, digitsA)) return [];
  return [heardOnly[0], translatedOnly[0]];
}
