import { NextRequest, NextResponse } from 'next/server';
import {
  generatePrepPack,
  getGuardrailStatus,
  GuardrailError,
  sanitizePrepCategory,
  SarvamGatewayError,
} from '@/lib/sarvam';
import type { PrepPackRequest } from '@/types';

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
    const body = (await req.json()) as Partial<PrepPackRequest>;
    sessionId = resolveSessionId(req, body.sessionId);

    const payload: PrepPackRequest = {
      city: body.city ?? 'Bengaluru',
      languageName: body.languageName ?? 'Kannada',
      languageCode: body.languageCode ?? 'kn-IN',
      topic: body.topic?.trim() || 'Everyday street basics',
      category: sanitizePrepCategory(body.category, 'greetings'),
      sessionId,
    };

    const result = await generatePrepPack(payload);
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
      { error: 'Unexpected error generating prep phrase pack.' },
      { status: 500 }
    );
  }
}
