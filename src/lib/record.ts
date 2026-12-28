'use client';

import { micFailure, rememberMicAllowed } from '@/lib/mic';
import { createLiveMicSession, type LiveMicSession } from '@/lib/vadRecorder';

/* Records one line said by the user, for Practise. The sound is handed over once and kept nowhere. */

const QUIET_MS = 8_000;
const LONGEST_SEC = 15;

export type Recorded =
  | { ok: true; audio: Blob }
  /** quiet: nobody spoke. stopped: the screen closed or went out of sight. */
  | { ok: false; why: 'quiet' | 'stopped' | 'refused' | 'none' };

export interface LineRecording {
  result: Promise<Recorded>;
  /** The user says they are done. Whatever was said so far is used. */
  finish: () => void;
}

export function recordLine({ signal, onListening }: { signal: AbortSignal; onListening: () => void }): LineRecording {
  let session: LiveMicSession | null = null;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  let settle: (recorded: Recorded) => void = () => {};

  const stop = () => settle({ ok: false, why: 'stopped' });
  const onHidden = () => {
    // The browser's own question can cover the page, so this only counts once we are listening.
    if (session && document.visibilityState === 'hidden') stop();
  };

  const result = new Promise<Recorded>((resolve) => {
    settle = (recorded) => {
      if (done) return;
      done = true;
      clearTimeout(quiet);
      signal.removeEventListener('abort', stop);
      document.removeEventListener('visibilitychange', onHidden);
      session?.destroy();
      resolve(recorded);
    };
  });

  signal.addEventListener('abort', stop, { once: true });
  document.addEventListener('visibilitychange', onHidden);
  if (signal.aborted) stop();
  else {
    createLiveMicSession({
      mode: 'hands_free',
      maxUtteranceSec: LONGEST_SEC,
      onSpeechStart: () => clearTimeout(quiet),
      onUtterance: (audio) => settle({ ok: true, audio }),
    }).then(
      (opened) => {
        rememberMicAllowed();
        if (done) return opened.destroy();
        session = opened;
        quiet = setTimeout(() => settle({ ok: false, why: 'quiet' }), QUIET_MS);
        onListening();
      },
      (error: unknown) => settle({ ok: false, why: micFailure(error) })
    );
  }

  return {
    result,
    finish: () => {
      session?.flushNow(); // calls onUtterance at once if anything was said
      settle({ ok: false, why: session ? 'quiet' : 'stopped' });
    },
  };
}
