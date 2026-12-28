import { SarvamAI, SarvamAIError } from 'sarvamai';
import type { TtsRequest, TtsResponse, UserLanguage } from '@/types';
import { hashCacheKey, ttsCache } from './cache';
import { getExpressiveTtsPublicLabel, getSarvamConfig, isMockMode } from './env';
import { checkAndConsumeQuota, clampTtsText, getGuardrailStatus, GuardrailError } from './guardrails';
import { mockTts, noteMockCity } from './mock';
import {
  ANONYMOUS,
  createSdkClient,
  extractResponseMeta,
  missingApiKeyError,
  SarvamGatewayError,
  toSafeGatewayError,
} from './sdk';
import { recordApiCall } from './telemetry';

const DEFAULT_BULBUL_V4_SPEAKERS: Record<UserLanguage, SarvamAI.TextToSpeechSpeaker> = {
  // Read when the meaning of what a local said is spoken to an English reader.
  'en-IN': 'dev_en_conversational',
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
  languageCode: UserLanguage,
  requested?: string
): SarvamAI.TextToSpeechSpeaker {
  if (requested && VALID_SPEAKER_SET.has(requested)) {
    return requested as SarvamAI.TextToSpeechSpeaker;
  }
  return DEFAULT_BULBUL_V4_SPEAKERS[languageCode] ?? 'shubh_enhi_ads';
}

export async function synthesizeSpeech(req: TtsRequest): Promise<TtsResponse> {
  const sessionId = req.sessionId ?? ANONYMOUS;
  const config = getSarvamConfig();
  const mode = req.mode ?? 'live';
  const safeText = clampTtsText(req.text, mode);
  if (!safeText) {
    throw new GuardrailError('PAYLOAD_TOO_LARGE', 'Text to speak cannot be empty.', 413);
  }

  const pace = Math.max(0.5, Math.min(2.0, Number(req.pace ?? 1.0) || 1.0));
  const useMock = isMockMode();
  if (!useMock && !config.apiKey) {
    throw missingApiKeyError();
  }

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
      modelPublicLabel: cached.modelLabel,
      requestId: cached.requestId,
      latencyMs: 1,
      warnings: cached.warnings,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [rec],
    };
  }

  if (useMock) {
    if (req.languageCode !== 'en-IN') noteMockCity(req.languageCode, sessionId);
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
    const client = createSdkClient({ maxRetries: 1, timeoutInSeconds: 20 });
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
      throw new SarvamGatewayError('TTS returned empty audio payload.', 502, meta.requestId, 'UPSTREAM_INVALID');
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
      modelPublicLabel: modelLabel,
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
