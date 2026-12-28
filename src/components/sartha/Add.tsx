'use client';

import { useEffect, useRef, useState } from 'react';
import type { Diary, PersonKind } from '@/types';
import { api } from '@/lib/api';
import { KINDS } from '@/lib/content/people';
import { backTo, currentPath, replace } from '@/lib/router';
import { addPerson, addStarterLines, biKey, moveChat } from '@/lib/storage/sartha';
import { getState, update, updateDiary } from '@/lib/store';
import { jobOf } from '@/lib/view';
import { useCity } from './app-context';
import { announce } from './ui';

const NEVER_OFFERED: PersonKind[] = ['anyone', 'other'];
const AMBIGUOUS_THEY_HI = new Set(['दुकानदार', 'वे']);
const PREP_TIMEOUT_MS = 12_000;

/** Someone new: a job, never a name. */
export function Add() {
  const { diary, user, t, city } = useCity();
  const [job, setJob] = useState('');
  const [place, setPlace] = useState('');
  const [situation, setSituation] = useState('');
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const skippedRef = useRef(false);
  const pendingPersonIdRef = useRef<string | null>(null);
  const prepAbortRef = useRef<AbortController | null>(null);
  const prepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (prepTimerRef.current !== null) {
        clearTimeout(prepTimerRef.current);
        prepTimerRef.current = null;
      }
      prepAbortRef.current?.abort();
      prepAbortRef.current = null;
    };
  }, []);

  const skipNow = () => {
    if (skippedRef.current) return;
    skippedRef.current = true;
    if (prepTimerRef.current !== null) {
      clearTimeout(prepTimerRef.current);
      prepTimerRef.current = null;
    }
    prepAbortRef.current?.abort();
    prepAbortRef.current = null;
    const id = pendingPersonIdRef.current;
    pendingPersonIdRef.current = null;
    setBusy(false);
    if (id) replace(`/person/${id}`);
  };

  const fromChat = currentPath() === '/add/just' && getState().lastChat?.diaryId === diary.id;
  const back = fromChat ? '/just' : '/';
  const hasPlace = Boolean(place.trim());
  const allPresetKinds = (Object.keys(KINDS) as PersonKind[]).filter((kind) => !NEVER_OFFERED.includes(kind));
  const offered = allPresetKinds.filter(
    (kind) => hasPlace || !diary.people?.some((p) => p.kind === kind && !p.forgottenAt)
  );

  const add = async (kind: PersonKind, label?: string) => {
    if (busy) return;
    const trimmedPlace = place.trim() || undefined;
    const trimmedSituation = !fromChat ? situation.trim() : '';
    const now = getState();
    const currentDiary = now.diaries.find((d) => d.id === diary.id);
    if (!currentDiary) return;
    const made = addPerson(currentDiary, { kind, label, place: trimmedPlace });
    const save = (next: Diary) => now.diaries.map((d) => (d.id === diary.id ? next : d));

    if (fromChat && now.lastChat) {
      const moved = moveChat(made.diary, now.lastChat, made.personId);
      update(() => ({ diaries: save(moved.diary), lastChat: moved.chat }));
      backTo('/just');
      return;
    }

    if (!mounted.current) return;
    update(() => ({ diaries: save(made.diary) }));

    if (kind === 'other' || trimmedSituation.length > 0) {
      skippedRef.current = false;
      pendingPersonIdRef.current = made.personId;
      const controller = new AbortController();
      prepAbortRef.current = controller;
      setBusy(true);
      announce(t('gettingLines'));
      const madePerson = made.diary.people?.find((p) => p.id === made.personId);
      const roleName = label?.trim() || (madePerson ? jobOf(madePerson) : kind);
      const timeoutPromise = new Promise<'timeout'>((resolve) => {
        prepTimerRef.current = setTimeout(() => {
          controller.abort();
          resolve('timeout');
        }, PREP_TIMEOUT_MS);
      });
      const got = await Promise.race([
        api.prepare(
          {
            city: diary.city,
            languageName: diary.languageName,
            languageCode: diary.languageCode,
            role: roleName,
            ...(trimmedSituation ? { situation: trimmedSituation } : {}),
            topic: trimmedSituation ? `${roleName} — ${trimmedSituation}` : `Talking to: ${roleName}`,
            category: 'polite',
            userLanguage: user,
          },
          { signal: controller.signal }
        ),
        timeoutPromise,
      ]);
      if (prepTimerRef.current !== null) {
        clearTimeout(prepTimerRef.current);
        prepTimerRef.current = null;
      }
      if (prepAbortRef.current === controller) prepAbortRef.current = null;
      if (skippedRef.current || !mounted.current) return;
      pendingPersonIdRef.current = null;
      if (got !== 'timeout' && got.ok && got.data.phrases.length > 0) {
        updateDiary(diary.id, (d) =>
          addStarterLines(d, made.personId, got.data.phrases, user, trimmedSituation || undefined).diary
        );
      } else {
        announce(t('noMoreLines'));
      }
      setBusy(false);
      replace(`/person/${made.personId}`);
      return;
    }

    replace(`/person/${made.personId}`);
  };

  const addTyped = () => {
    const typed = job.trim();
    if (!typed || busy) return;
    // A job we already know keeps its own lines; with a place typed it can add another of the same kind.
    const known = allPresetKinds.find((k) => {
      const names = [
        KINDS[k].name.en,
        KINDS[k].name.hi,
        // The job's name in the reader's own language (Tamil, Kannada…), as shown on the list.
        ...(user !== 'en-IN' && user !== 'hi-IN' ? [KINDS[k].name[biKey(user)]] : []),
        KINDS[k].they.en,
        ...(KINDS[k].they.hi && !AMBIGUOUS_THEY_HI.has(KINDS[k].they.hi) ? [KINDS[k].they.hi] : []),
      ];
      return names.some((n) => n?.toLowerCase() === typed.toLowerCase());
    });
    if (known) void add(known);
    else void add('other', typed);
  };

  return (
    <section className="screen" id="add">
      <div className="top">
        <button type="button" className="backb" disabled={busy} onClick={() => backTo(back)}>
          {fromChat ? t('back') : city}
        </button>
      </div>
      <div className="scroll">
        <h1 className="pt" style={{ marginBottom: 14 }}>
          {t('who')}
        </h1>
        <input
          className="field"
          aria-label={t('who')}
          placeholder={t('whoPlaceholder')}
          value={job}
          maxLength={40}
          disabled={busy}
          autoComplete="off"
          onChange={(e) => setJob(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addTyped()}
        />
        <p className="hint">{t('whoNote')}</p>

        <label htmlFor="add-place" className="soft" style={{ display: 'block', marginTop: 4, marginBottom: 6 }}>
          {t('placeLabel')}
        </label>
        <input
          id="add-place"
          className="field"
          placeholder={t('placePlaceholder')}
          value={place}
          maxLength={40}
          disabled={busy}
          autoComplete="off"
          onChange={(e) => setPlace(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addTyped()}
        />

        {!fromChat && (
          <>
            <label htmlFor="add-situation" className="soft" style={{ display: 'block', marginTop: 14, marginBottom: 6 }}>
              {t('situationLabel')}
            </label>
            <input
              id="add-situation"
              className="field"
              placeholder={t('situationPlaceholder')}
              value={situation}
              maxLength={120}
              disabled={busy}
              autoComplete="off"
              onChange={(e) => setSituation(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addTyped()}
            />
          </>
        )}

        {offered.length > 0 && (
          <>
            <h2 className="h">{t('commonPeople')}</h2>
            <div>
              {offered.map((kind) => (
                <button
                  type="button"
                  className="opt"
                  style={{ minHeight: 48 }}
                  disabled={busy}
                  key={kind}
                  onClick={() => void add(kind)}
                >
                  <b>{KINDS[kind].name[biKey(user)]}</b>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="bar" style={busy ? { flexDirection: 'column', gap: 10 } : undefined}>
        {busy ? (
          <>
            <p className="msg soft" role="status" style={{ borderBottom: 0, paddingBottom: 0, textAlign: 'center' }}>
              {t('gettingLines')}
            </p>
            <button type="button" className="btn" style={{ flex: 'none' }} onClick={skipNow}>
              {t('skipAndOpen')}
            </button>
          </>
        ) : (
          <button type="button" className="btn main" disabled={!job.trim()} onClick={addTyped}>
            {t('add')}
          </button>
        )}
      </div>
    </section>
  );
}
