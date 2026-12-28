import type { LanguageCode, PracticePart } from '@/types';
import { toLatin } from '@/lib/script';
import { isOne, numberWordValue } from './numbers';

/* Which words of a practised line were heard. Only for showing: Sarvam Prism decides if it came through. */

const HIT = 0.7;

export function splitWords(text: string): string[] {
  return text
    .split(/[\s,.!?।॥;:"“”()]+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word));
}

/** Spelling differences that do not change the sound: haaki and haki, thumba and tumba. */
function loose(latin: string): string {
  return latin
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    // The transcript may write the English word for what is said as kaapi.
    .replace(/^kaapp?i$/, 'coffee')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/([a-z])\1/g, '$1')
    .replace(/ph/g, 'f')
    .replace(/chh/g, 'ch')
    .replace(/([tdbkgsz])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j');
}

function closeness(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

/** 0 to 1: how alike two spellings sound, in any script. */
export function soundsAlike(a: string, b: string, lang?: LanguageCode): number {
  return closeness(loose(toLatin(a, lang)), loose(toLatin(b, lang)));
}

/** "15" was heard, and "fifteen" was the word. */
function sameNumber(target: string, heard: string): boolean {
  if (!/^\p{Nd}+$/u.test(heard)) return false;
  const digits = toLatin(heard);
  return digits === '1' ? isOne(target) : String(numberWordValue(target)) === digits;
}

/** Compares a target word with a heard one, working each word's sound out only once. */
function wordComparer(lang: LanguageCode): (target: string, heard: string) => number {
  const sounds = new Map<string, string>();
  const soundOf = (word: string) => {
    const known = sounds.get(word) ?? loose(toLatin(word, lang));
    sounds.set(word, known);
    return known;
  };
  return (target, heard) => {
    if (sameNumber(target, heard)) return 1;
    return closeness(soundOf(target), soundOf(heard));
  };
}

/** Do two Latin sound lines say the same words? */
export function soundLinesAgree(ours: string, theirs: string): boolean {
  const mine = splitWords(ours);
  const other = splitWords(theirs);
  if (mine.length === 0 || mine.length !== other.length || /[^\x00-\x7F]/.test(theirs.replace(/[₹’‘“”–—]/g, ''))) {
    return false;
  }
  // A vowel dropped or added teaches the word wrong: "swalp" for swalpa, "mattare" for matte.
  const beats = (word: string) => loose(word).match(/[aeiou]+/g)?.length ?? 0;
  if (mine.some((word, i) => beats(other[i]) !== beats(word))) return false;
  const scores = mine.map((word, i) => closeness(loose(word), loose(other[i])));
  return Math.min(...scores) >= 0.6 && scores.reduce((sum, score) => sum + score, 0) / scores.length >= 0.75;
}

interface Match {
  target: string;
  heard: string;
  score: number;
}

/** Best pairing of target words with heard words, in order. A word may be heard split in two, or two run together. */
function pair(target: string[], heard: string[], lang: LanguageCode): Match[] {
  const alike = wordComparer(lang);
  type Cell = { score: number; matches: Match[] };
  const grid: Cell[][] = [];
  for (let i = 0; i <= target.length; i += 1) {
    grid.push([]);
    for (let j = 0; j <= heard.length; j += 1) {
      if (i === 0) {
        grid[i].push({ score: 0, matches: [] });
        continue;
      }
      const word = target[i - 1];
      const options: Cell[] = [
        { score: grid[i - 1][j].score, matches: [...grid[i - 1][j].matches, { target: word, heard: '', score: 0 }] },
      ];
      if (j > 0) {
        options.push(grid[i][j - 1]);
        const one = alike(word, heard[j - 1]);
        const before = grid[i - 1][j - 1];
        options.push({
          // A small push to line words up in place, so a miss can say what was heard instead.
          score: before.score + one + 0.05,
          matches: [...before.matches, { target: word, heard: heard[j - 1], score: one }],
        });
      }
      if (j > 1) {
        const both = `${heard[j - 2]}${heard[j - 1]}`;
        const split = alike(word, both);
        const before = grid[i - 1][j - 2];
        if (split >= HIT) {
          options.push({
            score: before.score + split,
            matches: [...before.matches, { target: word, heard: `${heard[j - 2]} ${heard[j - 1]}`, score: split }],
          });
        }
      }
      if (i > 1 && j > 0) {
        const run = alike(`${target[i - 2]}${word}`, heard[j - 1]);
        const before = grid[i - 2][j - 1];
        if (run >= HIT) {
          options.push({
            score: before.score + run * 2,
            matches: [
              ...before.matches,
              { target: target[i - 2], heard: heard[j - 1], score: run },
              { target: word, heard: heard[j - 1], score: run },
            ],
          });
        }
      }
      grid[i].push(options.reduce((best, option) => (option.score > best.score ? option : best)));
    }
  }
  return grid[target.length][heard.length].matches;
}

/** The share of a line's words that were heard, 0 to 1. */
export function lineMatch(targetLine: string, heardLine: string, lang: LanguageCode): number {
  const matches = pair(splitWords(targetLine), splitWords(heardLine), lang);
  return matches.length === 0 ? 0 : matches.filter((match) => match.score >= HIT).length / matches.length;
}

/**
 * The line word by word. It never contradicts the decision: a line that came through has no
 * missed word, and one that did not has at least one.
 */
export function alignParts(targetLine: string, heardLine: string, lang: LanguageCode, cameThrough: boolean): PracticePart[] {
  const target = splitWords(targetLine);
  if (cameThrough) return target.map((word) => ({ target: word, hit: true }));

  const matches = pair(target, splitWords(heardLine), lang);
  if (matches.length > 0 && matches.every((match) => match.score >= HIT)) {
    // Compare again without forgiving long vowels and doubled letters, to find the weakest word.
    const strict = matches.map((match) =>
      sameNumber(match.target, match.heard)
        ? 1
        : closeness(toLatin(match.target, lang).toLowerCase(), toLatin(match.heard, lang).toLowerCase())
    );
    matches[strict.indexOf(Math.min(...strict))].score = 0;
  }
  return matches.map(({ target: word, heard, score }) =>
    score >= HIT ? { target: word, hit: true } : { target: word, hit: false, ...(heard ? { heard } : {}) }
  );
}
