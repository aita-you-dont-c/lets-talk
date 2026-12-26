export const MAX_RECORDING_SECONDS = 20;
export const WARNING_RECORDING_SECONDS = 17;
export const MIN_RECORDING_MS = 400;
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

export interface SupportedMimeInfo {
  mimeType: string;
  extension: string;
}

export interface CachedClientAudio {
  audioBase64: string;
  mimeType: string;
  modelLabel?: string;
}

const MIME_CANDIDATES: SupportedMimeInfo[] = [
  { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
  { mimeType: 'audio/webm', extension: 'webm' },
  { mimeType: 'audio/mp4;codecs=mp4a.40.2', extension: 'mp4' },
  { mimeType: 'audio/mp4', extension: 'mp4' },
  { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' },
];

export function isMediaRecorderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function' &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function detectSupportedMimeType(): SupportedMimeInfo {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: 'audio/webm', extension: 'webm' };
  }

  for (const candidate of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // Continue checking fallback candidates
    }
  }

  return { mimeType: '', extension: 'webm' };
}

let sharedAudioContext: AudioContext | null = null;
let activePlaybackHandle: PlayableAudioHandle | null = null;

// Client-side TTS cache keyed by (text, languageCode, pace, mode) so replays are <250ms at 0 credits
const MAX_CLIENT_AUDIO_CACHE = 80;
const clientAudioCache = new Map<string, CachedClientAudio>();

export function buildClientAudioCacheKey(
  text: string,
  languageCode: string,
  pace: number,
  mode: 'live' | 'expressive' = 'live'
): string {
  return `${languageCode}|${mode}|${pace.toFixed(2)}|${text.trim()}`;
}

export function getCachedClientAudio(key: string): CachedClientAudio | undefined {
  return clientAudioCache.get(key);
}

export function hasCachedClientAudio(key: string): boolean {
  return clientAudioCache.has(key);
}

export function setCachedClientAudio(key: string, entry: CachedClientAudio): void {
  if (!entry.audioBase64 || entry.audioBase64.trim().length === 0) return;
  if (clientAudioCache.has(key)) {
    clientAudioCache.delete(key);
  } else if (clientAudioCache.size >= MAX_CLIENT_AUDIO_CACHE) {
    const oldestKey = clientAudioCache.keys().next().value;
    if (oldestKey) clientAudioCache.delete(oldestKey);
  }
  clientAudioCache.set(key, entry);
}

export async function unlockAudioContext(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!sharedAudioContext) {
      sharedAudioContext = new AudioCtx();
    }

    if (sharedAudioContext.state === 'suspended') {
      await sharedAudioContext.resume();
    }

    // Play a 1-sample silent buffer to unlock iOS Safari audio output on first user gesture
    const buffer = sharedAudioContext.createBuffer(1, 1, 22050);
    const source = sharedAudioContext.createBufferSource();
    source.buffer = buffer;
    source.connect(sharedAudioContext.destination);
    source.start(0);
  } catch {
    // Non-fatal: browser may not support or allow AudioContext yet
  }
}

export interface PlayableAudioHandle extends Promise<void> {
  stop: () => void;
}

export function stopActiveAudio(): void {
  if (activePlaybackHandle) {
    const current = activePlaybackHandle;
    activePlaybackHandle = null;
    current.stop();
  }
}

function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.includes(',') ? base64.split(',')[1] : base64;
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function playBase64Audio(
  base64: string,
  mimeType = 'audio/wav'
): PlayableAudioHandle {
  let stopFn: () => void = () => {};

  const promise = new Promise<void>((resolve) => {
    if (typeof window === 'undefined' || !base64 || base64.trim().length === 0) {
      resolve();
      return;
    }

    let audio: HTMLAudioElement | null = null;
    let objectUrl: string | null = null;
    let settled = false;

    const cleanup = () => {
      if (settled) return;
      settled = true;
      if (audio) {
        audio.onended = null;
        audio.onerror = null;
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {
          // Ignore pause errors
        }
        audio = null;
      }
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore revoke errors
        }
        objectUrl = null;
      }
      resolve();
    };

    stopFn = cleanup;

    try {
      const bytes = base64ToUint8Array(base64);
      if (bytes.byteLength === 0) {
        cleanup();
        return;
      }

      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
      objectUrl = URL.createObjectURL(blob);
      audio = new Audio(objectUrl);
      (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;

      audio.onended = cleanup;
      audio.onerror = cleanup;

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          cleanup();
        });
      }
    } catch {
      cleanup();
    }
  });

  return Object.assign(promise, {
    stop: () => stopFn(),
  });
}

/**
 * Plays audio on a single active channel, immediately stopping any previous clip
 * so two phrases never overlap in street conditions.
 */
export function playSingleChannelAudio(
  base64: string,
  mimeType = 'audio/wav'
): PlayableAudioHandle {
  stopActiveAudio();
  const handle = playBase64Audio(base64, mimeType);
  activePlaybackHandle = handle;
  handle.finally(() => {
    if (activePlaybackHandle === handle) {
      activePlaybackHandle = null;
    }
  });
  return handle;
}
