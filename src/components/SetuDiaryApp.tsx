'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  Compass,
  MessageCircleHeart,
} from 'lucide-react';
import type {
  CityPreset,
  Diary,
  DiaryMode,
  FunnelEventName,
  PracticeAttempt,
  PrepPhrase,
  TelemetrySnapshot,
} from '@/types';
import {
  addDiary,
  appendPrepPhrasesToDiary,
  appendTurnAndCaptures,
  createCustomDiary,
  createDiaryFromPreset,
  createSeededBengaluruDiary,
  defaultDiaryStorage,
  incrementPrepPracticeInDiary,
  recordPracticeAttemptInDiary,
  updateTurnFeedbackInDiary,
  type AppendTurnAndCapturesInput,
  type CreateCustomDiaryInput,
} from '@/lib/storage';
import { DeviceShell } from './DeviceShell';
import { DiarySwitcherModal } from './DiarySwitcherModal';
import { LeisureMode } from './LeisureMode';
import { LiveBridgeMode } from './LiveBridgeMode';
import { PrepMode } from './PrepMode';
import { TelemetryPanel } from './TelemetryPanel';

export function SetuDiaryApp() {
  const [diaries, setDiaries] = useState<Diary[]>(() => [createSeededBengaluruDiary()]);
  const [activeDiaryId, setActiveDiaryId] = useState<string>('diary-bengaluru-kn');
  const [mode, setMode] = useState<DiaryMode>('bridge');
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [telemetryDrawerOpen, setTelemetryDrawerOpen] = useState(false);

  const [sessionId] = useState<string>(
    () => `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  );
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState(false);
  const [simStrangerTrigger, setSimStrangerTrigger] = useState(0);

  // Hydrate persisted diaries on client mount
  useEffect(() => {
    const loaded = defaultDiaryStorage.loadDiaries();
    setDiaries(loaded);
    const savedActive = defaultDiaryStorage.getActiveDiaryId();
    if (savedActive && loaded.some((d) => d.id === savedActive)) {
      setActiveDiaryId(savedActive);
    } else if (loaded[0]) {
      setActiveDiaryId(loaded[0].id);
    }
  }, []);

  const refreshTelemetry = useCallback(async () => {
    setTelemetryLoading(true);
    try {
      const res = await fetch('/api/sarvam/telemetry', { cache: 'no-store' });
      if (res.ok) {
        const snapshot = (await res.json()) as TelemetrySnapshot;
        setTelemetry(snapshot);
      }
    } catch {
      // Telemetry endpoint may be unavailable in static preview
    } finally {
      setTelemetryLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshTelemetry();
  }, [refreshTelemetry]);

  const trackFunnel = useCallback(
    async (event: FunnelEventName) => {
      try {
        const res = await fetch('/api/sarvam/telemetry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event }),
        });
        if (res.ok) {
          const snapshot = (await res.json()) as TelemetrySnapshot;
          setTelemetry(snapshot);
        }
      } catch {
        // Non-blocking telemetry
      }
    },
    []
  );

  const handleToggleMockMode = useCallback(async (mockMode: boolean) => {
    try {
      const res = await fetch('/api/sarvam/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mockMode }),
      });
      if (res.ok) {
        const snapshot = (await res.json()) as TelemetrySnapshot;
        setTelemetry(snapshot);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const activeDiary =
    diaries.find((d) => d.id === activeDiaryId) ?? diaries[0] ?? createSeededBengaluruDiary();

  const updateDiaries = useCallback((updater: (prev: Diary[]) => Diary[]) => {
    setDiaries((prev) => {
      const next = updater(prev);
      defaultDiaryStorage.saveDiaries(next);
      return next;
    });
  }, []);

  const handleSelectDiary = (diaryId: string) => {
    setActiveDiaryId(diaryId);
    defaultDiaryStorage.setActiveDiaryId(diaryId);
  };

  const handleCreateFromPreset = (preset: CityPreset) => {
    const created = createDiaryFromPreset(preset);
    updateDiaries((prev) => addDiary(prev, created));
    handleSelectDiary(created.id);
    trackFunnel('diary_created');
  };

  const handleCreateCustomDiary = (input: CreateCustomDiaryInput) => {
    const created = createCustomDiary(input);
    updateDiaries((prev) => addDiary(prev, created));
    handleSelectDiary(created.id);
    trackFunnel('diary_created');
  };

  const handleResetSample = () => {
    const reset = defaultDiaryStorage.resetToSeed();
    setDiaries(reset);
    if (reset[0]) {
      setActiveDiaryId(reset[0].id);
    }
  };

  const handlePhrasePlayed = (phraseId: string) => {
    updateDiaries((prev) =>
      prev.map((d) =>
        d.id === activeDiary.id ? incrementPrepPracticeInDiary(d, phraseId) : d
      )
    );
  };

  const handleAddPrepPhrases = (
    phrases: Array<Omit<PrepPhrase, 'id' | 'practicedCount'>>
  ): number => {
    let addedCount = 0;
    updateDiaries((prev) =>
      prev.map((d) => {
        if (d.id !== activeDiary.id) return d;
        const result = appendPrepPhrasesToDiary(d, phrases);
        addedCount = result.addedCount;
        return result.diary;
      })
    );
    return addedCount;
  };

  const handleAppendTurn = (input: AppendTurnAndCapturesInput) => {
    let addedVocabCount = 0;
    let addedNoteCount = 0;

    updateDiaries((prev) =>
      prev.map((d) => {
        if (d.id !== activeDiary.id) return d;
        const result = appendTurnAndCaptures(d, input);
        addedVocabCount = result.addedVocabCount;
        addedNoteCount = result.addedNoteCount;
        return result.diary;
      })
    );

    return { addedVocabCount, addedNoteCount };
  };

  const handleTurnFeedback = (turnId: string, rating: 'up' | 'down') => {
    updateDiaries((prev) =>
      prev.map((d) =>
        d.id === activeDiary.id ? updateTurnFeedbackInDiary(d, turnId, rating) : d
      )
    );
  };

  const handleRecordPracticeAttempt = (attempt: PracticeAttempt) => {
    updateDiaries((prev) =>
      prev.map((d) =>
        d.id === activeDiary.id ? recordPracticeAttemptInDiary(d, attempt) : d
      )
    );
  };

  const handleLaunchSimStranger = () => {
    setMode('bridge');
    setTelemetryDrawerOpen(false);
    setSimStrangerTrigger((n) => n + 1);
  };

  const telemetryPanelNode = (
    <TelemetryPanel
      telemetry={telemetry}
      isLoading={telemetryLoading}
      onRefresh={refreshTelemetry}
      onLaunchSimStranger={handleLaunchSimStranger}
      onToggleMockMode={handleToggleMockMode}
    />
  );

  const navItems: Array<{
    id: DiaryMode;
    label: string;
    icon: typeof Compass;
  }> = [
    { id: 'prep', label: 'Prep', icon: Compass },
    { id: 'bridge', label: 'Live Bridge', icon: MessageCircleHeart },
    { id: 'leisure', label: 'Leisure', icon: BookOpen },
  ];

  const callsUsed = telemetry?.guardrails?.dailyCallsUsed ?? 0;
  const callsCap = telemetry?.guardrails?.dailyCallCap ?? 200;

  return (
    <DeviceShell
      telemetryPanel={telemetryPanelNode}
      telemetryDrawerOpen={telemetryDrawerOpen}
      onCloseTelemetryDrawer={() => setTelemetryDrawerOpen(false)}
      guardrails={telemetry?.guardrails}
      onLaunchSimStranger={handleLaunchSimStranger}
    >
      {/* Top City & Language Diary Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-stone-200 bg-[#FAF8F5] px-3 py-2">
        <button
          type="button"
          onClick={() => setSwitcherOpen(true)}
          aria-label={`Switch city diary. Current: ${activeDiary.city}, ${activeDiary.languageName}`}
          className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-3 py-1.5 text-left shadow-2xs transition hover:border-orange-300"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold text-stone-900">
                {activeDiary.city}
              </span>
              <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-900">
                {activeDiary.languageName}
              </span>
            </div>
            <p className="truncate text-[11px] text-stone-600">
              Let&apos;s Talk · {activeDiary.vocab.length} phrases
            </p>
          </div>
          <ChevronDown className="h-4 w-4 shrink-0 text-stone-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setTelemetryDrawerOpen(true)}
          aria-label="Open insights and telemetry drawer"
          className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-1 rounded-2xl border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-800 shadow-2xs md:hidden"
        >
          <Activity className="h-4 w-4 text-teal-700" aria-hidden="true" />
          <span>{callsUsed}/{callsCap}</span>
        </button>
      </header>

      {/* Main Active Stage */}
      <main className="flex min-h-0 flex-1 flex-col">
        {mode === 'prep' && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <PrepMode
              diary={activeDiary}
              sessionId={sessionId}
              onPhrasePlayed={handlePhrasePlayed}
              onAddPrepPhrases={handleAddPrepPhrases}
              onTrackFunnel={trackFunnel}
              onTelemetryRefresh={refreshTelemetry}
              onJumpToBridge={() => setMode('bridge')}
            />
          </div>
        )}

        {mode === 'bridge' && (
          <LiveBridgeMode
            diary={activeDiary}
            sessionId={sessionId}
            simStrangerTrigger={simStrangerTrigger}
            onAppendTurn={handleAppendTurn}
            onTurnFeedback={handleTurnFeedback}
            onTrackFunnel={trackFunnel}
            onTelemetryRefresh={refreshTelemetry}
          />
        )}

        {mode === 'leisure' && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <LeisureMode
              diary={activeDiary}
              sessionId={sessionId}
              expressiveTtsLabel={
                telemetry?.expressiveTtsLabel || "Sarvam's latest TTS model"
              }
              onRecordPracticeAttempt={handleRecordPracticeAttempt}
              onTrackFunnel={trackFunnel}
              onTelemetryRefresh={refreshTelemetry}
            />
          </div>
        )}
      </main>

      {/* Bottom 3-Stage Loop Navigation */}
      <nav
        aria-label="Let's Talk stages"
        className="grid shrink-0 grid-cols-3 border-t border-stone-200 bg-white px-2 py-1.5"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 text-xs font-semibold transition ${
                active
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* City Diary Switcher & Creator Modal */}
      <DiarySwitcherModal
        open={switcherOpen}
        diaries={diaries}
        activeDiaryId={activeDiary.id}
        onClose={() => setSwitcherOpen(false)}
        onSelectDiary={handleSelectDiary}
        onCreateFromPreset={handleCreateFromPreset}
        onCreateCustomDiary={handleCreateCustomDiary}
        onResetSample={handleResetSample}
      />
    </DeviceShell>
  );
}
