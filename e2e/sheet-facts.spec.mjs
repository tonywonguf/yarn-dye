import { test, expect } from '@playwright/test';
import { fakeKeyboard, unfold, keepMoreOpen } from './helpers.mjs';
import { settle } from './frames/run.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// A sheet shows the thing that it is about (a color, a mix, the value the user tapped) in its
// head, also when the page is scrolled down, when the sheet scrolls and when the keyboard is open.
const photo = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const RUST = '#B5532E';
const SEA = [77.5, -18.2, 4.4];
const part = (id, hex) => ({ id, hex, dos: 1, share: 100 });
const ent = (id, name, hex, folderId = null, parts = [part('p1', hex)], style = 'solid') => ({
  id, name, hex, folderId, own: true, savedAt: '2026-12-11T10:00:00.000Z', mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' }, colorway: { style, parts }, hasThumb: false, hasCard: false,
});
const SEED = {
  journal: [ent('c1', 'Rust', RUST, 'f-sun'), ent('c2', 'Saffron', '#E3A72F', 'f-sun'), { ...ent('c3', 'Sea', '#4FA39A'), links: { p1: { id: 'k-sea', hex: '#4FA39A' } } }, ent('c4', 'Harbor', '#4FA39A', null, [part('p1', '#4FA39A'), part('p2', '#6C5B7B')], 'gradient'), ...Array.from({ length: 24 }, (_, i) => ent('m' + i, 'Moss ' + i, '#5D7A2' + (i % 10)))],
  folders: [{ id: 'f-gone', name: 'Dusk', parent: null, style: 'gradient', mix: { parts: [{ id: 'q3', entryId: 'left', hex: '#6C5B7B', share: 100 }] } }, { id: 'f-sun', name: 'Sunset', parent: null, style: 'gradient', mix: { parts: [{ id: 'q1', entryId: 'c1', share: 50 }, { id: 'q2', entryId: 'c2', share: 50 }] } }, { id: 'f-best', name: 'Best sellers', parent: null }],
  yarn: [{ id: 'y-1', brand: 'Knit Picks', name: 'Bare Stroll', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', wpi: null, g: 100, len: null, unit: 'yd', skeins: 6, photo: false, notes: '' }],
  colors: [{ id: 'k-sea', name: 'Sea Glass', lab: SEA, tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' }],
};
const RECIPE = '/#/recipe/B5532E?j=c1';
const BIN = '/#/journal?f=f-sun';
const COLOR = '/#/color/k-sea';
const btn = (p, name) => p.getByRole('button', { name }).first();
const options = async (p, name) => {
  await btn(p, 'bin options').click();
  await settle(p, { sheetOpen: true });
  await p.locator('dialog[open]').getByRole('button', { name }).click();
};

// ball: the color in the head. hank: the small skein of a mix. value: the text of the value the user tapped.
const CASES = [
  { id: 'rename a color', at: COLOR, open: (p) => btn(p, 'Rename Sea Glass').click(), title: 'rename Sea Glass', ball: 'banner', kb: true },
  // The name is text, and its button is in the fold "more".
  { id: 'name a saved color', at: RECIPE, open: (p) => p.getByTestId('recipe-rename').click(), title: 'name this color', ball: RUST, kb: true },
  { id: 'rename a named color from its recipe card', at: '/#/recipe/4FA39A?j=c3', open: (p) => p.getByTestId('recipe-rename').click(), title: 'rename Sea Glass', ball: 'banner', kb: true },
  { id: 'rename a colorway', at: '/#/recipe/4FA39A?j=c4', open: (p) => p.getByTestId('recipe-rename').click(), title: 'rename Harbor', hank: true, kb: true },
  { id: 'move a colorway', at: '/#/recipe/4FA39A?j=c4', open: (p) => btn(p, /move to bin/).click(), title: 'move Harbor', hank: true },
  { id: 'move from the recipe card', at: RECIPE, open: (p) => btn(p, /move to bin/).click(), title: 'move Rust', ball: RUST, kb: true },
  { id: 'move from the journal', at: BIN, open: (p) => btn(p, 'Move Rust to a bin').click(), title: 'move Rust', ball: RUST, kb: true },
  { id: 'add a color to a bin', at: COLOR, open: (p) => btn(p, 'Add to bin').click(), title: 'add Sea Glass to a bin', ball: 'banner', kb: true },
  { id: 'log a batch', at: COLOR, open: (p) => btn(p, 'Log a batch').click(), title: 'log a batch of Sea Glass', ball: 'banner' },
  { id: 'style of a bin', at: BIN, open: (p) => options(p, /^Style/), title: 'style of Sunset', hank: true },
  { id: 'add to the mix', at: BIN, open: (p) => p.getByTestId('mix-add').click(), title: 'add color to the mix', hank: true, long: true },
  { id: 'replace a color of the mix', at: '/#/journal?f=f-gone', open: (p) => p.getByTestId('mix-replace').click(), title: 'replace with', ball: '#6C5B7B' },
  { id: 'make a colorway', at: RECIPE, open: (p) => btn(p, 'Make a colorway').click(), title: 'new colorway', ball: RUST, kb: true },
  { id: 'see it knitted', at: RECIPE, open: (p) => btn(p, 'See it knitted').click(), title: 'Rust, knitted', chips: true, tall: true },
  { id: 'see a colorway knitted', at: '/#/recipe/4FA39A?j=c4', open: (p) => btn(p, 'See it knitted').click(), title: 'Harbor, knitted', chips: true, tall: true },
  { id: 'what is yarn weight', at: RECIPE, open: (p) => btn(p, 'What is yarn weight?').click(), title: 'Yarn weight', value: '100 g' },
  { id: 'which yarn', at: RECIPE, open: async (p) => (await p.locator('#ypick').selectOption('y-1'), await btn(p, 'Which yarn takes acid dye?').click()), title: 'Which yarn takes acid dye', value: 'Knit Picks Bare Stroll' },
  { id: 'rounding', at: RECIPE, open: async (p) => (await unfold(p, /recipe settings/), await settle(p), await btn(p, 'What is notebook or precise?').click()), title: 'Notebook or precise', value: 'notebook' },
  { id: 'rounding on the profile', at: '/#/profile', open: (p) => btn(p, 'What is notebook or precise?').click(), title: 'Notebook or precise', value: 'precise', set: { settings: { rounding: 'precise' } } },
  { id: 'styles of a saved colorway', at: '/#/recipe/4FA39A?j=c4', open: (p) => btn(p, 'What are colorway styles?').click(), title: 'Colorway styles', value: 'gradient' },
  { id: 'styles', at: BIN, open: (p) => btn(p, 'What are colorway styles?').click(), title: 'Colorway styles', value: 'gradient' },
];

const head = (page) =>
  page.evaluate(() => {
    const d = document.querySelector('dialog.sheet-dlg[open]');
    const seen = visualViewport.height;
    // Seen: whole inside the free part of the screen, and nothing of the page or the sheet on top of it.
    const ok = (e) => {
      if (!e) return false;
      const b = e.getBoundingClientRect();
      const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return b.width > 0 && b.top >= 0 && b.bottom <= seen && !!t && (e.contains(t) || t.contains(e));
    };
    const about = d.querySelector('.sheet-head .sheet-about');
    const fill = about && about.querySelector('.fill');
    const value = d.querySelector('.explain-v');
    // The color of the page: the banner of a color page, or the drawn skein of a recipe card.
    const banner = document.querySelector('main .banner > .fill, main .hero .hank');
    const p = d.querySelector('.sheet-panel').getBoundingClientRect();
    return {
      title: ok(d.querySelector('h2')) ? d.querySelector('h2').textContent : null,
      ball: ok(fill) ? getComputedStyle(fill).backgroundColor : null,
      banner: banner && getComputedStyle(banner)[banner.classList.contains('hank') ? 'color' : 'backgroundColor'],
      hank: ok(about && about.querySelector('.cw-hank')),
      value: ok(value) ? value.textContent : null,
      share: p.height / innerHeight,
      scrolls: d.querySelector('.sheet-panel').scrollHeight > d.querySelector('.sheet-panel').clientHeight + 1,
    };
  });
const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

test.use({ serviceWorkers: 'block' });
test.beforeEach(async ({ page }) => {
  await fakeKeyboard(page);
  await page.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) localStorage.setItem('yd.v1.' + k, JSON.stringify(v));
  }, SEED);
});

for (const c of CASES)
  test(`the sheet shows what it is about: ${c.id}`, async ({ page }) => {
    if (c.set) await page.addInitScript((x) => Object.entries(x).forEach(([k, v]) => localStorage.setItem('yd.v1.' + k, JSON.stringify(v))), c.set);
    await page.goto(c.at);
    await settle(page);
    await c.open(page);
    await settle(page, { sheetOpen: true });
    const facts = async (when) => {
      const h = await head(page);
      expect(h.title, when).toBe(c.title);
      if (c.ball) expect(h.ball, when).toBe(c.ball === 'banner' ? h.banner : rgb(c.ball));
      if (c.hank) expect(h.hank, when).toBe(true);
      if (c.value) expect(h.value, when).toBe(c.value);
      // The preview has both colors with their names on its picture, and no ball: the item has the mixed one.
      if (c.chips) expect([h.ball, h.hank, await page.getByTestId('pv-wanted').innerText(), await page.getByTestId('pv-mixed').innerText()], when).toEqual([null, false, 'wanted', 'mixed']);
      return h;
    };
    const h = await facts('open');
    // A sheet leaves at least 38 percent of the screen to the page. A picture sheet leaves a strip (DESIGN.md, sheets).
    expect(h.share).toBeLessThanOrEqual(c.tall ? 0.925 : 0.625);
    if (c.long) {
      expect(h.scrolls).toBe(true);
      await page.evaluate(() => (document.querySelector('dialog[open] .sheet-panel').scrollTop = 400));
      await facts('scrolled');
    }
    if (c.kb) {
      await page.evaluate(() => window.__kb(300));
      await settle(page, { sheetOpen: true });
      await facts('keyboard open');
    }
  });

test('the sheet shows what it is about: name a sampled color, keyboard open', async ({ page }) => {
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(photo);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await settle(page);
  const f = await page.locator('.finder').boundingBox();
  await page.touchscreen.tap(f.x + f.width * 0.7, f.y + f.height * 0.45);
  const hex = page.getByTestId('hex');
  await expect(hex).toHaveText(/#[0-9A-F]{6}/);
  await settle(page);
  const picked = (await hex.textContent()).match(/#[0-9A-F]{6}/)[0];
  await btn(page, /Name this color/).click();
  await settle(page, { sheetOpen: true });
  await page.evaluate(() => window.__kb(300));
  await settle(page, { sheetOpen: true });
  const h = await head(page);
  expect(h.title).toBe('name this color');
  expect(h.ball).toBe(rgb(picked));
});

test('the sheet shows what it is about: a pinch', async ({ page }) => {
  await page.goto('/#/recipe/FA1212');
  await unfold(page, /recipe settings/);
  await page.getByRole('button', { name: 'precise', exact: true }).click();
  await settle(page);
  const line = page.getByTestId('pot-line').filter({ has: page.locator('.pinch') }).first();
  const jar = await line.locator('.swap-on .dye-name').textContent();
  const grams = (await line.locator('.grams').textContent()).replace(' stock', '');
  // The explainer of a pinch is in the fold "more".
  await page.getByRole('button', { name: /^What is a pinch of/ }).first().click();
  await settle(page, { sheetOpen: true });
  expect((await head(page)).value).toBe(`${jar} · ${grams}`);
});
