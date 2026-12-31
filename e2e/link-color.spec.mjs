// Every link has a color of the app, never the blue or purple of the browser.
import { test, expect } from '@playwright/test';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const part = (id, hex) => ({ id, hex, dos: 1, share: 100 });
const ent = (id, name, hex, links) => ({
  id, name, hex, folderId: 'f-sun', own: true, savedAt: '2026-12-11T10:00:00.000Z', mix: 'C 1.0 g', note: '', conf: null, ...(links && { links }),
  settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook' }, colorway: { style: 'solid', parts: [part('p1', hex)] }, hasThumb: false, hasCard: false,
});
const SEED = {
  journal: [ent('c1', 'Rust', '#B5532E'), ent('c2', 'Sea', '#9CC8B8', { p1: { id: 'k-sea', hex: '#9CC8B8' } })],
  folders: [{ id: 'f-sun', name: 'Sunset', parent: null, style: 'gradient', mix: { parts: [{ id: 'q1', entryId: 'c1', share: 50 }, { id: 'q2', entryId: 'c2', share: 50 }] } }],
  colors: [{ id: 'k-sea', name: 'Sea Glass', lab: [77.5, -18.2, 4.4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' }],
};
// screen: [route, a link that must be there]
const SCREENS = {
  'a bin with a mix': ['/#/journal?f=f-sun', '[data-testid="mix-name"]'],
  'my colors': ['/#/journal/colors', '[data-testid="color-card"]'],
  'a color page': ['/#/color/k-sea', 'main a'],
  'a recipe card': ['/#/recipe/9CC8B8?j=c2', 'main a'],
  'the Guide': ['/#/guide/words', 'main a'],
  'the profile': ['/#/profile', 'main a'],
};

for (const [name, [route, link]] of Object.entries(SCREENS)) {
  test(`the links have a color of the app: ${name}`, async ({ page }) => {
    await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem('yd.v1.' + k, JSON.stringify(v)); }, SEED);
    await page.goto(route);
    await expect(page.locator(link).first()).toBeVisible();
    const blue = await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = '-webkit-link';
      document.body.append(probe);
      const link = getComputedStyle(probe).color;
      probe.remove();
      return [...document.querySelectorAll('a[href]')].filter((a) => [link, 'rgb(0, 0, 238)', 'rgb(85, 26, 139)'].includes(getComputedStyle(a).color)).map((a) => a.textContent.trim());
    });
    expect(blue).toEqual([]);
  });
}
