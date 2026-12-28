import type { NextRequest } from 'next/server';
import { transcribeSpeech } from '@/lib/sarvam';
import { answerForm, BadRequest, readLabel, readSpokenLanguage, readUserLanguage } from '../_shared';

export const runtime = 'nodejs';
export const maxDuration = 15;

export const POST = (req: NextRequest) =>
  answerForm(req, async (form, sessionId) => {
    const audio = form.get('audio');
    if (!audio || typeof audio === 'string') {
      throw new BadRequest('Missing audio Blob in multipart form field "audio".');
    }
    return transcribeSpeech({
      audioBuffer: Buffer.from(await audio.arrayBuffer()),
      mimeType: audio.type || 'audio/webm',
      filename: audio.name,
      languageCode: readSpokenLanguage(form.get('languageCode')),
      userLanguage: readUserLanguage(form.get('userLanguage')),
      // Sample mode only.
      expected: readLabel(form.get('expected'), undefined),
      sessionId,
    });
  });
