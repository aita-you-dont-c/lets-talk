export const MAX_RECORDING_SECONDS = 20;
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;

export interface SupportedMimeInfo {
  mimeType: string;
  extension: string;
}

const MIME_CANDIDATES: SupportedMimeInfo[] = [
  { mimeType: 'audio/mp4', extension: 'mp4' },
  { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
  { mimeType: 'audio/webm', extension: 'webm' },
  { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' },
];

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

  return { mimeType: 'audio/webm', extension: 'webm' };
}

let sharedAudioContext: AudioContext | null = null;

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
