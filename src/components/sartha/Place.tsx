'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import type { Diary, LanguageCode } from '@/types';
import { LANGUAGES, type CityInfo } from '@/lib/content/people';
import { backTo, go, reset } from '@/lib/router';
import { citiesFor, createCity, exportBackupJson, importBackupJson } from '@/lib/storage/sartha';
import { pickBi, READER_LANGUAGES } from '@/lib/i18n/languages';
import type { UserLanguage } from '@/types';
import { deleteEverything, getState, update, type Profile } from '@/lib/store';
import { cityName, languageName } from '@/lib/view';
import { useApp } from './app-context';
import { announce, BackButton, Choice, Choices, useLayer } from './ui';

/** Cities and settings. */
export function Place() {
  const { state, t, user, diary } = useApp();
  const sure = useLayer<true>();
  const fileRef = useRef<HTMLInputElement>(null);
  const [backupStatus, setBackupStatus] = useState<'saved' | 'restored' | 'bad' | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<{
    diaries: Diary[];
    activeId: string | null;
    profile: Profile;
  } | null>(null);

  // A reader has nothing to translate in a city that speaks their own language (Hindi in Delhi, Tamil in Chennai).
  const clash = diary?.languageCode === user;
  const cities = state.diaries.filter((d) => d.languageCode !== user);
  const { loud } = state.profile;

  const saveCopy = () => {
    const json = exportBackupJson({
      diaries: state.diaries,
      activeId: state.activeId,
      profile: state.profile,
    });
    const date = new Date().toISOString().slice(0, 10);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sartha-backup-${date}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setUndoSnapshot(null);
    setBackupStatus('saved');
    announce(t('copySaved'));
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    let rawText = '';
    try {
      rawText = await file.text();
    } catch {
      setUndoSnapshot(null);
      setBackupStatus('bad');
      return;
    }
    const current = getState();
    const res = importBackupJson(rawText, {
      diaries: current.diaries,
      activeId: current.activeId,
      profile: current.profile,
    });
    if (!res.ok) {
      setUndoSnapshot(null);
      setBackupStatus('bad');
      return;
    }
    setUndoSnapshot({
      diaries: current.diaries,
      activeId: current.activeId,
      profile: current.profile,
    });
    update(() => ({
      diaries: res.diaries,
      activeId: res.activeId,
      profile: res.profile,
      lastChat: null,
    }));
    setBackupStatus('restored');
    announce(t('copyRestored'));
  };

  return (
    <section className="screen" id="place">
      <div className="top">
        <BackButton to={clash ? '/place/new' : '/'}>{t('back')}</BackButton>
      </div>
      <div className="scroll">
        <h1 className="pt" style={{ marginBottom: 10 }}>
          {t('settings')}
        </h1>
        {clash && <p className="msg soft">{t('readsThat')}</p>}
        {cities.length > 0 && (
          <Choices label={t('whereAreYou')}>
            {cities.map((d) => (
              <Choice
                key={d.id}
                on={d.id === diary?.id}
                note={languageName(d.languageCode, user)}
                onPick={() => {
                  update(() => ({ activeId: d.id, lastChat: null }));
                  backTo('/');
                }}
              >
                {cityName(d, user)}
              </Choice>
            ))}
          </Choices>
        )}
        <button type="button" className="link" onClick={() => go('/place/new')}>
          {t('anotherCity')}
        </button>

        <h2 className="h">{t('youRead')}</h2>
        <ReaderChoices onPicked={() => undefined} />

        <h2 className="h">{t('voice')}</h2>
        <button
          type="button"
          className="tgl"
          role="switch"
          aria-checked={loud}
          aria-label={t('loud')}
          onClick={() => update((s) => ({ profile: { ...s.profile, loud: !loud } }))}
        >
          <span>
            <b>{t('loud')}</b>
            <span className="soft">{t('loudNote')}</span>
          </span>
          <b>{t(loud ? 'on' : 'off')}</b>
        </button>

        <h2 className="h">{t('kept')}</h2>
        <p className="para">{t('keptText')}</p>
        <p className="para">{t('sentText')}</p>

        <h2 className="h">{t('backupHeading')}</h2>
        <p className="soft" style={{ marginTop: 8 }}>
          {t('backupMergeNote')}
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
          <button
            type="button"
            className="btn"
            style={{ flex: 'none' }}
            disabled={state.diaries.length === 0}
            onClick={saveCopy}
          >
            {t('saveCopy')}
          </button>
          <button
            type="button"
            className="btn"
            style={{ flex: 'none' }}
            onClick={() => {
              if (fileRef.current) fileRef.current.value = '';
              fileRef.current?.click();
            }}
          >
            {t('bringBackCopy')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => void handleImportFile(e)}
          />
        </div>
        {backupStatus === 'saved' && (
          <p className="soft" role="status" style={{ marginTop: 8 }}>
            {t('copySaved')}
          </p>
        )}
        {backupStatus === 'bad' && (
          <p role="alert" style={{ marginTop: 8, color: 'var(--ink)' }}>
            {t('copyBad')}
          </p>
        )}
        {backupStatus === 'restored' && (
          <div
            role="status"
            style={{
              marginTop: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <span>{t('copyRestored')}</span>
            {undoSnapshot && (
              <button
                type="button"
                className="link"
                style={{ flex: 'none', fontWeight: 600 }}
                onClick={() => {
                  const snap = undoSnapshot;
                  setUndoSnapshot(null);
                  setBackupStatus(null);
                  update(() => ({
                    diaries: snap.diaries,
                    activeId: snap.activeId,
                    profile: snap.profile,
                    lastChat: null,
                  }));
                }}
              >
                {t('undo')}
              </button>
            )}
          </div>
        )}

        <div style={{ borderTop: '1px solid var(--line)', marginTop: 22, paddingTop: 14 }}>
          {sure.value ? (
            <div role="group" aria-label={t('deleteAll')}>
              <p className="para" role="alert">
                <b className="danger">{t('deleteAsk')}</b>
              </p>
              <div className="acts">
                <button type="button" className="btn" autoFocus onClick={sure.close}>
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    deleteEverything();
                    reset('/start');
                  }}
                >
                  {t('deleteYes')}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="link" onClick={() => sure.open(true)}>
              {t('deleteAll')}
            </button>
          )}
        </div>

        <h2 className="h">{t('moreHeading')}</h2>
        <button type="button" className="link" onClick={() => go('/about')}>
          {t('about')}
        </button>
      </div>
    </section>
  );
}

/** Picks a city. `then` says what the first screens wanted to do next. */
export function NewCity({ then, own }: { then: string; own: boolean }) {
  const { state, t, user, diary } = useApp();
  const [name, setName] = useState('');
  const [language, setLanguage] = useState<LanguageCode | null>(null);
  const languages = (Object.keys(LANGUAGES) as LanguageCode[]).filter((l) => l !== user);
  const clash = diary?.languageCode === user;

  const choose = (city: CityInfo | { name: string; languageCode: LanguageCode }) => {
    const label = 'id' in city ? city.name.en : city.name.trim();
    const had = getState().diaries.find(
      (d) => d.city.trim().toLowerCase() === (label ?? '').trim().toLowerCase() && d.languageCode === city.languageCode
    );
    const chosen = had ?? createCity(city);
    const begun = state.profile.begun || then === 'home';
    update((s) => ({
      diaries: had ? s.diaries : [...s.diaries, chosen],
      activeId: chosen.id,
      lastChat: null,
      profile: { ...s.profile, begun },
    }));
    if (then === 'start' && !state.profile.begun) backTo('/start');
    else if (!state.profile.begun) reset('/');
    else backTo('/');
  };

  const back = () => {
    if (own) backTo(then ? `/place/new/${then}` : '/place/new');
    else backTo(state.profile.begun ? '/place' : '/start');
  };

  return (
    <section className="screen" id="newcity">
      <div className="top">
        <button className="backb" onClick={back}>
          {t('back')}
        </button>
      </div>
      <div className="scroll" key={own ? 'own' : 'list'}>
        <h1 className="pt" style={{ marginBottom: 14 }}>
          {t(own ? 'whichCity' : 'whereAreYou')}
        </h1>
        {clash && <p className="msg soft">{t('readsThat')}</p>}
        {own ? (
          <>
            <input
              className="field"
              aria-label={t('cityName')}
              placeholder={t('cityName')}
              value={name}
              maxLength={40}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && name.trim() && language) {
                  choose({ name, languageCode: language });
                }
              }}
            />
            <h2 className="h">{t('spokenThere')}</h2>
            <Choices label={t('spokenThere')}>
              {languages.map((l) => (
                <Choice key={l} on={l === language} onPick={() => setLanguage(l)}>
                  {pickBi(LANGUAGES[l].name, user)}
                </Choice>
              ))}
            </Choices>
            {user !== 'en-IN' && !clash && <p className="msg soft">{t('readsThat')}</p>}
          </>
        ) : (
          <>
            {citiesFor(user).map((city) => (
              <button className="opt" key={city.id} onClick={() => choose(city)}>
                <b>{pickBi(city.name, user)}</b>
                <span className="soft">{languageName(city.languageCode, user)}</span>
              </button>
            ))}
            <button className="link" onClick={() => go(`/place/new/${then || 'add'}/own`)}>
              {t('cityNotListed')}
            </button>
            {user !== 'en-IN' && !clash && <p className="msg soft">{t('readsThat')}</p>}
          </>
        )}
      </div>
      {own && (
        <div className="bar">
          <button
            className="btn main"
            disabled={!name.trim() || !language}
            onClick={() => language && choose({ name, languageCode: language })}
          >
            {t('add')}
          </button>
        </div>
      )}
    </section>
  );
}

/** The language's name in the current reader's language, when it differs from its own name ("Tamil" under தமிழ்). */
function noteFor(code: UserLanguage, user: UserLanguage, own: string): string | undefined {
  if (code === 'en-IN') return undefined;
  const name = pickBi(LANGUAGES[code as LanguageCode].name, user);
  return name && name !== own ? name : undefined;
}

/** Every language Sartha can be read in, each named in its own script. */
function ReaderChoices({ onPicked }: { onPicked: (language: UserLanguage) => void }) {
  const { t, user } = useApp();
  return (
    <Choices label={t('youRead')}>
      {READER_LANGUAGES.map((reader) => (
        <Choice
          key={reader.code}
          lang={reader.tag}
          on={user === reader.code}
          note={noteFor(reader.code, user, reader.own)}
          onPick={() => {
            update((s) => ({ profile: { ...s.profile, language: reader.code } }));
            onPicked(reader.code);
          }}
        >
          {reader.own}
        </Choice>
      ))}
    </Choices>
  );
}

/** "You read": a list of the 11 reader languages, like the city list. Picking one goes back. */
export function ReaderPicker({ then }: { then: string }) {
  const { t } = useApp();
  const back = () => backTo(then === 'start' ? '/start' : '/place');
  return (
    <section className="screen" id="reader">
      <div className="top">
        <button className="backb" onClick={back}>
          {t('back')}
        </button>
      </div>
      <div className="scroll">
        <h1 className="pt" style={{ marginBottom: 14 }}>
          {t('youRead')}
        </h1>
        <ReaderChoices onPicked={back} />
      </div>
    </section>
  );
}
