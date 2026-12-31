// A browser that is not on the machine must fail the e2e run. Before, the config left its project out, and the run was green.
import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const GONE = '/no/such/webkit';
// BASE_URL: no build and no server. No test comes as far as the page.
const playwright = (args, env = {}) => {
  const out = mkdtempSync(join(tmpdir(), 'pw-'));
  const r = spawnSync('node', ['node_modules/@playwright/test/cli.js', 'test', '--output', out, ...args], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, BASE_URL: 'http://localhost:9', FORCE_COLOR: '0', ...env } });
  rmSync(out, { recursive: true, force: true });
  return { code: r.status, text: r.stdout + r.stderr };
};

describe('a browser that is not there', () => {
  test('its tests are in the list, for each engine', () => {
    const { text } = playwright(['--list', 'e2e/recipe-jar.spec.mjs'], { WEBKIT_PATH: GONE });
    const count = (p) => text.split('\n').filter((l) => l.includes(`[${p}]`)).length;
    expect(count('webkit-iphone-15')).toBeGreaterThan(10);
    expect(count('webkit-iphone-15')).toBe(count('iphone-15'));
  });
  test('the run fails and says which path', () => {
    const { code, text } = playwright(['e2e/recipe-jar.spec.mjs', '--project', 'webkit-iphone-15', '-g', 'a screen reader gets each dye as text', '--reporter', 'line'], { WEBKIT_PATH: GONE });
    expect(code).toBe(1);
    expect(text).toContain(GONE);
    expect(text).toContain('1 failed');
  });
});
