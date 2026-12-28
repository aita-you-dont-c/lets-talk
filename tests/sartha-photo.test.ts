import { describe, expect, it } from 'vitest';
import type { LanguageCode } from '@/types';
import { LANGUAGES } from '@/lib/content/people';
import { fitWithin, LONGEST_SIDE, MOST_BYTES, sampleBoard } from '@/lib/photo';
import { MAX_DOCUMENT_BYTES } from '@/lib/sarvam/guardrails';

describe('photos of signs', () => {
  it('shrinks the longer side and keeps the shape', () => {
    expect(fitWithin(4000, 3000, LONGEST_SIDE)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, LONGEST_SIDE)).toEqual({ width: 1200, height: 1600 });
  });

  it('never makes a photo larger, or thinner than a pixel', () => {
    expect(fitWithin(640, 480, LONGEST_SIDE)).toEqual({ width: 640, height: 480 });
    expect(fitWithin(20000, 3, LONGEST_SIDE)).toEqual({ width: 1600, height: 1 });
  });

  it('stays under what the server takes', () => {
    expect(MOST_BYTES).toBeLessThan(MAX_DOCUMENT_BYTES);
  });

  it('has a sample board in every language', () => {
    for (const code of Object.keys(LANGUAGES) as LanguageCode[]) {
      const board = sampleBoard(code);
      expect(board.length, code).toBeGreaterThanOrEqual(2);
      expect(new Set(board).size, code).toBe(board.length);
    }
  });
});
