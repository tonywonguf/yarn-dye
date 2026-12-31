// The shapes of stitches as a table for the vertex shader. A shape is a patch of cells that repeats: each cell is one stitch,
// and no two of them are the same. The points are at equal steps along the yarn.
import { cross, dot, len, mul, norm, sub, turn } from './vec.js';

const PER_POINT = 3; // texels: [x, y (cells), z (radii), thickness], [frame, 0], [neighbors, how many]
const EDGE = 1; // points before the first and after the last one, so the curve goes on into the next stitch

const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

// A stored shape (src/knit/data/shapes) as points in yarn radii from the corner of each cell.
export function unpack(shape) {
  const raw = new Int16Array(bytes(shape.data).buffer);
  const cells = [];
  let o = 0;
  for (let k = 0; k < shape.cols * shape.rows; k++) {
    const at = [0, 0, 0];
    cells.push(Array.from({ length: shape.points + 1 }, () => {
      for (let e = 0; e < 3; e++) at[e] += raw[o++];
      return at.map((x) => x / shape.step);
    }));
  }
  return { ...shape, cells };
}

// A shape from drawn curves. at(row, col) -> { at(t) -> [x, y (cells), z (radii)], thick(t) }.
// free: cut ends. bare: no other yarn covers it. round: it is not wool, so nothing presses it flat and it has no hairs.
export function drawn({ cols, rows, points, w, h, free = false, bare = false, round = false, at }) {
  const cells = [];
  const thick = [];
  for (let k = 0; k < cols * rows; k++) {
    const c = at(Math.floor(k / cols), k % cols);
    cells.push(Array.from({ length: points + 1 }, (_, i) => { const [x, y, z] = c.at(i / points); return [x * w, y * h, z]; }));
    thick.push(Array.from({ length: points + 1 }, (_, i) => (c.thick ? c.thick(i / points) : 1)));
  }
  return { cols, rows, points, w, h, shift: Array(rows).fill(0), free, bare, round, cells, thick };
}

const flat = (t) => {
  const r = sub([0, 0, 1], mul(t, t[2]));
  return len(r) > 0.05 ? norm(r) : norm(cross(t, [1, 0, 0]));
};

// The frame of a row of cells: it turns as little as possible along the yarn, and its end fits its start.
function frames(row, wide) {
  const pts = row.flatMap((c, k) => c.slice(0, -1).map((p) => [p[0] + k * wide, p[1], p[2]]));
  const n = pts.length;
  const at = (i) => { const j = ((i % n) + n) % n; return [pts[j][0] + Math.floor(i / n) * wide * row.length, pts[j][1], pts[j][2]]; };
  const T = pts.map((_, i) => norm(sub(at(i + 1), at(i - 1))));
  const R = [flat(T[0])];
  for (let i = 1; i <= n; i++) {
    const [a, b] = [T[i - 1], T[i % n]];
    const axis = cross(a, b);
    const l = len(axis);
    const r = l < 1e-6 ? R[i - 1] : turn(R[i - 1], mul(axis, 1 / l), Math.atan2(l, dot(a, b)));
    R.push(norm(sub(r, mul(b, dot(r, b)))));
  }
  const off = Math.atan2(dot(cross(R[n], R[0]), T[0]), dot(R[n], R[0]));
  return R.slice(0, n).map((r, i) => turn(r, T[i], (off * i) / n));
}

// Which side of the yarn is covered: the sum of the ways to its neighbors, each one with the size that it has from here.
const REACH = 5;
function covered(cells, { cols, rows, w, h, shift }) {
  const [W, H] = [cols * w, rows * h];
  const into = (x, all) => ((x % all) + all) % all; // the patch repeats
  const n = cells[0].length - 1;
  const balls = cells.flatMap((c, k) => c.slice(0, -1).map((p) => [into(p[0] + ((k % cols) + shift[Math.floor(k / cols)]) * w, W), into(p[1] + Math.floor(k / cols) * h, H), p[2]]));
  const round = n * cols; // points in one row
  const step = len(sub(cells[0][1], cells[0][0])) || 1; // cm of yarn that one ball stands for, in radii
  const near = Math.max(2, Math.round(2.6 / step));
  // A grid of squares as wide as the reach, with the balls of the patch and of the patches around it.
  const [gw, gh] = [Math.ceil(W / REACH) + 3, Math.ceil(H / REACH) + 3];
  const grid = Array.from({ length: gw * gh }, () => []);
  const square = (x, y) => (Math.floor(y / REACH) + 1) * gw + Math.floor(x / REACH) + 1;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) balls.forEach((b, i) => {
    const [x, y] = [b[0] + ox * W, b[1] + oy * H];
    if (x > -REACH && x < W + REACH && y > -REACH && y < H + REACH) grid[square(x, y)].push(x, y, b[2], i);
  });
  return balls.map(([x, y, z], i) => {
    const s = [0, 0, 0, 0];
    const mine = square(x, y);
    for (let gy = -gw; gy <= gw; gy += gw) for (let gx = -1; gx <= 1; gx++) {
      const g = grid[mine + gy + gx];
      for (let o = 0; o < g.length; o += 4) {
        const [dx, dy, dz] = [g[o] - x, g[o + 1] - y, g[o + 2] - z];
        const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l > REACH || l < 1e-6) continue;
        const k = g[o + 3];
        if (Math.floor(k / round) === Math.floor(i / round)) { // the same piece of yarn
          const way = into(k - i, round);
          if (Math.min(way, round - way) <= near) continue;
        }
        const size = Math.min(1, step / 2) * Math.min(1, 1.2 / (l * l));
        s[0] += (dx / l) * size;
        s[1] += (dy / l) * size;
        s[2] += (dz / l) * size;
        s[3] += size;
      }
    }
    return s;
  });
}

// shape: from unpack() or drawn(). Returns { data (RGBA floats), w, h (texels), points, cols, rows, shift }.
// shade: how dark the gaps between the yarns are, against wool at rest.
export function pointTable(shape, shade = 1) {
  const { cols, rows, points, w, h } = shape;
  const wide = (points + 1 + EDGE * 2) * PER_POINT;
  const data = new Float32Array(wide * cols * rows * 4);
  const R = [];
  for (let r = 0; r < rows; r++) {
    const row = shape.cells.slice(r * cols, (r + 1) * cols);
    if (shape.free) {
      for (const c of row) {
        let last = flat(norm(sub(c[1], c[0])));
        for (let i = 0; i < points; i++) {
          const t = norm(sub(c[i + 1], c[i]));
          last = norm(sub(last, mul(t, dot(last, t))));
          R.push(last);
        }
      }
    } else R.push(...frames(row, w));
  }
  const cover = shape.free || shape.bare ? null : covered(shape.cells, { ...shape, shift: shape.shift });
  for (let k = 0; k < cols * rows; k++) {
    const r = Math.floor(k / cols);
    const cell = (c) => shape.cells[r * cols + (((k % cols) + c + cols) % cols)];
    const own = shape.cells[k];
    for (let i = -EDGE; i <= points + EDGE; i++) {
      let p = own[Math.min(points, Math.max(0, i))];
      let q = k * points + Math.min(points - 1, Math.max(0, i));
      if (shape.free) {
        const e = i < 0 ? [own[0], own[1]] : [own[points], own[points - 1]];
        if (i < 0 || i > points) p = sub(mul(e[0], 2), e[1]);
      } else if (i < 0) { p = cell(-1)[points + i].map((x, e) => (e ? x : x - w)); q = (r * cols + ((k % cols) - 1 + cols) % cols) * points + points + i; }
      else if (i >= points) { p = cell(1)[i - points].map((x, e) => (e ? x : x + w)); q = (r * cols + (((k % cols) + 1) % cols)) * points + i - points; }
      const t = shape.thick ? shape.thick[k][Math.min(points, Math.max(0, i))] : shape.full || 1;
      data.set([p[0] / w, p[1] / h, p[2], t, ...R[q], 0, ...(cover ? cover[q].map((x) => x * shade) : shape.round ? [0, 0, 0, 0] : shape.bare ? [0, 0, -0.6, 0.4] : [0, 0, -0.9 * (1 - Math.max(0, i) / points), 0.5 * (1 - Math.max(0, i) / points)])], (k * wide + (i + EDGE) * PER_POINT) * 4);
    }
  }
  return { data, w: wide, h: cols * rows, points, cols, rows, shift: shape.shift, free: !!shape.free, round: !!shape.round };
}
// How long the yarn of one cell is, in radii.
export const drawnLength = (shape) => shape.cells.reduce((a, c) => a + c.slice(1).reduce((s, p, i) => s + len(sub(p, c[i])), 0), 0) / shape.cells.length;
