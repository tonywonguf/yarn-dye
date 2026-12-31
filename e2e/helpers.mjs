import { expect } from '@playwright/test';

// sRGB hex to CIELAB and CIEDE2000, imported from the app code.
export { deltaEHex } from '../src/color.js';

// Tap a point given in image pixels on the viewfinder (contain or cover fit).
export async function tapImage(page, x, y, iw = 640, ih = 480, fit = 'contain') {
  const box = await page.locator('.finder .tap-layer').boundingBox();
  const scale = fit === 'contain' ? Math.min(box.width / iw, box.height / ih) : Math.max(box.width / iw, box.height / ih);
  const ox = (box.width - iw * scale) / 2;
  const oy = (box.height - ih * scale) / 2;
  await page.locator('.finder .tap-layer').click({ position: { x: ox + x * scale, y: oy + y * scale } });
}

export async function hexShown(page) {
  const t = await page.getByTestId('hex').textContent();
  expect(t).toMatch(/^#[0-9A-F]{6}$/);
  return t;
}

export async function typeHex(page, hex) {
  await page.goto('/#/');
  await openHexField(page);
  await page.fill('#hexin', hex);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
}

// The hex field is in the fold "type a color" of the start screen.
export const openHexField = (scope) => unfold(scope, /type a color/);
// The recipe card has most controls in its fold "more".
export const openMore = (scope) => unfold(scope, /^more$/);

// Hash navigation runs inside a view transition, so the new screen renders a frame later.
// Each screen sets its own title after it renders: wait for the title to change.
export async function goRoute(page, r) {
  const before = await page.title().catch(() => '');
  await page.goto(r);
  await page.waitForFunction((b) => document.title !== b, before, { timeout: 3000 }).catch(() => {});
}

// Controls that are one tap away. A jar opens its sheet: the role and Remove from shelf.
export async function openJar(page, name) {
  await page.getByTestId('jar-row').filter({ hasText: new RegExp(`(^|\\d )${name}`) }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
}
export async function removeJar(page, name) {
  await openJar(page, name);
  await page.getByRole('dialog').getByRole('button', { name: 'Remove from shelf' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
// Open a fold by its label. A fold that is open stays open.
export async function unfold(scope, name) {
  await expect(scope.getByRole('button', { name }).first()).toBeVisible();
  const shut = scope.getByRole('button', { name, expanded: false });
  if (await shut.count()) await shut.first().click();
}

// The dyes in the pot by name. The text of each mix that the user can pick is there too, hidden (src/ui/swap.jsx).
export const dyeNames = (page) => page.locator('.dye-line .swap-on .dye-name').allTextContents();
// The dye jar in numbers, in px from the top of its drawing: the glass, each layer with its border, height and color,
// and each line with its two ends and the color of its dot.
export const readJar = (page) =>
  page.evaluate(() => {
    const at = (e) => new DOMMatrix(getComputedStyle(e).transform);
    const color = (e) => [...e.querySelectorAll('[fill]')].at(-1).getAttribute('fill');
    const glass = document.querySelector('.jar-glass').getBBox();
    return {
      glass: [glass.x, glass.y, glass.width, glass.height],
      layers: [...document.querySelectorAll('.jar-layer')].map((g) => ({ y: at(g).f, h: Number(g.dataset.h), fill: color(g) })),
      lines: [...document.querySelectorAll('.jar-line:not(.out)')].map((g) => {
        const lead = at(g.querySelector('.jar-lead'));
        return { from: lead.f, to: lead.f + lead.d, fill: color(g.querySelector('g')) };
      }),
    };
  });

// Chromium has no on-screen keyboard: a fake window.visualViewport stands in for the iPhone one. In the page,
// window.__kb(px, top) opens a keyboard of `px`, and Safari has then moved the visible part down by `top`.
// comes: the keyboard comes by itself, `ms` after a text field gets the focus, and goes `ms` after no field has it.
// That is how Mobile Safari did it (iPhone 17, iOS 27.2 Simulator): one resize event for the full change
// (714 to 411), near the end of the keyboard motion, and offsetTop stayed 0.
export async function fakeKeyboard(page, { comes = 0, ms = 300 } = {}) {
  await page.addInitScript(({ comes, ms }) => {
    const et = new EventTarget();
    const st = { kb: 0, top: 0 };
    const vv = {
      get height() { return innerHeight - st.kb; },
      get width() { return innerWidth; },
      get offsetTop() { return st.top; },
      get pageTop() { return scrollY + st.top; },
      offsetLeft: 0, pageLeft: 0, scale: 1,
      addEventListener: (...a) => et.addEventListener(...a),
      removeEventListener: (...a) => et.removeEventListener(...a),
    };
    Object.defineProperty(window, 'visualViewport', { get: () => vv, configurable: true });
    window.__kb = (kb, top = 0) => {
      st.kb = kb;
      st.top = top;
      et.dispatchEvent(new Event('resize'));
      et.dispatchEvent(new Event('scroll'));
    };
    let t = 0;
    const want = () => {
      clearTimeout(t);
      const kb = document.activeElement?.matches('textarea, input:not([type=file], [type=range], [type=checkbox])') ? comes : 0;
      if (kb !== st.kb) t = setTimeout(() => window.__kb(kb), ms);
    };
    if (comes) for (const e of ['focusin', 'focusout']) addEventListener(e, () => setTimeout(want));
  }, { comes, ms });
}

// The card has most controls in its closed fold "more". A spec that is about one of
// those controls opens the fold as soon as a card shows, one time for each card, as the user does with one tap.
export const keepMoreOpen = (context) =>
  context.addInitScript(() => {
    const seen = new WeakSet();
    new MutationObserver(() => {
      const b = document.querySelector('button[aria-controls="recipe-more"][aria-expanded="false"]');
      if (b && !seen.has(b)) {
        seen.add(b);
        b.click();
      }
    }).observe(document, { childList: true, subtree: true });
  });

// The result sheet has no save button. A color from a photo saves itself
// when its card opens. back: the user goes back to the camera after it.
export async function savePhoto(page, { back = true } = {}) {
  const n = () => page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal') || '[]').length);
  const before = await n();
  await page.getByRole('link', { name: 'Get the recipe' }).click();
  // A photo store that gives no answer holds the save for some seconds (e2e/photo-save.spec.mjs).
  await expect.poll(n, { timeout: 12000 }).toBe(before + 1);
  if (!back) return;
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Get the recipe' })).toBeVisible();
}
// A typed color does not save itself: the card keeps its save button (point 3).
export async function saveTyped(page) {
  await page.getByRole('link', { name: 'Get the recipe' }).click();
  await page.getByRole('button', { name: 'Save to journal' }).click();
}
