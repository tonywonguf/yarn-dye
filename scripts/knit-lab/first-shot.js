// The first picture of an item (src/knit/first.js) from the engine: 48 frames of gray wool, and a pass that says which yarn is
// at each place. It gives a canvas with three gray parts, one over the other, and how much of the square the item fills.
import { srgbToLinear, linearToSrgb } from '../../src/color.js';
import { SIDE } from '../../src/knit/first.js';
import { depthTexture, target, texture } from '../../src/knit/engine/gl.js';
import { OUT } from '../../src/knit/engine/stage.js';

// gray: the linear color of the wool in this picture. slots: the slots of the item.
export function firstShot({ ctx, stage, scene, cam, slots, gray }) {
  const { gl } = ctx;
  const w = gl.drawingBufferWidth;
  const k = w / SIDE; // so many pixels for one
  for (let i = 0; i < 48; i++) stage.stillFrame(scene, cam, i, {});
  stage.showStill(scene);
  const light = new Uint8Array(w * w * 4);
  gl.readPixels(0, 0, w, w, gl.RGBA, gl.UNSIGNED_BYTE, light);
  const t = target(ctx, texture(ctx, w, w, 'rgba16f'), depthTexture(ctx, w, w, true));
  stage.frame(scene, cam, { fb: t.fb, w, h: w, out: OUT.place, quality: { hair: 0 } });
  const place = new Float32Array(w * w * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  gl.readPixels(0, 0, w, w, gl.RGBA, gl.FLOAT, place);
  let yarn = 0;
  const part = slots.map((s) => (s.fixed ? 2 : Math.min(1, yarn++)));
  const sum = [0, 1, 2].map(() => new Float64Array(SIDE * SIDE));
  const box = [w, 0, w, 0];
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const wool = place[i + 3] > 0.5;
    if (wool) Object.assign(box, [Math.min(box[0], x), Math.max(box[1], x), Math.min(box[2], y), Math.max(box[3], y)]);
    sum[wool ? part[Math.round(place[i])] : 2][(SIDE - 1 - Math.floor(y / k)) * SIDE + Math.floor(x / k)] += srgbToLinear(light[i + 1] / 255) / (k * k);
  }
  const sheet = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE * 3 });
  const image = new ImageData(SIDE, SIDE * 3);
  sum.forEach((s, p) => s.forEach((v, i) => {
    const o = (p * SIDE * SIDE + i) * 4;
    // The paper part is light on paper of the app, so a white dot is the paper itself.
    const code = linearToSrgb(Math.min(1, p < 2 ? v / gray / 2 : v / scene.background[1]));
    image.data.set([code * 255, code * 255, code * 255, 255], o);
  }));
  sheet.getContext('2d').putImageData(image, 0, 0);
  const [bw, bh] = [box[1] - box[0], box[3] - box[2]];
  return { sheet, fill: [bw, bh].map((x) => +(x / Math.max(bw, bh)).toFixed(3)), side: +(Math.max(bw, bh) / w).toFixed(3) };
}
