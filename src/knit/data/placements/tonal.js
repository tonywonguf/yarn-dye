// Semi-solid: one color in lighter and deeper tones. With more parts, the tones move between them.
import { ramp } from './_blend.js';

export default {
  id: 'tonal',
  label: 'semi-solid',
  method: 'immersion',
  field: ({ n, cum, noise, uneven, level }) => {
    const amp = 0.95 * (1 - 0.75 * level) * (0.7 + 0.3 * uneven);
    return ({ q }, out) => {
      const v = (noise(0.1, q) * 0.7 + noise(0.34, q, 5) * 0.3 - 0.5) * 2;
      if (n > 1) ramp(cum, 0.5 + v * 0.8 * (1 - 0.6 * level), out);
      else out[0] = 1;
      const d = Math.max(0.12, 1 + v * amp);
      for (let i = 0; i < n; i++) out[i] *= d;
    };
  },
};
