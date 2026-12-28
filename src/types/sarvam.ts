import type {
  Bi,
  CityNoteCategory,
  LanguageCode,
  PracticeVerdict,
  PrepCategory,
  UserLanguage,
} from './diary';

export type SarvamProduct =
  | 'sarvam_105b'
  | 'saaras_v4'
  | 'bulbul_tts'
  | 'mayura_translate'
  | 'sarvam_prism'
  | 'document_ai';

export type FunnelEventName =
  | 'diary_created'
  | 'prep_phrase_played'
  | 'bridge_turn_completed'
  | 'diary_item_auto_captured'
  | 'leisure_practice_completed'
  | 'sign_scanned'
  | 'feedback_submitted';

export interface GuardrailStatus {
  mockMode: boolean;
  dailyCallsUsed: number;
  dailyCallCap: number;
  burstCallsLastMinute: number;
  burstRpmCap: number;
  sessionCallsUsed: number;
  sessionCallCap: number;
  warningLevel: 'ok' | 'soft_warning' | 'hard_stop';
  estimatedCreditsUsed: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRatePct: number;
}

export interface ApiCallRecord {
  id: string;
  product: SarvamProduct;
  operation: string;
  model: string;
  cached: boolean;
  mocked: boolean;
  latencyMs: number;
  /** Upstream Sarvam SDK elapsed milliseconds (excluding route overhead). */
  sarvamElapsedMs?: number;
  /** Zero-PII audio payload diagnostics for STT latency isolation. */
  audioBytes?: number;
  audioMime?: string;
  requestId: string;
  warnings: string | null;
  guardrailTriggered?: string;
  timestamp: string;
}

export interface FeedbackEntry {
  id: string;
  targetType: 'bridge_turn' | 'cultural_tip' | 'practice';
  targetId: string;
  rating: 'up' | 'down';
  requestId?: string;
  note?: string;
  timestamp: string;
}

export interface TelemetrySnapshot {
  guardrails: GuardrailStatus;
  productCounts: Record<SarvamProduct, number>;
  funnelCounts: Record<FunnelEventName, number>;
  p50LatencyMs: number;
  p95LatencyMs: number;
  recentCalls: ApiCallRecord[];
  feedbackSummary: {
    up: number;
    down: number;
    recent: FeedbackEntry[];
  };
  expressiveTtsLabel: string;
}

export interface BridgeTurnRequest {
  diaryId: string;
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  speaker: 'user' | 'local';
  text: string;
  scenario?: string;
  recentTurns?: Array<{ speaker: string; text: string }>;
  sessionId?: string;
  /** The language the user reads. Defaults to en-IN. */
  userLanguage?: UserLanguage;
  /** 'later' kept for backward compatibility; v3 computes deterministic sound inline at 0 credits. */
  sound?: 'inline' | 'later';
}

export interface ExtractedVocabPayload {
  nativeScript: string;
  romanized: string;
  english: string;
  culturalNote: string;
}

export interface ExtractedCityNotePayload {
  title: string;
  content: string;
  category: CityNoteCategory;
}

export interface BridgeTurnResponse {
  translatedText: string;
  englishMeaning: string;
  nativeScript: string;
  romanized: string;
  /** Deterministic phonetic rendering in user's reading script. */
  sound?: string;
  /** Deterministic phonetic rendering in both Latin (`en`) and Devanagari (`hi`). */
  soundBi?: Bi;
  setuIntermediaryNote: string;
  politenessScore: number;
  extractedVocab: ExtractedVocabPayload[];
  extractedCityNotes: ExtractedCityNotePayload[];
  requestId: string;
  latencyMs: number;
  cached: boolean;
  mocked: boolean;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
  /** What was said, in the user's language. */
  meaning: string;
  /** Numbers that differ between what was heard and its translation. Empty when all agree. */
  unsureNumbers: string[];
  /** The local told the user a lasting fact, such as opening hours. Never written by the model itself. */
  isTip: boolean;
}

/** A line in the local language, ready to show and say. */
export interface SpokenLine {
  nativeScript: string;
  sound: string;
  meaning: string;
  who?: 'you' | 'them';
}

export interface SoundRequest {
  text: string;
  languageCode: LanguageCode;
  userLanguage?: UserLanguage;
  sessionId?: string;
}

export interface SoundResponse {
  /** How `text` sounds, in the user's own script. */
  sound: string;
  soundBi?: Bi;
  requestId: string;
  latencyMs: number;
  cached: boolean;
  mocked: boolean;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
}

/** One word of a practised line, in the local script. */
export interface PracticePart {
  target: string;
  /** What was heard in its place, if anything. */
  heard?: string;
  hit: boolean;
}

export interface SimulateStrangerRequest {
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  scenario: string;
  localRole: string;
  userMessageEnglish: string;
  /** Optional alias for free-input user messages in any language/script. */
  userMessage?: string;
  /**
   * What `userMessage` means in the reader's language, when the learner tapped a suggested local line.
   * Context only: the local heard `userMessage`.
   */
  userMeaning?: string;
  recentTurns?: Array<{ speaker: string; text: string }>;
  sessionId?: string;
  userLanguage?: UserLanguage;
  /**
   * The person's own lines (sound + meaning, with their prices), so the pretend local stays consistent with
   * them: if their lines say tea is ₹15, the reply says ₹15. When left out, the server uses the starter lines
   * for the job named in `scenario` / `localRole`.
   */
  personLines?: PersonLineHint[];
}

/** One of the person's lines, as context for the pretend local. */
export interface PersonLineHint {
  who: 'you' | 'them';
  native: string;
  sound?: string;
  meaning?: string;
}

export interface SimulateStrangerResponse {
  localNativeScript: string;
  localRomanized: string;
  englishMeaning: string;
  setuCulturalNote: string;
  extractedVocab: ExtractedVocabPayload[];
  extractedCityNotes: ExtractedCityNotePayload[];
  suggestedUserReplies: string[];
  requestId: string;
  latencyMs: number;
  cached: boolean;
  mocked: boolean;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
  meaning: string;
  sound: string;
  reply?: SpokenLine;
  /** What the user could say next, in the local language. */
  suggestedReplies: SpokenLine[];
}

export interface TtsRequest {
  text: string;
  /** A local language, or the reader's own (`en-IN` included) when a meaning is read out. */
  languageCode: UserLanguage;
  speaker?: string;
  pace?: number; // 0.75..0.82 slow learning, 1.0 normal
  mode?: 'live' | 'expressive';
  sessionId?: string;
}

export interface TtsResponse {
  audioBase64: string;
  mimeType: string;
  cached: boolean;
  mocked: boolean;
  modelLabel: string;
  modelPublicLabel?: string;
  requestId: string;
  latencyMs: number;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
}

export interface SttResponse {
  transcript: string;
  languageCode: string;
  detectedLanguageCode?: string;
  cached: boolean;
  mocked: boolean;
  requestId: string;
  latencyMs: number;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
}

export interface PrepPackRequest {
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  topic: string;
  category: PrepCategory;
  /** Role/person job, e.g. "Barber", "tea seller". */
  role?: string;
  /** Specific custom situation, e.g. "Short on the sides, trim a little". */
  situation?: string;
  sessionId?: string;
  userLanguage?: UserLanguage;
}

export interface PrepPackPhrase {
  who?: 'you' | 'them';
  category: PrepCategory;
  english: string;
  nativeScript: string;
  romanized: string;
  culturalTip: string;
  /** In the user's language. */
  meaning: string;
  /** In the user's script. */
  sound: string;
  /** Bilingual `{ en, hi }` sound and meaning for v3 storage. */
  soundBi?: Bi;
  meaningBi?: Bi;
  situation?: string;
}

export interface PrepPackResponse {
  phrases: PrepPackPhrase[];
  cached: boolean;
  mocked: boolean;
  requestId: string;
  latencyMs: number;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
}

export interface PracticeEvalRequest {
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  targetNative: string;
  targetRomanized: string;
  targetEnglish: string;
  spokenTranscript: string;
  sessionId?: string;
  userLanguage?: UserLanguage;
  targetMeaning?: string;
  /** 'street': said by the user in a live chat, with no target line. */
  mode?: 'line' | 'street';
}

export interface PracticeEvalResponse {
  masteryProbability: number;
  politenessProbability: number;
  verdict: PracticeVerdict;
  feedbackTip: string;
  naturalAlternative?: string;
  heardSummary?: string;
  requestId: string;
  latencyMs: number;
  cached: boolean;
  mocked: boolean;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
  /** Sarvam Prism's decision. The only result the interface may show. */
  cameThrough: boolean;
  parts: PracticePart[];
}

export type SignDocumentType =
  | 'signboard'
  | 'menu'
  | 'transit'
  | 'fare_card'
  | 'notice'
  | 'other';

export interface SignScanItem {
  english: string;
  romanized: string;
  nativeScript: string;
  note?: string;
  /** In the user's language, with any price. */
  meaning: string;
  /** In the user's script. */
  sound: string;
}

export interface SignScanResponse {
  documentType: SignDocumentType;
  headlineEnglish: string;
  navigationTip: string;
  rawExtractedText: string;
  items: SignScanItem[];
  suggestedCityNote?: ExtractedCityNotePayload;
  pageCount: number;
  blockCount: number;
  jobId: string;
  requestId: string;
  latencyMs: number;
  cached: boolean;
  mocked: boolean;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
  /** One line in the user's language. */
  headline: string;
}
