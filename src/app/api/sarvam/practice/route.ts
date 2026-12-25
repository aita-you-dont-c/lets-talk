import { NextRequest, NextResponse } from 'next/server';
import {
  evaluatePractice,
  getGuardrailStatus,
  GuardrailError,
  SarvamGatewayError,
} from '@/lib/sarvam';
import type { PracticeEvalRequest } from '@/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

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
    const body = (await req.json()) as Partial<PracticeEvalRequest>;
    sessionId = resolveSessionId(req, body.sessionId);

    if (!body.spokenTranscript || !body.spokenTranscript.trim()) {
      return NextResponse.json(
        { error: 'Please provide the spoken transcript to evaluate.' },
        { status: 400 }
      );
    }

    const payload: PracticeEvalRequest = {
      city: body.city ?? 'Bengaluru',
      languageName: body.languageName ?? 'Kannada',
      languageCode: body.languageCode ?? 'kn-IN',
      targetNative: body.targetNative ?? '',
      targetRomanized: body.targetRomanized ?? '',
      targetEnglish: body.targetEnglish ?? '',
      spokenTranscript: body.spokenTranscript.trim(),
      sessionId,
    };

    const result = await evaluatePractice(payload);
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
      { error: 'Unexpected error evaluating practice attempt.' },
      { status: 500 }
    );
  }
}
