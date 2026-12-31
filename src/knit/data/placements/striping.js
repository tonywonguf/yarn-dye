// Self-striping: each color runs for meters, so it knits up as a stripe.
import { section } from './_blend.js';

const EACH = 620; // cm of yarn for one stripe of an equal share
export default {
  id: 'striping',
  label: 'self-striping',
  method: 'sections',
  field: ({ n, cum, noise }) => ({ s, q }, out) => {
    section(cum, s / (EACH * n), 9 / (EACH * n), out);
    const d = 0.92 + noise(0.2, q) * 0.16;
    for (let i = 0; i < n; i++) out[i] *= d;
  },
};
