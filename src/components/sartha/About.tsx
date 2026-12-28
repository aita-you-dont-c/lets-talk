'use client';

import { useApp } from './app-context';
import { BackButton, CurlsAtRest } from './ui';

export function About() {
  const { t, state } = useApp();
  return (
    <section className="screen" id="about">
      <div className="top">
        <BackButton to={state.profile.begun ? '/place' : '/start'}>{t('back')}</BackButton>
      </div>
      <div className="scroll">
        <div className="mark">
          <CurlsAtRest />
        </div>
        <h1 className="pt">{t('about')}</h1>
        <p className="para">{t('aboutText')}</p>
        <p className="para">{t('aboutHow')}</p>
        <p className="para">{t('sentText')}</p>
        <p className="para soft">
          {t('fontNote')}{' '}
          <a className="link" href="/fonts/OFL.txt" target="_blank" rel="noreferrer" style={{ padding: '0 10px' }}>
            OFL
          </a>
        </p>
      </div>
    </section>
  );
}
