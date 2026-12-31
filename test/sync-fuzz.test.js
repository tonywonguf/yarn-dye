// Zero data loss in sync: 3 phones, the real server/sync.js on a
// D1 fake, 500 seeds of 60 random operations with offline periods and lost answers.
import { expect, test } from 'bun:test';
import { d1 } from './d1-fake.js';
import { syncUser } from '../server/sync.js';
import { stamp, toItems, mergeItems, applyItems } from '../src/sync.js';
import { prng } from '../src/sketch.js';
import { addColor, renameColor, removeColor, restoreColor, setTol, setAnchor, setLink, endLink, firstPartId, viewOf, cleanColors, live } from '../src/owncolor.js';
import { migrateEntry, colorwayOf } from '../src/colorway.js';
import { keepRecipe, cleanRecipes, recipeId } from '../src/recipes.js';
import { makeBatch, cleanBatches, removeBatch } from '../src/batch.js';

const SEEDS = Number(process.env.FUZZ_SEEDS || 500);
const OPS = 60;

function device(name) {
  return { name, colors: [], journal: [], recipes: [], batches: [], meta: { color: {}, journal: {}, recipe: {}, batch: {} }, online: true };
}
// The same steps as src/data.js: list first, then the stamp.
function setColors(d, next, now) {
  d.meta.color = stamp(d.colors, next, d.meta.color, now);
  d.colors = cleanColors(next);
}
function setRecipes(d, next, now) {
  d.meta.recipe = stamp(d.recipes, next, d.meta.recipe, now);
  d.recipes = cleanRecipes(next);
}
function setBatches(d, next, now) {
  d.meta.batch = stamp(d.batches, next, d.meta.batch, now);
  d.batches = cleanBatches(next);
}
function setJournal(d, next, now) {
  d.meta.journal = stamp(d.journal, next, d.meta.journal, now);
  d.journal = next;
}
async function sync(db, d, now, { loseAnswer = false } = {}) {
  const body = { color: toItems(d.colors, d.meta.color), journal: toItems(d.journal, d.meta.journal), recipe: toItems(d.recipes, d.meta.recipe), batch: toItems(d.batches, d.meta.batch) };
  const res = await syncUser(db, 'u', JSON.parse(JSON.stringify(body)), now);
  expect(res.status).toBe(200);
  if (loseAnswer) return; // the request reached the server, the answer did not reach the phone
  const co = applyItems(mergeItems(toItems(d.colors, d.meta.color), res.body.color), d.colors);
  const jo = applyItems(mergeItems(toItems(d.journal, d.meta.journal), res.body.journal), d.journal);
  const rc = applyItems(mergeItems(toItems(d.recipes, d.meta.recipe), res.body.recipe), d.recipes);
  const ba = applyItems(mergeItems(toItems(d.batches, d.meta.batch), res.body.batch), d.batches);
  d.batches = cleanBatches(ba.list);
  d.meta.batch = ba.meta;
  d.colors = cleanColors(co.list);
  d.meta.color = co.meta;
  d.recipes = cleanRecipes(rc.list);
  d.meta.recipe = rc.meta;
  d.journal = jo.list.map(migrateEntry);
  d.meta.journal = jo.meta;
}
const byId = (list) => JSON.stringify([...list].sort((a, b) => (a.id < b.id ? -1 : 1)));

async function run(seed) {
  const rnd = prng(seed);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const db = d1(['u']);
  const ds = [device('A'), device('B'), device('C')];
  let now = 1_800_000_000_000;
  const made = new Set(); // every color id ever made
  const entries = new Set(); // entry ids made and never deleted by an operation
  const kept = new Set(); // every recipe id ever kept
  const pair = []; // a rename on one phone and a recipe change on another, for the same color
  const logged = new Set(); // batch ids made and never removed by an operation
  let n = 0;
  const hex = () => '#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0').toUpperCase();
  for (let i = 0; i < OPS; i++) {
    now += rnd() < 0.1 ? 0 : 1 + Math.floor(rnd() * 2000); // sometimes two changes in one millisecond
    const d = pick(ds);
    const op = rnd();
    if (op < 0.08) d.online = !d.online;
    else if (op < 0.2) {
      const { colors, color } = addColor(d.colors, { name: pick(['Sea Glass', 'Moss', 'Rose', 'Ochre']) + ' ' + n++, hex: hex(), now, rnd });
      setColors(d, colors, now);
      made.add(color.id);
    } else if (op < 0.3 && d.colors.length) setColors(d, renameColor(d.colors, pick(d.colors).id, 'Name ' + n++), now);
    else if (op < 0.36 && d.colors.length) setColors(d, removeColor(d.colors, pick(d.colors).id), now);
    else if (op < 0.4 && d.colors.length) setColors(d, restoreColor(d.colors, pick(d.colors).id), now);
    else if (op < 0.43 && d.colors.length) setColors(d, setTol(d.colors, pick(d.colors).id, pick([2, 3, 5])), now);
    else if (op < 0.53) {
      const id = 'e' + n++;
      const h = hex();
      setJournal(d, [migrateEntry({ id, hex: h, name: 'generic ' + id, savedAt: new Date(now).toISOString() }), ...d.journal], now);
      entries.add(id);
    } else if (op < 0.63 && d.journal.length && live(d.colors).length) {
      const e = pick(d.journal);
      const p = colorwayOf(e).parts[0];
      setJournal(d, d.journal.map((x) => (x.id === e.id ? setLink(x, firstPartId(x), pick(live(d.colors)).id, p.hex) : x)), now);
    } else if (op < 0.67 && d.journal.length) {
      const e = pick(d.journal);
      setJournal(d, d.journal.map((x) => (x.id === e.id ? endLink(x, firstPartId(x)) : x)), now);
    } else if (op < 0.71 && d.journal.length) {
      // an old build changes the color of the part: the link is no longer valid
      const e = pick(d.journal);
      const h = hex();
      setJournal(d, d.journal.map((x) => (x.id === e.id ? { ...x, hex: h, colorway: { ...colorwayOf(x), parts: colorwayOf(x).parts.map((p, k) => (k ? p : { ...p, hex: h })) } } : x)), now);
    } else if (op < 0.8 && d.colors.length) {
      // a recipe change for a color on a base; sometimes a rename of that color on another phone
      const c = pick(d.colors);
      const baseKey = pick(['y-1', 'y-2']);
      setRecipes(d, keepRecipe(d.recipes, { colorId: c.id, baseKey, base: 'Base ' + baseKey, dos: pick([1, 1.5, 2]), k: { magenta: pick([0.9, 1.1, 1.2]) } }), now);
      kept.add(recipeId(c.id, baseKey));
      const o = pick(ds.filter((x) => x !== d && x.colors.some((y) => y.id === c.id)).concat([null]));
      if (o) {
        const name = 'Renamed ' + n++;
        setColors(o, renameColor(o.colors, c.id, name), now);
        pair.push({ id: c.id, name, rid: recipeId(c.id, baseKey), dos: d.recipes.find((r) => r.id === recipeId(c.id, baseKey)).dos });
      }
    } else if (op < 0.84 && d.colors.length) {
      // a batch of a color on a base, with a photo id
      const c = pick(d.colors);
      const b = makeBatch({ color: c, baseKey: pick(['y-1', 'y-2']), base: 'Base', lab: [50 + rnd() * 10, rnd() * 20, rnd() * 20], conf: 'high', media: { photoId: 'h' + n++, hasThumb: true }, used: { rev: 0, dos: 1, lines: [{ role: 'cyan', g: 0.5 }] }, now, rnd });
      setBatches(d, [b, ...d.batches], now);
      logged.add(b.id);
    } else if (op < 0.855 && d.batches.length) {
      // make a batch the target: one write to the color
      const b = pick(d.batches);
      if (d.colors.some((c) => c.id === b.colorId)) setColors(d, setAnchor(d.colors, b.colorId, b.lab, b.conf), now);
    } else if (op < 0.87 && d.batches.length) {
      const b = pick(d.batches);
      setBatches(d, removeBatch(d.batches, b.id), now);
      logged.delete(b.id);
    } else if (op < 0.885 && d.journal.length) {
      const e = pick(d.journal);
      setJournal(d, d.journal.filter((x) => x.id !== e.id), now);
      entries.delete(e.id);
    } else if (d.online) await sync(db, d, now, { loseAnswer: rnd() < 0.1 });
  }
  // Everyone comes online and syncs twice.
  for (let r = 0; r < 2; r++) for (const d of ds) await sync(db, d, (now += 1));
  return { ds, made, entries, kept, pair, logged };
}

test(`sync fuzz: 3 phones, ${SEEDS} seeds x ${OPS} operations converge with no lost item`, async () => {
  let colors = 0;
  let links = 0;
  let recipes = 0;
  let pairs = 0;
  let batches = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const { ds, made, entries, kept, pair, logged } = await run(seed);
    const [a, ...rest] = ds;
    for (const d of rest) {
      expect(byId(d.colors)).toBe(byId(a.colors));
      expect(byId(d.journal)).toBe(byId(a.journal));
      expect(byId(d.recipes)).toBe(byId(a.recipes));
      expect(byId(d.batches)).toBe(byId(a.batches));
    }
    // No batch is lost without a remove, and each batch points to a color that exists.
    const hb = new Set(a.batches.map((b) => b.id));
    for (const id of logged) expect(hb.has(id)).toBe(true);
    for (const b of a.batches) expect(made.has(b.colorId)).toBe(true);
    batches += a.batches.length;
    // No recipe is ever lost, and each recipe points to a color that exists.
    expect(new Set(a.recipes.map((r) => r.id))).toEqual(kept);
    for (const r of a.recipes) expect(made.has(r.colorId)).toBe(true);
    recipes += a.recipes.length;
    // The last rename-and-recipe pair of a color: both changes survive (two different items).
    const last = new Map(pair.map((p) => [p.id, p]));
    for (const p of last.values()) {
      const c = a.colors.find((x) => x.id === p.id);
      if (c.name === p.name) pairs++;
      expect(a.recipes.some((r) => r.id === p.rid)).toBe(true);
    }
    // No color is ever lost: remove keeps the item.
    expect(new Set(a.colors.map((c) => c.id))).toEqual(made);
    // No entry is lost without a delete. (A delete can lose to a newer edit on another phone, by the newest-wins rule.)
    const have = new Set(a.journal.map((e) => e.id));
    for (const id of entries) expect(have.has(id)).toBe(true);
    for (const e of a.journal) {
      const v = viewOf(e, a.colors);
      expect(v.name.length).toBeGreaterThan(0);
      if (v.color) links++;
    }
    colors += a.colors.length;
  }
  expect(colors).toBeGreaterThan(SEEDS);
  expect(links).toBeGreaterThan(SEEDS / 5);
  expect(recipes).toBeGreaterThan(SEEDS);
  expect(pairs).toBeGreaterThan(SEEDS / 5);
  expect(batches).toBeGreaterThan(SEEDS);
}, 120000);
