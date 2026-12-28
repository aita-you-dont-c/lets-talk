'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Line, Person, PersonLineHint, SpokenLine } from '@/types';
import { api, precacheLineAudio, speak, type Reason } from '@/lib/api';
import { stopActiveAudio } from '@/lib/audio';
import type { StringKey } from '@/lib/i18n/strings';
import { recordLine, type LineRecording } from '@/lib/record';
import { backTo, cameFrom, go, type Path } from '@/lib/router';
import { inLocalScript } from '@/lib/sarvam/direction';
import { soundFor } from '@/lib/script';
import {
  effectivePersonIds,
  keepSpokenLine,
  lineKey,
  meaningOf,
  soundOf,
} from '@/lib/storage/sartha';
import { updateDiary } from '@/lib/store';
import { jobOf, linesOf, nameOf, pretendOf } from '@/lib/view';
import { useCity } from './app-context';
import { Scene } from './Scene';
import { announce, Layer, useLayer } from './ui';
import { useFit } from './useFit';

const EXCHANGES = 8;
/** Long enough to see who is speaking when there is no sound to wait for. */
const SILENT_MS = 1100;

type Stage = 'yours' | 'saying' | 'thinking' | 'theirs' | 'over';

function errorKeyForReason(reason: Reason, scope?: 'day' | 'session'): StringKey {
  if (reason === 'missing_key') return 'missingKey';
  if (reason === 'offline') return 'off1';
  if (reason === 'limit') return scope === 'session' ? 'limChat' : 'lim1';
  return 'notCrossed';
}

/**
 * A pretend chat for solo practice or desk testing.
 * Supports 1-tap suggested lines AND open-ended free mic/text input (`Say or type your own line`).
 * Never logs `TryRecord`s or marks blue `knownWords`; users can explicitly tap `Keep line` to save useful phrases.
 */
export function Pretend({ person }: { person: Person; first?: boolean }) {
  const { diary, user, t, lang, uiLang, soundLang, languageCode, state } = useCity();
  const origin = useRef<Path>(cameFrom() === '/' ? '/' : `/person/${person.id}`);
  const screen = useRef<HTMLElement>(null);
  const on = useRef(true);
  const voice = useRef<AbortController | null>(null);
  const micAbort = useRef<AbortController | null>(null);
  const activeRec = useRef<LineRecording | null>(null);
  const history = useRef<Array<{ speaker: string; text: string }>>([]);

  const [script] = useState(() => {
    const { starter, heard } = linesOf(diary, person.id);
    return [...starter, ...heard].map((l) => ({
      who: l.who,
      nativeScript: l.nativeScript,
      sound: soundOf(l, languageCode, user),
      meaning: meaningOf(l, user),
    }));
  });

  const nextOfYours = useCallback(
    (after?: string): SpokenLine | undefined => {
      const from = after ? script.findIndex((l) => l.nativeScript === after) + 1 : 0;
      return script.slice(from).find((l) => l.who === 'you');
    },
    [script]
  );

  const initialChoices = () => [nextOfYours()].filter((l): l is SpokenLine => l !== undefined);
  const [stage, setStage] = useState<Stage>('yours');
  const [choices, setChoices] = useState<SpokenLine[]>(initialChoices);
  const [mine, setMine] = useState<SpokenLine | null>(null);
  const [theirs, setTheirs] = useState<SpokenLine | null>(null);
  /** Their reply is a small listening check: the meaning shows only when asked for. Never a `TryRecord`. */
  const [meaningShownFor, setMeaningShownFor] = useState<SpokenLine | null>(null);
  const [noSound, setNoSound] = useState<Reason | null>(null);
  const [errorInfo, setErrorInfo] = useState<{
    reason: Reason;
    scope?: 'day' | 'session';
    retry?: () => void;
  } | null>(null);

  const ownLayer = useLayer<true>();
  const [customText, setCustomText] = useState('');
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'transcribing'>('idle');
  const [sheetNotice, setSheetNotice] = useState<string | null>(null);

  const round = useRef(0);
  useFit(screen, [stage, choices, mine, theirs, meaningShownFor, errorInfo, user]);

  useEffect(() => {
    on.current = true;
    return () => {
      on.current = false;
      voice.current?.abort();
      micAbort.current?.abort();
      stopActiveAudio();
    };
  }, []);

  const say = async (text: string) => {
    if (!text.trim()) return;
    const pause = () => new Promise((r) => setTimeout(r, SILENT_MS));
    if (!state.profile.loud) return pause();
    voice.current = new AbortController();
    const result = await speak(text, languageCode, { signal: voice.current.signal });
    if (!on.current) return;
    setNoSound(result.ok ? null : result.reason);
    if (!result.ok) await pause();
  };

  /** Lines kept in this chat, so "Kept" shows at once even before saved lines carry `keptAt`. */
  const [keptHere, setKeptHere] = useState<ReadonlySet<string>>(() => new Set());
  const isLineKept = (who: 'you' | 'them', nativeScript: string): boolean => {
    const k = lineKey(nativeScript);
    if (!k) return true;
    if (keptHere.has(`${who}:${k}`)) return true;
    return (diary.lines ?? []).some(
      (l) =>
        !l.deletedAt &&
        l.who === who &&
        lineKey(l.nativeScript) === k &&
        effectivePersonIds(l).includes(person.id) &&
        // A starter line that merely exists is not "Kept": only a line really saved, heard or tried is.
        Boolean(l.keptAt || l.heardAt || l.state !== 'not_tried')
    );
  };

  const handleKeepLine = (who: 'you' | 'them', line: SpokenLine) => {
    if (!line.nativeScript.trim()) return;
    updateDiary(diary.id, (d) =>
      keepSpokenLine(
        d,
        person.id,
        {
          who,
          nativeScript: line.nativeScript,
          meaning: line.meaning,
          sound: line.sound,
        },
        user
      ).diary
    );
    setKeptHere((s) => new Set(s).add(`${who}:${lineKey(line.nativeScript)}`));
    void precacheLineAudio(line.nativeScript, languageCode);
    announce(t('lineKept'));
  };

  /**
   * The person's own lines as they are now, for the pretend local's prompt, so its items and prices match
   * lines the learner added or kept. Lines the learner made their own come first; the server keeps 12.
   */
  const personLines = (): PersonLineHint[] => {
    const { starter, heard } = linesOf(diary, person.id);
    const own = (l: Line) => Boolean(l.keptAt || l.heardAt || l.source !== 'starter');
    return [...heard, ...starter.filter(own), ...starter.filter((l) => !own(l))].slice(0, 12).map((l) => ({
      who: l.who,
      native: l.nativeScript,
      ...(l.sound?.en ? { sound: l.sound.en } : {}),
      ...(l.meaning?.en ? { meaning: l.meaning.en } : {}),
    }));
  };

  /**
   * `userMessage` is what the learner said to the local: the local line for a tapped suggestion, or the
   * free line as typed or spoken. `userMeaning` is that line's meaning, sent only as context.
   */
  const requestCounterpart = async (userMessage: string, fallbackNative?: string, userMeaning?: string) => {
    const got = await api.pretend(
      {
        city: diary.city,
        languageName: diary.languageName,
        languageCode,
        scenario: nameOf(person, 'en-IN'),
        localRole: jobOf(person),
        userMessage,
        userMessageEnglish: userMessage,
        ...(userMeaning ? { userMeaning } : {}),
        recentTurns: history.current.slice(-6),
        userLanguage: user,
        personLines: personLines(),
      },
      { onWait: () => undefined }
    );

    if (got.ok) {
      const replyLine: SpokenLine = got.data.reply ?? {
        nativeScript: got.data.localNativeScript,
        sound: got.data.sound,
        meaning: got.data.meaning,
      };
      if (replyLine.nativeScript && replyLine.meaning) {
        return {
          ok: true as const,
          line: replyLine,
          next: got.data.suggestedReplies.slice(0, 2),
        };
      }
      return { ok: false as const, reason: 'failed' as Reason };
    }

    // Only allow local starter continuation when genuinely offline on a starter chip (never on missing_key or live failure).
    if (got.reason === 'offline' && fallbackNative) {
      const at = script.findIndex((l) => l.nativeScript === fallbackNative);
      const reply = at >= 0 && script[at + 1]?.who === 'them' ? script[at + 1] : null;
      if (reply) {
        return {
          ok: true as const,
          line: reply,
          next: [nextOfYours(reply.nativeScript)].filter((l): l is SpokenLine => l !== undefined),
        };
      }
    }

    return { ok: false as const, reason: got.reason, scope: got.scope };
  };

  const tap = async (line: SpokenLine) => {
    const prevChoices = choices.length ? choices : initialChoices();
    setErrorInfo(null);
    round.current += 1;
    setMine(line);
    setChoices([]);
    setStage('saying');
    // The local hears the local line, not its meaning in the reader's language.
    const replyPromise = requestCounterpart(line.nativeScript, line.nativeScript, line.meaning);
    await say(line.nativeScript);
    if (!on.current) return;
    setStage('thinking');
    const got = await replyPromise;
    if (!on.current) return;
    if (!got.ok) {
      round.current = Math.max(0, round.current - 1);
      setChoices(prevChoices);
      setStage('yours');
      setErrorInfo({
        reason: got.reason,
        scope: got.scope,
        retry: () => void tap(line),
      });
      return;
    }

    history.current.push(
      { speaker: 'user', text: line.nativeScript },
      { speaker: 'local', text: got.line.nativeScript }
    );
    setTheirs(got.line);
    setStage('theirs');
    announce(t('theySaid') + (got.line.sound || got.line.nativeScript));
    await say(got.line.nativeScript);
    if (!on.current) return;
    const done = round.current >= EXCHANGES;
    if (!done) setChoices(got.next);
    setStage(done ? 'over' : 'yours');
  };

  const sendFreeLine = async (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) return;
    const prevChoices = choices;
    setErrorInfo(null);
    round.current += 1;
    setChoices([]);

    const alreadyLocal = /\p{L}/u.test(trimmed) && inLocalScript(trimmed, languageCode);
    const provisionalMine: SpokenLine = alreadyLocal
      ? {
          nativeScript: trimmed,
          sound: soundFor(trimmed, languageCode, user),
          meaning: trimmed,
        }
      : {
          nativeScript: '',
          sound: trimmed,
          meaning: trimmed,
        };
    setMine(provisionalMine);
    setStage('thinking');

    const replyPromise = requestCounterpart(trimmed);
    const carryPromise = alreadyLocal
      ? null
      : api
          .carry(
            {
              diaryId: diary.id,
              city: diary.city,
              languageName: diary.languageName,
              languageCode,
              speaker: 'user',
              text: trimmed,
              scenario: `Talking to: ${jobOf(person)}`,
              recentTurns: history.current.slice(-6),
              userLanguage: user,
            },
            { onWait: () => undefined }
          )
          .catch(() => ({ ok: false as const, reason: 'failed' as Reason }));

    const [got, carried] = await Promise.all([replyPromise, carryPromise]);
    if (!on.current) return;

    if (!got.ok) {
      round.current = Math.max(0, round.current - 1);
      setChoices(prevChoices);
      setStage('yours');
      setErrorInfo({
        reason: got.reason,
        scope: got.scope,
        retry: () => void sendFreeLine(trimmed),
      });
      return;
    }

    if (alreadyLocal) {
      setStage('saying');
      await say(trimmed);
    } else if (carried && carried.ok) {
      const nativeScript = carried.data.nativeScript || carried.data.translatedText;
      const translatedMine: SpokenLine = {
        nativeScript,
        sound: carried.data.sound || soundFor(nativeScript, languageCode, user),
        meaning: trimmed,
      };
      setMine(translatedMine);
      setStage('saying');
      await say(nativeScript);
    }
    if (!on.current) return;

    history.current.push(
      { speaker: 'user', text: trimmed },
      { speaker: 'local', text: got.line.nativeScript }
    );
    setTheirs(got.line);
    setStage('theirs');
    announce(t('theySaid') + (got.line.sound || got.line.nativeScript));
    await say(got.line.nativeScript);
    if (!on.current) return;
    setChoices(got.next);
    setStage('yours');
  };

  const closeOwnSheet = () => {
    micAbort.current?.abort();
    micAbort.current = null;
    activeRec.current = null;
    setVoiceState('idle');
    setSheetNotice(null);
    ownLayer.close();
  };

  const toggleVoiceInput = async () => {
    if (voiceState === 'listening') {
      activeRec.current?.finish();
      return;
    }
    if (voiceState === 'transcribing') return;

    setSheetNotice(null);
    micAbort.current?.abort();
    const ctrl = new AbortController();
    micAbort.current = ctrl;

    const rec = recordLine({
      signal: ctrl.signal,
      onListening: () => {
        if (on.current && !ctrl.signal.aborted) setVoiceState('listening');
      },
    });
    activeRec.current = rec;
    const recorded = await rec.result;
    activeRec.current = null;
    if (!on.current || ctrl.signal.aborted) return;

    if (!recorded.ok) {
      setVoiceState('idle');
      if (recorded.why === 'refused') setSheetNotice(`${t('mic1')} — ${t('mic2')}`);
      else if (recorded.why === 'none') setSheetNotice(t('micNone'));
      else if (recorded.why === 'quiet') setSheetNotice(t('heardNothing'));
      return;
    }

    setVoiceState('transcribing');
    const heard = await api.hear(recorded.audio, 'unknown', user, { signal: ctrl.signal });
    if (!on.current || ctrl.signal.aborted) return;
    setVoiceState('idle');

    if (!heard.ok) {
      setSheetNotice(t(errorKeyForReason(heard.reason, heard.scope)));
      return;
    }

    const spoken = heard.data.transcript.trim();
    if (!spoken) {
      setSheetNotice(t('heardNothing'));
      return;
    }

    setCustomText('');
    ownLayer.close();
    void sendFreeLine(spoken);
  };

  const over = stage === 'over';
  const leave = () => backTo(origin.current);
  const blocked = errorInfo?.reason === 'missing_key' || errorInfo?.reason === 'limit';

  return (
    <section className="screen" id="talk" data-pretend="" ref={screen}>
      <h1 className="sr">{t('pretendTop', pretendOf(person, user))}</h1>
      <div className="side them up" id="themSide">
        <div style={{ marginBottom: 8 }}>
          <p className="soft">{t('pretendTop', pretendOf(person, user))}</p>
          <p className="soft" style={{ fontSize: 16 }}>
            {t('pretendNotice')}
          </p>
        </div>
        {theirs && (
          <>
            {/* Sound first and large, then their script. The meaning waits behind a quiet link. */}
            <div className="big heardSound" lang={soundLang}>
              {theirs.sound || theirs.nativeScript}
            </div>
            {theirs.sound && theirs.nativeScript.trim() && theirs.nativeScript !== theirs.sound && (
              <div className="heardScript" lang={lang}>
                {theirs.nativeScript}
              </div>
            )}
            {/* First the listening check, then (on its own line, after a hairline) saving the line. */}
            {meaningShownFor === theirs ? (
              <p className="gloss heardMeaning" role="status">
                {t('theyMeant')}
                {theirs.meaning}
              </p>
            ) : (
              <div className="heardActs">
                <button
                  type="button"
                  className="link"
                  aria-expanded={false}
                  onClick={() => setMeaningShownFor(theirs)}
                >
                  {t('whatDidTheySay')}
                </button>
              </div>
            )}
            {theirs.nativeScript.trim() && (
              <div className="heardKeep">
                {isLineKept('them', theirs.nativeScript) ? (
                  <span className="soft kept">{t('lineKept')}</span>
                ) : (
                  <button type="button" className="link" onClick={() => handleKeepLine('them', theirs)}>
                    {t('keepLine')}
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      <div className="scene">
        <Scene
          you={{ open: stage === 'saying' ? 1 : 0, speaking: stage === 'saying' }}
          them={{ open: stage === 'theirs' || stage === 'thinking' ? 1 : 0, speaking: stage === 'theirs' }}
          yourScript={uiLang}
          theirScript={lang}
          facing={false}
        />
      </div>
      <div className="side" id="youSide">
        {over && (
          <>
            <p className="big" style={{ fontSize: 'calc(30px*var(--k))' }}>
              {t('pretendEnd')}
            </p>
            <button
              type="button"
              className="link"
              onClick={() => {
                round.current = 0;
                setStage('yours');
                setSheetNotice(null);
                ownLayer.open(true);
              }}
            >
              {t('keepGoing')}
            </button>
          </>
        )}
        {errorInfo && (
          <div className="problem" role="alert">
            <p className="gloss" style={{ color: 'var(--ink)', fontWeight: 600 }}>
              {t(errorKeyForReason(errorInfo.reason, errorInfo.scope))}
            </p>
            {errorInfo.retry && !blocked && (
              <button type="button" className="link" onClick={errorInfo.retry}>
                {t('retry')}
              </button>
            )}
          </div>
        )}
        {!over && mine && (
          <div className="own">
            <span>{t('youColon')}</span>
            <span lang={mine.nativeScript ? soundLang : uiLang}>{mine.sound}</span>
            {mine.nativeScript.trim() &&
              (isLineKept('you', mine.nativeScript) ? (
                <span className="soft" style={{ marginLeft: 10, fontSize: 16 }}>
                  {t('lineKept')}
                </span>
              ) : (
                <>
                  {' '}
                  <button
                    type="button"
                    className="link"
                    style={{ fontSize: 16 }}
                    onClick={() => handleKeepLine('you', mine)}
                  >
                    {t('keepLine')}
                  </button>
                </>
              ))}
          </div>
        )}
        {noSound && (
          <p className="soft" role="status">
            {t(noSound === 'offline' ? 'noSoundOffline' : noSound === 'limit' ? 'noSoundLimit' : 'noSound')}
          </p>
        )}
        {stage === 'yours' && choices.length > 0 && (
          <>
            <p className="soft" style={{ padding: '10px 0 6px' }}>
              {t(mine ? 'canSay' : 'tapSays')}
            </p>
            {choices.map((line, i) => (
              <button
                type="button"
                className="canSay"
                key={line.nativeScript + line.meaning}
                style={i ? { marginTop: 8 } : undefined}
                disabled={blocked}
                onClick={() => void tap(line)}
              >
                <span className="snd mine" lang={soundLang}>
                  {line.sound}
                </span>
                <span className="mn">{line.meaning}</span>
              </button>
            ))}
          </>
        )}
      </div>
      <div className="bar">
        {over ? (
          <>
            <button
              type="button"
              className="btn"
              onClick={() => go(`/practise/${person.id}`)}
            >
              {t('practise')}
            </button>
            <button type="button" className="btn main" onClick={leave}>
              {t('done')}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn" onClick={leave}>
              {t('stop')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={stage !== 'yours'}
              onClick={() => {
                setSheetNotice(null);
                ownLayer.open(true);
              }}
            >
              {t('sayOrTypeOwn')}
            </button>
          </>
        )}
      </div>

      {ownLayer.value && (
        <Layer kind="sheet" label={t('sayOrTypeOwn')} onClose={closeOwnSheet}>
          <div className="top">
            <b style={{ fontWeight: 600 }}>{t('sayOrTypeOwn')}</b>
            <button type="button" className="link" onClick={closeOwnSheet}>
              {t('close')}
            </button>
          </div>
          <form
            className="write"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = customText.trim();
              if (!trimmed || voiceState !== 'idle') return;
              setCustomText('');
              closeOwnSheet();
              void sendFreeLine(trimmed);
            }}
          >
            <input
              className="field"
              aria-label={t('typeAsk')}
              placeholder={t('typeAsk')}
              value={customText}
              maxLength={300}
              autoComplete="off"
              enterKeyHint="send"
              onChange={(e) => setCustomText(e.target.value)}
            />
            <button
              type="submit"
              className="btn main"
              disabled={!customText.trim() || voiceState !== 'idle'}
            >
              {t('send')}
            </button>
          </form>
          <div style={{ padding: '6px 22px 18px' }}>
            <button
              type="button"
              className="btn"
              style={{ width: '100%' }}
              disabled={voiceState === 'transcribing'}
              onClick={() => void toggleVoiceInput()}
            >
              {voiceState === 'listening'
                ? t('doneSpeaking')
                : voiceState === 'transcribing'
                  ? t('checking')
                  : t('speakOwn')}
            </button>
            {voiceState === 'listening' && (
              <p className="hint" role="status">
                {t('yourTurn')}
              </p>
            )}
            {sheetNotice && (
              <p className="hint" role="alert">
                {sheetNotice}
              </p>
            )}
          </div>
        </Layer>
      )}
    </section>
  );
}
