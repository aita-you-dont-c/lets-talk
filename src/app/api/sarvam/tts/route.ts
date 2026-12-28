import type { NextRequest } from 'next/server';
import { synthesizeSpeech } from '@/lib/sarvam';
import type { TtsRequest } from '@/types';
import { answerJson, readLabel, readLanguage, readText } from '../_shared';

export const runtime = 'nodejs';
export const maxDuration = 90;

export const POST = (req: NextRequest) =>
  answerJson<TtsRequest>(req, async (body, sessionId) =>
    synthesizeSpeech({
      text: readText(body.text, 'Please provide text for speech synthesis.'),
      languageCode: body.languageCode === 'en-IN' ? 'en-IN' : readLanguage(body.languageCode),
      speaker: readLabel(body.speaker, undefined),
      pace: typeof body.pace === 'number' ? body.pace : 1.0,
      mode: body.mode === 'expressive' ? 'expressive' : 'live',
      sessionId,
    })
  );
