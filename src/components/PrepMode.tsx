'use client';

import { useRef, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Sparkles,
  Square,
  Volume2,
  Wind,
} from 'lucide-react';
import type {
  Diary,
  FunnelEventName,
  PrepCategory,
  PrepPackRequest,
  PrepPackResponse,
  PrepPhrase,
  TtsRequest,
  TtsResponse,
} from '@/types';
import { playBase64Audio, unlockAudioContext, type PlayableAudioHandle } from '@/lib/audio';

interface PrepModeProps {
  diary: Diary;
  sessionId: string;
  onPhrasePlayed: (phraseId: string) => void;
  onAddPrepPhrases: (phrases: Array<Omit<PrepPhrase, 'id' | 'practicedCount'>>) => number;
  onTrackFunnel: (event: FunnelEventName) => void;
  onTelemetryRefresh: () => void;
  onJumpToBridge: () => void;
}

const CATEGORIES: Array<{ id: 'all' | PrepCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'greetings', label: 'Greetings' },
  { id: 'polite', label: 'Polite' },
  { id: 'numbers', label: 'Numbers' },
  { id: 'transit', label: 'Transit' },
  { id: 'food', label: 'Food' },
  { id: 'etiquette', label: 'Etiquette' },
];

export function PrepMode({
  diary,
  sessionId,
  onPhrasePlayed,
  onAddPrepPhrases,
  onTrackFunnel,
  onTelemetryRefresh,
  onJumpToBridge,
}: PrepModeProps) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | PrepCategory>('all');
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [topicInput, setTopicInput] = useState('');
  const [packCategory, setPackCategory] = useState<PrepCategory>('transit');
  const [isGenerating, setIsGenerating] = useState(false);
  const [packStatus, setPackStatus] = useState<string | null>(null);

  const activeAudioRef = useRef<PlayableAudioHandle | null>(null);

  const filteredPhrases =
    selectedCategory === 'all'
      ? diary.prepPhrases
      : diary.prepPhrases.filter((p) => p.category === selectedCategory);

  const stopCurrentAudio = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.stop();
      activeAudioRef.current = null;
    }
    setPlayingKey(null);
  };

  const handlePlay = async (phrase: PrepPhrase, pace: 0.75 | 1.0) => {
    const key = `${phrase.id}-${pace}`;
    if (playingKey === key) {
      stopCurrentAudio();
      return;
    }

    stopCurrentAudio();
    setAudioError(null);
    setLoadingKey(key);
    await unlockAudioContext();

    try {
      const payload: TtsRequest = {
        text: phrase.nativeScript,
        languageCode: diary.languageCode,
        speaker: diary.speakerVoice,
        pace,
        mode: 'live',
        sessionId,
      };

      const res = await fetch('/api/sarvam/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || 'Could not generate audio right now.');
      }

      const data = (await res.json()) as TtsResponse;
      setLoadingKey(null);
      setPlayingKey(key);

      onPhrasePlayed(phrase.id);
      onTrackFunnel('prep_phrase_played');
      onTelemetryRefresh();

      const handle = playBase64Audio(data.audioBase64, data.mimeType || 'audio/wav');
      activeAudioRef.current = handle;
      await handle;
      if (activeAudioRef.current === handle) {
        activeAudioRef.current = null;
        setPlayingKey(null);
      }
    } catch (err) {
      setLoadingKey(null);
      setPlayingKey(null);
      setAudioError(err instanceof Error ? err.message : 'Audio playback failed.');
    }
  };

  const handleGeneratePack = async (e: React.FormEvent) => {
    e.preventDefault();
    const topic = topicInput.trim();
    if (!topic || isGenerating) return;

    setIsGenerating(true);
    setPackStatus(null);

    try {
      const payload: PrepPackRequest = {
        city: diary.city,
        languageName: diary.languageName,
        languageCode: diary.languageCode,
        topic,
        category: packCategory,
        sessionId,
      };

      const res = await fetch('/api/sarvam/prep', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || 'Could not create prep phrases.');
      }

      const data = (await res.json()) as PrepPackResponse;
      const added = onAddPrepPhrases(data.phrases);
      setSelectedCategory(packCategory);
      setTopicInput('');
      setPackStatus(
        added > 0
          ? `Added ${added} new ${diary.languageName} phrases for "${topic}".`
          : `Prep phrases for "${topic}" are already in your deck.`
      );
      onTelemetryRefresh();
    } catch (err) {
      setPackStatus(err instanceof Error ? err.message : 'Could not generate prep pack.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4 pb-6">
      {/* Intro Banner */}
      <section className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-orange-800">
              Stage 1 · Before Going Out
            </p>
            <h2 className="mt-0.5 text-base font-bold text-stone-900">
              {diary.city} Survival Basics
            </h2>
            <p className="mt-0.5 text-xs text-stone-600">
              Listen slow or normal, then step onto the street with Let&apos;s Talk.
            </p>
          </div>
          <button
            type="button"
            onClick={onJumpToBridge}
            className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-xl bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <span>Go Live</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Category Filter Pills */}
      <div
        className="flex gap-1.5 overflow-x-auto pb-1"
        role="tablist"
        aria-label="Prep phrase categories"
      >
        {CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat.id)}
              className={`min-h-12 shrink-0 rounded-full px-3.5 text-xs font-semibold transition ${
                active
                  ? 'bg-stone-900 text-white'
                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {audioError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
        >
          {audioError}
        </div>
      )}

      {/* Phrase Cards */}
      <div className="space-y-3">
        {filteredPhrases.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-5 text-center text-sm text-stone-600">
            No phrases in this category yet. Generate a custom topic pack below!
          </div>
        ) : (
          filteredPhrases.map((phrase) => {
            const slowKey = `${phrase.id}-0.75`;
            const normalKey = `${phrase.id}-1`;
            const isPlayingSlow = playingKey === slowKey;
            const isPlayingNormal = playingKey === normalKey;
            const isLoadingSlow = loadingKey === slowKey;
            const isLoadingNormal = loadingKey === normalKey;

            return (
              <article
                key={phrase.id}
                className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-stone-700">
                    {phrase.category}
                  </span>
                  {phrase.practicedCount > 0 && (
                    <span className="text-xs font-medium text-teal-800">
                      Played {phrase.practicedCount}×
                    </span>
                  )}
                </div>

                <p className="font-indic mt-2.5 text-2xl font-semibold text-stone-900">
                  {phrase.nativeScript}
                </p>
                <p className="mt-1 text-base font-semibold text-orange-800">{phrase.romanized}</p>
                <p className="mt-0.5 text-base text-stone-700">{phrase.english}</p>

                {phrase.culturalTip && (
                  <p className="mt-2.5 rounded-xl bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-stone-800">
                    <span className="font-semibold text-amber-900">Local tip:</span>{' '}
                    {phrase.culturalTip}
                  </p>
                )}

                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handlePlay(phrase, 0.75)}
                    aria-label={`Play slow pronunciation for ${phrase.romanized}`}
                    className={`flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition ${
                      isPlayingSlow
                        ? 'border-orange-700 bg-orange-700 text-white'
                        : 'border-stone-300 bg-stone-50 text-stone-900 hover:bg-stone-100'
                    }`}
                  >
                    {isLoadingSlow ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : isPlayingSlow ? (
                      <Square className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Wind className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isPlayingSlow ? 'Stop' : 'Slow 0.75×'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePlay(phrase, 1.0)}
                    aria-label={`Play normal pronunciation for ${phrase.romanized}`}
                    className={`flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition ${
                      isPlayingNormal
                        ? 'bg-orange-700 text-white'
                        : 'bg-stone-900 text-white hover:bg-stone-800'
                    }`}
                  >
                    {isLoadingNormal ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : isPlayingNormal ? (
                      <Square className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isPlayingNormal ? 'Stop' : 'Normal 1.0×'}</span>
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Custom Topic Prep Pack Generator */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-orange-700" aria-hidden="true" />
          <h3 className="text-sm font-bold text-stone-900">Custom Situation Prep Pack</h3>
        </div>
        <p className="mt-1 text-xs text-stone-600">
          Heading to a specific spot in {diary.city}? Generate tailored {diary.languageName}{' '}
          phrases before you step out.
        </p>

        <form onSubmit={handleGeneratePack} className="mt-3 space-y-2.5">
          <div>
            <label htmlFor="prep-topic-input" className="sr-only">
              Situation or topic
            </label>
            <input
              id="prep-topic-input"
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              placeholder="e.g., Metro ticket, Vegetable market, Pharmacy"
              className="min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900 placeholder:text-stone-400"
            />
          </div>

          <div className="flex gap-2">
            <label htmlFor="prep-category-select" className="sr-only">
              Category
            </label>
            <select
              id="prep-category-select"
              value={packCategory}
              onChange={(e) => setPackCategory(e.target.value as PrepCategory)}
              className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900"
            >
              {CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={!topicInput.trim() || isGenerating}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-orange-700 px-4 text-sm font-semibold text-white transition hover:bg-orange-800 disabled:opacity-50"
            >
              {isGenerating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{isGenerating ? 'Building…' : 'Generate Pack'}</span>
            </button>
          </div>
        </form>

        {packStatus && (
          <p
            aria-live="polite"
            className="mt-2.5 rounded-xl bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900"
          >
            {packStatus}
          </p>
        )}
      </section>
    </div>
  );
}
