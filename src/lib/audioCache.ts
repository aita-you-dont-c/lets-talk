import type { UserLanguage } from '@/types';

/*
 * Offline LRU cache for Bulbul TTS playback clips (`sartha-tts-v1`).
 *
 * - Never stores user microphone recordings — only synthesized TTS clips.
 * - Uses browser Cache Storage (`window.caches`) when available, mirrored with
 *   an in-memory LRU index for synchronous `hasCachedTtsForText` lookups.
 * - Falls back seamlessly to the in-memory LRU in Node / Vitest / private modes.
 */

export const TTS_CACHE_NAME = 'sartha-tts-v1';
export const MAX_CACHED_TTS_CLIPS = 60;

export type TtsCacheMode = 'live' | 'expressive';

export interface CachedTtsClip {
  audioBase64: string;
  mimeType: string;
}

interface CacheEntry extends CachedTtsClip {
  key: string;
  text: string;
  languageCode: UserLanguage | '';
  touchedAt: number;
}

interface KeyMeta {
  text: string;
  languageCode: UserLanguage;
}

const CACHE_URL_ORIGIN = 'https://sartha-tts.cache.local/';
const MAX_RECENT_KEY_META = 200;

const memCache = new Map<string, CacheEntry>();
const textIndex = new Map<string, Set<string>>();
const recentKeyMeta = new Map<string, KeyMeta>();

let touchClock = 0;
let hydrated = false;
let hydratePromise: Promise<void> | null = null;

function nextTouch(): number {
  const now = Date.now();
  touchClock = now > touchClock ? now : touchClock + 1;
  return touchClock;
}

function cacheAvailable(): boolean {
  return typeof caches !== 'undefined' && typeof caches?.open === 'function';
}

function cacheRequestUrl(key: string): string {
  return `${CACHE_URL_ORIGIN}${encodeURIComponent(key)}`;
}

function makeTextIndexKey(text: string, languageCode: string): string {
  return `${languageCode}|${text.trim()}`;
}

function addToTextIndex(key: string, text: string, languageCode: string): void {
  const trimmed = text.trim();
  if (!trimmed || !languageCode) return;
  const idxKey = makeTextIndexKey(trimmed, languageCode);
  let bucket = textIndex.get(idxKey);
  if (!bucket) {
    bucket = new Set<string>();
    textIndex.set(idxKey, bucket);
  }
  bucket.add(key);
}

function removeFromTextIndex(key: string, text: string, languageCode: string): void {
  const trimmed = text.trim();
  if (!trimmed || !languageCode) return;
  const idxKey = makeTextIndexKey(trimmed, languageCode);
  const bucket = textIndex.get(idxKey);
  if (!bucket) return;
  bucket.delete(key);
  if (bucket.size === 0) textIndex.delete(idxKey);
}

function recordKeyMeta(key: string, text: string, languageCode: UserLanguage): void {
  if (recentKeyMeta.has(key)) recentKeyMeta.delete(key);
  recentKeyMeta.set(key, { text: text.trim(), languageCode });
  if (recentKeyMeta.size > MAX_RECENT_KEY_META) {
    const oldest = recentKeyMeta.keys().next().value;
    if (oldest !== undefined) recentKeyMeta.delete(oldest);
  }
}

function promoteEntry(entry: CacheEntry): void {
  entry.touchedAt = nextTouch();
  memCache.delete(entry.key);
  memCache.set(entry.key, entry);
}

function insertMemoryEntry(entry: CacheEntry): string[] {
  const existing = memCache.get(entry.key);
  if (existing) {
    removeFromTextIndex(existing.key, existing.text, existing.languageCode);
    memCache.delete(entry.key);
  }
  memCache.set(entry.key, entry);
  addToTextIndex(entry.key, entry.text, entry.languageCode);

  const evictedKeys: string[] = [];
  while (memCache.size > MAX_CACHED_TTS_CLIPS) {
    const oldestKey = memCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = memCache.get(oldestKey);
    memCache.delete(oldestKey);
    if (oldest) {
      removeFromTextIndex(oldest.key, oldest.text, oldest.languageCode);
    }
    evictedKeys.push(oldestKey);
  }
  return evictedKeys;
}

/** Deterministic UTF-8 dual-FNV-1a hash key for `(languageCode, pace, mode, text.trim())`. */
export function ttsCacheKey(
  text: string,
  languageCode: UserLanguage,
  pace = 1,
  mode: TtsCacheMode = 'expressive'
): string {
  const trimmed = text.trim();
  const normalizedPace = Number(pace.toFixed(2));
  const raw = `${languageCode}:${normalizedPace}:${mode}:${trimmed}`;
  const bytes = new TextEncoder().encode(raw);

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    h1 ^= b;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= b ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  h2 ^= h1 >>> 13;
  h2 = Math.imul(h2, 0xc2b2ae35);
  h2 ^= h2 >>> 16;

  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const key = `tts-${part1}${part2}-${bytes.length.toString(36)}`;
  recordKeyMeta(key, trimmed, languageCode);
  return key;
}

async function openCache(): Promise<Cache | null> {
  if (!cacheAvailable()) return null;
  try {
    return await caches.open(TTS_CACHE_NAME);
  } catch {
    return null;
  }
}

async function deleteKeysFromCache(cache: Cache, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await Promise.all(
    keys.map((k) => cache.delete(cacheRequestUrl(k)).catch(() => false))
  );
}

/** Hydrates the synchronous in-memory LRU index from browser Cache Storage (`sartha-tts-v1`). */
export async function hydrateAudioCacheIndex(): Promise<void> {
  if (hydrated) return;
  if (hydratePromise) return hydratePromise;

  hydratePromise = (async () => {
    const cache = await openCache();
    if (!cache) {
      hydrated = true;
      return;
    }
    try {
      const requests = await cache.keys();
      const loaded: CacheEntry[] = [];

      for (const req of requests) {
        try {
          const res = await cache.match(req);
          if (!res) continue;
          const payload = (await res.json()) as Partial<CacheEntry>;
          if (!payload || typeof payload.audioBase64 !== 'string' || !payload.audioBase64) continue;
          const keyFromUrl = decodeURIComponent(req.url.replace(CACHE_URL_ORIGIN, ''));
          const key = typeof payload.key === 'string' && payload.key ? payload.key : keyFromUrl;
          const text = typeof payload.text === 'string' ? payload.text : '';
          const languageCode = (typeof payload.languageCode === 'string' ? payload.languageCode : '') as UserLanguage | '';
          const touchedAt = typeof payload.touchedAt === 'number' ? payload.touchedAt : 0;
          const mimeType = typeof payload.mimeType === 'string' && payload.mimeType ? payload.mimeType : 'audio/wav';
          loaded.push({
            key,
            audioBase64: payload.audioBase64,
            mimeType,
            text,
            languageCode,
            touchedAt,
          });
        } catch {
          // Ignore corrupted single entry
        }
      }

      // Sort oldest -> newest so LRU map order matches last touch time.
      loaded.sort((a, b) => a.touchedAt - b.touchedAt);
      const excessKeys: string[] = [];
      for (const entry of loaded) {
        if (entry.touchedAt > touchClock) touchClock = entry.touchedAt;
        // Do not overwrite entries written while hydration was in flight.
        if (!memCache.has(entry.key)) {
          excessKeys.push(...insertMemoryEntry(entry));
        }
      }
      if (excessKeys.length > 0) {
        await deleteKeysFromCache(cache, excessKeys);
      }
    } catch {
      // Cache Storage may be unavailable or restricted in private contexts
    } finally {
      hydrated = true;
      hydratePromise = null;
    }
  })();

  return hydratePromise;
}

/** Retrieves a cached TTS clip by key and bumps its LRU recency. */
export async function getCachedTtsClip(key: string): Promise<CachedTtsClip | null> {
  const memHit = memCache.get(key);
  if (memHit) {
    promoteEntry(memHit);
    return { audioBase64: memHit.audioBase64, mimeType: memHit.mimeType };
  }

  const cache = await openCache();
  if (!cache) return null;

  try {
    const res = await cache.match(cacheRequestUrl(key));
    if (!res) return null;
    const payload = (await res.json()) as Partial<CacheEntry>;
    if (!payload || typeof payload.audioBase64 !== 'string' || !payload.audioBase64) return null;

    const inferred = recentKeyMeta.get(key);
    const entry: CacheEntry = {
      key,
      audioBase64: payload.audioBase64,
      mimeType: typeof payload.mimeType === 'string' && payload.mimeType ? payload.mimeType : 'audio/wav',
      text: typeof payload.text === 'string' && payload.text ? payload.text : (inferred?.text ?? ''),
      languageCode:
        typeof payload.languageCode === 'string' && payload.languageCode
          ? (payload.languageCode as UserLanguage)
          : (inferred?.languageCode ?? ''),
      touchedAt: nextTouch(),
    };
    const evicted = insertMemoryEntry(entry);
    await deleteKeysFromCache(cache, evicted);
    return { audioBase64: entry.audioBase64, mimeType: entry.mimeType };
  } catch {
    return null;
  }
}

/** Stores a Bulbul TTS clip in memory LRU + Cache Storage (`sartha-tts-v1`), evicting oldest entries beyond 60. */
export async function putCachedTtsClip(
  key: string,
  clip: { audioBase64: string; mimeType?: string },
  meta?: { text?: string; languageCode?: UserLanguage }
): Promise<void> {
  if (!clip.audioBase64) return;
  const inferred = recentKeyMeta.get(key);
  const text = (meta?.text ?? inferred?.text ?? '').trim();
  const languageCode: UserLanguage | '' = meta?.languageCode ?? inferred?.languageCode ?? '';
  const mimeType = clip.mimeType || 'audio/wav';

  const entry: CacheEntry = {
    key,
    audioBase64: clip.audioBase64,
    mimeType,
    text,
    languageCode,
    touchedAt: nextTouch(),
  };

  const evicted = insertMemoryEntry(entry);

  const cache = await openCache();
  if (!cache) return;

  try {
    const body = JSON.stringify(entry);
    await cache.put(
      cacheRequestUrl(key),
      new Response(body, {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'X-Sartha-Key': encodeURIComponent(key),
          'X-Sartha-Lang': languageCode,
          'X-Sartha-Touched': String(entry.touchedAt),
        },
      })
    );
    await deleteKeysFromCache(cache, evicted);
  } catch {
    // Quota or private browsing restrictions fall back silently to memory LRU
  }
}

/** Fast synchronous lookup for `buildPracticeQueue(..., { hasCachedAudio })`. */
export function hasCachedTtsForText(text: string, languageCode: UserLanguage): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const bucket = textIndex.get(makeTextIndexKey(trimmed, languageCode));
  return Boolean(bucket && bucket.size > 0);
}

/** Clears both in-memory index and Cache Storage (`sartha-tts-v1`) for deterministic tests. */
export async function resetAudioCacheForTests(): Promise<void> {
  memCache.clear();
  textIndex.clear();
  recentKeyMeta.clear();
  touchClock = 0;
  hydrated = false;
  hydratePromise = null;
  if (cacheAvailable()) {
    try {
      await caches.delete(TTS_CACHE_NAME);
    } catch {
      // Ignore cleanup failures in restricted runtimes
    }
  }
}
