// Each change of their lists (src/actions) on the real data store: what it writes, what it
// says, where it goes, and that Undo gives back the lists of before.
import { expect, test, describe, beforeEach, afterEach } from 'bun:test';
import { createBinActions } from '../src/actions/bins.js';
import { createColorActions } from '../src/actions/colors.js';
import { copyMedia } from '../src/actions/crops.js';
import { createEntryActions } from '../src/actions/entries.js';
import { createMixActions } from '../src/actions/mix.js';
import { createSaves } from '../src/actions/save.js';
import { pickState, savesItself } from '../src/kept.js';
import { createShelfActions } from '../src/actions/shelf.js';
import { binPlans, mixOf } from '../src/binmix.js';
import { createData } from '../src/data.js';
import { viewOf } from '../src/owncolor.js';
import { recipe } from '../src/recipe.js';
import { createStore } from '../src/store.js';

const part = (id, hex) => ({ id, hex, dos: 1, share: 100 });
const ent = (id, name, hex, x = {}) => ({ id, name, hex, folderId: null, own: true, savedAt: '2026-12-11T10:00:00.000Z', mix: 'C 1.0 g', note: '', conf: null, colorway: { style: 'solid', parts: [part('p1', hex)] }, hasThumb: false, hasCard: false, ...x });
const link = (hex) => ({ p1: { id: 'k-sea', hex } });
const SEED = {
  journal: [
    ent('rust', 'Rust', '#B5532E', { folderId: 'f-sun' }),
    ent('gold', 'Gold', '#E3A72F', { folderId: 'f-sun' }),
    ent('sea', 'Sea', '#4FA39A', { links: link('#4FA39A'), photoId: 'ph1', hasThumb: true }),
    ent('harbor', 'Harbor', '#4FA39A', { colorway: { style: 'gradient', parts: [part('p1', '#4FA39A'), part('p2', '#6C5B7B')] } }),
    ent('moss', 'Moss', '#5D7A2B'),
  ],
  folders: [
    { id: 'f-sun', name: 'Sunset', parent: null, style: 'gradient', mix: { parts: [{ id: 'q1', entryId: 'rust', share: 50 }] } },
    { id: 'f-in', name: 'Inner', parent: 'f-sun' },
    { id: 'f-best', name: 'Best', parent: null },
  ],
  yarn: [{ id: 'y-1', brand: 'Knit Picks', name: 'Bare Stroll', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', wpi: null, g: 100, len: null, unit: 'yd', skeins: 6, photo: false, notes: '' }],
  colors: [{ id: 'k-sea', name: 'Sea Glass', lab: [62.4, -26, -4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' }],
};
const mem = () => {
  const m = new Map(Object.entries(SEED).map(([k, v]) => ['yd.v1.' + k, JSON.stringify(v)]));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

let app, said, told, went, blobs, backups, ui;
const LISTS = ['journal', 'folders', 'yarn', 'shelf', 'colors', 'recipes', 'batches'];
const lists = () => JSON.parse(JSON.stringify(Object.fromEntries(LISTS.map((k) => [k, app.cur.current[k]]))));
const last = () => said.at(-1);
const undo = () => last().action.run();
const byId = (list, id) => app.cur.current[list].find((x) => x.id === id);
const mixIds = (id) => mixOf(byId('folders', id)).parts.map((p) => p.entryId);

beforeEach(() => {
  const data = createData({ store: createStore(mem(), 'tab') });
  said = [];
  told = [];
  went = [];
  backups = 0;
  ui = {};
  blobs = new Map([['thumb:sea', { blob: 'T' }]]);
  const set = (kind) => (list) => data.put(kind, list);
  app = {
    cur: { current: data.cur },
    nav: { done: (h, o) => (went.push(['done', h, ...(o && o.top ? ['top'] : [])]), queueMicrotask(() => dispatchEvent(new Event('hashchange')))) },
    go: (h, replace = false) => went.push([replace ? 'replace' : 'go', h]),
    setToast: (t) => void said.push(t),
    // The message after a save. A photo that is not stored: its sheet opens first (src/ui/use-lost-photo.js).
    tell: (t, photo = null, moved = false) => (said.push(t), void (photo && told.push({ ...photo, moved }))),
    setShelf: set('shelf'), setJournal: set('journal'), setFolders: set('folder'), setYarn: set('yarn'), setColors: set('color'), setRecipes: set('recipe'), setBatches: set('batch'),
    media: { get: async (k) => blobs.get(k) || null, put: async (k, blob) => void blobs.set(k, { blob }) },
    work: data.cur.settings,
    saving: { current: false },
    keepPhoto: async (ref) => (ref === 'bad' ? { photoId: null, tap: { x: 0.5, y: 0.5 } } : { photoId: 'ph9', hasThumb: true, hasCard: true }),
    keepYarn: async (id, blob) => blob !== 'bad' && (blobs.set('yarn:' + id, { blob }), true),
    math: async () => ({ mixSummary: () => 'M 2.0 g', mixOfHex: () => 'Y 3.0 g' }),
    backupLater: () => (backups += 1),
    loadUi: () => ui,
    setUi: (u) => (ui = u),
  };
});
// Runs a change, then its Undo, and expects the lists of before.
const undone = async (run) => {
  const before = lists();
  await run();
  expect(lists()).not.toEqual(before);
  const text = last().text;
  undo();
  expect(lists()).toEqual(before);
  return text;
};

describe('entries', () => {
  const on = (entryId = null) => createEntryActions(app, { entryId });
  test('remove, with Undo', async () => {
    expect(await undone(() => on().del('rust'))).toBe('Removed from journal');
    expect(went).toEqual([]);
  });
  test('remove from its recipe card goes to its bin, or to the journal, and back does not open it', () => {
    on('rust').del('rust');
    on('moss').del('moss');
    expect(went).toEqual([['replace', '#/journal?f=f-sun'], ['replace', '#/journal']]);
  });
  test('the save button that takes a save back stays on the card', () => {
    on('rust').del('rust', true);
    expect(went).toEqual([]);
  });
  test('a bin that is gone is not a place to go to', () => {
    app.setJournal(app.cur.current.journal.map((e) => (e.id === 'moss' ? { ...e, folderId: 'f-gone' } : e)));
    on('moss').del('moss');
    expect(went).toEqual([['replace', '#/journal']]);
  });
  test('pick another mix and go back to the best match: only this entry, only the mix, and no message', () => {
    const pick = { magenta: 'Jacquard 643', black: 'Dharma 476' };
    const before = lists();
    on().setMix('rust', pick);
    expect(byId('journal', 'rust')).toEqual({ ...before.journal.find((e) => e.id === 'rust'), settings: { ...app.work, jars: pick } });
    expect(lists().journal.filter((e) => e.id !== 'rust')).toEqual(before.journal.filter((e) => e.id !== 'rust'));
    on().setMix('rust', null);
    expect(byId('journal', 'rust').settings).toEqual(app.work);
    expect(said).toEqual([]);
  });
  test('move to a bin and out of it, with Undo', async () => {
    expect(await undone(() => on().moveTo('moss', 'f-best'))).toBe('Moved to Best');
    expect(await undone(() => on().moveTo('rust', null))).toBe('Moved to the journal');
  });
  test('move to a new bin: one Undo for the bin and the color', async () => {
    expect(await undone(() => on().moveToNew('moss', 'Forest'))).toBe('Moved to the new bin Forest');
    on().moveToNew('gone', 'Forest');
    expect(last()).toEqual({ text: 'That bin could not be made here.', fail: true });
  });
  test('a note has at most 500 characters, a name is their own', () => {
    on().setNote('moss', 'x'.repeat(600));
    on().setName('harbor', 'Dock');
    expect(byId('journal', 'moss').note).toHaveLength(500);
    expect(byId('journal', 'harbor')).toMatchObject({ name: 'Dock', own: true });
    expect(byId('journal', 'rust')).toMatchObject({ name: 'Rust', note: '' });
  });
});

describe('bins', () => {
  const on = () => createBinActions(app);
  test('a new bin gives its id; a bin with a style opens', () => {
    const a = on().addFolder('Plain', null);
    expect(byId('folders', a)).toMatchObject({ name: 'Plain', parent: null });
    expect(went).toEqual([]);
    const b = on().addFolder('Fade', 'f-best', 'gradient');
    expect(byId('folders', b)).toMatchObject({ parent: 'f-best', style: 'gradient' });
    expect(went).toEqual([['go', `#/journal?f=${b}`]]);
    expect(last().text).toBe('New bin made');
    on().addFolder('Even', null, 'solid');
    expect(went).toHaveLength(1);
  });
  test('a bin with no parent there gives null and says so', () => {
    expect(on().addFolder('Lost', 'f-nowhere')).toBeNull();
    expect(last().text).toBe('That bin could not be made here.');
  });
  test('rename', () => {
    on().renameFolder('f-best', 'Best sellers');
    expect(byId('folders', 'f-best').name).toBe('Best sellers');
  });
  test('move, with Undo; a bin does not go inside itself', async () => {
    expect(await undone(() => on().moveFolder('f-in', 'f-best'))).toBe('Bin moved');
    const before = lists();
    on().moveFolder('f-sun', 'f-in');
    expect(lists()).toEqual(before);
    expect(last()).toEqual({ text: 'A bin cannot go inside itself or nest deeper than 6.', fail: true });
  });
  test('Undo of a move goes to the journal when the old parent is gone', () => {
    on().moveFolder('f-in', 'f-best');
    app.setFolders(app.cur.current.folders.filter((f) => f.id !== 'f-sun'));
    undo();
    expect(byId('folders', 'f-in').parent).toBeNull();
  });
  test('unpack: the colors move up, the mix goes away, and Undo brings all back', async () => {
    const before = lists();
    on().deleteFolder('f-sun');
    expect(last().text).toBe('Bin unpacked. Its colors moved up, and its mix of 1 color went away.');
    expect([byId('journal', 'rust').folderId, byId('folders', 'f-in').parent]).toEqual([null, null]);
    undo();
    const now = lists();
    expect(now.journal).toEqual(before.journal);
    expect(now.folders.sort((a, b) => a.id.localeCompare(b.id))).toEqual(before.folders.sort((a, b) => a.id.localeCompare(b.id)));
    undo(); // a second tap changes nothing
    expect(lists().folders).toHaveLength(3);
    on().deleteFolder('f-best');
    expect(last().text).toBe('Bin unpacked. Its colors moved up.');
  });
});

describe('the mix of a bin', () => {
  let target;
  const on = () => createMixActions(app, { setMixTarget: (t) => (target = t) });
  const bin = (id) => ({ kind: 'bin', entry: byId('journal', id) });
  const color = { kind: 'color', color: { id: 'k-sea' } };
  test('add a color that is in the bin, with Undo', async () => {
    expect(await undone(() => on().add('f-sun', bin('gold')))).toBe('Added Gold to the mix');
    expect(backups).toBe(0);
  });
  test('add a named color: a copy with its photo goes into the bin first, and one Undo takes both', async () => {
    const n = app.cur.current.journal.length;
    await on().add('f-sun', color);
    const copy = app.cur.current.journal[0];
    expect(app.cur.current.journal).toHaveLength(n + 1);
    expect(copy).toMatchObject({ folderId: 'f-sun', photoId: 'ph1', hasThumb: true, hasCard: false });
    expect(viewOf(copy, app.cur.current.colors).name).toBe('Sea Glass');
    expect(mixIds('f-sun')).toEqual(['rust', copy.id]);
    expect(last().text).toBe('Copied Sea Glass into Sunset and added it to the mix');
    expect(blobs.get('thumb:' + copy.id)).toEqual({ blob: 'T' });
    expect(backups).toBe(1);
    undo();
    expect(mixIds('f-sun')).toEqual(['rust']);
    expect(app.cur.current.journal).toHaveLength(n);
  });
  test('a named color with no saved sample gets the recipe math', async () => {
    app.setJournal(app.cur.current.journal.filter((e) => e.id !== 'sea'));
    await on().add('f-sun', color);
    expect(app.cur.current.journal[0]).toMatchObject({ mix: 'Y 3.0 g', name: 'Sea Glass', folderId: 'f-sun' });
    expect(backups).toBe(0);
  });
  test('add an entry from outside: a copy, not a move', async () => {
    await on().add('f-sun', { kind: 'entry', entry: byId('journal', 'moss') });
    expect(byId('journal', 'moss').folderId).toBeNull();
    expect(app.cur.current.journal[0]).toMatchObject({ name: 'Moss', folderId: 'f-sun' });
  });
  test('Undo keeps a copy that a second mix uses now', async () => {
    await on().add('f-sun', color);
    const back = last().action.run;
    const copy = app.cur.current.journal[0];
    app.setFolders(app.cur.current.folders.map((f) => (f.id === 'f-best' ? { ...f, style: 'gradient', mix: { parts: [{ id: 'z', entryId: copy.id, share: 100 }] } } : f)));
    back();
    expect(byId('journal', copy.id)).toBeTruthy();
    expect(mixIds('f-best')).toEqual([copy.id]);
  });
  test('replace, with Undo; Undo after one more change puts only that part back', async () => {
    expect(await undone(() => on().replace('f-sun', 'q1', bin('gold')))).toBe('Replaced with Gold');
    await on().replace('f-sun', 'q1', bin('gold'));
    const back = last().action.run;
    await on().add('f-sun', { kind: 'entry', entry: byId('journal', 'moss') });
    back();
    expect(mixIds('f-sun')[0]).toBe('rust');
    expect(mixIds('f-sun')).toHaveLength(2);
  });
  test('Undo of an add after one more change takes only its own part', async () => {
    await on().add('f-sun', bin('gold'));
    const back = last().action.run;
    await on().add('f-sun', { kind: 'entry', entry: byId('journal', 'moss') });
    back();
    expect(mixIds('f-sun')).not.toContain('gold');
    expect(mixIds('f-sun')).toHaveLength(2);
  });
  test('it says why nothing changed: twice the same, full, solid, gone', async () => {
    const before = lists();
    await on().add('f-sun', bin('rust'));
    expect(last()).toEqual({ text: 'That color is already in the mix.', fail: true });
    await on().add('f-best', bin('gold'));
    expect(last()).toEqual({ text: 'Best is solid now. Pick a style first.', fail: true });
    await on().add('f-nowhere', bin('gold'));
    expect(last()).toEqual({ text: 'That bin is gone. Try again.', fail: true });
    expect(lists()).toEqual(before);
    app.setFolders(app.cur.current.folders.map((f) => (f.id === 'f-sun' ? { ...f, mix: { parts: Array.from({ length: 8 }, (_, i) => ({ id: 'w' + i, entryId: 'e' + i, hex: '#111111', share: 12 })) } } : f)));
    await on().add('f-sun', bin('gold'));
    expect(last()).toEqual({ text: 'A mix has room for 8 colors.', fail: true });
  });
  test('a second tap while an add runs does nothing', async () => {
    const one = on().add('f-sun', color);
    await on().add('f-sun', color);
    await one;
    expect(mixIds('f-sun')).toHaveLength(2);
    expect(app.saving.current).toBe(false);
  });
  test('remove with Undo, move, share, depth', async () => {
    expect(await undone(() => on().remove('f-sun', 'q1'))).toBe('Removed Rust from the mix');
    await on().add('f-sun', bin('gold'));
    on().move('f-sun', 'q1', 1);
    expect(mixIds('f-sun')).toEqual(['gold', 'rust']);
    on().share('f-sun', 'q1', 80);
    expect(mixOf(byId('folders', 'f-sun')).parts.find((p) => p.id === 'q1').share).toBe(80);
    on().depth('rust', 2);
    expect(byId('journal', 'rust').colorway.parts[0].dos).toBe(2);
    const n = said.length;
    on().remove('f-sun', 'nope');
    on().move('f-nowhere', 'q1', 0);
    on().share('f-nowhere', 'q1', 10);
    expect(said).toHaveLength(n);
  });
  test('a named color that is gone, or taken away on the other phone, adds nothing', async () => {
    const before = lists();
    await on().add('f-sun', { kind: 'color', color: { id: 'k-none' } });
    app.setColors(app.cur.current.colors.map((c) => ({ ...c, gone: true })));
    await on().add('f-sun', color);
    expect([lists().journal, lists().folders, said]).toEqual([before.journal, before.folders, []]);
    expect(app.saving.current).toBe(false);
  });
  test('Undo of a remove does not take back a change that came after it', async () => {
    on().remove('f-sun', 'q1');
    const back = last().action.run;
    await on().add('f-sun', bin('gold'));
    back();
    expect(mixIds('f-sun')).toEqual(['gold']);
  });
  test('remove a part whose color left the journal', () => {
    app.setJournal(app.cur.current.journal.filter((e) => e.id !== 'rust'));
    on().remove('f-sun', 'q1');
    expect(last().text).toBe('Removed the color from the mix');
    expect(mixIds('f-sun')).toEqual([]);
  });
  test('a move or a share that changes nothing writes nothing', () => {
    let writes = 0;
    const set = app.setFolders;
    app.setFolders = (l) => ((writes += 1), set(l));
    on().move('f-sun', 'nope', 1);
    on().share('f-sun', 'nope', 10);
    expect(writes).toBe(0);
    on().remove('f-sun', 'q1');
    expect(writes).toBe(1);
  });
  test('solid for a bin with an empty mix does not talk about a mix', () => {
    on().remove('f-sun', 'q1');
    on().setStyle('f-sun', 'solid');
    expect(last().text).toBe('Sunset is solid now');
  });
  test('sample opens the camera and remembers the bin', () => {
    on().sample('f-sun');
    expect(target).toEqual({ binId: 'f-sun' });
    expect(went).toEqual([['go', '#/camera']]);
  });
  test('style: solid keeps the mix, and Undo gives the style back', async () => {
    expect(await undone(() => on().setStyle('f-sun', 'solid'))).toBe('Solid now. The mix is hidden, and it is kept.');
    expect(await undone(() => on().setStyle('f-sun', 'variegated'))).toMatch(/^Sunset is .+ now$/);
    const n = said.length;
    on().setStyle('f-sun', 'no-style');
    on().setStyle('f-nowhere', 'solid');
    expect(said).toHaveLength(n);
  });
});

describe('save a sample', () => {
  const R = { name: { name: 'Dusty coral' } };
  const mixTarget = { current: null };
  let picked, on;
  beforeEach(() => {
    mixTarget.current = null;
    picked = 'sample';
    on = (x = {}) => createSaves(app, { route: { params: new URLSearchParams(x.at || '') }, color: x.color || { hex: '#FF6F61' }, setColor: (c) => (picked = c), recipeColor: { hex: '#FF6F61', ...x }, mixTarget, setMixTarget: (t) => (mixTarget.current = t) });
  });
  test('to the journal, with the recipe and their settings', async () => {
    expect(await on().save(R)).toBe(true);
    expect(app.cur.current.journal[0]).toMatchObject({ hex: '#FF6F61', name: 'Dusty coral', mix: 'M 2.0 g', folderId: null, settings: app.work });
    expect(last()).toMatchObject({ text: 'Saved Dusty coral to your journal', action: { label: 'Open' } });
    undo();
    expect(went).toEqual([['go', '#/journal']]);
    expect(backups).toBe(0);
  });
  test('to the bin of the address, but not to a bin that is gone', async () => {
    await on({ at: 'f=f-best' }).save(R);
    expect(app.cur.current.journal[0].folderId).toBe('f-best');
    await on({ at: 'f=f-nowhere' }).save(R);
    expect(app.cur.current.journal[0].folderId).toBeNull();
  });
  test('with a photo: the backup runs. A photo that cannot be kept does not stop the save', async () => {
    await on({ ref: 'ok' }).save(R);
    expect(app.cur.current.journal[0]).toMatchObject({ photoId: 'ph9', hasThumb: true });
    expect(backups).toBe(1);
    await on({ ref: 'bad' }).save(R);
    expect(last().text).toBe('Saved Dusty coral to your journal, without its photo');
    expect(backups).toBe(1);
    // The sheet gets what it shows. The screen does not change, so it opens at once.
    const [e] = app.cur.current.journal;
    expect(told).toEqual([{ id: e.id, name: 'Dusty coral', hex: e.hex, moved: false }]);
    expect(e).toMatchObject({ photoId: null, tap: { x: 0.5, y: 0.5 } });
  });
  test('as one of their colors: linked, and "Not this color" takes the link away', async () => {
    await on().save(R, 'k-sea');
    expect(last()).toMatchObject({ text: 'Saved Sea Glass to your journal', action: { label: 'Not this color' } });
    expect(app.cur.current.journal[0].links.p1.id).toBe('k-sea');
    undo();
    expect(app.cur.current.journal[0].links).toBeUndefined();
  });
  test('to the mix that waits for a sample, then the bin opens', async () => {
    mixTarget.current = { binId: 'f-sun' };
    await on().save(R);
    const id = app.cur.current.journal[0].id;
    expect(mixIds('f-sun')).toEqual(['rust', id]);
    expect(last().text).toBe('Saved Dusty coral to the mix of Sunset');
    expect(went).toEqual([['replace', '#/journal?f=f-sun']]);
    expect(mixTarget.current).toBeNull();
    expect(told).toEqual([]);
    // The bin opens, so the sheet of a photo that is not stored waits for the new screen.
    mixTarget.current = { binId: 'f-sun' };
    await on({ ref: 'bad' }).save(R, 'k-sea');
    expect(last().text).toBe('Saved Sea Glass to the mix of Sunset, without its photo');
    expect(told).toEqual([{ id: app.cur.current.journal[0].id, name: 'Sea Glass', hex: app.cur.current.journal[0].hex, moved: true }]);
  });
  test('it says why the color is not in the mix: solid, gone, full', async () => {
    mixTarget.current = { binId: 'f-best' };
    await on().save(R);
    expect(last().text).toBe('Best is solid now, so it is not in a mix.');
    expect(app.cur.current.journal[0].folderId).toBe('f-best');
    expect(byId('folders', 'f-best').mix).toBeUndefined();
    mixTarget.current = { binId: 'f-nowhere' };
    await on().save(R);
    expect(last()).toMatchObject({ text: 'That bin is gone, so it is in the journal.' });
    expect(last().action).toBeUndefined();
    expect(went.at(-1)).toEqual(['replace', '#/journal']);
    app.setFolders(app.cur.current.folders.map((f) => (f.id === 'f-sun' ? { ...f, mix: { parts: Array.from({ length: 8 }, (_, i) => ({ id: 'w' + i, entryId: 'e' + i, hex: '#111111', share: 12 })) } } : f)));
    mixTarget.current = { binId: 'f-sun' };
    await on().save(R);
    expect(last().text).toBe('The mix of Sunset is full.');
  });
  test('a second tap while a save runs saves nothing; after an error the next save works', async () => {
    const n = app.cur.current.journal.length;
    const one = on().save(R);
    expect(await on().save(R)).toBe(false);
    await one;
    expect(app.cur.current.journal).toHaveLength(n + 1);
    app.math = async () => { throw new Error('no chunk'); };
    await expect(on().save(R)).rejects.toThrow('no chunk');
    expect(app.saving.current).toBe(false);
  });
  test('the light check of the sample goes with it', async () => {
    await on({ conf: { level: 'high' } }).save(R);
    expect(app.cur.current.journal[0].conf).toEqual({ level: 'high' });
    await on().save(R);
    expect(app.cur.current.journal[0].conf).toBeNull();
  });
  describe('the first save', () => {
    const own = { storage: Object.getOwnPropertyDescriptor(navigator, 'storage'), userAgent: Object.getOwnPropertyDescriptor(navigator, 'userAgent'), standalone: undefined };
    const phone = (k, value) => Object.defineProperty(navigator, k, { value, configurable: true });
    const wait = globalThis.setTimeout;
    let asked, later;
    beforeEach(() => {
      asked = 0;
      later = [];
      phone('storage', { persist: async () => (asked += 1) });
      globalThis.setTimeout = (f, ms) => void later.push([f, ms]);
    });
    afterEach(() => {
      globalThis.setTimeout = wait;
      for (const [k, d] of Object.entries(own)) d ? Object.defineProperty(navigator, k, d) : delete navigator[k];
    });
    test('asks the browser one time to keep the journal', async () => {
      await on().save(R);
      await on().save(R);
      expect([asked, ui.persistAsked, later.length]).toEqual([1, true, 0]);
    });
    test('on an iPhone, a save with a photo gives the Home Screen tip one time', async () => {
      phone('userAgent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)');
      await on().save(R);
      expect(later).toHaveLength(0);
      await on({ ref: 'ok' }).save(R);
      await on({ ref: 'ok' }).save(R);
      expect(later.map((x) => x[1])).toEqual([2600]);
      expect(ui.homeTip).toBe(true);
      later[0][0]();
      expect(last().text).toStartWith('Tip: tap Share, then “Add to Home Screen”.');
      expect(last().tip).toBe(true); // it waits for a message with an Undo
    });
    test('no tip on another phone, or when the app is on the Home Screen', async () => {
      phone('userAgent', 'Mozilla/5.0 (Linux; Android 16)');
      await on({ ref: 'ok' }).save(R);
      phone('userAgent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X)');
      phone('standalone', true);
      await on({ ref: 'ok' }).save(R);
      expect([later.length, ui.homeTip]).toEqual([0, undefined]);
    });
  });
  describe('make a colorway from the recipe card', () => {
    const bin = () => app.cur.current.folders.at(-1);
    const entry = () => app.cur.current.journal[0];
    test('a fresh sample becomes the first color of the mix of a new bin, with Undo', async () => {
      const before = [app.cur.current.folders, app.cur.current.journal];
      await on().saveColorway(R, 'Rainy sock');
      expect(bin()).toMatchObject({ name: 'Rainy sock', style: 'variegated', parent: null });
      expect(entry()).toMatchObject({ hex: '#FF6F61', name: 'Dusty coral', folderId: bin().id });
      expect(mixOf(bin()).parts.map((p) => p.entryId)).toEqual([entry().id]);
      expect(went).toEqual([['go', `#/journal?f=${bin().id}`]]);
      expect([last().text, last().action.label, backups, app.saving.current]).toEqual(['Made the colorway Rainy sock. Add its other colors here.', 'Undo', 0, false]);
      undo();
      expect([app.cur.current.folders, app.cur.current.journal]).toEqual(before);
      expect(went.at(-1)).toEqual(['replace', '#/journal']);
    });
    test('with a photo the photo is kept and backed up, and a link to their color stays', async () => {
      await on({ ref: 'ok' }).saveColorway(R, 'Sea sock', 'k-sea');
      expect(entry()).toMatchObject({ photoId: 'ph9', folderId: bin().id });
      expect(Object.values(entry().links)[0].id).toBe('k-sea');
      expect(backups).toBe(1);
      expect(told).toEqual([]);
    });
    test('a photo that is not stored: the colorway is there, and the sheet opens on its bin', async () => {
      await on({ ref: 'bad' }).saveColorway(R, 'Sea sock');
      expect(entry()).toMatchObject({ photoId: null, folderId: bin().id });
      expect(told).toEqual([{ id: entry().id, name: 'Dusty coral', hex: entry().hex, moved: true }]);
      expect(last().text).toBe('Made the colorway Sea sock. Add its other colors here.');
      expect(backups).toBe(0);
    });
    test('a saved entry is copied with its crops; the old entry stays where it is', async () => {
      const sea = byId('journal', 'sea');
      const count = app.cur.current.journal.length;
      await on().saveColorway(R, 'Sea sock', null, sea);
      expect(app.cur.current.journal).toHaveLength(count + 1);
      expect(byId('journal', 'sea')).toEqual(sea);
      expect(entry().id).not.toBe('sea');
      expect(entry()).toMatchObject({ hex: '#4FA39A', photoId: 'ph1', hasThumb: true, hasCard: false, folderId: bin().id });
      expect(blobs.has('thumb:' + entry().id)).toBe(true);
      expect(backups).toBe(1);
    });
    test('a saved entry: the new bin has the numbers and the mix of the open card, not of the save', async () => {
      const old = { ...byId('journal', 'sea'), settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook', jars: { cyan: 'old' } } };
      app.setJournal([old, ...app.cur.current.journal.filter((e) => e.id !== 'sea')]);
      app.work = { yarnG: 250, dosPct: 3, stockPct: 2, rounding: 'precise', yarnId: 'y-1', jars: { cyan: 'Jacquard 624' } };
      await on().saveColorway(R, 'Deep sea', null, old);
      expect(entry().settings).toEqual(app.work);
      const { plans } = binPlans(bin(), app.cur.current.journal, app.cur.current.colors, app.cur.current.recipes, app.work);
      const card = recipe(viewOf(old, app.cur.current.colors).hex, app.work);
      expect([plans[0].rec.dosPct, plans[0].rec.channels.map((c) => c.stockG)]).toEqual([3, card.channels.map((c) => c.stockG)]);
      expect(plans[0].pick).toEqual({ cyan: 'Jacquard 624' });
      expect(byId('journal', 'sea')).toEqual(old);
    });
    test('a second tap while it saves makes nothing', async () => {
      const n = app.cur.current.folders.length;
      const one = on().saveColorway(R, 'A');
      await on().saveColorway(R, 'B');
      await one;
      expect(app.cur.current.folders).toHaveLength(n + 1);
      expect(bin().name).toBe('A');
    });
  });
  test('a batch needs a sample and a color, and a second tap saves nothing', async () => {
    const batch = { color: byId('colors', 'k-sea'), baseKey: 'y-1', yarn: byId('yarn', 'y-1') };
    await createSaves(app, { route: { params: new URLSearchParams() }, color: null, mixTarget }).saveBatch(batch);
    await on().saveBatch({ ...batch, color: null });
    expect([app.cur.current.batches.length, app.saving.current]).toEqual([0, false]);
    const kinds = [];
    app.keepPhoto = async (ref, id, how) => (kinds.push(how), { photoId: 'ph9' });
    const one = on({ color: { hex: '#4FA39A', ref: 'ok' } }).saveBatch(batch);
    await on({ color: { hex: '#4FA39A', ref: 'ok' } }).saveBatch(batch);
    await one;
    expect(app.cur.current.batches).toHaveLength(1);
    expect(kinds).toEqual([{ batch: true }]);
  });
  test('the sample of a batch stays until the page of the color is there', async () => {
    const batch = { color: byId('colors', 'k-sea'), baseKey: 'y-1', yarn: byId('yarn', 'y-1') };
    const done = app.nav.done;
    app.nav.done = (h) => went.push(['done', h]);
    const saved = on().saveBatch(batch);
    for (let i = 0; i < 20; i++) await null;
    expect([went.length, picked, app.saving.current]).toEqual([1, 'sample', true]);
    done('#/color/k-sea');
    await saved;
    expect([picked, app.saving.current]).toEqual([null, false]);
  });
  test('a batch: at the top of the list, then the page of the color', async () => {
    const batch = { color: byId('colors', 'k-sea'), baseKey: 'y-1', yarn: byId('yarn', 'y-1') };
    await on({ color: { hex: '#4FA39A', conf: { level: 'high' }, ref: 'ok' } }).saveBatch(batch);
    expect(app.cur.current.batches[0]).toMatchObject({ colorId: 'k-sea', baseKey: 'y-1', base: 'Knit Picks Bare Stroll', conf: 'high', photoId: 'ph9' });
    expect(app.cur.current.batches[0].used.yarnG).toBe(100);
    expect(picked).toBeNull();
    expect(went).toEqual([['done', '#/color/k-sea']]);
    expect(last().text).toBe(`Saved lot ${app.cur.current.batches[0].lot} of Sea Glass`);
    expect(backups).toBe(1);
    await on({ color: { hex: '#4FA39A', ref: 'bad' } }).saveBatch({ ...batch, yarn: null, baseKey: 'y-gone' });
    expect(app.cur.current.batches).toHaveLength(2);
    expect(app.cur.current.batches[0]).toMatchObject({ conf: 'typed', base: '' });
    expect(last().text).toEndWith(', without its photo');
    expect(backups).toBe(1);
    const [b] = app.cur.current.batches;
    expect(told).toEqual([{ id: b.id, name: `Lot ${b.lot} of Sea Glass`, hex: '#4FA39A', moved: true }]);
  });
});

describe('their named colors', () => {
  let named;
  const on = () => createColorActions(app, { setNaming: (n) => (named = n) });
  const sea = () => byId('colors', 'k-sea');
  test('the name sheet gets what it needs: a new name for their color, for a colorway, or a first name', () => {
    on().nameEntry(byId('journal', 'sea'));
    expect(named).toEqual({ rename: sea() });
    on().nameEntry(byId('journal', 'harbor'));
    expect(named.entryName.id).toBe('harbor');
    on().nameEntry({ ...byId('journal', 'rust'), conf: { level: 'high' } });
    expect(named).toMatchObject({ hex: '#B5532E', conf: 'high', entryId: 'rust', partId: 'p1' });
    on().nameEntry(byId('journal', 'rust'));
    expect(named.conf).toBe('typed');
  });
  test('a first name makes the color and links the entry', () => {
    let told = null;
    const c = on().nameColor({ lab: [50, 30, 30], hex: '#B5532E', conf: 'high', entryId: 'rust', partId: 'p1', onNamed: (x) => (told = x) }, 'Brick');
    expect(byId('colors', c.id).name).toBe('Brick');
    expect(byId('journal', 'rust').links.p1).toEqual({ id: c.id, hex: '#B5532E' });
    expect(told).toEqual(c);
    expect(last().text).toBe('Named Brick. The app now knows it.');
    expect(on().nameColor({ lab: [50, 30, 30], hex: '#B5532E', conf: 'high' }, '  ')).toBeNull();
  });
  test('a name for the second color of a colorway links that part; with no part, the first one', () => {
    const c = on().nameColor({ lab: [45, 12, -16], hex: '#6C5B7B', conf: 'typed', entryId: 'harbor', partId: 'p2' }, 'Dusk');
    expect(byId('journal', 'harbor').links).toEqual({ p2: { id: c.id, hex: '#6C5B7B' } });
    const d = on().nameColor({ lab: [50, 30, 30], hex: '#B5532E', conf: 'typed', entryId: 'rust' }, 'Brick');
    expect(byId('journal', 'rust').links).toEqual({ p1: { id: d.id, hex: '#B5532E' } });
  });
  test('a second tap while an add to a bin runs adds nothing', async () => {
    const n = app.cur.current.journal.length;
    const one = on().addToBin('k-sea', 'f-best');
    await on().addToBin('k-sea', 'f-best');
    await one;
    expect(app.cur.current.journal).toHaveLength(n + 1);
  });
  test('name, closeness and note', () => {
    on().rename('k-sea', 'Deep Sea');
    on().setTol('k-sea', 5);
    on().setNote('k-sea', 'cold rinse');
    expect(sea()).toMatchObject({ name: 'Deep Sea', tol: 5, note: 'cold rinse' });
  });
  test('add to a bin: a new linked entry with its crops, and Undo', async () => {
    expect(await undone(() => on().addToBin('k-sea', 'f-best'))).toBe('Added Sea Glass to Best');
    expect(backups).toBe(1);
    await on().addToBin('k-sea', 'f-best');
    expect(app.cur.current.journal[0]).toMatchObject({ folderId: 'f-best', hasThumb: true, hasCard: false });
    expect(blobs.has('thumb:' + app.cur.current.journal[0].id)).toBe(true);
    const before = lists();
    await on().addToBin('k-sea', 'f-nowhere');
    expect(last()).toEqual({ text: 'That bin is gone. Try again.', fail: true });
    await on().addToBin('k-nope', 'f-best');
    expect(lists()).toEqual(before);
    expect(app.saving.current).toBe(false);
  });
  test('add to a new bin: one Undo for both', async () => {
    expect(await undone(() => on().addToNewBin('k-sea', 'Shore'))).toBe('Added Sea Glass to Shore');
  });
  test('add a color with no saved sample: the recipe math gives the mix', async () => {
    app.setJournal([]);
    await on().addToBin('k-sea', 'f-best');
    expect(app.cur.current.journal[0]).toMatchObject({ mix: 'Y 3.0 g', name: 'Sea Glass' });
    expect(backups).toBe(0);
  });
  test('kept recipe, target and batch: each has an Undo', async () => {
    const keep = { colorId: 'k-sea', baseKey: 'y-1', base: 'Bare Stroll', dos: 2, k: { C: 1, M: 1, Y: 1, K: 1 } };
    expect(await undone(() => on().keepRecipe(keep))).toBe('Kept the Sea Glass recipe for Bare Stroll');
    expect(await undone(() => on().makeTarget('k-sea', { lab: [60, -20, 0], conf: 'high', lot: '261222-A' }))).toBe('The target of Sea Glass is now lot 261222-A');
    app.setBatches([{ id: 'b-1', colorId: 'k-sea', baseKey: '', base: '', at: '2026-12-20T10:00:00.000Z', lot: 'L1', lab: [60, -20, 0], target: [62, -26, -4], conf: 'high', used: null, note: '' }]);
    expect(await undone(() => on().removeBatch({ id: 'b-1', lot: 'L1' }))).toBe('Removed lot L1');
  });
  test('a recipe that cannot be kept says so, and the old one stays', () => {
    const keep = { colorId: 'k-sea', baseKey: 'y-1', base: 'Bare Stroll', dos: 2, k: {} };
    on().keepRecipe(keep);
    const was = lists();
    for (const dos of [25, 0.004]) {
      on().keepRecipe({ ...keep, dos });
      expect(last()).toEqual({ text: 'Not kept. The depth of a kept recipe is from 0.01% to 20%.', fail: true });
      expect(lists()).toEqual(was);
    }
  });
  test('remove hides the color, and Undo or "bring back" shows it again', () => {
    on().remove('k-sea');
    expect(sea().gone).toBeTruthy();
    expect(last().text).toBe('Removed Sea Glass');
    undo();
    expect(sea().gone).toBeFalsy();
    on().remove('k-sea');
    on().restore('k-sea');
    expect(sea().gone).toBeFalsy();
  });
  test('the label goes to the clipboard, or the message says how to copy it', async () => {
    const had = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const put = (v) => Object.defineProperty(navigator, 'clipboard', { value: v, configurable: true });
    let text = null;
    put({ writeText: async (t) => (text = t) });
    on().copyLabel('Sea Glass, lot 1');
    await Bun.sleep(1);
    expect([text, last().text]).toEqual(['Sea Glass, lot 1', 'Copied the label']);
    put({ writeText: () => Promise.reject(new Error('no')) });
    on().copyLabel('x');
    await Bun.sleep(1);
    expect(last()).toMatchObject({ text: expect.stringMatching(/^Could not copy\./), fail: true });
    said.length = 0;
    put(undefined);
    on().copyLabel('x');
    expect(last()).toMatchObject({ text: expect.stringMatching(/^Could not copy\./), fail: true });
    if (had) Object.defineProperty(navigator, 'clipboard', had);
    else delete navigator.clipboard;
  });
});

describe('the shelves', () => {
  const on = (onForm = false) => createShelfActions(app, { onForm });
  test('dyes: add, role, remove with Undo', async () => {
    const d = { id: 'd-1', name: 'Fire Red', hex: '#C1272D', brand: 'Jacquard', role: 'magenta' };
    on().addDye(d);
    expect(last().text).toBe('Added Fire Red to your shelf');
    on().setDyeRole('d-1', 'yellow');
    expect(byId('shelf', 'd-1').role).toBe('yellow');
    expect(await undone(() => on().removeDye(d))).toBe('Removed Fire Red');
  });
  test('yarn: a new one, a changed one, and its photo', async () => {
    const y = { ...byId('yarn', 'y-1'), id: 'y-2', name: 'Palette' };
    await on(true).saveYarn(y, 'JPG');
    expect(last().text).toBe('Added Knit Picks Palette to your yarn shelf');
    expect(blobs.get('yarn:y-2')).toEqual({ blob: 'JPG' });
    await on(true).saveYarn({ ...y, skeins: 2 });
    expect(last().text).toBe('Saved Knit Picks Palette');
    expect(byId('yarn', 'y-2').skeins).toBe(2);
    // A new yarn: the list starts at its top, where the new row is. A changed one: the user comes back to their place.
    expect(went).toEqual([['done', '#/shelf/yarn', 'top'], ['done', '#/shelf/yarn']]);
    expect(told).toEqual([]);
  });
  test('yarn: a photo that is not stored. The yarn is saved, it has no photo, and the sheet opens', async () => {
    const y = { ...byId('yarn', 'y-1'), id: 'y-2', name: 'Palette', photo: true };
    await on(true).saveYarn(y, 'bad');
    expect(byId('yarn', 'y-2').photo).toBe(false);
    expect(last().text).toBe('Added Knit Picks Palette to your yarn shelf, without its photo');
    expect(told).toEqual([{ id: 'y-2', name: 'Knit Picks Palette', moved: true }]);
    // A new photo in place of an old one: the old one is still on the phone.
    app.setYarn(app.cur.current.yarn.map((x) => (x.id === 'y-2' ? { ...x, photo: true } : x)));
    await on(true).saveYarn(y, 'bad');
    expect(byId('yarn', 'y-2').photo).toBe(true);
    expect(last().text).toBe('Saved Knit Picks Palette, without its photo');
    expect(app.saving.current).toBe(false);
  });
  test('yarn: a second tap while the photo is stored saves nothing', async () => {
    const y = { ...byId('yarn', 'y-1'), id: 'y-2', name: 'Palette' };
    await Promise.all([on(true).saveYarn(y, 'JPG'), on(true).saveYarn(y, 'JPG')]);
    expect(went).toHaveLength(1);
  });
  test('yarn: remove leaves its page only when that page is open', async () => {
    const y = byId('yarn', 'y-1');
    expect(await undone(() => on().deleteYarn(y))).toBe('Removed Knit Picks Bare Stroll');
    expect(went).toEqual([]);
    on(true).deleteYarn(y);
    expect(went).toEqual([['done', '#/shelf/yarn']]);
  });
  test('dyed skeins leave the shelf, with Undo; a yarn that is gone gives false', async () => {
    expect(await undone(() => expect(on().markDyed('y-1', 1)).toBe(true))).toBe('Dyed 1 skein of Knit Picks Bare Stroll. 5 left.');
    on().markDyed('y-1', 2);
    expect(last().text).toBe('Dyed 2 skeins of Knit Picks Bare Stroll. 4 left.');
    expect(on().markDyed('y-gone', 1)).toBe(false);
  });
  test('dyed skeins of a yarn that a second tab removes at that moment: false, and no message', () => {
    const set = app.setYarn;
    app.setYarn = (l) => set(l.filter((y) => y.id !== 'y-1'));
    expect(createShelfActions(app, { onForm: false }).markDyed('y-1', 1)).toBe(false);
    expect(said).toEqual([]);
  });
  test('a yarn that is not saved: the message leads back to it', () => {
    on().leftYarn('y-1');
    undo();
    expect(went).toEqual([['go', '#/yarn/y-1']]);
  });
});

test('copyMedia: the flags say which crops are on this phone, also when a write fails', async () => {
  expect(await copyMedia(app.media, 'sea', 'new')).toEqual({ hasThumb: true, hasCard: false });
  expect(await copyMedia({ get: async () => ({ blob: 'x' }), put: () => Promise.reject(new Error('full')) }, 'sea', 'new')).toEqual({ hasThumb: false, hasCard: false });
  expect(await copyMedia({ get: () => Promise.reject(new Error('no store')) }, 'sea', 'new')).toEqual({ hasThumb: false, hasCard: false });
});

// The card of a photo saves itself, one time for each pick.
describe('a recipe card that saves itself', () => {
  const R = { name: { name: 'Dusty coral' } };
  const mixTarget = { current: null };
  let on, start;
  beforeEach(() => {
    mixTarget.current = null;
    start = app.cur.current.journal.length;
    on = (card) => createSaves(app, { route: { params: new URLSearchParams() }, color: card, setColor: () => {}, recipeColor: card, mixTarget, setMixTarget: (t) => (mixTarget.current = t) });
  });
  const photo = (x = {}) => ({ hex: '#FF6F61', source: 'photo', ref: 'ok', ...x });

  test('one entry, "Saved" with Undo, and the Undo takes it out', async () => {
    const card = photo();
    expect(pickState(card)).toBeNull();
    expect(await undone(() => on(card).keepPick(R))).toBe('Saved');
    expect(pickState(card)).toMatchObject({ done: true });
    expect(app.cur.current.journal).toHaveLength(start);
    expect(last().onCard).toBe(pickState(card)); // the card of this pick shows it in its own place
  });
  test('only the card of a new pick from a photo saves itself', () => {
    expect(savesItself(photo(), null)).toBe(true);
    expect(savesItself(photo(), 'sea')).toBe(false); // the card of a journal entry
    expect(savesItself({ hex: '#FF6F61', source: 'typed' }, null)).toBe(false);
    expect(savesItself(null, null)).toBe(false);
  });
  test('the same pick saves no second entry: again, after Undo, at the same time, and after the user linked it', async () => {
    const card = photo();
    const one = on(card).keepPick(R);
    expect(pickState(card).done).toBe(false);
    await on(card).keepPick(R);
    await one;
    expect(app.cur.current.journal).toHaveLength(start + 1);
    expect(pickState(card).id).toBe(app.cur.current.journal[0].id);
    undo();
    await on(card).keepPick(R);
    await on({ ...card, of: card, linkId: 'k-sea' }).keepPick(R, 'k-sea');
    expect(app.cur.current.journal).toHaveLength(start);
    await on(photo()).keepPick(R); // another tap on the yarn is another pick
    expect(app.cur.current.journal).toHaveLength(start + 1);
  });
  test('a typed color, a link and a journal color do not save themselves', async () => {
    for (const source of ['typed', 'link', 'journal', 'color']) await on({ hex: '#FF6F61', source }).keepPick(R);
    await on(null).keepPick(R);
    expect(app.cur.current.journal).toHaveLength(start);
    expect(said).toEqual([]);
  });
  test('a save that fails leaves the pick done, so the card can offer its save button', async () => {
    app.math = async () => { throw new Error('no chunk'); };
    const card = photo();
    await expect(on(card).keepPick(R)).rejects.toThrow('no chunk');
    expect(pickState(card).done).toBe(true);
  });
  test('a photo that is not stored: "Saved, without its photo"', async () => {
    await on(photo({ ref: 'bad' })).keepPick(R);
    expect(last().text).toBe('Saved, without its photo');
    expect(last().action.label).toBe('Undo');
    expect(told).toHaveLength(1);
  });
  test('for a bin mix: the bin opens, and Undo takes it out of the mix and the journal', async () => {
    mixTarget.current = { binId: 'f-sun' };
    const before = lists();
    await on(photo()).keepPick(R);
    expect(last()).toMatchObject({ text: 'Saved Dusty coral to the mix of Sunset', action: { label: 'Undo' } });
    expect(mixIds('f-sun')).toHaveLength(2);
    expect(went).toEqual([['replace', '#/journal?f=f-sun']]);
    undo();
    expect(mixIds('f-sun')).toEqual(['rust']);
    expect(app.cur.current.journal).toEqual(before.journal);
  });
  test('the entry follows what the user changes on the card, and keeps their mix', async () => {
    const card = photo();
    await on(card).keepPick(R);
    const { id } = pickState(card);
    const acts = createEntryActions(app, { entryId: null });
    const entry = () => byId('journal', id);
    acts.follow(id, { ...app.work, yarnG: 250, dosPct: 3 });
    expect(entry().settings).toMatchObject({ yarnG: 250, dosPct: 3 });
    expect(entry().colorway.parts[0].dos).toBe(3);
    expect(entry().settings.jars).toBeUndefined();
    app.setJournal(app.cur.current.journal.map((e) => (e.id === id ? { ...e, settings: { ...e.settings, jars: { cyan: 'a' } } } : e)));
    acts.follow(id, { ...app.work, yarnG: 300, dosPct: 3, jars: { cyan: 'b' } });
    expect(entry().settings).toMatchObject({ yarnG: 300, jars: { cyan: 'a' } });
    const was = app.cur.current.journal;
    let writes = 0;
    const set = app.setJournal;
    app.setJournal = (l) => ((writes += 1), set(l));
    createEntryActions(app, { entryId: null }).follow(id, { ...app.work, yarnG: 300, dosPct: 3 });
    createEntryActions(app, { entryId: null }).follow('gone', { ...app.work, yarnG: 1 });
    expect(writes).toBe(0);
    expect(app.cur.current.journal).toBe(was);
  });
  test('a mix that the user picked while the photo was on its way goes into the entry too', async () => {
    const card = photo();
    await on(card).keepPick(R);
    const { id } = pickState(card);
    createEntryActions(app, { entryId: null }).follow(id, { ...app.work, yarnG: 250, jars: { cyan: 'b', nope: 1 } });
    expect(byId('journal', id).settings).toMatchObject({ yarnG: 250, jars: { cyan: 'b' } });
  });
  // One photo: the canvas is the same object for each tap in it.
  const shot = () => {
    const canvas = {};
    return (hex, x = 10, card = null) => ({ hex, source: 'photo', ref: { canvas, tap: { x, y: 20 }, card } });
  };
  const mine = () => app.cur.current.journal.slice(0, app.cur.current.journal.length - start).map((e) => e.hex);
  test('the same spot with the light corrected takes the place of the first one, and its Undo leaves none', async () => {
    const tap = shot();
    await on(tap('#F67368')).keepPick(R);
    await on(tap('#FF6D63', 10, { x: 1, y: 1 })).keepPick(R);
    expect(mine()).toEqual(['#FF6D63']);
    undo();
    expect(mine()).toEqual([]);
  });
  test('another spot of the photo, or an entry that the user changed, stays', async () => {
    const tap = shot();
    await on(tap('#F67368')).keepPick(R);
    await on(tap('#3366AA', 90)).keepPick(R);
    expect(mine()).toEqual(['#3366AA', '#F67368']);
    const second = tap('#3060A0', 90);
    createEntryActions(app, { entryId: null }).setNote(app.cur.current.journal[0].id, 'for the hat');
    await on(second).keepPick(R);
    expect(mine()).toEqual(['#3060A0', '#3366AA', '#F67368']);
  });
  test('the same color again in the same photo makes no second entry; in another photo it does', async () => {
    const tap = shot();
    const first = tap('#FF6F61');
    await on(first).keepPick(R);
    const again = tap('#FF6F61', 12);
    expect(pickState(again)).toBe(pickState(first));
    await on(again).keepPick(R);
    expect(mine()).toEqual(['#FF6F61']);
    await on(shot()('#FF6F61')).keepPick(R);
    expect(mine()).toEqual(['#FF6F61', '#FF6F61']);
  });
  test('a second pick waits for the save before it, and both are in the journal', async () => {
    let go;
    const keep = app.keepPhoto;
    app.keepPhoto = (...a) => new Promise((ok) => (go = () => ok(keep(...a))));
    const one = on(photo()).keepPick(R);
    await Promise.resolve();
    app.keepPhoto = keep;
    const card = photo({ hex: '#3366AA' });
    const two = on(card).keepPick(R);
    await new Promise((ok) => setTimeout(ok, 80));
    expect(mine()).toEqual([]);
    go();
    await Promise.all([one, two]);
    expect(mine()).toEqual(['#3366AA', '#FF6F61']);
    expect(pickState(card)).toEqual({ id: app.cur.current.journal[0].id, done: true });
  });
  test('after Undo and a save by hand, the card has the new entry', async () => {
    const card = photo();
    await on(card).keepPick(R);
    const old = pickState(card).id;
    undo();
    await on(card).save(R);
    expect(pickState(card).id).toBe(app.cur.current.journal[0].id);
    expect(pickState(card).id).not.toBe(old);
  });
  test('"Make a colorway" takes the entry of the card into the bin. Undo puts it back', async () => {
    const card = photo();
    await on(card).keepPick(R);
    const first = app.cur.current.journal[0];
    await on(card).saveColorway(R, 'Dusk', null, first);
    expect(mine()).toHaveLength(1);
    const bin = app.cur.current.folders.find((f) => f.name === 'Dusk');
    expect(app.cur.current.journal[0].folderId).toBe(bin.id);
    expect(pickState(card).id).toBe(app.cur.current.journal[0].id);
    undo();
    expect(app.cur.current.journal[0]).toEqual(first);
    expect(mine()).toHaveLength(1);
    expect(pickState(card).id).toBe(first.id);
    // An entry that the user put in a bin stays there, and the colorway gets a copy.
    app.setJournal(app.cur.current.journal.map((e) => (e.id === first.id ? { ...e, folderId: 'f-sun' } : e)));
    await on(card).saveColorway(R, 'Dawn', null, byId('journal', first.id));
    expect(mine()).toHaveLength(2);
  });
  test('"Not this color" takes the link to their color away, from that entry only', async () => {
    createEntryActions(app, { entryId: null }).unlink('sea');
    expect(byId('journal', 'sea').links).toBeUndefined();
    expect(app.cur.current.journal).toHaveLength(start);
  });
});
