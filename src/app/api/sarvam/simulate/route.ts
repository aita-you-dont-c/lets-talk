import { NextRequest, NextResponse } from 'next/server';
import {
  getGuardrailStatus,
  GuardrailError,
  runSimulatedStranger,
  SarvamGatewayError,
} from '@/lib/sarvam';
import type { SimulateStrangerRequest } from '@/types';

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
    const body = (await req.json()) as Partial<SimulateStrangerRequest>;
    sessionId = resolveSessionId(req, body.sessionId);

    if (!body.userMessageEnglish || !body.userMessageEnglish.trim()) {
      return NextResponse.json(
        { error: 'Please provide your message for the simulated local stranger.' },
        { status: 400 }
      );
    }

    const payload: SimulateStrangerRequest = {
      city: body.city ?? 'Bengaluru',
      languageName: body.languageName ?? 'Kannada',
      languageCode: body.languageCode ?? 'kn-IN',
      scenario: body.scenario ?? 'Ordering filter coffee at a neighborhood darshini',
      localRole: body.localRole ?? 'Friendly cafe owner',
      userMessageEnglish: body.userMessageEnglish.trim(),
      recentTurns: Array.isArray(body.recentTurns) ? body.recentTurns : undefined,
      sessionId,
    };

    const result = await runSimulatedStranger(payload);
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
      { error: 'Unexpected error simulating local reply.' },
      { status: 500 }
    );
  }
}
