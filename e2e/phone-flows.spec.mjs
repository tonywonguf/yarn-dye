// Flows on an iPhone that lost text or showed old data.
import { test, expect } from '@playwright/test';
import { seed, entry, stored } from './fake-server.mjs';
import { tapImage, openHexField, keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const BAD = { name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('this is not a photo') };
const JOURNAL = [entry('c-1', '#FF6F61', { folderId: 'f-shop' }), entry('c-2', '#9FD4C1')];
const BINS = [{ id: 'f-shop', name: 'Shop', parent: null }];
const COLORS = [{ id: 'k-sea', name: 'Sea', lab: [50, -20, -20], tol: 3, conf: 'high', note: '', createdAt: '2026-12-01T10:00:00.000Z' }];
const tab = (page, name) => page.locator('nav.nav a', { hasText: name });
const noteOf = async (page, id) => (await stored(page, 'journal')).find((e) => e.id === id).note;
const type = async (page, sel, text) => {
  await page.locator(sel).click();
  await page.locator(sel).pressSequentially(text);
};

test.describe('typed text', () => {
  test('a note is saved when the user taps a tab at once', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': JOURNAL, 'yd.v1.folders': BINS });
    await page.goto('/#/recipe/FF6F61?j=c-1');
    await type(page, '#entry-note', 'two dips');
    await page.evaluate(() => (location.hash = '#/shelf')); // no blur event before the field goes away
    await expect(page.getByRole('heading', { level: 1, name: /shelf/ })).toBeVisible();
    expect(await noteOf(page, 'c-1')).toBe('two dips');
  });
  test('a note goes to its own color when the next color opens', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': JOURNAL });
    await page.goto('/#/recipe/FF6F61?j=c-1');
    await type(page, '#entry-note', 'for one');
    await page.evaluate(() => (location.hash = '#/recipe/9FD4C1?j=c-2'));
    await expect(page.locator('#entry-note')).toHaveValue('');
    expect([await noteOf(page, 'c-1'), await noteOf(page, 'c-2')]).toEqual(['for one', '']);
  });
  test('a note is saved a moment after the last key, and when the app goes to the background', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': JOURNAL });
    await page.goto('/#/recipe/FF6F61?j=c-1');
    await type(page, '#entry-note', 'dip');
    await expect.poll(() => noteOf(page, 'c-1')).toBe('dip');
    await expect(page.locator('#entry-note')).toBeFocused();
    await page.locator('#entry-note').pressSequentially(' again');
    await page.evaluate(() => dispatchEvent(new Event('pagehide')));
    expect(await noteOf(page, 'c-1')).toBe('dip again');
    await expect(page.locator('#entry-note')).toHaveValue('dip again');
  });
  test('the note of a color, the profile name and a number of a mix are saved on a tap on a tab', async ({ page, context }) => {
    await seed(context, { 'yd.v1.colors': COLORS });
    await page.goto('/#/color/k-sea');
    await type(page, '#color-note', 'merino only');
    await page.evaluate(() => (location.hash = '#/profile'));
    await expect(page.locator('#p-name')).toBeVisible();
    expect((await stored(page, 'colors'))[0].note).toBe('merino only');
    await type(page, '#p-name', 'Ana');
    await page.evaluate(() => (location.hash = '#/shelf'));
    await expect(page.getByRole('heading', { level: 1, name: /shelf/ })).toBeVisible();
    expect((await stored(page, 'profile')).name).toBe('Ana');
  });
});

test.describe('yarn form', () => {
  test('back by accident keeps the text, also after a reload; start over empties it', async ({ page }) => {
    await page.goto('/#/shelf/yarn');
    await page.getByRole('link', { name: 'Add my first yarn' }).click();
    await page.fill('#ybrand', 'Malabrigo');
    await page.fill('#yname', 'Rios');
    await page.getByRole('button', { name: 'merino', exact: true }).click();
    await page.getByRole('link', { name: 'Back to yarn shelf' }).click();
    await expect(page.locator('.toast')).toContainText('not saved');
    await page.locator('.toast').getByRole('button', { name: 'Go back' }).click();
    await expect(page.locator('#ybrand')).toHaveValue('Malabrigo');
    await expect(page.getByRole('button', { name: 'merino', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.locator('#yname')).toHaveValue('Rios');
    await expect(page.getByTestId('yarn-draft')).toContainText('not saved yet');
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.locator('#yname')).toHaveValue('');
    await expect(page.getByTestId('yarn-draft')).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to yarn shelf' }).click();
    await expect(page.getByRole('link', { name: 'Add my first yarn' })).toBeVisible();
    await expect(page.locator('.toast', { hasText: 'not saved' })).toHaveCount(0);
  });
  test('after a save the next new form is empty', async ({ page }) => {
    await page.goto('/#/yarn/new');
    await page.fill('#yname', 'Rios');
    await page.getByRole('button', { name: /^(Save|Add)/ }).last().click();
    await expect(page.getByTestId('yarn-row')).toHaveCount(1);
    await expect(page.locator('.toast')).toContainText('Added Rios');
    await page.getByRole('link', { name: /add yarn/ }).click();
    await expect(page.locator('#yname')).toHaveValue('');
    await expect(page.getByTestId('yarn-draft')).toHaveCount(0);
  });
});

test.describe('bad photos', () => {
  test('the yarn form and the dye form say it and keep their text', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/#/yarn/new');
    await page.fill('#yname', 'Rios');
    await page.getByTestId('yarn-file').setInputFiles(BAD);
    await expect(page.locator('.yarn-form')).toContainText('That file could not be opened as a photo.');
    await expect(page.locator('#yname')).toHaveValue('Rios');
    await page.goto('/#/add');
    await page.getByRole('button', { name: 'Add a custom dye' }).click();
    await page.locator('.custom input[type=file]').setInputFiles(BAD);
    await expect(page.locator('main')).toContainText('That file could not be opened as a photo.');
    expect(errors).toEqual([]);
  });
});

test.describe('camera', () => {
  // A camera that the test controls: it opens after `ms`, or refuses. window.__tracks: all tracks it gave.
  const camera = (page, ms, refuse = false) =>
    page.addInitScript(
      ([wait, no]) => {
        window.__tracks = [];
        window.__asked = 0;
        const open = () => {
          const c = document.createElement('canvas');
          c.width = 640;
          c.height = 480;
          c.getContext('2d').fillRect(0, 0, 640, 480);
          const s = c.captureStream(5);
          window.__tracks.push(...s.getTracks());
          return s;
        };
        const md = navigator.mediaDevices || Object.defineProperty(navigator, 'mediaDevices', { value: {}, configurable: true }).mediaDevices;
        md.getUserMedia = () => ((window.__asked += 1), new Promise((ok, bad) => setTimeout(() => (no ? bad(new DOMException('no', 'NotAllowedError')) : ok(open())), wait)));
      },
      [ms, refuse],
    );
  const live = (page) => page.evaluate(() => window.__tracks.filter((t) => t.readyState === 'live').length);

  test('a second photo has no color of the first photo', async ({ page }) => {
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    await tapImage(page, 470, 240);
    await expect(page.getByTestId('hex')).toBeVisible();
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.getByTestId('hex')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Get the recipe' })).toHaveCount(0);
    await tapImage(page, 470, 240);
    await expect(page.getByTestId('hex')).toBeVisible();
  });
  test('a retake that cannot open the camera keeps the photo and its color', async ({ page }) => {
    await camera(page, 10, true);
    await page.goto('/#/');
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    await tapImage(page, 470, 240);
    const hex = await page.getByTestId('hex').textContent();
    await page.getByRole('button', { name: 'Retake' }).click();
    await expect(page.getByRole('alert')).toContainText('Camera access was blocked');
    await expect(page.getByTestId('hex')).toHaveText(hex);
    await expect(page.locator('.finder canvas.shot')).toHaveCount(1);
  });
  test('a camera that opens after the user left stops at once', async ({ page }) => {
    await camera(page, 500);
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Open camera' }).click();
    await tab(page, 'Journal').click();
    await expect.poll(() => page.evaluate(() => window.__tracks.length)).toBe(1);
    await expect.poll(() => live(page)).toBe(0);
  });
  test('a photo that the user chooses first wins over a slow camera; two taps open one camera', async ({ page }) => {
    await camera(page, 500);
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Open camera' }).click();
    await page.getByRole('button', { name: 'Open camera' }).click();
    expect(await page.evaluate(() => window.__asked)).toBe(1);
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect.poll(() => page.evaluate(() => window.__tracks.length)).toBe(1);
    await expect.poll(() => live(page)).toBe(0);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  });
  test('the message of a blocked camera covers no text, and the start card fits on a small phone', async ({ page }) => {
    await camera(page, 10, true);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/#/');
    await page.getByRole('button', { name: 'Open camera' }).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Camera access was blocked');
    const box = (l) => l.evaluate((e) => ((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom }))(e.getBoundingClientRect()));
    const card = await box(page.locator('.finder'));
    // No text under the title; the color field is in a closed fold, and the message is under it.
    const parts = [page.locator('.start h2'), page.locator('.start .row'), page.locator('.start > .more'), alert];
    const boxes = [];
    for (const p of parts) boxes.push(await box(p));
    for (const b of boxes) expect([b.l >= card.l, b.r <= card.r, b.t >= card.t, b.b <= card.b]).toEqual([true, true, true, true]);
    for (let i = 1; i < boxes.length; i += 1) expect(boxes[i].t).toBeGreaterThanOrEqual(boxes[i - 1].b);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    // The title is on one line and not cut.
    expect(await page.locator('.start h2').evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  });
});

test.describe('screens', () => {
  test('the back gesture closes an open sheet', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': JOURNAL, 'yd.v1.folders': BINS });
    await page.goto('/#/journal');
    await page.getByTestId('bin-card').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
    await page.getByRole('button', { name: /new bin/i }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(1);
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'my dye journal' })).toBeVisible();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  });
  test('after a remove the user is in the bin of the color, and Undo brings it back there', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': JOURNAL, 'yd.v1.folders': BINS });
    await page.goto('/#/journal?f=f-shop');
    await page.getByTestId('journal-card').click();
    await page.getByRole('button', { name: 'Remove from journal' }).click();
    await expect(page).toHaveURL(/#\/journal\?f=f-shop$/);
    await expect(page.getByTestId('journal-card')).toHaveCount(0);
    await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('journal-card')).toHaveCount(1);
  });
  test('a photo that is not on this phone says so', async ({ page, context }) => {
    await seed(context, { 'yd.v1.journal': [entry('c-9', '#FF6F61', { photoId: 'p-9', hasThumb: true, light: { method: 'none', level: 'low' } })] });
    await page.goto('/#/recipe/FF6F61?j=c-9');
    await expect(page.getByTestId('ref-card')).toContainText('The photo is not on this phone.');
    await expect(page.getByTestId('ref-card')).not.toContainText('Loading');
  });
  test('a saved color does not ask for a tap on a white card', async ({ page, context }) => {
    const conf = { level: 'low', label: 'approximate', reasons: ['No white card: tap a white card for an exact color.'] };
    await seed(context, { 'yd.v1.journal': [entry('c-9', '#FF6F61', { conf })] });
    await page.goto('/#/recipe/FF6F61?j=c-9');
    await expect(page.getByRole('button', { name: 'approximate' })).toBeVisible();
    await expect(page.locator('main')).not.toContainText('tap a white card');
  });
  test('the saved recipe has the numbers that the result sheet showed', async ({ page }) => {
    await page.goto('/#/');
    await openHexField(page);
    await page.fill('#hexin', '#FF6F61');
    await page.getByRole('button', { name: 'Go' }).click();
    await page.getByRole('link', { name: /recipe/i }).last().click();
    await page.fill('#yarn', '50');
    await page.locator('#yarn').blur();
    await page.goBack();
    // The sheet has no grams and no save button; the card has both.
    await page.getByRole('link', { name: /Get the recipe/ }).click();
    await expect(page.locator('#yarn')).toHaveValue('50');
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await expect(page.locator('.toast')).toContainText('Saved');
    expect((await stored(page, 'journal'))[0].settings.yarnG).toBe(50);
  });
  test('the minus icon shows, also in Safari', async ({ page }) => {
    await page.goto('/#/yarn/new');
    const icon = page.getByRole('button', { name: 'One skein less' }).locator('svg.ic');
    await icon.scrollIntoViewIfNeeded();
    const png = (await icon.screenshot()).toString('base64');
    const dark = await page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, Math.floor(c.height * 0.3), c.width, Math.floor(c.height * 0.4)).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 300) n += 1;
      return n / (d.length / 4);
    }, png);
    expect(dark).toBeGreaterThan(0.03);
  });
});

test.describe('their name for a color', () => {
  const SEA = { id: 'k-sea', name: 'Sea Glass', lab: [80.96, -20.71, 5.32], tol: 3, conf: 'typed', note: '', createdAt: '2026-12-01T00:00:00.000Z' };
  const type = async (page, hex) => {
    await page.goto('/#/');
    await openHexField(page);
    await page.fill('#hexin', hex);
    await page.getByRole('button', { name: 'Go' }).click();
  };
  const link = async (page) => (await stored(page, 'journal'))[0].links;

  test('a color that the user named keeps its name when the user saves it from the recipe card', async ({ page }) => {
    await type(page, '#9FD4C1');
    await page.getByTestId('name-btn').click();
    await page.fill('#color-name', 'Sea Glass');
    await page.getByRole('button', { name: 'Save the name' }).click();
    await page.getByRole('link', { name: /Get the recipe/ }).click();
    await expect(page.getByTestId('recipe-name')).toContainText('Sea Glass');
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await expect(page.locator('.toast')).toContainText('Saved Sea Glass to your journal');
    const [c] = await stored(page, 'colors');
    expect(await link(page)).toEqual({ p1: { id: c.id, hex: '#9FD4C1' } });
    await page.goto('/#/journal');
    await expect(page.getByTestId('journal-card')).toContainText('Sea Glass');
  });

  test('a typed color that is theirs links from the recipe card, and a strange one does not', async ({ page, context }) => {
    await seed(context, { 'yd.v1.colors': [SEA] });
    await type(page, '#9FD4C1');
    await page.getByRole('link', { name: /Get the recipe/ }).click();
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await expect(page.locator('.toast')).toContainText('Saved Sea Glass to your journal');
    expect((await link(page)).p1.id).toBe('k-sea');
    await type(page, '#B5532E');
    await page.getByRole('link', { name: /Get the recipe/ }).click();
    await page.getByRole('button', { name: 'Save to journal' }).click();
    await expect.poll(async () => (await stored(page, 'journal')).length).toBe(2);
    expect(await link(page)).toBeUndefined();
  });
});

test('the grams of a bin mix do not depend on the recipe card that was open before', async ({ page, context }) => {
  const mix = { parts: [{ id: 'm1', entryId: 'c-1', share: 50, hex: '#B5532E' }, { id: 'm2', entryId: 'c-2', share: 50, hex: '#E3A72F' }] };
  await seed(context, {
    'yd.v1.journal': [entry('c-1', '#B5532E', { folderId: 'f-1' }), entry('c-2', '#E3A72F', { folderId: 'f-1' })],
    'yd.v1.folders': [{ id: 'f-1', name: 'sunset', parent: null, style: 'gradient', mix }],
  });
  const dyes = () => page.getByTestId('mix-dyes').first().textContent();
  await page.goto('/#/journal?f=f-1');
  await expect(page.getByTestId('mix-dyes').first()).toContainText('50% of the yarn: 50 g');
  const before = await dyes();
  await page.goto('/#/recipe/9FD4C1');
  await page.fill('#yarn', '400');
  await page.goto('/#/journal?f=f-1');
  await expect(page.getByTestId('mix-dyes').first()).toBeVisible();
  expect(await dyes()).toBe(before);
});
