/** What the last sign said, so you can go and ask about it. In memory only: a reload forgets it. */
export interface SignLine {
  meaning: string;
  sound: string;
  nativeScript: string;
}

export interface SignFound {
  items: SignLine[];
  /** Only when no single line could be read. */
  headline: string;
  /** Our own drawing, so there is nothing true to keep. */
  sample?: boolean;
}

let last: { diaryId: string; found: SignFound } | null = null;

export const rememberSign = (diaryId: string, found: SignFound) => {
  last = { diaryId, found };
};
export const signFound = (diaryId: string): SignFound | null => (last?.diaryId === diaryId ? last.found : null);
export const lastSign = (diaryId: string): SignLine[] => signFound(diaryId)?.items.filter((i) => i.nativeScript) ?? [];
