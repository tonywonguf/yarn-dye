// A server that changes its build: the files of the test build, with another version in
// index.html and sw.js. The browser then sees a new version, as after a deploy or a rollback.
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const DIST = new URL('../dist/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

// Another build of the same files. files: { '/main.js': text } takes the place of a file, null is a file that does not
// come, and WAITS is a file that the server never finishes. old: a build from before the change has no version in
// index.html. parts: each part has its own name in this build, as in a real one.
export const WAITS = Symbol('waits');
export function build(version, { files = {}, old = false, parts = false } = {}) {
  const names = parts ? readdirSync(join(DIST, 'c')) : [];
  const named = (text) => names.reduce((t, n) => t.replaceAll(n, n.replace('.js', `-${version}.js`)), text);
  const read = (f) => named(readFileSync(join(DIST, f), 'utf8'));
  const own = read('sw.js').match(/VERSION = '([0-9a-f]+)'/)[1];
  const html = read('index.html');
  if (!old && !html.includes(own)) throw new Error('index.html has no version');
  const js = Object.fromEntries((parts ? ['main.js', ...names.map((n) => 'c/' + n)] : []).map((f) => ['/' + named(f), read(f)]));
  return { gone: names.map((n) => '/c/' + n), ...js, ...files, '/sw.js': read('sw.js').replaceAll(own, version), '/': old ? html.replace(/<meta name="version"[^>]*>/, `<meta name="mark" content="${version}">`) : html.replaceAll(own, version) };
}

// A complete build in its own folder, with all its files.
export const folder = (dir) => ({ dir, '/': readFileSync(join(dir, 'index.html')) });

export async function serveBuilds(first) {
  let now = first;
  const asked = []; // the paths that came to the server
  let open = null; // hold(): the answers wait until the test calls the function that it gives
  const s = createServer(async (req, res) => {
    await open;
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    asked.push(p);
    if (p === '/index.html') p = '/';
    const root = now.dir || DIST;
    const f = join(root, p);
    if (now[p] === null) return void res.destroy();
    if (now[p] === WAITS) return;
    const there = !(now.gone || []).includes(p) && f.startsWith(root) && existsSync(f) && statSync(f).isFile();
    const body = now[p] ?? (there ? readFileSync(f) : null);
    // Cloudflare Pages gives the page of the app, with 200, for a file that is not there.
    if (body === null) return p.startsWith('/api/') ? res.writeHead(404).end() : res.writeHead(200, { 'content-type': TYPES['.html'] }).end(now['/']);
    res.writeHead(200, { 'content-type': TYPES[extname(p) || '.html'] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
  });
  await new Promise((r) => s.listen(0, r));
  return { url: `http://localhost:${s.address().port}`, asked, deploy: (b) => (now = b), hold: () => { let go; open = new Promise((r) => (go = r)); return go; }, stop: () => new Promise((r) => (s.closeAllConnections(), s.close(r))) };
}
