import type { NextRequest } from 'next/server';
import { runBridgeTurn } from '@/lib/sarvam';
import type { BridgeTurnRequest } from '@/types';
import { answerJson, readLabel, readLanguage, readText, readTurns, readUserLanguage } from '../_shared';

export const runtime = 'nodejs';
export const maxDuration = 30;

export const POST = (req: NextRequest) =>
  answerJson<BridgeTurnRequest>(req, async (body, sessionId) =>
    runBridgeTurn({
      diaryId: readLabel(body.diaryId, 'default-diary'),
      city: readLabel(body.city, 'Bengaluru'),
      languageName: readLabel(body.languageName, 'Kannada'),
      languageCode: readLanguage(body.languageCode),
      userLanguage: readUserLanguage(body.userLanguage),
      speaker: body.speaker === 'local' ? 'local' : 'user',
      text: readText(body.text, 'Please provide text to translate.'),
      scenario: readLabel(body.scenario, undefined),
      recentTurns: readTurns(body.recentTurns),
      sound: body.sound === 'later' ? 'later' : 'inline',
      sessionId,
    }),
    'bridge_turn_completed'
  );
