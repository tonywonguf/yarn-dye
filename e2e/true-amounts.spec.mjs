// Each amount on the screen or on a card belongs to its settings, and no bin is out of reach.
import { test, expect } from '@playwright/test';
import { fakeAccount, SIGNED_IN, seed, entry, stored } from './fake-server.mjs';
import { tapImage, keepMoreOpen, savePhoto } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const YARN = [{ id: 'y-1', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 100, skeins: 4 }];
const SEA = { id: 'k-sea', name: 'Sea Glass', lab: [62.4, -26, -4], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
const KEPT = { id: 'k-sea~y-1', colorId: 'k-sea', baseKey: 'y-1', base: 'Plain Merino Sock', dos: 3, k: { cyan: 1.5 }, rev: 1 };
const linked = (x = {}) => entry('sea', '#4FA39A', { links: { p1: { id: 'k-sea', hex: '#4FA39A' } }, settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: 'notebook', yarnId: 'y-1', skeins: 1 }, ...x });
const card = (page, name) => page.getByTestId('journal-card').filter({ hasText: name });
const plain = (t) => t.replace(/\u00a0/g, ' ');

test('the share card: the line of settings belongs to the grams on it', async ({ page, context }) => {
  await page.addInitScript(() => {
    window.__drawn = [];
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, ...at) {
      window.__drawn.push(String(t));
      return draw.call(this, t, ...at);
    };
    navigator.canShare = () => true;
    navigator.share = async (d) => (window.__shared = d.files[0].size);
  });
  await seed(context, { 'yd.v1.journal': [entry('coral', '#FF6F61')] });
  await page.goto('/#/recipe/FF6F61?j=coral');
  await page.fill('#yarn', '250');
  await page.fill('#dos', '2');
  await page.locator('#dos').blur();
  await expect(page.getByTestId('stock-magenta')).toContainText('72.0');
  await page.getByRole('button', { name: 'Share card' }).click();
  await expect.poll(() => page.evaluate(() => window.__shared > 1000)).toBe(true);
  const drawn = plain(await page.evaluate(() => window.__drawn.join('\n')));
  expect(drawn).toContain('620 Hot Fuchsia: 72.0 g stock');
  expect(drawn).toContain('250 g yarn · 2% depth · 1% stock');
  expect((await stored(page, 'journal'))[0].settings.yarnG).toBe(100); // the saved recipe stays as it is
});

test('the amounts on a card of the journal are the amounts on the recipe card that it opens', async ({ page, context }) => {
  // The stored line is from the day of the save: after it, a new depth from a bin mix, a new target and a kept recipe.
  const deep = entry('deep', '#FF6F61', { settings: { yarnG: 100, dosPct: 3, stockPct: 1, rounding: 'notebook' } });
  await seed(context, { 'yd.v1.journal': [deep, linked()], 'yd.v1.yarn': YARN, 'yd.v1.colors': [SEA], 'yd.v1.recipes': [KEPT] });
  for (const name of ['Test deep', 'Sea Glass']) {
    await page.goto('/#/journal');
    const line = plain(await card(page, name).locator('.mix').textContent());
    await card(page, name).click();
    await expect(page.locator('#dos')).toHaveValue('3');
    for (const [role, letter] of [['cyan', 'C'], ['magenta', 'M'], ['yellow', 'Y'], ['black', 'K']]) {
      const pot = page.getByTestId('stock-' + role);
      const want = new RegExp(`(^| )${letter} ([\\d.]+) g`).exec(line);
      if (!want) await expect(pot, `${name} ${role}`).toHaveCount(0);
      else await expect(pot, `${name} ${role}`).toContainText(want[2]);
    }
  }
});

test('bins that two phones put into each other, or into a bin that is gone, are in the journal with their colors', async ({ page, context }) => {
  const bin = (id, name, parent) => ({ id, name, parent });
  await seed(context, {
    'yd.v1.folders': [bin('f-y', 'Yellow', 'f-x'), bin('f-x', 'Xmas', 'f-y'), bin('f-c', 'Cones', 'f-gone')],
    'yd.v1.journal': [entry('a', '#B5532E', { folderId: 'f-y' }), entry('b', '#5D7A2B', { folderId: 'f-c' })],
  });
  await page.goto('/#/journal');
  const bins = page.getByTestId('bin-card');
  await expect(bins).toHaveCount(2);
  await bins.filter({ hasText: 'Cones' }).click();
  await expect(card(page, 'Test b')).toBeVisible();
  await page.goto('/#/journal');
  await bins.filter({ hasText: 'Xmas' }).click();
  await bins.filter({ hasText: 'Yellow' }).click();
  await expect(card(page, 'Test a')).toBeVisible();
});

test('the depth field stops at 20 percent, and the last good number stays', async ({ page, context }) => {
  await seed(context, { 'yd.v1.journal': [entry('coral', '#FF6F61')] });
  await page.goto('/#/recipe/FF6F61?j=coral');
  const pot = page.getByTestId('stock-magenta');
  await page.fill('#dos', '2');
  const at2 = await pot.textContent();
  await page.fill('#dos', '25');
  await expect(page.locator('#dos-hint')).toHaveText('Type a number above 0, up to 20');
  expect(await pot.textContent()).toBe(at2);
  await page.locator('#dos').blur();
  await expect(page.locator('#dos')).toHaveValue('2');
});

test('a colorway from a saved color has the depth and the weight of the open card', async ({ page, context }) => {
  await seed(context, { 'yd.v1.journal': [entry('coral', '#FF6F61')] });
  await page.goto('/#/recipe/FF6F61?j=coral');
  await page.fill('#dos', '3');
  await page.locator('#dos').blur();
  const amount = plain(await page.getByTestId('stock-magenta').textContent()).match(/[\d.]+/)[0];
  await page.getByRole('button', { name: 'Make a colorway' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Reef');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('mix-dyes')).toContainText(amount);
  const [made, old] = await stored(page, 'journal');
  expect([made.settings.dosPct, old.settings.dosPct]).toEqual([3, 1]);
});

test('an empty shelf is not a white yarn: the bin mix names the dye that has no jar', async ({ page, context }) => {
  const bin = { id: 'f-r', name: 'Reef', parent: null, style: 'variegated', mix: { parts: [{ id: 'm1', entryId: 'coral', share: 100, hex: '#FF6F61' }] } };
  await seed(context, { 'yd.v1.journal': [entry('coral', '#FF6F61', { folderId: 'f-r' })], 'yd.v1.folders': [bin], 'yd.v1.shelf': [] });
  await page.goto('/#/journal?f=f-r');
  const dyes = page.getByTestId('mix-dyes');
  await expect(dyes).toContainText('No magenta jar on your shelf.');
  await expect(dyes).not.toContainText('White, no dye.');
});

test('a depth that a kept recipe cannot have is not "kept"', async ({ page, context }) => {
  // A depth above 20 percent can come from an older version. The card keeps it.
  await seed(context, { 'yd.v1.journal': [linked({ settings: { yarnG: 100, dosPct: 25, stockPct: 1, rounding: 'notebook', yarnId: 'y-1', skeins: 1 } })], 'yd.v1.yarn': YARN, 'yd.v1.colors': [SEA] });
  await page.goto('/#/recipe/4FA39A?j=sea');
  await expect(page.locator('#dos')).toHaveValue('25');
  await page.getByRole('button', { name: 'Keep as the Sea Glass recipe for Plain Merino Sock' }).click();
  await expect(page.locator('.toast')).toContainText('Not kept. The depth of a kept recipe is from 0.01% to 20%.');
  expect(await stored(page, 'recipes')).toBeNull();
});

for (const [how, answer] of [['no network', (r) => r.abort()], ['a server that is full', (r) => r.fulfill({ status: 507, json: {} })]])
  test(`photo backup on with ${how}: the message does not say that the photos are in it`, async ({ page, context }) => {
    await fakeAccount(context);
    await context.route('**/api/backup/**', answer);
    await seed(context, { ...SIGNED_IN, 'yd.v1.profile': { name: 'Ana', backupOff: true } });
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    await tapImage(page, 470, 240);
    await savePhoto(page, { back: false });
    await expect.poll(async () => (await stored(page, 'journal'))?.[0]?.hasThumb).toBe(true);
    await page.goto('/#/profile');
    await page.getByRole('switch', { name: 'Back up photos' }).click();
    await expect(page.locator('.toast')).toContainText('Photo backup is on. Some photos are not in it yet.');
  });
