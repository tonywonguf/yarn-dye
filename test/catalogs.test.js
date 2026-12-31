// Folder catalogs (scripts/catalogs.mjs): one line per file, and a check that fails when a catalog is old.
import { describe, test, expect } from 'bun:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe as firstLine, cut, testNames, catalog, run, MARK, MAX, FOLDERS } from '../scripts/catalogs.mjs';

const root = join(import.meta.dir, '..');

describe('first line of a file', () => {
  test('takes the first line comment, without the comment mark', () => {
    expect(firstLine('// Color math: sRGB and LCh.\n// more\nexport const a = 1;', 'a.js')).toBe('Color math: sRGB and LCh.');
    expect(firstLine('/* @font-face rules live in index.html. */\n:root {}', 'a.css')).toBe('@font-face rules live in index.html.');
    expect(firstLine('# Title of the doc\n\ntext', 'a.md')).toBe('Title of the doc');
    expect(firstLine('<!-- a note -->\n<p>x</p>', 'a.html')).toBe('a note');
  });
  test('skips empty lines and lint comments, and a shebang is not a comment', () => {
    expect(firstLine('\n\n// eslint-disable-next-line\n// The real line', 'a.js')).toBe('The real line');
    expect(firstLine('#!/bin/bash\n# Mutation run on the core files', 'a.sh')).toBe('Mutation run on the core files');
  });
  test('a file with no comment on top gives null, unless it is a test file', () => {
    expect(firstLine('import x from "y";\nexport const a = 1;', 'a.js')).toBe(null);
    expect(firstLine("import { test } from 'bun:test';\ndescribe('parse', () => {});\ndescribe('format', () => {});", 'a.test.js')).toBe('tests: parse; format');
    expect(firstLine("test('opens the guide', async () => {});", 'g.spec.mjs')).toBe('tests: opens the guide');
  });
  test('the comment must be in the first 12 lines', () => {
    const late = 'x\n'.repeat(12) + '// too late';
    expect(firstLine(late, 'a.js')).toBe(null);
    expect(firstLine('x\n'.repeat(11) + '// just in time', 'a.js')).toBe('just in time');
  });
});

describe('test names', () => {
  test('describe names first, each once, at most four', () => {
    const t = "describe('a', ()=>{});\ndescribe('b', ()=>{});\ntest.describe('a', ()=>{});\ndescribe('c');\ndescribe('d');\ndescribe('e');\ntest('x');";
    expect(testNames(t)).toBe('tests: a; b; c; d');
  });
  test('then test names; nothing gives null', () => {
    expect(testNames("  test('one', f);\n  test(\"two\", f);")).toBe('tests: one; two');
    expect(testNames('const a = 1;')).toBe(null);
  });
});

describe('cut', () => {
  test('a short line stays, spaces fold', () => {
    expect(cut('a  b\n c')).toBe('a b c');
    const exact = 'x'.repeat(MAX);
    expect(cut(exact)).toBe(exact);
  });
  test('a long line ends at a word, with a mark', () => {
    const long = ('word '.repeat(40)).trim();
    const c = cut(long);
    expect(c.endsWith(' …')).toBe(true);
    expect(c.length).toBeLessThanOrEqual(MAX + 2);
    expect(c.slice(0, -2).endsWith('word')).toBe(true);
  });
  test('a long line with no space is cut hard at MAX', () => {
    const c = cut('y'.repeat(MAX + 20));
    expect(c).toBe('y'.repeat(MAX) + ' …');
  });
});

describe('catalog text', () => {
  const entries = [
    { name: 'b.js', dir: false, text: '// B does b.' },
    { name: 'sub', dir: true, text: '' },
    { name: 'a.js', dir: false, text: '// A does a.' },
    { name: '_index.md', dir: false, text: 'old' },
  ];
  test('marker, title, files A to Z, then folders; the catalog itself is not listed', () => {
    const t = catalog('src', entries, { 'src/sub/': 'the sub folder' });
    expect(t).toBe(`${MARK}\n# src\n\n- \`a.js\` A does a.\n- \`b.js\` B does b.\n- \`sub/\` the sub folder\n`);
  });
  test('an override wins over the comment', () => {
    expect(catalog('src', [{ name: 'a.js', dir: false, text: '// A' }], { 'src/a.js': 'better' })).toContain('- `a.js` better');
  });
  test('a file with no line stops with an error that names it', () => {
    expect(() => catalog('src', [{ name: 'z.js', dir: false, text: 'let z;' }], {})).toThrow('src/z.js');
    expect(() => catalog('src', [{ name: 'sub', dir: true, text: '' }], {})).toThrow('src/sub/');
  });
});

describe('the catalogs of this repo', () => {
  test('are up to date (run node scripts/catalogs.mjs after a new file)', () => {
    expect(run(root, { check: true })).toEqual([]);
  });
  test('each main folder has one, with one line per file', () => {
    for (const f of FOLDERS) {
      const t = readFileSync(join(root, f, '_index.md'), 'utf8');
      expect(t.startsWith(MARK)).toBe(true);
    }
    expect(readFileSync(join(root, 'src/_index.md'), 'utf8')).toContain('- `route.js` Hash routes');
  });
  test('check finds an old catalog and does not write; a write fixes it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cat-'));
    for (const f of FOLDERS) {
      mkdirSync(join(dir, f), { recursive: true });
      writeFileSync(join(dir, f, 'x.js'), '// X.');
    }
    // functions/api and src/ui sit inside listed folders; give the parent folder an override-free name list.
    const stale = run(dir, { check: true }).sort();
    expect(stale.length).toBeGreaterThan(0);
    expect(() => readFileSync(join(dir, 'src', '_index.md'))).toThrow();
    run(dir);
    expect(run(dir, { check: true })).toEqual([]);
    writeFileSync(join(dir, 'server', 'y.js'), '// Y.');
    expect(run(dir, { check: true })).toEqual(['server']);
  });
  test('hidden files are not listed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cat-'));
    for (const f of FOLDERS) {
      mkdirSync(join(dir, f), { recursive: true });
      writeFileSync(join(dir, f, 'x.js'), '// X.');
    }
    run(dir);
    writeFileSync(join(dir, 'server', '.env'), 'A=1');
    expect(run(dir, { check: true })).toEqual([]);
    expect(readFileSync(join(dir, 'server', '_index.md'), 'utf8')).not.toContain('.env');
  });
  test('the command writes, then --check passes, then a new file fails --check', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cat-cli-'));
    for (const f of FOLDERS) {
      mkdirSync(join(dir, f), { recursive: true });
      writeFileSync(join(dir, f, 'x.js'), '// X.');
    }
    copyFileSync(join(root, 'scripts/catalogs.mjs'), join(dir, 'scripts/catalogs.mjs'));
    const cli = (...a) => spawnSync('node', [join(dir, 'scripts/catalogs.mjs'), ...a], { encoding: 'utf8' });
    const w = cli();
    expect([w.status, w.stdout.trim()]).toEqual([0, `catalogs written: ${FOLDERS.join(', ')}`]);
    expect(cli().stdout.trim()).toBe('catalogs written: none changed');
    const ok = cli('--check');
    expect([ok.status, ok.stdout.trim()]).toEqual([0, 'catalogs up to date']);
    writeFileSync(join(dir, 'server', 'y.js'), '// Y.');
    const bad = cli('--check');
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('catalogs out of date: server');
  });
});
