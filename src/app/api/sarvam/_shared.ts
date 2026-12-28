import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  getGuardrailStatus,
  getSarvamConfig,
  GuardrailError,
  recordFunnelEvent,
  SarvamGatewayError,
} from '@/lib/sarvam';
import type { FunnelEventName, LanguageCode, PersonLineHint, UserLanguage } from '@/types';
import { isUserLanguage } from '@/lib/i18n/languages';

/* What every route does the same way: who is calling, what they may send, and how a failure is told. */

const MAX_TEXT_CHARS = 500;
const MAX_LABEL_CHARS = 200;
const MAX_RECENT_TURNS = 8;

export const SESSION_COOKIE_NAME = 'sartha_sid';
const SESSION_COOKIE_MAX_AGE = 86_400;
const HMAC_HEX_LEN = 32;

const LOCAL_LANGUAGES: ReadonlySet<string> = new Set<LanguageCode>([
  'kn-IN',
  'ta-IN',
  'mr-IN',
  'te-IN',
  'hi-IN',
  'bn-IN',
  'ml-IN',
  'gu-IN',
  'pa-IN',
  'od-IN',
]);

export class BadRequest extends Error {}

export interface ResolvedSession {
  sessionId: string;
  needsSetCookie: boolean;
}

function cookieSecret(): Buffer {
  return createHash('sha256')
    .update(getSarvamConfig().apiKey || 'sartha-local-dev')
    .digest();
}

export function signSessionId(sessionId: string): string {
  const sig = createHmac('sha256', cookieSecret())
    .update(sessionId)
    .digest('hex')
    .slice(0, HMAC_HEX_LEN);
  return `${sessionId}.${sig}`;
}

export function verifySignedSessionCookie(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const dot = raw.lastIndexOf('.');
  if (dot <= 0) return null;
  const sid = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!sid || sid.length > 128 || sig.length !== HMAC_HEX_LEN || !/^[0-9a-f]+$/i.test(sig)) {
    return null;
  }
  const expected = createHmac('sha256', cookieSecret())
    .update(sid)
    .digest('hex')
    .slice(0, HMAC_HEX_LEN);
  const a = Buffer.from(sig.toLowerCase(), 'utf8');
  const b = Buffer.from(expected.toLowerCase(), 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }
  return sid;
}

function hashIp(ip: string): string {
  return `ip_${createHash('sha256').update(ip).digest('hex').slice(0, 24)}`;
}

export function resolveSession(req: NextRequest, given?: unknown): ResolvedSession {
  const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const verified = verifySignedSessionCookie(cookieVal);
  if (verified) {
    return { sessionId: verified, needsSetCookie: false };
  }

  if (process.env.VITEST && typeof given === 'string' && given.trim()) {
    return { sessionId: given.trim().slice(0, 64), needsSetCookie: true };
  }

  const forwardedIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim();
  const isLoopback =
    !forwardedIp ||
    forwardedIp === '127.0.0.1' ||
    forwardedIp === '::1' ||
    forwardedIp === '::ffff:127.0.0.1';
  const isBrowserRequest =
    (typeof given === 'string' && given.trim().length > 0) ||
    Boolean(req.headers.get('sec-fetch-mode')) ||
    Boolean(req.headers.get('user-agent')?.includes('Mozilla'));

  const sid = !isBrowserRequest && !isLoopback && forwardedIp ? hashIp(forwardedIp) : randomUUID();

  return { sessionId: sid, needsSetCookie: true };
}

export function resolveSessionId(req: NextRequest, given?: unknown): string {
  return resolveSession(req, given).sessionId;
}

export function attachSessionCookie(response: NextResponse, session: ResolvedSession): NextResponse {
  if (session.needsSetCookie) {
    response.cookies.set(SESSION_COOKIE_NAME, signSessionId(session.sessionId), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_COOKIE_MAX_AGE,
      secure: process.env.NODE_ENV === 'production',
    });
  }
  return response;
}

/** A spoken or typed line. */
export function readText(value: unknown, missing: string): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new BadRequest(missing);
  if (text.length > MAX_TEXT_CHARS) {
    throw new BadRequest(`That is too long. Keep it under ${MAX_TEXT_CHARS} characters.`);
  }
  return text;
}

/** A short description, such as a city or a place. Cut to size, since it goes into a prompt. */
export function readLabel<T extends string | undefined>(value: unknown, fallback: T): string | T {
  const label = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_CHARS) : '';
  return label || fallback;
}

export function readLanguage(value: unknown): LanguageCode {
  if (value === undefined || value === null || value === '') return 'kn-IN';
  if (typeof value !== 'string' || !LOCAL_LANGUAGES.has(value)) {
    throw new BadRequest('That language is not supported.');
  }
  return value as LanguageCode;
}

/** What may be spoken into the mic: a local language, the user's own, or either of them. */
export function readSpokenLanguage(value: unknown): LanguageCode | UserLanguage | 'unknown' {
  if (value === undefined || value === null || value === '' || value === 'unknown') return 'unknown';
  return value === 'en-IN' ? value : readLanguage(value);
}

export function readUserLanguage(value: unknown): UserLanguage {
  if (value === undefined || value === null || value === '') return 'en-IN';
  // English or any of the ten Indian languages the app teaches.
  if (!isUserLanguage(value)) throw new BadRequest('That language is not supported.');
  return value;
}

export function readTurns(value: unknown): Array<{ speaker: string; text: string }> | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter((turn) => typeof turn?.speaker === 'string' && typeof turn?.text === 'string')
    .slice(-MAX_RECENT_TURNS)
    .map((turn) => ({ speaker: turn.speaker.slice(0, 40), text: turn.text.slice(0, MAX_TEXT_CHARS) }));
}

/** Up to 12 of the person's lines, each field clipped, for the pretend local's context. */
export function readPersonLines(value: unknown): PersonLineHint[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const clip = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, MAX_LABEL_CHARS) : undefined);
  const lines = value
    .filter((line) => typeof line?.native === 'string' && line.native.trim())
    .slice(0, 12)
    .map((line): PersonLineHint => ({
      who: line.who === 'them' ? 'them' : 'you',
      native: line.native.trim().slice(0, MAX_LABEL_CHARS),
      ...(clip(line.sound) ? { sound: clip(line.sound) } : {}),
      ...(clip(line.meaning) ? { meaning: clip(line.meaning) } : {}),
    }));
  return lines.length ? lines : undefined;
}

type Answer = (input: { sessionId: string }) => Promise<unknown>;

async function answer(session: ResolvedSession, work: Answer, event?: FunnelEventName): Promise<NextResponse> {
  try {
    const result = await work({ sessionId: session.sessionId });
    if (event) recordFunnelEvent(event);
    return attachSessionCookie(NextResponse.json(result), session);
  } catch (err) {
    if (err instanceof BadRequest) {
      return attachSessionCookie(NextResponse.json({ error: err.message }, { status: 400 }), session);
    }
    if (err instanceof GuardrailError) {
      return attachSessionCookie(
        NextResponse.json(
          { error: err.message, code: err.code, guardrailStatus: getGuardrailStatus(session.sessionId) },
          { status: err.status }
        ),
        session
      );
    }
    if (err instanceof SarvamGatewayError) {
      return attachSessionCookie(
        NextResponse.json(
          {
            error: err.message,
            ...(err.code ? { code: err.code } : {}),
            requestId: err.requestId,
            guardrailStatus: getGuardrailStatus(session.sessionId),
          },
          { status: err.status }
        ),
        session
      );
    }
    return attachSessionCookie(
      NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 }),
      session
    );
  }
}

export async function answerJson<T>(
  req: NextRequest,
  work: (body: Partial<Record<keyof T, unknown>>, sessionId: string) => Promise<unknown>,
  event?: FunnelEventName
): Promise<NextResponse> {
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'The request could not be read.' }, { status: 400 });
  }
  const fields = body as Partial<Record<keyof T, unknown>> & { sessionId?: unknown };
  const session = resolveSession(req, fields.sessionId);
  return answer(session, ({ sessionId }) => work(fields, sessionId), event);
}

export async function answerForm(
  req: NextRequest,
  work: (form: FormData, sessionId: string) => Promise<unknown>,
  event?: FunnelEventName
): Promise<NextResponse> {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: 'The request could not be read.' }, { status: 400 });
  const session = resolveSession(req, form.get('sessionId'));
  return answer(session, ({ sessionId }) => work(form, sessionId), event);
}
