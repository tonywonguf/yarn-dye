// The picture of combed hairs that the yarn shader reads: r height, g tilt across, b direction, a shade.
// It is drawn in code, so there is no image to load. It tiles in both directions.
import { prng } from '../../sketch.js';

export function fiberMap(size = 256, seed = 11) {
  const rnd = prng(seed);
  const h = new Float32Array(size * size);
  const dir = new Float32Array(size * size).fill(0.5);
  const TAU = Math.PI * 2;
  const hairs = 620;
  for (let i = 0; i < hairs; i++) {
    const top = 0.25 + 0.75 * (i / hairs); // later hairs lie on top
    const y0 = rnd() * size;
    const lean = (rnd() - 0.5) * 0.3;
    const amp = rnd() * 6;
    const wave = 1 + Math.floor(rnd() * 3); // the crimp of wool
    const phase = rnd() * TAU;
    const x0 = Math.floor(rnd() * size);
    const long = size * (0.25 + rnd() * 0.6);
    const wide = 1 + rnd() * 1.4;
    for (let k = 0; k < long; k++) {
      const x = (x0 + k) % size;
      const y = y0 + lean * k + amp * Math.sin((k / size) * TAU * wave + phase);
      const slope = lean + ((amp * TAU * wave) / size) * Math.cos((k / size) * TAU * wave + phase);
      const end = Math.min(1, k / 14, (long - k) / 14);
      for (let d = -3; d <= 3; d++) {
        const yy = Math.floor(y) + d;
        const e = (yy + 0.5 - y) / wide;
        if (Math.abs(e) >= 1) continue;
        const v = (top - 0.22 * e * e * 2) * end;
        const at = ((yy % size) + size) % size;
        const o = at * size + x;
        if (v > h[o]) {
          h[o] = v;
          dir[o] = Math.min(1, Math.max(0, 0.5 + slope * 1.6));
        }
      }
    }
  }
  // Even out the heights, so the mean is 0.5 and the picture does not change the color of the yarn.
  let mean = 0;
  for (const v of h) mean += v;
  mean /= h.length;
  const data = new Uint8Array(size * size * 4);
  const byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const o = y * size + x;
      const up = h[((y + 1) % size) * size + x];
      const down = h[((y + size - 1) % size) * size + x];
      data.set([byte(0.5 + (h[o] - mean) * 1.25), byte(0.5 + (down - up) * 0.95), byte(dir[o]), 255], o * 4);
    }
  return { data, size };
}
