import type { CityNoteCategory, LanguageCode, PracticeVerdict, PrepCategory } from './diary';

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
}

export interface SimulateStrangerRequest {
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  scenario: string;
  localRole: string;
  userMessageEnglish: string;
  recentTurns?: Array<{ speaker: string; text: string }>;
  sessionId?: string;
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
}

export interface TtsRequest {
  text: string;
  languageCode: LanguageCode;
  speaker?: string;
  pace?: number; // 0.75 slow learning, 1.0 normal
  mode?: 'live' | 'expressive';
  sessionId?: string;
}

export interface TtsResponse {
  audioBase64: string;
  mimeType: string;
  cached: boolean;
  mocked: boolean;
  modelLabel: string;
  requestId: string;
  latencyMs: number;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
}

export interface SttResponse {
  transcript: string;
  languageCode: string;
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
  sessionId?: string;
}

export interface PrepPackResponse {
  phrases: Array<{
    category: PrepCategory;
    english: string;
    nativeScript: string;
    romanized: string;
    culturalTip: string;
  }>;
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
}

export interface PracticeEvalResponse {
  masteryProbability: number;
  politenessProbability: number;
  verdict: PracticeVerdict;
  feedbackTip: string;
  naturalAlternative?: string;
  requestId: string;
  latencyMs: number;
  cached: boolean;
  mocked: boolean;
  warnings: string | null;
  guardrailStatus: GuardrailStatus;
  recordedCalls?: ApiCallRecord[];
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
}
