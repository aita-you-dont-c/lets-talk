import type {
  ApiCallRecord,
  Bi,
  BridgeTurnRequest,
  BridgeTurnResponse,
  CityNoteCategory,
  GuardrailStatus,
  LanguageCode,
  PrepPackRequest,
  PrepPackResponse,
  SignDocumentType,
  SignScanItem,
  SignScanResponse,
  SimulateStrangerResponse,
  SpokenLine,
  UserLanguage,
} from '@/types';
import { soundFor } from '@/lib/script';
import { unsureNumbers } from './numbers';

/* Live and sample answers are put together here, so they can never drift apart.
   The older field names are filled from the same values until the first front end is gone. */

export interface AnswerMeta {
  requestId: string;
  latencyMs: number;
  cached: boolean;
  mocked: boolean;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
}

/** Deterministic phonetic rendering in both Latin (`en`) and Devanagari (`hi`). */
export function soundBiFor(nativeScript: string, languageCode: LanguageCode): Bi {
  return {
    en: soundFor(nativeScript, languageCode, 'en-IN'),
    hi: soundFor(nativeScript, languageCode, 'hi-IN'),
  };
}

/** Nothing scores politeness in a live chat any more. The first front end still draws this number. */
const DEFAULT_POLITENESS = 85;

const vocabFrom = (line: SpokenLine) => [
  { nativeScript: line.nativeScript, romanized: line.sound, english: line.meaning, culturalNote: '' },
];

export function shapeBridge(
  req: Pick<BridgeTurnRequest, 'speaker' | 'text'> & { languageCode?: LanguageCode },
  line: SpokenLine & { isTip: boolean; saidLocally: boolean; soundBi?: Bi },
  meta: AnswerMeta
): BridgeTurnResponse {
  const { nativeScript, sound, meaning } = line;
  const soundBi = line.soundBi ?? (req.languageCode ? soundBiFor(nativeScript, req.languageCode) : undefined);
  return {
    meaning,
    nativeScript,
    unsureNumbers: unsureNumbers(req.text, line.saidLocally ? meaning : nativeScript),
    isTip: req.speaker === 'local' && line.isTip,
    translatedText: req.speaker === 'user' ? nativeScript : meaning,
    englishMeaning: meaning,
    romanized: sound,
    sound,
    ...(soundBi ? { soundBi } : {}),
    setuIntermediaryNote: '',
    politenessScore: DEFAULT_POLITENESS,
    extractedVocab: vocabFrom(line),
    extractedCityNotes: [],
    ...meta,
  };
}

export function shapeSimulate(line: SpokenLine, replies: SpokenLine[], meta: AnswerMeta): SimulateStrangerResponse {
  return {
    meaning: line.meaning,
    sound: line.sound,
    reply: line,
    suggestedReplies: replies,
    localNativeScript: line.nativeScript,
    localRomanized: line.sound,
    englishMeaning: line.meaning,
    setuCulturalNote: '',
    extractedVocab: vocabFrom(line),
    extractedCityNotes: [],
    suggestedUserReplies: replies.map((reply) => reply.meaning),
    ...meta,
  };
}

export function shapePrepPhrase(
  req: PrepPackRequest,
  line: SpokenLine & { who?: 'you' | 'them'; soundBi?: Bi; meaningBi?: Bi; situation?: string }
): PrepPackResponse['phrases'][number] {
  const soundBi = line.soundBi ?? soundBiFor(line.nativeScript, req.languageCode);
  const situation = line.situation ?? (req.situation?.trim() || undefined);
  return {
    who: line.who ?? 'you',
    category: req.category,
    english: line.meaningBi?.en ?? line.meaning,
    nativeScript: line.nativeScript,
    romanized: line.sound,
    culturalTip: '',
    meaning: line.meaning,
    sound: line.sound,
    soundBi,
    ...(line.meaningBi ? { meaningBi: line.meaningBi } : {}),
    ...(situation ? { situation } : {}),
  };
}

const PRICE_AT_END = /[\s:·.\-–—]*(?:(?:₹|rs\.?|रु\.?|ರೂ\.?)\s*[\d\p{Nd}]+(?:\s*\/-)?|[\d\p{Nd}]+\s*\/-)\s*$/iu;
const NUMBER_AT_END = /[\s:·.\-–—]+[\d\p{Nd}]+\s*$/u;

/** What to say aloud for a line on a sign: a price belongs to the meaning, not to the words. */
export function wordsOnly(nativeScript: string, type: SignDocumentType): string {
  const priced = type === 'menu' || type === 'fare_card';
  const words = nativeScript.replace(PRICE_AT_END, '').replace(priced ? NUMBER_AT_END : /$^/, '').trim();
  return words || nativeScript.trim();
}

export function shapeSignItem(
  item: { nativeScript: string; meaning: string },
  type: SignDocumentType,
  lang: LanguageCode,
  user: UserLanguage
): SignScanItem {
  const sound = soundFor(wordsOnly(item.nativeScript, type), lang, user);
  return { ...item, sound, english: item.meaning, romanized: sound };
}

const NOTE_CATEGORY: Record<SignDocumentType, CityNoteCategory> = {
  menu: 'food', transit: 'transit', fare_card: 'transit', signboard: 'place', notice: 'place', other: 'place',
};

type SignPart = Pick<SignScanResponse, 'documentType' | 'headline' | 'items' | 'rawExtractedText' | 'pageCount' | 'blockCount' | 'jobId'>;
export type SignAnswer = Omit<SignScanResponse, 'cached' | 'mocked' | 'latencyMs' | 'guardrailStatus' | 'recordedCalls' | 'requestId' | 'warnings'>;

export function shapeSign(part: SignPart): SignAnswer {
  return {
    ...part,
    headlineEnglish: part.headline,
    navigationTip: '',
    // Only what the sign says, never advice of our own.
    suggestedCityNote: {
      title: part.headline,
      content: part.items.map((item) => item.meaning).join('. '),
      category: NOTE_CATEGORY[part.documentType],
    },
  };
}
