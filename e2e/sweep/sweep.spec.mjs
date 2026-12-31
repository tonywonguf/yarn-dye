// The sweep: each control of each screen with three sets of data, and the gestures.
//   npx playwright test -c playwright.sweep.config.mjs --project webkit -g "usual"
// SWEEP_ONLY='<part of a key>' repeats one control. The report at the end has the numbers and the flags (report.mjs).
import { test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { settle } from '../frames/run.mjs';
import { judge } from './analyze.mjs';
import { crawl, driver, report } from './crawl.mjs';
import { DATA, rootsOf } from './data.mjs';
import { GESTURES } from './gestures.mjs';
import { OUT } from './report.mjs';

const only = process.env.SWEEP_ONLY ? new RegExp(process.env.SWEEP_ONLY) : null;
function save(info, name, r) {
  mkdirSync(OUT, { recursive: true });
  // With the recordings, so a change of the analyzer needs no new run (report.mjs).
  writeFileSync(`${OUT}${info.project.name}-${name}.json.gz`, gzipSync(JSON.stringify({ engine: info.project.name, ...r, used: [...r.used] })));
  console.log(`  ${info.project.name} ${name}: ${r.states.length} states, ${r.presses} controls, ${judge(r.takes).length} flags, ${Math.round(r.ms / 1000)} s${r.errors.length ? ', errors: ' + r.errors.join(' / ') : ''}`);
}
for (const set of Object.keys(DATA))
  for (const root of rootsOf(set)) test(`${set} ${root}`, async ({ page }, info) => save(info, `${set}-${root}`, await crawl(page, { set, root, only, limit: 14 * 60000 })));

for (const g of GESTURES)
  test(`gesture: ${g.name}`, async ({ page }, info) => {
    const t0 = Date.now();
    const out = report('usual', g.root);
    try {
      const d = await driver(page, { set: 'usual', root: g.root, out });
      await d.go();
      if (g.viewer) {
        // The full photo needs a saved color with its photo.
        await page.getByRole('link', { name: /Get the recipe/ }).click();
        await page.getByRole('button', { name: 'Save to journal' }).click();
        await page.getByRole('button', { name: /see full photo/ }).click();
        await page.locator('dialog.viewer img').waitFor();
      }
      if (g.prep) await g.prep(page);
      await settle(page, { sheetOpen: g.root === 'journal' && !!g.prep });
      // What the user takes is in view before the recording starts, so a scroll in it is one of the app.
      if (g.own) await page.locator(g.own).filter({ visible: true }).first().scrollIntoViewIfNeeded();
      await d.start('');
      await page.evaluate((s) => s && document.querySelectorAll(s).forEach((e) => window.__sw.mark('mine', e)), g.own || '');
      await g.run(page);
      await d.stop(g.name, 'gesture', g.root, !!g.typed);
      await d.collect();
      out.presses++;
    } catch (e) {
      out.missed.push(`gesture ${g.name} (${String(e.message).split('\n')[0].slice(0, 120)})`);
    }
    save(info, 'gesture-' + g.name.replace(/\W+/g, '-'), { ...out, ms: Date.now() - t0 });
  });
