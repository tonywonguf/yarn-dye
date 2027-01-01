// Colorways: a journal color with a dye style and 1 to MAX_PARTS color parts.
// Each part is a full dye recipe of its own: a target color (hex), a depth of shade (dos, %)
// and a share (% of the skein that takes this part). All functions are pure.
//
// Data on a journal entry: colorway = { style, parts: [{ id, hex, dos, share }] }.
// Old entries have no colorway. They read as style "solid" with one part made from the
// entry itself (migrateEntry), and every other field of the entry stays as it was.
import { parseHex, toHex, rgbToLab, labToRgb } from './color.js';
import { prng, hashSeed } from './sketch.js';

export const MAX_PARTS = 8;
export const STYLES = [
  { id: 'solid', name: 'solid', hint: 'One even color all over.', min: 1, max: 1 },
  { id: 'tonal', name: 'semi-solid', hint: 'Tonal: one color in lighter and deeper tones of itself.', min: 1, max: MAX_PARTS },
  { id: 'kettle', name: 'kettle', hint: 'One pot, with soft patches where the dye took more.', min: 1, max: MAX_PARTS },
  { id: 'gradient', name: 'gradient', hint: 'Colors that flow into each other along the yarn.', min: 2, max: MAX_PARTS },
  { id: 'variegated', name: 'variegated', hint: 'Short repeats with sharp color changes.', min: 2, max: MAX_PARTS },
  { id: 'space', name: 'space-dyed', hint: 'Colors in sections around the skein, with soft edges.', min: 2, max: MAX_PARTS },
  { id: 'speckled', name: 'speckled', hint: 'Small dots of color on a base. The first color is the base.', min: 2, max: MAX_PARTS },
  { id: 'striping', name: 'self-striping', hint: 'Long repeats that knit up as stripes.', min: 2, max: MAX_PARTS },
  { id: 'heather', name: 'heather', hint: 'Heather or marled: strands of different colors twisted together.', min: 2, max: MAX_PARTS },
];
const STYLE_BY_ID = new Map(STYLES.map((s) => [s.id, s]));
export const styleOf = (id) => STYLE_BY_ID.get(id) || STYLES[0];

const posNum = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
export const MAX_DOS = 20; // % depth of shade: more than this is not a real dye bath
const entryDos = (entry) => (entry && entry.settings && posNum(entry.settings.dosPct) ? entry.settings.dosPct : 1);

// Whole percents that add up to exactly total (largest remainder). Bad values count as 0; all 0 gives equal shares.
export function normShares(shares, total = 100) {
  const v = shares.map((x) => (posNum(x) ? x : 0));
  const n = v.length;
  if (!n) return [];
  const sum = v.reduce((a, b) => a + b, 0);
  const raw = sum > 0 ? v.map((x) => (x * total) / sum) : v.map(() => total / n);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % n, left--) out[order[k][1]] += 1;
  return out;
}

const cleanId = (id, i) => (typeof id === 'string' && id.length > 0 && id.length <= 24 ? id : `p${i + 1}`);
export function cleanPart(p, i, dosFallback = 1) {
  if (!p || typeof p !== 'object') return null;
  const rgb = parseHex(p.hex);
  if (!rgb) return null;
  return { id: cleanId(p.id, i), hex: toHex(rgb), dos: posNum(p.dos) ? Math.min(MAX_DOS, p.dos) : dosFallback, share: posNum(p.share) ? p.share : 0 };
}

// The solid colorway of an entry that has none: its own color, its own depth, the whole skein.
export function solidOf(entry) {
  const rgb = entry && parseHex(entry.hex);
  return { style: 'solid', parts: [{ id: 'p1', hex: rgb ? toHex(rgb) : '#000000', dos: entryDos(entry), share: 100 }] };
}

// The colorway of a journal entry, cleaned. Never throws, never drops a good part.
export function colorwayOf(entry) {
  const cw = entry && entry.colorway;
  if (!cw || typeof cw !== 'object' || !Array.isArray(cw.parts)) return solidOf(entry);
  const dos = entryDos(entry);
  const seen = new Set();
  const parts = [];
  for (const p of cw.parts) {
    const c = cleanPart(p, parts.length, dos);
    if (!c) continue;
    if (seen.has(c.id)) c.id = `p${parts.length + 1}x${seen.size}`;
    seen.add(c.id);
    parts.push(c);
    if (parts.length === MAX_PARTS) break;
  }
  if (!parts.length) return solidOf(entry);
  const shares = normShares(parts.map((p) => p.share));
  return { style: STYLE_BY_ID.has(cw.style) ? cw.style : 'solid', parts: parts.map((p, i) => ({ ...p, share: shares[i] })) };
}

// A journal entry that the screens can show.
export const isEntry = (e) => !!e && typeof e.id === 'string' && typeof e.hex === 'string' && !!parseHex(e.hex);

// Old entry to new: adds colorway and keeps every other field as it is. Safe to run twice.
export function migrateEntry(e) {
  if (!e || typeof e !== 'object') return e;
  return { ...e, colorway: colorwayOf(e) };
}
export const migrateJournal = (list) => (Array.isArray(list) ? list.map(migrateEntry) : list);

export const isSolid = (cw) => !cw || cw.style === 'solid';

/* ---------- color helpers ---------- */
const labOf = (hex) => rgbToLab(parseHex(hex));
const hexOfLab = (lab) => toHex(labToRgb(lab));
export function mixLab(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
// Lighter (dL > 0) or deeper tone of a color, with the same hue.
export function tone(hex, dL) {
  const [L, A, B] = labOf(hex);
  const nl = Math.max(4, Math.min(97, L + dL));
  // Lighter tones fade a little, like less dye on wool. Deeper ones keep their color.
  const k = dL > 0 ? Math.max(0.55, 1 - dL / 60) : 1;
  return hexOfLab([nl, A * k, B * k]);
}
/* ---------- reorder by drag ---------- */
// Where a row lands when it was dragged dy px from index from. It passes a neighbor once
// it covers half of that neighbor's height. heights: the row heights with their gap.
export function reorderTarget(from, dy, heights) {
  const n = heights.length;
  let to = from;
  let rest = dy;
  if (rest > 0) {
    while (to < n - 1 && rest > heights[to + 1] / 2) {
      rest -= heights[to + 1];
      to++;
    }
  } else {
    while (to > 0 && -rest > heights[to - 1] / 2) {
      rest += heights[to - 1];
      to--;
    }
  }
  return to;
}
// How far row i moves aside while row from is held over slot to (h: the height of row from).
export function shiftFor(i, from, to, h) {
  if (from < to && i > from && i <= to) return -h;
  if (to < from && i >= to && i < from) return h;
  return 0;
}

/* ---------- the swatch: colors along the yarn ---------- */
// Hash of two lattice ints and a seed, in 0..1.
function hash2(seed, i, j) {
  let h = Math.imul(seed ^ Math.imul(i, 374761393) ^ Math.imul(j, 668265263), 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Smooth value noise in 0..1 (seeded lattice, smoothstep between the points).
export function noise2(seed, x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash2(seed, i, j);
  const b = hash2(seed, i + 1, j);
  const c = hash2(seed, i, j + 1);
  const d = hash2(seed, i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

// Tones for tonal and kettle: their parts from light to deep, or light, base and deep tones of one color.
// up and down: how far the light and deep tones of one color go (CIELAB L).
export function toneLabs(parts, up, down) {
  if (parts.length > 1) return parts.map((p) => labOf(p.hex)).sort((a, b) => b[0] - a[0]);
  const h = parts[0].hex;
  return [labOf(tone(h, up)), labOf(h), labOf(tone(h, -down))];
}
// A color between the tones at v in 0..1.
function alongTones(labs, v) {
  const x = Math.max(0, Math.min(1, v)) * (labs.length - 1);
  const i = Math.min(labs.length - 2, Math.floor(x));
  return mixLab(labs[i], labs[i + 1], x - i);
}
// Section of a repeat at u in 0..1 (shares are the widths): its index and the place inside it.
export function sectionAt(cum, u) {
  let i = 0;
  while (i < cum.length - 1 && u >= cum[i]) i++;
  const start = i ? cum[i - 1] : 0;
  return { i, f: (u - start) / (cum[i] - start) };
}
const cumOf = (shares) => {
  const cum = [];
  shares.reduce((a, s) => (cum.push((a + s) / 100), a + s), 0);
  return cum;
};

// Colors along a yarn for a style: a function of t (place on the yarn) and y (strand or row,
// for the looks that change across the yarn too). Returns a CIELAB triple.
function colorField(style, parts, seed = 1) {
  const labs = parts.map((p) => labOf(p.hex));
  const n = labs.length;
  const cum = cumOf(normShares(parts.map((p) => p.share)));
  const pick = (u) => sectionAt(cum, ((u % 1) + 1) % 1);
  if (style === 'tonal') {
    const tl = toneLabs(parts, 13, 11);
    return (t, y) => alongTones(tl, 0.5 + (noise2(seed, t * 0.55, y * 0.9) - 0.5) * 1.6);
  }
  if (style === 'kettle') {
    const tl = toneLabs(parts, 18, 16);
    // Larger patches with a sharper edge than tonal.
    return (t, y) => {
      const v = noise2(seed, t * 0.24, y * 0.4) * 0.85 + noise2(seed + 7, t * 1.1, y * 1.3) * 0.15;
      return alongTones(tl, 1 / (1 + Math.exp(-(v - 0.5) * 9)));
    };
  }
  if (n === 1 || style === 'solid' || style === 'speckled') return () => labs[0];
  if (style === 'gradient') {
    // One long ramp from 0 to 1: each part sits at the middle of its share, colors blend between.
    const mids = cum.map((c, i) => (c + (i ? cum[i - 1] : 0)) / 2);
    return (t) => {
      if (t <= mids[0]) return labs[0];
      for (let i = 1; i < n; i++) if (t <= mids[i]) return mixLab(labs[i - 1], labs[i], (t - mids[i - 1]) / (mids[i] - mids[i - 1]));
      return labs[n - 1];
    };
  }
  if (style === 'space') {
    // Sections with soft edges: the outer 30% of each section blends half way into its neighbor.
    return (t) => {
      const { i, f } = pick(t);
      if (f > 0.7) return mixLab(labs[i], labs[(i + 1) % n], ((f - 0.7) / 0.3) * 0.5);
      if (f < 0.3) return mixLab(labs[i], labs[(i - 1 + n) % n], ((0.3 - f) / 0.3) * 0.5);
      return labs[i];
    };
  }
  if (style === 'heather') return (t, y) => labs[pick(hash2(seed, Math.floor(t * 3), Math.floor(y * 10))).i];
  // variegated and striping: hard edges, the length of the repeat makes the difference.
  return (t) => labs[pick(t).i];
}

// Dots for speckled: places in a w x h box, colors from the parts after the base.
export function speckles(parts, w, h, seed, density = 1) {
  if (parts.length < 2) return [];
  const r = prng(seed);
  const spk = parts.slice(1);
  const cum = cumOf(normShares(spk.map((p) => p.share)));
  const speckShare = Math.min(60, spk.reduce((a, p) => a + p.share, 0));
  const count = Math.round(((w * h) / 140) * (0.4 + speckShare / 25) * density);
  const out = [];
  for (let k = 0; k < count; k++) {
    const x = r() * w;
    const y = r() * h;
    out.push({ x, y, r: 0.7 + r() * r() * 2.1, c: spk[sectionAt(cum, r()).i].hex });
  }
  return out;
}

const CACHE = new Map();
function cached(key, make) {
  if (CACHE.has(key)) return CACHE.get(key);
  const v = make();
  if (CACHE.size > 200) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, v);
  return v;
}
const keyOf = (kind, style, parts, extra) => `${kind}|${style}|${extra}|${parts.map((p) => p.hex + ':' + p.share).join(',')}`;
const seedOf = (parts, salt) => hashSeed(parts.map((p) => p.hex).join('') + salt);

// Repeat length: in hank widths for the hank, in stitches for the knitted swatch.
const HANK_REPEAT = { variegated: 0.34, space: 0.9, striping: 1 };
const KNIT_REPEAT = { variegated: 7.5, space: 16 };

// The hank doodle (viewBox 150 x 86, the frame of the Skein doodle): strands across the
// skein in short bits, each bit one color. Dyed in the hank, so a color sits at the same place
// on every strand (bands). A gradient is dyed along the length, so it changes strand by strand.
// Short slanted ticks on each strand draw the twist of the plies; for heather they are the
// second ply in another color (a barber-pole twist), for the others a faint ink line.
export function hankShapes(style, parts, detail = 1) {
  return cached(keyOf('hank', style, parts, detail), () => {
    const sd = seedOf(parts, 'h');
    const field = colorField(style, parts, sd);
    const K = detail >= 1 ? 11 : 8;
    const M = detail >= 1 ? 40 : 18;
    const rep = HANK_REPEAT[style];
    const w = (54 / (K - 1)) * 1.35;
    const labs = parts.map((p) => labOf(p.hex));
    const cum = cumOf(normShares(parts.map((p) => p.share)));
    const segs = [];
    const ticks = [];
    for (let k = 0; k < K; k++) {
      const y = 16 + (k * 54) / (K - 1);
      // Strands bow like the lines of the Skein doodle.
      const bow = ((k - (K - 1) / 2) / ((K - 1) / 2)) * 3 - 3;
      const yAt = (x) => y + bow * (1 - ((x - 75) / 63) ** 2);
      // Hand-dyed sections do not line up perfectly from strand to strand.
      const drift = (noise2(sd, k * 0.9, 3.3) - 0.5) * 0.06;
      // Heather: each strand has one ply color and a second ply that twists over it.
      const plyA = style === 'heather' ? sectionAt(cum, hash2(sd, k, 1)).i : 0;
      const plyB = style === 'heather' ? (plyA + 1 + Math.floor(hash2(sd, k, 2) * (labs.length - 1))) % labs.length : 0;
      for (let m = 0; m < M; m++) {
        const xa = 12 + (126 * m) / M;
        const xb = 12 + (126 * (m + 1)) / M + 0.5;
        const u = (m + 0.5) / M;
        let lab;
        if (style === 'gradient') lab = field(k / (K - 1));
        else if (style === 'heather') lab = labs[plyA];
        else if (rep) lab = field(u / rep + drift);
        else lab = field(u * 6, k);
        segs.push({ d: `M${xa.toFixed(1)} ${yAt(xa).toFixed(1)}L${xb.toFixed(1)} ${yAt(xb).toFixed(1)}`, c: hexOfLab(lab) });
      }
      const step = detail >= 1 ? 4.2 : 6;
      for (let x = 14 + (k % 2) * 1.6; x < 136; x += step) {
        const y0 = yAt(x);
        ticks.push({ d: `M${(x - 1.3).toFixed(1)} ${(y0 + w / 2).toFixed(1)}L${(x + 1.3).toFixed(1)} ${(y0 - w / 2).toFixed(1)}`, c: style === 'heather' ? hexOfLab(labs[plyB]) : null });
      }
    }
    const dots = style === 'speckled' ? speckles(parts, 126, 58, sd, detail >= 1 ? 1 : 0.6).map((d) => ({ ...d, x: d.x + 12, y: d.y + 14 })) : [];
    return { segs, ticks, dots, strandW: w.toFixed(2) };
  });
}

// A small knitted swatch (stockinette, worked flat): rows of V stitches. The yarn runs
// stitch by stitch, back and forth, so a repeat length becomes pools, flashes or stripes.
export function knitShapes(style, parts, rows = 9, cols = 11) {
  return cached(keyOf('knit', style, parts, rows * 100 + cols), () => {
    const field = colorField(style, parts, seedOf(parts, 'k'));
    const total = rows * cols;
    // Self-striping: each part is about two rows long, more or less by its share.
    const stripeLen = cols * 2 * parts.length;
    const legs = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Bottom row first, back and forth.
        const along = r * cols + (r % 2 ? cols - 1 - c : c);
        let lab;
        if (style === 'gradient') lab = field(along / (total - 1));
        else if (style === 'striping') lab = field(along / stripeLen);
        else if (KNIT_REPEAT[style]) lab = field(along / KNIT_REPEAT[style]);
        else lab = field(c * 0.9, r * 0.8 + (style === 'heather' ? c * 0.31 : 0));
        const a = hexOfLab(lab);
        // Heather and marled: the two legs of one stitch can be different plies.
        const b = style === 'heather' ? hexOfLab(field(c * 0.9 + 0.45, r * 0.8 + 0.4 + c * 0.17)) : a;
        legs.push({ r, c, a, b });
      }
    }
    const dots = style === 'speckled' ? speckles(parts, cols * 8, rows * 8, seedOf(parts, 'd'), 0.9) : [];
    return { legs, dots, rows, cols };
  });
}

// Short words for a card: "3 colors · variegated".
export function colorwayLine(cw) {
  const n = cw.parts.length;
  return `${n} ${n === 1 ? 'color' : 'colors'} · ${styleOf(cw.style).name}`;
}
