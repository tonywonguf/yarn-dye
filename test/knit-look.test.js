// Light, color and camera of the yarn preview without a screen.
import { describe, expect, test } from 'bun:test';
import { linearToXyz, parseHex, srgbToLinear, toLinear } from '../src/color.js';
import { answerAt, answerOf } from '../src/knit/answer.js';
import { ANSWERS, GRAYS, SIZES } from '../src/knit/data/answers.js';
import { LIMITS } from '../src/knit/engine/fabric.js';
import FIRST from '../src/knit/data/first.js';
import { MODULES } from '../src/knit/data/index.js';
import LIGHTS from '../src/knit/data/lights.js';
import PAPER from '../src/knit/data/paper.js';
import { linearHex } from '../src/knit/dye.js';
import { cameraView, fitCamera, lightMatrix } from '../src/knit/engine/camera.js';
import { noise3, wobble } from '../src/knit/engine/noise.js';
import { TONE, tone, untone } from '../src/knit/engine/tone.js';
import { clamp, cross, invert, lookAt, matMul, mix3, norm, ortho, perspective, project, smooth, turn } from '../src/knit/engine/vec.js';
import { SIDE, boxOf, tint } from '../src/knit/first.js';
import { LAMPS, TURN, aim, hexInLamp, inLamp, lampOf } from '../src/knit/light.js';
import { blendFiber, lookOf } from '../src/knit/look.js';
import { registry } from '../src/knit/schema.js';

const lib = registry(MODULES);
const close = (a, b, digits = 5) => { expect(a).toHaveLength(b.length); b.forEach((x, i) => expect(a[i]).toBeCloseTo(x, digits)); };
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const LOWS = [-1, -0.7, -0.44, 0, 0.3, 1];

describe('where the light comes from', () => {
  test('a flat piece gets the same light for each turn, the light with which the colors were measured', () => {
    const get = (more) => { const l = aim(PAPER.light, more); return l.dir[1] * l.key[0] * l.exposure; };
    for (const turn of LOWS) expect(get({ turn }) / get({ turn: 0 })).toBeCloseTo(1, 9);
    const usual = aim(PAPER.light);
    expect(usual.key[0]).toBeCloseTo(PAPER.light.key[0], 1);
    expect([usual.exposure, usual.live]).toEqual([PAPER.light.exposure * 0.9, PAPER.light.live]);
  });
  test('a toy that stands gets the same light on the side that the user sees', () => {
    const get = (turn) => { const l = aim(PAPER.light, { turn, stands: true }); return l.dir[2] * l.key[0]; };
    for (const turn of LOWS) expect(get(turn) / get(0)).toBeCloseTo(1, 9);
    const toy = aim(PAPER.light, { stands: true });
    expect([toy.exposure, toy.live].map((x) => x.toFixed(6))).toEqual([PAPER.light.exposure * 0.8, PAPER.light.live * 1.06].map((x) => x.toFixed(6)));
  });
  test('it comes from the left at the start and goes to the right. From a side it is low, so the shadows are long', () => {
    const dir = (turn, more) => aim(PAPER.light, { turn, ...more }).dir;
    for (const t of LOWS) expect(Math.hypot(...dir(t))).toBeCloseTo(1, 9);
    expect(aim(PAPER.light).dir).toEqual(dir(TURN.start));
    expect(dir(TURN.start)[0]).toBeLessThan(-0.4);
    expect(dir(1)[0]).toBeGreaterThan(0.8);
    expect(dir(0)[0]).toBeCloseTo(0, 9);
    expect(dir(0)[2]).toBeGreaterThan(0.7);
    expect(dir(1)[1]).toBeLessThan(dir(0)[1] - 0.15);
    expect(dir(-1)[1]).toBeCloseTo(dir(1)[1], 9);
    expect(dir(-1, { stands: true })[2]).toBeGreaterThan(0.3); // never from behind a toy
    expect([TURN.from, TURN.to]).toEqual([-1, 1]);
  });
  test('the light stays in the room when the user turns the item, and all else stays as it is', () => {
    const [a, b] = [aim(PAPER.light), aim(PAPER.light, { az: 1.2 })];
    close(turn(a.dir, [0, 1, 0], 1.2), b.dir, 9);
    expect(b.key).toEqual(a.key);
    expect([a.sky, a.ground, a.size]).toEqual([PAPER.light.sky, PAPER.light.ground, PAPER.light.size]);
    expect(new Set(PAPER.light.key).size).toBe(1); // the light has no color of its own
  });
});

describe('the four lamps', () => {
  test('daylight, LED, warm lamp, evening. A lamp that nobody knows is daylight', () => {
    expect(LAMPS.map((l) => l.id)).toEqual(['daylight', 'led', 'lamp', 'evening']);
    expect(new Set(LAMPS.map((l) => l.name)).size).toBe(4);
    expect(lampOf('lamp').name).toBe('Warm lamp');
    expect(lampOf('disco').id).toBe('daylight');
    expect(inLamp(lampOf('daylight'), [0.2, 0.5, 0.7])).toEqual([0.2, 0.5, 0.7]);
    for (const hex of ['#7A4B6B', '#FFFFFF', '#000000']) expect(hexInLamp('daylight', hex)).toBe(hex);
  });
  // White paper as the eye sees it, from the published white points (CIE 15) and CAT16 with a part of the adaptation.
  test.each([['shade', [0.94972, 1, 1.22638], 1, 1], ['lamp', [1.0985, 1, 0.35585], 1, 1], ['evening', [1.0985, 1, 0.35585], 0.7, 0.85]])('white in %s', (id, white, level, chroma) => {
    const CAT = [[0.401288, 0.650173, -0.051461], [-0.250268, 1.204414, 0.045854], [-0.002079, 0.048952, 0.953127]];
    const cone = (xyz) => CAT.map((r) => dot(r, xyz));
    const { adapt, m } = lampOf(id);
    const [day, own] = [cone([0.95047, 1, 1.08883]), cone(white)];
    const seen = own.map((c, i) => c * ((adapt * day[i]) / own[i] + 1 - adapt));
    // Back from the cones to the screen, by the inverse of the full way.
    const way = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((c) => cone(linearToXyz(c)));
    const full = invert(Float32Array.from([...way.flatMap((c) => [...c, 0]), 0, 0, 0, 1]));
    let rgb = [0, 1, 2].map((r) => full[r] * seen[0] + full[4 + r] * seen[1] + full[8 + r] * seen[2]);
    const y = linearToXyz(rgb)[1];
    rgb = rgb.map((x) => level * (y + chroma * (x - y)));
    const top = Math.max(1, ...rgb); // the brightest one must fit on the screen
    close([0, 3, 6].map((r) => m[r] + m[r + 1] + m[r + 2]), rgb.map((x) => x / top), 3);
  });
  test('no lamp makes white brighter than the screen, and black stays black', () => {
    for (const l of LIGHTS) {
      expect(Math.max(...[0, 3, 6].map((r) => l.m[r] + l.m[r + 1] + l.m[r + 2]))).toBeLessThanOrEqual(1.0001);
      expect(inLamp(l, [0, 0, 0])).toEqual([0, 0, 0]);
      for (const c of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]]) for (const x of inLamp(l, c)) expect(x >= 0 && x <= 1).toBe(true);
    }
  });
  test('a warm lamp takes the blue away, and the evening is darker', () => {
    const [r, g, b] = parseHex(hexInLamp('lamp', '#808080'));
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(inLamp(lampOf('evening'), [0.5, 0.5, 0.5]).every((x, i) => x < inLamp(lampOf('lamp'), [0.5, 0.5, 0.5])[i])).toBe(true);
    // The rows of the matrix are red, green and blue.
    expect(inLamp({ m: [0.1, 0.2, 0.3, 0.4, 0, 0, 0, 0, 0.5] }, [1, 0.5, 0.25]).map((x) => +x.toFixed(6))).toEqual([0.275, 0.4, 0.125]);
    close(toLinear(parseHex(hexInLamp('lamp', '#336699'))), inLamp(lampOf('lamp'), linearHex('#336699')), 2);
  });
});

describe('the first picture', () => {
  const picture = (...parts) => {
    const gray = new Uint8ClampedArray(SIDE * SIDE * 3 * 4);
    parts.forEach((x, k) => gray.fill(x, k * SIDE * SIDE * 4, (k + 1) * SIDE * SIDE * 4));
    return gray;
  };
  const HALF = 188; // this gray is half of the light of white
  const px = (out) => Array.from(out.slice(0, 4));
  const near = (a, b) => a.forEach((x, i) => expect(Math.abs(x - b[i])).toBeLessThanOrEqual(1));
  test('each part has the color of its yarn, in light and not in numbers of the screen', () => {
    const [red, blue, paper] = ['#B04060', '#3060B0', '#FBF7F0'].map(linearHex);
    expect(tint(picture(0, 0, 0), [red, blue], paper)).toHaveLength(SIDE * SIDE * 4);
    near(px(tint(picture(HALF, 0, 0), [red, blue], paper)), [0xb0, 0x40, 0x60, 255]);
    near(px(tint(picture(0, HALF, 0), [red, blue], paper)), [0x30, 0x60, 0xb0, 255]);
    near(px(tint(picture(0, 0, 255), [red, blue], paper)), [0xfb, 0xf7, 0xf0, 255]);
    near(px(tint(picture(0, HALF, 0), [red], paper)), [0xb0, 0x40, 0x60, 255]); // one yarn in both slots
    expect(px(tint(picture(0, 0, 0), [red, blue], paper))).toEqual([0, 0, 0, 255]);
  });
  test('the three parts add up in light, and too much light is white', () => {
    const c = [0.1, 0.2, 0.3];
    const got = px(tint(picture(137, 137, 137), [c, [0.3, 0.1, 0]], [0.5, 0.5, 0.5]));
    const l = srgbToLinear(137 / 255);
    [0, 1, 2].forEach((k) => expect(srgbToLinear(got[k] / 255)).toBeCloseTo((c[k] + [0.3, 0.1, 0][k]) * 2 * l + 0.5 * l, 1));
    expect(px(tint(picture(255, 255, 255), [[1, 1, 1]], [1, 1, 1]))).toEqual([255, 255, 255, 255]);
  });
  test('paper in a shadow is as dark as the picture says, and warmer than in the light', () => {
    const paper = linearHex('#FBF7F0');
    const at = (gray) => px(tint(picture(0, 0, gray), [[0, 0, 0]], paper)).slice(0, 3).map((x) => srgbToLinear(x / 255));
    let warm = paper[0] / paper[2];
    for (const gray of [235, 200, 150]) {
      const c = at(gray);
      expect(Math.abs(c[1] - paper[1] * srgbToLinear(gray / 255))).toBeLessThan(0.005);
      expect(c[0] / c[2]).toBeGreaterThan(warm);
      if (gray === 235) warm = c[0] / c[2] - 0.02; // from there on it stays about the same
    }
  });
  test('each point has its own light', () => {
    const gray = picture(0, 0, 0);
    gray[4 * 7] = HALF; // point 7 of the first part
    gray[4 * (SIDE * SIDE + 9)] = HALF; // point 9 of the second one
    const out = tint(gray, [[1, 0, 0], [0, 1, 0]], linearHex('#FBF7F0'));
    const lit = Array.from({ length: SIDE * SIDE }, (_, i) => i).filter((i) => out[i * 4] || out[i * 4 + 1] || out[i * 4 + 2]);
    expect(lit).toEqual([7, 9]);
    expect([out[28], out[29], out[36], out[37]]).toEqual([255, 0, 0, 255]);
  });
  test('the square is in the middle and as large as its item needs', () => {
    expect(boxOf('nobody', 300, 200)).toEqual({ x: 50, y: 0, side: 200 });
    expect(boxOf('nobody', 200, 300)).toEqual({ x: 0, y: 50, side: 200 });
    for (const [id, [fx, fy]] of Object.entries(FIRST)) for (const [w, h] of [[390, 520], [700, 300]]) {
      const { x, y, side } = boxOf(id, w, h);
      expect(Math.max((side * fx) / w, (side * fy) / h)).toBeCloseTo(1, 9);
      expect([x + side / 2, y + side / 2]).toEqual([expect.closeTo(w / 2, 6), expect.closeTo(h / 2, 6)]);
    }
  });
});

describe('the way back from what a stitch does to a color', () => {
  const STEPS = 16; // of the root of the light that the user sees, from 0 to 1
  // The table for a stitch that gives this light back for each gray, at all sizes.
  function tableFor(out) {
    const all = SIZES.map(() => out);
    ANSWERS.probe = { live: all, bare: all, still: all };
    const table = Array.from(answerOf('probe').live);
    delete ANSWERS.probe;
    SIZES.forEach((_, n) => close(table.slice(n * STEPS, (n + 1) * STEPS), table.slice(0, STEPS), 9));
    return table.slice(0, STEPS);
  }
  test('each level of detail has its own answer, from its smallest to its largest yarn', () => {
    const table = Float32Array.from(SIZES.flatMap((_, n) => Array(STEPS).fill(0).map((_, k) => n + k / 100)));
    const row = (...a) => Array.from(answerAt(table, ...a));
    const all = (n) => Array(STEPS).fill(0).map((_, k) => n + k / 100);
    expect(SIZES).toHaveLength((LIMITS.length + 1) * 2);
    for (const k of [0, 1, 2, 3]) {
      const n = (3 - k) * 2; // the simplest one is the first
      const [least, most] = [SIZES[n], SIZES[n + 1]];
      close(row(least, k), all(n), 5);
      close(row(most, k), all(n + 1), 5);
      close(row(Math.sqrt(least * most), k), all(n + 0.5), 5);
      close(row(least * (most / least) ** 0.25, k), all(n + 0.25), 5);
      // In a picture with two levels, a cell can be a little out of its range. It does not take the answer of the other one.
      close(row(least / 2, k), all(n), 5);
      close(row(most * 2, k), all(n + 1), 5);
      if (k) expect([most <= LIMITS[k - 1], SIZES[n + 2] > LIMITS[k - 1]]).toEqual([true, true]);
    }
    const mine = new Float32Array(STEPS);
    expect(answerAt(table, 12, 1, 0, mine)).toBe(mine); // no new list for each frame
  });
  test('while it moves the stitches are simpler: the answer is the one of the size, and the simplest stitch has two sizes', () => {
    const table = Float32Array.from(SIZES.flatMap((_, n) => Array(STEPS).fill(n)));
    const at = (size, k) => answerAt(table, size, k, 1)[0];
    close([at(SIZES[4], 2), at(SIZES[5], 2), at(SIZES[6], 1), at(SIZES[7], 1)], [4, 5, 6, 7], 5);
    close([at(SIZES[0], 3), at(SIZES[1], 3), at(SIZES[2], 3), at(SIZES[3], 3), at(1, 3), at(99, 3)], [0, 1, 2, 3, 0, 3], 5);
    expect(at(Math.sqrt(SIZES[2] * SIZES[3]), 3)).toBeCloseTo(2.5, 5);
    expect(at(SIZES[7], 0)).toBeCloseTo(7, 5);
  });
  test('a stitch that changes nothing, and one that gives half of the light back', () => {
    close(tableFor(GRAYS), Array(STEPS).fill(1), 6);
    close(tableFor(GRAYS.map((g) => g / 2)), Array(STEPS).fill(2), 6);
  });
  test('it goes through what was measured, stays flat outside, and is a curve with no waves between', () => {
    const steps = [2, 3, 4, 6, 8, 9, 10, 11, 12, 13];
    const out = steps.map((k) => (k / (STEPS - 1)) ** 2);
    const want = GRAYS.map((g, i) => g / out[i]);
    const t = tableFor(out);
    steps.forEach((k, i) => expect(t[k]).toBeCloseTo(want[i], 5));
    [[0, 0], [1, 0], [14, 9], [15, 9]].forEach(([k, i]) => expect(t[k]).toBeCloseTo(want[i], 5));
    // Steps 5 and 7 are in the middle of two points: the curve of Hermite with the slopes of Fritsch and Carlson.
    const slope = (i) => ((want[i + 1] - want[i]) * (STEPS - 1)) / (steps[i + 1] - steps[i]);
    const way = (i) => (slope(i - 1) * slope(i) <= 0 ? 0 : 2 / (1 / slope(i - 1) + 1 / slope(i)));
    for (const i of [2, 3]) {
      const middle = (want[i] + want[i + 1]) / 2 + ((2 / (STEPS - 1)) * (way(i) - way(i + 1))) / 8;
      expect(t[steps[i] + 1]).toBeCloseTo(middle, 5);
    }
  });
  test('a hill in the numbers does not go over its top', () => {
    const out = GRAYS.map((g, i) => g / [1, 1, 1.5, 2, 2, 1.5, 1.4, 1.3, 1.2, 1.1][i]).sort((a, b) => a - b);
    expect(Math.max(...tableFor(out))).toBeLessThanOrEqual(Math.max(...GRAYS.map((g, i) => g / out[i])) + 1e-6);
  });
  test('for each stitch, wool with the corrected color gives the light that the user should see', () => {
    // What the lab measured, read as a line between its points.
    const back = (out, g) => { const i = Math.max(1, GRAYS.findIndex((x) => x >= g)); return out[i - 1] + ((out[i] - out[i - 1]) * (g - GRAYS[i - 1])) / (GRAYS[i] - GRAYS[i - 1]); };
    for (const [id, a] of Object.entries(ANSWERS)) for (const mode of ['live', 'bare', 'still']) SIZES.forEach((size, n) => {
      const table = answerAt(answerOf(id)[mode], size, 3 - (n >> 1));
      for (let k = 5; k <= 12; k++) {
        const want = (k / (STEPS - 1)) ** 2;
        if (want > a[mode][n].at(-1)) continue; // more light than the lab got from this stitch
        expect([id, mode, size, k, Math.abs(back(a[mode][n], want * table[k]) / want - 1) < 0.06]).toEqual([id, mode, size, k, true]);
      }
    });
  });
  test('a fiber that gives more light back needs less, and an unknown stitch is stockinette', () => {
    const [plain, glow] = [answerOf('rib'), answerOf('rib', [2, 0])];
    expect(glow.live[0]).toBeCloseTo(plain.live[0] / 2, 5);
    expect(answerOf('rib', [1, 0.05]).still[7]).toBeLessThan(plain.still[7]);
    expect(answerOf('new')).toEqual(answerOf('stockinette'));
    // A pompom keeps a part of its dark: its wool is between flat fabric and what a flat color would need.
    const [flat, part, full] = [1, 0.5, 0].map((deep) => answerOf('tuft', [1, 0], deep).still[9]);
    expect(answerOf('tuft', [1, 0], 1)).toEqual(answerOf('stockinette'));
    expect(part).toBeGreaterThan(flat * 1.1);
    expect(full).toBeGreaterThan(part * 1.1);
    expect(plain.live).not.toEqual(plain.still);
  });
});

describe('look: from fibers and a yarn to the numbers of the shader', () => {
  test('a mix is between its fibers, and long hairs count more than short ones', () => {
    const [a, b] = ['merino', 'silk'].map((id) => lib.fibers.get(id));
    const m = blendFiber(lib.fibers, [{ id: 'merino', pct: 75 }, { id: 'silk', pct: 25 }]);
    const mean = (x, y) => x * 0.75 + y * 0.25;
    for (const k of ['frost', 'uneven', 'edge', 'streak', 'keep']) expect([k, m[k]]).toEqual([k, expect.closeTo(mean(a[k], b[k]), 9)]);
    close(m.sheen, ['strength', 'rough', 'shift'].map((k) => mean(a.sheen[k], b.sheen[k])), 9);
    close(m.base, linearHex(a.base).map((x, i) => mean(x, linearHex(b.base)[i])), 9);
    expect(m.halo.density).toBeCloseTo(mean(a.halo.density, b.halo.density), 9);
    expect(m.halo.curl).toBeCloseTo(mean(a.halo.curl, b.halo.curl), 9);
    expect(m.halo.length).toBeCloseTo(mean(a.halo.length * a.halo.density, b.halo.length * b.halo.density) / m.halo.density, 9);
    expect([m.takes, m.glow[1] >= 0]).toEqual([1, true]);
  });
  test('half cotton: half of the yarn takes dye, and that half takes it as before', () => {
    const [wool, m] = [[100, 0], [50, 50]].map(([x, y]) => blendFiber(lib.fibers, [{ id: 'merino', pct: x }, { id: 'cotton', pct: y }]));
    expect([wool.takes, m.takes]).toEqual([1, 0.5]);
    expect(m.keep).toBeCloseTo(wool.keep, 9);
    expect(blendFiber(lib.fibers, [{ id: 'cotton', pct: 100 }]).keep).toBe(0);
  });
  test('percents that do not make 100 count by their share, and fibers that nobody knows are wool', () => {
    const wool = blendFiber(lib.fibers, [{ id: 'wool', pct: 100 }]);
    expect(blendFiber(lib.fibers, [{ id: 'wool', pct: 30 }, { id: 'moon', pct: 70 }])).toEqual(wool);
    expect(blendFiber(lib.fibers, [{ id: 'moon', pct: 100 }])).toEqual(wool);
    expect(blendFiber(new Map([['x', { ...lib.fibers.get('wool'), glow: [1.2, 0.01] }]]), [{ id: 'x', pct: 100 }]).glow).toEqual([1.2, 0.01]);
    expect(wool.glow).toEqual([lib.fibers.get('wool').glow?.[0] ?? 1, lib.fibers.get('wool').glow?.[1] ?? 0]);
  });
  test('six slots: too few skeins, the last one goes on. A coarse item has thicker yarn with less twist', () => {
    const one = (id, layer) => ({ yarn: lib.yarns.get(id), fiber: blendFiber(lib.fibers, lib.yarns.get(id).fibers), skein: { layer, layers: 1, loop: 160, wraps: 120 } });
    const [sock, worsted] = [one('sock', 0), one('merino-worsted', 1)];
    const l = lookOf([sock, worsted], 2, [one('sock', 4), one('sock', 6)]);
    close(Array.from(l.uYarn.slice(0, 4)), [2.3 / 2, 3, 0.85, 0.062 * 2]);
    expect(Array.from(l.uSkein)).toEqual([0, 1, 160, 120, ...Array(5).fill([1, 1, 160, 120]).flat()]);
    expect(Array.from(l.uOther)).toEqual([4, 5, 5, 5, 5, 5]);
    close(Array.from(l.uHair.slice(0, 4)), [sock.fiber.halo.density, sock.fiber.halo.length, sock.fiber.halo.curl, 0.0026 * Math.SQRT2]);
    close(Array.from(l.uSheen.slice(0, 4)), [...sock.fiber.sheen, 0]);
    expect(l.uBody).toHaveLength(24);
    expect(l.uBody[3]).toBeCloseTo(sock.fiber.streak, 6);
    expect(Array.from(lookOf([sock]).uOther)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(lookOf([sock]).uYarn[3]).toBeCloseTo(0.062, 6);
  });
});

describe('tone: from light to the screen', () => {
  test('colors up to 0.8 do not change. More light never gets darker, has no step, and never goes over 1', () => {
    close(tone([0.1, 0.5, 0.79]), [0.1, 0.5, 0.79], 12);
    for (let x = 0, was = 0; x < 6; x += 0.01) {
      const [r] = tone([x]);
      expect(r).toBeGreaterThanOrEqual(was);
      expect(r - was).toBeLessThan(0.0101);
      expect(r).toBeLessThan(1);
      was = r;
    }
  });
  test('what is drawn comes back with its exact color, and the shader has the same numbers', () => {
    for (const hex of ['#FBF7F0', '#F4EDE0', '#46536B', '#E3B34C']) close(tone(untone(linearHex(hex))), linearHex(hex), 9);
    close(tone(untone([1])), [0.985], 9);
    expect(TONE).toContain('0.20');
    expect(TONE.match(/0\.8\b/g).length).toBeGreaterThan(3);
  });
});

describe('camera', () => {
  const cam = { at: [1, 2, 3], dist: 50, az: 0.6, el: 0.3, fov: 0.5 };
  test('the middle of the view is the middle of the picture, and the eye is at its distance', () => {
    const v = cameraView(cam, 400, 600);
    close(project(v.m, cam.at).slice(0, 2), [0, 0]);
    close(v.eye, [1 + 50 * Math.sin(0.6) * Math.cos(0.3), 2 + 50 * Math.sin(0.3), 3 + 50 * Math.cos(0.6) * Math.cos(0.3)]);
    const [side, high] = [v.right, v.up].map((e) => project(v.m, cam.at.map((x, i) => x + e[i])));
    close([(side[0] * 400) / 2, side[1], high[0], (high[1] * 600) / 2], [v.px / 50, 0, 0, v.px / 50], 3);
    expect(v.px).toBeCloseTo(300 / Math.tan(0.25), 6);
    expect(v.cm).toBeCloseTo(v.px / 50, 6); // 1 cm at the middle of the item has so many pixels
    expect([v.scale, cameraView(cam, 600, 400).scale]).toEqual([expect.closeTo(1.5 / Math.tan(0.25), 6), expect.closeTo(1 / Math.tan(0.25), 6)]);
  });
  test('the picture moves by its shift, and the lens moves only the eye', () => {
    const at = (c, ...more) => project(cameraView(c, 400, 600, ...more).m, cam.at);
    const b = at(cam, [0, 0], [0.5, -0.5]);
    close([(b[0] * 400) / 2, (b[1] * 600) / 2], [-0.5, 0.5], 4);
    close(at({ ...cam, shiftX: 0.1, shiftY: -0.2 }).slice(0, 2), [-0.1, 0.2]);
    for (const lens of [[2, 0], [0, 2]]) {
      close(at(cam, lens).slice(0, 2), [0, 0]);
      const [e, o] = [cameraView(cam, 400, 600, lens), cameraView(cam, 400, 600)];
      expect(Math.hypot(...e.eye.map((x, i) => x - o.eye[i]))).toBeCloseTo(2, 6);
      expect(dot(e.eye.map((x, i) => x - o.eye[i]), lens[0] ? o.right : o.up)).toBeCloseTo(2, 6);
    }
  });
  test('a camera from outside, as from a photo, with its own matrices', () => {
    const own = cameraView(cam, 400, 600);
    const [projection, view] = [perspective(0.5, 400 / 600, 2, 400), lookAt(own.eye, cam.at, own.up)];
    const v = cameraView({ projection, view, eye: own.eye, at: cam.at }, 400, 600);
    close(project(v.m, [4, 1, 2]), project(own.m, [4, 1, 2]), 4);
    close(v.dir, own.dir);
    expect(v.px).toBeCloseTo(own.px, 2);
    expect(v.cm).toBeCloseTo(own.cm, 3);
    expect(v.scale).toBeCloseTo(own.scale, 5);
    close(project(cameraView({ projection, view, eye: own.eye, at: cam.at }, 400, 600, [0, 0], [2, 3]).m, cam.at).slice(0, 2), [-0.01, -0.01], 4);
  });
  test('all of the world from near to far is in the picture', () => {
    const v = cameraView(cam, 400, 600);
    const at = (d) => project(v.m, v.eye.map((e, i) => e - v.dir[i] * d))[2];
    for (const d of [2.1, 10, 50, 200, 390]) expect(Math.abs(at(d))).toBeLessThan(1);
    expect([at(1.9) < -1, at(410) > 1]).toEqual([true, true]);
    const close = cameraView({ ...cam, dist: 2 }, 400, 600);
    expect(project(close.m, close.eye.map((e, i) => e - close.dir[i] * 0.21))[2]).toBeGreaterThan(-1);
  });
  // The corners of a box that is not in the middle, in two lists.
  const box = [-7, 9].flatMap((x) => [0, 5].flatMap((y) => [-3, 12].flatMap((z) => [x, y, z])));
  const balls = [box.slice(0, 9), box.slice(9)];
  test.each([[393, 330], [420, 600], [1080, 1350], [900, 300]])('%d x %d: all of the item is in the picture, with the same margin at both sides', (w, h) => {
    for (const view of [{ az: 0, el: 1.2 }, { az: -0.5, el: 0.2 }]) {
      const fit = fitCamera(view, balls, w / h, { pad: 0 });
      const { m, dir, eye } = cameraView(fit, w, h);
      const at = Array.from({ length: 8 }, (_, i) => project(m, box.slice(i * 3, i * 3 + 3)));
      const ends = [0, 1].map((k) => [Math.min(...at.map((p) => p[k])), Math.max(...at.map((p) => p[k]))]);
      const full = Math.max(ends[0][1], ends[1][1]);
      expect(full).toBeCloseTo(0.86, 4); // 7 percent free at each side
      const k = ends[0][1] > ends[1][1] ? 0 : 1;
      expect(ends[k][0]).toBeCloseTo(-0.86, 4);
      expect(ends[1 - k][1]).toBeLessThanOrEqual(0.8601);
      expect(ends[1 - k][0]).toBeGreaterThanOrEqual(-0.8601);
      // The user turns it around its middle.
      expect(dot(dir, eye) - fit.dist).toBeCloseTo(dot(dir, [1, 2.5, 4.5]), 4);
      expect(fitCamera(view, balls, w / h).dist).toBeGreaterThan(fit.dist + 1); // room for the yarn around its points
      expect([fit.az, fit.el, fit.fov]).toEqual([view.az, view.el, 0.42]);
    }
  });
  test('the light sees the full ball, also from straight above', () => {
    for (const dir of [[0, 1, 0], [-0.6, 0.7, 0.4]]) {
      const l = norm(dir);
      const { m, deep } = lightMatrix(l, [5, 5, 5], 10, 12);
      for (const p of [[5, 5, 5], [15, 5, 5], [5, 15, 5], [5, 5, -5]]) for (const x of project(m, p)) expect(Math.abs(x)).toBeLessThanOrEqual(1.0001);
      const [a, b] = [0, 3].map((d) => project(m, l.map((x) => 5 + x * d)));
      expect(((a[2] - b[2]) * deep) / 2).toBeCloseTo(3, 3); // nearer to the light is nearer, in cm
    }
  });
});

describe('vectors, matrices and noise', () => {
  test('a turn, a mix, a soft step', () => {
    close(turn([1, 0, 0], [0, 1, 0], Math.PI / 2), [0, 0, -1], 9);
    close(turn([1, 2, 3], norm([1, 2, 3]), 1), [1, 2, 3], 9);
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(mix3([0, 2, 4], [4, 4, 4], 0.25)).toEqual([1, 2.5, 4]);
    expect([smooth(2, 4, 1), smooth(2, 4, 2.5), smooth(2, 4, 3), smooth(2, 4, 9)]).toEqual([0, 0.15625, 0.5, 1]);
    expect([clamp(-1, 0, 1), clamp(0.5, 0, 1), clamp(3, 0, 1)]).toEqual([0, 0.5, 1]);
    expect(norm([0, 0, 0])).toEqual([0, 0, 0]);
  });
  test('two matrices: first the second one, then the first one. A matrix and its inverse', () => {
    const a = lookAt([4, 5, 6], [0, 1, 0], [0, 1, 0]);
    const b = perspective(0.6, 1.5, 1, 90);
    const p = [0.5, -1, 0.3];
    close(project(matMul(b, a), p), project(b, project(a, p)), 5);
    for (const m of [a, b, matMul(b, a)]) matMul(m, invert(m)).forEach((x, i) => expect(x).toBeCloseTo(i % 5 ? 0 : 1, 3));
    close(project(a, [4, 5, 6]), [0, 0, 0]);
    expect(project(a, [0, 1, 0])[2]).toBeCloseTo(-Math.sqrt(68), 4);
    const o = ortho(2, 4, 1, 11);
    close(project(o, [2, 4, -1]), [1, 1, -1]);
    close(project(o, [-2, 0, -11]), [-1, 0, 1]);
  });
  test('noise from 0 to 1 that is smooth, with its own value for each seed and each place', () => {
    const all = Array.from({ length: 2000 }, (_, i) => noise3(3, i * 0.37, i * 0.21, i * 0.11));
    expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
    expect(Math.min(...all)).toBeLessThan(0.15);
    expect(Math.max(...all)).toBeLessThanOrEqual(1);
    expect(Math.max(...all)).toBeGreaterThan(0.85);
    expect(all.reduce((s, x) => s + x, 0) / 2000).toBeCloseTo(0.5, 1);
    const q = [2.3, -1.6, 0.8];
    for (const k of [0, 1, 2]) {
      const [a, b] = [0, 1].map((d) => q.map((x, i) => (i === k ? Math.floor(x) + d : Math.floor(x))));
      const at = (t) => noise3(3, ...a.map((x, i) => x + (b[i] - x) * t));
      expect(noise3(3, ...a)).not.toBeCloseTo(noise3(3, ...b), 3);
      expect(at(0.5)).toBeCloseTo((at(0) + at(1)) / 2, 9);
      expect(at(0.25)).toBeCloseTo(at(0) + (at(1) - at(0)) * 0.15625, 9);
    }
    const [i, j, l] = q.map(Math.floor);
    const eight = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => noise3(3, i + x, j + y, l + z))));
    expect(new Set(eight).size).toBe(8);
    expect(noise3(3, i + 0.5, j + 0.5, l + 0.5)).toBeCloseTo(eight.reduce((s, x) => s + x, 0) / 8, 9);
    expect(noise3(4, ...q)).not.toBeCloseTo(noise3(3, ...q), 3);
  });
  test('a wobble goes both ways, at most as far as it says, by itself in each direction', () => {
    const all = Array.from({ length: 500 }, (_, i) => wobble([i * 0.7, i * 0.3, i * 0.9], 2, 5, 0.3));
    for (const k of [0, 1, 2]) {
      const one = all.map((p) => p[k]);
      expect(Math.max(...one)).toBeGreaterThan(0.18);
      expect(Math.min(...one)).toBeLessThan(-0.18);
      expect(Math.max(...one.map(Math.abs))).toBeLessThanOrEqual(0.3);
    }
    expect(all.filter(([x, y]) => Math.abs(x - y) < 0.01).length).toBeLessThan(60);
    close(wobble([4, 6, 8], 2, 5, 0.3), wobble([2, 3, 4], 1, 5, 0.3), 9);
  });
});
