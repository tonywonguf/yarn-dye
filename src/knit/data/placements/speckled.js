// Speckled: dry dye sprinkled on damp yarn. The first color is the base, the others are the specks.
import { prng } from '../../../sketch.js';

const CELL = 2.4; // cm around the loop for one bin of specks
export default {
  id: 'speckled',
  label: 'speckled',
  method: 'sprinkle',
  field: ({ n, cum, seed, loop, noise }) => {
    const rnd = prng(seed);
    const bins = Array.from({ length: Math.ceil(loop / CELL) }, () => []);
    const share = n > 1 ? 1 - cum[0] : 0;
    const count = Math.round(loop * 5 * (0.35 + share));
    for (let i = 0; i < count && n > 1; i++) {
      const at = rnd();
      const t = cum[0] + rnd() * share;
      let part = 1;
      while (part < n - 1 && t >= cum[part]) part++;
      const r = 0.22 + rnd() * rnd() * 0.95;
      const spot = { s: at * loop, x: (rnd() * 2 - 1) * 2.4, y: (rnd() * 2 - 1) * 2.4, r, part, k: 0.7 + rnd() * 1.6 };
      const b = Math.floor(spot.s / CELL);
      for (const j of [b - 1, b, b + 1]) bins[(j + bins.length) % bins.length].push(spot);
    }
    const ring = loop / (Math.PI * 2);
    return ({ u, w, q }, out) => {
      out[0] = 0.94 + noise(0.14, q) * 0.12;
      const s = u * loop;
      const x = Math.hypot(q[0], q[1]) - ring;
      for (const p of bins[Math.min(bins.length - 1, Math.floor(s / CELL))]) {
        // Grains of powder: each strand catches its own few, and the color bleeds along the fiber, not across it.
        const own = ((w * 0.7548 + p.s * 3.17 + p.x * 1.31) % 1 + 1) % 1;
        const across = ((x - p.x) ** 2 + (q[2] - p.y) ** 2) / (p.r * p.r * 1.6);
        if (across + own * 0.8 > 1) continue;
        const d = Math.abs(s - p.s - (own * 7.3 % 1 - 0.5) * p.r * 2.4);
        const ds = Math.min(d, loop - d) / (p.r * (0.45 + (own * 3.7 % 1) * 1.5));
        if (ds < 1) out[p.part] += p.k * (1 - ds * ds) ** 2 * (1.9 - across);
      }
    };
  },
};
