// The limits for the source code (scripts/structure.mjs). The first group plants a fault
// for each check; the second group is the app itself.
import { describe, expect, test } from 'bun:test';
import { FILE_LINES, FUNCTION_LINES, LONG, appSources, cycles, deadExports, fileLines, functionLines, otherSources, problems, readSources, tooLong, unusedImports } from '../scripts/structure.mjs';
import { cssFiles } from './app-css.js';

const lines = (n) => Array.from({ length: n }, (_, i) => `  x(${i});`).join('\n');

describe('each check finds its fault', () => {
  test('a long file, counted without the empty end', () => {
    const rows = fileLines({ 'a.js': lines(5) + '\n', 'b.js': lines(6) });
    expect(rows).toEqual([{ name: 'b.js', lines: 6 }, { name: 'a.js', lines: 5 }]);
    expect(tooLong(rows, 5)).toEqual(['b.js: 6 lines, the limit is 5']);
    expect(tooLong(rows, 6)).toEqual([]);
  });
  test('a long function: a function, an arrow, and with export or async; not a one-line arrow', () => {
    const a = `export async function big() {\n${lines(8)}\n}\nconst mid = (a, b) => {\n${lines(3)}\n};\nexport const tag = () => (\n  <p>\n  </p>\n);\nconst one = (x) => x + 1;\nfunction small() {\n}\n`;
    expect(functionLines({ 'a.js': a })).toEqual([{ name: 'a.js big', lines: 10 }, { name: 'a.js mid', lines: 5 }, { name: 'a.js tag', lines: 4 }, { name: 'a.js small', lines: 2 }, { name: 'a.js one', lines: 1 }]);
  });
  test('an exception has its own limit, must need it, and must name something', () => {
    const rows = [{ name: 'a big', lines: 12 }];
    expect(tooLong(rows, 5, { 'a big': [12, 'why'] })).toEqual([]);
    expect(tooLong(rows, 5, { 'a big': [11, 'why'] })).toEqual(['a big: 12 lines, the limit is 11']);
    expect(tooLong(rows, 12, { 'a big': [20, 'why'] })).toEqual(['a big: 12 lines, so it needs no exception now']);
    expect(tooLong(rows, 20, { 'a gone': [30, 'why'] })).toEqual(['a gone: this exception names nothing']);
  });
  test('an import cycle, also over three files and a re-export; an import() is not one', () => {
    const f = { 'src/a.js': "import { b } from './b.js';", 'src/b.js': "export { c } from './ui/c.js';", 'src/ui/c.js': "import * as a from '../a.js';", 'src/d.js': "import { a } from './a.js';" };
    expect(cycles(f)).toEqual(['src/a.js -> src/b.js -> src/ui/c.js -> src/a.js']);
    expect(cycles({ ...f, 'src/ui/c.js': "const a = () => import('../a.js');" })).toEqual([]);
  });
  test('an unused import, also under its new name; a use after ... counts, a word in a comment or a property does not', () => {
    const t = "import { used, gone, first as second, spread } from './x.js';\nimport def from './y.js';\n// gone is not used\nused(second.gone, { ...spread });\n";
    expect(unusedImports({ 'a.js': t })).toEqual(['a.js: def', 'a.js: gone'].sort((a, b) => (a < b ? 1 : -1)));
    expect(unusedImports({ 'a.js': t.replace('second.gone', '1') })).toContain('a.js: second');
  });
  test('an export that no other file names; a test that uses it is enough', () => {
    const f = { 'a.js': 'export const one = 1;\nexport function two() {}\nconst three = 3;\nexport { three as four };\n', 'b.js': '// two\none();' };
    expect(deadExports(f)).toEqual(['a.js: two', 'a.js: four']);
    expect(deadExports(f, { 't.js': 'two(four)' })).toEqual([]);
  });
});

describe('the app', () => {
  test('is in the limits, with no import cycle, no unused import and no dead export', () => {
    expect(problems(appSources(), otherSources())).toEqual({ files: [], functions: [], cycles: [], unusedImports: [], deadExports: [] });
  });
  test('each exception gives its reason, and is close to its size', () => {
    const size = Object.fromEntries(functionLines(appSources()).map((f) => [f.name, f.lines]));
    for (const [name, [max, why]] of Object.entries(LONG)) {
      expect(why.length).toBeGreaterThan(20);
      expect({ name, ok: max - size[name] <= 10 }).toEqual({ name, ok: true });
    }
    expect([FILE_LINES, FUNCTION_LINES]).toEqual([480, 250]); // a higher limit is a decision, not an edit on the side
  });
  test('each style file is in the list of app.css', () => {
    expect(cssFiles.map((f) => f.replace('./css/', 'src/ui/css/')).sort()).toEqual(Object.keys(readSources(['src/ui/css'])).sort());
  });
  // Biome is a program of the computer, not of this repo: without it this one test does not run.
  test.skipIf(!Bun.which('biome'))('uses no name that it does not declare, or before its declaration', () => {
    const r = Bun.spawnSync(['biome', 'lint', '--only=correctness/noUndeclaredVariables', '--only=correctness/noInvalidUseBeforeDeclaration', '--reporter=github', '--max-diagnostics=50', 'src'], { cwd: new URL('..', import.meta.url).pathname });
    const bad = r.stdout.toString().split('\n').filter((l) => l.startsWith('::') && !/__(FILES|LATER)__/.test(l)); // filled in by the build
    expect(bad).toEqual([]);
  });
});
