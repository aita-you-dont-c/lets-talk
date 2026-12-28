import type { NextRequest } from 'next/server';
import { generatePrepPack, sanitizePrepCategory } from '@/lib/sarvam';
import type { PrepPackRequest } from '@/types';
import { answerJson, readLabel, readLanguage, readUserLanguage } from '../_shared';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const POST = (req: NextRequest) =>
  answerJson<PrepPackRequest>(req, async (body, sessionId) => {
    const role = readLabel(body.role, '');
    const situation = readLabel(body.situation, '');
    const derivedTopic =
      [role && `Talking to: ${role}`, situation && `Situation: ${situation}`]
        .filter(Boolean)
        .join(' — ') || readLabel(body.topic, 'Everyday street basics');

    return generatePrepPack({
      city: readLabel(body.city, 'Bengaluru'),
      languageName: readLabel(body.languageName, 'Kannada'),
      languageCode: readLanguage(body.languageCode),
      userLanguage: readUserLanguage(body.userLanguage),
      role: role || undefined,
      situation: situation || undefined,
      topic: readLabel(body.topic, derivedTopic),
      category: sanitizePrepCategory(body.category, 'greetings'),
      sessionId,
    });
  });
