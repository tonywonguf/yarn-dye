// A recipe that the user opens again must show the same item in the same yarn. So the places here are fixed: a new number changes
// items that the user knows (src/knit). Change them only when the look has to change.
import { describe, expect, test } from 'bun:test';
import { MODULES } from '../src/knit/data/index.js';
import { linearHex } from '../src/knit/dye.js';
import { blendFiber, spun } from '../src/knit/look.js';
import { answerWish } from '../src/knit/prepare.js';
import { rawAt } from '../src/knit/raw.js';
import { registry } from '../src/knit/schema.js';

const lib = registry(MODULES);
const WOOL = blendFiber(lib.fibers, [{ id: 'wool', pct: 100 }]);
const GRAY = { base: '#5C6067', share: 0.4 };
const KNOTS = { every: 5, long: 0.4, colors: [{ hex: '#FFFFFF', keep: 0 }, { hex: '#202020', keep: 0.9 }] };

describe('the bare yarn', () => {
  const places = (fiber) => [0, 1].flatMap((ply) => { const at = rawAt(fiber, 11); return [0.4, 3.1, 7.7, 12.9].map((s) => +at(s, ply).base[0].toFixed(4)); });
  test('streaks of heather', () => expect(places(spun(WOOL, { heather: GRAY }))).toEqual([0.5999, 0.6663, 0.5177, 0.5813, 0.4232, 0.547, 0.5618, 0.5107]));
  test('a share above one half has streaks that are as wide as the rest allows', () => expect(places(spun(WOOL, { heather: { ...GRAY, share: 0.8 } }))).toEqual([0.2819, 0.3151, 0.2408, 0.2726, 0.1935, 0.2555, 0.2628, 0.2373]));
  test('knots of tweed: the first five, each with its start, its end and the least dye that it holds', () => {
    const at = rawAt(spun(WOOL, { flecks: KNOTS }), 11);
    const found = [];
    for (let i = 0; i < 2500; i++) {
      const [s, own] = [i / 100, at(i / 100, 1)];
      if (own.keep === WOOL.keep) continue;
      const last = found.at(-1);
      if (last && s - last[1] < 0.02) { last[1] = s; last[2] = +Math.min(last[2], own.keep).toFixed(3); } else found.push([s, s, +own.keep.toFixed(3)]);
    }
    expect(found).toEqual([[1.2, 1.62, 0], [8.4, 8.76, 0], [13.61, 13.98, 0.9], [16.3, 16.74, 0], [20.4, 20.91, 0.9]]);
  });
});

// Each item: how many cells of each stitch, one number for all of their places, normals and yarn, and the middle and the size
// of the item. One stitch that moves changes the number.
const ITEMS = [
  ['beanie', {}, [['stockinette', 5768, 340.3232], ['rib', 3720, 211.609179], ['stockinette', 120, 316.513764], ['tuft', 3750, 513.203167]], [-0.112, 2.459, -12.649, 17.52]],
  ['animal', {}, [['single', 4182, 478.621319], ['single', 3156, 643.043724], ['bead', 3, 0.109356878], ['coil', 18, 0.694285598]], [-0.008, 11.621, 0.277, 16.008]],
  ['socks', {}, [['rib', 1560, 150.286517], ['stockinette', 9040, 364.364714]], [2.765, 1.376, -6.741, 21.377]],
  ['sweater', {}, [['rib', 1584, 984.080544], ['stockinette', 12312, 2382.14161]], [-0.775, 1.511, 7.107, 52.282]],
  ['blanket', {}, [['granny', 7200, 436.573822], ['double', 430, 721.626488]], [0.002, 3.315, 0.08, 40.181]],
  ['shawl', {}, [['half-double', 6820, 629.84592], ['double', 280, 664.287584]], [11.973, 4.121, 13.123, 44.88]],
  ['swatch-knit', {}, [['stockinette', 2352, 154.028972]], [0.013, 0.545, -0.009, 12.483]],
  ['swatch-knit', { worked: 'round' }, [['stockinette', 2352, 153.90557]], [-0.006, 0.513, -0.028, 8.876]],
  ['swatch-crochet', {}, [['stockinette', 148, 231.184119], ['single-flat', 1360, 153.953263]], [-0.028, 0.504, -0.025, 12.625]],
  ['swatch-crochet', { worked: 'round' }, [['stockinette', 80, 94.0135926], ['single', 1440, 177.710045]], [0.005, 0.521, -0.028, 8.886]],
];
// The color of the yarn at three places of a tonal skein.
const SPOTS = [[40, 82, 87, 255], [99, 92, 56, 255], [59, 86, 62, 255]];

const sum = (list) => list.reduce((a, x, i) => a + x * (1 + (i % 101) / 101), 0) / list.length;
const skein = (style, seed, ...hex) => ({ yarn: 'merino-dk', style, seed, parts: hex.map((color) => ({ share: 1 / hex.length, color })) });
const made = (item, choice) => answerWish(lib, { item, choice, skeins: [skein('tonal', 3, '#B5532E', '#2F5D62'), skein('solid', 4, '#E8DCC8')] });

test.each(ITEMS)('%s %p', (id, choice, stitches, middle) => {
  const { groups, ball } = made(id, choice);
  expect(groups.map((g) => [g.stitch, g.packed.n])).toEqual(stitches.map((x) => x.slice(0, 2)));
  groups.forEach((g, i) => expect(sum(g.packed.data) / stitches[i][2]).toBeCloseTo(1, 7));
  [...ball.c, ball.r].forEach((x, i) => expect(x).toBeCloseTo(middle[i], 2));
});
test('the knots of a tweed skein', () => {
  const { picture } = answerWish(lib, { item: 'swatch-knit', skeins: [{ yarn: 'tweed', style: 'solid', seed: 3, parts: [{ share: 1, color: '#B5532E' }] }] });
  const [light, dark] = [[], []];
  for (let i = 0; i < picture.data.length; i += 4 * 61) {
    if (picture.data[i] > 235) light.push(i / 4);
    if (picture.data[i] < 60) dark.push(i / 4);
  }
  expect([light.length, light.slice(0, 5)]).toEqual([21, [1342, 5795, 13481, 35746, 38369]]);
  expect([dark.length, dark.slice(0, 5)]).toEqual([13, [2806, 31537, 87535, 90646, 99003]]);
});
test('the spots of a tonal skein', () => {
  const { picture } = made('swatch-knit');
  SPOTS.forEach((rgb, i) => rgb.forEach((x, c) => expect(Math.abs(picture.data[[1000, 30000, 77777][i] * 4 + c] - x)).toBeLessThan(2)));
});
