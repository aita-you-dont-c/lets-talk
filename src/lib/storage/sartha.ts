import type {
  Bi,
  BridgeTurn,
  CityNote,
  Diary,
  Encounter,
  LanguageCode,
  Line,
  LineSource,
  LineState,
  Person,
  PersonKind,
  SkillKind,
  TryHow,
  TryRecord,
  TryWhere,
  TurnSpeaker,
  UserLanguage,
} from '@/types';
import { ANYONE, STARTERS, type StarterLine } from '@/lib/content/starters';
import { CITIES, LANGUAGES, type CityInfo } from '@/lib/content/people';
import { devanagariSoundFor, soundFor } from '@/lib/script';
import { BI_KEYS, biKey, firstStoredReader, hasAnyBi, inReaderScript, isUserLanguage, readsDevanagari } from '@/lib/i18n/languages';
import { pickMeaning } from '@/lib/i18n/meanings';
import { createCustomDiary, createSeededBengaluruDiary, createSeededDormantChennaiDiary } from './seed';

/*
 * What Sartha keeps, as plain functions over a Diary (one city). Nothing here touches the browser.
 *
 * A diary saved by the earlier app keeps every field it had. `moveDiaryAcross` upgrades v1 -> v2 -> v3
 * idempotently: deduplicating lines by (who, lineKey) across people via `personIds`, filling missing
 * bilingual sound lines deterministically via `script.ts`, and initializing append-only `tries`.
 */

export const CURRENT_SCHEMA_VERSION = 3;

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 'ta-IN' -> 'ta': where a reader's text is kept in a Bi. */
export { biKey };

/** Compares lines by their words alone: no case, spacing or punctuation. */
export function lineKey(nativeScript: string): string {
  return wordsOf(nativeScript).join(' ');
}

export function wordKey(word: string): string {
  return word.replace(/[^\p{L}\p{M}\p{N}]/gu, '').toLowerCase();
}

export function wordsOf(nativeScript: string): string[] {
  return nativeScript.split(/\s+/).map(wordKey).filter(Boolean);
}

/** Every person in this city linked to this line. */
export function effectivePersonIds(line: Pick<Line, 'personId' | 'personIds'>): string[] {
  return line.personIds && line.personIds.length > 0 ? line.personIds : [line.personId];
}

/** Every person with whom this line was actually said or heard in a real chat. */
export function effectiveHeardPersonIds(
  line: Pick<Line, 'personId' | 'heardAt' | 'heardPersonIds'>
): string[] {
  if (line.heardPersonIds) return line.heardPersonIds;
  return line.heardAt ? [line.personId] : [];
}

export function isHeardWith(
  line: Pick<Line, 'personId' | 'heardAt' | 'heardPersonIds' | 'deletedAt'>,
  personId: string
): boolean {
  return !line.deletedAt && Boolean(line.heardAt) && effectiveHeardPersonIds(line).includes(personId);
}

/** Canonical lineKey plus any preserved alias keys from earlier wording fixes. */
export function allLineKeys(line: Pick<Line, 'nativeScript' | 'aliases'>): string[] {
  const keys = [lineKey(line.nativeScript), ...(line.aliases ?? []).map(lineKey)].filter(Boolean);
  return [...new Set(keys)];
}

function uniqueStrings(items: ReadonlyArray<string | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (item && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function ensureBiSound(sound: Bi | undefined, nativeScript: string, language: LanguageCode): Bi {
  return {
    en: sound?.en?.trim() || soundFor(nativeScript, language, 'en-IN'),
    hi: sound?.hi?.trim() || soundFor(nativeScript, language, 'hi-IN'),
  };
}

/** Each language's text from `first`, else from `second`. Keeps every reader language (non-destructive). */
function mergeBi(first: Bi, second: Bi): Bi {
  const out: Bi = {};
  for (const key of BI_KEYS) {
    const value = first[key]?.trim() ? first[key] : second[key];
    if (value?.trim()) out[key] = value;
  }
  return out;
}

/** Every non-blank language of a Bi, trimmed. */
function trimBi(text: Bi): Bi {
  const out: Bi = {};
  for (const key of BI_KEYS) if (text[key]?.trim()) out[key] = text[key]!.trim();
  return out;
}

const laterOf = (a?: string, b?: string) => (a && b ? (a >= b ? a : b) : a ?? b);

function strongerSource(a: LineSource, b: LineSource): LineSource {
  const rank: Record<LineSource, number> = { starter: 0, phone: 1, them: 1, self: 2 };
  return rank[b] > rank[a] ? b : a;
}

/* ---- people ---- */

const nowIso = () => new Date().toISOString();

function starterLine(personId: string, line: StarterLine, createdAt: string, language: LanguageCode): Line {
  return {
    id: newId('line'),
    personId,
    personIds: [personId],
    who: line.who,
    nativeScript: line.native,
    sound: ensureBiSound(line.sound, line.native, language),
    meaning: line.meaning,
    state: 'not_tried',
    source: 'starter',
    createdAt,
  };
}

function deduplicateStarterLines(rawLines: Line[], language: LanguageCode): Line[] {
  const byKey = new Map<string, Line>();
  for (const line of rawLines) {
    const k = `${line.who}|${lineKey(line.nativeScript)}`;
    const existing = byKey.get(k);
    if (!existing) {
      byKey.set(k, {
        ...line,
        personIds: effectivePersonIds(line),
        sound: ensureBiSound(line.sound, line.nativeScript, language),
      });
    } else {
      const personIds = uniqueStrings([...effectivePersonIds(existing), ...effectivePersonIds(line)]);
      byKey.set(k, {
        ...existing,
        personId: personIds[0],
        personIds,
        meaning: mergeBi(existing.meaning, line.meaning),
        sound: ensureBiSound(mergeBi(existing.sound, line.sound), existing.nativeScript, language),
        ...(laterOf(existing.keptAt, line.keptAt) ? { keptAt: laterOf(existing.keptAt, line.keptAt) } : {}),
      });
    }
  }
  return [...byKey.values()];
}

function starterPeople(languageCode: LanguageCode, createdAt: string): { people: Person[]; lines: Line[] } {
  const people: Person[] = [];
  const rawLines: Line[] = [];
  for (const starter of STARTERS[languageCode]) {
    const person: Person = { id: newId('person'), kind: starter.kind, createdAt };
    people.push(person);
    rawLines.push(...starter.lines.map((line) => starterLine(person.id, line, createdAt, languageCode)));
  }
  return { people, lines: deduplicateStarterLines(rawLines, languageCode) };
}

export function createCity(city: CityInfo | { name: string; languageCode: LanguageCode }): Diary {
  const createdAt = nowIso();
  const listed = 'id' in city;
  const base = createCustomDiary({
    city: listed ? (city.name.en ?? city.id) : city.name.trim(),
    stateRegion: listed ? city.region : '',
    languageName: LANGUAGES[city.languageCode].name.en ?? '',
    languageCode: city.languageCode,
    scriptName: '',
  });
  return {
    ...base,
    prepPhrases: [],
    pinnedPhraseIds: [],
    cityNotes: [],
    ...starterPeople(city.languageCode, createdAt),
    knownWords: [],
    tries: [],
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

export function addPerson(
  diary: Diary,
  input: { kind: PersonKind; label?: string; place?: string }
): { diary: Diary; personId: string } {
  const label = input.label?.trim() || undefined;
  const place = input.place?.trim() || undefined;
  const same = diary.people?.find(
    (p) =>
      p.kind === input.kind &&
      (p.label ?? '').toLowerCase() === (label ?? '').toLowerCase() &&
      (p.place ?? '').toLowerCase() === (place ?? '').toLowerCase()
  );
  if (same) {
    return { diary: patchPerson(diary, same.id, { forgottenAt: undefined }), personId: same.id };
  }
  const createdAt = nowIso();
  const person: Person = {
    id: newId('person'),
    kind: input.kind,
    ...(label ? { label } : {}),
    ...(place ? { place } : {}),
    createdAt,
  };
  const starters =
    STARTERS[diary.languageCode].find((s) => s.kind === input.kind)?.lines ?? ANYONE[diary.languageCode];

  let nextLines = [...(diary.lines ?? [])];
  for (const s of starters) {
    const k = lineKey(s.native);
    // Respect soft-deleted lines so unwanted starter lines never silently respawn.
    const wasDeleted = nextLines.some((l) => l.deletedAt && l.who === s.who && lineKey(l.nativeScript) === k);
    if (wasDeleted) continue;
    const existingIdx = nextLines.findIndex((l) => !l.deletedAt && l.who === s.who && lineKey(l.nativeScript) === k);
    if (existingIdx >= 0) {
      const existing = nextLines[existingIdx];
      const personIds = uniqueStrings([...effectivePersonIds(existing), person.id]);
      nextLines[existingIdx] = { ...existing, personId: personIds[0], personIds };
    } else {
      nextLines = [...nextLines, starterLine(person.id, s, createdAt, diary.languageCode)];
    }
  }

  return {
    personId: person.id,
    diary: {
      ...diary,
      updatedAt: createdAt,
      people: [...(diary.people ?? []), person],
      lines: nextLines,
    },
  };
}

export function patchPerson(diary: Diary, personId: string, patch: Partial<Person>): Diary {
  return {
    ...diary,
    updatedAt: nowIso(),
    people: (diary.people ?? []).map((p) => (p.id === personId ? { ...p, ...patch } : p)),
  };
}

export interface IncomingStarterLine {
  who?: 'you' | 'them';
  nativeScript: string;
  sound?: string | Bi;
  meaning: string | Bi;
  soundBi?: Bi;
  meaningBi?: Bi;
  situation?: string;
}

/** Adds lines someone could use (supporting bidirectional `you` + `them`), deduplicating across people. */
export function addStarterLines(
  diary: Diary,
  personId: string,
  incoming: ReadonlyArray<IncomingStarterLine>,
  user: UserLanguage,
  situation?: string
): { diary: Diary; added: number } {
  const createdAt = nowIso();
  const langKey = biKey(user);
  let nextLines = [...(diary.lines ?? [])];
  let added = 0;

  for (const item of incoming) {
    const who: Line['who'] = item.who === 'them' ? 'them' : 'you';
    const native = item.nativeScript?.trim() ?? '';
    const key = lineKey(native);
    const meaningBi: Bi =
      item.meaningBi ??
      (typeof item.meaning === 'object' && item.meaning
        ? item.meaning
        : { [langKey]: String(item.meaning ?? '').trim() });
    const hasMeaning = hasAnyBi(meaningBi);
    if (!key || !hasMeaning) continue;

    const tag = (item.situation ?? situation)?.trim() || undefined;

    // Do not resurrect soft-deleted lines with the exact same wording unless explicitly restored.
    const alreadyOnPersonIdx = nextLines.findIndex(
      (l) => !l.deletedAt && l.who === who && lineKey(l.nativeScript) === key && effectivePersonIds(l).includes(personId)
    );
    if (alreadyOnPersonIdx >= 0) {
      if (tag && !nextLines[alreadyOnPersonIdx].situation) {
        nextLines[alreadyOnPersonIdx] = { ...nextLines[alreadyOnPersonIdx], situation: tag };
      }
      continue;
    }

    const rawSoundBi: Bi =
      item.soundBi ??
      (typeof item.sound === 'object' && item.sound
        ? item.sound
        : typeof item.sound === 'string' && item.sound.trim()
          ? { [langKey]: item.sound.trim() }
          : {});
    const sound = ensureBiSound(rawSoundBi, native, diary.languageCode);

    const existingCityIdx = nextLines.findIndex(
      (l) => !l.deletedAt && l.who === who && lineKey(l.nativeScript) === key
    );
    if (existingCityIdx >= 0) {
      const existing = nextLines[existingCityIdx];
      const personIds = uniqueStrings([...effectivePersonIds(existing), personId]);
      nextLines[existingCityIdx] = {
        ...existing,
        personId: personIds[0],
        personIds,
        meaning: mergeBi(existing.meaning, meaningBi),
        sound: ensureBiSound(
          mergeBi(existing.sound, sound),
          existing.nativeScript,
          diary.languageCode
        ),
        ...(tag && !existing.situation ? { situation: tag } : {}),
      };
      added += 1;
    } else {
      nextLines.push({
        id: newId('line'),
        personId,
        personIds: [personId],
        who,
        nativeScript: native,
        sound,
        meaning: trimBi(meaningBi),
        state: 'not_tried',
        source: 'starter',
        createdAt,
        ...(tag ? { situation: tag } : {}),
      });
      added += 1;
    }
  }

  return { diary: { ...diary, updatedAt: createdAt, lines: nextLines }, added };
}

/* ---- a chat ---- */

/** What a chat changed, so it can be moved to someone else afterwards. */
export interface ChatRecord {
  diaryId: string;
  personId: string;
  encounterId: string;
  /** We chose the person, because the chat was started from home. */
  guessed: boolean;
  /** Each line this chat touched, as it was before. null = the chat created it. */
  before: Record<string, Line | null>;
  /** Still going: opening Talk again soon carries on with it. */
  open?: boolean;
}

export interface SaidInput {
  personId: string;
  encounterId: string;
  turn: BridgeTurn;
  /** Leave out for lines that teach nothing, such as "Please say that again". */
  keep?: { who: Line['who']; source: LineSource; meaning: string; sound?: string };
  user: UserLanguage;
  /** Optional cap on brand-new auto-kept lines in this chat when unsettled >= 6. */
  maxNewAutoKeep?: number;
}

/** Saves one thing that was said, as soon as it is said. */
export function recordSaid(
  diary: Diary,
  chat: ChatRecord,
  input: SaidInput
): { diary: Diary; chat: ChatRecord; lineId?: string } {
  const at = input.turn.timestamp;
  const existing = diary.encounters.find((e) => e.id === input.encounterId);
  const encounter: Encounter = existing
    ? { ...existing, endedAt: at, turns: [...existing.turns.filter((t) => t.id !== input.turn.id), input.turn] }
    : {
        id: input.encounterId,
        personId: input.personId,
        title: '',
        locationLabel: '',
        scenario: '',
        isSimulated: false,
        startedAt: at,
        endedAt: at,
        turns: [input.turn],
        capturedVocabIds: [],
        capturedNoteIds: [],
      };
  let next: Diary = {
    ...patchPerson(diary, input.personId, { lastTalkedAt: at, forgottenAt: undefined }),
    lastVisitedAt: at,
    encounters: existing
      ? diary.encounters.map((e) => (e.id === encounter.id ? encounter : e))
      : [encounter, ...diary.encounters],
  };

  const key = lineKey(input.turn.nativeScript);
  if (!input.keep || !key) return { diary: next, chat };

  const { who, source, meaning, sound } = input.keep;
  const lang = biKey(input.user);
  const lines = next.lines ?? [];
  const had = lines.find((l) => !l.deletedAt && l.who === who && lineKey(l.nativeScript) === key);

  if (!had && input.maxNewAutoKeep !== undefined && source !== 'self') {
    const createdInChat = Object.values(chat.before).filter((v) => v === null).length;
    if (createdInChat >= input.maxNewAutoKeep) {
      return { diary: next, chat };
    }
  }

  const nativeTrimmed = input.turn.nativeScript.trim();
  const baseSound: Bi = had
    ? { ...had.sound, ...(sound && !had.sound[lang] ? { [lang]: sound } : {}) }
    : sound
      ? { [lang]: sound }
      : {};
  const filledSound = ensureBiSound(baseSound, had ? had.nativeScript : nativeTrimmed, diary.languageCode);

  const line: Line = had
    ? {
        ...had,
        personIds: uniqueStrings([...effectivePersonIds(had), input.personId]),
        heardPersonIds: uniqueStrings([...effectiveHeardPersonIds(had), input.personId]),
        source: strongerSource(had.source, source),
        heardAt: at,
        encounterId: input.encounterId,
        meaning: { ...had.meaning, ...(meaning ? { [lang]: had.meaning[lang] || meaning } : {}) },
        sound: filledSound,
      }
    : {
        id: newId('line'),
        personId: input.personId,
        personIds: [input.personId],
        heardPersonIds: [input.personId],
        who,
        nativeScript: nativeTrimmed,
        sound: filledSound,
        meaning: meaning ? { [lang]: meaning } : {},
        state: 'not_tried',
        source,
        heardAt: at,
        encounterId: input.encounterId,
        createdAt: at,
      };
  next = { ...next, lines: had ? lines.map((l) => (l.id === had.id ? line : l)) : [...lines, line] };
  return {
    diary: next,
    lineId: line.id,
    chat: line.id in chat.before ? chat : { ...chat, before: { ...chat.before, [line.id]: had ?? null } },
  };
}

export function setLineSound(diary: Diary, lineId: string, sound: string, user: UserLanguage): Diary {
  if (!sound.trim()) return diary;
  return patchLine(diary, lineId, (l) => ({ ...l, sound: { ...l.sound, [biKey(user)]: sound.trim() } }));
}

export function patchLine(diary: Diary, lineId: string, change: (line: Line) => Line): Diary {
  return { ...diary, updatedAt: nowIso(), lines: (diary.lines ?? []).map((l) => (l.id === lineId ? change(l) : l)) };
}

/**
 * "That was me": the last line was filed as theirs, but the user said it. Undoes their line,
 * then keeps it as the user's own.
 */
export function claimLine(
  diary: Diary,
  chat: ChatRecord,
  lineId: string,
  turnId: string
): { diary: Diary; chat: ChatRecord; lineId: string } {
  const theirs = diary.lines?.find((l) => l.id === lineId);
  const encounter = diary.encounters.find((e) => e.id === chat.encounterId);
  const turn = encounter?.turns.find((t) => t.id === turnId);
  if (!theirs || !encounter || !turn) return { diary, chat, lineId };

  const { [lineId]: was, ...before } = chat.before;
  const restored: Diary = {
    ...diary,
    lines: was
      ? diary.lines!.map((l) => (l.id === lineId ? was : l))
      : diary.lines!.filter((l) => l.id !== lineId),
  };
  const user: UserLanguage = firstStoredReader(theirs.meaning);
  const said = recordSaid(
    restored,
    { ...chat, before },
    {
      personId: chat.personId,
      encounterId: chat.encounterId,
      turn: { ...turn, speaker: 'user', whoSetBy: 'user', selfSpokenLocal: true },
      keep: { who: 'you', source: 'self', meaning: theirs.meaning[biKey(user)] ?? '', sound: theirs.sound[biKey(user)] },
      user,
    }
  );
  return {
    chat: said.chat,
    lineId: said.lineId ?? lineId,
    diary: patchLine(said.diary, said.lineId ?? lineId, (l) => ({
      ...l,
      meaning: { ...theirs.meaning, ...l.meaning },
      sound: { ...theirs.sound, ...l.sound },
    })),
  };
}

/** The lines this chat kept, in the order they were said. */
export function chatLines(diary: Diary, chat: ChatRecord): Line[] {
  const order = diary.encounters.find((e) => e.id === chat.encounterId)?.turns.map((t) => lineKey(t.nativeScript)) ?? [];
  return (diary.lines ?? [])
    .filter((l) => !l.deletedAt && l.id in chat.before && l.encounterId === chat.encounterId)
    .sort((a, b) => order.indexOf(lineKey(a.nativeScript)) - order.indexOf(lineKey(b.nativeScript)));
}

/** The chat was with someone else. Its lines go with it; what the first person already had stays. */
export function moveChat(diary: Diary, chat: ChatRecord, toPersonId: string): { diary: Diary; chat: ChatRecord } {
  if (toPersonId === chat.personId) return { diary, chat: { ...chat, guessed: false } };
  const said = chatLines(diary, chat);
  const movedIds = new Set(said.map((l) => l.id));
  let lines = (diary.lines ?? []).flatMap((l) => {
    if (!movedIds.has(l.id)) return [l];
    const was = chat.before[l.id];
    return was ? [was] : [];
  });
  const before: ChatRecord['before'] = {};
  for (const line of said) {
    const key = lineKey(line.nativeScript);
    const had = lines.find((l) => !l.deletedAt && l.who === line.who && lineKey(l.nativeScript) === key);
    if (had) {
      before[had.id] = had;
      const personIds = uniqueStrings([...effectivePersonIds(had), toPersonId]);
      const heardPersonIds = uniqueStrings([
        ...effectiveHeardPersonIds(had).filter((id) => id !== chat.personId || Boolean(had.heardAt)),
        toPersonId,
      ]);
      lines = lines.map((l) =>
        l.id === had.id
          ? {
              ...had,
              personId: personIds[0],
              personIds,
              heardPersonIds,
              source: strongerSource(had.source, line.source),
              heardAt: line.heardAt ?? had.heardAt,
              encounterId: line.encounterId,
              state: strongest(had.state, line.state),
              meaning: { ...line.meaning, ...had.meaning },
              sound: { ...line.sound, ...had.sound },
              ...(had.keptAt ?? line.keptAt ? { keptAt: had.keptAt ?? line.keptAt } : {}),
            }
          : l
      );
    } else {
      const id = chat.before[line.id] ? newId('line') : line.id;
      before[id] = null;
      lines = [
        ...lines,
        {
          ...line,
          id,
          personId: toPersonId,
          personIds: [toPersonId],
          heardPersonIds: line.heardAt ? [toPersonId] : [],
        },
      ];
    }
  }
  const at = diary.encounters.find((e) => e.id === chat.encounterId)?.endedAt;
  const talkedBefore = diary.encounters
    .filter((e) => e.personId === chat.personId && e.id !== chat.encounterId)
    .map((e) => e.endedAt ?? e.startedAt)
    .sort()
    .pop();
  let next: Diary = {
    ...diary,
    lines,
    encounters: diary.encounters.map((e) => (e.id === chat.encounterId ? { ...e, personId: toPersonId } : e)),
    cityNotes: diary.cityNotes.map((n) => (n.sourceEncounterId === chat.encounterId ? { ...n, personId: toPersonId } : n)),
  };
  next = patchPerson(next, chat.personId, { lastTalkedAt: talkedBefore });
  next = patchPerson(next, toPersonId, { lastTalkedAt: at, forgottenAt: undefined });
  return { diary: next, chat: { ...chat, personId: toPersonId, guessed: false, before } };
}

/** Reassigns a historical encounter (PastTalk) to another person without requiring a transient ChatRecord. */
export function reassignEncounter(diary: Diary, encounterId: string, toPersonId: string): Diary {
  const encounter = diary.encounters.find((e) => e.id === encounterId);
  if (!encounter || encounter.personId === toPersonId) return diary;
  const fromPersonId = encounter.personId;
  const turnKeys = new Set(encounter.turns.map((t) => lineKey(t.nativeScript)).filter(Boolean));
  const otherFromEncounters = diary.encounters.filter(
    (e) => !e.isSimulated && e.personId === fromPersonId && e.id !== encounterId
  );
  const stillHeardWithFrom = new Set(
    otherFromEncounters.flatMap((e) => e.turns.map((t) => lineKey(t.nativeScript))).filter(Boolean)
  );

  const lines = (diary.lines ?? []).map((l) => {
    const k = lineKey(l.nativeScript);
    if (l.encounterId !== encounterId && !turnKeys.has(k)) return l;
    let personIds = uniqueStrings([...effectivePersonIds(l), toPersonId]);
    let heardPersonIds = uniqueStrings([...effectiveHeardPersonIds(l), ...(l.heardAt ? [toPersonId] : [])]);
    if (fromPersonId && l.encounterId === encounterId && !stillHeardWithFrom.has(k)) {
      heardPersonIds = heardPersonIds.filter((id) => id !== fromPersonId);
      const isStarterForFrom = (() => {
        const fromPerson = diary.people?.find((p) => p.id === fromPersonId);
        if (!fromPerson) return false;
        const defs = STARTERS[diary.languageCode].find((s) => s.kind === fromPerson.kind)?.lines ?? [];
        return defs.some((s) => s.who === l.who && lineKey(s.native) === k);
      })();
      if (!isStarterForFrom && personIds.length > 1) {
        personIds = personIds.filter((id) => id !== fromPersonId);
      }
    }
    return {
      ...l,
      personId: personIds[0] ?? toPersonId,
      personIds,
      heardPersonIds,
    };
  });

  const talkedBeforeFrom = otherFromEncounters
    .map((e) => e.endedAt ?? e.startedAt)
    .sort()
    .pop();
  const at = encounter.endedAt ?? encounter.startedAt;
  const currentToTalked = diary.people?.find((p) => p.id === toPersonId)?.lastTalkedAt;
  const nextToTalked = !currentToTalked || at > currentToTalked ? at : currentToTalked;

  let next: Diary = {
    ...diary,
    updatedAt: nowIso(),
    lines,
    encounters: diary.encounters.map((e) => (e.id === encounterId ? { ...e, personId: toPersonId } : e)),
    cityNotes: diary.cityNotes.map((n) => (n.sourceEncounterId === encounterId ? { ...n, personId: toPersonId } : n)),
  };
  if (fromPersonId) next = patchPerson(next, fromPersonId, { lastTalkedAt: talkedBeforeFrom });
  next = patchPerson(next, toPersonId, { lastTalkedAt: nextToTalked, forgottenAt: undefined });
  return next;
}

/** Resolves a turn's meaning in the reader's language even after speaker swaps (`You` <-> `Them`). */
export function resolveTurnMeaning(turn: BridgeTurn, user: UserLanguage): string {
  const nativeK = lineKey(turn.nativeScript);
  const candidates = [turn.originalText, turn.translatedText]
    .map((s) => s?.trim() ?? '')
    .filter((s) => Boolean(s) && lineKey(s) !== nativeK);

  if (user !== 'en-IN') {
    const own = candidates.find((s) => inReaderScript(s, user));
    if (own) return own;
    return candidates[0] || turn.englishMeaning?.trim() || '';
  }
  const latin = candidates.find((s) => /[A-Za-z]/.test(s));
  return turn.englishMeaning?.trim() || latin || candidates[0] || '';
}

function recomputeKnownWords(lines: ReadonlyArray<Line>, tries: ReadonlyArray<TryRecord>): string[] {
  const lineByKey = new Map<string, Line>();
  for (const l of lines) {
    if (!l.deletedAt && !l.isSimulated) {
      lineByKey.set(lineKey(l.nativeScript), l);
    }
  }
  const known = new Set<string>();
  for (const l of lines) {
    if (!l.deletedAt && !l.isSimulated && l.who === 'you' && l.state === 'came_through') {
      wordsOf(l.nativeScript).map(wordKey).filter(Boolean).forEach((w) => known.add(w));
    }
  }
  for (const tr of tries) {
    if (tr.skill === 'say' && tr.earnedBlue !== false && (tr.how === 'alone' || tr.how === 'peeked')) {
      const matched = lines.find((l) => l.id === tr.lineId) ?? lineByKey.get(tr.lineKey);
      if (matched && !matched.isSimulated) {
        wordsOf(matched.nativeScript).map(wordKey).filter(Boolean).forEach((w) => known.add(w));
      }
    }
  }
  return [...known];
}

/** 1-tap speaker swap (`You` <-> `Them`) on an encounter turn, updating any linked Line cleanly. */
export function swapTurnSpeaker(diary: Diary, encounterId: string, turnId: string): Diary {
  const encounter = diary.encounters.find((e) => e.id === encounterId);
  const turn = encounter?.turns.find((t) => t.id === turnId);
  if (!encounter || !turn) return diary;

  const wasUser = turn.speaker === 'user';
  const nextSpeaker: TurnSpeaker = wasUser ? 'local' : 'user';
  const oldWho: Line['who'] = wasUser ? 'you' : 'them';
  const nextWho: Line['who'] = nextSpeaker === 'user' ? 'you' : 'them';
  const selfSpoken = nextSpeaker === 'user' && lineKey(turn.originalText) === lineKey(turn.nativeScript);

  const updatedTurn: BridgeTurn = {
    ...turn,
    speaker: nextSpeaker,
    whoSetBy: 'user',
    selfSpokenLocal: selfSpoken || undefined,
  };

  const k = lineKey(turn.nativeScript);
  let nextLines = [...(diary.lines ?? [])];
  let retractedLineId: string | undefined;
  if (k) {
    const oldIdx = nextLines.findIndex(
      (l) =>
        !l.deletedAt &&
        l.who === oldWho &&
        lineKey(l.nativeScript) === k &&
        (l.encounterId === encounterId || (encounter.personId ? effectivePersonIds(l).includes(encounter.personId) : false))
    );
    const targetIdx = nextLines.findIndex((l) => !l.deletedAt && l.who === nextWho && lineKey(l.nativeScript) === k);

    if (oldIdx >= 0) {
      const oldLine = nextLines[oldIdx];
      retractedLineId = oldLine.id;
      const nextSource: LineSource = nextWho === 'them' ? 'them' : selfSpoken ? 'self' : 'phone';
      if (targetIdx >= 0 && targetIdx !== oldIdx) {
        const target = nextLines[targetIdx];
        const personIds = uniqueStrings([
          ...effectivePersonIds(target),
          ...(encounter.personId ? [encounter.personId] : effectivePersonIds(oldLine)),
        ]);
        const heardPersonIds = uniqueStrings([
          ...effectiveHeardPersonIds(target),
          ...(encounter.personId ? [encounter.personId] : effectiveHeardPersonIds(oldLine)),
        ]);
        nextLines[targetIdx] = {
          ...target,
          personId: personIds[0],
          personIds,
          heardPersonIds,
          source: strongerSource(target.source, nextSource),
          heardAt: oldLine.heardAt ?? target.heardAt ?? turn.timestamp,
          meaning: { ...oldLine.meaning, ...target.meaning },
          sound: ensureBiSound({ ...oldLine.sound, ...target.sound }, target.nativeScript, diary.languageCode),
        };
        if (oldLine.encounterId === encounterId) {
          nextLines.splice(oldIdx, 1);
        }
      } else if (oldLine.encounterId === encounterId) {
        nextLines[oldIdx] = {
          ...oldLine,
          who: nextWho,
          source: nextSource,
          ...(nextWho === 'them' ? { state: 'not_tried' } : {}),
        };
      }
    }
  }

  let nextTries = diary.tries ?? [];
  let nextKnownWords = diary.knownWords ?? [];
  if (wasUser && nextTries.some((tr) => tr.turnId === turnId)) {
    nextTries = nextTries.filter((tr) => tr.turnId !== turnId);
    if (retractedLineId) {
      const stillHasSpokenPass = nextTries.some(
        (tr) =>
          (tr.lineId === retractedLineId || tr.lineKey === k) &&
          tr.skill === 'say' &&
          tr.earnedBlue !== false &&
          (tr.how === 'alone' || tr.how === 'peeked')
      );
      if (!stillHasSpokenPass) {
        nextLines = nextLines.map((l) =>
          l.id === retractedLineId && l.state === 'came_through' ? { ...l, state: 'not_tried' } : l
        );
      }
    }
    nextKnownWords = recomputeKnownWords(nextLines, nextTries);
  }

  return {
    ...diary,
    updatedAt: nowIso(),
    lines: nextLines,
    tries: nextTries,
    knownWords: nextKnownWords,
    encounters: diary.encounters.map((e) =>
      e.id === encounterId
        ? { ...e, turns: e.turns.map((t) => (t.id === turnId ? updatedTurn : t)) }
        : e
    ),
  };
}

/** Keeps an unkept turn from JustNow or PastTalk into `diary.lines`. */
export function keepTurnAsLine(
  diary: Diary,
  encounterId: string,
  turnId: string,
  user: UserLanguage
): { diary: Diary; lineId?: string } {
  const encounter = diary.encounters.find((e) => e.id === encounterId);
  const turn = encounter?.turns.find((t) => t.id === turnId);
  if (!encounter || !turn || !turn.nativeScript.trim() || turn.unsure?.length) return { diary };
  const personId = encounter.personId ?? diary.people?.[0]?.id;
  if (!personId) return { diary };

  const who: Line['who'] = turn.speaker === 'user' ? 'you' : 'them';
  const self = who === 'you' && (turn.selfSpokenLocal || lineKey(turn.originalText) === lineKey(turn.nativeScript));
  const source: LineSource = encounter.isSimulated ? 'starter' : who === 'them' ? 'them' : self ? 'self' : 'phone';
  const meaningText = resolveTurnMeaning(turn, user);
  const enText = turn.englishMeaning?.trim() || (user === 'en-IN' ? meaningText : '');
  const lang = biKey(user);
  const key = lineKey(turn.nativeScript);
  const lines = [...(diary.lines ?? [])];
  const existingIdx = lines.findIndex((l) => l.who === who && lineKey(l.nativeScript) === key);

  if (existingIdx >= 0) {
    const existing = lines[existingIdx];
    const personIds = uniqueStrings([...effectivePersonIds(existing), personId]);
    const heardPersonIds = encounter.isSimulated
      ? effectiveHeardPersonIds(existing)
      : uniqueStrings([...effectiveHeardPersonIds(existing), personId]);
    const updated: Line = {
      ...existing,
      deletedAt: undefined,
      personId: personIds[0],
      personIds,
      heardPersonIds,
      source: strongerSource(existing.source, source),
      ...(!encounter.isSimulated ? { heardAt: existing.heardAt ?? turn.timestamp, encounterId } : {}),
      meaning: {
        ...existing.meaning,
        ...(enText ? { en: existing.meaning.en || enText } : {}),
        ...(meaningText ? { [lang]: existing.meaning[lang] || meaningText } : {}),
      },
      sound: ensureBiSound(existing.sound, existing.nativeScript, diary.languageCode),
    };
    lines[existingIdx] = updated;
    return { diary: { ...diary, updatedAt: nowIso(), lines }, lineId: updated.id };
  }

  const createdAt = nowIso();
  const createdMeaning: Bi = {
    ...(enText && lineKey(enText) !== key ? { en: enText } : {}),
    ...(meaningText && lineKey(meaningText) !== key ? { [lang]: meaningText } : {}),
  };
  const created: Line = {
    id: newId('line'),
    personId,
    personIds: [personId],
    ...(encounter.isSimulated ? {} : { heardPersonIds: [personId], heardAt: turn.timestamp, encounterId }),
    who,
    nativeScript: turn.nativeScript.trim(),
    sound: ensureBiSound(turn.romanized ? { [lang]: turn.romanized } : {}, turn.nativeScript, diary.languageCode),
    meaning: createdMeaning,
    state: 'not_tried',
    source,
    createdAt,
  };
  return {
    diary: { ...diary, updatedAt: createdAt, lines: [...lines, created] },
    lineId: created.id,
  };
}

/** Explicitly saves a useful phrase (e.g. from Pretend) as a `'new'` starter line with zero fake tries. */
export function keepSpokenLine(
  diary: Diary,
  personId: string,
  line: { who: 'you' | 'them'; nativeScript: string; meaning: string | Bi; sound?: string | Bi; situation?: string },
  user: UserLanguage
): { diary: Diary; added: number } {
  const result = addStarterLines(diary, personId, [line], user, line.situation);
  // Mark it as kept (also when it was already there as a starter line), so "Your <language>" lists it.
  // Kept is not real talk and records no try.
  const key = lineKey(line.nativeScript ?? '');
  if (!key) return result;
  const at = nowIso();
  let stamped = false;
  const lines = (result.diary.lines ?? []).map((l) => {
    if (stamped || l.deletedAt || l.keptAt || l.who !== line.who || lineKey(l.nativeScript) !== key) return l;
    if (!effectivePersonIds(l).includes(personId)) return l;
    stamped = true;
    return { ...l, keptAt: at };
  });
  return stamped ? { ...result, diary: { ...result.diary, lines } } : result;
}

/* ---- line management (LineSheet) ---- */

export function softDeleteLine(diary: Diary, lineId: string, at = nowIso()): Diary {
  return patchLine(diary, lineId, (l) => ({ ...l, deletedAt: at }));
}

export function undoDeleteLine(diary: Diary, lineId: string): Diary {
  return patchLine(diary, lineId, (l) => {
    const next = { ...l };
    delete next.deletedAt;
    return next;
  });
}

export function fixLineMeaning(
  diary: Diary,
  lineId: string,
  input: {
    nativeScript: string;
    meaning: Bi | string;
    sound?: Bi | string;
    user?: UserLanguage;
  }
): Diary {
  const target = diary.lines?.find((l) => l.id === lineId);
  if (!target) return diary;

  const oldKey = lineKey(target.nativeScript);
  const nextNative = input.nativeScript.trim() || target.nativeScript;
  const newKey = lineKey(nextNative);
  const aliases = uniqueStrings([...(target.aliases ?? []), ...(oldKey && oldKey !== newKey ? [oldKey] : [])]);
  const lang = biKey(input.user ?? 'en-IN');

  const nextMeaning: Bi =
    typeof input.meaning === 'object' && input.meaning
      ? { ...target.meaning, ...input.meaning }
      : {
          ...(oldKey === newKey ? target.meaning : {}),
          [lang]: input.meaning.trim(),
        };

  const rawSound: Bi =
    typeof input.sound === 'object' && input.sound
      ? input.sound
      : typeof input.sound === 'string' && input.sound.trim()
        ? { [lang]: input.sound.trim() }
        : {};
  const nextSound = ensureBiSound(rawSound, nextNative, diary.languageCode);

  return patchLine(diary, lineId, (l) => ({
    ...l,
    nativeScript: nextNative,
    meaning: nextMeaning,
    sound: nextSound,
    ...(aliases.length ? { aliases } : {}),
  }));
}

export function linkLinePerson(diary: Diary, lineId: string, personId: string, linked?: boolean): Diary {
  return patchLine(diary, lineId, (l) => {
    const current = effectivePersonIds(l);
    const shouldLink = linked ?? !current.includes(personId);
    const nextIds = shouldLink ? uniqueStrings([...current, personId]) : current.filter((id) => id !== personId);
    if (nextIds.length === 0) return l;
    return {
      ...l,
      personId: nextIds[0],
      personIds: nextIds,
    };
  });
}

/* ---- what came through & append-only tries ---- */

function strongest(a: LineState, b: LineState): LineState {
  const rank: LineState[] = ['not_tried', 'keep_trying', 'came_through'];
  return rank[Math.max(rank.indexOf(a), rank.indexOf(b))];
}

/** Blue belongs to the word, so a word that has come through is blue in every line that uses it. */
export function markWords(diary: Diary, words: string[]): Diary {
  const known = new Set(diary.knownWords ?? []);
  words
    .map(wordKey)
    .filter(Boolean)
    .forEach((w) => known.add(w));
  return { ...diary, updatedAt: nowIso(), knownWords: [...known] };
}

export interface AppendTryInput {
  lineId: string;
  /** Optional nativeScript fallback for virtual practice items (e.g. price-by-ear items not stored in `diary.lines`). */
  nativeScript?: string;
  skill?: SkillKind;
  how: TryHow;
  where: TryWhere;
  at?: string;
  hitWords?: string[];
  /** Optional encounter turn ID when recorded in live Talk, allowing retraction if swapped to `them`. */
  turnId?: string;
  /** False for silent mental self-check (`"Say in your head"`), which NEVER awards `#0A2BD6` blue. */
  earnedBlue?: boolean;
  /** F24: Sample / Pretend tries NEVER count toward progress or blue words. */
  mocked?: boolean;
}

export function appendTry(diary: Diary, input: AppendTryInput): Diary {
  if (input.mocked) return diary;
  const line = diary.lines?.find((l) => l.id === input.lineId);
  if (line?.isSimulated) return diary;
  const rawNative = line?.nativeScript ?? input.nativeScript ?? '';
  const key = lineKey(rawNative);
  if (!key) return diary;

  const at = input.at ?? nowIso();
  const skill: SkillKind = input.skill ?? (line ? (line.who === 'you' ? 'say' : 'catch') : 'catch');
  const succeeded = input.how === 'alone' || input.how === 'peeked';
  const earnedBlue = skill === 'say' && (input.earnedBlue ?? true);
  const entry: TryRecord = {
    id: newId('try'),
    lineKey: key,
    lineId: line ? line.id : input.lineId,
    skill,
    how: input.how,
    where: input.where,
    at,
    ...(input.turnId ? { turnId: input.turnId } : {}),
    ...(input.earnedBlue === false ? { earnedBlue: false } : {}),
  };

  if (!line) {
    return {
      ...diary,
      updatedAt: at,
      tries: [...(diary.tries ?? []), entry],
    };
  }

  let next = patchLine(diary, line.id, (l) => ({
    ...l,
    triedAt: at,
    state:
      succeeded && (skill === 'catch' || earnedBlue)
        ? 'came_through'
        : strongest(l.state, 'keep_trying'),
  }));
  next = {
    ...next,
    updatedAt: at,
    tries: [...(next.tries ?? []), entry],
  };

  // Brand v0.1 invariant: #0A2BD6 blue (`knownWords`) is strictly for spoken words where YOU were understood.
  if (skill === 'say' && earnedBlue) {
    const wordsToMark = succeeded ? wordsOf(line.nativeScript) : (input.hitWords ?? []);
    if (wordsToMark.length > 0) next = markWords(next, wordsToMark);
  }
  return next;
}

export function recordTry(
  diary: Diary,
  lineId: string,
  cameThrough: boolean,
  hitWords: string[],
  opts?: { how?: TryHow; where?: TryWhere; at?: string; mocked?: boolean; skill?: SkillKind; turnId?: string; earnedBlue?: boolean }
): Diary {
  return appendTry(diary, {
    lineId,
    skill: opts?.skill,
    how: opts?.how ?? (cameThrough ? 'alone' : 'missed'),
    where: opts?.where ?? 'practice',
    at: opts?.at,
    hitWords,
    turnId: opts?.turnId,
    earnedBlue: opts?.earnedBlue,
    mocked: opts?.mocked,
  });
}

export function isKnown(line: Line, known: ReadonlySet<string>): boolean {
  const words = wordsOf(line.nativeScript);
  return line.state === 'came_through' || (words.length > 0 && words.every((w) => known.has(w)));
}

/* ---- what they told you ---- */

export function keepNote(
  diary: Diary,
  note: { personId: string; content: string; from: 'person' | 'sign'; encounterId?: string }
): Diary {
  const content = note.content.trim();
  if (!content || diary.cityNotes.some((n) => n.personId === note.personId && n.content === content)) return diary;
  const createdAt = nowIso();
  const made: CityNote = {
    id: newId('note'),
    title: '',
    content,
    category: 'place',
    createdAt,
    personId: note.personId,
    from: note.from,
    sourceEncounterId: note.encounterId,
  };
  return { ...diary, updatedAt: createdAt, cityNotes: [made, ...diary.cityNotes] };
}

/* ---- reading a line ---- */

/** The meaning in the reader's language: stored -> the app's own translation of a starter line -> English -> Hindi. */
export function meaningOf(line: Pick<Line, 'meaning'>, user: UserLanguage): string {
  return pickMeaning(line.meaning, user);
}

/**
 * How the line sounds, in the reader's script. English and Hindi readers get the stored sound; other
 * readers get the stored Devanagari sound re-lettered into their script when it can be (Hindi and Marathi
 * readers see it as is), else one worked out from the native script. Nothing is stored.
 */
export function soundOf(line: Pick<Line, 'sound' | 'nativeScript'>, language: LanguageCode, user: UserLanguage): string {
  const own = line.sound[biKey(user)]?.trim();
  if (own) return own;
  if (user !== 'en-IN' && !readsDevanagari(user) && line.sound.hi?.trim() && language !== 'hi-IN' && language !== 'mr-IN') {
    return soundFor(line.nativeScript, language, user) || devanagariSoundFor(line.sound.hi, user);
  }
  if (readsDevanagari(user) && line.sound.hi?.trim()) return line.sound.hi.trim();
  return soundFor(line.nativeScript, language, user);
}

/* ---- moving across from the earlier app & v2 -> v3 upgrade ---- */

const KIND_HINTS: Array<[PersonKind, RegExp]> = [
  ['auto', /\b(auto|rickshaw|driver|meter|fare|cab|taxi|ride)\b/i],
  ['tea', /\b(tea|chai|coffee|cafe|darshini|kaapi)\b/i],
  ['food', /\b(food|lunch|dosa|meals?|mess|restaurant|waiter|vada|thali|canteen|dhaba|sweets?)\b/i],
  ['veg', /\b(vegetables?|market|fruit|flowers?|mandi|vendor|bazaar)\b/i],
  ['landlord', /\b(landlord|rent|owner|flat|apartment)\b/i],
  ['guard', /\b(guard|security|watchman)\b/i],
  ['metro', /\b(metro|station|bus|conductor|ticket|train|ferry|tram)\b/i],
  ['chemist', /\b(chemist|pharmacy|medicine)\b/i],
  ['hotel', /\b(hotel|reception|check-?in)\b/i],
  ['neighbour', /\b(neighbou?r)\b/i],
  ['shop', /\b(shop|store|kirana)\b/i],
];

function kindFor(text: string): PersonKind | undefined {
  return KIND_HINTS.find(([, pattern]) => pattern.test(text))?.[0];
}

function migrateV1ToV2(diary: Diary): Diary {
  const language: LanguageCode = LANGUAGES[diary.languageCode] ? diary.languageCode : 'kn-IN';
  const encounters = diary.encounters ?? [];
  const vocab = diary.vocab ?? [];
  const phrases = diary.prepPhrases ?? [];
  const notes = diary.cityNotes ?? [];
  const attempts = diary.practiceAttempts ?? [];

  const { people, lines } = starterPeople(language, diary.createdAt);
  const known = new Set<string>();

  const personFor = (kind: PersonKind, label?: string): Person => {
    const found = people.find((p) => p.kind === kind && (p.label ?? '') === (label ?? ''));
    if (found) return found;
    const person: Person = { id: newId('person'), kind, label, createdAt: diary.createdAt };
    people.push(person);
    return person;
  };
  const find = (who: Line['who'], native: string) =>
    lines.findIndex((l) => l.who === who && lineKey(l.nativeScript) === lineKey(native));
  const put = (line: Line) => {
    const at = find(line.who, line.nativeScript);
    if (at < 0) return void lines.push(line);
    const old = lines[at];
    const personIds = uniqueStrings([...effectivePersonIds(old), ...effectivePersonIds(line)]);
    const heardPersonIds = uniqueStrings([
      ...effectiveHeardPersonIds(old),
      ...(line.heardAt ? [line.personId] : []),
    ]);
    lines[at] = {
      ...old,
      personId: personIds[0],
      personIds,
      ...(heardPersonIds.length ? { heardPersonIds } : {}),
      ...(line.heardAt && (!old.heardAt || line.heardAt > old.heardAt)
        ? { heardAt: line.heardAt, source: strongerSource(old.source, line.source), encounterId: line.encounterId }
        : {}),
      state: strongest(old.state, line.state),
      sound: { ...line.sound, ...old.sound },
      meaning: { ...line.meaning, ...old.meaning },
      fromId: old.fromId ?? line.fromId,
      ...(old.keptAt ?? line.keptAt ? { keptAt: old.keptAt ?? line.keptAt } : {}),
      isSimulated: Boolean(old.isSimulated && line.isSimulated) || undefined,
    };
  };

  const pretend = new Set(encounters.filter((e) => e.isSimulated).map((e) => e.id));

  const personOfEncounter = new Map<string, Person>();
  const movedEncounters = encounters.map((encounter) => {
    const kind = kindFor(`${encounter.title} ${encounter.scenario} ${encounter.locationLabel}`);
    const label = encounter.locationLabel || encounter.title || undefined;
    const person = kind ? personFor(kind) : personFor('other', label);
    const at = encounter.endedAt ?? encounter.startedAt;
    if (!encounter.isSimulated && at && (!person.lastTalkedAt || at > person.lastTalkedAt)) person.lastTalkedAt = at;
    personOfEncounter.set(encounter.id, person);
    for (const turn of encounter.turns ?? []) {
      if (turn.superseded || !turn.nativeScript?.trim()) continue;
      const mine = turn.speaker === 'user';
      const meaning = turn.englishMeaning || (mine ? turn.originalText : turn.translatedText);
      put({
        id: newId('line'),
        personId: person.id,
        personIds: [person.id],
        ...(encounter.isSimulated ? {} : { heardPersonIds: [person.id] }),
        who: mine ? 'you' : 'them',
        nativeScript: turn.nativeScript,
        sound: turn.romanized ? { en: turn.romanized } : {},
        meaning: meaning && meaning !== turn.nativeScript ? { en: meaning } : {},
        state: 'not_tried',
        ...(encounter.isSimulated
          ? { source: 'starter' as const }
          : {
              source: mine ? ('phone' as const) : ('them' as const),
              heardAt: turn.timestamp || at,
              encounterId: encounter.id,
            }),
        createdAt: turn.timestamp || at,
        fromId: turn.id,
        isSimulated: encounter.isSimulated || undefined,
      });
    }
    return { ...encounter, personId: person.id };
  });

  for (const item of vocab) {
    const encounter = encounters.find((e) => e.id === item.sourceEncounterId);
    const person =
      personOfEncounter.get(item.sourceEncounterId ?? '') ??
      personFor(kindFor(`${item.context} ${item.english}`) ?? 'anyone');
    const key = lineKey(item.nativeScript);
    const turn = encounter?.turns?.find((t) => !t.superseded && lineKey(t.nativeScript).includes(key));
    const who: Line['who'] = turn && turn.speaker !== 'user' ? 'them' : 'you';
    const isSim = Boolean(item.isSimulated || pretend.has(item.sourceEncounterId ?? ''));
    const tried = !isSim && (item.attempts > 0 || attempts.some((a) => a.vocabId === item.id));
    const through = !isSim && (item.readySolo || attempts.some((a) => a.vocabId === item.id && a.verdict === 'mastered'));
    const state: LineState = through ? 'came_through' : tried ? 'keep_trying' : 'not_tried';
    if (through && who === 'you') wordsOf(item.nativeScript).forEach((w) => known.add(w));
    put({
      id: newId('line'),
      personId: person.id,
      personIds: [person.id],
      ...(isSim ? {} : { heardPersonIds: [person.id] }),
      who,
      nativeScript: item.nativeScript,
      sound: item.romanized ? { en: item.romanized } : {},
      meaning: { en: item.english },
      state,
      ...(isSim
        ? { source: 'starter' as const }
        : {
            source: who === 'them' ? ('them' as const) : ('phone' as const),
            heardAt: item.createdAt,
            encounterId: item.sourceEncounterId,
          }),
      createdAt: item.createdAt,
      fromId: item.id,
      isSimulated: isSim || undefined,
    });
  }

  for (const phrase of phrases) {
    if (!phrase.nativeScript?.trim()) continue;
    const kind: PersonKind = phrase.category === 'transit' ? 'auto' : phrase.category === 'food' ? 'tea' : 'anyone';
    const person = personFor(kind);
    put({
      id: newId('line'),
      personId: person.id,
      personIds: [person.id],
      who: 'you',
      nativeScript: phrase.nativeScript,
      sound: phrase.romanized ? { en: phrase.romanized } : {},
      meaning: { en: phrase.english },
      state: 'not_tried',
      source: 'starter',
      createdAt: diary.createdAt,
      fromId: phrase.id,
    });
  }

  const movedNotes = notes.map((note) =>
    note.isSimulated || pretend.has(note.sourceEncounterId ?? '')
      ? note
      : {
          ...note,
          personId: (personOfEncounter.get(note.sourceEncounterId ?? '') ?? personFor('anyone')).id,
        }
  );

  return {
    ...diary,
    languageCode: language,
    encounters: movedEncounters,
    cityNotes: movedNotes,
    people,
    lines,
    knownWords: [...known],
  };
}

function upgradeV2ToV3(diary: Diary): Diary {
  const language: LanguageCode = LANGUAGES[diary.languageCode] ? diary.languageCode : 'kn-IN';
  const rawLines = diary.lines ?? [];
  const mergedMap = new Map<string, Line>();
  const deletedLines: Line[] = [];

  // Track real (non-simulated) states before merging so simulated lines never synthesize fake TryRecords.
  const realStateByGroup = new Map<string, { state: LineState; at: string }>();

  for (const line of rawLines) {
    if (line.deletedAt) {
      deletedLines.push({
        ...line,
        personIds: effectivePersonIds(line),
        sound: ensureBiSound(line.sound, line.nativeScript, language),
      });
      continue;
    }
    const key = lineKey(line.nativeScript);
    if (!key) continue;
    const groupKey = `${line.who}|${key}`;

    if (!line.isSimulated && line.state !== 'not_tried') {
      const prev = realStateByGroup.get(groupKey);
      const at = line.triedAt ?? line.heardAt ?? line.createdAt;
      if (!prev) {
        realStateByGroup.set(groupKey, { state: line.state, at });
      } else {
        realStateByGroup.set(groupKey, {
          state: strongest(prev.state, line.state),
          at: at > prev.at ? at : prev.at,
        });
      }
    }

    const existing = mergedMap.get(groupKey);
    if (!existing) {
      mergedMap.set(groupKey, {
        ...line,
        personIds: effectivePersonIds(line),
        ...(line.heardAt || line.heardPersonIds?.length
          ? { heardPersonIds: effectiveHeardPersonIds(line) }
          : {}),
        sound: ensureBiSound(line.sound, line.nativeScript, language),
      });
    } else {
      const personIds = uniqueStrings([...effectivePersonIds(existing), ...effectivePersonIds(line)]);
      const heardPersonIds = uniqueStrings([
        ...effectiveHeardPersonIds(existing),
        ...effectiveHeardPersonIds(line),
      ]);
      const createdAt = existing.createdAt <= line.createdAt ? existing.createdAt : line.createdAt;
      const heardAt =
        existing.heardAt && line.heardAt
          ? existing.heardAt >= line.heardAt
            ? existing.heardAt
            : line.heardAt
          : existing.heardAt ?? line.heardAt;
      const triedAt =
        existing.triedAt && line.triedAt
          ? existing.triedAt >= line.triedAt
            ? existing.triedAt
            : line.triedAt
          : existing.triedAt ?? line.triedAt;
      const latestEncounterId =
        line.heardAt && (!existing.heardAt || line.heardAt >= existing.heardAt)
          ? line.encounterId ?? existing.encounterId
          : existing.encounterId ?? line.encounterId;

      mergedMap.set(groupKey, {
        ...existing,
        personId: personIds[0],
        personIds,
        ...(heardPersonIds.length ? { heardPersonIds } : {}),
        createdAt,
        ...(heardAt ? { heardAt } : {}),
        ...(triedAt ? { triedAt } : {}),
        ...(latestEncounterId ? { encounterId: latestEncounterId } : {}),
        state: strongest(existing.state, line.state),
        source: strongerSource(existing.source, line.source),
        meaning: mergeBi(existing.meaning, line.meaning),
        sound: ensureBiSound(mergeBi(existing.sound, line.sound), existing.nativeScript, language),
        ...(laterOf(existing.keptAt, line.keptAt) ? { keptAt: laterOf(existing.keptAt, line.keptAt) } : {}),
        fromId: existing.fromId ?? line.fromId,
        isSimulated: Boolean(existing.isSimulated && line.isSimulated) || undefined,
        ...(existing.aliases?.length || line.aliases?.length
          ? { aliases: uniqueStrings([...(existing.aliases ?? []), ...(line.aliases ?? [])]) }
          : {}),
      });
    }
  }

  const dedupedLines = [...mergedMap.values(), ...deletedLines];
  const tries: TryRecord[] = [...(diary.tries ?? [])];
  const existingTryKeys = new Set(tries.map((t) => `${t.skill}|${t.lineKey}`));

  const simVocabIds = new Set(
    (diary.vocab ?? []).filter((v) => v.isSimulated).map((v) => v.id)
  );
  const realAttempts = (diary.practiceAttempts ?? []).filter((a) => !simVocabIds.has(a.vocabId));

  for (const line of mergedMap.values()) {
    const key = lineKey(line.nativeScript);
    const skill: SkillKind = line.who === 'you' ? 'say' : 'catch';
    const tryGroup = `${skill}|${key}`;
    if (existingTryKeys.has(tryGroup)) continue;

    const matchingAttempts = realAttempts.filter((a) => lineKey(a.targetNative) === key);
    if (matchingAttempts.length > 0 && skill === 'say') {
      for (const att of matchingAttempts) {
        tries.push({
          id: newId('try'),
          lineKey: key,
          lineId: line.id,
          skill,
          how: att.verdict === 'mastered' ? 'alone' : 'missed',
          where: 'practice',
          at: att.timestamp || line.triedAt || line.createdAt,
        });
      }
      existingTryKeys.add(tryGroup);
      continue;
    }

    const realInfo = realStateByGroup.get(`${line.who}|${key}`);
    if (!realInfo) continue;
    if (realInfo.state === 'came_through') {
      tries.push({
        id: newId('try'),
        lineKey: key,
        lineId: line.id,
        skill,
        how: 'alone',
        where: 'practice',
        at: realInfo.at,
      });
      existingTryKeys.add(tryGroup);
    } else if (realInfo.state === 'keep_trying') {
      tries.push({
        id: newId('try'),
        lineKey: key,
        lineId: line.id,
        skill,
        how: 'missed',
        where: 'practice',
        at: realInfo.at,
      });
      existingTryKeys.add(tryGroup);
    }
  }

  return {
    ...diary,
    languageCode: language,
    lines: dedupedLines,
    tries,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

/**
 * Upgrades any v1 or v2 Diary to v3 (`schemaVersion: 3`) while leaving all legacy fields intact.
 * Idempotent: running it again returns the exact same reference.
 */
export function moveDiaryAcross(diary: Diary): Diary {
  if (diary.people && diary.lines && diary.schemaVersion === CURRENT_SCHEMA_VERSION) {
    return diary;
  }
  try {
    const v2 = diary.people && diary.lines ? diary : migrateV1ToV2(diary);
    return (v2.schemaVersion ?? 2) >= CURRENT_SCHEMA_VERSION ? v2 : upgradeV2ToV3(v2);
  } catch {
    return diary;
  }
}

/** The earlier app filled an empty phone with two sample diaries. True if this is one nobody has used. */
export function isUntouchedSample(diary: Diary): boolean {
  const sample = [createSeededBengaluruDiary(), createSeededDormantChennaiDiary()].find((d) => d.id === diary.id);
  if (!sample) return false;
  const essence = (d: Diary) =>
    JSON.stringify([d.prepPhrases, d.encounters, d.vocab, d.cityNotes, d.practiceAttempts, d.pinnedPhraseIds ?? []]);
  return essence(sample) === essence(diary);
}

/* ---- portable JSON backup (Save a copy / Bring back a copy) ---- */

export interface BackupProfile {
  language: UserLanguage;
  loud: boolean;
  begun: boolean;
}

export interface SarthaBackupPayload {
  version: number;
  exportedAt: string;
  profile: BackupProfile;
  diaries: Diary[];
  activeId: string | null;
}

export function exportBackupJson(input: {
  diaries: Diary[];
  activeId: string | null;
  profile: BackupProfile;
  exportedAt?: string;
}): string {
  const payload: SarthaBackupPayload = {
    version: CURRENT_SCHEMA_VERSION,
    exportedAt: input.exportedAt ?? nowIso(),
    profile: {
      language: isUserLanguage(input.profile.language) ? input.profile.language : 'en-IN',
      loud: Boolean(input.profile.loud),
      begun: Boolean(input.profile.begun),
    },
    diaries: input.diaries.map(moveDiaryAcross),
    activeId: input.activeId,
  };
  return JSON.stringify(payload, null, 2);
}

function isValidTryRecord(raw: unknown): raw is TryRecord {
  if (!raw || typeof raw !== 'object') return false;
  const t = raw as Partial<TryRecord>;
  return (
    typeof t.id === 'string' &&
    typeof t.lineKey === 'string' &&
    typeof t.lineId === 'string' &&
    (t.skill === 'say' || t.skill === 'catch') &&
    (t.how === 'alone' || t.how === 'peeked' || t.how === 'missed') &&
    (t.where === 'practice' || t.where === 'real') &&
    typeof t.at === 'string' &&
    !Number.isNaN(Date.parse(t.at))
  );
}

function mergeTwoDiaries(base: Diary, incoming: Diary): Diary {
  const a = moveDiaryAcross(base);
  const b = moveDiaryAcross(incoming);

  const peopleById = new Map<string, Person>();
  const personRemap = new Map<string, string>();

  for (const p of a.people ?? []) peopleById.set(p.id, p);
  for (const p of b.people ?? []) {
    const match = [...peopleById.values()].find(
      (x) =>
        x.id === p.id ||
        (x.kind === p.kind &&
          (x.label ?? '').toLowerCase() === (p.label ?? '').toLowerCase() &&
          (x.place ?? '').toLowerCase() === (p.place ?? '').toLowerCase())
    );
    if (match) {
      personRemap.set(p.id, match.id);
      const lastTalkedAt =
        match.lastTalkedAt && p.lastTalkedAt
          ? match.lastTalkedAt >= p.lastTalkedAt
            ? match.lastTalkedAt
            : p.lastTalkedAt
          : match.lastTalkedAt ?? p.lastTalkedAt;
      peopleById.set(match.id, {
        ...match,
        ...(lastTalkedAt ? { lastTalkedAt } : {}),
        forgottenAt: match.forgottenAt && p.forgottenAt ? match.forgottenAt : undefined,
      });
    } else {
      personRemap.set(p.id, p.id);
      peopleById.set(p.id, p);
    }
  }

  const remapIds = (ids: ReadonlyArray<string>) => uniqueStrings(ids.map((id) => personRemap.get(id) ?? id));
  const remappedIncomingLines = (b.lines ?? []).map((l) => {
    const personIds = remapIds(effectivePersonIds(l));
    const heardPersonIds = remapIds(effectiveHeardPersonIds(l));
    return {
      ...l,
      personId: personIds[0] ?? l.personId,
      personIds,
      ...(heardPersonIds.length ? { heardPersonIds } : {}),
    };
  });

  const encMap = new Map<string, Encounter>();
  for (const e of a.encounters ?? []) encMap.set(e.id, e);
  for (const e of b.encounters ?? []) {
    if (!encMap.has(e.id)) {
      encMap.set(e.id, {
        ...e,
        personId: e.personId ? (personRemap.get(e.personId) ?? e.personId) : undefined,
      });
    }
  }

  const noteMap = new Map<string, CityNote>();
  for (const n of a.cityNotes ?? []) noteMap.set(n.id, n);
  for (const n of b.cityNotes ?? []) {
    const remappedPerson = n.personId ? (personRemap.get(n.personId) ?? n.personId) : undefined;
    const dup = [...noteMap.values()].some((x) => x.personId === remappedPerson && x.content === n.content);
    if (!noteMap.has(n.id) && !dup) {
      noteMap.set(n.id, { ...n, personId: remappedPerson });
    }
  }

  const tryMap = new Map<string, TryRecord>();
  const trySig = new Set<string>();
  for (const t of [...(a.tries ?? []), ...(b.tries ?? [])]) {
    if (!isValidTryRecord(t)) continue;
    const sig = `${t.lineKey}|${t.skill}|${t.how}|${t.where}|${t.at}`;
    if (tryMap.has(t.id) || trySig.has(sig)) continue;
    tryMap.set(t.id, t);
    trySig.add(sig);
  }

  return upgradeV2ToV3({
    ...a,
    updatedAt: a.updatedAt >= b.updatedAt ? a.updatedAt : b.updatedAt,
    lastVisitedAt:
      a.lastVisitedAt && b.lastVisitedAt
        ? a.lastVisitedAt >= b.lastVisitedAt
          ? a.lastVisitedAt
          : b.lastVisitedAt
        : a.lastVisitedAt ?? b.lastVisitedAt,
    people: [...peopleById.values()],
    lines: [...(a.lines ?? []), ...remappedIncomingLines],
    encounters: [...encMap.values()].sort((x, y) => (y.endedAt ?? y.startedAt).localeCompare(x.endedAt ?? x.startedAt)),
    cityNotes: [...noteMap.values()],
    knownWords: uniqueStrings([...(a.knownWords ?? []), ...(b.knownWords ?? [])]),
    tries: [...tryMap.values()].sort((x, y) => x.at.localeCompare(y.at)),
    schemaVersion: 2, // force upgradeV2ToV3 to merge combined lines cleanly
  });
}

export function importBackupJson(
  rawJson: string,
  current?: { diaries: Diary[]; activeId: string | null; profile: BackupProfile }
):
  | { ok: true; diaries: Diary[]; activeId: string | null; profile: BackupProfile }
  | { ok: false; error: 'invalid_json' | 'invalid_shape' } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'invalid_json' };
  }

  // Accept either a wrapped `{ version, diaries, profile, activeId }` backup or a raw `Diary[]` array.
  const obj = Array.isArray(parsed)
    ? { diaries: parsed, activeId: null, profile: current?.profile }
    : (parsed as Partial<SarthaBackupPayload> | null);

  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.diaries) || obj.diaries.length === 0) {
    return { ok: false, error: 'invalid_shape' };
  }

  const validDiaries: Diary[] = [];
  for (const item of obj.diaries) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.city !== 'string' ||
      !item.city.trim() ||
      typeof item.languageCode !== 'string' ||
      !(item.languageCode in LANGUAGES)
    ) {
      return { ok: false, error: 'invalid_shape' };
    }
    const sanitizedTries = Array.isArray(item.tries) ? item.tries.filter(isValidTryRecord) : undefined;
    validDiaries.push(
      moveDiaryAcross({
        ...item,
        prepPhrases: Array.isArray(item.prepPhrases) ? item.prepPhrases : [],
        encounters: Array.isArray(item.encounters) ? item.encounters : [],
        vocab: Array.isArray(item.vocab) ? item.vocab : [],
        cityNotes: Array.isArray(item.cityNotes) ? item.cityNotes : [],
        practiceAttempts: Array.isArray(item.practiceAttempts) ? item.practiceAttempts : [],
        ...(sanitizedTries ? { tries: sanitizedTries } : {}),
      })
    );
  }

  let mergedDiaries: Diary[];
  if (!current || current.diaries.length === 0) {
    mergedDiaries = validDiaries;
  } else {
    mergedDiaries = [...current.diaries.map(moveDiaryAcross)];
    for (const incoming of validDiaries) {
      const idx = mergedDiaries.findIndex(
        (d) =>
          d.id === incoming.id ||
          (d.city.trim().toLowerCase() === incoming.city.trim().toLowerCase() &&
            d.languageCode === incoming.languageCode)
      );
      if (idx >= 0) {
        mergedDiaries[idx] = mergeTwoDiaries(mergedDiaries[idx], incoming);
      } else {
        mergedDiaries.push(incoming);
      }
    }
  }

  const rawProfile = obj.profile;
  const profile: BackupProfile = {
    language: isUserLanguage(rawProfile?.language) ? rawProfile.language : (current?.profile.language ?? 'en-IN'),
    loud: typeof rawProfile?.loud === 'boolean' ? rawProfile.loud : (current?.profile.loud ?? true),
    begun: mergedDiaries.length > 0 && (typeof rawProfile?.begun === 'boolean' ? rawProfile.begun : true),
  };

  const preferredActive =
    (typeof obj.activeId === 'string' && mergedDiaries.some((d) => d.id === obj.activeId) ? obj.activeId : null) ??
    (current?.activeId && mergedDiaries.some((d) => d.id === current.activeId) ? current.activeId : null) ??
    mergedDiaries[0]?.id ??
    null;

  return {
    ok: true,
    diaries: mergedDiaries,
    activeId: preferredActive,
    profile,
  };
}

/* ---- the cities a reader can pick ---- */

/** Every city, except those that speak the reader's own language (a Tamil reader is not offered Chennai). */
export function citiesFor(user: UserLanguage): CityInfo[] {
  return CITIES.filter((c) => c.languageCode !== user);
}
