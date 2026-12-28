'use client';

/* Asking for the microphone at the moment it is needed. */

export type MicAnswer = 'ready' | 'ask' | 'refused' | 'none';

let allowedThisVisit = false;
export const rememberMicAllowed = () => {
  allowedThisVisit = true;
};

export async function micState(): Promise<MicAnswer> {
  if (typeof navigator.mediaDevices?.getUserMedia !== 'function') return 'none';
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    if (state === 'denied') return 'refused';
    if (state === 'granted') return 'ready';
  } catch {
    // Some browsers can't say. Then ask, unless it already worked on this visit.
  }
  return allowedThisVisit ? 'ready' : 'ask';
}

export function micFailure(error: unknown): 'refused' | 'none' {
  const name = error instanceof DOMException ? error.name : '';
  return name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError' ? 'none' : 'refused';
}
