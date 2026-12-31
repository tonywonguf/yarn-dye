// Offline cache. The build fills in the version and the file list.
const VERSION = '__VERSION__';
const FILES = __FILES__;
// The files of the yarn preview. They come in when the user opens it for the first time, and then it works offline.
const LATER = __LATER__;
const LIMIT = 20000; // ms for one of them. A download that stops must not hold a new version, or the next opening
const OPENED = '/__later'; // in the cache when the user opened it: the next version brings its files at once
const CACHE = `yarn-dye-${VERSION}`;
// In the cache of each version that took over: a number that gets higher with each one.
const MARK = '/__in-use';
const KEEP = 2;

async function whole(c) {
  const there = (await c.keys()).map((r) => new URL(r.url).pathname);
  return FILES.every((f) => there.includes(f));
}

// Hosts may redirect (for example /index.html to /). A redirected response cannot answer a
// navigation, so each file is stored as a plain, non-redirected copy.
async function load(f, signal) {
  const r = await fetch(f, { cache: 'reload', signal });
  // For a file that is not there, the host gives the page of the app with 200. Then this version is not complete.
  if (!r.ok || (f !== '/' && /html/.test(r.headers.get('content-type')))) throw new Error(`${f} ${r.status}`);
  return r.redirected ? new Response(r.body, { status: 200, headers: r.headers }) : r;
}
const get = async (c, f) => c.put(f, await load(f));
// The version takes over only when each file is in the cache. After a try that did not finish, Safari loses the files of
// the next try without an error, so that try starts with a new cache.
async function install() {
  if (await whole(await caches.open(CACHE))) return; // a rollback: an open page can use this cache now
  await caches.delete(CACHE);
  const c = await caches.open(CACHE);
  await Promise.all(FILES.map((f) => get(c, f)));
  if (!(await whole(c))) throw new Error('not complete');
}
// One file of the preview from the cache, or from the network into the cache. Two requests at once give one download.
const coming = new Map();
async function first(f) {
  const c = await caches.open(CACHE);
  const there = await c.match(f);
  if (there) return there;
  const stop = new AbortController();
  setTimeout(() => stop.abort(), LIMIT);
  const r = await load(f, stop.signal);
  await c.put(f, r.clone()).catch(() => {}); // a full phone: the preview still works with the network
  return r;
}
const bring = (f) => {
  if (!coming.has(f)) coming.set(f, first(f).finally(() => coming.delete(f)));
  return coming.get(f).then((r) => r.clone());
};
// A preview file that does not come does not stop a version: the next opening asks for it again.
const bringAll = () => Promise.all([caches.open(CACHE).then((c) => c.put(OPENED, new Response(''))), ...LATER.map(bring)]).catch(() => {});

self.addEventListener('install', (e) =>
  e.waitUntil(
    install()
      .then(() => caches.match(OPENED))
      .then((r) => r && bringAll())
      .then(() => self.skipWaiting()),
  ),
);

// A page that is open during the update still loads its parts from the cache of its version. So the last two versions
// that were in use stay. The order of the caches does not say which ones: a version that the phone did not finish has a
// cache too, and after a rollback the version in use is not the last one. Builds from before the mark stay until two
// versions have one.
async function clean() {
  const old = (await caches.keys()).filter((k) => k.startsWith('yarn-dye-') && k !== CACHE);
  const used = [];
  for (const k of old) {
    const mark = await (await caches.open(k)).match(MARK);
    if (mark) used.push([Number(await mark.text()), k]);
  }
  used.sort((a, b) => b[0] - a[0]);
  await (await caches.open(CACHE)).put(MARK, new Response(String((used.length ? used[0][0] : 0) + 1)));
  if (used.length < KEEP) return;
  const keep = used.slice(0, KEEP).map(([, k]) => k);
  await Promise.all(old.filter((k) => !keep.includes(k)).map((k) => caches.delete(k)));
}
self.addEventListener('activate', (e) => {
  e.waitUntil(
    clean()
      .catch(() => {}) // a full phone: the old caches stay, and this version still takes over
      .then(() => self.clients.claim()),
  );
});

// This version first, then the versions before.
const cached = (path) =>
  caches
    .open(CACHE)
    .then((c) => c.match(path))
    .then((r) => r || caches.match(path));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Sign-in, sync and the legal pages always go to the network.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/privacy') || url.pathname.startsWith('/terms')) return;
  // Guide clips go to the network as the browser asks (range requests included); offline the still frame shows.
  if (/^\/guide\/[^/]+\.(webm|mp4)$/.test(url.pathname)) return;
  if (req.mode === 'navigate') {
    e.respondWith(cached('/').then((r) => r || fetch(req)));
    return;
  }
  if (LATER.includes(url.pathname)) {
    e.respondWith(bring(url.pathname));
    e.waitUntil(bringAll());
    return;
  }
  e.respondWith(cached(url.pathname).then((r) => r || fetch(req)));
});
