'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Diary, LanguageCode, UserLanguage } from '@/types';
import { translate, type StringArgs, type StringKey } from '@/lib/i18n/strings';
import { useAppState, type AppState } from '@/lib/store';
import { cityName, scriptTag, soundTag } from '@/lib/view';
import type { CurlScript } from '@/lib/curl';
import { readerTag } from '@/lib/i18n/languages';

type Translate = <K extends StringKey>(key: K, ...args: StringArgs<K>) => string;

interface App {
  state: AppState;
  user: UserLanguage;
  /** The interface language, as a lang attribute: also the user's curl. */
  uiLang: CurlScript;
  t: Translate;
  diary: Diary | null;
}

const Context = createContext<App | null>(null);

/** Renders `waiting` until the browser has read what is kept. */
export function AppProvider({ children, waiting }: { children: ReactNode; waiting: ReactNode }) {
  const state = useAppState();
  const app = useMemo<App | null>(() => {
    if (!state) return null;
    const user = state.profile.language;
    return {
      state,
      user,
      uiLang: readerTag(user),
      t: (key, ...args) => translate(user, key, ...args),
      diary: state.diaries.find((d) => d.id === state.activeId) ?? null,
    };
  }, [state]);
  if (!app) return waiting;
  return <Context.Provider value={app}>{children}</Context.Provider>;
}

export function useApp(): App {
  const app = useContext(Context);
  if (!app) throw new Error('useApp needs AppProvider');
  return app;
}

/** For screens that are only shown once a city is chosen. */
export function useCity() {
  const app = useApp();
  const { diary, user } = app;
  if (!diary) throw new Error('No city chosen');
  const languageCode: LanguageCode = diary.languageCode;
  const known = useMemo(() => new Set(diary.knownWords ?? []), [diary.knownWords]);
  return {
    ...app,
    diary,
    languageCode,
    known,
    city: cityName(diary, user),
    /** The local script's lang attribute: also the local's curl. */
    lang: scriptTag(languageCode) as CurlScript,
    soundLang: soundTag(languageCode, user),
  };
}
