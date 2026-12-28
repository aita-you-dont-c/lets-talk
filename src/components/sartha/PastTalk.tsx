'use client';

import { useEffect, useRef, useState } from 'react';
import type { BridgeTurn, Line } from '@/types';
import { speak } from '@/lib/api';
import { soundFor } from '@/lib/script';
import { keepTurnAsLine, lineKey, reassignEncounter, resolveTurnMeaning, swapTurnSpeaker } from '@/lib/storage/sartha';
import { updateDiary } from '@/lib/store';
import { everyone, languageName, personLabel, theyOf, whenText } from '@/lib/view';
import { useCity } from './app-context';
import { announce, BackButton, Choice, Choices, Layer, useLayer } from './ui';

/** Full chronological transcript of one real past talk, with speaker swap, keep line & reassign. */
export function PastTalk({ encounterId }: { encounterId: string }) {
  const { diary, user, languageCode, lang, soundLang, t } = useCity();
  const whoSheet = useLayer<true>();
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioErr, setAudioErr] = useState<{ id: string; text: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const encounter = diary.encounters.find((e) => e.id === encounterId);
  const person = encounter ? diary.people?.find((p) => p.id === encounter.personId) : undefined;

  if (!encounter || !person) {
    return (
      <section className="screen" id="past-talk">
        <div className="top">
          <BackButton to="/">{t('back')}</BackButton>
        </div>
      </section>
    );
  }

  const activeTurns = encounter.turns.filter((turn) => !turn.superseded);
  const selfCount = activeTurns.filter(
    (turn) =>
      turn.speaker === 'user' &&
      (turn.selfSpokenLocal ||
        (turn.originalText.trim() && lineKey(turn.originalText) === lineKey(turn.nativeScript)))
  ).length;
  const when = whenText(encounter.endedAt ?? encounter.startedAt, user);

  const playTurn = async (turn: BridgeTurn) => {
    if (!turn.nativeScript.trim()) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setPlayingId(turn.id);
    setAudioErr(null);
    const res = await speak(turn.nativeScript, languageCode, {
      mode: 'expressive',
      pace: 1.0,
      signal: ctrl.signal,
    });
    if (abortRef.current === ctrl) abortRef.current = null;
    setPlayingId(null);
    if (!res.ok && !ctrl.signal.aborted) {
      setAudioErr({
        id: turn.id,
        text: t(
          res.reason === 'offline'
            ? 'noSoundOffline'
            : res.reason === 'limit'
              ? 'noSoundLimit'
              : res.reason === 'missing_key'
                ? 'missingKey'
                : 'noSound'
        ),
      });
    }
  };

  const generic = !person.label && (person.kind === 'anyone' || person.kind === 'other');
  const wasThemLabel = generic ? t('wasThemGeneric') : t('wasThem', theyOf(person, user));

  return (
    <section className="screen" id="past-talk">
      <div className="top">
        <BackButton to={`/person/${person.id}`}>{personLabel(person, user)}</BackButton>
      </div>
      <div className="scroll">
        <h1 className="pt">{when}</h1>
        <p className="sub">
          {t('turnsSummary', activeTurns.length, selfCount, languageName(languageCode, user))}
        </p>
        <button
          type="button"
          className="link"
          style={{ color: 'var(--ink)' }}
          onClick={() => whoSheet.open(true)}
        >
          {t('elsewhere')}
        </button>

        <ul className="rows" style={{ marginTop: 8, borderTop: '1px solid var(--line)' }}>
          {activeTurns.map((turn) => {
            const isUser = turn.speaker === 'user';
            const who: Line['who'] = isUser ? 'you' : 'them';
            const speakerLabel = isUser ? t('you') : theyOf(person, user);
            const soundText =
              (turn.nativeScript.trim() ? soundFor(turn.nativeScript, languageCode, user) : '') || turn.romanized;
            const meaningText = resolveTurnMeaning(turn, user);
            const key = lineKey(turn.nativeScript);
            const canKeep = Boolean(key && !turn.unsure?.length);
            const alreadyKept =
              canKeep &&
              (diary.lines ?? []).some((l) => !l.deletedAt && l.who === who && lineKey(l.nativeScript) === key);

            return (
              <li key={turn.id} style={{ padding: '14px 0 8px' }}>
                <span className="soft" style={{ display: 'block', fontSize: 16 }}>
                  {speakerLabel}
                </span>
                {soundText && (
                  <span className={`snd ${isUser ? 'mine' : ''}`} lang={soundLang}>
                    {soundText}
                  </span>
                )}
                {meaningText && <span className="mn">{meaningText}</span>}
                {turn.nativeScript.trim() && (
                  <span className="scr" lang={lang}>
                    {turn.nativeScript}
                  </span>
                )}
                {audioErr?.id === turn.id && (
                  <p className="soft" role="status" style={{ marginTop: 4 }}>
                    {audioErr.text}
                  </p>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 16px', marginTop: 4 }}>
                  {turn.nativeScript.trim() && (
                    <button
                      type="button"
                      className="link"
                      style={{ minHeight: 48 }}
                      disabled={playingId !== null}
                      onClick={() => void playTurn(turn)}
                    >
                      {t('hear')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="link"
                    style={{ minHeight: 48 }}
                    onClick={() => {
                      updateDiary(diary.id, (d) => swapTurnSpeaker(d, encounter.id, turn.id));
                      announce(isUser ? wasThemLabel : t('wasYou'));
                    }}
                  >
                    {isUser ? wasThemLabel : t('wasYou')}
                  </button>
                  {canKeep &&
                    (alreadyKept ? (
                      <span
                        className="soft"
                        style={{ minHeight: 48, display: 'inline-flex', alignItems: 'center', fontSize: 16 }}
                      >
                        {t('lineKept')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="link"
                        style={{ minHeight: 48, fontWeight: 600 }}
                        onClick={() => {
                          updateDiary(diary.id, (d) => keepTurnAsLine(d, encounter.id, turn.id, user).diary);
                          announce(t('lineKept'));
                        }}
                      >
                        {t('keepLine')}
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {whoSheet.value && (
        <Layer kind="sheet" label={t('whoWasIt')} onClose={whoSheet.close}>
          <div className="top" style={{ borderBottom: '1px solid var(--line)' }}>
            <b style={{ fontWeight: 600 }}>{t('whoWasIt')}</b>
            <button type="button" className="link" onClick={whoSheet.close}>
              {t('close')}
            </button>
          </div>
          <div className="scroll">
            <Choices label={t('whoWasIt')}>
              {everyone(diary).map((p) => (
                <Choice
                  key={p.id}
                  on={p.id === person.id}
                  onPick={() => {
                    updateDiary(diary.id, (d) => reassignEncounter(d, encounter.id, p.id));
                    announce(t('movedToPerson', personLabel(p, user)));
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
