// The color answers (src/knit/data/answers.js) were measured on this wool: these shapes, hairs and shaders. When a test here
// fails, the picture changed. Then measure the answers again (src/knit/AUTHORING.md, "A new stitch", step 4), and write the new numbers
// here in the same commit. Without that, the colors of the app are not true.
import { createHash } from 'node:crypto';
import { expect, test } from 'bun:test';
import { shapeOf } from '../src/knit/build.js';
import { ANSWERS } from '../src/knit/data/answers.js';
import { MODULES } from '../src/knit/data/index.js';
import { LIMITS } from '../src/knit/engine/fabric.js';
import { fiberMap } from '../src/knit/engine/fiber-map.js';
import { fuzzMap } from '../src/knit/engine/fuzz-map.js';
import * as light from '../src/knit/engine/glsl-light.js';
import * as wool from '../src/knit/engine/glsl-wool.js';
import { LODS, fuzzMesh, hairMesh, tubeMesh } from '../src/knit/engine/mesh.js';
import { drawnLength, pointTable } from '../src/knit/engine/shape.js';
import { registry } from '../src/knit/schema.js';

const lib = registry(MODULES);
// One number for a list of numbers. It changes when one of them or their order changes, and not with the last digits of a computer.
const sum = (list) => list.reduce((a, x, i) => a + x * (1 + (i % 97) / 97), 0) / list.length;

// Each stitch: its table of points, and its yarn in radii. A new stitch gets a line here after its answers are measured.
const WOOL = {
  stockinette: [1.094, 18.1936], rib: [0.9309, 20.072], 'rib-1x1': [1.0446, 16.9477], garter: [1.0639, 17.2931],
  single: [1.9745, 47.9147], 'single-flat': [1.4611, 46.0569], 'half-double': [1.2416, 68.2202], double: [1.1794, 86.4091], granny: [0.7416, 74.4033],
  tuft: [0.5832, 7.6283], coil: [0.337, 1.4], bead: [0.3146, 2],
};

test('the shaders of the wool and of its light', () => {
  const text = [light, wool].flatMap((m) => Object.entries(m)).map(([name, code]) => `${name} ${code}`).sort().join('\n').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
  expect(createHash('sha256').update(text).digest('hex').slice(0, 12)).toBe('0b43f4fa8e29');
});
test('the pictures of the fibers', () => {
  expect(sum(fiberMap().data)).toBeCloseTo(239.84, 1);
  expect(sum(fuzzMap().data)).toBeCloseTo(195.54, 1);
});
test('the levels of detail and their meshes', () => {
  expect(LIMITS).toEqual([26, 10, 4]);
  const all = LODS.map((l) => sum([tubeMesh(40, l), fuzzMesh(40, l, 3), hairMesh(20, 4)].flatMap((m) => Object.values(m).flatMap((x) => (x?.length ? [...x] : [])))));
  expect(sum(all)).toBeCloseTo(463.518, 2);
});
test('the yarn of each stitch', () => {
  const now = Object.fromEntries([...lib.stitches.values()].filter((s) => s.id in WOOL).map((s) => { const shape = shapeOf(s); return [s.id, [sum(pointTable(shape, s.shade).data), drawnLength(shape)]]; }));
  for (const [id, [table, long]] of Object.entries(now)) {
    expect([id, table]).toEqual([id, expect.closeTo(WOOL[id][0], 3)]);
    expect([id, long]).toEqual([id, expect.closeTo(WOOL[id][1], 2)]);
  }
  expect(Object.keys(ANSWERS).filter((id) => !(id in WOOL))).toEqual([]);
});
