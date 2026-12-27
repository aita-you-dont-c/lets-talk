'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Keyboard,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import type {
  Diary,
  GuardrailStatus,
  PracticeAttempt,
  PracticeEvalResponse,
  SarvamProduct,
  SttResponse,
  VocabItem,
} from '@/types';
import {
  MAX_RECORDING_SECONDS,
  MIN_RECORDING_MS,
  unlockAudioContext,
  WARNING_RECORDING_SECONDS,
} from '@/lib/audio';
import {
  createLiveMicSession,
  isWebAudioCaptureSupported,
  type LiveMicSession,
} from '@/lib/vadRecorder';
import { formatElapsed, type ApiResponseTelemetryPayload } from '@/lib/uiHelpers';
import { IndicText } from './IndicText';
import { LiveMicMeter } from './LiveMicMeter';

interface SpokenDrillModalProps {
  diary: Diary;
  vocab: VocabItem;
  sessionId: string;
  isOffline: boolean;
  activeAudioId: string | null;
  onPlaySlow: () => void;
  onStopAudio: () => void;
  onAttemptRecorded: (attempt: PracticeAttempt) => void;
  onToggleReadySolo: (vocabId: string) => void;
  onApiTelemetry?: (
    primaryProduct: SarvamProduct,
    response: ApiResponseTelemetryPayload,
    meta?: { operation?: string; model?: string }
  ) => void;
  onGuardrailUpdate?: (status: GuardrailStatus, retrySec?: number) => void;
  onAnnounce: (msg: string) => void;
  onClose: () => void;
}

function SevenSegmentMeter({
  label,
  probability,
  tierLabel,
  lowLabel,
  highLabel,
}: {
  label: string;
  probability: number;
  tierLabel: string;
  lowLabel: string;
  highLabel: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(probability * 100)));
  const filledCount = Math.max(1, Math.min(7, Math.round((pct / 100) * 7)));

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-[13px]">
        <span className="font-bold text-[#111111]">{label}</span>
        <span className="font-semibold text-[#111111]">
          {tierLabel} · {pct}%
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${tierLabel}, ${pct} percent`}
        className="grid grid-cols-7 gap-1.5"
      >
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className={`h-3.5 rounded-[3px] border-[1.5px] border-[#111111] ${
              i < filledCount ? 'bg-[#111111]' : 'bg-white'
            }`}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-[11px] font-medium text-[#525252]">
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
    </div>
  );
}

export function SpokenDrillModal({
  diary,
  vocab,
  sessionId,
  isOffline,
  activeAudioId,
  onPlaySlow,
  onStopAudio,
  onAttemptRecorded,
  onToggleReadySolo,
  onApiTelemetry,
  onGuardrailUpdate,
  onAnnounce,
  onClose,
}: SpokenDrillModalProps) {
  const [stage, setStage] = useState<
    'prompt' | 'recording' | 'evaluating' | 'result' | 'skipped' | 'noise' | 'error'
  >('prompt');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micBars, setMicBars] = useState<number[]>(() => Array(12).fill(0));
  const [isHearingSpeech, setIsHearingSpeech] = useState(false);
  const [result, setResult] = useState<PracticeEvalResponse | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [showTextMode, setShowTextMode] = useState(false);
  const [textAttempt, setTextAttempt] = useState('');

  const micSessionRef = useRef<LiveMicSession | null>(null);

  const stopTracksImmediately = () => {
    if (micSessionRef.current) {
      micSessionRef.current.destroy();
      micSessionRef.current = null;
    }
    setIsHearingSpeech(false);
    setMicBars(Array(12).fill(0));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (stage === 'recording') {
          stopTracksImmediately();
          setStage('prompt');
        } else {
          onClose();
        }
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        stopTracksImmediately();
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [stage, onClose]);

  // Release the mic on unmount only: the listener effect above re-runs on every stage change,
  // so cleaning up there would close the mic as soon as recording starts.
  useEffect(() => () => stopTracksImmediately(), []);

  const evaluateTranscript = async (transcript: string) => {
    setStage('evaluating');
    onAnnounce('Evaluating pronunciation and politeness.');
    try {
      const res = await fetch('/api/sarvam/practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          city: diary.city,
          languageName: diary.languageName,
          languageCode: diary.languageCode,
          targetNative: vocab.nativeScript,
          targetRomanized: vocab.romanized,
          targetEnglish: vocab.english,
          spokenTranscript: transcript,
          sessionId,
        }),
      });
      const data = (await res.json()) as PracticeEvalResponse & { error?: string };
      if (data.guardrailStatus) {
        onGuardrailUpdate?.(data.guardrailStatus, res.status === 429 ? 20 : undefined);
      }
      if (data.requestId) {
        onApiTelemetry?.('sarvam_prism', data, { operation: 'practice.eval' });
      }
      if (!res.ok) {
        setErrorText(data.error ?? 'Could not evaluate right now.');
        setStage('error');
        return;
      }

      setResult(data);
      setStage('result');

      onAttemptRecorded({
        id: `prac-${Date.now().toString(36)}`,
        vocabId: vocab.id,
        targetNative: vocab.nativeScript,
        targetRomanized: vocab.romanized,
        spokenTranscript: transcript,
        masteryProbability: data.masteryProbability,
        politenessProbability: data.politenessProbability,
        verdict: data.verdict,
        feedbackTip: data.feedbackTip,
        timestamp: new Date().toISOString(),
        requestId: data.requestId,
      });

      onAnnounce(`Practice scored. ${data.feedbackTip}`);
    } catch {
      setErrorText('Network issue while scoring. You can listen slow or retry.');
      setStage('error');
    }
  };

  const handleAudioBlob = async (blob: Blob, durationMs: number) => {
    if (durationMs < MIN_RECORDING_MS || blob.size < 1000) {
      setErrorText('Clip was too short — speak clearly for at least half a second.');
      setStage('noise');
      onAnnounce('Recording was too short or quiet. Try again when ready.');
      return;
    }

    setStage('evaluating');
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 18000);
    try {
      const formData = new FormData();
      formData.append('audio', blob, 'drill.wav');
      formData.append('languageCode', diary.languageCode);
      formData.append('sessionId', sessionId);

      const sttRes = await fetch('/api/sarvam/stt', {
        method: 'POST',
        body: formData,
        signal: ctrl.signal,
      });
      window.clearTimeout(timer);
      const sttData = (await sttRes.json()) as SttResponse & { error?: string };
      if (sttData.guardrailStatus) {
        onGuardrailUpdate?.(sttData.guardrailStatus, sttRes.status === 429 ? 20 : undefined);
      }
      if (sttData.requestId) {
        onApiTelemetry?.('saaras_v4', sttData, { operation: 'stt.practice' });
      }
      if (!sttRes.ok) {
        setErrorText(sttData.error ?? `STT error (HTTP ${sttRes.status})`);
        setStage('error');
        return;
      }

      const transcript = sttData.transcript?.trim() ?? '';
      if (!transcript) {
        setErrorText('No speech detected in clip — retry closer to the mic or type below.');
        setStage('noise');
        onAnnounce('Background noise affected detection. Retry when quieter.');
        return;
      }

      await evaluateTranscript(transcript);
    } catch (err) {
      window.clearTimeout(timer);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setErrorText(
        isTimeout
          ? 'Speech recognition timed out after 18s — check connection or retry.'
          : 'Could not reach speech recognition endpoint.'
      );
      setStage('error');
    }
  };

  const startRecording = async () => {
    await unlockAudioContext();
    onStopAudio();
    setErrorText(null);

    if (!isWebAudioCaptureSupported()) {
      setErrorText('Microphone capture is unavailable in this browser — type your attempt below.');
      setShowTextMode(true);
      setStage('prompt');
      return;
    }

    stopTracksImmediately();

    try {
      const session = await createLiveMicSession({
        mode: 'manual',
        maxUtteranceSec: MAX_RECORDING_SECONDS,
        onLevel: (snap) => {
          setMicBars(snap.bars);
          setIsHearingSpeech(snap.isSpeaking);
          setElapsedSec(snap.elapsedSpeechSec);
        },
        onUtterance: (blob, durationMs) => {
          stopTracksImmediately();
          void handleAudioBlob(blob, durationMs);
        },
      });
      micSessionRef.current = session;
      setElapsedSec(0);
      setStage('recording');
    } catch (err) {
      setErrorText(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission denied — allow mic or type your attempt below.'
          : 'Could not open microphone — type your attempt below.'
      );
      setShowTextMode(true);
      setStage('error');
    }
  };

  const stopRecording = () => {
    const encoded = micSessionRef.current?.stopAndEncode() ?? null;
    stopTracksImmediately();
    if (encoded) {
      void handleAudioBlob(encoded.blob, encoded.durationMs);
    } else {
      setStage('prompt');
    }
  };

  const clarityTier = (prob: number) =>
    prob >= 0.78 ? 'Clear' : prob >= 0.55 ? 'Understandable' : 'Needs practice';
  const politenessTier = (prob: number) =>
    prob >= 0.78 ? 'Respectful street fit' : prob >= 0.55 ? 'Neutral' : 'Too casual';

  const slowPlaying = activeAudioId === `drill-slow-${vocab.id}`;
  const isWarning = elapsedSec >= WARNING_RECORDING_SECONDS;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="1-Phrase spoken practice drill"
      className="safe-top safe-bottom absolute inset-0 z-40 flex flex-col bg-[#f5f5f4]"
    >
      {/* Minimal Header (Bottom Nav HIDDEN) */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#d4d4d4] bg-white px-4">
        <span className="text-[15px] font-bold text-[#111111]">
          1-Phrase Practice · ~45s
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close practice drill"
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] text-[#111111]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
        {/* Target Phrase Card */}
        <article className="flex shrink-0 flex-col gap-2.5 rounded-xl border border-[#d4d4d4] bg-white p-4">
          <div className="text-[26px] font-semibold text-[#111111]">
            <IndicText text={vocab.nativeScript} languageCode={diary.languageCode} />
          </div>
          <p className="text-[16px] font-medium text-[#525252]">{vocab.romanized}</p>
          <p className="text-[16px] font-semibold text-[#111111]">&ldquo;{vocab.english}&rdquo;</p>

          <button
            type="button"
            onClick={slowPlaying ? onStopAudio : onPlaySlow}
            aria-pressed={slowPlaying}
            className={`mt-1 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border text-[14px] font-semibold ${
              slowPlaying
                ? 'border-[#111111] bg-[#111111] text-white'
                : 'border-[#111111] bg-[#f5f5f4] text-[#111111]'
            }`}
          >
            {slowPlaying ? (
              <>
                <Square className="h-4 w-4" aria-hidden="true" />
                <span>Stop audio</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Listen Slow 0.75×</span>
              </>
            )}
          </button>
        </article>

        {/* Evaluating Placeholder */}
        {stage === 'evaluating' && (
          <div
            role="status"
            aria-live="polite"
            className="flex min-h-36 shrink-0 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#737373] bg-white p-5 text-center"
          >
            <Loader2 className="h-5 w-5 animate-spin text-[#111111]" aria-hidden="true" />
            <p className="text-[15px] font-semibold text-[#111111]">
              Checking clarity &amp; polite tone…
            </p>
            <p className="text-xs text-[#525252]">Processed live · never saved</p>
          </div>
        )}

        {/* Calibrated Result (2 Non-Color-Only 7-Segment Bars + 1 Tip) */}
        {stage === 'result' && result && (
          <section className="flex shrink-0 flex-col gap-4 rounded-xl border-2 border-[#111111] bg-white p-4">
            <SevenSegmentMeter
              label="Clarity / Intelligibility"
              probability={result.masteryProbability}
              tierLabel={clarityTier(result.masteryProbability)}
              lowLabel="Needs practice"
              highLabel="Clear"
            />
            <SevenSegmentMeter
              label="Politeness / Register"
              probability={result.politenessProbability}
              tierLabel={politenessTier(result.politenessProbability)}
              lowLabel="Too casual"
              highLabel="Respectful fit"
            />
            <div className="rounded-lg border border-[#d4d4d4] bg-[#f5f5f4] p-3 text-[14px] leading-snug text-[#111111]">
              <strong>1 Tip: </strong>
              {result.feedbackTip}
            </div>
            <button
              type="button"
              onClick={() => onToggleReadySolo(vocab.id)}
              className="inline-flex min-h-12 w-full items-center justify-center gap-1.5 rounded-xl border border-[#111111] bg-[#ebebea] text-[13px] font-bold text-[#111111]"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>{vocab.readySolo ? 'Marked Ready solo' : 'Mark Ready solo'}</span>
            </button>
          </section>
        )}

        {/* Honest Noise Disclosure */}
        {stage === 'noise' && (
          <div className="pattern-warn flex shrink-0 items-start gap-2.5 rounded-xl p-4 text-[14px] text-[#111111]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-bold">Background noise affected detection</p>
              <p className="mt-0.5 text-[13px] text-[#525252]">
                {errorText ??
                  'Retry when quieter, type your attempt below, or skip the mic with zero penalty.'}
              </p>
            </div>
          </div>
        )}

        {/* Calm Quiet-Room Skip Confirmation */}
        {stage === 'skipped' && (
          <div className="shrink-0 rounded-xl border border-dashed border-[#737373] bg-white p-4 text-[14px] text-[#111111]">
            <p className="font-semibold">Reviewed by listening — zero penalty.</p>
            <p className="mt-1 text-xs text-[#525252]">
              You can practice aloud anytime in a quieter spot.
            </p>
          </div>
        )}

        {/* Error Fallback */}
        {stage === 'error' && (
          <div className="pattern-warn shrink-0 rounded-xl p-4 text-[14px] text-[#111111]">
            <p className="font-semibold">{errorText ?? 'Could not score this attempt.'}</p>
          </div>
        )}

        {/* Optional Desk Text Attempt Fallback */}
        {showTextMode && stage !== 'evaluating' && stage !== 'recording' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!textAttempt.trim()) return;
              void evaluateTranscript(textAttempt.trim());
            }}
            className="flex shrink-0 flex-col gap-2 rounded-xl border border-[#d4d4d4] bg-white p-3"
          >
            <label htmlFor="drill-text-input" className="text-xs font-bold text-[#525252]">
              Type what you would say (muted / desk test)
            </label>
            <div className="flex gap-2">
              <input
                id="drill-text-input"
                type="text"
                value={textAttempt}
                onChange={(e) => setTextAttempt(e.target.value)}
                placeholder={vocab.romanized}
                className="min-h-12 min-w-0 flex-1 rounded-xl border border-[#d4d4d4] bg-white px-3 text-[16px] text-[#111111]"
              />
              <button
                type="submit"
                disabled={!textAttempt.trim() || isOffline}
                className="min-h-12 shrink-0 rounded-xl border-2 border-[#111111] bg-[#111111] px-4 text-xs font-bold text-white disabled:opacity-50"
              >
                Check
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Bottom Controls */}
      <footer className="flex shrink-0 flex-col gap-2 border-t border-[#d4d4d4] bg-white px-4 py-3">
        {(stage === 'prompt' || stage === 'recording' || stage === 'evaluating') && (
          <LiveMicMeter
            compact
            state={
              stage === 'evaluating'
                ? 'processing'
                : stage === 'recording'
                  ? isHearingSpeech
                    ? 'hearing_speech'
                    : 'listening_quiet'
                  : 'off'
            }
            bars={micBars}
            statusLabel={
              stage === 'evaluating'
                ? 'Checking clarity & polite tone…'
                : stage === 'recording'
                  ? isHearingSpeech
                    ? 'Hearing your voice…'
                    : 'Mic ON — speak phrase now'
                  : 'Mic OFF'
            }
            subLabel={
              stage === 'recording'
                ? 'Processed live · never saved'
                : stage === 'evaluating'
                  ? 'Checking clarity & polite tone…'
                  : 'Tap button below to practice'
            }
            elapsedText={
              stage === 'recording'
                ? isWarning
                  ? `${Math.max(1, Math.ceil(MAX_RECORDING_SECONDS - elapsedSec))}s left`
                  : `${formatElapsed(elapsedSec)} / 0:20`
                : undefined
            }
          />
        )}

        {stage === 'result' ? (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setStage('prompt');
              }}
              className="inline-flex min-h-14 items-center justify-center gap-1.5 rounded-xl border border-[#111111] bg-white text-[15px] font-semibold text-[#111111]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Try Again</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-14 rounded-xl border-2 border-[#111111] bg-[#111111] text-[15px] font-bold text-white"
            >
              Done
            </button>
          </div>
        ) : stage === 'recording' ? (
          <button
            type="button"
            onClick={stopRecording}
            className={`flex min-h-14 w-full flex-col items-center justify-center rounded-xl px-4 text-white ${
              isWarning
                ? 'border-2 border-dashed border-red-200 bg-red-600'
                : 'border-2 border-emerald-800 bg-emerald-700'
            }`}
          >
            <span className="inline-flex items-center gap-2 text-[15px] font-bold">
              <Square className="h-4 w-4" aria-hidden="true" />
              <span>Stop &amp; Check</span>
            </span>
            <span className="text-xs opacity-95">
              {isWarning
                ? `${Math.max(1, Math.ceil(MAX_RECORDING_SECONDS - elapsedSec))}s left — tap to finish`
                : isHearingSpeech
                  ? `Voice detected · ${formatElapsed(elapsedSec)} / 0:20`
                  : `Listening · ${formatElapsed(elapsedSec)} / 0:20`}
            </span>
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={isOffline || stage === 'evaluating'}
              onClick={() => void startRecording()}
              className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-[#111111] bg-[#111111] px-4 text-[15px] font-bold text-white disabled:opacity-50"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>Tap to Speak (max 20s)</span>
            </button>
            <p className="text-center text-[11px] font-medium text-[#525252]">
              Processed live · never saved
            </p>
            <div className="grid grid-cols-[1fr_48px] gap-2">
              <button
                type="button"
                onClick={() => setStage('skipped')}
                className="min-h-12 rounded-xl border border-[#d4d4d4] bg-[#f5f5f4] text-[14px] font-semibold text-[#111111]"
              >
                Listen only / Skip mic
              </button>
              <button
                type="button"
                onClick={() => setShowTextMode((prev) => !prev)}
                aria-label="Toggle text practice input"
                aria-pressed={showTextMode}
                className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border ${
                  showTextMode
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#d4d4d4] bg-white text-[#111111]'
                }`}
              >
                <Keyboard className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </footer>
    </div>
  );
}
