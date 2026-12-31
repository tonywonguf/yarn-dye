import { describe, expect, test } from 'bun:test';
import { cameraView } from '../src/knit/engine/camera.js';
import { project } from '../src/knit/engine/vec.js';
import { pointAt } from '../src/knit/point.js';

const cam = { at: [0, 0, 0], dist: 40, az: 0.4, el: 0.3, fov: 0.42 };
const [W, H] = [400, 500];
// Where a place in cm is on the screen, by the matrix of the camera.
const onScreen = (p) => {
  const [x, y] = project(cameraView(cam, W, H).m, p);
  return [((x + 1) * W) / 2, ((1 - y) * H) / 2];
};
const group = (...points) => ({ dims: { w: 0.5, h: 0.4 }, packed: { center: new Float32Array(points.flat()) } });
const near = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

describe('the place under their finger', () => {
  test('is on the stitch that the user touches', () => {
    const groups = [group([0, 0, 0], [4, 1, 0]), group([-3, 2, 1])];
    for (const p of [[0, 0, 0], [4, 1, 0], [-3, 2, 1]]) expect(near(pointAt(groups, cam, W, H, ...onScreen(p)), p)).toBeLessThan(1e-3);
  });
  test('moves with the finger inside of a stitch, at the same depth', () => {
    const groups = [group([0, 0, 0])];
    const [x, y] = onScreen([0, 0, 0]);
    const p = pointAt(groups, cam, W, H, x + 2, y - 3);
    const [sx, sy] = onScreen(p);
    expect(sx - x).toBeCloseTo(2, 2);
    expect(sy - y).toBeCloseTo(-3, 2);
  });
  test('is the front one when two stitches lie behind each other', () => {
    const { eye } = cameraView(cam, W, H);
    const front = eye.map((v) => v * 0.2);
    for (const groups of [[group([0, 0, 0], front)], [group(front), group([0, 0, 0])]]) expect(near(pointAt(groups, cam, W, H, W / 2, H / 2), front)).toBeLessThan(1e-3);
    const above = { ...cam, el: 1.3 };
    const top = cameraView(above, W, H).eye.map((v) => v * 0.2);
    expect(near(pointAt([group([0, 0, 0], top)], above, W, H, W / 2, H / 2), top)).toBeLessThan(1e-3);
  });
  test('is right from each side, also when the picture does not show the middle of the item', () => {
    for (const [az, el, roll] of [[0.4, 0.3, 0], [2.5, 0.9, 0], [-1.8, -0.6, 0], [0.7, 0.8, 1.1], [-2.2, 1.2, -2.6]]) {
      const turned = { at: [2, -3, 1.5], dist: 30, az, el, roll, fov: 0.42 };
      const { m } = cameraView(turned, W, H);
      const all = [[0, 0, 0], [3, -5, 2], [4, 1, -1]];
      for (const p of all) {
        const [x, y] = project(m, p);
        const at = pointAt([group(...all)], turned, W, H, ((x + 1) * W) / 2, ((1 - y) * H) / 2);
        expect(near(at, p)).toBeLessThan(1e-3);
      }
    }
  });
  test('reaches one stitch and 3 pixels around the middle of a stitch, from each side', () => {
    for (const view of [cam, { ...cam, el: 1.4 }, { ...cam, roll: 1.5 }, { ...cam, roll: 3 }]) {
      const { m, px } = cameraView(view, W, H);
      const [x, y] = [W / 2, H / 2];
      const reach = (0.5 * px) / m[15] + 3; // 0.5 cm in pixels at this distance
      expect(reach).toBeGreaterThan(10);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const hit = (k) => pointAt([group([0, 0, 0])], view, W, H, x + dx * reach * k, y + dy * reach * k);
        expect(hit(0.98)).not.toBe(null);
        expect(hit(1.02)).toBe(null);
      }
    }
  });
  test('is nothing next to the item, and nothing behind them', () => {
    const { eye } = cameraView(cam, W, H);
    expect(pointAt([group([0, 0, 0])], cam, W, H, 10, 10)).toBe(null);
    expect(pointAt([group(eye.map((v) => v * 2))], cam, W, H, W / 2, H / 2)).toBe(null);
  });
});
