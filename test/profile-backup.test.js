import { describe, expect, test } from 'bun:test';
import { AVATAR_COLORS, defaultColor, cleanProfile, toPref, fromPref, backupNote } from '../src/profile.js';
import { wantedKeys, plan, runBackup, wipeAll, httpApi } from '../src/backup-client.js';
import { createMedia, memoryAdapter } from '../src/media.js';
import { createStore } from '../src/store.js';

describe('profile', () => {
  test('default color is stable per id and from the palette', () => {
    expect(defaultColor('user-1')).toBe(defaultColor('user-1'));
    expect(AVATAR_COLORS).toContain(defaultColor('user-1'));
    expect(defaultColor('')).toBe(AVATAR_COLORS[0]);
    expect(defaultColor(null)).toBe(AVATAR_COLORS[0]);
    const seen = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].map(defaultColor));
    expect(seen.size).toBeGreaterThan(3);
    // FNV-1a of "a" is 0xe40c292c
    expect(defaultColor('a')).toBe(AVATAR_COLORS[0xe40c292c % AVATAR_COLORS.length]);
  });
  test('cleanProfile', () => {
    expect(cleanProfile(null, 'a')).toEqual({ name: '', color: defaultColor('a'), colorSet: false, syncOn: true, backupOff: false, recent: [] });
    expect(cleanProfile({ name: '  Mi   chelle ', color: '#00a3b4', colorSet: true, syncOn: false, backupOff: true, recent: [] })).toEqual({
      name: 'Mi chelle',
      color: '#00A3B4',
      colorSet: true,
      syncOn: false,
      backupOff: true,
      recent: [],
    });
    expect(cleanProfile({ name: 'x'.repeat(60) }).name.length).toBe(40);
    expect(cleanProfile({ color: 'red', colorSet: true }, 'a')).toEqual({ name: '', color: defaultColor('a'), colorSet: false, syncOn: true, backupOff: false, recent: [] });
    expect(cleanProfile({ backupOff: 'yes', syncOn: 0 }).backupOff).toBe(false);
    // Photo backup is on by default: the old backupOn: false (never a real choice) does not turn it off.
    expect(cleanProfile({ backupOn: false }).backupOff).toBe(false);
    expect('backupOn' in cleanProfile({ backupOn: true })).toBe(false);
    expect(cleanProfile({ syncOn: 0 }).syncOn).toBe(true);
    expect(cleanProfile({ recent: ['#abc', '#AABBCC', 'nope', '#111111', '#222222', '#333333', '#444444', '#555555'] }).recent).toEqual(['#AABBCC', '#111111', '#222222', '#333333', '#444444']);
    expect(cleanProfile({ recent: 'x' }).recent).toEqual([]);
  });
  test('pref round trip', () => {
    const p = cleanProfile({ name: 'Mich', color: '#7BC47F', colorSet: true });
    const s = { yarnG: 250, dosPct: 2, stockPct: 1, rounding: 'precise' };
    const pref = toPref(p, s);
    expect(pref).toEqual({ id: 'profile', name: 'Mich', color: '#7BC47F', yarnG: 250, dosPct: 2, stockPct: 1, rounding: 'precise' });
    expect(toPref(cleanProfile({}, 'a'), {}).color).toBe(null);
    const back = fromPref(pref, cleanProfile({}, 'a'), {}, 'a');
    expect(back.profile).toEqual({ name: 'Mich', color: '#7BC47F', colorSet: true, syncOn: true, backupOff: false, recent: [] });
    expect(back.settings).toEqual(s);
    const same = { profile: p, settings: s };
    expect(fromPref(null, p, s)).toEqual(same);
    // A pref without a chosen color keeps their own choice.
    expect(fromPref({ ...pref, color: null }, p, s).profile.color).toBe('#7BC47F');
    expect(fromPref({ id: 'profile' }, p, s, 'a').profile.name).toBe('Mich');
    // Clearing their name on one phone clears it on the others.
    expect(fromPref({ ...pref, name: '' }, p, s).profile.name).toBe('');
  });
  test('store keeps folders and profile', () => {
    const m = new Map();
    const st = createStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) });
    expect(st.loadFolders()).toEqual([]);
    st.saveFolders([{ id: 'f', name: 'Winter', parent: null }, { id: 3 }, null]);
    expect(st.loadFolders()).toEqual([{ id: 'f', name: 'Winter', parent: null }]);
    m.set('yd.v1.folders', '{"x":1}');
    expect(st.loadFolders()).toEqual([]);
    expect(st.loadProfile()).toBe(null);
    st.saveProfile({ name: 'M' });
    expect(st.loadProfile()).toEqual({ name: 'M' });
    st.saveMeta({ shelf: {}, journal: {}, folder: { f: { t: 1 } }, pref: [], last: 2 });
    expect(st.loadMeta()).toEqual({ shelf: {}, journal: {}, folder: { f: { t: 1 } }, pref: {}, yarn: {}, last: 2 });
  });
});

const blob = (s, type = 'image/webp') => new Blob([s], { type });
describe('backup client', () => {
  const entries = [{ id: 'e1', photoId: 'p1' }, { id: 'e2', photoId: 'p1', hasThumb: true }, { id: 'e3' }];
  test('wantedKeys', () => {
    expect([...wantedKeys(entries, ['thumb:e1', 'card:e1', 'thumb:zz'])].sort()).toEqual(['card:e1', 'card:e2', 'photo:p1', 'thumb:e1', 'thumb:e2']);
  });
  test('plan', () => {
    const p = plan(entries, ['photo:p1', 'thumb:e1', 'thumb:old'], ['thumb:e1', 'thumb:e2', 'photo:gone'], true);
    expect(p).toEqual({ upload: ['photo:p1'], download: ['thumb:e2'], remove: ['photo:gone'] });
  });
  test('plan removes nothing before a completed sync (empty or stale phone)', () => {
    const remote = ['photo:p9', 'thumb:e9', 'card:e9'];
    expect(plan([], [], remote).remove).toEqual([]);
    expect(plan([], [], remote, false).remove).toEqual([]);
    expect(plan([], [], remote, 'yes').remove).toEqual([]);
    expect(plan([], [], remote, true).remove).toEqual(remote);
  });
  test('plan never removes a key with a prefix that this build does not know', () => {
    const remote = ['later:x', 'xphoto:a', 'bphotox:a', 'photo:gone'];
    expect(plan(entries, [], remote, true).remove).toEqual(['photo:gone']);
  });
  test('batch files: kept while their batch lives, sent and fetched like entry files, removed when the batch is gone', () => {
    const batches = [
      { id: 'b1', photoId: 'h1', hasThumb: true },
      { id: 'b2', photoId: 'h2' },
    ];
    const remote = ['bphoto:h1', 'bthumb:b1', 'bcard:b1', 'bphoto:gone', 'bthumb:b9'];
    const w = wantedKeys([], ['bcard:b2'], batches);
    expect([...w].sort()).toEqual(['bcard:b1', 'bcard:b2', 'bphoto:h1', 'bphoto:h2', 'bthumb:b1']);
    const p = plan([], ['bphoto:h2', 'bcard:b2'], remote, true, batches);
    expect(p.upload).toEqual(['bphoto:h2', 'bcard:b2']);
    expect(p.download.sort()).toEqual(['bcard:b1', 'bphoto:h1', 'bthumb:b1']);
    expect(p.remove).toEqual(['bphoto:gone', 'bthumb:b9']);
    expect(plan([], [], remote, false, batches).remove).toEqual([]);
    expect(plan([], [], remote, true).remove).toEqual(remote);
  });
  function fakeApi(remote) {
    const calls = [];
    return {
      calls,
      remote,
      list: async () => (remote ? { keys: [...remote.keys()], bytes: 100, limit: 1000 } : null),
      put: async (k, b) => (calls.push(['put', k]), remote.set(k, b), !k.includes('fail')),
      get: async (k) => (calls.push(['get', k]), remote.get(k) || null),
      del: async (k) => (calls.push(['del', k]), remote.delete(k)),
    };
  }
  test('runBackup sends, fetches and removes', async () => {
    const media = createMedia(memoryAdapter());
    await media.put('photo:p1', blob('p'));
    await media.put('thumb:e1', blob('t'));
    const api = fakeApi(
      new Map([
        ['thumb:e2', blob('t2')],
        ['photo:gone', blob('g')],
        ['card:e2', null],
      ]),
    );
    const r = await runBackup(api, media, entries, { canRemove: true });
    expect(r).toEqual({ ok: true, up: 2, down: 1, failed: 0, removed: 1, bytes: 102, limit: 1000 });
    expect((await media.get('thumb:e2')).size).toBe(2);
    expect(await media.get('card:e2')).toBeUndefined();
    expect([...api.remote.keys()].sort()).toEqual(['card:e2', 'photo:p1', 'thumb:e1', 'thumb:e2']);
    expect(await runBackup(fakeApi(null), media, entries)).toEqual({ ok: false, reason: 'unavailable' });
  });
  test('runBackup without a completed sync removes no server file', async () => {
    const media = createMedia(memoryAdapter());
    const api = fakeApi(
      new Map([
        ['photo:other', blob('o')],
        ['thumb:x', blob('t')],
        ['bphoto:h', blob('b')],
      ]),
    );
    const none = { ok: true, up: 0, down: 0, failed: 0, removed: 0, bytes: 100, limit: 1000 };
    expect(await runBackup(api, media, [])).toEqual(none);
    expect(await runBackup(api, media, [], { canRemove: 1 })).toEqual(none);
    expect(api.calls.filter((c) => c[0] === 'del')).toEqual([]);
    expect(await runBackup(api, media, [], { canRemove: true, batches: [{ id: 'b1', photoId: 'h' }] })).toEqual({ ...none, down: 1, removed: 2 });
    expect([...api.remote.keys()]).toEqual(['bphoto:h']);
  });
  test('runBackup counts only good uploads', async () => {
    const media = createMedia(memoryAdapter());
    await media.put('thumb:fail', blob('x'));
    await media.put('card:fail', blob('xy'));
    const r = await runBackup(fakeApi(new Map()), media, [{ id: 'fail' }]);
    expect(r.up).toBe(0);
    expect(r.failed).toBe(2);
    expect(r.bytes).toBe(100);
    const ok = await runBackup(fakeApi(new Map()), media, [{ id: 'e1', hasThumb: true }, { id: 'fail' }]);
    expect(ok.failed).toBe(2);
  });
  //
  test('runBackup: a picture that does not open counts as failed, and the others go up', async () => {
    const store = createMedia(memoryAdapter());
    for (const k of ['photo:a', 'photo:b', 'photo:c']) await store.put(k, blob(k, 'image/jpeg'));
    const cut = { type: 'image/jpeg', arrayBuffer: () => Promise.reject(new Error('the file of the picture is gone')) };
    const media = { ...store, get: async (k) => { if (k === 'photo:a') throw new Error('does not open'); return k === 'photo:b' ? { blob: cut } : store.get(k); } };
    const api = fakeApi(new Map());
    const r = await runBackup(api, media, [{ id: '1', photoId: 'a' }, { id: '2', photoId: 'b' }, { id: '3', photoId: 'c' }]);
    expect(r).toEqual({ ok: true, up: 1, down: 0, failed: 2, removed: 0, bytes: 107, limit: 1000 });
    expect(api.calls).toEqual([['put', 'photo:c']]);
    const sent = api.remote.get('photo:c');
    expect([sent.type, await sent.text()]).toEqual(['image/jpeg', 'photo:c']);
  });
  test('runBackup: no network ends the run at the first file', async () => {
    const media = createMedia(memoryAdapter());
    for (const k of ['photo:a', 'photo:b']) await media.put(k, blob(k));
    let tries = 0;
    const api = { ...fakeApi(new Map()), put: async () => { tries += 1; throw new TypeError('Load failed'); } };
    await expect(runBackup(api, media, [{ id: '1', photoId: 'a' }, { id: '2', photoId: 'b' }])).rejects.toThrow('Load failed');
    expect(tries).toBe(1);
  });
  test('runBackup: a picture that goes away during the run is not a failure', async () => {
    const store = createMedia(memoryAdapter());
    for (const k of ['photo:a', 'photo:b']) await store.put(k, blob(k));
    const media = { ...store, get: async (k) => (k === 'photo:a' ? { type: 'image/webp' } : undefined) };
    expect(await runBackup(fakeApi(new Map()), media, [{ id: '1', photoId: 'a' }, { id: '2', photoId: 'b' }])).toMatchObject({ ok: true, up: 0, failed: 0 });
  });
  test('wipeAll removes the server copies at once, and one more time after the runs that are on their way', async () => {
    const log = [];
    const api = { wipe: async () => (log.push('wipe'), true) };
    expect(await wipeAll(api)).toBe(true);
    expect(log).toEqual(['wipe']);
    log.length = 0;
    let land;
    const run = new Promise((r) => (land = r)).then(() => log.push('a late file lands'));
    const lost = Promise.reject(new Error('offline')); // a run that fails does not stop it
    const all = wipeAll(api, [run, lost]);
    await Promise.resolve();
    expect(log).toEqual(['wipe']);
    land();
    expect(await all).toBe(true);
    expect(log).toEqual(['wipe', 'a late file lands', 'wipe']);
  });
  test('wipeAll gives the answer of the last removal; no network gives false', async () => {
    const say = (...answers) => ({ wipe: async () => { const a = answers.shift(); if (a === 'throw') throw new Error('offline'); return a; } });
    expect(await wipeAll(say(false))).toBe(false);
    expect(await wipeAll(say('throw'))).toBe(false);
    expect(await wipeAll(say(true, 'throw'), [Promise.resolve()])).toBe(false);
    expect(await wipeAll(say('throw', true), [Promise.resolve()])).toBe(true);
  });
  test('runBackup sends nothing more and removes nothing once the user turns backup off', async () => {
    const media = createMedia(memoryAdapter());
    await media.put('thumb:a', blob('a'));
    await media.put('thumb:b', blob('b'));
    const api = fakeApi(new Map([['photo:old', blob('o')]]));
    let off = false;
    const put = api.put;
    api.put = async (k, b) => ((off = true), put(k, b)); // the user turns it off during the first upload
    const r = await runBackup(api, media, [{ id: 'a' }, { id: 'b' }], { canRemove: true, stop: () => off });
    expect(r).toEqual({ ok: false, reason: 'stopped' });
    expect(api.calls.filter((c) => c[0] === 'put')).toHaveLength(1);
    expect(api.calls.filter((c) => c[0] === 'del')).toEqual([]);
    // stop() that is not true, or not a function, does not stop the run.
    const api2 = fakeApi(new Map([['photo:old', blob('o')]]));
    expect((await runBackup(api2, media, [{ id: 'a' }], { canRemove: true, stop: () => 1 })).removed).toBe(1);
    expect((await runBackup(fakeApi(new Map()), media, [{ id: 'a' }], { stop: true })).up).toBe(1);
  });
  test('a file that went away during the run is skipped, the other files go up', async () => {
    const media = createMedia(memoryAdapter());
    await media.put('thumb:a', blob('a'));
    await media.put('thumb:b', blob('b'));
    const half = { keys: () => media.keys(), get: async (k) => (k === 'thumb:a' ? null : media.get(k)), put: media.put };
    const api = fakeApi(new Map());
    expect((await runBackup(api, half, [{ id: 'a' }, { id: 'b' }])).up).toBe(1);
    expect(api.calls).toEqual([['put', 'thumb:b']]);
  });
  test('a stopped run with nothing to send removes nothing', async () => {
    const media = createMedia(memoryAdapter());
    const api = fakeApi(new Map([['photo:old', blob('o')]]));
    expect(await runBackup(api, media, [], { canRemove: true, stop: () => true })).toEqual({ ok: false, reason: 'stopped' });
    expect(api.calls.filter((c) => c[0] === 'del')).toEqual([]);
  });
  test('backupNote: calm notes near the limit, when full, and for waiting files', () => {
    const MB = 1048576;
    expect(backupNote(null)).toBe('');
    expect(backupNote({ bytes: 79 * MB, limit: 100 * MB })).toBe('');
    expect(backupNote({ bytes: 80 * MB, limit: 100 * MB })).toBe('The photo backup is almost full (80 of 100 MB). New photos may stay on this phone only.');
    expect(backupNote({ bytes: 96 * MB, limit: 100 * MB })).toContain('almost full');
    expect(backupNote({ bytes: 95 * MB, limit: 100 * MB, failed: 1 })).toBe('The photo backup is full. New photos stay on this phone. Export a zip to keep them safe.');
    expect(backupNote({ bytes: 94 * MB, limit: 100 * MB, failed: 1 })).toContain('almost full');
    expect(backupNote({ bytes: 99 * MB, limit: 100 * MB, failed: 0 })).toContain('almost full'); // full only when a file could not go up
    expect(backupNote({ bytes: 10, limit: 0, failed: 0 })).toBe('');
    expect(backupNote({ bytes: 10, limit: 0, failed: 3 })).toBe('3 photos are waiting to back up. They try again later.');
    expect(backupNote({ bytes: 10, limit: 1000 * MB, failed: 1 })).toBe('1 photo is waiting to back up. It tries again later.');
  });
  test('httpApi', async () => {
    const log = [];
    const reply = { status: 200, ok: true, json: async () => ({ keys: ['a'] }), blob: async () => 'B' };
    const f = async (u, o = {}) => (log.push([u, o.method || 'GET', o.headers && o.headers['content-type'], o.credentials]), reply);
    const api = httpApi(f);
    expect(await api.list()).toEqual({ keys: ['a'] });
    expect(await api.put('photo:x', blob('1', 'image/jpeg'))).toBe(true);
    expect(await api.get('thumb:e1')).toBe('B');
    await api.del('card:e1');
    expect(await api.wipe()).toBe(true);
    expect(log).toEqual([
      ['/api/backup', 'GET', undefined, 'same-origin'],
      ['/api/backup/photo%3Ax', 'PUT', 'image/jpeg', 'same-origin'],
      ['/api/backup/thumb%3Ae1', 'GET', undefined, 'same-origin'],
      ['/api/backup/card%3Ae1', 'DELETE', undefined, 'same-origin'],
      ['/api/backup', 'DELETE', undefined, 'same-origin'],
    ]);
    for (const status of [503, 404]) expect(await httpApi(async () => ({ status, ok: false }), '/b').list()).toBe(null);
    await expect(httpApi(async () => ({ status: 500, ok: false })).list()).rejects.toThrow('backup 500');
    const bad = httpApi(async () => ({ status: 500, ok: false }));
    expect(await bad.get('thumb:a')).toBe(null);
    expect(await bad.put('thumb:a', blob('1'))).toBe(false);
    expect(await bad.wipe()).toBe(false);
  });
});
test('a removal waits for a new sync: the photo of a color that the other phone just saved stays', async () => {
  const media = createMedia(memoryAdapter());
  const make = () => {
    const calls = [];
    return { calls, list: async () => ({ keys: ['photo:new', 'photo:old'], bytes: 1, limit: 9 }), put: async () => true, get: async () => null, del: async (k) => calls.push(k) };
  };
  const mine = [{ id: 'e1' }];
  const run = async (fresh) => {
    const api = make();
    const r = await runBackup(api, media, mine, { canRemove: true, fresh });
    return [api.calls, r.removed];
  };
  expect(await run(async () => ({ journal: [...mine, { id: 'e2', photoId: 'new' }], batches: [] }))).toEqual([['photo:old'], 1]);
  expect(await run(async () => ({ journal: mine, batches: [{ id: 'b', photoId: 'x' }] }))).toEqual([['photo:new', 'photo:old'], 2]);
  // no new sync: nothing goes away
  expect(await run(async () => null)).toEqual([[], 0]);
  // nothing to remove: no sync
  let asked = 0;
  await runBackup({ ...make(), list: async () => ({ keys: [] }) }, media, mine, { canRemove: true, fresh: async () => (asked++, null) });
  expect(asked).toBe(0);
});
