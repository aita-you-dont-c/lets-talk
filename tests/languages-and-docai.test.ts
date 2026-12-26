import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { LanguageCode } from '@/types';
import {
  CITY_PRESETS,
  addCityNoteToDiary,
  addVocabItemToDiary,
  createDiaryFromPreset,
  createSeededBengaluruDiary,
} from '@/lib/storage';
import {
  getBcp47Lang,
  getCrossCityHonorificCue,
  getHelperIntroPhrase,
  getIndicClass,
  getNativeScriptBadge,
  getUniversalRescues,
} from '@/lib/uiHelpers';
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

describe('All 10 Indian languages coverage', () => {
  it('provides 1-tap city presets for all 10 Indian languages including Punjabi and Odia', () => {
    const presetLangs = new Set(CITY_PRESETS.map((p) => p.languageCode));
    expect(CITY_PRESETS.length).toBeGreaterThanOrEqual(10);

    for (const code of ALL_TEN_LANGUAGES) {
      expect(presetLangs.has(code)).toBe(true);
      const preset = CITY_PRESETS.find((p) => p.languageCode === code)!;
      expect(preset.starterPhrases.length).toBeGreaterThanOrEqual(6);
      expect(preset.starterCityNotes.length).toBeGreaterThanOrEqual(2);
      expect(preset.simulatedScenarios.length).toBeGreaterThanOrEqual(2);

      const diary = createDiaryFromPreset(preset);
      expect(getCrossCityHonorificCue(diary)).toBeTruthy();
      expect(getBcp47Lang(code)).not.toBe('en');
      expect(getNativeScriptBadge(code)).not.toBe(code);
      expect(getIndicClass(code)).toContain('font-indic');
    }
  });

  it('provides native-script rescue chips and helper intros for all 10 Indian languages', () => {
    for (const code of ALL_TEN_LANGUAGES) {
      const rescues = getUniversalRescues(code);
      expect(rescues).toHaveLength(3);
      for (const chip of rescues) {
        // Must not fall back to plain English placeholder
        expect(chip.nativeScript).not.toBe('One moment, please');
        expect(chip.nativeScript).not.toBe('Slower, please');
        expect(chip.nativeScript).not.toBe('How much?');
      }

      const intro = getHelperIntroPhrase(code);
      expect(intro.nativeScript).not.toContain('this helper translates aloud');
      expect(intro.romanized.length).toBeGreaterThan(5);
    }
  });
});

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
      expect(result.headlineEnglish.length).toBeGreaterThan(10);
      expect(result.navigationTip.length).toBeGreaterThan(10);
      expect(result.items.length).toBeGreaterThanOrEqual(3);
      expect(result.suggestedCityNote?.title.length).toBeGreaterThan(3);
    }

    const snap = getTelemetrySnapshot('unit-test-session');
    expect(snap.productCounts.document_ai).toBe(10);
    expect(snap.guardrails.dailyCallsUsed).toBe(0);
  });

  it('saves city notes and spoken phrases from a scanned sign without creating duplicates', () => {
    const diary = createSeededBengaluruDiary();
    const firstNote = addCityNoteToDiary(diary, {
      title: 'Darshini token-first ordering',
      content: 'Pay at cash counter first and hand the token slip to the kitchen window.',
      category: 'food',
    });
    expect(firstNote.added).toBe(true);
    expect(firstNote.diary.cityNotes).toHaveLength(diary.cityNotes.length + 1);

    const dupNote = addCityNoteToDiary(firstNote.diary, {
      title: 'Darshini token-first ordering',
      content: 'Duplicate entry',
      category: 'food',
    });
    expect(dupNote.added).toBe(false);

    const firstVocab = addVocabItemToDiary(firstNote.diary, {
      nativeScript: 'ಮಸಾಲೆ ದೋಸೆ',
      romanized: 'Masaale Dose',
      english: 'Masala Dosa (₹60)',
      context: 'Scanned Menu / Rate Board (Bengaluru)',
      culturalNote: 'Crispy spiced potato crepe',
    });
    expect(firstVocab.added).toBe(true);
    expect(firstVocab.diary.vocab).toHaveLength(diary.vocab.length + 1);

    const dupVocab = addVocabItemToDiary(firstVocab.diary, {
      nativeScript: 'ಮಸಾಲೆ ದೋಸೆ',
      romanized: 'Masaale Dose',
      english: 'Masala Dosa',
      context: 'Duplicate',
    });
    expect(dupVocab.added).toBe(false);
  });
});
