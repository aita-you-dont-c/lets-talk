import type { LanguageCode, UserLanguage } from '@/types';

/* How a line in an Indian script sounds, written for someone who reads English, Hindi or any other Indian script.
   Easy to say comes first: no diacritics, and nothing a scholar would sign off.

   Every Indic block in Unicode is laid out like Devanagari, so a word becomes Devanagari letters by
   an offset. Each language then has its own say (Tamil voicing, Bengali "o", dropped last vowels),
   and the result is written out in Latin letters or in Devanagari. */

interface Consonant {
  kind: 'c';
  /** Devanagari letter, with a nukta if it has one. */
  dev: string;
  /** Latin spelling, when it is not the usual one for `dev`. */
  latin?: string;
  /** Malayalam's own letters for a consonant with no vowel. */
  chillu?: boolean;
}

interface Vowel {
  kind: 'v';
  key: VowelKey;
  /** The "a" every bare consonant carries. */
  inherent?: boolean;
  /** Written but not said. */
  silent?: boolean;
  /** Short e or o, which Kannada, Tamil, Telugu and Malayalam write apart from the long one. */
  short?: boolean;
}

interface Nasal {
  kind: 'n';
  /** Chandrabindu, a lighter sound than anusvara. */
  light?: boolean;
}

type Sound = Consonant | Vowel | Nasal | { kind: 'h' };
type VowelKey = 'a' | 'aa' | 'i' | 'ii' | 'u' | 'uu' | 'ri' | 'e' | 'ai' | 'o' | 'au' | 'oo' | 'ae';

const BLOCKS: Array<{ base: number; lang: LanguageCode }> = [
  { base: 0x0900, lang: 'hi-IN' },
  { base: 0x0980, lang: 'bn-IN' },
  { base: 0x0a00, lang: 'pa-IN' },
  { base: 0x0a80, lang: 'gu-IN' },
  { base: 0x0b00, lang: 'od-IN' },
  { base: 0x0b80, lang: 'ta-IN' },
  { base: 0x0c00, lang: 'te-IN' },
  { base: 0x0c80, lang: 'kn-IN' },
  { base: 0x0d00, lang: 'ml-IN' },
];

const SOUTHERN = new Set<LanguageCode>(['kn-IN', 'te-IN', 'ml-IN', 'ta-IN']);
/** Languages that drop the "a" at the end of a word, and between two syllables. */
const DROPS_A = new Set<LanguageCode>(['hi-IN', 'mr-IN', 'pa-IN', 'gu-IN', 'bn-IN']);

/** Offsets within a block. Letters and signs share a key. */
const VOWEL_LETTERS: Record<number, VowelKey> = {
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ii', 0x09: 'u', 0x0a: 'uu', 0x0b: 'ri',
  0x0d: 'ae', 0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'oo', 0x12: 'o', 0x13: 'o', 0x14: 'au',
};
const VOWEL_SIGNS: Record<number, VowelKey> = {
  0x3e: 'aa', 0x3f: 'i', 0x40: 'ii', 0x41: 'u', 0x42: 'uu', 0x43: 'ri', 0x45: 'ae',
  0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'oo', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au', 0x57: 'au',
};
/** Offsets of the short e and o, letters and signs. Their keys above are the long vowel's. */
const SHORT_VOWELS = new Set([0x0e, 0x12, 0x46, 0x4a]);
/** Devanagari's short e and o (ऎ ऒ ॆ ॊ), used only on the way to a script that has them. */
const DEV_SHORT_LETTER: Partial<Record<VowelKey, string>> = { e: '\u090e', o: '\u0912' };
const DEV_SHORT_SIGN: Partial<Record<VowelKey, string>> = { e: '\u0946', o: '\u094a' };
const MALAYALAM_CHILLU: Record<number, string> = {
  0x7a: 'ण', 0x7b: 'न', 0x7c: 'र', 0x7d: 'ल', 0x7e: 'ळ', 0x7f: 'क',
};

const DEV_LETTER: Record<VowelKey, string> = {
  a: 'अ', aa: 'आ', i: 'इ', ii: 'ई', u: 'उ', uu: 'ऊ', ri: 'ऋ', e: 'ए', ai: 'ऐ', o: 'ओ', au: 'औ', oo: 'ऑ', ae: 'ऍ',
};
const DEV_SIGN: Record<VowelKey, string> = {
  a: '', aa: 'ा', i: 'ि', ii: 'ी', u: 'ु', uu: 'ू', ri: 'ृ', e: 'े', ai: 'ै', o: 'ो', au: 'ौ', oo: 'ॉ', ae: 'ॅ',
};

const LATIN_CONSONANT: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'ny',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', ऩ: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ऱ: 'r', ल: 'l', ळ: 'l', ऴ: 'zh', व: 'v',
  श: 'sh', ष: 'sh', स: 's', ह: 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'झ़': 'zh', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f',
};

/** English words people say in every city: [our spelling of the sound, English, Hindi]. */
const LOANWORDS: Array<[keys: string, latin: string, dev: string]> = [
  ['ti', 'tea', 'टी'],
  ['chay', 'chai', 'चाय'],
  ['kofi kafi kophi kaphi', 'coffee', 'कॉफ़ी'],
  ['mitar mitara', 'meter', 'मीटर'],
  ['oto ato', 'auto', 'ऑटो'],
  ['metro', 'metro', 'मेट्रो'],
  ['steshan steshon stesan steshanu sdeshan shtesana sateshan', 'station', 'स्टेशन'],
  ['fon phon pon', 'phone', 'फ़ोन'],
  ['parsel parsal', 'parcel', 'पार्सल'],
  ['ekstra', 'extra', 'एक्स्ट्रा'],
  ['tiket tikat tikatu', 'ticket', 'टिकट'],
  ['token tokan', 'token', 'टोकन'],
  ['filtar fildar philtar piltar pildar', 'filter', 'फ़िल्टर'],
  ['kating', 'cutting', 'कटिंग'],
  ['mils', 'meals', 'मील्स'],
  ['bil', 'bill', 'बिल'],
  ['kaish kyash', 'cash', 'कैश'],
  ['kard', 'card', 'कार्ड'],
  ['get', 'gate', 'गेट'],
  ['rod', 'road', 'रोड'],
  ['strit', 'street', 'स्ट्रीट'],
  ['signal', 'signal', 'सिग्नल'],
  ['stop stap', 'stop', 'स्टॉप'],
  ['nambar', 'number', 'नंबर'],
  ['minit minut', 'minute', 'मिनट'],
  ['lift', 'lift', 'लिफ़्ट'],
  ['plet', 'plate', 'प्लेट'],
  ['hotel hotal', 'hotel', 'होटल'],
  ['market markat', 'market', 'मार्केट'],
  ['sar', 'sir', 'सर'],
  ['medam maidam myadam', 'madam', 'मैडम'],
  ['hils', 'hills', 'हिल्स'],
  ['sektar saiktar', 'sector', 'सेक्टर'],
  ['bot botu', 'boat', 'बोट'],
  ['jeti', 'jetty', 'जेटी'],
  ['fort fortu phort', 'Fort', 'फ़ोर्ट'],
  ['biskat bisket', 'biscuit', 'बिस्कुट'],
  ['majestik mejestik', 'Majestic', 'मेजेस्टिक'],
];
const LOAN_BY_KEY = new Map(
  LOANWORDS.flatMap(([keys, latin, dev]) => keys.split(' ').map((key) => [key, [latin, dev] as const]))
);

/** Words the rules get wrong, because people say them differently from how they are written. */
const WORDS: Partial<Record<LanguageCode, Record<string, readonly [string, string]>>> = {
  'ta-IN': {
    சரி: ['seri', 'सेरि'],
    குறைங்க: ['korainga', 'कोरैंगा'],
    மயிலாப்பூர்: ['Mylapore', 'मयिलापूर'],
    காபி: ['kaapi', 'कापि'],
    பஸ்: ['bus', 'बस'],
  },
  'kn-IN': { ಕಾಫಿ: ['kaapi', 'कापि'], ಬಸ್: ['bus', 'बस'] },
  'te-IN': { బస్: ['bus', 'बस'] },
  'ml-IN': { ബസ്: ['bus', 'बस'] },
  'hi-IN': { यह: ['yeh', 'यह'], वह: ['woh', 'वह'] },
  'bn-IN': {
    কত: ['koto', 'कोतो'], এত: ['eto', 'एतो'], যত: ['joto', 'जोतो'], তত: ['toto', 'तोतो'], মত: ['moto', 'मोतो'],
    বড়: ['boro', 'बोड़ो'], ছোট: ['chhoto', 'छोटो'], ভাল: ['bhalo', 'भालो'], একশ: ['eksho', 'एकशो'],
    হব: ['hobo', 'होबो'], দেব: ['debo', 'देबो'], যাব: ['jaabo', 'जाबो'], গেল: ['gelo', 'गेलो'], ছিল: ['chhilo', 'छिलो'],
    হ্যাঁ: ['hyaan', 'ह्याँ'],
  },
};

/** Places written with a capital. The rest of the word follows the rules. */
const PLACES =
  /^(koramangala|indiraanagara|bengalooru|jayanagara|malleshvara|dharavi|daadar|mumbai|chennai|haidaraabaad|dilli|kolkaataa|kocchi)/;

/** Endings people hear as added on, as in "HSR-ge". */
const ENDINGS = /^(ge|ke|kke|nalli|na|annu|inda|ki|ku|ni|lo|nu|kku|la|il|ukku)$/;

/** Indic letters and joiners, without digits or the danda, which is punctuation. */
const LETTERS = '\\u0900-\\u0963\\u0970-\\u0D7F\\u200c\\u200d';
const PIECES = new RegExp(`[${LETTERS}]+|[^${LETTERS}]+`, 'g');
const HAS_LETTERS = new RegExp(`[${LETTERS}]`);

function blockOf(char: string) {
  const code = char.codePointAt(0) ?? 0;
  return BLOCKS.find(({ base }) => code >= base && code < base + 0x80);
}

const isC = (sound: Sound | undefined): sound is Consonant => sound?.kind === 'c';
const isV = (sound: Sound | undefined): sound is Vowel => sound?.kind === 'v';
const con = (dev: string, latin?: string): Consonant => ({ kind: 'c', dev, latin });

/** Letters to sounds. Everything is Devanagari from here on. */
function read(word: string, base: number, lang: LanguageCode): Sound[] {
  const out: Sound[] = [];
  let doubleNext = false;
  const chars = [...word];

  chars.forEach((char, i) => {
    const at = (char.codePointAt(0) ?? 0) - base;
    if (at < 0 || at >= 0x80) return;

    const last = out[out.length - 1];
    if (VOWEL_LETTERS[at]) {
      out.push({ kind: 'v', key: VOWEL_LETTERS[at], ...(SHORT_VOWELS.has(at) && { short: true }) });
    } else if (VOWEL_SIGNS[at]) {
      if (isV(last) && last.inherent) out.pop();
      out.push({ kind: 'v', key: VOWEL_SIGNS[at], ...(SHORT_VOWELS.has(at) && { short: true }) });
    } else if (at === 0x4d) {
      if (isV(last) && last.inherent) out.pop();
    } else if (at === 0x01) {
      out.push({ kind: 'n', light: true });
    } else if (at === 0x02 || (lang === 'pa-IN' && at === 0x70)) {
      out.push({ kind: 'n' });
    } else if (at === 0x03) {
      // Tamil's aytham only marks the next letter as foreign: ஃப is "f".
      if (lang !== 'ta-IN') out.push({ kind: 'h' });
    } else if (lang === 'pa-IN' && at === 0x71) {
      doubleNext = true;
    } else if (lang === 'ml-IN' && MALAYALAM_CHILLU[at]) {
      out.push({ ...con(MALAYALAM_CHILLU[at]), chillu: true });
    } else if (lang === 'bn-IN' && at === 0x4e) {
      out.push(con('त'));
    } else {
      let dev = '';
      // Odia ଯ is said j; its y is a letter of its own.
      if (lang === 'od-IN' && at === 0x2f) dev = 'ज';
      else if (at >= 0x15 && at <= 0x39) dev = String.fromCodePoint(0x0900 + at);
      else if (lang === 'od-IN' && at === 0x5f) dev = 'य';
      else if (lang === 'od-IN' && at === 0x71) dev = 'व';
      else if (lang === 'pa-IN' && at === 0x5c) dev = 'ड़'.normalize('NFD');
      if (!dev) return;
      const nukta = (chars[i + 1]?.codePointAt(0) ?? 0) - base === 0x3c;
      if (nukta && lang === 'pa-IN' && at === 0x38) dev = 'श';
      else if (nukta && lang === 'bn-IN' && at === 0x2f) dev = 'य़'.normalize('NFD');
      else if (nukta) dev += '\u093c';
      if (lang === 'ta-IN' && at === 0x2a && chars[i - 1] === 'ஃ') dev = 'फ\u093c';
      if (doubleNext) {
        out.push(con(UNASPIRATED[dev] ?? dev));
        doubleNext = false;
      }
      out.push(con(dev), { kind: 'v', key: 'a', inherent: true });
    }
  });
  return out;
}

const UNASPIRATED: Record<string, string> = {
  ख: 'क', घ: 'ग', छ: 'च', झ: 'ज', ठ: 'ट', ढ: 'ड', थ: 'त', ध: 'द', फ: 'प', भ: 'ब',
};

const TAMIL_VOICED: Record<string, Consonant> = {
  क: con('ग'), च: con('ज'), ट: con('ड'), त: con('द', 'dh'), प: con('ब'),
};

/** Tamil writes k and g, t and d, p and b with one letter; the neighbours decide. */
function tamil(sounds: Sound[]): Sound[] {
  return sounds.map((sound, i) => {
    if (!isC(sound)) return sound;
    const { dev } = sound;
    const prev = sounds[i - 1];
    const next = sounds[i + 1];
    const doubled = (isC(prev) && prev.dev === dev) || (isC(next) && next.dev === dev);

    if (dev === 'ऱ') {
      if (isC(next) && next.dev === 'ऱ') return con('ट');
      return con('र');
    }
    if (dev === 'ङ' && isC(next) && next.dev === 'क') return { kind: 'n' } as Nasal;
    if (dev === 'ञ' && isC(next) && next.dev === 'च') return { kind: 'n' } as Nasal;
    if (!(dev in TAMIL_VOICED)) return sound;
    if (doubled) return dev === 'त' ? con('त', isC(next) ? '' : 'th') : sound;

    const nasalBefore = isC(prev) && 'ङञणनऩम'.includes(prev.dev);
    if (dev === 'च') {
      if (nasalBefore && prev.dev === 'ञ') return TAMIL_VOICED.च;
      return isC(prev) && 'टऱ'.includes(prev.dev) ? sound : con('स');
    }
    const plosiveBefore = isC(prev) && 'कचटतपऱ'.includes(prev.dev);
    const plosiveAfter = isC(next) && 'कचटतप'.includes(next.dev);
    // In words from English, as in ஸ்டேஷன், s and sh keep the next letter hard.
    const hissBefore = isC(prev) && 'सषश'.includes(prev.dev);
    if (!prev || plosiveBefore || plosiveAfter || hissBefore) return dev === 'त' ? con('त', 'th') : sound;
    return TAMIL_VOICED[dev];
  }).flatMap((sound, i, all) => {
    // ன்ற is said "ndr", as in nandri.
    const prev = all[i - 1];
    const wasNRa = isC(sounds[i]) && (sounds[i] as Consonant).dev === 'ऱ' && isC(prev) && prev.dev === 'ऩ';
    return wasNRa ? [con('द'), sound] : [sound];
  });
}

function malayalam(written: Sound[]): Sound[] {
  // സ്റ്റ is the plain st of "station".
  const isRra = (sound: Sound | undefined) => isC(sound) && sound.dev === 'ऱ';
  const sounds = written.filter((sound, i) => {
    const prev = written[i - 1];
    return !(isRra(sound) && isRra(written[i + 1]) && isC(prev) && prev.dev === 'स');
  });
  const out = sounds.map((sound, i): Sound => {
    if (!isC(sound)) return sound;
    const prev = sounds[i - 1];
    const next = sounds[i + 1];
    const same = (other: Sound | undefined) => isC(other) && other.dev === sound.dev;
    if (sound.dev === 'ऱ') {
      if (same(prev) || same(next) || (isC(prev) && 'नस'.includes(prev.dev))) return con('ट');
      return con('र');
    }
    if (sound.dev === 'ट' && !same(prev) && !same(next) && (isV(prev) || (isC(prev) && prev.dev === 'ण'))) {
      return con('ड');
    }
    if (sound.dev === 'प' && isC(prev) && prev.dev === 'म') return con('ब');
    if (sound.dev === 'त') return con('त', same(next) ? '' : 'th');
    if (sound.dev === 'ङ') return same(next) ? { kind: 'n' } : same(prev) ? con('ग') : { kind: 'n' };
    if (sound.dev === 'ञ') return con('ञ', same(next) ? '' : isC(next) ? 'n' : 'nj');
    return sound;
  });
  // A bare consonant at the end is said with a short u: randu, aanu, kurachu.
  const last = sounds[sounds.length - 1];
  return isC(last) && !last.chillu ? [...out, { kind: 'v', key: 'u' }] : out;
}

function bengali(sounds: Sound[]): Sound[] {
  const out: Sound[] = [];
  sounds.forEach((sound, i) => {
    const before = out[out.length - 1];
    const next = sounds[i + 1];
    const written = sounds[i - 1];
    if (isV(sound) && sound.key === 'aa' && isC(written) && written.dev === 'य\u093c') {
      const earlier = out[out.length - 2];
      if (isV(earlier) && earlier.key === 'o') out[out.length - 1] = con('व', 'w');
    }
    if (isV(sound) && sound.key === 'ai') return void out.push({ ...sound, key: 'o' }, { kind: 'v', key: 'i' });
    if (!isC(sound)) return void out.push(sound);

    const first = out.length === 1;
    if (isC(before) && sound.dev === 'य') {
      // A trailing y doubles the letter it follows: dhonnobaad.
      if (first) out.push(con('य'));
      else if (!isC(out[out.length - 2])) out.push(con(before.dev, before.latin));
      return;
    }
    if (isC(before) && sound.dev === 'ब' && !'मब'.includes(before.dev)) {
      if (!first && !isC(out[out.length - 2])) out.push(con(before.dev, before.latin));
      return;
    }
    if (sound.dev === 'य') return void out.push(con('ज'));
    if (sound.dev === 'य\u093c') return void out.push(con('य'));
    if (sound.dev === 'ड\u093c') return void out.push(con(sound.dev, 'r'));
    if (sound.dev === 'ण') return void out.push(con('न'));
    if ('शषस'.includes(sound.dev)) {
      if (isC(before) && before.dev === 'क') return void out.push(con('ख'));
      const soft = isC(next) && ('तथनलर'.includes(next.dev) || (i === 0 && 'कटपफम'.includes(next.dev)));
      return void out.push(soft ? con('स') : con('श'));
    }
    out.push(sound);
  });
  if (isC(out[0]) && out[0].dev === 'क' && isC(out[1]) && out[1].dev === 'ख') out.shift();
  return out.map((sound) => (isV(sound) && sound.key === 'a' ? { ...sound, key: 'o' } : sound));
}

/** Tippi before n or m just doubles it; everywhere else it is a nasal. */
function punjabi(sounds: Sound[]): Sound[] {
  return sounds.map((sound, i): Sound => {
    const next = sounds[i + 1];
    if (sound.kind === 'n' && isC(next) && 'नमण'.includes(next.dev)) return con(next.dev);
    if (isC(sound) && sound.dev === 'ड\u093c') return con(sound.dev, 'r');
    return sound;
  });
}

function dropSilentA(sounds: Sound[], lang: LanguageCode): void {
  const end = sounds.length - 1;
  const last = sounds[end];
  if (isV(last) && last.inherent && sounds.filter((s) => s.kind === 'v').length > 1 && isC(sounds[end - 1])) {
    const c = (sounds[end - 1] as Consonant).dev;
    const prev = sounds[end - 2];
    const cluster = isC(prev);
    const keeps =
      cluster && (lang === 'bn-IN' || (c === 'य' && prev.dev !== 'य') || ('रलवनम'.includes(c) && !'यरलवनमणङञ'.includes(prev.dev)));
    if (!keeps) last.silent = true;
  }

  const said = (sound: Sound | undefined) => isV(sound) && !sound.silent;
  for (let i = end - 1; i > 1; i -= 1) {
    const vowel = sounds[i];
    if (!isV(vowel) || !vowel.inherent || !isC(sounds[i - 1])) continue;
    if (!isC(sounds[i + 1]) || !said(sounds[i + 2])) continue;
    const doubled =
      lang === 'pa-IN' && isC(sounds[i - 2]) && (UNASPIRATED[(sounds[i - 1] as Consonant).dev] ?? (sounds[i - 1] as Consonant).dev) === (sounds[i - 2] as Consonant).dev;
    if (said(sounds[i - 2]) || doubled) vowel.silent = true;
  }
}

function soundsOf(word: string, base: number, lang: LanguageCode): Sound[] {
  let sounds = read(word, base, lang);
  if (lang === 'ml-IN') sounds = malayalam(sounds);
  if (lang === 'ta-IN') sounds = tamil(sounds);
  if (lang === 'bn-IN') sounds = bengali(sounds);
  if (lang === 'pa-IN') sounds = punjabi(sounds);
  if (DROPS_A.has(lang)) dropSilentA(sounds, lang);
  return sounds;
}

function writeLatin(sounds: Sound[], lang: LanguageCode): string {
  let out = '';
  sounds.forEach((sound, i) => {
    const next = sounds[i + 1];
    const prev = sounds[i - 1];
    if (sound.kind === 'h') {
      out += 'h';
    } else if (sound.kind === 'n') {
      if (!next) {
        if (SOUTHERN.has(lang)) out += sound.light ? '' : 'm';
        else if (lang === 'bn-IN') out += sound.light ? '' : 'ng';
        else if (lang !== 'gu-IN' && lang !== 'mr-IN') out += 'n';
      } else if (lang === 'bn-IN') {
        out += sound.light ? '' : 'ng';
      } else if (sound.light && SOUTHERN.has(lang)) {
        // Written for old Telugu; no longer said.
      } else {
        const dev = isC(next) ? next.dev : '';
        out += 'पफबभम'.includes(dev[0] ?? '-') || (SOUTHERN.has(lang) && 'शषसहयवर'.includes(dev)) ? 'm' : 'n';
      }
    } else if (isC(sound)) {
      out += latinConsonant(sound, prev, next, lang);
    } else if (!sound.silent) {
      const last = !next;
      const nasalEnd = next?.kind === 'n' && !sounds[i + 2];
      out += latinVowel(sound.key, last, nasalEnd, prev, lang);
    }
  });
  return out;
}

function latinConsonant(sound: Consonant, prev: Sound | undefined, next: Sound | undefined, lang: LanguageCode): string {
  if (sound.latin !== undefined) return sound.latin;
  const { dev } = sound;
  if (dev === 'व' && isC(prev) && 'सतदधकश'.includes(prev.dev)) return 'w';
  if (dev === 'फ' && lang !== 'hi-IN' && lang !== 'mr-IN' && lang !== 'bn-IN') return 'f';
  if (dev === 'ञ') {
    if (isC(prev) && prev.dev === 'ज') return lang === 'mr-IN' ? 'ny' : ['hi-IN', 'pa-IN', 'gu-IN'].includes(lang) ? 'y' : 'ny';
    if (isC(next) && 'चछजझ'.includes(next.dev)) return 'n';
  }
  if (dev === 'ज' && isC(next) && next.dev === 'ञ') return lang === 'mr-IN' ? 'd' : 'g';
  if (dev === 'ङ' && isC(next) && 'कखगघ'.includes(next.dev)) return 'n';
  const latin = LATIN_CONSONANT[dev] ?? LATIN_CONSONANT[dev.normalize('NFC')] ?? LATIN_CONSONANT[dev[0]] ?? '';
  // "accha", not "achchha"
  if (dev === 'च' && isC(next) && 'चछ'.includes(next.dev)) return 'c';
  if (dev === 'छ' && isC(prev) && prev.dev === 'च') return 'ch';
  if (isC(next) && next.dev === dev && latin.length === 2) return latin[0];
  return latin;
}

function latinVowel(key: VowelKey, last: boolean, nasalEnd: boolean, prev: Sound | undefined, lang: LanguageCode): string {
  const afterI = isV(prev) && (prev.key === 'i' || prev.key === 'ii');
  switch (key) {
    case 'aa':
      return last ? 'a' : 'aa';
    case 'ii':
      return last || nasalEnd || lang === 'bn-IN' ? 'i' : 'ee';
    case 'uu':
      return last || lang === 'bn-IN' ? 'u' : 'oo';
    case 'e':
      if (nasalEnd && lang === 'hi-IN') return 'ei';
      return afterI || (isV(prev) && prev.key === 'a') ? 'ye' : 'e';
    case 'ri':
      return ['hi-IN', 'pa-IN', 'bn-IN'].includes(lang) ? 'ri' : 'ru';
    case 'oo':
      return 'o';
    case 'ae':
      return 'a';
    default:
      return key;
  }
}

/** Letters Hindi readers do not know. */
const PLAIN: Record<string, string> = { ऩ: 'न', ऱ: 'र', ऴ: 'ळ' };

/**
 * Devanagari for a reader. `hindi`: as a Hindi reader reads it (a last bare consonant is said without "a").
 * `full`: every unsaid "a" is marked with a virama and a said one is left bare, as readers of southern
 * scripts and Odia read; `nasal` also writes a nasal as the letter it sounds like (Tamil and Malayalam).
 */
type Mode = 'hindi' | 'full' | 'nasal';
const NASAL_BEFORE: Array<[string, string]> = [['कखगघ', 'ङ'], ['चछजझ', 'ञ'], ['टठडढ', 'ण'], ['तथदध', 'न']];

function writeDevanagari(sounds: Sound[], lang: LanguageCode, mode: Mode = 'hindi'): string {
  const southernEnd = !DROPS_A.has(lang);
  const full = mode !== 'hindi';
  let out = '';
  sounds.forEach((sound, i) => {
    const next = sounds[i + 1];
    const prev = sounds[i - 1];
    if (sound.kind === 'h') out += 'ः';
    else if (sound.kind === 'n' && mode === 'nasal') {
      if (!next && SOUTHERN.has(lang) && sound.light) return;
      const before = isC(next) ? next.dev[0] : '';
      out += (NASAL_BEFORE.find(([group]) => group.includes(before))?.[1] ?? 'म') + '्';
    } else if (sound.kind === 'n') out += !next && SOUTHERN.has(lang) ? (sound.light ? '' : full ? 'म्' : 'म') : sound.light ? 'ँ' : 'ं';
    else if (isC(sound)) out += (PLAIN[sound.dev] ?? sound.dev) + (isC(next) ? '्' : '');
    else if (sound.silent) out += full && isC(prev) ? '्' : '';
    // A Hindi reader drops a last bare "a", so one that is said has to be written.
    else if (sound.inherent && sound.key === 'a' && !next && southernEnd && !full) out += isC(prev) ? 'ा' : 'आ';
    // Only readers of southern scripts get the short e and o; Hindi readers keep the long letter.
    else if (full && sound.short && DEV_SHORT_SIGN[sound.key]) out += isC(prev) ? DEV_SHORT_SIGN[sound.key] : DEV_SHORT_LETTER[sound.key];
    else out += isC(prev) ? DEV_SIGN[sound.key] : DEV_LETTER[sound.key];
  });
  // A consonant left bare at the end (Malayalam chillu, Bengali endings) is unsaid "a" for a full reader.
  if (full && isC(sounds[sounds.length - 1])) out += '्';
  return out.normalize('NFC');
}

/** A Hindi-convention spelling (stored words, loanwords) for a full reader: a last bare consonant gets a virama. */
const fullOf = (dev: string) => (/[\u0915-\u0939\u0958-\u095f]\u093c?$/.test(dev) ? `${dev}्` : dev);

const loanKey = (latin: string) =>
  latin
    .toLowerCase()
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/([a-z])\1/g, '$1');

/** One run of a single script: [Latin, Devanagari for Hindi readers, full Devanagari, full with nasal letters]. */
type Said = [latin: string, dev: string, full: string, nasal: string];

function sayWord(word: string, lang: LanguageCode | undefined): Said {
  const block = blockOf(word[0]);
  if (!block) return [word, word, word, word];
  const spoken: LanguageCode = block.lang === 'hi-IN' && lang === 'mr-IN' ? 'mr-IN' : block.lang;

  const joined = word.replace(/\u200c/g, '');
  const known = WORDS[spoken]?.[joined.replace(/\u200d/g, '')];
  if (known) return [known[0], known[1], fullOf(known[1]), fullOf(known[1])];

  // A joiner before an ending marks the join in "Majestic-ge".
  const cut = word.lastIndexOf('\u200c');
  if (cut > 0) {
    const ending = sayWord(word.slice(cut + 1), lang);
    if (ENDINGS.test(ending[0])) {
      const stem = sayWord(word.slice(0, cut), lang);
      return stem.map((part, i) => `${part}-${ending[i]}`) as Said;
    }
  }

  const sounds = soundsOf(joined.replace(/\u200d/g, ''), block.base, spoken);
  const latin = writeLatin(sounds, spoken);
  const loan = LOAN_BY_KEY.get(loanKey(latin));
  const dev = writeDevanagari(sounds, spoken);
  // English t is written with a retroflex letter, so ती ("she") is not tea.
  // Up north काफ़ी is "enough"; coffee has its own vowel there.
  const isLoan = loan && (!loan[0].includes('t') || /[टड]/.test(dev)) && (loan[0] !== 'coffee' || !/काफ/.test(dev) || SOUTHERN.has(spoken));
  if (isLoan) return [loan[0], loan[1], fullOf(loan[1]), fullOf(loan[1])];
  return [
    PLACES.test(latin) ? latin[0].toUpperCase() + latin.slice(1) : latin,
    dev,
    writeDevanagari(sounds, spoken, 'full'),
    writeDevanagari(sounds, spoken, 'nasal'),
  ];
}

function sayLine(native: string, lang: LanguageCode | undefined, as: 0 | 1 | 2 | 3): string {
  const text = native
    .normalize('NFC')
    .replace(/[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f]/g, latinDigit);
  let out = '';
  for (const piece of text.match(PIECES) ?? []) {
    if (!HAS_LETTERS.test(piece)) {
      out += as === 0 ? piece.replace(/\s*[।॥]/g, '.') : piece;
      continue;
    }
    const said = sayWord(piece, lang)[as];
    out += /[A-Za-z0-9]$/.test(out) ? `-${said}` : said;
  }
  return out.replace(/[\u200b-\u200d]/g, '').trim();
}

/** ೧೫ and १५ to 15. */
export function latinDigit(digit: string): string {
  return String(((digit.codePointAt(0) ?? 0) & 0x7f) - 0x66);
}

/** Easy Latin letters: ಒಂದು ಟೀ ಕೊಡಿ is "ondu tea kodi". Words already in Latin letters stay as they are. */
export function toLatin(native: string, lang?: LanguageCode): string {
  return sayLine(native, lang, 0);
}

/** Devanagari for a Hindi reader: ಸ್ವಲ್ಪ is "स्वल्पा". */
export function toDevanagari(native: string, lang?: LanguageCode): string {
  return sayLine(native, lang, 1);
}

const SCRIPT_BASE: Record<string, number> = {
  Beng: 0x0980, Guru: 0x0a00, Gujr: 0x0a80, Orya: 0x0b00, Taml: 0x0b80, Telu: 0x0c00, Knda: 0x0c80, Mlym: 0x0d00,
};

/** Devanagari letters a script lacks, by Devanagari offset, written as that script's nearest letters. */
function fillGaps(script: string): Record<number, string> {
  const base = SCRIPT_BASE[script];
  const ch = (...offsets: number[]) => offsets.map((o) => String.fromCodePoint(base + o)).join('');
  const gaps: Record<number, string> = {
    0x0d: ch(0x0f), 0x11: ch(0x13), 0x45: ch(0x47), 0x49: ch(0x4b), // ऍ ऑ ॅ ॉ -> e, o
  };
  // Scripts with no short e or o write them long: ऎ ऒ ॆ ॊ -> ए ओ े ो.
  if (!SHORT_EO_SCRIPTS.has(script)) Object.assign(gaps, { 0x0e: ch(0x0f), 0x12: ch(0x13), 0x46: ch(0x47), 0x4a: ch(0x4b) });
  if (script === 'Taml') {
    Object.assign(gaps, {
      0x16: ch(0x15), 0x17: ch(0x15), 0x18: ch(0x15), // kh g gh -> க
      0x1b: ch(0x1a), 0x1d: ch(0x1c), // chh -> ச, jh -> ஜ
      0x20: ch(0x1f), 0x21: ch(0x1f), 0x22: ch(0x1f), // ṭh ḍ ḍh -> ட
      0x25: ch(0x24), 0x26: ch(0x24), 0x27: ch(0x24), // th d dh -> த
      0x2b: ch(0x2a), 0x2c: ch(0x2a), 0x2d: ch(0x2a), // ph b bh -> ப
      0x0b: ch(0x30, 0x41), 0x43: ch(0x4d, 0x30, 0x41), // ऋ -> ரு
      0x02: ch(0x2e, 0x4d), 0x01: ch(0x2e, 0x4d), 0x03: '', // anusvara -> ம்
    });
  }
  if (script === 'Beng') Object.assign(gaps, { 0x35: ch(0x2c), 0x33: ch(0x32), 0x2f: ch(0x5f) }); // v -> ব, ḷ -> ল, y -> য়
  if (script === 'Orya') Object.assign(gaps, { 0x35: ch(0x71), 0x2f: ch(0x5f) }); // v -> ୱ, y -> ୟ
  if (script === 'Guru') Object.assign(gaps, { 0x37: ch(0x36), 0x0b: ch(0x30, 0x3f), 0x43: ch(0x4d, 0x30, 0x3f) }); // ष -> ਸ਼, ऋ -> ਰਿ
  if (script === 'Taml' || script === 'Mlym' || script === 'Knda') Object.assign(gaps, { 0x01: script === 'Taml' ? ch(0x2e, 0x4d) : ch(0x02) });
  return gaps;
}

const SHORT_EO_SCRIPTS = new Set(['Taml', 'Telu', 'Knda', 'Mlym']);

const GAPS = new Map<string, Record<number, string>>();

/** Devanagari that the sound engine wrote, in another Indic script, letter by letter (< 1 ms). Other text is kept. */
export function devanagariTo(text: string, script: string): string {
  const base = SCRIPT_BASE[script];
  if (!base) return text;
  let gaps = GAPS.get(script);
  if (!gaps) {
    gaps = fillGaps(script);
    GAPS.set(script, gaps);
  }
  const nuktaOk = script === 'Beng' || script === 'Guru' || script === 'Gujr' || script === 'Orya';
  // Tamil and Malayalam write a nasal as the letter it sounds like: कटिंग -> கடிங்க்.
  const source =
    script === 'Taml' || script === 'Mlym'
      ? text.replace(/[ंँ](?=([क-ह]))/g, (_, next: string) => `${NASAL_BEFORE.find(([group]) => group.includes(next))?.[1] ?? 'म'}्`)
      : text;
  let out = '';
  for (const char of source.normalize('NFD')) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x0900 || code > 0x097f) {
      out += char;
      continue;
    }
    const at = code - 0x0900;
    if (at === 0x3c) {
      if (nuktaOk) out += String.fromCodePoint(base + 0x3c);
      continue;
    }
    if (at === 0x64 || at === 0x65) {
      out += char; // danda is shared
      continue;
    }
    // After a virama, Bengali writes y with its plain letter (দ্যা), not য়.
    if (script === 'Beng' && at === 0x2f && out.endsWith(String.fromCodePoint(base + 0x4d))) {
      out += String.fromCodePoint(base + 0x2f);
      continue;
    }
    if (at in gaps) {
      out += gaps[at];
      continue;
    }
    out += String.fromCodePoint(base + at);
  }
  if (script === 'Taml') {
    // Tamil writes n inside and at the end of a word with ன, and ந only at the start.
    out = out.replace(/([\u0b80-\u0bff])ந/g, '$1ன');
  }
  if (script === 'Guru') {
    // Punjabi doubles a letter with addak: ਸੱਕਰੇ, not ਸਕ੍ਕਰੇ.
    out = out.replace(/([\u0a15-\u0a39])\u0a4d\1/g, '\u0a71$1');
  }
  return out.normalize('NFC');
}

const FULL_READERS = new Set(['Taml', 'Mlym', 'Knda', 'Telu', 'Orya']);

const READER_SCRIPT: Partial<Record<UserLanguage, string>> = {
  'kn-IN': 'Knda', 'ta-IN': 'Taml', 'te-IN': 'Telu', 'bn-IN': 'Beng', 'ml-IN': 'Mlym', 'gu-IN': 'Gujr', 'pa-IN': 'Guru', 'od-IN': 'Orya',
};

/** Each language's own script; Hindi and Marathi share Devanagari. */
const LINE_SCRIPT: Record<LanguageCode, string> = {
  'hi-IN': 'Deva', 'mr-IN': 'Deva', 'kn-IN': 'Knda', 'ta-IN': 'Taml', 'te-IN': 'Telu', 'bn-IN': 'Beng',
  'ml-IN': 'Mlym', 'gu-IN': 'Gujr', 'pa-IN': 'Guru', 'od-IN': 'Orya',
};

/** Sound already written in Devanagari (a stored `sound.hi`), in this reader's script. */
export function devanagariSoundFor(devanagari: string, user: UserLanguage): string {
  if (user === 'en-IN') return devanagari;
  const script = READER_SCRIPT[user];
  return script ? devanagariTo(devanagari, script) : devanagari;
}

/**
 * How a line sounds, in the script this user reads: English readers get Latin letters, Hindi and Marathi
 * readers Devanagari, and every other reader their own script (a Tamil reader sees ಒಂದು ಟೀ as ஓந்து டீ).
 * A line already in the reader's own script needs no help.
 */
export function soundFor(native: string, lang: LanguageCode, user: UserLanguage): string {
  if (user === 'en-IN') return toLatin(native, lang);
  const readerScript = READER_SCRIPT[user] ?? 'Deva';
  if (LINE_SCRIPT[lang] === readerScript) return native.trim();
  if (readerScript === 'Deva') return lang === 'hi-IN' || lang === 'mr-IN' ? native.trim() : toDevanagari(native, lang);
  // Readers who say a bare letter with its "a" (south, Odia) need every unsaid "a" marked.
  const as = readerScript === 'Taml' || readerScript === 'Mlym' ? 3 : FULL_READERS.has(readerScript) ? 2 : 1;
  return devanagariTo(sayLine(native, lang, as), readerScript);
}
