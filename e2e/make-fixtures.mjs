// Builds the e2e test photo: a white card and a coral yarn patch under warm light.
// Writes e2e/fixtures/warm-scene.png and e2e/fixtures/warm-scene.y4m (fake camera input).
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';

const dir = new URL('./fixtures/', import.meta.url).pathname;
export async function makeFixtures() {
  if (existsSync(dir + 'warm-scene.png') && existsSync(dir + 'warm-scene.y4m')) return;
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await b.newPage();
  const b64 = await p.evaluate(() => {
    const W = 640, H = 480;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(W, H);
    const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const enc = (v) => { v = Math.min(1, Math.max(0, v)); return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255); };
    const cast = [1.0, 0.78, 0.5]; // warm bulb as a camera sees it
    const exposure = 0.85;
    const coral = [255, 111, 97].map((v) => lin(v / 255));
    const table = [0.35, 0.3, 0.27];
    let seed = 1;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let refl = table;
      if (x >= 40 && x < 260 && y >= 120 && y < 360) refl = [0.9, 0.9, 0.9]; // white card
      if (x >= 340 && x < 600 && y >= 100 && y < 380) {
        const strand = 0.92 + 0.08 * Math.sin((x + y * 0.4) / 3); // yarn texture
        refl = coral.map((v) => v * strand);
      }
      const i = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = enc(refl[k] * cast[k] * exposure * (1 + 0.01 * (rnd() - 0.5)));
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  });
  await b.close();
  writeFileSync(dir + 'warm-scene.png', Buffer.from(b64, 'base64'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', dir + 'warm-scene.png', '-pix_fmt', 'yuv420p', '-frames:v', '1', dir + 'warm-scene.y4m']);
}
if (import.meta.url === `file://${process.argv[1]}`) await makeFixtures();
