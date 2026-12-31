// The shadow on the paper. The paper is flat, so its shadow is made once from above in a small texture and gets its soft
// edge there. The picture only reads it: it has no grain, and it costs nothing while the light stands still. Red is the main
// light, green one direction of the sky (only for the frames of a still).
import { bindTex, target, texture } from './gl.js';

const SIZE = 256;

// use: { look, soften } (programs), after they are ready.
export function createFloor(ctx, none) {
  const { gl } = ctx;
  const t = [0, 1].map(() => target(ctx, texture(ctx, SIZE, SIZE, 'rgba8'), null));
  const it = { map: t[0].color, spot: [0, 0, 1, 0] }; // spot: the middle of the square (x, z), its half width, its height

  function pass(p, to, set) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.viewport(0, 0, SIZE, SIZE);
    gl.useProgram(p.p);
    set(p.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // maps: the depth pictures of the light and of the sky, m: their matrices, deep: their depth. key: the direction of the
  // light. ball: what they cover. y: the height of the paper. wide: how soft the edge is, in cm.
  it.make = ({ look, soften }, { maps, m, deep, key, ball, y, wide }) => {
    const far = (ball.c[1] - y) / key[1] / 2; // the square covers the item and its shadow
    it.spot = [ball.c[0] - key[0] * far, ball.c[2] - key[2] * far, ball.r * 1.4 + Math.hypot(key[0], key[2]) * Math.abs(far), y];
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(none);
    pass(look, t[0], (u) => {
      bindTex(ctx, 3, maps[0], u.uKeyMap);
      bindTex(ctx, 4, maps[1], u.uDomeMap);
      gl.uniformMatrix4fv(u.uKeyM, false, m[0]);
      gl.uniformMatrix4fv(u.uDomeM, false, m[1]);
      gl.uniform1f(u.uDeep, deep);
      gl.uniform4fv(u.uSpot, it.spot);
    });
    const step = wide / (2 * it.spot[2]) / 12; // 25 reads over the full width
    for (const [from, to, d] of [[0, 1, [step, 0]], [1, 0, [0, step]]])
      pass(soften, t[to], (u) => {
        bindTex(ctx, 0, t[from].color, u.uImg);
        gl.uniform2fv(u.uDir, d);
      });
    gl.enable(gl.DEPTH_TEST);
  };
  return it;
}
