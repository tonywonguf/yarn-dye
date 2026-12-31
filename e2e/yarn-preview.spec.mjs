// "See it knitted": from a recipe to the item in their yarn, with the lights, the wanted
// color next to the mixed one, their fingers, and what happens on a phone that cannot draw it.
import { test, expect } from '@playwright/test';
import { deltaE2000, linearToLab, parseHex, rgbToLab } from '../src/color.js';
import { unfold, keepMoreOpen } from './helpers.mjs';
import { paths } from './sweep/analyze.mjs';
import { build, serveBuilds, WAITS } from './update-server.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const RUST = '/#/recipe/B5532E';
const stage = (page) => page.getByTestId('pv-stage');
const picture = (page) => page.getByTestId('pv-live');
// Without a graphics card the app shows the first picture and nothing turns.
let card;
async function ready(page, word = 'yes') {
  if (word === 'yes') {
    card ??= await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const name = gl ? gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || gl.RENDERER) : 'software';
      gl?.getExtension('WEBGL_lose_context').loseContext();
      return !/swiftshader|llvmpipe|software/i.test(name);
    });
    test.skip(!card, 'no graphics card: run it with a real one');
  }
  await expect(stage(page)).toHaveAttribute('data-ready', word, { timeout: 25000 });
}
// 40 frames of the screen, and 700 ms, without a draw: the still picture is there. The picture that moves stays until the still one is done,
// for more than a second, so two equal screenshots do not say which one it is.
async function calm(page) {
  const quiet = () => page.evaluate(async () => {
    const [before, from] = [window.drawn, performance.now()];
    for (let k = 0; (k < 40 || performance.now() < from + 700) && window.drawn === before; k++) await new Promise((ok) => requestAnimationFrame(ok));
    return before > 0 && before === window.drawn;
  });
  await expect.poll(quiet, { timeout: 25000, intervals: [50] }).toBe(true);
  return (await stage(page).screenshot()).toString('base64');
}
const open = async (page, at = RUST) => {
  await page.goto(at);
  await page.getByTestId('see-knitted').click();
  await expect(page.getByRole('dialog')).toBeVisible();
};
// The mean color of a part of the picture, 0 to 1 in both directions, in screen codes. rust: only of the rust wool, in linear
// light (0 to 1), as the eye mixes it.
async function mean(page, [x0, y0, x1, y1], rust = false) {
  const shot = (await stage(page).screenshot()).toString('base64');
  return page.evaluate(
    async ({ shot, box, rust }) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
      const c = new OffscreenCanvas(image.width, image.height);
      const g = c.getContext('2d');
      g.drawImage(image, 0, 0);
      const [x, y] = [Math.round(box[0] * c.width), Math.round(box[1] * c.height)];
      const d = g.getImageData(x, y, Math.round(box[2] * c.width) - x, Math.round(box[3] * c.height) - y).data;
      const sum = [0, 0, 0];
      let n = 0;
      const read = (v) => (rust ? (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4) : v);
      for (let i = 0; i < d.length; i += 4) {
        if (rust && (d[i] - d[i + 2] < 28 || d[i + 2] > 150)) continue; // paper, shadow, an eye
        n++;
        for (let k = 0; k < 3; k++) sum[k] += read(d[i + k]);
      }
      return sum.map((v) => v / n);
    },
    { shot, box: [x0, y0, x1, y1], rust },
  );
}
// How much two pictures differ: the mean over all points, from 0 to 255. A graphics card does not repeat the last digit.
async function change(page, a, b) {
  return page.evaluate(async (two) => {
    const [x, y] = await Promise.all(two.map(async (shot) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
      const g = new OffscreenCanvas(image.width, image.height).getContext('2d');
      g.drawImage(image, 0, 0);
      return g.getImageData(0, 0, image.width, image.height).data;
    }));
    return x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0) / x.length;
  }, [a, b]);
}
// The mean color of the rust wool in the last picture that moved, and in the still one that came over it, in linear light. A
// screenshot is too late for the first one.
const last = (page) => page.evaluate(() => ['live', 'still'].map((k) => {
  const c = window.shots[k];
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] - d[i + 2] < 28 || d[i + 2] > 150) continue; // paper, shadow, an eye
    for (let j = 0; j < 3; j++) sum[j] += (d[i + j] / 255 <= 0.04045 ? d[i + j] / 255 / 12.92 : ((d[i + j] / 255 + 0.055) / 1.055) ** 2.4);
    sum[3]++;
  }
  return sum.slice(0, 3).map((v) => v / sum[3]);
}));
const SAME = 1; // under this, two pictures are the same view
async function touches(page) {
  const cdp = await page.context().newCDPSession(page);
  return async (from, to, n = 10) => {
    const at = (k) => from.map((p, i) => ({ x: p[0] + ((to[i][0] - p[0]) * k) / n, y: p[1] + ((to[i][1] - p[1]) * k) / n, id: i }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let k = 1; k <= n; k++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(k) });
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(120); // the user stops before the user lets go, so nothing coasts
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
}
const middle = async (page) => {
  const b = await stage(page).boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2, b.width, b.height];
};

// A yarn of their shelf that takes no acid dye.
const COTTON = { id: 'y-cot', brand: '', name: 'Kitchen Cotton', fibers: [{ id: 'cotton', pct: 100 }], weight: 'worsted', wpi: null, g: 100, len: null, unit: 'yd', skeins: 2, photo: false, notes: '' };
test.describe.configure({ timeout: 90000 });
test.beforeEach(async ({ page }) => {
  await page.addInitScript((yarn) => {
    localStorage.setItem('yd.v1.yarn', JSON.stringify([yarn]));
    window.drawn = 0; // draws of the graphics card, and pictures that moved
    window.moved = 0;
    const count = (name, what) => {
      const p = WebGL2RenderingContext.prototype;
      const real = p[name];
      p[name] = function (...a) {
        window[what]++;
        return real.apply(this, a);
      };
    };
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) count(name, 'drawn');
    count('blitFramebuffer', 'moved');
    // While window.shots is there, it keeps the last picture that moved, and the last one that did not.
    const show = WebGL2RenderingContext.prototype.drawArrays;
    let before = 0;
    WebGL2RenderingContext.prototype.drawArrays = function (...a) {
      show.apply(this, a);
      if (!window.shots || this.getParameter(this.FRAMEBUFFER_BINDING)) return;
      const c = Object.assign(document.createElement('canvas'), { width: this.canvas.width, height: this.canvas.height });
      c.getContext('2d').drawImage(this.canvas, 0, 0);
      window.shots[window.moved > before ? 'live' : 'still'] = c;
      before = window.moved;
    };
  }, COTTON);
});

test('nothing of the preview loads before the user asks for it, and the sheet does not move when the item comes in', async ({ page }) => {
  const files = [];
  page.on('request', (r) => /preview-|knit/.test(r.url()) && files.push(new URL(r.url()).pathname));
  await page.goto(RUST);
  await expect(page.getByTestId('see-knitted')).toBeVisible();
  await page.waitForTimeout(500);
  expect(files).toEqual([]);
  await page.getByTestId('see-knitted').click();
  await expect(page.getByTestId('pv-compare')).toBeVisible();
  const boxes = () => page.evaluate(() => ['pv-stage', 'pv-item', 'pv-compare', 'pv-line-text'].map((id) => Math.round(document.querySelector(`[data-testid=${id}]`).getBoundingClientRect().top - document.querySelector('.sheet-panel').getBoundingClientRect().top)));
  const before = await boxes();
  await ready(page);
  expect(await boxes()).toEqual(before);
  await calm(page);
  const [r, g, b] = await mean(page, [0.4, 0.4, 0.6, 0.6]);
  expect(r).toBeGreaterThan(g * 1.5); // rust, not gray
  expect(g).toBeGreaterThan(b);
});

test('the first picture has the right color before the engine is there', async ({ page }) => {
  await page.addInitScript(() => {
    const Real = window.Worker;
    window.Worker = class {
      constructor(...a) {
        this.mail = [];
        setTimeout(() => {
          this.real = Object.assign(new Real(...a), { onmessage: (e) => this.onmessage(e), onerror: (e) => this.onerror(e) });
          this.mail.forEach((m) => this.real.postMessage(m));
        }, 4000);
      }
      postMessage(m) { this.real ? this.real.postMessage(m) : this.mail.push(m); }
      terminate() { this.real?.terminate(); }
    };
  });
  await open(page);
  await expect(async () => {
    const [r, g] = await mean(page, [0.4, 0.4, 0.6, 0.6]);
    expect(r).toBeGreaterThan(g * 1.4);
  }).toPass({ timeout: 2500 });
  await expect(stage(page)).not.toHaveAttribute('data-ready', 'yes');
  const first = await mean(page, [0.35, 0.35, 0.65, 0.65]);
  await ready(page);
  await calm(page);
  const live = await mean(page, [0.35, 0.35, 0.65, 0.65]);
  first.forEach((v, i) => expect(Math.abs(v - live[i])).toBeLessThan(12));
});

test('item, yarn, gauge and width change in place', async ({ page }) => {
  await open(page);
  await ready(page);
  await page.getByTestId('pv-item').selectOption('swatch-crochet');
  await expect(page.getByRole('heading', { name: /crocheted$/ })).toBeVisible();
  await page.getByTestId('pv-item').selectOption('swatch-knit');
  const plain = await calm(page);
  await unfold(page.getByRole('dialog'), /more/);
  const gauge = page.locator('#pv-gauge');
  const start = Number(await gauge.inputValue());
  await page.getByRole('button', { name: 'Fewer stitches in 10 cm' }).click();
  await expect(gauge).toHaveValue(String(Math.round(start) - 1));
  await page.getByRole('button', { name: '40 cm' }).click();
  await expect.poll(async () => change(page, await calm(page), plain), { timeout: 25000 }).toBeGreaterThan(SAME); // the worker makes the new stitches first
  await page.getByTestId('pv-yarn').selectOption({ label: 'Kitchen Cotton' });
  await expect(page.getByTestId('pv-line-text')).toContainText('fiber-reactive dye');
});

// Each painted frame, while the user uses each control. Only the control under their finger can move (its press).
test('no control of the sheet moves another one', async ({ page }) => {
  await page.addInitScript({ path: new URL('./sweep/probe.js', import.meta.url).pathname });
  await open(page);
  await ready(page);
  await expect(page.locator('dialog.sheet-dlg.still[open]')).toBeVisible(); // the sheet has come up
  const parts = ['.sheet-panel', '.sheet-x', '[data-testid="pv-item"]', '[data-testid="pv-yarn"]', '.pv-lamps button:first-child', '.pv-lamps button:last-child', '[data-testid="pv-compare"]'].map((x) => `dialog[open] ${x}`);
  const lamp = (n) => ['.pv-lamps button:nth-child(' + n + ')', (it) => it.click()];
  const pick = (id, to) => [`[data-testid="${id}"]`, (it) => it.selectOption(to)];
  const press = ['[data-testid="pv-compare"]', (it) => it.click()];
  for (const [at, act] of [lamp(3), lamp(4), lamp(1), press, lamp(3), press, pick('pv-item', 'socks'), pick('pv-item', 'animal'), pick('pv-yarn', 'tweed'), pick('pv-yarn', 'mohair-silk')]) {
    const used = page.locator(`dialog[open] ${at}`);
    await used.evaluate((el, all) => {
      window.__sw.start();
      for (const x of all) if (document.querySelector(x) !== el) window.__sw.mark(x, document.querySelector(x));
    }, parts);
    await act(used);
    await page.waitForTimeout(500);
    const rec = await page.evaluate(() => window.__sw.stop());
    const way = paths(rec);
    for (const m of rec.marks) {
      const boxes = way[m.id].filter(Boolean);
      for (const i of [0, 1, 2, 3]) expect(Math.max(...boxes.map((b) => b[i])) - Math.min(...boxes.map((b) => b[i])), `${at} moved ${m.name}`).toBeLessThanOrEqual(1);
    }
  }
});

test('a lamp changes the color, and says that it is an estimate', async ({ page }) => {
  await open(page, '/#/recipe/D8CFC4');
  await ready(page);
  await calm(page);
  const day = await mean(page, [0.4, 0.4, 0.6, 0.6]);
  await page.getByRole('button', { name: 'Warm lamp' }).click();
  await expect(page.getByTestId('pv-line-text')).toContainText('estimate');
  await calm(page);
  const lamp = await mean(page, [0.4, 0.4, 0.6, 0.6]);
  expect(lamp[2] / lamp[0]).toBeLessThan((day[2] / day[0]) * 0.93);
});

test('wanted and mixed: a line that the user drags, also with keys', async ({ page }) => {
  await open(page);
  await ready(page);
  await page.getByTestId('pv-compare').click();
  const line = page.getByTestId('pv-line');
  await expect(line).toHaveAttribute('aria-valuenow', '50');
  await expect(page.getByTestId('pv-wanted')).toBeVisible();
  const [x, y, w] = await middle(page);
  const b = await line.boundingBox();
  await page.mouse.move(b.x + b.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(x + w / 4, y, { steps: 8 });
  await page.mouse.up();
  await expect(line).toHaveAttribute('aria-valuenow', /7[456]/);
  await line.press('ArrowLeft');
  await expect(line).toHaveAttribute('aria-valuenow', /(69|70|71)/);
  await page.getByTestId('pv-compare').click();
  await expect(line).toHaveCount(0);
});

test('another mix of their shelf in the place of the wanted color', async ({ page }) => {
  await open(page);
  await ready(page);
  const color = (id) => page.getByTestId(id).locator('i').evaluate((el) => getComputedStyle(el).backgroundImage);
  await page.getByTestId('pv-compare').click();
  const [wanted, mixed] = [await color('pv-wanted'), await color('pv-mixed')];
  await page.getByTestId('pv-compare').click();
  await unfold(page.getByRole('dialog'), /more/);
  await page.getByTestId('pv-rival').selectOption({ index: 1 });
  await expect(page.getByTestId('pv-wanted')).toHaveText('other mix');
  await expect(page.getByTestId('pv-mixed')).toHaveText('this mix');
  await expect(page.getByTestId('pv-line-text')).toContainText('The two mixes:');
  expect(await color('pv-wanted')).not.toBe(wanted);
  expect(await color('pv-mixed')).toBe(mixed);
  await page.getByTestId('pv-rival').selectOption('');
  await expect(page.getByTestId('pv-wanted')).toHaveText('wanted');
  expect(await color('pv-wanted')).toBe(wanted);
});

test('one finger turns the item in each direction, next to it the sheet scrolls, and keys do the same', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'touch from the test needs the protocol of Chromium');
  await open(page);
  await ready(page);
  const still = await calm(page);
  await unfold(page.getByRole('dialog'), /more/);
  const top = () => page.evaluate(() => document.querySelector('dialog[open] .sheet-panel').scrollTop);
  const start = await top(); // the tap on "more" can scroll the sheet a little
  const touch = await touches(page);
  const [x, y, w, h] = await middle(page);
  let last = still;
  for (const [dx, dy] of [[-w / 4, 6], [0, 70], [4, -90]]) {
    await touch([[x, y]], [[x + dx, y + dy]]);
    const now = await calm(page);
    expect(await change(page, now, last), `${dx} ${dy}`).toBeGreaterThan(SAME * 3);
    expect(await top()).toBe(start);
    last = now;
  }
  await picture(page).press('Home');
  await picture(page).blur(); // the frame that shows the focus is a part of the picture
  await expect.poll(async () => change(page, await calm(page), still), { timeout: 25000 }).toBeLessThan(SAME);
  // The paper at the lower left corner of the picture.
  await touch([[x - w / 2 + 8, y + h / 2 - 6]], [[x - w / 2 + 10, y + h / 2 - 126]]);
  await expect.poll(top).toBeGreaterThan(start + 40);
  await page.evaluate((v) => (document.querySelector('dialog[open] .sheet-panel').scrollTop = v), start);
  expect(await change(page, await calm(page), still)).toBeLessThan(SAME); // the scroll did not turn it
});

// A finger for WebKit too, which has no touch from the test: the same events in the page, from the browser or not.
const finger = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-testid=pv-live]');
  const real = el.setPointerCapture.bind(el);
  el.setPointerCapture = (id) => { try { real(id); } catch { /* it is not a real one */ } };
  const b = el.getBoundingClientRect();
  window.finger = (type, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: b.left + b.width / 2 + x, clientY: b.top + b.height / 2 + y, bubbles: true, cancelable: true }));
  window.frame = () => new Promise((ok) => requestAnimationFrame(() => ok()));
});

test('the canvas has the pixels of the screen, a turn keeps its size, and the next frame follows the finger', async ({ page }) => {
  await open(page);
  await ready(page);
  await calm(page);
  const sizes = () => picture(page).evaluate((el) => [el.width, el.height, el.clientWidth, el.clientHeight, devicePixelRatio]);
  const [w, h, cw, ch, dpr] = await sizes();
  expect(w / cw).toBeCloseTo(Math.min(3, dpr, Math.sqrt(1.31e6 / (cw * ch))), 1);
  expect(h / ch).toBeCloseTo(w / cw, 1);
  await finger(page);
  const waits = await page.evaluate(async () => {
    const all = [];
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      window.finger('pointerdown', 0, 0);
      await window.frame();
      const before = window.moved;
      window.finger('pointermove', dx, dy); // one pixel
      let n = 0;
      while (window.moved === before && n < 30) { await window.frame(); await new Promise((ok) => setTimeout(ok)); n++; }
      all.push(n);
      window.finger('pointerup', dx, dy);
      for (let k = 0; k < 40; k++) await window.frame(); // it is at rest again, and the still picture has begun
    }
    return all;
  });
  expect(waits.sort((a, b) => a - b)[2], `frames until the picture changes: ${waits}`).toBeLessThanOrEqual(1);
  expect(await sizes()).toEqual([w, h, cw, ch, dpr]);
  await calm(page);
  expect(await sizes()).toEqual([w, h, cw, ch, dpr]);
});

test('after a slow second the picture that moves gets its pixels and hairs back', async ({ page }) => {
  await page.addInitScript(() => {
    window.sizes = [];
    const real = WebGL2RenderingContext.prototype.renderbufferStorageMultisample;
    WebGL2RenderingContext.prototype.renderbufferStorageMultisample = function (...a) { window.sizes.push(a[3]); return real.apply(this, a); };
    // While window.slow is true, a frame comes only each 50 ms, on a screen of any speed.
    const raf = window.requestAnimationFrame.bind(window);
    const slot = (t) => Math.floor(t / 50);
    window.requestAnimationFrame = (f) => {
      const from = slot(performance.now());
      return raf(function late(t) { window.slow && slot(t) === from ? raf(late) : f(t); });
    };
  });
  await open(page);
  await ready(page);
  await calm(page);
  await finger(page);
  const turn = (ms) => page.evaluate(async (ms) => {
    const end = performance.now() + ms;
    window.finger('pointerdown', 0, 0);
    for (let k = 0; performance.now() < end; k++) { window.finger('pointermove', Math.sin(k / 20) * 60, 0); await window.frame(); }
    window.finger('pointerup', 0, 0);
    return [...new Set(window.sizes)];
  }, ms);
  const [full] = await turn(300);
  await page.evaluate(() => (window.slow = true));
  await turn(3600); // two times ten frames of up to 100 ms, and the warm ones
  await page.evaluate(() => (window.slow = false));
  const last = () => page.evaluate(() => window.sizes.at(-1));
  expect(await last(), 'it got simpler while the phone was slow').toBeLessThan(full);
  await expect.poll(async () => { await turn(1500); return last(); }, { timeout: 40000 }).toBe(full);
});

for (const [item, turns] of [['beanie', 0], ['animal', 12]]) { // the back of the bunny has no other color
  test(`the wool has the color of its plain chip in every view, far, near, moving, and next to the line: ${item}`, async ({ page }) => {
    await open(page);
    await ready(page);
    await page.getByTestId('pv-item').selectOption(item);
    await ready(page);
    const chip = await page.getByTestId('pv-mixed').locator('i').evaluate((el) => {
      const c = document.createElement('canvas').getContext('2d');
      c.fillStyle = getComputedStyle(el).backgroundImage.match(/rgb\([^)]*\)/)[0];
      return c.fillStyle;
    });
    // All the wool that the user sees, against the chip.
    const wool = async (box = [0, 0, 1, 1]) => linearToLab(await mean(page, box, true));
    const apart = (a, b) => Number(deltaE2000(a, b).toFixed(2));
    const off = async (box) => apart(await wool(box), rgbToLab(parseHex(chip)));
    const start = async () => {
      await picture(page).press('Home');
      for (let i = 0; i < turns; i++) await picture(page).press('ArrowRight');
      await calm(page);
    };
    const seen = {};
    await start();
    seen.far = await off();
    // The still picture comes over the moving one when the user stops. The user must not see a step in the light.
    await page.evaluate(() => (window.shots = {}));
    await picture(page).press('ArrowRight');
    await picture(page).press('ArrowLeft');
    await calm(page);
    const step = apart(...(await last(page)).map(linearToLab));
    await page.evaluate(() => (window.shots = null));
    for (let i = 0; i < 3; i++) await picture(page).press('+');
    seen.moving = await off();
    await calm(page);
    seen.near = await off();
    for (let i = 0; i < 6; i++) await picture(page).press('+');
    await calm(page);
    seen.nearest = await off();
    await page.getByTestId('pv-compare').click();
    await start();
    seen.beside = await off([0.52, 0, 1, 1]);
    console.log(`Delta E, ${test.info().project.name}, ${item}:`, JSON.stringify({ ...seen, step }));
    expect(Math.max(...Object.values(seen)), JSON.stringify(seen)).toBeLessThan(3);
    expect(step, 'the step from the moving to the still picture').toBeLessThan(2);
  });
}

test('at rest nothing draws, and a turn draws again', async ({ page }) => {
  await open(page);
  await ready(page);
  await calm(page);
  const drawn = () => page.evaluate(() => window.drawn);
  await page.waitForTimeout(600); // the fade to the still picture
  const before = await drawn();
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(1000);
  expect(await drawn()).toBe(before);
  await picture(page).press('ArrowRight');
  await expect.poll(drawn).toBeGreaterThan(before);
});

test('it goes when the sheet closes, and comes again as it was', async ({ page }) => {
  await open(page);
  await ready(page);
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => picture(page).evaluate((c) => c.width)).toBe(0); // the event of the dialog comes a moment after it
    await page.getByTestId('see-knitted').click();
    await ready(page);
  }
});

test('a lost picture comes back', async ({ page }) => {
  await open(page);
  await ready(page);
  const before = await calm(page);
  await picture(page).evaluate((c) => {
    window.ext = c.getContext('webgl2').getExtension('WEBGL_lose_context');
    window.ext.loseContext();
  });
  await ready(page, 'no');
  await page.evaluate(() => window.ext.restoreContext());
  await ready(page);
  await expect.poll(async () => change(page, await calm(page), before), { timeout: 25000 }).toBeLessThan(SAME);
});

for (const [what, without] of Object.entries({
  WebGL2: () => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
      return kind === 'webgl2' ? null : get.call(this, kind, ...more);
    };
  },
  'a graphics card': () => {
    const get = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (what) {
      const v = get.call(this, what);
      return typeof v === 'string' ? `${v} SwiftShader` : v;
    };
  },
})) test(`a phone without ${what} gets the picture, and no empty box`, async ({ page }) => {
  await page.addInitScript(without);
  await open(page);
  await ready(page, 'plain');
  await expect(stage(page)).toContainText('does not turn');
  await expect(async () => {
    const [r, g] = await mean(page, [0.4, 0.4, 0.6, 0.6]);
    expect(r).toBeGreaterThan(g * 1.4);
  }).toPass();
});

test('it works offline after the first time', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'the service worker of the test browser');
  await page.goto(RUST);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.getByTestId('see-knitted').click();
  await ready(page);
  await page.waitForTimeout(1000);
  await context.setOffline(true);
  await page.reload();
  await page.getByTestId('see-knitted').click();
  await ready(page);
  await page.getByTestId('pv-item').selectOption('beanie');
  await calm(page);
  await context.setOffline(false);
});

test.describe('a new version of the app', () => {
  let srv;
  const next = (v, files) => build(v, { parts: true, files }); // each part has its own name, as in a real build
  test.beforeEach(async ({ page }) => {
    srv = await serveBuilds(next('aaa'));
    await page.goto(srv.url + RUST);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.waitForTimeout(2600); // the check of the browser itself comes about a second after the last request
  });
  test.afterEach(() => srv.stop());
  // The version comes behind the open page.
  async function update(page, files) {
    srv.deploy(next('bbb', files));
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await expect.poll(() => page.evaluate(() => caches.open('yarn-dye-bbb').then((c) => c.match('/__in-use')).then((r) => !!r)), { timeout: 40000 }).toBe(true);
  }
  const shown = (page) => page.evaluate(() => document.querySelector('meta[name=version]').content);
  const item = (page) => expect(page.getByTestId('pv-item')).toBeVisible({ timeout: 20000 });

  test('the preview files of the open page are gone: it says what to do, and a new start shows the preview', async ({ page }) => {
    await update(page);
    expect(await shown(page)).toBe('aaa');
    await page.getByTestId('see-knitted').click();
    await expect(page.getByRole('alert')).toContainText('close the app and open it again');
    const wrong = () => caches.keys().then((ks) => Promise.all(ks.map((k) => caches.open(k).then((c) => c.keys())))).then((all) => all.flat().filter((r) => /preview-.*aaa/.test(r.url)).length);
    expect(await page.evaluate(wrong)).toBe(0);
    await page.reload();
    expect(await shown(page)).toBe('bbb');
    await page.getByTestId('see-knitted').click();
    await item(page);
  });

  test('the download of a preview file stops: the new version still takes over, and the next opening gets the file', async ({ page }) => {
    await page.getByTestId('see-knitted').click();
    await item(page);
    await update(page, { '/knit-worker.js': WAITS });
    srv.deploy(next('bbb'));
    await page.reload();
    expect(await shown(page)).toBe('bbb');
    await page.getByTestId('see-knitted').click();
    await item(page);
    await expect.poll(() => page.evaluate(() => caches.open('yarn-dye-bbb').then((c) => c.match('/knit-worker.js')).then((r) => !!r))).toBe(true);
  });

  test('the user used the preview before: the new version has its files, also offline', async ({ page, context }) => {
    await page.getByTestId('see-knitted').click();
    await item(page);
    await update(page);
    await context.setOffline(true);
    await page.reload();
    expect(await shown(page)).toBe('bbb');
    await page.getByTestId('see-knitted').click();
    await item(page);
    await context.setOffline(false);
  });
});
