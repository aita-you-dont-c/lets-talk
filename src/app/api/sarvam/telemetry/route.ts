import { NextRequest, NextResponse } from 'next/server';
import {
  getTelemetrySnapshot,
  recordFunnelEvent,
  setRuntimeMockModeOverride,
} from '@/lib/sarvam';
import type { FunnelEventName } from '@/types';
import { attachSessionCookie, resolveSession } from '../_shared';

export const runtime = 'nodejs';

const VALID_FUNNEL_EVENTS: ReadonlySet<FunnelEventName> = new Set([
  'diary_created',
  'prep_phrase_played',
  'bridge_turn_completed',
  'diary_item_auto_captured',
  'leisure_practice_completed',
  'sign_scanned',
  'feedback_submitted',
]);

export async function GET(req: NextRequest) {
  const session = resolveSession(
    req,
    req.nextUrl.searchParams.get('sessionId')
  );
  return attachSessionCookie(NextResponse.json(getTelemetrySnapshot(session.sessionId)), session);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      event?: FunnelEventName;
      mockMode?: boolean | null;
      sessionId?: string;
    };
    const session = resolveSession(req, body.sessionId);

    // This switches the whole server, so a visitor must never be able to.
    const maySwitch = process.env.NODE_ENV !== 'production';
    if (maySwitch && (typeof body.mockMode === 'boolean' || body.mockMode === null)) {
      setRuntimeMockModeOverride(body.mockMode);
    }

    if (body.event && VALID_FUNNEL_EVENTS.has(body.event)) {
      recordFunnelEvent(body.event);
    }

    return attachSessionCookie(NextResponse.json(getTelemetrySnapshot(session.sessionId)), session);
  } catch {
    return NextResponse.json(
      { error: 'Invalid telemetry payload.' },
      { status: 400 }
    );
  }
}
