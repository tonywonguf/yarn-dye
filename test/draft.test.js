// Typed text that must not get lost (src/draft.js).
import { expect, test, describe } from 'bun:test';
import { createDraft, createDrafts } from '../src/draft.js';

function clock() {
  const c = { jobs: new Map(), n: 0, later: (f, ms) => (c.jobs.set(++c.n, { f, ms }), c.n), cancel: (id) => c.jobs.delete(id) };
  c.fire = () => [...c.jobs].forEach(([id, j]) => (c.jobs.delete(id), j.f()));
  return c;
}

describe('createDraft', () => {
  const make = (wait) => {
    const c = clock();
    const saved = [];
    return { c, saved, d: createDraft((t) => saved.push(t), { wait, later: c.later, cancel: c.cancel }) };
  };
  test('saves one time, a moment after the last key', () => {
    const { c, saved, d } = make(800);
    for (const t of ['a', 'ab', 'abc']) d.input(t);
    expect([c.jobs.size, [...c.jobs.values()][0].ms, saved]).toEqual([1, 800, []]);
    c.fire();
    expect(saved).toEqual(['abc']);
    d.flush();
    expect(saved).toEqual(['abc']);
  });
  test('flush saves at once and stops the timer; empty text is text', () => {
    const { c, saved, d } = make(800);
    d.input('x');
    d.input('');
    d.flush();
    expect([saved, c.jobs.size]).toEqual([[''], 0]);
    d.input('y');
    d.flush();
    expect(saved).toEqual(['', 'y']);
  });
  test('no wait: only flush saves', () => {
    const { c, saved, d } = make(0);
    d.input('5');
    expect(c.jobs.size).toBe(0);
    d.flush();
    expect(saved).toEqual(['5']);
  });
  test('nothing typed: flush saves nothing', () => {
    const { saved, d } = make(800);
    d.flush();
    expect(saved).toEqual([]);
  });
  test('the save function can change between the key and the save', () => {
    const { d, saved } = make(800);
    const other = [];
    d.input('t');
    d.save = (t) => other.push(t);
    d.flush();
    expect([saved, other]).toEqual([[], ['t']]);
  });
  test('uses 800 ms and the timers of the page when nothing is given', async () => {
    const got = [];
    const d = createDraft((t) => got.push(t));
    d.input('late');
    await new Promise((r) => setTimeout(r, 600));
    expect(got).toEqual([]);
    await new Promise((r) => setTimeout(r, 350));
    expect(got).toEqual(['late']);
  });
});

describe('createDrafts', () => {
  const mem = () => {
    const m = new Map();
    return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  };
  test('keeps the fields of each form until they are cleared, also after a reload of the tab', () => {
    const s = mem();
    const a = createDrafts('k', () => s);
    a.set('new', { name: 'Rios' }, 'photo');
    a.set('y1', { name: 'Sock' });
    expect(a.get('new')).toEqual({ fields: { name: 'Rios' }, extra: 'photo' });
    const b = createDrafts('k', () => s);
    expect(b.get('new')).toEqual({ fields: { name: 'Rios' }, extra: undefined }); // a photo does not survive a reload
    expect(b.get('y1').fields.name).toBe('Sock');
    b.clear('new');
    expect([b.get('new'), createDrafts('k', () => s).get('new'), b.get('y1').fields.name]).toEqual([null, null, 'Sock']);
    b.clear('y1');
    expect(s.m.size).toBe(0);
  });
  test('some() looks at each unsaved form: a new photo is only in memory', () => {
    const d = createDrafts('k', () => mem());
    const photo = (x) => !!(x.extra && x.extra.blob);
    expect(d.some(photo)).toBe(false);
    d.set('y1', { a: 1 }, { blob: null });
    expect(d.some(photo)).toBe(false);
    d.set('new', { a: 1 }, { blob: {} });
    expect(d.some(photo)).toBe(true);
    d.clear('new');
    expect(d.some(photo)).toBe(false);
  });
  test('an extra that did not survive is marked, so the form can say it', () => {
    const s = mem();
    createDrafts('k', () => s).set('new', { a: 1 }, 'photo');
    expect(createDrafts('k', () => s).get('new').extra).toBeUndefined();
  });
  test('damaged or blocked storage is not an error; the text stays in memory', () => {
    const s = mem();
    for (const bad of ['{', '[]', 'null', '5', '{"new":5}']) {
      s.setItem('k', bad);
      expect(createDrafts('k', () => s).get('new')).toBe(null);
    }
    for (const list of ['[{"a":1}]', '{"0":[1]}']) {
      s.setItem('k', list);
      expect(createDrafts('k', () => s).get('0')).toBe(null);
    }
    const blocked = createDrafts('k', () => {
      throw new Error('SecurityError');
    });
    blocked.set('new', { a: 1 });
    expect(blocked.get('new').fields).toEqual({ a: 1 });
    blocked.clear('new');
    expect(blocked.get('new')).toBe(null);
  });
});
