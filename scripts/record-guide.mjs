// Records the Guide clips from the real app and encodes them with ffmpeg.
// node scripts/record-guide.mjs [sample journal mix]   (all scenes when none is named)
// Output: public/guide/NAME.webm (VP9), NAME.mp4 (H.264) and NAME.webp (a chosen teaching frame).
// Each file must be under 300 KB, or the script fails. Run it again when the UI of a scene changes.
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public/guide');
const photo = join(root, 'e2e/fixtures/warm-scene.png');
const PORT = 4181;
const BASE = `http://localhost:${PORT}`;
const W = 390;
const H = 844;
const LIMIT = 300 * 1024;

const cw1 = (hex) => ({ style: 'solid', parts: [{ id: 'p1', hex, dos: 2, share: 100 }] });
const ent = (id, name, hex, folderId, savedAt) => ({
  id, name, hex, folderId, savedAt, mix: 'C 1.0 g', note: '', conf: null,
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, colorway: cw1(hex), hasThumb: false, hasCard: false,
});

// A finger mark: an ink ring where the scene taps, so the user sees where to tap. Shown only in the recording.
const FINGER = `
  window.__finger = (x, y, down) => {
    let f = document.getElementById('rec-finger');
    if (!f) {
      f = document.createElement('div');
      f.id = 'rec-finger';
      f.style.cssText = 'position:fixed;z-index:9999;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid #2b2a33;background:rgba(251,247,240,.55);pointer-events:none;box-shadow:0 0 0 2px #fbf7f0;transition:transform 120ms ease-out,opacity 200ms';
      document.body.appendChild(f);
    }
    f.style.left = x + 'px';
    f.style.top = y + 'px';
    f.style.opacity = down === null ? '0' : '1';
    f.style.transform = down ? 'scale(.8)' : 'scale(1)';
  };`;

async function finger(page, x, y, down) {
  await page.evaluate(([x, y, d]) => window.__finger && window.__finger(x, y, d), [x, y, down]);
}
async function tapAt(page, x, y, wait = 700) {
  await finger(page, x, y, false);
  await page.waitForTimeout(350);
  await finger(page, x, y, true);
  await page.mouse.click(x, y);
  await page.waitForTimeout(150);
  await finger(page, x, y, false);
  await page.waitForTimeout(wait);
  await finger(page, x, y, null);
}
async function tap(page, loc, wait) {
  await loc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const b = await loc.boundingBox();
  await tapAt(page, b.x + b.width / 2, b.y + b.height / 2, wait);
}
async function photoPoint(page, x, y) {
  const b = await page.locator('.finder .tap-layer').boundingBox();
  const s = Math.min(b.width / 640, b.height / 480);
  return { x: b.x + (b.width - 640 * s) / 2 + x * s, y: b.y + (b.height - 480 * s) / 2 + y * s };
}

// Each scene: setup (not in the clip), then play (the clip). still: the teaching frame, in seconds from the clip start.
const SCENES = {
  sample: {
    still: 4.2,
    async setup(page) {
      await page.goto(`${BASE}/#/`);
      await page.waitForSelector('[data-testid="file"]', { state: 'attached' });
    },
    async play(page) {
      await page.waitForTimeout(500);
      await page.getByTestId('file').setInputFiles(photo);
      await page.waitForSelector('.finder[data-mode="still"]');
      await page.waitForTimeout(600);
      await tap(page, page.getByRole('button', { name: 'white card' }), 400);
      const card = await photoPoint(page, 150, 240);
      await tapAt(page, card.x, card.y, 500);
      const yarn = await photoPoint(page, 470, 240);
      await tapAt(page, yarn.x, yarn.y, 400);
      await page.waitForSelector('[data-testid="hex"]');
      await page.waitForTimeout(1800);
    },
  },
  journal: {
    still: 3.1,
    async setup(page) {
      await page.goto(`${BASE}/#/`);
      await page.evaluate(() => {
        localStorage.setItem('yd.v1.folders', JSON.stringify([{ id: 'f0', name: 'sunset', parent: null }, { id: 'f1', name: 'gifts', parent: null }]));
      });
      await page.evaluate((j) => localStorage.setItem('yd.v1.journal', JSON.stringify(j)), [
        ent('c0', 'coral', '#E8735A', null, '2026-12-12T10:00:00.000Z'),
        ent('c1', 'teal', '#2F8C8A', null, '2026-12-11T10:00:00.000Z'),
        ent('c2', 'gold', '#D9A43B', null, '2026-12-10T10:00:00.000Z'),
      ]);
      await page.goto(`${BASE}/#/journal`);
      await page.reload();
      await page.waitForSelector('[data-testid="journal-card"]');
    },
    async play(page) {
      await page.waitForTimeout(700);
      const card = page.getByTestId('journal-card').first();
      const bin = page.locator('[data-bin-id="f0"]');
      const a = await card.boundingBox();
      const b = await bin.boundingBox();
      const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
      const to = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      const cdp = await page.context().newCDPSession(page);
      const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
      await finger(page, from.x, from.y, false);
      await page.waitForTimeout(400);
      await finger(page, from.x, from.y, true);
      await send('touchStart', [from]);
      await page.waitForTimeout(520);
      const n = 24;
      for (let i = 1; i <= n; i++) {
        const p = { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n };
        await send('touchMove', [p]);
        await finger(page, p.x, p.y, true);
        await page.waitForTimeout(33);
      }
      await page.waitForTimeout(300);
      await send('touchEnd', []);
      await finger(page, to.x, to.y, null);
      await page.waitForTimeout(1600);
      await tap(page, bin, 1400);
    },
  },
  mix: {
    still: 5.6,
    // The Undo toast stays 6 s and covers the parts; the still is a screenshot after it goes.
    stillAfterToast: true,
    async setup(page) {
      await page.goto(`${BASE}/#/`);
      const sun = { id: 'f-sun', name: 'sunset', parent: null, style: 'gradient', mix: { parts: [{ id: 'm1', entryId: 'c-coral', share: 50, hex: '#E8735A' }, { id: 'm2', entryId: 'c-gold', share: 50, hex: '#D9A43B' }] } };
      await page.evaluate((s) => {
        localStorage.setItem('yd.v1.folders', JSON.stringify(s.f));
        localStorage.setItem('yd.v1.journal', JSON.stringify(s.j));
      }, {
        f: [sun],
        j: [ent('c-coral', 'coral', '#E8735A', 'f-sun', '2026-12-11T10:00:00.000Z'), ent('c-gold', 'gold', '#D9A43B', 'f-sun', '2026-12-12T10:00:00.000Z'), ent('c-plum', 'plum', '#7A3E6B', 'f-sun', '2026-12-13T10:00:00.000Z')],
      });
      await page.goto(`${BASE}/#/journal?f=f-sun`);
      await page.reload();
      await page.waitForSelector('[data-testid="mix-card"]');
    },
    async play(page) {
      await page.waitForTimeout(900);
      await tap(page, page.getByTestId('mix-card').getByTestId('mix-add'), 600);
      await tap(page, page.getByRole('dialog').locator('.move-row', { hasText: 'plum' }), 900);
      await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 4000 });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
      await page.waitForTimeout(1300);
      const share = page.locator('#mix-share-m1');
      await tap(page, share, 200);
      await share.fill('60');
      await page.waitForTimeout(300);
      await share.press('Enter');
      await page.waitForTimeout(400);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
      await page.waitForTimeout(2000);
    },
  },
};

function serve() {
  const p = spawn('bun', ['scripts/build.mjs', '--out', 'dist-rec', '--no-analytics', '--serve', '--port', String(PORT)], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
  return new Promise((ok, bad) => {
    p.stdout.on('data', (d) => String(d).includes('serving') && ok(p));
    p.on('exit', (c) => bad(new Error('server exit ' + c)));
  });
}

function encode(raw, name, trim, dur, still, stillPng) {
  const vf = 'fps=12,scale=390:-2:flags=lanczos';
  const base = ['-y', '-v', 'error', '-ss', String(trim), '-t', String(dur), '-i', raw, '-an', '-vf', vf];
  for (const crf of [33, 38, 44, 50]) {
    execFileSync('ffmpeg', [...base, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(crf), '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', join(out, `${name}.webm`)]);
    if (statSync(join(out, `${name}.webm`)).size < LIMIT) break;
  }
  for (const crf of [27, 31, 35, 39]) {
    execFileSync('ffmpeg', [...base, '-c:v', 'libx264', '-crf', String(crf), '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, `${name}.mp4`)]);
    if (statSync(join(out, `${name}.mp4`)).size < LIMIT) break;
  }
  const from = stillPng ? ['-i', stillPng] : ['-ss', String(trim + still), '-i', raw];
  execFileSync('ffmpeg', ['-y', '-v', 'error', ...from, '-frames:v', '1', '-vf', 'scale=390:-2:flags=lanczos', '-c:v', 'libwebp', '-quality', '72', join(out, `${name}.webp`)]);
  const sizes = ['webm', 'mp4', 'webp'].map((e) => [e, statSync(join(out, `${name}.${e}`)).size]);
  console.log(`${name}: ${dur.toFixed(1)} s, ` + sizes.map(([e, s]) => `${e} ${(s / 1024).toFixed(0)} KB`).join(', '));
  const big = sizes.filter(([, s]) => s >= LIMIT);
  if (big.length) throw new Error(`${name}: ${big.map(([e]) => e).join(', ')} is 300 KB or more`);
}

const want = process.argv.slice(2).filter((a) => SCENES[a]);
const names = want.length ? want : Object.keys(SCENES);
mkdirSync(out, { recursive: true });
const server = await serve();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const name of names) {
    const scene = SCENES[name];
    const dir = mkdtempSync(join(tmpdir(), 'guide-rec-'));
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, recordVideo: { dir, size: { width: W, height: H } }, reducedMotion: 'no-preference' });
    await ctx.addInitScript(FINGER);
    const page = await ctx.newPage();
    const t0 = Date.now();
    await scene.setup(page);
    const start = (Date.now() - t0) / 1000;
    await scene.play(page);
    const dur = (Date.now() - t0) / 1000 - start;
    let stillPng = null;
    if (scene.stillAfterToast) {
      await page.locator('.toast').waitFor({ state: 'hidden', timeout: 10000 });
      await page.evaluate(() => document.getElementById('rec-finger')?.remove());
      stillPng = join(dir, 'still.png');
      await page.screenshot({ path: stillPng });
    }
    await ctx.close();
    const raw = join(dir, readdirSync(dir).find((f) => f.endsWith('.webm')));
    encode(raw, name, start, Math.min(dur, 9), scene.still, stillPng);
    rmSync(dir, { recursive: true, force: true });
  }
} finally {
  await browser.close();
  server.kill();
}
