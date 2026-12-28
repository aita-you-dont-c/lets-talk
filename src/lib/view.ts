import type { Diary, Encounter, LanguageCode, Line, Person, UserLanguage } from '@/types';
import { CITIES, KINDS, LANGUAGES } from '@/lib/content/people';
import { STARTERS } from '@/lib/content/starters';
import { translate } from '@/lib/i18n/strings';
import { pickBi, readerOf } from '@/lib/i18n/languages';
import type { CurlScript } from '@/lib/curl';
import { effectivePersonIds, isHeardWith, isKnown, lineKey } from '@/lib/storage/sartha';

/* Reading what is kept, in the user's language. */

const pick = pickBi;

export const nameOf = (person: Person, user: UserLanguage) =>
  (person.kind === 'other' && person.label) || person.label || pick(KINDS[person.kind].name, user);

/** Disambiguates two people of the same kind when `place` is set (e.g., "Tea stall · Indiranagar"). */
export const personLabel = (person: Person, user: UserLanguage) => {
  const base = nameOf(person, user);
  return person.place ? `${base} · ${person.place}` : base;
};

/** "Seller": the person speaking. */
export const theyOf = (person: Person, user: UserLanguage) =>
  (person.kind === 'other' && person.label) || pick(KINDS[person.kind].they, user);

/** "the tea stall", in the middle of a sentence. Jobs the user typed stay as they typed them. */
export const nameInSentence = (person: Person, user: UserLanguage) => {
  const name = nameOf(person, user);
  return user !== 'en-IN' || person.kind === 'other' || Boolean(person.label) ? name : name[0].toLowerCase() + name.slice(1);
};

/** "The seller", at the start of a sentence (or lowercase "the seller" after "To"). */
export const theyInSentence = (person: Person, user: UserLanguage, lowercaseArticle = false) => {
  const they = theyOf(person, user);
  if (user !== 'en-IN' || person.kind === 'anyone' || (!person.label && person.kind === 'other')) return they;
  if (/^(the|a|an|my)\s+/i.test(they)) {
    return lowercaseArticle ? they[0].toLowerCase() + they.slice(1) : they;
  }
  const rest = person.kind === 'other' && person.label ? they : `${they[0].toLowerCase()}${they.slice(1)}`;
  return `${lowercaseArticle ? 'the' : 'The'} ${rest}`;
};

/** What they do, in English, for the models: "tea seller", not just "Seller". */
export const jobOf = (person: Person) =>
  (person.kind === 'other' && person.label) || person.label || pick(KINDS[person.kind].pretend, 'en-IN').replace(/^an?\s+/, '');

export const pretendOf = (person: Person, user: UserLanguage) => {
  const custom = (person.kind === 'other' && person.label) || person.label;
  if (!custom) return pick(KINDS[person.kind].pretend, user);
  if (user !== 'en-IN') return custom;
  if (/^(the|a|an|my)\s+/i.test(custom)) return custom;
  const article = /^[aeiou]/i.test(custom) ? 'an' : 'a';
  return `${article} ${custom}`;
};

export const whereOf = (person: Person, user: UserLanguage) => person.place || pick(KINDS[person.kind].where, user);

export function cityName(diary: Pick<Diary, 'city'>, user: UserLanguage): string {
  const listed = CITIES.find((c) => c.name.en === diary.city);
  return listed ? pick(listed.name, user) : diary.city;
}

export const languageName = (code: LanguageCode, user: UserLanguage) => pick(LANGUAGES[code].name, user);
/** "Your Kannada" */
export const yourLanguage = (code: LanguageCode, user: UserLanguage) => pick(LANGUAGES[code].yours, user);

/** BCP 47 tags: the local script, and a sound line written in the user's script. */
export const scriptTag = (code: LanguageCode) => LANGUAGES[code].scriptTag as CurlScript;
export const soundTag = (code: LanguageCode, user: UserLanguage) => `${scriptTag(code)}-${readerOf(user).script}`;

function starterOrderMap(languageCode: LanguageCode, kind: Person['kind']): Map<string, number> {
  const def = STARTERS[languageCode]?.find((s) => s.kind === kind);
  const map = new Map<string, number>();
  def?.lines.forEach((l, idx) => map.set(`${l.who}|${lineKey(l.native)}`, idx));
  return map;
}

function orderedForPerson(diary: Diary, personId: string, lines: Line[]): Line[] {
  const person = diary.people?.find((p) => p.id === personId);
  if (!person) return lines;
  const order = starterOrderMap(diary.languageCode, person.kind);
  if (order.size === 0) return lines;
  return lines
    .map((line, idx) => ({
      line,
      idx,
      rank: order.get(`${line.who}|${lineKey(line.nativeScript)}`) ?? 1000 + idx,
    }))
    .sort((a, b) => a.rank - b.rank || a.idx - b.idx)
    .map(({ line }) => line);
}

/** A person's active lines in the order a chat goes: heard with them vs starter/prepared. */
export function linesOf(diary: Diary, personId: string): { heard: Line[]; starter: Line[] } {
  const mine = (diary.lines ?? []).filter((l) => !l.deletedAt && effectivePersonIds(l).includes(personId));
  return {
    heard: mine.filter((l) => isHeardWith(l, personId)),
    starter: orderedForPerson(
      diary,
      personId,
      mine.filter((l) => !isHeardWith(l, personId))
    ),
  };
}

export const yourLines = (diary: Diary, personId: string): Line[] =>
  orderedForPerson(
    diary,
    personId,
    (diary.lines ?? []).filter((l) => !l.deletedAt && effectivePersonIds(l).includes(personId) && l.who === 'you')
  );

export const met = (diary: Diary, person: Person) =>
  Boolean(person.lastTalkedAt) || (diary.lines ?? []).some((l) => isHeardWith(l, person.id));

/** Real past encounters for a person (non-simulated, non-empty, within 90 days, newest first, max 20). */
export function pastTalksOf(diary: Diary, personId: string, nowMs = Date.now()): Encounter[] {
  const NINETY_DAYS_MS = 90 * 86_400_000;
  return (diary.encounters ?? [])
    .filter((e) => {
      if (e.isSimulated || e.personId !== personId || !e.turns?.length) return false;
      const atMs = Date.parse(e.endedAt ?? e.startedAt);
      return Number.isNaN(atMs) || nowMs - atMs <= NINETY_DAYS_MS;
    })
    .sort((a, b) => (b.endedAt ?? b.startedAt).localeCompare(a.endedAt ?? a.startedAt))
    .slice(0, 20);
}

/** People on home: whoever you talked to last comes first. */
export function everyone(diary: Diary): Person[] {
  return (diary.people ?? [])
    .filter((p) => !p.forgottenAt)
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (b.p.lastTalkedAt ?? '').localeCompare(a.p.lastTalkedAt ?? '') || a.i - b.i)
    .map(({ p }) => p);
}

/** A line to open with: one that has come through, if there is one. */
export function opener(diary: Diary, personId: string, known: ReadonlySet<string>): Line | undefined {
  const lines = yourLines(diary, personId);
  return lines.find((l) => isKnown(l, known)) ?? lines[0];
}

/** When a line last came up, in a chat or in practice. */
const lastUsed = (l: Line) => [l.heardAt ?? '', l.triedAt ?? '', l.keptAt ?? ''].sort()[2];

/** Every active line heard, said, kept or practised in this city, newest first, each wording once. */
export function everyLine(diary: Diary): Line[] {
  const seen = new Set<string>();
  return (diary.lines ?? [])
    .filter((l) => !l.deletedAt && (l.heardAt || l.keptAt || l.state !== 'not_tried' || l.situation))
    .sort((a, b) => lastUsed(b).localeCompare(lastUsed(a)))
    .filter((l) => {
      const key = `${l.who}|${lineKey(l.nativeScript)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

const DAY = 86_400_000;

/** Odia's LanguageCode is od-IN, but its locale tag is or-IN. */
const dateLocale = (user: UserLanguage) => (user === 'od-IN' ? 'or-IN' : user);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function daysAgo(iso: string, now = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(new Date(iso))) / DAY);
}

export const monthOf = (iso: string, user: UserLanguage, now = new Date()) => {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(dateLocale(user), { month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
};

/** Hindi (and several other languages) say one word for yesterday and tomorrow, so only English says "yesterday"; the rest name the day. */
export function whenText(iso: string, user: UserLanguage, now = new Date()): string {
  const days = daysAgo(iso, now);
  if (days <= 0) return translate(user, 'today');
  if (days === 1 && user === 'en-IN') return translate(user, 'yesterday');
  if (days < 7) return new Date(iso).toLocaleDateString(dateLocale(user), { weekday: 'long' });
  if (days < 14) return translate(user, 'lastWeek');
  return monthOf(iso, user, now);
}
