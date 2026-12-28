import type { LanguageCode, LineState, MasteryStage, PersonKind } from '@/types';
import type { STRINGS } from './strings';
import type { STARTER_MEANINGS } from '@/lib/content/starters';
import type { STOCK_MEANINGS } from '@/lib/sarvam/phrasebook';

/*
 * Everything the app itself says, in one reader language other than English and Hindi
 * (those two live in `strings.ts` and the content files as the original [en, hi] pairs).
 * One file per language in `./lang/`. TypeScript checks that every key exists and that every
 * function entry takes the same arguments as the English one.
 */

type Widen<T> = T extends string ? string : T;

export type StringTable = { -readonly [K in keyof typeof STRINGS]: Widen<(typeof STRINGS)[K][0]> };

export type CityId =
  | 'bengaluru-kn' | 'chennai-ta' | 'mumbai-mr' | 'hyderabad-te' | 'kolkata-bn' | 'kochi-ml' | 'delhi-hi'
  | 'ahmedabad-gu' | 'amritsar-pa' | 'bhubaneswar-od' | 'mysuru-kn' | 'coimbatore-ta' | 'pune-mr'
  | 'visakhapatnam-te' | 'thiruvananthapuram-ml' | 'lucknow-hi' | 'jaipur-hi' | 'surat-gu' | 'ludhiana-pa'
  | 'cuttack-od';

export interface KindPack {
  /** "The tea stall": how the person shows on Home. */
  name: string;
  /** Where they are; '' when there is nothing honest to say. */
  where: string;
  /** "Seller": the person speaking, beside their line. */
  they: string;
  /** "a tea seller": who the pretend chat plays. */
  pretend: string;
}

export interface ReaderPack {
  strings: StringTable;
  lineStates: Record<LineState, string>;
  masteryStages: Record<MasteryStage, string>;
  /** Meanings of the starter lines (`src/lib/content/starters.ts`). */
  meanings: Record<keyof typeof STARTER_MEANINGS, string>;
  /** Meanings of the stock street lines (`src/lib/sarvam/phrasebook.ts`). */
  stock: Record<keyof typeof STOCK_MEANINGS, string>;
  /** Every `kind` except `other` names a job, never a person. `where` may be ''. */
  kinds: Record<PersonKind, KindPack>;
  /** Each taught language's name, and "Your <language>" as Home's progress heading says it. */
  languages: Record<LanguageCode, { name: string; yours: string }>;
  /** City names, in this language's script. */
  cities: Record<CityId, string>;
  /** "Someone different each time", for people met in passing (autos, metro). */
  eachTime: string;
}
