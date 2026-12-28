import { describe, expect, it } from 'vitest';
import {
  CITY_PRESETS,
  createCustomDiary,
  createDiaryFromPreset,
  createSeededBengaluruDiary,
} from '@/lib/storage/seed';

describe('What the earlier app made: samples and new cities', () => {
  it('pre-seeds Bengaluru — Kannada diary with 1 encounter, 4 vocab items, and 2 city notes', () => {
    const diary = createSeededBengaluruDiary();

    expect(diary.city).toBe('Bengaluru');
    expect(diary.languageName).toBe('Kannada');
    expect(diary.languageCode).toBe('kn-IN');
    expect(diary.encounters).toHaveLength(1);
    expect(diary.encounters[0].turns.length).toBeGreaterThanOrEqual(2);
    expect(diary.vocab).toHaveLength(4);
    expect(diary.cityNotes).toHaveLength(2);
    expect(diary.prepPhrases.length).toBeGreaterThanOrEqual(6);
  });

  it('creates new city diaries from presets (Chennai/Tamil, Mumbai/Marathi, Hyderabad/Telugu)', () => {
    const chennaiPreset = CITY_PRESETS.find((p) => p.city === 'Chennai');
    const mumbaiPreset = CITY_PRESETS.find((p) => p.city === 'Mumbai');
    const hyderabadPreset = CITY_PRESETS.find((p) => p.city === 'Hyderabad');

    expect(chennaiPreset?.languageCode).toBe('ta-IN');
    expect(mumbaiPreset?.languageCode).toBe('mr-IN');
    expect(hyderabadPreset?.languageCode).toBe('te-IN');

    const chennaiDiary = createDiaryFromPreset(chennaiPreset!);

    expect(chennaiDiary.city).toBe('Chennai');
    expect(chennaiDiary.prepPhrases.length).toBeGreaterThanOrEqual(4);

    const custom = createCustomDiary({
      city: 'Mysuru',
      stateRegion: 'Karnataka',
      languageName: 'Kannada',
      languageCode: 'kn-IN',
      scriptName: 'Kannada',
    });
    expect(custom.city).toBe('Mysuru');
    expect(custom.languageCode).toBe('kn-IN');
  });
});
