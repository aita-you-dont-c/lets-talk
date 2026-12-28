import { NextRequest, NextResponse } from 'next/server';
import {
  getTelemetrySnapshot,
  recordFeedback,
  recordFunnelEvent,
} from '@/lib/sarvam';
import type { FeedbackEntry } from '@/types';
import { attachSessionCookie, resolveSession } from '../_shared';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<FeedbackEntry> & {
      sessionId?: string;
    };
    const session = resolveSession(req, body.sessionId);

    if (
      !body.targetId ||
      (body.rating !== 'up' && body.rating !== 'down') ||
      (body.targetType !== 'bridge_turn' &&
        body.targetType !== 'cultural_tip' &&
        body.targetType !== 'practice')
    ) {
      return attachSessionCookie(
        NextResponse.json(
          { error: 'Invalid feedback payload.' },
          { status: 400 }
        ),
        session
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

    return attachSessionCookie(
      NextResponse.json({
        entry,
        snapshot: getTelemetrySnapshot(session.sessionId),
      }),
      session
    );
  } catch {
    return NextResponse.json(
      { error: 'Unexpected error recording feedback.' },
      { status: 500 }
    );
  }
}
