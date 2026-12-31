// The wool as the user buys it, before any dye. Heather yarn has fibers of a second color spun into each ply. Tweed yarn has small
// knots of other fibers. The dye goes over all of it: a knot of wool gets darker too, a knot of plant fiber keeps its color.
import { noise3 } from './engine/noise.js';

// raw: from spun() (look.js): { base, second, share, flecks: { every, long, colors: [{ base, keep }] } }, all colors in linear light.
// It gives a function: the bare fiber at s cm along the yarn, in one ply. The object is the same each time, with new numbers.
export function rawAt(fiber, seed) {
  const { base, second, share = 0, flecks } = fiber.raw;
  const own = { base: [0, 0, 0], keep: 1, frost: fiber.frost };
  const wide = 2 * Math.min(share, 1 - share); // the mean of all places is the share
  return (s, ply) => {
    const t = second ? share + (noise3(seed + 401, s * 0.8, ply * 40, 0) * 0.65 + noise3(seed + 402, s * 2.6, ply * 40, 0) * 0.35 - 0.5) * wide : 0;
    for (let c = 0; c < 3; c++) own.base[c] = second ? base[c] + (second[c] - base[c]) * t : base[c];
    own.keep = fiber.keep;
    if (!flecks) return own;
    // One knot in each part of the ply, at a place of its own.
    const i = Math.floor(s / flecks.every);
    const at = (k) => noise3(seed + 403, i, ply, k);
    const half = flecks.long * (0.35 + 0.3 * at(1));
    const away = Math.abs(s - (i * flecks.every + half + at(2) * (flecks.every - 2 * half))) / half;
    if (away >= 1) return own;
    const knot = flecks.colors[Math.min(flecks.colors.length - 1, Math.floor(at(3) * flecks.colors.length))];
    const cover = Math.min(1, (1 - away) * 2.5);
    for (let c = 0; c < 3; c++) own.base[c] += (knot.base[c] - own.base[c]) * cover;
    own.keep += (knot.keep - own.keep) * cover;
    return own;
  };
}
