'use client';

import { useEffect, useRef, useState } from 'react';
import type { Diary, Line, TryRecord, UserLanguage } from '@/types';
import { translate } from '@/lib/i18n/strings';
import { enforceAfterTalkCap, suggestAfterTalk } from '@/lib/learn';
import { backTo, go, replace } from '@/lib/router';
import { soundFor } from '@/lib/script';
import { keepTurnAsLine, lineKey, moveChat, type ChatRecord } from '@/lib/storage/sartha';
import { getState, update } from '@/lib/store';
import { everyone, personLabel, theyInSentence, theyOf } from '@/lib/view';
import { useCity } from './app-context';
import { announce, Choice, Choices, LineRow, useWhoColumn } from './ui';

export function JustNow({ chat, asking }: { chat: ChatRecord; asking: boolean }) {
  const { diary, user, languageCode, lang, soundLang, t } = useCity();
  const rows = useRef<HTMLDivElement>(null);
  useWhoColumn(rows, `${user}|${chat.encounterId}|${diary.lines?.length ?? 0}`);
  const [settled, setSettled] = useState(false);
  const [manuallyKeptIds, setManuallyKeptIds] = useState<string[]>([]);
  const enforcedRef = useRef<string | null>(null);
  const person = diary.people!.find((p) => p.id === chat.personId)!;

  // A double tap on Talk's Done must not press this screen's Done as well.
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 500);
    return () => clearTimeout(timer);
  }, []);

  // Enforce the unsettled >= 6 auto-keep cap once per finished chat without deleting the encounter transcript.
  useEffect(() => {
    if (asking || enforcedRef.current === chat.encounterId) return;
    const now = getState();
    const liveDiary = now.diaries.find((d) => d.id === diary.id);
    const liveChat = now.lastChat;
    if (!liveDiary || !liveChat || liveChat.encounterId !== chat.encounterId) return;
    const res = enforceAfterTalkCap(liveDiary, liveChat, Date.now());
    enforcedRef.current = chat.encounterId;
    if (res.diary !== liveDiary || res.chat !== liveChat) {
      update((s) => ({
        diaries: s.diaries.map((d) => (d.id === diary.id ? res.diary : d)),
        lastChat: res.chat,
      }));
    }
  }, [asking, chat.encounterId, diary.id]);

  if (asking) {
    const move = (to: string) => {
      const now = getState();
      const moved = moveChat(now.diaries.find((d) => d.id === diary.id)!, now.lastChat!, to);
      update((s) => ({ diaries: s.diaries.map((d) => (d.id === diary.id ? moved.diary : d)), lastChat: moved.chat }));
      backTo('/just');
    };
    return (
      <section className="screen" id="who">
        <div className="top">
          <button type="button" className="backb" onClick={() => backTo('/just')}>
            {t('back')}
          </button>
        </div>
        <div className="scroll">
          <h1 className="pt" style={{ marginBottom: 14 }}>
            {t('whoWasIt')}
          </h1>
          <Choices label={t('whoWasIt')}>
            {everyone(diary).map((p) => (
              <Choice key={p.id} on={p.id === person.id} onPick={() => move(p.id)}>
                {personLabel(p, user)}
              </Choice>
            ))}
          </Choices>
          <button type="button" className="link" onClick={() => go('/add/just')}>
            {t('someoneElse')}
          </button>
        </div>
      </section>
    );
  }

  const keepTalking = () => {
    update((s) => ({ lastChat: s.lastChat && { ...s.lastChat, open: true } }));
    replace(`/talk/${person.id}`);
  };

  const suggestion = suggestAfterTalk(diary, chat.encounterId, Date.now(), chat, new Set(manuallyKeptIds));
  const lines = suggestion.keptLines;
  const unkeptTurns = suggestion.unkeptTurns;

  const how = (line: Line) =>
    line.source === 'self'
      ? t('saidSelf')
      : line.who === 'you'
        ? t('phoneSaid')
        : t('theySaidThis', theyInSentence(person, user));

  return (
    <section className="screen" id="just">
      <div className="top">
        <span className="soft">{t('justNow')}</span>
        <button type="button" className="link" onClick={keepTalking}>
          {t('keepTalking')}
        </button>
      </div>
      <div className="scroll" ref={rows}>
        <h1 className="pt">{personLabel(person, user)}</h1>
        {(lines.length > 0 || unkeptTurns.length > 0) && (
          <p className="sub">
            {chat.guessed && `${t('guessed')} `}
            <button type="button" className="link" style={{ color: 'var(--ink)' }} onClick={() => go('/just/who')}>
              {t('elsewhere')}
            </button>
          </p>
        )}
        {lines.length > 0 ? (
          <>
            {suggestion.capped && unkeptTurns.length > 0 ? (
              <p className="msg soft" style={{ marginTop: 14 }}>
                {t('cappedNote')}
              </p>
            ) : (
              <p style={{ marginTop: 14, fontSize: 20 }}>{t('allKept')}</p>
            )}
            <div
              style={
                suggestion.capped && unkeptTurns.length > 0
                  ? undefined
                  : { marginTop: 18, borderTop: '1px solid var(--line)' }
              }
            >
              {lines.map((line) => (
                <LineRow key={line.id} line={line} person={person} how={how(line)} plain />
              ))}
            </div>
          </>
        ) : (
          unkeptTurns.length === 0 && <p style={{ marginTop: 22, fontSize: 20 }}>{t('nothingNew')}</p>
        )}

        {unkeptTurns.length > 0 && (
          <>
            <h2 className="h">{t('otherTurnsFromTalk')}</h2>
            <ul className="rows">
              {unkeptTurns.map((turn) => {
                const isUser = turn.speaker === 'user';
                const isSelf =
                  isUser &&
                  Boolean(
                    turn.selfSpokenLocal ||
                      (turn.originalText.trim() && lineKey(turn.originalText) === lineKey(turn.nativeScript))
                  );
                const soundText =
                  (turn.nativeScript.trim() ? soundFor(turn.nativeScript, languageCode, user) : '') || turn.romanized;
                const rawMeaning =
                  (user === 'en-IN' ? turn.englishMeaning : undefined) ||
                  (isUser && !isSelf ? turn.originalText : turn.translatedText) ||
                  turn.englishMeaning ||
                  '';
                const meaningText = rawMeaning.trim() && rawMeaning.trim() !== turn.nativeScript.trim() ? rawMeaning.trim() : '';

                return (
                  <li key={turn.id}>
                    <div className="ln" style={{ borderBottom: 0, paddingBottom: 6 }}>
                      <span className="w">{isUser ? t('you') : theyOf(person, user)}</span>
                      <span style={{ minWidth: 0, overflowWrap: 'break-word' }}>
                        {soundText && (
                          <span className={`snd ${isUser ? 'mine' : ''}`} lang={soundLang}>
                            {soundText}
                          </span>
                        )}
                        {meaningText && <span className="mn">{meaningText}</span>}
                        <span className="scr" lang={lang}>
                          {turn.nativeScript}
                        </span>
                        <button
                          type="button"
                          className="link"
                          style={{ marginTop: 2, color: 'var(--ink)', fontWeight: 600, minHeight: 48 }}
                          onClick={() => {
                            let addedId: string | undefined;
                            update((s) => {
                              const currentDiary = s.diaries.find((d) => d.id === diary.id);
                              if (!currentDiary) return {};
                              const res = keepTurnAsLine(currentDiary, chat.encounterId, turn.id, user);
                              const lineId = res.lineId;
                              addedId = lineId;
                              const prevLine = lineId ? currentDiary.lines?.find((l) => l.id === lineId) : undefined;
                              const liveChat = s.lastChat?.encounterId === chat.encounterId ? s.lastChat : null;
                              const nextChat =
                                liveChat && lineId && !(lineId in liveChat.before)
                                  ? { ...liveChat, before: { ...liveChat.before, [lineId]: prevLine ?? null } }
                                  : liveChat;
                              return {
                                diaries: s.diaries.map((d) => (d.id === diary.id ? res.diary : d)),
                                ...(nextChat && nextChat !== liveChat ? { lastChat: nextChat } : {}),
                              };
                            });
                            if (addedId) {
                              setManuallyKeptIds((prev) => (prev.includes(addedId!) ? prev : [...prev, addedId!]));
                            }
                            announce(t('lineKept'));
                          }}
                        >
                          {t('keepLine')}
                        </button>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
      <div className="bar" style={settled ? undefined : { pointerEvents: 'none' }}>
        {lines.length > 0 && (
          <button type="button" className="btn" onClick={() => go(`/practise/${person.id}`)}>
            {t('practise')}
          </button>
        )}
        <button type="button" className="btn main" onClick={() => backTo('/')}>
          {t('done')}
        </button>
      </div>
    </section>
  );
}

/* ---- what just happened in practice (UX fix 2) ---- */

/**
 * When a line was kept from a practice chat. Read defensively: the field is added to `Line` by the
 * storage change reported with UX fix 2 (`keepSpokenLine` stamps it); until then it is simply absent.
 */

export interface PracticeRecapCounts {
  kept: number;
  alone: number;
  peeked: number;
  missed: number;
}

/** Practice since `since` (ISO): lines kept in a practice chat, and how each drilled line last went. Never real talk. */
export function practiceSince(diary: Diary, since: string): PracticeRecapCounts {
  const kept = (diary.lines ?? []).filter((l) => {
    const at = l.keptAt;
    return !l.deletedAt && Boolean(at) && at! > since;
  }).length;
  const last = new Map<string, TryRecord>();
  for (const tr of diary.tries ?? []) {
    if (tr.where !== 'practice' || !(tr.at > since)) continue;
    const key = `${tr.skill}|${tr.lineKey}`;
    const prev = last.get(key);
    if (!prev || prev.at <= tr.at) last.set(key, tr);
  }
  const hows = [...last.values()].map((tr) => tr.how);
  return {
    kept,
    alone: hows.filter((h) => h === 'alone').length,
    peeked: hows.filter((h) => h === 'peeked').length,
    missed: hows.filter((h) => h === 'missed').length,
  };
}

/** A short, quiet note of what a practice chat or drill just did. Says it is practice, never real talk (F24). */
export function PracticeRecap({ counts, user }: { counts: PracticeRecapCounts; user: UserLanguage }) {
  const parts = [
    counts.kept ? translate(user, 'recapKept', counts.kept) : '',
    counts.alone ? translate(user, 'recapAlone', counts.alone) : '',
    counts.peeked ? translate(user, 'recapPeeked', counts.peeked) : '',
    counts.missed ? translate(user, 'recapMissed', counts.missed) : '',
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <div className="recap" role="status">
      <b>{translate(user, 'recapTitle')}</b>
      <span>{parts.join(' · ')}</span>
      <span className="soft">{translate(user, 'recapNote')}</span>
    </div>
  );
}
