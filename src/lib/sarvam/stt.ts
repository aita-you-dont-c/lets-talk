import type { SarvamAI } from 'sarvamai';
import type { LanguageCode, SttResponse, UserLanguage } from '@/types';
import { getSarvamConfig, isMockMode } from './env';
import { checkAndConsumeQuota, getGuardrailStatus, validateSttAudioSize } from './guardrails';
import { mockStt } from './mock';
import { ANONYMOUS, asSample, createSdkClient, extractResponseMeta, toSafeGatewayError } from './sdk';
import { recordApiCall } from './telemetry';

export interface TranscribeSpeechInput {
  audioBuffer: Buffer;
  mimeType?: string;
  filename?: string;
  languageCode?: LanguageCode | string;
  /** Sample mode only: which language the user speaks when `languageCode` is "unknown". */
  userLanguage?: UserLanguage;
  /** Sample mode only: the line being practised. Ignored live. */
  expected?: string;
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
  const sessionId = input.sessionId ?? ANONYMOUS;
  const config = getSarvamConfig();

  validateSttAudioSize(input.audioBuffer.byteLength);

  if (isMockMode()) {
    const mocked = mockStt(input.languageCode ?? 'unknown', sessionId, input);
    return asSample('saaras_v4', 'speechToText.transcribe', config.sttModel, mocked);
  }

  try {
    const routeStart = Date.now();
    // Interactive STT must fail fast instead of hiding retry backoff inside one request.
    const client = createSdkClient({ maxRetries: 0, timeoutInSeconds: 10 });
    checkAndConsumeQuota(sessionId);

    const cleanMime = (input.mimeType ?? 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const filename = input.filename?.trim() || `recording.${extensionForMime(cleanMime)}`;

    const sdkStart = Date.now();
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

    const sarvamElapsedMs = Date.now() - sdkStart;
    const latencyMs = Date.now() - routeStart;
    const meta = extractResponseMeta(rawResponse.headers, data.request_id);
    const detectedLanguageCode = data.language_code ?? input.languageCode ?? 'unknown';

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
    // Zero-PII payload diagnostics for isolating upload vs. upstream Sarvam latency.
    rec.sarvamElapsedMs = sarvamElapsedMs;
    rec.audioBytes = input.audioBuffer.byteLength;
    rec.audioMime = cleanMime;

    return {
      transcript: data.transcript ?? '',
      languageCode: detectedLanguageCode,
      detectedLanguageCode,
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
