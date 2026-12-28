'use client';

import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

/*
 * Screen addresses. Every screen is one page to the server, so moving between them needs no network,
 * and the phone's own Back gesture works. history.state.stack holds the addresses behind this one.
 */
export const BASE = '';

export type Path = `/${string}`;
type Trail = { stack?: string[]; layer?: boolean };

const listeners = new Set<() => void>();
const trail = (): Trail => (window.history.state as Trail | null) ?? {};
const stack = () => trail().stack ?? [];

export function currentPath(): Path {
  let path = window.location.pathname;
  if (path.startsWith(BASE)) path = path.slice(BASE.length);
  path = path.replace(/\/+$/, '');
  return (path || '/') as Path;
}

/** The screen just before this one, if there was one. */
export const cameFrom = (): string | undefined => stack().at(-1);

const href = (path: Path) => (BASE + path).replace(/(.)\/$/, '$1');
const notify = () => listeners.forEach((fn) => fn());

function show(change: () => void, to: Path) {
  const screens = [currentPath(), to];
  const morph =
    screens.some((p) => p === '/') &&
    screens.some((p) => /^\/talk\/[^/]+$/.test(p)) &&
    typeof document.startViewTransition === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (morph) {
    document.startViewTransition(() => {
      change();
      flushSync(notify);
    });
  } else {
    change();
    notify();
  }
}

const activeLayerCleanups = new Set<() => void>();
const detachLayers = () => {
  for (const cleanup of [...activeLayerCleanups]) cleanup();
};

export function go(path: Path): void {
  if (path === currentPath()) return;
  const behind = [...stack(), currentPath()].slice(-60);
  show(() => window.history.pushState({ stack: behind }, '', href(path)), path);
}

export function replace(path: Path): void {
  detachLayers();
  show(() => window.history.replaceState({ stack: stack() }, '', href(path)), path);
}

/** Replaces the current entry AND clears the back-stack (e.g. after onboarding or Delete everything). */
export function reset(path: Path): void {
  detachLayers();
  show(() => window.history.replaceState({ stack: [] }, '', href(path)), path);
}

/** Goes to a screen that comes before this one: back through history if it is there, otherwise in place. */
export function backTo(path: Path): void {
  const behind = stack();
  const at = behind.lastIndexOf(path);
  if (at < 0) replace(path);
  else window.history.go(at - behind.length);
}

/** A sheet over the screen. The phone's Back closes it first. Returns a function that closes it. */
export function openLayer(onClose: () => void): () => void {
  window.history.pushState({ stack: [...stack(), currentPath()], layer: true }, '');
  let open = true;
  const detach = () => {
    if (!open) return;
    open = false;
    window.removeEventListener('popstate', onPop);
    activeLayerCleanups.delete(detach);
  };
  const onPop = () => {
    if (!open) return;
    detach();
    onClose();
  };
  activeLayerCleanups.add(detach);
  window.addEventListener('popstate', onPop);
  return () => {
    if (open && trail().layer) window.history.back();
    else detach();
  };
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  window.addEventListener('popstate', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('popstate', fn);
  };
}

export function usePath(): Path {
  return useSyncExternalStore(subscribe, currentPath, () => '/' as Path);
}
