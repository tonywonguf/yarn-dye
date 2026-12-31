// A long gradient: the first meters are the first color, the last meters are the last one.
import { ramp } from './_blend.js';

export default {
  id: 'gradient',
  label: 'gradient',
  method: 'sections',
  field: ({ cum, noise }) => ({ along, q }, out) => {
    ramp(cum, along, out);
    const d = 1 + (noise(0.16, q) - 0.5) * 0.24;
    for (let i = 0; i < out.length; i++) out[i] *= d;
  },
};
