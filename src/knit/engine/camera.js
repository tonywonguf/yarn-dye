// The matrices of the camera and of the light.
import { add, cross, lookAt, matMul, mul, norm, ortho, perspective } from './vec.js';

// Camera: { at, dist, az, el, roll, fov (radians) } -> matrices. shiftX, shiftY: the whole picture goes to the side, as parts
// of half its size. lens: a shift of the eye in cm (depth of field).
// px: pixels for 1 cm that is 1 cm away from the eye. cm: pixels for 1 cm at the middle of the item.
// Or a camera from outside, for example one that fits a photo: { projection, view (4 x 4, by columns), eye, at, dist, fov }.
export function cameraView(cam, w, h, lens = [0, 0], shift = [0, 0]) {
  if (cam.projection) {
    const P = Float32Array.from(cam.projection);
    P[8] += (shift[0] * 2) / w;
    P[9] += (shift[1] * 2) / h;
    const back = add(cam.eye, mul(cam.at, -1));
    const px = (h * P[5]) / 2;
    return { m: matMul(P, cam.view), eye: cam.eye, dir: norm(back), px, cm: px / Math.hypot(...back), scale: Math.max(P[0], P[5]) };
  }
  const ce = Math.cos(cam.el);
  const dir = [Math.sin(cam.az) * ce, Math.sin(cam.el), Math.cos(cam.az) * ce];
  let eye = add(cam.at, mul(dir, cam.dist));
  let right = norm(cross([0, 1, 0], dir));
  let up = cross(dir, right);
  if (cam.roll) {
    const [c, s] = [Math.cos(cam.roll), Math.sin(cam.roll)];
    [right, up] = [add(mul(right, c), mul(up, s)), add(mul(up, c), mul(right, -s))];
  }
  eye = add(eye, add(mul(right, lens[0]), mul(up, lens[1])));
  const near = Math.max(0.2, cam.dist * 0.04);
  const P = perspective(cam.fov, w / h, near, cam.dist * 4 + 200);
  P[8] += (shift[0] * 2) / w + (cam.shiftX || 0);
  P[9] += (shift[1] * 2) / h + (cam.shiftY || 0);
  const m = matMul(P, lookAt(eye, cam.at, up)); // the same up for each place of the lens, or a view from above would turn
  const f = 1 / Math.tan(cam.fov / 2);
  const px = (h * f) / 2;
  return { m, eye, dir, right, up, px, cm: px / cam.dist, scale: f * Math.max(1, h / w) };
}

// The camera that shows all of an item with a margin. view: { az, el }. balls: the points of the item, as arrays of x, y, z.
// aspect: width / height of the picture. pad: how far the yarn goes out of its points (cm).
export function fitCamera(view, balls, aspect, { fov = 0.42, margin = 0.07, pad = 0.4 } = {}) {
  const ce = Math.cos(view.el);
  const dir = [Math.sin(view.az) * ce, Math.sin(view.el), Math.cos(view.az) * ce];
  const right = norm(cross([0, 1, 0], dir));
  const up = cross(dir, right);
  const ty = Math.tan(fov / 2) * (1 - margin * 2);
  const tx = ty * aspect;
  // For each side of the picture, how far away the eye must be so that no point is behind it.
  const far = [-1e9, -1e9, -1e9, -1e9];
  for (const b of balls) for (let i = 0; i < b.length; i += 3) {
    const [x, y, z] = [right, up, dir].map((e) => e[0] * b[i] + e[1] * b[i + 1] + e[2] * b[i + 2]);
    [x / tx, -x / tx, y / ty, -y / ty].forEach((v, k) => { if (z + v > far[k]) far[k] = z + v; });
  }
  const [x, y] = [((far[0] - far[1]) / 2) * tx, ((far[2] - far[3]) / 2) * ty];
  const eye = Math.max((far[0] + far[1]) / 2 + pad / tx, (far[2] + far[3]) / 2 + pad / ty); // along dir, from 0
  let mid = 0;
  let n = 0;
  for (const b of balls) for (let i = 0; i < b.length; i += 3) { mid += dir[0] * b[i] + dir[1] * b[i + 1] + dir[2] * b[i + 2]; n++; }
  mid /= n || 1;
  return { ...view, fov, at: add(add(mul(right, x), mul(up, y)), mul(dir, mid)), dist: eye - mid };
}

// The matrix of a light from a direction, around a ball, and how deep its picture is (cm).
export function lightMatrix(dir, c, radius, wide) {
  const up = Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const far = wide * 2 + 20;
  return { m: matMul(ortho(radius, radius, 0.1, far), lookAt(add(c, mul(dir, wide + 10)), c, up)), deep: far - 0.1 };
}
