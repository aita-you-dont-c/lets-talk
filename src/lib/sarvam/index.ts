export {
  getExpressiveTtsPublicLabel,
  getSarvamConfig,
  isMockMode,
  setRuntimeMockModeOverride,
  type SarvamConfig,
} from './env';

export {
  getCacheStats,
  hashCacheKey,
  prepPackCache,
  resetCaches,
  SarvamCache,
  translationCache,
  ttsCache,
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
  MAX_EXPRESSIVE_TTS_CHARS,
  MAX_LIVE_CHAT_TOKENS,
  MAX_LIVE_TTS_CHARS,
  MAX_PREP_CHAT_TOKENS,
  MAX_STT_AUDIO_BYTES,
  resetGuardrails,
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
  buildSimulateStrangerPrompts,
  containsIndicScript,
  isEchoingUserMessage,
  normalizeForCompare,
  parseStructuredJson,
  sanitizeCityNoteCategory,
  sanitizePrepCategory,
} from './prompts';

export { generateMockWavBase64 } from './mock';

export {
  evaluatePractice,
  generatePrepPack,
  runBridgeTurn,
  runSimulatedStranger,
  SarvamGatewayError,
  synthesizeSpeech,
  transcribeSpeech,
  type TranscribeSpeechInput,
} from './client';
