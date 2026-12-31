// The proof that the sweep sees: one planted fault for each flag, and no flag without one.
//   npx playwright test -c playwright.sweep.config.mjs plant
import { test, expect } from '@playwright/test';
import { judge } from './analyze.mjs';
import { crawl } from './crawl.mjs';

// The control: the fold "more about this color" on the page of a color. The fault is on the last heading over it that
// the user sees.
const only = /kit\.jsx:\d+ onClick/;
const FOLD = '[aria-controls="color-more"]';
// `type`: the event that starts the fault. `act`: what it does to the heading.
const plant = (type, act) => `addEventListener('${type}', (e) => {
  const fold = e.target.closest('${FOLD}');
  if (!fold) return;
  const h = [...document.querySelectorAll('main h1, main h2')].filter((x) => x.getBoundingClientRect().height && x.getBoundingClientRect().top >= 0 && x.getBoundingClientRect().bottom < fold.getBoundingClientRect().top).at(-1);
  (${act})(h);
}, true);`;
const FAULTS = {
  finger: plant('pointerdown', "(h) => { h.style.position = 'relative'; h.style.top = '3px'; }"),
  jump: plant('click', "(h) => { h.style.position = 'relative'; h.style.left = '4px'; }"),
  jitter: plant('click', "(h) => { h.style.position = 'relative'; h.style.left = '9px'; setTimeout(() => (h.style.left = ''), 60); }"),
  late: plant('click', "(h) => { h.style.position = 'relative'; setTimeout(() => (h.style.left = '9px'), 500); }"),
  flash: plant('click', "(h) => { h.style.visibility = 'hidden'; setTimeout(() => (h.style.visibility = ''), 60); }"),
  scroll: plant('click', '() => setTimeout(() => scrollBy(0, -20), 30)'),
  soft: plant('click', "(h) => { let y = 40; h.style.marginTop = '40px'; const go = () => { h.style.transform = `translateY(-${y}px)`; y = Math.max(0, y - 4); if (y) requestAnimationFrame(go); else h.style.transform = ''; }; go(); }"),
  sideways: plant('click', "() => document.querySelector('main').insertAdjacentHTML('beforeend', '<i style=\"display:block;width:120vw;height:1px\"></i>')"),
};
// What the press on the fold gives for the headings and for the page.
const run = async (page, p) => {
  const r = await crawl(page, { set: 'usual', root: 'color', only, plant: p });
  const takes = r.takes.filter((t) => t.name.startsWith('more about this color'));
  expect(takes.length).toBe(1);
  return judge(takes).filter((e) => /^h[12]/.test(e.what) || e.what === 'page');
};

test('without a fault, the fold gives no flag', async ({ page }) => {
  expect(await run(page, null)).toEqual([]);
});
for (const [flag, p] of Object.entries(FAULTS))
  test(`a planted fault: ${flag}`, async ({ page }) => {
    expect((await run(page, p)).map((e) => e.flag)).toContain(flag);
  });
