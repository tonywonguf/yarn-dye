// The mix that the user picked (src/pick.js): the field, and that saves, sync, export and import keep it.
import { describe, expect, test } from 'bun:test';
import { buildExport, mergeImport, parseImport } from '../src/archive.js';
import { byId } from '../src/catalog.js';
import { migrateEntry } from '../src/colorway.js';
import { cleanPick, heldPick, holdPick, pickOfEntry, pickOfJars, samePick, withPick } from '../src/pick.js';
import { cleanSettings } from '../src/store.js';
import { applyItems, mergeItems, stamp, toItems } from '../src/sync.js';
import { syncUser } from '../server/sync.js';
import { d1 } from './d1-fake.js';

const PICK = { magenta: 'Jacquard 643', yellow: 'Jacquard 601' };
const S = { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' };
const ent = (settings) => migrateEntry({ id: 'e1', name: 'Coral', hex: '#FF6F61', folderId: null, own: true, savedAt: '2026-12-11T10:00:00.000Z', mix: 'M 0.2 g', note: '', conf: null, settings, hasThumb: false, hasCard: false });

describe('cleanPick', () => {
  test('keeps the known roles, in the order of the roles', () => {
    expect(cleanPick(PICK)).toEqual(PICK);
    expect(JSON.stringify(cleanPick({ black: 'b', cyan: 'c' }))).toBe('{"cyan":"c","black":"b"}');
  });
  test('damaged data is no pick, and never throws', () => {
    for (const v of [null, undefined, 0, 'Jacquard 643', [], ['Jacquard 643'], {}, { magenta: 643 }, { magenta: '' }, { magenta: null }, { red: 'Jacquard 643' }, { magenta: 'x'.repeat(81) }]) expect(cleanPick(v)).toBe(null);
    expect(cleanPick({ magenta: 'x'.repeat(80) })).toEqual({ magenta: 'x'.repeat(80) });
    expect(cleanPick({ magenta: 'a', cyan: 5, red: 'b' })).toEqual({ magenta: 'a' });
  });
  test('samePick: the order of the roles does not count, damaged is the same as none', () => {
    expect(samePick({ cyan: 'a', black: 'b' }, { black: 'b', cyan: 'a' })).toBe(true);
    expect(samePick(null, {})).toBe(true);
    expect(samePick(PICK, null)).toBe(false);
    expect(samePick(PICK, { ...PICK, yellow: 'Jacquard 640' })).toBe(false);
  });
  test('pickOfJars takes the ids by role', () => {
    expect(pickOfJars([byId('Jacquard 643'), byId('Dharma 476')])).toEqual({ magenta: 'Jacquard 643', black: 'Dharma 476' });
    expect(pickOfJars([])).toBe(null);
  });
});

describe('the pick of an entry', () => {
  test('pickOfEntry: none for old entries and damaged ones', () => {
    expect(pickOfEntry(ent({ ...S, jars: PICK }))).toEqual(PICK);
    for (const e of [null, undefined, {}, { settings: null }, ent(S), ent(undefined), ent({ ...S, jars: 'x' })]) expect(pickOfEntry(e)).toBe(null);
  });
  test('withPick sets, changes and removes it, and keeps the rest', () => {
    const e = ent({ ...S, yarnId: 'y-1', skeins: 2 });
    const a = withPick(e, PICK);
    expect(a).toEqual({ ...e, settings: { ...e.settings, jars: PICK } });
    expect(e.settings.jars).toBe(undefined);
    expect(withPick(a, { magenta: 'Jacquard 620' }).settings.jars).toEqual({ magenta: 'Jacquard 620' });
    const back = withPick(a, null);
    expect(back).toEqual(e);
    expect('jars' in back.settings).toBe(false);
  });
  test('no pick on an entry with no pick: the same object, so no save and no sync', () => {
    const e = ent(S);
    expect(withPick(e, null)).toBe(e);
    expect(withPick(e, { red: 'x' })).toBe(e);
  });
  test('an old entry with no settings gets the ones of the card', () => {
    const e = ent(undefined);
    expect(withPick(e, PICK, { ...S, dosPct: 2 }).settings).toEqual({ ...S, dosPct: 2, jars: PICK });
    expect(withPick(e, PICK).settings).toEqual({ jars: PICK });
  });
});

test('the history entry holds the pick beside the state of others', () => {
  expect(holdPick({ n: 3 }, PICK)).toEqual({ n: 3, jars: PICK });
  expect(holdPick(null, PICK)).toEqual({ jars: PICK });
  expect(holdPick('x', null)).toEqual({ jars: null });
  expect(heldPick(holdPick({ n: 3 }, PICK))).toEqual(PICK);
  expect(heldPick(holdPick({ n: 3, jars: PICK }, null))).toBe(null);
  for (const v of [null, undefined, 'x', { n: 1 }]) expect(heldPick(v)).toBe(null);
});

describe('the pick travels', () => {
  const e = ent({ ...S, jars: PICK });
  test('it is never a default of their recipes', () => {
    expect('jars' in cleanSettings(e.settings)).toBe(false);
  });
  test('sync: another phone gets it, and an older server keeps it (opaque data)', async () => {
    const meta = stamp([], [e], {}, 1000);
    const db = d1(['u1']);
    const up = await syncUser(db, 'u1', { journal: toItems([e], meta) }, 2000);
    expect(up.body.journal[0].data.settings.jars).toEqual(PICK);
    const other = applyItems(mergeItems([], up.body.journal), []).list;
    expect(pickOfEntry(other[0])).toEqual(PICK);
  });
  test('sync: an older version changes the name, and the pick stays', () => {
    const meta = stamp([], [e], {}, 1000);
    // This is what an older version does with an entry: it spreads what it does not know.
    const old = [{ ...e, name: 'Peach' }];
    const theirs = toItems(old, stamp([e], old, meta, 3000));
    const mine = applyItems(mergeItems(toItems([e], meta), theirs), [e]).list;
    expect(mine[0].name).toBe('Peach');
    expect(pickOfEntry(mine[0])).toEqual(PICK);
  });
  test('export and import keep it', () => {
    const doc = parseImport(buildExport({ journal: [e], folders: [], shelf: [] }, []));
    const cur = { journal: [], folders: [], shelf: [], yarn: [], colors: [], recipes: [], batches: [] };
    expect(pickOfEntry(mergeImport(cur, doc.doc).next.journal[0])).toEqual(PICK);
  });
});
