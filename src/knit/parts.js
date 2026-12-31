// An item as plain data. A part is one form, worked in one stitch and one color slot, at a place:
//   flat   { form, stitch, slot, wide, high, worked, ends, sides, curl, soft, place }   a piece with straight sides
//   round  { form, stitch, slot, profile: [[radius, height], ...], squash, wedges, tight, place }   a ball, a tube, a cup
// All sizes are in cm. A value can also be the name of an option of the item ({ is: 'width' }), and then the user chooses it.
// ends, sides: a chain along the first and the last row, or along the sides.
// worked: 'flat' (back and forth) or 'round' (a tube, which lies flat). place: { at: [x, y, z], turn: [x, y, z] in radians }.
import { noise3 } from './engine/noise.js';

const TAU = Math.PI * 2;
// The choices of an item with their first values, and what the user chose over them.
export const chosen = (item, choice = {}) => Object.fromEntries(Object.entries(item.options || {}).map(([id, o]) => [id, choice[id] ?? o.start]));

export function placed({ at = [0, 0, 0], turn = [0, 0, 0] } = {}) {
  const [a, b, c] = turn.map((k) => [Math.cos(k), Math.sin(k)]);
  return ([x, y, z]) => {
    const [x1, y1] = [x * c[0] - y * c[1], x * c[1] + y * c[0]];
    const [y2, z2] = [y1 * a[0] - z * a[1], y1 * a[1] + z * a[0]];
    return [x1 * b[0] + z2 * b[1] + at[0], y2 + at[1], z2 * b[0] - x1 * b[1] + at[2]];
  };
}

// A tube that lies flat: the place at the part u of its round. It starts at the side. half: half its thickness.
function lyingTube(around, half) {
  const h = Math.min(half, around / TAU);
  const a = (around - TAU * h) / 2; // the straight part of each layer
  const side = Math.PI * h;
  return (u) => {
    let s = ((((u % 1) + 1) % 1) * around + side / 2) % around;
    const bend = (x, turn) => [x + (x < 0 ? -1 : 1) * h * Math.cos(turn), h * Math.sin(turn)];
    if (s < side) return bend(-a / 2, s / h - Math.PI / 2);
    s -= side;
    if (s < a) return [s - a / 2, h];
    s -= a;
    if (s < side) return bend(a / 2, Math.PI / 2 - s / h);
    return [a / 2 - (s - side), -h];
  };
}

const FORMS = {
  flat({ wide, high, worked = 'flat', curl = 0, soft = 0, place, ...more }, h) {
    const put = placed(place);
    const tube = worked === 'round' ? lyingTube(wide, 0.42) : null;
    // Its sides roll to the back and its first and last rows to the front, as knitted fabric does. soft: it is not a board.
    const roll = (d) => Math.exp(-Math.max(0, d) / 0.55);
    const surface = (u, v) => {
      const y = (v - 0.5) * high;
      const [x, z] = tube ? tube(u) : [(u - 0.5) * wide, 0];
      const lift = tube ? 0 : curl * (0.8 * roll(high / 2 - Math.abs(y)) - roll(wide / 2 - Math.abs(x)));
      const wave = soft * (noise3(5, x * 0.16 + 9, y * 0.16, 0.5) - 0.5) * 2;
      return put([x, y + soft * (noise3(8, x * 0.2, 3.3, 1.7) - 0.5), z + lift + wave]);
    };
    return h.flat({ ...more, wide: () => wide, high, surface, back: !tube });
  },
  round({ place, profile, ...more }, h) {
    return h.round({ ...more, profile, bend: placed(place) });
  },
};

// The parts of an item as the pieces that the builder works. h: the helpers of build.js. choice: from chosen().
export function piecesOf(item, h, choice) {
  if (item.pieces) return item.pieces(h, choice);
  const read = (x) => (x && typeof x === 'object' && 'is' in x ? (x.of ? x.of[choice[x.is]] : choice[x.is]) : x);
  return item.parts.flatMap((part) => {
    const p = Object.fromEntries(Object.entries(part).map(([k, x]) => [k, read(x)]));
    const { form, ends, sides, ...more } = p;
    const slot = Math.max(0, item.slots.findIndex((s) => s.id === p.slot));
    const piece = FORMS[form]({ ...more, slot }, h);
    const both = [0, 1];
    const end = (at) => (ends ? [h.edge({ of: piece, slot, at })] : []);
    // In the order of the work: the user casts on, works the rows and binds off.
    return [...end(0), piece, ...end(1), ...(sides && p.worked !== 'round' ? both.map((side) => h.edge({ of: piece, slot, side })) : [])];
  });
}
