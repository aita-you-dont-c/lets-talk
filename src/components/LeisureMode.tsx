'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Award,
  BookMarked,
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  Mic,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  Wind,
} from 'lucide-react';
import type {
  CityNoteCategory,
  Diary,
  FunnelEventName,
  PracticeAttempt,
  PracticeEvalRequest,
  PracticeEvalResponse,
  SttResponse,
  TtsRequest,
  TtsResponse,
  VocabItem,
} from '@/types';
import {
  detectSupportedMimeType,
  MAX_AUDIO_BYTES,
  MAX_RECORDING_SECONDS,
  playBase64Audio,
  unlockAudioContext,
  type PlayableAudioHandle,
} from '@/lib/audio';

type LeisureTab = 'phrasebook' | 'practice' | 'encounters' | 'notes';

interface LeisureModeProps {
  diary: Diary;
  sessionId: string;
  expressiveTtsLabel: string;
  onRecordPracticeAttempt: (attempt: PracticeAttempt) => void;
  onTrackFunnel: (event: FunnelEventName) => void;
  onTelemetryRefresh: () => void;
}

const NOTE_CATEGORY_BADGES: Record<CityNoteCategory, string> = {
  etiquette: 'bg-teal-100 text-teal-900',
  place: 'bg-indigo-100 text-indigo-900',
  food: 'bg-orange-100 text-orange-900',
  transit: 'bg-amber-100 text-amber-900',
  slang: 'bg-purple-100 text-purple-900',
};

export function LeisureMode({
  diary,
  sessionId,
  expressiveTtsLabel,
  onRecordPracticeAttempt,
  onTrackFunnel,
  onTelemetryRefresh,
}: LeisureModeProps) {
  const [activeTab, setActiveTab] = useState<LeisureTab>('phrasebook');

  // Audio playback
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const activeAudioRef = useRef<PlayableAudioHandle | null>(null);

  // Practice Drill state
  const [selectedVocabId, setSelectedVocabId] = useState<string>(
    diary.vocab[0]?.id ?? ''
  );
  const [spokenInput, setSpokenInput] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evalResult, setEvalResult] = useState<PracticeEvalResponse | null>(null);
  const [evalFeedbackSent, setEvalFeedbackSent] = useState<'up' | 'down' | null>(null);
  const [practiceError, setPracticeError] = useState<string | null>(null);

  // Practice Mic state
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORDING_SECONDS);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Encounters accordion
  const [expandedEncounterId, setExpandedEncounterId] = useState<string | null>(
    diary.encounters[0]?.id ?? null
  );

  // Sync selected vocab & reset drill state ONLY when switching to a different diary
  useEffect(() => {
    setSelectedVocabId(diary.vocab[0]?.id ?? '');
    setEvalResult(null);
    setEvalFeedbackSent(null);
    setSpokenInput('');
    setExpandedEncounterId(diary.encounters[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diary.id]);

  // Ensure selectedVocabId stays valid if vocab list changes (without clearing evalResult)
  useEffect(() => {
    if (diary.vocab.length > 0 && !diary.vocab.some((v) => v.id === selectedVocabId)) {
      setSelectedVocabId(diary.vocab[0].id);
    }
  }, [diary.vocab, selectedVocabId]);

  useEffect(() => {
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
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

  const stopAudio = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.stop();
      activeAudioRef.current = null;
    }
    setPlayingKey(null);
  };

  const handlePlayTts = async (
    key: string,
    text: string,
    pace: 0.75 | 1.0,
    mode: 'live' | 'expressive'
  ) => {
    if (playingKey === key) {
      stopAudio();
      return;
    }

    stopAudio();
    setAudioError(null);
    setLoadingKey(key);
    await unlockAudioContext();

    try {
      const payload: TtsRequest = {
        text,
        languageCode: diary.languageCode,
        speaker: diary.speakerVoice,
        pace,
        mode,
        sessionId,
      };

      const res = await fetch('/api/sarvam/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || 'Could not play phrase audio.');
      }

      const data = (await res.json()) as TtsResponse;
      setLoadingKey(null);
      setPlayingKey(key);
      onTelemetryRefresh();

      const handle = playBase64Audio(data.audioBase64, data.mimeType || 'audio/wav');
      activeAudioRef.current = handle;
      await handle;
      if (activeAudioRef.current === handle) {
        activeAudioRef.current = null;
        setPlayingKey(null);
      }
    } catch (err) {
      setLoadingKey(null);
      setPlayingKey(null);
      setAudioError(err instanceof Error ? err.message : 'Audio playback failed.');
    }
  };

  const selectedVocab: VocabItem | undefined =
    diary.vocab.find((v) => v.id === selectedVocabId) ?? diary.vocab[0];

  const handleEvaluatePractice = async (attemptText?: string) => {
    const transcript = (attemptText ?? spokenInput).trim();
    if (!selectedVocab || !transcript || isEvaluating) return;

    setIsEvaluating(true);
    setPracticeError(null);
    setEvalFeedbackSent(null);

    try {
      const payload: PracticeEvalRequest = {
        city: diary.city,
        languageName: diary.languageName,
        languageCode: diary.languageCode,
        targetNative: selectedVocab.nativeScript,
        targetRomanized: selectedVocab.romanized,
        targetEnglish: selectedVocab.english,
        spokenTranscript: transcript,
        sessionId,
      };

      const res = await fetch('/api/sarvam/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || 'Practice evaluation failed.');
      }

      const data = (await res.json()) as PracticeEvalResponse;
      setEvalResult(data);

      const attempt: PracticeAttempt = {
        id: `prac-${Date.now().toString(36)}`,
        vocabId: selectedVocab.id,
        targetNative: selectedVocab.nativeScript,
        targetRomanized: selectedVocab.romanized,
        spokenTranscript: transcript,
        masteryProbability: data.masteryProbability,
        politenessProbability: data.politenessProbability,
        verdict: data.verdict,
        feedbackTip: data.feedbackTip,
        timestamp: new Date().toISOString(),
        requestId: data.requestId,
      };

      onRecordPracticeAttempt(attempt);
      onTrackFunnel('leisure_practice_completed');
      onTelemetryRefresh();
    } catch (err) {
      setPracticeError(err instanceof Error ? err.message : 'Practice evaluation failed.');
    } finally {
      setIsEvaluating(false);
    }
  };

  const stopPracticeRecording = () => {
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    setIsRecording(false);
  };

  const handleTogglePracticeMic = async () => {
    if (isRecording) {
      stopPracticeRecording();
      return;
    }

    setPracticeError(null);
    await unlockAudioContext();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setPracticeError('Microphone unavailable in this browser. Type your attempt below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const detected = detectSupportedMimeType();
      audioChunksRef.current = [];

      const recorder = new MediaRecorder(
        stream,
        MediaRecorder.isTypeSupported(detected.mimeType)
          ? { mimeType: detected.mimeType }
          : undefined
      );
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
          const totalBytes = audioChunksRef.current.reduce((s, b) => s + b.size, 0);
          if (totalBytes >= MAX_AUDIO_BYTES) {
            stopPracticeRecording();
          }
        }
      };

      recorder.onstop = async () => {
        if (countdownRef.current) {
          clearInterval(countdownRef.current);
          countdownRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;

        const blob = new Blob(audioChunksRef.current, { type: detected.mimeType });
        if (blob.size === 0) return;

        setIsTranscribing(true);
        try {
          const formData = new FormData();
          formData.append('audio', blob, `practice.${detected.extension}`);
          formData.append('languageCode', diary.languageCode);
          formData.append('sessionId', sessionId);

          const res = await fetch('/api/sarvam/stt', {
            method: 'POST',
            body: formData,
          });
          if (!res.ok) {
            throw new Error('Speech recognition failed.');
          }
          const sttData = (await res.json()) as SttResponse;
          onTelemetryRefresh();

          if (sttData.transcript?.trim()) {
            setSpokenInput(sttData.transcript.trim());
            await handleEvaluatePractice(sttData.transcript.trim());
          } else {
            setPracticeError('No speech detected. Try again or type your attempt.');
          }
        } catch (err) {
          setPracticeError(
            err instanceof Error ? err.message : 'Could not transcribe audio. Type your attempt.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setSecondsLeft(MAX_RECORDING_SECONDS);

      countdownRef.current = setInterval(() => {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            stopPracticeRecording();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch {
      setPracticeError('Microphone permission denied. Type your attempt below instead.');
      setIsRecording(false);
    }
  };

  const handlePracticeFeedback = async (rating: 'up' | 'down') => {
    if (!evalResult) return;
    setEvalFeedbackSent(rating);
    try {
      await fetch('/api/sarvam/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'practice',
          targetId: selectedVocab?.id ?? 'practice',
          rating,
          requestId: evalResult.requestId,
        }),
      });
      onTrackFunnel('feedback_submitted');
      onTelemetryRefresh();
    } catch {
      // Ignore network errors on optional feedback
    }
  };

  const tabs: Array<{ id: LeisureTab; label: string; count?: number }> = [
    { id: 'phrasebook', label: 'Phrasebook', count: diary.vocab.length },
    { id: 'practice', label: 'Practice Drill' },
    { id: 'encounters', label: 'Encounters', count: diary.encounters.length },
    { id: 'notes', label: 'City Notes', count: diary.cityNotes.length },
  ];

  const masteryPct = evalResult ? Math.round(evalResult.masteryProbability * 100) : 0;
  const politenessPct = evalResult ? Math.round(evalResult.politenessProbability * 100) : 0;

  return (
    <div className="flex flex-col gap-4 p-4 pb-6">
      {/* 4-Pill Switcher */}
      <div
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-stone-200 bg-white p-1.5 shadow-xs"
        role="tablist"
        aria-label="Leisure review sections"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-12 rounded-xl px-2.5 text-xs font-semibold transition ${
                active
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-700 hover:bg-stone-100'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-700'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {audioError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
        >
          {audioError}
        </div>
      )}

      {/* TAB 1: PHRASEBOOK */}
      {activeTab === 'phrasebook' && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-stone-200 bg-white px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
              Stage 3 · Captured {diary.languageName}
            </p>
            <p className="mt-0.5 text-xs text-stone-600">
              Replay slowly, naturally, or with expressive story-time voice ({expressiveTtsLabel}).
            </p>
          </div>

          {diary.vocab.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 text-center text-sm text-stone-600">
              Run a Live Bridge or Simulated Stranger conversation to capture {diary.languageName}{' '}
              phrases here automatically!
            </div>
          ) : (
            diary.vocab.map((item) => {
              const slowKey = `vb-slow-${item.id}`;
              const normKey = `vb-norm-${item.id}`;
              const expKey = `vb-exp-${item.id}`;

              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-900">
                      Mastery {item.masteryScore}%
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedVocabId(item.id);
                        setEvalResult(null);
                        setActiveTab('practice');
                      }}
                      className="min-h-10 rounded-xl bg-orange-50 px-3 text-xs font-semibold text-orange-900 hover:bg-orange-100"
                    >
                      Practice →
                    </button>
                  </div>

                  <p className="font-indic mt-2.5 text-2xl font-semibold text-stone-900">
                    {item.nativeScript}
                  </p>
                  <p className="mt-1 text-base font-semibold text-orange-800">{item.romanized}</p>
                  <p className="mt-0.5 text-base text-stone-700">{item.english}</p>

                  {item.culturalNote && (
                    <p className="mt-2 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-700">
                      {item.culturalNote}
                    </p>
                  )}

                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handlePlayTts(slowKey, item.nativeScript, 0.75, 'live')
                      }
                      aria-label={`Play slow audio for ${item.romanized}`}
                      className={`flex min-h-12 items-center justify-center gap-1 rounded-xl border text-xs font-semibold ${
                        playingKey === slowKey
                          ? 'border-orange-700 bg-orange-700 text-white'
                          : 'border-stone-300 bg-stone-50 text-stone-900 hover:bg-stone-100'
                      }`}
                    >
                      {loadingKey === slowKey ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : playingKey === slowKey ? (
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Wind className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Slow</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handlePlayTts(normKey, item.nativeScript, 1.0, 'live')
                      }
                      aria-label={`Play normal audio for ${item.romanized}`}
                      className={`flex min-h-12 items-center justify-center gap-1 rounded-xl text-xs font-semibold ${
                        playingKey === normKey
                          ? 'bg-orange-700 text-white'
                          : 'bg-stone-900 text-white hover:bg-stone-800'
                      }`}
                    >
                      {loadingKey === normKey ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : playingKey === normKey ? (
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Normal</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handlePlayTts(expKey, item.nativeScript, 1.0, 'expressive')
                      }
                      title={expressiveTtsLabel}
                      aria-label={`Play expressive replay (${expressiveTtsLabel}) for ${item.romanized}`}
                      className={`flex min-h-12 items-center justify-center gap-1 rounded-xl text-xs font-semibold ${
                        playingKey === expKey
                          ? 'bg-teal-800 text-white'
                          : 'border border-teal-300 bg-teal-50 text-teal-950 hover:bg-teal-100'
                      }`}
                    >
                      {loadingKey === expKey ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : playingKey === expKey ? (
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Expressive</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: PRACTICE DRILL */}
      {activeTab === 'practice' && (
        <div className="space-y-3">
          {!selectedVocab ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 text-center text-sm text-stone-600">
              Capture at least one phrase in Live Bridge first to unlock spoken practice drills.
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
                <label
                  htmlFor="practice-phrase-select"
                  className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                >
                  Choose Phrase to Drill
                </label>
                <select
                  id="practice-phrase-select"
                  value={selectedVocab.id}
                  onChange={(e) => {
                    setSelectedVocabId(e.target.value);
                    setEvalResult(null);
                    setEvalFeedbackSent(null);
                  }}
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900"
                >
                  {diary.vocab.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.romanized} — {v.english} ({v.masteryScore}%)
                    </option>
                  ))}
                </select>

                <div className="mt-4 rounded-2xl bg-[#FAF8F5] p-4 text-center">
                  <p className="font-indic text-2xl font-bold text-stone-900">
                    {selectedVocab.nativeScript}
                  </p>
                  <p className="mt-1 text-base font-semibold text-orange-800">
                    {selectedVocab.romanized}
                  </p>
                  <p className="mt-0.5 text-sm text-stone-700">{selectedVocab.english}</p>

                  <div className="mt-3 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handlePlayTts(
                          `prac-slow-${selectedVocab.id}`,
                          selectedVocab.nativeScript,
                          0.75,
                          'live'
                        )
                      }
                      className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 text-xs font-semibold text-stone-900"
                    >
                      <Wind className="h-4 w-4" aria-hidden="true" />
                      <span>Listen Slow</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handlePlayTts(
                          `prac-norm-${selectedVocab.id}`,
                          selectedVocab.nativeScript,
                          1.0,
                          'expressive'
                        )
                      }
                      className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-stone-900 px-4 text-xs font-semibold text-white"
                    >
                      <Volume2 className="h-4 w-4" aria-hidden="true" />
                      <span>Listen Natural</span>
                    </button>
                  </div>
                </div>

                {/* Speak or Type Attempt */}
                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-700">
                      Your Spoken or Typed Attempt
                    </span>
                    {isRecording && (
                      <span className="text-xs font-semibold text-rose-700">
                        Recording {secondsLeft}s…
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleTogglePracticeMic}
                      disabled={isTranscribing || isEvaluating}
                      aria-label={isRecording ? 'Stop practice recording' : 'Speak attempt'}
                      className={`flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl px-4 text-sm font-semibold text-white ${
                        isRecording ? 'bg-rose-600' : 'bg-teal-700 hover:bg-teal-800'
                      }`}
                    >
                      {isTranscribing ? (
                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      ) : isRecording ? (
                        <Square className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <Mic className="h-5 w-5" aria-hidden="true" />
                      )}
                    </button>

                    <label htmlFor="practice-attempt-input" className="sr-only">
                      Type what you spoke
                    </label>
                    <input
                      id="practice-attempt-input"
                      type="text"
                      value={spokenInput}
                      onChange={(e) => setSpokenInput(e.target.value)}
                      placeholder={`Speak or type "${selectedVocab.romanized}"`}
                      className="min-h-12 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-base text-stone-900"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!spokenInput.trim() || isEvaluating}
                    onClick={() => handleEvaluatePractice()}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-orange-700 text-sm font-semibold text-white hover:bg-orange-800 disabled:opacity-50"
                  >
                    {isEvaluating ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Award className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {isEvaluating ? 'Scoring Pronunciation & Tone…' : 'Check Mastery & Politeness'}
                    </span>
                  </button>

                  {practiceError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
                    >
                      {practiceError}
                    </div>
                  )}
                </div>
              </div>

              {/* Calibrated Sarvam Prism Result Card */}
              {evalResult && (
                <section
                  aria-live="polite"
                  className="rounded-2xl border border-teal-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                      Calibrated Evaluation
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        evalResult.verdict === 'mastered'
                          ? 'bg-emerald-100 text-emerald-900'
                          : evalResult.verdict === 'close'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-stone-100 text-stone-800'
                      }`}
                    >
                      {evalResult.verdict === 'mastered'
                        ? 'Mastered'
                        : evalResult.verdict === 'close'
                          ? 'Almost There'
                          : 'Keep Practicing'}
                    </span>
                  </div>

                  {/* Mastery Confidence Bar */}
                  <div className="mt-3">
                    <div className="flex justify-between text-xs font-semibold text-stone-800">
                      <span>Mastery Confidence</span>
                      <span>{masteryPct}%</span>
                    </div>
                    <div
                      className="mt-1 h-3 w-full overflow-hidden rounded-full bg-stone-100"
                      role="progressbar"
                      aria-valuenow={masteryPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Calibrated mastery confidence"
                    >
                      <div
                        className="h-full rounded-full bg-teal-700 transition-all"
                        style={{ width: `${masteryPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Politeness Confidence Bar */}
                  <div className="mt-3">
                    <div className="flex justify-between text-xs font-semibold text-stone-800">
                      <span>Politeness &amp; Cultural Tone</span>
                      <span>{politenessPct}%</span>
                    </div>
                    <div
                      className="mt-1 h-3 w-full overflow-hidden rounded-full bg-stone-100"
                      role="progressbar"
                      aria-valuenow={politenessPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Calibrated politeness confidence"
                    >
                      <div
                        className="h-full rounded-full bg-orange-600 transition-all"
                        style={{ width: `${politenessPct}%` }}
                      />
                    </div>
                  </div>

                  <p className="mt-3 rounded-xl bg-stone-50 p-3 text-sm text-stone-800">
                    {evalResult.feedbackTip}
                  </p>

                  {evalResult.naturalAlternative && (
                    <p className="mt-2 text-xs text-teal-900">
                      <span className="font-semibold">Natural local phrasing:</span>{' '}
                      {evalResult.naturalAlternative}
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-2.5">
                    <span className="text-xs text-stone-600">Was this coaching helpful?</span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePracticeFeedback('up')}
                        aria-label="Coaching was helpful"
                        className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border ${
                          evalFeedbackSent === 'up'
                            ? 'border-teal-700 bg-teal-700 text-white'
                            : 'border-stone-200 text-stone-600'
                        }`}
                      >
                        <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePracticeFeedback('down')}
                        aria-label="Coaching missed the mark"
                        className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border ${
                          evalFeedbackSent === 'down'
                            ? 'border-rose-700 bg-rose-700 text-white'
                            : 'border-stone-200 text-stone-600'
                        }`}
                      >
                        <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: ENCOUNTERS */}
      {activeTab === 'encounters' && (
        <div className="space-y-3">
          {diary.encounters.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 text-center text-sm text-stone-600">
              Your real-world and simulated street encounters will appear here as a travelogue.
            </div>
          ) : (
            diary.encounters.map((enc) => {
              const expanded = expandedEncounterId === enc.id;
              return (
                <article
                  key={enc.id}
                  className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedEncounterId(expanded ? null : enc.id)
                    }
                    className="flex min-h-16 w-full items-center justify-between gap-3 p-4 text-left hover:bg-stone-50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-stone-900">{enc.title}</span>
                        {enc.isSimulated && (
                          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-orange-900">
                            Simulated
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-stone-600">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{enc.locationLabel}</span>
                        <span>· {enc.turns.length} turns</span>
                      </p>
                    </div>
                    {expanded ? (
                      <ChevronUp className="h-5 w-5 shrink-0 text-stone-500" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-5 w-5 shrink-0 text-stone-500" aria-hidden="true" />
                    )}
                  </button>

                  {expanded && (
                    <div className="border-t border-stone-100 bg-[#FAF8F5] p-3.5 space-y-2.5">
                      {enc.summary && (
                        <p className="text-xs leading-relaxed text-stone-700">{enc.summary}</p>
                      )}
                      <div className="flex gap-2 text-xs font-medium text-teal-900">
                        <span className="rounded-lg bg-teal-50 px-2 py-1">
                          {enc.capturedVocabIds.length} phrases captured
                        </span>
                        <span className="rounded-lg bg-amber-50 px-2 py-1 text-amber-950">
                          {enc.capturedNoteIds.length} city notes
                        </span>
                      </div>
                      <div className="space-y-2">
                        {enc.turns.map((turn) => (
                          <div
                            key={turn.id}
                            className="rounded-xl border border-stone-200 bg-white p-3 text-xs"
                          >
                            <div className="font-semibold text-stone-600">
                              {turn.speaker === 'user' ? 'You' : 'Local'}
                            </div>
                            <p className="font-indic mt-1 text-base font-semibold text-stone-900">
                              {turn.nativeScript}
                            </p>
                            <p className="font-medium text-orange-800">{turn.romanized}</p>
                            <p className="mt-0.5 text-stone-700">
                              {turn.speaker === 'user' ? turn.originalText : turn.translatedText}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: CITY NOTES */}
      {activeTab === 'notes' && (
        <div className="space-y-3">
          {diary.cityNotes.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 text-center text-sm text-stone-600">
              Local etiquette, food customs, and transit tips discovered during conversations will
              be saved here.
            </div>
          ) : (
            diary.cityNotes.map((note) => (
              <article
                key={note.id}
                className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                      NOTE_CATEGORY_BADGES[note.category]
                    }`}
                  >
                    {note.category}
                  </span>
                  <BookMarked className="h-4 w-4 text-stone-400" aria-hidden="true" />
                </div>
                <h3 className="mt-2 text-base font-bold text-stone-900">{note.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-stone-700">{note.content}</p>
              </article>
            ))
          )}
        </div>
      )}
    </div>
  );
}
