// The picture that moves. It has four samples in each pixel, so a yarn that is thinner than a few pixels stays a line and does
// not break into steps. It can have fewer pixels than the canvas: then it is made larger with a soft curve, so no square shows.
// The canvas itself always keeps its size, because a new size costs a frame, and that is the frame in which their finger starts.
import { bindTex, samples, target, texture } from './gl.js';

const SOFT = 4; // samples in one pixel
const LONG = 400; // ms: a mark that is older counts as done, so a fault in a graphics driver cannot stop the picture
// A mark costs half a ms in Safari. So while all goes well, only each fourth picture has one. When one of them is not done after
// 50 ms, the graphics card is late: then for one second each picture has a mark, and no more than two of them wait.
const [EVERY, LATE, SECOND] = [4, 50, 60];

// use(): the programs. frame(): draws the scene (stage.js). none: a vertex array without corners.
export function createLive(ctx, { use, frame, none, out }) {
  const { gl } = ctx;
  let it = null; // { w, h, many, color }
  let marks = []; // for some of the last pictures: { sync, at }. Has the graphics card made them?
  let made = 0;
  let close = 0; // so many pictures from now have a mark

  function drop() {
    if (it) it.all.forEach((x) => x.free());
    it = null;
  }
  function targets(w, h) {
    if (it?.w === w && it.h === h) return it;
    drop();
    const image = texture(ctx, w, h, 'srgb8');
    const color = target(ctx, image, null);
    const many = samples(ctx, w, h, SOFT);
    it = { w, h, many, color, image, all: [many, color, image] };
    return it;
  }
  // part: how many pixels it has, as a part of the canvas (1: as many as the canvas).
  function live(s, cam, { quality = {}, part = 1 } = {}) {
    const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight].map((x) => Math.max(1, Math.round(x * part)));
    const t = targets(w, h);
    const began = frame(s, cam, { quality, w, h, fb: t.many.fb, out });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.many.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.color.fb);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (!began) gl.flush();
    again();
    if (close-- > 0 || !(made++ % EVERY)) mark();
  }
  // All work until here is one picture for behind().
  function mark() {
    marks.push({ sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), at: performance.now() });
    gl.flush();
  }
  // The last picture that moved, on the canvas one more time (under the still one, while that comes in).
  function again() {
    if (!it) return;
    const { p, u } = use().grow;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(p);
    gl.uniform2f(u.uSize, it.w, it.h);
    bindTex(ctx, 0, it.image, u.uImg);
    gl.bindVertexArray(none);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
  }
  // Does the graphics card have more than `most` pictures to make? One more would only wait there, behind their finger.
  function behind(most) {
    const now = performance.now();
    marks = marks.filter(({ sync, at }) => {
      if (now - at < LONG && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
      gl.deleteSync(sync);
      return false;
    });
    const late = marks.length > 0 && now - marks[0].at > LATE;
    if (late) close = SECOND;
    return late || marks.length > most;
  }
  return { live, again, mark, behind };
}
