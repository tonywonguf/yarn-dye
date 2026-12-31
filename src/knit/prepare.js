// From a wish (which item, which yarn, which colors) to plain numbers for the GPU. No WebGL here, so it runs in a worker and
// the page stays free to move (src/knit/worker.js). The answer has only typed arrays and plain values.
import { answerOf } from './answer.js';
import { buildItem, gaugeOf, shapeOf } from './build.js';
import { bakeSkein, linearHex } from './dye.js';
import { drawnLength, pointTable } from './engine/shape.js';
import { lookOf } from './look.js';
import { skeinFrom } from './schema.js';

const bakeInput = (s) => ({ parts: s.parts, placement: s.placement, fiber: s.fiber, seed: s.seed, touch: s.touch, plies: s.yarn.plies });
// skeins: one for each layer group of the picture. It gives one picture with all layers, and where each skein is in it.
function skeinPictures(skeins) {
  const done = new Map(); // the same skein in two slots is made one time
  const baked = skeins.map((s) => {
    const key = JSON.stringify([s.yarn.id, s.placement.id, s.seed, s.touch, s.parts, s.fiber.base]);
    if (!done.has(key)) done.set(key, bakeSkein(bakeInput(s)));
    return done.get(key);
  });
  const all = [...done.values()];
  const data = new Uint8Array(all.reduce((a, b) => a + b.data.length, 0));
  const first = new Map();
  let at = 0;
  let layers = 0;
  for (const b of all) {
    data.set(b.data, at);
    first.set(b, layers);
    at += b.data.length;
    layers += b.layers;
  }
  return { picture: { data, w: all[0].w, h: all[0].h, layers }, looks: baked.map((b, i) => ({ yarn: skeins[i].yarn, fiber: skeins[i].fiber, skein: { layer: first.get(b), layers: b.layers, loop: b.loop, wraps: b.h } })) };
}

// A slot with its own color, like the eyes of an animal: smooth thread that takes no skein. gloss: it shines like glass.
// size: the radius of a bead in cm.
const THREAD = { sheen: [0.2, 0.3, 0.08], edge: 0, streak: 0.8, halo: { density: 0, length: 0.02, curl: 0 }, frost: 0, keep: 1 };
const thread = ({ fixed, gloss = 0, size }, yarn) => ({ yarn: { ...yarn, ...(size && { plies: 1, depth: 0, radius: size, held: 1 }) }, fiber: { ...THREAD, ...(gloss && { gloss, streak: 0, lumpy: 0 }), base: linearHex(fixed) }, parts: [{ share: 1, k: [0, 0, 0] }], placement: { id: 'plain', field: () => (_, out) => (out[0] = 1) }, seed: 1 });

const inFabric = (s) => ({ ...s, yarn: { ...s.yarn, radius: gaugeOf(s.yarn).r } });
// One skein for each slot that has no color of its own. The last one goes on when there are too few.
function bySlot(item, skeins) {
  let next = 0;
  return item.slots.map((s) => (s.fixed ? null : skeins[Math.min(next++, skeins.length - 1)]));
}
// The colors of an item: the pictures of its skeins and the numbers of the shader. coarse: from buildItem.
// other: a second skein for each slot. It shows on the left side of the line (compare).
export function dyeItem(item, skeins, coarse = 1, other = null) {
  const own = bySlot(item, skeins).map((s, i) => inFabric(s || thread(item.slots[i], skeins[0].yarn)));
  const two = other ? bySlot(item, other).map((s, i) => (s ? inFabric(s) : own[i])) : own;
  const { picture, looks } = skeinPictures([...own, ...two]);
  const n = own.length;
  return { picture, look: lookOf(looks.slice(0, n), coarse, looks.slice(n)) };
}
const stitches10 = ({ groups, coarse }) => (10 * coarse) / groups.reduce((a, g) => (g.packed.center.length > a.packed.center.length ? g : a)).dims.w;
// skeins: [{ yarn, fiber, parts, placement, seed, touch }] (schema.js, skeinFrom). choice: the options of the item that the user changed.
// stitch10: their own gauge, stitches in 10 cm of the stitch that the item has most.
export function prepareItem(item, stitches, skeins, { choice, other, stitch10 } = {}) {
  const wool = bySlot(item, skeins);
  const gauge = wool.filter(Boolean).map((s) => gaugeOf(s.yarn)).reduce((a, b) => (b.w > a.w ? b : a)); // the thickest yarn sets it
  let built = buildItem(item, stitches, gauge, choice);
  if (stitch10) built = buildItem(item, stitches, { ...gauge, w: (gauge.w * stitches10(built)) / stitch10 }, choice);
  const { groups, runs, coarse, lo, hi, ball } = built;
  return {
    ...dyeItem(item, skeins, coarse, other),
    groups: groups.map((g) => ({ stitch: g.stitch, dims: g.dims, packed: g.packed, answer: answerOf(g.stitch, wool.find(Boolean).fiber.glow, stitches.get(g.stitch).deep) })),
    runs: runs.map((x, i) => x * (wool[i]?.yarn.held || 1)), // cm of yarn for each slot
    coarse, lo, hi, ball,
    per10: Math.round(stitches10(built) * 2) / 2, // the gauge, for the words of the page
    view: item.view,
    stands: !!item.stands,
    closed: !!item.closed,
    stuffed: !!item.stuffed,
  };
}
// The points of a stitch for the GPU. The page keeps them, so it asks one time for each stitch.
export function tableFor(stitches, id) {
  const stitch = stitches.get(id);
  const shape = shapeOf(stitch);
  return { ...pointTable(shape, stitch.shade), long: drawnLength(shape) };
}
// wish: { item, choice, stitch10, skeins: [recipe], other: [recipe] } with recipes as in skeinFrom. have: stitches that the page knows.
// only: the page has the stitches and wants new colors; the number is `coarse` of the item.
export function answerWish(lib, { item, skeins, other, only, ...more }, have = []) {
  const it = lib.items.get(item) || lib.items.values().next().value;
  const of = (list) => list?.map((r) => skeinFrom(lib, r));
  if (only) return dyeItem(it, of(skeins), only, of(other));
  const made = prepareItem(it, lib.stitches, of(skeins), { ...more, other: of(other) });
  const need = [...new Set(made.groups.map((g) => g.stitch))].filter((id) => !have.includes(id));
  return { ...made, item: it.id, tables: Object.fromEntries(need.map((id) => [id, tableFor(lib.stitches, id)])) };
}
