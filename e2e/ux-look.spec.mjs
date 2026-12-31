// The look of the UX pass: what the user sees while a control waits, after a save, at a wrong field and in an empty list.
import { test, expect } from '@playwright/test';
import { fakeAccount, SIGNED_IN, seed, entry } from './fake-server.mjs';
import { tapImage, openHexField, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const btn = (page, name) => page.getByRole('button', { name, exact: true });
const YARNS = { 'yd.v1.yarn': Array.from({ length: 10 }, (_, i) => ({ id: 'z-' + i, brand: 'Dharma', name: 'Wool ' + i, fibers: [{ id: 'wool', pct: 100 }], weight: 'dk', wpi: null, g: 100, len: 200, unit: 'yd', skeins: i % 3, photo: false, notes: '' })) };
const COLORS = { 'yd.v1.colors': Array.from({ length: 14 }, (_, i) => ({ id: 'k-' + i, name: 'Named ' + i, lab: [30 + i * 4, 20 - i * 3, i * 3], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T10:00:00.000Z' })) };
// The message is under its field, starts at the same left edge, and is clear of the focus ring (5 px).
// next: what is under the message, which it does not cover.
async function under(message, field, next) {
  const [m, f] = [await message.boundingBox(), await field.boundingBox()];
  expect(m.y - f.y - f.height).toBeGreaterThanOrEqual(6);
  expect(m.y - f.y - f.height).toBeLessThanOrEqual(24);
  expect(Math.abs(m.x - f.x)).toBeLessThanOrEqual(2);
  if (next) expect(m.y + m.height).toBeLessThanOrEqual((await next.boundingBox()).y);
  expect(await message.evaluate((e) => getComputedStyle(e).textTransform)).toBe('none');
}

// The save button of a typed color is on its card.
test('a saved color has a full button with a check', async ({ page }) => {
  await page.goto('/#/recipe/FF6F61');
  await btn(page, 'Save to journal').click();
  const done = btn(page, 'Saved, tap to unsave');
  await expect(done).toHaveCSS('opacity', '1');
  await expect(done.locator('svg')).toBeVisible();
});

test('the message of a wrong field is under the field', async ({ page }) => {
  await page.goto('/#/');
  await openHexField(page);
  await page.fill('#hexin', 'reddish');
  await btn(page, 'Go').click();
  await under(page.locator('#hex-err'), page.locator('.hex-field .search'));
  await page.goto('/#/add');
  await page.getByRole('button', { name: /add a custom dye/i }).click();
  const box = (id) => page.locator('label[for=' + id + '] .box');
  await btn(page, 'Save to shelf').click();
  await expect(page.locator('#custom-msg')).toHaveText('Give the dye a name.');
  await under(page.locator('#custom-msg'), box('cname'), page.locator('label[for=chex]'));
  await page.fill('#cname', 'Moss');
  await btn(page, 'Save to shelf').click();
  await under(page.locator('#custom-msg'), box('chex'), btn(page, 'Color from a photo'));
  // A message that is not about a wrong field is above the button.
  await page.getByTestId('custom-file').setInputFiles(PHOTO);
  await expect(page.locator('#custom-msg')).toHaveText('Tap the dyed swatch in the photo.');
});

test('Open camera says that it opens, but not on a fast answer', async ({ page }) => {
  await page.addInitScript(() => {
    const getUserMedia = () => new Promise((_, no) => (window.no = () => no(new DOMException('no', 'NotAllowedError'))));
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  });
  await page.goto('/#/');
  const open = page.locator('.start .btn').first();
  await open.click();
  await expect(open).toHaveAttribute('aria-busy', 'true');
  await expect(open).toHaveText('Opening…');
  await page.evaluate(() => window.no());
  await expect(open).toHaveText('Open camera');
  // A fast answer: the words never change.
  await open.evaluate((e) => {
    window.words = new Set();
    new MutationObserver(() => window.words.add(e.textContent.trim())).observe(e, { subtree: true, childList: true, characterData: true });
    e.click();
    setTimeout(() => window.no(), 100);
  });
  await page.waitForTimeout(700);
  expect(await page.evaluate(() => [...window.words].filter((w) => w !== 'Open camera'))).toEqual([]);
});

test('Retake says that the camera opens', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => new Promise(() => {}) }, configurable: true }));
  await page.goto('/#/');
  await page.getByTestId('file').setInputFiles(PHOTO);
  await btn(page, 'Retake').click();
  await expect(btn(page, 'Opening…')).toHaveAttribute('aria-busy', 'true');
});

// The code for the zip loads on the first use, so a slow load holds the job.
for (const [name, words] of [['Export zip', 'Making the zip…'], ['Import zip', 'Reading the zip…']])
  test(`${name} says that it runs`, async ({ page, context }) => {
    let go;
    const wait = new Promise((r) => (go = r));
    await context.route('**/c/ops-*.js', async (r) => (await wait, r.continue()));
    await page.goto('/#/profile');
    if (name === 'Export zip') await btn(page, name).click();
    else await page.locator('input[type=file][accept*=zip]').setInputFiles({ name: 'a.zip', mimeType: 'application/zip', buffer: Buffer.from('no zip') });
    await expect(btn(page, words)).toHaveAttribute('aria-busy', 'true');
    go();
    await expect(btn(page, name)).toBeVisible();
  });

test('Yes, delete says that it runs', async ({ page, context }) => {
  await fakeAccount(context);
  await seed(context, SIGNED_IN);
  let answer;
  const wait = new Promise((r) => (answer = r));
  await context.route('**/api/auth/delete-user', async (r) => (await wait, r.fulfill({ status: 500, body: 'busy' })));
  await page.goto('/#/profile');
  await btn(page, 'Delete my data').click();
  await btn(page, 'Yes, delete').click();
  await expect(btn(page, 'Deleting…')).toHaveAttribute('aria-busy', 'true');
  answer();
  await expect(btn(page, 'Yes, delete')).toBeVisible();
});

test('a recipe that is kept has a full button with a check', async ({ page, context }) => {
  await seed(context, {
    'yd.v1.yarn': [{ id: 'y-1', brand: 'Plain', name: 'Merino Sock', fibers: [{ id: 'merino', pct: 100 }], weight: 'fingering', g: 100, skeins: 4 }],
    'yd.v1.colors': COLORS['yd.v1.colors'].slice(0, 1),
    'yd.v1.journal': [entry('c-1', '#B03A2E', { colorway: { style: 'solid', parts: [{ id: 'p1', hex: '#B03A2E', dos: 1, share: 100 }] }, links: { p1: { id: 'k-0', hex: '#B03A2E' } } })],
  });
  await page.goto('/#/journal');
  await page.getByTestId('journal-card').first().click();
  await page.selectOption('#ypick', 'y-1');
  const keep = page.getByTestId('base-recipe').getByRole('button', { name: /^Keep as the/ });
  await expect(keep).toBeVisible();
  await expect(keep.locator('.swap-on svg')).toHaveCount(0);
  await keep.click();
  const done = page.getByTestId('base-recipe').getByRole('button', { name: /^This is your/ });
  await expect(done).toHaveCSS('opacity', '1');
  await expect(done.locator('.swap-on svg')).toBeVisible();
  // The check is on the left of the words, in the middle of the height.
  const [b, i] = [await done.boundingBox(), await done.locator('.swap-on svg').boundingBox()];
  expect(Math.abs(b.y + b.height / 2 - i.y - i.height / 2)).toBeLessThan(2);
  expect(i.x + i.width / 2).toBeLessThan(b.x + b.width / 4);
});

test('Sign out says that it runs, and the safe choice is first in the delete question', async ({ page, context }) => {
  await fakeAccount(context);
  await seed(context, SIGNED_IN);
  let answer;
  const wait = new Promise((r) => (answer = r));
  await context.route('**/api/auth/sign-out', async (r) => (await wait, r.fulfill({ json: { success: true } })));
  await page.goto('/#/profile');
  await btn(page, 'Delete my data').click();
  const [keep, del] = [await btn(page, 'Keep it').boundingBox(), await btn(page, 'Yes, delete').boundingBox()];
  expect(keep.x + keep.width).toBeLessThanOrEqual(del.x);
  await btn(page, 'Keep it').click();
  await btn(page, 'Sign out').click();
  await expect(btn(page, 'Signing out…')).toHaveAttribute('aria-busy', 'true');
  answer();
  await expect(page.getByText('Sign in with Google')).toBeVisible();
});

test('the text of a used-up yarn is as clear as the others', async ({ page, context }) => {
  await seed(context, YARNS);
  await page.goto('/#/shelf/yarn');
  const row = page.locator('.yarn-row.used-up').first();
  await expect(row).toContainText('used up');
  const faint = await row.evaluate((r) => {
    const low = (e) => { let o = 1; for (let x = e; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity); return o < 1; };
    return [...r.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && low(e)).map((e) => e.textContent);
  });
  expect(faint).toEqual([]);
  await expect(row.locator('.yarn-main > :first-child')).toHaveCSS('opacity', '0.4'); // only the drawing is pale
});

test('an empty bin has a way to the journal', async ({ page, context }) => {
  await seed(context, { 'yd.v1.journal': [entry('c-1', '#FF6F61')], 'yd.v1.folders': [{ id: 'f-empty', name: 'Empty one', parent: null }] });
  await page.goto('/#/journal?f=f-empty');
  await page.getByRole('link', { name: 'Open the journal' }).click();
  await expect(page).toHaveURL(/#\/journal$/);
  await expect(page.getByTestId('journal-card')).toHaveCount(1);
});

test('a search with no match has a way out', async ({ page, context }) => {
  await seed(context, { ...YARNS, ...COLORS });
  const none = page.getByTestId('no-match');
  await page.goto('/#/shelf/yarn');
  await page.fill('#yq', 'cashmere');
  await none.getByRole('button', { name: 'Clear the search' }).click();
  await expect(none).toHaveCount(0);
  await expect(page.locator('.yarn-row')).toHaveCount(10);
  await page.goto('/#/journal/colors');
  await page.getByRole('searchbox').fill('barn');
  await none.getByRole('button', { name: 'Clear the search' }).click();
  await expect(none).toHaveCount(0);
  await page.goto('/#/add');
  await btn(page, 'Dharma').click();
  await page.fill('#q', 'Jacquard 620');
  await none.getByRole('button', { name: 'Look in all brands' }).click();
  await expect(none).toHaveCount(0);
  await expect(page.locator('#q')).toHaveValue('Jacquard 620');
  // No brand has it: a look in all brands does not help, so the button clears the search.
  await btn(page, 'Dharma').click();
  await page.fill('#q', 'zzzz');
  await none.getByRole('button', { name: 'Clear the search' }).click();
  await expect(none).toHaveCount(0);
});
