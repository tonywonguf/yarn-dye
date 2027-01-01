// The lists on the phone (src/data.js): two tabs, full storage, Undo and sync
// on the real store, the real merge rules and the real server/sync.js on a D1 fake.
import { expect, test, describe } from 'bun:test';
import { createStore, addEntry, removeEntry } from '../src/store.js';
import { createData } from '../src/data.js';
import { addFolder, deleteFolder, moveFolder } from '../src/folders.js';
import { parts, boundedBody, changedBody } from '../src/upload.js';
import { syncUser } from '../server/sync.js';
import { MAX_SKEW } from '../src/sync.js';
import { d1 } from './d1-fake.js';

const mem = () => {
  const m = new Map();
  return { m, full: () => false, getItem(k) { return m.has(k) ? m.get(k) : null; }, setItem(k, v) { if (this.full(k)) throw new Error('quota'); m.set(k, String(v)); }, removeItem: (k) => m.delete(k) };
};
const T = 1_800_000_000_000;
const ent = (id, x = {}) => ({ id, hex: '#FF6F61', name: id, note: '', savedAt: new Date(T).toISOString(), folderId: null, ...x });
let tabs = 0;
function phone(storage = mem(), offset = 0) {
  const p = { storage, t: T + offset, log: [], full: 0, local: 0 };
  p.store = createStore(storage, 'tab' + (tabs += 1));
  p.data = createData({ store: p.store, now: () => p.t, onChange: () => p.log.push('change'), onLocal: () => (p.local += 1), onFull: (local) => ((p.full += 1), (p.fullLocal = local)) });
  p.cur = p.data.cur;
  p.add = (id, x) => p.data.put('journal', addEntry(p.cur.journal, ent(id, x)));
  p.del = (id) => p.data.put('journal', removeEntry(p.cur.journal, id));
  p.ids = () => p.cur.journal.map((e) => e.id).sort().join(' ');
  p.disk = () => JSON.parse(storage.getItem('yd.v1.journal') || '[]').map((e) => e.id).sort().join(' ');
  return p;
}
// One sync in two steps, so that a test can change something while the request is in flight.
const send = async (db, p, real, body = p.data.body()) => {
  const sent = p.data.changed();
  const r = await syncUser(db, 'u', JSON.parse(JSON.stringify(body)), real);
  expect(r.status).toBe(200);
  return () => p.data.applyAnswer(r.body, sent);
};
const sync = async (db, p, real = p.t) => (await send(db, p, real))();
const row = (db, id) => db.raw.query('select t, deleted, data from sync_item where id = ?').get(id);

describe('changes', () => {
  test('a change is saved, stamped and announced; a reload has it', () => {
    const p = phone();
    p.add('a');
    expect([p.disk(), p.local, p.log.length, p.full]).toEqual(['a', 1, 1, 0]);
    expect(p.cur.meta.journal.a).toEqual({ t: T });
    const again = phone(p.storage);
    expect(again.ids()).toBe('a');
    expect(again.cur.meta.journal.a).toEqual({ t: T });
    expect([...p.data.changed()]).toEqual([['journal/a', T]]);
  });
  test('each kind goes to its own list and its own change times', () => {
    const p = phone();
    p.data.put('yarn', [{ id: 'y', brand: 'B', name: 'N', fibers: [], skeins: 1 }]);
    p.data.put('folder', [{ id: 'f', name: 'Bin', parent: null }]);
    p.data.put('color', [{ id: 'k', name: 'Sea', lab: [50, 1, 1], tol: 3, conf: 'high', note: '', createdAt: '' }]);
    const r = phone(p.storage).cur;
    expect([r.yarn[0].id, r.folders[0].id, r.colors[0].id]).toEqual(['y', 'f', 'k']);
    expect([r.meta.yarn.y.t, r.meta.folder.f.t, r.meta2.color.k.t]).toEqual([T, T, T]);
    expect(r.meta.journal).toEqual({});
  });
  test('profile and defaults are one item; a switch that does not sync gives no change time', () => {
    const p = phone();
    p.data.setProfile({ ...p.cur.profile, backupOff: true });
    expect(p.cur.profile.backupOff).toBe(true);
    expect(p.cur.meta.pref).toEqual({});
    p.data.setDefaults({ yarnG: 50 });
    expect(p.cur.settings).toEqual({ yarnG: 50, dosPct: 1, stockPct: 1, rounding: 'notebook' });
    expect(p.cur.meta.pref.profile).toEqual({ t: T });
    p.t += 5;
    p.data.setProfile({ ...p.cur.profile, name: ' Ana ' });
    const r = phone(p.storage).cur;
    expect([r.profile.name, r.profile.backupOff, r.settings.yarnG, r.meta.pref.profile.t]).toEqual(['Ana', true, 50, T + 5]);
  });
});

describe('Undo', () => {
  test('a color that a second phone saved in the meantime stays on both phones and on the server', async () => {
    const db = d1(['u']);
    const a = phone();
    const b = phone();
    a.add('one');
    await sync(db, a);
    const undo = a.del('one');
    b.t += 10;
    b.add('other');
    await sync(db, b);
    a.t += 20;
    await sync(db, a);
    expect(a.ids()).toBe('other');
    a.t += 1;
    undo();
    await sync(db, a);
    await sync(db, b);
    expect([a.ids(), b.ids(), row(db, 'other').deleted, row(db, 'one').deleted]).toEqual(['one other', 'one other', 0, 0]);
  });
  test('the Undo of an Undo gives the change again', () => {
    const p = phone();
    p.add('a');
    p.del('a')()();
    expect(p.ids()).toBe('');
  });
});

describe('two tabs on one phone', () => {
  test('an older tab does not write over what a newer tab saved, for a save, an edit and a delete', () => {
    const s = mem();
    phone(s).add('old');
    const one = phone(s);
    const two = phone(s);
    two.t += 10;
    two.add('two');
    two.data.put('journal', two.cur.journal.map((e) => (e.id === 'old' ? { ...e, note: 'edited' } : e)));
    one.t += 20;
    one.add('one');
    expect([one.ids(), one.disk()]).toEqual(['old one two', 'old one two']);
    expect(one.cur.journal.find((e) => e.id === 'old').note).toBe('edited');
    two.t += 30;
    two.del('old');
    expect([two.ids(), two.disk()]).toEqual(['one two', 'one two']);
    one.t += 40;
    one.add('three');
    expect(one.disk()).toBe('one three two');
  });
  test('absorb shows the other tab without a write; nothing new gives false', () => {
    const s = mem();
    const one = phone(s);
    const two = phone(s);
    two.add('x');
    const before = JSON.stringify([...s.m]);
    expect(one.data.absorb()).toBe(true);
    expect([one.ids(), one.log.length, one.local]).toEqual(['x', 1, 0]);
    expect(one.data.absorb()).toBe(false);
    expect(one.log.length).toBe(1);
    expect(JSON.stringify([...s.m])).toBe(before);
    expect(one.data.changed().get('journal/x')).toBe(T); // the other tab can close before it syncs
  });
  test('a sync answer also adds what the other tab wrote', () => {
    const s = mem();
    const one = phone(s);
    const two = phone(s);
    two.add('x');
    one.data.applyAnswer({ now: T });
    expect([one.ids(), one.log.length, one.disk(), one.store.loadMeta().journal]).toEqual(['x', 1, 'x', { x: { t: T } }]);
  });
  // A tab that only read the other tab writes something else. The change times that it
  // writes must be the ones of the lists on the phone, or an older copy of the server wins after a restart.
  test('after a read of the other tab, a write of another kind keeps the change times of that tab', async () => {
    const db = d1(['u']);
    const a = phone();
    a.add('e');
    a.add('gone');
    await sync(db, a);
    const b = phone(a.storage);
    a.t += 1000;
    a.data.put('journal', a.cur.journal.map((e) => (e.id === 'e' ? { ...e, note: 'new' } : e)));
    a.del('gone');
    b.t += 2000;
    expect(b.data.absorb()).toBe(true);
    b.data.put('yarn', [{ id: 'y', brand: 'B', name: 'N', fibers: [], skeins: 1 }]);
    const again = phone(a.storage, 3000); // both tabs closed before a sync
    expect(again.cur.meta.journal).toEqual({ e: { t: T + 1000 }, gone: { t: T + 1000, d: 1 } });
    await sync(db, again);
    expect([again.ids(), again.cur.journal[0].note]).toEqual(['e', 'new']);
  });
  test('the avatar of a new account does not write over the change times of the other tab', async () => {
    const db = d1(['u']);
    const a = phone();
    a.add('e');
    await sync(db, a);
    const b = phone(a.storage);
    b.t += 10;
    b.data.put('journal', b.cur.journal.map((e) => ({ ...e, note: 'new' })));
    a.log.length = 0;
    a.data.newOwner(); // this tab did not read the other tab before
    expect([a.cur.journal[0].note, a.log.length]).toEqual(['new', 2]);
    const again = phone(a.storage, 30);
    await sync(db, again);
    expect(again.cur.journal[0].note).toBe('new');
  });
  test('all kinds and the switches of the profile come across', () => {
    const s = mem();
    const one = phone(s);
    const two = phone(s);
    two.data.put('batch', [{ id: 'b', colorId: 'k', baseKey: 'y', base: '', at: new Date(T).toISOString(), lab: [1, 2, 3], target: [1, 2, 3] }]);
    two.data.setProfile({ ...two.cur.profile, name: 'Ana', syncOn: false, backupOff: true, recent: ['#112233'] });
    two.data.setDefaults({ yarnG: 42 });
    one.data.absorb();
    expect([one.cur.batches.length, one.cur.profile.name, one.cur.profile.syncOn, one.cur.profile.backupOff, one.cur.profile.recent, one.cur.settings.yarnG]).toEqual([1, 'Ana', false, true, ['#112233'], 42]);
  });
  test('a switch that the user changes here stays, also when the other tab wrote something else', () => {
    const s = mem();
    const one = phone(s);
    const two = phone(s);
    two.data.setProfile({ ...two.cur.profile, recent: ['#112233'] });
    one.data.setProfile({ ...one.cur.profile, syncOn: false, backupOff: true });
    expect([one.cur.profile.syncOn, one.cur.profile.backupOff, one.cur.profile.recent]).toEqual([false, true, ['#112233']]);
    const r = phone(s).cur.profile;
    expect([r.syncOn, r.backupOff, r.recent]).toEqual([false, true, ['#112233']]);
    two.add('x');
    one.data.setProfile({ ...one.cur.profile, recent: ['#445566'] });
    expect([one.cur.profile.recent, phone(s).cur.profile.recent, one.ids()]).toEqual([['#445566'], ['#445566'], 'x']);
  });
  test('a switch of the other tab shows here; the same switches show nothing new', () => {
    const s = mem();
    const one = phone(s);
    const two = phone(s);
    two.data.setProfile({ ...two.cur.profile, backupOff: true });
    expect([one.data.absorb(), one.log.length, one.cur.profile.backupOff]).toEqual([true, 1, true]);
    two.data.setProfile({ ...two.cur.profile, backupOff: true });
    expect([one.data.absorb(), one.log.length]).toEqual([false, 1]);
  });
  test('unchanged default jars are not marked as changes', () => {
    const s = mem();
    const one = phone(s);
    phone(s).add('x');
    one.data.absorb();
    expect([...one.data.changed().keys()]).toEqual(['journal/x']);
  });
});

describe('full storage', () => {
  test('says it, keeps the change in memory, and stores it when there is room again', async () => {
    const p = phone();
    p.add('a');
    p.storage.full = (k) => k === 'yd.v1.journal';
    p.t += 1;
    p.add('b');
    expect([p.full, p.fullLocal, p.ids(), p.disk()]).toEqual([1, true, 'a b', 'a']);
    // no change time on the phone is ahead of its data
    expect(p.store.loadMeta().journal).toEqual({ a: { t: T } });
    // a sync still sends it
    const db = d1(['u']);
    for (const n of [2, 3]) {
      await sync(db, p);
      expect(row(db, 'b').deleted).toBe(0);
      expect([p.full, p.fullLocal]).toEqual([n, false]);
      expect(p.store.loadMeta().journal).toEqual({ a: { t: T } });
    }
    p.storage.full = () => false;
    p.t += 1;
    p.data.put('folder', [{ id: 'f', name: 'Bin', parent: null }]);
    expect([p.disk(), p.full]).toEqual(['a b', 3]);
    expect(p.store.loadMeta().journal.b.t).toBe(T + 1);
  });
  test('change times that cannot be stored are also a full storage', () => {
    for (const key of ['yd.v1.sync', 'yd.v1.sync2', 'yd.v1.profile', 'yd.v1.settings']) {
      const p = phone();
      p.storage.full = (k) => k === key;
      p.data.setDefaults({ yarnG: 10 });
      expect([key, p.full]).toEqual([key, 1]);
    }
  });
});

describe('sync', () => {
  test('no news: nothing on the screen changes and the lists stay the same objects', async () => {
    const db = d1(['u']);
    const p = phone();
    p.add('a');
    await sync(db, p);
    const { journal, shelf, settings } = p.cur;
    const n = p.log.length;
    p.t += 30_000;
    expect(await sync(db, p)).toEqual({ healed: false });
    expect(p.log.length).toBe(n);
    expect([p.cur.journal === journal, p.cur.shelf === shelf, p.cur.settings === settings]).toEqual([true, true, true]);
    expect(p.store.loadMeta().last).toBe(p.t);
  });
  test('the newest journal entry comes first, and pulled data is on the phone after a reload', async () => {
    const db = d1(['u']);
    const a = phone();
    const b = phone();
    a.add('old', { savedAt: '2026-01-01' });
    a.data.setDefaults({ yarnG: 33 });
    b.add('new', { savedAt: '2026-02-01' });
    await sync(db, a);
    await sync(db, b);
    expect(b.cur.journal.map((e) => e.id)).toEqual(['new', 'old']);
    const again = phone(b.storage);
    expect([again.ids(), again.cur.settings.yarnG, again.cur.meta.journal.old.t]).toEqual(['new old', 33, T]);
  });
  test('the order of the lists: journal by date, yarn as it was, new yarn at the end', async () => {
    const db = d1(['u']);
    const a = phone();
    const b = phone();
    const yarn = (id) => ({ id, brand: 'B', name: id, fibers: [], skeins: 1 });
    a.add('new', { savedAt: '2026-03-01' });
    a.add('old', { savedAt: '2026-01-01' });
    a.data.put('yarn', [yarn('a')]);
    b.add('mid', { savedAt: '2026-02-01' });
    b.data.put('yarn', [yarn('z'), yarn('b')]);
    await sync(db, a);
    await sync(db, b);
    expect(b.cur.journal.map((e) => e.id)).toEqual(['new', 'mid', 'old']);
    expect(b.cur.yarn.map((y) => y.id)).toEqual(['z', 'b', 'a']);
  });
  test('an item from the server is cleaned before it is used', () => {
    const p = phone();
    p.data.applyAnswer({ yarn: [{ id: 'y', t: T, data: { id: 'y', brand: 'B', name: 'N', fibers: 'wool', skeins: 'many', extra: 1 } }] });
    const { fibers, skeins, extra } = p.cur.yarn[0];
    expect([Array.isArray(fibers), typeof skeins, extra]).toEqual([true, 'number', undefined]);
  });
  test('sign-in gives the avatar the color of the account, but never changes a chosen color', () => {
    const p = phone();
    const colors = ['one', 'two', 'three'].map((id) => {
      p.store.saveAccount({ id });
      p.data.newOwner();
      return p.cur.profile.color;
    });
    expect(new Set(colors).size).toBeGreaterThan(1);
    expect(phone(p.storage).cur.profile.color).toBe(colors[2]);
    expect(p.data.changed().size).toBe(0);
    p.data.setProfile({ ...p.cur.profile, color: '#123456', colorSet: true });
    p.data.newOwner();
    expect(p.cur.profile.color).toBe('#123456');
  });
  test('a change during the request stays a change; a sent change does not', async () => {
    const db = d1(['u']);
    const p = phone();
    p.add('a');
    const get = await send(db, p, T);
    p.data.put('journal', p.cur.journal.map((e) => ({ ...e, note: 'second' }))); // the same millisecond
    p.add('b');
    get();
    expect([...p.data.changed().keys()].sort()).toEqual(['journal/a', 'journal/b']);
    expect(p.cur.journal.find((e) => e.id === 'a').note).toBe('second');
    await sync(db, p);
    expect(p.data.changed().size).toBe(0);
    expect(JSON.parse(row(db, 'a').data).note).toBe('second');
  });
  test('a phone clock 2 days ahead: the refused change is corrected and goes to the server', async () => {
    const db = d1(['u']);
    const p = phone(mem(), 2 * 864e5);
    p.add('a');
    p.del('a');
    p.add('b');
    expect(await sync(db, p, T)).toEqual({ healed: true });
    expect(p.cur.meta.journal).toEqual({ a: { t: T, d: 1 }, b: { t: T } });
    expect(row(db, 'b')).toBeNull();
    expect(p.data.changed().has('journal/b')).toBe(true);
    expect(await sync(db, p, T + 1)).toEqual({ healed: false });
    expect([row(db, 'a').deleted, row(db, 'b').deleted]).toEqual([1, 0]);
    expect(p.data.changed().size).toBe(0);
  });
  test('a corrected change still wins over the copy of the server that it changed', async () => {
    const db = d1(['u']);
    const other = phone(mem(), 5 * 36e5); // 5 h ahead: the server takes it
    other.add('a');
    await sync(db, other, T);
    const p = phone(mem(), 2 * 864e5);
    await sync(db, p, T);
    p.data.put('journal', p.cur.journal.map((e) => ({ ...e, note: 'mine' })));
    await sync(db, p, T);
    await sync(db, p, T);
    expect(JSON.parse(row(db, 'a').data).note).toBe('mine');
  });
  test('a color without a hex does not come in', () => {
    const p = phone();
    p.data.applyAnswer({ now: T, journal: [{ id: 'bad', t: T, data: { id: 'bad' } }, { id: 'a', t: T, data: ent('a') }] });
    expect(p.ids()).toBe('a');
  });
  test('an answer without a time corrects nothing', () => {
    const p = phone(mem(), 2 * 864e5);
    p.add('a');
    expect(p.data.applyAnswer({})).toEqual({ healed: false });
    expect(p.ids()).toBe('a');
  });
  test('2001 colors sync in parts', async () => {
    const db = d1(['u']);
    const s = mem();
    s.setItem('yd.v1.journal', JSON.stringify(Array.from({ length: 2001 }, (_, i) => ent('c' + i))));
    const p = phone(s);
    const list = parts(p.data.body());
    expect(list.length).toBe(3);
    for (const x of list) await (await send(db, p, T, x))();
    expect(db.raw.query("select count(*) n from sync_item where kind = 'journal'").get().n).toBe(2001);
  });
  test('page leave: only the changes that are not sent', async () => {
    const db = d1(['u']);
    const p = phone();
    for (let i = 0; i < 200; i++) p.add('c' + i);
    await sync(db, p);
    p.t += 5;
    p.add('last');
    const body = changedBody(p.data.body(), p.data.changed());
    expect(body.journal.map((x) => x.id)).toEqual(['last']);
    expect([body.shelf, body.pref, body.color]).toEqual([[], [], []]);
    // a clock step back: the bounded body still has the change
    expect(boundedBody(p.data.body(), p.t + 60_000, p.data.changed()).journal.map((x) => x.id)).toEqual(['last']);
  });
  test('forget: the lists and their change times stay, also those of the other tab', () => {
    const p = phone();
    p.add('a');
    const other = phone(p.storage);
    other.t += 5;
    other.add('b');
    p.data.forget();
    const r = phone(p.storage);
    expect([r.ids(), r.cur.meta.journal, r.cur.meta.last, p.data.changed().size]).toEqual(['a b', { a: { t: T }, b: { t: T + 5 } }, 0, 0]);
  });
  test('a new account after "Delete my data": what the user removed stays away, and an older copy does not win', async () => {
    const a = phone();
    const jar = a.cur.shelf[0].id;
    a.data.put('shelf', a.cur.shelf.filter((d) => d.id !== jar));
    a.add('e');
    const old = d1(['u']);
    const b = phone();
    await sync(old, a);
    await sync(old, b);
    a.t += 10;
    a.data.put('journal', a.cur.journal.map((e) => ({ ...e, note: 'new' })));
    a.data.forget();
    const db = d1(['u']);
    for (const p of [b, a, b, phone()]) {
      await sync(db, p);
      expect(p.cur.shelf.some((d) => d.id === jar)).toBe(false);
    }
    expect([a.cur.journal[0].note, b.cur.journal[0].note]).toEqual(['new', 'new']);
  });
  test('the limit for a clock is one day', () => expect(MAX_SKEW).toBe(864e5));
});

// A conflict of two phones leaves no bin without a way to it.
describe('bins of two phones', () => {
  const bins = (cur) => cur.folders.map((f) => `${f.id}<${f.parent ?? ''}`).sort().join(' ');
  async function two(folders) {
    const db = d1(['u']);
    const [a, b] = [phone(), phone()];
    a.data.put('folder', folders);
    for (const p of [a, b]) await sync(db, p);
    const all = async () => {
      for (const p of [a, b, a]) await sync(db, p);
      return [bins(a.cur), bins(b.cur)];
    };
    return { db, a, b, all };
  }
  const P = { id: 'p', name: 'P', parent: null };
  test('one phone unpacks a bin, the other makes a bin in it: the new bin is at the top, with its color', async () => {
    const { a, b, all } = await two([P]);
    a.t += 10;
    a.data.put('folder', deleteFolder(a.cur.folders, a.cur.journal, 'p').folders);
    b.t += 5;
    b.data.put('folder', addFolder(b.cur.folders, 'C', 'p', 'c'));
    b.add('x', { folderId: 'c' });
    expect(await all()).toEqual(['c<', 'c<']);
    expect([a.ids(), b.ids()]).toEqual(['x', 'x']);
    expect(phone(a.storage).cur.folders).toEqual(a.cur.folders);
  });
  test('the bin comes back: the inner bin goes into it again', async () => {
    const { a, b, all } = await two([P]);
    a.t += 10;
    const undo = a.data.put('folder', []);
    b.t += 5;
    b.data.put('folder', addFolder(b.cur.folders, 'C', 'p', 'c'));
    expect(await all()).toEqual(['c<', 'c<']);
    a.t += 10;
    undo();
    expect(await all()).toEqual(['c<p p<', 'c<p p<']);
  });
  test('each phone moves one bin into the other: one of them is at the top, the same on both phones', async () => {
    const { db, a, b, all } = await two([{ id: 'x', name: 'X', parent: null }, { id: 'y', name: 'Y', parent: null }]);
    a.t += 10;
    a.data.put('folder', moveFolder(a.cur.folders, 'x', 'y'));
    b.t += 5;
    b.data.put('folder', moveFolder(b.cur.folders, 'y', 'x'));
    expect(await all()).toEqual(['x< y<x', 'x< y<x']);
    // The next sync has no news, so nothing on the screen changes.
    a.log.length = 0;
    await sync(db, a);
    expect(a.log).toEqual([]);
    // A move after that holds on both phones.
    b.t += 20;
    b.data.put('folder', moveFolder(b.cur.folders, 'x', null).map((f) => (f.id === 'y' ? { ...f, name: 'New' } : f)));
    expect(await all()).toEqual(['x< y<x', 'x< y<x']);
    expect(a.cur.folders.find((f) => f.id === 'y').name).toBe('New');
  });
  const ring = async () => {
    const t = await two([{ id: 'x', name: 'X', parent: null }, { id: 'y', name: 'Y', parent: null }]);
    t.a.t += 10;
    t.a.data.put('folder', moveFolder(t.a.cur.folders, 'x', 'y'));
    t.b.t += 5;
    t.b.data.put('folder', moveFolder(t.b.cur.folders, 'y', 'x'));
    return t;
  };
  test('two bins that were in each other: the user moves the inner one to the top, and the other one stays at the top', async () => {
    const { a, all } = await ring();
    expect(await all()).toEqual(['x< y<x', 'x< y<x']);
    a.t += 20;
    a.data.put('folder', moveFolder(a.cur.folders, 'y', null));
    expect(await all()).toEqual(['x< y<', 'x< y<']);
  });
  test('two bins that were in each other: a rename that the other phone did in that time stays', async () => {
    const { db, a, b, all } = await ring();
    await sync(db, a);
    await sync(db, b); // b opens the ring now
    a.t += 7; // later than each move
    a.data.put('folder', a.cur.folders.map((f) => (f.id === 'x' ? { ...f, name: 'Mine' } : f)));
    expect(await all()).toEqual(['x< y<x', 'x< y<x']);
    expect([a, b].map((p) => p.cur.folders.find((f) => f.id === 'x').name)).toEqual(['Mine', 'Mine']);
  });
  test('two bins that were in each other: the changed bin goes to the server one time', async () => {
    const { db, a, b } = await ring();
    expect(await sync(db, a)).toEqual({ healed: false });
    expect(await sync(db, b)).toEqual({ healed: true }); // so the app syncs again soon
    expect([...b.data.changed().keys()]).toEqual(['folder/x']);
    expect(await sync(db, b)).toEqual({ healed: false });
    expect([...b.data.changed().keys()]).toEqual([]);
    await sync(db, a);
    expect([...a.data.changed().keys()]).toEqual([]);
  });
});
