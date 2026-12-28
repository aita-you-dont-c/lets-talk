import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Diary, Line } from '@/types';
import { CITIES } from '@/lib/content/people';
import {
  getCachedTtsClip,
  hasCachedTtsForText,
  hydrateAudioCacheIndex,
  MAX_CACHED_TTS_CLIPS,
  putCachedTtsClip,
  resetAudioCacheForTests,
  TTS_CACHE_NAME,
  ttsCacheKey,
} from '@/lib/audioCache';
import { buildPracticeQueue, DAY_MS, lineSkillStatus, type PracticeItem } from '@/lib/learn';
import { appendTry, createCity } from '@/lib/storage/sartha';
import { linesOf } from '@/lib/view';
import {
  createPracticeSession,
  currentPracticeItem,
  practiceReducer,
  type PracticeSessionState,
} from '@/flows/practiceFlow';

function makeKannadaDiary(): { diary: Diary; sayLine: Line; catchLine: Line; sayItem: PracticeItem; catchItem: PracticeItem } {
  const diary = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
  const tea = diary.people![0];
  const starter = linesOf(diary, tea.id).starter;
  const sayLine = starter.find((l) => l.who === 'you' && l.nativeScript.trim().split(/\s+/).length >= 2)!;
  const catchLine = starter.find((l) => l.who === 'them')!;

  const queue = buildPracticeQueue(diary, { mode: 'person', personId: tea.id, online: true });
  const sayItem = queue.find((q) => q.kind === 'say' && q.line.id === sayLine.id) ?? {
    id: `item-${sayLine.id}`,
    kind: 'say' as const,
    line: sayLine,
    personId: tea.id,
    status: lineSkillStatus(diary, sayLine, 'say'),
  };
  const catchItem = queue.find((q) => q.kind === 'catch') ?? {
    id: `item-${catchLine.id}`,
    kind: 'catch' as const,
    line: catchLine,
    personId: tea.id,
    status: lineSkillStatus(diary, catchLine, 'catch'),
    choices: [
      { en: 'How much sugar?', hi: 'कितनी चीनी?' },
      { en: 'No change', hi: 'छुट्टे नहीं हैं' },
      { en: 'Cash only', hi: 'सिर्फ़ नक़द' },
    ] as [
      { en: string; hi: string },
      { en: string; hi: string },
      { en: string; hi: string },
    ],
    correctIndex: 1,
  };
  return { diary, sayLine, catchLine, sayItem, catchItem };
}

function makeMockCacheStorage() {
  const stores = new Map<string, Map<string, Response>>();
  const mockCaches = {
    open: vi.fn(async (name: string) => {
      let store = stores.get(name);
      if (!store) {
        store = new Map<string, Response>();
        stores.set(name, store);
      }
      return {
        put: async (req: RequestInfo | URL, res: Response) => {
          const url = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
          store!.set(url, res.clone());
        },
        match: async (req: RequestInfo | URL) => {
          const url = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
          const hit = store!.get(url);
          return hit ? hit.clone() : undefined;
        },
        delete: async (req: RequestInfo | URL) => {
          const url = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url;
          return store!.delete(url);
        },
        keys: async () => [...store!.keys()].map((url) => new Request(url)),
      } as unknown as Cache;
    }),
    delete: vi.fn(async (name: string) => stores.delete(name)),
  };
  return { stores, mockCaches };
}

describe('audioCache (60-clip LRU offline TTS cache)', () => {
  beforeEach(async () => {
    vi.unstubAllGlobals();
    await resetAudioCacheForTests();
  });

  afterEach(async () => {
    await resetAudioCacheForTests();
    vi.unstubAllGlobals();
  });

  it('produces deterministic keys separated by language, pace, mode, and trimmed text', () => {
    const k1 = ttsCacheKey('  ಒಂದು ಟೀ ಕೊಡಿ  ', 'kn-IN', 1, 'expressive');
    const k2 = ttsCacheKey('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 1.0, 'expressive');
    const kSlow = ttsCacheKey('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 0.82, 'expressive');
    const kLive = ttsCacheKey('ಒಂದು ಟೀ ಕೊಡಿ', 'kn-IN', 1, 'live');
    const kTamil = ttsCacheKey('ಒಂದು ಟೀ ಕೊಡಿ', 'ta-IN', 1, 'expressive');

    expect(k1).toBe(k2);
    expect(k1).not.toBe(kSlow);
    expect(k1).not.toBe(kLive);
    expect(k1).not.toBe(kTamil);
  });

  it('supports in-memory Node fallback, synchronous text lookup, and hit/miss retrieval', async () => {
    const text = 'ಎಷ್ಟು ಆಯ್ತು?';
    const key = ttsCacheKey(text, 'kn-IN', 1, 'expressive');

    expect(hasCachedTtsForText(text, 'kn-IN')).toBe(false);
    expect(await getCachedTtsClip(key)).toBeNull();

    await putCachedTtsClip(key, { audioBase64: 'AAAABBBB', mimeType: 'audio/wav' }, { text, languageCode: 'kn-IN' });

    expect(hasCachedTtsForText(text, 'kn-IN')).toBe(true);
    expect(hasCachedTtsForText(text, 'ta-IN')).toBe(false);
    expect(await getCachedTtsClip(key)).toEqual({ audioBase64: 'AAAABBBB', mimeType: 'audio/wav' });
  });

  it('enforces 60-clip LRU eviction and promotes accessed clips', async () => {
    expect(MAX_CACHED_TTS_CLIPS).toBe(60);

    const keys: string[] = [];
    for (let i = 0; i < 60; i += 1) {
      const text = `phrase-${i}`;
      const k = ttsCacheKey(text, 'kn-IN', 1, 'expressive');
      keys.push(k);
      await putCachedTtsClip(k, { audioBase64: `b64-${i}` }, { text, languageCode: 'kn-IN' });
    }

    // Touch clip 0 so clip 1 becomes the least recently used entry.
    expect(await getCachedTtsClip(keys[0])).toEqual({ audioBase64: 'b64-0', mimeType: 'audio/wav' });

    // Insert clip 60 -> evicts clip 1, keeps clip 0.
    const k60 = ttsCacheKey('phrase-60', 'kn-IN', 1, 'expressive');
    await putCachedTtsClip(k60, { audioBase64: 'b64-60' }, { text: 'phrase-60', languageCode: 'kn-IN' });

    expect(await getCachedTtsClip(keys[0])).toEqual({ audioBase64: 'b64-0', mimeType: 'audio/wav' });
    expect(await getCachedTtsClip(keys[1])).toBeNull();
    expect(hasCachedTtsForText('phrase-1', 'kn-IN')).toBe(false);
    expect(hasCachedTtsForText('phrase-0', 'kn-IN')).toBe(true);
    expect(hasCachedTtsForText('phrase-60', 'kn-IN')).toBe(true);
  });

  it('keeps hasCachedTtsForText true if another pace variant remains after eviction', async () => {
    const sharedText = 'ಒಂದು ಟೀ';
    const kNormal = ttsCacheKey(sharedText, 'kn-IN', 1, 'expressive');
    const kSlow = ttsCacheKey(sharedText, 'kn-IN', 0.82, 'expressive');

    await putCachedTtsClip(kNormal, { audioBase64: 'normal' }, { text: sharedText, languageCode: 'kn-IN' });
    for (let i = 0; i < 59; i += 1) {
      const t = `filler-${i}`;
      await putCachedTtsClip(ttsCacheKey(t, 'kn-IN', 1, 'expressive'), { audioBase64: `f-${i}` }, { text: t, languageCode: 'kn-IN' });
    }
    // Insert slow variant (evicts kNormal, leaving kSlow cached for the same text)
    await putCachedTtsClip(kSlow, { audioBase64: 'slow' }, { text: sharedText, languageCode: 'kn-IN' });

    expect(await getCachedTtsClip(kNormal)).toBeNull();
    expect(await getCachedTtsClip(kSlow)).toEqual({ audioBase64: 'slow', mimeType: 'audio/wav' });
    expect(hasCachedTtsForText(sharedText, 'kn-IN')).toBe(true);
  });

  it('hydrates synchronous index and respects LRU cap with Cache Storage (sartha-tts-v1)', async () => {
    const { stores, mockCaches } = makeMockCacheStorage();
    vi.stubGlobal('caches', mockCaches);

    const text = 'ನಮಸ್ಕಾರ';
    const key = ttsCacheKey(text, 'kn-IN', 1, 'expressive');
    await putCachedTtsClip(key, { audioBase64: 'WAVE123', mimeType: 'audio/mpeg' }, { text, languageCode: 'kn-IN' });

    expect(mockCaches.open).toHaveBeenCalledWith(TTS_CACHE_NAME);
    expect(stores.get(TTS_CACHE_NAME)?.size).toBe(1);

    // Simulate page reload by clearing in-memory structures without deleting Cache Storage.
    const savedMap = new Map(stores.get(TTS_CACHE_NAME)!);
    await resetAudioCacheForTests();
    stores.set(TTS_CACHE_NAME, savedMap);

    expect(hasCachedTtsForText(text, 'kn-IN')).toBe(false);
    await hydrateAudioCacheIndex();
    expect(hasCachedTtsForText(text, 'kn-IN')).toBe(true);
    expect(await getCachedTtsClip(key)).toEqual({ audioBase64: 'WAVE123', mimeType: 'audio/mpeg' });
  });
});

describe('practiceFlow (recall-first say & listening catch state machine)', () => {
  it('starts say items hidden and awards how: "alone" on direct spoken recall', () => {
    const { diary, sayItem, sayLine } = makeKannadaDiary();
    const soundParts = (sayLine.sound.en ?? '').split(/\s+/).filter(Boolean);
    const nativeWords = sayLine.nativeScript.split(/\s+/).filter(Boolean);

    let state = createPracticeSession([sayItem]);
    expect(state.card.reveal).toBe('hidden');
    expect(state.card.peeked).toBe(false);
    expect(state.card.feedback.key).toBe('recallPrompt');

    state = practiceReducer(state, {
      type: 'APPLY_EVAL',
      spokenTranscript: sayLine.nativeScript,
      verdict: 'mastered',
      cameThrough: true,
      masteryProbability: 0.88,
      parts: nativeWords.map((target) => ({ target, hit: true })),
      soundParts,
      nativeWords,
      userLanguage: 'en-IN',
      languageCode: 'kn-IN',
      mocked: false,
    });

    expect(state.card.reveal).toBe('full');
    expect(state.card.through).toBe(true);
    expect(state.card.feedback.key).toBe('recalledAlone');
    expect(state.card.marks?.every((m) => m.hit)).toBe(true);
    expect(state.card.pendingTry).toEqual({
      lineId: sayLine.id,
      skill: 'say',
      how: 'alone',
      where: 'practice',
      hitWords: nativeWords,
      mocked: false,
    });

    // Verify 2 distinct IST days rule via appendTry + lineSkillStatus
    const day1 = appendTry(diary, { ...state.card.pendingTry!, at: '2026-12-27T04:00:00.000Z' });
    expect(lineSkillStatus(day1, sayLine, 'say', Date.parse('2026-12-27T10:00:00.000Z')).stage).toBe('getting_there');
    const day2 = appendTry(day1, { ...state.card.pendingTry!, at: '2026-12-28T04:00:00.000Z' });
    expect(lineSkillStatus(day2, sayLine, 'say', Date.parse('2026-12-28T10:00:00.000Z')).stage).toBe('known');
  });

  it('downgrades to how: "peeked" after Show sound -> Show full line or Hear it', () => {
    const { sayItem, sayLine } = makeKannadaDiary();
    const soundParts = (sayLine.sound.en ?? '').split(/\s+/).filter(Boolean);
    const nativeWords = sayLine.nativeScript.split(/\s+/).filter(Boolean);

    let s1 = createPracticeSession([sayItem]);
    s1 = practiceReducer(s1, { type: 'PEEK_SOUND' });
    expect(s1.card.reveal).toBe('sound');
    expect(s1.card.peeked).toBe(true);

    s1 = practiceReducer(s1, { type: 'PEEK_FULL' });
    expect(s1.card.reveal).toBe('full');
    expect(s1.card.peeked).toBe(true);

    s1 = practiceReducer(s1, {
      type: 'APPLY_EVAL',
      spokenTranscript: sayLine.nativeScript,
      verdict: 'mastered',
      cameThrough: true,
      masteryProbability: 0.91,
      soundParts,
      nativeWords,
      userLanguage: 'en-IN',
      languageCode: 'kn-IN',
    });
    expect(s1.card.pendingTry?.how).toBe('peeked');
    expect(s1.card.feedback.key).toBe('cameThrough');

    // Hear it path only reveals full line and marks peeked once audio actually plays (HEAR_STARTED)
    let s2 = createPracticeSession([sayItem]);
    s2 = practiceReducer(s2, { type: 'HEAR_IT', slow: false });
    expect(s2.card.reveal).toBe('hidden');
    expect(s2.card.peeked).toBe(false);
    expect(s2.card.heardOnce).toBe(false);
    s2 = practiceReducer(s2, { type: 'HEAR_STARTED', slow: false, userInitiated: true });
    expect(s2.card.reveal).toBe('full');
    expect(s2.card.peeked).toBe(true);
    expect(s2.card.heardOnce).toBe(true);
    s2 = practiceReducer(s2, { type: 'HEAR_FINISHED' });
    s2 = practiceReducer(s2, {
      type: 'APPLY_EVAL',
      spokenTranscript: sayLine.nativeScript,
      cameThrough: true,
      masteryProbability: 0.85,
      soundParts,
      nativeWords,
      userLanguage: 'en-IN',
      languageCode: 'kn-IN',
    });
    expect(s2.card.pendingTry?.how).toBe('peeked');
  });

  it('prompts honest self-check on uncertain (0.50..0.69) noise result: Yes -> peeked, Not yet -> missed', () => {
    const { sayItem, sayLine } = makeKannadaDiary();
    const soundParts = (sayLine.sound.en ?? '').split(/\s+/).filter(Boolean);
    const nativeWords = sayLine.nativeScript.split(/\s+/).filter(Boolean);

    let state: PracticeSessionState = createPracticeSession([sayItem]);
    state = practiceReducer(state, {
      type: 'APPLY_EVAL',
      spokenTranscript: sayLine.nativeScript,
      cameThrough: false,
      masteryProbability: 0.58,
      verdict: 'uncertain',
      soundParts,
      nativeWords,
      userLanguage: 'en-IN',
      languageCode: 'kn-IN',
      mocked: true,
    });

    expect(state.card.reveal).toBe('full');
    expect(state.card.awaitingSelfCheck).toBe('noise');
    expect(state.card.feedback.key).toBe('uncertainAsk');
    expect(state.card.pendingTry).toBeNull();

    const yes = practiceReducer(state, {
      type: 'RESOLVE_SELF_CHECK',
      gotIt: true,
      soundPartsCount: soundParts.length,
      nativeWords,
    });
    expect(yes.card.awaitingSelfCheck).toBeNull();
    expect(yes.card.pendingTry).toEqual({
      lineId: sayLine.id,
      skill: 'say',
      how: 'peeked',
      where: 'practice',
      hitWords: nativeWords,
      mocked: true,
    });

    const no = practiceReducer(state, { type: 'RESOLVE_SELF_CHECK', gotIt: false });
    expect(no.card.awaitingSelfCheck).toBeNull();
    expect(no.card.pendingTry).toEqual({
      lineId: sayLine.id,
      skill: 'say',
      how: 'missed',
      where: 'practice',
      hitWords: [],
      mocked: true,
    });
  });

  it('shows word-part alignment marks on < 0.50 / keep_practicing and ignores mocked tries in appendTry', () => {
    const { diary, sayItem, sayLine } = makeKannadaDiary();
    const nativeWords = sayLine.nativeScript.split(/\s+/).filter(Boolean);
    const soundParts = (sayLine.sound.en ?? '').split(/\s+/).filter(Boolean);

    let state = createPracticeSession([sayItem]);
    state = practiceReducer(state, {
      type: 'APPLY_EVAL',
      spokenTranscript: 'some wrong transcript',
      cameThrough: false,
      masteryProbability: 0.32,
      verdict: 'keep_practicing',
      parts: nativeWords.map((target, i) => ({
        target,
        hit: i === 0,
        heard: i === 1 ? 'ಹಾಗೆ' : target,
      })),
      soundParts,
      nativeWords,
      userLanguage: 'en-IN',
      languageCode: 'kn-IN',
      mocked: true,
    });

    expect(state.card.reveal).toBe('full');
    expect(state.card.through).toBe(false);
    expect(state.card.pendingTry?.how).toBe('missed');
    expect(state.card.pendingTry?.mocked).toBe(true);
    expect(state.card.pendingTry?.hitWords).toEqual([nativeWords[0]]);
    if (soundParts.length === nativeWords.length && nativeWords.length >= 2) {
      expect(state.card.marks?.[0].hit).toBe(true);
      expect(state.card.marks?.[1].hit).toBe(false);
      expect(state.card.marks?.[1].off).toBeTruthy();
      expect(state.card.feedback.key).toBe('missed');
    }

    // Mocked tries never mutate diary.tries or knownWords
    const afterMock = appendTry(diary, state.card.pendingTry!);
    expect(afterMock.tries ?? []).toHaveLength(diary.tries?.length ?? 0);
    expect(afterMock.knownWords ?? []).toHaveLength(diary.knownWords?.length ?? 0);
  });

  it('applies zero TryRecord penalty on silence or empty transcript', () => {
    const { sayItem, sayLine } = makeKannadaDiary();
    const nativeWords = sayLine.nativeScript.split(/\s+/).filter(Boolean);
    const soundParts = (sayLine.sound.en ?? '').split(/\s+/).filter(Boolean);

    let state = createPracticeSession([sayItem]);
    state = practiceReducer(state, { type: 'APPLY_SILENCE' });
    expect(state.card.feedback.key).toBe('heardNothing');
    expect(state.card.pendingTry).toBeNull();
    expect(state.card.misses).toBe(0);

    state = practiceReducer(state, {
      type: 'APPLY_EVAL',
      spokenTranscript: '   ...  ',
      soundParts,
      nativeWords,
      userLanguage: 'en-IN',
      languageCode: 'kn-IN',
    });
    expect(state.card.feedback.key).toBe('heardNothing');
    expect(state.card.pendingTry).toBeNull();
    expect(state.card.misses).toBe(0);
  });

  it('supports Say-in-your-head mental recall flow without awarding alone or fake blue knownWords', () => {
    const { diary, sayItem, sayLine } = makeKannadaDiary();
    let state = createPracticeSession([sayItem]);
    state = practiceReducer(state, { type: 'HEAD_CHECK_START' });
    expect(state.card.reveal).toBe('full');
    expect(state.card.peeked).toBe(true);
    expect(state.card.awaitingSelfCheck).toBe('head');

    const gotIt = practiceReducer(state, { type: 'RESOLVE_SELF_CHECK', gotIt: true });
    expect(gotIt.card.feedback.key).toBe('notedTryAloud');
    expect(gotIt.card.pendingTry).toEqual({
      lineId: sayLine.id,
      skill: 'say',
      how: 'peeked',
      where: 'practice',
      hitWords: [],
      earnedBlue: false,
      mocked: false,
    });
    expect(gotIt.card.marks).toBeNull();

    // Brand v0.1: silent mental recall must NEVER turn words #0A2BD6 blue
    const afterSilent = appendTry(diary, gotIt.card.pendingTry!);
    expect(afterSilent.knownWords ?? []).toEqual([]);
    expect(afterSilent.lines?.find((l) => l.id === sayLine.id)?.state).toBe('keep_trying');

    const notYet = practiceReducer(state, { type: 'RESOLVE_SELF_CHECK', gotIt: false });
    expect(notYet.card.pendingTry?.how).toBe('missed');
  });

  it('handles Catch-it listening drill: first-try alone, slow-replay peeked, wrong miss + single record, and offline skip', () => {
    const { diary, catchItem, sayItem } = makeKannadaDiary();
    const rightIdx = catchItem.correctIndex!;
    const wrongIdx = (rightIdx + 1) % 3;
    const wrongIdx2 = (rightIdx + 2) % 3;

    // 1. First-try right without slow replay => 'alone', zero knownWords pollution
    let s1 = createPracticeSession([catchItem]);
    expect(s1.card.reveal).toBe('hidden');
    s1 = practiceReducer(s1, { type: 'PICK_CHOICE', index: rightIdx });
    expect(s1.card.reveal).toBe('full');
    expect(s1.card.feedback.key).toBe('catchRight');
    expect(s1.card.pendingTry).toEqual({
      lineId: catchItem.line.id,
      skill: 'catch',
      how: 'alone',
      where: 'practice',
      hitWords: [],
      mocked: false,
    });
    const afterCatch = appendTry(diary, { ...s1.card.pendingTry!, at: new Date(Date.now() - DAY_MS).toISOString() });
    expect(afterCatch.knownWords ?? []).toHaveLength(diary.knownWords?.length ?? 0);

    // 2. Failed autoplay (HEAR_IT without HEAR_STARTED) does NOT mark heardOnce or peeked; confirmed slow replay does
    let s2 = createPracticeSession([catchItem]);
    s2 = practiceReducer(s2, { type: 'HEAR_IT', slow: false, userInitiated: false });
    s2 = practiceReducer(s2, { type: 'HEAR_FINISHED' });
    expect(s2.card.heardOnce).toBe(false);
    expect(s2.card.peeked).toBe(false);

    s2 = practiceReducer(s2, { type: 'HEAR_IT', slow: true, userInitiated: true });
    s2 = practiceReducer(s2, { type: 'HEAR_STARTED', slow: true, userInitiated: true });
    expect(s2.card.reveal).toBe('hidden');
    expect(s2.card.peeked).toBe(true);
    s2 = practiceReducer(s2, { type: 'PICK_CHOICE', index: rightIdx });
    expect(s2.card.pendingTry?.how).toBe('peeked');

    // 3. Wrong choice => dashed list + requestSlowReplay + single 'missed' record
    let s3 = createPracticeSession([catchItem]);
    s3 = practiceReducer(s3, { type: 'PICK_CHOICE', index: wrongIdx });
    expect(s3.card.wrongIndices).toEqual([wrongIdx]);
    expect(s3.card.requestSlowReplay).toBe(true);
    expect(s3.card.feedback.key).toBe('catchWrong');
    expect(s3.card.pendingTry?.how).toBe('missed');

    s3 = practiceReducer(s3, { type: 'CLEAR_SLOW_REPLAY' });
    s3 = practiceReducer(s3, { type: 'PICK_CHOICE', index: wrongIdx2 });
    expect(s3.card.wrongIndices).toEqual([wrongIdx, wrongIdx2]);
    expect(s3.card.pendingTry).toBeNull(); // miss recorded only once

    s3 = practiceReducer(s3, { type: 'PICK_CHOICE', index: rightIdx });
    expect(s3.card.reveal).toBe('full');
    expect(s3.card.catchAnswered).toBe(true);
    expect(s3.card.pendingTry).toBeNull(); // never overwrites initial miss
    expect(s3.results[catchItem.line.id]).toBe('missed');

    // 4. Offline uncached audio skips cleanly to next item without penalty
    let s4 = createPracticeSession([catchItem, sayItem]);
    s4 = practiceReducer(s4, { type: 'AUDIO_UNAVAILABLE_OFFLINE' });
    expect(s4.skippedItemIds).toEqual([catchItem.id]);
    expect(s4.results).toEqual({});
    expect(currentPracticeItem(s4)?.id).toBe(sayItem.id);

    // 5. Skipping the only catch item ends the session cleanly
    let s5 = createPracticeSession([catchItem]);
    s5 = practiceReducer(s5, { type: 'AUDIO_UNAVAILABLE_OFFLINE' });
    expect(s5.over).toBe(true);
    expect(s5.skippedItemIds).toEqual([catchItem.id]);
    expect(s5.results).toEqual({});
  });
});
