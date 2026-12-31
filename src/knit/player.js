// The one loop of the preview. It decides when to draw, and how sharp. While something moves it draws the fast picture. When
// all is at rest it adds the frames of the still picture, shows it with a short cross-fade, and then draws nothing.
import PAPER from './data/paper.js';
import { fitCamera } from './engine/camera.js';
import { createContext, dispose, isSoft } from './engine/gl.js';
import { createStage } from './engine/stage.js';
import { linearHex } from './dye.js';
import { attachHands } from './hands.js';
import { TURN, aim, lampOf } from './light.js';
import { createOrbit } from './orbit.js';
import { createPace } from './pace.js';
import { pointAt } from './point.js';
import { placeOf, showItem } from './show.js';

const SHARP = 3; // pixels of the canvas for one point of the screen, at most
// Pixels, at most: of the canvas with the still picture, and of the picture that moves. Together they need 60 MB on the graphics card.
const MOST = { still: 1.31e6, moving: 5.2e5 };
const FRAMES = 48; // of a still picture
const CALM = 70; // ms at rest before the still picture starts
const SLOW = 90; // ms for one frame of a still picture: then the 48 of them take too long, and the moving picture stays
const CARD = { antialias: false, failIfMajorPerformanceCaveat: true };
const FADE = 180; // ms from the fast picture to the still one
const GRAY = '#777777'; // L* 50: a neutral ground, so no color next to the wool changes how the user sees it
const learned = {}; // for each item: the level that this phone had last time

// The graphics of a phone can be too old for the picture. Then wrong() runs, and the error goes on to the error log.
const guard = (wrong) => (job) => (t) => {
  try {
    job(t);
  } catch (e) {
    wrong();
    throw e;
  }
};

// canvas: its size on the page is fixed by the page. ask(wish, have): gives a promise of a prepared item (client.js). hairs: a
// promise of the pictures of hairs. on: { ready(), still(canvas), away(bool), weak(), lost(), broken() }.
export function createPlayer(canvas, { ask, hairs, reduced = () => false, on = {} }) {
  let ctx = createContext(canvas, CARD);
  if (!ctx || isSoft(ctx.gl)) return null;
  const tables = {}; // the points of all stitches so far
  const orbit = createOrbit({ reduced: () => weak || reduced() });
  let pace = createPace();
  const place = placeOf(PAPER);
  const scene = { ...place, batches: [], ball: { c: [0, 0, 0], r: 10 } };
  const look = { lamp: 'daylight', turn: TURN.start, split: -1, gray: false };
  let stage = null;
  let maps = null;
  let shown = null; // on the GPU
  let made = null; // the plain numbers of it, for a new context
  let raf = 0;
  let last = 0; // the time of the last tick
  let drawn = 0; // and of the last picture that moved
  let dirty = true;
  let moving = false;
  let weak = false;
  let calm = 0; // since when nothing moves
  let n = 0; // frames in the still picture
  let since = 0; // when its first one started
  let fade = 0; // when the cross-fade started
  let batch = 2; // frames of the still picture in one frame of the screen
  let off = false; // the user cannot see it: closed, hidden or out of view
  let lost = false;
  let first = true; // the next picture is the first one of its item
  let told = false; // the page knows that there is a picture
  let asked = 0;
  const count = { frames: 0, still: 0, built: 0 };

  const point = (x, y) => made && pointAt(made.groups, orbit.cam, canvas.clientWidth, canvas.clientHeight, x, y);
  const hands = attachHands(canvas, { orbit, point, moved });

  // The canvas has one size for the moving and the still picture: a new size costs a frame, and that is the one in which their
  // finger starts. It gives its pixels for one point.
  function sharp() {
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!w || !h) return 0;
    const k = Math.min(SHARP, devicePixelRatio || 1, Math.sqrt(MOST.still / (w * h)));
    const [a, b] = [Math.round(w * k), Math.round(h * k)];
    if (canvas.width !== a || canvas.height !== b) Object.assign(canvas, { width: a, height: b });
    return k;
  }
  function lit() {
    const lamp = lampOf(look.lamp);
    scene.lamp = lamp;
    scene.split = look.split;
    scene.light = aim(PAPER.light, { turn: look.turn, az: orbit.turned(), stands: made?.stands });
    const paper = look.gray ? linearHex(GRAY) : place.background;
    scene.background = paper;
    scene.ground = { ...scene.ground, paper, shade: look.gray ? [0.25, 0.25, 0.25] : place.ground.shade };
  }
  function draw(quality) {
    const k = sharp();
    if (!k) return;
    lit();
    stage.live(scene, orbit.cam, { quality, part: Math.min(1, quality.px / k, Math.sqrt(MOST.moving / (canvas.width * canvas.height))) });
    count.frames++;
  }
  const safe = guard(() => ((lost = true), on.broken?.()));
  const tick = safe((t) => {
    raf = 0;
    if (off || lost || !made) return;
    if (!stage?.ready()) return next();
    if (!shown) build();
    const ms = last ? t - last : 16;
    last = t;
    const goes = orbit.step(Math.min(0.05, ms / 1000));
    if ((goes || dirty) && !weak) {
      dirty = true;
      if (stage.behind(1)) return next(); // the graphics card is late: one more picture would only wait behind their finger
      if (moving) pace.frame(t - drawn);
      else pace.begin();
      drawn = t;
      moving = true;
      dirty = false;
      n = fade = 0;
      calm = t;
      draw(pace.quality);
      tell();
      learned[made.item] = pace.level;
      if (pace.weak()) stills();
    } else {
      if (dirty || goes) n = fade = 0;
      dirty = moving = false;
      if (hands.busy()) return void (last = 0); // their finger rests on the item
      if (t - calm > CALM && !still(t)) return void (last = 0); // at rest: no more frames
    }
    next();
  });
  function tell() {
    if (!told) on.ready?.();
    told = true;
    first = false;
    on.away?.(orbit.away());
  }
  // This phone is too slow for a picture that moves: from now on the user gets still pictures, and the buttons turn the item.
  function stills() {
    weak = true;
    hands.off();
    on.weak?.();
  }
  // One step to the still picture. False: it is done.
  function still(t) {
    if (n < FRAMES) {
      if (!n) {
        if (weak) draw(pace.quality), tell(); // nothing moved, so there is no picture of this side yet
        since = t;
      } else if (stage.behind(0)) {
        batch = Math.max(1, batch - 1); // the graphics card has work until now: a finger must not wait for more
        return true;
      } else if (n > 3 && (t - since) / n > SLOW) {
        stage.again(); // the moving picture stays
        on.still?.(canvas);
        return false;
      } else batch = Math.min(6, batch + 1);
      for (let k = 0; k < batch && n < FRAMES; k++, n++) if (!stage.stillFrame(scene, orbit.cam, n)) return false; // no half-float picture: the moving one stays
      stage.mark();
      return true;
    }
    fade ||= t;
    const mix = reduced() ? 1 : Math.min(1, (t - fade) / FADE);
    if (mix < 1) stage.again();
    stage.showStill(scene, mix);
    count.still++;
    if (mix < 1) return true;
    on.still?.(canvas); // in this turn of the loop the canvas still has its picture
    return false;
  }
  function next() {
    if (!raf && !off && !lost) raf = requestAnimationFrame(tick);
  }
  function moved() {
    dirty = true;
    next();
  }

  function build() {
    shown = showItem(ctx, made, tables);
    count.built++;
    n = fade = 0;
    Object.assign(scene, { batches: shown.batches, ball: made.ball, ground: { ...place.ground, y: made.lo[1] - 0.12 } });
    fit(!first);
  }
  function fit(keep) {
    const view = fitCamera(made.view, made.groups.map((g) => g.packed.center), canvas.clientWidth / Math.max(1, canvas.clientHeight));
    orbit.start(view, Math.min(...[0, 1, 2].map((k) => (made.hi[k] - made.lo[k]) / 2).sort((a, b) => b - a).slice(0, 2)), keep, !made.stands);
  }
  const begin = safe(() => {
    stage = createStage(ctx, maps);
    next();
  });
  // wish: see prepare.js. The old item stays until the new one is there. It gives { runs, coarse, per10 } for the words of the page.
  async function show(wish) {
    const me = ++asked;
    const key = JSON.stringify([wish.item, wish.choice, wish.stitch10, wish.skeins.map((s) => s.own || s.yarn)]);
    const only = made?.key === key; // the same stitches in another color
    const answer = await ask({ ...wish, only: only && made.coarse }, Object.keys(tables));
    if (me !== asked || !ctx) return null; // the user chose something else in the meantime
    if (only) {
      Object.assign(made, answer);
      shown?.dyeWith(made);
    } else {
      Object.assign(tables, answer.tables);
      first ||= made?.item !== answer.item;
      if (first) pace = createPace(learned[answer.item]);
      made = { ...answer, key };
      shown?.free();
      shown = null;
    }
    moved();
    return { runs: made.runs, coarse: made.coarse, per10: made.per10 };
  }
  // what: a part of { lamp, turn, split, gray }. None of it builds the item again.
  function set(what) {
    const only = Object.keys(what).every((k) => k === 'lamp');
    Object.assign(look, what);
    if (only && n === FRAMES && fade && !raf && stage && !off && !lost) {
      // At rest, another lamp is one pass over the picture that is there.
      lit();
      stage.showStill(scene, 1);
      count.still++;
      on.still?.(canvas);
    } else moved();
  }

  // The user cannot see it: nothing runs. After that, it goes on where it was.
  function rest(yes) {
    if (off === yes) return;
    off = yes;
    last = 0;
    moving = false;
    if (yes) cancelAnimationFrame(raf), (raf = 0);
    else if (dirty || !(n === FRAMES && fade)) moved(); // dirty: the user changed something while the picture was out of view
  }
  const down = (e) => {
    e.preventDefault(); // then the browser gives a new context later
    lost = true;
    told = false;
    cancelAnimationFrame(raf);
    raf = 0;
    on.lost?.();
  };
  const back = () => {
    ctx = createContext(canvas, CARD);
    lost = false;
    shown = null;
    n = fade = 0;
    begin();
    moved();
  };
  canvas.addEventListener('webglcontextlost', down);
  canvas.addEventListener('webglcontextrestored', back);
  const size = new ResizeObserver(() => {
    if (made && shown) fit(true);
    moved();
  });
  size.observe(canvas);
  let inView = true;
  const seen = () => rest(document.hidden || !inView);
  const eyes = new IntersectionObserver((list) => {
    inView = list.at(-1).isIntersecting;
    seen();
  });
  eyes.observe(canvas);
  document.addEventListener('visibilitychange', seen);
  hairs.then((m) => {
    maps = m;
    if (ctx) begin();
  }, () => {}); // no worker: the page says it

  function free() {
    off = true;
    cancelAnimationFrame(raf);
    size.disconnect();
    eyes.disconnect();
    document.removeEventListener('visibilitychange', seen);
    hands.off();
    canvas.removeEventListener('webglcontextlost', down);
    canvas.removeEventListener('webglcontextrestored', back);
    if (!ctx) return;
    dispose(ctx);
    ctx.gl.getExtension('WEBGL_lose_context')?.loseContext(); // iOS keeps only a few contexts, and it is slow to take one back
    Object.assign(canvas, { width: 0, height: 0 });
    ctx = null;
  }
  return { show, set, rest, free, key: (k) => orbit.key(k) && (moved(), true), resting: () => !raf, state: () => ({ ...count, level: pace.level, bytes: ctx?.bytes || 0, cam: { ...orbit.cam }, still: n === FRAMES && !!fade, lost, weak }), canvas };
}
