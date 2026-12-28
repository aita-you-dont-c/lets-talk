import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LanguageCode } from '@/types';
import { CITY_PRESETS } from '@/lib/storage/seed';
import {
  GuardrailError,
  MAX_DOCUMENT_BYTES,
  getTelemetrySnapshot,
  resetCaches,
  resetGuardrails,
  resetTelemetry,
  scanStreetDocument,
  setRuntimeMockModeOverride,
  validateDocumentSize,
} from '@/lib/sarvam';

const ALL_TEN_LANGUAGES: LanguageCode[] = [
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
];

describe('Document AI (Sarvam Vision) street sign & menu scanner', () => {
  beforeEach(() => {
    resetGuardrails();
    resetCaches();
    resetTelemetry();
    setRuntimeMockModeOverride(true);
  });

  afterEach(() => {
    setRuntimeMockModeOverride(null);
  });

  it('enforces document upload size guardrails (empty and >4 MB rejected with 413)', () => {
    expect(() => validateDocumentSize(0)).toThrowError(GuardrailError);
    expect(() => validateDocumentSize(MAX_DOCUMENT_BYTES + 1)).toThrowError(GuardrailError);
    expect(() => validateDocumentSize(1024 * 500)).not.toThrow();
  });

  it('scans street signs across all 10 Indian languages in 0-credit mock mode and records document_ai telemetry', async () => {
    const samplePngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);

    for (const code of ALL_TEN_LANGUAGES) {
      const preset = CITY_PRESETS.find((p) => p.languageCode === code)!;
      const result = await scanStreetDocument({
        fileBuffer: samplePngBytes,
        mimeType: 'image/png',
        filename: `sample-${code}.png`,
        city: preset.city,
        languageName: preset.languageName,
        languageCode: code,
        sessionId: 'unit-test-session',
      });

      expect(result.mocked).toBe(true);
      expect(result.headline.length).toBeGreaterThan(5);
      expect(result.headlineEnglish).toBe(result.headline);
      expect(result.navigationTip).toBe('');
      expect(result.items.length).toBeGreaterThanOrEqual(3);
      expect(result.suggestedCityNote?.title.length).toBeGreaterThan(3);
    }

    const snap = getTelemetrySnapshot('unit-test-session');
    expect(snap.productCounts.document_ai).toBe(10);
    expect(snap.guardrails.dailyCallsUsed).toBe(0);
  });
});
