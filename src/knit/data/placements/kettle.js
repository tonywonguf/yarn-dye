// Kettle: dye goes in at a few places of a pot with little water. The yarn near them takes more.
import { smooth } from '../../engine/vec.js';
import { ramp } from './_blend.js';

export default {
  id: 'kettle',
  label: 'kettle',
  method: 'immersion',
  field: ({ n, cum, noise, seed, loop, pours, level }) => {
    // Where the dye goes in: their touches, or three places from the seed.
    const spots = pours.length ? pours : [0, 1, 2].map((i) => ((seed * (0.13 + i * 0.377)) % 1) * 0.2 + i / 3);
    const calm = 1 - 0.8 * level;
    return ({ u, q }, out) => {
      let near = 0;
      for (const p of spots) {
        const d = Math.abs(((u - p + 1.5) % 1) - 0.5) * loop;
        near += Math.exp(-(d * d) / 220);
      }
      const v = noise(0.085, q) * 0.62 + noise(0.26, q, 9) * 0.38;
      const x = smooth(0.12, 0.88, v * 0.72 + Math.min(1, near) * 0.34);
      if (n > 1) ramp(cum, 0.5 + (x - 0.5) * 1.5 * calm, out);
      else out[0] = 1;
      const d = 1 + (0.34 + x * 1.5 - 1.02) * calm;
      for (let i = 0; i < n; i++) out[i] *= d;
    };
  },
};
