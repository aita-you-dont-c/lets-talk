import crypto from 'node:crypto';
import type { PrepPackResponse, SignScanResponse } from '@/types';

export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface CacheStats {
  hits: number;
  misses: number;
  hitRatePct: number;
  sizes: {
    tts: number;
    translation: number;
    prepPack: number;
    documentScan: number;
  };
}

export interface CachedTtsPayload {
  audioBase64: string;
  mimeType: string;
  modelLabel: string;
  requestId: string;
  warnings: string | null;
}

export interface CachedTranslationPayload {
  translatedText: string;
  romanized?: string;
  requestId: string;
}

export type CachedDocumentScanPayload = Omit<
  SignScanResponse,
  'cached' | 'mocked' | 'latencyMs' | 'guardrailStatus' | 'recordedCalls'
>;

const globalForCache = globalThis as unknown as {
  __setuSarvamCacheStats?: { hits: number; misses: number };
  __setuSarvamTtsCache?: SarvamCache<CachedTtsPayload>;
  __setuSarvamTranslationCache?: SarvamCache<CachedTranslationPayload>;
  __setuSarvamPrepPackCache?: SarvamCache<Omit<PrepPackResponse, 'cached' | 'mocked' | 'latencyMs' | 'guardrailStatus'>>;
  __setuSarvamDocumentScanCache?: SarvamCache<CachedDocumentScanPayload>;
};

function getStatsStore(): { hits: number; misses: number } {
  if (!globalForCache.__setuSarvamCacheStats) {
    globalForCache.__setuSarvamCacheStats = { hits: 0, misses: 0 };
  }
  return globalForCache.__setuSarvamCacheStats;
}

export function hashCacheKey(
  ...parts: Array<string | number | boolean | undefined | null>
): string {
  const normalized = JSON.stringify(parts.map((p) => (p === undefined ? null : p)));
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export class SarvamCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private localHits = 0;
  private localMisses = 0;

  constructor(options?: { maxEntries?: number; ttlMs?: number }) {
    this.maxEntries = Math.max(1, options?.maxEntries ?? 250);
    this.defaultTtlMs = Math.max(1000, options?.ttlMs ?? 60 * 60 * 1000);
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    const stats = getStatsStore();
    if (!entry) {
      this.localMisses += 1;
      stats.misses += 1;
      return undefined;
    }

    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.localMisses += 1;
      stats.misses += 1;
      return undefined;
    }

    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    this.localHits += 1;
    stats.hits += 1;
    return entry.value;
  }

  set(key: string, value: T, ttlMs?: number): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    }
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + (ttlMs ?? this.defaultTtlMs),
    });
  }

  has(key: string): boolean {
    const entry = this.store.get(key);
    if (!entry) return false;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return false;
    }
    return true;
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
    this.localHits = 0;
    this.localMisses = 0;
  }

  get size(): number {
    return this.store.size;
  }

  get stats(): { hits: number; misses: number; size: number } {
    return {
      hits: this.localHits,
      misses: this.localMisses,
      size: this.store.size,
    };
  }
}

const ONE_HOUR_MS = 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export const ttsCache: SarvamCache<CachedTtsPayload> =
  globalForCache.__setuSarvamTtsCache ??
  (globalForCache.__setuSarvamTtsCache = new SarvamCache<CachedTtsPayload>({
    maxEntries: 200,
    ttlMs: TWENTY_FOUR_HOURS_MS,
  }));

export const translationCache: SarvamCache<CachedTranslationPayload> =
  globalForCache.__setuSarvamTranslationCache ??
  (globalForCache.__setuSarvamTranslationCache = new SarvamCache<CachedTranslationPayload>({
    maxEntries: 400,
    ttlMs: TWENTY_FOUR_HOURS_MS,
  }));

export const prepPackCache: SarvamCache<
  Omit<PrepPackResponse, 'cached' | 'mocked' | 'latencyMs' | 'guardrailStatus'>
> =
  globalForCache.__setuSarvamPrepPackCache ??
  (globalForCache.__setuSarvamPrepPackCache = new SarvamCache({
    maxEntries: 100,
    ttlMs: ONE_HOUR_MS * 12,
  }));

export const documentScanCache: SarvamCache<CachedDocumentScanPayload> =
  globalForCache.__setuSarvamDocumentScanCache ??
  (globalForCache.__setuSarvamDocumentScanCache = new SarvamCache<CachedDocumentScanPayload>({
    maxEntries: 60,
    ttlMs: TWENTY_FOUR_HOURS_MS,
  }));

export function getCacheStats(): CacheStats {
  const { hits, misses } = getStatsStore();
  const total = hits + misses;
  const hitRatePct = total > 0 ? Math.round((hits / total) * 1000) / 10 : 0;

  return {
    hits,
    misses,
    hitRatePct,
    sizes: {
      tts: ttsCache.size,
      translation: translationCache.size,
      prepPack: prepPackCache.size,
      documentScan: documentScanCache.size,
    },
  };
}

export function resetCaches(): void {
  ttsCache.clear();
  translationCache.clear();
  prepPackCache.clear();
  documentScanCache.clear();
  const stats = getStatsStore();
  stats.hits = 0;
  stats.misses = 0;
}
