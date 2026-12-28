import crypto from 'node:crypto';
import type {
  ApiCallRecord,
  BridgeTurnRequest,
  BridgeTurnResponse,
  SoundRequest,
  SoundResponse,
} from '@/types';
import { soundFor } from '@/lib/script';
import { directionOf, fitsReader, inLocalScript, isMeaningFor, mendMeaning } from './direction';
import { getSarvamConfig, isMockMode } from './env';
import { getGuardrailStatus, GuardrailError } from './guardrails';
import { mockBridgeTurn, noteMockCity } from './mock';
import { wordForOne } from './numbers';
import { buildBridgePrompts } from './prompts';
import {
  ANONYMOUS,
  asSample,
  askJson,
  createSdkClient,
  SarvamGatewayError,
  textOf,
  toSafeGatewayError,
  translateWithMayura,
} from './sdk';
import { shapeBridge, soundBiFor } from './shape';

/** Deterministic phonetic sound line (0 credits, 0 quota, < 2ms). */
export async function runSoundLine(req: SoundRequest): Promise<SoundResponse> {
  const sessionId = req.sessionId ?? ANONYMOUS;
  const user = req.userLanguage ?? 'en-IN';
  const start = Date.now();
  const mocked = isMockMode();

  if (mocked) {
    noteMockCity(req.languageCode, sessionId);
  }

  return {
    sound: soundFor(req.text, req.languageCode, user),
    soundBi: soundBiFor(req.text, req.languageCode),
    requestId: `local_${crypto.randomUUID().slice(0, 8)}`,
    latencyMs: Date.now() - start,
    cached: false,
    mocked,
    warnings: null,
    guardrailStatus: getGuardrailStatus(sessionId),
    recordedCalls: [],
  };
}

export async function runBridgeTurn(
  req: BridgeTurnRequest
): Promise<BridgeTurnResponse> {
  const sessionId = req.sessionId ?? ANONYMOUS;
  const user = req.userLanguage ?? 'en-IN';
  const { chatModel } = getSarvamConfig();

  if (isMockMode()) {
    noteMockCity(req.languageCode, sessionId);
    return asSample('sarvam_105b', 'bridge.turn', chatModel, mockBridgeTurn({ ...req, sessionId }));
  }

  try {
    const start = Date.now();
    const recordedCalls: ApiCallRecord[] = [];
    // Interactive bridge turns fail fast instead of stalling behind SDK retry backoff.
    const client = createSdkClient({ maxRetries: 0, timeoutInSeconds: 10 });
    const { saidLocally, needsNative, needsMeaning } = directionOf(req);

    let nativeScript = needsNative ? '' : req.text.trim();
    let meaning = needsMeaning ? '' : req.text.trim();
    let isTip = false;

    if (needsNative || needsMeaning) {
      try {
        const { data } = await askJson(client, buildBridgePrompts(req, { needsNative, needsMeaning }), {
          name: 'turn',
          operation: 'chat.completionsV2',
          model: chatModel,
          tier: 'live',
          temperature: 0.2,
          sessionId,
          collector: recordedCalls,
        });
        const translation = textOf(data.translation);
        const translatedMeaning = mendMeaning(textOf(data.meaning), user);
        if (needsNative && inLocalScript(translation, req.languageCode)) nativeScript = translation;
        if (needsMeaning && isMeaningFor(translatedMeaning, user)) meaning = translatedMeaning;
        isTip = data.isTip === true;
      } catch (err) {
        if (err instanceof GuardrailError) throw err;
        // Mayura / Sarvam Translate handles direct fallback below.
      }
    }

    if (!nativeScript) {
      const from = !saidLocally && fitsReader(req.text, user) && isMeaningFor(req.text, user) ? user : 'auto';
      const { translatedText } = await translateWithMayura(client, req.text, from, req.languageCode, sessionId, recordedCalls);
      if (!inLocalScript(translatedText, req.languageCode)) {
        throw new SarvamGatewayError('This line could not be translated. Please try again.', 502, undefined, 'UPSTREAM_INVALID');
      }
      nativeScript = translatedText;
    }
    if (!meaning && !inLocalScript(req.text, req.languageCode) && isMeaningFor(req.text, user)) {
      // The local spoke the user's own language.
      meaning = req.text.trim();
    }
    if (!meaning) {
      const { translatedText } = await translateWithMayura(client, nativeScript, req.languageCode, user, sessionId, recordedCalls);
      if (!isMeaningFor(translatedText, user)) {
        throw new SarvamGatewayError('This line could not be translated. Please try again.', 502, undefined, 'UPSTREAM_INVALID');
      }
      meaning = translatedText;
    }
    nativeScript = wordForOne(nativeScript, req.languageCode);

    const soundBi = soundBiFor(nativeScript, req.languageCode);
    const sound = soundFor(nativeScript, req.languageCode, user);

    return shapeBridge(
      req,
      { nativeScript, meaning, sound, soundBi, isTip, saidLocally },
      {
        requestId: recordedCalls[0]?.requestId ?? `local_${crypto.randomUUID().slice(0, 8)}`,
        latencyMs: Date.now() - start,
        cached: false,
        mocked: false,
        warnings: recordedCalls[0]?.warnings ?? null,
        guardrailStatus: getGuardrailStatus(sessionId),
        recordedCalls,
      }
    );
  } catch (err) {
    toSafeGatewayError(err, 'Failed to translate this line');
  }
}
