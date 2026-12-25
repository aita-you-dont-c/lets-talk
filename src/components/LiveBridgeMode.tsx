'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookmarkCheck,
  Loader2,
  Maximize2,
  Mic,
  PlusCircle,
  RotateCw,
  Send,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import type {
  BridgeTurn,
  BridgeTurnRequest,
  BridgeTurnResponse,
  Diary,
  FunnelEventName,
  SimulatedScenario,
  SimulateStrangerRequest,
  SimulateStrangerResponse,
  SttResponse,
  TtsRequest,
  TtsResponse,
} from '@/types';
import type { AppendTurnAndCapturesInput } from '@/lib/storage';
import { getPresetForDiary } from '@/lib/storage';
import {
  detectSupportedMimeType,
  MAX_AUDIO_BYTES,
  MAX_RECORDING_SECONDS,
  playBase64Audio,
  unlockAudioContext,
  type PlayableAudioHandle,
} from '@/lib/audio';

interface LiveBridgeModeProps {
  diary: Diary;
  sessionId: string;
  simStrangerTrigger: number;
  onAppendTurn: (input: AppendTurnAndCapturesInput) => {
    addedVocabCount: number;
    addedNoteCount: number;
  };
  onTurnFeedback: (turnId: string, rating: 'up' | 'down', requestId?: string) => void;
  onTrackFunnel: (event: FunnelEventName) => void;
  onTelemetryRefresh: () => void;
}

export function LiveBridgeMode({
  diary,
  sessionId,
  simStrangerTrigger,
  onAppendTurn,
  onTurnFeedback,
  onTrackFunnel,
  onTelemetryRefresh,
}: LiveBridgeModeProps) {
  const scenarios = useMemo<SimulatedScenario[]>(() => {
    const preset = getPresetForDiary(diary);
    if (preset?.simulatedScenarios?.length) {
      return preset.simulatedScenarios;
    }
    return [
      {
        id: `custom-${diary.id}`,
        title: `${diary.city} Tea & Directions`,
        locationLabel: `${diary.city} Main Market`,
        localRole: 'Local shopkeeper',
        openingLocalNative: `Hello! Welcome to ${diary.city}. How can I help you today?`,
        openingLocalRomanized: `Namaste! Welcome to ${diary.city}.`,
        openingEnglish: `Hello! Welcome to ${diary.city}. How can I help you today?`,
        suggestedUserReplies: [
          'Hello! How much for one tea?',
          'Could you show me the way to the station?',
          'Thank you very much!',
        ],
      },
    ];
  }, [diary]);

  const [activeEncounterId, setActiveEncounterId] = useState<string>(() => `enc-live-${Date.now().toString(36)}`);
  const [activeScenarioTitle, setActiveScenarioTitle] = useState<string>('Street Conversation');
  const [activeLocationLabel, setActiveLocationLabel] = useState<string>(diary.city);
  const [activeLocalRole, setActiveLocalRole] = useState<string>('Local person');
  const [isSimulated, setIsSimulated] = useState(false);
  const [simBarOpen, setSimBarOpen] = useState(true);
  const [suggestedReplies, setSuggestedReplies] = useState<string[]>([]);

  const [speakerDirection, setSpeakerDirection] = useState<'user' | 'local'>('user');
  const [textInput, setTextInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSimulatingStranger, setIsSimulatingStranger] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [captureBanner, setCaptureBanner] = useState<string | null>(null);

  // Audio playback state
  const [playingTurnId, setPlayingTurnId] = useState<string | null>(null);
  const [loadingAudioTurnId, setLoadingAudioTurnId] = useState<string | null>(null);
  const activeAudioRef = useRef<PlayableAudioHandle | null>(null);

  // Flip-screen state
  const [flipTurn, setFlipTurn] = useState<BridgeTurn | null>(null);
  const [flipRotated180, setFlipRotated180] = useState(false);

  // Recording state
  const [mimeInfo, setMimeInfo] = useState<{ mimeType: string; extension: string }>({
    mimeType: 'audio/webm',
    extension: 'webm',
  });
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORDING_SECONDS);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const lastTriggerRef = useRef(0);

  useEffect(() => {
    setMimeInfo(detectSupportedMimeType());
  }, []);

  // Reset active encounter cleanly when switching city diaries
  useEffect(() => {
    setActiveEncounterId(`enc-live-${diary.id}-${Date.now().toString(36)}`);
    setActiveScenarioTitle('Street Conversation');
    setActiveLocationLabel(diary.city);
    setActiveLocalRole('Local person');
    setIsSimulated(false);
    setSuggestedReplies([]);
    setCaptureBanner(null);
    setStatusError(null);
  }, [diary.id, diary.city]);

  const activeEncounter = diary.encounters.find((e) => e.id === activeEncounterId);
  const turns = activeEncounter?.turns ?? [];

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length]);

  // Cleanup recorder & audio on unmount
  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      activeAudioRef.current?.stop();
    };
  }, []);

  // Escape closes Flip-Screen modal
  useEffect(() => {
    if (!flipTurn) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFlipTurn(null);
        setFlipRotated180(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flipTurn]);

  const startSimulatedScenario = (scenario: SimulatedScenario) => {
    const newEncounterId = `enc-sim-${scenario.id}-${Date.now().toString(36)}`;
    setActiveEncounterId(newEncounterId);
    setActiveScenarioTitle(scenario.title);
    setActiveLocationLabel(scenario.locationLabel);
    setActiveLocalRole(scenario.localRole);
    setIsSimulated(true);
    setSimBarOpen(true);
    setStatusError(null);
    setCaptureBanner(null);
    setSuggestedReplies(scenario.suggestedUserReplies);
    setSpeakerDirection('user');

    const openingTurn: BridgeTurn = {
      id: `turn-sim-open-${Date.now().toString(36)}`,
      speaker: 'local',
      originalText: scenario.openingLocalNative,
      originalLanguage: diary.languageCode,
      translatedText: scenario.openingEnglish,
      nativeScript: scenario.openingLocalNative,
      romanized: scenario.openingLocalRomanized,
      setuIntermediaryNote: `Simulated ${scenario.localRole} at ${scenario.locationLabel}. Tap a suggested reply below or speak/type your own response.`,
      politenessScore: 0.9,
      timestamp: new Date().toISOString(),
    };

    onAppendTurn({
      encounterId: newEncounterId,
      title: `Sim: ${scenario.title}`,
      scenario: scenario.title,
      locationLabel: scenario.locationLabel,
      isSimulated: true,
      turn: openingTurn,
    });
  };

  // Respond to external "Launch Simulated Stranger" trigger from TelemetryPanel / Rail
  useEffect(() => {
    if (simStrangerTrigger > 0 && simStrangerTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = simStrangerTrigger;
      if (scenarios.length > 0) {
        startSimulatedScenario(scenarios[0]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simStrangerTrigger]);

  const startNewEncounter = () => {
    setActiveEncounterId(`enc-live-${Date.now().toString(36)}`);
    setActiveScenarioTitle('Street Conversation');
    setActiveLocationLabel(diary.city);
    setActiveLocalRole('Local person');
    setIsSimulated(false);
    setSuggestedReplies([]);
    setStatusError(null);
    setCaptureBanner(null);
  };

  const stopAudio = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.stop();
      activeAudioRef.current = null;
    }
    setPlayingTurnId(null);
  };

  const handlePlayTurnAudio = async (turn: BridgeTurn) => {
    if (playingTurnId === turn.id) {
      stopAudio();
      return;
    }

    stopAudio();
    setStatusError(null);
    setLoadingAudioTurnId(turn.id);
    await unlockAudioContext();

    try {
      const textToSpeak = turn.nativeScript || turn.translatedText;
      const payload: TtsRequest = {
        text: textToSpeak,
        languageCode: diary.languageCode,
        speaker: diary.speakerVoice,
        pace: 1.0,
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
        throw new Error(errData?.error || 'Could not play audio.');
      }

      const data = (await res.json()) as TtsResponse;
      setLoadingAudioTurnId(null);
      setPlayingTurnId(turn.id);
      onTelemetryRefresh();

      const handle = playBase64Audio(data.audioBase64, data.mimeType || 'audio/wav');
      activeAudioRef.current = handle;
      await handle;
      if (activeAudioRef.current === handle) {
        activeAudioRef.current = null;
        setPlayingTurnId(null);
      }
    } catch (err) {
      setLoadingAudioTurnId(null);
      setPlayingTurnId(null);
      setStatusError(err instanceof Error ? err.message : 'Audio playback failed.');
    }
  };

  const triggerSimulatedStrangerReply = async (
    userMessageEnglish: string,
    updatedRecentTurns: Array<{ speaker: string; text: string }>
  ) => {
    setIsSimulatingStranger(true);
    try {
      const simPayload: SimulateStrangerRequest = {
        city: diary.city,
        languageName: diary.languageName,
        languageCode: diary.languageCode,
        scenario: activeScenarioTitle,
        localRole: activeLocalRole,
        userMessageEnglish,
        recentTurns: updatedRecentTurns.slice(-8),
        sessionId,
      };

      const res = await fetch('/api/sarvam/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(simPayload),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || 'Simulated stranger reply failed.');
      }

      const simData = (await res.json()) as SimulateStrangerResponse;

      const strangerTurn: BridgeTurn = {
        id: `turn-sim-${Date.now().toString(36)}`,
        speaker: 'local',
        originalText: simData.localNativeScript,
        originalLanguage: diary.languageCode,
        translatedText: simData.englishMeaning,
        nativeScript: simData.localNativeScript,
        romanized: simData.localRomanized,
        setuIntermediaryNote: simData.setuCulturalNote,
        politenessScore: 0.9,
        timestamp: new Date().toISOString(),
        latencyMs: simData.latencyMs,
        requestId: simData.requestId,
      };

      const captureRes = onAppendTurn({
        encounterId: activeEncounterId,
        title: `Sim: ${activeScenarioTitle}`,
        scenario: activeScenarioTitle,
        locationLabel: activeLocationLabel,
        isSimulated: true,
        turn: strangerTurn,
        extractedVocab: simData.extractedVocab,
        extractedCityNotes: simData.extractedCityNotes,
      });

      if (captureRes.addedVocabCount > 0 || captureRes.addedNoteCount > 0) {
        onTrackFunnel('diary_item_auto_captured');
        const parts: string[] = [];
        if (captureRes.addedVocabCount > 0) {
          parts.push(
            `${captureRes.addedVocabCount} ${diary.languageName} phrase${
              captureRes.addedVocabCount > 1 ? 's' : ''
            }`
          );
        }
        if (captureRes.addedNoteCount > 0) {
          parts.push(
            `${captureRes.addedNoteCount} city note${captureRes.addedNoteCount > 1 ? 's' : ''}`
          );
        }
        setCaptureBanner(`Auto-saved ${parts.join(' & ')} to your ${diary.city} diary.`);
      }

      if (simData.suggestedUserReplies?.length) {
        setSuggestedReplies(simData.suggestedUserReplies);
      }
      onTelemetryRefresh();
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Simulated stranger failed to reply.');
    } finally {
      setIsSimulatingStranger(false);
    }
  };

  const submitBridgeTurn = async (rawText: string, overrideSpeaker?: 'user' | 'local') => {
    const trimmed = rawText.trim();
    if (!trimmed || isSubmitting) return;

    const speaker = overrideSpeaker ?? speakerDirection;
    setIsSubmitting(true);
    setStatusError(null);
    await unlockAudioContext();

    try {
      const recentTurns = turns.slice(-6).map((t) => ({
        speaker: t.speaker,
        text: t.speaker === 'user' ? t.originalText : t.translatedText,
      }));

      const payload: BridgeTurnRequest = {
        diaryId: diary.id,
        city: diary.city,
        languageName: diary.languageName,
        languageCode: diary.languageCode,
        speaker,
        text: trimmed,
        scenario: activeScenarioTitle,
        recentTurns,
        sessionId,
      };

      const res = await fetch('/api/sarvam/bridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || 'Could not translate this turn.');
      }

      const data = (await res.json()) as BridgeTurnResponse;

      const newTurn: BridgeTurn = {
        id: `turn-${Date.now().toString(36)}`,
        speaker,
        originalText: trimmed,
        originalLanguage: speaker === 'user' ? 'en-IN' : diary.languageCode,
        translatedText: data.translatedText,
        nativeScript: data.nativeScript,
        romanized: data.romanized,
        setuIntermediaryNote: data.setuIntermediaryNote,
        politenessScore: data.politenessScore,
        timestamp: new Date().toISOString(),
        latencyMs: data.latencyMs,
        requestId: data.requestId,
      };

      const captureRes = onAppendTurn({
        encounterId: activeEncounterId,
        title: isSimulated ? `Sim: ${activeScenarioTitle}` : `${diary.city} Live Encounter`,
        scenario: activeScenarioTitle,
        locationLabel: activeLocationLabel,
        isSimulated,
        turn: newTurn,
        extractedVocab: data.extractedVocab,
        extractedCityNotes: data.extractedCityNotes,
      });

      setTextInput('');
      onTrackFunnel('bridge_turn_completed');

      if (captureRes.addedVocabCount > 0 || captureRes.addedNoteCount > 0) {
        onTrackFunnel('diary_item_auto_captured');
        const parts: string[] = [];
        if (captureRes.addedVocabCount > 0) {
          parts.push(
            `${captureRes.addedVocabCount} ${diary.languageName} phrase${
              captureRes.addedVocabCount > 1 ? 's' : ''
            }`
          );
        }
        if (captureRes.addedNoteCount > 0) {
          parts.push(
            `${captureRes.addedNoteCount} city note${captureRes.addedNoteCount > 1 ? 's' : ''}`
          );
        }
        setCaptureBanner(`Auto-saved ${parts.join(' & ')} to your ${diary.city} diary.`);
      }

      onTelemetryRefresh();

      // If in Simulated Local Stranger mode and user just spoke, auto-generate stranger's reply!
      if (isSimulated && speaker === 'user') {
        const nextHistory = [
          ...recentTurns,
          { speaker: 'user', text: trimmed },
        ];
        await triggerSimulatedStrangerReply(trimmed, nextHistory);
      }
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const stopRecording = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setIsRecording(false);
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      stopRecording();
      return;
    }

    setStatusError(null);
    await unlockAudioContext();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setStatusError(
        'Microphone recording is unavailable in this browser. Type your message below instead.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const detected = detectSupportedMimeType();
      setMimeInfo(detected);
      audioChunksRef.current = [];

      const recorder = new MediaRecorder(
        stream,
        MediaRecorder.isTypeSupported(detected.mimeType)
          ? { mimeType: detected.mimeType }
          : undefined
      );
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
          const totalBytes = audioChunksRef.current.reduce((sum, b) => sum + b.size, 0);
          if (totalBytes >= MAX_AUDIO_BYTES) {
            stopRecording();
          }
        }
      };

      recorder.onstop = async () => {
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;

        const blob = new Blob(audioChunksRef.current, { type: detected.mimeType });
        if (blob.size === 0) return;

        if (blob.size > MAX_AUDIO_BYTES) {
          setStatusError('Recording exceeded 2 MB limit. Please try a shorter phrase or type below.');
          return;
        }

        setIsTranscribing(true);
        try {
          const formData = new FormData();
          formData.append('audio', blob, `recording.${detected.extension}`);
          formData.append(
            'languageCode',
            speakerDirection === 'local' ? diary.languageCode : 'en-IN'
          );
          formData.append('sessionId', sessionId);

          const res = await fetch('/api/sarvam/stt', {
            method: 'POST',
            body: formData,
          });

          if (!res.ok) {
            const errData = (await res.json().catch(() => null)) as { error?: string } | null;
            throw new Error(errData?.error || 'Speech recognition failed.');
          }

          const sttData = (await res.json()) as SttResponse;
          onTelemetryRefresh();

          if (sttData.transcript?.trim()) {
            await submitBridgeTurn(sttData.transcript.trim());
          } else {
            setStatusError('Did not catch any speech. Try speaking closer or typing below.');
          }
        } catch (err) {
          setStatusError(
            err instanceof Error
              ? err.message
              : 'Could not transcribe audio. Please type your message below.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setSecondsLeft(MAX_RECORDING_SECONDS);

      countdownTimerRef.current = setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            stopRecording();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch {
      setStatusError(
        "Microphone permission was denied or unavailable. Use the text box below to chat with Let's Talk."
      );
      setIsRecording(false);
    }
  };

  const handleFeedback = async (turn: BridgeTurn, rating: 'up' | 'down') => {
    onTurnFeedback(turn.id, rating, turn.requestId);
    try {
      await fetch('/api/sarvam/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'bridge_turn',
          targetId: turn.id,
          rating,
          requestId: turn.requestId,
        }),
      });
      onTrackFunnel('feedback_submitted');
      onTelemetryRefresh();
    } catch {
      // Feedback state already saved locally
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Visible 3rd-Person AI Intermediary Header */}
      <div className="shrink-0 border-b border-stone-200 bg-white px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-stone-900">
                Let&apos;s Talk · Local Bridge
              </h2>
              <p className="truncate text-xs text-stone-600">
                English ↔ {diary.languageName} · {activeLocationLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSimBarOpen((prev) => !prev)}
              aria-expanded={simBarOpen}
              className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                isSimulated
                  ? 'border-orange-300 bg-orange-50 text-orange-900'
                  : 'border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100'
              }`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Sim</span>
            </button>

            {turns.length > 0 && (
              <button
                type="button"
                onClick={startNewEncounter}
                aria-label="Start new encounter"
                title="Start new encounter"
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 1-Click Simulated Local Stranger Bar */}
        {simBarOpen && (
          <div className="mt-2.5 rounded-2xl border border-orange-200/80 bg-orange-50/70 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-orange-900">
                Simulated Stranger
              </span>
              {isSimulated && (
                <span className="whitespace-nowrap rounded-full bg-orange-700 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Active: {activeLocalRole}
                </span>
              )}
            </div>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-0.5">
              {scenarios.map((scenario) => {
                const active = isSimulated && activeScenarioTitle === scenario.title;
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    onClick={() => startSimulatedScenario(scenario)}
                    className={`min-h-12 shrink-0 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                      active
                        ? 'border-orange-700 bg-orange-700 text-white'
                        : 'border-orange-200 bg-white text-stone-900 hover:border-orange-400'
                    }`}
                  >
                    {scenario.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Auto-Capture Confirmation Banner */}
      <div aria-live="polite" className="shrink-0 px-4">
        {captureBanner && (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-950">
            <span className="flex items-center gap-1.5">
              <BookmarkCheck className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              <span>{captureBanner}</span>
            </span>
            <button
              type="button"
              onClick={() => setCaptureBanner(null)}
              aria-label="Dismiss saved notice"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-teal-800 hover:bg-teal-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Live Conversation Feed */}
      <div
        className="flex-1 space-y-3 overflow-y-auto p-4"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {turns.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-5 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-base font-bold text-stone-900">
              Ready to bridge in {diary.city}
            </h3>
            <p className="mt-1 text-sm text-stone-600">
              Tap a <strong>Simulated Local Stranger</strong> scenario above to test a 3-way street
              conversation right at your desk, or speak/type below.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => scenarios[0] && startSimulatedScenario(scenarios[0])}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-orange-700 px-4 text-sm font-semibold text-white hover:bg-orange-800"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Try &ldquo;{scenarios[0]?.title}&rdquo;</span>
              </button>
            </div>
          </div>
        ) : (
          turns.map((turn) => {
            const isUserTurn = turn.speaker === 'user';
            const isPlaying = playingTurnId === turn.id;
            const isLoadingAudio = loadingAudioTurnId === turn.id;

            return (
              <article
                key={turn.id}
                className={`rounded-2xl border p-4 shadow-xs ${
                  isUserTurn
                    ? 'border-orange-200 bg-white'
                    : 'border-teal-200 bg-teal-50/40'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      isUserTurn
                        ? 'bg-orange-100 text-orange-900'
                        : 'bg-teal-100 text-teal-900'
                    }`}
                  >
                    {isUserTurn
                      ? `You → ${diary.languageName}`
                      : `${activeLocalRole} → English`}
                  </span>

                  <div className="flex items-center gap-2 text-stone-600">
                    {typeof turn.politenessScore === 'number' && (
                      <span className="rounded-md bg-stone-100 px-2 py-0.5 font-medium text-stone-800">
                        Tone{' '}
                        {turn.politenessScore <= 1
                          ? Math.round(turn.politenessScore * 100)
                          : Math.round(turn.politenessScore)}
                        %
                      </span>
                    )}
                    {typeof turn.latencyMs === 'number' && <span>{turn.latencyMs}ms</span>}
                    {typeof turn.capturedCount === 'number' && turn.capturedCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-700 px-2 py-0.5 font-semibold text-white">
                        <BookmarkCheck className="h-3 w-3" aria-hidden="true" />+{turn.capturedCount}
                      </span>
                    )}
                  </div>
                </div>

                {/* Native Indic Script (24-28px) */}
                <p className="font-indic mt-3 text-2xl font-semibold text-stone-900 sm:text-[26px]">
                  {turn.nativeScript}
                </p>

                {/* Romanized Phonetics */}
                {turn.romanized && (
                  <p className="mt-1 text-base font-semibold text-orange-800">{turn.romanized}</p>
                )}

                {/* English meaning / Original */}
                <p className="mt-1 text-base text-stone-700">
                  {isUserTurn ? turn.originalText : turn.translatedText}
                </p>

                {/* Setu 3rd-Person Intermediary Note */}
                {turn.setuIntermediaryNote && (
                  <div className="mt-3 rounded-xl border border-teal-200/80 bg-white/90 px-3 py-2 text-xs leading-relaxed text-stone-800">
                    <span className="font-bold text-teal-800">Bridge:</span>{' '}
                    {turn.setuIntermediaryNote}
                  </div>
                )}

                {/* Turn Action Row (>= 48px targets) */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePlayTurnAudio(turn)}
                      aria-label={isPlaying ? 'Stop audio' : 'Play translated audio'}
                      className={`inline-flex min-h-12 items-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold transition ${
                        isPlaying
                          ? 'bg-orange-700 text-white'
                          : 'bg-stone-900 text-white hover:bg-stone-800'
                      }`}
                    >
                      {isLoadingAudio ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : isPlaying ? (
                        <Square className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{isPlaying ? 'Stop' : 'Speak'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setFlipTurn(turn);
                        setFlipRotated180(false);
                      }}
                      aria-label="Open flip-screen card for local person"
                      className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-900 hover:bg-stone-50"
                    >
                      <Maximize2 className="h-4 w-4" aria-hidden="true" />
                      <span>Flip Screen</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleFeedback(turn, 'up')}
                      aria-label="Helpful translation"
                      aria-pressed={turn.feedback === 'up'}
                      className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border transition ${
                        turn.feedback === 'up'
                          ? 'border-teal-700 bg-teal-700 text-white'
                          : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFeedback(turn, 'down')}
                      aria-label="Needs improvement"
                      aria-pressed={turn.feedback === 'down'}
                      className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border transition ${
                        turn.feedback === 'down'
                          ? 'border-rose-700 bg-rose-700 text-white'
                          : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}

        {(isSubmitting || isSimulatingStranger) && (
          <div className="flex items-center gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-700">
            <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
            <span>
              {isSimulatingStranger
                ? `${activeLocalRole} is replying…`
                : 'Translating & capturing new phrases…'}
            </span>
          </div>
        )}

        <div ref={feedEndRef} />
      </div>

      {/* Bottom Thumb-Zone Control Dock */}
      <div className="shrink-0 border-t border-stone-200 bg-white p-3">
        {statusError && (
          <div
            role="alert"
            className="mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
          >
            {statusError}
          </div>
        )}

        {/* Suggested User Reply Chips in Simulated Mode */}
        {isSimulated && suggestedReplies.length > 0 && (
          <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
            {suggestedReplies.map((reply) => (
              <button
                key={reply}
                type="button"
                disabled={isSubmitting || isSimulatingStranger}
                onClick={() => submitBridgeTurn(reply, 'user')}
                className="min-h-11 shrink-0 rounded-full border border-orange-300 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-950 transition hover:bg-orange-100 disabled:opacity-50"
              >
                {reply}
              </button>
            ))}
          </div>
        )}

        {/* Speaker Toggle + Mic Status */}
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setSpeakerDirection((prev) => (prev === 'user' ? 'local' : 'user'))
            }
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-stone-300 bg-stone-50 px-3 text-xs font-semibold text-stone-900 hover:bg-stone-100"
          >
            <ArrowLeftRight className="h-4 w-4 text-orange-700" aria-hidden="true" />
            <span>
              {speakerDirection === 'user'
                ? `You (English) → ${diary.languageName}`
                : `Local (${diary.languageName}) → English`}
            </span>
          </button>

          <span className="rounded-lg bg-stone-100 px-2 py-1 text-[11px] font-medium text-stone-600">
            {isRecording
              ? `Listening ${secondsLeft}s`
              : isTranscribing
                ? 'Transcribing…'
                : `Mic · ${mimeInfo.extension}`}
          </span>
        </div>

        {/* Mic Button + Text Input Fallback + Send */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitBridgeTurn(textInput);
          }}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={handleToggleRecording}
            disabled={isSubmitting || isTranscribing}
            aria-label={isRecording ? 'Stop recording' : 'Record voice'}
            className={`inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-2xl px-3 font-semibold text-white shadow-xs transition ${
              isRecording
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-teal-700 hover:bg-teal-800'
            } disabled:opacity-50`}
          >
            {isTranscribing ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : isRecording ? (
              <Square className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
          </button>

          <label htmlFor="bridge-text-input" className="sr-only">
            Type message to translate
          </label>
          <input
            id="bridge-text-input"
            type="text"
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            placeholder={
              speakerDirection === 'user'
                ? 'Speak or type in English…'
                : `Speak or paste ${diary.languageName}…`
            }
            className="min-h-12 min-w-0 flex-1 rounded-2xl border border-stone-300 bg-white px-3.5 text-base text-stone-900 placeholder:text-stone-400"
          />

          <button
            type="submit"
            disabled={!textInput.trim() || isSubmitting || isSimulatingStranger}
            aria-label="Send message"
            className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-2xl bg-orange-700 text-white shadow-xs transition hover:bg-orange-800 disabled:opacity-40"
          >
            <Send className="h-5 w-5" aria-hidden="true" />
          </button>
        </form>
      </div>

      {/* Flip-Screen Full-Frame Card Modal (180° Flippable) */}
      {flipTurn && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-stone-950/90 p-4 md:absolute"
          role="dialog"
          aria-modal="true"
          aria-label="Flip-screen card to show local person"
        >
          <div className="flex items-center justify-between gap-2 pb-3">
            <button
              type="button"
              onClick={() => setFlipRotated180((prev) => !prev)}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white/15 px-4 text-sm font-semibold text-white hover:bg-white/25"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span>{flipRotated180 ? 'Reset 0°' : 'Flip 180°'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFlipTurn(null);
                setFlipRotated180(false);
              }}
              aria-label="Close flip-screen card"
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div
            className={`flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto rounded-3xl bg-[#FAF8F5] p-5 text-center shadow-2xl transition-transform duration-300 ${
              flipRotated180 ? 'rotate-180' : ''
            }`}
          >
            <span className="rounded-full bg-teal-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-teal-900">
              {diary.languageName} · Let&apos;s Talk
            </span>

            <p className="font-indic mt-4 text-2xl leading-snug font-bold text-stone-900 sm:text-3xl">
              {flipTurn.nativeScript}
            </p>

            {flipTurn.romanized && (
              <p className="mt-3 text-base font-semibold text-orange-800">{flipTurn.romanized}</p>
            )}

            <p className="mt-2 text-sm text-stone-700">
              {flipTurn.speaker === 'user' ? flipTurn.originalText : flipTurn.translatedText}
            </p>

            <button
              type="button"
              onClick={() => handlePlayTurnAudio(flipTurn)}
              className="mt-5 inline-flex min-h-12 shrink-0 items-center gap-2 rounded-2xl bg-stone-900 px-6 text-base font-semibold text-white hover:bg-stone-800"
            >
              <Volume2 className="h-5 w-5" aria-hidden="true" />
              <span>{playingTurnId === flipTurn.id ? 'Stop Audio' : 'Play Aloud'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
