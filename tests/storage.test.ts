import { describe, expect, it } from 'vitest';
import {
  CITY_PRESETS,
  addDiary,
  appendTurnAndCaptures,
  createCustomDiary,
  createDiaryFromPreset,
  createSeededBengaluruDiary,
  recordPracticeAttemptInDiary,
  updateTurnFeedbackInDiary,
} from '@/lib/storage';

describe('Setu Diary storage & seed helpers', () => {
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
    const list = addDiary([createSeededBengaluruDiary()], chennaiDiary);

    expect(list).toHaveLength(2);
    expect(list[0].city).toBe('Chennai');
    expect(list[0].prepPhrases.length).toBeGreaterThanOrEqual(4);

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

  it('auto-captures new vocab & city notes while deduplicating existing entries', () => {
    const diary = createSeededBengaluruDiary();
    const initialVocabCount = diary.vocab.length;
    const initialNotesCount = diary.cityNotes.length;

    const first = appendTurnAndCaptures(diary, {
      encounterId: 'enc-test-1',
      title: 'Market Stop',
      scenario: 'Buying tender coconut',
      locationLabel: 'Jayanagar 4th Block',
      isSimulated: true,
      turn: {
        id: 'turn-1',
        speaker: 'user',
        originalText: 'How much for one tender coconut?',
        originalLanguage: 'en-IN',
        translatedText: 'ಒಂದು ಎಳನೀರು ಎಷ್ಟು?',
        nativeScript: 'ಒಂದು ಎಳನೀರು ಎಷ್ಟು?',
        romanized: 'Ondu elaneeru eshtu?',
        setuIntermediaryNote: 'Polite, natural street question.',
        timestamp: new Date().toISOString(),
      },
      extractedVocab: [
        {
          nativeScript: 'ನಮಸ್ಕಾರ',
          romanized: 'Namaskara', // duplicate of seeded vocab
          english: 'Hello',
          culturalNote: 'Greeting',
        },
        {
          nativeScript: 'ಎಳನೀರು ಎಷ್ಟು?',
          romanized: 'Elaneeru eshtu?',
          english: 'How much is tender coconut?',
          culturalNote: 'Essential summer street phrase.',
        },
      ],
      extractedCityNotes: [
        {
          title: 'Jayanagar morning tender coconut carts',
          content: 'Fresh tender coconuts are sold early morning near 4th Block complex.',
          category: 'food',
        },
      ],
    });

    expect(first.addedVocabCount).toBe(1);
    expect(first.addedNoteCount).toBe(1);
    expect(first.diary.vocab).toHaveLength(initialVocabCount + 1);
    expect(first.diary.cityNotes).toHaveLength(initialNotesCount + 1);
    expect(first.diary.encounters[0].id).toBe('enc-test-1');
    expect(first.diary.encounters[0].turns[0].capturedCount).toBe(2);

    // Repeating same capture should add 0 duplicates
    const second = appendTurnAndCaptures(first.diary, {
      encounterId: 'enc-test-1',
      scenario: 'Buying tender coconut',
      locationLabel: 'Jayanagar 4th Block',
      isSimulated: true,
      turn: {
        id: 'turn-2',
        speaker: 'local',
        originalText: 'ಐವತ್ತು ರೂಪಾಯಿ',
        originalLanguage: 'kn-IN',
        translatedText: 'Fifty rupees.',
        nativeScript: 'ಐವತ್ತು ರೂಪಾಯಿ',
        romanized: 'Aivattu roopayi',
        setuIntermediaryNote: 'Standard price.',
        timestamp: new Date().toISOString(),
      },
      extractedVocab: [
        {
          nativeScript: 'ಎಳನೀರು ಎಷ್ಟು?',
          romanized: 'Elaneeru eshtu?',
          english: 'How much is tender coconut?',
          culturalNote: 'Duplicate',
        },
      ],
      extractedCityNotes: [
        {
          title: 'Jayanagar morning tender coconut carts',
          content: 'Duplicate',
          category: 'food',
        },
      ],
    });

    expect(second.addedVocabCount).toBe(0);
    expect(second.addedNoteCount).toBe(0);
    expect(second.diary.encounters[0].turns).toHaveLength(2);
  });

  it('updates mastery score on practice attempt and records turn feedback', () => {
    const diary = createSeededBengaluruDiary();
    const targetVocab = diary.vocab[0];
    const targetTurn = diary.encounters[0].turns[0];

    const afterPractice = recordPracticeAttemptInDiary(diary, {
      id: 'prac-1',
      vocabId: targetVocab.id,
      targetNative: targetVocab.nativeScript,
      targetRomanized: targetVocab.romanized,
      spokenTranscript: targetVocab.nativeScript,
      masteryProbability: 0.91,
      politenessProbability: 0.95,
      verdict: 'mastered',
      feedbackTip: 'Clear pronunciation!',
      timestamp: new Date().toISOString(),
    });

    const updatedVocab = afterPractice.vocab.find((v) => v.id === targetVocab.id);
    expect(updatedVocab?.masteryScore).toBe(91);
    expect(updatedVocab?.attempts).toBe(targetVocab.attempts + 1);
    expect(afterPractice.practiceAttempts).toHaveLength(1);

    const afterFeedback = updateTurnFeedbackInDiary(afterPractice, targetTurn.id, 'up');
    expect(afterFeedback.encounters[0].turns[0].feedback).toBe('up');
  });
});
