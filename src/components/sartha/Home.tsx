'use client';

import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import type { Diary, Line, Person, UserLanguage } from '@/types';
import { translate } from '@/lib/i18n/strings';
import { homeQueueNotice, lineSkillStatus, personSummary, saidOnceWaiting } from '@/lib/learn';
import { go } from '@/lib/router';
import { effectivePersonIds } from '@/lib/storage/sartha';
import {
  daysAgo,
  everyone,
  linesOf,
  met,
  monthOf,
  nameInSentence,
  opener,
  personLabel,
  pretendOf,
  yourLanguage,
} from '@/lib/view';
import { useCity } from './app-context';
import { PracticeRecap, practiceSince } from './JustNow';
import { CurlsAtRest, Sound } from './ui';

const AWAY_DAYS = 14;
const SEEN_KEY = 'sartha_home_seen_v1';

/** Any real talk in this city: a real chat with turns, or anyone met. Practice chats never count (F24). */
function hasRealTalk(diary: Diary, people: Person[]): boolean {
  return (
    (diary.encounters ?? []).some((e) => !e.isSimulated && (e.turns?.length ?? 0) > 0) ||
    people.some((p) => met(diary, p))
  );
}

/**
 * "Can say 2 · 1 said on your own · again tomorrow · 1 to practise", or '' when nothing has happened with this
 * person's lines yet. A line said alone and not due again yet is counted as said, not as still to practise: the
 * rule in `learn.ts` (alone on two different days to know it) is unchanged, only the wording is honest about it.
 */
function progressOf(diary: Diary, personId: string, user: UserLanguage): string {
  const summary = personSummary(diary, personId);
  const settled = new Set([...summary.youCanSay, ...summary.youCanCatch].map((l) => l.id));
  const active = (diary.lines ?? []).filter((l) => !l.deletedAt && effectivePersonIds(l).includes(personId));
  let saidOnce = 0;
  let practising = 0;
  for (const l of active as Line[]) {
    if (settled.has(l.id)) continue;
    const status = lineSkillStatus(diary, l, l.who === 'you' ? 'say' : 'catch');
    if (saidOnceWaiting(status)) saidOnce += 1;
    else if (status.stage === 'getting_there' || status.stage === 'rusty' || Boolean(l.keptAt)) practising += 1;
  }
  return [
    summary.youCanSay.length ? translate(user, 'homeCanSay', summary.youCanSay.length) : '',
    summary.youCanCatch.length ? translate(user, 'homeCanFollow', summary.youCanCatch.length) : '',
    saidOnce ? translate(user, 'homeSaidOnce', saidOnce) : '',
    practising ? translate(user, 'homeToPractise', practising) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** When Home was last left, per city, for this visit's practice recap. Session-only; no data leaves the phone. */
function readSeen(diaryId: string): string | null {
  try {
    return (JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, string>)[diaryId] ?? null;
  } catch {
    return null;
  }
}
function writeSeen(diaryId: string) {
  try {
    const all = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, string>;
    sessionStorage.setItem(SEEN_KEY, JSON.stringify({ ...all, [diaryId]: new Date().toISOString() }));
  } catch {
    // Private mode without storage: no recap, nothing else changes.
  }
}

/**
 * Shrinks a one-word title until it fits its row, so a long city name (தூத்துக்குடி, തിരുവനന്തപുരം) is never
 * split inside a word. Stops at 18px; the CSS size is the start.
 */
function useFitWord(ref: RefObject<HTMLElement | null>, text: string) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The room is the whole row: the title's own box is only as wide as its text.
    const room = () => {
      const row = el.closest<HTMLElement>('.top') ?? el.parentElement!;
      const css = getComputedStyle(row);
      return row.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
    };
    const fit = () => {
      el.style.fontSize = '';
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > room() + 1 && size > 18) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    let on = true;
    void document.fonts?.ready.then(() => on && fit());
    window.addEventListener('resize', fit);
    return () => {
      on = false;
      window.removeEventListener('resize', fit);
    };
  }, [ref, text]);
}

export function Home() {
  const { diary, user, t, city, languageCode, known, lang, state } = useCity();
  const cityRef = useRef<HTMLButtonElement>(null);
  useFitWord(cityRef, `${city}|${user}`);
  const people = everyone(diary);
  const talked = people.map((p) => p.lastTalkedAt).filter(Boolean).sort().pop();
  const nearest = people[0];
  const nobodyYet = people.length > 0 && !people.some((p) => met(diary, p));
  const away = talked && daysAgo(talked) >= AWAY_DAYS;
  const notice = homeQueueNotice(diary);
  // Fix 1: a city with no real talk and no tries yet asks one plain question first.
  const firstRun = Boolean(nearest) && !hasRealTalk(diary, people) && !(diary.tries ?? []).length;

  // Fix 2: what practice did since Home was last on screen. Read once per visit, then the clock moves on.
  const [since, setSince] = useState<string | null>(null);
  const readOnce = useRef(false);
  useEffect(() => {
    if (!readOnce.current) {
      readOnce.current = true;
      setSince(readSeen(diary.id));
    }
    writeSeen(diary.id);
  }, [diary.id]);
  const recap = since ? practiceSince(diary, since) : null;

  // A chat started from home hasn't been told who it is with. Just now asks.
  const talk = (e: MouseEvent) => {
    e.stopPropagation();
    go(`/talk/${nearest.id}`);
  };
  const pretend = () => go(`/talk/${nearest.id}/pretend`);

  return (
    <section className="screen" id="home">
      <div className="top">
        <h1>
          <button className="city" ref={cityRef} onClick={() => go('/place')}>
            {city}
          </button>
        </h1>
        <button className="link" onClick={() => go('/lines')}>
          {yourLanguage(languageCode, user)}
        </button>
      </div>
      <div className="scroll">
        {state.saveFailed && (
          <p className="msg soft" role="alert">
            {t('saveFailed')}
          </p>
        )}
        {away && talked && notice?.kind !== 'welcome_back' && (
          <p className="msg soft">{t('away', monthOf(talked, user))}</p>
        )}
        {!nearest && <p className="msg soft">{t('noOne')}</p>}
        {recap && <PracticeRecap counts={recap} user={user} />}
        {firstRun ? (
          <div className="hq">
            <h2>{t('firstAsk')}</h2>
            <button type="button" className="btn" onClick={talk}>
              {t('firstTalk', nameInSentence(nearest, user))}
            </button>
            <button type="button" className="btn main" onClick={pretend}>
              <b>{t('nobody')}</b> <span>{t('tryPretend', pretendOf(nearest, user))}</span>
            </button>
          </div>
        ) : (
          <>
            {notice && (
              <button className="ask" onClick={() => go('/practise/tonight')}>
                <b>
                  {notice.kind === 'welcome_back'
                    ? t('welcomeBack', city, notice.count)
                    : t('tonightReady', notice.count)}
                </b>
                {notice.kind === 'welcome_back' && away && talked && (
                  <span>{t('away', monthOf(talked, user))}</span>
                )}
              </button>
            )}
            {nobodyYet && (
              <button className="ask" onClick={pretend}>
                <b>
                  {t('nobody')} {t('tryPretend', pretendOf(nearest, user))}
                </b>
              </button>
            )}
          </>
        )}
        <ul className="rows">
          {people.map((person) => {
            const line = opener(diary, person.id, known);
            const { heard, starter } = linesOf(diary, person.id);
            const totalLines = heard.length + starter.length;
            const progress = progressOf(diary, person.id, user);
            return (
              <li key={person.id}>
                <button className="row" onClick={() => go(`/person/${person.id}`)}>
                  <b>{personLabel(person, user)}</b>
                  <span>
                    {/* Progress first, then (for people met) the line to open with, as before. */}
                    {progress && met(diary, person) && line ? (
                      <>
                        {progress} · <span className="sr">{t('startWith')} </span>
                        <Sound line={line} />
                      </>
                    ) : progress ? (
                      progress
                    ) : met(diary, person) ? (
                      line ? (
                        <>
                          <span className="sr">{t('startWith')} </span>
                          <Sound line={line} />
                        </>
                      ) : (
                        t('metAlready')
                      )
                    ) : totalLines > 0 ? (
                      t('nLines', totalLines)
                    ) : (
                      t('notMet')
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <ul className="rows hrows">
          {nearest && (
            <li>
              <button type="button" className="hrow" onClick={() => go('/add')}>
                <b>{t('someoneElse')}</b>
              </button>
            </li>
          )}
          <li>
            <button
              type="button"
              className="hrow"
              aria-label={t('readSign')}
              aria-describedby="home-sign-hint"
              onClick={() => go('/sign')}
            >
              <b>{t('readSign')}</b>
              <span id="home-sign-hint">{t('readSignHint')}</span>
            </button>
          </li>
        </ul>
      </div>
      {nearest ? (
        <div className="zone" onClick={talk}>
          <CurlsAtRest local={lang} />
          {/* While the first question is up, its "Nobody around?" is this screen's one filled button. */}
          <button className={firstRun ? 'btn' : 'btn main'} onClick={talk}>
            {t('talk')}
          </button>
        </div>
      ) : (
        <div className="bar">
          <button className="btn main" onClick={() => go('/add')}>
            {t('addSomeone')}
          </button>
        </div>
      )}
    </section>
  );
}
