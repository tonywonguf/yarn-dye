// The crawler of the sweep: it opens a screen, uses each control that it finds, and records
// every painted frame. A press can open a sheet, a fold or a new part of the screen: the crawler goes there too.
import { settle } from '../frames/run.mjs';
import { fakeKeyboard, tapImage } from '../helpers.mjs';
import { fakeAccount, SIGNED_IN } from '../fake-server.mjs';
import { DATA, ROOTS } from './data.mjs';

const probe = new URL('./probe.js', import.meta.url).pathname;
const PHOTO = new URL('../fixtures/warm-scene.png', import.meta.url).pathname;
const KB = 259; // the keyboard: it leaves 47 percent of the screen of an iPhone (src/viewport.js IPHONE_SEEN)
const HOLD = 120; // ms from press to release
const AFTER = 350; // ms after the last motion: what comes late shows
const LONG = 'Willow’s very long rose and moss sock yarn, second dye day';
const BASE = 'http://localhost:4175';
const NUMBER = '12'; // what goes into a field for a number
const DEPTH = 4; // steps from the first screen to a state

// A page with one set of data, and the tools to use its controls. `out` collects events, used places and misses.
export async function driver(page, { set, root, plant = null, out }) {
  const r = ROOTS[root];
  // WebKit says 'access control checks' for a request that ends because the page goes away.
  page.on('pageerror', (e) => /access control checks/.test(e.message) || out.errors.push(String(e.message).slice(0, 200)));
  page.on('filechooser', (c) => c.setFiles(PHOTO).catch(() => {}));
  if (r.account) await fakeAccount(page.context());
  await fakeKeyboard(page, { comes: KB, ms: 250 });
  await page.addInitScript({ path: probe });
  const data = { ...Object.fromEntries(Object.entries(DATA[set]).map(([k, v]) => ['yd.v1.' + k, v])), ...(r.account ? SIGNED_IN : {}) };
  // Each load starts with the same data. The photos in IndexedDB stay.
  await page.addInitScript((d) => {
    if (location.protocol === 'about:') return;
    localStorage.clear();
    sessionStorage.clear();
    for (const [k, v] of Object.entries(d)) localStorage.setItem(k, JSON.stringify(v));
    Object.defineProperty(navigator, 'standalone', { value: false, configurable: true }); // only Safari on an iPhone has it
    Object.defineProperty(navigator, 'share', { value: async () => {}, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
  }, data);
  if (plant) await page.addInitScript(plant);

  const collect = async () => {
    for (const s of await page.evaluate(() => [...(window.__sites || [])]).catch(() => [])) out.used.add(s);
  };
  // Scrolls the control to a free place and gives its center. free: nothing covers it.
  const box = (key) =>
    page.evaluate((k) => {
      const el = window.__sw.el(k);
      if (!el) return null;
      const b = el.getBoundingClientRect();
      const bar = document.querySelector('nav.nav');
      const end = el.closest('dialog, nav') || !bar ? innerHeight : bar.getBoundingClientRect().top;
      if ((b.top < 60 || b.bottom > end - 8) && !el.closest('nav.nav')) el.scrollIntoView({ block: 'center' });
      const at = () => {
        const c = el.getBoundingClientRect();
        const x = c.left + c.width / 2;
        const y = c.top + c.height / 2;
        const hit = document.elementFromPoint(x, y);
        return { x, y, free: !!hit && (el.contains(hit) || hit.contains(el) || hit.closest('label')?.control === el) };
      };
      if (!at().free) el.scrollIntoView({ block: 'center' }); // for example under the bar with the save button
      return at();
    }, key);
  const start = (key) =>
    page.evaluate((k) => {
      window.__sw.start();
      window.__sw.mark('own', k ? window.__sw.el(k) : null);
      return new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
    }, key);
  // The mark names the next frame. The page then draws that frame, so what the event changes comes after it.
  const mark = (name) =>
    page.evaluate((n) => {
      window.__sw.mark(n);
      return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    }, name);
  const stop = async (key, how, state, typed = false) => {
    await settle(page);
    await page.waitForTimeout(AFTER);
    const rec = await page.evaluate(() => window.__sw.stop());
    const own = rec.marks.find((m) => m.name === 'own');
    const mine = rec.marks.filter((m) => m.name === 'mine').flatMap((m) => m.ids);
    out.frames += rec.frames.length;
    out.takes.push({ set, root, state, key, how, name: own?.id ? rec.meta[own.id].words : '', opts: { own: own?.id || 0, ids: mine, vh: page.viewportSize().height, typed }, rec });
  };
  // A press of a finger that stays down for HOLD ms. record: false on the way to a state.
  const press = async (key, { record = true, state = '' } = {}) => {
    if (!(await box(key))) return false;
    await settle(page);
    const b = await box(key);
    if (!b || !b.free) return false;
    if (record) await start(key);
    await page.mouse.move(b.x, b.y);
    if (record) await mark('down');
    await page.mouse.down();
    await page.waitForTimeout(HOLD);
    if (record) await mark('up');
    await page.mouse.up();
    if (record) await stop(key, 'press', state);
    else await settle(page);
    return true;
  };
  // A list of the phone (select): its last other choice. The phone draws the list, so there is no press on the page.
  const choose = async (key, { record = true, state = '' } = {}) => {
    if (!(await box(key))) return false;
    await settle(page);
    if (record) await start(key);
    const ok = await page.evaluate((k) => {
      const el = window.__sw.el(k);
      const to = [...el.options].filter((o) => !o.disabled && !o.selected).at(-1);
      if (!to) return false;
      el.value = to.value;
      for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true }));
      return true;
    }, key);
    if (record) await stop(key, 'choose', state);
    else await settle(page);
    return ok;
  };
  // A field: the focus with the keyboard, one letter, nothing, a long text, a number if it is for a number, and Done.
  const all = () => page.evaluate(() => document.activeElement.select && document.activeElement.select());
  const type = async (key, { record = true, state = '', number = false } = {}) => {
    const at = await box(key);
    if (!at) return false;
    // A message can be over the field for some seconds. A tap there would hit its Undo.
    await settle(page, { toastGone: !at.free });
    if (!(await box(key))?.free) return false;
    const steps = {
      focus: async () => {
        const c = await box(key);
        await page.mouse.click(c.x, c.y);
        await page.waitForTimeout(300);
      },
      letter: () => page.keyboard.type('7'),
      empty: async () => {
        await all();
        await page.keyboard.press('Backspace');
      },
      long: () => page.keyboard.insertText(LONG),
      ...(number && {
        number: async () => {
          await all();
          await page.keyboard.insertText(NUMBER);
        },
      }),
      done: async () => {
        await page.evaluate(() => document.activeElement.blur());
        await page.waitForTimeout(300);
      },
    };
    for (const [how, act] of Object.entries(steps)) {
      if (record) await start(key);
      await act();
      if (record) await stop(key, how, state, how === 'focus' || how === 'done');
      else await settle(page);
    }
    return true;
  };
  // Uses a control in its own way. On the way to a state, without a recording.
  const use = (c, opts) => (c.kind === 'select' ? choose(c.key, opts) : c.kind === 'press' ? press(c.key, opts) : type(c.key, { ...opts, number: c.kind === 'number' }));
  // A new page of this root, then the steps that lead to a state.
  // record: also the open of the screen, from its first drawing.
  const go = async (path = [], { record = false } = {}) => {
    await collect();
    await page.goto('about:blank');
    if (record) await page.context().addCookies([{ name: 'swopen', value: '1', url: BASE }]);
    await page.goto('/' + r.hash);
    await page.waitForFunction(() => document.querySelector('main') && !document.querySelector('main[aria-busy]'));
    if (record) {
      await page.waitForTimeout(1500); // the other parts load when the browser is idle
      await stop('open of the screen', 'open', '');
      await page.context().clearCookies({ name: 'swopen' });
    }
    await settle(page);
    if (r.photo) {
      await page.getByTestId('file').setInputFiles(PHOTO);
      await page.locator('.finder canvas.shot').waitFor();
      await tapImage(page, 470, 240);
      await settle(page);
    }
    for (const c of path) await use(c, { record: false });
  };
  // What shows now. mine: a mark of their data, so a press that changed it is seen.
  const look = () =>
    page.evaluate(() => ({
      state: window.__sw.state(),
      hash: location.hash,
      list: window.__sw.controls().map(({ el, ...c }) => c),
      toast: !!document.querySelector('.toast'),
      mine: Object.keys(localStorage).filter((k) => !/upload|rev$/.test(k)).map((k) => k + localStorage.getItem(k)).join().length,
    }));
  return { go, look, use, start, mark, stop, box, collect };
}

export const report = (set, root) => ({ set, root, presses: 0, frames: 0, states: [], used: new Set(), takes: [], missed: [], errors: [] });

// Of equal rows: the first one, one in the middle, and the last one. Three or fewer: each one, by its words.
export function pick(list) {
  const sizes = {};
  for (const c of list) sizes[c.site] = (sizes[c.site] || 0) + 1;
  return list.flatMap((c) => {
    const n = sizes[c.site];
    const place = n <= 3 ? c.words : c.nth === 1 ? 'first' : c.nth === n ? 'last' : c.nth === Math.ceil(n / 2) ? 'middle' : '';
    return c.off || (n > 3 && !place) ? [] : [{ ...c, name: `${c.site}|${place}` }];
  });
}

// Uses each control of one root with one set of data. limit: ms. only: a RegExp for the keys (for a repeat of one flag).
export async function crawl(page, { set, root, limit = Infinity, plant = null, only = null }) {
  const t0 = Date.now();
  const out = report(set, root);
  const d = await driver(page, { set, root, plant, out });
  const seen = new Set(); // the states that it used
  const did = new Set(); // the controls that it used
  const sites = new Set(); // the places in the code of the controls that it used, or has a way to
  const queue = [[]];
  while (queue.length) {
    const path = queue.shift();
    await d.go(path, { record: !path.length && !only });
    const home = await d.look();
    const todo = pick(home.list).filter((c) => !did.has(c.name) && !(only && !only.test(c.key)));
    home.list.forEach((c) => c.off || sites.add(c.site)); // a button that is off now can be on later
    if (seen.has(home.state) && !todo.length) continue;
    if (!seen.has(home.state)) out.states.push(home.state);
    seen.add(home.state);
    for (const c of todo) {
      if (did.has(c.name)) continue;
      did.add(c.name);
      if (Date.now() - t0 > limit) {
        out.missed.push(`${c.key} in ${home.state} (no time)`);
        continue;
      }
      out.presses++;
      let now = null;
      try {
        if (!(await d.use(c, { state: home.state }))) out.missed.push(`${c.key} in ${home.state} (covered or gone)`);
        now = await d.look();
      } catch (e) {
        out.missed.push(`${c.key} in ${home.state} (${String(e.message).split('\n')[0].slice(0, 90)})`);
      }
      // A new state of the same screen, or a control that was not there before (a form, a message with Undo, a button that
      // comes with a text): go there later. Another screen has its own root.
      if (now && now.hash === home.hash && path.length < DEPTH) {
        const more = now.list.filter((x) => !x.off && !sites.has(x.site));
        more.forEach((x) => sites.add(x.site));
        if (more.length || (now.state !== home.state && !seen.has(now.state))) queue.push([...path, { key: c.key, kind: c.kind }]);
      }
      // The next control starts from the same state and the same data.
      if (!now || now.state !== home.state || now.toast || now.mine !== home.mine || now.list.length !== home.list.length) await d.go(path);
    }
  }
  await d.collect();
  return { ...out, ms: Date.now() - t0 };
}
