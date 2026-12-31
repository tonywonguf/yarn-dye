import { expect, test } from 'bun:test';
import { SWITCH_AT, cleanUpload, uploadMode, sinceFor, boundedBody, parts, shadowDiff, afterSync } from '../src/upload.js';
import { d1 } from './d1-fake.js';
import { syncUser } from '../server/sync.js';
import { stamp, toItems, mergeItems, applyItems } from '../src/sync.js';
import { prng } from '../src/sketch.js';

test('cleanUpload keeps only whole numbers, a string account and a true flag', () => {
  expect(cleanUpload(null)).toEqual({ acct: '', from: 0, n: 0, diffs: 0, off: false });
  expect(cleanUpload({ acct: 'a', from: 5, n: 3, diffs: 1, off: true })).toEqual({ acct: 'a', from: 5, n: 3, diffs: 1, off: true });
  expect(cleanUpload({ acct: 7, from: -1, n: 1.5, diffs: 'x', off: 'yes' })).toEqual({ acct: '', from: 0, n: 0, diffs: 0, off: false });
});

test('uploadMode: shadow until SWITCH_AT syncs with 0 differences; the flag forces full', () => {
  expect(SWITCH_AT).toBe(500);
  const u = cleanUpload({});
  expect(uploadMode(u)).toBe('shadow');
  expect(uploadMode({ ...u, n: 499 })).toBe('shadow');
  expect(uploadMode({ ...u, n: 500 })).toBe('bounded');
  expect(uploadMode({ ...u, n: 900, diffs: 1 })).toBe('shadow');
  expect(uploadMode({ ...u, n: 900, off: true })).toBe('full');
});

test('sinceFor: only for the same account', () => {
  expect(sinceFor({ acct: 'a', from: 9 }, 'a')).toBe(9);
  expect(sinceFor({ acct: 'a', from: 9 }, 'b')).toBe(0);
});

test('boundedBody: items at or after the start of the last sync; all when there is none', () => {
  const body = { color: [{ id: 'a', t: 5 }, { id: 'b', t: 10 }, { id: 'c', t: 11 }], journal: [] };
  expect(boundedBody(body, 10)).toEqual({ color: [{ id: 'b', t: 10 }, { id: 'c', t: 11 }], journal: [] });
  expect(boundedBody(body, 0).color).toBe(body.color);
});

test('parts: exact limits for items and characters, over the kinds, with no empty part', () => {
  const n = (k) => Array.from({ length: k }, (_, i) => ({ id: 'i' + i }));
  const count = (l) => l.map((p) => Object.values(p).flat().length);
  expect(count(parts({ a: n(2) }, 2))).toEqual([2]);
  expect(count(parts({ a: n(2), b: n(3) }, 2))).toEqual([2, 2, 1]);
  expect(parts({ a: n(1), b: n(1) }, 2)).toEqual([{ a: n(1), b: n(1) }]);
  const size = JSON.stringify({ id: 'i0' }).length;
  expect(count(parts({ a: n(4) }, 9, 2 * size))).toEqual([2, 2]);
  expect(count(parts({ a: n(4) }, 9, 2 * size - 1))).toEqual([1, 1, 1, 1]);
  expect(count(parts({ a: n(2) }, 9, 1))).toEqual([1, 1]); // one item that is larger than a part goes alone
  expect(parts({ a: [] })).toEqual([{}]);
  // The server counts bytes: a letter can have 2 to 4.
  const emoji = [{ id: '\u{1F9F6}' }, { id: '\u{1F9F6}' }];
  const bytes = new TextEncoder().encode(JSON.stringify(emoji[0])).length;
  expect(count(parts({ a: emoji }, 9, 2 * bytes))).toEqual([2]);
  expect(count(parts({ a: emoji }, 9, 2 * bytes - 1))).toEqual([1, 1]);
});

test('shadowDiff counts items left out that the answer does not cover', () => {
  const body = { color: [{ id: 'a', t: 5 }, { id: 'b', t: 6, deleted: true }, { id: 'c', t: 20 }] };
  // a: same time, b: same time and deleted, c: sent
  expect(shadowDiff(body, 10, { color: [{ id: 'a', t: 5 }, { id: 'b', t: 6, deleted: true }] })).toBe(0);
  // a newer copy on the server is fine
  expect(shadowDiff(body, 10, { color: [{ id: 'a', t: 7 }, { id: 'b', t: 6, deleted: true }] })).toBe(0);
  // missing, older, other delete flag
  expect(shadowDiff(body, 10, { color: [{ id: 'b', t: 6, deleted: true }] })).toBe(1);
  expect(shadowDiff(body, 10, { color: [{ id: 'a', t: 4 }, { id: 'b', t: 6, deleted: true }] })).toBe(1);
  expect(shadowDiff(body, 10, { color: [{ id: 'a', t: 5 }, { id: 'b', t: 6 }] })).toBe(1);
  // a delete in the answer at the same time as our live item: deletes win ties, no loss
  expect(shadowDiff(body, 10, { color: [{ id: 'a', t: 5, deleted: true }, { id: 'b', t: 6, deleted: true }] })).toBe(0);
  expect(shadowDiff(body, 10, {})).toBe(2);
  expect(shadowDiff(body, 10, null)).toBe(2);
  expect(shadowDiff(body, 0, {})).toBe(0);
  // an item changed exactly at the start time is in the bounded body, so it is never counted
  expect(shadowDiff({ color: [{ id: 'e', t: 10 }] }, 10, {})).toBe(0);
});

test('afterSync: new start point; counts only compared syncs; a new account starts over', () => {
  const u = cleanUpload({ acct: 'a', from: 1, n: 4, diffs: 0 });
  expect(afterSync(u, 'a', 50, 0, true)).toEqual({ acct: 'a', from: 50, n: 5, diffs: 0, off: false });
  expect(afterSync(u, 'a', 50, 2, true)).toEqual({ acct: 'a', from: 50, n: 5, diffs: 2, off: false });
  expect(afterSync(u, 'a', 50, 0, false)).toEqual({ acct: 'a', from: 50, n: 4, diffs: 0, off: false });
  expect(afterSync(u, 'b', 60, 0, true)).toEqual({ acct: 'b', from: 60, n: 1, diffs: 0, off: false });
  expect(afterSync(u, 'b', 60, 0, false)).toEqual({ acct: 'b', from: 60, n: 0, diffs: 0, off: false });
  expect(afterSync({ ...u, off: true }, 'a', 70, 0, false).off).toBe(true);
});

// Plan 11.1: on the fuzz harness, a phone with the bounded upload converges to the same state as a
// phone with the full upload, 500 seeds; and the shadow compare finds 0 differences.
const SEEDS = Number(process.env.FUZZ_SEEDS || 500);
async function run(seed, bounded) {
  const rnd = prng(seed);
  const db = d1(['u']);
  const ds = ['A', 'B'].map((name) => ({ name, list: [], meta: {}, from: 0, online: true }));
  let now = 1_800_000_000_000;
  let diffs = 0;
  let n = 0;
  for (let i = 0; i < 80; i++) {
    now += rnd() < 0.1 ? 0 : 1 + Math.floor(rnd() * 500);
    const d = ds[Math.floor(rnd() * ds.length)];
    const op = rnd();
    const set = (next) => {
      d.meta = stamp(d.list, next, d.meta, now);
      d.list = next;
    };
    if (op < 0.08) d.online = !d.online;
    else if (op < 0.35) set([...d.list, { id: 'x' + n++, v: rnd() }]);
    else if (op < 0.55 && d.list.length) {
      const k = Math.floor(rnd() * d.list.length);
      set(d.list.map((x, j) => (j === k ? { ...x, v: rnd() } : x)));
    } else if (op < 0.65 && d.list.length) set(d.list.filter((_, j) => j !== Math.floor(rnd() * d.list.length)));
    else if (d.online) {
      const start = now;
      const full = { yarn: toItems(d.list, d.meta) };
      const body = bounded ? boundedBody(full, d.from) : full;
      const res = await syncUser(db, 'u', JSON.parse(JSON.stringify(body)), now);
      expect(res.status).toBe(200);
      diffs += shadowDiff(full, d.from, res.body);
      const a = applyItems(mergeItems(toItems(d.list, d.meta), res.body.yarn), d.list);
      d.list = a.list;
      d.meta = a.meta;
      d.from = start;
    }
  }
  for (let r = 0; r < 2; r++)
    for (const d of ds) {
      const full = { yarn: toItems(d.list, d.meta) };
      const res = await syncUser(db, 'u', JSON.parse(JSON.stringify(bounded ? boundedBody(full, d.from) : full)), (now += 1));
      diffs += shadowDiff(full, d.from, res.body);
      const a = applyItems(mergeItems(toItems(d.list, d.meta), res.body.yarn), d.list);
      d.list = a.list;
      d.meta = a.meta;
      d.from = now;
    }
  return { ds, diffs };
}
const sorted = (l) => JSON.stringify([...l].sort((a, b) => (a.id < b.id ? -1 : 1)));
test(`bounded upload converges like the full upload: ${SEEDS} seeds, 0 shadow differences`, async () => {
  let items = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const full = await run(seed, false);
    const bnd = await run(seed, true);
    expect(full.diffs).toBe(0);
    expect(bnd.diffs).toBe(0);
    expect(sorted(bnd.ds[0].list)).toBe(sorted(full.ds[0].list));
    expect(sorted(bnd.ds[1].list)).toBe(sorted(bnd.ds[0].list));
    items += full.ds[0].list.length;
  }
  expect(items).toBeGreaterThan(SEEDS);
}, 120000);

import { createStore } from '../src/store.js';
test('store: yd.v1.ui keeps the upload state and its undo flag', () => {
  const m = new Map();
  const s = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const st = createStore(s);
  expect(st.loadUi().upload).toEqual(cleanUpload({}));
  st.saveUi({ metaOpen: true, upload: { acct: 'a', from: 9, n: 3, diffs: 0, off: true } });
  expect(st.loadUi()).toMatchObject({ metaOpen: true, upload: { acct: 'a', from: 9, n: 3, diffs: 0, off: true } });
});
