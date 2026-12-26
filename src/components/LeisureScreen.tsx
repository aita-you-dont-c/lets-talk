'use client';

import { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Mic,
  Play,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { CityNoteCategory, Diary, Encounter, VocabItem } from '@/types';
import { formatRelativeAge, isDormantDiary } from '@/lib/uiHelpers';
import { IndicText } from './IndicText';
import { FeedbackRow } from './FeedbackRow';

type LeisureTab = 'phrasebook' | 'notes' | 'encounters';

const NOTE_FILTERS: Array<{ id: 'all' | CityNoteCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'food', label: 'Food' },
  { id: 'place', label: 'Places' },
  { id: 'transit', label: 'Transit' },
  { id: 'etiquette', label: 'Etiquette' },
];

interface LeisureScreenProps {
  diary: Diary;
  isOffline: boolean;
  activeAudioId: string | null;
  cachedKeys: Set<string>;
  onPlayAudio: (opts: {
    id: string;
    text: string;
    pace: number;
    mode: 'live' | 'expressive';
  }) => void;
  onStopAudio: () => void;
  onToggleReadySolo: (vocabId: string) => void;
  onPracticeVocab: (vocab: VocabItem) => void;
  onOpenEncounter: (encounter: Encounter) => void;
  onClearSimulated: () => void;
  onOpenRefresher: () => void;
  onFeedback: (payload: {
    targetType: 'bridge_turn' | 'cultural_tip' | 'practice';
    targetId: string;
    rating: 'up' | 'down';
    requestId?: string;
    note?: string;
  }) => void;
}

export function LeisureScreen({
  diary,
  isOffline,
  activeAudioId,
  cachedKeys,
  onPlayAudio,
  onStopAudio,
  onToggleReadySolo,
  onPracticeVocab,
  onOpenEncounter,
  onClearSimulated,
  onOpenRefresher,
  onFeedback,
}: LeisureScreenProps) {
  const [tab, setTab] = useState<LeisureTab>('phrasebook');
  const [noteFilter, setNoteFilter] = useState<'all' | CityNoteCategory>('all');

  const dormant = isDormantDiary(diary);
  const lastVisitLabel = formatRelativeAge(diary.lastVisitedAt ?? diary.updatedAt);
  const hasSimulatedEncounters = diary.encounters.some((e) => e.isSimulated);

  const filteredNotes =
    noteFilter === 'all'
      ? diary.cityNotes
      : diary.cityNotes.filter((n) => n.category === noteFilter);

  const getOriginTitle = (encounterId?: string) => {
    if (!encounterId) return null;
    return diary.encounters.find((e) => e.id === encounterId)?.title ?? null;
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
      {/* Dormant Return Anchor (>7d idle; ZERO streak guilt) */}
      {dormant && (
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-dashed border-[#737373] bg-[#ebebea] px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />
            <p className="text-[13px] font-medium leading-snug text-[#111111]">
              Last visit: {lastVisitLabel} · {diary.vocab.length} phrases &amp;{' '}
              {diary.cityNotes.length} notes saved
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenRefresher}
            className="min-h-12 shrink-0 rounded-lg border border-[#111111] bg-white px-3 text-xs font-semibold text-[#111111]"
          >
            Prep
          </button>
        </div>
      )}

      {/* Segmented Switcher */}
      <div
        role="tablist"
        aria-label="Leisure archive views"
        className="grid shrink-0 grid-cols-3 gap-1 rounded-xl border border-[#d4d4d4] bg-[#ebebea] p-1"
      >
        {(
          [
            { id: 'phrasebook', label: 'Phrasebook' },
            { id: 'notes', label: 'City Notes' },
            { id: 'encounters', label: 'Encounters' },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`min-h-12 rounded-lg text-[13px] font-bold transition ${
                active
                  ? 'border border-[#111111] bg-[#111111] text-white'
                  : 'text-[#525252] hover:text-[#111111]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Phrasebook with 3-tier Audio */}
      {tab === 'phrasebook' && (
        <div className="flex shrink-0 flex-col gap-3 pb-2">
          {diary.vocab.length === 0 ? (
            <div className="shrink-0 rounded-xl border border-dashed border-[#737373] bg-white p-5 text-center text-[14px] text-[#525252]">
              No captured phrases in {diary.city} yet. Complete a Live Bridge or Simulated turn to
              auto-fill this phrasebook.
            </div>
          ) : (
            <>
              <p className="shrink-0 rounded-lg border border-[#d4d4d4] bg-[#ebebea] px-3 py-2 text-[12px] font-medium text-[#525252]">
                Expressive audio replays use Sarvam&apos;s latest TTS model.
              </p>

              {diary.vocab.map((item) => {
                const originTitle = getOriginTitle(item.sourceEncounterId);
                const originEnc = item.sourceEncounterId
                  ? diary.encounters.find((e) => e.id === item.sourceEncounterId)
                  : undefined;
                const normalId = `leis-norm-${item.id}`;
                const slowId = `leis-slow-${item.id}`;
                const expId = `leis-exp-${item.id}`;
                const normCached = cachedKeys.has(
                  `${diary.languageCode}|live|1.00|${item.nativeScript.trim()}`
                );
                const slowCached = cachedKeys.has(
                  `${diary.languageCode}|live|0.75|${item.nativeScript.trim()}`
                );
                const expCached = cachedKeys.has(
                  `${diary.languageCode}|expressive|1.00|${item.nativeScript.trim()}`
                );
                const registerNote = item.culturalNote?.trim() || item.context?.trim();

                return (
                  <article
                    key={item.id}
                    className="flex shrink-0 flex-col gap-2.5 rounded-xl border border-[#d4d4d4] bg-white p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {originTitle && originEnc ? (
                          <button
                            type="button"
                            onClick={() => onOpenEncounter(originEnc)}
                            className="min-h-12 rounded-full border border-[#d4d4d4] bg-[#f5f5f4] px-3.5 text-xs font-semibold text-[#525252] hover:border-[#111111] hover:text-[#111111]"
                          >
                            From: {originTitle} →
                          </button>
                        ) : null}
                        {item.isSimulated && (
                          <span className="rounded-full border border-dashed border-[#737373] bg-[#ebebea] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">
                            Simulated
                          </span>
                        )}
                      </div>
                      {item.readySolo && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#111111] bg-[#ebebea] px-2 py-0.5 text-[11px] font-bold text-[#111111]">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Ready solo
                        </span>
                      )}
                    </div>

                    <div className="text-[24px] font-semibold text-[#111111]">
                      <IndicText text={item.nativeScript} languageCode={diary.languageCode} />
                    </div>
                    <p className="text-[16px] font-medium text-[#525252]">{item.romanized}</p>
                    <p className="text-[16px] font-semibold text-[#111111]">
                      &ldquo;{item.english}&rdquo;
                    </p>

                    {registerNote && (
                      <p className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] px-3 py-2 text-[13px] leading-snug text-[#525252]">
                        <strong className="text-[#111111]">Register: </strong>
                        {registerNote}
                      </p>
                    )}

                    {/* 3-Tier Audio Row (Expressive labeled neutrally "Sarvam's latest TTS model") */}
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isOffline && !normCached}
                        aria-pressed={activeAudioId === normalId}
                        onClick={() =>
                          activeAudioId === normalId
                            ? onStopAudio()
                            : onPlayAudio({
                                id: normalId,
                                text: item.nativeScript,
                                pace: 1.0,
                                mode: 'live',
                              })
                        }
                        className={`inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold ${
                          activeAudioId === normalId
                            ? 'border-[#111111] bg-[#111111] text-white'
                            : 'border-[#d4d4d4] bg-[#f5f5f4] text-[#111111] disabled:opacity-50'
                        }`}
                      >
                        {activeAudioId === normalId ? (
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>1.0×</span>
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
                                text: item.nativeScript,
                                pace: 0.75,
                                mode: 'live',
                              })
                        }
                        className={`inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold ${
                          activeAudioId === slowId
                            ? 'border-[#111111] bg-[#111111] text-white'
                            : 'border-[#d4d4d4] bg-[#f5f5f4] text-[#111111] disabled:opacity-50'
                        }`}
                      >
                        {activeAudioId === slowId ? (
                          <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <span>0.75×</span>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isOffline && !expCached}
                        aria-pressed={activeAudioId === expId}
                        aria-label={`Play Expressive audio using Sarvam's latest TTS model${expCached ? ' (cached)' : ''}`}
                        title="Sarvam's latest TTS model"
                        onClick={() =>
                          activeAudioId === expId
                            ? onStopAudio()
                            : onPlayAudio({
                                id: expId,
                                text: item.nativeScript,
                                pace: 1.0,
                                mode: 'expressive',
                              })
                        }
                        className={`inline-flex min-h-12 items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold ${
                          activeAudioId === expId
                            ? 'border-[#111111] bg-[#111111] text-white'
                            : 'border-[#111111] bg-white text-[#111111] disabled:opacity-50'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{expCached ? 'Expressive*' : 'Expressive'}</span>
                      </button>
                    </div>

                    {/* Self-promotion toggle + Practice 1 Phrase */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={!!item.readySolo}
                        onClick={() => onToggleReadySolo(item.id)}
                        className={`min-h-12 rounded-xl border px-2.5 text-xs font-semibold transition ${
                          item.readySolo
                            ? 'border-[#111111] bg-[#ebebea] text-[#111111]'
                            : 'border-[#d4d4d4] bg-white text-[#525252] hover:border-[#111111] hover:text-[#111111]'
                        }`}
                      >
                        {item.readySolo ? '✓ Said this solo' : 'I said this solo!'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onPracticeVocab(item)}
                        className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[#111111] bg-[#111111] px-2.5 text-xs font-bold text-white"
                      >
                        <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Practice 1 Phrase</span>
                      </button>
                    </div>

                    <FeedbackRow
                      targetType="bridge_turn"
                      targetId={item.id}
                      onSubmit={onFeedback}
                      compact
                    />
                  </article>
                );
              })}
            </>
          )}
        </div>
      )}

      {/* Tab 2: City Notes with Category Filter Chips */}
      {tab === 'notes' && (
        <div className="flex shrink-0 flex-col gap-3 pb-2">
          <div
            className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto pb-0.5"
            role="group"
            aria-label="Filter city notes by category"
          >
            {NOTE_FILTERS.map((chip) => {
              const active = noteFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setNoteFilter(chip.id)}
                  className={`min-h-12 shrink-0 rounded-xl border px-3.5 text-[13px] font-semibold ${
                    active
                      ? 'border-[#111111] bg-[#111111] text-white'
                      : 'border-[#d4d4d4] bg-white text-[#111111]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {filteredNotes.length === 0 ? (
            <div className="flex shrink-0 flex-col items-center gap-3 rounded-xl border border-dashed border-[#737373] bg-white p-5 text-center">
              <p className="text-[14px] text-[#525252]">
                No {noteFilter === 'all' ? '' : `${noteFilter} `}notes in {diary.city} yet.
              </p>
              {noteFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setNoteFilter('all')}
                  className="min-h-12 rounded-xl border border-[#111111] bg-white px-4 text-xs font-semibold text-[#111111]"
                >
                  Show All
                </button>
              )}
            </div>
          ) : (
            filteredNotes.map((note) => (
              <article
                key={note.id}
                className="flex shrink-0 flex-col gap-2 rounded-xl border border-[#d4d4d4] bg-white p-4"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-[#111111] px-2 py-0.5 text-[11px] font-bold uppercase text-[#111111]">
                    {note.category}
                  </span>
                  {note.isSimulated && (
                    <span className="rounded-full border border-dashed border-[#737373] bg-[#ebebea] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">
                      Simulated
                    </span>
                  )}
                </div>
                <h3 className="text-[16px] font-bold text-[#111111]">{note.title}</h3>
                <p className="text-[14px] leading-relaxed text-[#525252]">{note.content}</p>
                <FeedbackRow
                  targetType="cultural_tip"
                  targetId={note.id}
                  onSubmit={onFeedback}
                  compact
                />
              </article>
            ))
          )}
        </div>
      )}

      {/* Tab 3: Encounters chronological log */}
      {tab === 'encounters' && (
        <div className="flex shrink-0 flex-col gap-3 pb-2">
          {hasSimulatedEncounters && (
            <div className="flex shrink-0 justify-end">
              <button
                type="button"
                onClick={onClearSimulated}
                className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-dashed border-[#737373] bg-white px-3.5 text-xs font-semibold text-[#111111] hover:border-[#111111]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear simulated</span>
              </button>
            </div>
          )}

          {diary.encounters.length === 0 ? (
            <div className="shrink-0 rounded-xl border border-dashed border-[#737373] bg-white p-5 text-center text-[14px] text-[#525252]">
              No encounters logged in {diary.city} yet.
            </div>
          ) : (
            diary.encounters.map((enc) => {
              const turnCount = enc.turns.filter((t) => !t.superseded).length;
              return (
                <button
                  key={enc.id}
                  type="button"
                  onClick={() => onOpenEncounter(enc)}
                  className="flex min-h-16 w-full shrink-0 flex-col gap-1.5 rounded-xl border border-[#d4d4d4] bg-white p-4 text-left transition hover:border-[#111111]"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate text-[15px] font-bold text-[#111111]">
                      {enc.title}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#525252]" aria-hidden="true" />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-[#525252]">
                    <span>{enc.locationLabel}</span>
                    <span>·</span>
                    <span>
                      {turnCount} {turnCount === 1 ? 'turn' : 'turns'}
                    </span>
                    <span>·</span>
                    <span>{formatRelativeAge(enc.endedAt ?? enc.startedAt)}</span>
                    {enc.isSimulated && (
                      <span className="rounded-full border border-dashed border-[#737373] bg-[#ebebea] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">
                        Simulated
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
