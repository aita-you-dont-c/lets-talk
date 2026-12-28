import type {
  ApiCallRecord,
  PersonKind,
  PersonLineHint,
  SimulateStrangerRequest,
  SimulateStrangerResponse,
  SpokenLine,
} from '@/types';
import { soundFor } from '@/lib/script';
import { inLocalScript, isMeaningFor, mendMeaning } from './direction';
import { getSarvamConfig, isMockMode } from './env';
import { getGuardrailStatus } from './guardrails';
import { mockSimulateStranger, noteMockCity } from './mock';
import { stockLine } from './phrasebook';
import { buildSimulateStrangerPrompts, isEchoingUserMessage } from './prompts';
import {
  ANONYMOUS,
  asSample,
  askJson,
  createSdkClient,
  listOf,
  SarvamGatewayError,
  textOf,
  toSafeGatewayError,
  translateWithMayura,
} from './sdk';
import { shapeSimulate } from './shape';
import { STARTERS } from '@/lib/content/starters';
import { KINDS } from '@/lib/content/people';


const bareJob = (text: string) => text.toLowerCase().replace(/^(the|an?)\s+/, '').trim();

/**
 * The person's lines for the pretend local's prompt: the ones the app sent, else the starter lines for the
 * job named in the request ("tea seller" / "The tea stall"), with sounds in Latin and meanings for the reader.
 */
export function personLinesFor(req: SimulateStrangerRequest): PersonLineHint[] | undefined {
  if (req.personLines?.length) return req.personLines.slice(0, 12);
  const role = bareJob(req.localRole ?? '');
  const scene = bareJob(req.scenario ?? '');
  const kind = (Object.keys(KINDS) as PersonKind[]).find((k) => {
    const text = KINDS[k];
    return (
      (role && bareJob(text.pretend.en ?? '') === role) ||
      (scene && bareJob(text.name.en ?? '') === scene)
    );
  });
  const starter = kind && STARTERS[req.languageCode]?.find((p) => p.kind === kind);
  if (!starter) return undefined;
  return starter.lines.slice(0, 12).map((line) => ({
    who: line.who,
    native: line.native,
    sound: line.sound.en,
    meaning: line.meaning.en,
  }));
}

export async function runSimulatedStranger(
  req: SimulateStrangerRequest
): Promise<SimulateStrangerResponse> {
  const sessionId = req.sessionId ?? ANONYMOUS;
  const user = req.userLanguage ?? 'en-IN';
  const { chatModel } = getSarvamConfig();
  const userMessage = (req.userMessage || req.userMessageEnglish || '').trim();
  const normalizedReq: SimulateStrangerRequest = {
    ...req,
    userMessage,
    userMessageEnglish: userMessage,
    personLines: personLinesFor(req),
  };

  if (isMockMode()) {
    noteMockCity(normalizedReq.languageCode, sessionId);
    return asSample('sarvam_105b', 'chat.pretend', chatModel, mockSimulateStranger({ ...normalizedReq, sessionId }));
  }

  try {
    const start = Date.now();
    const recordedCalls: ApiCallRecord[] = [];
    const client = createSdkClient({ maxRetries: 1, timeoutInSeconds: 20 });
    const spoken = (nativeScript: string, meaning: string): SpokenLine => ({
      nativeScript,
      meaning,
      sound: soundFor(nativeScript, normalizedReq.languageCode, user),
    });
    const lastSaid = normalizedReq.recentTurns?.filter((turn) => turn.speaker === 'user').at(-1)?.text ?? '';

    let lastRequestId: string | undefined;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { data, meta } = await askJson(
        client,
        buildSimulateStrangerPrompts(normalizedReq, { strictRetry: attempt === 1 }),
        {
          name: 'reply',
          operation: 'chat.completionsV2',
          model: chatModel,
          tier: 'live',
          temperature: attempt === 0 ? 0.55 : 0.35,
          sessionId,
          collector: recordedCalls,
        }
      );
      lastRequestId = meta.requestId;

      const nativeScript = textOf(data.reply);
      let meaning = mendMeaning(textOf(data.meaning), user);
      const usable = inLocalScript(nativeScript, normalizedReq.languageCode);
      if (usable && !isMeaningFor(meaning, user)) {
        meaning = await translateWithMayura(client, nativeScript, normalizedReq.languageCode, user, sessionId, recordedCalls)
          .then((translated) => translated.translatedText)
          .catch(() => '');
      }

      // The local must answer in the local script, never echo the user's own line back.
      const echoed =
        isEchoingUserMessage([userMessage, req.userMeaning ?? '', lastSaid].filter(Boolean), meaning) ||
        nativeScript.trim() === userMessage;
      if (!usable || !isMeaningFor(meaning, user) || echoed) {
        continue;
      }

      const replies = listOf(data.replies)
        .map((reply) => spoken(textOf(reply.native), mendMeaning(textOf(reply.meaning), user)))
        .filter((reply) => inLocalScript(reply.nativeScript, normalizedReq.languageCode) && isMeaningFor(reply.meaning, user))
        .slice(0, 2);

      return shapeSimulate(
        spoken(nativeScript, meaning),
        replies.length > 0 ? replies : (['yes', 'again'] as const).map((id) => stockLine(id, normalizedReq.languageCode, user)),
        {
          ...meta,
          latencyMs: Date.now() - start,
          cached: false,
          mocked: false,
          guardrailStatus: getGuardrailStatus(sessionId),
          recordedCalls,
        }
      );
    }

    // Never fall back to sample answers in live mode.
    throw new SarvamGatewayError(
      'That did not come across. Please try once more.',
      502,
      lastRequestId,
      'UPSTREAM_INVALID'
    );
  } catch (err) {
    toSafeGatewayError(err, 'Failed to simulate local stranger reply');
  }
}
