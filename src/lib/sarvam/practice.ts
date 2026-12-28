import type { PracticeEvalRequest, PracticeEvalResponse, PracticeVerdict } from '@/types';
import { alignParts, splitWords } from './align';
import { isMockMode } from './env';
import { checkAndConsumeQuota, getGuardrailStatus } from './guardrails';
import { mockPracticeEval, noteMockCity } from './mock';
import { ANONYMOUS, asSample, createSdkClient, extractResponseMeta, SarvamGatewayError, toSafeGatewayError } from './sdk';
import { recordApiCall } from './telemetry';

/** How sure Prism must be that a line would be understood. In live checks, good tries scored 0.87 and up, bad ones 0.53 and under. */
const CAME_THROUGH_AT = 0.7;
const UNCERTAIN_AT = 0.5;

export async function evaluatePractice(
  req: PracticeEvalRequest
): Promise<PracticeEvalResponse> {
  const sessionId = req.sessionId ?? ANONYMOUS;
  const street = req.mode === 'street';
  const targetLine = req.targetNative.trim() || req.targetRomanized.trim();

  if (isMockMode()) {
    noteMockCity(req.languageCode, sessionId);
    return asSample('sarvam_prism', 'practice.evaluate', 'sarvam-prism', mockPracticeEval({ ...req, sessionId }));
  }

  try {
    const client = createSdkClient({ maxRetries: 1, timeoutInSeconds: 20 });
    checkAndConsumeQuota(sessionId);

    const start = Date.now();
    const { data, rawResponse } = await client.decisions
      .create({
        model: 'sarvam-prism',
        state: {
          city: req.city,
          language: req.languageName,
          heard: req.spokenTranscript,
          ...(street
            ? {}
            : { target: targetLine, targetSound: req.targetRomanized, targetMeaning: req.targetEnglish }),
        },
        questions: {
          came_through: {
            type: 'noul',
            instructions: street
              ? 'A learner said the line in `heard` to a local in this city. It is a speech-to-text transcript. Would the local understand what the learner means?'
              : 'A learner tried to say the line in `target`. `heard` is a speech-to-text transcript of what they said, and may be in another script. Would a local understand it as the target line?',
            criteria: {
              true: 'Understood at once. Small differences in spelling, accent, word endings or politeness are fine.',
              false: 'A word that matters is missing or wrong, it means something else, or it makes no sense.',
            },
          },
          politeness: {
            type: 'score',
            instructions: 'How polite is the line in `heard`?',
            criteria: ['rude', 'blunt', 'neutral', 'polite', 'warm and respectful'],
          },
        },
      })
      .withRawResponse();

    const latencyMs = Date.now() - start;
    const meta = extractResponseMeta(rawResponse.headers);
    const recordedCalls = [
      recordApiCall({
        product: 'sarvam_prism',
        operation: 'decisions.create',
        model: 'sarvam-prism',
        cached: false,
        mocked: false,
        latencyMs,
        ...meta,
      }),
    ];

    const decision = data.answers?.came_through;
    if (decision?.type !== 'noul' || !Number.isFinite(decision.noul)) {
      throw new SarvamGatewayError('No decision came back. Please try again.', 502, meta.requestId, 'UPSTREAM_INVALID');
    }
    const cameThrough = decision.noul >= CAME_THROUGH_AT;
    const politeness = data.answers?.politeness;
    const share = (value: number) => Number(Math.max(0, Math.min(1, value)).toFixed(2));
    const verdict: PracticeVerdict = cameThrough
      ? 'mastered'
      : decision.noul >= UNCERTAIN_AT
        ? 'uncertain'
        : 'keep_practicing';

    return {
      cameThrough,
      parts: street
        ? splitWords(req.spokenTranscript).map((word) => ({ target: word, hit: cameThrough }))
        : alignParts(targetLine, req.spokenTranscript, req.languageCode, cameThrough),
      masteryProbability: share(decision.noul),
      politenessProbability: politeness?.type === 'score' ? share(politeness.score / 4) : 0.75,
      verdict,
      feedbackTip: cameThrough
        ? 'That came through.'
        : verdict === 'uncertain'
          ? "Couldn't tell clearly. Did it come out right?"
          : 'Listen once, then try it again.',
      heardSummary: req.spokenTranscript.trim(),
      ...meta,
      latencyMs,
      cached: false,
      mocked: false,
      guardrailStatus: getGuardrailStatus(sessionId),
      recordedCalls,
    };
  } catch (err) {
    toSafeGatewayError(err, 'Failed to evaluate spoken practice');
  }
}
