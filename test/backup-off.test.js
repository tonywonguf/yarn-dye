// Photo backup off and the delete of the backed-up photos: the hook of the app
// (src/ui/use-backup.js) with its real client, a server behind fetch and a photo store in memory.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { h, render } from 'preact';
import { wipeText } from '../src/profile.js';
import { fakeIdb } from './idb-fake.js';

const before = { localStorage: globalThis.localStorage, indexedDB: globalThis.indexedDB, fetch: globalThis.fetch };
const kept = new Map([['yd.v1.account', JSON.stringify({ signedIn: true, id: 'u1', name: 'Ana', email: 'ana@example.com' })]]);
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
globalThis.indexedDB = fakeIdb();
const srv = {};
globalThis.fetch = async (url, o = {}) => {
  const key = decodeURIComponent(String(url).split('/api/backup/')[1] || '');
  const method = o.method || 'GET';
  srv.log.push(`${method} ${key}`.trim());
  if (srv.offline) throw new TypeError('Load failed');
  if (srv.status) return new Response(null, { status: srv.status });
  if (method === 'PUT') {
    if (srv.full) return new Response(null, { status: 507 });
    await srv.slow;
    srv.files.set(key, await o.body.text());
    return new Response(null, { status: 201 });
  }
  if (method === 'DELETE') {
    await srv.gate;
    if (key) srv.files.delete(key);
    else srv.files.clear();
    return Response.json({ ok: true });
  }
  if (key) return new Response(srv.files.get(key));
  return Response.json({ keys: [...srv.files.keys()], bytes: 10 * srv.files.size, limit: 1000 });
};
const { useBackup } = await import('../src/ui/use-backup.js');
const { media } = await import('../src/ui/services.js');
afterAll(() => Object.assign(globalThis, before));

// One phone: the lists, the hook and the messages. The files in `here` are on this phone.
async function phone({ here = [], journal = [], off = false, syncOn = true, sync = async () => {} } = {}) {
  const cur = { current: { profile: { backupOff: off, syncOn }, journal, batches: [] } };
  const says = [];
  let b;
  const App = () => ((b = useBackup({ cur, setProfile: (p) => (cur.current.profile = p), setToast: (t) => says.push(t), syncNow: async () => (await sync(), true), canRemove: () => true })), null);
  render(h(App), { childNodes: [], firstChild: null, nodeType: 1 });
  for (const k of here) await media.put(k, new Blob([k], { type: 'image/jpeg' }));
  return { cur, says, on: () => !cur.current.profile.backupOff, get backup() { return b; } };
}
const color = (id) => ({ id, photoId: id, hasThumb: true });
beforeEach(() => {
  globalThis.indexedDB.files.clear();
  Object.assign(srv, { files: new Map(), log: [], offline: false, full: false, status: 0, slow: null, gate: null });
});

test('off keeps the photos that only the backup has, and asks the server for nothing', async () => {
  srv.files = new Map([['photo:a', 'old phone'], ['thumb:a', 'old phone']]);
  const p = await phone({ journal: [color('a')] });
  await p.backup.setOn(false);
  expect([p.on(), [...srv.files.keys()], srv.log]).toEqual([false, ['photo:a', 'thumb:a'], []]);
  expect(p.says).toEqual([{ text: 'Photo backup is off. The photos that are in it stay there.' }]);
  // On again: the photos come to this phone.
  await p.backup.setOn(true);
  expect(p.on()).toBe(true);
  expect(await (await media.get('photo:a')).blob.text()).toBe('old phone');
  expect(p.says[1]).toEqual({ text: 'Photo backup is on. Your photos now also live in your private backup.' });
});
test('no photo goes up while sync is off: its color is not on the server, so another phone would remove it', async () => {
  const p = await phone({ here: ['photo:a'], journal: [color('a')], syncOn: false });
  await p.backup.check();
  await Bun.sleep(5);
  expect([srv.log, srv.files.size]).toEqual([['GET'], 0]);
  p.cur.current.profile.syncOn = true;
  await p.backup.check();
  while (!srv.files.size) await Bun.sleep(1);
  expect([...srv.files.keys()]).toEqual(['photo:a']);
});
test('on while sync is off: the message says that the backup waits', async () => {
  const p = await phone({ here: ['photo:a'], journal: [color('a')], off: true, syncOn: false });
  await p.backup.setOn(true);
  expect([p.on(), srv.log, p.says]).toEqual([true, [], [{ text: 'Photo backup is on. It starts when sync is on.' }]]);
});
test('photos that are deleted while sync is off stay deleted', async () => {
  srv.files = new Map([['photo:a', 'x']]);
  const p = await phone({ here: ['photo:a'], journal: [color('a')], syncOn: false });
  expect(await p.backup.wipe()).toBe('');
  p.cur.current.profile = { ...p.cur.current.profile, syncOn: true };
  await p.backup.check();
  await Bun.sleep(20);
  expect([p.on(), srv.files.size]).toEqual([false, 0]);
});
test('no photo goes up while the delete is on its way', async () => {
  srv.files = new Map(); // the server has deleted them, and its answer is on the way
  const p = await phone({ here: ['photo:a'], journal: [color('a')], syncOn: false });
  let open;
  srv.gate = new Promise((r) => (open = r));
  const done = p.backup.wipe();
  p.cur.current.profile = { ...p.cur.current.profile, syncOn: true };
  await p.backup.check();
  await Bun.sleep(20);
  open();
  expect(await done).toBe('');
  expect(srv.log.filter((l) => l.startsWith('PUT'))).toEqual([]);
});
test('off without a network stays off', async () => {
  srv.offline = true;
  const p = await phone();
  await p.backup.setOn(false);
  expect(p.on()).toBe(false);
  expect(p.says[0].fail).toBeUndefined();
});
test('on, but a photo does not go up: the message says so', async () => {
  const some = { text: 'Photo backup is on. Some photos are not in it yet. The app tries again later.' };
  for (const fault of [{ offline: true }, { full: true }]) {
    Object.assign(srv, { offline: false, full: false }, fault);
    const p = await phone({ here: ['photo:a'], journal: [color('a')], off: true });
    await p.backup.setOn(true);
    expect([p.on(), p.says]).toEqual([true, [some]]);
  }
});
test('off during a run: the file on its way is the last one', async () => {
  let land;
  srv.slow = new Promise((r) => (land = r));
  const p = await phone({ here: ['photo:a', 'photo:b', 'photo:c'], journal: ['a', 'b', 'c'].map(color) });
  const run = p.backup.setOn(true);
  while (!srv.log.some((l) => l.startsWith('PUT'))) await Bun.sleep(1);
  await p.backup.setOn(false);
  land();
  await run;
  expect(srv.log).toEqual(['GET', 'PUT photo:a']);
  expect([p.on(), [...srv.files.keys()], p.says.length]).toEqual([false, ['photo:a'], 1]);
});
test('off while the run waits for the sync: nothing goes away from the backup', async () => {
  srv.files = new Map([['photo:a', '1'], ['photo:old', '2']]);
  let b;
  const p = await phone({ here: ['photo:a'], journal: [color('a')], sync: () => b.setOn(false) });
  b = p.backup;
  await p.backup.setOn(true);
  expect([p.on(), [...srv.files.keys()], srv.log]).toEqual([false, ['photo:a', 'photo:old'], ['GET']]);
});
test('off during the removals: the one on its way is the last one', async () => {
  srv.files = new Map([['photo:x', '1'], ['photo:y', '2']]);
  let land;
  srv.gate = new Promise((r) => (land = r));
  const p = await phone();
  const run = p.backup.setOn(true);
  while (!srv.log.some((l) => l.startsWith('DELETE'))) await Bun.sleep(1);
  await p.backup.setOn(false);
  land();
  await run;
  expect([srv.log, [...srv.files.keys()]]).toEqual([['GET', 'DELETE photo:x'], ['photo:y']]);
});
test('the question names the pictures that this phone does not have', async () => {
  srv.files = new Map([['photo:a', '1'], ['thumb:a', '2'], ['photo:b', '3']]);
  const p = await phone({ here: ['photo:b'], journal: [color('b')], off: true });
  expect(await p.backup.askWipe()).toBe(wipeText(2));
  expect([p.says, srv.files.size]).toEqual([[], 3]);
});
test('no question when the backup has no photos, is not there, or does not answer', async () => {
  const p = await phone({ off: true });
  expect(await p.backup.askWipe()).toBe('');
  srv.status = 503;
  expect(await p.backup.askWipe()).toBe('');
  srv.offline = true;
  expect(await p.backup.askWipe()).toBe('');
  const away = { text: 'Could not reach the backup. Try again when online.', fail: true };
  expect(p.says).toEqual([{ text: 'There are no photos in your private backup.' }, away, away]);
});
test('the delete removes each server copy, and the photos on the phone stay', async () => {
  srv.files = new Map([['photo:a', '1'], ['photo:b', '2']]);
  const p = await phone({ here: ['photo:a'], journal: [color('a')], off: true });
  p.backup.check();
  while (!p.backup.state.bytes) await Bun.sleep(1);
  let open;
  srv.gate = new Promise((r) => (open = r));
  const done = p.backup.wipe();
  await Bun.sleep(1);
  expect([p.backup.state.wiping, p.backup.state.bytes]).toEqual([true, 20]);
  open();
  expect(await done).toBe('');
  await Bun.sleep(1);
  expect([p.backup.state.wiping, p.backup.state.bytes]).toEqual([false, 0]);
  expect([srv.files.size, await media.keys(), p.on()]).toEqual([0, ['photo:a'], false]);
  expect(p.says).toEqual([{ text: 'The photos in your private backup are deleted.' }]);
});
test('a file that is on its way when the user deletes goes away too', async () => {
  let land;
  srv.slow = new Promise((r) => (land = r));
  const p = await phone({ here: ['photo:a'], journal: [color('a')] });
  const run = p.backup.setOn(true);
  while (!srv.log.some((l) => l.startsWith('PUT'))) await Bun.sleep(1);
  await p.backup.setOn(false);
  const gone = p.backup.wipe();
  await Bun.sleep(1);
  land();
  await run;
  expect(await gone).toBe('');
  expect(srv.files.size).toBe(0);
  expect(srv.log).toEqual(['GET', 'PUT photo:a', 'DELETE', 'DELETE']);
});
test('a delete that does not work says so, and the switch stays off', async () => {
  srv.files = new Map([['photo:a', '1']]);
  const p = await phone({ off: true });
  p.backup.check();
  while (!p.backup.state.bytes) await Bun.sleep(1);
  for (const fault of [{ status: 500 }, { offline: true }]) {
    Object.assign(srv, { status: 0 }, fault);
    expect(await p.backup.wipe()).toBe('Could not reach the backup. Try again when online.');
  }
  await Bun.sleep(1);
  expect([p.on(), srv.files.size, p.says, p.backup.state.wiping, p.backup.state.bytes]).toEqual([false, 1, [], false, 10]);
});
test('the text of the question', () => {
  const end = ' The photos on this phone stay. Another phone with photo backup on sends its photos again.';
  expect(wipeText(0)).toBe(`This deletes every photo in your private backup.${end}`);
  expect(wipeText(1)).toBe(`This deletes every photo in your private backup. 1 picture in it is not on this phone, and you can lose it. Turn photo backup on to get it first.${end}`);
  expect(wipeText(12)).toBe(`This deletes every photo in your private backup. 12 pictures in it are not on this phone, and you can lose them. Turn photo backup on to get them first.${end}`);
});
