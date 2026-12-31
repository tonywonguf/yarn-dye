// Which place of the item is under their finger.
import { cameraView } from './engine/camera.js';
import { invert, project } from './engine/vec.js';

// groups: the stitches of the item (build.js). cam: from orbit.js. x, y: a point of a picture of w x h. It gives a place in cm,
// or null next to the item. more: how many pixels next to a stitch still count.
export function pointAt(groups, cam, w, h, x, y, more = 3) {
  const { m, px } = cameraView(cam, w, h);
  let best = null; // the stitch that is closest to them
  for (const g of groups) {
    const c = g.packed.center;
    const near = Math.max(g.dims.w, g.dims.h);
    for (let i = 0; i < c.length; i += 3) {
      const d = m[3] * c[i] + m[7] * c[i + 1] + m[11] * c[i + 2] + m[15];
      if (d <= 0 || (best && d > best.d)) continue;
      const reach = (near * px) / d + more; // the same from each side of the item
      const sx = ((m[0] * c[i] + m[4] * c[i + 1] + m[8] * c[i + 2] + m[12]) / d + 1) * w * 0.5;
      const sy = (1 - (m[1] * c[i] + m[5] * c[i + 1] + m[9] * c[i + 2] + m[13]) / d) * h * 0.5;
      if (Math.abs(sx - x) < reach && Math.abs(sy - y) < reach) best = { d, p: [c[i], c[i + 1], c[i + 2]] };
    }
  }
  // The point of the line under the finger that is as deep as this stitch.
  return best && project(invert(m), [(x / w) * 2 - 1, 1 - (y / h) * 2, project(m, best.p)[2]]);
}
