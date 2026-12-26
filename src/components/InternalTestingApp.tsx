'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronDown,
  FlaskConical,
  Layers,
  Mic,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BridgeTurn,
  CityNote,
  CityPreset,
  Diary,
  Encounter,
  FunnelEventName,
  GuardrailStatus,
  LanguageCode,
  PracticeAttempt,
  PrepCategory,
  PrepPackResponse,
  SarvamProduct,
  SimulatedScenario,
  TelemetrySnapshot,
  TtsResponse,
  VocabItem,
} from '@/types';
import {
  buildClientAudioCacheKey,
  getCachedClientAudio,
  playSingleChannelAudio,
  setCachedClientAudio,
  stopActiveAudio,
  unlockAudioContext,
} from '@/lib/audio';
import {
  addCityNoteToDiary,
  addDiary,
  addVocabItemToDiary,
  appendPrepPhrasesToDiary,
  appendTurnAndCaptures,
  clearSimulatedFromDiary,
  createCustomDiary,
  createDiaryFromPreset,
  createSeededBengaluruDiary,
  createSeededDormantChennaiDiary,
  defaultDiaryStorage,
  deleteCityNoteInDiary,
  deleteVocabItemInDiary,
  getPresetForDiary,
  incrementPrepPracticeInDiary,
  restoreCityNoteInDiary,
  restoreVocabItemInDiary,
  saveEncounterSnapshotInDiary,
  togglePinnedPhraseInDiary,
  touchDiaryVisited,
  updateCityNoteInDiary,
  updateTurnFeedbackInDiary,
  updateVocabItemInDiary,
} from '@/lib/storage';
import {
  buildFallbackCapturedPhrasesFromTurns,
  clearClientTelemetryState,
  createEmptyClientTelemetryState,
  getBcp47Lang,
  getIndicClass,
  getNativeScriptBadge,
  getOrCreateSessionId,
  loadClientTelemetryState,
  mergeTelemetrySnapshot,
  recordClientApiResponse,
  saveClientTelemetryState,
  type ApiResponseTelemetryPayload,
  type ClientTelemetryState,
} from '@/lib/uiHelpers';
import { DeviceShell } from '@/components/DeviceShell';
import { GuardrailBanner } from '@/components/GuardrailBanner';
import { DiaryHomeScreen } from '@/components/DiaryHomeScreen';
import { PrepScreen } from '@/components/PrepScreen';
import {
  LiveBridgeScreen,
  type PendingCaptureMeta,
} from '@/components/LiveBridgeScreen';
import { FlipGlanceOverlay } from '@/components/FlipGlanceOverlay';
import { SouvenirScreen } from '@/components/SouvenirScreen';
import { LeisureScreen } from '@/components/LeisureScreen';
import { SpokenDrillModal } from '@/components/SpokenDrillModal';
import { SignScannerModal } from '@/components/SignScannerModal';
import { CitySwitcherSheet } from '@/components/CitySwitcherSheet';
import { TelemetryRail } from '@/components/TelemetryRail';

const MIC_PRIVACY_STORAGE_KEY = 'city_diary_mic_privacy_seen_v1';
const SIM_CARD_DISMISSED_KEY = 'city_diary_sim_card_hidden_v1';

type PrimaryRoute = 'home' | 'prep' | 'bridge' | 'souvenir' | 'leisure';

export function InternalTestingApp() {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const customPackAbortRef = useRef<AbortController | null>(null);

  // Hydration-safe initial diaries (populated from localStorage on mount)
  const [diaries, setDiaries] = useState<Diary[]>(() => [
    createSeededBengaluruDiary(),
    createSeededDormantChennaiDiary(),
  ]);
  const [activeDiaryId, setActiveDiaryId] = useState<string>('diary-bengaluru-kn');
  const [hydrated, setHydrated] = useState(false);

  const [route, setRoute] = useState<PrimaryRoute>('home');
  const [prepInitialCategory, setPrepInitialCategory] = useState<PrepCategory | 'all'>('all');
  const [prepRefresherFlag, setPrepRefresherFlag] = useState(false);
  const [citySwitcherOpen, setCitySwitcherOpen] = useState(false);
  const [signScannerOpen, setSignScannerOpen] = useState(false);
  const [telemetryDrawerOpen, setTelemetryDrawerOpen] = useState(false);

  const [simulatedScenario, setSimulatedScenario] = useState<SimulatedScenario | null>(null);
  const [activeFlipTurn, setActiveFlipTurn] = useState<BridgeTurn | null>(null);
  const [souvenirEncounterId, setSouvenirEncounterId] = useState<string | null>(null);
  const [souvenirReadOnly, setSouvenirReadOnly] = useState(false);
  const [souvenirDistilling, setSouvenirDistilling] = useState(false);
  const [souvenirFallback, setSouvenirFallback] = useState(false);
  const [drillVocab, setDrillVocab] = useState<VocabItem | null>(null);
  const handleUiStateChange = useCallback(() => {}, []);

  const [sessionId, setSessionId] = useState<string>('ssr-session');
  const [isOffline, setIsOffline] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [clientTelemetry, setClientTelemetry] = useState<ClientTelemetryState>(() =>
    createEmptyClientTelemetryState()
  );
  const [rateLimitSecondsLeft, setRateLimitSecondsLeft] = useState(0);

  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [cachedKeys, setCachedKeys] = useState<Set<string>>(() => new Set());
  const [customPackLoading, setCustomPackLoading] = useState(false);
  const [customPackError, setCustomPackError] = useState<string | null>(null);

  const [micPrivacyIntroSeen, setMicPrivacyIntroSeen] = useState(false);
  const [simCardDismissed, setSimCardDismissed] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const announce = useCallback((msg: string) => {
    setLiveAnnouncement('');
    window.setTimeout(() => setLiveAnnouncement(msg), 20);
  }, []);

  // Hydrate persisted state on mount
  useEffect(() => {
    const loaded = defaultDiaryStorage.loadDiaries();
    const savedActive = defaultDiaryStorage.getActiveDiaryId();
    setDiaries(loaded);
    if (savedActive && loaded.some((d) => d.id === savedActive)) {
      setActiveDiaryId(savedActive);
    } else if (loaded[0]) {
      setActiveDiaryId(loaded[0].id);
    }
    setSessionId(getOrCreateSessionId());
    setIsOffline(!navigator.onLine);
    setClientTelemetry(loadClientTelemetryState());

    try {
      setMicPrivacyIntroSeen(window.localStorage.getItem(MIC_PRIVACY_STORAGE_KEY) === 'true');
      setSimCardDismissed(window.localStorage.getItem(SIM_CARD_DISMISSED_KEY) === 'true');
    } catch {
      // Ignore storage read errors
    }
    setHydrated(true);
  }, []);

  // Persist diaries & active ID whenever they change post-hydration
  useEffect(() => {
    if (!hydrated) return;
    defaultDiaryStorage.saveDiaries(diaries);
  }, [diaries, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    defaultDiaryStorage.setActiveDiaryId(activeDiaryId);
  }, [activeDiaryId, hydrated]);

  // Network online/offline listeners
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Rate limit countdown ticker
  useEffect(() => {
    if (rateLimitSecondsLeft <= 0) return;
    const t = window.setInterval(() => {
      setRateLimitSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [rateLimitSecondsLeft]);

  // Fetch telemetry snapshot
  const refreshTelemetry = useCallback(async (sid?: string) => {
    try {
      const targetSid = sid ?? sessionId;
      const res = await fetch(
        `/api/sarvam/telemetry?sessionId=${encodeURIComponent(targetSid)}`
      );
      if (res.ok) {
        const snap = (await res.json()) as TelemetrySnapshot;
        setTelemetry(snap);
      }
    } catch {
      // Non-fatal offline
    }
  }, [sessionId]);

  useEffect(() => {
    if (!hydrated) return;
    void refreshTelemetry(sessionId);
  }, [hydrated, sessionId, refreshTelemetry]);

  const recordApiTelemetry = useCallback(
    (
      primaryProduct: SarvamProduct,
      response: ApiResponseTelemetryPayload,
      meta?: { operation?: string; model?: string }
    ) => {
      setClientTelemetry((prev) => {
        const next = recordClientApiResponse(prev, primaryProduct, response, meta);
        saveClientTelemetryState(next);
        return next;
      });
    },
    []
  );

  const mergedTelemetry = useMemo(
    () => mergeTelemetrySnapshot(telemetry, clientTelemetry),
    [telemetry, clientTelemetry]
  );

  const recordFunnel = useCallback(
    (event: FunnelEventName) => {
      void fetch('/api/sarvam/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event, sessionId }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((snap: TelemetrySnapshot | null) => {
          if (snap) setTelemetry(snap);
        })
        .catch(() => {});
    },
    [sessionId]
  );

  const handleToggleMockMode = useCallback(
    async (mockMode: boolean) => {
      try {
        const res = await fetch('/api/sarvam/telemetry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mockMode, sessionId }),
        });
        if (res.ok) {
          const snap = (await res.json()) as TelemetrySnapshot;
          setTelemetry(snap);
          showToast(mockMode ? 'Sample mode enabled (0 credits)' : 'Live Sarvam API mode active');
        }
      } catch {
        showToast('Unable to toggle mode while offline');
      }
    },
    [sessionId, showToast]
  );

  const handleGuardrailUpdate = useCallback(
    (status: GuardrailStatus, retrySec?: number) => {
      setTelemetry((prev) => (prev ? { ...prev, guardrails: status } : prev));
      if (retrySec && retrySec > 0) {
        setRateLimitSecondsLeft(retrySec);
      }
    },
    []
  );

  const activeDiary = useMemo(
    () => diaries.find((d) => d.id === activeDiaryId) ?? diaries[0],
    [diaries, activeDiaryId]
  );

  const updateDiaryById = useCallback(
    (diaryId: string, updater: (d: Diary) => Diary) => {
      setDiaries((prev) => prev.map((d) => (d.id === diaryId ? updater(d) : d)));
    },
    []
  );

  const stopAudio = useCallback(() => {
    stopActiveAudio();
    setActiveAudioId(null);
  }, []);

  const handlePlayAudio = useCallback(
    async (opts: {
      id: string;
      text: string;
      pace: number;
      mode: 'live' | 'expressive';
      phraseId?: string;
    }) => {
      if (!activeDiary) return;
      await unlockAudioContext();
      stopActiveAudio();

      if (opts.phraseId) {
        updateDiaryById(activeDiary.id, (d) =>
          incrementPrepPracticeInDiary(d, opts.phraseId!)
        );
        recordFunnel('prep_phrase_played');
      }

      const key = buildClientAudioCacheKey(
        opts.text,
        activeDiary.languageCode,
        opts.pace,
        opts.mode
      );
      const cached = getCachedClientAudio(key);
      if (cached) {
        setActiveAudioId(opts.id);
        await playSingleChannelAudio(cached.audioBase64, cached.mimeType);
        setActiveAudioId((curr) => (curr === opts.id ? null : curr));
        return;
      }

      if (isOffline) {
        showToast('Offline — clip not cached yet');
        return;
      }

      setActiveAudioId(opts.id);
      try {
        const res = await fetch('/api/sarvam/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: opts.text,
            languageCode: activeDiary.languageCode,
            speaker: activeDiary.speakerVoice,
            pace: opts.pace,
            mode: opts.mode,
            sessionId,
          }),
        });
        const data = (await res.json()) as TtsResponse & { error?: string };
        if (data.guardrailStatus) {
          handleGuardrailUpdate(data.guardrailStatus, res.status === 429 ? 20 : undefined);
        }
        if (data.requestId) {
          recordApiTelemetry('bulbul_tts', data, {
            operation: opts.mode === 'expressive' ? 'tts.expressive' : 'tts.live',
            model: data.modelLabel,
          });
        }
        if (!res.ok || !data.audioBase64) {
          setActiveAudioId(null);
          showToast(data.error ?? 'Audio unavailable right now');
          return;
        }

        setCachedClientAudio(key, {
          audioBase64: data.audioBase64,
          mimeType: data.mimeType,
          modelLabel: data.modelLabel,
        });
        setCachedKeys((prev) => {
          const next = new Set(prev);
          next.add(key);
          return next;
        });

        await playSingleChannelAudio(data.audioBase64, data.mimeType);
        setActiveAudioId((curr) => (curr === opts.id ? null : curr));
      } catch {
        setActiveAudioId(null);
        showToast('Audio unavailable right now');
      }
    },
    [
      activeDiary,
      isOffline,
      sessionId,
      updateDiaryById,
      recordFunnel,
      handleGuardrailUpdate,
      recordApiTelemetry,
      showToast,
    ]
  );

  // Atomic City Switch Guard (<200ms)
  const handleSelectDiary = useCallback(
    (nextDiaryId: string) => {
      stopAudio();
      if (customPackAbortRef.current) {
        customPackAbortRef.current.abort();
        customPackAbortRef.current = null;
        setCustomPackLoading(false);
      }
      setActiveFlipTurn(null);
      setDrillVocab(null);
      setSimulatedScenario(null);
      setCitySwitcherOpen(false);
      setActiveDiaryId(nextDiaryId);

      const target = diaries.find((d) => d.id === nextDiaryId);
      setPrepRefresherFlag(true);
      setRoute('home');

      if (target) {
        const badge = target.nativeScriptBadge ?? getNativeScriptBadge(target.languageCode);
        showToast(`Switched to ${target.city} · ${badge}`);
        announce(`Switched to ${target.city} ${target.languageName} diary.`);
      }
    },
    [diaries, stopAudio, showToast, announce]
  );

  const handleCreateFromPreset = useCallback(
    (preset: CityPreset) => {
      const next = createDiaryFromPreset(preset);
      setDiaries((prev) => addDiary(prev, next));
      setCitySwitcherOpen(false);
      setActiveDiaryId(next.id);
      setRoute('home');
      recordFunnel('diary_created');
      showToast(`Created ${next.city} Diary`);
    },
    [recordFunnel, showToast]
  );

  const handleCreateCustom = useCallback(
    (input: {
      city: string;
      stateRegion: string;
      languageName: string;
      languageCode: LanguageCode;
      scriptName: string;
    }) => {
      const next = createCustomDiary(input);
      setDiaries((prev) => addDiary(prev, next));
      setCitySwitcherOpen(false);
      setActiveDiaryId(next.id);
      setRoute('home');
      recordFunnel('diary_created');
      showToast(`Created ${next.city} Diary`);
    },
    [recordFunnel, showToast]
  );

  const handleGenerateCustomPack = useCallback(
    async (topic: string, category: PrepCategory) => {
      if (!activeDiary) return;
      customPackAbortRef.current?.abort();
      const ctrl = new AbortController();
      customPackAbortRef.current = ctrl;
      setCustomPackLoading(true);
      setCustomPackError(null);

      try {
        const res = await fetch('/api/sarvam/prep', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            city: activeDiary.city,
            languageName: activeDiary.languageName,
            languageCode: activeDiary.languageCode,
            topic,
            category,
            sessionId,
          }),
          signal: ctrl.signal,
        });
        const data = (await res.json()) as PrepPackResponse & { error?: string };
        if (data.guardrailStatus) {
          handleGuardrailUpdate(data.guardrailStatus, res.status === 429 ? 20 : undefined);
        }
        if (data.requestId) {
          recordApiTelemetry('sarvam_105b', data, { operation: 'prep.pack' });
        }
        if (!res.ok) {
          setCustomPackError(data.error ?? 'Could not create custom pack right now.');
          return;
        }
        updateDiaryById(activeDiary.id, (d) => appendPrepPhrasesToDiary(d, data.phrases).diary);
        showToast(`Added ${data.phrases.length} cards for "${topic}"`);
      } catch {
        setCustomPackError('Cancelled or offline — starter cards stay ready.');
      } finally {
        if (customPackAbortRef.current === ctrl) {
          customPackAbortRef.current = null;
        }
        setCustomPackLoading(false);
      }
    },
    [activeDiary, sessionId, handleGuardrailUpdate, recordApiTelemetry, updateDiaryById, showToast]
  );

  const handleFeedback = useCallback(
    (payload: {
      targetType: 'bridge_turn' | 'cultural_tip' | 'practice';
      targetId: string;
      rating: 'up' | 'down';
      requestId?: string;
      note?: string;
    }) => {
      if (activeDiary && payload.targetType === 'bridge_turn') {
        updateDiaryById(activeDiary.id, (d) =>
          updateTurnFeedbackInDiary(d, payload.targetId, payload.rating, payload.note)
        );
      }
      void fetch('/api/sarvam/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, sessionId }),
      })
        .then(() => refreshTelemetry())
        .catch(() => {});
    },
    [activeDiary, sessionId, updateDiaryById, refreshTelemetry]
  );

  const handleLaunchScenario = useCallback(
    (scenario: SimulatedScenario) => {
      stopAudio();
      setTelemetryDrawerOpen(false);
      setSimulatedScenario(scenario);
      setActiveFlipTurn(null);
      setDrillVocab(null);
      setRoute('bridge');
    },
    [stopAudio]
  );

  const handleLaunchDefaultSim = useCallback(() => {
    if (!activeDiary) return;
    const preset = getPresetForDiary(activeDiary);
    const first = preset?.simulatedScenarios?.[0];
    if (first) {
      handleLaunchScenario(first);
      return;
    }
    handleLaunchScenario({
      id: `sim-default-${activeDiary.id}`,
      title: `${activeDiary.city} Street Exchange`,
      locationLabel: activeDiary.city,
      localRole: 'Local shopkeeper',
      openingLocalNative: activeDiary.prepPhrases[0]?.nativeScript ?? 'Hello',
      openingLocalRomanized: activeDiary.prepPhrases[0]?.romanized ?? 'Hello',
      openingEnglish: activeDiary.prepPhrases[0]?.english ?? 'Hello, how can I help?',
      suggestedUserReplies: [
        'How much is this?',
        'Please speak a little slowly.',
        'Thank you very much!',
      ],
    });
  }, [activeDiary, handleLaunchScenario]);

  // Instant <300ms Encounter Save + Async Background Distillation (immutable diaryId!)
  const handleEndAndPocket = useCallback(
    (meta: PendingCaptureMeta) => {
      if (!activeDiary) return;
      const originDiaryId = activeDiary.id;
      const originCity = activeDiary.city;
      const originLanguageName = activeDiary.languageName;
      const now = new Date().toISOString();

      const snapshot: Encounter = {
        id: meta.encounterId,
        title: meta.title,
        locationLabel: meta.locationLabel,
        scenario: meta.scenario,
        isSimulated: meta.isSimulated,
        startedAt: meta.turns[0]?.timestamp ?? now,
        endedAt: now,
        turns: meta.turns,
        capturedVocabIds: [],
        capturedNoteIds: [],
      };

      updateDiaryById(originDiaryId, (d) => saveEncounterSnapshotInDiary(d, snapshot));
      setSouvenirEncounterId(meta.encounterId);
      setSouvenirReadOnly(false);
      setSimulatedScenario(null);
      setRoute('souvenir');
      announce(`Saved to ${originCity} Diary.`);

      const hadNonChipTurn = meta.turns.some((t) => !t.isCachedChip);
      const fallbackVocab =
        meta.capturedVocabCandidates.length === 0 && hadNonChipTurn
          ? buildFallbackCapturedPhrasesFromTurns(meta.turns, originCity, originLanguageName)
          : [];
      const effectiveVocabCandidates =
        meta.capturedVocabCandidates.length > 0 ? meta.capturedVocabCandidates : fallbackVocab;

      const hasCandidates =
        effectiveVocabCandidates.length > 0 || meta.capturedNoteCandidates.length > 0;

      if (!hasCandidates) {
        setSouvenirDistilling(false);
        setSouvenirFallback(hadNonChipTurn);
        return;
      }

      setSouvenirDistilling(true);
      setSouvenirFallback(false);

      // Brief non-blocking background distillation pass writing strictly to originDiaryId
      window.setTimeout(() => {
        const cappedVocab = effectiveVocabCandidates.slice(0, 4);
        const cappedNotes = meta.capturedNoteCandidates.slice(0, 2);

        setDiaries((prev) =>
          prev.map((d) => {
            if (d.id !== originDiaryId) return d;
            const seedTurn = meta.turns[meta.turns.length - 1];
            if (!seedTurn) return d;
            const result = appendTurnAndCaptures(d, {
              encounterId: meta.encounterId,
              title: meta.title,
              scenario: meta.scenario,
              locationLabel: meta.locationLabel,
              isSimulated: meta.isSimulated,
              turn: seedTurn,
              extractedVocab: cappedVocab,
              extractedCityNotes: cappedNotes,
            });
            // Keep original pristine turns list on the encounter (no duplicate seedTurn)
            return {
              ...result.diary,
              encounters: result.diary.encounters.map((enc) =>
                enc.id === meta.encounterId
                  ? { ...enc, turns: meta.turns, endedAt: now }
                  : enc
              ),
            };
          })
        );

        recordFunnel('diary_item_auto_captured');
        setSouvenirDistilling(false);
      }, 450);
    },
    [activeDiary, updateDiaryById, announce, recordFunnel]
  );

  const handleRetrySouvenirSummary = useCallback(() => {
    if (!activeDiary || !souvenirEncounterId) return;
    const encounter = activeDiary.encounters.find((e) => e.id === souvenirEncounterId);
    if (!encounter) return;

    const fallbackVocab = buildFallbackCapturedPhrasesFromTurns(
      encounter.turns,
      activeDiary.city,
      activeDiary.languageName
    );
    const seedTurn = encounter.turns[encounter.turns.length - 1];
    if (fallbackVocab.length === 0 || !seedTurn) {
      showToast('No additional phrases found in this encounter');
      return;
    }

    setSouvenirDistilling(true);
    setSouvenirFallback(false);

    const originDiaryId = activeDiary.id;
    const encId = encounter.id;
    const originalTurns = encounter.turns;
    const endedAt = encounter.endedAt ?? new Date().toISOString();

    window.setTimeout(() => {
      setDiaries((prev) =>
        prev.map((d) => {
          if (d.id !== originDiaryId) return d;
          const result = appendTurnAndCaptures(d, {
            encounterId: encId,
            title: encounter.title,
            scenario: encounter.scenario,
            locationLabel: encounter.locationLabel,
            isSimulated: encounter.isSimulated,
            turn: seedTurn,
            extractedVocab: fallbackVocab.slice(0, 4),
          });
          return {
            ...result.diary,
            encounters: result.diary.encounters.map((enc) =>
              enc.id === encId ? { ...enc, turns: originalTurns, endedAt } : enc
            ),
          };
        })
      );
      setSouvenirDistilling(false);
      recordFunnel('diary_item_auto_captured');
      showToast(`Captured ${Math.min(4, fallbackVocab.length)} phrase${fallbackVocab.length === 1 ? '' : 's'}`);
    }, 250);
  }, [activeDiary, souvenirEncounterId, recordFunnel, showToast]);

  const handleResetSeedData = useCallback(() => {
    stopAudio();
    const seeded = defaultDiaryStorage.resetToSeed();
    clearClientTelemetryState();
    setClientTelemetry(createEmptyClientTelemetryState());
    setDiaries(seeded);
    setActiveDiaryId(seeded[0].id);
    setSimulatedScenario(null);
    setActiveFlipTurn(null);
    setDrillVocab(null);
    setSouvenirEncounterId(null);
    setRoute('home');
    setTelemetryDrawerOpen(false);
    setSimCardDismissed(false);
    try {
      window.localStorage.removeItem(SIM_CARD_DISMISSED_KEY);
    } catch {
      // Ignore
    }
    showToast('Reset to seeded Bengaluru & Chennai diaries');
  }, [stopAudio, showToast]);

  if (!activeDiary) return null;

  const badge = activeDiary.nativeScriptBadge ?? getNativeScriptBadge(activeDiary.languageCode);
  const showMainChrome = route === 'home' || route === 'prep' || route === 'leisure';
  const souvenirEncounter = souvenirEncounterId
    ? activeDiary.encounters.find((e) => e.id === souvenirEncounterId)
    : undefined;

  const guardrails = mergedTelemetry.guardrails;

  return (
    <DeviceShell
      frameRef={frameRef}
      guardrails={guardrails}
      telemetryDrawerOpen={telemetryDrawerOpen}
      onToggleTelemetryDrawer={() => setTelemetryDrawerOpen((prev) => !prev)}
      onCloseTelemetryDrawer={() => setTelemetryDrawerOpen(false)}
      telemetryPanel={
        <TelemetryRail
          diary={activeDiary}
          telemetry={mergedTelemetry}
          onRefreshTelemetry={() => void refreshTelemetry()}
          onToggleMockMode={(m) => void handleToggleMockMode(m)}
          onLaunchScenario={handleLaunchScenario}
          onResetSeedData={handleResetSeedData}
        />
      }
    >
      {/* Single visually hidden polite screen-reader announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Persistent Top Bar (S1, S2, S6) */}
      {showMainChrome && (
        <header className="safe-top flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#d4d4d4] bg-white px-3">
          <button
            type="button"
            onClick={() => setCitySwitcherOpen(true)}
            aria-label={`Active diary: ${activeDiary.city} ${activeDiary.languageName}. Tap to switch city.`}
            className="inline-flex min-h-12 min-w-0 items-center gap-1.5 rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-left transition hover:border-[#111111]"
          >
            <span className="truncate text-[14px] font-bold text-[#111111]">
              {activeDiary.city}
            </span>
            <span className="text-[#737373]" aria-hidden="true">
              ·
            </span>
            <span
              lang={getBcp47Lang(activeDiary.languageCode)}
              className={`${getIndicClass(activeDiary.languageCode)} shrink-0 text-[14px] font-semibold text-[#111111]`}
            >
              {badge}
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-[#525252]" aria-hidden="true" />
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setSignScannerOpen(true);
              }}
              aria-label="Scan street sign or menu"
              title="Scan street sign or menu"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] text-[#111111] transition hover:border-[#111111]"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
            </button>

            <span
              className={`inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold ${
                guardrails?.mockMode
                  ? 'border-dashed border-[#111111] bg-[#ebebea] text-[#111111]'
                  : 'border-[#d4d4d4] bg-white text-[#525252]'
              }`}
            >
              {guardrails?.mockMode ? (
                <>
                  <FlaskConical className="h-3 w-3" aria-hidden="true" />
                  <span>0 cr</span>
                </>
              ) : (
                <span>
                  {guardrails?.dailyCallsUsed ?? 0}/{guardrails?.dailyCallCap ?? 200}
                </span>
              )}
            </span>

            {/* <768px S8b Insights trigger */}
            <button
              type="button"
              onClick={() => setTelemetryDrawerOpen(true)}
              aria-label="Open Insights and Simulator"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] text-[#111111] md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>
      )}

      {/* Non-blocking Guardrail / Offline / Sample Banner on S1/S2/S6 */}
      {showMainChrome && (
        <GuardrailBanner
          isOffline={isOffline}
          guardrails={guardrails}
          rateLimitSecondsLeft={rateLimitSecondsLeft}
        />
      )}

      {/* Active Screen Content */}
      <main className="flex min-h-0 flex-1 flex-col">
        {route === 'home' && (
          <DiaryHomeScreen
            diary={activeDiary}
            diaryCount={diaries.length}
            simCardDismissed={simCardDismissed}
            onDismissSimCard={() => {
              setSimCardDismissed(true);
              try {
                window.localStorage.setItem(SIM_CARD_DISMISSED_KEY, 'true');
              } catch {
                // Ignore
              }
            }}
            onOpenErrandPrep={(cat) => {
              setPrepInitialCategory(cat);
              setPrepRefresherFlag(false);
              setRoute('prep');
            }}
            onOpenSignScanner={() => {
              stopAudio();
              setSignScannerOpen(true);
            }}
            onLaunchSimulated={handleLaunchDefaultSim}
            onOpenCitySwitcher={() => setCitySwitcherOpen(true)}
            onOpenLeisure={() => setRoute('leisure')}
            onOpenPrepRefresher={() => {
              setPrepInitialCategory('all');
              setPrepRefresherFlag(true);
              setRoute('prep');
            }}
          />
        )}

        {route === 'prep' && (
          <PrepScreen
            diary={activeDiary}
            initialCategory={prepInitialCategory}
            showRefresherBanner={prepRefresherFlag}
            isOffline={isOffline}
            activeAudioId={activeAudioId}
            cachedKeys={cachedKeys}
            customPackLoading={customPackLoading}
            customPackError={customPackError}
            onPlayAudio={(opts) => void handlePlayAudio(opts)}
            onStopAudio={stopAudio}
            onTogglePin={(phraseId, swapOutId) => {
              let needsSwap = false;
              updateDiaryById(activeDiary.id, (d) => {
                const res = togglePinnedPhraseInDiary(d, phraseId, swapOutId);
                needsSwap = res.needsSwap;
                return res.diary;
              });
              return { needsSwap };
            }}
            onGenerateCustomPack={handleGenerateCustomPack}
            onTakeToBridge={() => {
              stopAudio();
              setSimulatedScenario(null);
              setRoute('bridge');
            }}
            onNotify={showToast}
          />
        )}

        {route === 'bridge' && (
          <LiveBridgeScreen
            key={`${activeDiary.id}-${simulatedScenario?.id ?? 'live'}`}
            diary={activeDiary}
            sessionId={sessionId}
            isOffline={isOffline}
            guardrails={guardrails}
            rateLimitSecondsLeft={rateLimitSecondsLeft}
            simulatedScenario={simulatedScenario}
            micPrivacyIntroSeen={micPrivacyIntroSeen}
            onMarkMicPrivacySeen={() => {
              setMicPrivacyIntroSeen(true);
              try {
                window.localStorage.setItem(MIC_PRIVACY_STORAGE_KEY, 'true');
              } catch {
                // Ignore
              }
            }}
            onPocketCancel={() => {
              stopAudio();
              setSimulatedScenario(null);
              setActiveFlipTurn(null);
              setRoute('home');
            }}
            onEndAndPocket={handleEndAndPocket}
            onOpenFlip={(turn) => setActiveFlipTurn(turn)}
            onGuardrailUpdate={handleGuardrailUpdate}
            onApiTelemetry={recordApiTelemetry}
            onFeedback={handleFeedback}
            onUiStateChange={handleUiStateChange}
            onAnnounce={announce}
            onAudioCacheUpdated={(key) => {
              setCachedKeys((prev) => {
                const next = new Set(prev);
                next.add(key);
                return next;
              });
            }}
            onRecordFunnel={recordFunnel}
          />
        )}

        {route === 'souvenir' && souvenirEncounter && (
          <SouvenirScreen
            diary={activeDiary}
            encounter={souvenirEncounter}
            readOnly={souvenirReadOnly}
            distilling={souvenirDistilling}
            extractionFallback={souvenirFallback}
            activeAudioId={activeAudioId}
            onPlayAudio={(opts) => void handlePlayAudio(opts)}
            onStopAudio={stopAudio}
            onEditVocab={(vocabId, patch) =>
              updateDiaryById(activeDiary.id, (d) => updateVocabItemInDiary(d, vocabId, patch))
            }
            onDeleteVocab={(vocabId) => {
              let removed: { item: VocabItem; index: number } | undefined;
              updateDiaryById(activeDiary.id, (d) => {
                const res = deleteVocabItemInDiary(d, vocabId);
                removed = res.removed;
                return res.diary;
              });
              return removed;
            }}
            onRestoreVocab={(item, index) =>
              updateDiaryById(activeDiary.id, (d) => restoreVocabItemInDiary(d, item, index))
            }
            onEditNote={(noteId, patch) =>
              updateDiaryById(activeDiary.id, (d) => updateCityNoteInDiary(d, noteId, patch))
            }
            onDeleteNote={(noteId) => {
              let removed: { item: CityNote; index: number } | undefined;
              updateDiaryById(activeDiary.id, (d) => {
                const res = deleteCityNoteInDiary(d, noteId);
                removed = res.removed;
                return res.diary;
              });
              return removed;
            }}
            onRestoreNote={(item, index) =>
              updateDiaryById(activeDiary.id, (d) => restoreCityNoteInDiary(d, item, index))
            }
            onFeedback={handleFeedback}
            onRetrySummary={handleRetrySouvenirSummary}
            onPracticeVocab={(vocab) => setDrillVocab(vocab)}
            onOpenLeisure={() => {
              stopAudio();
              updateDiaryById(activeDiary.id, touchDiaryVisited);
              setRoute('leisure');
            }}
            onDonePocket={() => {
              stopAudio();
              updateDiaryById(activeDiary.id, touchDiaryVisited);
              setRoute('home');
            }}
          />
        )}

        {route === 'leisure' && (
          <LeisureScreen
            diary={activeDiary}
            isOffline={isOffline}
            activeAudioId={activeAudioId}
            cachedKeys={cachedKeys}
            onPlayAudio={(opts) => void handlePlayAudio(opts)}
            onStopAudio={stopAudio}
            onToggleReadySolo={(vocabId) =>
              updateDiaryById(activeDiary.id, (d) =>
                updateVocabItemInDiary(d, vocabId, {
                  readySolo: !d.vocab.find((v) => v.id === vocabId)?.readySolo,
                })
              )
            }
            onPracticeVocab={(vocab) => setDrillVocab(vocab)}
            onOpenEncounter={(enc) => {
              setSouvenirEncounterId(enc.id);
              setSouvenirReadOnly(true);
              setSouvenirDistilling(false);
              setSouvenirFallback(false);
              setRoute('souvenir');
            }}
            onClearSimulated={() => {
              updateDiaryById(activeDiary.id, clearSimulatedFromDiary);
              showToast('Cleared simulated items');
            }}
            onOpenRefresher={() => {
              setPrepInitialCategory('all');
              setPrepRefresherFlag(true);
              setRoute('prep');
            }}
            onFeedback={handleFeedback}
          />
        )}
      </main>

      {/* Persistent 3-Tab Bottom Nav (ONLY on S1, S2, S6 — HIDDEN on S3/S4/S5/S7!) */}
      {showMainChrome && (
        <nav
          aria-label="Primary diary modes"
          className="safe-bottom grid h-auto shrink-0 grid-cols-3 gap-2 border-t border-[#d4d4d4] bg-white px-3 pt-2"
        >
          <button
            type="button"
            aria-current={route === 'prep' ? 'page' : undefined}
            onClick={() => {
              stopAudio();
              setPrepInitialCategory('all');
              setRoute('prep');
            }}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border text-xs font-bold transition ${
              route === 'prep'
                ? 'border-[#111111] bg-[#ebebea] text-[#111111]'
                : 'border-transparent text-[#525252] hover:text-[#111111]'
            }`}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>Prep</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stopAudio();
              setSimulatedScenario(null);
              setRoute('bridge');
            }}
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-[#111111] bg-[#111111] text-xs font-extrabold uppercase tracking-wide text-white transition hover:bg-[#262626]"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
            <span>Bridge</span>
          </button>

          <button
            type="button"
            aria-current={route === 'leisure' ? 'page' : undefined}
            onClick={() => {
              stopAudio();
              setRoute('leisure');
            }}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border text-xs font-bold transition ${
              route === 'leisure'
                ? 'border-[#111111] bg-[#ebebea] text-[#111111]'
                : 'border-transparent text-[#525252] hover:text-[#111111]'
            }`}
          >
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>Leisure</span>
          </button>
        </nav>
      )}

      {/* S4 Flip / Glance Overlay */}
      {activeFlipTurn && (
        <FlipGlanceOverlay
          nativeScript={activeFlipTurn.nativeScript}
          languageCode={activeDiary.languageCode}
          audioCached={cachedKeys.has(
            buildClientAudioCacheKey(
              activeFlipTurn.nativeScript,
              activeDiary.languageCode,
              1.0,
              'live'
            )
          )}
          isOffline={isOffline}
          isPlaying={activeAudioId === `flip-${activeFlipTurn.id}`}
          onPlayNormal={() =>
            void handlePlayAudio({
              id: `flip-${activeFlipTurn.id}`,
              text: activeFlipTurn.nativeScript,
              pace: 1.0,
              mode: 'live',
            })
          }
          onPlaySlow={() =>
            void handlePlayAudio({
              id: `flip-${activeFlipTurn.id}`,
              text: activeFlipTurn.nativeScript,
              pace: 0.75,
              mode: 'live',
            })
          }
          onStopAudio={stopAudio}
          onClose={() => {
            stopAudio();
            setActiveFlipTurn(null);
          }}
        />
      )}

      {/* S7 1-Phrase Spoken Drill Modal */}
      {drillVocab && (
        <SpokenDrillModal
          diary={activeDiary}
          vocab={drillVocab}
          sessionId={sessionId}
          isOffline={isOffline}
          activeAudioId={activeAudioId}
          onPlaySlow={() =>
            void handlePlayAudio({
              id: `drill-slow-${drillVocab.id}`,
              text: drillVocab.nativeScript,
              pace: 0.75,
              mode: 'live',
            })
          }
          onStopAudio={stopAudio}
          onApiTelemetry={recordApiTelemetry}
          onGuardrailUpdate={handleGuardrailUpdate}
          onAttemptRecorded={(attempt: PracticeAttempt) => {
            updateDiaryById(activeDiary.id, (d) => ({
              ...d,
              updatedAt: attempt.timestamp,
              vocab: d.vocab.map((item) =>
                item.id === attempt.vocabId
                  ? {
                      ...item,
                      masteryScore: Math.max(
                        0,
                        Math.min(100, Math.round(attempt.masteryProbability * 100))
                      ),
                      attempts: item.attempts + 1,
                      lastPracticedAt: attempt.timestamp,
                      readySolo: item.readySolo || attempt.masteryProbability >= 0.72,
                    }
                  : item
              ),
              practiceAttempts: [attempt, ...d.practiceAttempts],
            }));
            setDrillVocab((curr) =>
              curr && curr.id === attempt.vocabId
                ? {
                    ...curr,
                    readySolo: curr.readySolo || attempt.masteryProbability >= 0.72,
                  }
                : curr
            );
            recordFunnel('leisure_practice_completed');
          }}
          onToggleReadySolo={(vocabId) => {
            updateDiaryById(activeDiary.id, (d) =>
              updateVocabItemInDiary(d, vocabId, {
                readySolo: !d.vocab.find((v) => v.id === vocabId)?.readySolo,
              })
            );
            setDrillVocab((curr) =>
              curr && curr.id === vocabId ? { ...curr, readySolo: !curr.readySolo } : curr
            );
          }}
          onAnnounce={announce}
          onClose={() => {
            stopAudio();
            setDrillVocab(null);
          }}
        />
      )}

      {/* Document AI Street Sign & Menu Camera Modal */}
      {signScannerOpen && (
        <SignScannerModal
          diary={activeDiary}
          sessionId={sessionId}
          isOffline={isOffline}
          activeAudioId={activeAudioId}
          onPlayAudio={(opts) => void handlePlayAudio(opts)}
          onStopAudio={stopAudio}
          onSaveCityNote={(payload) => {
            let added = false;
            updateDiaryById(activeDiary.id, (d) => {
              const res = addCityNoteToDiary(d, payload);
              added = res.added;
              return res.diary;
            });
            showToast(
              added
                ? `Saved city note to ${activeDiary.city}`
                : `Already in ${activeDiary.city} city notes`
            );
            return added;
          }}
          onSaveSpokenPhrase={(payload) => {
            let added = false;
            updateDiaryById(activeDiary.id, (d) => {
              const res = addVocabItemToDiary(d, payload);
              added = res.added;
              return res.diary;
            });
            showToast(
              added
                ? `Saved "${payload.romanized}" to spoken phrasebook`
                : `"${payload.romanized}" is already in your phrasebook`
            );
            return added;
          }}
          onOpenBridge={() => {
            stopAudio();
            setSignScannerOpen(false);
            setSimulatedScenario(null);
            setRoute('bridge');
          }}
          onGuardrailUpdate={handleGuardrailUpdate}
          onApiTelemetry={recordApiTelemetry}
          onRecordFunnel={() => recordFunnel('sign_scanned')}
          onClose={() => setSignScannerOpen(false)}
        />
      )}

      {/* S8a City Switcher Sheet */}
      {citySwitcherOpen && (
        <CitySwitcherSheet
          diaries={diaries}
          activeDiaryId={activeDiary.id}
          customPackInFlight={customPackLoading}
          onSelectDiary={handleSelectDiary}
          onCreateFromPreset={handleCreateFromPreset}
          onCreateCustom={handleCreateCustom}
          onClose={() => setCitySwitcherOpen(false)}
        />
      )}

      {/* Top-Anchored Transient Toast (never occludes bottom thumb CTAs) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute left-1/2 top-16 z-50 max-w-[calc(100%-32px)] -translate-x-1/2 rounded-xl border-2 border-[#111111] bg-[#111111] px-4 py-2 text-center text-xs font-bold text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </DeviceShell>
  );
}
