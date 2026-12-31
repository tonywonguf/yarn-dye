// From fibers and a yarn to the numbers that the yarn shader reads.
import { linearHex } from './dye.js';

const mean = (list, get) => list.reduce((a, [f, w]) => a + get(f) * w, 0);

// fibers: Map of fiber modules. blend: [{ id, pct }]. Returns one fiber that stands for the mix.
export function blendFiber(fibers, blend) {
  const known = blend.filter((b) => fibers.has(b.id) && b.pct > 0);
  const list = known.length ? known : [{ id: 'wool', pct: 100 }];
  const total = list.reduce((a, b) => a + b.pct, 0);
  const parts = list.map((b) => [fibers.get(b.id), b.pct / total]);
  const base = [0, 1, 2].map((k) => mean(parts, (f) => linearHex(f.base)[k]));
  const takes = parts.reduce((a, [f, w]) => a + (f.keep > 0 ? w : 0), 0); // share of the yarn that takes acid dye
  const hair = mean(parts, (f) => f.halo.density) || 1;
  return {
    base,
    glow: [mean(parts, (f) => f.glow?.[0] ?? 1), mean(parts, (f) => f.glow?.[1] ?? 0)],
    takes,
    frost: mean(parts, (f) => f.frost),
    keep: takes ? mean(parts, (f) => f.keep) / takes : 0,
    uneven: mean(parts, (f) => f.uneven),
    sheen: [mean(parts, (f) => f.sheen.strength), mean(parts, (f) => f.sheen.rough), mean(parts, (f) => f.sheen.shift)],
    edge: mean(parts, (f) => f.edge),
    streak: mean(parts, (f) => f.streak),
    halo: { density: hair, length: mean(parts, (f) => f.halo.length * f.halo.density) / hair, curl: mean(parts, (f) => f.halo.curl) },
  };
}

// The fiber in one yarn. Heather yarn has a second color in it, so the bare yarn is the mean of the two. Tweed has knots (raw.js).
export function spun(fiber, { heather, flecks }) {
  if (!heather && !flecks) return fiber;
  const second = heather && linearHex(heather.base);
  const share = heather?.share ?? 0;
  const base = second ? fiber.base.map((x, i) => x + (second[i] - x) * share) : fiber.base;
  return { ...fiber, base, raw: { base: fiber.base, second, share, flecks: flecks && { ...flecks, colors: flecks.colors.map((c) => ({ base: linearHex(c.hex), keep: c.keep })) } } };
}

// looks: one { yarn, fiber, skein: { layer, layers, loop, wraps } } for each color slot (at most 6). scale: coarse items.
// other: the same for the second colors of a comparison. uOther: how far their layers are from the first ones.
export function lookOf(looks, scale = 1, other = looks) {
  const pick = (f) => new Float32Array([0, 1, 2, 3, 4, 5].flatMap((i) => f(looks[Math.min(i, looks.length - 1)])));
  const at = (list, i) => list[Math.min(i, list.length - 1)].skein.layer;
  return {
    uOther: new Float32Array([0, 1, 2, 3, 4, 5].map((i) => at(other, i) - at(looks, i))),
    uYarn: pick(({ yarn }) => [yarn.twist / scale, yarn.plies, yarn.depth, yarn.radius * scale]),
    uSkein: pick(({ skein }) => [skein.layer, skein.layers, skein.loop, skein.wraps]),
    uHair: pick(({ fiber }) => [fiber.halo.density, fiber.halo.length, fiber.halo.curl, 0.0026 * Math.sqrt(scale)]),
    uSheen: pick(({ fiber }) => [...fiber.sheen, fiber.gloss || 0]),
    uBody: pick(({ fiber }) => [fiber.deep ?? 0.4, 1.6, fiber.lumpy ?? 0.045, fiber.streak]),
  };
}
