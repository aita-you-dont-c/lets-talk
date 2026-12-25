import type {
  BridgeTurn,
  CityNote,
  Diary,
  Encounter,
  ExtractedCityNotePayload,
  ExtractedVocabPayload,
  PracticeAttempt,
  PrepPhrase,
  VocabItem,
} from '@/types';
import { createSeededBengaluruDiary } from './seed';

export interface DiaryStorage {
  loadDiaries(): Diary[];
  saveDiaries(diaries: Diary[]): void;
  getActiveDiaryId(): string | null;
  setActiveDiaryId(diaryId: string): void;
  resetToSeed(): Diary[];
}

const DIARIES_KEY = 'setu_diary_diaries_v1';
const ACTIVE_DIARY_KEY = 'setu_diary_active_id_v1';

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export class LocalDiaryStorage implements DiaryStorage {
  loadDiaries(): Diary[] {
    if (!hasLocalStorage()) {
      return [createSeededBengaluruDiary()];
    }

    try {
      const raw = window.localStorage.getItem(DIARIES_KEY);
      if (!raw) {
        const seeded = [createSeededBengaluruDiary()];
        this.saveDiaries(seeded);
        this.setActiveDiaryId(seeded[0].id);
        return seeded;
      }

      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        const seeded = [createSeededBengaluruDiary()];
        this.saveDiaries(seeded);
        return seeded;
      }

      return parsed as Diary[];
    } catch {
      return [createSeededBengaluruDiary()];
    }
  }

  saveDiaries(diaries: Diary[]): void {
    if (!hasLocalStorage()) return;
    try {
      window.localStorage.setItem(DIARIES_KEY, JSON.stringify(diaries));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  getActiveDiaryId(): string | null {
    if (!hasLocalStorage()) return null;
    try {
      return window.localStorage.getItem(ACTIVE_DIARY_KEY);
    } catch {
      return null;
    }
  }

  setActiveDiaryId(diaryId: string): void {
    if (!hasLocalStorage()) return;
    try {
      window.localStorage.setItem(ACTIVE_DIARY_KEY, diaryId);
    } catch {
      // Ignore storage errors gracefully
    }
  }

  resetToSeed(): Diary[] {
    const seeded = [createSeededBengaluruDiary()];
    this.saveDiaries(seeded);
    this.setActiveDiaryId(seeded[0].id);
    return seeded;
  }
}

export const defaultDiaryStorage: DiaryStorage = new LocalDiaryStorage();

export function normalizeTextKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function addDiary(diaries: Diary[], newDiary: Diary): Diary[] {
  const exists = diaries.some((d) => d.id === newDiary.id);
  if (exists) {
    return diaries.map((d) => (d.id === newDiary.id ? newDiary : d));
  }
  return [newDiary, ...diaries];
}

export interface AppendTurnAndCapturesInput {
  encounterId: string;
  title?: string;
  scenario: string;
  locationLabel: string;
  isSimulated: boolean;
  turn: BridgeTurn;
  extractedVocab?: ExtractedVocabPayload[];
  extractedCityNotes?: ExtractedCityNotePayload[];
}

export interface AppendTurnAndCapturesResult {
  diary: Diary;
  addedVocabCount: number;
  addedNoteCount: number;
  addedVocab: VocabItem[];
  addedNotes: CityNote[];
}

export function appendTurnAndCaptures(
  diary: Diary,
  input: AppendTurnAndCapturesInput
): AppendTurnAndCapturesResult {
  const now = input.turn.timestamp || new Date().toISOString();

  const existingRomanKeys = new Set(diary.vocab.map((v) => normalizeTextKey(v.romanized)));
  const existingNativeKeys = new Set(diary.vocab.map((v) => normalizeTextKey(v.nativeScript)));

  const addedVocab: VocabItem[] = [];
  for (const candidate of input.extractedVocab ?? []) {
    const romanKey = normalizeTextKey(candidate.romanized);
    const nativeKey = normalizeTextKey(candidate.nativeScript);
    if (!romanKey && !nativeKey) continue;
    if ((romanKey && existingRomanKeys.has(romanKey)) || (nativeKey && existingNativeKeys.has(nativeKey))) {
      continue;
    }

    if (romanKey) existingRomanKeys.add(romanKey);
    if (nativeKey) existingNativeKeys.add(nativeKey);

    addedVocab.push({
      id: `vocab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      nativeScript: candidate.nativeScript.trim(),
      romanized: candidate.romanized.trim(),
      english: candidate.english.trim(),
      context: input.scenario,
      culturalNote: candidate.culturalNote?.trim() || undefined,
      masteryScore: 30,
      attempts: 0,
      sourceEncounterId: input.encounterId,
      createdAt: now,
    });
  }

  const existingNoteTitles = new Set(diary.cityNotes.map((n) => normalizeTextKey(n.title)));
  const addedNotes: CityNote[] = [];
  for (const candidate of input.extractedCityNotes ?? []) {
    const titleKey = normalizeTextKey(candidate.title);
    if (!titleKey || existingNoteTitles.has(titleKey)) continue;
    existingNoteTitles.add(titleKey);

    addedNotes.push({
      id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      title: candidate.title.trim(),
      content: candidate.content.trim(),
      category: candidate.category,
      sourceEncounterId: input.encounterId,
      createdAt: now,
    });
  }

  const capturedCount = addedVocab.length + addedNotes.length;
  const turnWithCaptureCount: BridgeTurn = {
    ...input.turn,
    capturedCount,
  };

  const existingEncounterIndex = diary.encounters.findIndex((e) => e.id === input.encounterId);
  let updatedEncounters: Encounter[];

  if (existingEncounterIndex >= 0) {
    updatedEncounters = diary.encounters.map((enc, idx) => {
      if (idx !== existingEncounterIndex) return enc;
      return {
        ...enc,
        endedAt: now,
        turns: [...enc.turns, turnWithCaptureCount],
        capturedVocabIds: [...enc.capturedVocabIds, ...addedVocab.map((v) => v.id)],
        capturedNoteIds: [...enc.capturedNoteIds, ...addedNotes.map((n) => n.id)],
      };
    });
  } else {
    const newEncounter: Encounter = {
      id: input.encounterId,
      title: input.title || input.scenario || 'Live street conversation',
      locationLabel: input.locationLabel || diary.city,
      scenario: input.scenario,
      isSimulated: input.isSimulated,
      startedAt: now,
      endedAt: now,
      turns: [turnWithCaptureCount],
      capturedVocabIds: addedVocab.map((v) => v.id),
      capturedNoteIds: addedNotes.map((n) => n.id),
    };
    updatedEncounters = [newEncounter, ...diary.encounters];
  }

  const updatedDiary: Diary = {
    ...diary,
    updatedAt: now,
    encounters: updatedEncounters,
    vocab: [...addedVocab, ...diary.vocab],
    cityNotes: [...addedNotes, ...diary.cityNotes],
  };

  return {
    diary: updatedDiary,
    addedVocabCount: addedVocab.length,
    addedNoteCount: addedNotes.length,
    addedVocab,
    addedNotes,
  };
}

export function recordPracticeAttemptInDiary(diary: Diary, attempt: PracticeAttempt): Diary {
  const newScore = Math.max(0, Math.min(100, Math.round(attempt.masteryProbability * 100)));
  const updatedVocab = diary.vocab.map((item) => {
    if (item.id !== attempt.vocabId) return item;
    return {
      ...item,
      masteryScore: newScore,
      attempts: item.attempts + 1,
      lastPracticedAt: attempt.timestamp,
    };
  });

  return {
    ...diary,
    updatedAt: attempt.timestamp,
    vocab: updatedVocab,
    practiceAttempts: [attempt, ...diary.practiceAttempts],
  };
}

export function updateTurnFeedbackInDiary(
  diary: Diary,
  turnId: string,
  feedback: 'up' | 'down'
): Diary {
  const updatedEncounters = diary.encounters.map((enc) => ({
    ...enc,
    turns: enc.turns.map((turn) => (turn.id === turnId ? { ...turn, feedback } : turn)),
  }));

  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    encounters: updatedEncounters,
  };
}

export function incrementPrepPracticeInDiary(diary: Diary, phraseId: string): Diary {
  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    prepPhrases: diary.prepPhrases.map((p) =>
      p.id === phraseId ? { ...p, practicedCount: p.practicedCount + 1 } : p
    ),
  };
}

export function appendPrepPhrasesToDiary(
  diary: Diary,
  phrases: Array<Omit<PrepPhrase, 'id' | 'practicedCount'>>
): { diary: Diary; addedCount: number } {
  const existingKeys = new Set(diary.prepPhrases.map((p) => normalizeTextKey(p.romanized)));
  const newPhrases: PrepPhrase[] = [];

  for (const phrase of phrases) {
    const key = normalizeTextKey(phrase.romanized);
    if (!key || existingKeys.has(key)) continue;
    existingKeys.add(key);
    newPhrases.push({
      ...phrase,
      id: `prep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      practicedCount: 0,
    });
  }

  return {
    diary: {
      ...diary,
      updatedAt: new Date().toISOString(),
      prepPhrases: [...newPhrases, ...diary.prepPhrases],
    },
    addedCount: newPhrases.length,
  };
}
