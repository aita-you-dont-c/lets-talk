'use client';

import { useEffect } from 'react';

/** Everything this visit has loaded from our own server, for the service worker to keep. */
function loadedFiles(): string[] {
  return performance
    .getEntriesByType('resource')
    .map((entry) => new URL(entry.name, window.location.href))
    .filter((url) => url.origin === window.location.origin)
    .map((url) => url.pathname + url.search);
}

async function install(): Promise<void> {
  try {
    const firstVisit = !navigator.serviceWorker.controller;
    await navigator.serviceWorker.register('/sw.js');
    if (!firstVisit) return;
    const { active } = await navigator.serviceWorker.ready;
    active?.postMessage({ type: 'keep', page: window.location.pathname, files: loadedFiles() });
  } catch {
    // Private windows and some in-app browsers refuse. The app works the same, just not offline.
  }
}

/** Lets the app open without a signal, and be added to the home screen. Draws nothing. */
export function Installer(): null {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    if (document.readyState === 'complete') {
      void install();
      return;
    }
    const onLoad = () => void install();
    window.addEventListener('load', onLoad, { once: true });
    return () => window.removeEventListener('load', onLoad);
  }, []);
  return null;
}
