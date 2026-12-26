import type { LanguageCode } from '@/types';
import { MAX_AUDIO_BYTES } from './audio';

export const TARGET_WAV_SAMPLE_RATE = 16000;
export const DEFAULT_SILENCE_MS = 1150;
export const DEFAULT_MIN_SPEECH_MS = 450;
export const DEFAULT_MAX_UTTERANCE_SEC = 18;
export const PRE_SPEECH_BUFFER_MS = 500;

export interface MicLevelSnapshot {
  rms: number;
  /** 12 normalized bar heights (0..1) for live waveform visualization */
  bars: number[];
  isSpeaking: boolean;
  elapsedSpeechSec: number;
  noiseFloor: number;
}

export interface LiveMicSessionOptions {
  mode: 'hands_free' | 'manual';
  silenceMs?: number;
  minSpeechMs?: number;
  maxUtteranceSec?: number;
  onLevel?: (snapshot: MicLevelSnapshot) => void;
  onSpeechStart?: () => void;
  onUtterance?: (blob: Blob, durationMs: number, hitMaxLimit: boolean) => void;
  onError?: (message: string) => void;
}

export interface LiveMicSession {
  /** Immediately flush current spoken audio as a WAV utterance */
  flushNow: () => void;
  /** Pause/resume capture (used during TTS playback to prevent acoustic echo loops) */
  setPaused: (paused: boolean) => void;
  /** Stop manual capture and return encoded WAV blob + duration */
  stopAndEncode: () => { blob: Blob; durationMs: number } | null;
  /** Release microphone tracks and AudioContext immediately (<50ms) */
  destroy: () => void;
}

export function isWebAudioCaptureSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Boolean(
    navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      AudioCtx
  );
}

export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.min(1, Math.sqrt(sumSq / samples.length));
}

export function downsampleTo16kHz(
  samples: Float32Array,
  inputSampleRate: number,
  targetRate = TARGET_WAV_SAMPLE_RATE
): Float32Array {
  if (samples.length === 0) return new Float32Array(0);
  if (inputSampleRate <= 0 || inputSampleRate === targetRate) {
    return samples;
  }

  const ratio = inputSampleRate / targetRate;
  const newLength = Math.max(1, Math.floor(samples.length / ratio));
  const result = new Float32Array(newLength);

  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < newLength) {
    const nextOffsetBuffer = Math.min(
      samples.length,
      Math.round((offsetResult + 1) * ratio)
    );
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i += 1) {
      accum += samples[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }

  return result;
}

export function concatFloat32Chunks(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const merged = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

export function encodePcmToWavBytes(
  samples: Float32Array,
  sampleRate = TARGET_WAV_SAMPLE_RATE
): Uint8Array {
  const maxSamples = Math.floor((MAX_AUDIO_BYTES - 44) / 2);
  const clampedLength = Math.min(samples.length, maxSamples);
  const dataSize = clampedLength * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, 1, true); // NumChannels = Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let byteOffset = 44;
  for (let i = 0; i < clampedLength; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(byteOffset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    byteOffset += 2;
  }

  return new Uint8Array(buffer);
}

export function encodeMonoWav16kHz(
  chunks: Float32Array[],
  inputSampleRate: number
): Blob {
  const merged = concatFloat32Chunks(chunks);
  const downsampled = downsampleTo16kHz(merged, inputSampleRate, TARGET_WAV_SAMPLE_RATE);
  const wavBytes = encodePcmToWavBytes(downsampled, TARGET_WAV_SAMPLE_RATE);
  return new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
}

/**
 * Routes an auto-detected language from Saaras v4 (`language_code: "unknown"`)
 * into either `'local'` (translate to English for the learner) or `'user'`
 * (translate into polite local street language for the counterpart).
 */
export function resolveSpeakerFromDetectedLanguage(
  detectedLanguageCode: string | undefined,
  diaryLanguageCode: LanguageCode
): 'user' | 'local' {
  if (!detectedLanguageCode) return 'user';
  const detectedPrimary = detectedLanguageCode.trim().toLowerCase().split('-')[0];
  const targetPrimary = diaryLanguageCode.trim().toLowerCase().split('-')[0];
  if (!detectedPrimary || detectedPrimary === 'unknown' || detectedPrimary === 'auto') {
    return 'user';
  }
  return detectedPrimary === targetPrimary ? 'local' : 'user';
}

function buildWaveformBars(analyser: AnalyserNode, fallbackRms: number): number[] {
  const bins = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(bins);
  const barCount = 12;
  const usableBins = Math.min(bins.length, 48);
  const step = Math.max(1, Math.floor(usableBins / barCount));
  const bars: number[] = [];

  for (let i = 0; i < barCount; i += 1) {
    let sum = 0;
    for (let j = 0; j < step; j += 1) {
      sum += bins[i * step + j] ?? 0;
    }
    const freqNorm = sum / (step * 255);
    const boosted = Math.min(1, Math.max(freqNorm * 1.45, fallbackRms * 3.8));
    bars.push(Number(boosted.toFixed(3)));
  }

  return bars;
}

export async function createLiveMicSession(
  options: LiveMicSessionOptions
): Promise<LiveMicSession> {
  if (!isWebAudioCaptureSupported()) {
    throw new Error('Microphone audio capture is not supported in this browser.');
  }

  const silenceMs = options.silenceMs ?? DEFAULT_SILENCE_MS;
  const minSpeechMs = options.minSpeechMs ?? DEFAULT_MIN_SPEECH_MS;
  const maxUtteranceSec = options.maxUtteranceSec ?? DEFAULT_MAX_UTTERANCE_SEC;

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  const inputSampleRate = audioCtx.sampleRate || 48000;
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.55;

  // ScriptProcessorNode works reliably across iOS Safari, Android Chrome, and Desktop without external Worklet files
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0;

  source.connect(analyser);
  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(audioCtx.destination);

  const preSpeechMaxChunks = Math.max(
    2,
    Math.ceil(((PRE_SPEECH_BUFFER_MS / 1000) * inputSampleRate) / 4096)
  );

  let destroyed = false;
  let paused = false;
  let speaking = options.mode === 'manual';
  let speechStartAt = options.mode === 'manual' ? Date.now() : 0;
  let lastVoiceAt = options.mode === 'manual' ? Date.now() : 0;
  let consecutiveVoiceFrames = 0;
  let noiseFloor = 0.012;
  let calibrationFrames = 0;
  let lastLevelEmitAt = 0;

  let preSpeechChunks: Float32Array[] = [];
  let utteranceChunks: Float32Array[] = [];

  const resetUtteranceBuffers = () => {
    utteranceChunks = [];
    preSpeechChunks = [];
    consecutiveVoiceFrames = 0;
    if (options.mode === 'hands_free') {
      speaking = false;
      speechStartAt = 0;
      lastVoiceAt = 0;
    }
  };

  const emitUtterance = (hitMaxLimit: boolean) => {
    if (destroyed || utteranceChunks.length === 0) return;
    const durationMs = speechStartAt > 0 ? Date.now() - speechStartAt : 0;
    const chunksCopy = utteranceChunks;
    resetUtteranceBuffers();

    if (durationMs < minSpeechMs && !hitMaxLimit) {
      return;
    }

    const blob = encodeMonoWav16kHz(chunksCopy, inputSampleRate);
    options.onUtterance?.(blob, durationMs, hitMaxLimit);
  };

  processor.onaudioprocess = (event) => {
    if (destroyed) return;
    const input = event.inputBuffer.getChannelData(0);
    const frameCopy = new Float32Array(input.length);
    frameCopy.set(input);
    const now = Date.now();
    const rms = computeRmsLevel(frameCopy);

    if (paused) {
      if (now - lastLevelEmitAt >= 60) {
        lastLevelEmitAt = now;
        options.onLevel?.({
          rms: 0,
          bars: Array(12).fill(0),
          isSpeaking: false,
          elapsedSpeechSec: 0,
          noiseFloor,
        });
      }
      return;
    }

    if (options.mode === 'manual') {
      utteranceChunks.push(frameCopy);
      const elapsedSec = (now - speechStartAt) / 1000;
      if (now - lastLevelEmitAt >= 45) {
        lastLevelEmitAt = now;
        options.onLevel?.({
          rms,
          bars: buildWaveformBars(analyser, rms),
          isSpeaking: rms > 0.014,
          elapsedSpeechSec: elapsedSec,
          noiseFloor,
        });
      }
      if (elapsedSec >= maxUtteranceSec) {
        emitUtterance(true);
      }
      return;
    }

    // Hands-free adaptive VAD
    if (!speaking) {
      // Gently adapt ambient noise floor during silence
      if (calibrationFrames < 6) {
        noiseFloor = calibrationFrames === 0 ? rms : noiseFloor * 0.7 + rms * 0.3;
        calibrationFrames += 1;
      } else if (rms < noiseFloor * 1.6) {
        noiseFloor = noiseFloor * 0.96 + rms * 0.04;
      }

      preSpeechChunks.push(frameCopy);
      if (preSpeechChunks.length > preSpeechMaxChunks) {
        preSpeechChunks.shift();
      }

      const startThreshold = Math.min(0.065, Math.max(0.018, noiseFloor * 2.6 + 0.008));
      if (rms >= startThreshold) {
        consecutiveVoiceFrames += 1;
        if (consecutiveVoiceFrames >= 2) {
          speaking = true;
          speechStartAt = now - PRE_SPEECH_BUFFER_MS * 0.5;
          lastVoiceAt = now;
          utteranceChunks = [...preSpeechChunks];
          preSpeechChunks = [];
          options.onSpeechStart?.();
        }
      } else {
        consecutiveVoiceFrames = 0;
      }
    } else {
      utteranceChunks.push(frameCopy);
      const continueThreshold = Math.min(0.045, Math.max(0.013, noiseFloor * 1.9 + 0.005));
      if (rms >= continueThreshold) {
        lastVoiceAt = now;
      }

      const elapsedSec = (now - speechStartAt) / 1000;
      const silenceElapsed = now - lastVoiceAt;

      if (elapsedSec >= maxUtteranceSec) {
        emitUtterance(true);
      } else if (silenceElapsed >= silenceMs) {
        emitUtterance(false);
      }
    }

    if (now - lastLevelEmitAt >= 45) {
      lastLevelEmitAt = now;
      options.onLevel?.({
        rms,
        bars: buildWaveformBars(analyser, rms),
        isSpeaking: speaking,
        elapsedSpeechSec: speaking && speechStartAt > 0 ? (now - speechStartAt) / 1000 : 0,
        noiseFloor,
      });
    }
  };

  return {
    flushNow: () => {
      if (destroyed || paused) return;
      if (utteranceChunks.length > 0) {
        emitUtterance(true);
      }
    },
    setPaused: (nextPaused: boolean) => {
      paused = nextPaused;
      if (nextPaused) {
        resetUtteranceBuffers();
      }
    },
    stopAndEncode: () => {
      if (destroyed) return null;
      const durationMs = speechStartAt > 0 ? Date.now() - speechStartAt : 0;
      const chunksCopy = utteranceChunks;
      resetUtteranceBuffers();
      if (chunksCopy.length === 0) return null;
      return {
        blob: encodeMonoWav16kHz(chunksCopy, inputSampleRate),
        durationMs,
      };
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      paused = true;
      processor.onaudioprocess = null;
      try {
        source.disconnect();
        analyser.disconnect();
        processor.disconnect();
        silentGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      void audioCtx.close().catch(() => {});
      resetUtteranceBuffers();
    },
  };
}
