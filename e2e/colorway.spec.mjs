import { test, expect } from '@playwright/test';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// Colorways (src/colorway.js, FEEL.md 6b). An old colorway on an
// entry is read-only, and a new mix lives in a bin (e2e/bin-mix.spec.mjs). The drag tests run on the bin
// mix, which uses the same useReorder. Runs on both phone profiles and on desktop-1280.

// The field set of an entry from an older version, with made-up values and no colorway.
const OLD = {
  id: 'c-old-1', hex: '#7CCEF7', name: 'Pale Turquoise', mix: 'C 9.0 g · M 3.0 g · K 1.0 g',
  conf: { level: 'good', label: 'true color · white card', approxDE: 2, reasons: [] },
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, folderId: null, note: 'sock blank',
  savedAt: '2026-12-19T22:14:05.120Z', photoId: 'c-old-1', photoSize: { w: 3024, h: 4032 }, tap: { x: 0.5, y: 0.4 },
  card: null, light: { est: [0.98, 1, 1.06], card: false }, hasThumb: false, hasCard: false,
};
const THREE = { style: 'variegated', parts: [{ id: 'a', hex: '#E8457A', dos: 1, share: 40 }, { id: 'b', hex: '#7CCEF7', dos: 1.5, share: 35 }, { id: 'c', hex: '#F4C542', dos: 1, share: 25 }] };
const NEW = { ...OLD, id: 'c-new-1', hex: '#E8457A', name: 'Raspberry', photoId: undefined, colorway: THREE };

// A gradient bin with three linked colors, for the drag tests.
const solid = (id, name, hex) => ({ ...OLD, id, name, hex, photoId: undefined, folderId: 'f-g', note: '', colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] } });
const BIN_J = [solid('e-a', 'rust', '#B5532E'), solid('e-b', 'saffron', '#E3A72F'), solid('e-c', 'plum', '#6B3A5E')];
const BIN = { id: 'f-g', name: 'sunset', parent: null, style: 'gradient', mix: { parts: [{ id: 'a', entryId: 'e-a', share: 40, hex: '#B5532E' }, { id: 'b', entryId: 'e-b', share: 35, hex: '#E3A72F' }, { id: 'c', entryId: 'e-c', share: 25, hex: '#6B3A5E' }] } };
const GRIP = { 1: 'rust', 2: 'saffron', 3: 'plum' };

async function seed(page, journal, folders = []) {
  await page.addInitScript(([j, f]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('yd.v1.journal', JSON.stringify(j));
    localStorage.setItem('yd.v1.folders', JSON.stringify(f));
  }, [journal, folders]);
}
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal')));
const storedMix = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.folders'))[0].mix.parts.map((p) => p.id));
const frames = (page, n) => page.evaluate((n) => new Promise((r) => { const t = () => (n-- <= 0 ? r() : requestAnimationFrame(t)); t(); }), n);
const ids = (page) => page.getByTestId('mix-part').evaluateAll((els) => els.map((e) => e.dataset.part));
const openEntry = (page, e) => page.goto(`/#/recipe/${e.hex.slice(1)}?j=${e.id}`);
const openBin = async (page) => {
  await seed(page, BIN_J, [BIN]);
  await page.goto('/#/journal?f=f-g');
  await expect(page.getByTestId('mix-part')).toHaveCount(3);
};

test.describe('colorway card', () => {
  test('an old solid entry has no colorway card and loses no data', async ({ page }) => {
    await seed(page, [OLD]);
    await openEntry(page, OLD);
    await expect(page.getByRole('heading', { name: 'your dye pot' })).toBeVisible();
    await expect(page.getByTestId('colorway')).toHaveCount(0);
    expect(await stored(page)).toEqual([OLD]);
  });

  test('an old colorway is read-only: preview, parts and dye lines, no editing', async ({ page }) => {
    await seed(page, [NEW]);
    await openEntry(page, NEW);
    const card = page.getByTestId('colorway');
    await expect(card).toBeVisible();
    await expect(card.getByTestId('cw-style-name')).toHaveText('variegated');
    await expect(card.getByTestId('cw-readonly')).toBeVisible();
    await expect(card.getByTestId('cw-part')).toHaveCount(3);
    await expect(card.getByTestId('cw-preview')).toHaveAttribute('data-style', 'variegated');
    const fills = await card.getByTestId('cw-preview').evaluate((el) => [...el.querySelectorAll('.cw-knit ellipse')].map((x) => x.getAttribute('fill')));
    expect(fills.length).toBe(198);
    for (const f of fills) expect(['#E8457A', '#7CCEF7', '#F4C542']).toContain(f);
    await expect(card.getByTestId('cw-grams').nth(0)).toContainText('40% of the yarn: 40 g');
    await expect(card.getByTestId('cw-dyes').first()).toBeVisible();
    await expect(card.getByRole('textbox')).toHaveCount(0);
    await expect(card.getByRole('button', { name: /^(Move|Remove) / })).toHaveCount(0);
    await expect(card.getByTestId('cw-add')).toHaveCount(0);
    await expect(card.getByTestId('cw-hint')).toHaveCount(0);
    expect(await stored(page)).toEqual([NEW]);
  });

  test('the journal card shows the colorway hank and its line', async ({ page }) => {
    await seed(page, [NEW, OLD]);
    await page.goto('/#/journal');
    const cards = page.getByTestId('journal-card');
    await expect(cards.nth(0)).toContainText('3 colors · variegated');
    expect(await cards.nth(0).locator('.cw-hank').count()).toBe(1);
    // The amounts of its recipe card (100 g at 2 percent), not the made-up text of the save.
    await expect(cards.nth(1)).toContainText('C 33.0 g · M 11.0 g · K 2.0 g');
    expect(await cards.nth(1).locator('.cw-hank').count()).toBe(0);
  });

  test('an unsaved recipe has no colorway card', async ({ page }) => {
    await page.goto('/#/recipe/FF6F61');
    await expect(page.getByRole('heading', { name: 'your dye pot' })).toBeVisible();
    await expect(page.getByTestId('colorway')).toHaveCount(0);
  });
});

// FEEL.md 6b: drag to reorder. Real touch through CDP on the phones; the mouse on desktop.
async function touch(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  return { start: (pts) => send('touchStart', pts), move: (pts) => send('touchMove', pts), end: () => send('touchEnd', []), cancel: () => send('touchCancel', []) };
}
// The row top against its list, so a late layout shift above the card does not count.
const rowY = (page, id) => page.locator(`[data-part="${id}"]`).evaluate((el) => el.getBoundingClientRect().top - el.parentElement.getBoundingClientRect().top);
// Wait until the parts list has not moved for 10 frames (the photo card above it loads late).
const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        let last = null;
        let same = 0;
        const tick = () => {
          const el = document.querySelector('.cw-parts');
          const t = el ? el.getBoundingClientRect().top : null;
          same = t !== null && t === last ? same + 1 : 0;
          last = t;
          if (same >= 10) done();
          else requestAnimationFrame(tick);
        };
        tick();
      }),
  );
async function gripPoint(page, n) {
  const g = page.getByRole('button', { name: new RegExp(`^Move ${GRIP[n]}\\.`) });
  await settle(page);
  // In the middle of the screen, so a long drag stays inside the viewport.
  await g.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await settle(page);
  const b = await g.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

test.describe('drag to reorder (FEEL.md 6b)', () => {
  test('the row follows the finger 1:1, the others move aside, the drop commits (O1, O4)', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch');
    await openBin(page);
    const p = await gripPoint(page, 1);
    const top0 = await rowY(page, 'a');
    const h = await page.locator('[data-part="b"]').evaluate((el) => el.getBoundingClientRect().height);
    const t = await touch(page);
    await t.start([{ x: p.x, y: p.y, id: 1 }]);
    for (const dy of [10, 40, 90, h * 0.8]) {
      await t.move([{ x: p.x, y: p.y + dy, id: 1 }]);
      await frames(page, 2); // touch moves are delivered with the next frame
      expect(Math.abs((await rowY(page, 'a')) - (top0 + dy))).toBeLessThan(1);
    }
    // Past half of the next row: it moves aside (up) on the soft spring.
    await page.waitForFunction(() => document.querySelector('[data-part="b"]').style.transform.includes('-'));
    await t.end();
    await expect.poll(() => ids(page)).toEqual(['b', 'a', 'c']);
    // The drop settles in place, then nothing moves.
    await page.waitForFunction(() => document.getAnimations().length === 0);
    await expect.poll(() => page.locator('[data-part="a"]').evaluate((el) => el.style.transform)).toBe('');
    expect(await storedMix(page)).toEqual(['b', 'a', 'c']);
  });

  test('a short drag and a cancelled touch change nothing (O3); a second finger is ignored (O2)', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch');
    await openBin(page);
    const p = await gripPoint(page, 1);
    const t = await touch(page);
    await t.start([{ x: p.x, y: p.y, id: 1 }]);
    await t.move([{ x: p.x, y: p.y + 20, id: 1 }]);
    await t.end();
    await page.waitForTimeout(100);
    expect(await ids(page)).toEqual(['a', 'b', 'c']);
    await t.start([{ x: p.x, y: p.y, id: 1 }]);
    await t.move([{ x: p.x, y: p.y + 300, id: 1 }]);
    await t.cancel();
    await page.waitForTimeout(100);
    expect(await ids(page)).toEqual(['a', 'b', 'c']);
    await page.waitForFunction(() => document.getAnimations().length === 0);
    // Second finger on another grip while the first one drags.
    const p3 = await gripPoint(page, 3);
    const p1 = await gripPoint(page, 1);
    await t.start([{ x: p1.x, y: p1.y, id: 1 }]);
    await t.start([{ x: p1.x, y: p1.y, id: 1 }, { x: p3.x, y: p3.y, id: 2 }]);
    await t.move([{ x: p1.x, y: p1.y + 5, id: 1 }, { x: p3.x, y: p3.y - 200, id: 2 }]);
    await t.end();
    await page.waitForTimeout(100);
    expect(await ids(page)).toEqual(['a', 'b', 'c']);
  });

  test('mouse drag on desktop reorders', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop');
    await openBin(page);
    const p = await gripPoint(page, 3);
    const h = await page.locator('[data-part="b"]').evaluate((el) => el.getBoundingClientRect().height);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(p.x, p.y - (h * 0.9 * i) / 8);
    await frames(page, 2);
    await page.mouse.up();
    await expect.poll(() => ids(page)).toEqual(['a', 'c', 'b']);
  });

  test('reduced motion: the drop jumps, no animation is left', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openBin(page);
    const p = await gripPoint(page, 2);
    const h = await page.locator('[data-part="c"]').evaluate((el) => el.getBoundingClientRect().height);
    const t = await touch(page);
    await t.start([{ x: p.x, y: p.y, id: 1 }]);
    await t.move([{ x: p.x, y: p.y + h * 0.8, id: 1 }]);
    await t.end();
    await expect.poll(() => ids(page)).toEqual(['a', 'c', 'b']);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
