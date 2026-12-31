// Dye math of the preview. It uses the K/S model of src/mix.js, so a solid skein on white wool has the color
// that the app predicts. Dyes add in K/S: yellow and blue in one pot make green.
import { linearToSrgb, parseHex, srgbToLinear } from '../color.js';
import { REF_DOS, unitKs } from '../mix.js';
import { hashSeed } from '../sketch.js';
import { noise3 } from './engine/noise.js';
import { rawAt } from './raw.js';

const ks = (r) => ((1 - r) * (1 - r)) / (2 * r);
const fromKs = (k) => 1 + k - Math.sqrt(k * k + 2 * k);
const WHITE_WOOL = { base: [0.9, 0.9, 0.9], frost: 0, keep: 1 };

// What the dyes of one part do to light: K/S for red, green and blue. lines: [{ hex, dosPct }] (percent of the yarn weight).
export function absorbance(lines) {
  const k = [0, 0, 0];
  for (const l of lines) unitKs(l.hex).forEach((u, i) => (k[i] += (u * l.dosPct) / REF_DOS));
  return k;
}

// The color of dyed fiber in linear light. fiber: base (undyed, linear), frost (white light from the surface, which
// makes matte wool softer), keep (share of the dye that ends on the fiber).
export function fiberColor(k, fiber = WHITE_WOOL, dose = 1) {
  return k.map((x, i) => {
    const r = fromKs(ks(fiber.base[i]) + x * dose * fiber.keep);
    return r + (fiber.base[i] - r) * fiber.frost;
  });
}

// The way back: what dye must do so that this fiber gets the linear color c. A color that is lighter than the bare fiber stays bare.
export function dyeFor(c, fiber = WHITE_WOOL) {
  return c.map((x, i) => {
    const base = fiber.base[i];
    const r = Math.min(base, Math.max(0.002, (x - base * fiber.frost) / (1 - fiber.frost)));
    return fiber.keep ? (ks(r) - ks(base)) / fiber.keep : 0;
  });
}

/* ---------- the skein ---------- */
// Where wrap w (a number with its loop part) sits in the round bundle, -1 to 1 in both directions. A wrap ends
// where the next one starts, so the yarn has no seam.
const BUNDLE = 2.2; // cm, half of its width
const GOLDEN = 2.399963;
const TAU = Math.PI * 2;
const CREEP = 3.4; // cm
const BINS = 64;
export function inBundle(w, wraps) {
  const at = ((w % wraps) + wraps) % wraps;
  const back = Math.max(0, at - (wraps - 1)); // the last wrap goes home to the first seat
  const r = Math.sqrt((at + 0.5) / wraps) * (1 - back) + Math.sqrt(0.5 / wraps) * back;
  const a = at * GOLDEN + back * (Math.ceil((wraps * GOLDEN) / TAU) * TAU - wraps * GOLDEN);
  return [r * Math.cos(a), r * Math.sin(a)]; // a spiral: a straight path would pull the bundle thin between two seats
}

// The place on a hank for the loop part u (0 to 1) of wrap w: used by the placements for noise and spots.
function hankPoint(u, w, loop, wraps) {
  const a = u * Math.PI * 2;
  const [x, y] = inBundle(w + u, wraps);
  const r = loop / (Math.PI * 2) + x * BUNDLE;
  return [Math.cos(a) * r, Math.sin(a) * r, y * BUNDLE];
}

// Linear light to a byte, from a table: a skein has 370000 of them.
const BYTES = Uint8Array.from({ length: 4097 }, (_, i) => Math.round(linearToSrgb((i / 4096) ** 2) * 255));
const toByte = (r) => BYTES[Math.round(Math.sqrt(Math.min(1, Math.max(0, r))) * 4096)];

// The skein as a picture: x is the place in the loop, y the wrap, one layer for each ply that differs.
// parts: [{ k (absorbance), share }]. placement: a data module. touch: { level 0..1, pours: [angle 0..1] }.
export function bakeSkein({ parts, placement, fiber = WHITE_WOOL, seed = 1, loop = 160, wraps = 120, width = 1024, plies = 1, touch = {} }) {
  const layers = placement.byPly || fiber.raw ? plies : 1;
  const sum = parts.reduce((a, p) => a + p.share, 0) || 1;
  let acc = 0;
  const cum = parts.map((p) => (acc += p.share / sum));
  const sd = hashSeed(`${seed}|${placement.id}`);
  const ctx = { n: parts.length, cum, seed: sd, loop, wraps, plies, level: touch.level ?? 0, pours: touch.pours || [], uneven: fiber.uneven ?? 1, noise: (f, q, salt = 0) => noise3(sd + salt, q[0] * f, q[1] * f, q[2] * f) };
  const dose = placement.field(ctx);
  const bare = fiber.raw && rawAt(fiber, sd);
  const data = new Uint8Array(width * wraps * layers * 4);
  const where = parts.map(() => new Float32Array(BINS)); // how much of each part is at each place around the loop
  const out = new Float32Array(parts.length);
  const k = [0, 0, 0];
  let o = 0;
  for (let ply = 0; ply < layers; ply++)
    for (let w = 0; w < wraps; w++) {
      for (let x = 0; x < width; x++) {
        const u = (x + 0.5) / width;
        // Dye creeps along each strand by itself, so a border of two colors is a row of soft brush ends.
        const creep = (noise3(sd + 77, w * 3.1, u * loop * 0.16, 0) - 0.5) * CREEP;
        const q = hankPoint(u + creep / loop, w, loop, wraps);
        out.fill(0);
        dose({ u: (u + creep / loop + 1) % 1, w, s: (w + u) * loop, along: (w + u) / wraps, q, ply }, out);
        k[0] = k[1] = k[2] = 0;
        for (let p = 0; p < parts.length; p++) {
          for (let c = 0; c < 3; c++) k[c] += parts[p].k[c] * out[p];
          where[p][Math.floor(u * BINS)] += out[p] / (width / BINS) / wraps / layers;
        }
        const rgb = fiberColor(k, bare ? bare((w + u) * loop, ply) : fiber);
        data[o++] = toByte(rgb[0]);
        data[o++] = toByte(rgb[1]);
        data[o++] = toByte(rgb[2]);
        data[o++] = 255;
      }
    }
  return { data, w: width, h: wraps, layers, loop, where };
}

// The base color of a fiber from a hex, as linear light.
export const linearHex = (hex) => parseHex(hex).map(srgbToLinear);
