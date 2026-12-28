import type { LanguageCode, Line, UserLanguage } from '@/types';
import { lineMatch, soundsAlike } from '@/lib/sarvam/align';
import { inLocalScript } from '@/lib/sarvam/direction';
import { splitSpeakers } from '@/lib/split-speakers';
import { wordsOf } from '@/lib/storage/sartha';
import { resolveSpeakerFromDetectedLanguage } from '@/lib/vadRecorder';
import { readerOf } from '@/lib/i18n/languages';

/*
 * Pure live-talk turn helpers and 4-tier speaker attribution (`src/flows/talkFlow.ts`).
 *
 * Priority order (`01-TECH-DESIGN.md` §4.4.1):
 *   1. Explicit user intent (`forced: 'you' | 'them'`, curl tap, or `"I'll say: <line>"`).
 *   2. Phonetic alignment (`align.ts`) against pinned `"I'll say"` line (`>= 0.75`) or
 *      person `you` lines (`>= 0.85` when turn context expects user speech).
 *   3. Multi-speaker splitting (`splitSpeakers`) & script/language detection.
 *   4. Honest `"Who said that?"` disambiguation when script/language is genuinely ambiguous.
 */

export type TalkWho = 'you' | 'them';

export const PINNED_MATCH_THRESHOLD = 0.75;
export const FORCED_SELF_MATCH_THRESHOLD = 0.52;
export const UNFORCED_SELF_MATCH_THRESHOLD = 0.85;

const LOCAL_LETTER_SCRIPT: Record<LanguageCode, RegExp> = {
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

/** The reader reads the city's own script (not English). */
const sharesScript = (user: UserLanguage, city: LanguageCode) =>
  user !== 'en-IN' && readerOf(user).script === readerOf(city).script;
const ANY_LETTER_RE = /\p{L}/u;

/** Two readings of one number, formatted as prices when the meaning is a price. */
export function inDoubt(numbers: string[], meaning: string): string[] | undefined {
  if (numbers.length < 2) return undefined;
  const price = /₹|rupee|रुप/i.test(meaning);
  return numbers.map((n) => (price ? `₹${n}` : n));
}

export function overlap(a: string, b: string): number {
  const x = new Set(wordsOf(a));
  const y = new Set(wordsOf(b));
  if (!x.size || !y.size) return 0;
  let both = 0;
  x.forEach((w) => y.has(w) && (both += 1));
  return (2 * both) / (x.size + y.size);
}

export type CandidateLine = Pick<Line, 'id' | 'nativeScript'>;

export interface AttributeSpokenTurnInput {
  transcript: string;
  detectedLanguageCode: string;
  languageCode: LanguageCode;
  userLanguage: UserLanguage;
  forced?: TalkWho | null;
  /** True when user explicitly opened `"I'll say it myself"` even without picking one specific line. */
  selfIntent?: boolean;
  /** Specific `you` line pinned via `"I'll say: <line>"`. */
  pinnedLine?: CandidateLine | null;
  /** IDs of lines shown on screen during this turn (so self-speech records `how: 'peeked'` rather than `'alone'`). */
  shownOnScreenLineIds?: ReadonlySet<string>;
  /** Active `you` lines for this person (followed by other city `you` lines). */
  personYouLines: ReadonlyArray<CandidateLine>;
  /** Active `them` lines in this city, used to avoid claiming a clear seller reply as `you`. */
  cityThemLines?: ReadonlyArray<CandidateLine>;
  /** Speaker of the most recent completed turn in this chat (`null` at opening). */
  lastSpeaker?: 'user' | 'local' | 'setu' | null;
}

export type SpokenAttribution =
  | {
      kind: 'attributed';
      who: TalkWho;
      text: string;
      spokenIn: string;
      selfSpokenLocal: boolean;
      peeked: boolean;
      matchedLineId?: string;
      targetNative?: string;
    }
  | {
      kind: 'split';
      parts: Array<{ text: string; who: TalkWho }>;
    }
  | {
      kind: 'muddled';
    }
  | {
      kind: 'ambiguous';
      transcript: string;
      detectedLanguageCode: string;
    };

function phoneticCloseness(targetNative: string, transcript: string, languageCode: LanguageCode): number {
  return Math.max(
    soundsAlike(targetNative, transcript, languageCode),
    lineMatch(targetNative, transcript, languageCode)
  );
}

function bestMatchingLine(
  lines: ReadonlyArray<CandidateLine>,
  transcript: string,
  languageCode: LanguageCode
): { line: CandidateLine; score: number } | null {
  let best: { line: CandidateLine; score: number } | null = null;
  for (const line of lines) {
    if (!line.nativeScript.trim()) continue;
    const score = phoneticCloseness(line.nativeScript, transcript, languageCode);
    if (!best || score > best.score) {
      best = { line, score };
    }
  }
  return best;
}

function isUnknownLanguage(detectedLanguageCode: string): boolean {
  const norm = detectedLanguageCode.trim().toLowerCase();
  return !norm || norm === 'unknown' || norm === 'und';
}

/** True when transcript carries local-script letters (excluding shared Devanagari for Hindi readers unless detected as local). */
function hasDistinctLocalLetters(
  transcript: string,
  languageCode: LanguageCode,
  userLanguage: UserLanguage
): boolean {
  if (!LOCAL_LETTER_SCRIPT[languageCode].test(transcript)) return false;
  // A reader who reads the city's script (Hindi reader in Mumbai, Tamil reader in Chennai) writes the same letters.
  if (sharesScript(userLanguage, languageCode)) return false;
  return true;
}

export function attributeSpokenTurn(input: AttributeSpokenTurnInput): SpokenAttribution {
  const text = input.transcript.trim();
  const {
    detectedLanguageCode,
    languageCode,
    userLanguage,
    forced = null,
    selfIntent = false,
    pinnedLine = null,
    shownOnScreenLineIds,
    personYouLines,
    cityThemLines = [],
    lastSpeaker = null,
  } = input;

  const detectedLocal =
    !isUnknownLanguage(detectedLanguageCode) &&
    resolveSpeakerFromDetectedLanguage(detectedLanguageCode, languageCode) === 'local';
  const distinctLocalScript = hasDistinctLocalLetters(text, languageCode, userLanguage);
  const bestYou = bestMatchingLine(personYouLines, text, languageCode);
  const bestThem = bestMatchingLine(cityThemLines, text, languageCode);

  // ---- Priority 1: Explicit user intent (`forced` curl tap or `"I'll say: <line>"`) ----
  if (forced === 'them') {
    return {
      kind: 'attributed',
      who: 'them',
      text,
      spokenIn: isUnknownLanguage(detectedLanguageCode) ? languageCode : detectedLanguageCode,
      selfSpokenLocal: false,
      peeked: false,
    };
  }

  if (forced === 'you') {
    if (pinnedLine) {
      const pinnedScore = phoneticCloseness(pinnedLine.nativeScript, text, languageCode);
      const triedLocal =
        pinnedScore >= FORCED_SELF_MATCH_THRESHOLD ||
        distinctLocalScript ||
        detectedLocal ||
        (selfIntent && inLocalScript(text, languageCode));
      if (triedLocal) {
        return {
          kind: 'attributed',
          who: 'you',
          text,
          spokenIn: languageCode,
          selfSpokenLocal: true,
          peeked: true,
          matchedLineId: pinnedLine.id,
          targetNative: pinnedLine.nativeScript,
        };
      }
    }

    if (bestYou && bestYou.score >= FORCED_SELF_MATCH_THRESHOLD && (distinctLocalScript || detectedLocal || selfIntent || bestYou.score >= 0.78)) {
      return {
        kind: 'attributed',
        who: 'you',
        text,
        spokenIn: languageCode,
        selfSpokenLocal: true,
        peeked: Boolean(selfIntent || shownOnScreenLineIds?.has(bestYou.line.id)),
        matchedLineId: bestYou.line.id,
        targetNative: bestYou.line.nativeScript,
      };
    }

    if (selfIntent || distinctLocalScript || detectedLocal) {
      return {
        kind: 'attributed',
        who: 'you',
        text,
        spokenIn: languageCode,
        selfSpokenLocal: true,
        peeked: Boolean(selfIntent),
      };
    }

    return {
      kind: 'attributed',
      who: 'you',
      text,
      spokenIn: isUnknownLanguage(detectedLanguageCode) ? userLanguage : detectedLanguageCode,
      selfSpokenLocal: false,
      peeked: false,
    };
  }

  // ---- Priority 2: Phonetic match against pinned `"I'll say"` line or person `you` lines ----
  if (pinnedLine) {
    const pinnedScore = phoneticCloseness(pinnedLine.nativeScript, text, languageCode);
    if (pinnedScore >= PINNED_MATCH_THRESHOLD) {
      return {
        kind: 'attributed',
        who: 'you',
        text,
        spokenIn: languageCode,
        selfSpokenLocal: true,
        peeked: true,
        matchedLineId: pinnedLine.id,
        targetNative: pinnedLine.nativeScript,
      };
    }
  }

  const expectsUserSpeech = !lastSpeaker || lastSpeaker === 'local';
  const looksLocalUtterance =
    inLocalScript(text, languageCode) ||
    detectedLocal ||
    (bestYou !== null && bestYou.score >= 0.9);
  if (
    expectsUserSpeech &&
    looksLocalUtterance &&
    bestYou &&
    bestYou.score >= UNFORCED_SELF_MATCH_THRESHOLD &&
    bestYou.score >= (bestThem?.score ?? 0)
  ) {
    return {
      kind: 'attributed',
      who: 'you',
      text,
      spokenIn: languageCode,
      selfSpokenLocal: true,
      peeked: Boolean(shownOnScreenLineIds?.has(bestYou.line.id)),
      matchedLineId: bestYou.line.id,
      targetNative: bestYou.line.nativeScript,
    };
  }

  // ---- Priority 3: Multi-speaker clip splitter (`splitSpeakers`) ----
  const split = splitSpeakers(text, languageCode, userLanguage);
  if (split === 'muddled') {
    return { kind: 'muddled' };
  }
  if (split) {
    return { kind: 'split', parts: split };
  }

  // ---- Priority 4: Honest ambiguity prompt (`"Who said that?"`) ----
  // Same script, different language (Hindi reader in Mumbai, Marathi reader in Delhi): letters can't tell who spoke.
  const sharedDevanagariAmbiguous =
    sharesScript(userLanguage, languageCode) &&
    userLanguage !== languageCode &&
    LOCAL_LETTER_SCRIPT[languageCode].test(text) &&
    isUnknownLanguage(detectedLanguageCode);
  const letterlessUnknownAtStart =
    !lastSpeaker &&
    isUnknownLanguage(detectedLanguageCode) &&
    !ANY_LETTER_RE.test(text) &&
    Boolean(text);

  if (sharedDevanagariAmbiguous || letterlessUnknownAtStart) {
    return {
      kind: 'ambiguous',
      transcript: text,
      detectedLanguageCode,
    };
  }

  // ---- Priority 3 (single-speaker script & language resolution) ----
  const isLocal = distinctLocalScript || detectedLocal;
  const who: TalkWho = isLocal ? 'them' : 'you';
  return {
    kind: 'attributed',
    who,
    text,
    spokenIn: isUnknownLanguage(detectedLanguageCode)
      ? who === 'you'
        ? userLanguage
        : languageCode
      : detectedLanguageCode,
    selfSpokenLocal: false,
    peeked: false,
  };
}
