// Shared by the placements: which color part is at a place of a repeat, with soft or sharp borders.
import { smooth } from '../../engine/vec.js';

// u: place in the repeat (any number, 1 is one repeat). soft: width of the border as a part of the repeat.
// Writes the share of each part to out. The shares add up to 1.
export function section(cum, u, soft, out) {
  const n = cum.length;
  const x = u - Math.floor(u);
  let i = 0;
  while (i < n - 1 && x >= cum[i]) i++;
  const a = i ? cum[i - 1] : 0;
  const b = cum[i];
  const e = Math.min(soft, (b - a) * 0.98) / 2;
  const next = x > b - e ? smooth(b - e, b + e, x) : 0;
  const prev = x < a + e ? 1 - smooth(a - e, a + e, x) : 0;
  out[i] += 1 - next - prev;
  if (next) out[(i + 1) % n] += next;
  if (prev) out[(i - 1 + n) % n] += prev;
}

// A line of parts from the first to the last (no way back), for t in 0..1. Each part sits at the middle of its share.
export function ramp(cum, t, out) {
  const mid = (i) => (cum[i] + (i ? cum[i - 1] : 0)) / 2;
  const n = cum.length;
  if (t <= mid(0)) return void (out[0] += 1);
  for (let i = 1; i < n; i++)
    if (t <= mid(i)) {
      const f = (t - mid(i - 1)) / (mid(i) - mid(i - 1));
      out[i - 1] += 1 - f;
      out[i] += f;
      return undefined;
    }
  out[n - 1] += 1;
  return undefined;
}
