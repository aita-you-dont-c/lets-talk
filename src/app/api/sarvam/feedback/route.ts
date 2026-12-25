import { NextRequest, NextResponse } from 'next/server';
import {
  getTelemetrySnapshot,
  recordFeedback,
  recordFunnelEvent,
} from '@/lib/sarvam';
import type { FeedbackEntry } from '@/types';

export const runtime = 'nodejs';

function resolveSessionId(req: NextRequest): string {
  return (
    req.headers.get('x-session-id')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'anonymous-local'
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<FeedbackEntry> & {
      sessionId?: string;
    };
    const sessionId = body.sessionId?.trim() || resolveSessionId(req);

    if (
      !body.targetId ||
      (body.rating !== 'up' && body.rating !== 'down') ||
      (body.targetType !== 'bridge_turn' &&
        body.targetType !== 'cultural_tip' &&
        body.targetType !== 'practice')
    ) {
      return NextResponse.json(
        { error: 'Invalid feedback payload.' },
        { status: 400 }
      );
    }

    const entry = recordFeedback({
      id: body.id,
      targetType: body.targetType,
      targetId: body.targetId,
      rating: body.rating,
      requestId: body.requestId,
      note: body.note,
      timestamp: body.timestamp,
    });
    recordFunnelEvent('feedback_submitted');

    return NextResponse.json({
      entry,
      snapshot: getTelemetrySnapshot(sessionId),
    });
  } catch {
    return NextResponse.json(
      { error: 'Unexpected error recording feedback.' },
      { status: 500 }
    );
  }
}
