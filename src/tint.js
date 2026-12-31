// The color of a part of the dye jar when the user picks another mix (FEEL.md 6c): two shapes, one over the other. The new
// color fades in on top, and the shape below has the color that the user saw before, so the glass never shows through.

// Two colors of the same shape, the one on top with this opacity, as the screen mixes them.
export function blend(below, above, opacity) {
  const part = (hex, i) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  const mix = (i) => Math.round(part(below, i) + (part(above, i) - part(below, i)) * opacity);
  return '#' + [0, 1, 2].map((i) => mix(i).toString(16).padStart(2, '0')).join('');
}

// was: what this gave before, or null. id and hex: the dye now, id null: no dye here now. shown: gives the opacity of
// the shape on top at this moment. still: nothing fades (reduced motion).
// Gives { id, hex, from: the color below, n: counts the fades }.
export function tint(was, id, hex, { shown, still }) {
  if (!was) return { id, hex, from: hex, n: 0 };
  if (was.id === id && was.hex === hex) return was;
  if (id === null) return { ...was, id };
  // A dye that comes into the pot has its color at once: its layer grows.
  const from = still || was.id === null ? hex : blend(was.from, was.hex, shown());
  return { id, hex, from, n: was.n + 1 };
}
