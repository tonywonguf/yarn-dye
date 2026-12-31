// The picture of loose hairs that lie around a yarn in all directions: r cover, g how bright, b and a the way of the hair
// (cosine and sine of the double angle, so a hair has no front). It is drawn in code and it tiles in both directions.
import { prng } from '../../sketch.js';

export function fuzzMap(size = 512, hairs = 230, seed = 23) {
  const rnd = prng(seed);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) data.set([0, 128, 255, 128], i * 4);
  const into = (x) => ((x % size) + size) % size;
  for (let n = 0; n < hairs; n++) {
    let [x, y] = [rnd() * size, rnd() * size];
    // Most hairs go more or less along the yarn. All of them curl.
    let way = (rnd() + rnd() + rnd() - 1.5) * 1.2;
    let bend = (rnd() - 0.5) * 0.025;
    const long = 60 + rnd() * rnd() * 300;
    const wide = 0.45 + rnd() * 0.45;
    const bright = 40 + rnd() * 215;
    for (let k = 0; k < long; k++) {
      bend += (rnd() - 0.5) * 0.006 - bend * 0.03;
      way += bend;
      x += Math.cos(way);
      y += Math.sin(way);
      const end = Math.min(1, k / 16, (long - k) / 40);
      const [c, s] = [Math.cos(way), Math.sin(way)];
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const px = Math.floor(x) + i;
        const py = Math.floor(y) + j;
        const v = 255 * end * Math.max(0, Math.min(1, wide + 0.5 - Math.abs((px + 0.5 - x) * s - (py + 0.5 - y) * c)));
        const o = (into(py) * size + into(px)) * 4;
        if (v <= data[o]) continue;
        data[o] = v;
        data[o + 1] = bright;
        data[o + 2] = 128 + 127 * (c * c - s * s);
        data[o + 3] = 128 + 254 * s * c;
      }
    }
  }
  return { data, size };
}
