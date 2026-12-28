'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CityNote, Line, Person } from '@/types';
import { api } from '@/lib/api';
import { personSummary } from '@/lib/learn';
import { cameFrom, go } from '@/lib/router';
import { addStarterLines, lineKey, meaningOf, patchPerson, undoDeleteLine } from '@/lib/storage/sartha';
import { updateDiary } from '@/lib/store';
import {
  jobOf,
  languageName,
  linesOf,
  met,
  pastTalksOf,
  personLabel,
  pretendOf,
  theyInSentence,
  whenText,
  whereOf,
} from '@/lib/view';
import { useCity } from './app-context';
import { announce, BackButton, DeletedLineUndoBar, Layer, LineManageSheet, LineRow, Sound, useLayer, useWhoColumn } from './ui';

export function PersonPage({ person }: { person: Person }) {
  const { diary, user, t, city, languageCode } = useCity();
  const rows = useRef<HTMLDivElement>(null);
  useWhoColumn(rows, `${user}|${diary.lines?.length ?? 0}|${person.id}`);
  const [prepBusyKind, setPrepBusyKind] = useState<'custom' | 'everyday' | null>(null);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [typedSituation, setTypedSituation] = useState('');
  const [showAllTalks, setShowAllTalks] = useState(false);
  const [deletedLines, setDeletedLines] = useState<Line[]>([]);
  const prepSheet = useLayer<true>();
  const lineSheet = useLayer<Line>();

  // Coming from a sign you just kept: show where it went.
  const told = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (cameFrom()?.startsWith('/sign')) told.current?.scrollIntoView();
  }, []);

  useEffect(() => {
    setDeletedLines([]);
    setShowAllTalks(false);
    setPrepError(null);
  }, [person.id]);

  const clearDeleted = useCallback(() => setDeletedLines([]), []);
  const handleUndo = useCallback(
    (line: Line) => {
      updateDiary(diary.id, (d) => undoDeleteLine(d, line.id));
      setDeletedLines((prev) => prev.filter((item) => item.id !== line.id));
      announce(meaningOf(line, user));
    },
    [diary.id, user]
  );

  if (person.forgottenAt) {
    return (
      <section className="screen" id="person">
        <div className="top">
          <BackButton to="/">{city}</BackButton>
        </div>
        <div className="scroll" role="status">
          <h1 className="pt">{t('forgot')}</h1>
          <button
            type="button"
            className="link"
            onClick={() => updateDiary(diary.id, (d) => patchPerson(d, person.id, { forgottenAt: undefined }))}
          >
            {t('undo')}
          </button>
        </div>
      </section>
    );
  }

  const { heard, starter } = linesOf(diary, person.id);
  const hasLines = heard.length > 0 || starter.length > 0;
  const summary = personSummary(diary, person.id);
  const seen = met(diary, person);
  const showSummary =
    summary.youCanSay.length > 0 || (seen && summary.nextUp.length > 0) || summary.selfTurnRatio.totalUserTurns > 0;
  const talks = pastTalksOf(diary, person.id);
  const visibleTalks = showAllTalks ? talks : talks.slice(0, 3);
  const notes = diary.cityNotes.filter((n) => n.personId === person.id);
  const where = person.place ? '' : whereOf(person, user);
  const about = seen ? [where, person.lastTalkedAt && whenText(person.lastTalkedAt, user)] : [where, t('notMet')];

  const from = (note: CityNote) => {
    const when = whenText(note.createdAt, user);
    if (note.from === 'sign') return t('fromSign', when);
    return note.from === 'person' ? t('fromThem', theyInSentence(person, user), when) : t('savedEarlier');
  };

  const runPrep = async (situation: string, kind: 'custom' | 'everyday') => {
    if (prepBusyKind !== null) return;
    setPrepBusyKind(kind);
    setPrepError(null);
    const role = jobOf(person);
    const trimmed = situation.trim();
    const got = await api.prepare(
      {
        city: diary.city,
        languageName: diary.languageName,
        languageCode,
        role,
        ...(trimmed ? { situation: trimmed } : {}),
        topic: trimmed ? `${role} — ${trimmed}` : `More everyday lines for: ${role}`,
        category: 'polite',
        userLanguage: user,
      },
      { onWait: () => undefined }
    );
    if (!got.ok) {
      const msg =
        got.reason === 'offline'
          ? t('off1')
          : got.reason === 'limit'
            ? t(got.scope === 'session' ? 'limChat' : 'lim1')
            : got.reason === 'missing_key'
              ? t('missingKey')
              : t('noMoreLines');
      setPrepBusyKind(null);
      setPrepError(msg);
      return;
    }
    let added = 0;
    updateDiary(diary.id, (d) => {
      const next = addStarterLines(d, person.id, got.data.phrases, user, trimmed || undefined);
      added = next.added;
      return next.diary;
    });
    setPrepBusyKind(null);
    if (added > 0) {
      setTypedSituation('');
      setPrepError(null);
      prepSheet.close();
    } else {
      setPrepError(t('alreadyHaveLines'));
    }
  };

  return (
    <section className="screen" id="person">
      <div className="top">
        <BackButton to="/">{city}</BackButton>
      </div>
      <div className="scroll" ref={rows}>
        <h1 className="pt">{personLabel(person, user)}</h1>
        <p className="sub">{about.filter(Boolean).join(' · ')}</p>

        {(showSummary || hasLines) && (
          <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
            {summary.youCanSay.length > 0 && (
              <div>
                <span className="soft" style={{ display: 'block', fontSize: 16 }}>
                  {t('withThemCan')}
                </span>
                <p className="snd mine" style={{ marginTop: 2, fontSize: 19, lineHeight: 1.35 }}>
                  {summary.youCanSay.slice(0, 3).map((l, idx) => (
                    <span key={l.id}>
                      {idx > 0 ? ' · ' : ''}
                      <Sound line={l} />
                    </span>
                  ))}
                </p>
              </div>
            )}
            {seen && summary.nextUp.length > 0 && (
              <div style={{ marginTop: summary.youCanSay.length > 0 ? 10 : 0 }}>
                <span className="soft" style={{ display: 'block', fontSize: 16 }}>
                  {t('withThemNext')}
                </span>
                <p style={{ marginTop: 2, fontSize: 18, lineHeight: 1.35, color: 'var(--ink)' }}>
                  {summary.nextUp.map((l, idx) => (
                    <span key={l.id}>
                      {idx > 0 ? ' · ' : ''}
                      {meaningOf(l, user)}
                    </span>
                  ))}
                </p>
              </div>
            )}
            {summary.selfTurnRatio.totalUserTurns > 0 && (
              <p className="soft" style={{ marginTop: 8, fontSize: 16 }}>
                {t('selfRatio', summary.selfTurnRatio.selfTurns, summary.selfTurnRatio.totalUserTurns)}
              </p>
            )}
            {hasLines && (
              <button
                type="button"
                className="link"
                style={{ marginTop: 2, color: 'var(--ink)', fontWeight: 600 }}
                onClick={() => go(`/practise/${person.id}/go`)}
              >
                {t('beforeYouGo')}
              </button>
            )}
          </div>
        )}

        {heard.length > 0 && <h2 className="h">{t('goes')}</h2>}
        {heard.map((line) => (
          <LineRow key={line.id} line={line} person={person} onMore={(l) => lineSheet.open(l)} />
        ))}
        {starter.length > 0 && <h2 className="h">{t(heard.length ? 'notHeard' : 'tryThese')}</h2>}
        {starter.map((line) => (
          <LineRow
            key={line.id}
            line={line}
            person={person}
            how={line.situation || undefined}
            onMore={(l) => lineSheet.open(l)}
          />
        ))}
        <button
          type="button"
          className="link soft"
          onClick={() => {
            setPrepError(null);
            prepSheet.open(true);
          }}
        >
          {t('prepSituation')}
        </button>

        {talks.length > 0 && (
          <>
            <h2 className="h">{t('pastTalks')}</h2>
            <ul className="rows">
              {visibleTalks.map((enc) => {
                const activeTurns = enc.turns.filter((turn) => !turn.superseded);
                const selfCount = activeTurns.filter(
                  (turn) =>
                    turn.speaker === 'user' &&
                    (turn.selfSpokenLocal ||
                      (turn.originalText.trim() && lineKey(turn.originalText) === lineKey(turn.nativeScript)))
                ).length;
                return (
                  <li key={enc.id}>
                    <button
                      type="button"
                      className="opt"
                      style={{ minHeight: 56, borderBottom: 0 }}
                      onClick={() => go(`/chat/${enc.id}`)}
                    >
                      <b>{whenText(enc.endedAt ?? enc.startedAt, user)}</b>
                      <span className="soft">
                        {t('turnsSummary', activeTurns.length, selfCount, languageName(languageCode, user))}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {talks.length > 3 && !showAllTalks && (
              <button type="button" className="link" onClick={() => setShowAllTalks(true)}>
                {t('showOlderTalks', talks.length - 3)}
              </button>
            )}
          </>
        )}

        {notes.length > 0 && <h2 className="h" ref={told}>{t('told')}</h2>}
        {notes.map((note) => (
          <div className="note" key={note.id}>
            <p>{note.content}</p>
            <span>{from(note)}</span>
          </div>
        ))}
        <button
          type="button"
          className="ask"
          style={{ marginTop: 14, borderTop: '1px solid var(--line)' }}
          onClick={() => go(`/talk/${person.id}/pretend`)}
        >
          <span>{t('nobody')}</span>
          <b>{t('tryPretend', pretendOf(person, user))}</b>
        </button>
        <button
          type="button"
          className="link soft"
          onClick={() => updateDiary(diary.id, (d) => patchPerson(d, person.id, { forgottenAt: new Date().toISOString() }))}
        >
          {t('forget')}
        </button>
      </div>

      <DeletedLineUndoBar deletedLines={deletedLines} onUndo={handleUndo} onDismiss={clearDeleted} />

      <div className="bar" style={{ borderTop: deletedLines.length > 0 ? 'none' : '1.5px solid var(--ink)' }}>
        <button
          type="button"
          className="btn"
          disabled={!hasLines}
          onClick={() => go(`/practise/${person.id}`)}
        >
          {t('practise')}
        </button>
        <button type="button" className="btn main" onClick={() => go(`/talk/${person.id}`)}>
          {t('talk')}
        </button>
      </div>

      {prepSheet.value && (
        <Layer
          kind="sheet"
          label={t('prepSituation')}
          onClose={() => {
            if (prepBusyKind === null) {
              setPrepError(null);
              prepSheet.close();
            }
          }}
        >
          <div className="top" style={{ borderBottom: '1px solid var(--line)' }}>
            <b style={{ fontWeight: 600 }}>{t('prepSituation')}</b>
            <button
              type="button"
              className="link"
              disabled={prepBusyKind !== null}
              onClick={() => {
                setPrepError(null);
                prepSheet.close();
              }}
            >
              {t('close')}
            </button>
          </div>
          <div className="scroll">
            <label htmlFor="person-prep-situation" className="soft" style={{ display: 'block', marginTop: 10, marginBottom: 8 }}>
              {t('prepAsk')}
            </label>
            <input
              id="person-prep-situation"
              className="field"
              placeholder={t('prepSituationPlaceholder')}
              value={typedSituation}
              maxLength={120}
              disabled={prepBusyKind !== null}
              autoComplete="off"
              onChange={(e) => setTypedSituation(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && typedSituation.trim()) void runPrep(typedSituation, 'custom');
              }}
            />
            {prepError && (
              <p role="alert" style={{ marginTop: 8, color: 'var(--ink)' }}>
                {prepError}
              </p>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
              <button
                type="button"
                className="btn main"
                style={{ flex: 'none' }}
                disabled={prepBusyKind !== null || !typedSituation.trim()}
                onClick={() => void runPrep(typedSituation, 'custom')}
              >
                {t(prepBusyKind === 'custom' ? 'gettingLines' : 'prepGet')}
              </button>
              <button
                type="button"
                className="btn"
                style={{ flex: 'none' }}
                disabled={prepBusyKind !== null}
                onClick={() => void runPrep('', 'everyday')}
              >
                {t(prepBusyKind === 'everyday' ? 'gettingLines' : 'prepEveryday')}
              </button>
            </div>
          </div>
        </Layer>
      )}

      {lineSheet.value && (
        <LineManageSheet
          line={lineSheet.value}
          person={person}
          onClose={lineSheet.close}
          onDeleted={(line) => setDeletedLines((prev) => [...prev.filter((item) => item.id !== line.id), line])}
        />
      )}
    </section>
  );
}
