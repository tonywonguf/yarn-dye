// Space-dyed: wide sections around the hank that run into each other.
import { section } from './_blend.js';

export default {
  id: 'space',
  label: 'space-dyed',
  method: 'paint',
  field: ({ n, cum, noise }) => ({ u, q }, out) => {
    section(cum, u + (noise(0.12, q) - 0.5) * 0.08, 0.5 / n, out);
    const d = 0.8 + noise(0.2, q, 3) * 0.4;
    for (let i = 0; i < n; i++) out[i] *= d;
  },
};
