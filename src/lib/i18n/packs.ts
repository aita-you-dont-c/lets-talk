import type { BiKey } from '@/types';
import type { ReaderPack } from './pack';
import kn from './lang/kn';
import ta from './lang/ta';
import te from './lang/te';
import mr from './lang/mr';
import bn from './lang/bn';
import ml from './lang/ml';
import gu from './lang/gu';
import pa from './lang/pa';
import od from './lang/od';

/** Every reader language other than English and Hindi. Written by Claude; not yet checked by native readers. */
export const PACKS: Readonly<Partial<Record<BiKey, ReaderPack>>> = { kn, ta, te, mr, bn, ml, gu, pa, od };

export const packOf = (key: BiKey): ReaderPack | undefined => PACKS[key];
