// Smooth noise in space. The same place and the same seed always give the same value.
function lattice(seed, i, j, k) {
  let h = Math.imul(seed ^ Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683), 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// 0 to 1.
export function noise3(seed, x, y, z) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const u = (x - i) * (x - i) * (3 - 2 * (x - i));
  const v = (y - j) * (y - j) * (3 - 2 * (y - j));
  const w = (z - k) * (z - k) * (3 - 2 * (z - k));
  // This runs a million times for one skein, so it is written out in full.
  let a = lattice(seed, i, j, k);
  let b = lattice(seed, i, j + 1, k);
  let c = lattice(seed, i, j, k + 1);
  let d = lattice(seed, i, j + 1, k + 1);
  a += (lattice(seed, i + 1, j, k) - a) * u;
  b += (lattice(seed, i + 1, j + 1, k) - b) * u;
  c += (lattice(seed, i + 1, j, k + 1) - c) * u;
  d += (lattice(seed, i + 1, j + 1, k + 1) - d) * u;
  a += (b - a) * v;
  c += (d - c) * v;
  return a + (c - a) * w;
}
// A small move of the point p that changes slowly: size is the length of a wave, much the most of the move (cm).
export const wobble = (p, size, seed, much) => [0, 1, 2].map((e) => (noise3(seed * 31 + e * 7, p[0] / size, p[1] / size, p[2] / size) - 0.5) * 2 * much);
