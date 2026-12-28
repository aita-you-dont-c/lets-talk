'use client';

import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { probeServerMode, useSampleMode } from '@/lib/api';
import { unlockAudio } from '@/lib/audio';
import { signFound } from '@/lib/last-sign';
import { currentPath, replace, usePath, type Path } from '@/lib/router';
import { update } from '@/lib/store';
import { everyone } from '@/lib/view';
import { AppProvider, useApp } from './app-context';
import { Rail } from './Rail';
import { announce, LiveRegion } from './ui';
import { Home } from './Home';
import { PersonPage } from './PersonPage';
import { PastTalk } from './PastTalk';
import { Talk } from './Talk';
import { Pretend } from './Pretend';
import { JustNow } from './JustNow';
import { Practise } from './Practise';
import { YourLines } from './YourLines';
import { NewCity, Place, ReaderPicker } from './Place';
import { About } from './About';
import { Add } from './Add';
import { Sign } from './Sign';
import { Start } from './Start';

/** Picks the screen for an address. Anything it doesn't know, or that no longer exists, goes somewhere safe. */
function useScreen(path: Path): { screen: ReactNode; elsewhere?: Path } {
  const { state, diary, user } = useApp();
  const [name = '', a = '', b = '', c = ''] = path.split('/').slice(1);

  if (name === 'about') return { screen: <About /> };
  if (name === 'place' && a === 'new') return { screen: <NewCity then={b === 'add' ? '' : b} own={c === 'own'} /> };
  if (name === 'place' && a === 'read') return { screen: <ReaderPicker then={b} /> };
  if (!state.profile.begun || !diary) {
    return name === 'start' ? { screen: <Start /> } : { screen: null, elsewhere: '/start' };
  }
  if (name === 'place') return { screen: <Place /> };
  // Someone who reads a city's own language (Hindi in Delhi, Tamil in Chennai) has nothing to translate there.
  if (diary.languageCode === user) return { screen: null, elsewhere: '/place/new' };

  const person = diary.people?.find((p) => p.id === a);
  const here = person && !person.forgottenAt ? person : undefined;
  switch (name) {
    case '':
      return { screen: <Home /> };
    case 'person':
      if (person) return { screen: <PersonPage key={a} person={person} /> };
      break;
    case 'chat':
      if (a && diary.encounters.some((e) => e.id === a)) {
        return { screen: <PastTalk key={a} encounterId={a} /> };
      }
      break;
    case 'talk':
      if (here && b === 'pretend') return { screen: <Pretend key={path} person={here} /> };
      if (here) return { screen: <Talk key={a} person={here} aboutSign={b === 'sign'} /> };
      break;
    case 'just': {
      const chat = state.lastChat;
      if (chat?.diaryId === diary.id && diary.people?.some((p) => p.id === chat.personId)) {
        return { screen: <JustNow chat={chat} asking={a === 'who'} /> };
      }
      break;
    }
    case 'practise':
      if (a === 'tonight') return { screen: <Practise key={path} mode="tonight" /> };
      if (person && b === 'go') return { screen: <Practise key={path} person={person} mode="before_you_go" /> };
      if (person) return { screen: <Practise key={path} person={person} lineId={b || undefined} mode="person" /> };
      break;
    case 'lines':
      return { screen: <YourLines /> };
    case 'add':
      return { screen: <Add /> };
    case 'sign':
      if (a === 'read' && !signFound(diary.id)) return { screen: null, elsewhere: '/sign' };
      return { screen: <Sign key={everyone(diary).length ? 'sign' : 'none'} result={a === 'read'} /> };
  }
  return { screen: null, elsewhere: '/' };
}

function Phone() {
  const path = usePath();
  const { uiLang, t } = useApp();
  const sampleMode = useSampleMode();
  const { screen, elsewhere } = useScreen(path);
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (elsewhere && elsewhere !== currentPath()) replace(elsewhere);
  }, [elsewhere, path]);

  useEffect(() => {
    document.documentElement.lang = uiLang;
  }, [uiLang]);

  // What was said on the last screen doesn't belong to this one. Before anything here speaks.
  useLayoutEffect(() => announce(''), [path]);

  // Each screen starts at its title, for screen readers and keyboards.
  useEffect(() => {
    const title = box.current?.querySelector<HTMLElement>('h1');
    document.title = path === '/' || !title?.textContent ? 'Sartha' : `${title.textContent} · Sartha`;
    if (first.current) {
      first.current = false;
      return;
    }
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
  }, [path, elsewhere, uiLang]);

  return (
    <main className={`phone${sampleMode ? ' isSample' : ''}`} ref={box} data-ready="">
      <LiveRegion />
      {sampleMode && (
        <div className="sampleBar" role="status">
          {t('sampleBanner')}
        </div>
      )}
      {screen}
    </main>
  );
}

export function App({ splash }: { splash: ReactNode }) {
  useEffect(() => {
    // Someone moved across from the earlier app has already begun; write that down once.
    update((s) => ({ profile: { ...s.profile } }));
    void probeServerMode();
    // Safari needs a tap before it will play anything, so the first ones make sound ready.
    window.addEventListener('click', unlockAudio);
    return () => window.removeEventListener('click', unlockAudio);
  }, []);
  return (
    <div className="stage">
      <AppProvider waiting={<div className="phone">{splash}</div>}>
        <Phone />
        <Rail />
      </AppProvider>
    </div>
  );
}
