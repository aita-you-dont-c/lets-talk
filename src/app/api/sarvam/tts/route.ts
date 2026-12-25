import { NextRequest, NextResponse } from 'next/server';
import {
  getGuardrailStatus,
  GuardrailError,
  SarvamGatewayError,
  synthesizeSpeech,
} from '@/lib/sarvam';
import type { TtsRequest } from '@/types';

export const runtime = 'nodejs';
export const maxDuration = 90;

function resolveSessionId(req: NextRequest, bodySessionId?: string): string {
  return (
    bodySessionId?.trim() ||
    req.headers.get('x-session-id')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'anonymous-local'
  );
}

export async function POST(req: NextRequest) {
  let sessionId = resolveSessionId(req);
  try {
    const body = (await req.json()) as Partial<TtsRequest>;
    sessionId = resolveSessionId(req, body.sessionId);

    if (!body.text || !body.text.trim()) {
      return NextResponse.json(
        { error: 'Please provide text for speech synthesis.' },
        { status: 400 }
      );
    }

    const payload: TtsRequest = {
      text: body.text.trim(),
      languageCode: body.languageCode ?? 'kn-IN',
      speaker: body.speaker,
      pace: typeof body.pace === 'number' ? body.pace : 1.0,
      mode: body.mode === 'expressive' ? 'expressive' : 'live',
      sessionId,
    };

    const result = await synthesizeSpeech(payload);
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
      { error: 'Unexpected error synthesizing speech.' },
      { status: 500 }
    );
  }
}
