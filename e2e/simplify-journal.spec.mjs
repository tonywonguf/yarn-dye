import { test, expect } from '@playwright/test';

// True words, the first bin within reach, the bin button on each card.
const ent = (id, name, hex, folderId = null) => ({
  id, name, hex, folderId, savedAt: '2026-12-11T10:00:00.000Z', mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, colorway: { style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] }, hasThumb: false, hasCard: false,
});
const J = [ent('c1', 'rust', '#B5532E'), ent('c2', 'saffron', '#E3A72F'), ent('c3', 'walnut', '#4A3B33'), ent('c4', 'teal', '#9FD4C1')];
const HINT = 'A bin keeps colors together: for a project, a season, or the colors of one skein.';

async function seed(page, { journal = J, folders = [] } = {}) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('yd.v1.journal', JSON.stringify(s.journal));
    localStorage.setItem('yd.v1.folders', JSON.stringify(s.folders));
  }, { journal, folders });
}

test('empty journal names the Save to journal button', async ({ page }) => {
  await page.goto('/#/journal');
  await expect(page.locator('main')).toContainText('Sample a yarn, then tap “Get the recipe”.');
  await expect(page.locator('main')).not.toContainText('bookmark');
});

test('no bins: true count line, the bin line, no bin button on cards', async ({ page }) => {
  await seed(page);
  await page.goto('/#/journal');
  await expect(page.locator('main')).toContainText('4 colors · saved on this phone');
  await expect(page.getByTestId('bin-first')).toHaveText(HINT);
  await expect(page.getByTestId('journal-card')).toHaveCount(4);
  await expect(page.getByTestId('card-move')).toHaveCount(0);
});

test('with a bin: no bin line, a bin button on each card opens the move sheet, the last bin card makes a bin', async ({ page }) => {
  await seed(page, { folders: [{ id: 'f-sun', name: 'sunset', parent: null }] });
  await page.goto('/#/journal');
  await expect(page.getByTestId('bin-first')).toHaveCount(0);
  await expect(page.getByTestId('card-move')).toHaveCount(4);
  const btn = page.getByRole('button', { name: 'Move walnut to a bin' });
  await expect(btn).toBeVisible();
  const box = await btn.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  await btn.click();
  const dlg = page.locator('dialog[open]');
  await expect(dlg).toContainText('move walnut');
  await dlg.locator('.move-row', { hasText: 'sunset' }).click();
  await expect(page.getByTestId('journal-card')).toHaveCount(3);
  // The last card of the bin grid opens the name sheet, name only.
  const last = page.getByTestId('bin-new-card');
  await expect(page.locator('section[aria-label="Bins"] > *').last()).toHaveAttribute('data-testid', 'bin-new-card');
  await last.click();
  await expect(page.locator('dialog[open]')).toContainText(HINT);
  await expect(page.locator('dialog[open]').getByTestId('style-chips')).toHaveCount(0);
});

const ACCOUNT = { id: 'u1', name: 'M', signedIn: true };
async function signedIn(page, { syncOn = true, last = 0 } = {}) {
  await seed(page);
  await page.addInitScript((s) => {
    localStorage.setItem('yd.v1.account', JSON.stringify(s.account));
    localStorage.setItem('yd.v1.profile', JSON.stringify({ syncOn: s.syncOn }));
    localStorage.setItem('yd.v1.sync', JSON.stringify({ last: s.last }));
  }, { account: ACCOUNT, syncOn, last });
}
for (const [name, o, words] of [
  ['sync on, a sync completed', { syncOn: true, last: 1700000000000 }, 'saved and synced'],
  ['sync on, no sync completed yet', { syncOn: true, last: 0 }, 'saved on this phone'],
  ['sync off', { syncOn: false, last: 1700000000000 }, 'saved on this phone'],
])
  test(`signed in, ${name}: ${words}`, async ({ page }) => {
    // The server never answers, so the stored account stays signed in for the test.
    await page.route(/\/api\//, () => {});
    await signedIn(page, o);
    await page.goto('/#/journal');
    await expect(page.locator('main')).toContainText(`4 colors · ${words}`);
  });

test('signed in, offline: the count line does not say synced', async ({ page }) => {
  await page.route(/\/api\//, (r) => r.abort());
  await signedIn(page, { syncOn: true, last: 1700000000000 });
  await page.goto('/#/journal');
  await expect(page.locator('main')).toContainText('4 colors · saved on this phone');
});

test('a dye letter and its grams stay on one line of the card', async ({ page }) => {
  const mix = 'M 13.0\u00a0g · Y 14.0\u00a0g · K 1.0\u00a0g'; // as an entry of the version before stores it
  await seed(page, { journal: [{ ...J[0], mix }] });
  await page.goto('/#/journal');
  const line = page.locator('.skein-card .mix');
  await expect(line).toBeVisible();
  const tops = await line.evaluate((el) => {
    const t = el.firstChild, out = [];
    for (const m of t.data.matchAll(/[CMYK]\s[\d.]+\sg/g)) {
      const r = document.createRange();
      r.setStart(t, m.index);
      r.setEnd(t, m.index + m[0].length);
      out.push(new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size);
    }
    return out;
  });
  expect(tops).toEqual([1, 1, 1]);
});
