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
import { createSeededBengaluruDiary, createSeededDormantChennaiDiary } from './seed';

export interface DiaryStorage {
  loadDiaries(): Diary[];
  saveDiaries(diaries: Diary[]): void;
  getActiveDiaryId(): string | null;
  setActiveDiaryId(diaryId: string): void;
  resetToSeed(): Diary[];
}

const DIARIES_KEY = 'lets_talk_diaries_v2';
const ACTIVE_DIARY_KEY = 'lets_talk_active_id_v2';
const MAX_PINNED_PHRASES = 5;

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function buildInitialSeedDiaries(): Diary[] {
  return [createSeededBengaluruDiary(), createSeededDormantChennaiDiary()];
}

export class LocalDiaryStorage implements DiaryStorage {
  loadDiaries(): Diary[] {
    if (!hasLocalStorage()) {
      return buildInitialSeedDiaries();
    }

    try {
      const raw = window.localStorage.getItem(DIARIES_KEY);
      if (!raw) {
        const seeded = buildInitialSeedDiaries();
        this.saveDiaries(seeded);
        this.setActiveDiaryId(seeded[0].id);
        return seeded;
      }

      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        const seeded = buildInitialSeedDiaries();
        this.saveDiaries(seeded);
        return seeded;
      }

      return parsed as Diary[];
    } catch {
      return buildInitialSeedDiaries();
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
    const seeded = buildInitialSeedDiaries();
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
      isSimulated: input.isSimulated || undefined,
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
      isSimulated: input.isSimulated || undefined,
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
    lastVisitedAt: now,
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

export function saveEncounterSnapshotInDiary(diary: Diary, encounter: Encounter): Diary {
  const exists = diary.encounters.some((e) => e.id === encounter.id);
  const encounters = exists
    ? diary.encounters.map((e) => (e.id === encounter.id ? encounter : e))
    : [encounter, ...diary.encounters];
  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    lastVisitedAt: new Date().toISOString(),
    encounters,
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
      readySolo: item.readySolo || attempt.masteryProbability >= 0.72,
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
  feedback: 'up' | 'down',
  reason?: string
): Diary {
  const updatedEncounters = diary.encounters.map((enc) => ({
    ...enc,
    turns: enc.turns.map((turn) =>
      turn.id === turnId
        ? { ...turn, feedback, feedbackReason: reason ?? turn.feedbackReason }
        : turn
    ),
  }));

  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    encounters: updatedEncounters,
  };
}

export function markTurnSupersededInDiary(diary: Diary, turnId: string): Diary {
  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    encounters: diary.encounters.map((enc) => ({
      ...enc,
      turns: enc.turns.map((t) => (t.id === turnId ? { ...t, superseded: true } : t)),
    })),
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

export function togglePinnedPhraseInDiary(
  diary: Diary,
  phraseId: string,
  swapOutId?: string
): { diary: Diary; needsSwap: boolean } {
  const current = diary.pinnedPhraseIds ?? [];
  if (current.includes(phraseId)) {
    return {
      diary: {
        ...diary,
        updatedAt: new Date().toISOString(),
        pinnedPhraseIds: current.filter((id) => id !== phraseId),
      },
      needsSwap: false,
    };
  }
  if (current.length >= MAX_PINNED_PHRASES) {
    if (!swapOutId) {
      return { diary, needsSwap: true };
    }
    const next = current.filter((id) => id !== swapOutId);
    next.push(phraseId);
    return {
      diary: {
        ...diary,
        updatedAt: new Date().toISOString(),
        pinnedPhraseIds: next.slice(0, MAX_PINNED_PHRASES),
      },
      needsSwap: false,
    };
  }
  return {
    diary: {
      ...diary,
      updatedAt: new Date().toISOString(),
      pinnedPhraseIds: [...current, phraseId],
    },
    needsSwap: false,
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

export function updateVocabItemInDiary(
  diary: Diary,
  vocabId: string,
  patch: Partial<Pick<VocabItem, 'english' | 'romanized' | 'culturalNote' | 'readySolo'>>
): Diary {
  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    vocab: diary.vocab.map((item) => (item.id === vocabId ? { ...item, ...patch } : item)),
  };
}

export function deleteVocabItemInDiary(
  diary: Diary,
  vocabId: string
): { diary: Diary; removed?: { item: VocabItem; index: number } } {
  const index = diary.vocab.findIndex((item) => item.id === vocabId);
  if (index < 0) return { diary };
  const item = diary.vocab[index];
  return {
    diary: {
      ...diary,
      updatedAt: new Date().toISOString(),
      vocab: diary.vocab.filter((v) => v.id !== vocabId),
      encounters: diary.encounters.map((enc) => ({
        ...enc,
        capturedVocabIds: enc.capturedVocabIds.filter((id) => id !== vocabId),
      })),
    },
    removed: { item, index },
  };
}

export function restoreVocabItemInDiary(diary: Diary, item: VocabItem, index?: number): Diary {
  if (diary.vocab.some((v) => v.id === item.id)) return diary;
  const vocab = [...diary.vocab];
  const targetIdx = typeof index === 'number' && index >= 0 && index <= vocab.length ? index : 0;
  vocab.splice(targetIdx, 0, item);
  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    vocab,
    encounters: diary.encounters.map((enc) =>
      enc.id === item.sourceEncounterId && !enc.capturedVocabIds.includes(item.id)
        ? { ...enc, capturedVocabIds: [...enc.capturedVocabIds, item.id] }
        : enc
    ),
  };
}

export function updateCityNoteInDiary(
  diary: Diary,
  noteId: string,
  patch: Partial<Pick<CityNote, 'title' | 'content' | 'category'>>
): Diary {
  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    cityNotes: diary.cityNotes.map((note) => (note.id === noteId ? { ...note, ...patch } : note)),
  };
}

export function deleteCityNoteInDiary(
  diary: Diary,
  noteId: string
): { diary: Diary; removed?: { item: CityNote; index: number } } {
  const index = diary.cityNotes.findIndex((item) => item.id === noteId);
  if (index < 0) return { diary };
  const item = diary.cityNotes[index];
  return {
    diary: {
      ...diary,
      updatedAt: new Date().toISOString(),
      cityNotes: diary.cityNotes.filter((n) => n.id !== noteId),
      encounters: diary.encounters.map((enc) => ({
        ...enc,
        capturedNoteIds: enc.capturedNoteIds.filter((id) => id !== noteId),
      })),
    },
    removed: { item, index },
  };
}

export function restoreCityNoteInDiary(diary: Diary, item: CityNote, index?: number): Diary {
  if (diary.cityNotes.some((n) => n.id === item.id)) return diary;
  const cityNotes = [...diary.cityNotes];
  const targetIdx =
    typeof index === 'number' && index >= 0 && index <= cityNotes.length ? index : 0;
  cityNotes.splice(targetIdx, 0, item);
  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    cityNotes,
    encounters: diary.encounters.map((enc) =>
      enc.id === item.sourceEncounterId && !enc.capturedNoteIds.includes(item.id)
        ? { ...enc, capturedNoteIds: [...enc.capturedNoteIds, item.id] }
        : enc
    ),
  };
}

export function clearSimulatedFromDiary(diary: Diary): Diary {
  const simulatedEncounterIds = new Set(
    diary.encounters.filter((e) => e.isSimulated).map((e) => e.id)
  );
  return {
    ...diary,
    updatedAt: new Date().toISOString(),
    encounters: diary.encounters.filter((e) => !e.isSimulated),
    vocab: diary.vocab.filter(
      (v) => !v.isSimulated && !(v.sourceEncounterId && simulatedEncounterIds.has(v.sourceEncounterId))
    ),
    cityNotes: diary.cityNotes.filter(
      (n) => !n.isSimulated && !(n.sourceEncounterId && simulatedEncounterIds.has(n.sourceEncounterId))
    ),
  };
}

export function touchDiaryVisited(diary: Diary): Diary {
  return {
    ...diary,
    lastVisitedAt: new Date().toISOString(),
  };
}

export function addCityNoteToDiary(
  diary: Diary,
  payload: { title: string; content: string; category: CityNote['category'] }
): { diary: Diary; added: boolean } {
  const cleanTitle = payload.title.trim();
  const cleanContent = payload.content.trim();
  if (!cleanTitle || !cleanContent) return { diary, added: false };

  const key = normalizeTextKey(cleanTitle);
  const exists = diary.cityNotes.some((n) => normalizeTextKey(n.title) === key);
  if (exists) return { diary, added: false };

  const now = new Date().toISOString();
  const newNote: CityNote = {
    id: `note-scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    content: cleanContent,
    category: payload.category,
    createdAt: now,
  };

  return {
    diary: {
      ...diary,
      cityNotes: [newNote, ...diary.cityNotes],
      updatedAt: now,
      lastVisitedAt: now,
    },
    added: true,
  };
}

export function addVocabItemToDiary(
  diary: Diary,
  payload: {
    nativeScript: string;
    romanized: string;
    english: string;
    context: string;
    culturalNote?: string;
  }
): { diary: Diary; added: boolean } {
  const cleanNative = payload.nativeScript.trim();
  const cleanEnglish = payload.english.trim();
  if (!cleanNative || !cleanEnglish) return { diary, added: false };

  const key = normalizeTextKey(cleanNative);
  const exists = diary.vocab.some((v) => normalizeTextKey(v.nativeScript) === key);
  if (exists) return { diary, added: false };

  const now = new Date().toISOString();
  const newItem: VocabItem = {
    id: `vocab-scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    nativeScript: cleanNative,
    romanized: payload.romanized.trim() || cleanEnglish,
    english: cleanEnglish,
    context: payload.context,
    culturalNote: payload.culturalNote?.trim() || undefined,
    masteryScore: 25,
    attempts: 0,
    createdAt: now,
  };

  return {
    diary: {
      ...diary,
      vocab: [newItem, ...diary.vocab],
      updatedAt: now,
      lastVisitedAt: now,
    },
    added: true,
  };
}
