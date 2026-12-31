// Hand-painted: sections around the hank with clear borders. The same color comes back after each loop.
import { section } from './_blend.js';

export default {
  id: 'variegated',
  label: 'variegated',
  method: 'paint',
  field: ({ n, cum, noise }) => {
    const repeats = n <= 3 ? 2 : 1;
    return ({ u, q }, out) => {
      // The brush does not stop at the same place on every strand.
      section(cum, u * repeats + (noise(0.5, q) - 0.5) * 0.05 * repeats, 0.022 * repeats, out);
      const d = 0.86 + noise(0.3, q, 3) * 0.3;
      for (let i = 0; i < n; i++) out[i] *= d;
    };
  },
};
