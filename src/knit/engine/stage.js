// The stage: camera, light, shadow, paper and wool. It draws batches of stitches and knows nothing of items or fibers.
// All sizes are in cm. The light is data: { dir, size (how soft), key, sky, ground (linear light), exposure, live (how much
// more of it the fast picture gets, so it is as bright as the still one) }.
import { linearToSrgb } from '../../color.js';
import { answerAt } from '../answer.js';
import { inLamp } from '../light.js';
import { untone } from './tone.js';
import { cameraView, lightMatrix } from './camera.js';
import { FULL_VS, bindTex, depthTexture, programs, target, texture } from './gl.js';
import { COPY_FS, FLOOR_FS, GROUND_FS, GROUND_VS, GROW_FS, SHOW_FS, SOFTEN_FS } from './glsl-stage.js';
import { DEPTH_FS, FUZZ_FS, FUZZ_VS, HAIR_FS, HAIR_VS, TUBE_FS, TUBE_VS } from './glsl-wool.js';
import { createFloor } from './floor.js';
import { createLive } from './live.js';
import { createStill } from './still.js';
import { norm } from './vec.js';

const UNIT = { cells: 0, dye: 1, fiber: 2, key: 3, dome: 4, shape: 5, floor: 6 };
export const OUT = { screen: 0, light: 1, dye: 2, depth: 3, place: 4, film: 5 };

// hairs: { fiber, fuzz } from fiberMap() and fuzzMap().
export function createStage(ctx, hairs, { shadow = 1536 } = {}) {
  const { gl } = ctx;
  const start = programs(ctx, {
    tubes: [TUBE_VS, TUBE_FS], fuzz: [FUZZ_VS, FUZZ_FS], hairs: [HAIR_VS, HAIR_FS], depth: [TUBE_VS, DEPTH_FS], ground: [GROUND_VS, GROUND_FS],
    look: [FULL_VS, FLOOR_FS], soften: [FULL_VS, SOFTEN_FS], show: [FULL_VS, SHOW_FS], copy: [FULL_VS, COPY_FS], grow: [FULL_VS, GROW_FS],
  });
  let use = null; // the programs, when they are ready
  const none = gl.createVertexArray();
  const [fiber, fuzz] = [hairs.fiber, hairs.fuzz].map((m) => texture(ctx, m.size, m.size, 'rgba8', m.data, { repeat: true, mips: true }));
  // Two depth pictures: what the main light sees, and what one direction of the sky sees.
  const maps = [0, 1].map(() => {
    const d = depthTexture(ctx, shadow, shadow);
    return { d, t: target(ctx, null, d) };
  });
  const floor = createFloor(ctx, none);
  const gains = new Float32Array(16);
  let cast = null; // what the depth picture of the light shows now: it is made again only when something in it moved

  function source(p, b) {
    const { u } = p;
    for (const [name, size] of [['uYarn', 4], ['uSkein', 4], ['uHair', 4], ['uSheen', 4], ['uBody', 4], ['uOther', 1]]) if (u[name]) gl[`uniform${size}fv`](u[name], b.look[name]);
    bindTex(ctx, UNIT.cells, b.cells, u.uCells);
    bindTex(ctx, UNIT.shape, b.table.tex, u.uShape);
    gl.uniform3f(u.uDim, b.dims.w, b.dims.h, b.dims.r);
    gl.uniform1i(u.uCellW, b.texW);
    gl.uniform1f(u.uPoints, b.table.points);
    if (u.uFree) gl.uniform1f(u.uFree, b.table.free ? 1 : 0);
    if (u.uFill) gl.uniform1f(u.uFill, b.stuffed ? 1 : 0);
  }

  // k: which of the two pictures. m: the matrix of the light. bias: how much simpler its stitches are.
  function drawShadow(k, m, s, ball, bias, dir) {
    cast = null;
    const { t } = maps[k];
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    gl.viewport(0, 0, t.w, t.h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const p = use.depth;
    gl.useProgram(p.p);
    gl.uniformMatrix4fv(p.u.uVP, false, m);
    gl.uniform1f(p.u.uBump, 0);
    gl.uniform4f(p.u.uFrom, ...dir, 0);
    for (const b of s.batches) {
      source(p, b);
      b.light(ball, ball.r >= s.ball.r, shadow / 2 / ball.r, bias, b.closed ? dir : null);
      b.draw('light');
    }
  }

  function drawFloor(s, L, ball) {
    if (s.ground) floor.make(use, { maps: maps.map((x) => x.d), m: [L.m, L.domeM || L.m], deep: L.deep, key: L.key, ball, y: s.ground.y, wide: s.ground.soft });
  }

  function lights(p, s, L) {
    const { u } = p;
    const l = s.light;
    gl.uniform1f(u.uExposure, l.exposure * (L.dome ? 1 : l.live));
    gl.uniform1i(u.uOut, L.out || 0);
    gl.uniform1f(u.uSplit, s.split * L.wide);
    gl.uniformMatrix3fv(u.uLamp, false, s.lamp.m);
    gl.uniform3fv(u.uKeyCol, l.key);
    gl.uniform3fv(u.uSkyCol, l.sky);
    gl.uniform3fv(u.uGroundCol, l.ground);
    gl.uniform3fv(u.uKeyDir, L.key);
    gl.uniform3fv(u.uDomeDir, L.dome || [0, 1, 0]);
    gl.uniform1f(u.uStill, L.dome ? 1 : 0);
    gl.uniform1f(u.uSoft, 0.03 / L.radius);
    gl.uniform1f(u.uDeep, L.deep);
    bindTex(ctx, UNIT.key, maps[0].d, u.uKeyMap);
    bindTex(ctx, UNIT.dome, maps[1].d, u.uDomeMap);
    gl.uniformMatrix4fv(u.uKeyM, false, L.m);
    gl.uniformMatrix4fv(u.uDomeM, false, L.domeM || L.m);
  }

  function drawGround(s, view, L) {
    const g = s.ground;
    const { p, u } = use.ground;
    gl.useProgram(p);
    gl.bindVertexArray(none);
    gl.uniformMatrix4fv(u.uVP, false, view.m);
    lights(use.ground, s, L);
    gl.uniform4f(u.uGround, s.ball.c[0], g.y, s.ball.c[2], 400);
    gl.uniform3fv(u.uPaper, g.paper);
    gl.uniform3fv(u.uShade, g.shade);
    bindTex(ctx, UNIT.floor, floor.map, u.uFloor);
    gl.uniform4fv(u.uSpot, floor.spot);
    gl.uniform4f(u.uBlob, s.ball.c[0], s.ball.c[2], s.ball.r, s.ball.r);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // hair 2: all hairs. 1: only the skins that lie close. 0: none.
  function drawWool(s, view, L, hair, bias) {
    for (const set of ['tubes', 'fuzz', 'hairs'].slice(0, hair + 1)) {
      const p = use[set];
      const { u } = p;
      gl.useProgram(p.p);
      if (set !== 'tubes') {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniform1f(u.uPx, 1 / view.px);
        gl.uniform1f(u.uSeed, L.seed || 0);
        gl.uniform1f(u.uFine, L.seed ? 0.62 : 1.25); // the frames of a still move by parts of a pixel, so a hair can be thinner there
      } else gl.uniform1f(u.uBump, 1);
      gl.uniformMatrix4fv(u.uVP, false, view.m);
      gl.uniform3fv(u.uEye, view.eye);
      if (u.uFrom) gl.uniform4f(u.uFrom, ...view.eye, 1);
      lights(p, s, L);
      for (const b of s.batches) {
        source(p, b);
        bindTex(ctx, UNIT.dye, b.dye, u.uDye);
        bindTex(ctx, UNIT.fiber, set === 'fuzz' ? fuzz : fiber, u.uFiber);
        const answer = L.dome ? b.answer.still : hair ? b.answer.live : b.answer.bare;
        b.draw(set, u.uMany, (k) => gl.uniform1fv(u.uAnswer, answerAt(answer, view.cm * 2 * b.dims.r, k, bias, gains)));
      }
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  const setup = () => {
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
  };
  // The ball that the depth pictures cover: the item, or the part that the camera sees when it is close.
  function shadowBall(s, cam) {
    const seen = cam.dist * Math.tan(cam.fov / 2) * 2.2;
    return seen < s.ball.r ? { c: cam.at, r: seen } : { c: s.ball.c, r: s.ball.r };
  }

  // scene: { batches, light, ground, ball: { c, r }, background }. ground or background null: nothing behind the item (alpha 0).
  // One picture to the canvas, or to fb. quality: { bias (level shift), hair, cast (level shift of the shadow), few (loose hairs
  // only at the edges) }. It gives true when the graphics card has work already: the shadows, while this program still chooses
  // the stitches. In Safari on a Mac, one frame in twenty is 3 ms later without this.
  function frame(s, cam, { quality = {}, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, fb = null, out = 0 } = {}) {
    setup();
    const view = cameraView(cam, w, h);
    const b0 = shadowBall(s, cam);
    const L = { key: norm(s.light.dir), radius: b0.r, out, ...lightMatrix(norm(s.light.dir), b0.c, b0.r, s.ball.r) };
    const now = [...L.m, ...s.batches];
    const moved = !cast || cast.length !== now.length || now.some((x, i) => x !== cast[i]);
    if (moved) {
      drawShadow(0, L.m, s, b0, quality.cast ?? 1, L.key);
      drawFloor(s, L, b0);
      gl.flush();
      cast = now;
    }
    for (const b of s.batches) b.cull({ ...view, bias: quality.bias || 0, few: quality.few });
    paint(s, view, L, fb, w, h, quality.hair, quality.bias);
    return moved;
  }
  // s.split: left of this part of the picture the wool has its second colors (-1: nowhere).
  function paint(s, view, light, fb, w, h, hair = 2, bias = 0) {
    const L = { ...light, wide: w };
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, w, h);
    const whole = L.out < 2 || L.out === OUT.film;
    const paper = s.background && (L.out === OUT.light ? untone(s.background) : inLamp(s.lamp, s.background));
    const bg = !paper || !whole ? [0, 0, 0, 0] : [...(L.out ? paper : paper.map(linearToSrgb)), 1];
    gl.clearColor(...bg);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (s.ground && whole) drawGround(s, view, L);
    drawWool(s, view, L, hair, bias);
  }

  // Are the shaders ready? wait: stay here until they are.
  const ready = (wait = false) => !!(use ||= start(wait) || null);
  return { ready, frame, ...createLive(ctx, { use: () => use, frame, none, out: OUT.film }), ...createStill(ctx, { use: () => use, setup, shadowBall, drawShadow, drawFloor, paint, none }) };
}
