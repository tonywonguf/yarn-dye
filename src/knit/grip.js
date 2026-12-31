// How an item turns in their hand, as plain numbers. A toy that stands turns around its upright axis, like on a turntable. An item
// that lies on the paper has its middle on that axis, so a finger there could only spin it in its place. It turns like a ball
// that the user holds, in each direction, and the paper goes with it.
// A view is { az, el, roll }: around, up, and the turn of the picture itself. Its frame is three directions of the item in cm:
// to the right of the picture, up in it, and out of it to their eye.
import { add, clamp, cross, dot, mul, norm } from './engine/vec.js';

export function frameOf({ az, el, roll = 0 }) {
  const [ca, sa, ce, se, cr, sr] = [az, el, roll].flatMap((x) => [Math.cos(x), Math.sin(x)]);
  const dir = [sa * ce, se, ca * ce];
  const right = [ca, 0, -sa];
  const up = cross(dir, right);
  return [add(mul(right, cr), mul(up, sr)), add(mul(up, cr), mul(right, -sr)), dir];
}
export function viewOf([right, , dir]) {
  const el = Math.asin(clamp(dir[1], -1, 1));
  const az = Math.atan2(dir[0], dir[2]);
  const [r0, u0] = frameOf({ az, el });
  return { az, el, roll: Math.atan2(dot(right, u0), dot(right, r0)) };
}
// All three directions turned around an axis. w: the axis, as long as the angle in radians.
export function spin(frame, w) {
  const a = Math.hypot(...w);
  if (a < 1e-12) return frame;
  const k = mul(w, 1 / a);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return frame.map((v) => add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c))));
}
// The turn from frame a to frame b, as spin() takes it. It is the shortest one.
export function between(a, b) {
  const m = (i, j) => b[0][i] * a[0][j] + b[1][i] * a[1][j] + b[2][i] * a[2][j];
  const w = [m(2, 1) - m(1, 2), m(0, 2) - m(2, 0), m(1, 0) - m(0, 1)];
  const s = Math.hypot(...w) / 2;
  const angle = Math.atan2(s, (m(0, 0) + m(1, 1) + m(2, 2) - 1) / 2);
  return s < 1e-9 ? [0, angle > 1 ? angle : 0, 0] : mul(w, angle / s / 2);
}
// How much of the turn from a to b is around the upright axis: the light of the room goes with it.
export function around(a, b) {
  const m = (i, j) => b[0][i] * a[0][j] + b[1][i] * a[1][j] + b[2][i] * a[2][j];
  return 2 * Math.atan2(m(0, 2) - m(2, 0), 1 + m(0, 0) + m(1, 1) + m(2, 2));
}

// A ball in the hand: x, y (cm from its middle, y up) is a place on its front. Next to the ball it goes on as a soft slope, so a
// finger that leaves the ball still turns it.
const onBall = (x, y, r) => {
  const d = x * x + y * y;
  return norm([x, y, d < (r * r) / 2 ? Math.sqrt(r * r - d) : (r * r) / 2 / Math.sqrt(d)]);
};
// The frame after a finger went from a to b on a ball with the radius r. low: the least height of the view.
export function roll(frame, a, b, r, low) {
  const [u, v] = [onBall(...a, r), onBall(...b, r)];
  const n = cross(v, u); // the item goes with the finger, so the eye goes the other way
  const s = Math.hypot(...n);
  if (s < 1e-9) return frame;
  const w = mul(n, Math.atan2(s, dot(u, v)) / s);
  return lift(spin(frame, add(add(mul(frame[0], w[0]), mul(frame[1], w[1])), mul(frame[2], w[2]))), low);
}
export function lift(frame, low) {
  if (frame[2][1] >= Math.sin(low)) return frame;
  return frameOf({ ...viewOf(frame), el: low });
}
