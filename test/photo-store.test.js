// A photo that is not stored is not lost: the photo store, the keeper and the pictures of a zip.
import { beforeEach, describe, expect, test } from 'bun:test';
import { createPhotoActions } from '../src/actions/photos.js';
import { copyMedia } from '../src/actions/crops.js';
import { exportText, importText } from '../src/archive.js';
import { createKeeper, roomText } from '../src/keep.js';
import { createMedia, idbAdapter, memoryAdapter } from '../src/media.js';
import { readFiles, writeFiles } from '../src/media-files.js';
import { saveFailed } from '../src/store.js';
import { held } from '../src/update.js';
import { fakeIdb } from './idb-fake.js';

const jpg = (text) => new Blob([text], { type: 'image/jpeg' });
const err = (name, text = name) => new DOMException(text, name);
const textOf = async (r) => r && r.blob.text();

describe('the photo store tries again', () => {
  let idb, store, media;
  beforeEach(() => {
    idb = fakeIdb();
    store = idbAdapter('yd-media', { idb });
    media = createMedia(store);
  });
  test('one connection for all jobs, and what goes in comes out', async () => {
    expect(await media.get('yarn:y1')).toBeUndefined();
    await media.put('yarn:y1', jpg('one'));
    const r = await media.get('yarn:y1');
    expect([await textOf(r), r.type, r.size]).toEqual(['one', 'image/jpeg', 3]);
    expect(await store.has('yarn:y1')).toBe(true);
    expect(await store.has('yarn:y2')).toBe(false);
    expect(await store.put('yarn:y2', { blob: jpg('two'), type: 'image/jpeg', size: 3 })).toBeUndefined();
    expect(await media.keys()).toEqual(['yarn:y1', 'yarn:y2']);
    expect(await store.del('yarn:y1')).toBeUndefined();
    expect(await media.keys()).toEqual(['yarn:y2']);
    expect([idb.opens, idb.closed, idb.name, idb.stores]).toEqual([1, 0, 'yd-media 1', ['files']]);
  });
  test('the browser closed the connection: a new one, and the job works', async () => {
    await media.put('yarn:y1', jpg('one'));
    idb.next = ['closed'];
    await media.put('yarn:y1', jpg('two'));
    expect(await textOf(await media.get('yarn:y1'))).toBe('two');
    expect(idb.opens).toBe(2);
    // The close event comes before the next job: no failed try at all.
    idb.dbs.at(-1).close();
    idb.dbs.at(-1).onclose();
    idb.next = [null];
    expect(await textOf(await media.get('yarn:y1'))).toBe('two');
    expect([idb.opens, idb.next.length]).toEqual([3, 0]);
  });
  test('a close event of an old connection does not drop the new one', async () => {
    await media.keys();
    idb.next = ['closed'];
    await media.keys();
    idb.dbs[0].onclose();
    await media.keys();
    expect(idb.opens).toBe(2);
  });
  test('a write that stops one time: one more try, on a new connection', async () => {
    idb.next = ['abort'];
    await media.put('yarn:y1', jpg('one'));
    expect(await textOf(await media.get('yarn:y1'))).toBe('one');
    expect([idb.opens, idb.closed]).toEqual([2, 1]);
  });
  test('the browser stores no Blob: the bytes, and a Blob comes out', async () => {
    idb.next = ['blob'];
    await media.put('yarn:y1', jpg('one'));
    const raw = idb.files.get('yarn:y1');
    expect([raw.blob, raw.bytes instanceof ArrayBuffer, raw.type, raw.size]).toEqual([undefined, true, 'image/jpeg', 3]);
    const r = await media.get('yarn:y1');
    expect([await textOf(r), r.blob.type, r.type, r.size]).toEqual(['one', 'image/jpeg', 'image/jpeg', 3]);
  });
  test('no more room: no second try', async () => {
    await media.keys();
    idb.next = ['full', null];
    await expect(media.put('yarn:y1', jpg('one'))).rejects.toMatchObject({ name: 'QuotaExceededError' });
    expect(idb.next).toEqual([null]);
    expect(idb.files.size).toBe(0);
  });
  test('two errors: the second one comes out', async () => {
    idb.next = ['abort', 'abort-null'];
    await expect(media.keys()).rejects.toMatchObject({ name: 'AbortError', message: 'the write stopped' });
    idb.next = ['abort', 'abort-req'];
    await expect(media.keys()).rejects.toMatchObject({ name: 'UnknownError' });
    expect(await media.keys()).toEqual([]);
  });
  test('a store that does not open: an error, and it opens later without a restart', async () => {
    for (const f of ['throws', 'error']) {
      idb.openFault = f;
      await expect(media.keys()).rejects.toMatchObject({ name: f === 'throws' ? 'SecurityError' : 'UnknownError' });
    }
    idb.openFault = null;
    expect(await media.keys()).toEqual([]);
    await expect(createMedia(idbAdapter('x', { idb: undefined })).keys()).rejects.toThrow();
  });
  test('a store that never answers: an error after the time limit of each try', async () => {
    media = createMedia(idbAdapter('yd-media', { idb, ms: 30 }));
    idb.openFault = 'silent';
    const t0 = performance.now();
    await expect(media.keys()).rejects.toMatchObject({ name: 'TimeoutError', message: 'no answer in 30 ms' });
    expect(performance.now() - t0).toBeGreaterThan(50);
    expect(idb.opens).toBe(2);
    idb.openFault = null;
    idb.next = ['silent'];
    expect(await createMedia(idbAdapter('yd-media', { idb, ms: 200 })).keys()).toEqual([]);
    expect(idb.next).toEqual([]);
  });
  test('the same picture is stored one time', async () => {
    const a = await media.putPhoto(jpg('one'));
    const seen = [];
    media.onChange((k) => seen.push(k));
    expect(await media.putPhoto(jpg('one'))).toBe(a);
    expect(await media.putBatchPhoto(jpg('one'))).toBe(a);
    await media.putBatchPhoto(jpg('one'));
    expect(seen).toEqual(['bphoto:' + a]);
    const mem = memoryAdapter();
    await mem.put('k', 1);
    expect([await mem.has('k'), await mem.has('z')]).toEqual([true, false]);
  });
});

describe('the keeper of the photos', () => {
  const pic = (t) => ({ bytes: new TextEncoder().encode(t).buffer, type: 'image/webp' });
  const ref = { canvas: { width: 100, height: 50 }, tap: { x: 25, y: 25 } };
  let ad, media, keeper, logs, fault, encoded, done, loads, got;
  beforeEach(() => {
    ad = memoryAdapter();
    fault = null; // (key) => an error for this key, or null
    const put = ad.put;
    ad.put = async (k, v) => {
      const e = fault && fault(k);
      if (e) throw e;
      return put(k, v);
    };
    media = createMedia(ad);
    logs = [];
    encoded = [];
    done = [];
    loads = 0;
    got = [];
    const capture = async () => {
      loads += 1;
      if (loads === got.failLoad) throw new TypeError('no such file');
      return {
        encodeRef: async (r, how) => {
          encoded.push(how);
          return { spot: { tap: { x: 0.25, y: 0.5 }, card: null, light: 'L', photoSize: { w: 100, h: 50 } }, photoId: r.known, photo: r.known ? undefined : pic(r.pic || 'P'), thumb: pic('T'), card: r.card ? pic('C') : null, done: (id) => done.push(id) };
        },
      };
    };
    keeper = createKeeper({ media, capture, log: (what, e, tries) => logs.push([what, e.name, tries]) });
    keeper.onStored((...a) => got.push(a));
  });
  const all = (name) => () => err(name);

  test('stored: the fields of the entry, the files, nothing waits and nothing goes to the log', async () => {
    const x = await keeper.keepPhoto({ ...ref, card: { x: 1, y: 1 } }, 'c1');
    expect(x).toEqual({ photoId: done[0], tap: { x: 0.25, y: 0.5 }, card: null, light: 'L', photoSize: { w: 100, h: 50 }, hasThumb: true, hasCard: true });
    expect([...ad.map.keys()].sort()).toEqual(['card:c1', 'photo:' + x.photoId, 'thumb:c1']);
    expect([keeper.waiting('c1'), keeper.fileOf('c1', 'a'), logs, encoded]).toEqual([null, null, [], [{ batch: false }]]);
  });
  test('a batch has its own files. A picture that is stored already is not stored again', async () => {
    const x = await keeper.keepPhoto({ ...ref, known: 'h1' }, 'b1', { batch: true });
    expect(x).toMatchObject({ photoId: 'h1', hasThumb: true, hasCard: false });
    expect([...ad.map.keys()]).toEqual(['bthumb:b1']);
    const y = await keeper.keepPhoto(ref, 'b2', { batch: true });
    expect(ad.map.has('bphoto:' + y.photoId)).toBe(true);
    expect(encoded).toEqual([{ batch: true }, { batch: true }]);
  });
  test('no room for the photo: the crop fits, the photo waits, and the entry does not say that it has one', async () => {
    fault = (k) => (k.startsWith('photo:') ? err('QuotaExceededError') : null);
    const x = await keeper.keepPhoto(ref, 'c1');
    expect(x).toMatchObject({ photoId: null, hasThumb: true, hasCard: false, tap: { x: 0.25, y: 0.5 } });
    expect(keeper.waiting('c1')).toEqual({ full: true });
    expect(logs).toEqual([['photo', 'QuotaExceededError', 1]]);
    const f = keeper.fileOf('c1', 'Rust & Red (No. 2)');
    expect([f.name, f.type, await f.text()]).toEqual(['rust-red-no-2-photo.webp', 'image/webp', 'P']);
    expect(done).toEqual([]);
  });
  test('another error: no try for the crops, and the photo waits', async () => {
    const tried = [];
    fault = (k) => (tried.push(k.split(':')[0]), err('AbortError'));
    expect(await keeper.keepPhoto(ref, 'c1')).toMatchObject({ photoId: null, hasThumb: false });
    expect(tried).toEqual(['photo']);
    expect(keeper.waiting('c1')).toEqual({ full: false });
  });
  test('only a crop is not stored: the photo is kept, nothing waits, and the log has it', async () => {
    fault = (k) => (k.startsWith('card:') ? err('AbortError') : null);
    expect(await keeper.keepPhoto({ ...ref, card: { x: 1, y: 1 } }, 'c1')).toMatchObject({ photoId: done[0], hasThumb: true, hasCard: false });
    expect([keeper.waiting('c1'), logs]).toEqual([null, [['crop', 'AbortError', 1]]]);
  });
  test('again: the entry gets its fields, and the views hear of each change', async () => {
    let n = 0;
    const off = keeper.onChange(() => (n += 1));
    fault = all('AbortError');
    await keeper.keepPhoto(ref, 'c1');
    expect(await keeper.again('c1')).toBe(false);
    expect([logs, n, got.length]).toEqual([[['photo', 'AbortError', 1], ['photo', 'AbortError', 2]], 2, 0]);
    fault = null;
    expect(await keeper.again('c1')).toBe(true);
    expect(got).toEqual([['c1', 'journal', expect.objectContaining({ photoId: done[0], hasThumb: true })]]);
    expect([keeper.waiting('c1'), n, encoded.length, loads]).toEqual([null, 3, 1, 1]); // the files were made one time
    off();
    fault = all('AbortError');
    await keeper.keepPhoto({ ...ref, pic: 'Q' }, 'c2');
    expect(n).toBe(3);
  });
  test('again takes the asked photo first, then the others, and stops at the first error', async () => {
    fault = all('AbortError');
    await keeper.keepPhoto(ref, 'c1');
    await keeper.keepPhoto({ ...ref, pic: 'Q' }, 'b1', { batch: true });
    await keeper.keepYarn('y1', jpg('Y'));
    fault = (k) => (k.startsWith('photo:') ? err('AbortError') : null);
    expect(await keeper.again('y1')).toBe(true);
    expect(got).toEqual([['y1', 'yarn', { photo: true }]]);
    expect([!!keeper.waiting('c1'), !!keeper.waiting('b1')]).toEqual([true, true]);
    fault = null;
    expect(await keeper.again('b1')).toBe(true);
    expect(got.slice(1).map((x) => x.slice(0, 2))).toEqual([['b1', 'batch'], ['c1', 'journal']]);
  });
  test('the next photo that is stored takes the waiting ones with it', async () => {
    fault = all('AbortError');
    await keeper.keepPhoto(ref, 'c1');
    fault = null;
    await keeper.keepPhoto({ ...ref, pic: 'Q' }, 'c2');
    await Bun.sleep(5);
    expect(got.map((x) => x[0])).toEqual(['c1']);
    expect(keeper.waiting('c1')).toBeNull();
  });
  test('the code of the camera files does not load: the entry knows that it had a photo, and again loads it', async () => {
    got.failLoad = 1;
    expect(await keeper.keepPhoto(ref, 'c1')).toEqual({ photoId: null, tap: { x: 0.25, y: 0.5 } });
    expect([keeper.waiting('c1'), keeper.fileOf('c1', 'a'), logs]).toEqual([{ full: false }, null, [['photo', 'TypeError', 1]]]);
    expect(await keeper.again('c1')).toBe(true);
    expect(got[0][2].photoId).toBe(done[0]);
  });
  test('a yarn: true when its photo is stored, else it waits', async () => {
    expect(await keeper.keepYarn('y1', jpg('Y'))).toBe(true);
    expect(await textOf(await media.get('yarn:y1'))).toBe('Y');
    fault = all('QuotaExceededError');
    expect(await keeper.keepYarn('y2', jpg('Z'))).toBe(false);
    expect([keeper.waiting('y2'), logs]).toEqual([{ full: true }, [['yarn photo', 'QuotaExceededError', 1]]]);
    const f = keeper.fileOf('y2', '***');
    expect([f.name, await f.text()]).toEqual(['color-photo.jpg', 'Z']);
    // A picture that the browser took away: the yarn is still saved, and there is no file to give.
    const dead = { type: 'image/jpeg', arrayBuffer: async () => Promise.reject(err('NotReadableError')) };
    expect(await keeper.keepYarn('y3', dead)).toBe(false);
    expect(keeper.fileOf('y3', 'a')).toBeNull();
    expect(keeper.fileOf('nobody', 'a')).toBeNull();
  });
  test('a new photo of a yarn takes the place of the one that waits', async () => {
    fault = all('AbortError');
    await keeper.keepYarn('y1', jpg('old'));
    fault = null;
    expect(await keeper.keepYarn('y1', jpg('new'))).toBe(true);
    await Bun.sleep(5);
    expect(await textOf(await media.get('yarn:y1'))).toBe('new');
    expect([keeper.waiting('y1'), got]).toEqual([null, []]);
  });
  test('a new version of the app waits (src/update.js) while a photo is stored and while one waits', async () => {
    for (const [id, job] of [['c1', () => keeper.keepPhoto(ref, 'c1')], ['y1', () => keeper.keepYarn('y1', jpg('Y'))]]) {
      fault = all('AbortError');
      const p = job();
      expect([held(), keeper.any()]).toEqual([true, false]); // it works
      await p;
      await Bun.sleep(0);
      expect([held(), keeper.any()]).toEqual([false, true]); // it waits
      fault = null;
      await keeper.again(id);
      expect(keeper.any()).toBe(false);
    }
  });
  test('without a listener for stored photos it still works', async () => {
    const k = createKeeper({ media, capture: null, log: () => {} });
    fault = all('AbortError');
    await k.keepYarn('y1', new Blob(['P'], { type: 'image/png' }));
    expect(k.fileOf('y1', 'Été 1').name).toBe('été-1-photo.png');
    fault = null;
    expect(await k.again('y1')).toBe(true);
  });
  test('the free space for the log', () => {
    expect(roomText({ quota: 5e9, usage: 1.2e9 })).toBe('free 3800 MB');
    for (const e of [null, undefined, {}]) expect(roomText(e)).toBe('free space not known');
  });
});

describe('a waiting photo is stored: its item gets it', () => {
  let app, backups;
  beforeEach(() => {
    backups = 0;
    const cur = { journal: [{ id: 'c1', name: 'A' }, { id: 'c2' }], batches: [{ id: 'b1', lot: 'X' }], yarn: [{ id: 'y1', photo: false }] };
    const set = (k) => (l) => (cur[k] = l);
    app = { cur: { current: cur }, setJournal: set('journal'), setBatches: set('batches'), setYarn: set('yarn'), backupLater: () => (backups += 1) };
  });
  test('a color, a batch and a yarn. Only photos of colors go to the backup', () => {
    const put = createPhotoActions(app);
    put('c1', 'journal', { photoId: 'h', hasThumb: true });
    put('b1', 'batch', { photoId: 'h2' });
    expect(backups).toBe(2);
    put('y1', 'yarn', { photo: true });
    expect(backups).toBe(2);
    expect(app.cur.current).toEqual({ journal: [{ id: 'c1', name: 'A', photoId: 'h', hasThumb: true }, { id: 'c2' }], batches: [{ id: 'b1', lot: 'X', photoId: 'h2' }], yarn: [{ id: 'y1', photo: true }] });
  });
  test('an item that the user removed stays away', () => {
    const before = app.cur.current.journal;
    createPhotoActions(app)('gone', 'journal', { photoId: 'h' });
    expect(app.cur.current.journal).toBe(before);
    expect(backups).toBe(0);
  });
});

describe('the cause goes to the error log', () => {
  const heard = (run) => {
    const out = [];
    const on = (e) => out.push(e.detail.what);
    addEventListener('yd:save-failed', on);
    const r = run();
    const end = () => (removeEventListener('yd:save-failed', on), out);
    return r && r.then ? r.then(end) : end();
  };
  test('kind, name, text, and more. The text is short', () => {
    expect(heard(() => saveFailed('photo', err('AbortError', 'it stopped'), 'try 2', 'free 12 MB'))).toEqual(['photo (AbortError: it stopped; try 2; free 12 MB)']);
    expect(heard(() => saveFailed('photo'))).toEqual(['photo']);
    expect(heard(() => saveFailed('photo', err('AbortError', 'x'.repeat(500))))[0]).toBe(`photo (AbortError: ${'x'.repeat(108)})`);
  });
  test('a crop that is not copied: the flag is false and the log has it', async () => {
    const media = { get: async (k) => (k === 'thumb:a' ? { blob: 'B' } : Promise.reject(err('UnknownError'))), put: async () => Promise.reject(err('AbortError')) };
    let flags;
    expect(await heard(async () => (flags = await copyMedia(media, 'a', 'b')))).toEqual(['crop copy (AbortError: AbortError)', 'crop copy (UnknownError: UnknownError)']);
    expect(flags).toEqual({ hasThumb: false, hasCard: false });
  });
});

describe('the pictures of an export and an import', () => {
  test('export: a picture that does not open does not stop the others', async () => {
    const media = createMedia(memoryAdapter());
    await media.put('photo:a', jpg('A'));
    await media.put('photo:b', jpg('B'));
    await media.put('photo:c', jpg('C'));
    const { get } = media;
    media.get = async (k) => (k === 'photo:b' ? Promise.reject(err('UnknownError')) : k === 'photo:c' ? undefined : get(k));
    expect(await readFiles(media)).toEqual({ files: [{ key: 'photo:a', type: 'image/jpeg', bytes: new Uint8Array([65]) }], gone: 1 });
    media.keys = async () => Promise.reject(err('UnknownError'));
    expect(await readFiles(media)).toEqual({ files: [], gone: null });
  });
  test('import: the pictures that fit are stored, and one on this phone stays', async () => {
    const media = createMedia(memoryAdapter());
    await media.put('photo:a', jpg('old'));
    const { put } = media;
    media.put = async (k, b) => (k === 'photo:b' ? Promise.reject(err('QuotaExceededError')) : put(k, b));
    const file = (k) => ({ key: k, type: 'image/jpeg', bytes: new Uint8Array([66]) });
    expect(await writeFiles(media, ['photo:a', 'photo:b', 'photo:c'].map(file))).toEqual({ images: 1, lost: 1, error: expect.objectContaining({ name: 'QuotaExceededError' }) });
    expect([await textOf(await media.get('photo:a')), await textOf(await media.get('photo:c'))]).toEqual(['old', 'B']);
    expect((await media.get('photo:c')).type).toBe('image/jpeg');
    expect(await writeFiles(media, [])).toEqual({ images: 0, lost: 0, error: null });
  });
  test('import: a photo store that does not work is given up after three pictures', async () => {
    let n = 0;
    const names = ['AbortError', 'UnknownError'];
    const media = { get: async () => Promise.reject((n++, err(names[n - 1] || 'X'))) };
    const files = [1, 2, 3, 4, 5].map((k) => ({ key: 'photo:' + k, type: '', bytes: new Uint8Array() }));
    expect(await writeFiles(media, files)).toEqual({ images: 0, lost: 5, error: expect.objectContaining({ name: 'AbortError' }) });
    expect(n).toBe(3);
    // One picture was stored, so the store works: it tries each one.
    n = 0;
    const some = { get: async () => undefined, put: async () => (n++ ? Promise.reject(err('X')) : undefined) };
    expect(await writeFiles(some, files)).toMatchObject({ images: 1, lost: 4 });
    expect(n).toBe(5);
  });
  test('the messages', () => {
    expect(exportText(3, 6, 0)).toBe('Exported 3 colors and 6 images.');
    expect(exportText(3, 6, 1)).toBe('Exported 3 colors and 6 images. 1 more did not open and is not in this file.');
    expect(exportText(3, 6, 2)).toBe('Exported 3 colors and 6 images. 2 more did not open and are not in this file.');
    expect(exportText(3, 0, null)).toBe('Exported 3 colors. The photos are not in this file, because the phone did not open them.');
    expect(importText({ journal: 1 }, 0, 0, 1)).toBe('Imported 1 color. This phone did not store 1 image. Make room on it, then import this file again.');
    expect(importText({ journal: 1 }, 2, 1, 2)).toBe('Imported 1 color and 2 images. 1 item on this phone stayed as it is. This phone did not store 2 images. Make room on it, then import this file again.');
    expect(importText({}, 0, 0, 2)).toBe('Nothing new is on this phone. This phone did not store 2 images. Make room on it, then import this file again.');
  });
});
