// Photo backup: on by default when signed in; the user can turn it off on the profile page.
// api: { list() -> {keys, bytes, limit} | null when backup is not set up, put(key, blob), get(key) -> Blob | null, del(key), wipe() }
// media: src/media.js store. Entries decide which files matter.

// Keys that saved colors and batches use: their full photo, thumbnail and card crop.
export function wantedKeys(entries, localKeys, batches = []) {
  const have = new Set(localKeys);
  const out = new Set();
  for (const e of entries) {
    if (e.photoId) out.add('photo:' + e.photoId);
    for (const k of ['thumb:' + e.id, 'card:' + e.id]) if (have.has(k) || e.hasThumb || e.hasCard) out.add(k);
  }
  for (const b of batches) {
    if (b.photoId) out.add('bphoto:' + b.photoId);
    for (const k of ['bthumb:' + b.id, 'bcard:' + b.id]) if (have.has(k) || b.hasThumb || b.hasCard) out.add(k);
  }
  return out;
}

// Prefixes that this build knows. A server file with another prefix belongs to a newer build,
// so the backup never removes it.
const KNOWN = /^b?(photo|thumb|card):/;

// What to send, fetch and remove so the backup matches the journal.
// canRemove: true only after a sync completed in this session. Before that the journal on the
// phone can be empty or stale, and a removal would delete the photos of another phone.
export function plan(entries, localKeys, remoteKeys, canRemove = false, batches = []) {
  const want = wantedKeys(entries, localKeys, batches);
  const local = new Set(localKeys);
  const remote = new Set(remoteKeys);
  return {
    upload: [...local].filter((k) => want.has(k) && !remote.has(k)),
    download: [...want].filter((k) => !local.has(k) && remote.has(k)),
    remove: canRemove === true ? [...remote].filter((k) => KNOWN.test(k) && !want.has(k)) : [],
  };
}

// The picture, read in full: undefined when the phone has none, null when it does not open. The read comes before the
// request, so an error of one picture is not an error of the network.
const open = (media, k) =>
  media
    .get(k)
    .then(async (r) => (r && r.blob ? new Blob([await r.blob.arrayBuffer()], { type: r.blob.type }) : undefined))
    .catch(() => null);

export async function runBackup(api, media, entries, opts = {}) {
  const remote = await api.list();
  if (!remote) return { ok: false, reason: 'unavailable' };
  const p = plan(entries, await media.keys(), remote.keys, opts.canRemove === true, opts.batches || []);
  // stop(): true when the user turned backup off during this run, so no file goes up after the wipe, and none goes away.
  const stopped = () => typeof opts.stop === 'function' && opts.stop() === true;
  let up = 0;
  let down = 0;
  let failed = 0;
  let sent = 0;
  for (const k of p.upload) {
    if (stopped()) return { ok: false, reason: 'stopped' };
    const blob = await open(media, k);
    if (blob === undefined) continue;
    if (blob && (await api.put(k, blob))) {
      up++;
      sent += blob.size;
    } else failed++;
  }
  for (const k of p.download) {
    const b = await api.get(k);
    if (b) {
      await media.put(k, b);
      down++;
    }
  }
  if (stopped()) return { ok: false, reason: 'stopped' };
  // The other phone can add a color during this run. Its photo goes up after its color, so the lists after a new
  // sync have the color of each photo in `remote`. fresh() gives these lists, or null: then nothing goes away.
  let gone = p.remove;
  if (gone.length && opts.fresh) {
    const now = await opts.fresh();
    gone = now ? plan(now.journal, await media.keys(), gone, true, now.batches).remove : [];
  }
  // Off deletes nothing: the user can turn backup off while the sync or a removal is on its way.
  for (const k of gone) {
    if (stopped()) return { ok: false, reason: 'stopped' };
    await api.del(k);
  }
  const bytes = (remote.bytes || 0) + sent;
  return { ok: true, up, down, failed, removed: gone.length, bytes, limit: remote.limit || 0 };
}

// Before the user deletes the server copies: how many files are there, and how many of them this phone does not have.
export async function leftBehind(api, media) {
  const remote = await api.list();
  if (!remote) return null;
  const here = new Set(await media.keys());
  return { files: remote.keys.length, only: remote.keys.filter((k) => !here.has(k)).length };
}

// "Delete the backed-up photos": remove the server copies now, and one more time after the runs that are on their way (`runs`, promises).
// A file of such a run can land on the server after the first removal.
export async function wipeAll(api, runs = []) {
  const wipe = () => api.wipe().catch(() => false);
  const ok = await wipe();
  if (!runs.length) return ok;
  await Promise.allSettled(runs);
  return wipe();
}

// The real API over fetch. list() returns null when the server has no backup set up (503).
export function httpApi(f = fetch, base = '/api/backup') {
  const url = (k) => `${base}/${encodeURIComponent(k)}`;
  return {
    async list() {
      const r = await f(base, { credentials: 'same-origin' });
      if (r.status === 503 || r.status === 404) return null;
      if (!r.ok) throw new Error('backup ' + r.status);
      return r.json();
    },
    async put(k, blob) {
      const r = await f(url(k), { method: 'PUT', body: blob, headers: { 'content-type': blob.type }, credentials: 'same-origin' });
      return r.ok;
    },
    async get(k) {
      const r = await f(url(k), { credentials: 'same-origin' });
      return r.ok ? r.blob() : null;
    },
    async del(k) {
      await f(url(k), { method: 'DELETE', credentials: 'same-origin' });
    },
    async wipe() {
      const r = await f(base, { method: 'DELETE', credentials: 'same-origin' });
      return r.ok;
    },
  };
}
