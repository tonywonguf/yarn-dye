import { expect, test } from 'bun:test';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { versionOf } from '../src/update.js';

const root = new URL('..', import.meta.url).pathname;
const TAG = '0123456789abcdef0123456789abcdef';
function build(args, env) {
  const out = join(tmpdir(), 'bs-build-' + Math.random().toString(36).slice(2));
  const r = Bun.spawnSync(['bun', 'scripts/build.mjs', '--out', out, ...args], { cwd: root, env: { ...process.env, HOME: '/nonexistent', ...env } });
  return { out, ok: r.exitCode === 0, err: r.stderr.toString() };
}

test('the beacon goes before </body>, deferred, and the service worker does not cache it', () => {
  const b = build([], { CF_BEACON_YARN_DYE: TAG });
  expect(b.ok).toBe(true);
  const html = readFileSync(join(b.out, 'index.html'), 'utf8');
  expect(html).toContain(`<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${TAG}"}'></script></body>`);
  expect(html.match(/cloudflareinsights/g).length).toBe(1);
  const sw = readFileSync(join(b.out, 'sw.js'), 'utf8');
  expect(sw).not.toContain('cloudflareinsights');
  // The page and its service worker have the same version (src/update.js).
  expect(versionOf(html)).toMatch(/^[0-9a-f]{12}$/);
  expect(sw).toContain(`const VERSION = '${versionOf(html)}';`);
  const headers = readFileSync(join(b.out, '_headers'), 'utf8');
  expect(headers).toContain("script-src 'self' https://static.cloudflareinsights.com;");
  expect(headers).toContain("connect-src 'self' https://cloudflareinsights.com;");
  rmSync(b.out, { recursive: true, force: true });
}, 30000);

test('--no-analytics and a missing tag leave it out; a bad tag stops the build', () => {
  for (const b of [build(['--no-analytics'], { CF_BEACON_YARN_DYE: TAG }), build([], { CF_BEACON_YARN_DYE: '' })]) {
    expect(b.ok).toBe(true);
    expect(readFileSync(join(b.out, 'index.html'), 'utf8')).not.toContain('cloudflareinsights');
    rmSync(b.out, { recursive: true, force: true });
  }
  const bad = build([], { CF_BEACON_YARN_DYE: 'nope"><script>' });
  expect(bad.ok).toBe(false);
  rmSync(bad.out, { recursive: true, force: true });
}, 30000);
