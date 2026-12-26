import { NextRequest, NextResponse } from 'next/server';
import {
  getTelemetrySnapshot,
  recordFunnelEvent,
  setRuntimeMockModeOverride,
} from '@/lib/sarvam';
import type { FunnelEventName } from '@/types';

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

function resolveSessionId(req: NextRequest, bodySessionId?: string | null): string {
  return (
    bodySessionId?.trim() ||
    req.headers.get('x-session-id')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'anonymous-local'
  );
}

export async function GET(req: NextRequest) {
  const sessionId = resolveSessionId(
    req,
    req.nextUrl.searchParams.get('sessionId')
  );
  return NextResponse.json(getTelemetrySnapshot(sessionId));
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      event?: FunnelEventName;
      mockMode?: boolean | null;
      sessionId?: string;
    };
    const sessionId = resolveSessionId(req, body.sessionId);

    if (typeof body.mockMode === 'boolean' || body.mockMode === null) {
      setRuntimeMockModeOverride(body.mockMode);
    }

    if (body.event && VALID_FUNNEL_EVENTS.has(body.event)) {
      recordFunnelEvent(body.event);
    }

    return NextResponse.json(getTelemetrySnapshot(sessionId));
  } catch {
    return NextResponse.json(
      { error: 'Invalid telemetry payload.' },
      { status: 400 }
    );
  }
}
