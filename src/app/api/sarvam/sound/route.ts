import type { NextRequest } from 'next/server';
import { runSoundLine } from '@/lib/sarvam';
import type { SoundRequest } from '@/types';
import { answerJson, readLanguage, readText, readUserLanguage } from '../_shared';

export const runtime = 'nodejs';
export const maxDuration = 30;

export const POST = (req: NextRequest) =>
  answerJson<SoundRequest>(req, async (body, sessionId) =>
    runSoundLine({
      text: readText(body.text, 'Please provide a line.'),
      languageCode: readLanguage(body.languageCode),
      userLanguage: readUserLanguage(body.userLanguage),
      sessionId,
    })
  );
