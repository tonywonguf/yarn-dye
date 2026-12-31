// Nothing on the recipe card moves when the user picks another mix. Runs on the two phone
// sizes, on desktop-1280, and in WebKit with the iPhone 15 device where that browser is installed.
// The recorder reads the place of each part in each frame, so a jump that the page corrects a frame later counts too.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { layerHeights } from '../src/jar.js';
import { roleOf } from '../src/mix.js';
import { dyeNames, readJar, unfold, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

test.use({ serviceWorkers: 'block' });

const FOLD = /other ways to mix this color/;
const PX = 1; // the largest move of a part, in CSS px
const YARN = [{ id: 'y-1', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 100, skeins: 4 }];
const { dyes } = JSON.parse(readFileSync(new URL('../src/data/catalog.json', import.meta.url), 'utf8'));
const jarOf = (id) => dyes.map((d) => ({ ...d, id: `${d.brand} ${d.number}`, role: roleOf(d.hex) })).find((d) => d.id === id);
const rows = (page) => page.getByTestId('mix-row');

const seed = (page, lists) =>
  page.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem('yd.v1.' + k, JSON.stringify(v));
  }, lists);
const open = async (page, hex, { width, height = 800, text = 1, yarnG } = {}) => {
  if (width) await page.setViewportSize({ width, height });
  if (text !== 1) await page.addInitScript((k) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${k * 100}%`)), text);
  await page.goto('/#/recipe/' + hex);
  await expect(page.locator('.jar-art')).toBeVisible();
  if (yarnG) {
    await page.locator('#yarn').fill(String(yarnG));
    await page.locator('#yarn').blur();
  }
  await page.evaluate(() => document.fonts.ready);
  await unfold(page, FOLD);
  await quiet(page);
};
// No motion for 10 frames.
const quiet = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        let still = 0;
        const tick = () => {
          still = document.getAnimations().some((a) => a.playState === 'running') || document.querySelector('[style*="will-change"]') ? 0 : still + 1;
          if (still > 10) done();
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );

// Each frame: the scroll, and the box of each part of the card. A part that comes or goes counts as a move.
const record = (page) =>
  page.evaluate(() => {
    const parts = () => {
      const out = { scroll: [scrollX, scrollY, document.documentElement.scrollHeight, 0] };
      const put = (key, e) => {
        const r = e.getBoundingClientRect();
        if (r.width || r.height) out[key] = [r.x, r.y, r.width, r.height];
      };
      const all = (name, sel) => document.querySelectorAll(sel).forEach((e, i) => put(`${name} ${i}`, e));
      all('glass', '.jar-glass');
      all('dye line', '.dye-line');
      all('grams', '.dye-line .grams');
      all('tick', '.dye-tick');
      all('row', '.mix-row');
      all('row text', '.mix-text');
      all('card', '.screen .card');
      all('under the pot', '.pot-card > *');
      all('tag line', '.tag-line');
      all('actions', '.card-actions, .meta-grid, .save-bar');
      return out;
    };
    const film = (window.__film = { frames: [], scrolls: 0, on: true });
    const scrollBy = window.scrollBy;
    window.scrollBy = (...a) => {
      film.scrolls += 1;
      scrollBy.apply(window, a);
    };
    const tick = () => {
      if (!film.on) return;
      film.frames.push(parts());
      requestAnimationFrame(tick);
    };
    film.frames.push(parts());
    requestAnimationFrame(tick);
  });
// The largest move of each part from its first place, and how often its way turns.
const verdict = (page) =>
  page.evaluate(() => {
    const { frames, scrolls } = window.__film;
    window.__film.on = false;
    const keys = [...new Set(frames.flatMap((f) => Object.keys(f)))];
    const moved = [];
    let flips = 0;
    let most = 0;
    for (const k of keys) {
      const gone = frames.filter((f) => !f[k]).length;
      if (gone) {
        moved.push(`${k} is not there in ${gone} of ${frames.length} frames`);
        continue;
      }
      for (const [i, side] of ['x', 'y', 'width', 'height'].entries()) {
        const v = frames.map((f) => f[k][i]);
        const far = Math.max(...v.map((x) => Math.abs(x - v[0])));
        most = Math.max(most, far);
        if (far > 1) moved.push(`${k}: ${side} moved ${far.toFixed(1)} px`);
        const d = v.slice(1).map((x, n) => x - v[n]).filter((x) => Math.abs(x) > 0.5);
        flips += d.slice(1).filter((x, n) => Math.sign(x) !== Math.sign(d[n])).length;
      }
    }
    return { moved, flips, scrolls, most, frames: frames.length };
  });
const steady = async (page, what) => {
  const v = await verdict(page);
  test.info().annotations.push({ type: 'steady', description: `${what}: ${v.frames} frames, most ${v.most.toFixed(2)} px, ${v.flips} flips, ${v.scrolls} scrolls` });
  expect(v.frames, what).toBeGreaterThan(5);
  expect(v.moved, what).toEqual([]);
  expect(v.flips, what).toBe(0);
  expect(v.scrolls, what).toBe(0);
  expect(v.most, what).toBeLessThanOrEqual(PX);
};
// Bring the row into view first, so the scroll of the tap is not in the film.
const tap = async (page, i) => {
  await rows(page).nth(i).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await quiet(page);
  await record(page);
  await rows(page).nth(i).click();
  await expect(rows(page).nth(i).getByRole('radio')).toBeChecked();
  await quiet(page);
};

const SIZES = [
  { width: 390, height: 844 },
  { width: 320, height: 640 },
  { width: 1280, height: 800 },
  { width: 390, height: 844, text: 1.5 },
];
for (const size of SIZES) {
  const name = `${size.width} px${size.text ? ', large text' : ''}`;
  test(`each switch of the mix, ${name}`, async ({ page }) => {
    for (const hex of ['FF6F61', 'B5532E']) {
      await page.goto('about:blank');
      await open(page, hex, size);
      for (const i of [2, 1, 3, 0]) {
        await tap(page, i);
        await steady(page, `#${hex}, row ${i}, ${name}`);
      }
    }
  });
}

test('ten fast taps', async ({ page }) => {
  await open(page, 'FF6F61', { yarnG: 400 });
  await rows(page).nth(1).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await quiet(page);
  await record(page);
  await page.evaluate(async () => {
    const r = [...document.querySelectorAll('.mix-row input')];
    for (const i of [2, 0, 3, 1, 2, 3, 0, 1, 3, 2]) {
      r[i].click();
      await new Promise((done) => setTimeout(done, 70));
    }
  });
  await quiet(page);
  await steady(page, 'ten fast taps');
  await expect(rows(page).nth(2).getByRole('radio')).toBeChecked();
});

test('ten fast taps with a slow processor', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can slow the processor down');
  test.slow();
  await open(page, 'B5532E');
  await rows(page).nth(1).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await quiet(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await record(page);
  await page.evaluate(async () => {
    const r = [...document.querySelectorAll('.mix-row input')];
    for (const i of [2, 0, 3, 1, 2, 3, 0, 1, 3, 2]) {
      r[i].click();
      await new Promise((done) => setTimeout(done, 70));
    }
  });
  await quiet(page);
  await steady(page, 'ten fast taps, processor 4 times slower');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
});

test('the way back to the best match, and a dye that is in the pot already', async ({ page }) => {
  await open(page, 'FF6F61');
  await page.getByRole('button', { name: /^In the pot: .*620 Hot Fuchsia/ }).click();
  await quiet(page);
  await tap(page, 2);
  await expect(page.getByTestId('in-pot')).toHaveText('Also in the pot: 620 Hot Fuchsia.');
  // The dye line of the checked dye keeps its place. Its check goes away with the dye.
  await steady(page, 'a pick with a dye in the pot');
  const back = page.getByRole('button', { name: 'Back to the best match' });
  await back.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await quiet(page);
  await record(page);
  await back.click();
  await expect(rows(page).first().getByRole('radio')).toBeChecked();
  await quiet(page);
  await steady(page, 'back to the best match');
});

test('a pick from outside the closest mixes, on a shelf with many jars', async ({ page }) => {
  const shelf = ['Jacquard 608', 'Jacquard 643', 'Jacquard 620', 'Dharma 445', 'Jacquard 601', 'Dharma 401', 'Jacquard 602'].map(jarOf);
  const jars = { magenta: 'Jacquard 643', yellow: 'Jacquard 601' };
  const settings = { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook', jars };
  const entry = { id: 'c-1', name: 'Coral', hex: '#FF6F61', folderId: null, savedAt: '2026-12-11T10:00:00.000Z', mix: 'M 0.2 g', note: '', conf: null, settings, colorway: { style: 'solid', parts: [{ id: 'p1', hex: '#FF6F61', dos: 1, share: 100 }] }, hasThumb: false, hasCard: false };
  await seed(page, { shelf, journal: [entry] });
  await open(page, 'FF6F61?j=c-1');
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).nth(4).getByRole('radio')).toBeChecked();
  expect(await dyeNames(page)).toEqual(['643 Magenta', '601 Sun Yellow']);
  for (const i of [0, 4, 2]) {
    await tap(page, i);
    await steady(page, `row ${i} of 5`);
  }
  await expect(rows(page)).toHaveCount(5);
});

test('a saved color with a colorway from the time before bins had styles', async ({ page }) => {
  const parts = [{ id: 'p1', hex: '#FF6F61', dos: 1, share: 50 }, { id: 'p2', hex: '#B5532E', dos: 1, share: 50 }];
  const settings = { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' };
  const entry = { id: 'c-1', name: 'Coral', hex: '#FF6F61', folderId: null, savedAt: '2026-12-11T10:00:00.000Z', mix: 'M 0.2 g', note: '', conf: null, settings, colorway: { style: 'gradient', parts }, hasThumb: false, hasCard: false };
  await seed(page, { journal: [entry] });
  await open(page, 'FF6F61?j=c-1', { width: 320, height: 640 });
  const first = page.getByTestId('cw-dyes').first().locator('.swap-on');
  await expect(first).toHaveText(['620 Hot Fuchsia', '445 Fluorescent Lemon']);
  await tap(page, 2);
  await steady(page, 'a colorway below the pot');
  await expect(first).toHaveText(['643 Magenta', '601 Sun Yellow']);
});

test('the card of a yarn base with 3 skeins', async ({ page }) => {
  await seed(page, { yarn: YARN, colors: [{ id: 'k-coral', name: 'Coral', lab: [67.3, 52.8, 33.6], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' }] });
  await open(page, 'FF6F61?c=k-coral');
  await page.selectOption('#ypick', 'y-1');
  const more = page.getByRole('group', { name: 'Skeins to dye' }).getByRole('button', { name: 'One skein more' });
  await more.click();
  await more.click();
  await expect(page.getByTestId('each-skein')).toContainText('Stock for each of 3 skeins:');
  for (const i of [2, 1, 3, 0]) {
    await tap(page, i);
    await steady(page, `row ${i}, 3 skeins`);
  }
});

// The middle of each dye line, in px from the top of the drawing.
const middles = (page) =>
  page.evaluate(() => {
    const top = document.querySelector('.jar-art').getBoundingClientRect().top;
    return [...document.querySelectorAll('.dye-line')].map((li) => li.getBoundingClientRect().top + li.getBoundingClientRect().height / 2 - top);
  });

// The app has font-display: optional, so late font files do not change a page that shows. The text changes its size here.
test('without the fonts of the app, and with another font later', async ({ page }) => {
  await page.route('**/*.woff2', (route) => route.abort());
  await open(page, 'FF6F61');
  await tap(page, 2);
  await steady(page, 'system font');
  const wide = async () => (await page.locator('.dye-line .grams small').first().boundingBox()).width;
  const before = await wide();
  await page.addStyleTag({ content: '* { font-family: monospace !important; }' });
  expect(await wide()).not.toBe(before);
  await quiet(page);
  await tap(page, 0);
  await steady(page, 'another font');
  const j = await readJar(page);
  (await middles(page)).forEach((y, i) => expect(Math.abs(j.lines[i].to - y)).toBeLessThan(1));
});

test('with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, 'FF6F61');
  await tap(page, 2);
  await steady(page, 'reduced motion');
  // Nothing fades and nothing slides: no animation starts on the card.
  await page.evaluate(() => {
    window.__ran = [];
    for (const kind of ['animationstart', 'transitionrun']) document.querySelector('.pot-card').addEventListener(kind, (e) => e.elapsedTime < 1 && getComputedStyle(e.target)[kind === 'transitionrun' ? 'transitionDuration' : 'animationDuration'] !== '0s' && window.__ran.push(`${kind} ${e.target.getAttribute('class')}`));
  });
  await rows(page).nth(3).click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__ran)).toEqual([]);
});

// The jar on the screen: its box from the top left of the dye pot, and its numbers.
const theJar = async (page) => ({
  ...(await readJar(page)),
  box: await page.evaluate(() => {
    const [g, p] = ['.jar-glass', '.pour'].map((q) => document.querySelector(q).getBoundingClientRect());
    return [g.x - p.x, g.y - p.y, g.width, g.height].map((v) => Math.round(v * 10) / 10);
  }),
});
const stocks = async (page) => (await page.locator('[data-testid^="stock-"]').allTextContents()).map((t) => parseFloat(t));

for (const size of SIZES) {
  const name = `${size.width} px${size.text ? ', large text' : ''}`;
  test(`one size of the jar, ${name}`, async ({ page }) => {
    test.slow(); // 7 colors with each of their mixes: 29 to 34 s, and the usual limit is 30 s
    const seen = [];
    // One dye, two dyes and three dyes: the method never gives four.
    for (const [hex, n] of [['000000', 1], ['C3C3B4', 1], ['FF6F61', 2], ['A5A569', 2], ['5E7F5A', 3], ['B5532E', 3], ['00000F', 3]]) {
      await page.goto('about:blank');
      await open(page, hex, size).catch(async (e) => {
        if (n > 1) throw e; // one black jar on the shelf: no other mix, and no fold
      });
      await expect(page.locator('.dye-line')).toHaveCount(n);
      const g = await stocks(page);
      for (let i = 0; i < Math.max(1, await rows(page).count()); i++) {
        if (i > 0) await tap(page, i);
        const j = await theJar(page);
        seen.push(j.box);
        const what = `#${hex}, mix ${i}`;
        expect(j.box, what).toEqual(seen[0]);
        // The liquid starts at one line and ends at the bottom. Each layer is its share of the grams.
        expect(j.layers.length, what).toBe(n);
        expect(j.layers[0].y, what).toBe(24);
        const total = j.layers.reduce((a, l) => a + l.h, 0);
        expect(Math.abs(24 + total - (j.glass[1] + j.glass[3])), what).toBeLessThan(4);
        layerHeights(g, total, 8).forEach((h, k) => expect(Math.abs(j.layers[k].h - h), `${what}, layer ${k}`).toBeLessThan(1));
        j.layers.slice(1).forEach((l, k) => expect(Math.abs(l.y - j.layers[k].y - j.layers[k].h), what).toBeLessThan(0.3));
        // The lines: from the middle of the layer to the middle of the dye line, in the same order, so they do not cross.
        const mids = await middles(page);
        expect(j.lines.length, what).toBe(n);
        j.lines.forEach((l, k) => {
          expect(Math.abs(l.from - j.layers[k].y - j.layers[k].h / 2), what).toBeLessThan(0.3);
          expect(Math.abs(l.to - mids[k]), what).toBeLessThan(1);
          expect(l.fill, what).toBe(j.layers[k].fill);
          if (k > 0) expect(Math.min(l.from - j.lines[k - 1].from, l.to - j.lines[k - 1].to), what).toBeGreaterThan(0);
        });
      }
    }
  });
}

// The border of each layer, the end of each line and the box of the glass, in each frame.
const watchJar = (page) =>
  page.evaluate(() => {
    const film = (window.__jar = { frames: [], on: true });
    const at = (e) => new DOMMatrix(getComputedStyle(e).transform);
    const tick = () => {
      if (!film.on) return;
      const p = document.querySelector('.pour').getBoundingClientRect();
      const g = document.querySelector('.jar-glass').getBoundingClientRect();
      const leads = [...document.querySelectorAll('.jar-lead')].map(at);
      film.frames.push({ glass: [g.x - p.x, g.y - p.y, g.width, g.height], y: [...document.querySelectorAll('.jar-art [data-h]')].map((e) => at(e).f), from: leads.map((m) => m.f), to: leads.map((m) => m.f + m.d) });
      requestAnimationFrame(tick);
    };
    tick();
  });
const jarFilm = (page) =>
  page.evaluate(() => {
    window.__jar.on = false;
    return window.__jar.frames;
  });

test('other shares: the borders slide one way to their place, and the glass stays', async ({ page }) => {
  await seed(page, { yarn: YARN, colors: [{ id: 'k-coral', name: 'Coral', lab: [67.3, 52.8, 33.6], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' }] });
  // What the user does, the color, the button with its number of fast taps, and a step before it.
  const cases = [
    ['their recipe for a yarn base', 'FF6F61?c=k-coral', 'More magenta', 5, async () => page.selectOption('#ypick', 'y-1')],
    ['the rounding brings a very small dye', 'FA1212', 'precise', 1, async () => unfold(page, /recipe settings/)],
    ['the depth', 'B5532E', 'Deeper shade', 1, async () => {}],
  ];
  for (const [what, hex, button, taps, before] of cases) {
    await page.goto('about:blank');
    await page.goto('/#/recipe/' + hex);
    await expect(page.locator('.jar-art')).toBeVisible();
    await before();
    await page.waitForTimeout(700); // the first place of a layer does not slide
    await quiet(page);
    await watchJar(page);
    for (let i = 0; i < taps; i++) await page.getByRole('button', { name: button, exact: true }).click();
    await page.waitForTimeout(100);
    await quiet(page);
    const f = await jarFilm(page);
    for (const x of f) x.glass.forEach((v, i) => expect(Math.abs(v - f[0].glass[i]), `${what}: the glass`).toBeLessThanOrEqual(0.5));
    let moved = 0;
    for (const part of ['y', 'from']) {
      f[0][part].forEach((_, i) => {
        const v = f.map((x) => x[part][i]);
        const [a, b] = [v[0], v.at(-1)];
        if (Math.abs(b - a) < 0.5) return;
        moved += 1;
        const d = v.slice(1).map((x, n) => (x - v[n]) * Math.sign(b - a));
        expect(Math.min(...d), `${what}: ${part} ${i} does not turn`).toBeGreaterThan(-0.05);
        expect(v.filter((x) => Math.abs(x - a) > 0.05 && Math.abs(x - b) > 0.05).length, `${what}: ${part} ${i} slides`).toBeGreaterThan(3);
      });
    }
    expect(moved, what).toBeGreaterThan(0);
    // The lines keep their order in each frame.
    for (const x of f) for (const k of ['from', 'to']) for (let i = 1; i < 4; i++) expect(x[k][i] - x[k][i - 1], what).toBeGreaterThan(-0.05);
  }
});

test('a new screen width: the jar is in its new place at once', async ({ page }) => {
  await open(page, '5E7F5A', { width: 390, height: 844 });
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    window.__slid = 0;
    document.querySelector('.pour').addEventListener('transitionrun', () => (window.__slid += 1));
  });
  const was = await readJar(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await expect.poll(async () => (await readJar(page)).lines[2].to).not.toBe(was.lines[2].to);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__slid)).toBe(0);
  const j = await readJar(page);
  (await middles(page)).forEach((y, i) => expect(Math.abs(j.lines[i].to - y)).toBeLessThan(1));
  expect(j.glass[3]).toBe(was.glass[3]); // the height
});

test('another dye only: the borders and the lines stay where they are', async ({ page }) => {
  await open(page, 'B5532E');
  await page.waitForTimeout(700);
  await watchJar(page);
  for (const i of [1, 2, 3]) {
    await rows(page).nth(i).click();
    await page.waitForTimeout(250);
  }
  await quiet(page);
  const f = await jarFilm(page);
  expect(f.length).toBeGreaterThan(20);
  for (const x of f) for (const k of ['y', 'from', 'to']) x[k].forEach((v, i) => expect(Math.abs(v - f[0][k][i])).toBeLessThanOrEqual(0.5));
});
