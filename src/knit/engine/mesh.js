// The meshes of one stitch: only places on the yarn. The shader finds the points in the table of the stitch.
// One stitch at a level of detail. long: its yarn in radii. step: ring distance in radii. around: corners.
// half: only the side of the yarn that looks at the eye or the light. The shader turns it there. It has the same outline.
export const LODS = [{ step: 0.42, around: 18 }, { step: 0.8, around: 10 }, { step: 1.25, around: 7 }, { step: 1.7, around: 6 }, { step: 1.25, around: 4, half: 1 }, { step: 1.7, around: 3, half: 1 }, { step: 3, around: 2, half: 1, wide: 1.7 }];
export const HALF = 2; // so many levels later is the half one
export const FAR = LODS.length - 1; // for a stitch that looks away from them: thick, so no paper shows through the far side
const SIDE = Math.PI / 2 + 0.12; // a little more than what the user sees, because the eye is near
// The angle of a corner on the yarn.
const angle = (j, around, half) => (half ? ((j / around) * 2 - 1) * SIDE : (j / around) * Math.PI * 2);
const OVER = 0.012; // each stitch goes a little into the next one, so there is no crack
export function tubeMesh(long, { step, around, half = 0, wide = 1 }, free = false, least = 5) {
  const n = Math.max(least, Math.round(long / step));
  const verts = [];
  const index = [];
  for (let i = 0; i <= n + (free ? 1 : 0); i++) for (let j = 0; j <= around; j++) verts.push(free ? Math.min(1, i / n) : (i / n) * (1 + 2 * OVER) - OVER, angle(j, around, half), i > n ? 0 : wide, half);
  for (let i = 0; i < n + (free ? 1 : 0); i++) for (let j = 0; j < around; j++) {
    const q = i * (around + 1) + j;
    index.push(q, q + around + 1, q + 1, q + 1, q + around + 1, q + around + 2);
  }
  return { verts: new Float32Array(verts), index: new Uint16Array(index), corners: verts.length / 4 };
}
// Loose hairs: ribbons with a number. The shader gives each of them a new place on the yarn in each frame of a still.
export function hairMesh(count, steps) {
  const verts = [];
  const index = [];
  for (let f = 0; f < count; f++) {
    const base = verts.length / 4;
    for (let k = 0; k <= steps; k++) for (const side of [-1, 1]) verts.push((f + 0.5) / count, k / steps, side, (f * 0.61803) % 1);
    for (let k = 0; k < steps; k++) { const q = base + k * 2; index.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
  }
  return { verts: new Float32Array(verts), index: new Uint16Array(index), corners: verts.length / 4 };
}
// Skins of loose hairs around the yarn, one over the other: the shader puts them out by their number (0 to 1) and cuts out the hairs.
export function fuzzMesh(long, { step, around, half = 0 }, skins) {
  const n = Math.max(4, Math.round(long / step));
  const verts = [];
  const index = [];
  for (let k = 0; k < skins; k++) {
    const base = verts.length / 4;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= around; j++) verts.push(i / n, angle(j, around, half), k, half);
    for (let i = 0; i < n; i++) for (let j = 0; j < around; j++) {
      const q = base + i * (around + 1) + j;
      index.push(q, q + around + 1, q + 1, q + 1, q + around + 1, q + around + 2);
    }
  }
  return { verts: new Float32Array(verts), index: new Uint16Array(index), corners: verts.length / 4 };
}
