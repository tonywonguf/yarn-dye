// The shape of each data module, and the registry of all of them. The engine knows no fiber, stitch or item by
// name: a new one is one file in src/knit/data (see AUTHORING.md). A wrong module says in words what is wrong.
import { blendFiber, spun } from './look.js';
import { absorbance, dyeFor, linearHex } from './dye.js';

const num = (lo, hi) => (x) => (typeof x === 'number' && x >= lo && x <= hi ? '' : `must be a number from ${lo} to ${hi}`);
const text = (x) => (typeof x === 'string' && x ? '' : 'must be a text');
const hex = (x) => (/^#[0-9a-f]{6}$/i.test(x) ? '' : 'must be a color like #F4EDE0');
const one = (...list) => (x) => (list.includes(x) ? '' : `must be one of: ${list.join(', ')}`);
const fn = (x) => (typeof x === 'function' ? '' : 'must be a function');
const maybe = (rule) => (x) => (x === undefined ? '' : rule(x));
const list = (rule, least = 1) => (x) => {
  if (!Array.isArray(x) || x.length < least) return `must be a list with at least ${least}`;
  const bad = x.map((v, i) => [i, rule(v)]).find(([, e]) => e);
  return bad ? `item ${bad[0]} ${bad[1]}` : '';
};
const shape = (rules) => (x) => {
  if (!x || typeof x !== 'object') return 'must be an object';
  const bad = Object.entries(rules).map(([k, rule]) => [k, rule(x[k])]).find(([, e]) => e);
  return bad ? `"${bad[0]}" ${bad[1]}` : '';
};
const table = (rule) => (x) => {
  if (!x || typeof x !== 'object') return 'must be an object';
  const bad = Object.entries(x).map(([k, v]) => [k, rule(v)]).find(([, e]) => e);
  return bad ? `"${bad[0]}" ${bad[1]}` : '';
};
const there = (x) => (x === undefined ? 'must be there' : '');
const v3 = list(num(-999, 999), 3);
const named = { id: text, label: text, order: maybe(num(0, 999)) }; // order: its place in a list, 500 without it

const SHAPES = {
  // One kind of fiber. keep: how much acid dye it holds (0: none). halo: loose hairs, length in cm; density: more than 1 makes a mist.
  fibers: { ...named, base: hex, frost: num(0, 0.6), keep: num(0, 1.5), uneven: num(0, 3), sheen: shape({ strength: num(0, 1), rough: num(0.05, 1), shift: num(0, 0.3) }), edge: num(0, 1), streak: num(0, 1.5), halo: shape({ density: num(0, 4), length: num(0, 3), curl: num(0, 2) }) },
  // One yarn. twist: turns for 1 cm. radius: in the fabric, cm. per100: meters in 100 g. held: so many strands go
  // together. open: how much wider its stitches are than usual, for a fluffy yarn on large needles. heather: wool of a second
  // color in each ply, with its share. flecks: knots of other fibers, one in each `every` cm of a ply, `long` cm; keep: the acid
  // dye that a knot holds. called: only a yarn of their shelf with this word in its name gets the look of this one.
  yarns: { ...named, weight: text, fibers: list(shape({ id: text, pct: num(1, 100) })), plies: num(1, 8), twist: num(0.2, 6), depth: num(0, 1), radius: num(0.02, 0.5), per100: num(20, 1600), held: maybe(num(1, 4)), open: maybe(num(1, 2.5)), heather: maybe(shape({ base: hex, share: num(0.02, 0.98) })), flecks: maybe(shape({ every: num(0.5, 60), long: num(0.1, 0.5), colors: list(shape({ hex, keep: num(0, 1.5) })) })), called: maybe(text) },
  // How dye gets on the skein. field(world) gives a function (place, out) that writes the dose of each color part.
  placements: { ...named, method: one('immersion', 'paint', 'sprinkle', 'sections', 'before-spinning'), field: fn, byPly: maybe(one(true, false)) },
  // One stitch. shape: a patch of cells (src/knit/data/shapes, or drawn() for a simple one). uses: the yarn of one stitch, in widths
  // of a knit stitch. pick(row, column, columns, rows) gives [row, column] in the patch when it is not a plain repeat.
  // deep: how much darker than flat fabric it looks (answer.js), for cut ends that take in light.
  stitches: { ...named, craft: one('knit', 'crochet', 'any'), shape: shape({ cols: num(1, 64), rows: num(1, 64), points: num(2, 200), w: num(0.5, 60), h: num(0.5, 60) }), uses: num(0.05, 60), shade: maybe(num(0.5, 2)), deep: maybe(num(0, 1)), pick: maybe(fn) },
  // One thing to make. pieces(shapes) lists its parts. stands: it stands on the paper and looks at them; it does not lie there. stuffed: it is full of soft filling, so a gap between two stitches is not a dark hole. closed: its fabric goes around, so the side away from a light makes no shadow of its own. A slot with `fixed` has its own color and takes no skein (gloss: like glass; size: the radius of a bead).
  // options: what the user can choose, by name: { label, unit, list (values for one tap), names (words for a value), start, from, to }. An item is plain data with `parts`
  // (src/knit/parts.js), or a function `pieces` for a form that parts cannot say.
  items: { ...named, craft: one('knit', 'crochet'), stands: maybe(one(true, false)), closed: maybe(one(true, false)), stuffed: maybe(one(true, false)), slots: list(shape({ id: text, label: text, fixed: maybe(hex), gloss: maybe(num(0, 1)), size: maybe(num(0.05, 5)) })), pieces: maybe(fn), parts: maybe(list(shape({ form: one('flat', 'round'), stitch: (x) => text(x?.is || x), slot: text }))), options: maybe(table(shape({ label: text, list: list(there), start: there }))), view: shape({ at: maybe(v3), dist: maybe(num(4, 400)), az: num(-7, 7), el: num(-1.6, 1.6), shape: maybe(num(0.4, 2)) }) },
};

export function problems(kind, m) {
  const rules = SHAPES[kind];
  if (!rules) return [`"${kind}" is not a kind of module`];
  return Object.entries(rules).map(([k, rule]) => rule(m?.[k]) && `${kind} "${m?.id}": "${k}" ${rule(m?.[k])}`).filter(Boolean);
}

// modules: { fibers: [...], ... } -> the same as Maps by id. A module with a problem stops it.
export function registry(modules) {
  const lib = {};
  for (const [kind, all] of Object.entries(modules)) {
    const bad = all.flatMap((m) => problems(kind, m));
    if (bad.length) throw new Error(bad.join('\n'));
    lib[kind] = new Map([...all].sort((a, b) => (a.order ?? 500) - (b.order ?? 500)).map((m) => [m.id, m]));
    if (lib[kind].size !== all.length) throw new Error(`two ${kind} have the same id`);
  }
  return lib;
}

// A skein is plain data: { yarn, style, seed, parts: [{ share, lines: [{ hex, dosPct }] }], touch }. A part can also have a `color`
// (a hex) in place of dyes: then the wool gets this color, as far as it can.
// own: a yarn of their shelf as a yarn module (src/knit/yarn-choice.js). It goes before the id in yarn.
// This makes the skein that the engine draws. An id that is gone falls back, so an old basket still opens.
export function skeinFrom(lib, r) {
  const yarn = r.own || lib.yarns.get(r.yarn) || lib.yarns.values().next().value;
  const plain = blendFiber(lib.fibers, yarn.fibers);
  const fiber = spun(plain, yarn); // the dye that gives the color on plain wool goes over a heather yarn, so it comes out deeper there
  return { yarn, fiber, placement: lib.placements.get(r.style) || lib.placements.get('solid'), seed: r.seed, touch: r.touch || {}, parts: r.parts.map((p) => (p.color ? { share: p.share, k: dyeFor(linearHex(p.color), plain) } : { share: p.share, k: absorbance(p.lines), lines: p.lines.map((l) => ({ hex: l.hex, amount: l.dosPct, k: absorbance([l]) })) })) };
}
