import { test, expect } from '@playwright/test';
import { settle } from './frames/run.mjs';
import { flags, paths } from './sweep/analyze.mjs';
import { DATA } from './sweep/data.mjs';
import { drag } from './sweep/gestures.mjs';
import { fakeAccount, SIGNED_IN } from './fake-server.mjs';
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// FEEL.md F10: a list makes room softly when their tap puts a part in it or takes one away.
test.use({ serviceWorkers: 'block' });
const probe = new URL('./sweep/probe.js', import.meta.url).pathname;
const SUN = '#/journal?f=f-sun';
const pick = 'dialog[open] .move-list button:not([disabled])';

async function open(page, at, data = DATA.usual, signed = false) {
  if (signed) await fakeAccount(page.context());
  await page.addInitScript({ path: probe });
  await page.addInitScript((s) => {
    if (location.protocol === 'about:' || sessionStorage.seeded) return;
    sessionStorage.seeded = 1;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
  }, { ...Object.fromEntries(Object.entries(data).map(([k, v]) => ['yd.v1.' + k, v])), ...(signed && SIGNED_IN) });
  await page.goto('/' + at);
  await page.waitForFunction(() => document.querySelector('main') && !document.querySelector('main[aria-busy]'));
  await settle(page);
}
async function take(page, taps, last) {
  for (const t of taps) {
    if (typeof t === 'function') await t(page);
    else if (t.type) await page.locator('dialog[open] input').fill(t.type);
    else await page.locator(t).first().click();
    await settle(page);
  }
  const it = page.locator(last).first();
  await it.evaluate((el) => el.closest('dialog') || el.scrollIntoView({ block: 'center' }));
  await settle(page, { toastGone: true });
  await it.evaluate((el) => {
    window.__sw.start();
    window.__sw.mark('it', el);
  });
  // In a list of the phone the user picks the first choice.
  if (await it.evaluate((el) => el.matches('select'))) await it.selectOption({ index: 1 });
  else await it.dispatchEvent('click');
  await page.waitForTimeout(700);
  await settle(page);
  return page.evaluate(() => window.__sw.stop());
}
const LISTS = {
  'a color in a bin mix': [SUN, ['[data-testid="mix-add"]'], pick],
  'a color out of a bin mix': [SUN, ['[data-testid="mix-add"]', pick], '[data-testid="mix-remove"]'],
  'a color out of a bin': [SUN, ['[data-testid="card-move"]'], pick],
  'a color in a bin, on its page': ['#/color/k-moss', ['button:has-text("Add to bin")'], pick],
  'a fiber': ['#/yarn/new', [], '.yf-set .chip'],
  'another role of a jar': ['#/shelf', ['[data-testid="jar-row"]'], 'dialog[open] .chip[aria-pressed="false"]'],
  'the form for their own dye': ['#/add', [], 'button:has-text("Add a custom dye")'],
  'a yarn on the recipe card': ['#/recipe/4A3B33?j=c-walnut', [], '#ypick'],
  // The name button is in the fold "more".
  'the first name of a color': ['#/recipe/4A3B33?j=c-walnut', ['[data-testid="recipe-rename"]', { type: 'Bark' }], 'dialog[open] button[type="submit"]'],
  // The hint is now far down in the fold "more", so it comes into view first. The page keeps
  // the place of their tap, so what moves in view shows on the screen height of an iPhone. On a navy the hint goes with no
  // note in its place (black gets the grey note there).
  'the depth for a dark color': ['#/recipe/000080', [(page) => page.setViewportSize({ width: 390, height: 659 }), (page) => page.getByTestId('deep-hint').evaluate((el) => el.scrollIntoView({ block: 'center' }))], '[data-testid="deep-hint"] button'],
  'the question before a delete': ['#/profile', [], 'button:has-text("Delete my data")', true],
};
for (const [what, [at, taps, last, signed]] of Object.entries(LISTS))
  test(`${what}: the layout jumps, and the user sees it move softly`, async ({ page }) => {
    await open(page, at, DATA.usual, signed);
    // Also what is right under the screen: it can come into view on its way.
    const list = flags(await take(page, taps, last), { vh: page.viewportSize().height + 200 });
    const soft = list.filter((f) => f.flag === 'soft');
    expect(soft.length, 'the layout moved').toBeGreaterThan(0);
    // A slow frame moves it by two frames of the curve (src/fold.js MAX_STEP_MS).
    for (const f of soft) expect(f.shown, `${f.what} ${f.px} px`).toBeLessThan(Math.max(4, 0.3 * Math.abs(f.px)));
    // A card that goes to a row with other cards is as high as its new row at once (e2e/sweep/planned.mjs).
    const row = (f) => f.flag === 'size' && /skein-card/.test(f.what);
    expect(list.filter((f) => f.flag !== 'soft' && !row(f)).map((f) => `${f.flag} ${f.px} px: ${f.what}`)).toEqual([]);
  });

test('a card that the user drops in a bin: the journal closes its place softly', async ({ page }) => {
  // Few cards, so the page is at its end when one of them goes.
  await open(page, '#/journal', { ...DATA.usual, journal: DATA.usual.journal.filter((e) => !['c-sea', 'c-duo'].includes(e.id)) });
  const card = page.locator('[data-entry-id]').first();
  // The page is at least 120 px longer than each screen, and the user is at its end.
  await page.evaluate(() => {
    const short = innerHeight + 120 - document.documentElement.scrollHeight;
    if (short > 0) document.querySelector('main').prepend(Object.assign(document.createElement('div'), { style: `flex:none;height:${short}px` }));
    scrollTo(0, 1e6);
  });
  await settle(page);
  const middle = async (l) => {
    const b = await l.boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const [from, to] = [await middle(card), await middle(page.locator('[data-bin-id]').first())];
  await page.evaluate(() => {
    window.__sw.start();
    window.__sw.mark('head', document.querySelector('main h1'));
  });
  await drag(page, from, [to], { hold: 450, touch: true });
  await expect(page.locator('.toast')).toBeVisible();
  await settle(page);
  const rec = await page.evaluate(() => window.__sw.stop());
  // The journal is shorter now, so the page goes to its new end. The user sees all of it go there on the soft spring.
  const tops = paths(rec)[rec.marks[0].id].filter(Boolean).map((b) => b[1]);
  const way = tops.at(-1) - tops[0];
  expect(way, tops.join(' ')).toBeGreaterThan(50);
  expect(Math.max(...tops.slice(1).map((y, i) => y - tops[i])), tops.join(' ')).toBeLessThan(0.3 * way);
  expect(flags(rec, { vh: page.viewportSize().height + 200 }).filter((f) => f.flag === 'scroll')).toEqual([]);
});

test('a row that comes in over the control: the control stays at its place on the screen', async ({ page }) => {
  await open(page, '#/yarn/new');
  // The chip "merino" adds a row under it. The next one is at the end of the screen, so put a list over a button.
  await page.evaluate(() => {
    const main = document.querySelector('main');
    const b = Object.assign(document.createElement('button'), { textContent: 'add over', id: 'over', className: 'btn', type: 'button' });
    const list = document.createElement('div');
    list.dataset.soft = '';
    b.onclick = () => list.append(Object.assign(document.createElement('p'), { textContent: 'new', style: 'height:80px;margin:0' }));
    main.querySelector('.yf-set').before(list, b);
    main.append(Object.assign(document.createElement('div'), { style: 'height:900px' })); // the page can scroll
  });
  await page.locator('#over').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const rec = await take(page, [], '#over');
  const tops = paths(rec)[rec.marks[0].id].filter(Boolean).map((b) => b[1]);
  expect(Math.max(...tops) - Math.min(...tops), tops.join(' ')).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(70);
});

test('a tap on a card that is still on its way opens the card that the user sees there', async ({ page }) => {
  // The mix gets higher, so the cards go down. On a high screen they stay in view.
  await page.setViewportSize({ width: 393, height: 1000 });
  await open(page, SUN);
  await page.locator('[data-testid="mix-add"]').click();
  await settle(page, { sheetOpen: true });
  const hit = await page.locator(pick).first().evaluate(async (b) => {
    const frame = () => new Promise((f) => requestAnimationFrame(f));
    const card = document.querySelector('[data-testid="journal-card"]');
    b.click();
    for (let i = 0; i < 60 && !card.closest('[style*="transform:"]'); i++) await frame();
    for (let i = 0; i < 5; i++) await frame();
    const moving = !!card.closest('[style*="transform:"]');
    const r = card.getBoundingClientRect();
    // The sheet that goes away and the tab bar can be over it.
    const at = document.elementsFromPoint(r.left + r.width / 2, r.top + 12).filter((e) => e.closest('main') && !e.closest('dialog'));
    const place = { top: Math.round(r.top), high: Math.round(r.height), scroll: scrollY, window: innerHeight, there: at.slice(0, 3).map((e) => `${e.tagName} ${e.className}`) };
    return { moving, hit: card.contains(at[0]), place };
  });
  expect(hit, JSON.stringify(hit.place)).toMatchObject({ moving: true, hit: true });
});

test('reduced motion: the list changes at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, SUN);
  await page.evaluate(() => {
    window.__moved = 0;
    new MutationObserver((l) => l.forEach((m) => m.target.closest('main') && !m.target.closest('dialog') && /transform/.test(m.target.getAttribute('style') || '') && window.__moved++)).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style'] });
  });
  await page.locator('[data-testid="mix-add"]').click();
  await page.locator(pick).first().click();
  await expect(page.getByTestId('mix-part')).toHaveCount(1);
  expect(await page.evaluate(() => window.__moved)).toBe(0);
});

// The work of src/soft.js in one frame, in a journal with 200 colors, on a CPU that is 6 times slower. The page does its
// layout before each measure, because it needs that layout anyway.
test('200 colors on a slow CPU: the work in a frame is below 16.7 ms', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'only Chromium can slow the CPU');
  test.setTimeout(90000);
  await page.addInitScript(() => {
    const T = (window.__t = { tap: [], change: [], frame: [] });
    const time = (k, f) =>
      function (...a) {
        if (k !== 'frame') document.body.getBoundingClientRect();
        const t = performance.now();
        f.apply(this, a);
        T[k].push(performance.now() - t);
      };
    const add = window.addEventListener;
    window.addEventListener = function (t, f, o) {
      return add.call(this, t, t === 'click' && o === true ? time('tap', f) : f, o);
    };
    const Eye = window.MutationObserver;
    window.MutationObserver = class extends Eye {
      constructor(f) {
        super(time('change', f));
      }
    };
    const raf = window.requestAnimationFrame;
    window.__raf = raf.bind(window);
    window.requestAnimationFrame = (f) => raf.call(window, time('frame', f));
  });
  await open(page, '#/journal', DATA.heavy);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const cost = await page.evaluate(async () => {
    const list = document.querySelectorAll('main .grid2[data-soft]')[1];
    const soft = [...document.querySelectorAll('main [data-soft]')];
    list.querySelector('.card-cell').scrollIntoView({ block: 'center' });
    await new Promise((f) => setTimeout(f, 500));
    const T = window.__t;
    const out = { tap: [], change: [], frame: [], moved: [], on: [], off: [], cards: list.querySelectorAll('.card-cell').length };
    // Two of the same change, one with the soft move and one with no soft list on the page.
    for (let i = 0; i < 24; i++) {
      const on = i % 2 === 0;
      soft.forEach((l) => l.toggleAttribute('data-soft', on));
      T.tap.length = T.change.length = T.frame.length = 0;
      const one = list.querySelectorAll('.card-cell')[1];
      const next = one.nextSibling;
      list.addEventListener('click', () => one.remove(), { once: true });
      list.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      // The longest time between two frames of the 600 ms after the tap.
      let longest = 0;
      let most = 0;
      const start = performance.now();
      for (let last = start; last - start < 600; ) {
        const now = await new Promise((f) => window.__raf(() => f(performance.now())));
        longest = Math.max(longest, now - last);
        most = Math.max(most, [...list.children].filter((c) => c.style.transform).length);
        last = now;
      }
      out[on ? 'on' : 'off'].push(longest);
      if (on) {
        out.tap.push(T.tap[0]);
        out.change.push(T.change.at(-1));
        out.frame.push(Math.max(...T.frame));
        out.moved.push(most);
      }
      list.insertBefore(one, next);
      await new Promise((f) => setTimeout(f, 100));
    }
    return out;
  });
  const middle = (l) => Math.round([...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] * 10) / 10;
  const text = `tap ${middle(cost.tap)} ms, change ${middle(cost.change)} ms, its work in a frame of the move ${middle(cost.frame)} ms, the longest frame ${middle(cost.on)} ms (${middle(cost.off)} ms with no soft list), ${middle(cost.moved)} cards moved, ${cost.cards} cards drawn of ${DATA.heavy.journal.length}`;
  info.annotations.push({ type: 'cost', description: text });
  console.log('  soft lists on a CPU 6 times slower:', text);
  expect(cost.change.every((x) => x !== undefined)).toBe(true);
  expect(middle(cost.tap) + middle(cost.change), text).toBeLessThan(16.7);
  expect(middle(cost.moved), text).toBeGreaterThan(0);
  expect(middle(cost.on) - middle(cost.off), text).toBeLessThan(16.7);
});
