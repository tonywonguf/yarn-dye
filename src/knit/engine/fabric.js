// The cells of an item on the GPU: the table of its stitch, the meshes for each level of detail, and lists of cells.
// cull() picks the level by the size on the screen and leaves out what nobody can see. The lights have a list of their own,
// which stays the same while the item turns.
import { buffer, texture, vertexArray } from './gl.js';
import { FAR, HALF, LODS, fuzzMesh, hairMesh, tubeMesh } from './mesh.js';

const HAIRS = 60; // hairs that stand far out, on one stitch of merino
const HAIR = [[44, 9], [26, 7], [12, 5], [5, 4]]; // for each level: ribbons for one stitch, and their steps
// The skins of hairs that lie close to the yarn: how many for each level, and their corners.
const FUZZ = [{ step: 0.8, around: 18, skins: 4 }, { step: 1.3, around: 11, skins: 3 }, { step: 2, around: 7, skins: 2 }, null, { step: 2, around: 4, skins: 2, half: 1 }];
const LEVELS = LODS.map((_, i) => i);
export const LIMITS = [26, 10, 4]; // pixels for the width of the yarn: a smaller one has the next level
const levelOf = (size) => (size > LIMITS[0] ? 0 : size > LIMITS[1] ? 1 : size > LIMITS[2] ? 2 : 3);
const drawn = (i) => (i === FAR ? LIMITS.length : i > LIMITS.length ? i - HALF : i); // from the number of a mesh to its level

// The table of a stitch and its meshes are made once for a context. t: from pointTable, with `long`, the yarn of one stitch.
function shapeOnGpu(ctx, id, t) {
  ctx.shapes ||= new Map();
  if (!ctx.shapes.has(id)) {
    const { gl } = ctx;
    const { long } = t;
    const mesh = (m, more) => ({ verts: buffer(ctx, m.verts), index: buffer(ctx, m.index, gl.ELEMENT_ARRAY_BUFFER), count: m.index.length, corners: m.corners, ...more });
    ctx.shapes.set(id, {
      ...t,
      tex: texture(ctx, t.w, t.h, 'rgba32f', t.data, { linear: false }),
      data: null,
      tubes: LODS.map((l) => mesh(tubeMesh(long, l, t.free, t.round ? 24 : 5))),
      hairs: HAIR.map(([n, steps]) => mesh(hairMesh(n, steps), { many: HAIRS / n })),
      fuzz: t.round ? [] : FUZZ.map((l) => l && mesh(fuzzMesh(long, l, l.skins))),
    });
  }
  return ctx.shapes.get(id);
}

// packed: packCells(). stitch: its id, table: its points. dims: cell size and yarn radius (cm).
export function createFabric(ctx, packed, stitch, points, dims) {
  const { gl } = ctx;
  const cells = texture(ctx, packed.w, packed.h, 'rgba32f', packed.data, { linear: false });
  const table = shapeOnGpu(ctx, stitch, points);
  const list = () => {
    const ids = new Uint32Array(packed.n);
    return { ids, n: 0, ...buffer(ctx, ids.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW) };
  };
  const seen = LEVELS.map(list);
  const rim = LEVELS.map(list); // the stitches that show their loose hairs
  const lit = list();
  const set = (meshes, lists) => meshes.map((m, i) => m && ({ ...m, at: i, list: lists[i], ...vertexArray(ctx, [{ loc: 0, buffer: m.verts, size: 4 }, { loc: 1, buffer: lists[i], size: 1, int: true, divisor: 1 }], m.index) })).filter(Boolean);
  const sets = { tubes: set(table.tubes, seen), hairs: set(table.hairs, rim), fuzz: set(table.fuzz, seen), light: set(table.tubes, LEVELS.map(() => lit)) };
  const { center, normal } = packed;
  const upload = (l) => {
    if (!l.n) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, l.b);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.ids, 0, l.n);
  };

  // view: { m (view-projection), eye, px (pixels for 1 cm at 1 cm), bias (level shift), few (while it
  // moves: only the side of the yarn that the user sees, and loose hairs only where they stand out against what is behind the item) }.
  function cull(view) {
    const { px, scale, few, bias = 0 } = view;
    const [m0, m1, , m3, m4, m5, , m7, m8, m9, , m11, m12, m13, , m15] = view.m; // plain numbers: this runs for each stitch in each frame
    const [ex, ey, ez] = view.eye;
    const [pad, wide, { n }] = [Math.max(dims.w, dims.h) * 2.2 * scale, dims.r * 2 * px, packed];
    for (const l of [...seen, ...rim]) l.n = 0;
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      const x = center[j];
      const y = center[j + 1];
      const z = center[j + 2];
      const cw = m3 * x + m7 * y + m11 * z + m15;
      if (cw < 0.05) continue;
      const lim = cw + pad;
      const cx = m0 * x + m4 * y + m8 * z + m12;
      const cy = m1 * x + m5 * y + m9 * z + m13;
      if (cx > lim || cx < -lim || cy > lim || cy < -lim) continue;
      const dx = ex - x;
      const dy = ey - y;
      const dz = ez - z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const face = (normal[j] * dx + normal[j + 1] * dy + normal[j + 2] * dz) / d;
      // What looks away from them shows only through the gaps, so it is simple and has no loose hairs.
      const away = face < -0.6;
      const lod = levelOf(wide / d) + (away ? 1 : 0);
      const k = Math.min(3, Math.max(0, lod + bias));
      const mine = seen[!few || k < 2 ? k : away ? FAR : k + HALF];
      mine.ids[mine.n++] = i;
      if (!away && (!few || lod < 2 || face < 0.5)) rim[k].ids[rim[k].n++] = i;
    }
    for (const l of [...seen, ...rim]) upload(l);
  }
  // How many corners each set has now, and how many stitches each level has.
  const count = () => ({ lod: seen.map((l) => l.n), shadow: lit.n * sets.light[level].corners, ...Object.fromEntries(['tubes', 'hairs', 'fuzz'].map((s) => [s, sets[s].reduce((a, m) => a + m.corners * m.list.n, 0)])) });
  // The cells that a light sees: all, or the ones around the ball that the user looks at. px: pixels of the light picture for 1 cm.
  // from: the way to the light, when the item is closed: then the far side makes no shadow of its own.
  // bias: how much simpler than usual, but the level is not above 1 + bias. So all still pictures have the shadow that the
  // color answers were measured with: a simpler one makes the wool up to 4 L lighter.
  let was = null;
  let level = 0;
  function light(ball, all, px, bias, from = null) {
    const l = Math.min(1 + bias, levelOf(dims.r * 2 * px) + bias);
    level = l < 2 ? l : l + HALF;
    const now = `${all ? '' : [...ball.c, ball.r].map((x) => x.toFixed(2))}/${from ? from.map((x) => x.toFixed(1)) : ''}`;
    if (now === was) return;
    was = now;
    lit.n = 0;
    const far = (ball.r * 2.4) ** 2;
    for (let i = 0; i < packed.n; i++) {
      if (!all && (center[i * 3] - ball.c[0]) ** 2 + (center[i * 3 + 1] - ball.c[1]) ** 2 + (center[i * 3 + 2] - ball.c[2]) ** 2 >= far) continue;
      if (from && normal[i * 3] * from[0] + normal[i * 3 + 1] * from[1] + normal[i * 3 + 2] * from[2] < -0.55) continue;
      lit.ids[lit.n++] = i;
    }
    upload(lit);
  }
  // each: called with the level of detail before each list.
  function draw(name, many = null, each = null) {
    sets[name].forEach((l, k) => {
      if (!l.list.n || (name === 'light' && k !== level)) return;
      if (many) gl.uniform1f(many, l.many || 0);
      each?.(drawn(l.at));
      gl.bindVertexArray(l.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, l.count, gl.UNSIGNED_SHORT, 0, l.list.n);
    });
  }
  const free = () => [cells, ...seen, ...rim, lit, ...Object.values(sets).flat()].forEach((x) => x.free());
  return { cells, table, dims, texW: packed.w, lo: packed.lo, hi: packed.hi, n: packed.n, cull, count, light, draw, free };
}
