import { NextRequest, NextResponse } from 'next/server';
import {
  getGuardrailStatus,
  GuardrailError,
  SarvamGatewayError,
  scanStreetDocument,
} from '@/lib/sarvam';
import type { LanguageCode } from '@/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ALLOWED_MIME_PREFIXES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/tiff',
  'application/pdf',
];

const VALID_LANG_CODES = new Set<LanguageCode>([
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

function resolveSessionId(req: NextRequest, formSessionId?: string | null): string {
  return (
    formSessionId?.trim() ||
    req.headers.get('x-session-id')?.trim() ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'anonymous-local'
  );
}

export async function POST(req: NextRequest) {
  let sessionId = resolveSessionId(req);
  try {
    const formData = await req.formData();
    const fileEntry = formData.get('file');
    const cityEntry = formData.get('city');
    const languageNameEntry = formData.get('languageName');
    const languageCodeEntry = formData.get('languageCode');
    const sessionEntry = formData.get('sessionId');

    sessionId = resolveSessionId(
      req,
      typeof sessionEntry === 'string' ? sessionEntry : undefined
    );

    if (!fileEntry || typeof fileEntry === 'string') {
      return NextResponse.json(
        { error: 'Missing image or PDF file in multipart form field "file".' },
        { status: 400 }
      );
    }

    const cleanMime = (fileEntry.type || 'image/png').split(';')[0].trim().toLowerCase();
    const isAllowed = ALLOWED_MIME_PREFIXES.some((prefix) => cleanMime === prefix);
    if (!isAllowed) {
      return NextResponse.json(
        {
          error: `Unsupported file type "${cleanMime}". Use a JPEG, PNG, TIFF photo or a PDF.`,
        },
        { status: 400 }
      );
    }

    const rawLang =
      typeof languageCodeEntry === 'string' && VALID_LANG_CODES.has(languageCodeEntry as LanguageCode)
        ? (languageCodeEntry as LanguageCode)
        : 'kn-IN';

    const arrayBuffer = await fileEntry.arrayBuffer();
    const fileBuffer = Buffer.from(arrayBuffer);
    const filename =
      'name' in fileEntry && typeof fileEntry.name === 'string' && fileEntry.name.trim()
        ? fileEntry.name.trim()
        : 'street-sign.png';

    const result = await scanStreetDocument({
      fileBuffer,
      mimeType: cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime,
      filename,
      city:
        typeof cityEntry === 'string' && cityEntry.trim()
          ? cityEntry.trim()
          : 'Bengaluru',
      languageName:
        typeof languageNameEntry === 'string' && languageNameEntry.trim()
          ? languageNameEntry.trim()
          : 'Kannada',
      languageCode: rawLang,
      sessionId,
    });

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
      { error: 'Unexpected error scanning street signboard or menu.' },
      { status: 500 }
    );
  }
}
