import { expect, test, describe } from 'bun:test';
import { stamp, toItems, mergeItems, applyItems, checkItems, healTimes, MAX_ITEMS } from '../src/sync.js';

const jar = (id, role = 'cyan') => ({ id, name: id, hex: '#00A3B4', role });

describe('stamp', () => {
  test('new, changed and removed items get the time; unchanged keep theirs', () => {
    const prev = [jar('a'), jar('b'), jar('c')];
    const meta = { a: { t: 1 }, b: { t: 2 }, c: { t: 3 } };
    const next = [jar('a'), jar('b', 'black'), jar('d')];
    const m = stamp(prev, next, meta, 100);
    expect(m.a).toEqual({ t: 1 });
    expect(m.b).toEqual({ t: 100 });
    expect(m.c).toEqual({ t: 100, d: 1 });
    expect(m.d).toEqual({ t: 100 });
    expect(meta.b).toEqual({ t: 2 }); // input not changed
  });
  test('an item added back after a delete is live again', () => {
    const m = stamp([], [jar('a')], { a: { t: 5, d: 1 } }, 9);
    expect(m.a).toEqual({ t: 9 });
  });
  test('a change is always newer than the version that the phone saw', () => {
    const m = stamp([jar('a'), jar('b'), jar('c')], [jar('a', 'black'), jar('c')], { a: { t: 500 }, b: { t: 100 }, c: { t: 900 } }, 100);
    expect(m).toEqual({ a: { t: 501 }, b: { t: 101, d: 1 }, c: { t: 900 } });
    expect(stamp([], [jar('a')], { a: { t: 500, d: 1 } }, 100).a).toEqual({ t: 501 });
  });
  test('unknown items without a stamp keep time 0 until they change', () => {
    const m = stamp([jar('a')], [jar('a')], {}, 9);
    expect(m.a).toBeUndefined();
  });
});

describe('items', () => {
  test('toItems lists live items and tombstones', () => {
    const items = toItems([jar('a')], { a: { t: 4 }, z: { t: 7, d: 1 } });
    expect(items).toEqual([
      { id: 'a', t: 4, data: jar('a') },
      { id: 'z', t: 7, deleted: true },
    ]);
    expect(toItems([jar('q')], {})[0].t).toBe(0);
    expect(toItems([], { stale: { t: 3 } })).toEqual([]);
  });
  test('merge: newest wins, delete wins a tie, server wins a full tie', () => {
    const local = [
      { id: 'a', t: 5, data: jar('a', 'cyan') },
      { id: 'b', t: 5, data: jar('b') },
      { id: 'c', t: 3, data: jar('c', 'cyan') },
      { id: 'l', t: 1, data: jar('l') },
      { id: 'e', t: 4, data: jar('e', 'cyan') },
    ];
    const server = [
      { id: 'a', t: 6, data: jar('a', 'black') },
      { id: 'b', t: 5, deleted: true },
      { id: 'c', t: 2, deleted: true },
      { id: 's', t: 1, data: jar('s') },
      { id: 'e', t: 4, data: jar('e', 'yellow') },
    ];
    const m = Object.fromEntries(mergeItems(local, server).map((x) => [x.id, x]));
    expect(m.a.data.role).toBe('black');
    expect(m.b.deleted).toBe(true);
    expect(m.c.data.role).toBe('cyan');
    expect(m.l && m.s).toBeTruthy();
    expect(m.e.data.role).toBe('yellow');
    const flip = Object.fromEntries(mergeItems(server, local).map((x) => [x.id, x]));
    expect(flip.b.deleted).toBe(true); // delete wins either way
  });
  test('merge is idempotent', () => {
    const a = [{ id: 'a', t: 1, data: jar('a') }];
    expect(mergeItems(mergeItems(a, a), a)).toEqual(a);
  });
  test('apply keeps local order, appends new, drops deleted, rebuilds meta', () => {
    const local = [jar('b'), jar('a'), jar('gone')];
    const items = [
      { id: 'a', t: 2, data: jar('a', 'black') },
      { id: 'b', t: 1, data: jar('b') },
      { id: 'n', t: 3, data: jar('n') },
      { id: 'gone', t: 4, deleted: true },
    ];
    const { list, meta } = applyItems(items, local);
    expect(list.map((x) => x.id)).toEqual(['b', 'a', 'n']);
    expect(list[1].role).toBe('black');
    expect(meta).toEqual({ a: { t: 2 }, b: { t: 1 }, n: { t: 3 }, gone: { t: 4, d: 1 } });
  });
  test('apply can sort, for the journal (newest first)', () => {
    const items = [
      { id: 'x', t: 1, data: { id: 'x', savedAt: '2026-01-01' } },
      { id: 'y', t: 1, data: { id: 'y', savedAt: '2026-03-01' } },
    ];
    const { list } = applyItems(items, [], (a, b) => (a.savedAt < b.savedAt ? 1 : -1));
    expect(list.map((x) => x.id)).toEqual(['y', 'x']);
  });
  test('first sign-in: two phones with different journals keep both', () => {
    const phone = toItems([{ id: 'p1', savedAt: '1' }], {});
    const server = [{ id: 's1', t: 10, data: { id: 's1', savedAt: '2' } }];
    const { list } = applyItems(mergeItems(phone, server), [{ id: 'p1', savedAt: '1' }]);
    expect(list.map((x) => x.id).sort()).toEqual(['p1', 's1']);
  });
  test('two phones: a delete on one is not brought back by the other', () => {
    const a0 = [jar('m')];
    let metaA = stamp([], a0, {}, 1);
    const server1 = mergeItems(toItems(a0, metaA), []);
    // phone B gets it
    const b = applyItems(server1, []);
    // phone A deletes it later
    metaA = stamp(a0, [], metaA, 5);
    const server2 = mergeItems(toItems([], metaA), server1);
    // phone B syncs with its old copy
    const server3 = mergeItems(toItems(b.list, b.meta), server2);
    expect(applyItems(server3, b.list).list).toEqual([]);
  });
});

describe('checkItems (server input)', () => {
  const now = 1_800_000_000_000;
  const bad = [
    null,
    { id: '', t: 1, data: {} },
    { id: 7, t: 1, data: {} },
    { id: 'a'.repeat(81), t: 1, data: {} },
    { id: 'a', t: -1, data: {} },
    { id: 'a', t: 'x', data: {} },
    { id: 'a', t: now + 86_400_001, data: {} },
    { id: 'a', t: now + 86_400_001, deleted: true },
    { id: 'a', t: 1, data: { s: 'x'.repeat(4096) } },
    { id: 'a', t: 1 },
    { id: 'a', t: 1, data: null },
    { id: 'a', t: 1, data: 'text' },
  ];
  test('good items pass as rows', () => {
    expect(checkItems([{ id: 'a', t: 5, data: { x: 1 } }, { id: 'b', t: 6, deleted: true }], now)).toEqual({
      rows: [
        { id: 'a', t: 5, deleted: false, data: '{"x":1}' },
        { id: 'b', t: 6, deleted: true, data: null },
      ],
      refused: 0,
    });
    const fit = { s: 'x'.repeat(4096 - '{"s":""}'.length) };
    for (const x of [{ id: 'a', t: now + 86_400_000, data: {} }, { id: 'a'.repeat(80), t: 0, data: {} }, { id: 'a', t: 1, data: fit }]) expect(checkItems([x], now)).toMatchObject({ rows: [{ id: x.id }], refused: 0 });
  });
  test('each bad item is skipped and counted, and never stops the good items', () => {
    const good = { id: 'g', t: 1, data: { ok: 1 } };
    for (const x of bad) expect(checkItems([x, good], now)).toEqual({ rows: [{ id: 'g', t: 1, deleted: false, data: '{"ok":1}' }], refused: 1 });
    expect(checkItems([...bad, good], now).refused).toBe(bad.length);
  });
  test('no list, or too many items: null', () => {
    const n = (k) => Array.from({ length: k }, (_, i) => ({ id: 'i' + i, t: 1, data: {} }));
    expect(checkItems('x', now)).toBeNull();
    expect(checkItems(n(MAX_ITEMS + 1), now)).toBeNull();
    expect(checkItems(n(MAX_ITEMS), now).rows).toHaveLength(MAX_ITEMS);
  });
});

describe('healTimes', () => {
  const now = 1_800_000_000_000;
  test('only a time that the server refuses becomes the server time; deletes stay deletes', () => {
    const meta = { a: { t: now + 86_400_001 }, b: { t: now + 86_400_000 }, c: { t: now + 2e9, d: 1 }, e: { t: 0 } };
    expect(healTimes(meta, now)).toEqual({ a: { t: now }, b: { t: now + 86_400_000 }, c: { t: now, d: 1 }, e: { t: 0 } });
    expect(meta.a.t).toBe(now + 86_400_001); // input not changed
    // the server has a copy from a clock that is some hours ahead: the change of this phone stays the newest
    const theirs = [{ id: 'z', t: now + 9e6 }, { id: 'a', t: now + 5e6 }, { id: 'c', t: now - 5 }];
    expect(healTimes(meta, now, theirs)).toEqual({ a: { t: now + 5_000_001 }, b: { t: now + 86_400_000 }, c: { t: now, d: 1 }, e: { t: 0 } });
    const fine = { b: { t: 5 } };
    expect(healTimes(fine, now)).toBe(fine);
  });
});
