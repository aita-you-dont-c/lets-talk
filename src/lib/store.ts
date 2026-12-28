'use client';

import { useSyncExternalStore } from 'react';
import type { Diary, UserLanguage } from '@/types';
import { isUserLanguage, READER_LANGUAGES } from '@/lib/i18n/languages';
import { CURRENT_SCHEMA_VERSION, isUntouchedSample, moveDiaryAcross, type ChatRecord } from '@/lib/storage/sartha';

/*
 * The app's state, kept in this browser only. Every change is saved at once, so leaving by any
 * route loses nothing. The lets_talk_* names are older than the Sartha name; renaming them would
 * lose people's words.
 */
export const DIARIES_KEY = 'lets_talk_diaries_v2';
export const ACTIVE_KEY = 'lets_talk_active_id_v2';
/** The earlier app's data exactly as it was, written once before anything is moved. */
export const BACKUP_KEY = 'lets_talk_diaries_v2_before_sartha';
export const PROFILE_KEY = 'sartha_profile_v1';
export const LAST_CHAT_KEY = 'sartha_last_chat_v1';

export interface Profile {
  language: UserLanguage;
  /** Say translations out loud. */
  loud: boolean;
  /** Past the first screens. */
  begun: boolean;
}

export interface AppState {
  diaries: Diary[];
  activeId: string | null;
  profile: Profile;
  lastChat: ChatRecord | null;
  saveFailed: boolean;
}

let state: AppState | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

function guessLanguage(): UserLanguage {
  const wanted = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);
  // The browser's first language Sartha can be read in: hi, ta, or-IN (Odia) ...; English otherwise.
  for (const tag of wanted) {
    const base = (tag ?? '').toLowerCase().split('-')[0];
    const reader = READER_LANGUAGES.find((l) => l.key === base || l.tag === base);
    if (reader) return reader.code;
  }
  return 'en-IN';
}

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadState(): AppState {
  const profile = read<Partial<Profile>>(PROFILE_KEY);
  const saved = read<unknown>(DIARIES_KEY);
  const diaries = Array.isArray(saved) ? (saved as Diary[]).filter((d) => d && typeof d === 'object' && d.id) : [];
  const fromV1 = diaries.some((d) => !d.people || !d.lines);
  const needsV3 = diaries.some((d) => (d.schemaVersion ?? 2) < CURRENT_SCHEMA_VERSION);

  let moved = diaries;
  let moveSaved = true;
  if (fromV1 || needsV3) {
    // Keep the original first. If there is no room for the copy, still move, but only add to what is there.
    if (read(BACKUP_KEY) === null) moveSaved = write(BACKUP_KEY, diaries);
    const source = fromV1 ? diaries.filter((d) => !moveSaved || !isUntouchedSample(d)) : diaries;
    moved = source.map(moveDiaryAcross);
    moveSaved = write(DIARIES_KEY, moved) && moveSaved;
  }

  let activeId: string | null = null;
  try {
    activeId = window.localStorage.getItem(ACTIVE_KEY);
  } catch {
    // Storage is blocked: the app still works until the page closes.
  }
  if (!moved.some((d) => d.id === activeId)) activeId = moved[0]?.id ?? null;

  return {
    diaries: moved,
    activeId,
    profile: {
      language: isUserLanguage(profile?.language) ? profile.language : guessLanguage(),
      loud: profile?.loud ?? true,
      begun: moved.length > 0 && (profile?.begun ?? true),
    },
    lastChat: read<ChatRecord>(LAST_CHAT_KEY),
    saveFailed: !moveSaved,
  };
}

function current(): AppState {
  return (state ??= loadState());
}

export const getState = current;

export function update(change: (state: AppState) => Partial<AppState>): void {
  const old = current();
  const next = { ...old, ...change(old) };
  let ok = true;
  if (next.diaries !== old.diaries) ok = write(DIARIES_KEY, next.diaries) && ok;
  if (next.profile !== old.profile) ok = write(PROFILE_KEY, next.profile) && ok;
  if (next.lastChat !== old.lastChat) ok = write(LAST_CHAT_KEY, next.lastChat) && ok;
  if (next.activeId !== old.activeId) {
    try {
      window.localStorage.setItem(ACTIVE_KEY, next.activeId ?? '');
    } catch {
      ok = false;
    }
  }
  state = { ...next, saveFailed: !ok };
  notify();
}

export function updateDiary(diaryId: string, change: (diary: Diary) => Diary): void {
  update((s) => ({ diaries: s.diaries.map((d) => (d.id === diaryId ? change(d) : d)) }));
}

export function deleteEverything(): void {
  const language = current().profile.language;
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (/^(lets_talk_|sartha_)/.test(key)) window.localStorage.removeItem(key);
    }
  } catch {
    // Nothing was stored if storage is blocked.
  }
  state = { diaries: [], activeId: null, profile: { language, loud: true, begun: false }, lastChat: null, saveFailed: false };
  notify();
}

function subscribe(fn: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || [DIARIES_KEY, PROFILE_KEY, ACTIVE_KEY, LAST_CHAT_KEY].includes(e.key)) {
      state = loadState(); // another tab changed something
      notify();
    }
  };
  listeners.add(fn);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}

/** null while the page is first drawn on the server. */
export function useAppState(): AppState | null {
  return useSyncExternalStore(subscribe, current, () => null);
}
