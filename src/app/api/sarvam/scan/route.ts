import type { NextRequest } from 'next/server';
import { scanStreetDocument } from '@/lib/sarvam';
import { answerForm, BadRequest, readLabel, readLanguage, readUserLanguage } from '../_shared';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/tiff', 'application/pdf'];

export const POST = (req: NextRequest) =>
  answerForm(req, async (form, sessionId) => {
    const file = form.get('file');
    if (!file || typeof file === 'string') {
      throw new BadRequest('Missing image or PDF file in multipart form field "file".');
    }
    const type = (file.type || 'image/png').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_TYPES.includes(type)) {
      throw new BadRequest('Unsupported file type. Use a JPEG, PNG or TIFF photo, or a PDF.');
    }
    return scanStreetDocument({
      languageCode: readLanguage(form.get('languageCode')),
      userLanguage: readUserLanguage(form.get('userLanguage')),
      city: readLabel(form.get('city'), 'Bengaluru'),
      languageName: readLabel(form.get('languageName'), 'Kannada'),
      fileBuffer: Buffer.from(await file.arrayBuffer()),
      mimeType: type === 'image/jpg' ? 'image/jpeg' : type,
      filename: file.name?.trim() || 'street-sign.png',
      sessionId,
    });
  }, 'sign_scanned');
