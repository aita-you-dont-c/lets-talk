'use client';

import { ArrowRight, Camera, CheckCircle2, Clock, Plus, Users, X } from 'lucide-react';
import type { Diary, PrepCategory } from '@/types';
import {
  ERRAND_SHORTCUTS,
  formatRelativeAge,
  isDormantDiary,
} from '@/lib/uiHelpers';

interface DiaryHomeScreenProps {
  diary: Diary;
  diaryCount: number;
  simCardDismissed: boolean;
  onDismissSimCard: () => void;
  onOpenErrandPrep: (category: PrepCategory) => void;
  onOpenSignScanner: () => void;
  onLaunchSimulated: () => void;
  onOpenCitySwitcher: () => void;
  onOpenLeisure: () => void;
  onOpenPrepRefresher: () => void;
}

export function DiaryHomeScreen({
  diary,
  diaryCount,
  simCardDismissed,
  onDismissSimCard,
  onOpenErrandPrep,
  onOpenSignScanner,
  onLaunchSimulated,
  onOpenCitySwitcher,
  onOpenLeisure,
  onOpenPrepRefresher,
}: DiaryHomeScreenProps) {
  const dormant = isDormantDiary(diary);
  const lastVisitLabel = formatRelativeAge(diary.lastVisitedAt ?? diary.updatedAt);
  const readySoloCount = diary.vocab.filter((v) => v.readySolo).length;
  const realEncounterCount = diary.encounters.filter((e) => !e.isSimulated).length;
  const isEmptyDiary = diary.encounters.length === 0 && diary.vocab.length === 0;
  const showSimCard = !simCardDismissed && realEncounterCount <= 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <span className="text-[13px] font-extrabold tracking-tight text-[#111111]">
          Let&apos;s Talk
        </span>
        <span className="text-[11px] font-medium text-[#525252]">
          City &amp; Language Diary
        </span>
      </div>

      {/* Dormant Return Anchor — ONLY if >7 days idle (zero streaks or guilt!) */}
      {dormant && (
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-dashed border-[#737373] bg-[#ebebea] px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Clock className="h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />
            <p className="text-[13px] font-medium leading-snug text-[#111111]">
              Last visit: {lastVisitLabel} · {diary.vocab.length} phrases · {diary.cityNotes.length}{' '}
              notes
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPrepRefresher}
            className="min-h-12 shrink-0 rounded-lg border border-[#111111] bg-white px-3 text-xs font-semibold text-[#111111]"
          >
            Refresher
          </button>
        </div>
      )}

      {/* Compact Diary Status Summary Card */}
      <section
        aria-label="Active city diary summary"
        className="shrink-0 rounded-xl border border-[#d4d4d4] bg-white p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-4 w-4 shrink-0 rounded-[4px] border-2 border-[#111111] bg-[#ebebea]"
                aria-hidden="true"
              />
              <h1 className="truncate text-[18px] font-bold leading-tight text-[#111111]">
                {diary.city} — {diary.languageName}
              </h1>
            </div>
            <p className="mt-1.5 text-[14px] font-medium text-[#525252]">
              {diary.vocab.length} phrases · {diary.cityNotes.length} city notes ·{' '}
              {diary.encounters.length}{' '}
              {diary.encounters.length === 1 ? 'encounter' : 'encounters'}
            </p>
          </div>
          {readySoloCount > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed border-[#737373] bg-[#ebebea] px-2.5 py-1 text-xs font-semibold text-[#111111]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {readySoloCount} Ready solo
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenLeisure}
          className="mt-3 flex min-h-12 w-full items-center justify-between rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-left text-[14px] font-semibold text-[#111111] transition hover:border-[#111111]"
        >
          <span>Open phrasebook &amp; city notes</span>
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      </section>

      {/* Street Navigation Camera (Document AI / Sarvam Vision) */}
      <section aria-label="Street sign and menu camera" className="shrink-0">
        <button
          type="button"
          onClick={onOpenSignScanner}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border-2 border-[#111111] bg-white px-4 py-3 text-left transition hover:bg-[#ebebea]"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#111111] text-white">
              <Camera className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-bold leading-tight text-[#111111]">
                Scan Sign or Menu
              </p>
              <p className="mt-0.5 text-xs text-[#525252]">
                Translate street signs, bus boards &amp; menus aloud — no script reading needed
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />
        </button>
      </section>

      {/* Quick Errand Prep Shortcuts (1 tap to S2) */}
      <section aria-label="Quick errand prep shortcuts" className="flex shrink-0 flex-col gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#525252]">
          Quick Errand Prep
        </h2>
        <div className="flex flex-col gap-2">
          {ERRAND_SHORTCUTS.map((shortcut) => (
            <button
              key={shortcut.id}
              type="button"
              onClick={() => onOpenErrandPrep(shortcut.category)}
              className="flex min-h-12 w-full items-center justify-between rounded-xl border border-[#d4d4d4] bg-white px-4 py-2.5 text-left transition hover:border-[#111111]"
            >
              <div>
                <p className="text-[15px] font-semibold leading-tight text-[#111111]">
                  {shortcut.label}
                </p>
                <p className="mt-0.5 text-xs text-[#525252]">{shortcut.subtitle}</p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-[#525252]" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      {/* Empty new diary calm prompt */}
      {isEmptyDiary && (
        <div className="shrink-0 rounded-xl border border-dashed border-[#737373] bg-white p-3.5 text-[14px] text-[#525252]">
          Fresh diary ready with starter greetings and 0 live credits spent. Prep a card above or
          tap <strong className="text-[#111111]">Bridge</strong> below to begin.
        </div>
      )}

      {/* Collapsible First-Run / Solo Tester Card */}
      {showSimCard && (
        <section
          aria-label="Simulated local stranger launcher"
          className="shrink-0 rounded-xl border border-dashed border-[#737373] bg-[#ebebea] p-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[15px] font-semibold text-[#111111]">
                No local counterpart nearby?
              </p>
              <p className="mt-0.5 text-[13px] text-[#525252]">
                Test the full 3-party loop solo with a simulated local speaker.
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissSimCard}
              aria-label="Hide simulated stranger card"
              className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg border border-[#d4d4d4] bg-white text-[#525252]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={onLaunchSimulated}
            className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-white px-4 text-[15px] font-semibold text-[#111111] transition hover:bg-[#111111] hover:text-white"
          >
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Try Simulated Stranger</span>
          </button>
        </section>
      )}

      {/* + New City Diary hint chip */}
      <button
        type="button"
        onClick={onOpenCitySwitcher}
        className="flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-[#d4d4d4] bg-white px-4 text-[14px] font-semibold text-[#111111] transition hover:border-[#111111]"
      >
        <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {diaryCount <= 1 ? 'New City Diary' : `Switch or add city (${diaryCount} diaries)`}
        </span>
      </button>
    </div>
  );
}
