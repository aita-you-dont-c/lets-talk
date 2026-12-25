import { NextRequest, NextResponse } from 'next/server';
import {
  getGuardrailStatus,
  GuardrailError,
  SarvamGatewayError,
  transcribeSpeech,
} from '@/lib/sarvam';

export const runtime = 'nodejs';
export const maxDuration = 60;

function resolveSessionId(req: NextRequest, formSessionId?: string | null): string {
  return (
    formSessionId?.trim() ||
    req.headers.get('x-session-id')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'anonymous-local'
  );
}

export async function POST(req: NextRequest) {
  let sessionId = resolveSessionId(req);
  try {
    const formData = await req.formData();
    const audioEntry = formData.get('audio');
    const languageEntry = formData.get('languageCode');
    const sessionEntry = formData.get('sessionId');

    sessionId = resolveSessionId(
      req,
      typeof sessionEntry === 'string' ? sessionEntry : undefined
    );

    if (!audioEntry || typeof audioEntry === 'string') {
      return NextResponse.json(
        { error: 'Missing audio Blob in multipart form field "audio".' },
        { status: 400 }
      );
    }

    const arrayBuffer = await audioEntry.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);
    const filename =
      'name' in audioEntry && typeof audioEntry.name === 'string'
        ? audioEntry.name
        : undefined;

    const result = await transcribeSpeech({
      audioBuffer,
      mimeType: audioEntry.type || 'audio/webm',
      filename,
      languageCode:
        typeof languageEntry === 'string' && languageEntry.trim()
          ? languageEntry.trim()
          : 'unknown',
      sessionId,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof GuardrailError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          guardrailStatus: getGuardrailStatus(sessionId),
        },
        { status: err.status }
      );
    }
    if (err instanceof SarvamGatewayError) {
      return NextResponse.json(
        {
          error: err.message,
          requestId: err.requestId,
          guardrailStatus: getGuardrailStatus(sessionId),
        },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { error: 'Unexpected error transcribing speech.' },
      { status: 500 }
    );
  }
}
