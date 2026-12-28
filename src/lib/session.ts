export const SESSION_KEY = 'lets_talk_session_id_v1';

/** Marks one browser's calls, for the cap on each session. It says nothing about who is using it. */
export function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  const next = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    const existing = window.localStorage.getItem(SESSION_KEY);
    if (existing && existing.length > 4) return existing;
    window.localStorage.setItem(SESSION_KEY, next);
  } catch {
    // Private browsing: a new one each time.
  }
  return next;
}
