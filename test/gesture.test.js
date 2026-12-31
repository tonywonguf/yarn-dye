import { test, expect } from "bun:test";
import {
  intent,
  edgeSpeed,
  edgeFree,
  swipeOffset,
  swipeRemoves,
  velocity,
  loupeAt,
  zoomAt,
  keepIn,
  nudge,
  SLOP,
  LONG_MS,
  MOUSE_LIFT,
  EDGE,
  EDGE_MAX,
  SWIPE_MIN,
} from "../src/gesture.js";

test("touch: a still finger lifts only after the long-press time", () => {
  expect(intent({ dx: 0, dy: 0, ms: LONG_MS - 1, touch: true })).toBe("wait");
  expect(intent({ dx: 0, dy: 0, ms: LONG_MS, touch: true })).toBe("lift");
  expect(intent({ dx: 3, dy: 4, ms: LONG_MS + 50, touch: true })).toBe("lift"); // 5 px wobble is still a hold
});

test("touch: moving past the slop before the hold is a scroll, never a drag (fling)", () => {
  expect(intent({ dx: 0, dy: SLOP + 1, ms: 40, touch: true })).toBe("scroll");
  expect(intent({ dx: 0, dy: SLOP, ms: 40, touch: true })).toBe("wait");
  expect(intent({ dx: 0, dy: 200, ms: LONG_MS + 10, touch: true })).toBe(
    "scroll",
  );
});

test("mouse: a short move with the button down lifts at once", () => {
  expect(intent({ dx: MOUSE_LIFT - 1, dy: 0, ms: 10, touch: false })).toBe(
    "wait",
  );
  expect(intent({ dx: MOUSE_LIFT, dy: 0, ms: 10, touch: false })).toBe("lift");
  expect(intent({ dx: 0, dy: 50, ms: 10, touch: false, lift: false })).toBe(
    "wait",
  );
});

test("swipe rows: horizontal wins only when clearly horizontal", () => {
  expect(intent({ dx: -20, dy: 5, ms: 30, touch: true, swipe: true })).toBe(
    "swipe",
  );
  expect(intent({ dx: -20, dy: 14, ms: 30, touch: true, swipe: true })).toBe(
    "scroll",
  ); // diagonal: scroll
  expect(intent({ dx: -SLOP, dy: 0, ms: 30, touch: true, swipe: true })).toBe(
    "wait",
  );
  expect(
    intent({
      dx: -SLOP - 1,
      dy: 0,
      ms: 30,
      touch: true,
      swipe: true,
      lift: false,
    }),
  ).toBe("swipe");
  expect(
    intent({
      dx: 0,
      dy: 0,
      ms: LONG_MS,
      touch: true,
      swipe: true,
      lift: false,
    }),
  ).toBe("wait");
});

test("edge scroll speeds up toward the edges and is 0 in the middle", () => {
  expect(edgeSpeed(400, 800)).toBe(0);
  expect(edgeSpeed(EDGE, 800)).toBe(0);
  expect(edgeSpeed(0, 800)).toBe(-EDGE_MAX);
  expect(edgeSpeed(EDGE / 2, 800)).toBe(-EDGE_MAX / 2);
  expect(edgeSpeed(800, 800)).toBe(EDGE_MAX);
  expect(edgeSpeed(800 - EDGE / 2, 800)).toBe(EDGE_MAX / 2);
  expect(edgeSpeed(800 - EDGE, 800)).toBe(0);
  // The bottom bar counts as the edge.
  expect(edgeSpeed(700, 800, 100)).toBe(EDGE_MAX);
  expect(edgeSpeed(800 - 100 - EDGE + 1, 800, 100)).toBe(1);
  expect(edgeSpeed(-30, 800)).toBe(-EDGE_MAX);
});

test("a card that the user lifts near an edge does not scroll the page away from the bins", () => {
  const down = 9; // px per frame, toward the bottom edge
  expect(edgeFree(false, down, 0)).toBe(false); // the user holds still
  expect(edgeFree(false, down, -40)).toBe(false); // the user moves up to a bin
  expect(edgeFree(false, down, SLOP)).toBe(false);
  expect(edgeFree(false, down, SLOP + 1)).toBe(true); // the user moves toward the edge
  expect(edgeFree(false, -down, -SLOP)).toBe(false);
  expect(edgeFree(false, -down, -SLOP - 1)).toBe(true);
  expect(edgeFree(false, -down, 40)).toBe(false);
  expect(edgeFree(false, 0, 0)).toBe(true); // outside the edge zones
  expect(edgeFree(true, down, 0)).toBe(true); // it left the zone before: the edge scrolls again
});

test("swipe offset follows left and resists right", () => {
  expect(swipeOffset(-50)).toBe(-50);
  expect(swipeOffset(0)).toBe(0);
  expect(swipeOffset(100)).toBe(30);
});

test("swipe release: far left or a fast flick removes", () => {
  expect(swipeRemoves(-161, 0, 400)).toBe(true);
  expect(swipeRemoves(-160, 0, 400)).toBe(false);
  expect(swipeRemoves(-SWIPE_MIN, -0.6, 400)).toBe(true);
  expect(swipeRemoves(-SWIPE_MIN + 1, -2, 400)).toBe(false);
  expect(swipeRemoves(-60, -0.5, 400)).toBe(false);
  expect(swipeRemoves(300, -3, 400)).toBe(false);
  expect(swipeRemoves(0, -3, 400)).toBe(false);
});

test("velocity in px per ms", () => {
  expect(velocity({ x: 0, t: 0 }, { x: -50, t: 25 })).toBe(-2);
  expect(velocity({ x: 100, t: 10 }, { x: 60, t: 30 })).toBe(-2);
  expect(velocity({ x: 0, t: 5 }, { x: 50, t: 5 })).toBe(0);
});

test("loupe sits above the finger, flips below near the top, stays on screen", () => {
  expect(loupeAt(200, 400, 100, 390)).toEqual({ x: 200, y: 400 - 28 - 50 });
  expect(loupeAt(200, 100, 100, 390)).toEqual({ x: 200, y: 100 + 28 + 50 });
  expect(loupeAt(200, 128, 100, 390)).toEqual({ x: 200, y: 50 });
  expect(loupeAt(10, 400, 100, 390).x).toBe(50);
  expect(loupeAt(385, 400, 100, 390).x).toBe(340);
});

test("arrow keys nudge the sampler and stay inside the photo", () => {
  expect(nudge({ x: 100, y: 100 }, "ArrowRight", false, 640, 480)).toEqual({
    x: 105,
    y: 100,
  });
  expect(nudge({ x: 100, y: 100 }, "ArrowUp", true, 640, 480)).toEqual({
    x: 100,
    y: 76,
  });
  expect(nudge({ x: 100, y: 100 }, "ArrowLeft", false, 640, 480)).toEqual({
    x: 95,
    y: 100,
  });
  expect(nudge({ x: 100, y: 100 }, "ArrowDown", false, 640, 480)).toEqual({
    x: 100,
    y: 105,
  });
  expect(nudge({ x: 0, y: 0 }, "ArrowLeft", true, 640, 480)).toEqual({
    x: 0,
    y: 0,
  });
  expect(nudge({ x: 639, y: 479 }, "ArrowDown", true, 640, 480)).toEqual({
    x: 639,
    y: 479,
  });
  expect(nudge({ x: 639, y: 10 }, "ArrowRight", false, 640, 480)).toEqual({
    x: 639,
    y: 10,
  });
  expect(nudge({ x: 5, y: 5 }, "Enter", false, 640, 480)).toBe(null);
  expect(nudge({ x: 5, y: 5 }, "ArrowRight", false, 40, 30)).toEqual({
    x: 6,
    y: 5,
  });
});

test("boundaries: swipe needs a clearly horizontal move and is off by default; edges are strict", () => {
  expect(intent({ dx: 30, dy: 0, ms: 50, touch: true })).toBe("scroll");
  expect(intent({ dx: 15, dy: 10, ms: 50, touch: true, swipe: true })).toBe("scroll");
  expect(intent({ dx: 16, dy: 10, ms: 50, touch: true, swipe: true })).toBe("swipe");
  expect(edgeSpeed(EDGE, 800)).toBe(0);
  expect(edgeSpeed(800 - EDGE, 800)).toBe(0);
  expect(edgeSpeed(800 - EDGE + 1, 800)).toBeGreaterThan(0);
});

// ---- Sheet release (FEEL.md S2, S6, S7) ----
import { rubberUp, sheetCloses, releaseVelocity, releaseCurve, RUBBER_MAX } from "../src/gesture.js";
import { describe } from "bun:test";

describe("rubberUp", () => {
  test("down is 1:1, zero is zero", () => {
    expect(rubberUp(0)).toBe(0);
    expect(rubberUp(57)).toBe(57);
  });
  test("up resists with 2 * sqrt and caps at 40", () => {
    expect(rubberUp(-1)).toBe(-2);
    expect(rubberUp(-100)).toBe(-20);
    expect(rubberUp(-400)).toBe(-RUBBER_MAX);
    expect(rubberUp(-399)).toBeCloseTo(-39.95, 1);
    expect(rubberUp(-5000)).toBe(-40);
  });
});

describe("sheetCloses", () => {
  test("far enough: 90 px on a short sheet, 25% on a tall one", () => {
    expect(sheetCloses(89, 0, 240)).toBe(false);
    expect(sheetCloses(90, 0, 240)).toBe(true);
    expect(sheetCloses(89, 0, 360)).toBe(false);
    expect(sheetCloses(90, 0, 360)).toBe(true);
    expect(sheetCloses(184, 0, 740)).toBe(false);
    expect(sheetCloses(185, 0, 740)).toBe(true);
  });
  test("far drag stays open when the user pushed it back up fast", () => {
    expect(sheetCloses(200, -0.2, 360)).toBe(false);
    expect(sheetCloses(200, -0.19, 360)).toBe(true);
    expect(sheetCloses(200, -1, 360)).toBe(false);
  });
  test("flick: 0.4 px/ms and 12 px", () => {
    expect(sheetCloses(11, 0.4, 360)).toBe(false);
    expect(sheetCloses(12, 0.4, 360)).toBe(true);
    expect(sheetCloses(30, 0.39, 360)).toBe(false);
    expect(sheetCloses(30, 0.4, 360)).toBe(true);
    expect(sheetCloses(30, 3, 360)).toBe(true);
  });
  test("a short, slow drag returns", () => {
    expect(sheetCloses(40, 0.1, 360)).toBe(false);
    expect(sheetCloses(0, 0, 360)).toBe(false);
    expect(sheetCloses(-20, 1, 360)).toBe(false);
  });
});

describe("releaseVelocity", () => {
  const s = (...a) => a.map(([t, y]) => ({ t, y }));
  test("change of position over the last 100 ms", () => {
    expect(releaseVelocity(s([0, 0], [50, 10], [100, 30], [150, 60]), 150)).toBeCloseTo(0.5, 5);
  });
  test("window starts exactly 100 ms before the lift", () => {
    expect(releaseVelocity(s([49, 0], [50, 10], [150, 110]), 150)).toBe(1);
    expect(releaseVelocity(s([49, 0], [51, 10], [150, 110]), 150)).toBeCloseTo(100 / 99, 5);
  });
  test("a pause of 100 ms or more before the lift gives 0", () => {
    expect(releaseVelocity(s([0, 0], [20, 50], [40, 120]), 140)).toBe(0);
    expect(releaseVelocity(s([0, 0], [39, 100], [40, 120]), 139)).toBe(20);
  });
  test("reversal gives a negative speed", () => {
    expect(releaseVelocity(s([100, 100], [150, 60], [190, 20]), 200)).toBeLessThan(0);
  });
  test("short history and equal time stamps give 0", () => {
    expect(releaseVelocity([], 10)).toBe(0);
    expect(releaseVelocity(s([5, 3]), 10)).toBe(0);
    expect(releaseVelocity(s([5, 3], [5, 90]), 10)).toBe(0);
  });
  test("samples after the lift time are ignored", () => {
    expect(releaseVelocity(s([0, 0], [50, 50], [500, 9999]), 50)).toBe(1);
  });
});

describe("releaseCurve", () => {
  const bez = (e) => e.match(/cubic-bezier\(([^)]*)\)/)[1].split(",").map(Number);
  test("no motion when there is nothing left", () => {
    expect(releaseCurve(0, 1).duration).toBe(0);
    expect(releaseCurve(0.5, 1).duration).toBe(0);
    expect(releaseCurve(-10, 1).duration).toBe(0);
    expect(releaseCurve(0.51, 1).duration).toBeGreaterThan(0);
  });
  test("zero and negative speed take 260 ms and start at rest", () => {
    for (const v of [0, -1, -0.0001]) {
      const r = releaseCurve(200, v);
      expect(r.duration).toBe(260);
      expect(r.slope).toBe(0);
      expect(bez(r.easing)[1]).toBe(0);
    }
  });
  test("duration is 2 * remaining / v, limited to 120..260", () => {
    expect(releaseCurve(100, 1).duration).toBe(200);
    expect(releaseCurve(100, 0.5).duration).toBe(260);
    expect(releaseCurve(100, 5).duration).toBe(120);
    expect(releaseCurve(100, 1.6).duration).toBe(125);
    expect(releaseCurve(100, 100).duration).toBe(120);
  });
  test("start slope is capped at 3", () => {
    const r = releaseCurve(10, 5); // 120 ms, 5 * 120 / 10 = 60 -> 3
    expect(r.slope).toBe(3);
    expect(bez(r.easing)[1]).toBeCloseTo(1, 3);
  });
  test("grid: starts no faster than the finger, monotone, between 0 and 1", () => {
    for (const remaining of [1, 5, 20, 80, 200, 400, 740]) {
      for (const v of [0, 0.01, 0.1, 0.3, 0.6, 1, 2, 4, 10]) {
        const { duration, easing, slope } = releaseCurve(remaining, v);
        const [x1, y1, x2, y2] = bez(easing);
        expect(x1).toBeLessThan(x2);
        expect(y1).toBeGreaterThanOrEqual(0);
        expect(y1).toBeLessThanOrEqual(y2);
        expect(y2).toBe(1);
        // start speed in px per ms
        const start = ((y1 / x1) * remaining) / duration;
        expect(start).toBeLessThanOrEqual(v + 1e-9);
        expect(slope * remaining / duration).toBeLessThanOrEqual(v + 1e-9);
        // sample the curve: monotone and within [0, 1]
        const pt = (u) => {
          const m = 1 - u;
          return [3 * m * m * u * x1 + 3 * m * u * u * x2 + u ** 3, 3 * m * m * u * y1 + 3 * m * u * u * y2 + u ** 3];
        };
        let prev = [0, 0];
        for (let i = 1; i <= 50; i++) {
          const [x, y] = pt(i / 50);
          expect(x).toBeGreaterThanOrEqual(prev[0]);
          expect(y).toBeGreaterThanOrEqual(prev[1] - 1e-12);
          expect(y).toBeLessThanOrEqual(1 + 1e-12);
          prev = [x, y];
        }
        expect(duration).toBeGreaterThanOrEqual(120);
        expect(duration).toBeLessThanOrEqual(260);
      }
    }
  });
  test("a fast fling starts at the finger speed; a slow release starts gently", () => {
    const fast = releaseCurve(300, 3); // 200 ms, slope 3 * 200 / 300 = 2
    expect(fast.slope).toBe(2);
    expect(bez(fast.easing)[1]).toBeCloseTo(2 / 3, 3);
    const slow = releaseCurve(300, 0.3); // 260 ms
    expect(slow.duration).toBe(260);
    expect(bez(slow.easing)[1]).toBeGreaterThan(0);
    expect(bez(slow.easing)[1]).toBeLessThan(0.1);
  });
});

test("a double tap zooms at the finger: the point under it does not move", () => {
  for (const [z, dx, dy] of [[2.5, 100, -160], [4, -30, 12], [2.5, 0, 0]]) {
    const at = zoomAt(z, dx, dy);
    expect(at.z).toBe(z);
    // A point p from the middle shows at place + p * z.
    expect(at.x + dx * z).toBeCloseTo(dx, 9);
    expect(at.y + dy * z).toBeCloseTo(dy, 9);
  }
  expect(zoomAt(2.5, 100, -160)).toEqual({ z: 2.5, x: -150, y: 240 });
  const one = zoomAt(1, 80, 90);
  expect([Math.abs(one.x), Math.abs(one.y)]).toEqual([0, 0]);
});

test("a zoomed photo shows no empty space at its sides; a short side stays in the middle", () => {
  const photo = { w: 390, h: 292 };
  const frame = { w: 390, h: 730 };
  // 390 * 2.5 = 975 px wide: 292.5 px to each side. 292 * 2.5 = 730 px high: no room.
  expect(keepIn({ z: 2.5, x: 146, y: 50 }, photo, frame)).toEqual({ z: 2.5, x: 146, y: 0 });
  expect(keepIn({ z: 2.5, x: 900, y: 0 }, photo, frame)).toEqual({ z: 2.5, x: 292.5, y: 0 });
  expect(keepIn({ z: 2.5, x: -900, y: 0 }, photo, frame)).toEqual({ z: 2.5, x: -292.5, y: 0 });
  // 292 * 5 = 1460 px high: 365 px to each side.
  expect(keepIn({ z: 5, x: 0, y: 400 }, photo, frame).y).toBe(365);
  expect(keepIn({ z: 5, x: 0, y: -400 }, photo, frame).y).toBe(-365);
  // 292 * 1.5 is lower than the frame.
  expect(Math.abs(keepIn({ z: 1.5, x: 0, y: 40 }, photo, frame).y)).toBe(0);
  expect(keepIn({ z: 1, x: 30, y: 40 }, photo, frame)).toEqual({ z: 1, x: 0, y: 0 });
  expect(keepIn({ z: 0.8, x: 30, y: 40 }, photo, frame)).toEqual({ z: 1, x: 0, y: 0 });
});
