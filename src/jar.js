// The dye jar of the recipe card: how high each layer is, and the lines from the layers to the dye lines.
// The glass has one size. Only the shares of the dyes in it change.

const r1 = (x) => Math.round(x * 10) / 10;

// Heights of the layers, top to bottom, that fill `total`. Each one is `min` or more, so a very small dye
// stays visible. The other layers follow the amounts.
export function layerHeights(amounts, total, min) {
  const n = amounts.length;
  if (n * min >= total) return amounts.map(() => total / n);
  const small = amounts.map(() => false);
  for (;;) {
    const sum = amounts.reduce((a, g, i) => (small[i] ? a : a + g), 0);
    const room = total - min * small.filter(Boolean).length;
    if (!(sum > 0)) return amounts.map(() => total / n);
    const h = amounts.map((g, i) => (small[i] ? min : (g / sum) * room));
    if (h.every((v) => v >= min)) return h;
    h.forEach((v, i) => {
      if (v < min) small[i] = true;
    });
  }
}

// The layers of the liquid, one for each amount: it goes from its border y down to the bottom, and the next layer lies
// over it. So a border moves with one transform. An amount of 0 is a dye that is not in the pot: its border is just
// under the border of the next one, where nothing of it shows. `at` is the middle of the part that shows.
const HIDE = 4;
export function jarLayers(amounts, { top, bottom, min }) {
  const heights = layerHeights(amounts.filter((a) => a > 0), bottom - top, min);
  let y = top;
  return amounts.map((a) => {
    if (!(a > 0)) return { y: r1(y + HIDE), h: 0, at: r1(y) };
    const h = heights.shift();
    const layer = { y: r1(y), h: r1(h), at: r1(y + h / 2) };
    y += h;
    return layer;
  });
}

// The line from a layer to the dot of its dye line is one curve, made wider and higher by a transform. All lines of a
// jar have the same way in x, so two of them cross only when their ends are in another order, and the jar never does
// that. A line with no height would not be drawn.
export const LEAD = 'M0 0C0.5 0 0.5 1 1 1';
export const leadAt = (x0, y0, x1, y1) => `translate(${r1(x0)}px, ${r1(y0)}px) scale(${r1(x1 - x0)}, ${r1(y1 - y0) || 0.1})`;
