'use client';

import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Pin,
  PinOff,
  Play,
  Plus,
  Square,
  X,
} from 'lucide-react';
import type { Diary, PrepCategory, PrepPhrase } from '@/types';
import {
  getCrossCityHonorificCue,
  isDormantDiary,
} from '@/lib/uiHelpers';
import { IndicText } from './IndicText';

interface PrepScreenProps {
  diary: Diary;
  initialCategory: PrepCategory | 'all';
  showRefresherBanner: boolean;
  isOffline: boolean;
  activeAudioId: string | null;
  cachedKeys: Set<string>;
  customPackLoading: boolean;
  customPackError: string | null;
  onPlayAudio: (opts: {
    id: string;
    text: string;
    pace: number;
    mode: 'live';
    phraseId?: string;
  }) => void;
  onStopAudio: () => void;
  onTogglePin: (phraseId: string, swapOutId?: string) => { needsSwap: boolean };
  onGenerateCustomPack: (topic: string, category: PrepCategory) => Promise<void>;
  onTakeToBridge: () => void;
  onNotify: (msg: string) => void;
}

const SITUATION_CHIPS: Array<{ id: PrepCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'transit', label: 'Auto / Transit' },
  { id: 'food', label: 'Food / Counter' },
  { id: 'polite', label: 'Market / Polite' },
  { id: 'greetings', label: 'Greetings' },
  { id: 'numbers', label: 'Numbers' },
  { id: 'etiquette', label: 'Etiquette' },
];

export function PrepScreen({
  diary,
  initialCategory,
  showRefresherBanner,
  isOffline,
  activeAudioId,
  cachedKeys,
  customPackLoading,
  customPackError,
  onPlayAudio,
  onStopAudio,
  onTogglePin,
  onGenerateCustomPack,
  onTakeToBridge,
  onNotify,
}: PrepScreenProps) {
  const [selectedCategory, setSelectedCategory] = useState<PrepCategory | 'all'>(initialCategory);
  const [cardIndex, setCardIndex] = useState(0);
  const [customTopic, setCustomTopic] = useState('');
  const [swapCandidateId, setSwapCandidateId] = useState<string | null>(null);
  const [refresherDismissed, setRefresherDismissed] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const pinnedIds = diary.pinnedPhraseIds ?? [];
  const honorificCue = getCrossCityHonorificCue(diary);
  const showRefresher =
    !refresherDismissed && (showRefresherBanner || isDormantDiary(diary)) && diary.vocab.length > 0;

  const filteredPhrases = useMemo(() => {
    const list =
      selectedCategory === 'all'
        ? diary.prepPhrases
        : diary.prepPhrases.filter((p) => p.category === selectedCategory);
    return list.length > 0 ? list : diary.prepPhrases;
  }, [diary.prepPhrases, selectedCategory]);

  const safeIndex = filteredPhrases.length > 0 ? Math.min(cardIndex, filteredPhrases.length - 1) : 0;
  const activePhrase: PrepPhrase | undefined = filteredPhrases[safeIndex];
  const isPinned = activePhrase ? pinnedIds.includes(activePhrase.id) : false;

  const handleCategoryChange = (cat: PrepCategory | 'all') => {
    setSelectedCategory(cat);
    setCardIndex(0);
  };

  const handlePrev = () => {
    setCardIndex((prev) => (prev > 0 ? prev - 1 : Math.max(0, filteredPhrases.length - 1)));
  };

  const handleNext = () => {
    setCardIndex((prev) => (filteredPhrases.length > 0 ? (prev + 1) % filteredPhrases.length : 0));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (filteredPhrases.length <= 1 || Math.abs(delta) < 42) return;
    if (delta < 0) handleNext();
    else handlePrev();
  };

  const handlePinClick = () => {
    if (!activePhrase) return;
    const result = onTogglePin(activePhrase.id);
    if (result.needsSwap) {
      setSwapCandidateId(activePhrase.id);
    }
  };

  const handleSwapConfirm = (removeId: string) => {
    if (!swapCandidateId) return;
    onTogglePin(swapCandidateId, removeId);
    setSwapCandidateId(null);
    onNotify('Swapped pinned quick-chip (5/5)');
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customTopic.trim();
    if (!trimmed) return;
    const cat: PrepCategory = selectedCategory === 'all' ? 'polite' : selectedCategory;
    await onGenerateCustomPack(trimmed, cat);
    setCustomTopic('');
    setSelectedCategory(cat);
    setCardIndex(0);
  };

  const normalId = activePhrase ? `prep-normal-${activePhrase.id}` : '';
  const slowId = activePhrase ? `prep-slow-${activePhrase.id}` : '';
  const normalCached = activePhrase
    ? cachedKeys.has(`${diary.languageCode}|live|1.00|${activePhrase.nativeScript.trim()}`)
    : false;
  const slowCached = activePhrase
    ? cachedKeys.has(`${diary.languageCode}|live|0.75|${activePhrase.nativeScript.trim()}`)
    : false;
  const canPaginate = filteredPhrases.length > 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#f5f5f4]">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
        {/* Returning Quick Refresher Strip */}
        {showRefresher && (
          <div className="shrink-0 rounded-xl border border-dashed border-[#737373] bg-[#ebebea] p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-[#111111]">
                  Quick Refresher · {diary.vocab.length} saved
                </p>
                {honorificCue && (
                  <p className="mt-1 text-[13px] font-medium leading-snug text-[#111111]">
                    {honorificCue}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {diary.vocab.slice(0, 2).map((item) => (
                    <span
                      key={item.id}
                      className="rounded-md border border-[#d4d4d4] bg-white px-2 py-0.5 text-xs font-medium text-[#111111]"
                    >
                      {item.romanized}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRefresherDismissed(true)}
                aria-label="Dismiss quick refresher"
                className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg border border-[#d4d4d4] bg-white text-[#525252]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Situation Filter Chips */}
        <div
          className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto pb-0.5"
          role="tablist"
          aria-label="Prep situation filter"
        >
          {SITUATION_CHIPS.map((chip) => {
            const active = selectedCategory === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleCategoryChange(chip.id)}
                className={`min-h-12 shrink-0 rounded-xl border px-3.5 text-[14px] font-semibold transition ${
                  active
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#d4d4d4] bg-white text-[#111111] hover:border-[#111111]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Card progress + pin counter */}
        <div className="flex shrink-0 items-center justify-between text-xs font-semibold text-[#525252]">
          <span>
            Card {filteredPhrases.length > 0 ? safeIndex + 1 : 0} of {filteredPhrases.length}
          </span>
          <span className="rounded-full border border-[#d4d4d4] bg-white px-2.5 py-0.5 text-[#111111]">
            {pinnedIds.length}/5 pinned
          </span>
        </div>

        {/* Locked Single-Face Phrase Card (grows naturally for multi-line Indic scripts) */}
        {customPackLoading ? (
          <div
            className="flex min-h-[272px] shrink-0 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[#737373] bg-white p-5 text-center"
            role="status"
            aria-live="polite"
          >
            <Loader2 className="h-5 w-5 animate-spin text-[#111111]" aria-hidden="true" />
            <p className="text-[15px] font-semibold text-[#111111]">Creating situation cards…</p>
            <p className="text-xs text-[#525252]">Existing starter cards stay safe.</p>
          </div>
        ) : activePhrase ? (
          <article
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            className="flex min-h-[272px] shrink-0 flex-col justify-between gap-3 rounded-xl border border-[#d4d4d4] bg-white p-4"
          >
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full border border-[#d4d4d4] bg-[#f5f5f4] px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-[#525252]">
                  {activePhrase.category}
                </span>
                {(normalCached || slowCached) && (
                  <span className="text-[12px] font-medium text-[#525252]">cached · 0 cr</span>
                )}
              </div>

              <div className="py-1 text-[26px] font-semibold text-[#111111]">
                <IndicText text={activePhrase.nativeScript} languageCode={diary.languageCode} />
              </div>

              <p className="text-[16px] font-medium leading-[1.45] text-[#525252]">
                {activePhrase.romanized}
              </p>

              <p className="text-[16px] font-semibold leading-[1.45] text-[#111111]">
                &ldquo;{activePhrase.english}&rdquo;
              </p>

              <p className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] px-3 py-2 text-[13px] leading-snug text-[#525252]">
                <strong className="text-[#111111]">Register: </strong>
                {activePhrase.culturalTip}
              </p>
            </div>

            {/* 3-Button Action Row (48px each, ≥8px gap) */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={isOffline && !normalCached}
                aria-pressed={activeAudioId === normalId}
                onClick={() =>
                  activeAudioId === normalId
                    ? onStopAudio()
                    : onPlayAudio({
                        id: normalId,
                        text: activePhrase.nativeScript,
                        pace: 1.0,
                        mode: 'live',
                        phraseId: activePhrase.id,
                      })
                }
                className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border text-[14px] font-semibold transition ${
                  activeAudioId === normalId
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : isOffline && !normalCached
                      ? 'border-[#d4d4d4] bg-[#ebebea] text-[#525252] opacity-60'
                      : 'border-[#111111] bg-white text-[#111111] hover:bg-[#ebebea]'
                }`}
              >
                {activeAudioId === normalId ? (
                  <>
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Stop</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>1.0×</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isOffline && !slowCached}
                aria-pressed={activeAudioId === slowId}
                onClick={() =>
                  activeAudioId === slowId
                    ? onStopAudio()
                    : onPlayAudio({
                        id: slowId,
                        text: activePhrase.nativeScript,
                        pace: 0.75,
                        mode: 'live',
                        phraseId: activePhrase.id,
                      })
                }
                className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border text-[14px] font-semibold transition ${
                  activeAudioId === slowId
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : isOffline && !slowCached
                      ? 'border-[#d4d4d4] bg-[#ebebea] text-[#525252] opacity-60'
                      : 'border-[#d4d4d4] bg-white text-[#111111] hover:border-[#111111]'
                }`}
              >
                {activeAudioId === slowId ? (
                  <>
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Stop</span>
                  </>
                ) : (
                  <span>0.75×</span>
                )}
              </button>

              <button
                type="button"
                aria-pressed={isPinned}
                onClick={handlePinClick}
                className={`inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border text-[13px] font-semibold transition ${
                  isPinned
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#d4d4d4] bg-white text-[#111111] hover:border-[#111111]'
                }`}
              >
                {isPinned ? (
                  <>
                    <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pinned</span>
                  </>
                ) : (
                  <>
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pin</span>
                  </>
                )}
              </button>
            </div>
          </article>
        ) : (
          <div className="flex min-h-[200px] shrink-0 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#737373] bg-white p-5 text-center">
            <p className="text-[15px] font-semibold text-[#111111]">
              No prep cards yet for {diary.city}.
            </p>
            <p className="text-xs text-[#525252]">
              Create a custom situation below to generate starter phrases.
            </p>
          </div>
        )}

        {/* Inline 5/5 Pin Swap Sheet (never silently evicts!) */}
        {swapCandidateId && (
          <div
            role="dialog"
            aria-modal="false"
            aria-label="Swap a pinned phrase"
            className="shrink-0 rounded-xl border-2 border-[#111111] bg-white p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[14px] font-bold text-[#111111]">
                5/5 quick-chips full — pick one to replace:
              </p>
              <button
                type="button"
                onClick={() => setSwapCandidateId(null)}
                aria-label="Cancel swap"
                className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg border border-[#d4d4d4]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-2 flex flex-col gap-2">
              {pinnedIds.map((pid) => {
                const phrase = diary.prepPhrases.find((p) => p.id === pid);
                if (!phrase) return null;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => handleSwapConfirm(pid)}
                    className="flex min-h-12 items-center justify-between rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-left text-[14px] font-medium text-[#111111] hover:border-[#111111]"
                  >
                    <span className="truncate">{phrase.english}</span>
                    <span className="ml-2 shrink-0 text-xs font-bold">Replace</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Explicit Prev / Next Navigation */}
        <div className="grid shrink-0 grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!canPaginate}
            onClick={handlePrev}
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[#d4d4d4] bg-white text-[15px] font-semibold text-[#111111] hover:border-[#111111] disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            disabled={!canPaginate}
            onClick={handleNext}
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-[#d4d4d4] bg-white text-[15px] font-semibold text-[#111111] hover:border-[#111111] disabled:opacity-40"
          >
            <span>Next</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Custom Situation Prompt (≥16px input avoids iOS auto-zoom) */}
        <form onSubmit={handleCreateCustom} className="flex shrink-0 flex-col gap-1.5 pt-1 pb-2">
          <label htmlFor="custom-prep-input" className="text-xs font-bold uppercase tracking-wider text-[#525252]">
            Custom situation
          </label>
          <div className="flex gap-2">
            <input
              id="custom-prep-input"
              type="text"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              placeholder="e.g., plumber leak, tailor sleeve"
              disabled={customPackLoading || isOffline}
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-[#d4d4d4] bg-white px-3 text-[16px] text-[#111111] placeholder:text-[#737373] disabled:bg-[#ebebea]"
            />
            <button
              type="submit"
              disabled={customPackLoading || isOffline || !customTopic.trim()}
              className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-xl border-2 border-[#111111] bg-white px-3.5 text-[14px] font-semibold text-[#111111] disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create</span>
            </button>
          </div>
          {customPackError && (
            <p className="text-xs font-medium text-[#111111]" role="alert">
              {customPackError}
            </p>
          )}
        </form>
      </div>

      {/* Sticky Non-Overlapping Footer for Take to Bridge CTA */}
      <footer className="safe-bottom shrink-0 border-t border-[#d4d4d4] bg-[#f5f5f4] px-4 pt-2.5">
        <button
          type="button"
          onClick={onTakeToBridge}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#111111] px-4 text-[15px] font-bold text-white transition hover:bg-[#262626]"
        >
          <span>Take to Bridge ({pinnedIds.length} pinned)</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </footer>
    </div>
  );
}
