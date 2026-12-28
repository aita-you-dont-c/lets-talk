'use client';

import type { MouseEvent } from 'react';
import { homeQueueNotice } from '@/lib/learn';
import { go } from '@/lib/router';
import { daysAgo, everyone, linesOf, met, monthOf, opener, personLabel, pretendOf, yourLanguage } from '@/lib/view';
import { useCity } from './app-context';
import { CurlsAtRest, Sound } from './ui';

const AWAY_DAYS = 14;

export function Home() {
  const { diary, user, t, city, languageCode, known, lang, state } = useCity();
  const people = everyone(diary);
  const talked = people.map((p) => p.lastTalkedAt).filter(Boolean).sort().pop();
  const nearest = people[0];
  const nobodyYet = people.length > 0 && !people.some((p) => met(diary, p));
  const away = talked && daysAgo(talked) >= AWAY_DAYS;
  const notice = homeQueueNotice(diary);
  // A chat started from home hasn't been told who it is with. Just now asks.
  const talk = (e: MouseEvent) => {
    e.stopPropagation();
    go(`/talk/${nearest.id}`);
  };

  return (
    <section className="screen" id="home">
      <div className="top">
        <h1>
          <button className="city" onClick={() => go('/place')}>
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
          <button className="ask" onClick={() => go(`/talk/${nearest.id}/pretend`)}>
            <b>
              {t('nobody')} {t('tryPretend', pretendOf(nearest, user))}
            </b>
          </button>
        )}
        <ul className="rows">
          {people.map((person) => {
            const line = opener(diary, person.id, known);
            const { heard, starter } = linesOf(diary, person.id);
            const totalLines = heard.length + starter.length;
            return (
              <li key={person.id}>
                <button className="row" onClick={() => go(`/person/${person.id}`)}>
                  <b>{personLabel(person, user)}</b>
                  <span>
                    {met(diary, person) ? (
                      line ? (
                        <>
                          <span className="sr">{t('startWith')} </span>
                          <Sound line={line} />
                        </>
                      ) : (
                        t('metAlready')
                      )
                    ) : totalLines > 0 ? (
                      `${t('notMet')}${user === 'hi-IN' ? '।' : '.'} ${t('nLines', totalLines)}`
                    ) : (
                      t('notMet')
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="pair">
          {nearest && <button onClick={() => go('/add')}>{t('someoneElse')}</button>}
          <button onClick={() => go('/sign')}>{t('readSign')}</button>
        </div>
      </div>
      {nearest ? (
        <div className="zone" onClick={talk}>
          <CurlsAtRest local={lang} />
          <button className="btn main" onClick={talk}>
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
