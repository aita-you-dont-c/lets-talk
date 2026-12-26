'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Plus, X } from 'lucide-react';
import type { CityPreset, Diary, LanguageCode } from '@/types';
import { CITY_PRESETS } from '@/lib/storage';
import { formatRelativeAge, getBcp47Lang, getIndicClass, getNativeScriptBadge } from '@/lib/uiHelpers';

const SUPPORTED_LANGUAGES: Array<{ code: LanguageCode; name: string; script: string }> = [
  { code: 'kn-IN', name: 'Kannada', script: 'Kannada' },
  { code: 'ta-IN', name: 'Tamil', script: 'Tamil' },
  { code: 'mr-IN', name: 'Marathi', script: 'Devanagari' },
  { code: 'te-IN', name: 'Telugu', script: 'Telugu' },
  { code: 'hi-IN', name: 'Hindi', script: 'Devanagari' },
  { code: 'bn-IN', name: 'Bengali', script: 'Bengali' },
  { code: 'ml-IN', name: 'Malayalam', script: 'Malayalam' },
  { code: 'gu-IN', name: 'Gujarati', script: 'Gujarati' },
  { code: 'pa-IN', name: 'Punjabi', script: 'Gurmukhi' },
  { code: 'od-IN', name: 'Odia', script: 'Odia' },
];

interface CitySwitcherSheetProps {
  diaries: Diary[];
  activeDiaryId: string;
  customPackInFlight: boolean;
  onSelectDiary: (diaryId: string) => void;
  onCreateFromPreset: (preset: CityPreset) => void;
  onCreateCustom: (input: {
    city: string;
    stateRegion: string;
    languageName: string;
    languageCode: LanguageCode;
    scriptName: string;
  }) => void;
  onClose: () => void;
}

export function CitySwitcherSheet({
  diaries,
  activeDiaryId,
  customPackInFlight,
  onSelectDiary,
  onCreateFromPreset,
  onCreateCustom,
  onClose,
}: CitySwitcherSheetProps) {
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [cityName, setCityName] = useState('');
  const [languageCode, setLanguageCode] = useState<LanguageCode>('mr-IN');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [duplicateDiary, setDuplicateDiary] = useState<Diary | null>(null);
  const [pendingPresetDuplicate, setPendingPresetDuplicate] = useState<CityPreset | null>(null);
  const [pendingSwitchId, setPendingSwitchId] = useState<string | null>(null);
  const cityInputRef = useRef<HTMLInputElement | null>(null);
  const duplicatePromptRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  useEffect(() => {
    if (duplicateDiary) {
      window.requestAnimationFrame(() => {
        duplicatePromptRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }, [duplicateDiary]);

  const findDuplicateDiary = (city: string, lang: LanguageCode): Diary | undefined => {
    const targetCity = city.trim().toLowerCase();
    return diaries.find(
      (d) => d.city.trim().toLowerCase() === targetCity && d.languageCode === lang
    );
  };

  const attemptSwitch = (diaryId: string) => {
    if (diaryId === activeDiaryId) {
      onClose();
      return;
    }
    if (customPackInFlight) {
      setPendingSwitchId(diaryId);
      return;
    }
    onSelectDiary(diaryId);
  };

  const handlePresetClick = (preset: CityPreset) => {
    const existing = findDuplicateDiary(preset.city, preset.languageCode);
    if (existing) {
      setCityName(preset.city);
      setLanguageCode(preset.languageCode);
      setValidationError(null);
      setDuplicateDiary(existing);
      setPendingPresetDuplicate(preset);
      return;
    }
    setDuplicateDiary(null);
    setPendingPresetDuplicate(null);
    onCreateFromPreset(preset);
  };

  const handleSubmitCustom = (e: React.FormEvent, forceSeparate = false) => {
    e.preventDefault();
    const trimmed = cityName.trim();
    if (!trimmed) {
      setValidationError('Enter a city name');
      cityInputRef.current?.focus();
      cityInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setValidationError(null);

    if (!forceSeparate) {
      const existing = findDuplicateDiary(trimmed, languageCode);
      if (existing) {
        setDuplicateDiary(existing);
        setPendingPresetDuplicate(null);
        return;
      }
    }

    const langInfo = SUPPORTED_LANGUAGES.find((l) => l.code === languageCode) ?? SUPPORTED_LANGUAGES[0];
    onCreateCustom({
      city: trimmed,
      stateRegion: 'India',
      languageName: langInfo.name,
      languageCode: langInfo.code,
      scriptName: langInfo.script,
    });
    setCityName('');
    setDuplicateDiary(null);
    setPendingPresetDuplicate(null);
    setShowCreateForm(false);
  };

  const handleCreateSeparate = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (pendingPresetDuplicate) {
      const preset = pendingPresetDuplicate;
      setCityName('');
      setDuplicateDiary(null);
      setPendingPresetDuplicate(null);
      setShowCreateForm(false);
      onCreateFromPreset(preset);
      return;
    }
    handleSubmitCustom(e, true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#111111]/45 md:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="City Diary Switcher"
      onClick={onClose}
    >
      <div
        className="safe-bottom flex max-h-[85dvh] w-full max-w-[390px] flex-col rounded-t-2xl border-t-2 border-[#111111] bg-white md:rounded-2xl md:border-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#d4d4d4] px-4">
          <h2 className="text-[16px] font-bold text-[#111111]">Your City Diaries</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close city switcher"
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] text-[#111111]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          {pendingSwitchId && (
            <div className="shrink-0 rounded-xl border-2 border-dashed border-[#111111] bg-[#ebebea] p-3">
              <p className="text-[13px] font-semibold text-[#111111]">
                A custom Prep pack is still loading. Switching will cancel it.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPendingSwitchId(null)}
                  className="min-h-12 rounded-xl border border-[#d4d4d4] bg-white text-[14px] font-semibold text-[#111111]"
                >
                  Stay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = pendingSwitchId;
                    setPendingSwitchId(null);
                    onSelectDiary(id);
                  }}
                  className="min-h-12 rounded-xl border-2 border-[#111111] bg-[#111111] text-[14px] font-semibold text-white"
                >
                  Switch anyway
                </button>
              </div>
            </div>
          )}

          {/* Isolated City Diaries List */}
          <div className="flex shrink-0 flex-col gap-2">
            {diaries.map((diary) => {
              const isActive = diary.id === activeDiaryId;
              const badge = diary.nativeScriptBadge ?? getNativeScriptBadge(diary.languageCode);
              return (
                <button
                  key={diary.id}
                  type="button"
                  onClick={() => attemptSwitch(diary.id)}
                  className={`flex min-h-16 w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition ${
                    isActive
                      ? 'border-2 border-[#111111] bg-[#ebebea]'
                      : 'border border-[#d4d4d4] bg-white hover:border-[#111111]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {isActive && (
                        <Check className="h-4 w-4 shrink-0 text-[#111111]" aria-hidden="true" />
                      )}
                      <span className="truncate text-[16px] font-bold text-[#111111]">
                        {diary.city}
                      </span>
                      <span
                        lang={getBcp47Lang(diary.languageCode)}
                        className={`${getIndicClass(diary.languageCode)} shrink-0 text-[16px] font-semibold text-[#111111]`}
                      >
                        {badge}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-[#525252]">
                      {diary.vocab.length} phrases · {diary.cityNotes.length} notes ·{' '}
                      {formatRelativeAge(diary.lastVisitedAt ?? diary.updatedAt)}
                    </p>
                  </div>
                  {isActive && (
                    <span className="shrink-0 rounded-full border border-[#111111] bg-white px-2 py-0.5 text-[11px] font-bold text-[#111111]">
                      Active
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* + New City Diary Toggle */}
          {!showCreateForm ? (
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="flex min-h-[52px] w-full shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#111111] px-4 text-[15px] font-bold text-white"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New City Diary (0 credits)</span>
            </button>
          ) : (
            <div className="shrink-0 rounded-xl border-2 border-[#111111] bg-[#f5f5f4] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[14px] font-bold text-[#111111]">Create City Diary</h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false);
                    setValidationError(null);
                    setDuplicateDiary(null);
                    setPendingPresetDuplicate(null);
                  }}
                  className="inline-flex min-h-12 items-center px-2 text-xs font-semibold text-[#525252] underline"
                >
                  Cancel
                </button>
              </div>

              {/* 1-tap Presets */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {CITY_PRESETS.slice(0, 6).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetClick(preset)}
                    className="min-h-12 rounded-lg border border-[#d4d4d4] bg-white px-3 text-xs font-semibold text-[#111111] hover:border-[#111111]"
                  >
                    {preset.city} ({preset.languageName})
                  </button>
                ))}
              </div>

              <form
                noValidate
                onSubmit={(e) => handleSubmitCustom(e, false)}
                className="mt-3 flex flex-col gap-2.5"
              >
                {validationError && (
                  <div
                    id="new-city-name-error"
                    role="alert"
                    className="flex items-center gap-2 rounded-xl border-2 border-[#111111] bg-white px-3 py-2.5 text-xs font-bold text-[#111111]"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{validationError}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="new-city-name" className="text-xs font-bold text-[#525252]">
                    City Name
                  </label>
                  <input
                    ref={cityInputRef}
                    id="new-city-name"
                    type="text"
                    value={cityName}
                    aria-invalid={Boolean(validationError)}
                    aria-describedby={validationError ? 'new-city-name-error' : undefined}
                    onChange={(e) => {
                      setCityName(e.target.value);
                      setValidationError(null);
                      setDuplicateDiary(null);
                      setPendingPresetDuplicate(null);
                    }}
                    placeholder="e.g., Mumbai, Mysuru, Kochi"
                    className={`mt-1 min-h-12 w-full rounded-xl border bg-white px-3 text-[16px] text-[#111111] ${
                      validationError ? 'border-2 border-[#111111]' : 'border-[#d4d4d4]'
                    }`}
                  />
                </div>

                <div>
                  <label htmlFor="new-city-lang" className="text-xs font-bold text-[#525252]">
                    Local Language
                  </label>
                  <select
                    id="new-city-lang"
                    value={languageCode}
                    onChange={(e) => {
                      setLanguageCode(e.target.value as LanguageCode);
                      setDuplicateDiary(null);
                      setPendingPresetDuplicate(null);
                    }}
                    className="mt-1 min-h-12 w-full rounded-xl border border-[#d4d4d4] bg-white px-3 text-[16px] text-[#111111]"
                  >
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.name} · {getNativeScriptBadge(lang.code)} ({getBcp47Lang(lang.code)})
                      </option>
                    ))}
                  </select>
                </div>

                {duplicateDiary && (
                  <div
                    ref={duplicatePromptRef}
                    role="alert"
                    className="rounded-xl border-2 border-dashed border-[#111111] bg-white p-3 text-xs"
                  >
                    <p className="font-semibold text-[#111111]">
                      You already have a {duplicateDiary.city} ({duplicateDiary.languageName}) diary.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectDiary(duplicateDiary.id)}
                        className="min-h-12 flex-1 rounded-lg border border-[#111111] bg-[#111111] font-semibold text-white"
                      >
                        Open existing
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateSeparate}
                        className="min-h-12 flex-1 rounded-lg border border-[#d4d4d4] bg-white font-semibold text-[#111111]"
                      >
                        Create separate
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className="mt-1 min-h-12 w-full rounded-xl border-2 border-[#111111] bg-[#111111] text-[15px] font-bold text-white"
                >
                  Create Diary (0 cr)
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
