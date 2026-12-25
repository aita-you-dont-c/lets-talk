'use client';

import { useEffect, useState } from 'react';
import { BookOpen, Check, Compass, Plus, RotateCcw, X } from 'lucide-react';
import type { CityPreset, Diary, LanguageCode } from '@/types';
import { CITY_PRESETS, type CreateCustomDiaryInput } from '@/lib/storage';

interface DiarySwitcherModalProps {
  open: boolean;
  diaries: Diary[];
  activeDiaryId: string;
  onClose: () => void;
  onSelectDiary: (diaryId: string) => void;
  onCreateFromPreset: (preset: CityPreset) => void;
  onCreateCustomDiary: (input: CreateCustomDiaryInput) => void;
  onResetSample: () => void;
}

const LANGUAGE_OPTIONS: Array<{
  code: LanguageCode;
  name: string;
  scriptName: string;
}> = [
  { code: 'kn-IN', name: 'Kannada', scriptName: 'Kannada' },
  { code: 'ta-IN', name: 'Tamil', scriptName: 'Tamil' },
  { code: 'mr-IN', name: 'Marathi', scriptName: 'Devanagari' },
  { code: 'te-IN', name: 'Telugu', scriptName: 'Telugu' },
  { code: 'hi-IN', name: 'Hindi', scriptName: 'Devanagari' },
  { code: 'bn-IN', name: 'Bengali', scriptName: 'Bengali' },
  { code: 'ml-IN', name: 'Malayalam', scriptName: 'Malayalam' },
  { code: 'gu-IN', name: 'Gujarati', scriptName: 'Gujarati' },
  { code: 'pa-IN', name: 'Punjabi', scriptName: 'Gurmukhi' },
  { code: 'od-IN', name: 'Odia', scriptName: 'Odia' },
];

export function DiarySwitcherModal({
  open,
  diaries,
  activeDiaryId,
  onClose,
  onSelectDiary,
  onCreateFromPreset,
  onCreateCustomDiary,
  onResetSample,
}: DiarySwitcherModalProps) {
  const [showCreateView, setShowCreateView] = useState(false);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customCity, setCustomCity] = useState('');
  const [customRegion, setCustomRegion] = useState('');
  const [customLangCode, setCustomLangCode] = useState<LanguageCode>('kn-IN');
  const [customTagline, setCustomTagline] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customCity.trim()) return;
    const selectedLang =
      LANGUAGE_OPTIONS.find((l) => l.code === customLangCode) ?? LANGUAGE_OPTIONS[0];
    onCreateCustomDiary({
      city: customCity.trim(),
      stateRegion: customRegion.trim() || 'India',
      languageName: selectedLang.name,
      languageCode: selectedLang.code,
      scriptName: selectedLang.scriptName,
      tagline: customTagline.trim() || undefined,
    });
    setCustomCity('');
    setCustomRegion('');
    setCustomTagline('');
    setShowCustomForm(false);
    setShowCreateView(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-stone-950/50 backdrop-blur-[1px] md:absolute"
      role="dialog"
      aria-modal="true"
      aria-labelledby="diary-switcher-title"
      onClick={onClose}
    >
      <div
        className="safe-top safe-bottom mt-auto flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-[#FAF8F5] shadow-2xl md:mt-6 md:max-h-[calc(100%-24px)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3.5">
          <div>
            <h2 id="diary-switcher-title" className="text-lg font-bold text-stone-900">
              {showCreateView ? 'New City Diary' : 'Your City Diaries'}
            </h2>
            <p className="text-xs text-stone-600">
              {showCreateView
                ? 'Pick an Indian city preset or add any city & language'
                : 'Each city keeps its own phrases, encounters & notes'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close city diary switcher"
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-800 hover:bg-stone-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {!showCreateView ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setShowCreateView(true)}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-orange-700 px-4 py-3 text-base font-semibold text-white shadow-xs transition hover:bg-orange-800"
              >
                <Plus className="h-5 w-5" aria-hidden="true" />
                <span>New City Diary</span>
              </button>

              <div className="space-y-2.5">
                {diaries.map((diary) => {
                  const isActive = diary.id === activeDiaryId;
                  return (
                    <button
                      key={diary.id}
                      type="button"
                      onClick={() => {
                        onSelectDiary(diary.id);
                        onClose();
                      }}
                      className={`flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                        isActive
                          ? 'border-orange-700 bg-orange-50/70 shadow-xs'
                          : 'border-stone-200 bg-white hover:border-stone-300'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-base font-bold text-stone-900">
                            {diary.city}
                          </span>
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold text-stone-800">
                            {diary.languageName}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-stone-600">
                          {diary.vocab.length} phrases · {diary.encounters.length} encounters ·{' '}
                          {diary.cityNotes.length} city notes
                        </p>
                      </div>
                      {isActive && (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-700 text-white">
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-stone-200 pt-3">
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-xs font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset to starter Bengaluru diary</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <span className="text-xs font-medium text-amber-950">
                      Restore starter Bengaluru diary?
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="min-h-10 rounded-lg border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onResetSample();
                          setConfirmReset(false);
                          onClose();
                        }}
                        className="min-h-10 rounded-lg bg-amber-800 px-3 text-xs font-semibold text-white"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setShowCreateView(false);
                  setShowCustomForm(false);
                }}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                <span>← Back to your diaries</span>
              </button>

              <div className="grid grid-cols-1 gap-2.5">
                {CITY_PRESETS.map((preset) => {
                  const alreadyExists = diaries.find(
                    (d) =>
                      d.city.toLowerCase() === preset.city.toLowerCase() &&
                      d.languageCode === preset.languageCode
                  );
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        if (alreadyExists) {
                          onSelectDiary(alreadyExists.id);
                        } else {
                          onCreateFromPreset(preset);
                        }
                        setShowCreateView(false);
                        onClose();
                      }}
                      className="flex min-h-16 w-full items-start justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 text-left transition hover:border-orange-400 hover:bg-orange-50/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-stone-900">{preset.city}</span>
                          <span className="rounded-full bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-900">
                            {preset.languageName}
                          </span>
                          <span className="text-xs text-stone-500">{preset.stateRegion}</span>
                        </div>
                        <p className="mt-1 text-xs text-stone-600">{preset.tagline}</p>
                      </div>
                      <span className="mt-1 shrink-0 rounded-xl bg-stone-100 px-2.5 py-1 text-xs font-semibold text-stone-800">
                        {alreadyExists ? 'Open' : 'Start'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Custom City Option */}
              <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
                {!showCustomForm ? (
                  <button
                    type="button"
                    onClick={() => setShowCustomForm(true)}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                  >
                    <Compass className="h-4 w-4 text-orange-700" aria-hidden="true" />
                    <span>Add Another City &amp; Language</span>
                  </button>
                ) : (
                  <form onSubmit={handleCustomSubmit} className="space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                      <BookOpen className="h-4 w-4 text-orange-700" aria-hidden="true" />
                      <span>Custom City Diary</span>
                    </div>

                    <div>
                      <label
                        htmlFor="custom-city-name"
                        className="block text-xs font-semibold text-stone-700"
                      >
                        City name *
                      </label>
                      <input
                        id="custom-city-name"
                        type="text"
                        required
                        value={customCity}
                        onChange={(e) => setCustomCity(e.target.value)}
                        placeholder="e.g., Pune, Madurai, Mysuru"
                        className="mt-1 min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="custom-city-region"
                          className="block text-xs font-semibold text-stone-700"
                        >
                          State / Region
                        </label>
                        <input
                          id="custom-city-region"
                          type="text"
                          value={customRegion}
                          onChange={(e) => setCustomRegion(e.target.value)}
                          placeholder="e.g., Maharashtra"
                          className="mt-1 min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="custom-city-language"
                          className="block text-xs font-semibold text-stone-700"
                        >
                          Language
                        </label>
                        <select
                          id="custom-city-language"
                          value={customLangCode}
                          onChange={(e) => setCustomLangCode(e.target.value as LanguageCode)}
                          className="mt-1 min-h-12 w-full rounded-xl border border-stone-300 bg-white px-2.5 text-base text-stone-900"
                        >
                          {LANGUAGE_OPTIONS.map((opt) => (
                            <option key={opt.code} value={opt.code}>
                              {opt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="custom-city-tagline"
                        className="block text-xs font-semibold text-stone-700"
                      >
                        Personal goal (optional)
                      </label>
                      <input
                        id="custom-city-tagline"
                        type="text"
                        value={customTagline}
                        onChange={(e) => setCustomTagline(e.target.value)}
                        placeholder="e.g., Morning markets & temple street banter"
                        className="mt-1 min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900"
                      />
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCustomForm(false)}
                        className="min-h-12 flex-1 rounded-xl border border-stone-300 bg-white text-sm font-semibold text-stone-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="min-h-12 flex-1 rounded-xl bg-orange-700 text-sm font-semibold text-white hover:bg-orange-800"
                      >
                        Create Diary
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
