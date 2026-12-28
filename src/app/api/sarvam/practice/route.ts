import type { NextRequest } from 'next/server';
import { evaluatePractice } from '@/lib/sarvam';
import type { PracticeEvalRequest } from '@/types';
import { answerJson, BadRequest, readLabel, readLanguage, readText, readUserLanguage } from '../_shared';

export const runtime = 'nodejs';
export const maxDuration = 60;

const optionalLine = (value: unknown) => (value ? readText(value, '') : '');

export const POST = (req: NextRequest) =>
  answerJson<PracticeEvalRequest>(req, async (body, sessionId) => {
    const mode = body.mode === 'street' ? 'street' : 'line';
    const spokenTranscript = readText(body.spokenTranscript, 'Please provide the spoken transcript to evaluate.');
    const targetNative = optionalLine(body.targetNative);
    const targetRomanized = optionalLine(body.targetRomanized);
    if (mode === 'line' && !targetNative && !targetRomanized) {
      throw new BadRequest('Please provide the line being practised.');
    }
    return evaluatePractice({
      city: readLabel(body.city, 'Bengaluru'),
      languageName: readLabel(body.languageName, 'Kannada'),
      languageCode: readLanguage(body.languageCode),
      userLanguage: readUserLanguage(body.userLanguage),
      mode,
      targetNative,
      targetRomanized,
      targetEnglish: optionalLine(body.targetEnglish),
      targetMeaning: optionalLine(body.targetMeaning) || undefined,
      spokenTranscript,
      sessionId,
    });
  }, 'leisure_practice_completed');
