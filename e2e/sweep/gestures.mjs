// The gestures of the sweep: what the crawler cannot find by itself. Each one has its listeners
// by hand in the code, or needs more than one press. own: what moves with the finger. prep: the way to the state.
const PRESS = (page, sel) => page.locator(sel).filter({ visible: true }).first().click();
const middle = async (page, sel, [fx, fy] = [0.5, 0.5]) => {
  const loc = page.locator(sel).filter({ visible: true }).first();
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  return [b.x + b.width * fx, b.y + b.height * fy];
};
// A touch, where the app has another way for a finger than for a mouse: a card goes up after a short hold. Playwright
// has no touch that moves in WebKit, so the page gets the pointer events, with the click at the end as in a browser.
const finger = (page) => {
  let at;
  const send = (type) =>
    page.evaluate(
      ([t, x, y]) => {
        if (t === 'pointerdown') window.__on = document.elementFromPoint(x, y);
        const el = window.__on;
        el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: t === 'pointerup' ? 0 : 1 }));
        if (t === 'pointerup' && document.elementFromPoint(x, y) === el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
      },
      [type, ...at],
    );
  let down = false;
  return {
    move: async (x, y) => ((at = [x, y]), down && send('pointermove')),
    down: () => ((down = true), send('pointerdown')),
    up: () => ((down = false), send('pointerup')),
  };
};
// A finger goes from a to each point, `ms` for each step of about 12 px, and waits `rest` ms before it lifts.
export async function drag(page, a, points, { ms = 12, hold = 0, rest = 60, lift = true, touch = false } = {}) {
  const on = touch ? finger(page) : page.mouse;
  await on.move(...a);
  await on.down();
  await page.waitForTimeout(hold);
  let [x, y] = a;
  for (const [tx, ty] of points) {
    const n = Math.max(2, Math.round(Math.hypot(tx - x, ty - y) / 12));
    for (let i = 1; i <= n; i++) {
      await on.move(x + ((tx - x) * i) / n, y + ((ty - y) * i) / n);
      await page.waitForTimeout(ms);
    }
    [x, y] = [tx, ty];
  }
  await page.waitForTimeout(rest);
  if (lift) await on.up();
}
// Two fingers on the photo: Playwright has one mouse, so the page gets the pointer events.
const pinch = (page, sel, from, to) =>
  page.evaluate(
    async ([s, a, b]) => {
      const el = document.querySelector(s);
      const r = el.getBoundingClientRect();
      const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
      const send = (type, id, x) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: cx + x, clientY: cy, buttons: type === 'pointerup' ? 0 : 1 }));
      el.setPointerCapture = () => {};
      send('pointerdown', 1, -a);
      send('pointerdown', 2, a);
      for (let i = 1; i <= 12; i++) {
        const d = a + ((b - a) * i) / 12;
        send('pointermove', 1, -d);
        send('pointermove', 2, d);
        await new Promise((f) => requestAnimationFrame(f));
      }
      send('pointerup', 1, -b);
      send('pointerup', 2, b);
    },
    [sel, from, to],
  );
const newBin = (page) => PRESS(page, 'button:has-text("new bin")');
const HEAD = 'dialog[open] .sheet-head';
const TAP = '.finder .tap-layer';

export const GESTURES = [
  { name: 'swipe a jar away', root: 'shelf', own: '[data-testid=swipe-row]', run: async (p) => { const [x, y] = await middle(p, '[data-testid=swipe-row]', [0.8, 0.5]); await drag(p, [x, y], [[x - 230, y]]); } },
  { name: 'swipe a jar a little: it returns', root: 'shelf', own: '[data-testid=swipe-row]', run: async (p) => { const [x, y] = await middle(p, '[data-testid=swipe-row]', [0.8, 0.5]); await drag(p, [x, y], [[x - 40, y]], { rest: 200 }); } },
  { name: 'swipe a yarn away', root: 'yarns', own: '.swipe-row, .swipe', run: async (p) => { const [x, y] = await middle(p, '.swipe-body', [0.8, 0.5]); await drag(p, [x, y], [[x - 230, y]]); } },
  { name: 'drag a card to a bin', root: 'journal', own: '[data-entry-id]', run: async (p) => { const a = await middle(p, '[data-entry-id]'); const b = await middle(p, '[data-bin-id]'); await drag(p, a, [b], { hold: 450, rest: 250, touch: true }); } },
  { name: 'drag a card and drop it nowhere', root: 'journal', own: '[data-entry-id]', run: async (p) => { const [x, y] = await middle(p, '[data-entry-id]'); await drag(p, [x, y], [[x + 60, y + 30]], { hold: 450 }); } },
  { name: 'long press on a card', root: 'journal', own: '[data-entry-id]', run: async (p) => { await drag(p, await middle(p, '[data-entry-id]'), [], { hold: 900, touch: true }); } },
  { name: 'reorder the colors of a mix', root: 'mix', own: '.cw-parts', run: async (p) => { const [x, y] = await middle(p, '.cw-grip'); await drag(p, [x, y], [[x, y + 90]], { hold: 80, rest: 200 }); } },
  { name: 'drag a sheet down and back', root: 'journal', own: 'dialog[open] .sheet-panel', prep: newBin, run: async (p) => { const [x, y] = await middle(p, HEAD); await drag(p, [x, y], [[x, y + 120], [x, y - 20], [x, y]], { rest: 200 }); } },
  { name: 'drag a sheet away', root: 'journal', own: 'dialog[open] .sheet-panel', prep: newBin, run: async (p) => { const [x, y] = await middle(p, HEAD); await drag(p, [x, y], [[x, y + 240]], { rest: 200 }); } },
  { name: 'flick a sheet away', root: 'journal', own: 'dialog[open] .sheet-panel', prep: newBin, run: async (p) => { const [x, y] = await middle(p, HEAD); await drag(p, [x, y], [[x, y + 110]], { ms: 4, rest: 0 }); } },
  { name: 'drag the ring on the photo', root: 'photo', own: '.finder', run: async (p) => { const [x, y] = await middle(p, TAP); await drag(p, [x, y], [[x + 60, y + 30], [x - 70, y - 20]]); } },
  { name: 'the first tap on a photo', root: 'camera', own: '.finder', prep: async (p) => { await p.getByTestId('file').setInputFiles(new URL('../fixtures/warm-scene.png', import.meta.url).pathname); await p.locator('.finder canvas.shot').waitFor(); }, run: async (p) => { await drag(p, await middle(p, TAP, [0.7, 0.5]), []); } },
  { name: 'choose a photo', root: 'camera', own: '.finder', run: async (p) => { await p.getByTestId('file').setInputFiles(new URL('../fixtures/warm-scene.png', import.meta.url).pathname); await p.locator('.finder canvas.shot').waitFor(); } },
  { name: 'open the camera and take the color', root: 'camera', own: '.finder', run: async (p) => { await PRESS(p, 'button:has-text("camera")'); await p.locator('.finder video').waitFor({ timeout: 5000 }); await p.waitForTimeout(700); await drag(p, await middle(p, TAP), []); } },
  { name: 'turn the yarn ball picker', root: 'profile', own: '[data-testid=yarn-picker]', prep: (p) => PRESS(p, '[data-testid=avatar-toggle]'), run: async (p) => { const [x, y] = await middle(p, '[data-testid=yarn-picker]', [0.5, 0.08]); await drag(p, [x, y], [[x + 60, y + 20], [x + 100, y + 70]]); } },
  { name: 'pinch and pan the full photo', root: 'photo', own: 'dialog.viewer', viewer: true, run: async (p) => { await pinch(p, '[data-testid=viewer-stage]', 40, 130); const [x, y] = await middle(p, '[data-testid=viewer-stage]'); await drag(p, [x, y], [[x + 70, y + 40]]); await pinch(p, '[data-testid=viewer-stage]', 130, 30); } },
  { name: 'a message goes by its timer', root: 'shelf', prep: async (p) => { await PRESS(p, '[data-testid=jar-row]'); await PRESS(p, 'dialog[open] button:has-text("Remove from shelf")'); await p.locator('.toast').waitFor(); }, run: async (p) => { await p.locator('.toast').waitFor({ state: 'detached', timeout: 15000 }); } },
  { name: 'tab, tab, tab', root: 'camera', run: async (p) => { for (const h of ['#/journal', '#/shelf', '#/', '#/journal']) { await PRESS(p, `nav.nav a[href="${h}"]`); await p.waitForTimeout(90); } } },
  { name: 'open a card and go back', root: 'journal', typed: true, run: async (p) => { await PRESS(p, '[data-testid=journal-card]'); await p.waitForTimeout(700); await p.goBack(); } },
  { name: 'a second photo on the camera screen', root: 'photo', own: '.finder', run: async (p) => { await p.getByTestId('file').setInputFiles(new URL('../fixtures/warm-scene.png', import.meta.url).pathname); await p.waitForTimeout(400); await drag(p, await middle(p, TAP, [0.3, 0.4]), []); } },
  { name: 'name a new bin and save', root: 'journal', prep: newBin, typed: true, run: async (p) => { await p.locator('dialog[open] input').fill('winter'); await p.keyboard.press('Enter'); } },
  { name: 'name a new bin in the list of bins and save', root: 'entry', prep: (p) => PRESS(p, 'button:has-text("move to bin")'), typed: true, run: async (p) => { await p.locator('[data-testid=new-bin-input]').fill('winter'); await p.keyboard.press('Enter'); } },
  { name: 'rename a color and save', root: 'color', prep: (p) => PRESS(p, '[aria-label^="Rename"]'), typed: true, run: async (p) => { await p.locator('dialog[open] input').fill('Winter'); await p.keyboard.press('Enter'); } },
  { name: 'tap next to a sheet', root: 'journal', prep: newBin, run: (p) => p.mouse.click(196, 60) },
  { name: 'type a color code', root: 'camera', typed: true, run: async (p) => { await p.locator('#hexin').fill('#7CCEF7'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); } },
  { name: 'type a wrong color code', root: 'camera', typed: true, run: async (p) => { await p.locator('#hexin').fill('reddish'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); } },
  { name: 'close the full photo', root: 'photo', viewer: true, run: (p) => PRESS(p, 'dialog.viewer .viewer-x') },
  { name: 'add a dye of their own', root: 'add', prep: (p) => PRESS(p, 'main button:has-text("Add a custom dye")'), typed: true, run: async (p) => { await p.locator('#cname').fill('Moss'); await p.waitForTimeout(200); await p.locator('#chex').fill('#3A7D44'); await p.waitForTimeout(400); await p.keyboard.press('Enter'); } },
];
// The files with listeners by hand, and what uses them here. test/sweep-sites.test.js fails when the code has another one.
export const BY_HAND = {
  'camera.jsx': 'the camera button of the tab bar: open the camera and take the color',
  'gestures.jsx': 'swipe a jar, swipe a yarn, drag a card, long press',
  'main.jsx': 'no gesture: the load of the page',
  'preview-stage.jsx': 'no gesture: the close of the sheet "See it knitted" (e2e/yarn-preview.spec.mjs)',
  'sheet.jsx': 'the open of a sheet, and a route change under it',
  'text-fields.jsx': 'no gesture: the user leaves the page',
  'use-account.js': 'no gesture: focus, online, storage (root "signed")',
  'use-route.js': 'tab, tab, tab; open a card and go back',
  'use-update.js': 'no gesture: the app comes to the front (e2e/safe-update.spec.mjs)',
  'use-wide.js': 'no gesture: the width of the window',
};
