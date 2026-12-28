'use client';

import { useEffect, useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import type { SignScanResponse } from '@/types';
import { api } from '@/lib/api';
import { drawBoard, sampleBoard, shrinkPhoto } from '@/lib/photo';
import { rememberSign, signFound, type SignFound } from '@/lib/last-sign';
import { backTo, go } from '@/lib/router';
import { soundFor } from '@/lib/script';
import { keepNote } from '@/lib/storage/sartha';
import { updateDiary } from '@/lib/store';
import { everyone, nameInSentence, personLabel } from '@/lib/view';
import { useCity } from './app-context';
import { BackButton, Choice, Choices, Layer, useLayer } from './ui';

/* Read a sign: a photo goes in, what it says comes out. The photo only lives while this screen is open. */

/** Letters in the longest line, without the marks that sit on them. */
const longest = (lines: string[]) => Math.max(...lines.map((line) => line.replace(/\p{M}/gu, '').length));

type Problem = { text: string; note?: string; retry?: boolean };

export function Sign({ result }: { result: boolean }) {
  const { diary, user, t, city, lang, soundLang, languageCode } = useCity();
  const [reading, setReading] = useState<false | 'reading' | 'waiting'>(false);
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  // The result has its own address, so the phone's Back returns to the camera, and Talk can return here.
  const found = result ? signFound(diary.id) : null;
  const [selectedPersonId, setSelectedPersonId] = useState<string | undefined>(() => everyone(diary)[0]?.id);
  const whoSheet = useLayer<true>();

  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  const photo = useRef<Blob | null>(null);
  const isSample = useRef(false);
  const url = useRef<string | null>(null);
  const doing = useRef<AbortController | null>(null);

  const show = (next: Blob | null) => {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = next && URL.createObjectURL(next);
    photo.current = next;
    setShown(url.current);
  };

  useEffect(
    () => () => {
      doing.current?.abort();
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = photo.current = null;
    },
    []
  );

  const wasFound = useRef(false);
  useEffect(() => {
    if (Boolean(found) !== wasFound.current) title.current?.focus({ preventScroll: true });
    wasFound.current = Boolean(found);
  }, [found]);

  // The filled button is off while reading, which drops the keyboard. Put it back.
  useEffect(() => {
    if (!reading && problem && document.activeElement === document.body) mainButton.current?.focus({ preventScroll: true });
  }, [reading, problem]);

  const start = () => {
    doing.current?.abort();
    doing.current = new AbortController();
    setProblem(null);
    setReading('reading');
    return doing.current.signal;
  };

  const fail = (what: Problem) => {
    if (!what.retry) show(null);
    setReading(false);
    setProblem(what);
  };

  const send = async (signal: AbortSignal) => {
    const read = await api.readSign(
      photo.current!,
      { city: diary.city, languageName: diary.languageName, languageCode },
      user,
      { signal, onWait: () => setReading('waiting') }
    );
    if (signal.aborted) return;
    if (!read.ok) {
      if (read.reason === 'offline') return fail({ text: t('off1'), note: t('off2'), retry: true });
      if (read.reason === 'limit') return fail({ text: t(read.scope === 'session' ? 'limChat' : 'lim1'), note: t('lim2') });
      if (read.reason === 'missing_key') return fail({ text: t('missingKey') });
      if (read.reason === 'busy') return fail({ text: t('failed'), retry: true });
      return fail({ text: t('signFailed') });
    }
    const got = tidy(read.data);
    if (!got.items.length && !got.headline) return fail({ text: t('signFailed') });
    show(null);
    setReading(false);
    rememberSign(diary.id, { ...got, sample: isSample.current });
    go('/sign/read');
  };

  const tidy = (data: SignScanResponse): SignFound => {
    const items = (data.items ?? [])
      .map((item) => ({
        nativeScript: item.nativeScript?.trim() ?? '',
        meaning: (item.meaning || item.english || '').trim(),
        sound: (item.sound || soundFor(item.nativeScript ?? '', languageCode, user)).trim(),
      }))
      .filter((item) => item.meaning);
    return { items, headline: items.length ? '' : (data.headline ?? '').trim() };
  };

  const onPicked = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same photo can be chosen again
    if (!file) return;
    isSample.current = false;
    const signal = start();
    const made = await shrinkPhoto(file);
    if (signal.aborted) return;
    if (!made.ok) return fail({ text: t(made.why === 'big' ? 'signBig' : 'signFailed') });
    show(made.photo);
    await send(signal);
  };

  const trySample = async () => {
    isSample.current = true;
    const font = board.current ? getComputedStyle(board.current).fontFamily : 'sans-serif';
    const signal = start();
    const made = await drawBoard(sampleBoard(languageCode), font);
    if (signal.aborted) return;
    if (!made) return fail({ text: t('signFailed') });
    show(made);
    await send(signal);
  };

  const people = everyone(diary);
  const person = people.find((p) => p.id === selectedPersonId) ?? people[0];

  if (found) {
    const { items, headline, sample } = found;
    const canPickOther = !sample && people.length > 1;
    const keep = () => {
      const content = items.map((item) => item.meaning).join(' · ');
      updateDiary(diary.id, (d) => keepNote(d, { personId: person.id, content, from: 'sign' }));
      go(`/person/${person.id}`);
    };
    return (
      <section className="screen" id="sign">
        <div className="top">
          <button type="button" className="backb" onClick={() => backTo('/sign')}>
            {t('readSign')}
          </button>
        </div>
        <div className="scroll">
          <h1 className="pt" ref={title} tabIndex={-1} style={{ marginBottom: canPickOther || sample ? 4 : 14 }}>
            {t('itSays')}
          </h1>
          {canPickOther && (
            <button type="button" className="link" style={{ marginBottom: 8 }} onClick={() => whoSheet.open(true)}>
              {t('elsewhere')}
            </button>
          )}
          {sample && <p className="msg soft">{t('sampleSignNote')}</p>}
          {headline && (
            <p style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.2, marginTop: sample ? 14 : 0 }}>{headline}</p>
          )}
          {items.length > 0 && (
            <div style={sample ? undefined : { borderTop: '1px solid var(--line)' }}>
              {items.map((item, i) => (
                <div className="ln plain" key={i}>
                  <span>
                    <span className="mn" style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.2 }}>
                      {item.meaning}
                    </span>
                    {item.sound && item.sound !== item.nativeScript && (
                      <span className="mn soft" lang={soundLang} style={{ fontSize: 20 }}>
                        {item.sound}
                      </span>
                    )}
                    {item.nativeScript && (
                      <span className="scr" lang={lang}>
                        {item.nativeScript}
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="bar">
          {person && (
            <button
              type="button"
              className="btn"
              onClick={() => go(items.some((i) => i.nativeScript) ? `/talk/${person.id}/sign` : `/talk/${person.id}`)}
            >
              {t('askAbout')}
            </button>
          )}
          {person && items.length > 0 && !sample ? (
            <button type="button" className="btn main" onClick={keep}>
              {t('keepWith', nameInSentence(person, user))}
            </button>
          ) : (
            <button type="button" className="btn main" onClick={() => backTo('/')}>
              {t('done')}
            </button>
          )}
        </div>
        {whoSheet.value && (
          <Layer kind="sheet" label={t('pickPersonForSign')} onClose={whoSheet.close}>
            <div className="top">
              <b style={{ fontWeight: 600 }}>{t('pickPersonForSign')}</b>
              <button type="button" className="link" onClick={whoSheet.close}>
                {t('close')}
              </button>
            </div>
            <div className="scroll">
              <Choices label={t('pickPersonForSign')}>
                {people.map((p) => (
                  <Choice
                    key={p.id}
                    on={p.id === person?.id}
                    onPick={() => {
                      setSelectedPersonId(p.id);
                      whoSheet.close();
                    }}
                  >
                    {personLabel(p, user)}
                  </Choice>
                ))}
              </Choices>
            </div>
          </Layer>
        )}
      </section>
    );
  }

  const takePhoto = () => camera.current?.click();
  const choosePhoto = () => library.current?.click();
  const retry = () => void send(start());
  const again = Boolean(problem?.retry && shown);

  return (
    <section className="screen" id="sign">
      <div className="top">
        <BackButton to="/">{city}</BackButton>
      </div>
      <h1 className="sr" ref={title} tabIndex={-1}>
        {t('readSign')}
      </h1>
      <p style={{ padding: '2px 22px 16px', fontSize: 23, fontWeight: 600, lineHeight: 1.25 }}>{t('point')}</p>
      <div className="view" style={{ position: 'relative', overflow: 'hidden', justifyItems: 'center' }}>
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- a photo held in memory, never fetched
          <img
            src={shown}
            alt=""
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
          />
        ) : (
          <>
            <span className="soft" style={{ fontSize: 16 }}>
              {t('exampleSign')}
            </span>
            <div className="board" ref={board} lang={lang} aria-hidden="true" style={{ textAlign: 'center', '--letters': longest(sampleBoard(languageCode)) } as CSSProperties}>
              {sampleBoard(languageCode).map((line) => (
                <div key={line}>{line}</div>
              ))}
            </div>
            <button type="button" className="link" disabled={Boolean(reading)} onClick={() => void trySample()}>
              {t('trySign')}
            </button>
          </>
        )}
      </div>
      <div role="status" style={{ padding: '12px 22px 0' }}>
        {reading && <p className={reading === 'reading' ? 'sr' : ''}>{t(reading === 'reading' ? 'reading' : 'stillReading')}</p>}
        {problem && (
          <>
            <p style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.3 }}>{problem.text}</p>
            {problem.note && <p>{problem.note}</p>}
          </>
        )}
      </div>
      <div style={{ padding: '0 22px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0 12px' }}>
        <p className="soft">{t('photoLoose')}</p>
        {again && (
          <button type="button" className="link" disabled={Boolean(reading)} onClick={takePhoto}>
            {t('shoot')}
          </button>
        )}
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onPicked(e)} />
      <input ref={library} type="file" accept="image/*" hidden onChange={(e) => void onPicked(e)} />
      <div className="bar">
        <button type="button" className="btn" disabled={Boolean(reading)} onClick={choosePhoto}>
          {t('choosePhoto')}
        </button>
        <button type="button" className="btn main" ref={mainButton} disabled={Boolean(reading)} onClick={again ? retry : takePhoto}>
          {t(reading ? 'reading' : again ? 'retry' : 'shoot')}
        </button>
      </div>
    </section>
  );
}
