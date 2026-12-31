// A beanie with a folded brim: 2 by 2 rib for the brim, a stockinette body, eight wedges in the crown, a pompom.
// It lies on the table as a knitter puts it down for a photo.
import { LONG } from '../stitches/tuft.js';
import { smooth } from './_lay.js';
import { lying } from './_hat.js';

const TIP = 21.6;
const lie = lying({
  half: (y) => 1.12 + 1.15 * smooth(6.1, 10.5, y) - 1.25 * smooth(13, 20.5, y),
  // The valleys of the crown: one at each line of decreases, and some more, because the fabric is soft.
  creases: [[-0.44, 14.5, 0.6], [-0.315, 11.6, 0.8, 1], [-0.19, 12.4, 1, -0.7], [-0.1, 15.2, 0.6], [-0.052, 9.8, 1.05, 1.4], [0.03, 14.4, 0.6, -0.6], [0.083, 10.4, 1.1, -1.6], [0.15, 15, 0.6, 0.5], [0.2, 11.4, 0.95, 0.8], [0.31, 12.8, 0.7, -1], [0.43, 14, 0.6]],
  folds: [[[-8, 8.2], [-1.5, 13.8], 1.7, 0.5], [[1.5, 7.4], [7.5, 12], 1.5, 0.42], [[-3.5, 7], [1, 10], 1.3, -0.35], [[5, 13.2], [1.5, 17], 1.1, 0.3]],
  top: TIP, from: 9, lean: 0.25, turn: 0.02,
});
// The brim is a second layer over the start of the hat. Its thickness adds to what is below it.
const brim = lying({ half: (y, r) => 1.24 + 0.38 * smooth(6.45, 7.17, r) + 0.1 * Math.sin(y * 0.9), folds: [[[-6, -1], [-4.5, 7], 1.6, 0.22], [[2, -1], [3.4, 7], 1.9, 0.26]], top: TIP, from: 9, lean: 0.25, turn: 0.02 });
const wave = (p) => [p[0], p[1] + 0.16 * Math.sin(Math.atan2(p[0], p[2]) * 3 + 0.8) + 0.08 * Math.sin(Math.atan2(p[0], p[2]) * 7), p[2]];

// The ball under the pompom is a cube that is blown up: its six sides have no pole, so the ends stand evenly.
const SIDES = [[0, 1, 2, 1], [0, 2, 1, -1], [1, 2, 0, 1], [1, 0, 2, -1], [2, 0, 1, 1], [2, 1, 0, -1]];
function onBall([n, a, b, sign], u, v, r) {
  const p = [0, 0, 0];
  p[n] = sign;
  p[a] = Math.tan((u - 0.5) * Math.PI * 0.5);
  p[b] = Math.tan((v - 0.5) * Math.PI * 0.5);
  const l = Math.hypot(...p);
  return p.map((x) => (x * r) / l);
}
const SIZE = 3;
const [X, , Z] = lie([0, TIP, 0]);
// A pompom of the brim yarn. Its ends are cut by hand, so it is not a perfect ball.
const pom = ([x, y, z]) => [X + 0.3 + x * 1.05, SIZE * 0.86 + y * 0.92, Z - SIZE * 0.6 + z];
export default {
  id: 'beanie',
  label: 'beanie',
  order: 10,
  craft: 'knit',
  closed: true,
  slots: [{ id: 'body', label: 'body' }, { id: 'brim', label: 'brim and pompom' }],
  pieces: ({ round, flat, edge, r }) => {
    const cuff = round({ stitch: 'rib', slot: 1, stretch: 1.2, multiple: 8, even: 1, bend: (p) => brim(wave(p)), profile: [[6.45, 3], [6.45, 1.4], [6.53, 0.35], [6.85, -0.05], [7.15, 0.35], [7.17, 2], [7.2, 4.6], [7.24, 6.3]] });
    return [
      round({ stitch: 'stockinette', slot: 0, tight: 1.05, wedges: 8, even: 0.6, bend: lie, profile: [[6.6, 3.4], [6.9, 6], [7.3, 8.6], [7.35, 12], [6.95, 14.6], [5.9, 16.8], [4.3, 18.7], [2.5, 20.3], [1, 21.3], [0.25, TIP]] }),
      cuff,
      edge({ slot: 1, of: cuff }),
      // The ends of a thin yarn are shorter, so the ball under them is larger and the pompom keeps its size.
      ...SIDES.map((side) => {
        const ball = Math.max(1, SIZE - LONG * r);
        return flat({ stitch: 'tuft', slot: 1, wide: () => ball * 1.45, high: ball * 1.45, surface: (u, v) => pom(onBall(side, u, v, ball)) });
      }),
    ];
  },
  view: { az: 0, el: 1.12 },
};
