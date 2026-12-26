'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  ChevronRight,
  Edit3,
  Keyboard,
  Loader2,
  Maximize2,
  Mic,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  BridgeTurn,
  BridgeTurnResponse,
  Diary,
  GuardrailStatus,
  SarvamProduct,
  SimulatedScenario,
  SimulateStrangerResponse,
  SttResponse,
  TtsResponse,
} from '@/types';
import {
  buildClientAudioCacheKey,
  getCachedClientAudio,
  MAX_RECORDING_SECONDS,
  MIN_RECORDING_MS,
  playSingleChannelAudio,
  setCachedClientAudio,
  stopActiveAudio,
  unlockAudioContext,
  WARNING_RECORDING_SECONDS,
} from '@/lib/audio';
import {
  createLiveMicSession,
  DEFAULT_MAX_UTTERANCE_SEC,
  isWebAudioCaptureSupported,
  resolveSpeakerFromDetectedLanguage,
  type LiveMicSession,
} from '@/lib/vadRecorder';
import {
  buildBridgeTurnFromResponse,
  detectCodeMixInput,
  formatElapsed,
  getBcp47Lang,
  getHelperIntroPhrase,
  getIndicClass,
  getNativeScriptBadge,
  getTurnEnglishMeaning,
  getUniversalRescues,
  type ApiResponseTelemetryPayload,
} from '@/lib/uiHelpers';
import { IndicText } from './IndicText';
import { FeedbackRow } from './FeedbackRow';
import { GuardrailBanner } from './GuardrailBanner';
import { LiveMicMeter, type LiveMicVisualState } from './LiveMicMeter';

type AudioPhase = 'idle' | 'pending' | 'pending_slow' | 'playing' | 'timeout' | 'ready';
type CaptureMode = 'hands_free' | 'manual';

export interface ActiveTurnItem {
  turn: BridgeTurn;
  phase: 'transcribing' | 'framing' | 'ready' | 'error';
  audioPhase: AudioPhase;
  errorText?: string;
  detectedLangLabel?: string;
  hitAutoStopLocal?: boolean;
}

export interface PendingCaptureMeta {
  encounterId: string;
  title: string;
  locationLabel: string;
  scenario: string;
  isSimulated: boolean;
  turns: BridgeTurn[];
  capturedVocabCandidates: Array<{
    nativeScript: string;
    romanized: string;
    english: string;
    culturalNote: string;
  }>;
  capturedNoteCandidates: Array<{
    title: string;
    content: string;
    category: 'etiquette' | 'place' | 'food' | 'transit' | 'slang';
  }>;
}

interface LiveBridgeScreenProps {
  diary: Diary;
  sessionId: string;
  isOffline: boolean;
  guardrails?: GuardrailStatus;
  rateLimitSecondsLeft: number;
  simulatedScenario: SimulatedScenario | null;
  micPrivacyIntroSeen: boolean;
  onMarkMicPrivacySeen: () => void;
  onPocketCancel: () => void;
  onEndAndPocket: (meta: PendingCaptureMeta) => void;
  onOpenFlip: (turn: BridgeTurn) => void;
  onGuardrailUpdate: (status: GuardrailStatus, rateLimitRetrySec?: number) => void;
  onApiTelemetry?: (
    primaryProduct: SarvamProduct,
    response: ApiResponseTelemetryPayload,
    meta?: { operation?: string; model?: string }
  ) => void;
  onFeedback: (payload: {
    targetType: 'bridge_turn' | 'cultural_tip' | 'practice';
    targetId: string;
    rating: 'up' | 'down';
    requestId?: string;
    note?: string;
  }) => void;
  onUiStateChange: (uiState: string) => void;
  onAnnounce: (msg: string) => void;
  onAudioCacheUpdated: (key: string) => void;
  onRecordFunnel: (event: 'bridge_turn_completed') => void;
}

const STT_TIMEOUT_MS = 18000;

export function LiveBridgeScreen({
  diary,
  sessionId,
  isOffline,
  guardrails,
  rateLimitSecondsLeft,
  simulatedScenario,
  onMarkMicPrivacySeen,
  onPocketCancel,
  onEndAndPocket,
  onOpenFlip,
  onGuardrailUpdate,
  onApiTelemetry,
  onFeedback,
  onUiStateChange,
  onAnnounce,
  onAudioCacheUpdated,
  onRecordFunnel,
}: LiveBridgeScreenProps) {
  const isSimulated = Boolean(simulatedScenario);
  const encounterIdRef = useRef<string>(`enc-${Date.now().toString(36)}`);
  const vocabCandidatesRef = useRef<PendingCaptureMeta['capturedVocabCandidates']>([]);
  const noteCandidatesRef = useRef<PendingCaptureMeta['capturedNoteCandidates']>([]);

  const initialItems = useMemo<ActiveTurnItem[]>(() => {
    if (!simulatedScenario) return [];
    return [
      {
        turn: {
          id: `sim-open-${Date.now().toString(36)}`,
          speaker: 'local',
          originalText: simulatedScenario.openingLocalNative,
          originalLanguage: diary.languageCode,
          translatedText: simulatedScenario.openingEnglish,
          englishMeaning: simulatedScenario.openingEnglish,
          nativeScript: simulatedScenario.openingLocalNative,
          romanized: simulatedScenario.openingLocalRomanized,
          setuIntermediaryNote: `${simulatedScenario.localRole} opened the exchange — speak naturally or tap a suggested reply.`,
          timestamp: new Date().toISOString(),
        },
        phase: 'ready',
        audioPhase: 'idle',
      },
    ];
  }, [simulatedScenario, diary.languageCode]);

  const [items, setItems] = useState<ActiveTurnItem[]>(initialItems);
  const [suggestedReplies, setSuggestedReplies] = useState<string[]>(
    simulatedScenario?.suggestedUserReplies ?? []
  );

  // Capture & Live Mic State
  const [captureMode, setCaptureMode] = useState<CaptureMode>('hands_free');
  const [handsFreeActive, setHandsFreeActive] = useState(false);
  const [manualSpeaker, setManualSpeaker] = useState<'user' | 'local' | null>(null);
  const [micBars, setMicBars] = useState<number[]>(() => Array(12).fill(0));
  const [isHearingSpeech, setIsHearingSpeech] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busyCount, setBusyCount] = useState(0);
  const [playingTurnId, setPlayingTurnId] = useState<string | null>(null);
  const [micErrorMessage, setMicErrorMessage] = useState<string | null>(null);

  // Auxiliary UI state
  const [introCollapsed, setIntroCollapsed] = useState(isSimulated);
  const [rescuesOpen, setRescuesOpen] = useState(false);
  const [textComposerOpen, setTextComposerOpen] = useState(false);
  const [textSpeaker, setTextSpeaker] = useState<'user' | 'local'>('user');
  const [textDraft, setTextDraft] = useState('');
  const [editingTurnId, setEditingTurnId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  // Refs for cleanup, echo-suppression, and async safety
  const micSessionRef = useRef<LiveMicSession | null>(null);
  const handsFreeActiveRef = useRef(false);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const ttsTimersRef = useRef<Map<string, { slow: number; hard: number }>>(new Map());
  const resumeTimerRef = useRef<number | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);

  const badge = diary.nativeScriptBadge ?? getNativeScriptBadge(diary.languageCode);
  const universalRescues = useMemo(() => getUniversalRescues(diary.languageCode), [diary.languageCode]);

  const pinnedPhrases = useMemo(() => {
    const pinIds = diary.pinnedPhraseIds ?? [];
    const byId = new Map(diary.prepPhrases.map((p) => [p.id, p]));
    const pinned = pinIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    return pinned.length > 0 ? pinned : diary.prepPhrases.slice(0, 3);
  }, [diary.pinnedPhraseIds, diary.prepPhrases]);

  // Keep handsFreeActiveRef in sync
  useEffect(() => {
    handsFreeActiveRef.current = handsFreeActive;
  }, [handsFreeActive]);

  // Auto-scroll thread when new turns appear
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [items.length]);

  // Pause hands-free VAD while processing or AI speaking (prevents acoustic echo loop!)
  useEffect(() => {
    if (!micSessionRef.current || !handsFreeActive) return;
    if (resumeTimerRef.current) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }

    const shouldPause = busyCount > 0 || playingTurnId !== null;
    if (shouldPause) {
      micSessionRef.current.setPaused(true);
      setIsHearingSpeech(false);
      setElapsedSec(0);
    } else {
      // 350ms acoustic tail guard so phone speaker echo dies before VAD re-arms
      resumeTimerRef.current = window.setTimeout(() => {
        if (handsFreeActiveRef.current && micSessionRef.current) {
          micSessionRef.current.setPaused(false);
        }
      }, 350);
    }
  }, [handsFreeActive, busyCount, playingTurnId]);

  const cleanupTtsTimers = (turnId: string) => {
    const timers = ttsTimersRef.current.get(turnId);
    if (timers) {
      window.clearTimeout(timers.slow);
      window.clearTimeout(timers.hard);
      ttsTimersRef.current.delete(turnId);
    }
  };

  const abortTurnRequests = (turnId: string) => {
    for (const key of [turnId, `stt-${turnId}`, `tts-${turnId}`]) {
      const ctrl = abortControllersRef.current.get(key);
      if (ctrl) {
        ctrl.abort();
        abortControllersRef.current.delete(key);
      }
    }
    cleanupTtsTimers(turnId);
  };

  const teardownMicImmediate = useCallback(() => {
    if (resumeTimerRef.current) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    if (micSessionRef.current) {
      micSessionRef.current.destroy();
      micSessionRef.current = null;
    }
    handsFreeActiveRef.current = false;
    setHandsFreeActive(false);
    setManualSpeaker(null);
    setIsHearingSpeech(false);
    setElapsedSec(0);
    setMicBars(Array(12).fill(0));
  }, []);

  const teardownAll = useCallback(() => {
    teardownMicImmediate();
    stopActiveAudio();
    setPlayingTurnId(null);
    abortControllersRef.current.forEach((ctrl) => ctrl.abort());
    abortControllersRef.current.clear();
    ttsTimersRef.current.forEach((t) => {
      window.clearTimeout(t.slow);
      window.clearTimeout(t.hard);
    });
    ttsTimersRef.current.clear();
  }, [teardownMicImmediate]);

  // Backgrounding & unmount safety (<50ms mic hardware release)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && micSessionRef.current) {
        teardownMicImmediate();
        stopActiveAudio();
        setPlayingTurnId(null);
        onAnnounce('Mic paused when you left the app.');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      teardownAll();
    };
  }, [teardownMicImmediate, teardownAll, onAnnounce]);

  // Report live UI state changes
  useEffect(() => {
    let state = isSimulated ? 'simulated_idle' : 'mic_idle';
    if (playingTurnId) state = 'speaking_ai';
    else if (busyCount > 0) state = 'processing_turn';
    else if (handsFreeActive) state = isHearingSpeech ? 'hands_free_hearing' : 'hands_free_live';
    else if (manualSpeaker) state = `manual_listening_${manualSpeaker}`;
    else if (textComposerOpen) state = 'text_input_active';
    onUiStateChange(state);
  }, [
    isSimulated,
    playingTurnId,
    busyCount,
    handsFreeActive,
    isHearingSpeech,
    manualSpeaker,
    textComposerOpen,
    onUiStateChange,
  ]);

  useEffect(() => {
    if (textComposerOpen) {
      window.setTimeout(() => composerInputRef.current?.focus(), 60);
    }
  }, [textComposerOpen]);

  const recentTurnsContext = () =>
    items
      .filter((it) => it.phase === 'ready' && !it.turn.superseded)
      .slice(-6)
      .map((it) => ({
        speaker: it.turn.speaker,
        text: it.turn.originalText || it.turn.translatedText,
      }));

  // TTS synthesis + playback with 3.0s text-first grace & 6.0s hard timeout
  const synthesizeAndPlay = async (
    turnId: string,
    text: string,
    targetLang: string,
    pace: 1.0 | 0.75 = 1.0,
    autoPlay = true
  ) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    const cacheKey = buildClientAudioCacheKey(cleanText, targetLang, pace, 'live');
    const cached = getCachedClientAudio(cacheKey);
    if (cached) {
      if (autoPlay) {
        setPlayingTurnId(turnId);
        setItems((prev) =>
          prev.map((it) => (it.turn.id === turnId ? { ...it, audioPhase: 'playing' } : it))
        );
        await playSingleChannelAudio(cached.audioBase64, cached.mimeType);
        setPlayingTurnId((curr) => (curr === turnId ? null : curr));
      }
      setItems((prev) =>
        prev.map((it) => (it.turn.id === turnId ? { ...it, audioPhase: 'ready' } : it))
      );
      return;
    }

    if (isOffline) {
      setItems((prev) =>
        prev.map((it) => (it.turn.id === turnId ? { ...it, audioPhase: 'timeout' } : it))
      );
      return;
    }

    cleanupTtsTimers(turnId);
    const ctrl = new AbortController();
    abortControllersRef.current.set(`tts-${turnId}`, ctrl);
    setItems((prev) =>
      prev.map((it) => (it.turn.id === turnId ? { ...it, audioPhase: 'pending' } : it))
    );

    const slowTimer = window.setTimeout(() => {
      setItems((prev) =>
        prev.map((it) =>
          it.turn.id === turnId && it.audioPhase === 'pending'
            ? { ...it, audioPhase: 'pending_slow' }
            : it
        )
      );
    }, 3000);

    const hardTimer = window.setTimeout(() => {
      ctrl.abort();
      setItems((prev) =>
        prev.map((it) =>
          it.turn.id === turnId &&
          (it.audioPhase === 'pending' || it.audioPhase === 'pending_slow')
            ? { ...it, audioPhase: 'timeout' }
            : it
        )
      );
    }, 9000);

    ttsTimersRef.current.set(turnId, { slow: slowTimer, hard: hardTimer });

    try {
      const res = await fetch('/api/sarvam/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText,
          languageCode: targetLang,
          speaker: diary.speakerVoice,
          pace,
          mode: 'live',
          sessionId,
        }),
        signal: ctrl.signal,
      });

      cleanupTtsTimers(turnId);
      abortControllersRef.current.delete(`tts-${turnId}`);

      const data = (await res.json()) as TtsResponse & { error?: string };
      if (data.guardrailStatus) {
        onGuardrailUpdate(data.guardrailStatus, res.status === 429 ? 20 : undefined);
      }
      if (data.requestId) {
        onApiTelemetry?.('bulbul_tts', data, { operation: 'tts.live', model: data.modelLabel });
      }
      if (!res.ok || !data.audioBase64) {
        setItems((prev) =>
          prev.map((it) => (it.turn.id === turnId ? { ...it, audioPhase: 'timeout' } : it))
        );
        return;
      }

      setCachedClientAudio(cacheKey, {
        audioBase64: data.audioBase64,
        mimeType: data.mimeType,
        modelLabel: data.modelLabel,
      });
      onAudioCacheUpdated(cacheKey);

      if (autoPlay) {
        setPlayingTurnId(turnId);
        setItems((prev) =>
          prev.map((it) => (it.turn.id === turnId ? { ...it, audioPhase: 'playing' } : it))
        );
        await playSingleChannelAudio(data.audioBase64, data.mimeType);
        setPlayingTurnId((curr) => (curr === turnId ? null : curr));
      }

      setItems((prev) =>
        prev.map((it) => (it.turn.id === turnId ? { ...it, audioPhase: 'ready' } : it))
      );
    } catch {
      cleanupTtsTimers(turnId);
      abortControllersRef.current.delete(`tts-${turnId}`);
      setItems((prev) =>
        prev.map((it) =>
          it.turn.id === turnId &&
          (it.audioPhase === 'pending' || it.audioPhase === 'pending_slow')
            ? { ...it, audioPhase: 'timeout' }
            : it
        )
      );
    }
  };

  // Fetch simulated local reply with explicit non-stale context & error visibility
  const requestSimulatedReply = async (params: {
    simId: string;
    userMessageEnglish: string;
    recentTurns: Array<{ speaker: string; text: string }>;
  }) => {
    if (!simulatedScenario) return;
    setItems((prev) => {
      const exists = prev.some((it) => it.turn.id === params.simId);
      if (exists) {
        return prev.map((it) =>
          it.turn.id === params.simId
            ? { ...it, phase: 'framing', errorText: undefined }
            : it
        );
      }
      return [
        ...prev,
        {
          turn: {
            id: params.simId,
            speaker: 'local',
            originalText: '',
            originalLanguage: diary.languageCode,
            translatedText: '',
            nativeScript: '',
            romanized: '',
            setuIntermediaryNote: '',
            timestamp: new Date().toISOString(),
          },
          phase: 'framing',
          audioPhase: 'idle',
        },
      ];
    });

    try {
      const simRes = await fetch('/api/sarvam/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city: diary.city,
          languageName: diary.languageName,
          languageCode: diary.languageCode,
          scenario: simulatedScenario.title,
          localRole: simulatedScenario.localRole,
          userMessageEnglish: params.userMessageEnglish,
          recentTurns: params.recentTurns,
          sessionId,
        }),
      });
      const simData = (await simRes.json()) as SimulateStrangerResponse & { error?: string };
      if (simData.guardrailStatus) {
        onGuardrailUpdate(simData.guardrailStatus, simRes.status === 429 ? 20 : undefined);
      }
      if (simData.requestId) {
        onApiTelemetry?.('sarvam_105b', simData, { operation: 'simulate.stranger' });
      }

      if (simRes.ok && simData.localNativeScript) {
        if (simData.extractedVocab?.length) {
          vocabCandidatesRef.current = [
            ...vocabCandidatesRef.current,
            ...simData.extractedVocab,
          ];
        }
        if (simData.extractedCityNotes?.length) {
          noteCandidatesRef.current = [
            ...noteCandidatesRef.current,
            ...simData.extractedCityNotes,
          ];
        }

        setItems((prev) =>
          prev.map((it) =>
            it.turn.id === params.simId
              ? {
                  ...it,
                  turn: {
                    id: params.simId,
                    speaker: 'local',
                    originalText: simData.localNativeScript,
                    originalLanguage: diary.languageCode,
                    translatedText: simData.englishMeaning,
                    englishMeaning: simData.englishMeaning,
                    nativeScript: simData.localNativeScript,
                    romanized: simData.localRomanized,
                    setuIntermediaryNote: simData.setuCulturalNote,
                    timestamp: new Date().toISOString(),
                    latencyMs: simData.latencyMs,
                    requestId: simData.requestId,
                  },
                  phase: 'ready',
                  audioPhase: 'pending',
                }
              : it
          )
        );
        if (
          Array.isArray(simData.suggestedUserReplies) &&
          simData.suggestedUserReplies.length > 0
        ) {
          setSuggestedReplies(simData.suggestedUserReplies);
        }
        void synthesizeAndPlay(params.simId, simData.localNativeScript, diary.languageCode, 1.0, false);
      } else {
        setItems((prev) =>
          prev.map((it) =>
            it.turn.id === params.simId
              ? {
                  ...it,
                  phase: 'error',
                  audioPhase: 'idle',
                  errorText:
                    simData.error ?? 'Simulated local reply unavailable right now. Tap Retry or keep chatting.',
                }
              : it
          )
        );
        onAnnounce('Simulated local reply failed. You can retry or send another message.');
      }
    } catch {
      setItems((prev) =>
        prev.map((it) =>
          it.turn.id === params.simId
            ? {
                ...it,
                phase: 'error',
                audioPhase: 'idle',
                errorText: 'Network interrupted before simulated local replied. Tap Retry or type again.',
              }
            : it
        )
      );
      onAnnounce('Simulated local reply failed due to network error.');
    }
  };

  // Run Sarvam 105B + Mayura translation + Bulbul playback
  const runBridgeTranslation = async (opts: {
    turnId: string;
    speaker: 'user' | 'local';
    text: string;
    detectedLangLabel?: string;
    hitAutoStopLocal?: boolean;
    simpler?: boolean;
    skipSimulate?: boolean;
  }) => {
    const codeMix = detectCodeMixInput(opts.text, diary.languageCode);
    abortTurnRequests(opts.turnId);
    const ctrl = new AbortController();
    abortControllersRef.current.set(opts.turnId, ctrl);
    setBusyCount((c) => c + 1);

    const requestText = opts.simpler
      ? `Say this in one short, simple, everyday street phrase: ${opts.text}`
      : opts.text;

    try {
      const res = await fetch('/api/sarvam/bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          diaryId: diary.id,
          city: diary.city,
          languageName: diary.languageName,
          languageCode: diary.languageCode,
          speaker: opts.speaker,
          text: requestText,
          scenario: simulatedScenario?.title ?? `${diary.city} live street exchange`,
          recentTurns: recentTurnsContext(),
          sessionId,
        }),
        signal: ctrl.signal,
      });

      abortControllersRef.current.delete(opts.turnId);
      const data = (await res.json()) as BridgeTurnResponse & { error?: string };
      if (data.guardrailStatus) {
        onGuardrailUpdate(data.guardrailStatus, res.status === 429 ? 20 : undefined);
      }
      if (data.requestId) {
        onApiTelemetry?.('sarvam_105b', data, { operation: 'bridge.turn' });
      }

      if (!res.ok) {
        setItems((prev) =>
          prev.map((it) =>
            it.turn.id === opts.turnId
              ? {
                  ...it,
                  phase: 'error',
                  audioPhase: 'idle',
                  errorText:
                    data.error ?? `Translation failed (HTTP ${res.status}). Retry or use a chip.`,
                }
              : it
          )
        );
        return;
      }

      if (data.extractedVocab?.length) {
        vocabCandidatesRef.current = [...vocabCandidatesRef.current, ...data.extractedVocab];
      }
      if (data.extractedCityNotes?.length) {
        noteCandidatesRef.current = [...noteCandidatesRef.current, ...data.extractedCityNotes];
      }

      const completedTurn = buildBridgeTurnFromResponse({
        id: opts.turnId,
        speaker: opts.speaker,
        originalText: opts.text,
        languageCode: diary.languageCode,
        response: data,
        codeMixDetected: codeMix,
      });

      setItems((prev) =>
        prev.map((it) =>
          it.turn.id === opts.turnId
            ? {
                ...it,
                turn: completedTurn,
                phase: 'ready',
                audioPhase: 'pending',
                detectedLangLabel: opts.detectedLangLabel ?? it.detectedLangLabel,
                hitAutoStopLocal: opts.hitAutoStopLocal,
              }
            : it
        )
      );
      setIntroCollapsed(true);
      onRecordFunnel('bridge_turn_completed');

      const speakText =
        opts.speaker === 'local'
          ? completedTurn.englishMeaning || data.translatedText
          : data.nativeScript;
      const speakLang = opts.speaker === 'local' ? 'en-IN' : diary.languageCode;
      void synthesizeAndPlay(opts.turnId, speakText, speakLang, 1.0, true);

      // If Simulated Local Stranger is active and user just spoke, pass non-stale recentTurns incl. this turn
      if (isSimulated && simulatedScenario && opts.speaker === 'user' && !opts.skipSimulate) {
        const simId = `sim-reply-${Date.now().toString(36)}`;
        const userMessageEnglish =
          completedTurn.englishMeaning || data.englishMeaning || opts.text;
        const updatedRecentTurns = [
          ...recentTurnsContext(),
          { speaker: opts.speaker, text: userMessageEnglish },
        ].slice(-6);
        await requestSimulatedReply({
          simId,
          userMessageEnglish,
          recentTurns: updatedRecentTurns,
        });
      }
    } catch (err) {
      abortControllersRef.current.delete(opts.turnId);
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Request timed out or cancelled.'
          : 'Network interrupted while translating.';
      setItems((prev) =>
        prev.map((it) =>
          it.turn.id === opts.turnId
            ? { ...it, phase: 'error', audioPhase: 'idle', errorText: msg }
            : it
        )
      );
    } finally {
      setBusyCount((c) => Math.max(0, c - 1));
    }
  };

  // Process a recorded 16kHz mono WAV blob via /api/sarvam/stt
  const processWavUtterance = async (
    blob: Blob,
    durationMs: number,
    explicitSpeaker: 'auto' | 'user' | 'local',
    hitAutoStop: boolean
  ) => {
    if (durationMs < MIN_RECORDING_MS || blob.size < 1000) {
      if (explicitSpeaker !== 'auto') {
        setItems((prev) => [
          ...prev,
          {
            turn: {
              id: `err-short-${Date.now().toString(36)}`,
              speaker: explicitSpeaker,
              originalText: '',
              originalLanguage: explicitSpeaker === 'local' ? diary.languageCode : 'en-IN',
              translatedText: '',
              nativeScript: '',
              romanized: '',
              setuIntermediaryNote: '',
              timestamp: new Date().toISOString(),
            },
            phase: 'error',
            audioPhase: 'idle',
            errorText: `Clip too short (${Math.round(durationMs)}ms). Speak for at least half a second.`,
          },
        ]);
      }
      return;
    }

    const turnId = `turn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const initialSpeaker: 'user' | 'local' = explicitSpeaker === 'local' ? 'local' : 'user';

    setItems((prev) => [
      ...prev,
      {
        turn: {
          id: turnId,
          speaker: initialSpeaker,
          originalText: '',
          originalLanguage: explicitSpeaker === 'local' ? diary.languageCode : 'unknown',
          translatedText: '',
          nativeScript: '',
          romanized: '',
          setuIntermediaryNote: '',
          timestamp: new Date().toISOString(),
        },
        phase: 'transcribing',
        audioPhase: 'idle',
        hitAutoStopLocal: hitAutoStop && explicitSpeaker === 'local',
      },
    ]);
    setBusyCount((c) => c + 1);
    onAnnounce('Transcribing speech.');

    const ctrl = new AbortController();
    abortControllersRef.current.set(`stt-${turnId}`, ctrl);
    const sttTimer = window.setTimeout(() => ctrl.abort(), STT_TIMEOUT_MS);

    try {
      const formData = new FormData();
      formData.append('audio', blob, 'utterance.wav');
      // Auto mode passes 'unknown' so STT detects English/Hindi vs Local language
      formData.append(
        'languageCode',
        explicitSpeaker === 'local' ? diary.languageCode : 'unknown'
      );
      formData.append('sessionId', sessionId);

      const res = await fetch('/api/sarvam/stt', {
        method: 'POST',
        body: formData,
        signal: ctrl.signal,
      });
      window.clearTimeout(sttTimer);
      abortControllersRef.current.delete(`stt-${turnId}`);

      const data = (await res.json()) as SttResponse & { error?: string };
      if (data.guardrailStatus) {
        onGuardrailUpdate(data.guardrailStatus, res.status === 429 ? 20 : undefined);
      }
      if (data.requestId) {
        onApiTelemetry?.('saaras_v4', data, { operation: 'stt.live' });
      }

      if (!res.ok) {
        const kb = Math.round(blob.size / 1024);
        setItems((prev) =>
          prev.map((it) =>
            it.turn.id === turnId
              ? {
                  ...it,
                  phase: 'error',
                  errorText: `${data.error ?? `STT error (HTTP ${res.status})`} · sent ${kb} KB WAV`,
                }
              : it
          )
        );
        return;
      }

      const transcript = data.transcript?.trim() ?? '';
      if (!transcript) {
        // In hands-free mode, silently drop faint background noise clips so chat stays clean!
        if (explicitSpeaker === 'auto') {
          setItems((prev) => prev.filter((it) => it.turn.id !== turnId));
        } else {
          setItems((prev) =>
            prev.map((it) =>
              it.turn.id === turnId
                ? {
                    ...it,
                    phase: 'error',
                    errorText: `No speech detected in ${(durationMs / 1000).toFixed(1)}s clip — try speaking closer to the mic or type.`,
                  }
                : it
            )
          );
        }
        return;
      }

      const resolvedSpeaker: 'user' | 'local' =
        explicitSpeaker === 'auto'
          ? resolveSpeakerFromDetectedLanguage(data.languageCode, diary.languageCode)
          : explicitSpeaker;

      const detectedLabel =
        explicitSpeaker === 'auto' && data.languageCode && data.languageCode !== 'unknown'
          ? `Auto: ${data.languageCode}`
          : undefined;

      setItems((prev) =>
        prev.map((it) =>
          it.turn.id === turnId
            ? {
                ...it,
                phase: 'framing',
                detectedLangLabel: detectedLabel,
                hitAutoStopLocal: hitAutoStop && resolvedSpeaker === 'local',
                turn: {
                  ...it.turn,
                  speaker: resolvedSpeaker,
                  originalText: transcript,
                  originalLanguage: data.languageCode || it.turn.originalLanguage,
                  codeMixDetected: detectCodeMixInput(transcript, diary.languageCode),
                },
              }
            : it
        )
      );
      onAnnounce(`Heard ${transcript.slice(0, 40)}. Translating.`);

      await runBridgeTranslation({
        turnId,
        speaker: resolvedSpeaker,
        text: transcript,
        detectedLangLabel: detectedLabel,
        hitAutoStopLocal: hitAutoStop && resolvedSpeaker === 'local',
      });
    } catch (err) {
      window.clearTimeout(sttTimer);
      abortControllersRef.current.delete(`stt-${turnId}`);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setItems((prev) =>
        prev.map((it) =>
          it.turn.id === turnId
            ? {
                ...it,
                phase: 'error',
                errorText: isTimeout
                  ? `Speech recognition timed out after ${STT_TIMEOUT_MS / 1000}s. Check signal or retry.`
                  : 'Network error uploading audio. Retry or type instead.',
              }
            : it
        )
      );
    } finally {
      setBusyCount((c) => Math.max(0, c - 1));
    }
  };

  // Start Hands-Free Continuous Simultaneous Conversation
  const startHandsFree = async () => {
    await unlockAudioContext();
    stopActiveAudio();
    setPlayingTurnId(null);
    setMicErrorMessage(null);
    onMarkMicPrivacySeen();

    if (!isWebAudioCaptureSupported()) {
      setMicErrorMessage('Live mic capture is not supported in this browser — use keyboard input below.');
      setTextComposerOpen(true);
      return;
    }

    teardownMicImmediate();

    try {
      const session = await createLiveMicSession({
        mode: 'hands_free',
        maxUtteranceSec: DEFAULT_MAX_UTTERANCE_SEC,
        onLevel: (snap) => {
          setMicBars(snap.bars);
          setIsHearingSpeech(snap.isSpeaking);
          setElapsedSec(snap.elapsedSpeechSec);
        },
        onSpeechStart: () => {
          // Barge-in if audio was playing
          stopActiveAudio();
          setPlayingTurnId(null);
        },
        onUtterance: (blob, durationMs, hitMax) => {
          void processWavUtterance(blob, durationMs, 'auto', hitMax);
        },
      });

      micSessionRef.current = session;
      handsFreeActiveRef.current = true;
      setHandsFreeActive(true);
      setTextComposerOpen(false);
      onAnnounce(`Live conversation started. Listening for English and ${diary.languageName}.`);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied — allow mic in browser settings or type below.'
          : err instanceof Error
            ? `Could not open microphone: ${err.message}`
            : 'Could not open microphone — use keyboard input below.';
      setMicErrorMessage(msg);
      setTextComposerOpen(true);
    }
  };

  // Start Manual Single-Speaker Recording (for noisy street override)
  const startManualRecording = async (speaker: 'user' | 'local') => {
    await unlockAudioContext();
    stopActiveAudio();
    setPlayingTurnId(null);
    setMicErrorMessage(null);
    onMarkMicPrivacySeen();

    if (!isWebAudioCaptureSupported()) {
      setMicErrorMessage('Live mic capture is not supported in this browser — use keyboard input below.');
      setTextSpeaker(speaker);
      setTextComposerOpen(true);
      return;
    }

    teardownMicImmediate();

    try {
      const session = await createLiveMicSession({
        mode: 'manual',
        maxUtteranceSec: MAX_RECORDING_SECONDS,
        onLevel: (snap) => {
          setMicBars(snap.bars);
          setIsHearingSpeech(snap.isSpeaking);
          setElapsedSec(snap.elapsedSpeechSec);
        },
        onUtterance: (blob, durationMs, hitMax) => {
          // Triggered when hitting 20s max
          teardownMicImmediate();
          void processWavUtterance(blob, durationMs, speaker, hitMax);
        },
      });

      micSessionRef.current = session;
      setManualSpeaker(speaker);
      setTextComposerOpen(false);
      onAnnounce(
        speaker === 'user'
          ? `Listening for your turn. Tap Stop when done.`
          : `Listening for local speaker. Tap Stop when done.`
      );
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied — allow mic in browser settings or type below.'
          : err instanceof Error
            ? `Could not open microphone: ${err.message}`
            : 'Could not open microphone — use keyboard input below.';
      setMicErrorMessage(msg);
      setTextSpeaker(speaker);
      setTextComposerOpen(true);
    }
  };

  const stopManualAndSend = () => {
    const sp = manualSpeaker ?? 'user';
    const encoded = micSessionRef.current?.stopAndEncode() ?? null;
    teardownMicImmediate();
    if (encoded) {
      void processWavUtterance(encoded.blob, encoded.durationMs, sp, false);
    }
  };

  const handleInterruptAndListen = () => {
    stopActiveAudio();
    setPlayingTurnId(null);
    if (handsFreeActive && micSessionRef.current) {
      micSessionRef.current.setPaused(false);
    }
  };

  const submitTextTurn = (text: string, speaker: 'user' | 'local') => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const turnId = `turn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    setItems((prev) => [
      ...prev,
      {
        turn: {
          id: turnId,
          speaker,
          originalText: trimmed,
          originalLanguage: speaker === 'local' ? diary.languageCode : 'en-IN',
          translatedText: '',
          nativeScript: '',
          romanized: '',
          setuIntermediaryNote: '',
          timestamp: new Date().toISOString(),
          codeMixDetected: detectCodeMixInput(trimmed, diary.languageCode),
        },
        phase: 'framing',
        audioPhase: 'idle',
      },
    ]);
    void runBridgeTranslation({ turnId, speaker, text: trimmed });
  };

  const handlePinnedChipTap = async (chip: {
    nativeScript: string;
    romanized: string;
    english: string;
    culturalTip: string;
  }) => {
    await unlockAudioContext();
    const turnId = `chip-${Date.now().toString(36)}`;
    const turn: BridgeTurn = {
      id: turnId,
      speaker: 'user',
      originalText: chip.english,
      originalLanguage: 'en-IN',
      translatedText: chip.english,
      englishMeaning: chip.english,
      nativeScript: chip.nativeScript,
      romanized: chip.romanized,
      setuIntermediaryNote: chip.culturalTip,
      timestamp: new Date().toISOString(),
      isCachedChip: true,
    };
    setItems((prev) => [...prev, { turn, phase: 'ready', audioPhase: 'pending' }]);
    setIntroCollapsed(true);
    setRescuesOpen(false);
    void synthesizeAndPlay(turnId, chip.nativeScript, diary.languageCode, 1.0, true);
  };

  const handleHelperIntro = async () => {
    await unlockAudioContext();
    const intro = getHelperIntroPhrase(diary.languageCode);
    await handlePinnedChipTap({
      nativeScript: intro.nativeScript,
      romanized: intro.romanized,
      english: intro.english,
      culturalTip: 'Visible 3rd-person introduction — cached after first play.',
    });
  };

  const handleStartEdit = (turn: BridgeTurn) => {
    abortTurnRequests(turn.id);
    setEditingTurnId(turn.id);
    setEditDraft(turn.originalText);
  };

  const handleResendEdit = (originalTurn: BridgeTurn) => {
    const edited = editDraft.trim();
    if (!edited) return;
    setEditingTurnId(null);
    const nextSpeaker = originalTurn.speaker === 'local' ? 'local' : 'user';
    const nextId = `turn-${Date.now().toString(36)}-ed`;

    setItems((prev) => [
      ...prev.map((it) =>
        it.turn.id === originalTurn.id
          ? { ...it, turn: { ...it.turn, superseded: true } }
          : it
      ),
      {
        turn: {
          id: nextId,
          speaker: nextSpeaker,
          originalText: edited,
          originalLanguage: nextSpeaker === 'local' ? diary.languageCode : 'en-IN',
          translatedText: '',
          nativeScript: '',
          romanized: '',
          setuIntermediaryNote: '',
          timestamp: new Date().toISOString(),
          codeMixDetected: detectCodeMixInput(edited, diary.languageCode),
        },
        phase: 'framing',
        audioPhase: 'idle',
      },
    ]);

    void runBridgeTranslation({ turnId: nextId, speaker: nextSpeaker, text: edited });
  };

  const handleSwapSpeaker = (originalTurn: BridgeTurn) => {
    const nextSpeaker: 'user' | 'local' = originalTurn.speaker === 'local' ? 'user' : 'local';
    const nextId = `turn-${Date.now().toString(36)}-sw`;

    setItems((prev) => [
      ...prev.map((it) =>
        it.turn.id === originalTurn.id
          ? { ...it, turn: { ...it.turn, superseded: true } }
          : it
      ),
      {
        turn: {
          id: nextId,
          speaker: nextSpeaker,
          originalText: originalTurn.originalText,
          originalLanguage: nextSpeaker === 'local' ? diary.languageCode : 'en-IN',
          translatedText: '',
          nativeScript: '',
          romanized: '',
          setuIntermediaryNote: '',
          timestamp: new Date().toISOString(),
        },
        phase: 'framing',
        audioPhase: 'idle',
      },
    ]);

    void runBridgeTranslation({
      turnId: nextId,
      speaker: nextSpeaker,
      text: originalTurn.originalText,
    });
  };

  const handleSimpler = (originalTurn: BridgeTurn) => {
    const speaker = originalTurn.speaker === 'local' ? 'local' : 'user';
    const nextId = `turn-${Date.now().toString(36)}-sp`;
    setItems((prev) => [
      ...prev,
      {
        turn: {
          id: nextId,
          speaker,
          originalText: originalTurn.originalText,
          originalLanguage: originalTurn.originalLanguage,
          translatedText: '',
          nativeScript: '',
          romanized: '',
          setuIntermediaryNote: '',
          timestamp: new Date().toISOString(),
        },
        phase: 'framing',
        audioPhase: 'idle',
      },
    ]);
    void runBridgeTranslation({
      turnId: nextId,
      speaker,
      text: originalTurn.originalText,
      simpler: true,
      skipSimulate: true,
    });
  };

  const handlePocketClick = () => {
    teardownAll();
    onPocketCancel();
  };

  const handleEndClick = () => {
    teardownAll();
    const validTurns = items
      .filter((it) => it.phase === 'ready' && !it.turn.superseded)
      .map((it) => it.turn);

    if (validTurns.length === 0) {
      onPocketCancel();
      return;
    }

    onEndAndPocket({
      encounterId: encounterIdRef.current,
      title: simulatedScenario?.title ?? `${diary.city} Live Exchange`,
      locationLabel: simulatedScenario?.locationLabel ?? diary.city,
      scenario: simulatedScenario?.title ?? `${diary.city} street conversation`,
      isSimulated,
      turns: validTurns,
      capturedVocabCandidates: vocabCandidatesRef.current,
      capturedNoteCandidates: noteCandidatesRef.current,
    });
  };

  // Compute unmistakable LiveMicMeter visual state
  const meterState: LiveMicVisualState = useMemo(() => {
    if (playingTurnId) return 'speaking_ai';
    if (busyCount > 0) return 'processing';
    if (handsFreeActive || manualSpeaker) {
      return isHearingSpeech ? 'hearing_speech' : 'listening_quiet';
    }
    return 'off';
  }, [playingTurnId, busyCount, handsFreeActive, manualSpeaker, isHearingSpeech]);

  const meterLabel = useMemo(() => {
    if (meterState === 'speaking_ai') return `Speaking ${diary.languageName} aloud…`;
    if (meterState === 'processing') return 'Transcribing & translating…';
    if (meterState === 'hearing_speech') {
      return manualSpeaker
        ? manualSpeaker === 'local'
          ? 'Hearing Local speaker…'
          : 'Hearing your voice…'
        : 'Hearing speech — keep talking…';
    }
    if (meterState === 'listening_quiet') {
      return handsFreeActive
        ? `LIVE · Listening (English ↔ ${diary.languageName})`
        : manualSpeaker === 'local'
          ? `Mic LIVE · Waiting for ${diary.languageName}…`
          : 'Mic LIVE · Waiting for your voice…';
    }
    return 'Mic OFF';
  }, [meterState, diary.languageName, handsFreeActive, manualSpeaker]);

  const meterSubLabel = useMemo(() => {
    if (meterState === 'speaking_ai') return 'Mic paused to prevent echo · tap Interrupt to talk';
    if (meterState === 'processing') return 'Auto-detecting speech & framing politely';
    if (meterState === 'hearing_speech') {
      return handsFreeActive
        ? 'Pause ~1.1s to auto-send, or tap Send Now'
        : 'Tap Stop & Send when finished';
    }
    if (meterState === 'listening_quiet') {
      return handsFreeActive
        ? 'Speak in English, Hindi, or local language — auto-routes'
        : 'Speak clearly toward phone mic';
    }
    return captureMode === 'manual'
      ? "Tap My Turn or Local's Turn below"
      : 'Tap Start Listening (Mic) below';
  }, [meterState, handsFreeActive, captureMode]);

  const isWarning = elapsedSec >= WARNING_RECORDING_SECONDS;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#f5f5f4]">
      {/* Minimal Street Header (3-tab bottom nav HIDDEN) */}
      <header className="safe-top flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#d4d4d4] bg-white px-3">
        <button
          type="button"
          onClick={handlePocketClick}
          aria-label="Back to diary"
          className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-[13px] font-bold text-[#111111]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>

        <div className="flex min-w-0 flex-col items-center">
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#111111]">
            <span className="truncate">{diary.city}</span>
            <span aria-hidden="true" className="text-[#737373]">
              ·
            </span>
            <span
              lang={getBcp47Lang(diary.languageCode)}
              className={getIndicClass(diary.languageCode)}
            >
              {badge}
            </span>
          </div>
          {isSimulated && (
            <span className="mt-0.5 rounded-full border border-dashed border-[#111111] bg-[#ebebea] px-2 py-0 text-[10px] font-bold uppercase tracking-wider text-[#111111]">
              Simulated
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleEndClick}
          className="inline-flex min-h-12 shrink-0 items-center rounded-xl border-2 border-[#111111] bg-[#111111] px-2.5 text-[13px] font-bold text-white"
        >
          End &amp; Pocket
        </button>
      </header>

      {/* Optional Guardrail / Offline / Sample Banner */}
      <GuardrailBanner
        isOffline={isOffline}
        guardrails={guardrails}
        rateLimitSecondsLeft={rateLimitSecondsLeft}
        compact
      />

      {/* Live Mic Error Banner (Shows real diagnostic error if permission/browser failed) */}
      {micErrorMessage && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-2 border-b border-red-300 bg-red-50 pl-3.5 pr-1.5 py-1 text-xs font-semibold text-red-900"
        >
          <span className="flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{micErrorMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setMicErrorMessage(null)}
            aria-label="Dismiss microphone error"
            className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-lg text-red-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Scrollable Conversation Thread */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
        {!introCollapsed && (
          <button
            type="button"
            onClick={() => void handleHelperIntro()}
            className="flex min-h-12 w-full shrink-0 items-center justify-between rounded-xl border border-dashed border-[#737373] bg-[#ebebea] px-3.5 text-left text-[13px] font-semibold text-[#111111]"
          >
            <span className="inline-flex items-center gap-2">
              <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Introduce helper (3s polite opener)</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </button>
        )}

        {items.length === 0 && (
          <div className="shrink-0 rounded-xl border border-dashed border-[#737373] bg-white p-5 text-center">
            <p className="text-[15px] font-bold text-[#111111]">
              {handsFreeActive
                ? `Listening live for English or ${diary.languageName}`
                : manualSpeaker
                  ? manualSpeaker === 'local'
                    ? `Listening for ${diary.languageName} speaker`
                    : 'Listening for your voice'
                  : captureMode === 'manual'
                    ? "Tap My Turn or Local's Turn below"
                    : 'Tap Start Listening (Mic) below'}
            </p>
            <p className="mt-1 text-[13px] text-[#525252]">
              {handsFreeActive
                ? 'Just speak naturally — the meter below moves with your voice and auto-sends when you pause.'
                : captureMode === 'manual'
                  ? `Manual mode lets you tap separately for English or ${diary.languageName} in noisy streets.`
                  : `Hands-free mode listens to both speakers simultaneously and auto-routes English ↔ ${diary.languageName}.`}
            </p>
          </div>
        )}

        {items.map((item, itemIdx) => {
          const { turn } = item;
          const isLocal = turn.speaker === 'local';
          const isEditingThis = editingTurnId === turn.id;

          if (turn.superseded) {
            return (
              <div
                key={turn.id}
                className="shrink-0 rounded-xl border border-dashed border-[#d4d4d4] bg-[#ebebea] px-3 py-2 text-xs font-medium text-[#525252] line-through"
              >
                Superseded: {turn.originalText || 'previous turn'}
              </div>
            );
          }

          if (item.phase === 'error') {
            const isSimError = turn.id.startsWith('sim-reply-');
            return (
              <article
                key={turn.id}
                role="alert"
                className="flex shrink-0 flex-col gap-2.5 rounded-xl border-2 border-dashed border-amber-700 bg-amber-50 p-4 text-amber-950"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p className="text-[13px] font-semibold leading-snug">
                    {item.errorText ?? 'Could not process audio.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {isSimError ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const priorReady = items
                            .slice(0, itemIdx)
                            .filter((it) => it.phase === 'ready' && !it.turn.superseded);
                          const lastUser = [...priorReady]
                            .reverse()
                            .find((it) => it.turn.speaker === 'user');
                          const userMsg =
                            (lastUser && getTurnEnglishMeaning(lastUser.turn)) ||
                            lastUser?.turn.originalText ||
                            'Hello';
                          const ctx = priorReady.slice(-6).map((it) => ({
                            speaker: it.turn.speaker,
                            text: getTurnEnglishMeaning(it.turn) || it.turn.originalText || it.turn.translatedText,
                          }));
                          void requestSimulatedReply({
                            simId: turn.id,
                            userMessageEnglish: userMsg,
                            recentTurns: ctx,
                          });
                        }}
                        className="min-h-12 rounded-xl border border-[#111111] bg-white px-3.5 text-xs font-bold text-[#111111]"
                      >
                        Retry reply
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) => prev.filter((it) => it.turn.id !== turn.id))
                        }
                        className="min-h-12 rounded-xl border border-[#d4d4d4] bg-white px-3.5 text-xs font-semibold text-[#525252]"
                      >
                        Dismiss
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          captureMode === 'hands_free'
                            ? void startHandsFree()
                            : void startManualRecording(isLocal ? 'local' : 'user')
                        }
                        className="min-h-12 rounded-xl border border-[#111111] bg-white px-3.5 text-xs font-bold text-[#111111]"
                      >
                        Retry mic
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTextSpeaker(isLocal ? 'local' : 'user');
                          setTextComposerOpen(true);
                        }}
                        className="min-h-12 rounded-xl border border-[#111111] bg-white px-3.5 text-xs font-bold text-[#111111]"
                      >
                        Type instead
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          }

          const englishMeaning = getTurnEnglishMeaning(turn);
          const showRomanized =
            Boolean(turn.romanized?.trim()) &&
            turn.romanized.trim().toLowerCase() !== turn.nativeScript.trim().toLowerCase();

          return (
            <article
              key={turn.id}
              className={`flex min-h-[248px] shrink-0 flex-col justify-between gap-2.5 rounded-xl border border-[#d4d4d4] bg-white p-3.5 ${
                isLocal ? 'border-l-4 border-l-[#111111]' : ''
              }`}
            >
              {/* Speaker Header */}
              <div className="flex min-h-12 items-center justify-between gap-1.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#111111] bg-[#f5f5f4] px-2.5 py-0.5 text-[11px] font-bold text-[#111111]">
                    {isLocal ? (
                      <>
                        <ArrowDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Local → English</span>
                      </>
                    ) : (
                      <>
                        <ArrowUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>You → {diary.languageName}</span>
                      </>
                    )}
                  </span>
                  {item.detectedLangLabel && (
                    <span className="rounded-full border border-emerald-700/40 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                      {item.detectedLangLabel}
                    </span>
                  )}
                  {turn.codeMixDetected && (
                    <span className="rounded-full border border-dashed border-[#737373] px-2 py-0.5 text-[10px] font-semibold text-[#525252]">
                      Mix ok
                    </span>
                  )}
                  {turn.isCachedChip && (
                    <span className="rounded-full border border-[#d4d4d4] px-2 py-0.5 text-[10px] font-semibold text-[#525252]">
                      cached · 0 cr
                    </span>
                  )}
                </div>

                {item.phase === 'ready' && !turn.isCachedChip && (
                  <button
                    type="button"
                    onClick={() => handleSwapSpeaker(turn)}
                    aria-label="Swap speaker direction"
                    className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-lg border border-[#d4d4d4] bg-white px-2.5 text-[11px] font-semibold text-[#111111]"
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Swap</span>
                  </button>
                )}
              </div>

              {/* Editable Heard Pill */}
              <div className="min-h-12 rounded-lg border border-[#d4d4d4] bg-[#ebebea] px-2.5 py-1.5">
                {isEditingThis ? (
                  <div className="flex flex-col gap-2">
                    <input
                      type="text"
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      className="min-h-12 w-full rounded-lg border border-[#111111] bg-white px-2.5 text-[16px] text-[#111111]"
                      aria-label="Edit heard transcript"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleResendEdit(turn)}
                        className="min-h-12 flex-1 rounded-lg bg-[#111111] text-xs font-bold text-white"
                      >
                        Resend
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTurnId(null)}
                        className="min-h-12 flex-1 rounded-lg border border-[#d4d4d4] bg-white text-xs font-semibold text-[#111111]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="min-w-0 truncate font-medium text-[#111111]">
                      {item.phase === 'transcribing' ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          <span>Transcribing speech…</span>
                        </span>
                      ) : (
                        <>
                          <strong className="text-[#525252]">Heard: </strong>
                          &ldquo;{turn.originalText || '…'}&rdquo;
                        </>
                      )}
                    </span>
                    {turn.originalText && !turn.isCachedChip && (
                      <button
                        type="button"
                        onClick={() => handleStartEdit(turn)}
                        className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-md border border-[#111111] bg-white px-2.5 text-[11px] font-bold text-[#111111]"
                      >
                        <Edit3 className="h-3 w-3" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 3-Line Display: Native Indic Script + Romanized + English Meaning */}
              {item.phase === 'ready' ? (
                <div className="flex flex-col gap-1.5">
                  <div className="text-[24px] font-semibold text-[#111111]">
                    <IndicText
                      text={turn.nativeScript}
                      languageCode={diary.languageCode}
                      highlightKeyTokens
                    />
                  </div>
                  {showRomanized && (
                    <p className="text-[15px] font-medium text-[#525252]">{turn.romanized}</p>
                  )}
                  {englishMeaning && (
                    <p className="text-[15px] font-medium text-[#111111]">
                      &ldquo;{englishMeaning}&rdquo;
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex min-h-[104px] flex-col justify-center gap-2 rounded-lg bg-[#f5f5f4] p-3">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-[#525252]">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>
                      {item.phase === 'transcribing'
                        ? 'Auto-detecting speech & framing politely…'
                        : `Framing polite ${diary.languageName}…`}
                    </span>
                  </div>
                </div>
              )}

              {/* Cultural Tip */}
              <div className="min-h-6 text-[12px] text-[#525252]">
                {item.phase === 'ready' && turn.setuIntermediaryNote && (
                  <p className="leading-snug">
                    <strong className="text-[#111111]">Tip: </strong>
                    {turn.setuIntermediaryNote}
                  </p>
                )}
              </div>

              {/* Reserved Audio & Action Bar */}
              <div className="flex min-h-12 flex-wrap items-center justify-between gap-1.5 border-t border-[#d4d4d4] pt-2">
                {item.phase === 'ready' ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.audioPhase === 'timeout' ? (
                        <button
                          type="button"
                          onClick={() =>
                            void synthesizeAndPlay(
                              turn.id,
                              isLocal ? englishMeaning || turn.translatedText : turn.nativeScript,
                              isLocal ? 'en-IN' : diary.languageCode,
                              1.0,
                              true
                            )
                          }
                          className="inline-flex min-h-12 items-center gap-1 rounded-xl border-2 border-dashed border-[#111111] bg-white px-3 text-xs font-bold text-[#111111]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Retry audio</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (playingTurnId === turn.id) {
                              stopActiveAudio();
                              setPlayingTurnId(null);
                            } else {
                              void synthesizeAndPlay(
                                turn.id,
                                isLocal ? englishMeaning || turn.translatedText : turn.nativeScript,
                                isLocal ? 'en-IN' : diary.languageCode,
                                1.0,
                                true
                              );
                            }
                          }}
                          className={`inline-flex min-h-12 items-center gap-1 rounded-xl border px-3 text-xs font-bold ${
                            playingTurnId === turn.id
                              ? 'border-[#111111] bg-[#111111] text-white'
                              : 'border-[#111111] bg-white text-[#111111]'
                          }`}
                        >
                          {item.audioPhase === 'pending' || item.audioPhase === 'pending_slow' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : playingTurnId === turn.id ? (
                            <Square className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {item.audioPhase === 'pending_slow'
                              ? 'Text ready…'
                              : playingTurnId === turn.id
                                ? 'Stop'
                                : '1.0×'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          void synthesizeAndPlay(
                            turn.id,
                            turn.nativeScript,
                            diary.languageCode,
                            0.75,
                            true
                          )
                        }
                        className="inline-flex min-h-12 items-center rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-xs font-semibold text-[#111111]"
                      >
                        0.75×
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenFlip(turn)}
                        className="inline-flex min-h-12 items-center gap-1 rounded-xl border-2 border-[#111111] bg-[#111111] px-3 text-xs font-bold text-white"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Flip</span>
                      </button>

                      {!turn.isCachedChip && (
                        <button
                          type="button"
                          onClick={() => handleSimpler(turn)}
                          className="inline-flex min-h-12 items-center gap-1 rounded-xl border border-[#d4d4d4] bg-white px-2.5 text-xs font-semibold text-[#525252]"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>Simpler</span>
                        </button>
                      )}
                    </div>

                    <FeedbackRow
                      targetType="bridge_turn"
                      targetId={turn.id}
                      requestId={turn.requestId}
                      initialRating={turn.feedback}
                      onSubmit={onFeedback}
                    />
                  </>
                ) : (
                  <span className="text-xs font-medium text-[#525252]">Preparing card…</span>
                )}
              </div>
            </article>
          );
        })}
        <div ref={threadEndRef} />
      </div>

      {/* Simulated Quick Replies Rail */}
      {isSimulated && suggestedReplies.length > 0 && !textComposerOpen && (
        <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto border-t border-dashed border-[#737373] bg-[#ebebea] px-4 py-2">
          {suggestedReplies.map((reply) => (
            <button
              key={reply}
              type="button"
              onClick={() => submitTextTurn(reply, 'user')}
              className="min-h-12 shrink-0 rounded-lg border border-[#111111] bg-white px-3 text-xs font-semibold text-[#111111]"
            >
              {reply}
            </button>
          ))}
        </div>
      )}

      {/* Inline Text Composer Fallback (≥16px avoids iOS auto-zoom) */}
      {textComposerOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!textDraft.trim()) return;
            submitTextTurn(textDraft, textSpeaker);
            setTextDraft('');
          }}
          className="flex shrink-0 flex-col gap-2 border-t border-[#d4d4d4] bg-white px-4 py-2.5"
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={textSpeaker === 'user'}
                onClick={() => setTextSpeaker('user')}
                className={`min-h-12 rounded-lg border px-3 font-semibold ${
                  textSpeaker === 'user'
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#d4d4d4] bg-[#f5f5f4] text-[#111111]'
                }`}
              >
                You → {diary.languageName}
              </button>
              <button
                type="button"
                aria-pressed={textSpeaker === 'local'}
                onClick={() => setTextSpeaker('local')}
                className={`min-h-12 rounded-lg border px-3 font-semibold ${
                  textSpeaker === 'local'
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#d4d4d4] bg-[#f5f5f4] text-[#111111]'
                }`}
              >
                Local → English
              </button>
            </div>
            <button
              type="button"
              onClick={() => setTextComposerOpen(false)}
              className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#525252]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hide</span>
            </button>
          </div>
          <div className="flex gap-2">
            <input
              ref={composerInputRef}
              type="text"
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
              placeholder={
                textSpeaker === 'user'
                  ? `Type to speak polite ${diary.languageName}…`
                  : 'Type what the local speaker said…'
              }
              className="min-h-12 min-w-0 flex-1 rounded-xl border border-[#111111] bg-white px-3 text-[16px] text-[#111111]"
            />
            <button
              type="submit"
              disabled={!textDraft.trim()}
              aria-label="Send message"
              className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#111111] text-white disabled:opacity-40"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      )}

      {/* Expandable +3 Universal Rescues Sheet */}
      {rescuesOpen && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Universal street rescue phrases"
          className="shrink-0 border-t-2 border-[#111111] bg-white px-4 py-3"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#525252]">
              Universal Street Rescues (0 credits)
            </span>
            <button
              type="button"
              onClick={() => setRescuesOpen(false)}
              aria-label="Close rescues"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-lg border border-[#d4d4d4]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2">
            {universalRescues.map((rescue) => (
              <button
                key={rescue.id}
                type="button"
                onClick={() => void handlePinnedChipTap(rescue)}
                className="flex min-h-12 items-center justify-between rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-left"
              >
                <span className="text-[14px] font-bold text-[#111111]">{rescue.label}</span>
                <span
                  lang={getBcp47Lang(diary.languageCode)}
                  className={`${getIndicClass(diary.languageCode)} text-[14px] font-medium text-[#525252]`}
                >
                  {rescue.nativeScript}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Street Thumb Controls */}
      <footer className="safe-bottom shrink-0 space-y-2 border-t border-[#d4d4d4] bg-white px-4 pt-2.5">
        {/* Pinned Quick-Chips Rail + Fixed +3 rescues + Fixed Keyboard Icon (0 px² overlap) */}
        <div className="flex min-h-12 items-center gap-2">
          <div className="no-scrollbar chip-scroll-mask flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-3">
            {pinnedPhrases.map((phrase) => (
              <button
                key={phrase.id}
                type="button"
                onClick={() => void handlePinnedChipTap(phrase)}
                className="min-h-12 shrink-0 rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] px-3 text-[12px] font-semibold text-[#111111] hover:border-[#111111]"
              >
                {phrase.english.length > 18 ? `${phrase.english.slice(0, 17)}…` : phrase.english}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-expanded={rescuesOpen}
            onClick={() => setRescuesOpen((prev) => !prev)}
            className="min-h-12 shrink-0 whitespace-nowrap rounded-xl border border-dashed border-[#737373] bg-white px-2.5 text-xs font-bold text-[#111111]"
          >
            +3 rescues
          </button>
          <button
            type="button"
            onClick={() => setTextComposerOpen((prev) => !prev)}
            aria-label="Toggle keyboard text input"
            aria-pressed={textComposerOpen}
            className={`inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border transition ${
              textComposerOpen
                ? 'border-[#111111] bg-[#111111] text-white'
                : 'border-[#d4d4d4] bg-[#f5f5f4] text-[#111111]'
            }`}
          >
            <Keyboard className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Unmistakable Live Mic Status + 12-Bar Real-Time RMS Waveform */}
        <LiveMicMeter
          state={meterState}
          bars={micBars}
          statusLabel={meterLabel}
          subLabel={meterSubLabel}
          elapsedText={
            (handsFreeActive && isHearingSpeech) || manualSpeaker
              ? `${formatElapsed(elapsedSec)}${isWarning ? ' · almost max' : ''}`
              : undefined
          }
          compact
        />

        {/* Mode Switcher: Hands-Free Simultaneous (Default) vs Manual Override */}
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="inline-flex shrink-0 rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] p-0.5">
            <button
              type="button"
              aria-pressed={captureMode === 'hands_free'}
              onClick={() => {
                if (captureMode !== 'hands_free') {
                  teardownMicImmediate();
                  setCaptureMode('hands_free');
                }
              }}
              className={`min-h-12 whitespace-nowrap rounded-md px-3 text-xs font-bold transition ${
                captureMode === 'hands_free'
                  ? 'bg-[#111111] text-white'
                  : 'text-[#525252]'
              }`}
            >
              Hands-Free
            </button>
            <button
              type="button"
              aria-pressed={captureMode === 'manual'}
              onClick={() => {
                if (captureMode !== 'manual') {
                  teardownMicImmediate();
                  setCaptureMode('manual');
                }
              }}
              className={`min-h-12 whitespace-nowrap rounded-md px-3 text-xs font-bold transition ${
                captureMode === 'manual'
                  ? 'bg-[#111111] text-white'
                  : 'text-[#525252]'
              }`}
            >
              Manual
            </button>
          </div>
          <span className="text-right leading-tight text-[#525252]">
            Processed live · never saved
          </span>
        </div>

        {/* Primary Capture Control */}
        {captureMode === 'hands_free' ? (
          handsFreeActive ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={teardownMicImmediate}
                className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-red-700 bg-red-600 px-3 text-[14px] font-bold text-white shadow-xs"
              >
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Stop Mic</span>
              </button>

              {playingTurnId ? (
                <button
                  type="button"
                  onClick={handleInterruptAndListen}
                  className="flex min-h-14 items-center justify-center gap-1.5 rounded-xl border-2 border-sky-700 bg-sky-50 px-3 text-[13px] font-bold text-sky-950"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Interrupt &amp; Listen</span>
                </button>
              ) : isHearingSpeech ? (
                <button
                  type="button"
                  onClick={() => micSessionRef.current?.flushNow()}
                  className="flex min-h-14 items-center justify-center gap-1.5 rounded-xl border-2 border-emerald-700 bg-emerald-700 px-3 text-[14px] font-bold text-white"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Send Now</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setTextComposerOpen((prev) => !prev)}
                  className="flex min-h-14 items-center justify-center gap-1.5 rounded-xl border-2 border-[#d4d4d4] bg-[#f5f5f4] px-3 text-[13px] font-bold text-[#111111]"
                >
                  <Keyboard className="h-4 w-4" aria-hidden="true" />
                  <span>Type Instead</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void startHandsFree()}
              className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-xl border-2 border-[#111111] bg-[#111111] px-4 text-white transition active:scale-[0.99]"
            >
              <Mic className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
              <div className="text-left">
                <div className="text-[15px] font-bold leading-tight">Start Listening (Mic)</div>
                <div className="text-[11px] font-medium text-neutral-300">
                  Auto-detects English &amp; {diary.languageName} simultaneously
                </div>
              </div>
            </button>
          )
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={manualSpeaker === 'local'}
              onClick={() =>
                manualSpeaker === 'user'
                  ? stopManualAndSend()
                  : void startManualRecording('user')
              }
              className={`flex min-h-14 flex-col items-center justify-center rounded-xl px-2 py-2 text-center transition ${
                manualSpeaker === 'user'
                  ? 'border-2 border-emerald-700 bg-emerald-700 text-white'
                  : manualSpeaker === 'local'
                    ? 'border border-[#d4d4d4] bg-[#ebebea] text-[#525252] opacity-50'
                    : 'border-2 border-[#111111] bg-white text-[#111111]'
              }`}
            >
              {manualSpeaker === 'user' ? (
                <span className="inline-flex items-center gap-1.5 text-[14px] font-bold">
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Stop &amp; Send</span>
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 text-[14px] font-bold">
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>My Turn</span>
                  </span>
                  <span className="text-[11px] font-medium text-[#525252]">
                    → Polite {badge}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={manualSpeaker === 'user'}
              onClick={() =>
                manualSpeaker === 'local'
                  ? stopManualAndSend()
                  : void startManualRecording('local')
              }
              className={`flex min-h-14 flex-col items-center justify-center rounded-xl px-2 py-2 text-center transition ${
                manualSpeaker === 'local'
                  ? 'border-2 border-emerald-700 bg-emerald-700 text-white'
                  : manualSpeaker === 'user'
                    ? 'border border-[#d4d4d4] bg-[#ebebea] text-[#525252] opacity-50'
                    : 'border-2 border-[#111111] bg-white text-[#111111]'
              }`}
            >
              {manualSpeaker === 'local' ? (
                <span className="inline-flex items-center gap-1.5 text-[14px] font-bold">
                  <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Stop &amp; Send</span>
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 text-[14px] font-bold">
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Local&apos;s Turn</span>
                  </span>
                  <span className="text-[11px] font-medium text-[#525252]">→ English</span>
                </>
              )}
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
