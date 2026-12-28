import crypto from 'node:crypto';
import { SarvamAI, SarvamAIClient, SarvamAIError } from 'sarvamai';
import type { ApiCallRecord, LanguageCode, SarvamProduct, UserLanguage } from '@/types';
import { hashCacheKey, translationCache } from './cache';
import { getSarvamConfig } from './env';
import { checkAndConsumeQuota, clampChatTokens, getGuardrailStatus, GuardrailError } from './guardrails';
import { parseModelJson, type Prompt } from './prompts';
import { recordApiCall } from './telemetry';

export const ANONYMOUS = 'anonymous-local';

export class SarvamGatewayError extends Error {
  readonly status: number;
  readonly requestId?: string;
  readonly code?: string;

  constructor(message: string, status = 502, requestId?: string, code?: string) {
    super(message);
    this.name = 'SarvamGatewayError';
    this.status = status;
    this.requestId = requestId;
    this.code = code;
  }
}

export function missingApiKeyError(): SarvamGatewayError {
  return new SarvamGatewayError(
    'Live translation is not configured on this server (missing SARVAM_API_KEY). Set SARVAM_MOCK_MODE=true for sample mode.',
    503,
    undefined,
    'MISSING_API_KEY'
  );
}

export interface CreateSdkClientOptions {
  maxRetries?: number;
  timeoutInSeconds?: number;
}

export function createSdkClient(opts?: CreateSdkClientOptions): SarvamAIClient {
  const { apiKey } = getSarvamConfig();
  if (!apiKey) {
    throw missingApiKeyError();
  }
  return new SarvamAIClient({
    apiSubscriptionKey: apiKey,
    maxRetries: opts?.maxRetries ?? 1,
    timeoutInSeconds: opts?.timeoutInSeconds ?? 20,
  });
}

export function extractResponseMeta(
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

export function toSafeGatewayError(err: unknown, fallbackMessage: string): never {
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

export function hasQuotaHeadroom(sessionId: string): boolean {
  const status = getGuardrailStatus(sessionId);
  return (
    status.dailyCallsUsed < status.dailyCallCap &&
    status.sessionCallsUsed < status.sessionCallCap &&
    status.burstCallsLastMinute < status.burstRpmCap
  );
}

export const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
export const listOf = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];

/** Logs a sample-mode answer the way a real call is logged. */
export function asSample<T extends { requestId: string; latencyMs: number }>(
  product: SarvamProduct,
  operation: string,
  model: string,
  answer: T
): T & { recordedCalls: ApiCallRecord[] } {
  const { requestId, latencyMs } = answer;
  const record = recordApiCall({ product, operation, model, cached: false, mocked: true, latencyMs, requestId, warnings: null });
  return { ...answer, recordedCalls: [record] };
}

export interface AskOptions {
  name: string;
  operation: string;
  model: string;
  tier: 'live' | 'prep';
  temperature: number;
  sessionId: string;
  collector: ApiCallRecord[];
  /** Only for the reasoning model, where thinking counts against the token limit. */
  reasoning?: 'low';
}

/** One Sarvam 105B call that answers in a strict JSON shape. */
export async function askJson(client: SarvamAIClient, prompt: Prompt, options: AskOptions) {
  const { name, operation, model, tier, temperature, sessionId, collector, reasoning } = options;
  checkAndConsumeQuota(sessionId);
  const start = Date.now();
  const { data, rawResponse } = await client.chat
    .completionsV2({
      model: model as SarvamAI.V2ModelIds,
      messages: [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
      max_tokens: clampChatTokens(undefined, tier),
      temperature,
      response_format: { type: 'json_schema', json_schema: { name, strict: true, schema: prompt.schema } },
      ...(reasoning ? { reasoning_effort: reasoning } : {}),
      ...(sessionId === ANONYMOUS ? {} : { 'x-session-affinity': sessionId }),
    })
    .withRawResponse();

  const latencyMs = Date.now() - start;
  const meta = extractResponseMeta(rawResponse.headers, data.id);
  collector.push(
    recordApiCall({ product: 'sarvam_105b', operation, model, cached: false, mocked: false, latencyMs, ...meta })
  );
  return { data: parseModelJson(data.choices?.[0]?.message?.content ?? ''), meta, latencyMs };
}

export async function translateWithMayura(
  client: SarvamAIClient,
  text: string,
  sourceLanguage: LanguageCode | UserLanguage | 'auto',
  targetLanguage: LanguageCode | UserLanguage,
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
  const translatedText = data.translated_text?.trim();
  if (!translatedText) {
    throw new SarvamGatewayError('The translation came back empty.', 502, meta.requestId, 'UPSTREAM_INVALID');
  }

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
