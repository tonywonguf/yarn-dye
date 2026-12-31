// The still mode: when nothing moves, many frames with other places of the light, the lens and the sky become one
// picture. Each frame is simple; the mean of them has soft shadows and true contact light.
import { cameraView, lightMatrix } from './camera.js';
import { bindTex, depthTexture, target, texture } from './gl.js';
import { add, cross, mul, norm } from './vec.js';

// Even points in a square, for the sky, the light, the lens and the pixel of each frame. Each of them goes through the same
// points in another order, so no two of them go together, and each has an even set after ROUND frames.
const ROUND = 48;
function spread(n, step) {
  const i = Math.floor(n / ROUND) * ROUND + ((n * step + (step >> 1)) % ROUND) + 1;
  return [(i * 0.7548776662466927) % 1, (i * 0.5698402909980532) % 1];
}

const LENS = 0.2; // cm: how far the eye moves for the soft far parts of a picture
// core: the parts of the stage that draw one frame. use(): its programs.
export function createStill(ctx, { use, setup, shadowBall, drawShadow, drawFloor, paint, none }) {
  const { gl } = ctx;
  let still = null; // one frame, the mean of all frames, and the depth; made at the first use

  function drop() {
    if (still) still.all.forEach((x) => x.free());
    still = null;
  }
  function targets(w, h) {
    if (still && still.w === w && still.h === h) return still;
    drop();
    const [one, sum] = [0, 1].map(() => texture(ctx, w, h, 'rgba16f'));
    const d = depthTexture(ctx, w, h, true);
    const t = [target(ctx, one, d), target(ctx, sum, null)];
    still = { w, h, one, sum, t, all: [...t, one, sum, d], ok: t.every((x) => x.ok) };
    return still;
  }
  // Add one frame to the still. n: its number, from 0. It does not show: see showStill.
  function stillFrame(s, cam, n, { w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, lens = LENS, focus = 0, quality = {} } = {}) {
    const S = targets(w, h);
    if (!ctx.half || !S.ok) return false;
    setup();
    const [[g, h2], [e, f], [a, b], [c, d]] = [1, 5, 7, 11].map((step) => spread(n, step));
    const r = Math.sqrt(a) * Math.min(lens, cam.dist * 0.009);
    // focus: how far from the eye the picture is sharp, in cm (0: at the middle of the view).
    const back = focus && cam.dist - focus;
    const sharp = back ? { ...cam, at: add(cam.at, mul(cameraView(cam, w, h).dir, back)), dist: focus } : cam;
    const view = cameraView(sharp, w, h, [r * Math.cos(b * 6.2832), r * Math.sin(b * 6.2832)], [c - 0.5, d - 0.5]);
    const key = norm(s.light.dir);
    const side = norm(cross(Math.abs(key[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], key));
    const rr = Math.sqrt(e) * s.light.size;
    const k2 = norm(add(key, add(mul(side, rr * Math.cos(f * 6.2832)), mul(cross(key, side), rr * Math.sin(f * 6.2832)))));
    const y = 1 - 2 * g;
    const q = Math.sqrt(1 - y * y);
    const dome = [q * Math.cos(h2 * 6.2832), y, q * Math.sin(h2 * 6.2832)];
    const b0 = shadowBall(s, cam);
    const L = { key: k2, dome, radius: b0.r, out: 1, seed: ((n * 0.6180339887) % 1) * 0.93 + 0.031, ...lightMatrix(k2, b0.c, b0.r, s.ball.r), domeM: lightMatrix(dome, b0.c, b0.r, s.ball.r).m };
    drawShadow(0, L.m, s, b0, 1, k2);
    drawShadow(1, L.domeM, s, b0, 1, dome);
    drawFloor(s, L, b0);
    // The eye moves less than a hair, so all frames share one list of cells.
    if (!n) for (const x of s.batches) x.cull({ ...view, bias: quality.bias || 0 });
    paint(s, view, L, S.t[0].fb, w, h, 2, quality.bias);
    // The new frame has the weight 1 / (n + 1), and all frames before it have the rest.
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, 1 / (n + 1));
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    pass(use().copy, S.t[1], S.one);
    gl.disable(gl.BLEND);
    return true;
  }
  function pass(p, t, image, more) {
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
    gl.viewport(0, 0, t ? t.w : gl.drawingBufferWidth, t ? t.h : gl.drawingBufferHeight);
    gl.useProgram(p.p);
    bindTex(ctx, 0, image, p.u.uImg);
    if (more) more(p.u);
    gl.bindVertexArray(none);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
  }
  // The still picture on the canvas. The light is already in it, so the exposure is 1. The lamp is not: another lamp needs only
  // this pass. mix: over the live picture.
  function showStill(s, mix = 1, to = null) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    pass(use().show, to, still.sum, (u) => (gl.uniform1f(u.uExposure, 1), gl.uniform1i(u.uOut, 0), gl.uniformMatrix3fv(u.uLamp, false, s.lamp.m), gl.uniform1f(u.uMix, mix)));
    gl.disable(gl.BLEND);
  }
  // A still of any size as pixels (RGBA, the first row is the lowest one).
  function picture(s, cam, w, h, frames) {
    for (let i = 0; i < frames; i++) if (!stillFrame(s, cam, i, { w, h })) return null;
    const color = texture(ctx, w, h, 'rgba8');
    const t = target(ctx, color, null);
    showStill(s, 1, t);
    const px = new Uint8ClampedArray(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    t.free();
    color.free();
    return px;
  }

  return { stillFrame, showStill, picture, dropStill: drop };
}
