'use client';

/* One clip at a time, through one audio element. */

export interface Clip {
  audioBase64: string;
  mimeType?: string;
}

const MAX_CLIPS = 80;
const clips = new Map<string, Clip>();

export const clipKey = (text: string, languageCode: string, pace: number, mode: string) =>
  [text.trim(), languageCode, pace, mode].join('|');

export function savedClip(key: string): Clip | undefined {
  const clip = clips.get(key);
  if (clip) {
    clips.delete(key); // the ones played lately are kept longest
    clips.set(key, clip);
  }
  return clip;
}

export function saveClip(key: string, clip: Clip): void {
  clips.set(key, clip);
  if (clips.size > MAX_CLIPS) clips.delete(clips.keys().next().value!);
}

/** A hundredth of a second of nothing. */
const SILENCE =
  'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

let player: HTMLAudioElement | null = null;
let unlocked = false;
let stopPlaying: (() => void) | null = null;

const thePlayer = () => {
  player ??= new Audio();
  return player;
};

/**
 * Safari plays sound only from an element that a tap has started. Our clips arrive after a wait, long
 * after the tap, so a tap starts this one with silence and every clip then goes through it.
 */
export function unlockAudio(): void {
  if (unlocked || stopPlaying) return;
  const audio = thePlayer();
  audio.src = SILENCE;
  audio.play().then(
    () => (unlocked = true),
    () => undefined
  );
}

export function stopActiveAudio(): void {
  stopPlaying?.();
}

const toBlob = ({ audioBase64, mimeType = 'audio/wav' }: Clip) => {
  const binary = atob(audioBase64.slice(audioBase64.indexOf(',') + 1));
  return new Blob([Uint8Array.from(binary, (c) => c.charCodeAt(0))], { type: mimeType });
};

/** Plays a clip, stopping whatever was playing. False if the phone would not play it. */
export function playClip(clip: Clip, signal?: AbortSignal): Promise<boolean> {
  stopActiveAudio();
  return new Promise((resolve) => {
    const audio = thePlayer();
    let url = '';
    const finish = (played: boolean) => {
      if (stopPlaying !== stop) return;
      stopPlaying = null;
      signal?.removeEventListener('abort', stop);
      audio.onended = audio.onerror = null;
      audio.pause();
      if (url) URL.revokeObjectURL(url);
      resolve(played);
    };
    const stop = () => finish(true);
    stopPlaying = stop;
    signal?.addEventListener('abort', stop, { once: true });
    try {
      url = URL.createObjectURL(toBlob(clip));
      audio.onended = stop;
      audio.onerror = () => finish(false);
      audio.src = url;
      audio.play().then(
        () => (unlocked = true),
        () => finish(false)
      );
    } catch {
      finish(false);
    }
  });
}
