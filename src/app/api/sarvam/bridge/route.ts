import { NextRequest, NextResponse } from 'next/server';
import {
  getGuardrailStatus,
  GuardrailError,
  runBridgeTurn,
  SarvamGatewayError,
} from '@/lib/sarvam';
import type { BridgeTurnRequest } from '@/types';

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
    const body = (await req.json()) as Partial<BridgeTurnRequest>;
    sessionId = resolveSessionId(req, body.sessionId);

    if (!body.text || !body.text.trim()) {
      return NextResponse.json(
        { error: 'Please provide text to translate.' },
        { status: 400 }
      );
    }

    const payload: BridgeTurnRequest = {
      diaryId: body.diaryId ?? 'default-diary',
      city: body.city ?? 'Bengaluru',
      languageName: body.languageName ?? 'Kannada',
      languageCode: body.languageCode ?? 'kn-IN',
      speaker: body.speaker === 'local' ? 'local' : 'user',
      text: body.text.trim(),
      scenario: body.scenario,
      recentTurns: Array.isArray(body.recentTurns) ? body.recentTurns : undefined,
      sessionId,
    };

    const result = await runBridgeTurn(payload);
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
      { error: 'Unexpected error processing live bridge turn.' },
      { status: 500 }
    );
  }
}
