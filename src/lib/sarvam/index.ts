export {
  getExpressiveTtsPublicLabel,
  getSarvamConfig,
  isMockMode,
  setRuntimeMockModeOverride,
  type SarvamConfig,
} from './env';

export {
  documentScanCache,
  getCacheStats,
  hashCacheKey,
  prepPackCache,
  resetCaches,
  SarvamCache,
  translationCache,
  ttsCache,
  type CachedDocumentScanPayload,
  type CachedTranslationPayload,
  type CachedTtsPayload,
  type CacheEntry,
  type CacheStats,
} from './cache';

export {
  checkAndConsumeQuota,
  clampChatTokens,
  clampConversationHistory,
  clampTtsText,
  getGuardrailStatus,
  GuardrailError,
  MAX_CONVERSATION_TURNS,
  MAX_DOCUMENT_BYTES,
  MAX_EXPRESSIVE_TTS_CHARS,
  MAX_LIVE_CHAT_TOKENS,
  MAX_LIVE_TTS_CHARS,
  MAX_PREP_CHAT_TOKENS,
  MAX_STT_AUDIO_BYTES,
  resetGuardrails,
  validateDocumentSize,
  validateSttAudioSize,
  type GuardrailErrorCode,
} from './guardrails';

export {
  getTelemetrySnapshot,
  recordApiCall,
  recordFeedback,
  recordFunnelEvent,
  resetTelemetry,
  type RecordApiCallInput,
  type RecordFeedbackInput,
} from './telemetry';

export {
  buildBridgePrompts,
  buildPracticeCoachPrompts,
  buildPrepPackPrompts,
  buildSignDigestPrompts,
  buildSimulateStrangerPrompts,
  containsIndicScript,
  isEchoingUserMessage,
  normalizeForCompare,
  parseStructuredJson,
  sanitizeCityNoteCategory,
  sanitizePrepCategory,
  sanitizeSignDocumentType,
} from './prompts';

export { generateMockWavBase64 } from './mock';

export {
  evaluatePractice,
  generatePrepPack,
  runBridgeTurn,
  runSimulatedStranger,
  SarvamGatewayError,
  scanStreetDocument,
  synthesizeSpeech,
  transcribeSpeech,
  type ScanStreetDocumentInput,
  type TranscribeSpeechInput,
} from './client';
