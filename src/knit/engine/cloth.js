// From an item to its stitches. A piece is a surface with rows; each row has a number of stitches.
// The builder walks the piece in the order of the work and gives each stitch its four corners and its place
// on the yarn (cm), for each color slot by itself. So pooling and stripes follow from the item and the skein.
import { noise3, wobble } from './noise.js';
import { net } from './surface.js';
import { add, clamp, cross, dot, len, lerp, mix3, mul, norm, sub } from './vec.js';

const TEXELS = 6; // RGBA texels for one cell in the cell texture
const PER_ROW = 160; // cells in one line of that texture
const CELL_TEX_W = TEXELS * PER_ROW;
const LARGE = 300; // cells: from here on, a net of the surface is less work than the surface

// The normal of a surface. At a pole the surface has no width, so take the normal a little way off it.
function surfaceNormal(surface, u, v) {
  const e = 1e-3;
  const at = (x, y) => cross(sub(surface(x + e, y), surface(x - e, y)), sub(surface(x, Math.min(1, y + e)), surface(x, Math.max(0, y - e))));
  const n = at(u, v);
  return norm(len(n) > 1e-7 ? n : at(u, v > 0.5 ? v - 0.02 : v + 0.02));
}

const GIVE = 0.3; // where two stitches become one, the ones next to them give some room
// The lattice of one row: for each stitch border its point at the bottom and at the top.
// wedges: shaping happens at the end of each wedge, as a knitter works a crown. ends: at both ends of a wedge, as in
// a sleeve or a toe, so the stitches in the middle run straight.
// shift: how far the row sits to the side, in cells. A crochet stitch stands between two of the row below.
function rowLattice(piece, r, shift, uneven, lean) {
  const { surface, rows, count, wedges = 1, ends = false, back = false } = piece;
  const n = count(r);
  const m = n / wedges;
  const next = r + 1 < rows ? count(r + 1) / wedges : m;
  const cut = ends ? (m - next) / 2 : 0;
  const line = [];
  for (let j = 0; j <= n; j++) {
    const side = (shift / n) * (back ? Math.min(1, j / 2, (n - j) / 2) : 1); // a flat piece has straight sides
    const g = Math.min(wedges - 1, Math.floor(j / m));
    const k = j - g * m;
    const top = lerp(k === m ? 1 : clamp(k - cut, 0, next) / next, k / m, GIVE);
    const [a, b] = [(g + k / m) / wedges + side, (g + top) / wedges + side];
    const [lo, hi] = [[a, lean(a, r)], [b, lean(b, r + 1)]];
    line.push({ lo: uneven(surface(...lo)), hi: uneven(surface(...hi)), nlo: surfaceNormal(surface, ...lo), nhi: surfaceNormal(surface, ...hi) });
  }
  return line;
}

// Where the fabric turns hard, as at the edge of an ear or in the middle of a round, the stitches lie flat: the thread pulls them down.
// It gives 1 on flat fabric, and less there. n: the four normals of a cell.
const flatness = ([a, b, c, d]) => 1 / (1 + 2.6 * Math.max(0, 1 - Math.min(dot(a, b), dot(c, d), dot(a, c), dot(b, d))));
// Two stitches that are worked together share one place, so there is little room for the loop. p: the four corners of a cell.
const room = ([a, b, c, d]) => {
  const [low, high] = [len(sub(b, a)), len(sub(d, c))];
  return Math.min(1, 0.25 + 1.5 * (Math.min(low, high) / (Math.max(low, high) || 1)));
};
const LEVELS = 31; // of flatness, in front of the seed in one number

// piece: { surface(u, v) -> point, rows, count(row) -> stitches, wedges, slot(row, col, n, rows, u), back, strands }
//   back: worked flat, back and forth. from: the first row of a part of a bigger piece.
//   strands: yarns that float behind the row in stranded work.
// shape: { cols, rows, shift } of the stitch. pick(row, col, n, rows) -> [row, col] in it, if the pattern is not a simple repeat.
// long: yarn in one stitch (cm). runs: yarn used so far for each slot, changed here. dims: { w, h, r } of a cell (cm).
// coarse: one cell stands for coarse x coarse real stitches and shows the first real row of them.
export function buildPiece(piece, { shape, pick = null, long, dims }, runs, out, { seed = 1, coarse = 1 } = {}) {
  const { rows, count, slot = () => 0, back = false, from = 0, strands = 0, hand = 1 } = piece;
  const most = Math.max(...Array.from({ length: rows }, (_, k) => count(k)));
  const soft = most * rows > LARGE ? { ...piece, surface: net(piece.surface, most * 2, rows, !back) } : piece;
  // Hands are not machines: the stitches lean and swell a little, together with the ones next to them. hand: how much.
  const much = hand * dims.w;
  const uneven = (p) => add(add(p, wobble(p, dims.w * 2.8, seed, much * 0.15)), wobble(p, dims.w * 0.9, seed + 9, much * 0.08));
  // One row is looser than the next one, and no row is straight. The first and the last one stay in place.
  const lean = (u, r) => {
    if (r <= 0 || r >= rows) return r / rows;
    const a = u * Math.PI * 2;
    return (r + (noise3(seed + 40, r * 7.7, Math.cos(a) * 1.6, Math.sin(a) * 1.6) - 0.5) * 0.42 * hand) / rows;
  };
  for (let r = 0; r < rows; r++) {
    const n = count(r);
    const pr = (r + from) % shape.rows;
    const line = rowLattice(soft, r, shape.shift[pr], uneven, lean);
    const flip = !back || (r + from) % 2 === 0; // the work goes from right to left, and after a turn it comes back
    const before = runs.slice();
    for (let q = 0; q < n; q++) {
      const c = flip ? n - 1 - q : q;
      const [a, b] = [line[c], line[c + 1]];
      const [i, j] = pick ? pick(r + from, c, n, rows) : [pr, c % shape.cols];
      const k = slot(r, c, n, rows, (((c + 0.5 + shape.shift[pr]) / n) % 1 + 1) % 1);
      out.push({ p: [a.lo, b.lo, a.hi, b.hi], n: [a.nlo, b.nlo, a.nhi, b.nhi], s: runs[k] || 0, len: long, slot: k, shape: i * shape.cols + j, flip, seed: ((r * 7349 + c * 9151 + seed * 101) % 997) / 997 });
      runs[k] = (runs[k] || 0) + long;
      for (let o = 0; o < strands; o++) if (o !== k) runs[o] = (runs[o] || 0) + dims.w * 1.08;
    }
    if (coarse > 1) runs.forEach((s, k) => (runs[k] = s + (s - (before[k] || 0)) * (coarse - 1)));
  }
  return out;
}

function oct(n) {
  const k = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) || 1;
  const x = n[0] / k;
  const y = n[1] / k;
  return n[2] >= 0 ? [x, y] : [(1 - Math.abs(y)) * (x >= 0 ? 1 : -1), (1 - Math.abs(x)) * (y >= 0 ? 1 : -1)];
}

// The cells as floats for the cell texture, and the arrays that the culling uses.
export function packCells(cells) {
  const h = Math.max(1, Math.ceil(cells.length / PER_ROW));
  const data = new Float32Array(CELL_TEX_W * h * 4);
  const center = new Float32Array(cells.length * 3);
  const normal = new Float32Array(cells.length * 3);
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  cells.forEach((c, i) => {
    const [a, b, d, e] = c.p;
    data.set([...a, c.s, ...b, c.len, ...d, c.slot + (c.flip ? 8 : 0) + c.shape * 16, ...e, Math.round(flatness(c.n) * room(c.p) * LEVELS) + c.seed, ...c.n.flatMap(oct)], i * TEXELS * 4);
    const m = mul(add(add(a, b), add(d, e)), 0.25);
    const n = norm(add(add(c.n[0], c.n[1]), add(c.n[2], c.n[3])));
    for (let k = 0; k < 3; k++) {
      center[i * 3 + k] = m[k];
      normal[i * 3 + k] = n[k];
      lo[k] = Math.min(lo[k], m[k]);
      hi[k] = Math.max(hi[k], m[k]);
    }
  });
  return { data, w: CELL_TEX_W, h, n: cells.length, center, normal, lo, hi };
}

/* ---------- surfaces ---------- */
// A smooth line through points, read at equal steps of its length (0 to 1).
export function evenly(pts, steps = 200) {
  const ghost = (k) => (k < 0 ? sub(mul(pts[0], 2), pts[1]) : k >= pts.length ? sub(mul(pts[pts.length - 1], 2), pts[pts.length - 2]) : pts[k]);
  const spline = (t) => {
    const x = t * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(x));
    const f = x - i;
    const [a, b, c, d] = [ghost(i - 1), ghost(i), ghost(i + 1), ghost(i + 2)];
    return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f));
  };
  const dense = Array.from({ length: steps + 1 }, (_, i) => spline(i / steps));
  const sum = [0];
  for (let i = 1; i <= steps; i++) sum.push(sum[i - 1] + len(sub(dense[i], dense[i - 1])));
  const length = sum[steps];
  const at = (v) => {
    const s = Math.min(Math.max(v, 0), 1) * length;
    let lo = 0;
    let hi = steps;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (sum[m] <= s) lo = m;
      else hi = m;
    }
    return mix3(dense[lo], dense[hi], (s - sum[lo]) / (sum[hi] - sum[lo] || 1));
  };
  return { length, at };
}

// A round piece from a profile: points [radius, height] from the first row to the last. squash: depth against width.
export function revolve(profile, squash = 1) {
  const P = evenly(profile.map(([r, y]) => [r, y, 0]));
  return {
    length: P.length,
    radius: (v) => P.at(v)[0],
    surface: (u, v) => {
      const [r, y] = P.at(v);
      const a = (u + 0.5) * Math.PI * 2; // the round starts at the back
      return [r * Math.sin(a), y, r * Math.cos(a) * squash];
    },
  };
}
