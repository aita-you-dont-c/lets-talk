import crypto from 'node:crypto';
import { SarvamAI, SarvamAIClient, SarvamAIError } from 'sarvamai';
import type { ApiCallRecord, LanguageCode, SignDocumentType, SignScanResponse, UserLanguage } from '@/types';
import { documentScanCache, hashCacheKey, type CachedDocumentScanPayload } from './cache';
import { inLocalScript, isMeaningFor, mendMeaning } from './direction';
import { getSarvamConfig, isMockMode } from './env';
import { checkAndConsumeQuota, getGuardrailStatus, GuardrailError, validateDocumentSize } from './guardrails';
import { mockScanDocument, noteMockCity } from './mock';
import { buildSignDigestPrompts, sanitizeSignDocumentType } from './prompts';
import {
  ANONYMOUS,
  asSample,
  askJson,
  createSdkClient,
  extractResponseMeta,
  listOf,
  missingApiKeyError,
  SarvamGatewayError,
  textOf,
  toSafeGatewayError,
  translateWithMayura,
} from './sdk';
import { shapeSign, shapeSignItem } from './shape';
import { recordApiCall } from './telemetry';

export interface ScanStreetDocumentInput {
  fileBuffer: Buffer;
  mimeType: string;
  filename?: string;
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  userLanguage?: UserLanguage;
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

interface SignText {
  documentType: SignDocumentType;
  headline: string;
  items: Array<{ nativeScript: string; meaning: string }>;
}

/** Makes sense of the text found in a photo. Falls back to a plain translation of its lines. */
async function readSignText(
  client: SarvamAIClient,
  input: ScanStreetDocumentInput,
  extractedText: string,
  sessionId: string,
  collector: ApiCallRecord[]
): Promise<SignText> {
  const user = input.userLanguage ?? 'en-IN';
  try {
    const { data } = await askJson(client, buildSignDigestPrompts({ ...input, extractedText }), {
      name: 'sign',
      operation: 'docAi.digest',
      model: getSarvamConfig().chatModel,
      tier: 'prep',
      temperature: 0.2,
      sessionId,
      collector,
    });
    const headline = mendMeaning(textOf(data.headline), user);
    const items = listOf(data.items)
      .map((item) => ({ nativeScript: textOf(item.nativeScript), meaning: mendMeaning(textOf(item.meaning), user) }))
      .filter((item) => item.nativeScript)
      .slice(0, 6);
    // A line left out without a word could be the dish or the rule they needed, so then all of it is read again below.
    if (items.length > 0 && isMeaningFor(headline, user) && items.every((item) => isMeaningFor(item.meaning, user))) {
      return { documentType: sanitizeSignDocumentType(data.documentType), headline, items };
    }
  } catch (err) {
    if (err instanceof GuardrailError) throw err;
  }

  const lines = extractedText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5);
  const source = lines.join('\n').slice(0, 450);
  const readable = input.languageCode === user;
  const translated = readable
    ? source
    : (
        await translateWithMayura(
          client,
          source,
          inLocalScript(source, input.languageCode) ? input.languageCode : 'auto',
          user,
          sessionId,
          collector
        )
      ).translatedText;
  const meanings = translated.split('\n').map((line) => line.trim()).filter(Boolean);
  const sourceLines = source.split('\n');
  // Pair them up only if the lines still match; a wrong pairing would mislead.
  const items =
    meanings.length === sourceLines.length
      ? sourceLines.map((nativeScript, i) => ({ nativeScript, meaning: meanings[i] }))
      : [{ nativeScript: sourceLines.join(' '), meaning: meanings.join(' ') }];
  return { documentType: 'other', headline: meanings[0] ?? translated, items };
}

export async function scanStreetDocument(
  input: ScanStreetDocumentInput
): Promise<SignScanResponse> {
  const sessionId = input.sessionId ?? ANONYMOUS;
  validateDocumentSize(input.fileBuffer.byteLength);

  const fileSha = crypto.createHash('sha256').update(input.fileBuffer).digest('hex');
  const user = input.userLanguage ?? 'en-IN';
  const useMock = isMockMode();
  if (!useMock && !getSarvamConfig().apiKey) {
    throw missingApiKeyError();
  }

  const cacheKey = hashCacheKey(
    'docai-scan',
    fileSha,
    input.languageCode,
    input.city,
    user,
    useMock ? 'mock' : 'live'
  );

  const cached = documentScanCache.get(cacheKey);
  if (cached) {
    const rec = recordApiCall({
      product: 'document_ai',
      operation: 'docAi.parse',
      model: 'sarvam-vision-v1',
      cached: true,
      mocked: useMock,
      latencyMs: 2,
      requestId: cached.requestId,
      warnings: cached.warnings,
    });
    return {
      ...cached,
      cached: true,
      mocked: useMock,
      latencyMs: 2,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [rec],
    };
  }

  if (useMock) {
    noteMockCity(input.languageCode, sessionId);
    return asSample('document_ai', 'docAi.parse', 'sarvam-vision-v1', mockScanDocument({ ...input, sessionId }));
  }

  try {
    const client = createSdkClient({ maxRetries: 1, timeoutInSeconds: 30 });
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

    const sign = await readSignText(client, input, rawExtractedText, sessionId, recordedCalls);
    const payload: CachedDocumentScanPayload = {
      ...shapeSign({
        ...sign,
        items: sign.items.map((item) =>
          shapeSignItem(item, sign.documentType, input.languageCode, user)
        ),
        rawExtractedText,
        pageCount,
        blockCount: blocks.length,
        jobId,
      }),
      requestId: docMeta.requestId,
      warnings: combinedWarnings,
    };
    documentScanCache.set(cacheKey, payload);

    return {
      ...payload,
      latencyMs: Date.now() - start,
      cached: false,
      mocked: false,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls,
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to scan street signboard or menu');
  }
}
