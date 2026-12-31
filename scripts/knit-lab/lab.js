// The lab of the previews: draws one item or stitch from a query, for pictures, colors and frame times.
// It is a tool for development. The app does not load it.
import { createContext } from '../../src/knit/engine/gl.js';
import { createStage } from '../../src/knit/engine/stage.js';
import { fiberMap } from '../../src/knit/engine/fiber-map.js';
import { fuzzMap } from '../../src/knit/engine/fuzz-map.js';
import { absorbance, fiberColor, linearHex } from '../../src/knit/dye.js';
import { blendFiber, spun } from '../../src/knit/look.js';
import { fitCamera } from '../../src/knit/engine/camera.js';
import { aim, lampOf } from '../../src/knit/light.js';
import { prepareItem, tableFor } from '../../src/knit/prepare.js';
import { placeOf, showItem } from '../../src/knit/show.js';
import { registry, skeinFrom } from '../../src/knit/schema.js';
import { deltaE2000, linearToLab } from '../../src/color.js';
import { REF_DOS } from '../../src/mix.js';
import { MODULES } from '../../src/knit/data/index.js';
import { LEVELS } from '../../src/knit/pace.js';
import { firstShot } from './first-shot.js';
import PAPER from '../../src/knit/data/paper.js';

const q = new URLSearchParams(location.search);
const get = (k, d) => q.get(k) ?? d;
const num = (k, d) => Number(get(k, d));
const lib = registry(MODULES);
const canvas = document.querySelector('canvas');
const dpr = num('dpr', 2);
canvas.width = Math.round(innerWidth * dpr);
canvas.height = Math.round(innerHeight * dpr);
const ctx = createContext(canvas, { preserveDrawingBuffer: true });
const { gl } = ctx;
const stats = {};
const px4 = new Uint8Array(4);
const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px4);
let t0 = performance.now();
const stage = createStage(ctx, { fiber: fiberMap(), fuzz: fuzzMap() });
stage.ready(true);
stats.stage = Math.round(performance.now() - t0);

// Dyes in percent of the wool: yellow, magenta, cyan, black.
const INK = ['#FFC20E', '#E5197E', '#00A3B4', '#2B2A33'];
const MIX = { coral: [0.55, 0.5, 0, 0], teal: [0.01, 0.02, 1.3, 0.12], plum: [0, 1.6, 0.5, 0.4], gold: [1.6, 0.1, 0, 0], navy: [0, 1.2, 3, 2], rose: [0.1, 0.55, 0, 0.02], sage: [0.7, 0.05, 0.5, 0.12], rust: [1.6, 1.1, 0, 0.35], sky: [0, 0.02, 0.28, 0], black: [0.5, 0.6, 0.9, 4], blush: [0.03, 0.09, 0, 0], cream: [0.05, 0, 0, 0], bare: [0.001, 0, 0, 0] };
const linesOf = (v) => v.map((x, i) => ({ hex: INK[i], dosPct: x })).filter((l) => l.dosPct);
// A name of MIX, or x and six digits: one dye that gives this color at the normal depth.
const partOf = (name) => { const lines = MIX[name] ? linesOf(MIX[name]) : [{ hex: `#${name.slice(1)}`, dosPct: REF_DOS }]; return { share: 1, k: absorbance(lines), lines: lines.map((l) => ({ hex: l.hex, amount: l.dosPct, k: absorbance([l]) })) }; };
// "kettle:teal" or "variegated:teal,gold,plum", with ~seed at the end
const skeinOf = (text, yarnId) => {
  const [a, seed = 3] = text.split('~');
  const [style, colors] = a.split(':');
  const yarn = lib.yarns.get(yarnId);
  return { yarn, fiber: spun(blendFiber(lib.fibers, yarn.fibers), yarn), parts: colors.split(',').map(partOf), touch: {}, placement: lib.placements.get(style), seed: Number(seed) };
};
const yarns = get('y', 'merino-worsted').split(',');
const skeins = get('s', 'solid:teal').split(';').map((s, i) => skeinOf(s, yarns[Math.min(i, yarns.length - 1)]));

// stitch=ID: a small flat piece. wide and high in cm.
const swatch = (stitch) => {
  const [wide, high] = [num('wide', 9), num('high', 8)];
  return { slots: skeins.map((_, i) => ({ id: `s${i}` })), view: { at: [0, high / 2, 0], dist: 24, az: 0, el: 0 }, pieces: ({ flat }) => [flat({ stitch, slot: 0, wide: () => wide, high, surface: (u, v) => [(u - 0.5) * wide, v * high, 0], back: !q.get('round') })] };
};
const scene = { ...placeOf(PAPER, lampOf(get('lamp', 'daylight'))), batches: [], ball: { c: [0, 8, 0], r: 16 } };
for (const k of ['key', 'sky', 'ground', 'dir']) if (q.get(`l${k}`)) scene.light = { ...scene.light, [k]: q.get(`l${k}`).split(',').map(Number) };
for (const k of ['exposure', 'size']) if (q.get(k)) scene.light = { ...scene.light, [k]: num(k, 1) };
t0 = performance.now();
const item = q.get('stitch') ? swatch(q.get('stitch')) : lib.items.get(get('item', 'beanie'));
// o=width:20,worked:round  the options of the item
const choice = Object.fromEntries(get('o', '').split(',').filter(Boolean).map((x) => x.split(':')).map(([k, v]) => [k, Number.isNaN(Number(v)) ? v : Number(v)]));
const tables = {};
const put = (it, wool, more) => {
  const made = prepareItem(it, lib.stitches, wool, more);
  for (const g of made.groups) tables[g.stitch] ||= tableFor(lib.stitches, g.stitch);
  return { ...showItem(ctx, made, tables), built: made };
};
// other=HEX: a second color for the first yarn, left of split=0.5
const other = q.get('other') && [skeinFrom(lib, { yarn: yarns[0], style: get('s', 'solid:').split(':')[0], seed: skeins[0].seed, parts: [{ share: 1, color: `#${q.get('other')}` }] }), ...skeins.slice(1)];
const shown = put(item, skeins, { choice, other });
if (other) scene.split = num('split', 0.5);
scene.batches = shown.batches;
scene.ball = shown.built.ball;
if (q.get('bg')) scene.background = linearHex(`#${q.get('bg')}`);
scene.ground = q.get('noground') || q.get('bg') ? null : { ...scene.ground, y: shown.built.lo[1] - 0.12 };
const cam = { fov: 0.42, ...(item.view.at ? item.view : fitCamera({ ...item.view, az: num('az', item.view.az), el: num('el', item.view.el) }, shown.built.groups.map((g) => g.packed.center), canvas.width / canvas.height)) };
// cm=W: so many cm are as wide as the picture
if (q.get('cm')) cam.dist = num('cm') / 2 / Math.tan(cam.fov / 2) / (canvas.width / canvas.height);
Object.assign(stats, { cells: shown.built.groups.map((g) => g.packed.n), runs: shown.built.runs.map(Math.round), coarse: shown.built.coarse, build: Math.round(performance.now() - t0) });
for (const [k, v] of [['dist', 'd'], ['az', 'az'], ['el', 'el'], ['fov', 'fov']]) if (q.get(v)) cam[k] = num(v);
if (q.get('look')) cam.at = q.get('look').split(',').map(Number);
if (!q.get('stitch') || q.get('turn')) scene.light = aim(scene.light, { turn: num('turn', -0.44), stands: item.stands, az: cam.az - (item.view.az || 0) });
const quality = { bias: num('bias', 0), hair: num('hair', 2), cast: num('cast', 1), few: !!num('few', 0) };
if (q.get('closed')) for (const b of scene.batches) b.closed = q.get('closed') === '1';

// calib=1: is the mean color of a flat piece the color of the prediction? For each dye, in the live picture and in the still.
if (q.get('calib')) {
  let [w, h] = [canvas.width, canvas.height];
  let px = new Uint8Array(w * h * 4);
  const mean = () => {
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const sum = [0, 0, 0];
    let k = 0;
    for (let y = Math.round(h * 0.36); y < h * 0.64; y++) for (let x = Math.round(w * 0.3); x < w * 0.7; x++, k++) for (let c = 0; c < 3; c++) {
      const v = px[(y * w + x) * 4 + c] / 255;
      sum[c] += v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; // the eye mixes light, not codes
    }
    return sum.map((v) => v / k);
  };
  const rows = [];
  // The picture with p pixels for 1 cm: about as many pixels as on a phone, and the shadow as fine as there.
  const sized = (p) => {
    const cm = Math.min(10, 1280 / p);
    canvas.width = canvas.height = Math.round(p * cm);
    cam.dist = canvas.height / p / 2 / Math.tan(cam.fov / 2);
    [w, h] = [canvas.width, canvas.height];
    px = new Uint8Array(w * h * 4);
    return Math.max(cm * 0.72, Math.min(15, 990 / p));
  };
  let r = 0; // of the ball that the shadow covers
  const measure = (one, behind) => {
    const s = put(swatch(get('stitch', 'stockinette')), [one]);
    if (one.plain) for (const b of s.batches) b.answer = { live: b.answer.live.map(() => one.plain), still: b.answer.still.map(() => one.plain), bare: b.answer.bare.map(() => one.plain) };
    // Behind the piece is its own color, so the gaps between the stitches do not count.
    const sc = { ...scene, ground: null, background: behind, split: -1, batches: s.batches, ball: { ...s.built.ball, r: r || s.built.ball.r } };
    // As it moves: the first level, and the last one, which has no hairs (src/knit/pace.js).
    const [live, bare] = [LEVELS[0], LEVELS.at(-1)].map((l) => (stage.live(sc, cam, { quality: l }), mean()));
    for (let i = 0; i < num('still', 48); i++) stage.stillFrame(sc, cam, i, { lens: 0 });
    stage.showStill(sc);
    const still = mean();
    s.free();
    return { live, still, bare };
  };
  // px=16,32: with so many pixels for 1 cm, one after the other. Without it: as the camera shows it.
  // yarn=4,10: the same, as pixels for the width of the yarn (SIZES of data/answers.js).
  const wide = 2 * shown.built.groups[0].dims.r;
  for (const p of q.get('yarn') ? q.get('yarn').split(',').map((x) => x / wide) : get('px', '0').split(',').map(Number)) {
    if (p) r = sized(p);
    // grays=1: what comes back from wool of a known gray. It gives the numbers of data/answers.js.
    if (q.get('grays')) for (const a of [0.01, 0.03, 0.08, 0.18, 0.35, 0.55, 0.75, 0.9, 1.05, 1.25]) {
      const base = Math.min(a, 0.9); // a texture has no more than 1, so the answer lifts it
      const one = skeinOf('solid:bare', yarns[0]);
      const { live, still, bare } = measure({ ...one, plain: a / base, fiber: { ...one.fiber, base: [base, base, base], frost: 0 }, parts: [{ share: 1, k: [0, 0, 0] }], placement: { id: 'plain', field: () => (_, out) => (out[0] = 1) } }, [base, base, base]);
      rows.push([a, +live[1].toFixed(4), +still[1].toFixed(4), +(p * wide).toFixed(2), +bare[1].toFixed(4)]);
    }
    else for (const name of q.get('only') ? q.get('only').split(',') : Object.keys(MIX)) {
      const one = skeinOf(`solid:${name}`, yarns[0]);
      const want = fiberColor(partOf(name).k, one.fiber);
      const { live, still, bare } = measure(one, want);
      const de = (c) => +deltaE2000(linearToLab(c), linearToLab(want)).toFixed(2);
      rows.push({ name, px: p, live: de(live), still: de(still), bare: de(bare), want: want.map((v) => +v.toFixed(3)).join(' '), gotLive: live.map((v) => +v.toFixed(3)).join(' '), gotStill: still.map((v) => +v.toFixed(3)).join(' ') });
    }
  }
  stats.calib = rows;
  window.done = stats;
} else if (q.get('first')) {
  // The first picture that the app shows (scripts/knit-lab/first.mjs). s=solid:x...: the gray of the wool.
  const { sheet, ...first } = firstShot({ ctx, stage, scene, cam, slots: item.slots, gray: fiberColor(skeins[0].parts[0].k, skeins[0].fiber)[1] });
  window.sheet = sheet;
  window.done = { ...stats, first };
} else if (q.get('cost')) {
  // What one frame costs at each level (src/knit/pace.js), in ms: [turn (the light moves over the item), zoom (it does not)].
  const from = scene.light;
  const SHARP = 3; // pixels of the canvas for one point, as in player.js
  Object.assign(canvas, { width: 353 * SHARP, height: 400 * SHARP });
  const cost = (quality, move) => {
    const all = [];
    for (let k = 0; k < 40; k++) {
      const a = performance.now();
      move(k);
      stage.live(scene, cam, { quality, part: quality.px / SHARP });
      wait();
      all.push(performance.now() - a);
    }
    const s = all.slice(8).sort((a, b) => a - b);
    return [s[s.length >> 1], s.at(-2)].map((x) => +x.toFixed(1));
  };
  stats.cost = LEVELS.map((l) => {
    const turn = cost(l, () => { cam.az += 0.02; scene.light = aim(from, { turn: -0.44, stands: item.stands, az: cam.az }); });
    return { turn, zoom: cost(l, (k) => (cam.dist *= k % 2 ? 1.01 : 1 / 1.01)), corners: scene.batches.map((b) => b.count()) };
  });
  window.done = stats;
} else if (q.get('perf')) {
  const times = [];
  let last = 0;
  let i = 0;
  const tick = (t) => {
    if (i > 5) times.push(t - last);
    last = t;
    cam.az += 0.02;
    stage.live(scene, cam, { quality });
    if (++i < 190) return void requestAnimationFrame(tick);
    times.sort((a, b) => a - b);
    stats.median = times[times.length >> 1];
    stats.p95 = times[Math.floor(times.length * 0.95)];
    let a = performance.now();
    for (let k = 0; k < 40; k++) { cam.az += 0.02; stage.live(scene, cam, { quality }); wait(); }
    stats.cost = (performance.now() - a) / 40; // a frame without the wait for the screen
    a = performance.now();
    for (let k = 0; k < 56; k++) { stage.stillFrame(scene, cam, k, {}); wait(); }
    stats.still = performance.now() - a;
    stats.corners = scene.batches.map((b) => b.count());
    window.done = stats;
  };
  requestAnimationFrame(tick);
} else if (num('still', 0)) {
  const n = num('still', 0);
  const step = (from) => {
    let i = from;
    for (let k = 0; k < 4 && i < n; k++, i++) stats.still = stage.stillFrame(scene, cam, i, { lens: num('ap', 0.1) });
    stage.showStill(scene);
    if (i < n) requestAnimationFrame(() => step(i));
    else stats.corners = scene.batches.map((b) => b.count());
    window.done = stats;
  };
  step(0);
} else {
  stage.live(scene, cam, { quality });
  stats.corners = scene.batches.map((b) => b.count());
  requestAnimationFrame(() => (window.done = stats));
}
