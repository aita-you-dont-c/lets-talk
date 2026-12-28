'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BridgeTurn, Diary, LanguageCode, Line, Person, UserLanguage } from '@/types';
import { attributeSpokenTurn, inDoubt, overlap } from '@/flows/talkFlow';
import { api, precacheLineAudio, speak, type Reason } from '@/lib/api';
import { stopActiveAudio } from '@/lib/audio';
import { LOCAL } from '@/lib/content/local';
import {
  AUTO_KEEP_CAP_WHEN_UNSETTLED,
  rankTalkSuggestions,
  UNSETTLED_CAP_THRESHOLD,
  unsettledLineCount,
} from '@/lib/learn';
import { micFailure, micState, rememberMicAllowed } from '@/lib/mic';
import { soundFor } from '@/lib/script';
import {
  appendTry,
  claimLine,
  effectivePersonIds,
  keepNote,
  meaningOf,
  newId,
  recordSaid,
  soundOf,
  swapTurnSpeaker,
  type ChatRecord,
} from '@/lib/storage/sartha';
import { getState, update } from '@/lib/store';
import { jobOf, yourLines } from '@/lib/view';
import { createLiveMicSession, type LiveMicSession } from '@/lib/vadRecorder';

/*
 * One live chat. The server returns finished clips only, so each thing said goes: heard, attributed
 * (4-tier priority via `flows/talkFlow.ts`), translated, shown, then spoken.
 * Sound lines are rendered deterministically via `script.ts` in < 1ms at 0 extra API calls.
 */

const QUIET_MS = 45_000;
const RESUME_MS = 10 * 60_000;
const SAME_LINE = 0.6;
const SLOW_MS = 1_200;
const VERY_SLOW_MS = 4_000;

export type Who = 'you' | 'them';

export interface Said {
  turnId: string;
  who: Who;
  /** The speaker's own words, as they appear at their edge. */
  own: string;
  /** The line in the local language. Empty until it has been carried across. */
  native: string;
  /** What it means, in the user's language. */
  meaning: string;
  sound: string;
  /** The user said it in the local language themselves. */
  self?: boolean;
  /** True when the user peeked at `"Show a line"` or pinned `"I'll say: <line>"` first. */
  peeked?: boolean;
  /** Raw STT transcript when `self` is true, compared against `native` by Sarvam Prism. */
  spokenTranscript?: string;
  /** It came through, so the user's words are `#0A2BD6` blue. */
  blue?: boolean;
  carrying?: boolean;
  unsure?: string[];
  lineId?: string;
  /** Could have been the user: offer `"That was me"`. */
  maybeYou?: boolean;
}

export type Problem =
  | {
      kind:
        | 'ask'
        | 'refused'
        | 'none'
        | 'offline'
        | 'quiet'
        | 'unheard'
        | 'both'
        | 'number'
        | 'missing_key'
        | 'failed';
    }
  | { kind: 'limit'; scope?: 'day' | 'session' };

export interface AmbiguousUtterance {
  transcript: string;
  detectedLanguageCode: string;
}

interface View {
  you: Said | null;
  them: Said | null;
  lastWho: Who | null;
  pinnedLine: Line | null;
  selfIntent: boolean;
  ambiguous: AmbiguousUtterance | null;
  problem: Problem | null;
  /** Someone is being heard right now. */
  hearing: boolean;
  /** Heard, and being worked out. */
  working: boolean;
  /** The other half has waited more than 1.2s. */
  slow: boolean;
  /** Still working past 4s: offer `"Still working… Type instead"`. */
  verySlow: boolean;
  forced: Who | null;
  micOff: boolean;
  introduced: boolean;
  noSound: Reason | null;
  /** Someone spoke while the microphone was paused. */
  missed: boolean;
}

const EMPTY: View = {
  you: null,
  them: null,
  lastWho: null,
  pinnedLine: null,
  selfIntent: false,
  ambiguous: null,
  problem: null,
  hearing: false,
  working: false,
  slow: false,
  verySlow: false,
  forced: null,
  micOff: true,
  introduced: false,
  noSound: null,
  missed: false,
};

/**
 * What a local said, read out in the reader's language once it is on screen. Never a number we are
 * unsure of (the screen asks "₹40 or ₹50?" instead), and never nothing.
 */
const readOut = (said: Said) => (!said.unsure && said.meaning.trim() ? said.meaning.trim() : '');

interface TalkInput {
  diary: Diary;
  person: Person;
  user: UserLanguage;
  loud: boolean;
  fromHome: boolean;
}

interface CarrySelfOptions {
  peeked?: boolean;
  matchedLineId?: string;
  targetNative?: string;
}

export function useTalk({ diary, person, user, loud, fromHome }: TalkInput) {
  const language: LanguageCode = diary.languageCode;
  const [view, setView] = useState<View>(EMPTY);
  const look = useRef(view);
  look.current = view;
  const patch = useCallback((change: Partial<View>) => {
    look.current = { ...look.current, ...change };
    setView(look.current);
  }, []);

  const live = useRef({
    on: false,
    mic: null as LiveMicSession | null,
    starting: 0,
    /** The microphone has worked in this chat, so it can be turned on again without asking. */
    heard: false,
    busy: 0,
    quiet: 0,
    slow: 0,
    verySlow: 0,
    chat: null as ChatRecord | null,
    /** Lines shown on screen during the current turn (so self-speech logs `how: 'peeked'`). */
    shownLineIds: new Set<string>(),
    /** Said, but not across yet: sent again, in order, when it can be. */
    waiting: [] as Array<() => Promise<void>>,
    voice: null as AbortController | null,
    loud,
  });
  live.current.loud = loud;

  /* ---- keeping: every line is saved as it is said ---- */

  const commit = useCallback(
    (change: (diary: Diary, chat: ChatRecord) => { diary: Diary; chat: ChatRecord }) => {
      const state = getState();
      const now = state.diaries.find((d) => d.id === diary.id);
      if (!now) return;
      const mine = live.current.chat!;
      const chat = state.lastChat?.encounterId === mine.encounterId ? state.lastChat : mine;
      const next = change(now, chat);
      live.current.chat = next.chat;
      update((s) => ({
        diaries: s.diaries.map((d) => (d.id === diary.id ? next.diary : d)),
        lastChat: next.chat,
      }));
    },
    [diary.id]
  );

  const keep = useCallback(
    (said: Said, spokenIn: string, keepLine: boolean, whoSetBy: 'app' | 'user' = 'app') => {
      const turn: BridgeTurn = {
        id: said.turnId,
        speaker: said.who === 'you' ? 'user' : 'local',
        originalText: said.own,
        originalLanguage: spokenIn,
        translatedText: said.who === 'you' && !said.self ? said.native : said.meaning,
        englishMeaning: user === 'en-IN' ? said.meaning : undefined,
        nativeScript: said.native,
        romanized: said.sound,
        setuIntermediaryNote: '',
        timestamp: new Date().toISOString(),
        whoSetBy,
        ...(said.self ? { selfSpokenLocal: true } : {}),
        ...(said.unsure && { unsure: said.unsure }),
      };
      let lineId: string | undefined;
      commit((d, chat) => {
        const unsettled = unsettledLineCount(d);
        const maxNewAutoKeep =
          unsettled >= UNSETTLED_CAP_THRESHOLD ? AUTO_KEEP_CAP_WHEN_UNSETTLED : undefined;
        const done = recordSaid(d, chat, {
          personId: chat.personId,
          encounterId: chat.encounterId,
          turn,
          keep: keepLine
            ? {
                who: said.who,
                source: said.who === 'them' ? 'them' : said.self ? 'self' : 'phone',
                meaning: said.meaning,
                sound: said.sound,
              }
            : undefined,
          user,
          maxNewAutoKeep,
        });
        lineId = done.lineId;
        return done;
      });
      return lineId;
    },
    [commit, user]
  );

  /* ---- the microphone ---- */

  const stopMic = useCallback(() => {
    const it = live.current;
    it.starting += 1;
    it.mic?.destroy();
    it.mic = null;
    window.clearTimeout(it.quiet);
    if (it.on) patch({ micOff: true, hearing: false });
  }, [patch]);

  /** Stops listening. Something still waiting to be sent stays on the screen. */
  const goQuiet = useCallback(() => {
    stopMic();
    const { problem } = look.current;
    patch({
      problem:
        problem?.kind === 'offline' || problem?.kind === 'failed' || problem?.kind === 'missing_key'
          ? problem
          : { kind: 'quiet' },
      forced: null,
      selfIntent: false,
      pinnedLine: null,
    });
  }, [patch, stopMic]);

  const restQuiet = useCallback(() => {
    window.clearTimeout(live.current.quiet);
    if (!live.current.mic) return;
    live.current.quiet = window.setTimeout(goQuiet, QUIET_MS);
  }, [goQuiet]);

  /** The microphone never listens while we work something out or speak. */
  const working = useCallback(
    async <T,>(work: () => Promise<T>): Promise<T> => {
      const it = live.current;
      it.busy += 1;
      it.mic?.setPaused(true);
      window.clearTimeout(it.quiet);
      try {
        return await work();
      } finally {
        it.busy -= 1;
        if (!it.busy && it.on) {
          it.mic?.setPaused(false);
          restQuiet();
        }
      }
    },
    [restQuiet]
  );

  const onUtterance = useRef<(blob: Blob) => void>(() => undefined);

  const startMic = useCallback(async () => {
    const it = live.current;
    const mine = (it.starting += 1);
    try {
      const mic = await createLiveMicSession({
        mode: 'hands_free',
        onSpeechStart: () => {
          window.clearTimeout(it.quiet);
          const { problem } = look.current;
          patch({
            hearing: true,
            noSound: null,
            missed: false,
            ambiguous: null,
            problem:
              problem?.kind === 'unheard' || problem?.kind === 'both' || problem?.kind === 'number'
                ? null
                : problem,
          });
        },
        onMissed: () => patch({ missed: true }),
        onUtterance: (blob) => onUtterance.current(blob),
      });
      if (!it.on || mine !== it.starting) return mic.destroy();
      it.mic = mic;
      it.heard = true;
      rememberMicAllowed();
      if (it.busy) mic.setPaused(true);
      const { problem } = look.current;
      patch({
        micOff: false,
        problem:
          problem?.kind === 'offline' || problem?.kind === 'failed' || problem?.kind === 'missing_key'
            ? problem
            : null,
      });
      if (document.visibilityState === 'hidden') return goQuiet();
      restQuiet();
    } catch (error) {
      if (it.on && mine === it.starting) {
        patch({
          micOff: true,
          problem: { kind: micFailure(error) },
          pinnedLine: null,
          selfIntent: false,
          forced: null,
        });
      }
    }
  }, [goQuiet, patch, restQuiet]);

  /** Stops anything the phone is saying, so the learner (or the next turn) is heard. */
  const hush = useCallback(() => {
    const voice = live.current.voice;
    if (!voice || voice.signal.aborted) return;
    voice.abort();
    stopActiveAudio();
  }, []);

  /* ---- when something goes wrong ---- */

  const clearWorkTimers = () => {
    window.clearTimeout(live.current.slow);
    window.clearTimeout(live.current.verySlow);
  };

  const fail = useCallback(
    (result: { reason: Reason; scope?: 'day' | 'session' }, again: () => Promise<void>) => {
      const it = live.current;
      if (!it.on) return;
      clearWorkTimers();
      const lost = (said: Said | null) => (said?.carrying ? null : said);
      patch({
        you: lost(look.current.you),
        them: lost(look.current.them),
        working: false,
        slow: false,
        verySlow: false,
        forced: null,
        selfIntent: false,
        pinnedLine: null,
      });
      if (result.reason === 'limit') {
        stopMic();
        patch({ problem: { kind: 'limit', scope: result.scope } });
        return;
      }
      if (result.reason === 'missing_key') {
        stopMic();
        patch({ problem: { kind: 'missing_key' } });
        return;
      }
      it.waiting.push(again);
      patch({ problem: { kind: result.reason === 'offline' ? 'offline' : 'failed' } });
    },
    [patch, stopMic]
  );

  const beginWork = useCallback(() => {
    const it = live.current;
    hush();
    clearWorkTimers();
    if (look.current.problem?.kind !== 'offline') it.waiting = [];
    it.slow = window.setTimeout(() => it.on && patch({ slow: true }), SLOW_MS);
    it.verySlow = window.setTimeout(() => it.on && patch({ verySlow: true }), VERY_SLOW_MS);
    patch({ hearing: false, working: true, slow: false, verySlow: false, problem: null, ambiguous: null });
  }, [hush, patch]);

  const endWork = useCallback(() => {
    clearWorkTimers();
    live.current.shownLineIds.clear();
    if (live.current.on) {
      patch({
        working: false,
        slow: false,
        verySlow: false,
        forced: null,
        selfIntent: false,
        pinnedLine: null,
      });
    }
  }, [patch]);

  /** Sends what is waiting, in the order it was said, and listens again if we had stopped. */
  const resend = useCallback(async () => {
    const it = live.current;
    const waiting = it.waiting;
    it.waiting = [];
    patch({ problem: null });
    if (!it.mic && it.heard) void startMic();
    while (waiting.length) {
      beginWork();
      await waiting.shift()!();
      const kind = look.current.problem?.kind;
      if (kind === 'offline' || kind === 'failed' || kind === 'limit' || kind === 'missing_key') break;
    }
    it.waiting.push(...waiting);
  }, [beginWork, patch, startMic]);

  /* ---- carrying it across ---- */

  /** Speaks in the local language, or in the reader's own (`user`) for what a local said. */
  const sayAloud = useCallback(
    async (text: string, spokenIn: UserLanguage = language) => {
      const it = live.current;
      it.voice?.abort();
      const voice = (it.voice = new AbortController());
      const result = await working(() => {
        it.mic?.ignoreOwnVoice();
        return speak(text, spokenIn, { signal: voice.signal });
      });
      if (!result.ok && it.on && !voice.signal.aborted) patch({ noSound: result.reason });
    },
    [language, patch, working]
  );

  const judge = useCallback(
    async (said: Said, lineId: string) => {
      const got = await api.judge({
        city: diary.city,
        languageName: diary.languageName,
        languageCode: language,
        targetNative: said.native,
        targetRomanized: said.sound,
        targetEnglish: said.meaning,
        targetMeaning: said.meaning,
        spokenTranscript: said.spokenTranscript ?? said.own,
        userLanguage: user,
        mode: 'street',
      });
      if (!got.ok) return;
      const hits = got.data.parts.filter((p) => p.hit).map((p) => p.target);
      const how = got.data.cameThrough ? (said.peeked ? 'peeked' : 'alone') : 'missed';
      commit((d, chat) => ({
        diary: appendTry(d, {
          lineId,
          skill: 'say',
          how,
          where: 'real',
          hitWords: hits,
          turnId: said.turnId,
          mocked: got.data.mocked,
        }),
        chat,
      }));
      const { you } = look.current;
      if (live.current.on && got.data.cameThrough && you?.turnId === said.turnId) {
        patch({ you: { ...you, blue: true } });
      }
    },
    [commit, diary.city, diary.languageName, language, patch, user]
  );

  const carry = useCallback(
    async (
      text: string,
      who: Who,
      spokenIn: string,
      self: boolean,
      aloud = true,
      selfOpts?: CarrySelfOptions,
      whoSetBy: 'app' | 'user' = 'app'
    ): Promise<void> => {
      const it = live.current;
      const before = look.current;
      const liveDiary = getState().diaries.find((d) => d.id === diary.id) ?? diary;

      // Fast path when learner spoke one of their known/pinned `you` lines in the local language:
      // compare actual STT transcript against `matchedLine.nativeScript` via Sarvam Prism without an extra /bridge LLM hop.
      if (who === 'you' && self && selfOpts?.matchedLineId) {
        const matchedLine = liveDiary.lines?.find((l) => l.id === selfOpts.matchedLineId);
        const existingMeaning = matchedLine ? meaningOf(matchedLine, user) : '';
        if (matchedLine && existingMeaning) {
          const done: Said = {
            turnId: newId('turn'),
            who: 'you',
            own: text,
            native: matchedLine.nativeScript,
            meaning: existingMeaning,
            sound: soundOf(matchedLine, language, user),
            self: true,
            peeked: selfOpts.peeked,
            spokenTranscript: text,
            carrying: false,
          };
          done.lineId = keep(done, spokenIn, true, whoSetBy);
          endWork();
          if (it.on) patch({ you: done, lastWho: 'you' });
          if (done.lineId) void judge(done, done.lineId);
          return;
        }
      }

      const said: Said = {
        turnId: newId('turn'),
        who,
        own: text,
        native: selfOpts?.targetNative || (who === 'them' || self ? text : ''),
        meaning: who === 'you' && !self ? text : '',
        sound: '',
        self,
        peeked: selfOpts?.peeked,
        spokenTranscript: self ? text : undefined,
        carrying: true,
      };
      if (it.on) patch({ [who]: said });

      const turns = liveDiary.encounters.find((e) => e.id === it.chat!.encounterId)?.turns;
      const got = await api.carry(
        {
          diaryId: diary.id,
          city: diary.city,
          languageName: diary.languageName,
          languageCode: language,
          speaker: who === 'you' && !self ? 'user' : 'local',
          text,
          scenario: `Talking to: ${jobOf(person)}`,
          recentTurns: (turns ?? []).slice(-6).map((t) => ({ speaker: t.speaker, text: t.originalText })),
          userLanguage: user,
        },
        { onWait: () => it.on && patch({ slow: true }) }
      );
      if (!got.ok) {
        const unsent =
          who === 'you' &&
          !self &&
          (got.reason === 'offline' || got.reason === 'failed' || got.reason === 'busy');
        if (it.on) patch({ [who]: unsent ? { ...said, carrying: false } : before[who] });
        return fail(got, () => working(() => carry(text, who, spokenIn, self, aloud, selfOpts, whoSetBy)));
      }

      const { data } = got;
      if (who === 'you' && !self && data.unsureNumbers.length > 1) {
        endWork();
        if (it.on) patch({ you: before.you, problem: { kind: 'number' } });
        return;
      }

      const resolvedNative = said.native || data.nativeScript || data.translatedText;
      const known = (getState().diaries.find((d) => d.id === diary.id)?.lines ?? []).find(
        (l) => !l.deletedAt && l.nativeScript === resolvedNative
      );
      const resolvedSound = known
        ? soundOf(known, language, user)
        : data.sound || soundFor(resolvedNative, language, user);

      const done: Said = {
        ...said,
        carrying: false,
        native: resolvedNative,
        meaning: said.meaning || data.meaning,
        sound: resolvedSound,
        unsure: inDoubt(data.unsureNumbers, data.meaning),
      };

      if (who === 'them') {
        const mine = yourLines(getState().diaries.find((d) => d.id === diary.id) ?? diary, person.id);
        done.maybeYou =
          !turns?.length ||
          turns[turns.length - 1].speaker === 'local' ||
          mine.some((l) => overlap(l.nativeScript, done.native) >= SAME_LINE);
      }

      done.lineId = keep(done, spokenIn, !done.unsure, whoSetBy);
      if (who === 'them' && data.isTip && !done.unsure) {
        commit((d, chat) => ({
          diary: keepNote(d, {
            personId: chat.personId,
            content: done.meaning,
            from: 'person',
            encounterId: chat.encounterId,
          }),
          chat,
        }));
      }
      endWork();
      if (it.on) patch({ [who]: done, lastWho: who });

      if (self && done.lineId) void judge(done, done.lineId);
      if (aloud && who === 'you' && !self && it.loud && it.on) await sayAloud(done.native);
      // Shown first (above), then heard: the meaning, in the reader's own language.
      if (aloud && who === 'them' && it.loud && it.on && readOut(done)) await sayAloud(readOut(done), user);
    },
    [commit, diary, endWork, fail, judge, keep, language, patch, person, sayAloud, user, working]
  );

  const hear = useCallback(
    async (blob: Blob): Promise<void> => {
      const it = live.current;
      const { forced, pinnedLine, selfIntent } = look.current;
      beginWork();

      const expected = pinnedLine?.nativeScript;
      const sttLang = forced === 'them' ? language : pinnedLine ? language : 'unknown';
      const got = await api.hear(blob, sttLang, user, {
        ...(expected ? { expected } : {}),
        onWait: () => it.on && patch({ slow: true }),
      });
      if (!got.ok) return fail(got, () => working(() => hear(blob)));

      const text = got.data.transcript.trim();
      if (!text) {
        endWork();
        if (it.on) patch({ problem: { kind: 'unheard' } });
        return;
      }

      const liveDiary = getState().diaries.find((d) => d.id === diary.id) ?? diary;
      const activeLines = (liveDiary.lines ?? []).filter((l) => !l.deletedAt);
      const personYou = [
        ...activeLines.filter((l) => l.who === 'you' && effectivePersonIds(l).includes(person.id)),
        ...activeLines.filter((l) => l.who === 'you' && !effectivePersonIds(l).includes(person.id)),
      ];
      const cityThem = activeLines.filter((l) => l.who === 'them');
      const encounterTurns =
        liveDiary.encounters.find((e) => e.id === it.chat?.encounterId)?.turns ?? [];
      const lastSpeaker = encounterTurns.length
        ? encounterTurns[encounterTurns.length - 1].speaker
        : null;

      const attributed = attributeSpokenTurn({
        transcript: text,
        detectedLanguageCode: got.data.detectedLanguageCode ?? got.data.languageCode,
        languageCode: language,
        userLanguage: user,
        forced,
        selfIntent,
        pinnedLine,
        shownOnScreenLineIds: new Set(it.shownLineIds),
        personYouLines: personYou,
        cityThemLines: cityThem,
        lastSpeaker,
      });

      if (attributed.kind === 'muddled') {
        endWork();
        if (it.on) patch({ problem: { kind: 'both' } });
        return;
      }

      if (attributed.kind === 'ambiguous') {
        endWork();
        if (it.on) {
          patch({
            ambiguous: {
              transcript: attributed.transcript,
              detectedLanguageCode: attributed.detectedLanguageCode,
            },
          });
        }
        return;
      }

      if (attributed.kind === 'split') {
        for (const [i, part] of attributed.parts.entries()) {
          if (i) beginWork();
          await carry(
            part.text,
            part.who,
            part.who === 'you' ? user : language,
            false,
            i === attributed.parts.length - 1
          );
        }
        return;
      }

      await carry(
        attributed.text,
        attributed.who,
        attributed.spokenIn,
        attributed.selfSpokenLocal,
        true,
        attributed.selfSpokenLocal
          ? {
              peeked: attributed.peeked,
              matchedLineId: attributed.matchedLineId,
              targetNative: attributed.targetNative,
            }
          : undefined,
        forced ? 'user' : 'app'
      );
    },
    [beginWork, carry, diary, endWork, fail, language, patch, person.id, user, working]
  );
  onUtterance.current = (blob) => void working(() => hear(blob));

  /* ---- opening and closing ---- */

  useEffect(() => {
    const it = live.current;
    it.on = true;
    const { lastChat, diaries } = getState();
    const old =
      lastChat &&
      diaries.find((d) => d.id === diary.id)?.encounters.find((e) => e.id === lastChat.encounterId);
    const recent = old && Date.now() - Date.parse(old.endedAt ?? old.startedAt) < RESUME_MS;
    if (lastChat?.open && lastChat.diaryId === diary.id && lastChat.personId === person.id && recent) {
      it.chat = lastChat;
      const show = (speaker: 'user' | 'local'): Said | null => {
        const turn = [...old.turns].reverse().find((t) => t.speaker === speaker);
        if (!turn) return null;
        const mine = speaker === 'user';
        const self = mine && Boolean(turn.selfSpokenLocal || turn.originalText === turn.nativeScript);
        return {
          turnId: turn.id,
          who: mine ? 'you' : 'them',
          own: turn.originalText,
          native: turn.nativeScript,
          meaning: mine && !self ? turn.originalText : turn.translatedText,
          sound: turn.romanized || soundFor(turn.nativeScript, language, user),
          self,
          unsure: turn.unsure,
        };
      };
      const lastTurn = old.turns[old.turns.length - 1];
      patch({
        you: show('user'),
        them: show('local'),
        lastWho: lastTurn ? (lastTurn.speaker === 'user' ? 'you' : 'them') : null,
      });
    } else {
      it.chat = {
        diaryId: diary.id,
        personId: person.id,
        encounterId: newId('enc'),
        guessed: fromHome,
        before: {},
        open: true,
      };
    }

    void micState().then((answer) => {
      if (!it.on) return;
      if (answer === 'ready') void startMic();
      else patch({ problem: { kind: answer } });
    });

    const online = () => {
      if (look.current.problem?.kind === 'offline') void resend();
    };
    const away = () => {
      if (document.visibilityState !== 'hidden' || !it.mic) return;
      goQuiet();
    };
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', away);
    return () => {
      it.on = false;
      it.starting += 1;
      it.mic?.destroy();
      it.mic = null;
      it.voice?.abort();
      stopActiveAudio();
      window.clearTimeout(it.quiet);
      clearWorkTimers();
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', away);
    };
    // One chat per visit to this screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- context-ranked likely lines (`rankTalkSuggestions`) ---- */

  const currentEncounterTurns = useMemo(() => {
    const encId = live.current.chat?.encounterId;
    if (!encId) return [];
    return diary.encounters.find((e) => e.id === encId)?.turns ?? [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diary.encounters, view.you?.turnId, view.them?.turnId]);

  const suggestedLines = useMemo(
    () => rankTalkSuggestions(diary, person.id, currentEncounterTurns),
    [diary, person.id, currentEncounterTurns]
  );

  /* ---- what the buttons do ---- */

  const actions = useMemo(
    () => {
      const claimThemAsYou = () => {
        const { them } = look.current;
        if (!them) return;
        let lineId = them.lineId;
        commit((d, chat) => {
          if (them.lineId) {
            const claimed = claimLine(d, chat, them.lineId, them.turnId);
            lineId = claimed.lineId;
            return claimed;
          }
          return { diary: swapTurnSpeaker(d, chat.encounterId, them.turnId), chat };
        });
        const mine: Said = {
          ...them,
          who: 'you',
          self: true,
          spokenTranscript: them.own,
          maybeYou: false,
          unsure: undefined,
          lineId,
        };
        patch({ you: mine, them: null, lastWho: 'you' });
        if (lineId) void judge(mine, lineId);
      };

      return {
        startMic: () => void startMic(),
        retry: () => void resend(),
        /** Tap your curl or theirs to say who is speaking. Tap it again when finished. */
        tapCurl: (who: Who) => {
          const it = live.current;
          const { forced, hearing, working: busy } = look.current;
          if (busy) return;
          hush();
          if (!it.mic) return void startMic();
          if (forced === who && hearing) return it.mic.flushNow();
          patch({
            forced: forced === who ? null : who,
            ...(who === 'them' ? { pinnedLine: null, selfIntent: false } : {}),
          });
        },
        /** Pins a specific `you` line (`"I'll say: <line>"`) so speaking it attributes to `you` (`peeked: true`). */
        pinLine: (line: Line) => {
          hush();
          live.current.shownLineIds.add(line.id);
          const { problem } = look.current;
          if (!live.current.mic || problem?.kind === 'quiet') void startMic();
          patch({
            pinnedLine: line,
            selfIntent: true,
            forced: 'you',
            ambiguous: null,
            problem: problem?.kind === 'quiet' ? null : problem,
          });
        },
        /** Opens `"I'll say it myself"` without pinning one fixed phrase. */
        startSelfSpeak: () => {
          hush();
          const { problem } = look.current;
          if (!live.current.mic || problem?.kind === 'quiet') void startMic();
          patch({
            pinnedLine: null,
            selfIntent: true,
            forced: 'you',
            ambiguous: null,
            problem: problem?.kind === 'quiet' ? null : problem,
          });
        },
        clearPin: () => patch({ pinnedLine: null, selfIntent: false, forced: null }),
        markShownLines: (lineIds: string[]) => {
          lineIds.forEach((id) => live.current.shownLineIds.add(id));
        },
        /** Answers Priority 4 `"Who said that?"` prompt cleanly. */
        resolveAmbiguous: (who: Who) => {
          const amb = look.current.ambiguous;
          if (!amb) return;
          patch({ ambiguous: null });
          beginWork();
          void working(() =>
            carry(
              amb.transcript,
              who,
              who === 'you' ? user : language,
              false,
              true,
              undefined,
              'user'
            )
          );
        },
        type: (text: string) => {
          if (look.current.problem?.kind === 'quiet') void startMic();
          beginWork();
          void working(() => carry(text, 'you', user, false));
        },
        /** One of your own lines: no translation needed. */
        useLine: (line: Pick<Line, 'nativeScript' | 'meaning' | 'sound'>) => {
          const said: Said = {
            turnId: newId('turn'),
            who: 'you',
            own: meaningOf(line, user),
            native: line.nativeScript,
            meaning: meaningOf(line, user),
            sound: soundOf(line, language, user),
          };
          said.lineId = keep(said, user, true, 'user');
          const { problem } = look.current;
          if (problem?.kind === 'quiet') void startMic();
          patch({
            you: said,
            lastWho: 'you',
            pinnedLine: null,
            selfIntent: false,
            problem: problem?.kind === 'offline' ? problem : null,
          });
          if (live.current.loud) void sayAloud(said.native);
          else void precacheLineAudio(said.native, language);
        },
        introduce: (words: string) => {
          patch({
            introduced: true,
            you: { turnId: newId('turn'), who: 'you', own: words, native: '', meaning: words, sound: '' },
          });
          void sayAloud(LOCAL[language].intro);
        },
        askAgain: (sorry: string) => {
          const native = LOCAL[language].again;
          const { them } = look.current;
          patch({
            you: { turnId: newId('turn'), who: 'you', own: sorry, native, meaning: sorry, sound: '' },
            them: them && { ...them, unsure: them.unsure && [...them.unsure], maybeYou: false },
            ...(look.current.problem?.kind === 'both' ? { problem: null } : {}),
            missed: false,
          });
          void sayAloud(native);
        },
        wasMe: claimThemAsYou,
        /** 1-tap speaker swap on the latest live turn (`You` <-> `Them`). */
        swapLatest: () => {
          const { lastWho, you, them } = look.current;
          const target: Who | null = lastWho ?? (them ? 'them' : you ? 'you' : null);
          if (target === 'them' && them) {
            claimThemAsYou();
            return;
          }
          if (target === 'you' && you) {
            commit((d, chat) => ({ diary: swapTurnSpeaker(d, chat.encounterId, you.turnId), chat }));
            const flipped: Said = {
              ...you,
              who: 'them',
              self: false,
              blue: false,
              maybeYou: false,
            };
            patch({ them: flipped, you: null, lastWho: 'them' });
          }
        },
        /** The local taps an answer on their half. It teaches nothing, so it isn't kept as a line. */
        reply: (native: string, meaning: string) => {
          const said: Said = {
            turnId: newId('turn'),
            who: 'them',
            own: native,
            native,
            meaning,
            sound: soundFor(native, language, user),
          };
          keep(said, language, false, 'user');
          patch({ them: said, lastWho: 'them' });
        },
        sayAloud: (text: string) => void sayAloud(text),
        /** `Play again` under what a local said: their meaning, in the reader's language. */
        hearThemAgain: () => {
          const { them } = look.current;
          const text = them && !them.carrying ? readOut(them) : '';
          if (text) void sayAloud(text, user);
        },
        dismiss: () => patch({ problem: null, ambiguous: null }),
        /** Marks the chat finished, so opening Talk again starts a new one. */
        finish: () => {
          stopMic();
          live.current.voice?.abort();
          stopActiveAudio();
          const chat = getState().lastChat;
          const mine = live.current.chat!;
          update(() => ({
            lastChat: { ...(chat?.encounterId === mine.encounterId ? chat : mine), open: false },
          }));
        },
      };
    },
    [beginWork, carry, commit, hush, judge, keep, language, patch, resend, sayAloud, startMic, stopMic, user, working]
  );

  return { view, actions, suggestedLines };
}
