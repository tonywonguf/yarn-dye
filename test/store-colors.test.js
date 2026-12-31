import { expect, test } from 'bun:test';
import { createStore } from '../src/store.js';
import { createData } from '../src/data.js';
import { prng } from '../src/sketch.js';
import { addColor, renameColor, setLink } from '../src/owncolor.js';

const mem = () => {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('zero data loss, local: 1,000 generated journals and color lists round trip; old fields stay byte-equal', () => {
  const rnd = prng(42);
  const hex = () => '#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0').toUpperCase();
  for (let n = 0; n < 1000; n++) {
    const s = mem();
    const st = createStore(s);
    const entries = Array.from({ length: 1 + Math.floor(rnd() * 6) }, (_, i) => {
      const e = { id: 'e' + i, hex: hex(), name: 'n "\\😀' + i, savedAt: '2026-12-0' + (1 + (i % 9)), note: rnd() < 0.5 ? 'x' : '', future: { a: rnd() } };
      if (rnd() < 0.3) e.colorway = { style: 'kettle', parts: [{ id: 'q' + i, hex: e.hex, dos: 1, share: 60 }, { id: 'r' + i, hex: hex(), dos: 2, share: 40 }] };
      return rnd() < 0.5 ? setLink(e, e.colorway ? 'q' + i : 'p1', 'k-' + i, e.hex) : e;
    });
    s.setItem('yd.v1.journal', JSON.stringify(entries));
    let colors = [];
    for (let i = 0; i < Math.floor(rnd() * 5); i++) colors = addColor(colors, { name: 'C ' + i + ' "\\', hex: hex(), now: 1e12 + i, rnd }).colors;
    colors = colors.map((c) => ({ ...c, later: rnd() }));
    s.setItem('yd.v1.colors', JSON.stringify(colors));
    const j1 = st.loadJournal();
    const c1 = st.loadColors();
    st.saveJournal(j1);
    st.saveColors(c1);
    expect(st.loadJournal()).toEqual(j1);
    expect(st.loadColors()).toEqual(c1);
    // every field that existed before is byte-equal
    j1.forEach((e, i) => {
      for (const k of Object.keys(entries[i])) expect(JSON.stringify(e[k])).toBe(JSON.stringify(entries[i][k]));
    });
    expect(c1).toEqual(colors);
  }
});

test('the new kinds keep their change times in yd.v1.sync2, apart from yd.v1.sync', () => {
  const s = mem();
  const st = createStore(s);
  expect(st.loadMeta2()).toEqual({ color: {}, recipe: {}, batch: {} });
  s.setItem('yd.v1.sync2', '[1]');
  expect(st.loadMeta2()).toEqual({ color: {}, recipe: {}, batch: {} });
  s.setItem('yd.v1.sync2', '{"color":[],"x":1}');
  expect(st.loadMeta2()).toEqual({ color: {}, recipe: {}, batch: {} });
  const { colors } = addColor([], { name: 'Sea Glass', hex: '#9FD4C1', now: 5 });
  createData({ store: st, now: () => 77 }).put('color', colors);
  const m = st.loadMeta2();
  expect(m.color).toEqual({ [colors[0].id]: { t: 77 } });
  expect(JSON.parse(s.getItem('yd.v1.sync')).color).toBeUndefined();
  // an old build rewrites yd.v1.sync from its own kinds: sync2 stays
  st.saveMeta({ shelf: {}, journal: {}, folder: {}, pref: {}, yarn: {}, last: 1 });
  expect(st.loadMeta2()).toEqual(m);
});

test('storage failure at each write position: no change time is ahead of its data', () => {
  const { colors: c0 } = addColor([], { name: 'Sea Glass', hex: '#9FD4C1', now: 5 });
  const steps = [(c) => addColor(c, { name: 'Moss', hex: '#556B2F', now: 6 }).colors, (c) => renameColor(c, c0[0].id, 'Harbor'), (c) => addColor(c, { name: 'Rose', hex: '#E8A0B0', now: 7 }).colors];
  for (let failAt = 0; failAt < steps.length * 4; failAt++) {
    const s = mem();
    let writes = 0;
    const real = s.setItem;
    s.setItem = (k, v) => {
      if (writes++ === failAt) throw new Error('quota');
      real(k, v);
    };
    const st = createStore(s);
    writes = -Infinity;
    st.saveColors(c0);
    writes = 0;
    let t = 100;
    let full = 0;
    const data = createData({ store: st, now: () => (t += 10), onFull: () => (full += 1) });
    const seen = []; // the list after each step, with its change times
    for (const step of steps) {
      data.put('color', step(data.cur.colors));
      seen.push([data.cur.colors, data.cur.meta2.color]);
      // after a reload now: the stamp of each color is one that its saved data had at that time, or an older one
      const saved = new Map(st.loadColors().map((c) => [c.id, JSON.stringify(c)]));
      for (const [id, m] of Object.entries(st.loadMeta2().color)) {
        const at = seen.findIndex(([, meta]) => meta[id] && meta[id].t === m.t);
        const ok = seen.slice(at).some(([list]) => JSON.stringify(list.find((c) => c.id === id)) === saved.get(id));
        expect([failAt, id, ok]).toEqual([failAt, id, true]);
      }
    }
    // one failed write loses nothing: the next write stores it (each change makes 4 writes; the last is the tab mark)
    expect([failAt, full]).toEqual([failAt, failAt % 4 === 3 ? 0 : 1]);
    data.put('color', data.cur.colors);
    expect(st.loadColors()).toEqual(data.cur.colors);
  }
});
