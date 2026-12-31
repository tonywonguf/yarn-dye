// Opens the lab once for each line "name|query" of shots.txt and saves a picture and the numbers.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

const { webkit, chromium, devices } = await import(process.env.PLAYWRIGHT || '@playwright/test').then((m) => m.default || m);

// Memory of the browser of this run in MB: the page and the GPU process.
const memory = () => execSync("ps -axo rss,command | grep -i 'ms-playwright' | grep -v grep").toString().trim().split('\n').map((l) => [Math.round(parseInt(l) / 1024), (l.match(/(WebContent|GPU|Networking|Playwright|chrom\w*|headless_shell)/i) || ['?'])[0]].join(' ')).join(', ');

const dir = process.argv[2];
const which = process.argv[3] || 'webkit';
const types = { js: 'text/javascript', html: 'text/html', css: 'text/css', woff2: 'font/woff2' };
const server = createServer((q, s) => {
  const f = join(dir, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(dir) || !existsSync(f)) return s.writeHead(404).end();
  s.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' }).end(readFileSync(f));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const port = server.address().port;
rmSync(join(dir, 'out'), { recursive: true, force: true });
mkdirSync(join(dir, 'out'));
const browser = await (which === 'webkit' ? webkit : chromium).launch(which === 'webkit' ? {} : { executablePath: process.env.CHROME, args: [`--use-angle=${process.env.CHROME ? 'gl-egl' : 'metal'}`, '--enable-gpu', '--ignore-gpu-blocklist'] });
const report = {};
for (const line of readFileSync(join(dir, 'shots.txt'), 'utf8').trim().split('\n')) {
  const [name, query, size] = line.split('|');
  const [w, h] = size ? size.split('x').map(Number) : [393, 760];
  const page = await browser.newPage({ ...devices['iPhone 15'], viewport: { width: w, height: h }, ...(which === 'webkit' ? {} : { defaultBrowserType: undefined }) });
  page.on('console', (m) => m.type() === 'error' && console.log(name, m.text().slice(0, 1500)));
  page.on('console', (m) => m.text().startsWith('loop') && console.log(name, m.text(), memory()));
  let dead = null;
  const died = new Promise((_, no) => (dead = no));
  died.catch(() => {});
  page.on('pageerror', (e) => (console.log(name, e.message.slice(0, 1800)), dead(e)));
  const phone = query.startsWith('phone'); // the test page for a phone, in place of the lab
  await page.goto(`http://127.0.0.1:${port}/${phone ? 'phone' : 'lab'}.html?${query}`, { waitUntil: 'commit', timeout: 60000 });
  try {
    await Promise.race([died, page.waitForFunction(() => window.done, null, { timeout: 240000 })]);
    report[name] = await page.evaluate(() => window.done);
    if (phone) {
      await page.screenshot({ path: join(dir, 'out', `${name}.png`) });
      await page.close();
      continue;
    }
    const png = await page.evaluate(() => (window.sheet || document.querySelector('canvas')).toDataURL('image/png'));
    writeFileSync(join(dir, 'out', `${name}.png`), Buffer.from(png.split(',')[1], 'base64'));
  } catch (e) {
    console.log(name, 'failed', e.message.slice(0, 200));
  }
  await page.close();
}
writeFileSync(join(dir, 'out', 'report.json'), JSON.stringify(report));
console.log(JSON.stringify(report));
await browser.close();
server.close();
