// Photos and crops of saved colors, stored on the phone (IndexedDB in the browser).
// Keys: photo:<hash>  (full reference photo, shared by every color picked from it)
//       thumb:<entryId>, card:<entryId>  (small crops)
//       bphoto:<hash>, bthumb:<batchId>, bcard:<batchId>  (batches of named colors: own prefixes, so the
//       cleanup of an older build, which keeps prefixes it does not know, cannot delete them)
// adapter: { get(key), has(key), put(key, value), del(key), keys() } with value { blob, type, size }.
import { hashBytes } from './photo.js';

export const photoKey = (id) => 'photo:' + id;
export const thumbKey = (entryId) => 'thumb:' + entryId;
export const cardKey = (entryId) => 'card:' + entryId;
export const yarnKey = (yarnId) => 'yarn:' + yarnId;
// Batch media: kind 'photo', 'thumb' or 'card' with a b in front.
export const batchKey = (kind, id) => 'b' + kind + ':' + id;

export function createMedia(adapter) {
  const rec = (blob) => ({ blob, type: blob.type, size: blob.size });
  // Views listen for files that arrive later (from a backup or an import).
  const listeners = new Set();
  const save = async (key, blob) => {
    await adapter.put(key, rec(blob));
    for (const fn of listeners) fn(key);
  };
  return {
    async putPhoto(blob) {
      const id = await hashBytes(await blob.arrayBuffer());
      if (!(await adapter.has(photoKey(id)))) await save(photoKey(id), blob);
      return id;
    },
    putCrop: (entryId, kind, blob) => save((kind === 'card' ? cardKey : thumbKey)(entryId), blob),
    // A batch photo: stored by its hash under bphoto:, also when the same picture is a journal photo.
    async putBatchPhoto(blob) {
      const id = await hashBytes(await blob.arrayBuffer());
      if (!(await adapter.has(batchKey('photo', id)))) await save(batchKey('photo', id), blob);
      return id;
    },
    putBatchCrop: (batchId, kind, blob) => save(batchKey(kind === 'card' ? 'card' : 'thumb', batchId), blob),
    get: (key) => adapter.get(key),
    put: (key, blob) => save(key, blob),
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    keys: () => adapter.keys(),
    // Removes photos no entry uses, crops of entries that are gone and photos of yarn that is gone.
    // yarnIds: null keeps every yarn photo. batches: null keeps every batch file.
    async gc(entries, yarnIds = null, batches = null) {
      const ids = new Set(entries.map((e) => e.id));
      const yarn = yarnIds && new Set(yarnIds);
      const photos = new Set(entries.map((e) => e.photoId).filter(Boolean));
      const bIds = batches && new Set(batches.map((b) => b.id));
      const bPhotos = batches && new Set(batches.map((b) => b.photoId).filter(Boolean));
      let removed = 0;
      for (const k of await adapter.keys()) {
        const [kind, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
        const keep = kind === 'photo' ? photos.has(id) : kind === 'thumb' || kind === 'card' ? ids.has(id) : kind === 'yarn' ? !yarn || yarn.has(id) : kind === 'bphoto' ? !bPhotos || bPhotos.has(id) : kind === 'bthumb' || kind === 'bcard' ? !bIds || bIds.has(id) : true;
        if (!keep) {
          await adapter.del(k);
          removed++;
        }
      }
      return removed;
    },
    async usage() {
      const u = { bytes: 0, photos: 0, crops: 0 };
      for (const k of await adapter.keys()) {
        const r = await adapter.get(k);
        u.bytes += (r && r.size) || 0;
        if (k.startsWith('photo:') || k.startsWith('bphoto:')) u.photos++;
        else u.crops++;
      }
      return u;
    },
  };
}

export function memoryAdapter() {
  const m = new Map();
  return { get: async (k) => m.get(k), has: async (k) => m.has(k), put: async (k, v) => void m.set(k, v), del: async (k) => void m.delete(k), keys: async () => [...m.keys()], map: m };
}

// The photo store of the browser. iOS closes the connection of an app in the background, a
// write can stop, and some private windows do not store a Blob. So after an error the next use opens a new connection,
// each job runs one more time, and the second write stores the bytes of the picture ({ bytes, type, size }).
const ANSWER_MS = 3000; // a store that never answers (a known fault of Safari) must not stop a save
const within = (ms, job) =>
  new Promise((res, rej) => {
    const t = setTimeout(() => rej(new DOMException(`no answer in ${ms} ms`, 'TimeoutError')), ms);
    job.then(res, rej).finally(() => clearTimeout(t));
  });
const toBytes = async (v) => ({ bytes: await v.blob.arrayBuffer(), type: v.type, size: v.size });
const toBlob = (v) => (v && v.bytes ? { blob: new Blob([v.bytes], { type: v.type }), type: v.type, size: v.size } : v);

export function idbAdapter(name = 'yd-media', { idb = globalThis.indexedDB, ms = ANSWER_MS } = {}) {
  let conn = null; // the open connection, as a promise
  const drop = (c) => {
    if (conn === c) conn = null;
  };
  const connect = () => {
    const c = new Promise((res, rej) => {
      const r = idb.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => {
        r.result.onclose = () => drop(c);
        res(r.result);
      };
      r.onerror = () => rej(r.error);
    });
    return (conn = c);
  };
  async function once(mode, fn) {
    const c = conn || connect();
    const job = c.then(
      (d) =>
        new Promise((res, rej) => {
          const tx = d.transaction('files', mode);
          const req = fn(tx.objectStore('files'));
          tx.oncomplete = () => res(req.result);
          tx.onerror = tx.onabort = () => rej(tx.error || req.error || new DOMException('the write stopped', 'AbortError'));
        }),
    );
    try {
      return await within(ms, job);
    } catch (e) {
      drop(c);
      c.then((d) => d.close(), () => {});
      throw e;
    }
  }
  // No more room: one more try does not help.
  const run = (mode, fn, second = () => fn) =>
    once(mode, fn).catch(async (e) => {
      if (e.name === 'QuotaExceededError') throw e;
      return once(mode, await second());
    });
  return {
    get: (k) => run('readonly', (s) => s.get(k)).then(toBlob),
    has: (k) => run('readonly', (s) => s.getKey(k)).then((x) => x !== undefined),
    put: (k, v) =>
      run('readwrite', (s) => s.put(v, k), async () => {
        const b = await toBytes(v);
        return (s) => s.put(b, k);
      }).then(() => undefined),
    del: (k) => run('readwrite', (s) => s.delete(k)).then(() => undefined),
    keys: () => run('readonly', (s) => s.getAllKeys()),
  };
}
