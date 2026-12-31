// A surface as a net of points. A soft hat asks for much work at each point, and the builder needs ten points for each
// stitch. So a large piece reads its surface at two points for each stitch, and the points between them come from the net.

// surface(u, v) -> [x, y, z], from 0 to 1. cols, rows: the meshes of the net. around: u goes round and round.
export function net(surface, cols, rows, around) {
  const wide = cols + 1 + 2; // one more point at each side, so the net has a way to go there
  const p = new Float64Array(wide * (rows + 3) * 3);
  const put = (i, j, x, y, z) => {
    const k = ((j + 1) * wide + i + 1) * 3;
    p[k] = x;
    p[k + 1] = y;
    p[k + 2] = z;
  };
  const get = (i, j) => p.subarray(((j + 1) * wide + i + 1) * 3, ((j + 1) * wide + i + 1) * 3 + 3);
  // Over an end, the surface goes on straight.
  const on = (to, j, a, b) => put(to, j, 2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) put(i, j, ...surface(i / cols, j / rows));
    if (around) {
      put(-1, j, ...get(cols - 1, j));
      put(cols + 1, j, ...get(1, j));
    } else {
      on(-1, j, get(0, j), get(1, j));
      on(cols + 1, j, get(cols, j), get(cols - 1, j));
    }
  }
  for (let i = -1; i <= cols + 1; i++) {
    const [a, b, c, d] = [get(i, 0), get(i, 1), get(i, rows), get(i, rows - 1)];
    put(i, -1, 2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]);
    put(i, rows + 1, 2 * c[0] - d[0], 2 * c[1] - d[1], 2 * c[2] - d[2]);
  }
  const w = new Float64Array(8); // the weights of the four points on each way
  const weights = (f, o) => {
    w[o] = f * (-0.5 + f * (1 - 0.5 * f));
    w[o + 1] = 1 + f * f * (-2.5 + 1.5 * f);
    w[o + 2] = f * (0.5 + f * (2 - 1.5 * f));
    w[o + 3] = f * f * (-0.5 + 0.5 * f);
  };
  return (u, v) => {
    const x = (around ? u - Math.floor(u) : u) * cols; // over the side of a flat piece, the last mesh goes on
    const y = v * rows;
    const i = Math.min(cols - 1, Math.max(0, Math.floor(x)));
    const j = Math.min(rows - 1, Math.max(0, Math.floor(y)));
    weights(x - i, 0);
    weights(y - j, 4);
    const out = [0, 0, 0];
    for (let b = 0; b < 4; b++) {
      let k = ((j + b) * wide + i) * 3;
      for (let a = 0; a < 4; a++, k += 3) {
        const m = w[a] * w[4 + b];
        out[0] += p[k] * m;
        out[1] += p[k + 1] * m;
        out[2] += p[k + 2] * m;
      }
    }
    return out;
  };
}
