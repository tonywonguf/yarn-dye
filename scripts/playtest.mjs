// Playtest: screenshots of every screen and state, on a 390x844 phone and an iPhone 15
// Safari profile (Chromium engine, iPhone viewport, user agent and safe areas), plus a
// short video of the explainer sheet, the swipe and a fling. Needs the dist server.
// Usage: bun scripts/build.mjs --serve & node scripts/playtest.mjs [outdir]
import { chromium, devices } from '@playwright/test';
const out = process.argv[2] || '/tmp/yd-play';
const base = process.env.BASE || 'http://localhost:4173';
const fx = new URL('../e2e/fixtures/', import.meta.url).pathname;
const b = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${fx}warm-scene.y4m`],
});
const iphone = devices['iPhone 15'];
const profiles = {
  p390: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  iphone: { viewport: iphone.viewport, screen: iphone.screen, userAgent: iphone.userAgent, deviceScaleFactor: 3, isMobile: true, hasTouch: true, safe: { top: 59, bottom: 34, left: 0, right: 0 } },
};
const errors = [];
for (const [name, prof] of Object.entries(profiles)) {
  const { safe, ...opts } = prof;
  const ctx = await b.newContext({ ...opts, permissions: ['camera'], recordVideo: name === 'iphone' ? { dir: out + '/video', size: { width: 393, height: 659 } } : undefined });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  if (safe) await (await ctx.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets: safe });
  const shot = async (n, full = false) => {
    await p.waitForTimeout(450);
    await p.screenshot({ path: `${out}/${name}-${n}.png`, fullPage: full });
  };
  await p.goto(base + '/#/');
  await shot('a-start');
  await p.getByTestId('file').setInputFiles(fx + 'warm-scene.png');
  await shot('a-photo');
  await p.reload();
  await p.fill('#hexin', '#FA1212');
  await p.getByRole('button', { name: 'Go' }).click();
  await shot('a-result');
  await p.goto(base + '/#/recipe/FA1212');
  await shot('b-recipe');
  await p.getByRole('button', { name: /recipe settings/ }).click();
  await p.getByRole('button', { name: 'precise', exact: true }).click();
  await shot('b-recipe-precise-full', true);
  await p.getByRole('button', { name: /color data/i }).click();
  await p.getByTestId('meta-hsl').click();
  await shot('b-explain-hsl');
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: /what is depth/i }).click();
  await shot('b-explain-dos');
  await p.mouse.click(195, 40);
  await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'How sure is this?' }).click();
  await shot('b-explain-de');
  // swipe the sheet away on video
  const box = await p.locator('dialog[open] .sheet-panel').boundingBox();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + 20 }] });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.width / 2, y: box.y + 20 + i * 40 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(400);
  await p.reload();
  await shot('b-recipe-folded');
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await shot('b-recipe-end');
  await p.getByRole('button', { name: 'Save to journal' }).click();
  await p.goto(base + '/#/recipe/367588');
  await p.getByRole('button', { name: 'Save to journal' }).click();
  await p.goto(base + '/#/journal');
  await shot('c-journal');
  await p.goto(base + '/#/shelf');
  await p.waitForTimeout(900);
  await shot('d-shelf');
  await shot('d-shelf-full', true);
  await p.getByTestId('jar-row').filter({ hasText: 'Magenta' }).first().click();
  await shot('d-shelf-jar');
  await p.getByRole('button', { name: 'Remove from shelf' }).click();
  await shot('d-shelf-undo');
  await p.goto(base + '/#/add');
  await p.fill('#q', '#2E8B57');
  await shot('e-add-color');
  await p.getByRole('button', { name: 'Add a custom dye' }).click();
  await shot('e-add-custom-full', true);
  await p.goto(base + '/#/');
  await p.getByRole('button', { name: 'Guide' }).click();
  await shot('f-guide');
  // A color from a photo, its reference card, the full photo, bins, the profile.
  await p.goto(base + '/#/');
  await p.reload();
  await p.getByTestId('file').setInputFiles(fx + 'warm-scene.png');
  await p.getByRole('button', { name: 'white card' }).click();
  const tl = await p.locator('.finder .tap-layer').boundingBox();
  const k = Math.min(tl.width / 640, tl.height / 480);
  const at = (x, y) => p.locator('.finder .tap-layer').click({ position: { x: (tl.width - 640 * k) / 2 + x * k, y: (tl.height - 480 * k) / 2 + y * k } });
  await at(150, 240);
  await at(470, 240);
  await p.getByRole('link', { name: /Full recipe/ }).click();
  await p.getByRole('button', { name: 'Save to journal' }).click();
  await p.waitForTimeout(3000);
  await shot('g-recipe-ref');
  await p.getByRole('button', { name: /see full photo/ }).click();
  await shot('g-viewer');
  await p.locator('.viewer-stage').dblclick();
  await shot('g-viewer-zoom');
  await p.locator('.viewer-x').click();
  await p.getByRole('button', { name: /move to bin/ }).click();
  await shot('g-move-sheet');
  await p.keyboard.press('Escape');
  await p.goto(base + '/#/journal');
  await p.getByRole('button', { name: 'new bin', exact: true }).click();
  await p.fill('#bin-name', 'Winter socks for the shop');
  await shot('h-new-bin');
  await p.getByRole('button', { name: 'Make bin' }).click();
  await p.waitForTimeout(2200);
  await shot('h-journal-bins');
  await p.getByTestId('bin-card').click();
  await p.getByRole('button', { name: 'bin options' }).click();
  await shot('h-bin-options');
  await p.keyboard.press('Escape');
  await p.goto(base + '/#/profile');
  await p.waitForTimeout(600);
  await shot('i-profile');
  await shot('i-profile-full', true);
  // Color picker: wind the knot most of the way round, then shade the ball (on video for the iPhone).
  const yp = p.getByTestId('yarn-picker');
  await yp.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await p.waitForTimeout(400);
  await shot('j-picker');
  const bb = await yp.boundingBox();
  const kk = bb.width / 300;
  const cx = bb.x + bb.width / 2;
  const cy = bb.y + bb.height / 2;
  const tc = await ctx.newCDPSession(p);
  const ringAt = (deg) => ({ x: cx + Math.sin((deg * Math.PI) / 180) * 124 * kk, y: cy - Math.cos((deg * Math.PI) / 180) * 124 * kk });
  const h0 = Number(await p.getByRole('slider', { name: /Yarn hue/ }).getAttribute('aria-valuenow'));
  await tc.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ringAt(h0)] });
  for (let i = 1; i <= 90; i++) {
    await tc.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [ringAt(h0 + i * 3)] });
    if (i === 45) await shot('j-picker-dragging');
    await p.waitForTimeout(16);
  }
  await tc.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(500);
  await tc.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
  for (let i = 1; i <= 40; i++) {
    await tc.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + i * kk, y: cy - i * 1.1 * kk }] });
    await p.waitForTimeout(16);
  }
  await tc.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.waitForTimeout(600);
  await shot('j-picker-after');
  await p.locator('#yp-hex').fill('#2E8B57');
  await p.locator('#yp-hex').press('Enter');
  await p.waitForTimeout(400);
  await shot('j-picker-hex');
  await p.goto(base + '/#/shelf');
  await shot('j-avatar-shelf');
  await ctx.close();
}
await b.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
