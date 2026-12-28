'use client';

import { useEffect, useLayoutEffect, useReducer, useRef, useState, type RefObject } from 'react';
import type { LanguageCode, Person, SkillKind } from '@/types';
import { api, isSampleMode, speak, type Result } from '@/lib/api';
import { stopActiveAudio } from '@/lib/audio';
import { hasCachedTtsForText, hydrateAudioCacheIndex } from '@/lib/audioCache';
import { ease, type CurlScript } from '@/lib/curl';
import { lineStateLabel, masteryStageLabel } from '@/lib/i18n/strings';
import { buildPracticeQueue, lineSkillStatus, type PracticeItem, type PracticeQueueMode } from '@/lib/learn';
import { micState } from '@/lib/mic';
import { recordLine, type LineRecording } from '@/lib/record';
import { backTo, type Path } from '@/lib/router';
import { soundFor } from '@/lib/script';
import { appendTry, isKnown, meaningOf, soundOf, wordKey } from '@/lib/storage/sartha';
import { updateDiary } from '@/lib/store';
import { nameOf, personLabel, theyInSentence, yourLanguage } from '@/lib/view';
import {
  createPracticeSession,
  currentPracticeItem,
  practiceReducer,
  type FeedbackNotice,
  type TryOutcome,
} from '@/flows/practiceFlow';
import { useCity } from './app-context';
import { BackButton, Curl, prefersStill, Sound } from './ui';

/*
 * Practise: recall-from-meaning first (`say`) and zero-LLM listening comprehension (`catch`).
 *
 * Brand v0.1 invariants:
 * - White paper, flat hairlines, max ONE filled `.btn.main` per screen.
 * - `#0A2BD6` cobalt blue is earned strictly when your spoken words come through.
 * - `Catch it` right answers and revealed local lines use `--ink`, never blue.
 * - Missed parts use position + dashed underline, never red.
 */

export function Practise({
  person,
  lineId,
  mode,
}: {
  person?: Person;
  lineId?: string;
  mode?: PracticeQueueMode;
}) {
  const [round, setRound] = useState(0);
  const [cacheReady, setCacheReady] = useState(() => isOnlineNow());

  useEffect(() => {
    let active = true;
    void hydrateAudioCacheIndex().finally(() => {
      if (active) setCacheReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const effectiveMode: PracticeQueueMode =
    mode ?? (lineId === 'go' ? 'before_you_go' : person ? 'person' : 'tonight');
  // Going again restarts the resolved mode (forgotten person keeps focusing on the one line).
  const first =
    effectiveMode === 'person' && lineId !== 'go' && (round === 0 || person?.forgottenAt)
      ? lineId
      : undefined;

  if (!cacheReady) {
    return <section className="screen" id="practise" />;
  }

  return (
    <Round
      key={`${round}-${effectiveMode}-${person?.id ?? 'city'}-${first ?? ''}`}
      person={person}
      mode={effectiveMode}
      lineId={first}
      again={round > 0}
      onAgain={() => setRound((r) => r + 1)}
    />
  );
}

const nativeWordsOf = (nativeScript: string) =>
  nativeScript.split(/\s+/).filter((word) => wordKey(word));

type Stage = 'idle' | 'fetching' | 'playing' | 'opening' | 'listening' | 'checking' | 'waiting';

const isOnlineNow = () => (typeof navigator === 'undefined' ? true : navigator.onLine);

/** Plays TTS via `speak()`, reading/populating the offline `sartha-tts-v1` cache (with cross-mode offline fallback). */
async function playCachedTts(
  text: string,
  languageCode: LanguageCode,
  {
    pace,
    signal,
    onStart,
  }: {
    pace: number;
    signal: AbortSignal;
    onStart: () => void;
  }
): Promise<Result<null>> {
  return speak(text, languageCode, {
    mode: 'expressive',
    pace,
    signal,
    onStart,
  });
}

function Round({
  person,
  mode,
  lineId,
  again,
  onAgain,
}: {
  person?: Person;
  mode: PracticeQueueMode;
  lineId?: string;
  again: boolean;
  onAgain: () => void;
}) {
  const { diary, user, t, lang, uiLang, soundLang, languageCode, city } = useCity();

  const buildQueue = () =>
    buildPracticeQueue(diary, {
      mode,
      personId: person?.id,
      lineId,
      online: isOnlineNow(),
      hasCachedAudio: (native) => hasCachedTtsForText(native, languageCode),
    });

  // Queue is settled on open so items never shift under the learner mid-round.
  const [session, dispatch] = useReducer(practiceReducer, undefined, () => createPracticeSession(buildQueue()));
  const [stage, setStage] = useState<Stage>('idle');
  const [asking, setAsking] = useState(false);

  const home: Path =
    mode === 'tonight' || !person ? '/' : person.forgottenAt ? '/lines' : `/person/${person.id}`;
  const homeName =
    mode === 'tonight' || !person
      ? city
      : person.forgottenAt
        ? yourLanguage(languageCode, user)
        : nameOf(person, user);

  const title = useRef<HTMLHeadingElement>(null);
  const word = useRef<HTMLDivElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const pressed = useRef<HTMLButtonElement | null>(null);
  const goToNext = useRef(false);
  const doing = useRef<AbortController | null>(null);
  const recording = useRef<LineRecording | null>(null);
  const listeningSince = useRef(0);
  const persistedOutcomeRef = useRef<TryOutcome | null>(null);
  const autoPlayedIdRef = useRef<string | null>(null);
  const slowReplayRef = useRef(false);

  const item = currentPracticeItem(session);
  const { card } = session;

  const begin = () => {
    doing.current?.abort();
    stopActiveAudio();
    recording.current = null;
    doing.current = new AbortController();
    return doing.current.signal;
  };

  useEffect(() => {
    void hydrateAudioCacheIndex();
    return () => {
      doing.current?.abort();
      stopActiveAudio();
    };
  }, []);

  // Persist emitted TryOutcome once (mocked tries are safely ignored by appendTry).
  useEffect(() => {
    const pending = card.pendingTry;
    if (!pending) return;
    if (persistedOutcomeRef.current === pending) return;
    persistedOutcomeRef.current = pending;
    const activeItem = session.queue.find((q) => q.line.id === pending.lineId) ?? item;
    updateDiary(diary.id, (d) =>
      appendTry(d, {
        lineId: pending.lineId,
        nativeScript: activeItem?.line.nativeScript,
        skill: pending.skill,
        how: pending.how,
        where: pending.where,
        hitWords: pending.hitWords,
        earnedBlue: pending.earnedBlue,
        mocked: pending.mocked,
      })
    );
    dispatch({ type: 'CLEAR_OUTCOME' });
  }, [card.pendingTry, diary.id, item, session.queue]);

  const nothing = session.queue.length === 0;
  const allSkipped =
    session.over &&
    session.queue.length > 0 &&
    session.skippedItemIds.length >= session.queue.length;

  useEffect(() => {
    if (again) title.current?.focus({ preventScroll: true });
  }, [again]);

  useEffect(() => {
    if (stage !== 'idle') return;
    if (goToNext.current) {
      goToNext.current = false;
      nextButton.current?.focus({ preventScroll: true });
    } else if (document.activeElement === document.body) {
      pressed.current?.focus({ preventScroll: true });
    }
  }, [stage]);

  const liveLine = item
    ? (diary.lines?.find((l) => l.id === item.line.id) ?? item.line)
    : undefined;
  const sound = liveLine ? soundOf(liveLine, languageCode, user) : '';
  const showTargetSound = card.reveal === 'sound' || card.reveal === 'full';
  useWordFit(word, showTargetSound ? sound : '');

  const hear = async (
    targetItem: PracticeItem,
    slow: boolean,
    userInitiated: boolean,
    skipIfOffline = false,
    restoreFeedback?: FeedbackNotice
  ) => {
    const signal = begin();
    setAsking(false);
    setStage('fetching');
    dispatch({ type: 'HEAR_IT', slow, userInitiated });
    dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'checking' } });

    const pace = slow ? 0.82 : 1.0;
    const played = await playCachedTts(targetItem.line.nativeScript, languageCode, {
      pace,
      signal,
      onStart: () => {
        setStage('playing');
        dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'listen' } });
      },
    });
    if (signal.aborted) return;

    setStage('idle');
    dispatch({ type: 'HEAR_FINISHED' });
    if (played.ok) {
      dispatch({ type: 'HEAR_STARTED', slow, userInitiated });
      dispatch({
        type: 'SET_FEEDBACK',
        feedback:
          restoreFeedback ?? {
            key: targetItem.kind === 'catch' ? 'catchPrompt' : 'recallPrompt',
          },
      });
      return;
    }

    if (
      skipIfOffline &&
      targetItem.kind === 'catch' &&
      played.reason === 'offline' &&
      !hasCachedTtsForText(targetItem.line.nativeScript, languageCode)
    ) {
      dispatch({ type: 'AUDIO_UNAVAILABLE_OFFLINE' });
      return;
    }

    // Autoplay blocked on initial Catch it card: calm prompt, zero peeked penalty.
    if (!userInitiated && targetItem.kind === 'catch' && !restoreFeedback && played.reason === 'failed') {
      dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'tapHearToListen' } });
      return;
    }

    const why = {
      offline: 'noSoundOffline',
      limit: 'noSoundLimit',
      busy: 'noSound',
      missing_key: 'missingKey',
      failed: 'noSound',
    } as const;
    dispatch({ type: 'SET_FEEDBACK', feedback: { key: why[played.reason] } });
  };

  // Auto-play audio once when entering an unanswered `catch` item.
  useEffect(() => {
    if (!item || item.kind !== 'catch' || session.over || card.catchAnswered) return;
    if (autoPlayedIdRef.current === item.id) return;
    autoPlayedIdRef.current = item.id;
    void hear(item, false, false, true);
    return () => {
      if (autoPlayedIdRef.current === item.id) autoPlayedIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, session.over]);

  // Trigger automatic slow replay (0.82x) after a wrong `catch` pick while keeping the feedback text.
  useEffect(() => {
    if (!card.requestSlowReplay || !item || item.kind !== 'catch') {
      slowReplayRef.current = false;
      return;
    }
    if (slowReplayRef.current) return;
    slowReplayRef.current = true;
    dispatch({ type: 'CLEAR_SLOW_REPLAY' });
    void hear(item, true, false, false, { key: 'catchWrong' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.requestSlowReplay, item?.id]);

  if (nothing || allSkipped) {
    return (
      <section className="screen" id="practise">
        <div className="top">
          <BackButton to={home}>{t('back')}</BackButton>
        </div>
        <h1 className="sr">{mode === 'tonight' ? t('tonightTitle') : t('practise')}</h1>
        <div className="scroll">
          <p className="msg soft">
            {!isOnlineNow() ? t('offlineCatchOnly') : t('noLinesToPractise')}
          </p>
        </div>
      </section>
    );
  }

  if (session.over || !item || !liveLine) {
    const completed = session.queue.filter((q) => !session.skippedItemIds.includes(q.id));
    return (
      <End
        home={home}
        homeName={homeName}
        mode={mode}
        items={completed}
        onAgain={onAgain}
      />
    );
  }

  const isCatch = item.kind === 'catch';
  const itemPerson = diary.people?.find((p) => p.id === item.personId) ?? person;
  const native = nativeWordsOf(liveLine.nativeScript);
  const parts = sound.split(/\s+/).filter(Boolean);

  const renderFeedback = (notice: FeedbackNotice): { text: string; note?: string } => {
    let text = '';
    switch (notice.key) {
      case 'headCheck':
        text = t('sayInHead');
        break;
      case 'recallPrompt':
        // A few words, not an instruction sentence: the meaning above already says what to say.
        text = t('recallShort');
        break;
      case 'micRefused':
        text = t('mic1');
        break;
      case 'offline':
        text = t('off1');
        break;
      case 'limitDay':
        text = t('lim1');
        break;
      case 'limitSession':
        text = t('limChat');
        break;
      case 'missed':
        text = t('missed', notice.args?.[0] ?? '', notice.args?.[1] ?? '');
        break;
      case 'missedPart':
        text = t('missedPart', notice.args?.[0] ?? '');
        break;
      default:
        text = t(notice.key);
        break;
    }
    const note = notice.noteKey ? t(notice.noteKey) : undefined;
    return { text, note };
  };

  const wentWrongFeedback = (result: Extract<Result<unknown>, { ok: false }>): FeedbackNotice => {
    if (result.reason === 'offline') return { key: 'offline', noteKey: 'off2' };
    if (result.reason === 'limit') {
      return {
        key: result.scope === 'session' ? 'limitSession' : 'limitDay',
        noteKey: 'lim2',
      };
    }
    if (result.reason === 'missing_key') return { key: 'missingKey' };
    return { key: 'failed' };
  };

  const say = async (allowed = false) => {
    if (stage === 'listening') {
      if (performance.now() - listeningSince.current > 400) recording.current?.finish();
      return;
    }
    const signal = begin();
    if (!allowed) {
      const mic = await micState();
      if (signal.aborted) return;
      if (mic === 'ask') {
        setStage('idle');
        setAsking(true);
        return;
      }
      if (mic === 'none') {
        setStage('idle');
        setAsking(false);
        dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'micNone' }, sayLabel: 'tryAgain' });
        return;
      }
    }

    const giveUp = (feedback: FeedbackNotice, sayLabel: 'say' | 'tryAgain' | 'sayAgain' = 'tryAgain') => {
      setStage('idle');
      dispatch({ type: 'SET_FEEDBACK', feedback, sayLabel, preserveMarks: true });
    };

    setAsking(false);
    setStage('opening');
    dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'checking' } });

    recording.current = recordLine({
      signal,
      onListening: () => {
        listeningSince.current = performance.now();
        setStage('listening');
        dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'yourTurn' } });
      },
    });
    const recorded = await recording.current.result;
    recording.current = null;
    if (signal.aborted) return;

    if (!recorded.ok) {
      if (recorded.why === 'quiet') {
        setStage('idle');
        dispatch({ type: 'APPLY_SILENCE' });
        return;
      }
      if (recorded.why === 'refused') return giveUp({ key: 'micRefused', noteKey: 'mic2' });
      if (recorded.why === 'none') return giveUp({ key: 'micNone' });
      return giveUp(card.feedback, card.sayLabel);
    }

    const onWait = () => {
      setStage('waiting');
      dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'slowDown' } });
    };

    setStage('checking');
    dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'checking' } });
    const heardBack = await api.hear(recorded.audio, languageCode, user, {
      expected: liveLine.nativeScript,
      signal,
      onWait,
    });
    if (signal.aborted) return;
    if (!heardBack.ok) return giveUp(wentWrongFeedback(heardBack));

    const spokenTranscript = heardBack.data.transcript?.trim() ?? '';
    if (!wordKey(spokenTranscript)) {
      setStage('idle');
      dispatch({ type: 'APPLY_SILENCE' });
      return;
    }

    setStage('checking');
    dispatch({ type: 'SET_FEEDBACK', feedback: { key: 'checking' } });
    const judged = await api.judge(
      {
        city: diary.city,
        languageName: diary.languageName,
        languageCode,
        targetNative: liveLine.nativeScript,
        targetRomanized: liveLine.sound.en || soundFor(liveLine.nativeScript, languageCode, 'en-IN'),
        targetEnglish: liveLine.meaning.en || meaningOf(liveLine, user),
        spokenTranscript,
        userLanguage: user,
        mode: 'line',
      },
      { signal, onWait }
    );
    if (signal.aborted) return;
    if (!judged.ok) return giveUp(wentWrongFeedback(judged));

    setStage('idle');
    const willPass =
      judged.data.verdict === 'mastered' ||
      judged.data.cameThrough ||
      (judged.data.masteryProbability >= 0.7 &&
        judged.data.verdict !== 'uncertain' &&
        judged.data.verdict !== 'keep_practicing');
    if (willPass) goToNext.current = true;

    dispatch({
      type: 'APPLY_EVAL',
      spokenTranscript,
      parts: judged.data.parts ?? [],
      masteryProbability: judged.data.masteryProbability,
      cameThrough: judged.data.cameThrough,
      verdict: judged.data.verdict,
      mocked: judged.data.mocked,
      soundParts: parts,
      nativeWords: native,
      userLanguage: user,
      languageCode,
      sound,
    });
  };

  const next = () => {
    begin();
    setAsking(false);
    setStage('idle');
    autoPlayedIdRef.current = null;
    slowReplayRef.current = false;
    dispatch({ type: 'NEXT' });
  };

  const peek = () => {
    if (card.reveal === 'hidden') {
      dispatch({ type: 'PEEK_SOUND' });
    } else if (card.reveal === 'sound') {
      dispatch({ type: 'PEEK_FULL' });
    }
  };

  const ctxLabel = itemPerson
    ? isCatch
      ? t('says', theyInSentence(itemPerson, user))
      : t('toPerson', theyInSentence(itemPerson, user, true))
    : mode === 'tonight'
      ? t('tonightTitle')
      : '';
  const ctxPlace = itemPerson?.place ? ` · ${itemPerson.place}` : '';

  const listening = stage === 'listening';
  const busy = stage !== 'idle';
  const canLeave = stage === 'idle' || stage === 'fetching' || stage === 'opening' || stage === 'waiting';
  const slow = card.heardOnce && !asking;
  const told = asking
    ? { text: t('micAskMe'), note: t('micAsk2') }
    : renderFeedback(card.feedback);

  // Max ONE filled `.btn.main` per screen at all times.
  const mainControl: 'say' | 'hear' | 'next' | 'self' = card.awaitingSelfCheck
    ? 'self'
    : asking
      ? 'say'
      : isCatch
        ? card.catchAnswered
          ? 'next'
          : 'hear'
        : card.through
          ? 'next'
          : 'say';
  const filled = (id: typeof mainControl) => `btn ${mainControl === id ? 'main' : ''}`;

  const nextLabel =
    !card.through && !card.catchAnswered && card.misses > 1
      ? t('leave')
      : session.index < session.queue.length - 1
        ? t('next')
        : t('finish');

  const choices = isCatch ? (item.choices ?? []) : [];

  return (
    <section className="screen" id="practise">
      <div className="top">
        <BackButton to={home}>{homeName}</BackButton>
        <span className="skip">
          <span className="soft">
            {session.queue.length > 1 && t('countOf', session.index + 1, session.queue.length)}
          </span>
          {/* Say it: skipping is quiet, top right. Once it came through, Next is the one filled button. */}
          {!isCatch && !card.awaitingSelfCheck && !card.through && (
            <button
              type="button"
              className="link"
              ref={nextButton}
              disabled={!canLeave}
              onClick={(e) => {
                pressed.current = e.currentTarget;
                next();
              }}
            >
              {nextLabel}
            </button>
          )}
        </span>
      </div>
      <h1 className="sr" ref={title} tabIndex={-1}>
        {mode === 'tonight'
          ? t('tonightTitle')
          : mode === 'before_you_go'
            ? t('beforeYouGo')
            : t('practise')}
      </h1>

      <p className="ctx">
        <span className="soft">
          {ctxLabel}
          {ctxPlace}
        </span>
      </p>

      <Duo
        local={lang}
        yours={uiLang}
        hearing={stage === 'playing'}
        saying={stage === 'listening'}
      />

      {isCatch ? (
        <>
          <div
            className="word"
            ref={word}
            lang={card.reveal === 'full' ? soundLang : undefined}
            aria-hidden={card.reveal !== 'full'}
            style={{
              height: 'auto',
              minHeight: 72,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '4px 20px',
              color: card.reveal === 'full' ? 'var(--ink)' : 'var(--them)',
            }}
          >
            {card.reveal === 'full' ? sound : '· · ·'}
          </div>
          {card.reveal === 'full' && (
            <p
              lang={lang}
              style={{
                textAlign: 'center',
                fontSize: 20,
                lineHeight: 1.35,
                color: 'var(--soft)',
                padding: '0 20px 6px',
              }}
            >
              {liveLine.nativeScript}
            </p>
          )}
          <div
            role="group"
            aria-label={t('catchPrompt')}
            style={{
              display: 'flex',
              flexDirection: 'column',
              padding: '4px 22px 0',
              borderTop: '1px solid var(--line)',
            }}
          >
            {choices.map((choice, idx) => {
              const isWrong = card.wrongIndices.includes(idx);
              const isRight = card.catchAnswered && idx === item.correctIndex;
              const dimmed = card.catchAnswered && !isRight && !isWrong;
              return (
                <button
                  key={`${item.id}-choice-${idx}`}
                  disabled={card.catchAnswered || isWrong}
                  onClick={(e) => {
                    pressed.current = e.currentTarget;
                    if (idx === item.correctIndex) goToNext.current = true;
                    dispatch({ type: 'PICK_CHOICE', index: idx, mocked: isSampleMode() });
                  }}
                  style={{
                    width: '100%',
                    minHeight: 48,
                    padding: '10px 14px',
                    textAlign: 'left',
                    fontSize: 19,
                    lineHeight: 1.25,
                    borderBottom: isRight ? '1.5px solid var(--ink)' : '1px solid var(--line)',
                    borderTop: isRight ? '1.5px solid var(--ink)' : undefined,
                    borderLeft: isRight ? '1.5px solid var(--ink)' : undefined,
                    borderRight: isRight ? '1.5px solid var(--ink)' : undefined,
                    borderRadius: isRight ? 14 : 0,
                    marginTop: isRight ? 4 : 0,
                    marginBottom: isRight ? 4 : 0,
                    fontWeight: isRight ? 600 : 400,
                    color: isWrong ? 'var(--you)' : dimmed ? 'var(--soft)' : 'var(--ink)',
                    textDecoration: isWrong ? 'underline dashed 2px' : 'none',
                    textUnderlineOffset: isWrong ? 6 : undefined,
                    textDecorationColor: isWrong ? 'var(--you)' : undefined,
                    cursor: card.catchAnswered || isWrong ? 'default' : 'pointer',
                  }}
                >
                  {meaningOf({ meaning: choice }, user)}
                </button>
              );
            })}
          </div>
          <div className="fb" role="status" aria-live="polite">
            {told.text}
            {told.note && (
              <span style={{ fontSize: 17, fontWeight: 400, lineHeight: 1.3, marginTop: 4 }}>
                {told.note}
              </span>
            )}
          </div>
          <div className="bar">
            <button
              className={filled('hear')}
              disabled={busy}
              onClick={(e) => {
                pressed.current = e.currentTarget;
                void hear(item, slow, true, false, card.catchAnswered ? { key: 'catchRight' } : undefined);
              }}
            >
              {t(slow ? 'slower' : card.heardOnce ? 'playAgain' : 'hear')}
            </button>
            <button
              className={filled('next')}
              ref={nextButton}
              disabled={!canLeave}
              onClick={(e) => {
                pressed.current = e.currentTarget;
                next();
              }}
            >
              {nextLabel}
            </button>
          </div>
        </>
      ) : (
        <>
          <div
            className="word"
            ref={word}
            lang={showTargetSound ? soundLang : undefined}
            aria-hidden={!showTargetSound}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              ...(!showTargetSound ? { color: 'var(--them)' } : {}),
            }}
          >
            {showTargetSound ? (
              parts.map((part, i) => {
                const mark = card.marks?.[i];
                const text = `${i ? ' ' : ''}${part}`;
                return (
                  <span key={`${item.id}-${i}`} className={`part ${mark?.hit ? 'hit' : ''}`}>
                    {text}
                    <i aria-hidden="true" className={mark?.hit ? 'on' : mark?.off ? 'off' : ''}>
                      {mark?.hit ? text : mark?.off}
                    </i>
                  </span>
                );
              })
            ) : (
              '· · ·'
            )}
          </div>

          <div className="mean">
            {meaningOf(liveLine, user)}
            <span lang={lang} style={{ minHeight: '1.4em' }}>
              {card.reveal === 'full' ? liveLine.nativeScript : ''}
            </span>
          </div>

          {/* The bare "Say it in their language" is only an instruction, so it stays quieter than the meaning. */}
          <div
            className={`fb${!asking && !card.awaitingSelfCheck && card.feedback.key === 'recallPrompt' ? ' quiet' : ''}`}
            role="status"
            aria-live="polite"
          >
            {card.awaitingSelfCheck === 'noise' ? (
              <>
                {card.lastTranscript && (
                  <span style={{ display: 'block', fontSize: 17, fontWeight: 400, color: 'var(--soft)', marginBottom: 4 }}>
                    {t('weHeardLine', card.lastTranscript)}
                  </span>
                )}
                {t('uncertainAsk')}
              </>
            ) : (
              told.text
            )}
            {!card.awaitingSelfCheck && told.note && (
              <span style={{ fontSize: 17, fontWeight: 400, lineHeight: 1.3, marginTop: 4 }}>
                {told.note}
              </span>
            )}
          </div>

          {card.awaitingSelfCheck ? (
            <>
              <div className="bar tight">
                <button
                  className="btn"
                  disabled={busy}
                  onClick={(e) => {
                    pressed.current = e.currentTarget;
                    void hear(item, slow, true, false, card.feedback);
                  }}
                >
                  {t(slow ? 'slower' : 'hear')}
                </button>
              </div>
              <div className="bar">
                <button
                  className="btn"
                  onClick={(e) => {
                    pressed.current = e.currentTarget;
                    begin();
                    setStage('idle');
                    dispatch({ type: 'RESOLVE_SELF_CHECK', gotIt: false });
                  }}
                >
                  {t('notYet')}
                </button>
                <button
                  className="btn main"
                  onClick={(e) => {
                    pressed.current = e.currentTarget;
                    begin();
                    setStage('idle');
                    goToNext.current = true;
                    dispatch({
                      type: 'RESOLVE_SELF_CHECK',
                      gotIt: true,
                      soundPartsCount: parts.length,
                      nativeWords: native,
                    });
                  }}
                >
                  {t(card.awaitingSelfCheck === 'noise' ? 'yesGotIt' : 'gotIt')}
                </button>
              </div>
            </>
          ) : (
            (() => {
              const showSayInHead =
                card.outcome === null && card.reveal !== 'full' && !asking && stage === 'idle';
              return (
                <>
                  {/* Peeks are quiet links: the same steps and the same `peeked` logging as before. */}
                  <div className="peeks">
                    {card.reveal !== 'full' && (
                      <button
                        type="button"
                        className="link"
                        disabled={busy}
                        onClick={(e) => {
                          pressed.current = e.currentTarget;
                          peek();
                        }}
                      >
                        {t(card.reveal === 'hidden' ? 'showSound' : 'showFullLine')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="link"
                      disabled={busy}
                      onClick={(e) => {
                        pressed.current = e.currentTarget;
                        void hear(item, slow, true, false, card.outcome !== null ? card.feedback : undefined);
                      }}
                    >
                      {t(slow ? 'slower' : 'hear')}
                    </button>
                    {card.through && (
                      <button
                        type="button"
                        className="link"
                        disabled={!listening && stage !== 'idle' && stage !== 'fetching'}
                        onClick={(e) => {
                          pressed.current = e.currentTarget;
                          void say(asking);
                        }}
                      >
                        {t(listening ? 'stop' : card.sayLabel)}
                      </button>
                    )}
                  </div>

                  <div className={`bar one ${showSayInHead ? 'tight' : ''}`}>
                    {card.through ? (
                      <button
                        type="button"
                        className={filled('next')}
                        ref={nextButton}
                        disabled={!canLeave}
                        onClick={(e) => {
                          pressed.current = e.currentTarget;
                          next();
                        }}
                      >
                        {nextLabel}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={filled('say')}
                        disabled={!listening && stage !== 'idle' && stage !== 'fetching'}
                        onClick={(e) => {
                          pressed.current = e.currentTarget;
                          void say(asking);
                        }}
                      >
                        {t(listening ? 'stop' : asking ? 'micAllow' : card.sayLabel)}
                      </button>
                    )}
                  </div>

                  {showSayInHead && (
                    <div className="head">
                      <button
                        type="button"
                        className="link"
                        onClick={() => dispatch({ type: 'HEAD_CHECK_START' })}
                      >
                        {t('sayInHead')}
                      </button>
                    </div>
                  )}
                </>
              );
            })()
          )}
        </>
      )}
    </section>
  );
}

function End({
  home,
  homeName,
  mode,
  items,
  onAgain,
}: {
  home: Path;
  homeName: string;
  mode: PracticeQueueMode;
  items: PracticeItem[];
  onAgain: () => void;
}) {
  const { diary, user, t, known } = useCity();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  const rows = items.map((item) => {
    const line = diary.lines?.find((x) => x.id === item.line.id) ?? item.line;
    const skill: SkillKind = item.kind;
    const status = lineSkillStatus(diary, line, skill);
    const statusLabel =
      status.aloneDays === 0 && status.lastTry?.how === 'missed'
        ? lineStateLabel('keep_trying', user)
        : masteryStageLabel(status.stage, user);
    return { item, line, statusLabel };
  });

  const anyReady = rows.some((r) => r.item.kind === 'say' && isKnown(r.line, known));

  return (
    <section className="screen" id="practise">
      <div className="top">
        <BackButton to={home}>{homeName}</BackButton>
      </div>
      <div className="scroll">
        <h1 className="pt" ref={title} tabIndex={-1}>
          {t(mode === 'tonight' ? 'tonightEndTitle' : 'endTitle')}
        </h1>
        <p className="sub">{t(anyReady ? 'endSub' : 'endSubNone')}</p>
        <ul style={{ marginTop: 18, borderTop: '1px solid var(--line)' }}>
          {rows.map(({ item, line, statusLabel }) => {
            const isThem = line.who === 'them';
            return (
              <li className="res" key={item.id}>
                <span>
                  <span
                    className={`snd ${isThem ? '' : 'mine'}`}
                    style={isThem ? { color: 'var(--ink)' } : undefined}
                  >
                    <Sound line={line} plain={isThem} />
                  </span>
                  <span className="mn">
                    {isThem && item.personId && diary.people?.find((p) => p.id === item.personId)
                      ? `${meaningOf(line, user)} · ${personLabel(diary.people.find((p) => p.id === item.personId)!, user)}`
                      : meaningOf(line, user)}
                  </span>
                </span>
                <span>{statusLabel}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="bar">
        <button className="btn" onClick={onAgain}>
          {t('redo')}
        </button>
        <button className="btn main" onClick={() => backTo(home)}>
          {t('done')}
        </button>
      </div>
    </section>
  );
}

/* ---- the two curls ---- */

const TURN_SECONDS = 0.6;
const step = (value: number, goal: number, by: number) =>
  value < goal ? Math.min(goal, value + by) : Math.max(goal, value - by);

function Duo({
  local,
  yours,
  hearing,
  saying,
}: {
  local: CurlScript;
  yours: CurlScript;
  hearing: boolean;
  saying: boolean;
}) {
  const [open, setOpen] = useState({ them: 0, you: 0 });
  const now = useRef(open);

  useEffect(() => {
    const goal = { them: hearing ? 1 : 0, you: saying ? 1 : 0 };
    const still = prefersStill();
    let last: number | null = null;
    let frame = requestAnimationFrame(function draw(time) {
      const by = still ? 1 : Math.min(0.1, (time - (last ?? time)) / 1000) / TURN_SECONDS;
      last = time;
      const { them, you } = now.current;
      if (them === goal.them && you === goal.you) return;
      now.current = { them: step(them, goal.them, by), you: step(you, goal.you, by) };
      setOpen(now.current);
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [hearing, saying]);

  const them = ease(open.them);
  return (
    <svg className="duo" viewBox="0 0 360 170" aria-hidden="true">
      <Curl
        script={local}
        x={105}
        y={85}
        size={1.05}
        turn={180 * (1 - them)}
        open={them}
        colour="them"
        width={16}
      />
      <Curl
        script={yours}
        x={255}
        y={85}
        size={1.05}
        open={ease(open.you)}
        colour="you"
        width={16}
      />
    </svg>
  );
}

/* ---- fitting the word ---- */

const SMALLEST_ON_ONE_LINE = 30;
const SMALLEST = 16;

function useWordFit(box: RefObject<HTMLDivElement | null>, content: string) {
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !content) {
      if (el) {
        el.classList.remove('wraps');
        el.style.fontSize = '';
        el.style.flexWrap = '';
        el.style.alignContent = '';
      }
      return;
    }
    const fit = () => {
      el.classList.remove('wraps');
      el.style.fontSize = '';
      el.style.flexWrap = '';
      el.style.alignContent = '';
      const size = parseFloat(getComputedStyle(el).fontSize);
      const children = [...el.children] as HTMLElement[];
      const width = children.length
        ? children.reduce((sum, part) => sum + part.offsetWidth, 0)
        : el.scrollWidth;
      const fitted = width ? Math.min(size, (size * (el.clientWidth - 40)) / width) : size;
      if (fitted >= SMALLEST_ON_ONE_LINE) {
        el.style.fontSize = `${fitted}px`;
        return;
      }
      el.classList.add('wraps');
      el.style.flexWrap = 'wrap';
      el.style.alignContent = 'center';
      for (let px = SMALLEST_ON_ONE_LINE; px >= SMALLEST; px -= 2) {
        el.style.fontSize = `${px}px`;
        const last = el.lastElementChild as HTMLElement | null;
        if (!last || last.offsetTop + last.offsetHeight - el.offsetTop <= el.clientHeight) return;
      }
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    document.fonts?.addEventListener('loadingdone', fit);
    return () => {
      watch.disconnect();
      document.fonts?.removeEventListener('loadingdone', fit);
    };
  }, [box, content]);
}
