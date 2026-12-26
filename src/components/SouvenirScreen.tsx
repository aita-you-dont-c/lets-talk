'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Edit3,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import type { CityNote, Diary, Encounter, VocabItem } from '@/types';
import { getTurnEnglishMeaning } from '@/lib/uiHelpers';
import { IndicText } from './IndicText';
import { FeedbackRow } from './FeedbackRow';

interface UndoPayload {
  kind: 'vocab' | 'note';
  item: VocabItem | CityNote;
  index: number;
}

interface SouvenirScreenProps {
  diary: Diary;
  encounter: Encounter;
  readOnly?: boolean;
  distilling: boolean;
  extractionFallback?: boolean;
  activeAudioId: string | null;
  onPlayAudio: (opts: { id: string; text: string; pace: number; mode: 'live' | 'expressive' }) => void;
  onStopAudio: () => void;
  onEditVocab: (vocabId: string, patch: { english: string; romanized?: string }) => void;
  onDeleteVocab: (vocabId: string) => { item: VocabItem; index: number } | undefined;
  onRestoreVocab: (item: VocabItem, index: number) => void;
  onEditNote: (noteId: string, patch: { title: string; content: string }) => void;
  onDeleteNote: (noteId: string) => { item: CityNote; index: number } | undefined;
  onRestoreNote: (item: CityNote, index: number) => void;
  onFeedback: (payload: {
    targetType: 'bridge_turn' | 'cultural_tip' | 'practice';
    targetId: string;
    rating: 'up' | 'down';
    requestId?: string;
    note?: string;
  }) => void;
  onRetrySummary?: () => void;
  onPracticeVocab: (vocab: VocabItem) => void;
  onOpenLeisure: () => void;
  onDonePocket: () => void;
}

export function SouvenirScreen({
  diary,
  encounter,
  readOnly = false,
  distilling,
  extractionFallback = false,
  activeAudioId,
  onPlayAudio,
  onStopAudio,
  onEditVocab,
  onDeleteVocab,
  onRestoreVocab,
  onEditNote,
  onDeleteNote,
  onRestoreNote,
  onFeedback,
  onRetrySummary,
  onPracticeVocab,
  onOpenLeisure,
  onDonePocket,
}: SouvenirScreenProps) {
  const [editingVocabId, setEditingVocabId] = useState<string | null>(null);
  const [vocabEnglishDraft, setVocabEnglishDraft] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteTitleDraft, setNoteTitleDraft] = useState('');
  const [noteContentDraft, setNoteContentDraft] = useState('');
  const [undoToast, setUndoToast] = useState<UndoPayload | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const validTurns = encounter.turns.filter((t) => !t.superseded);
  const linkedVocab = diary.vocab
    .filter((v) => encounter.capturedVocabIds.includes(v.id))
    .slice(0, 4);
  const linkedNotes = diary.cityNotes
    .filter((n) => encounter.capturedNoteIds.includes(n.id))
    .slice(0, 2);

  const scheduleUndo = (payload: UndoPayload) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoToast(payload);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
    }, 4000);
  };

  const handleUndo = () => {
    if (!undoToast) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    if (undoToast.kind === 'vocab') {
      onRestoreVocab(undoToast.item as VocabItem, undoToast.index);
    } else {
      onRestoreNote(undoToast.item as CityNote, undoToast.index);
    }
    setUndoToast(null);
  };

  const firstVocab = linkedVocab[0] ?? diary.vocab[0];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#f5f5f4]">
      {/* Minimal Header (bottom nav HIDDEN) */}
      <header className="safe-top flex h-14 shrink-0 items-center justify-between border-b border-[#d4d4d4] bg-white px-4">
        <div className="flex min-w-0 items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />
          <span className="truncate text-[15px] font-bold text-[#111111]">
            Saved to {diary.city} Diary
          </span>
        </div>
        {encounter.isSimulated && (
          <span className="shrink-0 rounded-full border border-dashed border-[#737373] bg-[#ebebea] px-2.5 py-0.5 text-xs font-semibold text-[#111111]">
            Simulated
          </span>
        )}
      </header>

      {/* Scrollable Souvenir Content */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {/* Instant Ack Summary Card */}
        <section className="shrink-0 rounded-xl border border-[#d4d4d4] bg-white p-4">
          <p className="text-[15px] font-semibold text-[#111111]">
            {validTurns.length} {validTurns.length === 1 ? 'turn' : 'turns'} saved
            {distilling
              ? ' · Distilling phrases & notes…'
              : linkedVocab.length > 0 || linkedNotes.length > 0
                ? ` · Auto-captured ${linkedVocab.length} ${linkedVocab.length === 1 ? 'phrase' : 'phrases'} & ${linkedNotes.length} ${linkedNotes.length === 1 ? 'note' : 'notes'}`
                : ''}
          </p>
          <p className="mt-1 text-xs font-medium text-[#525252]">
            {encounter.title} · {encounter.locationLabel}
          </p>
        </section>

        {/* Background Distilling Skeletons (non-blocking — Done/Pocket works immediately!) */}
        {distilling && (
          <div
            role="status"
            aria-live="polite"
            className="flex shrink-0 flex-col gap-2.5 rounded-xl border border-dashed border-[#737373] bg-[#ebebea] p-4"
          >
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#111111]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Distilling key phrases &amp; local notes…</span>
            </div>
            <p className="text-xs text-[#525252]">
              You can tap Done / Pocket right now — items still save to {diary.city}.
            </p>
          </div>
        )}

        {/* Extraction Fallback Banner with Retry Summary action */}
        {!distilling && extractionFallback && linkedVocab.length === 0 && (
          <div className="flex shrink-0 flex-col gap-2.5 rounded-xl border border-dashed border-[#737373] bg-white p-3.5 text-[14px] text-[#525252]">
            <p>Summary unavailable right now — your conversation turns are saved below.</p>
            {onRetrySummary && (
              <button
                type="button"
                onClick={onRetrySummary}
                className="inline-flex min-h-12 items-center justify-center gap-1.5 self-start rounded-xl border border-[#111111] bg-[#f5f5f4] px-4 text-xs font-bold text-[#111111] hover:bg-[#ebebea]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry summary</span>
              </button>
            )}
          </div>
        )}

        {/* Captured Phrases (2-4 crisp items) */}
        {linkedVocab.length > 0 && (
          <section className="flex shrink-0 flex-col gap-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#525252]">
              Auto-Captured Phrases
            </h2>
            {linkedVocab.map((item) => {
              const slowId = `souv-slow-${item.id}`;
              const isEditing = editingVocabId === item.id;
              const registerNote = item.culturalNote?.trim() || item.context?.trim();
              return (
                <article
                  key={item.id}
                  className="flex shrink-0 flex-col gap-2.5 rounded-xl border border-[#d4d4d4] bg-white p-4"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-[#d4d4d4] bg-[#f5f5f4] px-2 py-0.5 text-[11px] font-semibold text-[#525252]">
                      From: {encounter.title}
                    </span>
                    {(encounter.isSimulated || item.isSimulated) && (
                      <span className="rounded-full border border-dashed border-[#737373] bg-[#ebebea] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">
                        Simulated
                      </span>
                    )}
                  </div>

                  <div className="text-[24px] font-semibold text-[#111111]">
                    <IndicText text={item.nativeScript} languageCode={diary.languageCode} />
                  </div>
                  <p className="text-[15px] font-medium text-[#525252]">{item.romanized}</p>

                  {isEditing ? (
                    <div className="flex flex-col gap-2">
                      <input
                        type="text"
                        value={vocabEnglishDraft}
                        onChange={(e) => setVocabEnglishDraft(e.target.value)}
                        className="min-h-12 w-full rounded-xl border border-[#111111] bg-white px-3 text-[16px] text-[#111111]"
                        aria-label="Edit phrase meaning"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (vocabEnglishDraft.trim()) {
                              onEditVocab(item.id, { english: vocabEnglishDraft.trim() });
                            }
                            setEditingVocabId(null);
                          }}
                          className="min-h-12 flex-1 rounded-xl border-2 border-[#111111] bg-[#111111] text-xs font-bold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingVocabId(null)}
                          className="min-h-12 flex-1 rounded-xl border border-[#d4d4d4] bg-white text-xs font-semibold text-[#111111]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[16px] font-semibold text-[#111111]">
                      &ldquo;{item.english}&rdquo;
                    </p>
                  )}

                  {registerNote && (
                    <p className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] px-3 py-2 text-[13px] leading-snug text-[#525252]">
                      <strong className="text-[#111111]">Register: </strong>
                      {registerNote}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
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
                      aria-pressed={activeAudioId === slowId}
                      className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                        activeAudioId === slowId
                          ? 'border-[#111111] bg-[#111111] text-white'
                          : 'border-[#d4d4d4] bg-[#f5f5f4] text-[#111111]'
                      }`}
                    >
                      {activeAudioId === slowId ? (
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Slow 0.75×</span>
                    </button>

                    {!readOnly && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingVocabId(item.id);
                            setVocabEnglishDraft(item.english);
                          }}
                          aria-label="Edit phrase"
                          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-white text-[#111111]"
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const removed = onDeleteVocab(item.id);
                            if (removed) {
                              scheduleUndo({
                                kind: 'vocab',
                                item: removed.item,
                                index: removed.index,
                              });
                            }
                          }}
                          aria-label="Delete phrase"
                          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-white text-[#111111]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </>
                    )}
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
          </section>
        )}

        {/* Captured City Notes (1-2 encounter-linked items) */}
        {linkedNotes.length > 0 && (
          <section className="flex shrink-0 flex-col gap-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#525252]">
              City Notes
            </h2>
            {linkedNotes.map((note) => {
              const isEditing = editingNoteId === note.id;
              return (
                <article
                  key={note.id}
                  className="flex shrink-0 flex-col gap-2 rounded-xl border border-[#d4d4d4] bg-white p-4"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-[#111111] bg-white px-2 py-0.5 text-[11px] font-bold uppercase text-[#111111]">
                      {note.category}
                    </span>
                    <span className="rounded-full border border-[#d4d4d4] bg-[#f5f5f4] px-2 py-0.5 text-[11px] font-medium text-[#525252]">
                      From: {encounter.title}
                    </span>
                    {(encounter.isSimulated || note.isSimulated) && (
                      <span className="rounded-full border border-dashed border-[#737373] bg-[#ebebea] px-2 py-0.5 text-[11px] font-semibold text-[#111111]">
                        Simulated
                      </span>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="flex flex-col gap-2">
                      <input
                        type="text"
                        value={noteTitleDraft}
                        onChange={(e) => setNoteTitleDraft(e.target.value)}
                        className="min-h-12 w-full rounded-xl border border-[#111111] bg-white px-3 text-[16px] text-[#111111]"
                        aria-label="Edit note title"
                      />
                      <textarea
                        rows={3}
                        value={noteContentDraft}
                        onChange={(e) => setNoteContentDraft(e.target.value)}
                        className="w-full rounded-xl border border-[#111111] bg-white p-3 text-[16px] text-[#111111]"
                        aria-label="Edit note content"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (noteTitleDraft.trim() && noteContentDraft.trim()) {
                              onEditNote(note.id, {
                                title: noteTitleDraft.trim(),
                                content: noteContentDraft.trim(),
                              });
                            }
                            setEditingNoteId(null);
                          }}
                          className="min-h-12 flex-1 rounded-xl border-2 border-[#111111] bg-[#111111] text-xs font-bold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingNoteId(null)}
                          className="min-h-12 flex-1 rounded-xl border border-[#d4d4d4] bg-white text-xs font-semibold text-[#111111]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <h3 className="text-[15px] font-bold text-[#111111]">{note.title}</h3>
                      <p className="text-[14px] leading-relaxed text-[#525252]">{note.content}</p>
                    </>
                  )}

                  {!readOnly && !isEditing && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(note.id);
                          setNoteTitleDraft(note.title);
                          setNoteContentDraft(note.content);
                        }}
                        aria-label="Edit city note"
                        className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-white text-[#111111]"
                      >
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const removed = onDeleteNote(note.id);
                          if (removed) {
                            scheduleUndo({
                              kind: 'note',
                              item: removed.item,
                              index: removed.index,
                            });
                          }
                        }}
                        aria-label="Delete city note"
                        className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-white text-[#111111]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <FeedbackRow
                    targetType="cultural_tip"
                    targetId={note.id}
                    onSubmit={onFeedback}
                    compact
                  />
                </article>
              );
            })}
          </section>
        )}

        {/* Saved Transcript Log (3 distinct lines: native + romanized + English meaning) */}
        <section className="flex shrink-0 flex-col gap-2 pb-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#525252]">
            Conversation Turns ({validTurns.length})
          </h2>
          {validTurns.map((turn) => {
            const englishMeaning = getTurnEnglishMeaning(turn);
            const showRomanized =
              Boolean(turn.romanized?.trim()) &&
              turn.romanized.trim().toLowerCase() !== turn.nativeScript.trim().toLowerCase();
            return (
              <div
                key={turn.id}
                className={`shrink-0 rounded-xl border border-[#d4d4d4] bg-white p-3 ${
                  turn.speaker === 'local' ? 'border-l-4 border-l-[#111111]' : ''
                }`}
              >
                <p className="text-[11px] font-bold uppercase text-[#525252]">
                  {turn.speaker === 'local' ? "Local's Turn" : 'My Turn'}
                </p>
                <div className="mt-1 text-[18px] font-semibold text-[#111111]">
                  <IndicText text={turn.nativeScript} languageCode={diary.languageCode} />
                </div>
                {showRomanized && (
                  <p className="mt-0.5 text-[14px] font-medium text-[#525252]">{turn.romanized}</p>
                )}
                {englishMeaning && (
                  <p className="mt-0.5 text-[14px] text-[#111111]">&ldquo;{englishMeaning}&rdquo;</p>
                )}
              </div>
            );
          })}
        </section>
      </div>

      {/* 4s Undo Toast */}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="mx-4 mb-2 flex min-h-[52px] shrink-0 items-center justify-between gap-2 rounded-xl border-2 border-[#111111] bg-[#111111] px-3.5 text-[14px] font-semibold text-white"
        >
          <span>Removed item.</span>
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex min-h-12 items-center gap-1 rounded-lg bg-white px-3 text-xs font-bold text-[#111111]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* Docked Non-Blocking Bottom Actions */}
      <footer className="safe-bottom flex shrink-0 flex-col gap-2 border-t border-[#d4d4d4] bg-white px-4 pt-3">
        {firstVocab && (
          <button
            type="button"
            onClick={() => onPracticeVocab(firstVocab)}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#111111] bg-white px-4 text-[14px] font-semibold text-[#111111]"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>Practice 1 Phrase</span>
          </button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onOpenLeisure}
            className="flex min-h-[52px] items-center justify-center gap-1 rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-[15px] font-semibold text-[#111111]"
          >
            <span>Open Leisure</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDonePocket}
            className="flex min-h-[52px] items-center justify-center rounded-xl border-2 border-[#111111] bg-[#111111] px-3 text-[15px] font-bold text-white"
          >
            Done / Pocket
          </button>
        </div>
      </footer>
    </div>
  );
}
