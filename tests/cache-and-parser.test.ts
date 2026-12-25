import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getCacheStats,
  hashCacheKey,
  resetCaches,
  SarvamCache,
} from '@/lib/sarvam/cache';
import { parseStructuredJson } from '@/lib/sarvam/prompts';

describe('Sarvam Cache & Structured JSON Parser', () => {
  beforeEach(() => {
    resetCaches();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('hashCacheKey', () => {
    it('produces deterministic SHA-256 hashes for identical inputs', () => {
      const h1 = hashCacheKey('tts', 'Namaskara', 'kn-IN', 'chaitra_kn_conversation', 1.0);
      const h2 = hashCacheKey('tts', 'Namaskara', 'kn-IN', 'chaitra_kn_conversation', 1.0);
      expect(h1).toBe(h2);
      expect(h1).toMatch(/^[a-f0-9]{64}$/);
    });

    it('produces distinct hashes when pace, speaker, or language changes', () => {
      const base = hashCacheKey('tts', 'Namaskara', 'kn-IN', 'chaitra_kn_conversation', 1.0);
      const diffPace = hashCacheKey('tts', 'Namaskara', 'kn-IN', 'chaitra_kn_conversation', 0.75);
      const diffSpeaker = hashCacheKey('tts', 'Namaskara', 'kn-IN', 'gokul_ta_narration', 1.0);
      const diffLang = hashCacheKey('tts', 'Namaskara', 'ta-IN', 'chaitra_kn_conversation', 1.0);

      expect(diffPace).not.toBe(base);
      expect(diffSpeaker).not.toBe(base);
      expect(diffLang).not.toBe(base);
    });
  });

  describe('SarvamCache', () => {
    it('tracks hits and misses accurately', () => {
      const cache = new SarvamCache<string>({ maxEntries: 10, ttlMs: 60_000 });
      expect(cache.get('missing')).toBeUndefined();

      cache.set('k1', 'v1');
      expect(cache.get('k1')).toBe('v1');
      expect(cache.get('k1')).toBe('v1');

      expect(cache.stats).toEqual({ hits: 2, misses: 1, size: 1 });
      const globalStats = getCacheStats();
      expect(globalStats.hits).toBe(2);
      expect(globalStats.misses).toBe(1);
    });

    it('respects TTL expiration', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-25T12:00:00.000Z'));

      const cache = new SarvamCache<string>({ maxEntries: 10, ttlMs: 5_000 });
      cache.set('ephemeral', 'hello');
      expect(cache.has('ephemeral')).toBe(true);
      expect(cache.get('ephemeral')).toBe('hello');

      vi.advanceTimersByTime(5_001);
      expect(cache.has('ephemeral')).toBe(false);
      expect(cache.get('ephemeral')).toBeUndefined();
      expect(cache.size).toBe(0);
    });

    it('evicts the oldest entry when exceeding maxEntries (LRU order)', () => {
      const cache = new SarvamCache<string>({ maxEntries: 2, ttlMs: 60_000 });
      cache.set('a', 'alpha');
      cache.set('b', 'beta');
      // Touch 'a' so 'b' becomes the oldest entry
      expect(cache.get('a')).toBe('alpha');

      cache.set('c', 'gamma');
      expect(cache.size).toBe(2);
      expect(cache.has('b')).toBe(false);
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('a')).toBe('alpha');
      expect(cache.get('c')).toBe('gamma');
    });
  });

  describe('parseStructuredJson', () => {
    it('parses clean JSON objects', () => {
      const raw = '{"translatedText":"Namaskara","politenessScore":92}';
      const result = parseStructuredJson<{ translatedText?: string; politenessScore?: number }>(
        raw,
        {}
      );
      expect(result.parsed).toBe(true);
      expect(result.data).toEqual({ translatedText: 'Namaskara', politenessScore: 92 });
    });

    it('parses JSON wrapped in markdown ```json fences', () => {
      const raw = '```json\n{\n  "feedbackTip": "Great cadence!",\n  "naturalAlternative": "Vanakkam"\n}\n```';
      const result = parseStructuredJson<{ feedbackTip?: string; naturalAlternative?: string }>(
        raw,
        {}
      );
      expect(result.parsed).toBe(true);
      expect(result.data.feedbackTip).toBe('Great cadence!');
      expect(result.data.naturalAlternative).toBe('Vanakkam');
    });

    it('extracts and parses JSON embedded in surrounding prose', () => {
      const raw =
        'Sure! Here is the structured cultural breakdown:\n{"phrases":[{"english":"Hello","nativeScript":"ನಮಸ್ಕಾರ"}]}\nLet me know if you need more.';
      const result = parseStructuredJson<{ phrases?: Array<{ english: string }> }>(raw, {});
      expect(result.parsed).toBe(true);
      expect(result.data.phrases?.[0]?.english).toBe('Hello');
    });

    it('returns { data: fallback, parsed: false } on malformed or empty input', () => {
      const fallback = { translatedText: 'fallback', politenessScore: 80 };
      expect(parseStructuredJson('not valid json at all', fallback)).toEqual({
        data: fallback,
        parsed: false,
      });
      expect(parseStructuredJson('{"broken": [1, 2,', fallback)).toEqual({
        data: fallback,
        parsed: false,
      });
      expect(parseStructuredJson('', fallback)).toEqual({
        data: fallback,
        parsed: false,
      });
    });
  });
});
