import { describe, expect, test } from 'bun:test';
import { CATALOG, DEFAULT_SHELF_IDS, byId, search, CATALOG_SOURCES } from '../src/catalog.js';
import * as S from '../src/store.js';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m };
}

describe('catalog', () => {
  test('has both brands and the nine start jars', () => {
    expect(CATALOG.filter((d) => d.brand === 'Jacquard').length).toBeGreaterThan(40);
    expect(CATALOG.filter((d) => d.brand === 'Dharma').length).toBeGreaterThan(80);
    for (const id of DEFAULT_SHELF_IDS) expect(byId(id)).toBeTruthy();
    expect(CATALOG_SOURCES.length).toBe(2);
  });
  test('search by number', () => {
    const r = search('624');
    expect(r[0].dye.id).toBe('Jacquard 624');
    expect(r[0].by).toBe('number');
    expect(search('42').some((h) => h.dye.id === 'Dharma 424')).toBe(true);
    expect(search('42')[0].dye.number.startsWith('42')).toBe(true);
  });
  test('search by name, partial and multi word, any case', () => {
    expect(search('turq').map((h) => h.dye.id)).toEqual(expect.arrayContaining(['Jacquard 624', 'Dharma 424']));
    expect(search('TRUE turq')[0].dye.id).toBe('Dharma 424');
    expect(search('turq')[0].score).toBe(0);
    expect(search('zzzz')).toEqual([]);
  });
  test('search by brand filter', () => {
    const r = search('turq', { brand: 'Dharma' });
    expect(r.every((h) => h.dye.brand === 'Dharma')).toBe(true);
  });
  test('search by color sorts by CIEDE2000', () => {
    const r = search('#00B6EA');
    expect(r[0].dye.id).toBe('Dharma 424');
    expect(r[0].score).toBeCloseTo(0, 6);
    for (let i = 1; i < r.length; i++) expect(r[i].score).toBeGreaterThanOrEqual(r[i - 1].score);
    expect(search('00b6ea')[0].dye.id).toBe('Dharma 424');
  });
  test('empty query lists the pool up to the limit', () => {
    expect(search('', { limit: 5 }).length).toBe(5);
    expect(search('  ', { brand: 'Jacquard', limit: 500 }).length).toBe(CATALOG.filter((d) => d.brand === 'Jacquard').length);
  });
});

describe('store', () => {
  test('first start gives the nine start jars and default settings', () => {
    const st = S.createStore(memStorage());
    expect(st.loadShelf().map((d) => d.id)).toEqual(DEFAULT_SHELF_IDS);
    expect(st.loadSettings()).toEqual(S.DEFAULT_SETTINGS);
    expect(st.loadJournal()).toEqual([]);
  });
  test('shelf add, delete and role change persist', () => {
    const mem = memStorage();
    const st = S.createStore(mem);
    let shelf = st.loadShelf();
    shelf = S.removeJar(shelf, 'Jacquard 643');
    shelf = S.addJar(shelf, byId('Dharma 410'));
    shelf = S.addJar(shelf, byId('Dharma 410'));
    shelf = S.setRole(shelf, 'Dharma 410', 'cyan');
    shelf = S.setRole(shelf, 'Dharma 410', 'purple');
    st.saveShelf(shelf);
    const back = S.createStore(mem).loadShelf();
    expect(back.map((d) => d.id)).not.toContain('Jacquard 643');
    expect(back.filter((d) => d.id === 'Dharma 410').length).toBe(1);
    expect(back.find((d) => d.id === 'Dharma 410').role).toBe('cyan');
  });
  test('an emptied shelf stays empty', () => {
    const mem = memStorage();
    S.createStore(mem).saveShelf([]);
    expect(S.createStore(mem).loadShelf()).toEqual([]);
  });
  test('custom jars are cleaned', () => {
    const shelf = S.addJar([], { id: 'x1', name: 'Mine', brand: '', hex: 'abc', role: 'yellow', custom: true });
    expect(shelf[0]).toEqual({ id: 'x1', brand: 'Custom', number: '', name: 'Mine', hex: '#AABBCC', role: 'yellow', custom: true, fluorescent: false });
    expect(S.addJar([], { id: 'x2', hex: 'nothex', role: 'yellow' })).toEqual([]);
    expect(S.addJar([], { id: 'x3', hex: '#000', role: 'green' })).toEqual([]);
    expect(S.addJar([], { hex: '#000', role: 'black' })).toEqual([]);
  });
  test('broken storage falls back safely', () => {
    const st = S.createStore(memStorage({ 'yd.v1.shelf': '{bad json', 'yd.v1.journal': '"x"', 'yd.v1.settings': 'null' }));
    expect(st.loadShelf().length).toBe(9);
    expect(st.loadJournal()).toEqual([]);
    expect(st.loadSettings()).toEqual(S.DEFAULT_SETTINGS);
    const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
    const t = S.createStore(throwing);
    expect(t.loadShelf().length).toBe(9);
    expect(t.saveShelf([])).toBe(false);
  });
  test('settings keep valid values only', () => {
    const mem = memStorage();
    const st = S.createStore(mem);
    expect(st.saveSettings({ yarnG: 250, dosPct: -1, stockPct: 'x', rounding: 'precise' })).toBe(true);
    expect(st.loadSettings()).toEqual({ yarnG: 250, dosPct: 1, stockPct: 1, rounding: 'precise' });
    st.saveSettings({ rounding: 'weird' });
    expect(st.loadSettings().rounding).toBe('notebook');
  });
  test('journal add and remove, newest first, bad rows dropped', () => {
    const mem = memStorage();
    const st = S.createStore(mem);
    let j = S.addEntry([], { hex: '#FF6F61', name: 'Coral' });
    j = S.addEntry(j, { hex: '#367588', name: 'Teal' });
    expect(j[0].name).toBe('Teal');
    expect(j[0].id).not.toBe(j[1].id);
    expect(typeof j[0].savedAt).toBe('string');
    st.saveJournal([...j, { hex: 'nothex', id: 'z' }, null, { hex: '#FFF' }]);
    expect(st.loadJournal().length).toBe(2);
    expect(S.removeEntry(j, j[0].id).map((e) => e.name)).toEqual(['Coral']);
  });
});

describe('ui state and saved settings', () => {
  test('color data is closed at the start, unless the user chose open', () => {
    const mem = memStorage();
    const st = S.createStore(mem);
    expect(S.metaOpenAtStart(st.loadUi())).toBe(false);
    // Old saved state from the first-visit rule: a visit with no choice stays closed.
    mem.setItem('yd.v1.ui', JSON.stringify({ seenRecipe: true }));
    expect(S.metaOpenAtStart(S.createStore(mem).loadUi())).toBe(false);
    st.saveUi({ metaOpen: true });
    expect(S.metaOpenAtStart(S.createStore(mem).loadUi())).toBe(true);
    st.saveUi({ metaOpen: false });
    expect(S.metaOpenAtStart(S.createStore(mem).loadUi())).toBe(false);
  });
  test('bad ui data falls back', () => {
    const mem = memStorage();
    mem.setItem('yd.v1.ui', '{bad');
    expect(S.createStore(mem).loadUi()).toEqual({ metaOpen: null, upload: { acct: '', from: 0, n: 0, diffs: 0, off: false }, persistAsked: false, homeTip: false });
    // the flags of the first save stay: the Home Screen tip shows one time
    S.createStore(mem).saveUi({ metaOpen: true, persistAsked: true, homeTip: true });
    expect(S.createStore(mem).loadUi()).toMatchObject({ metaOpen: true, persistAsked: true, homeTip: true });
    mem.setItem('yd.v1.ui', JSON.stringify({ seenRecipe: 'yes', metaOpen: 3 }));
    expect(S.createStore(mem).loadUi()).toMatchObject({ metaOpen: null, upload: { acct: '', from: 0, n: 0, diffs: 0, off: false } });
  });
  test('cleanSettings keeps valid values and fills defaults', () => {
    expect(S.cleanSettings({ yarnG: 250, dosPct: 2, stockPct: 0.5, rounding: 'precise' })).toEqual({ yarnG: 250, dosPct: 2, stockPct: 0.5, rounding: 'precise' });
    expect(S.cleanSettings({ yarnG: -1, dosPct: 'x', rounding: 'odd' })).toEqual(S.DEFAULT_SETTINGS);
    expect(S.cleanSettings(null)).toEqual(S.DEFAULT_SETTINGS);
    expect(S.cleanSettings({ yarnG: 0, dosPct: 0, stockPct: 0 })).toEqual(S.DEFAULT_SETTINGS);
  });
  test('setRole changes only the named jar', () => {
    const shelf = S.defaultShelf();
    const next = S.setRole(shelf, 'Jacquard 643', 'black');
    expect(next.find((d) => d.id === 'Jacquard 643').role).toBe('black');
    for (const d of next.filter((d) => d.id !== 'Jacquard 643')) expect(d.role).toBe(shelf.find((x) => x.id === d.id).role);
  });
});

describe('yarn storage', () => {
  test('empty, round trip, junk dropped', () => {
    const mem = memStorage();
    const st = S.createStore(mem);
    expect(st.loadYarn()).toEqual([]);
    expect(st.saveYarn([{ id: 'y1', name: 'Rios', skeins: 3 }, { id: 'bad' }])).toBe(true);
    expect(S.createStore(mem).loadYarn().map((y) => [y.id, y.skeins])).toEqual([['y1', 3]]);
    mem.setItem('yd.v1.yarn', '{"no":1}');
    expect(S.createStore(mem).loadYarn()).toEqual([]);
    mem.setItem('yd.v1.yarn', JSON.stringify([null, { id: 'y2', brand: 'B' }]));
    expect(S.createStore(mem).loadYarn().map((y) => y.id)).toEqual(['y2']);
  });
});

describe('sync meta and account hint', () => {
  test('meta round trip and bad data', () => {
    const mem = memStorage();
    const st = S.createStore(mem);
    expect(st.loadMeta()).toEqual({ shelf: {}, journal: {}, folder: {}, pref: {}, yarn: {}, last: 0 });
    st.saveMeta({ shelf: { a: { t: 1 } }, journal: {}, last: 5 });
    expect(S.createStore(mem).loadMeta()).toEqual({ shelf: { a: { t: 1 } }, journal: {}, folder: {}, pref: {}, yarn: {}, last: 5 });
    mem.setItem('yd.v1.sync', JSON.stringify({ shelf: [1], journal: 'x', last: 'y' }));
    expect(S.createStore(mem).loadMeta()).toEqual({ shelf: {}, journal: {}, folder: {}, pref: {}, yarn: {}, last: 0 });
  });
  test('account hint', () => {
    const mem = memStorage();
    const st = S.createStore(mem);
    expect(st.loadAccount()).toBeNull();
    st.saveAccount({ name: 'M', email: 'm@x', token: 'never stored' });
    expect(S.createStore(mem).loadAccount()).toEqual({ signedIn: true, id: '', name: 'M', email: 'm@x' });
    st.saveAccount({ id: 'u1', name: 'M', email: 'm@x' });
    expect(S.createStore(mem).loadAccount().id).toBe('u1');
    expect(mem.getItem('yd.v1.account')).not.toContain('never stored');
    st.saveAccount(null);
    expect(S.createStore(mem).loadAccount()).toBeNull();
  });
});

import { DEFAULT_SHELF } from '../src/data/default-shelf.js';
test('the day-one shelf copy matches the catalog entries', () => {
  const fromCatalog = DEFAULT_SHELF_IDS.map(byId).map((d) => ({ id: d.id, brand: d.brand, number: d.number, name: d.name, hex: d.hex, role: d.role, fluorescent: d.fluorescent }));
  expect(DEFAULT_SHELF).toEqual(fromCatalog);
});
