'use client';

import { reset, go } from '@/lib/router';
import { update } from '@/lib/store';
import { cityName, scriptTag } from '@/lib/view';
import { readerOf } from '@/lib/i18n/languages';
import { useApp } from './app-context';
import { CurlsAtRest } from './ui';

/** First open: what it does, two facts to set, and one clear Start button into the app. */
export function Start() {
  const { t, user, diary } = useApp();
  const reader = readerOf(user);
  // Nothing to translate in a city that speaks the reader's own language (Hindi in Delhi, Tamil in Chennai).
  const clash = diary?.languageCode === user;
  const city = clash ? null : diary;

  const begin = () => {
    if (!city) return go('/place/new/home');
    update((s) => ({ profile: { ...s.profile, begun: true } }));
    reset('/');
  };

  return (
    <section className="screen" id="start">
      <div className="first">
        <CurlsAtRest local={city ? scriptTag(city.languageCode) : undefined} />
        <h1>{t('tagline')}</h1>
        <p className="soft promise">{t('promise')}</p>
        <button className="fact" onClick={() => go('/place/read/start')}>
          <span className="soft">{t('youRead')}</span>
          <b lang={reader.tag}>{reader.own}</b>
        </button>
        <button className="fact" onClick={() => go('/place/new/start')}>
          <span className="soft">{t('youreIn')}</span>
          <b>{city ? cityName(city, user) : t('choose')}</b>
        </button>
      </div>
      <div className="bar">
        <button className="btn main" onClick={begin}>
          {t('begin')}
        </button>
      </div>
    </section>
  );
}
