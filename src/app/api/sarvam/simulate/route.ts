import type { NextRequest } from 'next/server';
import { runSimulatedStranger } from '@/lib/sarvam';
import type { SimulateStrangerRequest } from '@/types';
import { answerJson, readLabel, readLanguage, readPersonLines, readText, readTurns, readUserLanguage } from '../_shared';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = (req: NextRequest) =>
  answerJson<SimulateStrangerRequest>(req, async (body, sessionId) => {
    const userMessage = readText(
      body.userMessage ?? body.userMessageEnglish,
      'Please say something first.'
    );
    return runSimulatedStranger({
      city: readLabel(body.city, 'Bengaluru'),
      languageName: readLabel(body.languageName, 'Kannada'),
      languageCode: readLanguage(body.languageCode),
      userLanguage: readUserLanguage(body.userLanguage),
      scenario: readLabel(body.scenario, 'Everyday chat'),
      localRole: readLabel(body.localRole, 'shopkeeper'),
      userMessage,
      userMessageEnglish: userMessage,
      userMeaning: readLabel(body.userMeaning, undefined),
      recentTurns: readTurns(body.recentTurns),
      personLines: readPersonLines(body.personLines),
      sessionId,
    });
  });
