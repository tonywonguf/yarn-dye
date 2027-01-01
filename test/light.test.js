import { describe, expect, test } from 'bun:test';
import * as L from '../src/light.js';
import { D65, linearToXyz, srgbToLinear, toHex, fromLinear } from '../src/color.js';
import { patchImage, rng, runBench } from '../bench/lighting.js';
import { ILLUMINANTS, WL, cameraLinear, fitSpectrum } from '../bench/spectral.js';

function img(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = fn(x, y);
    data.set([...v, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}

describe('patch sampling', () => {
  test('median ignores speckle', () => {
    const im = img(21, 21, (x, y) => ((x * 7 + y * 3) % 17 === 0 ? [255, 255, 255] : (x + y) % 23 === 0 ? [0, 0, 0] : [200, 100, 50]));
    const s = L.samplePatch(im, 10, 10, 10);
    expect(toHex(fromLinear(s.lin))).toBe('#C86432');
    expect(s.n).toBe(441);
    expect(s.clippedFrac).toBeGreaterThan(0);
    expect(s.clippedFrac).toBeLessThan(0.1);
  });
  test('clips the patch to the image and averages an even count', () => {
    const im = img(4, 1, (x) => [x * 60, x * 60, x * 60]);
    const s = L.samplePatch(im, 0, 0, 1);
    expect(s.n).toBe(2);
    expect(s.lin[0]).toBeCloseTo((srgbToLinear(0) + srgbToLinear(60 / 255)) / 2, 8);
  });
  test('works in linear light, not on sRGB codes', () => {
    const im = img(3, 1, (x) => (x === 0 ? [0, 0, 0] : x === 1 ? [128, 128, 128] : [255, 255, 255]));
    expect(L.samplePatch(im, 1, 0, 1).lin[0]).toBeCloseTo(srgbToLinear(128 / 255), 8);
  });
  test('spread is high for a mixed patch and low for a flat one', () => {
    const flat = L.samplePatch(img(9, 9, () => [120, 80, 60]), 4, 4, 4);
    const mixed = L.samplePatch(img(9, 9, (x) => (x < 5 ? [200, 40, 40] : [40, 40, 200])), 4, 4, 4);
    expect(flat.spread).toBe(0);
    expect(mixed.spread).toBeGreaterThan(0.35);
  });
  test('empty patch outside the image', () => {
    const s = L.samplePatch(img(2, 2, () => [1, 2, 3]), 50, 50, 1);
    expect(s.n).toBe(0);
    expect(s.clippedFrac).toBe(0);
    expect(s.lin).toEqual([0, 0, 0]);
  });
});

describe('white card correction', () => {
  test('a D65 card at paper white changes nothing', () => {
    const card = [L.CARD_Y, L.CARD_Y, L.CARD_Y];
    const out = L.correctWithCard([0.3, 0.2, 0.1], card);
    expect(out[0]).toBeCloseTo(0.3, 5);
    expect(out[1]).toBeCloseTo(0.2, 5);
    expect(out[2]).toBeCloseTo(0.1, 5);
  });
  test('the card itself maps to neutral paper white', () => {
    const card = [0.7, 0.45, 0.2];
    const out = L.correctWithCard(card, card);
    for (const v of out) expect(v).toBeCloseTo(L.CARD_Y, 4);
  });
  test('a dim card scales exposure up', () => {
    const out = L.correctWithCard([0.1, 0.1, 0.1], [0.45, 0.45, 0.45]);
    expect(out[1]).toBeCloseTo(0.2, 4);
  });
  test('adaptation matrix maps the source white to D65 at target Y', () => {
    const src = linearToXyz([0.8, 0.5, 0.3]);
    const M = L.adaptationMatrix(src, 0.5);
    const outW = M.map((row) => row[0] * src[0] + row[1] * src[1] + row[2] * src[2]);
    outW.forEach((v, i) => expect(v).toBeCloseTo(D65[i] * 0.5, 6));
  });
  test('output is clamped to 0..1', () => {
    const out = L.correctWithCard([0.9, 0.05, 0.9], [0.1, 0.4, 0.1]);
    for (const v of out) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('no card estimate', () => {
  test('a warm cast on grey patches is removed', () => {
    const cast = [1.0, 0.75, 0.45];
    const greys = [0.8, 0.5, 0.3, 0.15];
    const im = img(40, 10, (x) => {
      const g = greys[Math.floor(x / 10)];
      return cast.map((c) => Math.round(Math.pow(g * c, 1 / 2.2) * 255));
    });
    const est = L.estimateIlluminant(im, 1);
    expect(est.method).toBe('white-patch+grey-world');
    const s = L.samplePatch(im, 25, 5, 3);
    const out = L.correctWithEstimate(s.lin, est);
    expect(Math.max(...out) / Math.min(...out)).toBeLessThan(1.08);
    expect(est.gain).toBeGreaterThanOrEqual(0.8);
    expect(est.gain).toBeLessThanOrEqual(2);
  });
  test('all clipped image gives a neutral default', () => {
    const est = L.estimateIlluminant(img(4, 4, () => [255, 255, 255]), 1);
    expect(est).toEqual({ white: [1, 1, 1], method: 'none' });
  });
  test('gain is bounded for a dark photo', () => {
    const est = L.estimateIlluminant(img(8, 8, () => [20, 20, 20]), 1);
    expect(est.gain).toBe(2);
  });
  test('gain is bounded for a bright photo', () => {
    const est = L.estimateIlluminant(img(8, 8, () => [248, 248, 248]), 1);
    expect(est.gain).toBeCloseTo(Math.max(0.8, L.CARD_Y / srgbToLinear(248 / 255)), 6);
  });
});

describe('a black card or a black photo', () => {
  const ok = (lin) => expect(toHex(fromLinear(lin))).toMatch(/^#[0-9A-F]{6}$/);
  test('a tap on black as the card still gives a color, with low confidence', () => {
    const black = L.samplePatch(img(9, 9, () => [0, 0, 0]), 4, 4, 3);
    for (const yarn of [[0.3, 0.4, 0.2], [0, 0, 0]]) ok(L.correctWithCard(yarn, black.lin));
    ok(L.correctWithCard([0.3, 0.4, 0.2], [0.3, 0, 0]));
    expect(L.confidence({ card: black }).level).toBe('low');
  });
  test('a photo with the lens covered gives black', () => {
    const est = L.estimateIlluminant(img(8, 8, () => [0, 0, 0]), 1);
    expect(toHex(fromLinear(L.correctWithEstimate([0, 0, 0], est)))).toBe('#000000');
  });
});

describe('confidence', () => {
  const good = { lin: [0.6, 0.55, 0.5], clippedFrac: 0, spread: 0.02 };
  test('no card is approximate', () => {
    const c = L.confidence({ card: null });
    expect(c.level).toBe('approximate');
    expect(c.label).toContain('approximate');
  });
  test('a good card is high', () => {
    const c = L.confidence({ card: good, sample: { clippedFrac: 0, spread: 0.05 } });
    expect(c).toEqual(expect.objectContaining({ level: 'high', approxDE: 2, reasons: [] }));
    expect(c.label).toBe('high confidence · ±2 ΔE');
  });
  test('a clipped card is low', () => {
    expect(L.confidence({ card: { ...good, clippedFrac: 0.5 } }).level).toBe('low');
  });
  test('a yarn that is brighter than the card is low: the correction cuts its color', () => {
    const grey = (v) => [v, v, v].map((x) => srgbToLinear(x / 255));
    const at = (card, yarn) => L.confidence({ card: { ...good, lin: grey(card) }, sample: { lin: yarn.map((x) => srgbToLinear(x / 255)), clippedFrac: 0, spread: 0 } });
    const pink = [230, 150, 170];
    const cream = [240, 225, 200];
    expect(at(140, pink)).toMatchObject({ level: 'low', reasons: ['The yarn is brighter than the card. Put the card in the same light.'] });
    expect(at(215, cream).level).toBe('low');
    expect([at(243, pink), at(243, cream), at(230, cream), at(243, [249, 249, 249]), at(243, [249, 249, 0])].map((c) => c.level)).toEqual(Array(5).fill('high'));
  });
  test('a bright yarn next to a white card in the same light is high', () => {
    const rand = rng(7);
    const white = WL.map(() => 0.88);
    for (const name of ['neutral 4000K', 'sun 5000K', 'tri-band fluorescent']) {
      const exposure = 0.7 / Math.max(...cameraLinear(white, ILLUMINANTS[name], 1));
      const at = (r) => L.samplePatch(patchImage(cameraLinear(r, ILLUMINANTS[name], exposure), rand), 7, 7, 7);
      const { level } = L.confidence({ card: at(white), sample: at(fitSpectrum('#FF6F61').refl) });
      expect([name, level]).toEqual([name, 'high']);
    }
  });
  test('each problem lowers one step', () => {
    expect(L.confidence({ card: { ...good, lin: [0.03, 0.03, 0.03] } }).level).toBe('medium');
    expect(L.confidence({ card: { ...good, lin: [0.6, 0.1, 0.05] } }).level).toBe('medium');
    expect(L.confidence({ card: { ...good, spread: 0.3 } }).level).toBe('medium');
    expect(L.confidence({ card: good, sample: { spread: 0.5, clippedFrac: 0 } }).level).toBe('medium');
    expect(L.confidence({ card: good, sample: { spread: 0, clippedFrac: 0.5 } }).level).toBe('medium');
    expect(L.confidence({ card: { ...good, spread: 0.3 }, sample: { spread: 0.5, clippedFrac: 0.5 } }).level).toBe('low');
  });
});

describe('synthetic lighting bench', () => {
  const r = runBench();
  test('white card correction: mean CIEDE2000 under 5', () => {
    expect(r.samples).toBeGreaterThan(500);
    expect(r.card.mean).toBeLessThan(5);
    expect(r.card.mean).toBeLessThan(r.uncorrected.mean / 3);
  });
  test('fallback is better than no correction', () => {
    expect(r.fallback.mean).toBeLessThan(r.uncorrected.mean);
  });
});

describe('mutation gaps in light', () => {
  test('median interpolates between the two middle values', () => {
    const im = img(4, 1, (x) => [20 + x * 40, 20 + x * 40, 20 + x * 40]);
    const s = L.samplePatch(im, 1.5, 0, 2);
    expect(s.n).toBe(4);
    expect(s.lin[0]).toBeCloseTo((srgbToLinear(60 / 255) + srgbToLinear(100 / 255)) / 2, 8);
  });
  test('patch at the right and bottom edges stays inside the image', () => {
    const s = L.samplePatch(img(5, 5, () => [90, 90, 90]), 4, 4, 2);
    expect(s.n).toBe(9);
    expect(Number.isFinite(s.lin[0])).toBe(true);
  });
  test('any one channel at 250 or more counts as clipped', () => {
    const px = [[250, 10, 10], [10, 250, 10], [10, 10, 250], [249, 249, 249]];
    const s = L.samplePatch(img(4, 1, (x) => px[x]), 1.5, 0, 2);
    expect(s.clippedFrac).toBe(0.75);
  });
  test('the light estimate skips clipped pixels and finds the cast and exposure', () => {
    const cast = [1.0, 0.75, 0.45];
    const greys = [0.8, 0.5, 0.3, 0.15];
    const clippedPx = [[255, 120, 60], [120, 252, 60], [120, 120, 250]];
    const im = img(44, 10, (x, y) => {
      if (x >= 40) return clippedPx[y % 3];
      const g = greys[Math.floor(x / 10)];
      return cast.map((c) => Math.round(Math.pow(g * c, 1 / 2.2) * 255));
    });
    const est = L.estimateIlluminant(im, 1);
    const want = cast.map((c) => c / 0.75);
    est.white.forEach((v, i) => expect(v).toBeCloseTo(want[i], 1));
    const lumCast = 0.2126 * cast[0] + 0.7152 * cast[1] + 0.0722 * cast[2];
    expect(est.gain).toBeCloseTo(L.CARD_Y / (0.8 * lumCast), 1);
  });
  test('no card gives the full approximate answer', () => {
    expect(L.confidence({ card: null })).toEqual({ level: 'approximate', label: 'approximate · no white card', approxDE: 8, reasons: ['Tap a white card or paper in the photo for a true color.'] });
  });
  test('a dim bluish card above the dark limit stays high', () => {
    expect(L.confidence({ card: { lin: [0.04, 0.04, 0.06], clippedFrac: 0, spread: 0 } }).level).toBe('high');
  });
});
