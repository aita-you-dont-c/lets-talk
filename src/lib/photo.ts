import type { LanguageCode } from '@/types';
import { SAMPLE_SIGNS } from '@/lib/content/signs';

/* Getting a photo of a sign ready to send. It is drawn afresh, which also drops where it was taken. */

export const LONGEST_SIDE = 1600;
/** The server takes 4 MB. This leaves room for the rest of the form. */
export const MOST_BYTES = 3.5 * 1024 * 1024;
/** Each try is smaller than the one before. */
const TRIES = [
  { side: LONGEST_SIDE, quality: 0.85 },
  { side: LONGEST_SIDE, quality: 0.7 },
  { side: 1200, quality: 0.7 },
];
/** A file this large that won't open is most likely too much for the phone, not damaged. */
const HUGE_FILE_BYTES = 20 * 1024 * 1024;

export type Photo = { ok: true; photo: Blob } | { ok: false; why: 'unreadable' | 'big' };

/** The size to draw at. Never makes a photo larger. */
export function fitWithin(width: number, height: number, longest: number): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));

/** Turns anything this browser can open into a JPEG small enough to send. */
export async function shrinkPhoto(file: Blob): Promise<Photo> {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) return { ok: false, why: 'unreadable' };
    for (const { side, quality } of TRIES) {
      const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight, side);
      canvas.width = width;
      canvas.height = height;
      const pen = canvas.getContext('2d');
      if (!pen) return { ok: false, why: 'unreadable' };
      pen.fillStyle = '#fff'; // a see-through picture would turn black
      pen.fillRect(0, 0, width, height);
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(image, 0, 0, width, height);
      const photo = await toJpeg(canvas, quality);
      if (!photo) return { ok: false, why: 'unreadable' };
      if (photo.size <= MOST_BYTES) return { ok: true, photo };
    }
    return { ok: false, why: 'big' };
  } catch {
    return { ok: false, why: file.size > HUGE_FILE_BYTES ? 'big' : 'unreadable' };
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0; // phones are slow to give this memory back
  }
}

/* ---- a sign to try without going outside ---- */

/** What the sample board says. */
export const sampleBoard = (language: LanguageCode): string[] => SAMPLE_SIGNS[language].items.map(([native]) => native);

/** Draws the sample board as a photo, in the font the page is using for it. */
export async function drawBoard(lines: string[], fontFamily: string): Promise<Blob | null> {
  const width = 1200;
  const height = 900;
  const text = lines.join(' ');
  await document.fonts?.load(`600 100px ${fontFamily}`, text).catch(() => undefined);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, width, height);
  pen.strokeStyle = pen.fillStyle = '#17181c';
  pen.lineWidth = 8;
  pen.strokeRect(60, 60, width - 120, height - 120);
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  const room = width - 240;
  const row = (height - 200) / lines.length;
  let size = Math.min(130, row * 0.62);
  pen.font = `600 ${size}px ${fontFamily}`;
  const widest = Math.max(...lines.map((line) => pen.measureText(line).width));
  if (widest > room) {
    size *= room / widest;
    pen.font = `600 ${size}px ${fontFamily}`;
  }
  lines.forEach((line, i) => pen.fillText(line, width / 2, 100 + row * (i + 0.5)));
  return toJpeg(canvas, 0.9);
}
