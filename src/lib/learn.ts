import type {
  Bi,
  BridgeTurn,
  Diary,
  LanguageCode,
  Line,
  MasteryStage,
  SkillKind,
  TryRecord,
} from '@/types';
import { ANYONE, STARTERS } from '@/lib/content/starters';
import { soundFor } from '@/lib/script';
import { BI_KEYS, hasAnyBi, READER_LANGUAGES } from '@/lib/i18n/languages';
import { numbersIn } from '@/lib/sarvam/numbers';
import {
  allLineKeys,
  chatLines,
  effectivePersonIds,
  isHeardWith,
  lineKey,
  type ChatRecord,
} from '@/lib/storage/sartha';

/*
 * General spaced learning engine (`src/lib/learn.ts`).
 *
 * 100% pure functions over `(diary: Diary, nowMs: number)`.
 * Zero dependency on any scripted situation file: works identically for any role,
 * any custom topic, and all 10 Indian languages.
 */

export const DAY_MS = 86_400_000;
/** India Standard Time (`Asia/Kolkata`, fixed UTC+05:30, no DST). */
export const IST_OFFSET_MS = 5.5 * 3_600_000;
export const INTERVAL_DAYS = [0, 1, 3, 7, 21, 60] as const;
export const RUSTY_GRACE_DAYS = 14;
export const UNSETTLED_CAP_THRESHOLD = 6;
export const AUTO_KEEP_CAP_WHEN_UNSETTLED = 2;

/** Calendar date (`YYYY-MM-DD`) in `Asia/Kolkata` (`UTC+05:30`). */
export function dayBucket(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (Number.isNaN(ms)) return '';
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export interface LineSkillStatus {
  stage: MasteryStage;
  rung: number;
  dueAtMs: number;
  isDue: boolean;
  lastTry?: TryRecord;
  aloneDays: number;
}

function isRealTry(t: TryRecord): boolean {
  const raw = t as TryRecord & { mocked?: boolean; isSample?: boolean; isSimulated?: boolean };
  return !raw.mocked && !raw.isSample && !raw.isSimulated;
}

/** Matching append-only TryRecords for a line (including any preserved aliases) and skill, ordered chronologically. */
export function triesForLine(diary: Diary, line: Pick<Line, 'id' | 'nativeScript' | 'aliases'>, skill: SkillKind): TryRecord[] {
  const keys = new Set(allLineKeys(line));
  return (diary.tries ?? [])
    .filter((t) => t.skill === skill && isRealTry(t) && (keys.has(t.lineKey) || t.lineId === line.id))
    .map((t, idx) => ({ t, idx, ms: Date.parse(t.at) || 0 }))
    .sort((a, b) => a.ms - b.ms || a.idx - b.idx)
    .map(({ t }) => t);
}

/**
 * Derives `MasteryStage`, spaced interval ladder `rung` (`0..5`), and `dueAtMs` purely from `diary.tries`.
 *
 * - `'new'`: 0 tries
 * - `'getting_there'`: >= 1 try, < 2 distinct IST days with `how === 'alone'`
 * - `'known'`: >= 2 distinct IST days with `how === 'alone'` AND `nowMs <= dueAtMs + 14d`
 * - `'rusty'`: >= 2 distinct IST days with `how === 'alone'` AND `nowMs > dueAtMs + 14d`
 */
export function lineSkillStatus(
  diary: Diary,
  line: Pick<Line, 'id' | 'nativeScript' | 'aliases' | 'createdAt'>,
  skill: SkillKind,
  nowMs = Date.now()
): LineSkillStatus {
  const tries = triesForLine(diary, line, skill);
  if (tries.length === 0) {
    const createdMs = Date.parse(line.createdAt) || 0;
    return {
      stage: 'new',
      rung: 0,
      dueAtMs: createdMs,
      isDue: true,
      aloneDays: 0,
    };
  }

  let rung = 0;
  let dueAtMs = 0;
  let lastAloneBucket: string | null = null;
  const aloneDaySet = new Set<string>();

  for (const tr of tries) {
    const atMs = Date.parse(tr.at) || 0;
    const bucket = dayBucket(atMs);
    if (tr.how === 'alone') {
      if (bucket) aloneDaySet.add(bucket);
      if (lastAloneBucket === null || bucket !== lastAloneBucket) {
        rung = Math.min(rung + 1, INTERVAL_DAYS.length - 1);
        lastAloneBucket = bucket;
      }
      dueAtMs = atMs + Math.max(1, INTERVAL_DAYS[rung]) * DAY_MS;
    } else if (tr.how === 'peeked') {
      dueAtMs = atMs + Math.max(1, INTERVAL_DAYS[rung]) * DAY_MS;
    } else {
      rung = Math.max(0, rung - 1);
      dueAtMs = atMs;
    }
  }

  const aloneDays = aloneDaySet.size;
  const lastTry = tries[tries.length - 1];
  const isDue = nowMs >= dueAtMs;

  let stage: MasteryStage;
  if (aloneDays < 2) {
    stage = 'getting_there';
  } else if (nowMs > dueAtMs + RUSTY_GRACE_DAYS * DAY_MS) {
    stage = 'rusty';
  } else {
    stage = 'known';
  }

  return {
    stage,
    rung,
    dueAtMs,
    isDue,
    lastTry,
    aloneDays,
  };
}

/**
 * Said alone on one day and not due again yet: it counts, and the next alone day (tomorrow or later) makes it
 * `known`. Wording only; the rules above are unchanged.
 */
export const saidOnceWaiting = (status: LineSkillStatus): boolean =>
  status.stage === 'getting_there' && status.aloneDays >= 1 && !status.isDue;

export interface PersonLearningSummary {
  youCanSay: Line[];
  youCanCatch: Line[];
  nextUp: Line[];
  selfTurnRatio: {
    selfTurns: number;
    totalUserTurns: number;
  };
}

function hasRealAloneWithPerson(diary: Diary, line: Line, personId: string): boolean {
  if (!isHeardWith(line, personId) && line.source !== 'self') {
    // Also check real encounters directly in case line was spoken there.
    const keys = new Set(allLineKeys(line));
    const spokenInPersonEncounter = (diary.encounters ?? []).some(
      (e) =>
        !e.isSimulated &&
        e.personId === personId &&
        e.turns.some(
          (t) =>
            !t.superseded &&
            t.speaker === 'user' &&
            (t.selfSpokenLocal || lineKey(t.originalText) === lineKey(t.nativeScript)) &&
            keys.has(lineKey(t.nativeScript))
        )
    );
    if (!spokenInPersonEncounter) return false;
  }
  const tries = triesForLine(diary, line, 'say');
  return tries.some((t) => t.where === 'real' && t.how === 'alone');
}

export function personSummary(diary: Diary, personId: string, nowMs = Date.now()): PersonLearningSummary {
  const activeLines = (diary.lines ?? []).filter((l) => !l.deletedAt && effectivePersonIds(l).includes(personId));

  const youCanSay: Line[] = [];
  const youCanCatch: Line[] = [];
  const candidates: Array<{ line: Line; priority: number }> = [];

  for (const line of activeLines) {
    const skill: SkillKind = line.who === 'you' ? 'say' : 'catch';
    const status = lineSkillStatus(diary, line, skill, nowMs);
    if (line.who === 'you') {
      const canSay = status.stage === 'known' || hasRealAloneWithPerson(diary, line, personId);
      if (canSay && status.stage !== 'rusty') {
        youCanSay.push(line);
      }
    } else if (status.stage === 'known') {
      youCanCatch.push(line);
    }

    if (status.stage !== 'known') {
      // Lower number = higher priority in Next Up
      const priority =
        status.stage === 'rusty'
          ? 0
          : status.stage === 'getting_there' && status.isDue
            ? 1
            : isHeardWith(line, personId)
              ? 2
              : status.stage === 'getting_there'
                ? 3
                : 4;
      candidates.push({ line, priority });
    }
  }

  const nextUp = candidates
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 3)
    .map((c) => c.line);

  const recentRealEncounters = (diary.encounters ?? [])
    .filter((e) => !e.isSimulated && e.personId === personId && e.turns?.length > 0)
    .sort((a, b) => (b.endedAt ?? b.startedAt).localeCompare(a.endedAt ?? a.startedAt))
    .slice(0, 3);

  let selfTurns = 0;
  let totalUserTurns = 0;
  for (const enc of recentRealEncounters) {
    for (const turn of enc.turns) {
      if (turn.superseded || turn.speaker !== 'user') continue;
      totalUserTurns += 1;
      if (turn.selfSpokenLocal || (turn.originalText.trim() && lineKey(turn.originalText) === lineKey(turn.nativeScript))) {
        selfTurns += 1;
      }
    }
  }

  return {
    youCanSay,
    youCanCatch,
    nextUp,
    selfTurnRatio: { selfTurns, totalUserTurns },
  };
}

/* ---- deterministic Catch-it distractors & 10-language Price-by-ear ---- */

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function meaningSignature(m: Bi): string {
  return BI_KEYS.map((k) => (m[k] ?? '').trim().toLowerCase()).join('|');
}

function hasAnyMeaning(m: Bi): boolean {
  return hasAnyBi(m);
}

/** "₹15 (Fifteen rupees)" for every reader: English and Hindi as written, the rest from the price in that language. */
function priceMeaning(spec: SpokenPriceSpec): Bi {
  const out: Bi = { en: spec.en, hi: spec.hi };
  for (const reader of READER_LANGUAGES) {
    if (reader.key === 'en' || reader.key === 'hi') continue;
    out[reader.key] = `₹${spec.amount} (${spec.byLang[reader.code as LanguageCode]})`;
  }
  return out;
}

/**
 * Builds 3 deterministic meaning options (`Bi[3]`) + `correctIndex` (`0..2`) for a `catch` listening item.
 * Returns `null` if fewer than 3 distinct meanings can be formed (`F4`: hide an exercise that can't be fair).
 */
export function buildCatchChoices(
  diary: Diary,
  targetLine: Pick<Line, 'id' | 'personId' | 'personIds' | 'nativeScript' | 'meaning'>,
  seedExtra = ''
): { choices: [Bi, Bi, Bi]; correctIndex: number } | null {
  if (!hasAnyMeaning(targetLine.meaning)) return null;

  const targetEn = (targetLine.meaning.en ?? '').trim().toLowerCase();
  const targetHi = (targetLine.meaning.hi ?? '').trim().toLowerCase();
  const seenEn = new Set<string>(targetEn ? [targetEn] : []);
  const seenHi = new Set<string>(targetHi ? [targetHi] : []);
  const seenSig = new Set<string>([meaningSignature(targetLine.meaning)]);

  const personIds = new Set(effectivePersonIds(targetLine));
  const active = (diary.lines ?? []).filter((l) => !l.deletedAt && hasAnyMeaning(l.meaning));

  const samePersonThem = active.filter(
    (l) => l.who === 'them' && l.id !== targetLine.id && effectivePersonIds(l).some((id) => personIds.has(id))
  );
  const cityThem = active.filter((l) => l.who === 'them' && l.id !== targetLine.id);
  const starterThem = STARTERS[diary.languageCode]
    .flatMap((p) => p.lines)
    .filter((l) => l.who === 'them')
    .map((l) => l.meaning);
  const fallbackPool = [
    ...STARTERS[diary.languageCode].flatMap((p) => p.lines).map((l) => l.meaning),
    ...ANYONE[diary.languageCode].map((l) => l.meaning),
  ];

  const rawPool: Bi[] = [
    ...samePersonThem.map((l) => l.meaning),
    ...cityThem.map((l) => l.meaning),
    ...starterThem,
    ...fallbackPool,
  ];

  const uniqueDistractors: Bi[] = [];
  for (const candidate of rawPool) {
    if (!hasAnyMeaning(candidate)) continue;
    const sig = meaningSignature(candidate);
    const en = (candidate.en ?? '').trim().toLowerCase();
    const hi = (candidate.hi ?? '').trim().toLowerCase();
    if (seenSig.has(sig)) continue;
    if (en && seenEn.has(en)) continue;
    if (hi && seenHi.has(hi)) continue;
    seenSig.add(sig);
    if (en) seenEn.add(en);
    if (hi) seenHi.add(hi);
    uniqueDistractors.push(candidate);
  }

  if (uniqueDistractors.length < 2) return null;

  const seed = hashSeed(`${targetLine.id}|${targetLine.nativeScript}|${seedExtra}`);
  const firstIdx = seed % Math.min(uniqueDistractors.length, 6);
  let secondIdx = ((seed >>> 3) + 1) % Math.min(uniqueDistractors.length, 6);
  if (secondIdx === firstIdx) {
    secondIdx = (firstIdx + 1) % uniqueDistractors.length;
  }
  const d1 = uniqueDistractors[firstIdx];
  const d2 = uniqueDistractors[secondIdx];
  const correctIndex = (seed >>> 7) % 3;

  const out: Bi[] = [d1, d2];
  out.splice(correctIndex, 0, targetLine.meaning);
  return {
    choices: [out[0], out[1], out[2]],
    correctIndex,
  };
}

interface SpokenPriceSpec {
  amount: number;
  en: string;
  hi: string;
  byLang: Record<LanguageCode, string>;
}

const SPOKEN_PRICES: readonly SpokenPriceSpec[] = [
  {
    amount: 15,
    en: '₹15 (Fifteen rupees)',
    hi: '₹15 (पंद्रह रुपये)',
    byLang: {
      'kn-IN': 'ಹದಿನೈದು ರೂಪಾಯಿ',
      'ta-IN': 'பதினஞ்சு ரூபா',
      'mr-IN': 'पंधरा रुपये',
      'te-IN': 'పదిహేను రూపాయలు',
      'hi-IN': 'पंद्रह रुपये',
      'bn-IN': 'পনেরো টাকা',
      'ml-IN': 'പതിനഞ്ച് രൂപ',
      'gu-IN': 'પંદર રૂપિયા',
      'pa-IN': 'ਪੰਦਰਾਂ ਰੁਪਏ',
      'od-IN': 'ପନ୍ଦର ଟଙ୍କା',
    },
  },
  {
    amount: 20,
    en: '₹20 (Twenty rupees)',
    hi: '₹20 (बीस रुपये)',
    byLang: {
      'kn-IN': 'ಇಪ್ಪತ್ತು ರೂಪಾಯಿ',
      'ta-IN': 'இருபது ரூபா',
      'mr-IN': 'वीस रुपये',
      'te-IN': 'ఇరవై రూపాయలు',
      'hi-IN': 'बीस रुपये',
      'bn-IN': 'কুড়ি টাকা',
      'ml-IN': 'ഇരുപത് രൂപ',
      'gu-IN': 'વીસ રૂપિયા',
      'pa-IN': 'ਵੀਹ ਰੁਪਏ',
      'od-IN': 'କୋଡ଼ିଏ ଟଙ୍କା',
    },
  },
  {
    amount: 30,
    en: '₹30 (Thirty rupees)',
    hi: '₹30 (तीस रुपये)',
    byLang: {
      'kn-IN': 'ಮೂವತ್ತು ರೂಪಾಯಿ',
      'ta-IN': 'முப்பது ரூபா',
      'mr-IN': 'तीस रुपये',
      'te-IN': 'ముప్పై రూపాయలు',
      'hi-IN': 'तीस रुपये',
      'bn-IN': 'ত্রিশ টাকা',
      'ml-IN': 'മുപ്പത് രൂപ',
      'gu-IN': 'ત્રીસ રૂપિયા',
      'pa-IN': 'ਤੀਹ ਰੁਪਏ',
      'od-IN': 'ତିରିଶ ଟଙ୍କା',
    },
  },
  {
    amount: 50,
    en: '₹50 (Fifty rupees)',
    hi: '₹50 (पचास रुपये)',
    byLang: {
      'kn-IN': 'ಐವತ್ತು ರೂಪಾಯಿ',
      'ta-IN': 'ஐம்பது ரூபா',
      'mr-IN': 'पन्नास रुपये',
      'te-IN': 'యాభై రూపాయలు',
      'hi-IN': 'पचास रुपये',
      'bn-IN': 'পঞ্চাশ টাকা',
      'ml-IN': 'അമ്പത് രൂപ',
      'gu-IN': 'પચાસ રૂપિયા',
      'pa-IN': 'ਪੰਜਾਹ ਰੁਪਏ',
      'od-IN': 'ପଚାଶ ଟଙ୍କା',
    },
  },
  {
    amount: 100,
    en: '₹100 (One hundred rupees)',
    hi: '₹100 (सौ रुपये)',
    byLang: {
      'kn-IN': 'ನೂರು ರೂಪಾಯಿ',
      'ta-IN': 'நூறு ரூபா',
      'mr-IN': 'शंभर रुपये',
      'te-IN': 'వంద రూపాయలు',
      'hi-IN': 'सौ रुपये',
      'bn-IN': 'একশো টাকা',
      'ml-IN': 'നൂറ് രൂപ',
      'gu-IN': 'સો રૂપિયા',
      'pa-IN': 'ਸੌ ਰੁਪਏ',
      'od-IN': 'ଶହେ ଟଙ୍କା',
    },
  },
];

export type PracticeQueueMode = 'person' | 'before_you_go' | 'tonight';

export interface PracticeItem {
  id: string;
  kind: SkillKind;
  line: Line;
  personId: string;
  status: LineSkillStatus;
  /** Present on `catch` items: 3 deterministic meaning options + index of right option (`0..2`). */
  choices?: [Bi, Bi, Bi];
  correctIndex?: number;
  /** True when dynamically synthesized for Tonight's Price-by-ear listening item. */
  isPriceItem?: boolean;
}

export interface BuildPracticeQueueOptions {
  mode: PracticeQueueMode;
  personId?: string;
  lineId?: string;
  /** Defaults to `true`. When `false` (offline), `catch` items are included only if `hasCachedAudio(nativeScript)` is true. */
  online?: boolean;
  hasCachedAudio?: (nativeScript: string) => boolean;
}

function makePricePracticeItem(
  diary: Diary,
  personId: string,
  canPlayAudio: (nativeScript: string) => boolean,
  nowMs: number,
  excludedKeys: ReadonlySet<string> = new Set()
): PracticeItem | null {
  const bucket = dayBucket(nowMs);
  const seed = hashSeed(`${diary.id}|price|${bucket}`);
  const ordered = SPOKEN_PRICES.map((_, i) => SPOKEN_PRICES[(seed + i) % SPOKEN_PRICES.length]);
  const chosen =
    ordered.find(
      (spec) =>
        !excludedKeys.has(lineKey(spec.byLang[diary.languageCode])) && canPlayAudio(spec.byLang[diary.languageCode])
    ) ?? ordered.find((spec) => canPlayAudio(spec.byLang[diary.languageCode]));
  if (!chosen) return null;

  const nativeScript = chosen.byLang[diary.languageCode];
  const distractors = SPOKEN_PRICES.filter((p) => p.amount !== chosen.amount);
  const d1 = distractors[seed % distractors.length];
  const d2 = distractors[((seed >>> 2) + 1) % distractors.length];
  const second = d2.amount === d1.amount ? distractors[(distractors.indexOf(d1) + 1) % distractors.length] : d2;

  const correctMeaning: Bi = priceMeaning(chosen);
  const opts: Bi[] = [priceMeaning(d1), priceMeaning(second)];
  const correctIndex = (seed >>> 5) % 3;
  opts.splice(correctIndex, 0, correctMeaning);

  // Reuse an existing line id if this exact price line exists in diary.lines, else create a deterministic virtual line id.
  const existing = (diary.lines ?? []).find(
    (l) => !l.deletedAt && l.who === 'them' && lineKey(l.nativeScript) === lineKey(nativeScript)
  );
  const line: Line = existing ?? {
    id: `price-${diary.languageCode}-${chosen.amount}`,
    personId,
    personIds: [personId],
    who: 'them',
    nativeScript,
    sound: {
      en: soundFor(nativeScript, diary.languageCode, 'en-IN'),
      hi: soundFor(nativeScript, diary.languageCode, 'hi-IN'),
    },
    meaning: correctMeaning,
    state: 'not_tried',
    source: 'starter',
    createdAt: diary.createdAt,
  };
  const status = lineSkillStatus(diary, line, 'catch', nowMs);

  return {
    id: `item-${line.id}`,
    kind: 'catch',
    line,
    personId,
    status,
    choices: [opts[0], opts[1], opts[2]],
    correctIndex,
    isPriceItem: true,
  };
}

/**
 * Builds the ordered practice queue for `'person'`, `'before_you_go'`, or `'tonight'`.
 */
export function buildPracticeQueue(
  diary: Diary,
  opts: BuildPracticeQueueOptions,
  nowMs = Date.now()
): PracticeItem[] {
  const online = opts.online ?? true;
  const canPlayAudio = (nativeScript: string) => online || Boolean(opts.hasCachedAudio?.(nativeScript));
  const bucket = dayBucket(nowMs);
  const activeLines = (diary.lines ?? []).filter((l) => !l.deletedAt);
  const fallbackPersonId = opts.personId ?? diary.people?.find((p) => !p.forgottenAt)?.id ?? diary.people?.[0]?.id ?? '';

  const toItem = (line: Line, preferredPersonId?: string): PracticeItem | null => {
    const kind: SkillKind = line.who === 'you' ? 'say' : 'catch';
    const personIds = effectivePersonIds(line);
    const personId =
      preferredPersonId && personIds.includes(preferredPersonId) ? preferredPersonId : (personIds[0] ?? fallbackPersonId);
    const status = lineSkillStatus(diary, line, kind, nowMs);

    if (kind === 'catch') {
      if (!canPlayAudio(line.nativeScript)) return null;
      const built = buildCatchChoices(diary, line, bucket);
      if (!built) return null;
      return {
        id: `item-${line.id}`,
        kind: 'catch',
        line,
        personId,
        status,
        choices: built.choices,
        correctIndex: built.correctIndex,
      };
    }

    if (!hasAnyBi(line.meaning)) return null;
    return {
      id: `item-${line.id}`,
      kind: 'say',
      line,
      personId,
      status,
    };
  };

  const priorityOf = (item: PracticeItem, personId?: string): number => {
    const { stage, isDue, lastTry } = item.status;
    if (lastTry?.how === 'missed') return 0;
    if (stage === 'rusty') return 1;
    if (stage === 'getting_there' && isDue) return 2;
    if (personId && isHeardWith(item.line, personId) && stage === 'new') return 3;
    if (item.line.heardAt && stage === 'new') return 4;
    if (stage === 'new') return 5;
    if (isDue) return 6;
    return 7;
  };

  if (opts.mode === 'before_you_go') {
    const pid = opts.personId ?? fallbackPersonId;
    const personLines = activeLines.filter((l) => effectivePersonIds(l).includes(pid));
    const catchCandidates = personLines
      .filter((l) => l.who === 'them')
      .map((l) => toItem(l, pid))
      .filter((x): x is PracticeItem => x !== null)
      .sort((a, b) => priorityOf(a, pid) - priorityOf(b, pid));
    const sayCandidates = personLines
      .filter((l) => l.who === 'you')
      .map((l) => toItem(l, pid))
      .filter((x): x is PracticeItem => x !== null)
      .sort((a, b) => priorityOf(a, pid) - priorityOf(b, pid));

    const queue: PracticeItem[] = [];
    if (catchCandidates[0]) queue.push(catchCandidates[0]);
    for (const item of sayCandidates) {
      if (queue.length >= 3) break;
      queue.push(item);
    }
    return queue;
  }

  if (opts.mode === 'tonight') {
    const peopleOrder = new Map<string, number>();
    (diary.people ?? [])
      .filter((p) => !p.forgottenAt)
      .map((p, idx) => ({ p, idx }))
      .sort((a, b) => (b.p.lastTalkedAt ?? '').localeCompare(a.p.lastTalkedAt ?? '') || a.idx - b.idx)
      .forEach(({ p }, rank) => peopleOrder.set(p.id, rank));

    const allItems = activeLines
      .map((l) => {
        const bestPerson = [...effectivePersonIds(l)].sort(
          (a, b) => (peopleOrder.get(a) ?? 999) - (peopleOrder.get(b) ?? 999)
        )[0];
        return toItem(l, bestPerson);
      })
      .filter((x): x is PracticeItem => x !== null);

    const usedIds = new Set<string>();
    const queue: PracticeItem[] = [];
    const push = (item: PracticeItem) => {
      if (usedIds.has(item.line.id)) return;
      usedIds.add(item.line.id);
      queue.push(item);
    };

    // (1) Up to 2 lines kept or missed today (IST)
    const todayItems = allItems
      .filter(
        (item) =>
          (item.line.heardAt && dayBucket(item.line.heardAt) === bucket) ||
          (item.status.lastTry?.how === 'missed' && dayBucket(item.status.lastTry.at) === bucket)
      )
      .sort((a, b) => priorityOf(a) - priorityOf(b));
    for (const item of todayItems.slice(0, 2)) push(item);

    const pricePersonId = [...peopleOrder.keys()][0] ?? fallbackPersonId;
    const canHavePrice = Boolean(pricePersonId && makePricePracticeItem(diary, pricePersonId, canPlayAudio, nowMs));
    const maxRegular = canHavePrice ? 5 : 6;

    // (2) Due 'say' and 'catch' lines ordered by priority then most-recently-talked Person
    const dueItems = allItems
      .filter(
        (item) =>
          !usedIds.has(item.line.id) &&
          ((item.status.stage !== 'known' &&
            (item.status.stage !== 'new' || Boolean(item.line.heardAt) || Boolean(item.line.situation))) ||
            item.status.isDue)
      )
      .sort((a, b) => {
        const pDiff = priorityOf(a) - priorityOf(b);
        if (pDiff !== 0) return pDiff;
        return (peopleOrder.get(a.personId) ?? 999) - (peopleOrder.get(b.personId) ?? 999);
      });

    for (const item of dueItems) {
      if (queue.length >= maxRegular) break;
      push(item);
    }

    // If still empty (fresh city before any talks), offer top 3 starter items so Tonight always works cleanly if opened
    if (queue.length === 0) {
      for (const item of allItems.slice(0, Math.min(3, maxRegular))) push(item);
    }

    // (3) 1 dynamic Price-by-ear item (guaranteed distinct from already queued lines)
    if (pricePersonId && queue.length < 6) {
      const excluded = new Set(queue.map((q) => lineKey(q.line.nativeScript)));
      const priceItem = makePricePracticeItem(diary, pricePersonId, canPlayAudio, nowMs, excluded);
      if (priceItem && !usedIds.has(priceItem.line.id)) {
        queue.push(priceItem);
      }
    }

    return queue.slice(0, 6);
  }

  // mode === 'person'
  const pid = opts.personId ?? fallbackPersonId;
  const person = diary.people?.find((p) => p.id === pid);
  const personLines = activeLines.filter((l) => effectivePersonIds(l).includes(pid));

  if (opts.lineId) {
    const pinned = activeLines.find((l) => l.id === opts.lineId);
    if (pinned) {
      const pinnedItem = toItem(pinned, pid);
      // Forgotten person or explicit single-line tap on a `them` line: focus on that item (plus due person items if active)
      if (person?.forgottenAt) {
        return pinnedItem ? [pinnedItem] : [];
      }
      const others = personLines
        .filter((l) => l.id !== pinned.id)
        .map((l) => toItem(l, pid))
        .filter((x): x is PracticeItem => x !== null)
        .sort((a, b) => priorityOf(a, pid) - priorityOf(b, pid));
      return [...(pinnedItem ? [pinnedItem] : []), ...others].slice(0, 6);
    }
  }

  if (person?.forgottenAt) return [];

  const sayItems = personLines
    .filter((l) => l.who === 'you')
    .map((l) => toItem(l, pid))
    .filter((x): x is PracticeItem => x !== null)
    .sort((a, b) => priorityOf(a, pid) - priorityOf(b, pid));
  const catchItems = personLines
    .filter((l) => l.who === 'them')
    .map((l) => toItem(l, pid))
    .filter((x): x is PracticeItem => x !== null)
    .sort((a, b) => priorityOf(a, pid) - priorityOf(b, pid));

  // Interleave predominantly `say` recall items with up to 2 `catch` listening replies
  const mixed: PracticeItem[] = [];
  let sIdx = 0;
  let cIdx = 0;
  while (mixed.length < 6 && (sIdx < sayItems.length || cIdx < catchItems.length)) {
    if (sIdx < sayItems.length) mixed.push(sayItems[sIdx++]);
    if (mixed.length < 6 && sIdx < sayItems.length) mixed.push(sayItems[sIdx++]);
    if (mixed.length < 6 && cIdx < Math.min(2, catchItems.length)) mixed.push(catchItems[cIdx++]);
    if (sIdx >= sayItems.length && cIdx < catchItems.length && mixed.length < 6) {
      mixed.push(catchItems[cIdx++]);
    }
  }
  return mixed;
}

/* ---- Home adaptive notice (Tonight / Welcome back) ---- */

export interface HomeQueueNotice {
  kind: 'tonight' | 'welcome_back';
  count: number;
}

export function homeQueueNotice(diary: Diary, nowMs = Date.now()): HomeQueueNotice | null {
  const lastTalkedIso = [
    diary.lastVisitedAt,
    ...(diary.people ?? []).map((p) => p.lastTalkedAt),
  ]
    .filter((x): x is string => Boolean(x))
    .sort()
    .pop();

  const awayOver14Days =
    Boolean(lastTalkedIso) && nowMs - (Date.parse(lastTalkedIso!) || nowMs) >= RUSTY_GRACE_DAYS * DAY_MS;

  const activeLines = (diary.lines ?? []).filter((l) => !l.deletedAt);
  const dueCount = activeLines.filter((l) => {
    const skill: SkillKind = l.who === 'you' ? 'say' : 'catch';
    const st = lineSkillStatus(diary, l, skill, nowMs);
    // Only surface Tonight automatically once the user has tried, heard, or prepared custom lines
    if (st.stage === 'new') return Boolean(l.heardAt || l.situation);
    return st.isDue || st.stage === 'rusty';
  }).length;

  if (awayOver14Days) {
    const refreshCount = Math.min(3, Math.max(dueCount, activeLines.length > 0 ? 3 : 0));
    return refreshCount > 0 ? { kind: 'welcome_back', count: refreshCount } : null;
  }

  if (dueCount > 0) {
    return { kind: 'tonight', count: Math.min(6, dueCount) };
  }
  return null;
}

/* ---- Post-talk unsettled cap (`suggestAfterTalk`) ---- */

/** Number of active lines in `'getting_there'` (tried, not yet `'known'`). */
export function unsettledLineCount(diary: Diary, nowMs = Date.now()): number {
  return (diary.lines ?? []).filter((l) => {
    if (l.deletedAt) return false;
    const skill: SkillKind = l.who === 'you' ? 'say' : 'catch';
    return lineSkillStatus(diary, l, skill, nowMs).stage === 'getting_there';
  }).length;
}

export interface AfterTalkSuggestion {
  unsettledCount: number;
  capped: boolean;
  autoKeepCap: number;
  keptLines: Line[];
  unkeptTurns: BridgeTurn[];
}

export function suggestAfterTalk(
  diary: Diary,
  encounterId: string,
  nowMs = Date.now(),
  chat?: ChatRecord | null,
  manuallyKeptIds?: ReadonlySet<string>
): AfterTalkSuggestion {
  const unsettledCount = unsettledLineCount(diary, nowMs);
  const capped = unsettledCount >= UNSETTLED_CAP_THRESHOLD;
  const autoKeepCap = capped ? AUTO_KEEP_CAP_WHEN_UNSETTLED : Number.POSITIVE_INFINITY;

  const encounter = diary.encounters.find((e) => e.id === encounterId);
  if (!encounter) {
    return { unsettledCount, capped, autoKeepCap, keptLines: [], unkeptTurns: [] };
  }

  const activeLines = (diary.lines ?? []).filter((l) => !l.deletedAt);
  const rawChatLines =
    chat && chat.encounterId === encounterId
      ? chatLines(diary, chat).filter((l) => !chat.before[l.id]?.heardAt || l.source === 'self')
      : activeLines.filter((l) => l.encounterId === encounterId);

  let keptLines = rawChatLines;
  if (capped && rawChatLines.length > AUTO_KEEP_CAP_WHEN_UNSETTLED) {
    // Prioritize lines the user spoke themselves (`self`), then `you` lines, then `them` lines
    const scored = rawChatLines.map((line, idx) => ({
      line,
      idx,
      score: line.source === 'self' ? 0 : line.who === 'you' ? 1 : 2,
    }));
    scored.sort((a, b) => a.score - b.score || a.idx - b.idx);
    const chosenIds = new Set(scored.slice(0, AUTO_KEEP_CAP_WHEN_UNSETTLED).map((s) => s.line.id));
    if (manuallyKeptIds) {
      for (const id of manuallyKeptIds) chosenIds.add(id);
    }
    keptLines = rawChatLines.filter((l) => chosenIds.has(l.id));
  }

  const keptKeys = new Set(
    activeLines
      .filter((l) => !capped || keptLines.some((k) => k.id === l.id) || l.encounterId !== encounterId)
      .map((l) => `${l.who}|${lineKey(l.nativeScript)}`)
  );

  const seenTurnKeys = new Set<string>();
  const unkeptTurns: BridgeTurn[] = [];
  for (const turn of encounter.turns) {
    if (turn.superseded || turn.unsure?.length || !turn.nativeScript?.trim()) continue;
    const who: Line['who'] = turn.speaker === 'user' ? 'you' : 'them';
    const k = `${who}|${lineKey(turn.nativeScript)}`;
    if (!lineKey(turn.nativeScript) || keptKeys.has(k) || seenTurnKeys.has(k)) continue;
    seenTurnKeys.add(k);
    unkeptTurns.push(turn);
  }

  return {
    unsettledCount,
    capped,
    autoKeepCap,
    keptLines,
    unkeptTurns,
  };
}

/**
 * Enforces the `unsettled >= 6` cap on newly created lines in a finished `ChatRecord`,
 * reverting excess auto-created lines out of `diary.lines` while preserving every turn in `Encounter`!
 */
export function enforceAfterTalkCap(
  diary: Diary,
  chat: ChatRecord,
  nowMs = Date.now()
): { diary: Diary; chat: ChatRecord } {
  const unsettled = unsettledLineCount(diary, nowMs);
  if (unsettled < UNSETTLED_CAP_THRESHOLD) return { diary, chat };

  const newlyCreated = chatLines(diary, chat).filter(
    (l) => chat.before[l.id] === null && l.source !== 'self'
  );
  if (newlyCreated.length <= AUTO_KEEP_CAP_WHEN_UNSETTLED) return { diary, chat };

  // Keep `you` lines ahead of `them` lines among newly auto-created lines
  const ranked = [...newlyCreated].sort((a, b) => (a.who === 'you' ? 0 : 1) - (b.who === 'you' ? 0 : 1));
  const dropIds = new Set(ranked.slice(AUTO_KEEP_CAP_WHEN_UNSETTLED).map((l) => l.id));

  const nextBefore = { ...chat.before };
  for (const id of dropIds) delete nextBefore[id];

  return {
    diary: {
      ...diary,
      lines: (diary.lines ?? []).filter((l) => !dropIds.has(l.id)),
    },
    chat: {
      ...chat,
      before: nextBefore,
    },
  };
}

/* ---- Context-ranked live Talk suggestions (`rankTalkSuggestions`) ---- */

const PRICE_CUE_RE =
  /\b(how much|price|cost|rupee|rupees|rs|fare|rent|meter|change|cash|upi|total|bill)\b|[₹]|कितन|रुप|किराया|छुट्टे|मीटर|बिल/i;
const QUANTITY_CUE_RE =
  /\b(sugar|little|more|less|spicy|milk|half|kilo|eat|food|tea|coffee|water)\b|चीनी|थोड़|कम|ज़्यादा|आधा|किलो|खाना|पानी/i;
const WHERE_CUE_RE = /\b(where|which way|station|left|right|stop|go)\b|कहाँ|किधर|स्टेशन|बाएँ|दाएँ|रोक/i;

const PRICE_LINE_RE =
  /\b(how much|reduce|less|meter|change|bill|rent|enough)\b|कितन|कम|मीटर|छुट्टे|बिल|किराया|काफ़ी/i;
const QUANTITY_LINE_RE =
  /\b(little|half|kilo|enough|one|tea|meal|thank)\b|थोड़|आधा|किलो|काफ़ी|एक|चाय|थाली|धन्यवाद/i;
const WHERE_LINE_RE = /\b(station|left|right|stop|go)\b|स्टेशन|बाएँ|दाएँ|रोक/i;

export type RecentTalkTurnInput = Pick<BridgeTurn, 'speaker' | 'originalText'> &
  Partial<Pick<BridgeTurn, 'translatedText' | 'englishMeaning' | 'nativeScript'>>;

/**
 * Returns up to 3 likely `you` lines for live `Talk` based on person & recent conversation cues,
 * requiring zero hardcoded branching scripts.
 */
export function rankTalkSuggestions(
  diary: Diary,
  personId: string,
  recentTurns: ReadonlyArray<RecentTalkTurnInput>,
  nowMs = Date.now()
): Line[] {
  const activeYou = (diary.lines ?? []).filter((l) => !l.deletedAt && l.who === 'you');
  if (activeYou.length === 0) return [];

  const recentlySaidKeys = new Set(
    recentTurns
      .slice(-2)
      .filter((t) => t.speaker === 'user')
      .map((t) => lineKey(t.nativeScript || t.originalText))
      .filter(Boolean)
  );

  const person = diary.people?.find((p) => p.id === personId);
  const starterDef = person ? STARTERS[diary.languageCode]?.find((s) => s.kind === person.kind) : undefined;
  const starterOrder = new Map<string, number>();
  starterDef?.lines.forEach((l, idx) => starterOrder.set(`${l.who}|${lineKey(l.native)}`, idx));

  const personYou = activeYou
    .filter((l) => effectivePersonIds(l).includes(personId))
    .map((l, idx) => ({ l, idx, rank: starterOrder.get(`${l.who}|${lineKey(l.nativeScript)}`) ?? 1000 + idx }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map(({ l }) => l);
  const otherCityYou = activeYou.filter((l) => !effectivePersonIds(l).includes(personId));
  const pool = [...personYou, ...otherCityYou];

  if (recentTurns.length === 0) {
    // Opening of a conversation: preserve the person's opening starter/kept `you` lines first
    const base = personYou.length > 0 ? personYou : pool;
    const sorted = base.map((line, idx) => {
      const st = lineSkillStatus(diary, line, 'say', nowMs);
      // Keep natural opening line first; boost custom situation lines prepared specifically for this visit
      const situationBoost = line.situation ? -2 : 0;
      const stageBoost = st.stage === 'known' || st.stage === 'getting_there' ? -1 : 0;
      return { line, score: idx === 0 && !line.situation ? -3 : situationBoost + stageBoost + idx * 0.1 };
    });
    sorted.sort((a, b) => a.score - b.score);
    return sorted.slice(0, 3).map((s) => s.line);
  }

  const last = recentTurns[recentTurns.length - 1];
  const lastText = [
    last.englishMeaning ?? '',
    last.translatedText ?? '',
    last.originalText ?? '',
    last.nativeScript ?? '',
  ].join(' ');
  const nums = numbersIn(`${last.nativeScript ?? ''} ${last.originalText ?? ''}`);
  const hasNumber = nums.digits.length > 0 || nums.words.some((n) => !Number.isNaN(n));
  const isQuestion = /[?？]/.test(lastText);

  const priceCue = hasNumber || PRICE_CUE_RE.test(lastText);
  const quantityCue = QUANTITY_CUE_RE.test(lastText);
  const whereCue = WHERE_CUE_RE.test(lastText);

  const scored = pool
    .filter((l) => !recentlySaidKeys.has(lineKey(l.nativeScript)))
    .map((line, idx) => {
      const onPerson = effectivePersonIds(line).includes(personId);
      const text = `${line.meaning.en ?? ''} ${line.meaning.hi ?? ''} ${line.sound.en ?? ''}`;
      let score = onPerson ? 0 : 4;

      if (last.speaker === 'local') {
        if (priceCue && PRICE_LINE_RE.test(text)) score -= 6;
        if (hasNumber && !isQuestion && /\b(reduce|less|change|enough|thank)\b|कम|छुट्टे|काफ़ी|धन्यवाद/i.test(text)) {
          score -= 3;
        }
        if (quantityCue && QUANTITY_LINE_RE.test(text)) score -= 5;
        if (whereCue && WHERE_LINE_RE.test(text)) score -= 6;
      }

      if (line.situation) score -= 1.5;
      const st = lineSkillStatus(diary, line, 'say', nowMs);
      if (st.isDue && st.stage !== 'new') score -= 0.5;

      return { line, score: score + idx * 0.05 };
    });

  scored.sort((a, b) => a.score - b.score);
  const picked = scored.slice(0, 3).map((s) => s.line);
  return picked.length > 0 ? picked : (personYou.length > 0 ? personYou : pool).slice(0, 3);
}
