import { test, expect } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';

// Count the visible actions of every screen (the tab bar and the header
// avatar left out), to show where the screen rule (1 main action, at most 3 others) fails.
// Writes test-results/screen-actions-PROJECT.json. Only the screens of the last test here must pass.
const ent = (id, name, hex, folderId = null) => ({
  id, name, hex, folderId, savedAt: '2026-12-11T10:00:00.000Z', mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] }, hasThumb: false, hasCard: false,
});
const SCREENS = ['#/', '#/journal', '#/journal?f=f-sun', '#/journal/colors', '#/recipe/B5532E?j=c1', '#/shelf', '#/shelf/yarn', '#/profile', '#/guide'];

test('visible actions per screen', async ({ page }, info) => {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('yd.v1.journal', JSON.stringify(s.J));
    localStorage.setItem('yd.v1.folders', JSON.stringify(s.F));
  }, { J: [ent('c1', 'rust', '#B5532E', 'f-sun'), ent('c2', 'walnut', '#4A3B33')], F: [{ id: 'f-sun', name: 'sunset', parent: null }] });
  const rows = [];
  for (const h of SCREENS) {
    await page.goto('about:blank');
    await page.goto('/' + h);
    await page.waitForTimeout(600);
    rows.push({
      screen: h,
      ...(await page.evaluate(() => {
        const vh = innerHeight;
        const vis = (e) => {
          const b = e.getBoundingClientRect();
          return b.width > 0 && b.height > 0 && b.top < vh && b.bottom > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.nav, .hdr-avatar, [aria-hidden="true"], dialog:not([open])');
        };
        const els = [...document.querySelectorAll('main a, main button, main input, main select, main textarea')].filter(vis);
        return { first: els.length, names: els.map((e) => (e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || e.tagName).trim().slice(0, 30)) };
      })),
    });
  }
  mkdirSync('test-results', { recursive: true });
  writeFileSync(`test-results/screen-actions-${info.project.name}.json`, JSON.stringify(rows, null, 1));
  console.log(rows.map((r) => `${r.screen}: ${r.first} in the first screen`).join('\n'));
  expect(rows).toHaveLength(SCREENS.length);
});

// The exact controls of the first view. A card and its bin button count as content.
test('the screens keep their budget: one main action and at most 3 others', async ({ page }) => {
  const shown = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('main a, main button, main input:not(.sr-only), .result button, .result a')]
        .filter((e) => {
          const b = e.getBoundingClientRect();
          return b.width > 1 && b.height > 1 && b.top < innerHeight && b.bottom > 0 && !e.closest('.nav, .hdr-avatar, [hidden], dialog:not([open])');
        })
        .map((e) => (e.getAttribute('aria-label') || e.textContent || e.id).trim()),
    );
  await page.goto('/#/');
  // The hex field and Go are one action.
  // No Guide button, and the hex field is in the closed fold "type a color".
  expect((await shown()).map((n) => n.replace(/\s+/g, ' ')).sort()).toEqual(['Choose a photo', 'Open camera', 'type a color'].sort());
  const size = (name) => page.locator('main button', { hasText: name }).evaluate((e) => e.getBoundingClientRect().width * e.getBoundingClientRect().height);
  expect(await size('Open camera')).toBeGreaterThanOrEqual(await size('Choose a photo'));
  await page.goto('/#/journal');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/journal/);
  // With no bins and no colors: the two tabs and one main action.
  expect((await shown()).sort()).toEqual(['journal', 'my colors', 'Sample a color'].sort());
});
