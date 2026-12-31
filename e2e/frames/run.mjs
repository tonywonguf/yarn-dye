// Record one scenario of the frame harness in a Playwright page and give its flags.
// e2e/frames.spec.mjs (the gate) and e2e/frames-plant.spec.mjs (the proof with planted artifacts) use it.
import { mkdirSync, writeFileSync } from 'node:fs';
import { SEED } from './scenarios.mjs';
import { analyzePhase, phases, describe } from './analyze.mjs';

const probe = new URL('./probe.js', import.meta.url).pathname;
const OUT = new URL('../../test-results/frames/', import.meta.url).pathname;

export async function step(page, s) {
  if (s.tap) {
    let loc = page.locator(s.tap);
    if (!s.focus) loc = loc.filter({ visible: true });
    if (s.text) loc = loc.filter({ hasText: s.text });
    // A button that shows only on focus: focus and press it in the page (the keyboard path).
    if (s.focus) return page.evaluate(({ sel, text }) => { const e = [...document.querySelectorAll(sel)].find((x) => !text || x.textContent.includes(text)); e.focus(); e.click(); }, { sel: s.tap, text: s.text || '' });
    await loc.first().click();
  } else if (s.tapAt) await page.mouse.click(s.tapAt[0], s.tapAt[1]);
  else if (s.back) await page.goBack();
  else if (s.settle) await settle(page);
  else if (s.fill) await page.locator(s.fill).first().fill(s.value);
  else if (s.key) await page.keyboard.press(s.key);
  else if (s.wait) await page.waitForTimeout(s.wait);
  else if (s.js) await page.evaluate(s.js);
}

// Settled: no running animation, no fold move (src/fold.js sets an inline will-change only while it moves), no sheet
// in its hold, close or slide-away (a close in the hold has no motion and ends by a timer), no toast timer left, and
// for the open of a sheet, an open dialog: for 12 frames in a row (max 4 s). In Mobile Safari a sheet whose code
// loads on its first open came 370 ms after the tap, and the phase ended before it.
export const settle = (page, { toastGone = false, sheetOpen = false } = {}) =>
  page.evaluate(
    ({ toastGone, sheetOpen }) =>
      new Promise((done) => {
        let quiet = 0;
        const t0 = performance.now();
        const tick = () => {
          const busy = document.getAnimations().some((a) => a.playState === 'running') || !!document.querySelector('[style*="will-change"]') || !!document.querySelector('dialog.sheet-dlg[open].holding, dialog.sheet-dlg[open].closing, dialog.sheet-dlg.slide-away') || (toastGone && document.querySelector('.toast')) || (sheetOpen && !document.querySelector('dialog.sheet-dlg[open]'));
          quiet = busy ? 0 : quiet + 1;
          if (quiet >= 12 || performance.now() - t0 > 4000) return done();
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    { toastGone, sheetOpen },
  );

// Run scenario `sc` (open, then close) and return { flags (one line each), list ({ phase, flag, ... }) }.
// `plant` is an optional { css, js } that the page gets before its own scripts (for the planted artifacts).
export async function record(page, sc, { name, plant = null } = {}) {
  await page.addInitScript({ path: probe });
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem('yd.v1.' + k, JSON.stringify(v));
  }, sc.seed || SEED);
  if (plant?.js) await page.addInitScript(plant.js);
  if (plant?.css)
    await page.addInitScript((css) => {
      const add = () => document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
      if (document.head) add();
      else document.addEventListener('DOMContentLoaded', add);
    }, plant.css);
  await page.goto('/' + sc.route);
  await settle(page);
  for (const s of sc.setup || []) await step(page, s);
  await settle(page);
  // Bring the first trigger into view now, so the scroll of the tap is not part of the recording.
  const t0 = (sc.open || []).find((s) => s.tap);
  if (t0) await page.evaluate(({ sel, text }) => { const e = [...document.querySelectorAll(sel)].find((x) => !text || x.textContent.includes(text)); if (e) e.scrollIntoView({ block: 'center' }); }, { sel: t0.tap, text: t0.text || '' });
  await settle(page);
  await page.evaluate((l) => window.__fp.start(l), sc.id);
  for (const ph of ['open', 'close']) {
    await page.evaluate((m) => window.__fp.mark(m), ph);
    for (const s of sc[ph] || []) await step(page, s);
    await settle(page, { toastGone: sc.kind === 'toast' && ph === 'close', sheetOpen: sc.kind === 'sheet' && ph === 'open' });
  }
  const rec = await page.evaluate(() => window.__fp.stop());
  if (name) {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}${name}.json`, JSON.stringify(rec));
  }
  const vh = page.viewportSize().height;
  const list = [];
  const flags = [];
  for (const [ph, ss] of Object.entries(phases(rec.samples))) {
    const f = analyzePhase(ss, { kind: sc.kind, phase: ph, viewportH: vh });
    list.push(...f.map((x) => ({ phase: ph, ...x })));
    flags.push(...describe(sc.id, ph, f));
  }
  return { flags, list };
}
