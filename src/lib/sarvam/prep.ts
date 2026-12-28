import type { ApiCallRecord, Bi, PrepPackRequest, PrepPackResponse } from '@/types';
import { soundFor } from '@/lib/script';
import { hashCacheKey, prepPackCache } from './cache';
import { inLocalScript, isMeaningFor, mendMeaning } from './direction';
import { getSarvamConfig, isMockMode } from './env';
import { getGuardrailStatus } from './guardrails';
import { mockPrepPack, noteMockCity } from './mock';
import { buildPrepPackPrompts, PREP_PACK_PHRASE_COUNT } from './prompts';
import {
  ANONYMOUS,
  asSample,
  askJson,
  createSdkClient,
  listOf,
  missingApiKeyError,
  SarvamGatewayError,
  textOf,
  toSafeGatewayError,
  translateWithMayura,
} from './sdk';
import { shapePrepPhrase, soundBiFor } from './shape';
import { biKey, hasAnyBi } from '@/lib/i18n/languages';
import { recordApiCall } from './telemetry';

export async function generatePrepPack(
  req: PrepPackRequest
): Promise<PrepPackResponse> {
  const sessionId = req.sessionId ?? ANONYMOUS;
  const user = req.userLanguage ?? 'en-IN';
  const config = getSarvamConfig();
  const { chatModel } = config;
  const useMock = isMockMode();
  if (!useMock && !config.apiKey) {
    throw missingApiKeyError();
  }
  if (useMock) noteMockCity(req.languageCode, sessionId);

  const role = req.role?.trim() ?? '';
  const situation = req.situation?.trim() ?? '';
  const effectiveTopic =
    req.topic?.trim() ||
    [role && `Talking to: ${role}`, situation && `Situation: ${situation}`].filter(Boolean).join(' — ') ||
    'Everyday street basics';
  const normalizedReq: PrepPackRequest = {
    ...req,
    role: role || undefined,
    situation: situation || undefined,
    topic: effectiveTopic,
  };

  const cacheKey = hashCacheKey(
    'prep',
    normalizedReq.city.trim().toLowerCase(),
    normalizedReq.languageCode,
    user,
    normalizedReq.category,
    role.toLowerCase(),
    situation.toLowerCase(),
    effectiveTopic.toLowerCase(),
    useMock ? 'mock' : 'live'
  );

  const cached = prepPackCache.get(cacheKey);
  if (cached) {
    const call = {
      cached: true,
      mocked: useMock,
      latencyMs: 1,
      requestId: cached.requestId,
      warnings: null,
    };
    return {
      ...cached,
      ...call,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls: [
        recordApiCall({ product: 'sarvam_105b', operation: 'prep.generate', model: chatModel, ...call }),
      ],
    };
  }

  if (useMock) {
    const mocked = mockPrepPack({ ...normalizedReq, sessionId });
    prepPackCache.set(cacheKey, { phrases: mocked.phrases, requestId: mocked.requestId, warnings: null });
    return asSample('sarvam_105b', 'prep.generate', chatModel, mocked);
  }

  try {
    const start = Date.now();
    const recordedCalls: ApiCallRecord[] = [];
    const client = createSdkClient({ maxRetries: 1, timeoutInSeconds: 20 });
    let lastMeta: { requestId: string; warnings: string | null } = { requestId: '', warnings: null };

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { data, meta } = await askJson(client, buildPrepPackPrompts(normalizedReq), {
        name: 'prep_pack',
        operation: 'chat.completionsV2',
        model: chatModel,
        tier: 'prep',
        temperature: attempt === 0 ? 0.35 : 0.2,
        sessionId,
        collector: recordedCalls,
      });
      lastMeta = meta;

      const rawItems = listOf(data.phrases).slice(0, PREP_PACK_PHRASE_COUNT);
      const resolvedItems: Array<{
        who: 'you' | 'them';
        nativeScript: string;
        meaning: string;
        meaningBi?: Bi;
      }> = [];

      for (const phrase of rawItems) {
        const nativeScript = textOf(phrase.nativeScript);
        if (!inLocalScript(nativeScript, normalizedReq.languageCode)) continue;

        const who: 'you' | 'them' = phrase.who === 'them' ? 'them' : 'you';
        const fallbackMeaning = mendMeaning(textOf(phrase.meaning), user);
        const rawEn = mendMeaning(textOf(phrase.meaningEn), 'en-IN');
        const rawHi = mendMeaning(textOf(phrase.meaningHi), 'hi-IN');

        const meaningEn = isMeaningFor(rawEn, 'en-IN')
          ? rawEn
          : user === 'en-IN' && isMeaningFor(fallbackMeaning, 'en-IN')
            ? fallbackMeaning
            : '';
        let meaningHi = isMeaningFor(rawHi, 'hi-IN')
          ? rawHi
          : user === 'hi-IN' && isMeaningFor(fallbackMeaning, 'hi-IN')
            ? fallbackMeaning
            : '';

        if (user === 'hi-IN' && !meaningHi) {
          meaningHi = await translateWithMayura(
            client,
            meaningEn || nativeScript,
            meaningEn ? 'en-IN' : normalizedReq.languageCode,
            'hi-IN',
            sessionId,
            recordedCalls
          )
            .then((tr) => mendMeaning(tr.translatedText, 'hi-IN'))
            .catch(() => '');
        }

        let finalEn = meaningEn;
        if (user === 'en-IN' && !finalEn) {
          finalEn = await translateWithMayura(
            client,
            nativeScript,
            normalizedReq.languageCode,
            'en-IN',
            sessionId,
            recordedCalls
          )
            .then((tr) => tr.translatedText)
            .catch(() => '');
        }

        // Readers beyond English and Hindi: their own field, else Mayura from the English (or the line).
        const ownKey = biKey(user);
        let meaningOwn = '';
        if (ownKey !== 'en' && ownKey !== 'hi') {
          const rawOwn = mendMeaning(textOf(phrase.meaningReader), user);
          meaningOwn = isMeaningFor(rawOwn, user) ? rawOwn : isMeaningFor(fallbackMeaning, user) ? fallbackMeaning : '';
          if (!meaningOwn) {
            meaningOwn = await translateWithMayura(
              client,
              meaningEn || nativeScript,
              meaningEn ? 'en-IN' : normalizedReq.languageCode,
              user,
              sessionId,
              recordedCalls
            )
              .then((tr) => mendMeaning(tr.translatedText, user))
              .catch(() => '');
          }
        }

        const meaning = ownKey === 'hi' ? meaningHi : ownKey === 'en' ? finalEn : meaningOwn;
        if (!isMeaningFor(meaning, user)) continue;

        const meaningBi: Bi = {
          ...(finalEn ? { en: finalEn } : {}),
          ...(meaningHi ? { hi: meaningHi } : {}),
          ...(meaningOwn ? { [ownKey]: meaningOwn } : {}),
        };
        resolvedItems.push({
          who,
          nativeScript,
          meaning,
          ...(hasAnyBi(meaningBi) ? { meaningBi } : {}),
        });
      }

      const phrases = resolvedItems.map((line) =>
        shapePrepPhrase(normalizedReq, {
          ...line,
          sound: soundFor(line.nativeScript, normalizedReq.languageCode, user),
          soundBi: soundBiFor(line.nativeScript, normalizedReq.languageCode),
          situation: situation || undefined,
        })
      );

      if (phrases.length > 0) {
        if (phrases.length === PREP_PACK_PHRASE_COUNT) {
          prepPackCache.set(cacheKey, { phrases, ...meta });
        }
        return {
          phrases,
          ...meta,
          latencyMs: Date.now() - start,
          cached: false,
          mocked: false,
          guardrailStatus: getGuardrailStatus(sessionId),
          recordedCalls,
        };
      }
    }

    throw new SarvamGatewayError(
      'No lines came back. Please try again.',
      502,
      lastMeta.requestId,
      'UPSTREAM_INVALID'
    );
  } catch (err) {
    toSafeGatewayError(err, 'Failed to generate prep phrase pack');
  }
}
