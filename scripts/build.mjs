// Build to dist/: bundle with Bun, copy public/, write the service worker with a file list.
// Usage: bun scripts/build.mjs [--out DIR] [--serve] [--port 4173]
//        --sites: a build for the sweep (e2e/sweep), where each handler says that it ran. Never deploy it.
import { cpSync, rmSync, readdirSync, statSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { laterFiles } from './later-files.mjs';

const root = new URL('..', import.meta.url).pathname;
const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const dist = resolve(root, arg('--out', 'dist'));
rmSync(dist, { recursive: true, force: true });

const sites = process.argv.includes('--sites') ? await import('../e2e/sweep/sites.mjs') : null;
const built = async (what) => {
  const res = await Bun.build({ outdir: dist, minify: true, target: 'browser', ...what });
  if (res.success) return;
  for (const l of res.logs) console.error(l);
  process.exit(1);
};
await built({
  plugins: sites ? [sites.plugin] : [],
  entrypoints: [join(root, 'src/ui/main.jsx')],
  splitting: true,
  naming: { entry: '[name].[ext]', chunk: 'c/[name]-[hash].[ext]', asset: '[name].[ext]' },
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.BUILD_ID': JSON.stringify(new Date().toISOString().slice(0, 16)) },
});
// The worker of the yarn preview: one file, because a worker loads no chunks of the page (src/knit/client.js).
await built({ entrypoints: [join(root, 'src/knit/worker.js')], naming: 'knit-worker.[ext]' });
cpSync(join(root, 'public'), dist, { recursive: true });
for (const f of ['index.html', 'privacy/index.html', 'terms/index.html']) {
  const p = join(dist, f);
  writeFileSync(p, readFileSync(p, 'utf8').replaceAll('__BRAND__', 'yarn-dye'));
}
// Cloudflare Web Analytics (cookieless) is off. It is on only with a site tag in CF_BEACON_YARN_DYE. --no-analytics leaves it out (tests).
const beaconKey = 'CF_BEACON_YARN_DYE';
const tag = process.argv.includes('--no-analytics') ? null : process.env[beaconKey];
if (tag) {
  if (!/^[0-9a-f]{32}$/.test(tag)) throw new Error(beaconKey + ' is not a site tag');
  const p = join(dist, 'index.html');
  const beacon = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${tag}"}'></script>`;
  writeFileSync(p, readFileSync(p, 'utf8').replace('</body>', beacon + '</body>'));
}
if (sites) {
  const p = join(dist, 'index.html');
  writeFileSync(p, readFileSync(p, 'utf8').replace('<head>', () => `<head><script>${sites.RUNTIME}</script>`));
}
function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const files = walk(dist)
  .map((p) => '/' + relative(dist, p))
  .filter((p) => !['/_headers', '/sw.js', '/fonts/README.txt'].includes(p) && !p.startsWith('/privacy/') && !p.startsWith('/terms/'))
  // Guide clips are not in the offline cache: the service worker passes them to the network.
  .filter((p) => !/^\/guide\/[^/]+\.(webm|mp4)$/.test(p))
  .sort();
// The yarn preview is not in the first install of the service worker: it comes in with its first use (src/sw.template.js).
const texts = Object.fromEntries(files.filter((f) => f.endsWith('.js')).map((f) => [f, readFileSync(join(dist, f), 'utf8')]));
const later = [...new Set([...laterFiles(texts, '/main.js', /^\/c\/preview-/), ...files.filter((f) => /^\/knit[-/]/.test(f))])];
const hash = createHash('sha256');
const template = readFileSync(join(root, 'src/sw.template.js'), 'utf8');
hash.update(template);
for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
const version = hash.digest('hex').slice(0, 12);
// The page knows its version, so it can see that the service worker has another one (src/update.js).
const index = join(dist, 'index.html');
writeFileSync(index, readFileSync(index, 'utf8').replace('__VERSION__', version));
const sw = template
  .replace('__VERSION__', version)
  .replace('__FILES__', JSON.stringify(['/', ...files.filter((f) => f !== '/index.html' && !later.includes(f))]))
  .replace('__LATER__', JSON.stringify(later));
writeFileSync(join(dist, 'sw.js'), sw);
const size = files.reduce((a, f) => a + statSync(join(dist, f)).size, 0);
console.log(`built to ${relative(root, dist)}: ${files.length} files, ${(size / 1024).toFixed(0)} KB, version ${version}, analytics ${tag ? 'on' : 'off'}`);

if (process.argv.includes('--serve')) {
  const port = Number(arg('--port', 4173));
  Bun.serve({
    port,
    fetch(req) {
      const url = new URL(req.url);
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const f = join(dist, p);
      if (!f.startsWith(dist) || !existsSync(f) || statSync(f).isDirectory()) return new Response(Bun.file(join(dist, 'index.html')));
      return new Response(Bun.file(f));
    },
  });
  console.log(`serving dist on http://localhost:${port}`);
}
