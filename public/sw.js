/*
 * Lets Sartha open without a signal. Hand-written, no build step.
 *
 * - /_next/static/ (code, styles, fonts) and /icons/: from the cache first. Next puts a hash in each
 *   name, so a saved file is never out of date. After changing an icon, raise VERSION.
 * - Opening any screen: from the network, or the saved page if that fails or is slow. Every screen is
 *   the same page to the server, so one saved copy, under one key, serves every address.
 * - Everything else, /api/ above all, is left alone.
 */
const VERSION = 'v1';
const FILES = `sartha-files-${VERSION}`;
const PAGE = `sartha-page-${VERSION}`;
const PAGE_KEY = '/__sartha_page';
/** Only Sartha's own page links to this, so no other page on this address is saved in its place. */
const PAGE_MARK = '/manifest.webmanifest';

// A page can take longer than this to compile on a developer's machine, so there only a failure counts.
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(self.location.hostname);
const WAIT_MS = LOCAL ? 60_000 : 4_000;

const isFile = (path) => path.startsWith('/_next/static/') || path.startsWith('/icons/');

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('sartha-') && name !== FILES && name !== PAGE) await caches.delete(name);
      }
      await self.clients.claim();
    })()
  );
});

/** A complete answer from our own server: not an error, a redirect or part of a file. */
const isGood = (response) => response.status === 200 && response.type === 'basic' && !response.redirected;

async function fileFirst(request) {
  const cache = await caches.open(FILES);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  // `next dev` reuses names, and says so by not marking its files immutable.
  const fixed = new URL(request.url).pathname.startsWith('/icons/') || /immutable/.test(response.headers.get('cache-control') ?? '');
  if (isGood(response) && fixed) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

/** Saves the page once the files it names are saved too, so a saved page can always start. */
async function keepPage(response) {
  if (!isGood(response) || !/^text\/html/.test(response.headers.get('content-type') ?? '')) return;
  const html = await response.clone().text();
  if (!html.includes(PAGE_MARK)) return;
  const names = new Set((html.match(/\/_next\/static\/[^"'\\\s<>()]+/g) ?? []).map((name) => name.replaceAll('&amp;', '&')));
  const files = await Promise.all([...names].map((name) => fileFirst(new Request(name))));
  if (files.every((file) => file.ok)) await (await caches.open(PAGE)).put(PAGE_KEY, response);
}

const savedPage = async () => (await caches.open(PAGE)).match(PAGE_KEY);

async function openScreen(event) {
  const network = fetch(event.request);
  event.waitUntil(network.then((response) => keepPage(response.clone())).catch(() => {}));

  let timer;
  const slow = new Promise((resolve) => {
    timer = setTimeout(resolve, WAIT_MS);
  });
  const first = await Promise.race([network.catch(() => undefined), slow]);
  clearTimeout(timer);
  if (first && first.status < 500) return first;
  // Failed, slow, or the server is down. With nothing saved, whatever the network gives is all there is.
  return (await savedPage()) ?? network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (isFile(url.pathname)) event.respondWith(fileFirst(request));
  // An address ending in a file name, such as /fonts/OFL.txt, is a document and not a screen.
  else if (request.mode === 'navigate' && !/\.[^/]+$/.test(url.pathname)) event.respondWith(openScreen(event));
});

/** The first visit loads before this worker exists. The page then says what it used (see Installer.tsx). */
self.addEventListener('message', (event) => {
  const { type, page, files } = event.data ?? {};
  if (type !== 'keep' || typeof page !== 'string' || !Array.isArray(files)) return;
  const ours = files.filter((name) => typeof name === 'string' && isFile(name));
  event.waitUntil(
    Promise.allSettled([fetch(page).then(keepPage), ...ours.map((name) => fileFirst(new Request(name)))])
  );
});
