import { test, expect } from '@playwright/test';
import { goRoute, keepMoreOpen } from './helpers.mjs';
import { releaseVelocity, RUBBER_MAX } from '../src/gesture.js';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// FEEL.md: the sheet (S1 to S11). Real touch through CDP.
// Gates read animation clocks, drawn positions and frame counts. None of them measure milliseconds of wall time,
// except the waits that give a backup timer more time than it has.

test.use({ serviceWorkers: 'block' });

const DLG = 'dialog.sheet-dlg[open]';
const panelY = (page) => page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector('[aria-labelledby="explain-h"] .sheet-panel')).transform).m42);
const animCount = (page) => page.evaluate(() => document.getAnimations().length);
const frames = (page, n) => page.evaluate((n) => new Promise((r) => { const t = () => (n-- <= 0 ? r() : requestAnimationFrame(t)); t(); }), n);

// Any sheet has the same shell. The help sheet of depth is on the recipe card, near the top. The card has more sheets, so
// the tests name this one (explain-h).
const HOST = '/#/recipe/B5532E';
const HELP = 'What is depth of shade?';
async function openSheet(page) {
  await goRoute(page, HOST);
  await page.getByRole('button', { name: HELP }).click();
  await expect(page.locator(DLG)).toBeVisible();
  // Settled: no animation left on the panel.
  await page.waitForFunction(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
}

async function touch(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  return {
    start: (pts) => send('touchStart', pts),
    move: (pts) => send('touchMove', pts),
    end: () => send('touchEnd', []),
    cancel: () => send('touchCancel', []),
    // Move one finger from (x, y) down by dy in n steps with `pause` ms between steps.
    async drag(x, y, dy, n, pause) {
      await send('touchStart', [{ x, y, id: 1 }]);
      for (let i = 1; i <= n; i++) {
        await send('touchMove', [{ x, y: y + (dy * i) / n, id: 1 }]);
        if (pause) await page.waitForTimeout(pause);
      }
    },
  };
}

// The grab handle in the header: a point that is not a button.
async function grip(page) {
  const b = await page.locator(`${DLG} .sheet-head .grab`).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

// Pause the panel animation at `ms` and return nothing; used to read a curve at a known clock.
const pauseAt = (page, ms) =>
  page.evaluate((ms) => {
    const a = document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations();
    a.forEach((x) => { x.pause(); x.currentTime = ms; });
    return a.length;
  }, ms);

test.describe('sheet drag and release (S4 to S7)', () => {
  test('slow drag past the distance closes (S6)', async ({ page }) => {
    await openSheet(page);
    const t = await touch(page);
    const g = await grip(page);
    // Past the S6 distance for this sheet: max(90, 0.25 * height), plus a margin.
    const h = await page.evaluate(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getBoundingClientRect().height);
    await t.drag(g.x, g.y, Math.round(Math.max(90, 0.25 * h) + 30), 7, 40);
    await page.waitForTimeout(150); // pause before the lift: speed 0
    await t.end();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('short drag returns, and nothing stays animated (S6)', async ({ page }) => {
    await openSheet(page);
    const t = await touch(page);
    const g = await grip(page);
    await t.drag(g.x, g.y, 30, 3, 40);
    await page.waitForTimeout(150);
    await t.end();
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(Math.abs(await panelY(page))).toBeLessThan(0.5);
  });

  test('flick closes, and the release starts no faster than the finger (S6, S7)', async ({ page }) => {
    await openSheet(page);
    await page.evaluate(() => {
      window.__pts = [];
      const h = document.querySelector('[aria-labelledby="explain-h"] .sheet-head');
      for (const ty of ['pointerdown', 'pointermove', 'pointerup'])
        h.addEventListener(ty, (e) => window.__pts.push({ t: e.timeStamp, y: e.clientY, ty }));
      // The transition of the release. At the end of the slide it is off (src/fold.js atEnd).
      const p = document.querySelector('[aria-labelledby="explain-h"] .sheet-panel');
      new MutationObserver(() => /cubic-bezier/.test(p.style.transition) && (window.__tr = p.style.transition)).observe(p, { attributeFilter: ['style'] });
    });
    const t = await touch(page);
    const g = await grip(page);
    await t.drag(g.x, g.y, 60, 4, 6);
    await t.end();
    await expect(page.getByRole('dialog')).toBeHidden();
    const { pts, tr } = await page.evaluate(() => ({ pts: window.__pts, tr: window.__tr }));
    const m = /transform (\d+)ms cubic-bezier\(([^)]*)\)/.exec(tr);
    expect(m).not.toBeNull();
    const [x1, y1] = m[2].split(',').map(Number);
    const up = pts.find((p) => p.ty === 'pointerup');
    const v = releaseVelocity(pts.filter((p) => p.ty !== 'pointerup'), up.t);
    expect(v).toBeGreaterThan(0.4); // it was a flick
    const duration = Number(m[1]);
    expect(duration).toBeGreaterThanOrEqual(120);
    expect(duration).toBeLessThanOrEqual(260);
    const h = await page.evaluate(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').offsetHeight);
    const remaining = h - (pts[pts.length - 2].y - pts[0].y);
    const start = ((y1 / x1) * remaining) / duration; // px per ms at the first frame
    expect(start).toBeLessThanOrEqual(v * 1.02);
  });

  test('down then back up stays open (S6)', async ({ page }) => {
    await openSheet(page);
    const t = await touch(page);
    const g = await grip(page);
    await t.start([{ x: g.x, y: g.y, id: 1 }]);
    await t.move([{ x: g.x, y: g.y + 160, id: 1 }]);
    await page.waitForTimeout(160);
    await t.move([{ x: g.x, y: g.y + 150, id: 1 }]);
    await t.move([{ x: g.x, y: g.y + 120, id: 1 }]); // 30 px up in a few ms: a push back
    await t.end();
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(Math.abs(await panelY(page))).toBeLessThan(0.5);
  });

  test('the sheet follows the finger 1:1 down, resists up, and the scrim follows (S2, S3, R4)', async ({ page }) => {
    await openSheet(page);
    const h = await page.evaluate(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').offsetHeight);
    const t = await touch(page);
    const g = await grip(page);
    await t.start([{ x: g.x, y: g.y, id: 1 }]);
    await t.move([{ x: g.x, y: g.y + 100, id: 1 }]);
    await frames(page, 2);
    expect(await panelY(page)).toBeCloseTo(100, 0);
    const dim = await page.evaluate(() => +getComputedStyle(document.querySelector('dialog[open]'), '::backdrop').opacity);
    expect(dim).toBeCloseTo(1 - 100 / h, 1);
    await t.move([{ x: g.x, y: g.y - 400, id: 1 }]);
    await frames(page, 2);
    expect(await panelY(page)).toBeCloseTo(-RUBBER_MAX, 0); // capped
    await t.cancel();
  });

  test('the strip under a lifted panel is as tall as the lift limit (S2)', async ({ page }) => {
    await openSheet(page);
    const css = await page.evaluate(() => ({
      bleed: getComputedStyle(document.documentElement).getPropertyValue('--sheet-bleed').trim(),
      shadow: getComputedStyle(document.querySelector('[aria-labelledby="explain-h"] .sheet-panel')).boxShadow,
    }));
    expect(css.bleed).toBe(`${RUBBER_MAX}px`);
    expect(css.shadow).toContain(`${RUBBER_MAX}px`);
  });

  test('a second finger is ignored (S4)', async ({ page }) => {
    await openSheet(page);
    const t = await touch(page);
    const g = await grip(page);
    await t.start([{ x: g.x, y: g.y, id: 1 }]);
    await t.move([{ x: g.x, y: g.y + 30, id: 1 }]);
    await t.start([{ x: g.x, y: g.y + 30, id: 1 }, { x: g.x - 20, y: g.y, id: 2 }]);
    await t.move([{ x: g.x, y: g.y + 30, id: 1 }, { x: g.x - 20, y: g.y + 300, id: 2 }]);
    await frames(page, 2);
    expect(await panelY(page)).toBeCloseTo(30, 0);
    await t.move([{ x: g.x, y: g.y + 40, id: 1 }, { x: g.x - 20, y: g.y + 320, id: 2 }]);
    await frames(page, 2);
    expect(await panelY(page)).toBeCloseTo(40, 0);
    await t.cancel();
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('a second finger that lifts does not end the drag (S4)', async ({ page }) => {
    await openSheet(page);
    const t = await touch(page);
    const g = await grip(page);
    await t.start([{ x: g.x, y: g.y, id: 1 }]);
    await t.start([{ x: g.x, y: g.y, id: 1 }, { x: g.x - 20, y: g.y, id: 2 }]);
    await t.move([{ x: g.x, y: g.y + 60, id: 1 }, { x: g.x - 20, y: g.y, id: 2 }]);
    await t.move([{ x: g.x, y: g.y + 70, id: 1 }]); // finger 2 lifts
    await frames(page, 2);
    expect(await panelY(page)).toBeCloseTo(70, 0);
    await t.cancel();
  });

  test('a cancelled touch stays open, however far it went (S5)', async ({ page }) => {
    await openSheet(page);
    const t = await touch(page);
    const g = await grip(page);
    await t.drag(g.x, g.y, 300, 6, 10);
    await t.cancel();
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
    await page.waitForTimeout(500); // longer than any close
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(Math.abs(await panelY(page))).toBeLessThan(0.5);
  });
});

test.describe('sheet in flight (S8, S9)', () => {
  test('catch during open: it stops where it is drawn, then follows the finger (S8)', async ({ page }) => {
    await goRoute(page, HOST);
    await page.getByRole('button', { name: HELP }).waitFor(); // the script below taps at once
    await page.waitForFunction(() => document.getAnimations().length === 0); // the fold of keepMoreOpen is at rest
    await page.evaluate(() =>
      new Promise((res) => {
        [...document.querySelectorAll('button')].find((b) => /What is depth of shade/.test(b.getAttribute('aria-label') || b.textContent)).click();
        const tick = () => {
          const p = document.querySelector('dialog[open] .sheet-panel');
          const a = p && p.getAnimations();
          if (a && a.length) { a.forEach((x) => { x.pause(); x.currentTime = 100; }); res(); } else requestAnimationFrame(tick);
        };
        tick();
      }),
    );
    const y0 = await panelY(page);
    expect(y0).toBeGreaterThan(20); // still on its way up
    const b = await page.locator(`${DLG} .sheet-head .grab`).boundingBox();
    const t = await touch(page);
    await t.start([{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }]);
    await frames(page, 2);
    expect(await animCount(page)).toBe(0); // the open stopped
    expect(await panelY(page)).toBeCloseTo(y0, 0);
    await t.move([{ x: b.x + b.width / 2, y: b.y + b.height / 2 + 25, id: 1 }]);
    await frames(page, 2);
    expect(await panelY(page)).toBeCloseTo(y0 + 25, 0);
    await t.cancel();
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(Math.abs(await panelY(page))).toBeLessThan(0.5);
  });

  test('catch during close, push it up: it stays open (S8, S9)', async ({ page }) => {
    await openSheet(page);
    await page.getByRole('button', { name: 'Close' }).click();
    expect(await pauseAt(page, 120)).toBeGreaterThan(0); // close is under way, held at 120 ms
    const y0 = await panelY(page);
    expect(y0).toBeGreaterThan(20);
    const b = await page.locator(`${DLG} .sheet-head .grab`).boundingBox();
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2;
    const t = await touch(page);
    await t.start([{ x, y, id: 1 }]);
    await t.move([{ x, y: y - 60, id: 1 }]);
    await t.move([{ x, y: y - 120, id: 1 }]);
    await t.end();
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
    await page.waitForTimeout(700); // longer than the close and its backup timer
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(Math.abs(await panelY(page))).toBeLessThan(0.5);
  });

  test('catch during close, let go without moving: it comes back (S8)', async ({ page }) => {
    await openSheet(page);
    await page.getByRole('button', { name: 'Close' }).click();
    await pauseAt(page, 60);
    const b = await page.locator(`${DLG} .sheet-head .grab`).boundingBox();
    const t = await touch(page);
    await t.start([{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }]);
    await page.waitForTimeout(150);
    await t.end();
    await page.waitForFunction(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().length === 0 && !document.querySelector('dialog.sheet-dlg.holding'));
    await page.waitForTimeout(700);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('a close that nobody catches ends, also when no transitionend arrives (S9)', async ({ page }) => {
    await openSheet(page);
    await page.getByRole('button', { name: 'Close' }).click();
    await page.evaluate(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().forEach((a) => a.pause())); // no transitionend can come
    await expect(page.getByRole('dialog')).toBeHidden(); // the backup timer ends it
  });

  test('reopen right after a close: the old end does nothing (S9)', async ({ page }) => {
    await openSheet(page);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: HELP }).click();
    await expect(page.locator(DLG)).toBeVisible();
    await page.waitForTimeout(600);
    await expect(page.locator(DLG)).toBeVisible();
    expect(Math.abs(await panelY(page))).toBeLessThan(0.5);
  });

  test('a new open during the close backup time does not get closed by it (S9)', async ({ page }) => {
    await openSheet(page);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: HELP }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });
});

test.describe('ways to close and curves (S10, S11)', () => {
  test('Escape and tap outside close; focus returns to the opener once (S10)', async ({ page }) => {
    await goRoute(page, HOST);
    const opener = page.getByRole('button', { name: HELP });
    for (const how of ['escape', 'outside']) {
      await opener.click();
      await expect(page.locator(DLG)).toBeVisible();
      await page.evaluate(() => { window.__f = 0; if (!window.__fl) { window.__fl = 1; document.addEventListener('focusin', (e) => e.target.closest('.sheet-dlg') || window.__f++); } });
      if (how === 'escape') await page.keyboard.press('Escape');
      else await page.mouse.click(10, 10);
      await expect(page.getByRole('dialog')).toBeHidden();
      await expect(opener).toBeFocused();
      expect(await page.evaluate(() => window.__f)).toBe(1);
    }
  });

  test('open follows the soft spring, close the sheet-out curve (S11)', async ({ page }) => {
    await goRoute(page, HOST);
    await page.getByRole('button', { name: HELP }).waitFor(); // the script below taps at once
    await page.waitForFunction(() => document.getAnimations().length === 0); // the fold of keepMoreOpen is at rest
    await page.evaluate(() =>
      new Promise((res) => {
        [...document.querySelectorAll('button')].find((b) => /What is depth of shade/.test(b.getAttribute('aria-label') || b.textContent)).click();
        const tick = () => {
          const p = document.querySelector('dialog[open] .sheet-panel');
          const a = p && p.getAnimations();
          if (a && a.length) { window.__h = p.offsetHeight; a.forEach((x) => x.pause()); res(); } else requestAnimationFrame(tick);
        };
        tick();
      }),
    );
    const h = await page.evaluate(() => window.__h);
    for (const [ms, want] of [[84, 0.5], [150, 0.8]]) {
      await pauseAt(page, ms);
      expect(1 - (await panelY(page)) / h).toBeCloseTo(want, 1);
      expect(Math.abs(1 - (await panelY(page)) / h - want)).toBeLessThan(0.02);
    }
    await page.evaluate(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().forEach((a) => a.finish()));
    await page.getByRole('button', { name: 'Close' }).click();
    for (const [ms, want] of [[91, 0.5], [142, 0.8]]) {
      await pauseAt(page, ms);
      expect(Math.abs((await panelY(page)) / h - want)).toBeLessThan(0.02);
    }
  });
});

test.describe('reduced motion (RM1, RM2, RM5)', () => {
  test.beforeEach(async ({ page }) => { await page.emulateMedia({ reducedMotion: 'reduce' }); });

  test('open, drag follow, release and close leave no animation and complete', async ({ page }) => {
    await goRoute(page, HOST);
    await page.getByRole('button', { name: HELP }).click();
    await expect(page.locator(DLG)).toBeVisible();
    expect(await animCount(page)).toBe(0);
    const t = await touch(page);
    const g = await grip(page);
    // short drag: follows the finger, jumps back on release
    await t.drag(g.x, g.y, 40, 2, 20);
    await frames(page, 2);
    expect(await panelY(page)).toBeCloseTo(40, 0);
    await page.waitForTimeout(150);
    await t.end();
    await frames(page, 1);
    expect(await animCount(page)).toBe(0);
    expect(Math.abs(await panelY(page))).toBeLessThan(0.5);
    // far drag: closes in one step
    await t.drag(g.x, g.y, 200, 4, 20);
    await page.waitForTimeout(150);
    await t.end();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(await animCount(page)).toBe(0);
  });

  test('button close completes with no transition to wait for (RM5)', async ({ page }) => {
    await goRoute(page, HOST);
    await page.getByRole('button', { name: HELP }).click();
    await expect(page.locator(DLG)).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    expect(await animCount(page)).toBe(0);
  });
});

// The dialog box scrolled while the panel was still translated down,
// so only the bottom text of the sheet showed as a band, and the header peeked after a close.
// Safari scrolls the dialog to show the focused close button; here focus() and a scroll call stand in for it.
const sheetBox = (page) =>
  page.evaluate(() => {
    const d = document.querySelector('[aria-labelledby="explain-h"]');
    const p = d.querySelector('.sheet-panel').getBoundingClientRect();
    const b = d.getBoundingClientRect();
    return { scrollTop: d.scrollTop + d.querySelector('.sheet-clip').scrollTop, panelTop: p.top, dlgTop: b.top, open: d.open, headH: d.querySelector('.sheet-head').getBoundingClientRect().height };
  });
test.describe('sheet content stays inside the panel (iPhone band bug)', () => {
  test('the dialog never scrolls during the open, so no band of sheet text shows', async ({ page }) => {
    await goRoute(page, HOST);
    await page.getByRole('button', { name: HELP }).click();
    await page.locator(DLG).waitFor({ state: 'attached' });
    // The open holds its first frame with no transition (FEEL.md F4); the transition starts after it.
    await page.waitForFunction(() => !document.querySelector('dialog.sheet-dlg.holding'));
    // Freeze the open at its start: the panel is still translated down by its full height.
    expect(await pauseAt(page, 0)).toBeGreaterThan(0);
    await page.evaluate(() => {
      const d = document.querySelector('[aria-labelledby="explain-h"]');
      d.querySelector('.sheet-x').focus();
      d.scrollTop = 10000;
      d.querySelector('.sheet-clip').scrollTop = 10000;
    });
    const s = await sheetBox(page);
    expect(s.scrollTop).toBe(0);
    expect(s.panelTop).toBeGreaterThanOrEqual(s.dlgTop - 0.5);
    // Let the open finish: the header sits at the top of the dialog.
    await page.evaluate(() => document.querySelector('[aria-labelledby="explain-h"] .sheet-panel').getAnimations().forEach((a) => a.finish()));
    const e = await sheetBox(page);
    expect(Math.abs(e.panelTop - e.dlgTop)).toBeLessThan(1);
  });

  test('the dialog never scrolls during the close, and nothing of the sheet shows after it', async ({ page }) => {
    await openSheet(page);
    await page.getByRole('button', { name: 'Close' }).click();
    await page.evaluate(() => {
      const d = document.querySelector('[aria-labelledby="explain-h"]');
      d.scrollTop = 10000;
      d.querySelector('.sheet-clip').scrollTop = 10000;
    });
    expect((await sheetBox(page)).scrollTop).toBe(0);
    await expect(page.getByRole('dialog')).toBeHidden();
    const s = await sheetBox(page);
    expect(s.open).toBe(false);
    expect(s.headH).toBe(0);
  });

  test('without overflow: clip, the script resets a scroll of the dialog in the next frame', async ({ page }) => {
    await openSheet(page);
    await page.addStyleTag({ content: '.sheet-clip { overflow: hidden !important; }' });
    // Read at once: the script of the sheet puts it back in the next frame.
    const scrolled = await page.evaluate(() => {
      const p = document.querySelector('[aria-labelledby="explain-h"] .sheet-panel');
      p.style.transition = 'none';
      p.style.transform = 'translateY(100%)';
      const clip = document.querySelector('[aria-labelledby="explain-h"] .sheet-clip');
      clip.scrollTop = 10000;
      return clip.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0); // the old CSS scrolls
    await frames(page, 2);
    expect((await sheetBox(page)).scrollTop).toBe(0);
  });
});
