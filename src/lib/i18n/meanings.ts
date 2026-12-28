import type { Bi, BiKey, UserLanguage } from '@/types';
import { STARTER_MEANINGS } from '@/lib/content/starters';
import { STOCK_MEANINGS } from '@/lib/sarvam/phrasebook';
import { BI_KEYS, biKey, pickBi } from './languages';
import { PACKS } from './packs';

/*
 * Meanings in the reader's language, for lines saved before there were 11 reader languages.
 * Old saved lines carry `{ en, hi }` only. When their English is one of the app's own starter or stock
 * meanings, the reader's translation is looked up here at read time; nothing is rewritten in storage.
 */

const norm = (text: string) => text.normalize('NFC').trim().toLowerCase().replace(/[’']/g, "'");

const KNOWN = new Map<string, Bi>();

function remember(en: string, hi: string, pick: (key: BiKey) => string | undefined) {
  const bi: Bi = { en, hi };
  for (const key of BI_KEYS) {
    if (key === 'en' || key === 'hi') continue;
    const value = pick(key);
    if (value) bi[key] = value;
  }
  if (!KNOWN.has(norm(en))) KNOWN.set(norm(en), bi);
}

for (const [id, [en, hi]] of Object.entries(STARTER_MEANINGS) as Array<[keyof typeof STARTER_MEANINGS, readonly [string, string]]>) {
  remember(en, hi, (key) => PACKS[key]?.meanings[id]);
}
for (const [id, [en, hi]] of Object.entries(STOCK_MEANINGS) as Array<[keyof typeof STOCK_MEANINGS, readonly [string, string]]>) {
  remember(en, hi, (key) => PACKS[key]?.stock[id]);
}

/** All 11 languages of one of the app's own meanings, found by its English or Hindi. */
export function knownMeaning(text: Bi | undefined | null): Bi | undefined {
  if (!text) return undefined;
  const byEn = text.en ? KNOWN.get(norm(text.en)) : undefined;
  if (byEn) return byEn;
  if (!text.hi) return undefined;
  const hi = norm(text.hi);
  for (const bi of KNOWN.values()) if (bi.hi && norm(bi.hi) === hi) return bi;
  return undefined;
}

/**
 * A line's meaning for this reader: the stored one in the reader's language, else the app's own
 * translation of a starter/stock meaning, else English, else Hindi, else any stored language. Never blank
 * when anything is stored.
 */
export function pickMeaning(meaning: Bi | undefined | null, user: UserLanguage): string {
  const key = biKey(user);
  const own = meaning?.[key]?.trim();
  if (own) return own;
  const known = key === 'en' || key === 'hi' ? undefined : knownMeaning(meaning)?.[key];
  return known || pickBi(meaning, user);
}

/** The stored meaning with the app's own translations filled in for every reader (non-destructive copy). */
export function fillMeaning(meaning: Bi): Bi {
  const known = knownMeaning(meaning);
  return known ? { ...known, ...Object.fromEntries(Object.entries(meaning).filter(([, v]) => v?.trim())) } : meaning;
}
