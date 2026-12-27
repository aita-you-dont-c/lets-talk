import crypto from 'node:crypto';
import { SarvamAI, SarvamAIClient, SarvamAIError } from 'sarvamai';
import type {
  ApiCallRecord,
  BridgeTurnRequest,
  BridgeTurnResponse,
  ExtractedCityNotePayload,
  ExtractedVocabPayload,
  LanguageCode,
  PracticeEvalRequest,
  PracticeEvalResponse,
  PracticeVerdict,
  PrepPackRequest,
  PrepPackResponse,
  SignScanItem,
  SignScanResponse,
  SimulateStrangerRequest,
  SimulateStrangerResponse,
  SttResponse,
  TtsRequest,
  TtsResponse,
} from '@/types';
import {
  documentScanCache,
  hashCacheKey,
  prepPackCache,
  translationCache,
  ttsCache,
} from './cache';
import {
  getExpressiveTtsPublicLabel,
  getSarvamConfig,
  isMockMode,
} from './env';
import {
  checkAndConsumeQuota,
  clampChatTokens,
  clampConversationHistory,
  clampTtsText,
  getGuardrailStatus,
  GuardrailError,
  validateDocumentSize,
  validateSttAudioSize,
} from './guardrails';
import {
  mockBridgeTurn,
  mockPracticeEval,
  mockPrepPack,
  mockScanDocument,
  mockSimulateStranger,
  mockStt,
  mockTts,
} from './mock';
import {
  buildBridgePrompts,
  buildPracticeCoachPrompts,
  buildPrepPackPrompts,
  buildSignDigestPrompts,
  buildSimulateStrangerPrompts,
  containsIndicScript,
  isEchoingUserMessage,
  normalizeForCompare,
  parseStructuredJson,
  PREP_PACK_SCHEMA,
  sanitizeCityNoteCategory,
  sanitizePrepCategory,
  sanitizeSignDocumentType,
  type BridgePromptPayload,
  type PracticeCoachPromptPayload,
  type PrepPackPromptPayload,
  type SignDigestPromptPayload,
  type SimulatePromptPayload,
} from './prompts';
import { recordApiCall } from './telemetry';

export class SarvamGatewayError extends Error {
  readonly status: number;
  readonly requestId?: string;

  constructor(message: string, status = 502, requestId?: string) {
    super(message);
    this.name = 'SarvamGatewayError';
    this.status = status;
    this.requestId = requestId;
  }
}

const DEFAULT_BULBUL_V4_SPEAKERS: Record<LanguageCode, SarvamAI.TextToSpeechSpeaker> = {
  'kn-IN': 'chaitra_kn_conversation',
  'ta-IN': 'gokul_ta_narration',
  'mr-IN': 'ishita_mr_conversational',
  'te-IN': 'kavitha_te_conversation',
  'hi-IN': 'ritu_hi_conversation',
  'bn-IN': 'roopa_bn_conversational',
  'ml-IN': 'shubh_enhi_ads',
  'gu-IN': 'pooja_gu_conversational',
  'pa-IN': 'anand_pa_conversation',
  'od-IN': 'shubh_enhi_ads',
};

const VALID_SPEAKER_SET = new Set<string>(
  Object.values(SarvamAI.TextToSpeechSpeaker)
);

function resolveSpeakerForBulbulV4(
  languageCode: LanguageCode,
  requested?: string
): SarvamAI.TextToSpeechSpeaker {
  if (requested && VALID_SPEAKER_SET.has(requested)) {
    return requested as SarvamAI.TextToSpeechSpeaker;
  }
  return DEFAULT_BULBUL_V4_SPEAKERS[languageCode] ?? 'shubh_enhi_ads';
}

function createSdkClient(): SarvamAIClient {
  const { apiKey } = getSarvamConfig();
  if (!apiKey) {
    throw new SarvamGatewayError(
      'SARVAM_API_KEY is not configured. Enable Mock Mode to continue testing at 0 credits.',
      503
    );
  }
  return new SarvamAIClient({
    apiSubscriptionKey: apiKey,
    maxRetries: 1,
  });
}

function extractResponseMeta(
  headers: Headers | undefined,
  bodyRequestId?: string
): { requestId: string; warnings: string | null } {
  const requestId =
    bodyRequestId ||
    headers?.get('x-request-id') ||
    headers?.get('request-id') ||
    `sarvam_${crypto.randomUUID().slice(0, 8)}`;

  const warningParts = [
    headers?.get('warning'),
    headers?.get('x-sarvam-warning'),
    headers?.get('x-warning'),
  ].filter((val): val is string => Boolean(val && val.trim()));

  return {
    requestId,
    warnings: warningParts.length > 0 ? warningParts.join(' | ') : null,
  };
}

function toSafeGatewayError(err: unknown, fallbackMessage: string): never {
  if (err instanceof GuardrailError || err instanceof SarvamGatewayError) {
    throw err;
  }
  if (err instanceof SarvamAIError) {
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 502;
    const safeMsg =
      status === 401 || status === 403
        ? 'Sarvam API authentication failed. Please verify your API key.'
        : status === 429
          ? 'Sarvam API rate limit reached upstream. Please try again shortly.'
          : `${fallbackMessage} (HTTP ${status})`;
    throw new SarvamGatewayError(safeMsg, status, err.requestId);
  }
  const message = err instanceof Error ? err.message : fallbackMessage;
  throw new SarvamGatewayError(message || fallbackMessage, 502);
}

function normalizeVocabList(raw: unknown): ExtractedVocabPayload[] {
  if (!Array.isArray(raw)) return [];
  const out: ExtractedVocabPayload[] = [];
  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const nativeScript = typeof obj.nativeScript === 'string' ? obj.nativeScript.trim() : '';
    const romanized = typeof obj.romanized === 'string' ? obj.romanized.trim() : '';
    const english = typeof obj.english === 'string' ? obj.english.trim() : '';
    const culturalNote = typeof obj.culturalNote === 'string' ? obj.culturalNote.trim() : '';
    if (nativeScript || romanized || english) {
      out.push({
        nativeScript: nativeScript || romanized || english,
        romanized: romanized || nativeScript || english,
        english: english || romanized || nativeScript,
        culturalNote,
      });
    }
  }
  return out;
}

function normalizeCityNotes(raw: unknown): ExtractedCityNotePayload[] {
  if (!Array.isArray(raw)) return [];
  const out: ExtractedCityNotePayload[] = [];
  for (const item of raw.slice(0, 2)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const content = typeof obj.content === 'string' ? obj.content.trim() : '';
    if (title && content) {
      out.push({
        title,
        content,
        category: sanitizeCityNoteCategory(obj.category),
      });
    }
  }
  return out;
}

function hasQuotaHeadroom(sessionId: string): boolean {
  const status = getGuardrailStatus(sessionId);
  return (
    status.dailyCallsUsed < status.dailyCallCap &&
    status.sessionCallsUsed < status.sessionCallCap &&
    status.burstCallsLastMinute < status.burstRpmCap
  );
}

function buildDeterministicVocabFallback(params: {
  nativeScript: string;
  romanized: string;
  english: string;
  culturalNote: string;
}): ExtractedVocabPayload[] {
  const nativeScript = params.nativeScript.trim();
  const romanized = params.romanized.trim();
  const english = params.english.trim();
  if (!nativeScript && !romanized && !english) return [];
  return [
    {
      nativeScript: nativeScript || romanized || english,
      romanized: romanized || nativeScript || english,
      english: english || romanized || nativeScript,
      culturalNote: params.culturalNote.trim(),
    },
  ];
}

async function translateWithMayura(
  client: SarvamAIClient,
  text: string,
  sourceLanguage: LanguageCode | 'en-IN' | 'auto',
  targetLanguage: LanguageCode | 'en-IN',
  sessionId: string,
  collector?: ApiCallRecord[]
): Promise<{ translatedText: string; requestId: string; warnings: string | null }> {
  const key = hashCacheKey('mayura', text, sourceLanguage, targetLanguage);
  const cached = translationCache.get(key);
  if (cached) {
    const rec = recordApiCall({
      product: 'mayura_translate',
      operation: 'text.translate',
      model: 'mayura:v1',
      cached: true,
      mocked: false,
      latencyMs: 1,
      requestId: cached.requestId,
      warnings: null,
    });
    collector?.push(rec);
    return {
      translatedText: cached.translatedText,
      requestId: cached.requestId,
      warnings: null,
    };
  }

  checkAndConsumeQuota(sessionId);
  const start = Date.now();
  const { data, rawResponse } = await client.text
    .translate({
      input: text,
      source_language_code: sourceLanguage as SarvamAI.TranslateSourceLanguage,
      target_language_code: targetLanguage as SarvamAI.TranslateTargetLanguage,
      model: 'mayura:v1',
      mode: 'modern-colloquial',
    })
    .withRawResponse();

  const latencyMs = Date.now() - start;
  const meta = extractResponseMeta(rawResponse.headers, data.request_id);
  const translatedText = data.translated_text?.trim() || text;

  translationCache.set(key, {
    translatedText,
    requestId: meta.requestId,
  });

  const rec = recordApiCall({
    product: 'mayura_translate',
    operation: 'text.translate',
    model: 'mayura:v1',
    cached: false,
    mocked: false,
    latencyMs,
    requestId: meta.requestId,
    warnings: meta.warnings,
  });
  collector?.push(rec);

  return {
    translatedText,
    requestId: meta.requestId,
    warnings: meta.warnings,
  };
}

async function transliterateToRoman(
  client: SarvamAIClient,
  text: string,
  sourceLanguage: LanguageCode,
  sessionId: string,
  collector?: ApiCallRecord[]
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';

  const key = hashCacheKey('translit', trimmed, sourceLanguage, 'en-IN');
  const cached = translationCache.get(key);
  if (cached) {
    const rec = recordApiCall({
      product: 'mayura_translate',
      operation: 'text.transliterate',
      model: 'mayura:v1',
      cached: true,
      mocked: false,
      latencyMs: 1,
      requestId: cached.requestId,
      warnings: null,
    });
    collector?.push(rec);
    return cached.romanized ?? cached.translatedText;
  }

  checkAndConsumeQuota(sessionId);
  const start = Date.now();
  const { data, rawResponse } = await client.text
    .transliterate({
      input: trimmed,
      source_language_code: sourceLanguage as SarvamAI.TransliterateSourceLanguage,
      target_language_code: 'en-IN',
    })
    .withRawResponse();

  const latencyMs = Date.now() - start;
  const meta = extractResponseMeta(rawResponse.headers, data.request_id);
  const romanized = data.transliterated_text?.trim() || trimmed;

  translationCache.set(key, {
    translatedText: romanized,
    romanized,
    requestId: meta.requestId,
  });

  const rec = recordApiCall({
    product: 'mayura_translate',
    operation: 'text.transliterate',
    model: 'mayura:v1',
    cached: false,
    mocked: false,
    latencyMs,
    requestId: meta.requestId,
    warnings: meta.warnings,
  });
  collector?.push(rec);

  return romanized;
}

const HINDI_PRONOUN_LEAK_RE =
  /\b(tumne|tumhare|tumko|tumhara|aapne|aapka|aapko|aapki|maine|mera|meri|kya|kaise|kyun)\b/i;

const KANNADA_COMMON_REPLACEMENTS: Array<[RegExp, string]> = [
  [/ನೀವು/g, 'Neevu'],
  [/ನಮಸ್ಕಾರ/g, 'Namaskara'],
  [/ದಯವಿಟ್ಟು/g, 'Dayavittu'],
  [/ಎಷ್ಟು/g, 'Eshtu'],
  [/ಬರ್ತೀರಾ/g, 'barteera'],
  [/ಮೇಲೆ/g, 'mele'],
  [/ನಲ್ಲಿ/g, 'nalli'],
  [/ಹತ್ತಿರ/g, 'hattira'],
  [/ಇಲ್ಲಿ/g, 'illi'],
  [/ನಿಲ್ಲಿಸಿ/g, 'nillisi'],
  [/ಧನ್ಯವಾದ/g, 'Dhanyavaada'],
  [/ಗೆ/g, 'ge'],
  [/ಕ್ಕೆ/g, 'kke'],
];

function hasCrossLanguageHindiLeak(romanized: string, languageCode: LanguageCode): boolean {
  if (languageCode === 'hi-IN') return false;
  return HINDI_PRONOUN_LEAK_RE.test(romanized);
}

function repairKnownKannadaPronouns(
  nativeScript: string,
  candidateRoman: string,
  languageCode: LanguageCode
): string {
  if (languageCode !== 'kn-IN') return candidateRoman;
  let repaired = candidateRoman;
  if (nativeScript.includes('ನೀವು') && /^\s*tumne\b/i.test(repaired)) {
    repaired = repaired.replace(/^\s*tumne\b/i, 'Neevu');
  }
  if (containsIndicScript(repaired)) {
    for (const [pattern, replacement] of KANNADA_COMMON_REPLACEMENTS) {
      repaired = repaired.replace(pattern, replacement);
    }
  }
  return repaired.trim();
}

async function resolveAuthoritativeRomanized(
  client: SarvamAIClient,
  nativeScript: string,
  languageCode: LanguageCode,
  fallbackRomanized: string,
  sessionId: string,
  collector?: ApiCallRecord[]
): Promise<string> {
  const trimmedNative = nativeScript.trim();
  const trimmedFallback = repairKnownKannadaPronouns(
    trimmedNative,
    fallbackRomanized.trim(),
    languageCode
  );
  if (!trimmedNative) return trimmedFallback;
  if (!containsIndicScript(trimmedNative)) {
    return trimmedFallback || trimmedNative;
  }

  const fallbackIsClean =
    Boolean(trimmedFallback) &&
    trimmedFallback !== trimmedNative &&
    !containsIndicScript(trimmedFallback) &&
    !hasCrossLanguageHindiLeak(trimmedFallback, languageCode);

  const cacheKey = hashCacheKey('translit', trimmedNative, languageCode, 'en-IN');
  const isCached = translationCache.has(cacheKey);
  if (isCached || hasQuotaHeadroom(sessionId)) {
    try {
      const rawCandidate = (
        await transliterateToRoman(client, trimmedNative, languageCode, sessionId, collector)
      ).trim();
      const candidate = repairKnownKannadaPronouns(trimmedNative, rawCandidate, languageCode);
      if (
        candidate &&
        candidate !== trimmedNative &&
        !containsIndicScript(candidate) &&
        !hasCrossLanguageHindiLeak(candidate, languageCode)
      ) {
        return candidate;
      }
      if (fallbackIsClean) {
        return trimmedFallback;
      }
      if (candidate && candidate !== trimmedNative && !containsIndicScript(candidate)) {
        return candidate;
      }
    } catch {
      // Fall back gracefully to parsed romanized text when quota is tight or transliteration fails
    }
  }

  if (trimmedFallback) {
    return trimmedFallback;
  }
  return trimmedNative;
}

async function scorePolitenessWithPrism(
  client: SarvamAIClient,
  context: {
    city: string;
    languageName: string;
    phrase: string;
    englishMeaning: string;
  },
  sessionId: string,
  collector?: ApiCallRecord[]
): Promise<{ scorePct: number; requestId: string } | null> {
  try {
    checkAndConsumeQuota(sessionId);
    const start = Date.now();
    const { data, rawResponse } = await client.decisions
      .create({
        model: 'sarvam-prism',
        state: {
          city: context.city,
          language: context.languageName,
          phrase: context.phrase,
          meaning: context.englishMeaning,
        },
        questions: {
          politeness: {
            type: 'score',
            instructions: 'Rate how polite, warm, and natural this street phrase is for talking with a local.',
            criteria: [
              'rude or disrespectful',
              'abrupt or overly blunt',
              'neutral acceptable',
              'polite and respectful',
              'warm, respectful, and locally natural',
            ],
          },
        },
      })
      .withRawResponse();

    const latencyMs = Date.now() - start;
    const meta = extractResponseMeta(rawResponse.headers);
    const answer = data.answers?.politeness;

    const rec = recordApiCall({
      product: 'sarvam_prism',
      operation: 'decisions.create',
      model: 'sarvam-prism',
      cached: false,
      mocked: false,
      latencyMs,
      requestId: meta.requestId,
      warnings: meta.warnings,
    });
    collector?.push(rec);

    if (answer && answer.type === 'score') {
      const pct = Math.round(Math.max(0, Math.min(1, answer.score / 4)) * 100);
      return { scorePct: pct, requestId: meta.requestId };
    }
    return null;
  } catch {
    return null;
  }
}

export async function runBridgeTurn(
  req: BridgeTurnRequest
): Promise<BridgeTurnResponse> {
  const sessionId = req.sessionId ?? 'anonymous-local';
  const config = getSarvamConfig();

  if (isMockMode()) {
    const mocked = mockBridgeTurn(req);
    const rec = recordApiCall({
      product: 'sarvam_105b',
      operation: 'bridge.turn',
      model: config.chatModel,
      cached: false,
      mocked: true,
      latencyMs: mocked.latencyMs,
      requestId: mocked.requestId,
      warnings: null,
    });
    return {
      ...mocked,
      recordedCalls: [rec],
    };
  }

  try {
    const recordedCalls: ApiCallRecord[] = [];
    const client = createSdkClient();
    checkAndConsumeQuota(sessionId);

    const { system, user } = buildBridgePrompts({
      ...req,
      recentTurns: clampConversationHistory(req.recentTurns, 6),
    });

    const start = Date.now();
    const { data, rawResponse } = await client.chat
      .completionsV2({
        model: config.chatModel as SarvamAI.V2ModelIds,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: clampChatTokens(250, 'live'),
        temperature: 0.35,
        response_format: { type: 'json_object' },
        ...(req.sessionId ? { 'x-session-affinity': req.sessionId } : {}),
      })
      .withRawResponse();

    const latencyMs = Date.now() - start;
    const meta = extractResponseMeta(rawResponse.headers, data.id);
    const rawContent = data.choices?.[0]?.message?.content ?? '';

    recordedCalls.push(
      recordApiCall({
        product: 'sarvam_105b',
        operation: 'chat.completionsV2',
        model: config.chatModel,
        cached: false,
        mocked: false,
        latencyMs,
        requestId: meta.requestId,
        warnings: meta.warnings,
      })
    );

    const { data: parsed, parsed: didParse } = parseStructuredJson<
      Partial<BridgePromptPayload>
    >(rawContent, {});

    const parsedTranslated =
      typeof parsed.translatedText === 'string' ? parsed.translatedText.trim() : '';
    const parsedEnglish =
      typeof parsed.englishMeaning === 'string' ? parsed.englishMeaning.trim() : '';
    let nativeScript =
      typeof parsed.nativeScript === 'string' ? parsed.nativeScript.trim() : '';
    const parsedRomanized =
      typeof parsed.romanized === 'string' ? parsed.romanized.trim() : '';

    // Fallback or enrichment with Mayura / Sarvam Translate when target script or translation is missing
    if (!didParse || !nativeScript || (req.speaker === 'local' && !parsedTranslated && !parsedEnglish)) {
      if (req.speaker === 'user') {
        if (!nativeScript) {
          const tr = await translateWithMayura(
            client,
            req.text,
            'en-IN',
            req.languageCode,
            sessionId,
            recordedCalls
          );
          nativeScript = tr.translatedText;
        }
      } else {
        nativeScript = nativeScript || req.text.trim();
        if (!parsedTranslated && !parsedEnglish) {
          const tr = await translateWithMayura(
            client,
            req.text,
            req.languageCode,
            'en-IN',
            sessionId,
            recordedCalls
          );
          if (tr.translatedText && !containsIndicScript(tr.translatedText)) {
            parsed.englishMeaning = tr.translatedText;
          }
        }
      }
    }

    // Always prefer cached/quota-safe Mayura transliteration when nativeScript contains Indic script
    const romanized = await resolveAuthoritativeRomanized(
      client,
      nativeScript,
      req.languageCode,
      parsedRomanized,
      sessionId,
      recordedCalls
    );

    const nativeNorm = normalizeForCompare(nativeScript);
    const romanNorm = normalizeForCompare(romanized);
    const isDistinctEnglish = (candidate: string): boolean => {
      const trimmed = candidate.trim();
      if (!trimmed || containsIndicScript(trimmed)) return false;
      const norm = normalizeForCompare(trimmed);
      return Boolean(norm) && norm !== nativeNorm && norm !== romanNorm;
    };

    const candidates =
      req.speaker === 'user'
        ? [
            req.text,
            parsed.englishMeaning ?? '',
            parsedEnglish,
            parsedTranslated,
          ]
        : [
            parsed.englishMeaning ?? '',
            parsedEnglish,
            parsedTranslated,
            req.text,
          ];

    let englishMeaning = candidates.find(isDistinctEnglish)?.trim() ?? '';

    // If still missing clean non-Indic English meaning, translate via Mayura (cache/quota-safe)
    if (!englishMeaning && nativeScript && containsIndicScript(nativeScript)) {
      const trKey = hashCacheKey('mayura', nativeScript, req.languageCode, 'en-IN');
      if (translationCache.has(trKey) || hasQuotaHeadroom(sessionId)) {
        try {
          const tr = await translateWithMayura(
            client,
            nativeScript,
            req.languageCode,
            'en-IN',
            sessionId,
            recordedCalls
          );
          if (isDistinctEnglish(tr.translatedText)) {
            englishMeaning = tr.translatedText.trim();
          }
        } catch {
          // Graceful fallback below
        }
      }
    }

    if (!englishMeaning) {
      englishMeaning =
        req.speaker === 'user'
          ? `Polite ${req.languageName} request in ${req.city}`
          : `Local ${req.languageName} reply in ${req.city}`;
    }

    // Keep translatedText backward-compatible: target Indic phrase on user turn, clean English on local turn
    const translatedText = req.speaker === 'user' ? nativeScript : englishMeaning;

    const prism = await scorePolitenessWithPrism(
      client,
      {
        city: req.city,
        languageName: req.languageName,
        phrase: nativeScript,
        englishMeaning,
      },
      sessionId,
      recordedCalls
    );

    const rawPoliteness =
      typeof parsed.politenessScore === 'number' && Number.isFinite(parsed.politenessScore)
        ? Math.max(0, Math.min(100, Math.round(parsed.politenessScore)))
        : 85;

    const setuIntermediaryNote =
      typeof parsed.setuIntermediaryNote === 'string' && parsed.setuIntermediaryNote.trim()
        ? parsed.setuIntermediaryNote.trim()
        : `Kept the tone respectful and natural for ${req.city}.`;

    const normalizedVocab = normalizeVocabList(parsed.extractedVocab);
    const extractedVocab =
      normalizedVocab.length > 0
        ? normalizedVocab
        : buildDeterministicVocabFallback({
            nativeScript,
            romanized,
            english: englishMeaning,
            culturalNote: setuIntermediaryNote,
          });

    return {
      translatedText,
      englishMeaning,
      nativeScript,
      romanized: romanized || nativeScript,
      setuIntermediaryNote,
      politenessScore: prism?.scorePct ?? rawPoliteness,
      extractedVocab,
      extractedCityNotes: normalizeCityNotes(parsed.extractedCityNotes),
      requestId: meta.requestId,
      latencyMs,
      cached: false,
      mocked: false,
      warnings: meta.warnings,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls,
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to translate live bridge turn');
  }
}

export async function runSimulatedStranger(
  req: SimulateStrangerRequest
): Promise<SimulateStrangerResponse> {
  const sessionId = req.sessionId ?? 'anonymous-local';
  const config = getSarvamConfig();

  if (isMockMode()) {
    const mocked = mockSimulateStranger(req);
    const rec = recordApiCall({
      product: 'sarvam_105b',
      operation: 'bridge.simulate',
      model: config.chatModel,
      cached: false,
      mocked: true,
      latencyMs: mocked.latencyMs,
      requestId: mocked.requestId,
      warnings: null,
    });
    return {
      ...mocked,
      recordedCalls: [rec],
    };
  }

  try {
    const recordedCalls: ApiCallRecord[] = [];
    const client = createSdkClient();
    checkAndConsumeQuota(sessionId);

    const clampedRecent = clampConversationHistory(req.recentTurns, 6);
    const { system, user } = buildSimulateStrangerPrompts({
      ...req,
      recentTurns: clampedRecent,
    });

    const start = Date.now();
    const { data, rawResponse } = await client.chat
      .completionsV2({
        model: config.chatModel as SarvamAI.V2ModelIds,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: clampChatTokens(250, 'live'),
        temperature: 0.55,
        response_format: { type: 'json_object' },
        ...(req.sessionId ? { 'x-session-affinity': req.sessionId } : {}),
      })
      .withRawResponse();

    const latencyMs = Date.now() - start;
    const meta = extractResponseMeta(rawResponse.headers, data.id);
    const rawContent = data.choices?.[0]?.message?.content ?? '';

    recordedCalls.push(
      recordApiCall({
        product: 'sarvam_105b',
        operation: 'chat.completionsV2',
        model: config.chatModel,
        cached: false,
        mocked: false,
        latencyMs,
        requestId: meta.requestId,
        warnings: meta.warnings,
      })
    );

    const { data: parsed, parsed: didParse } = parseStructuredJson<
      Partial<SimulatePromptPayload>
    >(rawContent, {});

    const latestUserTurn = [...clampedRecent].reverse().find((t) => t.speaker === 'user')?.text;
    const userMessagesToCheck = [req.userMessageEnglish, latestUserTurn ?? ''].filter(Boolean);
    const rawEnglishMeaning =
      typeof parsed.englishMeaning === 'string' ? parsed.englishMeaning.trim() : '';

    // UX-05 anti-echo safeguard: never echo the traveler's question back as the local stranger
    const echoedUser =
      rawEnglishMeaning.length > 0 && isEchoingUserMessage(userMessagesToCheck, rawEnglishMeaning);

    if (!didParse || !parsed.localNativeScript || echoedUser) {
      const fallback = mockSimulateStranger(req);
      return {
        ...fallback,
        requestId: meta.requestId,
        latencyMs,
        cached: false,
        mocked: false,
        warnings: meta.warnings,
        guardrailStatus: getGuardrailStatus(sessionId),
        recordedCalls,
      };
    }

    const localNativeScript = parsed.localNativeScript.trim();
    const parsedLocalRomanized =
      typeof parsed.localRomanized === 'string' ? parsed.localRomanized.trim() : '';

    // Always prefer cached/quota-safe Mayura transliteration when native script contains Indic chars
    const localRomanized = await resolveAuthoritativeRomanized(
      client,
      localNativeScript,
      req.languageCode,
      parsedLocalRomanized,
      sessionId,
      recordedCalls
    );

    let englishMeaning =
      rawEnglishMeaning && !containsIndicScript(rawEnglishMeaning)
        ? rawEnglishMeaning
        : '';

    if (!englishMeaning && localNativeScript && containsIndicScript(localNativeScript)) {
      const trKey = hashCacheKey('mayura', localNativeScript, req.languageCode, 'en-IN');
      if (translationCache.has(trKey) || hasQuotaHeadroom(sessionId)) {
        try {
          const tr = await translateWithMayura(
            client,
            localNativeScript,
            req.languageCode,
            'en-IN',
            sessionId,
            recordedCalls
          );
          if (tr.translatedText && !containsIndicScript(tr.translatedText)) {
            englishMeaning = tr.translatedText.trim();
          }
        } catch {
          // Graceful fallback below
        }
      }
    }

    if (!englishMeaning) {
      englishMeaning = mockSimulateStranger(req).englishMeaning;
    }

    // Second anti-echo check in case Mayura translation uncovered an echoed question
    if (isEchoingUserMessage(userMessagesToCheck, englishMeaning)) {
      const fallback = mockSimulateStranger(req);
      return {
        ...fallback,
        requestId: meta.requestId,
        latencyMs,
        cached: false,
        mocked: false,
        warnings: meta.warnings,
        guardrailStatus: getGuardrailStatus(sessionId),
        recordedCalls,
      };
    }

    const setuCulturalNote =
      typeof parsed.setuCulturalNote === 'string' && parsed.setuCulturalNote.trim()
        ? parsed.setuCulturalNote.trim()
        : `Natural everyday phrasing heard across ${req.city}.`;

    const normalizedVocab = normalizeVocabList(parsed.extractedVocab);
    const extractedVocab =
      normalizedVocab.length > 0
        ? normalizedVocab
        : buildDeterministicVocabFallback({
            nativeScript: localNativeScript,
            romanized: localRomanized || localNativeScript,
            english: englishMeaning,
            culturalNote: setuCulturalNote,
          });

    const suggestedUserReplies = Array.isArray(parsed.suggestedUserReplies)
      ? parsed.suggestedUserReplies
          .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
          .slice(0, 3)
      : [];

    return {
      localNativeScript,
      localRomanized: localRomanized || localNativeScript,
      englishMeaning,
      setuCulturalNote,
      extractedVocab,
      extractedCityNotes: normalizeCityNotes(parsed.extractedCityNotes),
      suggestedUserReplies:
        suggestedUserReplies.length > 0
          ? suggestedUserReplies
          : ['Thank you, could you please repeat that slowly?', 'Sounds good—let us go!'],
      requestId: meta.requestId,
      latencyMs,
      cached: false,
      mocked: false,
      warnings: meta.warnings,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls,
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to simulate local stranger reply');
  }
}

export async function synthesizeSpeech(req: TtsRequest): Promise<TtsResponse> {
  const sessionId = req.sessionId ?? 'anonymous-local';
  const config = getSarvamConfig();
  const mode = req.mode ?? 'live';
  const safeText = clampTtsText(req.text, mode);
  if (!safeText) {
    throw new GuardrailError('PAYLOAD_TOO_LARGE', 'Text to speak cannot be empty.', 413);
  }

  const pace = Math.max(0.5, Math.min(2.0, Number(req.pace ?? 1.0) || 1.0));
  const useMock = isMockMode();
  const ttsModel = mode === 'expressive' ? config.expressiveTtsModel : config.ttsModel;
  const modelLabel =
    mode === 'expressive' ? getExpressiveTtsPublicLabel() : 'Bulbul v4 Flash';
  const resolvedSpeaker = resolveSpeakerForBulbulV4(req.languageCode, req.speaker);

  const cacheKey = hashCacheKey(
    'tts',
    safeText,
    req.languageCode,
    resolvedSpeaker ?? 'default',
    pace,
    ttsModel,
    useMock ? 'mock' : 'live'
  );

  const cached = ttsCache.get(cacheKey);
  if (cached) {
    const rec = recordApiCall({
      product: 'bulbul_tts',
      operation: 'textToSpeech.convert',
      model: modelLabel,
      cached: true,
      mocked: useMock,
      latencyMs: 1,
      requestId: cached.requestId,
      warnings: cached.warnings,
    });
    return {
      audioBase64: cached.audioBase64,
      mimeType: cached.mimeType,
      cached: true,
      mocked: useMock,
      modelLabel: cached.modelLabel,
      requestId: cached.requestId,
      latencyMs: 1,
      warnings: cached.warnings,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [rec],
    };
  }

  if (useMock) {
    const mocked = mockTts({ ...req, text: safeText, pace, mode }, false);
    ttsCache.set(cacheKey, {
      audioBase64: mocked.audioBase64,
      mimeType: mocked.mimeType,
      modelLabel: mocked.modelLabel,
      requestId: mocked.requestId,
      warnings: mocked.warnings,
    });
    const rec = recordApiCall({
      product: 'bulbul_tts',
      operation: 'textToSpeech.convert',
      model: modelLabel,
      cached: false,
      mocked: true,
      latencyMs: mocked.latencyMs,
      requestId: mocked.requestId,
      warnings: null,
    });
    return {
      ...mocked,
      recordedCalls: [rec],
    };
  }

  try {
    const client = createSdkClient();
    checkAndConsumeQuota(sessionId);

    const requestOptions = mode === 'expressive' ? { timeoutInSeconds: 90 } : undefined;
    const baseRequest: SarvamAI.TextToSpeechRequest = {
      text: safeText,
      language_code: req.languageCode as SarvamAI.TextToSpeechLanguage,
      pace,
      model: ttsModel as SarvamAI.TextToSpeechModel,
      enable_preprocessing: true,
      ...(resolvedSpeaker
        ? { speaker: resolvedSpeaker as SarvamAI.TextToSpeechSpeaker }
        : {}),
    };

    const start = Date.now();
    let result;
    try {
      result = await client.textToSpeech
        .convert(baseRequest, requestOptions)
        .withRawResponse();
    } catch (err) {
      // Retry without speaker if a custom expressive model uses a distinct voice catalog
      if (err instanceof SarvamAIError && err.statusCode === 400 && baseRequest.speaker) {
        const withoutSpeaker = { ...baseRequest };
        delete withoutSpeaker.speaker;
        result = await client.textToSpeech
          .convert(withoutSpeaker, requestOptions)
          .withRawResponse();
      } else {
        throw err;
      }
    }

    const latencyMs = Date.now() - start;
    const meta = extractResponseMeta(result.rawResponse.headers, result.data.request_id);
    const audioBase64 = result.data.audios?.[0] ?? '';

    if (!audioBase64) {
      throw new SarvamGatewayError('TTS returned empty audio payload.', 502, meta.requestId);
    }

    const mimeType = 'audio/wav';
    ttsCache.set(cacheKey, {
      audioBase64,
      mimeType,
      modelLabel,
      requestId: meta.requestId,
      warnings: meta.warnings,
    });

    const rec = recordApiCall({
      product: 'bulbul_tts',
      operation: 'textToSpeech.convert',
      model: modelLabel,
      cached: false,
      mocked: false,
      latencyMs,
      requestId: meta.requestId,
      warnings: meta.warnings,
    });

    return {
      audioBase64,
      mimeType,
      cached: false,
      mocked: false,
      modelLabel,
      requestId: meta.requestId,
      latencyMs,
      warnings: meta.warnings,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [rec],
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to synthesize speech');
  }
}

export interface TranscribeSpeechInput {
  audioBuffer: Buffer;
  mimeType?: string;
  filename?: string;
  languageCode?: LanguageCode | string;
  sessionId?: string;
}

function extensionForMime(mime: string): string {
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'webm';
}

export async function transcribeSpeech(
  input: TranscribeSpeechInput
): Promise<SttResponse> {
  const sessionId = input.sessionId ?? 'anonymous-local';
  const config = getSarvamConfig();

  validateSttAudioSize(input.audioBuffer.byteLength);

  if (isMockMode()) {
    const mocked = mockStt(input.languageCode ?? 'kn-IN', sessionId);
    const rec = recordApiCall({
      product: 'saaras_v4',
      operation: 'speechToText.transcribe',
      model: config.sttModel,
      cached: false,
      mocked: true,
      latencyMs: mocked.latencyMs,
      requestId: mocked.requestId,
      warnings: null,
    });
    return {
      ...mocked,
      recordedCalls: [rec],
    };
  }

  try {
    const client = createSdkClient();
    checkAndConsumeQuota(sessionId);

    const cleanMime = (input.mimeType ?? 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const filename = input.filename?.trim() || `recording.${extensionForMime(cleanMime)}`;

    const start = Date.now();
    const { data, rawResponse } = await client.speechToText
      .transcribe({
        file: {
          data: input.audioBuffer,
          filename,
          contentType: cleanMime,
          contentLength: input.audioBuffer.byteLength,
        },
        model: config.sttModel as SarvamAI.SpeechToTextModel,
        mode: 'codemix',
        language_code: (input.languageCode || 'unknown') as SarvamAI.SpeechToTextLanguage,
      })
      .withRawResponse();

    const latencyMs = Date.now() - start;
    const meta = extractResponseMeta(rawResponse.headers, data.request_id);

    const rec = recordApiCall({
      product: 'saaras_v4',
      operation: 'speechToText.transcribe',
      model: config.sttModel,
      cached: false,
      mocked: false,
      latencyMs,
      requestId: meta.requestId,
      warnings: meta.warnings,
    });

    return {
      transcript: data.transcript ?? '',
      languageCode: data.language_code ?? input.languageCode ?? 'unknown',
      cached: false,
      mocked: false,
      requestId: meta.requestId,
      latencyMs,
      warnings: meta.warnings,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [rec],
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to transcribe speech');
  }
}

export async function generatePrepPack(
  req: PrepPackRequest
): Promise<PrepPackResponse> {
  const sessionId = req.sessionId ?? 'anonymous-local';
  const config = getSarvamConfig();
  const useMock = isMockMode();

  const cacheKey = hashCacheKey(
    'prep',
    req.city.trim().toLowerCase(),
    req.languageCode,
    req.category,
    req.topic.trim().toLowerCase(),
    useMock ? 'mock' : 'live'
  );

  const cached = prepPackCache.get(cacheKey);
  if (cached) {
    const rec = recordApiCall({
      product: 'sarvam_105b',
      operation: 'prep.generate',
      model: config.reasoningModel,
      cached: true,
      mocked: useMock,
      latencyMs: 1,
      requestId: cached.requestId,
      warnings: null,
    });
    return {
      ...cached,
      cached: true,
      mocked: useMock,
      latencyMs: 1,
      warnings: null,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [rec],
    };
  }

  if (useMock) {
    const mocked = mockPrepPack(req, false);
    prepPackCache.set(cacheKey, {
      phrases: mocked.phrases,
      requestId: mocked.requestId,
      warnings: null,
    });
    const rec = recordApiCall({
      product: 'sarvam_105b',
      operation: 'prep.generate',
      model: config.reasoningModel,
      cached: false,
      mocked: true,
      latencyMs: mocked.latencyMs,
      requestId: mocked.requestId,
      warnings: null,
    });
    return {
      ...mocked,
      recordedCalls: [rec],
    };
  }

  try {
    const client = createSdkClient();
    checkAndConsumeQuota(sessionId);

    const { system, user } = buildPrepPackPrompts(req);
    const start = Date.now();
    const { data, rawResponse } = await client.chat
      .completionsV2({
        model: config.reasoningModel as SarvamAI.V2ModelIds,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_tokens: clampChatTokens(600, 'prep'),
        reasoning_effort: 'low',
        temperature: 0.4,
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'prep_pack', strict: true, schema: PREP_PACK_SCHEMA },
        },
      })
      .withRawResponse();

    const latencyMs = Date.now() - start;
    const meta = extractResponseMeta(rawResponse.headers, data.id);
    const rawContent = data.choices?.[0]?.message?.content ?? '';

    const rec = recordApiCall({
      product: 'sarvam_105b',
      operation: 'chat.completionsV2',
      model: config.reasoningModel,
      cached: false,
      mocked: false,
      latencyMs,
      requestId: meta.requestId,
      warnings: meta.warnings,
    });

    const { data: parsed } = parseStructuredJson<Partial<PrepPackPromptPayload>>(
      rawContent,
      {}
    );

    const parsedPhrases = Array.isArray(parsed.phrases)
      ? parsed.phrases
          .filter((p) => p && typeof p === 'object')
          .slice(0, 6)
          .map((p) => ({
            category: sanitizePrepCategory(p.category, req.category),
            english: typeof p.english === 'string' ? p.english.trim() : '',
            nativeScript: typeof p.nativeScript === 'string' ? p.nativeScript.trim() : '',
            romanized: typeof p.romanized === 'string' ? p.romanized.trim() : '',
            culturalTip: typeof p.culturalTip === 'string' ? p.culturalTip.trim() : '',
          }))
          .filter((p) => p.english && (p.nativeScript || p.romanized))
      : [];

    const phrases =
      parsedPhrases.length > 0 ? parsedPhrases : mockPrepPack(req).phrases;

    prepPackCache.set(cacheKey, {
      phrases,
      requestId: meta.requestId,
      warnings: meta.warnings,
    });

    return {
      phrases,
      cached: false,
      mocked: false,
      requestId: meta.requestId,
      latencyMs,
      warnings: meta.warnings,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [rec],
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to generate prep phrase pack');
  }
}

export async function evaluatePractice(
  req: PracticeEvalRequest
): Promise<PracticeEvalResponse> {
  const sessionId = req.sessionId ?? 'anonymous-local';
  const config = getSarvamConfig();

  if (isMockMode()) {
    const mocked = mockPracticeEval(req);
    const rec = recordApiCall({
      product: 'sarvam_prism',
      operation: 'practice.evaluate',
      model: 'sarvam-prism',
      cached: false,
      mocked: true,
      latencyMs: mocked.latencyMs,
      requestId: mocked.requestId,
      warnings: null,
    });
    return {
      ...mocked,
      recordedCalls: [rec],
    };
  }

  try {
    const recordedCalls: ApiCallRecord[] = [];
    const client = createSdkClient();
    checkAndConsumeQuota(sessionId);

    const start = Date.now();
    const { data, rawResponse } = await client.decisions
      .create({
        model: 'sarvam-prism',
        state: {
          city: req.city,
          language: req.languageName,
          targetNative: req.targetNative,
          targetRomanized: req.targetRomanized,
          targetEnglish: req.targetEnglish,
          learnerSpoken: req.spokenTranscript,
        },
        questions: {
          mastery: {
            type: 'score',
            instructions:
              'Score how accurately and intelligibly the learner spoke the target phrase (even if transcribed across Indic/Latin scripts).',
            criteria: [
              'completely off-topic or unintelligible',
              'barely recognizable fragments',
              'partially understood with major word gaps',
              'clear and mostly accurate with minor variation',
              'accurate, natural, and confident',
            ],
          },
          politeness: {
            type: 'score',
            instructions:
              'Score how polite, respectful, and culturally appropriate the learner phrasing is.',
            criteria: [
              'rude or abrupt',
              'blunt or overly casual',
              'acceptable neutral tone',
              'polite and respectful',
              'warm, culturally natural, and respectful',
            ],
          },
        },
      })
      .withRawResponse();

    const latencyMs = Date.now() - start;
    const meta = extractResponseMeta(rawResponse.headers);

    recordedCalls.push(
      recordApiCall({
        product: 'sarvam_prism',
        operation: 'decisions.create',
        model: 'sarvam-prism',
        cached: false,
        mocked: false,
        latencyMs,
        requestId: meta.requestId,
        warnings: meta.warnings,
      })
    );

    const masteryAns = data.answers?.mastery;
    const politenessAns = data.answers?.politeness;

    const masteryProbability =
      masteryAns && masteryAns.type === 'score'
        ? Number(Math.max(0, Math.min(1, masteryAns.score / 4)).toFixed(2))
        : 0.6;

    const politenessProbability =
      politenessAns && politenessAns.type === 'score'
        ? Number(Math.max(0, Math.min(1, politenessAns.score / 4)).toFixed(2))
        : 0.75;

    let verdict: PracticeVerdict = 'keep_practicing';
    if (masteryProbability >= 0.78) {
      verdict = 'mastered';
    } else if (masteryProbability >= 0.52) {
      verdict = 'close';
    }

    let feedbackTip =
      verdict === 'mastered'
        ? `Spot-on! Your ${req.languageName} delivery sounded confident and natural for ${req.city}.`
        : verdict === 'close'
          ? `Nice try! Replay the slow audio once and match "${req.targetRomanized}".`
          : `Keep going! Listen to the slow phrasing first, then repeat "${req.targetRomanized}".`;
    let naturalAlternative: string | undefined;

    // Optional Sarvam 105B bespoke coaching tip (gracefully skipped if quota is tight)
    try {
      checkAndConsumeQuota(sessionId);
      const coachStart = Date.now();
      const { system, user } = buildPracticeCoachPrompts(
        req,
        masteryProbability,
        politenessProbability
      );
      const coachRes = await client.chat
        .completionsV2({
          model: config.chatModel as SarvamAI.V2ModelIds,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          max_tokens: clampChatTokens(180, 'live'),
          temperature: 0.35,
          response_format: { type: 'json_object' },
        })
        .withRawResponse();

      const coachMeta = extractResponseMeta(
        coachRes.rawResponse.headers,
        coachRes.data.id
      );
      recordedCalls.push(
        recordApiCall({
          product: 'sarvam_105b',
          operation: 'practice.coach',
          model: config.chatModel,
          cached: false,
          mocked: false,
          latencyMs: Date.now() - coachStart,
          requestId: coachMeta.requestId,
          warnings: coachMeta.warnings,
        })
      );

      const rawCoach = coachRes.data.choices?.[0]?.message?.content ?? '';
      const { data: coachParsed } = parseStructuredJson<
        Partial<PracticeCoachPromptPayload>
      >(rawCoach, {});
      // Ensure coaching tip stays readable in English even if the LLM slips into native script only
      const rawTip =
        typeof coachParsed.feedbackTip === 'string' ? coachParsed.feedbackTip.trim() : '';
      const englishWordCount = (rawTip.match(/[A-Za-z]{2,}/g) ?? []).length;
      if (rawTip && (!containsIndicScript(rawTip) || englishWordCount >= 4)) {
        feedbackTip = rawTip;
      }
      if (
        typeof coachParsed.naturalAlternative === 'string' &&
        coachParsed.naturalAlternative.trim()
      ) {
        naturalAlternative = coachParsed.naturalAlternative.trim();
      }
    } catch {
      // Retain Prism-derived deterministic coaching tip
    }

    return {
      masteryProbability,
      politenessProbability,
      verdict,
      feedbackTip,
      naturalAlternative,
      requestId: meta.requestId,
      latencyMs,
      cached: false,
      mocked: false,
      warnings: meta.warnings,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls,
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to evaluate spoken practice');
  }
}

export interface ScanStreetDocumentInput {
  fileBuffer: Buffer;
  mimeType: string;
  filename?: string;
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  sessionId?: string;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' · ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

function mapLanguageForDocAi(languageCode: LanguageCode): string {
  if (languageCode === 'od-IN') return 'or-IN';
  return languageCode;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function scanStreetDocument(
  input: ScanStreetDocumentInput
): Promise<SignScanResponse> {
  const sessionId = input.sessionId ?? 'anonymous-local';
  validateDocumentSize(input.fileBuffer.byteLength);

  const fileSha = crypto.createHash('sha256').update(input.fileBuffer).digest('hex');
  const cacheKey = hashCacheKey('docai-scan', fileSha, input.languageCode, input.city);

  const cached = documentScanCache.get(cacheKey);
  if (cached) {
    const rec = recordApiCall({
      product: 'document_ai',
      operation: 'docAi.parse',
      model: 'sarvam-vision-v1',
      cached: true,
      mocked: false,
      latencyMs: 2,
      requestId: cached.requestId,
      warnings: cached.warnings,
    });
    return {
      ...cached,
      cached: true,
      mocked: false,
      latencyMs: 2,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [rec],
    };
  }

  if (isMockMode()) {
    const mocked = mockScanDocument({
      city: input.city,
      languageName: input.languageName,
      languageCode: input.languageCode,
      sessionId,
    });
    const rec = recordApiCall({
      product: 'document_ai',
      operation: 'docAi.parse',
      model: 'sarvam-vision-v1 (mock)',
      cached: false,
      mocked: true,
      latencyMs: mocked.latencyMs,
      requestId: mocked.requestId,
      warnings: null,
    });
    return {
      ...mocked,
      recordedCalls: [rec],
    };
  }

  try {
    const config = getSarvamConfig();
    const client = createSdkClient();
    const recordedCalls: ApiCallRecord[] = [];
    checkAndConsumeQuota(sessionId);

    const cleanMime = (input.mimeType || 'image/png').split(';')[0].trim().toLowerCase();
    const ext =
      cleanMime === 'application/pdf'
        ? 'pdf'
        : cleanMime === 'image/jpeg'
          ? 'jpg'
          : cleanMime === 'image/tiff'
            ? 'tiff'
            : 'png';
    const filename = input.filename?.trim() || `street-sign.${ext}`;

    const start = Date.now();
    const submitParse = async (lang: string) =>
      client.docAi
        .parse({
          file: [
            {
              data: input.fileBuffer,
              filename,
              contentType: cleanMime,
              contentLength: input.fileBuffer.byteLength,
            },
          ],
          language: lang,
          output_format: 'json',
          content_type: 'mixed',
          auto_orient: true,
        })
        .withRawResponse();

    let parseRes;
    try {
      parseRes = await submitParse(mapLanguageForDocAi(input.languageCode));
    } catch (firstErr) {
      if (firstErr instanceof SarvamAIError && firstErr.statusCode === 400) {
        parseRes = await submitParse('indic');
      } else {
        throw firstErr;
      }
    }

    const jobId = parseRes.data.job_id;
    let status = parseRes.data.status;
    let pageCount = 1;
    const pollDeadline = Date.now() + 28_000;

    while (
      status !== 'completed' &&
      status !== 'partially_completed' &&
      status !== 'failed' &&
      status !== 'rejected' &&
      Date.now() < pollDeadline
    ) {
      await sleepMs(650);
      const st = await client.docAi.getStatus(jobId);
      status = st.status;
      if (typeof st.usage?.pages_total === 'number' && st.usage.pages_total > 0) {
        pageCount = st.usage.pages_total;
      }
    }

    if (status === 'failed' || status === 'rejected') {
      throw new SarvamGatewayError(
        `Document AI could not read this photo (job status: ${status}). Try a clearer photo with good lighting.`,
        422,
        jobId
      );
    }

    if (status !== 'completed' && status !== 'partially_completed') {
      throw new SarvamGatewayError(
        'Document AI is taking longer than expected. Please try a smaller or clearer photo.',
        504,
        jobId
      );
    }

    const resultsRaw = await client.docAi.getResults(jobId).withRawResponse();
    const docAiLatencyMs = Date.now() - start;
    const docMeta = extractResponseMeta(resultsRaw.rawResponse.headers, jobId);

    const parsedResults = resultsRaw.data as SarvamAI.DocAiParseResults;
    const blocks: Array<{ text: string; readingOrder: number; pageNum: number }> = [];
    const docWarnings: string[] = [];

    for (const doc of parsedResults.documents ?? []) {
      if (typeof doc.page_count === 'number' && doc.page_count > 0) {
        pageCount = Math.max(pageCount, doc.page_count);
      }
      if (Array.isArray(doc.warnings) && doc.warnings.length > 0) {
        docWarnings.push(JSON.stringify(doc.warnings));
      }
      for (const page of doc.pages ?? []) {
        const pNum = page.page_num ?? 1;
        for (const block of page.blocks ?? []) {
          const cleaned = stripHtmlTags(block.text ?? '');
          if (cleaned) {
            blocks.push({
              text: cleaned,
              readingOrder: block.reading_order ?? 999,
              pageNum: pNum,
            });
          }
        }
      }
    }

    blocks.sort((a, b) => a.pageNum - b.pageNum || a.readingOrder - b.readingOrder);
    const rawExtractedText = blocks.map((b) => b.text).join('\n').trim();
    const combinedWarnings =
      docWarnings.length > 0
        ? [docMeta.warnings, ...docWarnings].filter(Boolean).join('; ')
        : docMeta.warnings;

    recordedCalls.push(
      recordApiCall({
        product: 'document_ai',
        operation: 'docAi.parse',
        model: 'sarvam-vision-v1',
        cached: false,
        mocked: false,
        latencyMs: docAiLatencyMs,
        requestId: docMeta.requestId,
        warnings: combinedWarnings,
      })
    );

    if (!rawExtractedText) {
      throw new SarvamGatewayError(
        'No readable text was detected in this photo. Try moving closer to the signboard or menu.',
        422,
        jobId
      );
    }

    let documentType: SignScanResponse['documentType'] = 'signboard';
    let headlineEnglish = `Scanned local ${input.languageName} sign in ${input.city}.`;
    let navigationTip =
      'Tap Listen on any item below to hear how to say it aloud to a local vendor or driver.';
    let items: SignScanItem[] = [];
    let suggestedCityNote: ExtractedCityNotePayload | undefined;

    // Structure & translate the parsed street text for spoken navigation (Sarvam 105B)
    try {
      checkAndConsumeQuota(sessionId);
      const llmStart = Date.now();
      const { system, user } = buildSignDigestPrompts({
        city: input.city,
        languageName: input.languageName,
        languageCode: input.languageCode,
        extractedText: rawExtractedText,
      });

      const llmRes = await client.chat
        .completionsV2({
          model: config.chatModel as SarvamAI.V2ModelIds,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          max_tokens: clampChatTokens(500, 'prep'),
          temperature: 0.25,
          response_format: { type: 'json_object' },
        })
        .withRawResponse();

      const llmMeta = extractResponseMeta(llmRes.rawResponse.headers, llmRes.data.id);
      recordedCalls.push(
        recordApiCall({
          product: 'sarvam_105b',
          operation: 'docAi.digest',
          model: config.chatModel,
          cached: false,
          mocked: false,
          latencyMs: Date.now() - llmStart,
          requestId: llmMeta.requestId,
          warnings: llmMeta.warnings,
        })
      );

      const rawContent = llmRes.data.choices?.[0]?.message?.content ?? '';
      const { data: digest } = parseStructuredJson<SignDigestPromptPayload>(rawContent, {});

      documentType = sanitizeSignDocumentType(digest.documentType);
      if (typeof digest.headlineEnglish === 'string' && digest.headlineEnglish.trim()) {
        headlineEnglish = digest.headlineEnglish.trim();
      }
      if (typeof digest.navigationTip === 'string' && digest.navigationTip.trim()) {
        navigationTip = digest.navigationTip.trim();
      }

      if (Array.isArray(digest.items)) {
        items = digest.items
          .filter(
            (it) =>
              it &&
              typeof it.english === 'string' &&
              it.english.trim().length > 0 &&
              typeof it.nativeScript === 'string' &&
              it.nativeScript.trim().length > 0
          )
          .slice(0, 6)
          .map((it) => ({
            english: it.english!.trim(),
            romanized:
              typeof it.romanized === 'string' && it.romanized.trim()
                ? it.romanized.trim()
                : it.english!.trim(),
            nativeScript: it.nativeScript!.trim(),
            note: typeof it.note === 'string' && it.note.trim() ? it.note.trim() : undefined,
          }));
      }

      if (
        digest.suggestedCityNote &&
        typeof digest.suggestedCityNote.title === 'string' &&
        digest.suggestedCityNote.title.trim() &&
        typeof digest.suggestedCityNote.content === 'string' &&
        digest.suggestedCityNote.content.trim()
      ) {
        suggestedCityNote = {
          title: digest.suggestedCityNote.title.trim(),
          content: digest.suggestedCityNote.content.trim(),
          category: sanitizeCityNoteCategory(digest.suggestedCityNote.category),
        };
      }
    } catch {
      // Fall back to Mayura translation so the user still gets immediate navigation help
      try {
        const translated = await translateWithMayura(
          client,
          rawExtractedText.slice(0, 450),
          input.languageCode,
          'en-IN',
          sessionId,
          recordedCalls
        );
        if (translated?.translatedText) {
          headlineEnglish = translated.translatedText;
        }
      } catch {
        // Keep raw extracted text visible
      }
    }

    if (items.length === 0) {
      const lines = rawExtractedText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 5);
      items = lines.map((line) => ({
        english: headlineEnglish,
        romanized: line,
        nativeScript: line,
      }));
    }

    const totalLatencyMs = Date.now() - start;
    const payloadToCache = {
      documentType,
      headlineEnglish,
      navigationTip,
      rawExtractedText,
      items,
      suggestedCityNote,
      pageCount,
      blockCount: blocks.length,
      jobId,
      requestId: docMeta.requestId,
      warnings: combinedWarnings,
    };

    documentScanCache.set(cacheKey, payloadToCache);

    return {
      ...payloadToCache,
      latencyMs: totalLatencyMs,
      cached: false,
      mocked: false,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls,
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to scan street signboard or menu');
  }
}
