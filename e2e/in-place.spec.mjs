import { test, expect } from '@playwright/test';
import { settle } from './frames/run.mjs';
import { flags } from './sweep/analyze.mjs';
import { DATA } from './sweep/data.mjs';
import { tapImage, openHexField, keepMoreOpen } from './helpers.mjs';
import { fakeAccount, SIGNED_IN } from './fake-server.mjs';
import { breakPhotos, fault } from './photo-faults.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

// What the sweep found, one test for each place. A message, a second unit or a saved state has
// its place before it shows, so nothing else on the screen moves. Each test records every painted frame
// (e2e/sweep/probe.js) and asks for no flag at all.
test.use({ serviceWorkers: 'block' });
const probe = new URL('./sweep/probe.js', import.meta.url).pathname;
const PHOTO = new URL('./fixtures/warm-scene.png', import.meta.url).pathname;
const CARD = '#/recipe/A3D1C6?c=k-sea&y=y-1'; // their own color, with a yarn from their shelf
const NEW = '#/recipe/667F42?c=k-moss&y=y-1'; // the same, but no saved sample has this color
const ENTRY = '#/recipe/4A3B33?j=c-walnut';
// A click in the page, because Playwright scrolls the page to a button in a bar that sticks.
const press = (name) => (page) => page.getByRole('button', { name }).dispatchEvent('click');
const save = press('Save to journal');
const bad = (sel) => [(page) => page.locator(sel).fill(''), (page) => page.getByText('Type a number above 0')];

// The form for a dye of their own, with a name and a color or without them.
const ownDye = (name, hex) => async (page) => {
  await page.getByRole('button', { name: 'Add a custom dye' }).click();
  if (name) await page.fill('#cname', name);
  if (hex) await page.fill('#chex', hex);
};
// A color code gives a result, and then the user types a wrong one. The start card is small then.
async function typedThenWrong(page) {
  await openHexField(page);
  await page.fill('#hexin', '#7CCEF7');
  await press('Go')(page);
  await expect(page.getByTestId('hex')).toBeVisible();
  await openHexField(page);
  await page.fill('#hexin', 'reddish');
}
// The card under the sheet can show the same button in its fold "more".
const again = (page) => page.locator('dialog[open], main').getByRole('button', { name: 'Try again' }).last().dispatchEvent('click');
const noRoom = (page) => page.getByRole('alert').filter({ hasText: 'There is still no room for it.' });
// A photo on the camera screen, with a color that is near one of theirs (DATA.usual k-warm).
async function sampled(page) {
  await page.getByTestId('file').setInputFiles(PHOTO);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await tapImage(page, 470, 240);
  await expect(page.getByTestId('own-chip')).toBeVisible();
}
// A color with a photo that the phone does not store. card: the user closes the sheet and opens the card of the color.
async function lost(page, card = false) {
  await fault(page, 'full');
  await page.getByTestId('file').setInputFiles(PHOTO);
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
  await tapImage(page, 470, 240);
  await page.getByRole('link', { name: 'Get the recipe' }).click();
  await expect(page.getByRole('dialog', { name: 'The photo is not saved' })).toBeVisible();
  await settle(page);
  if (!card) return;
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const { id, hex } = await page.evaluate(() => JSON.parse(localStorage.getItem('yd.v1.journal'))[0]);
  await page.evaluate((to) => void (location.hash = to), `#/recipe/${hex.slice(1)}?j=${id}`);
  await expect(page.getByTestId('photo-again')).toBeVisible();
  await settle(page); // The fold "more" is at rest before the test scrolls in it
}

// at: the screen. signed: with an account. page: also the scroll of the page counts. first: what the user does before. near: what is in the middle of the screen. act: what may move nothing. shows: what must be there after it.
// The depth is in the fold "more", so its tests scroll to it first.
const STILL = {
  'an empty depth on the recipe card': { at: CARD, near: '#dos', act: bad('#dos')[0], shows: bad('#dos')[1] },
  'an empty yarn weight on the recipe card': { at: CARD, act: bad('#yarn')[0], shows: bad('#yarn')[1] },
  'a depth with 6 characters': { at: CARD, near: '#dos', act: (page) => page.locator('#dos').fill('100.25'), shows: (page) => page.locator('#dos') },
  'a save of their own color': { at: NEW, act: save, shows: (page) => page.locator('.toast').getByText(/^Saved/) },
  'a save of a color from a photo': { at: '#/recipe/7CCEF7', act: save, shows: (page) => page.locator('.toast').getByText(/^Saved/) },
  // The result sheet has no save button; the tap that stays there is "it is my".
  'the user says that a sample is their color': { at: '#/', first: sampled, page: true, near: '[data-testid="own-chip"]', act: (page) => page.getByTestId('own-chip').dispatchEvent('click'), shows: (page) => page.locator('[data-testid="own-chip"][aria-pressed="true"]') },
  'the skeins of this card marked as dyed': { at: NEW, first: save, near: 'button:has-text("as dyed")', act: press(/^Mark \d/), shows: (page) => page.getByTestId('dyed-note') },
  'their recipe for this yarn, when the user keeps it': { at: CARD, near: 'button:has-text("Keep as the")', act: press(/^Keep as the/), shows: (page) => page.getByTestId('base-recipe').getByRole('button', { name: /^This is your/ }) },
  'an empty yarn weight on the profile': { at: '#/profile', near: '#d-yarn', act: bad('#d-yarn')[0], shows: bad('#d-yarn')[1] },
  'an empty stock on the profile': { at: '#/profile', near: '#d-stock', act: bad('#d-stock')[0], shows: bad('#d-stock')[1] },
  'the length of a skein': { at: '#/yarn/new', first: (page) => page.locator('[aria-controls="yarn-more"]').click(), near: '#ylen', act: (page) => page.locator('#ylen').fill('420'), shows: (page) => page.getByText('= 384 m') },
  'a photo of a yarn': { at: '#/yarn/new', first: (page) => page.locator('[aria-controls="yarn-more"]').click(), near: '.yf-photo', act: (page) => page.getByTestId('yarn-file').setInputFiles(PHOTO), shows: (page) => page.getByRole('button', { name: 'Remove photo' }) },
  'the weight of a yarn': { at: '#/yarn/new', first: (page) => page.locator('[aria-controls="yarn-more"]').click(), near: '[aria-controls="yarn-more"]', act: press('lace'), shows: (page) => page.locator('.fold-sub').getByText('lace', { exact: true }) },
  'another unit for the length': { at: '#/yarn/new', first: (page) => page.locator('[aria-controls="yarn-more"]').click(), near: '#ylen', act: press('meters'), shows: (page) => page.locator('#ylen') },
  'a new yarn color': { at: '#/profile', first: (page) => page.getByTestId('avatar-toggle').click(), near: '.yp-picks >> nth=0', act: (page) => page.locator('.yp-ring').press('ArrowRight'), shows: (page) => page.locator('.yp-picks').first() },
  'sync, on and off': { at: '#/profile', signed: true, near: '#sw-sync', act: (page) => page.locator('#sw-sync').click(), shows: (page) => page.getByText('off: changes stay on this phone') },
  'a wrong hex in the yarn color': { at: '#/profile', first: (page) => page.getByTestId('avatar-toggle').click(), act: (page) => page.locator('.yp-hex input').fill('#12'), shows: (page) => page.getByText('Type 3 or 6 hex digits') },
  'a photo that is still not stored, in its sheet': { at: '#/', first: (page) => lost(page), act: again, shows: noRoom },
  'a photo that is still not stored, on its card': { at: '#/', first: (page) => lost(page, true), near: '[data-testid=photo-again]', act: again, shows: noRoom },
  'a wrong color code on the camera screen': { at: '#/', first: async (page) => { await openHexField(page); await page.fill('#hexin', 'reddish'); }, near: '#hexin', act: press('Go'), shows: (page) => page.locator('#hex-err') },
  'a wrong color code over a result': { at: '#/', first: typedThenWrong, act: press('Go'), shows: (page) => page.locator('#hex-err') },
  'an own dye with no name': { at: '#/add', first: ownDye(), near: '#cname', act: press('Save to shelf'), shows: (page) => page.getByText('Give the dye a name.') },
  'an own dye with no color': { at: '#/add', first: ownDye('Moss'), near: '#chex', act: press('Save to shelf'), shows: (page) => page.getByText('Type a color like #3A7D44') },
  'the color of an own dye': { at: '#/add', first: ownDye('Moss'), near: '#chex', act: (page) => page.fill('#chex', '#3A7D44'), shows: (page) => page.getByRole('button', { name: 'Color from a photo' }) },
  'an own dye that is on the shelf now': { at: '#/add', first: ownDye('Moss', '#3A7D44'), near: '#chex', act: press('Save to shelf'), shows: (page) => page.getByText('Added to your shelf.') },
  'a new yarn with no name': { at: '#/yarn/new', near: '#ybrand', act: press('Add to yarn shelf'), shows: (page) => page.getByText('Give it a brand or a name.') },
  'a saved yarn with a wrong number': { at: '#/yarn/y-1', first: (page) => page.locator('#yskeins').fill('many'), near: 'button:has-text("Save yarn")', act: press('Save yarn'), shows: (page) => page.getByText('Skeins on hand must be a number, like 2 or 1.5.') },
  'a file that is not a photo': { at: '#/', act: (page) => page.getByTestId('file').setInputFiles({ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no photo') }), shows: (page) => page.getByRole('alert').filter({ hasText: 'could not be opened' }) },
};

async function open(page, at, signed) {
  if (signed) await fakeAccount(page.context());
  await page.addInitScript({ path: probe });
  await breakPhotos(page);
  await page.addInitScript((s) => {
    if (sessionStorage.seeded) return;
    sessionStorage.seeded = 1;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
  }, { ...Object.fromEntries(Object.entries(DATA.usual).map(([k, v]) => ['yd.v1.' + k, v])), ...(signed && SIGNED_IN) });
  await page.goto('/' + at);
  await page.waitForFunction(() => document.querySelector('main') && !document.querySelector('main[aria-busy]'));
  await settle(page);
}

test('with a result, the start card keeps only its controls', async ({ page }) => {
  await open(page, '#/');
  // The start card has no text about the photo.
  await typedThenWrong(page);
  await expect(page.locator('.start h2')).toBeHidden();
  await expect(page.locator('#hexin')).toBeVisible();
});

// The button is at the tab bar, so there is no place under it.
test('the mistakes of a yarn come into view over the tab bar', async ({ page }) => {
  await open(page, '#/yarn/y-1');
  await page.locator('#yskeins').fill('many');
  const save = page.getByRole('button', { name: 'Save yarn' });
  const bar = () => page.locator('nav.nav').evaluate((el) => el.getBoundingClientRect().top);
  const top = await bar();
  await save.evaluate((el, y) => scrollBy(0, el.getBoundingClientRect().bottom - y), top);
  await save.dispatchEvent('click');
  const list = page.getByTestId('yarn-errors');
  await expect(list).toBeFocused();
  await expect.poll(() => list.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThan(await bar());
});

for (const [what, { at, signed, first, page: whole = false, near, act, shows }] of Object.entries(STILL))
  test(`nothing moves for ${what}`, async ({ page }) => {
    await open(page, at, signed);
    if (first) await first(page);
    if (near) await page.locator(near).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await settle(page, { toastGone: true });
    await page.evaluate(() => window.__sw.start());
    await act(page);
    await expect(shows(page)).toBeInViewport({ ratio: 1 });
    await settle(page);
    const rec = await page.evaluate(() => window.__sw.stop());
    expect(rec.frames.length).toBeGreaterThan(8);
    // The knot of the yarn ball (g) goes to the new color: that is its job.
    expect(flags(rec, { typed: !whole, vh: page.viewportSize().height }).filter((f) => !/^g /.test(f.what)).map((f) => `${f.flag} ${f.px} px: ${f.what}`)).toEqual([]);
  });

test('the row for a new bin: their finger on its button or its field moves nothing else', async ({ page }) => {
  await open(page, '#/color/k-sea');
  await page.getByRole('button', { name: 'Add to bin' }).click();
  await page.getByTestId('new-bin-input').fill('winter');
  await settle(page, { sheetOpen: true });
  const [input, button] = [page.getByTestId('new-bin-input'), page.getByRole('button', { name: 'make and add' })];
  for (const [pressed, other] of [[button, input], [input, button]]) {
    await settle(page, { sheetOpen: true });
    const before = await other.boundingBox();
    const b = await pressed.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(250);
    expect(await other.boundingBox()).toEqual(before);
    await page.mouse.move(b.x + b.width / 2, b.y - 200); // the finger goes away, so nothing is pressed
    await page.mouse.up();
  }
});

for (const id of ['yarn', 'dos'])
  test(`a long number in #${id}: the page stays as wide as the phone, and the number is between its buttons`, async ({ page }) => {
    await open(page, CARD);
    await page.locator('#' + id).fill('');
    await page.locator('#' + id).pressSequentially('123456789012');
    await expect(page.locator('#' + id)).toHaveValue('123456');
    const at = await page.locator('#' + id).evaluate((el) => {
      // The open yarn box has no buttons (they are in "more"), so its sides are the box.
      const [less, more] = el.parentElement.querySelectorAll('button');
      const box = el.parentElement.getBoundingClientRect();
      const [a, b, c] = [less ? less.getBoundingClientRect() : { right: box.left }, el.getBoundingClientRect(), more ? more.getBoundingClientRect() : { left: box.right }];
      return { wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, free: [b.left - a.right, c.left - b.right], hidden: el.scrollWidth - el.clientWidth };
    });
    expect(at.wide).toBe(0);
    expect(Math.min(...at.free)).toBeGreaterThanOrEqual(0);
    expect(at.hidden).toBeLessThanOrEqual(1); // all the digits show
  });

// "Retake" comes when the photo is taken, and its text gets longer while the camera opens.
test('the camera: the button "Photo" keeps its place when the photo is taken', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'the WebKit of Playwright has no camera');
  await open(page, '#/');
  const photo = page.locator('.finder .tool', { hasText: 'Photo' });
  const left = () => photo.evaluate((b) => b.getBoundingClientRect().left);
  await page.getByTestId('shutter').click();
  await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'live');
  const before = await left();
  await page.getByTestId('shutter').click();
  await expect(page.locator('.finder .tool', { hasText: 'Retake' })).toBeVisible();
  expect(await left()).toBe(before);
});

// A new color goes into "recent" and out of "from your journal": the rows change at the next open, not under their finger.
test('the quick picks keep their place while the picker is open', async ({ page }) => {
  await open(page, '#/profile');
  await page.getByTestId('avatar-toggle').click();
  const picks = () => page.getByTestId('quick-pick').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  const before = await picks();
  const hex = before[0].slice(4);
  await page.locator('.yp-hex input').fill(hex);
  await page.locator('.yp-hex input').blur();
  await expect(page.getByTestId('color-row')).toContainText(hex);
  expect(await picks()).toEqual(before);
});

test('more fibers: the fibers that the user sees keep their place', async ({ page }) => {
  await open(page, '#/yarn/new');
  const chips = page.getByRole('group', { name: 'Fibers' }).getByRole('button');
  const places = () => chips.evaluateAll((l) => l.map((b) => [b.textContent, b.offsetLeft, b.offsetTop]));
  const before = (await places()).filter(([name]) => name !== 'more fibers');
  await page.getByRole('button', { name: 'more fibers' }).click();
  await expect(page.getByRole('button', { name: 'yak' })).toBeVisible();
  expect((await places()).slice(0, before.length)).toEqual(before);
});

test('a sync after a change: "syncing…" shows only when it takes time', async ({ page }) => {
  await open(page, '#/profile', true);
  const line = page.getByTestId('sync-status');
  await expect(line).toContainText('synced');
  await page.waitForTimeout(500);
  await line.evaluate((el) => {
    window.__said = [];
    new MutationObserver(() => window.__said.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true });
  });
  const synced = () => page.waitForResponse('**/api/sync');
  let done = synced();
  await page.locator('#d-dos').fill('1.5');
  await done;
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__said.filter((t) => t.includes('syncing')))).toEqual([]);
  // A slow network: the user sees that it works.
  await page.route('**/api/sync', async (r) => {
    await new Promise((f) => setTimeout(f, 900));
    await r.fallback();
  });
  done = synced();
  await page.locator('#d-dos').fill('2');
  await expect(line).toHaveText('syncing…');
  await done;
  await expect(line).toContainText('synced');
});

for (const [ms, says] of [[100, false], [900, true]]) {
  test(`a photo backup that takes ${ms} ms: "backing up…" ${says ? 'shows' : 'does not flash'}`, async ({ page }) => {
    await open(page, '#/profile', true);
    await expect(page.getByText(/^backed up/)).toBeVisible();
    await page.route('**/api/backup', async (r) => {
      await new Promise((f) => setTimeout(f, ms));
      await r.fallback();
    });
    await page.evaluate(() => {
      const el = document.querySelector('main');
      window.__said = false;
      new MutationObserver(() => (window.__said ||= el.textContent.includes('backing up'))).observe(el, { childList: true, characterData: true, subtree: true });
    });
    await page.waitForResponse('**/api/backup'); // the run about 4 s after the first sync
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.__said)).toBe(says);
    await expect(page.getByText(/^backed up/)).toBeVisible();
  });
}

test('Remove from journal: the card does not change before the journal is there', async ({ page }) => {
  await open(page, ENTRY);
  await page.evaluate(() => {
    window.__seen = new Set();
    const look = () => {
      for (const b of document.querySelectorAll('main button')) if (/Save to journal/.test(b.textContent)) window.__seen.add(location.hash);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByRole('button', { name: 'Remove from journal' }).click();
  await expect(page).toHaveURL(/#\/journal/);
  await settle(page);
  expect(await page.evaluate(() => [...window.__seen])).toEqual([]);
  // Undo puts it back, and its card shows it as saved.
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.goto('/' + ENTRY);
  await expect(page.getByRole('button', { name: 'Remove from journal' })).toBeVisible();
});

test('Make a colorway: the card does not change before the new bin is there', async ({ page }) => {
  await open(page, '#/recipe/7CCEF7');
  await page.getByRole('button', { name: 'Make a colorway' }).click();
  await page.locator('dialog[open] input').fill('winter');
  await page.evaluate(() => {
    window.__seen = new Set();
    const look = () => {
      if (document.querySelector('main.recipe #entry-note')) window.__seen.add(location.hash);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByRole('button', { name: 'Make colorway' }).click();
  await expect(page.getByRole('heading', { name: 'winter' })).toBeVisible();
  await settle(page);
  expect(await page.evaluate(() => [...window.__seen])).toEqual([]);
});

// DATA.usual has a sample and a colorway of the same color. The card of that color took the other one when the user removed one.
for (const name of ['Saved, tap to unsave', 'Remove from journal']) {
  test(`two colors with one hex, "${name}": the card shows that nothing is saved, and Undo gives it back`, async ({ page }) => {
    await open(page, CARD);
    const [title, note] = [page.getByTestId('recipe-name'), page.locator('#entry-note')];
    await expect(note).toBeVisible();
    const before = await title.textContent();
    await press(name)(page);
    await expect(page.getByRole('button', { name: 'Save to journal' })).toBeVisible();
    await expect(note).toHaveCount(0);
    expect(await title.textContent()).toBe(before);
    await press('Undo')(page);
    await expect(page.getByRole('button', { name: 'Saved, tap to unsave' })).toBeVisible();
    await press('Saved, tap to unsave')(page);
    await press('Save to journal')(page);
    await expect(page.getByRole('button', { name: 'Saved, tap to unsave' })).toBeVisible();
  });
}

// A save of a sample goes to another screen. The camera keeps what it shows until that screen is there.
for (const [name, at, button, there] of [
  ['a batch', '#/?batch=k-sea&y=y-1', 'Save this batch', /#\/color\/k-sea/],
  ['the color of their yarn ball', '#/?pick=avatar', 'Use for my yarn ball', /#\/profile/],
])
  test(`the camera does not get short before the next screen: ${name}`, async ({ page }) => {
    await open(page, at);
    await page.getByTestId('file').setInputFiles(PHOTO);
    await expect(page.locator('.finder')).toHaveAttribute('data-mode', 'still');
    await tapImage(page, 470, 240);
    const go = page.getByRole('button', { name: button });
    await expect(go).toBeVisible();
    await page.evaluate((words) => {
      window.__bare = 0;
      const look = () => {
        const here = [...document.querySelectorAll('main button')].some((b) => b.textContent.includes(words));
        // The finder with no result under it.
        if (document.querySelector('main .finder') && !here) window.__bare++;
        requestAnimationFrame(look);
      };
      look();
    }, button);
    await go.click();
    await expect(page).toHaveURL(there);
    await settle(page);
    expect(await page.evaluate(() => window.__bare)).toBe(0);
    await page.goto('/#/');
    await expect(page.getByRole('link', { name: 'Get the recipe' })).toHaveCount(0);
  });

// The time of a fade starts at its first frame. A busy phone paints that frame late.
test('a fold that closes on a busy phone: it fades out before it goes', async ({ page }) => {
  await page.goto('/' + CARD);
  const head = page.locator('[aria-controls="recipe-settings"]');
  const fold = page.locator('#recipe-settings');
  // How clear the fold is in the last frame that has it, and the time from there to the first frame without it.
  const close = () => head.evaluate((button) => {
    const el = document.getElementById('recipe-settings');
    return new Promise((done) => {
      button.addEventListener('click', () => {
        for (const end = performance.now() + 110; performance.now() < end; );
        let seen = 1, at = performance.now();
        const look = () => {
          const now = performance.now();
          if (!el.isConnected || !el.offsetHeight) return done({ seen, gap: now - at });
          [seen, at] = [Number(getComputedStyle(el).opacity), now];
          requestAnimationFrame(look);
        };
        look();
      }, { once: true });
      button.click();
    });
  });
  // A computer with too much work paints no frame for some time, so there is nothing to see: once more then.
  let last;
  for (let i = 0; i < 6 && !(last?.gap < 50); i++) {
    await head.click();
    await expect(fold).toBeVisible();
    await settle(page);
    last = await close();
    await settle(page);
  }
  expect(last.gap).toBeLessThan(50);
  expect(last.seen).toBeLessThan(0.2);
});
