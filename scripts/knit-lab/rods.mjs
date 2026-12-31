// Yarn as soft rods in a patch of fabric that repeats in both directions. The yarns keep their length, do not like to
// bend, and push each other apart where they touch. The result is the shape that a relaxed fabric takes.
// All sizes are in yarn radii. A tool for development: its result is stored in src/knit/data/shapes.
import { prng } from '../../src/sketch.js';

const SPACE = 0.5; // from one node to the next one

// plan: { cols, rows, w, h (one cell), curve(r, c) -> at(t) in cells and radii, takes(r, c) (yarn of one cell, in radii) }
// vary: how much the yarn differs from stitch to stitch. bend: how stiff it is. soft: how far two yarns press into each other.
export function relax(plan, { seed = 1, steps = 900, vary = 0.05, bend = 0.05, soft = 0.72, hold = 0, flat = 0.05, level = 'cell', noise = 0.12, sub = 6, tight = 0.8, pull = 0.5, loose = 1, log = false } = {}) {
  const { cols, rows, w, h } = plan;
  const rnd = prng(seed);
  // loose: the patch starts this much larger, so no two yarns are near each other in the drawing, and then it gets tight.
  let [W, H] = [cols * w * loose, rows * h * loose];
  const shift = plan.shift || (() => 0); // rows that do not sit straight over the row below, in cells
  const start = []; // first node of each cell
  const rowOf = [];
  const pos = [];
  const rest = [];
  const first = [];
  const home = [];
  for (let r = 0; r < rows; r++) {
    first.push(pos.length / 3);
    const rowLoose = 1 + (rnd() - 0.5) * vary * 0.7;
    let before = 0;
    for (let c = 0; c < cols; c++) {
      const at = plan.curve(r, c);
      // One loop takes some yarn from the one next to it.
      const give = (rnd() - 0.5) * vary;
      const long = plan.takes(r, c) * rowLoose * (1 + give - before * 0.6);
      before = give;
      const n = Math.max(8, Math.round(long / SPACE));
      start.push(pos.length / 3);
      const M = 400;
      const dense = Array.from({ length: M + 1 }, (_, i) => { const p = at(i / M); return [(p[0] + c + shift(r)) * w * loose, (p[1] + r) * h * loose, p[2] * loose]; });
      const sum = [0];
      for (let i = 1; i <= M; i++) sum.push(sum[i - 1] + Math.hypot(...dense[i].map((x, k) => x - dense[i - 1][k])));
      for (let i = 0, j = 0; i < n; i++) {
        const s = (sum[M] * i) / n;
        while (j < M - 1 && sum[j + 1] < s) j++;
        const f = (s - sum[j]) / (sum[j + 1] - sum[j] || 1);
        pos.push(...dense[j].map((x, k) => x + (dense[j + 1][k] - x) * f + (rnd() - 0.5) * noise * 0.3));
        rest.push(long / n);
        rowOf.push(r);
      }
    }
  }
  const N = pos.length / 3;
  first.push(N);
  start.push(N);
  const x = new Float64Array(pos);
  const x0 = new Float64Array(pos);
  const v = new Float64Array(N * 3);
  const old = new Float64Array(N * 3);
  const goal = new Float64Array(rest);
  const len0 = new Float64Array(N);
  // The next node on the same yarn, and how far it is to the side when the patch repeats there.
  const next = new Int32Array(N);
  const wrap = new Float64Array(N);
  for (let r = 0; r < rows; r++)
    for (let i = first[r]; i < first[r + 1]; i++) {
      const end = i === first[r + 1] - 1;
      next[i] = end ? first[r] : i + 1;
      wrap[i] = end ? W : 0;
    }
  const gap = (i, j, add) => Math.hypot(x[j * 3] + add - x[i * 3], x[j * 3 + 1] - x[i * 3 + 1], x[j * 3 + 2] - x[i * 3 + 2]);
  for (let i = 0; i < N; i++) len0[i] = gap(i, next[i], wrap[i]);
  let pairs = [];
  function neighbors(reach) {
    const nx = Math.max(3, Math.floor(W / reach));
    const ny = Math.max(3, Math.floor(H / reach));
    const grid = new Map();
    const mod = (a, b) => ((a % b) + b) % b;
    const cx = (i) => Math.floor((mod(x[i * 3], W) / W) * nx) % nx;
    const cy = (i) => Math.floor((mod(x[i * 3 + 1], H) / H) * ny) % ny;
    for (let i = 0; i < N; i++) {
      const k = cy(i) * nx + cx(i);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    }
    pairs = [];
    const skip = Math.ceil(3.1 / SPACE);
    for (let i = 0; i < N; i++) {
      const [a, b] = [cx(i), cy(i)];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++)
          for (const j of grid.get(mod(b + dy, ny) * nx + mod(a + dx, nx)) || []) {
            if (j <= i) continue;
            if (rowOf[i] === rowOf[j]) {
              const n = first[rowOf[i] + 1] - first[rowOf[i]];
              const way = Math.min(j - i, n - (j - i));
              if (way < skip) continue;
            }
            const sx = Math.round((x[i * 3] - x[j * 3]) / W) * W;
            const sy = Math.round((x[i * 3 + 1] - x[j * 3 + 1]) / H) * H;
            const d = Math.hypot(x[j * 3] + sx - x[i * 3], x[j * 3 + 1] + sy - x[i * 3 + 1], x[j * 3 + 2] - x[i * 3 + 2]);
            if (d < reach) pairs.push(i, j, sx, sy);
          }
    }
  }
  // level: what lies in one plane. 'half': each leg of a loop, 'cell': each stitch (they do not curl). 'row': each row, so ribs can stand out.
  const halves = start.flatMap((a, i) => (i + 1 < start.length ? [a, Math.round((a + start[i + 1]) / 2)] : [a]));
  const parts = { half: halves, cell: start, row: first }[level];
  let go = 0; // how far the yarn is on its way from the drawing to its real length
  let closest = 9;
  for (let it = 0; it < steps; it++) {
    // The yarn gets shorter while no two yarns are about to cut through each other, and it gives a little when they are.
    if (closest > tight) go = Math.min(1, go + 1 / (steps * pull));
    else go = Math.max(-0.3, go - 1.5 / (steps * pull));
    if (loose > 1) {
      const k = (cols * w * Math.max(1, loose - (3 * (loose - 1) * it) / steps)) / W;
      W *= k;
      H *= k;
      for (let i = 0; i < N; i++) { x[i * 3] *= k; x[i * 3 + 1] *= k; x0[i * 3] *= k; x0[i * 3 + 1] *= k; if (wrap[i]) wrap[i] = W; }
    }
    const fat = 2 * soft * Math.min(1, 0.6 + it / (steps * 0.2));
    closest = 9;
    if (it % 5 === 0) neighbors(2.6);
    const calm = it > steps * 0.8 ? 0.8 : 0.94;
    for (let i = 0; i < N * 3; i++) {
      old[i] = x[i];
      const step = v[i] * calm;
      x[i] += Math.max(-0.12, Math.min(0.12, step));
    }
    for (let q = 0; q < sub; q++) {
      for (let i = 0; i < N; i++) {
        const j = next[i];
        const [a, b] = [i * 3, j * 3];
        const dx = x[b] + wrap[i] - x[a];
        const dy = x[b + 1] - x[a + 1];
        const dz = x[b + 2] - x[a + 2];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const want = len0[i] + (goal[i] - len0[i]) * go;
        const f = ((d - want) / d) * 0.5;
        x[a] += dx * f; x[a + 1] += dy * f; x[a + 2] += dz * f;
        x[b] -= dx * f; x[b + 1] -= dy * f; x[b + 2] -= dz * f;
      }
      // A soft rod: each node wants to be between the nodes two steps away.
      for (let i = 0; i < N; i++) {
        const j = next[i];
        const k = next[j];
        const l = next[k];
        const m = next[l];
        const [a, b, c] = [i * 3, k * 3, m * 3];
        const wa = wrap[i] + wrap[j];
        const wc = wa + wrap[k] + wrap[l];
        for (let e = 0; e < 3; e++) {
          const s = e ? 0 : 1;
          const off = ((x[a + e] + x[c + e] + s * wc) / 2 - x[b + e] - s * wa) * bend;
          x[b + e] += off;
          x[a + e] -= off / 2;
          x[c + e] -= off / 2;
        }
      }
      for (let p = 0; p < pairs.length; p += 4) {
        const [a, b] = [pairs[p] * 3, pairs[p + 1] * 3];
        const dx = x[b] + pairs[p + 2] - x[a];
        const dy = x[b + 1] + pairs[p + 3] - x[a + 1];
        const dz = x[b + 2] - x[a + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= fat * fat) continue;
        const d = Math.sqrt(d2) || 1e-6;
        // Wool is soft at first and hard when it is pressed.
        const press = 1 - d / fat;
        if (d < closest) closest = d;
        const f = Math.min(1, press * (0.2 + 2.2 * press)) * 0.5 * (fat / d);
        x[a] -= dx * f; x[a + 1] -= dy * f; x[a + 2] -= dz * f;
        x[b] += dx * f; x[b + 1] += dy * f; x[b + 2] += dz * f;
      }
    }
    if (hold) for (let i = 0; i < N * 3; i++) x[i] += (x0[i] - x[i]) * hold;
    // It lies flat: the fabric can be thick, but it does not curl or slide away.
    if (flat) for (let q = 0; q < parts.length - 1; q++) {
      let m = 0;
      for (let k = parts[q]; k < parts[q + 1]; k++) m += x[k * 3 + 2];
      m *= flat / (parts[q + 1] - parts[q]);
      for (let k = parts[q]; k < parts[q + 1]; k++) x[k * 3 + 2] -= m;
    }
    let [ax, ay] = [0, 0];
    for (let i = 0; i < N; i++) { ax += x[i * 3] - x0[i * 3]; ay += x[i * 3 + 1] - x0[i * 3 + 1]; }
    for (let i = 0; i < N; i++) { x[i * 3] -= ax / N; x[i * 3 + 1] -= ay / N; }
    for (let i = 0; i < N * 3; i++) v[i] = x[i] - old[i];
    if (log && it % 100 === 99) {
      let e = 0;
      let deep = 0;
      let long = 0;
      for (let i = 0; i < N; i++) long += gap(i, next[i], wrap[i]) / goal[i] / N;
      let near = 0;
      for (let i = 0; i < N; i++) e = Math.max(e, Math.abs(gap(i, next[i], wrap[i]) / goal[i] - 1));
      for (let p = 0; p < pairs.length; p += 4) { const [a, b] = [pairs[p] * 3, pairs[p + 1] * 3]; const d = Math.hypot(x[b] + pairs[p + 2] - x[a], x[b + 1] + pairs[p + 3] - x[a + 1], x[b + 2] - x[a + 2]); if (d < 2 * soft) near++; deep = Math.max(deep, 1 - d / 2); }
      console.error(it + 1, 'go', go.toFixed(2), 'closest', closest.toFixed(2), 'stretch', e.toFixed(3), 'length', long.toFixed(3), 'deepest', deep.toFixed(2), 'touch', near, 'speed', Math.max(...v).toFixed(4));
    }
  }
  return { x, start, first, W, H, N, next, wrap, rowOf, cols, rows, w, h, shift };
}

// The curve of each cell as `points` even steps, in cells and radii.
export function cellsOf(s, points) {
  const out = [];
  for (let k = 0; k < s.start.length - 1; k++) {
    const r = Math.floor(k / s.cols);
    const c = k % s.cols;
    const [a, b] = [s.start[k], s.start[k + 1]];
    const at = (i) => { const over = i >= s.first[r + 1]; const j = over ? s.first[r] + i - s.first[r + 1] : i; return [s.x[j * 3] + (over ? s.W : 0), s.x[j * 3 + 1], s.x[j * 3 + 2]]; };
    out.push(Array.from({ length: points + 1 }, (_, i) => {
      const f = a + ((b - a) * i) / points;
      const j = Math.min(b - 1, Math.floor(f));
      const [p, q] = [at(j), at(j + 1)];
      const m = p.map((x, e) => x + (q[e] - x) * (f - j));
      return [m[0] / s.w - c - s.shift(r), m[1] / s.h - r, m[2]];
    }));
  }
  return out;
}
