import type {
  LanguageCode,
  PracticePart,
  PracticeVerdict,
  SkillKind,
  TryHow,
  TryWhere,
  UserLanguage,
} from '@/types';
import type { PracticeItem } from '@/lib/learn';
import { soundFor } from '@/lib/script';
import { wordKey } from '@/lib/storage/sartha';

/*
 * Pure, DOM-free state machine driving recall-first `say` and listening `catch`
 * items in `Practise.tsx`.
 *
 * Brand v0.1 invariants preserved here:
 * - Target local script and phonetic sound stay hidden (`reveal: 'hidden'`) until peeked or answered.
 * - Direct spoken recall => `how: 'alone'`; peeking or uncertain self-check => `how: 'peeked'`.
 * - Silence yields zero `TryRecord` penalty.
 * - `catch` outcomes never emit `hitWords` (cobalt `#0A2BD6` blue is earned strictly by speaking).
 */

export type RevealLevel = 'hidden' | 'sound' | 'full';
export type SelfCheckKind = 'head' | 'noise' | null;

export interface WordMark {
  hit: boolean;
  off?: string;
}

export interface TryOutcome {
  lineId: string;
  skill: SkillKind;
  how: TryHow;
  where: TryWhere;
  hitWords: string[];
  /** False for silent mental self-check (`"Say in your head"`), which NEVER awards `#0A2BD6` blue. */
  earnedBlue?: boolean;
  mocked?: boolean;
}

export type FeedbackKey =
  | 'recallPrompt'
  | 'catchPrompt'
  | 'listen'
  | 'yourTurn'
  | 'checking'
  | 'slowDown'
  | 'heardNothing'
  | 'recalledAlone'
  | 'cameThrough'
  | 'notedTryAloud'
  | 'uncertainAsk'
  | 'headCheck'
  | 'otherLine'
  | 'missed'
  | 'missedPart'
  | 'catchRight'
  | 'catchWrong'
  | 'tapHearToListen'
  | 'notYet'
  | 'micAskMe'
  | 'micNone'
  | 'micRefused'
  | 'noSound'
  | 'noSoundOffline'
  | 'noSoundLimit'
  | 'offline'
  | 'limitDay'
  | 'limitSession'
  | 'missingKey'
  | 'failed';

export type FeedbackNoteKey = 'micAsk2' | 'mic2' | 'off2' | 'lim2';

export interface FeedbackNotice {
  key: FeedbackKey;
  args?: string[];
  noteKey?: FeedbackNoteKey;
}

export interface PracticeCardState {
  itemId: string;
  kind: SkillKind;
  reveal: RevealLevel;
  peeked: boolean;
  awaitingSelfCheck: SelfCheckKind;
  marks: WordMark[] | null;
  through: boolean;
  outcome: 'through' | 'missed' | null;
  misses: number;
  heardOnce: boolean;
  audioBusy: boolean;
  sayLabel: 'say' | 'tryAgain' | 'sayAgain';
  wrongIndices: number[];
  pickedIndex: number | null;
  catchRecordedMiss: boolean;
  catchAnswered: boolean;
  feedback: FeedbackNotice;
  pendingTry: TryOutcome | null;
  requestSlowReplay: boolean;
  shouldSkipOffline: boolean;
  lastEvalMocked: boolean;
  lastVerdict: PracticeVerdict | null;
  lastProbability: number | null;
  lastTranscript: string | null;
}

export interface PracticeSessionState {
  queue: PracticeItem[];
  index: number;
  over: boolean;
  results: Record<string, 'through' | 'missed'>;
  skippedItemIds: string[];
  card: PracticeCardState;
}

export type PracticeAction =
  | { type: 'PEEK_SOUND' }
  | { type: 'PEEK_FULL' }
  | { type: 'HEAR_IT'; slow?: boolean; userInitiated?: boolean }
  | { type: 'HEAR_STARTED'; slow: boolean; userInitiated: boolean }
  | { type: 'HEAR_FINISHED' }
  | { type: 'HEAD_CHECK_START' }
  | { type: 'RESOLVE_SELF_CHECK'; gotIt: boolean; soundPartsCount?: number; nativeWords?: string[] }
  | { type: 'APPLY_SILENCE' }
  | {
      type: 'APPLY_EVAL';
      spokenTranscript: string;
      parts?: PracticePart[];
      masteryProbability?: number;
      cameThrough?: boolean;
      verdict?: PracticeVerdict;
      mocked?: boolean;
      soundParts: string[];
      nativeWords: string[];
      userLanguage: UserLanguage;
      languageCode: LanguageCode;
      sound?: string;
    }
  | { type: 'PICK_CHOICE'; index: number; mocked?: boolean }
  | { type: 'AUDIO_UNAVAILABLE_OFFLINE' }
  | { type: 'SET_FEEDBACK'; feedback: FeedbackNotice; sayLabel?: PracticeCardState['sayLabel']; preserveMarks?: boolean }
  | { type: 'CLEAR_OUTCOME' }
  | { type: 'CLEAR_SLOW_REPLAY' }
  | { type: 'NEXT' };

const bare = (sound: string) => sound.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');

function emptyCardState(itemId: string, kind: SkillKind): PracticeCardState {
  return {
    itemId,
    kind,
    reveal: 'hidden',
    peeked: false,
    awaitingSelfCheck: null,
    marks: null,
    through: false,
    outcome: null,
    misses: 0,
    heardOnce: false,
    audioBusy: false,
    sayLabel: 'say',
    wrongIndices: [],
    pickedIndex: null,
    catchRecordedMiss: false,
    catchAnswered: false,
    feedback: { key: kind === 'catch' ? 'catchPrompt' : 'recallPrompt' },
    pendingTry: null,
    requestSlowReplay: false,
    shouldSkipOffline: false,
    lastEvalMocked: false,
    lastVerdict: null,
    lastProbability: null,
    lastTranscript: null,
  };
}

export function createPracticeSession(queue: PracticeItem[]): PracticeSessionState {
  const first = queue[0];
  return {
    queue,
    index: 0,
    over: queue.length === 0,
    results: {},
    skippedItemIds: [],
    card: first ? emptyCardState(first.id, first.kind) : emptyCardState('', 'say'),
  };
}

export function currentPracticeItem(state: PracticeSessionState): PracticeItem | undefined {
  return state.over ? undefined : state.queue[state.index];
}

function advanceSession(state: PracticeSessionState, results = state.results, skippedItemIds = state.skippedItemIds): PracticeSessionState {
  const nextIndex = state.index + 1;
  if (nextIndex >= state.queue.length) {
    return {
      ...state,
      over: true,
      results,
      skippedItemIds,
      card: {
        ...state.card,
        pendingTry: null,
        requestSlowReplay: false,
      },
    };
  }
  const nextItem = state.queue[nextIndex];
  return {
    ...state,
    index: nextIndex,
    over: false,
    results,
    skippedItemIds,
    card: emptyCardState(nextItem.id, nextItem.kind),
  };
}

export function practiceReducer(state: PracticeSessionState, action: PracticeAction): PracticeSessionState {
  const item = currentPracticeItem(state);

  switch (action.type) {
    case 'CLEAR_OUTCOME':
      if (!state.card.pendingTry) return state;
      return { ...state, card: { ...state.card, pendingTry: null } };

    case 'CLEAR_SLOW_REPLAY':
      if (!state.card.requestSlowReplay) return state;
      return { ...state, card: { ...state.card, requestSlowReplay: false } };

    case 'SET_FEEDBACK': {
      const nextMarks = action.preserveMarks
        ? state.card.marks?.map(({ hit }) => ({ hit })) ?? null
        : state.card.marks;
      return {
        ...state,
        card: {
          ...state.card,
          marks: nextMarks,
          feedback: action.feedback,
          ...(action.sayLabel ? { sayLabel: action.sayLabel } : {}),
          pendingTry: null,
        },
      };
    }

    case 'NEXT':
      if (state.over) return state;
      return advanceSession(state);

    default:
      break;
  }

  if (!item) return state;
  const { card } = state;

  switch (action.type) {
    case 'PEEK_SOUND': {
      if (item.kind !== 'say') return state;
      const reveal: RevealLevel = card.reveal === 'hidden' ? 'sound' : card.reveal;
      return {
        ...state,
        card: {
          ...card,
          reveal,
          peeked: true,
          pendingTry: null,
        },
      };
    }

    case 'PEEK_FULL': {
      if (item.kind !== 'say') return state;
      return {
        ...state,
        card: {
          ...card,
          reveal: 'full',
          peeked: true,
          pendingTry: null,
        },
      };
    }

    case 'HEAR_IT': {
      const transientAudioError =
        card.feedback.key === 'noSound' ||
        card.feedback.key === 'noSoundOffline' ||
        card.feedback.key === 'noSoundLimit' ||
        card.feedback.key === 'tapHearToListen' ||
        card.feedback.key === 'missingKey';
      return {
        ...state,
        card: {
          ...card,
          audioBusy: true,
          pendingTry: null,
          requestSlowReplay: false,
          ...(transientAudioError
            ? { feedback: { key: item.kind === 'catch' ? 'catchPrompt' : 'recallPrompt' } }
            : {}),
        },
      };
    }

    case 'HEAR_STARTED': {
      if (item.kind === 'say') {
        const alreadyResolved = card.outcome !== null || card.through;
        return {
          ...state,
          card: {
            ...card,
            heardOnce: true,
            reveal: 'full',
            peeked: alreadyResolved ? card.peeked : true,
            pendingTry: null,
            requestSlowReplay: false,
          },
        };
      }
      // `catch`: keep target script/sound hidden until answered.
      // Slow user-initiated replay before answering counts as peeking.
      const userSlowPeek = Boolean(action.slow && action.userInitiated && !card.catchAnswered);
      return {
        ...state,
        card: {
          ...card,
          heardOnce: true,
          peeked: card.peeked || userSlowPeek,
          pendingTry: null,
          requestSlowReplay: false,
        },
      };
    }

    case 'HEAR_FINISHED': {
      if (!card.audioBusy) return state;
      return {
        ...state,
        card: {
          ...card,
          audioBusy: false,
        },
      };
    }

    case 'HEAD_CHECK_START': {
      if (item.kind !== 'say') return state;
      return {
        ...state,
        card: {
          ...card,
          reveal: 'full',
          peeked: true,
          awaitingSelfCheck: 'head',
          feedback: { key: 'headCheck' },
          pendingTry: null,
        },
      };
    }

    case 'RESOLVE_SELF_CHECK': {
      if (item.kind !== 'say' || !card.awaitingSelfCheck) return state;
      const checkKind = card.awaitingSelfCheck;
      const mocked = checkKind === 'noise' ? card.lastEvalMocked : false;

      if (action.gotIt) {
        const isHead = checkKind === 'head';
        // Both 'head' and noisy 'noise' confirmations map to 'peeked', never 'alone'.
        // Silent mental checks NEVER earn `#0A2BD6` blue (`earnedBlue: false`).
        const pendingTry: TryOutcome = {
          lineId: item.line.id,
          skill: 'say',
          how: 'peeked',
          where: 'practice',
          hitWords: isHead ? [] : (action.nativeWords ?? []),
          ...(isHead ? { earnedBlue: false } : {}),
          mocked,
        };
        const marks =
          !isHead && (action.soundPartsCount ?? 0) > 0
            ? Array.from({ length: action.soundPartsCount! }, () => ({ hit: true }))
            : null;
        return {
          ...state,
          results: { ...state.results, [item.line.id]: 'through' },
          card: {
            ...card,
            reveal: 'full',
            awaitingSelfCheck: null,
            through: true,
            outcome: 'through',
            sayLabel: 'sayAgain',
            marks,
            feedback: { key: isHead ? 'notedTryAloud' : 'cameThrough' },
            pendingTry,
            lastTranscript: null,
          },
        };
      }

      const pendingTry: TryOutcome = {
        lineId: item.line.id,
        skill: 'say',
        how: 'missed',
        where: 'practice',
        hitWords: [],
        mocked,
      };
      return {
        ...state,
        results: { ...state.results, [item.line.id]: 'missed' },
        card: {
          ...card,
          reveal: 'full',
          awaitingSelfCheck: null,
          through: false,
          outcome: 'missed',
          misses: card.misses + 1,
          sayLabel: 'tryAgain',
          marks: null,
          feedback: { key: 'notYet' },
          pendingTry,
          lastTranscript: null,
        },
      };
    }

    case 'APPLY_SILENCE': {
      return {
        ...state,
        card: {
          ...card,
          marks: card.marks?.map(({ hit }) => ({ hit })) ?? null,
          feedback: { key: 'heardNothing' },
          sayLabel: 'tryAgain',
          pendingTry: null,
          lastTranscript: null,
        },
      };
    }

    case 'APPLY_EVAL': {
      if (item.kind !== 'say') return state;
      if (!wordKey(action.spokenTranscript)) {
        return {
          ...state,
          card: {
            ...card,
            marks: card.marks?.map(({ hit }) => ({ hit })) ?? null,
            feedback: { key: 'heardNothing' },
            sayLabel: 'tryAgain',
            pendingTry: null,
          },
        };
      }

      const parts = action.parts ?? [];
      const prob = typeof action.masteryProbability === 'number' ? action.masteryProbability : undefined;
      const mocked = Boolean(action.mocked);

      const isMastered =
        action.verdict === 'mastered' ||
        action.cameThrough === true ||
        (prob !== undefined &&
          prob >= 0.7 &&
          action.verdict !== 'uncertain' &&
          action.verdict !== 'keep_practicing');
      const isUncertain =
        !isMastered &&
        (action.verdict === 'uncertain' ||
          (action.cameThrough !== true && prob !== undefined && prob >= 0.5 && prob < 0.7));

      if (isMastered) {
        const how: TryHow = card.peeked ? 'peeked' : 'alone';
        const hitWords =
          parts.length > 0 ? parts.filter((p) => p.hit).map((p) => p.target) : action.nativeWords;
        const pendingTry: TryOutcome = {
          lineId: item.line.id,
          skill: 'say',
          how,
          where: 'practice',
          hitWords: hitWords.length > 0 ? hitWords : action.nativeWords,
          mocked,
        };
        return {
          ...state,
          results: { ...state.results, [item.line.id]: 'through' },
          card: {
            ...card,
            reveal: 'full',
            awaitingSelfCheck: null,
            through: true,
            outcome: 'through',
            sayLabel: 'sayAgain',
            marks: action.soundParts.map(() => ({ hit: true })),
            feedback: { key: card.peeked ? 'cameThrough' : 'recalledAlone' },
            pendingTry,
            lastEvalMocked: mocked,
            lastVerdict: action.verdict ?? 'mastered',
            lastProbability: prob ?? null,
            lastTranscript: action.spokenTranscript,
          },
        };
      }

      if (isUncertain) {
        return {
          ...state,
          card: {
            ...card,
            reveal: 'full',
            awaitingSelfCheck: 'noise',
            through: false,
            marks: null,
            feedback: { key: 'uncertainAsk' },
            pendingTry: null,
            lastEvalMocked: mocked,
            lastVerdict: action.verdict ?? 'uncertain',
            lastProbability: prob ?? null,
            lastTranscript: action.spokenTranscript,
          },
        };
      }

      // Part missed (< 0.50 / 'keep_practicing')
      const missedIdx = parts.findIndex((p) => !p.hit);
      const paired = action.soundParts.length === action.nativeWords.length;
      const wordByWord = paired && parts.length === action.soundParts.length && missedIdx >= 0;
      const fallbackSound = action.sound ?? action.soundParts.join(' ');
      const wanted = bare(
        wordByWord
          ? action.soundParts[missedIdx]
          : missedIdx >= 0
            ? soundFor(parts[missedIdx].target, action.languageCode, action.userLanguage)
            : fallbackSound
      );
      const heardRaw =
        missedIdx >= 0 && parts[missedIdx].heard
          ? bare(soundFor(parts[missedIdx].heard!, action.languageCode, action.userLanguage))
          : '';
      const off = heardRaw.toLowerCase() === wanted.toLowerCase() ? '' : heardRaw;

      const marks: WordMark[] = action.soundParts.map((_, i) => ({
        hit: wordByWord && Boolean(parts[i]?.hit),
        off: wordByWord && i === missedIdx && off ? off : undefined,
      }));
      const hitWords = missedIdx < 0 ? [] : parts.filter((p) => p.hit).map((p) => p.target);
      const feedback: FeedbackNotice =
        parts.length > 1 && parts.every((p) => !p.hit)
          ? { key: 'otherLine' }
          : off
            ? { key: 'missed', args: [off, wanted] }
            : { key: 'missedPart', args: [wanted] };

      const pendingTry: TryOutcome = {
        lineId: item.line.id,
        skill: 'say',
        how: 'missed',
        where: 'practice',
        hitWords,
        mocked,
      };
      return {
        ...state,
        results: { ...state.results, [item.line.id]: 'missed' },
        card: {
          ...card,
          reveal: 'full',
          peeked: true,
          awaitingSelfCheck: null,
          through: false,
          outcome: 'missed',
          misses: card.misses + 1,
          sayLabel: 'tryAgain',
          marks,
          feedback,
          pendingTry,
          lastEvalMocked: mocked,
          lastVerdict: action.verdict ?? 'keep_practicing',
          lastProbability: prob ?? null,
          lastTranscript: action.spokenTranscript,
        },
      };
    }

    case 'PICK_CHOICE': {
      if (item.kind !== 'catch' || card.catchAnswered) return state;
      if (action.index < 0 || action.index > 2) return state;
      if (card.wrongIndices.includes(action.index)) return state;
      const mocked = Boolean(action.mocked);

      if (action.index === item.correctIndex) {
        const firstTry = card.wrongIndices.length === 0;
        const how: TryHow = card.peeked ? 'peeked' : 'alone';
        const pendingTry: TryOutcome | null = firstTry
          ? {
              lineId: item.line.id,
              skill: 'catch',
              how,
              where: 'practice',
              hitWords: [],
              mocked,
            }
          : null;
        return {
          ...state,
          results: {
            ...state.results,
            [item.line.id]: firstTry ? 'through' : 'missed',
          },
          card: {
            ...card,
            reveal: 'full',
            catchAnswered: true,
            pickedIndex: action.index,
            through: firstTry,
            outcome: firstTry ? 'through' : 'missed',
            requestSlowReplay: false,
            feedback: { key: 'catchRight' },
            pendingTry,
          },
        };
      }

      // Wrong choice: mark dashed underline, trigger slow replay (`0.82`), record `missed` once.
      const wrongIndices = [...card.wrongIndices, action.index];
      const shouldRecordMiss = !card.catchRecordedMiss;
      const pendingTry: TryOutcome | null = shouldRecordMiss
        ? {
            lineId: item.line.id,
            skill: 'catch',
            how: 'missed',
            where: 'practice',
            hitWords: [],
            mocked,
          }
        : null;
      return {
        ...state,
        results: shouldRecordMiss ? { ...state.results, [item.line.id]: 'missed' } : state.results,
        card: {
          ...card,
          pickedIndex: action.index,
          wrongIndices,
          catchRecordedMiss: true,
          outcome: 'missed',
          misses: card.misses + 1,
          requestSlowReplay: true,
          feedback: { key: 'catchWrong' },
          pendingTry,
        },
      };
    }

    case 'AUDIO_UNAVAILABLE_OFFLINE': {
      if (item.kind !== 'catch' || card.catchAnswered) return state;
      return advanceSession(
        {
          ...state,
          card: {
            ...card,
            shouldSkipOffline: true,
            pendingTry: null,
            requestSlowReplay: false,
          },
        },
        state.results,
        [...state.skippedItemIds, item.id]
      );
    }

    default:
      return state;
  }
}
