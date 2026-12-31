// The list of the handlers in the code, and the build that tells which ones ran (e2e/sweep/sites.mjs).
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { allSites, braceEnd, rewrite, RUNTIME } from '../e2e/sweep/sites.mjs';
import { BY_HAND } from '../e2e/sweep/gestures.mjs';
import { pick } from '../e2e/sweep/crawl.mjs';
import { DATA, ROOTS, rootsOf } from '../e2e/sweep/data.mjs';
import { ROUTES } from '../src/route.js';

test('braceEnd goes past strings, templates, comments and brackets', () => {
  for (const s of ['{a}', '{{ a: 1 }}', "{f('}')}", '{f("a\\"}")}', '{`x${g({ a: 1 })}}`}', '{a /* } */}', '{a // }\n}', "{x ? <p>don't</p> : { a }}"]) expect([s, braceEnd(s + ' }', 0)]).toEqual([s, s.length - 1]);
  expect(() => braceEnd('{a', 0)).toThrow('no end');
});

test('rewrite wraps each handler and marks each link, with its line', () => {
  const src = ['// onClick={no}', '<a href="#/x" onClick={(e) => go({ e })}>x</a>', '<b onInput={f} onInput={g} aria-href="no" />'].join('\n');
  const { code, sites } = rewrite(src, 'x.jsx');
  expect(sites).toEqual([{ id: 'x.jsx:2 href', kind: 'href' }, { id: 'x.jsx:2 onClick', kind: 'onClick' }, { id: 'x.jsx:3 onInput', kind: 'onInput' }, { id: 'x.jsx:3 onInput 2', kind: 'onInput' }]);
  expect(code.split('\n')[0]).toBe('// onClick={no}');
  expect(code).toContain('<a data-site="x.jsx:2 href" href="#/x" onClick={globalThis.__site("x.jsx:2 onClick", ((e) => go({ e })))}>');
  expect(code).toContain('onInput={globalThis.__site("x.jsx:3 onInput", (f))} onInput={globalThis.__site("x.jsx:3 onInput 2", (g))}');
});

test('the wrapper runs the handler, marks its place, and keeps the first place through a shared component', () => {
  const on = {};
  const g = { addEventListener: (n, f) => (on[n] = f) };
  new Function('globalThis', 'addEventListener', RUNTIME)(g, g.addEventListener);
  const f = function (a) { return [this, a]; };
  const outer = g.__site('a', f);
  const inner = g.__site('b', outer);
  expect([outer === g.__site('a', f), inner.site, g.__site('c', undefined)]).toEqual([true, 'a', undefined]);
  expect([...g.__sites]).toEqual([]);
  expect(inner.call(on, 1)).toEqual([on, 1]);
  expect([...g.__sites]).toEqual(['b', 'a']);
  on.click({ target: { closest: () => ({ dataset: { site: 'link' } }) } });
  on.click({ target: { closest: () => null } });
  expect([...g.__sites]).toEqual(['b', 'a', 'link']);
});

describe('what the sweep uses', () => {
  test('every handler of the app has its place, one time', () => {
    const ids = allSites().map((s) => s.id);
    expect(ids.length).toBeGreaterThan(300);
    expect(new Set(ids).size).toBe(ids.length);
  });
  test('each file with a listener by hand is in the list of the gestures', () => {
    const ui = new URL('../src/ui/', import.meta.url).pathname;
    const files = readdirSync(ui).filter((f) => /\.jsx?$/.test(f) && /addEventListener\(/.test(readFileSync(ui + f, 'utf8')));
    expect(files.filter((f) => !BY_HAND[f])).toEqual([]);
    expect(Object.keys(BY_HAND).filter((f) => !files.includes(f))).toEqual([]);
  });
  test('every screen of the app is in the list, and a set with no data starts only where it can', () => {
    const names = new Set(Object.values(ROOTS).map((r) => r.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'camera'));
    expect(ROUTES.filter((r) => !names.has(r))).toEqual([]);
    expect(rootsOf('heavy')).toEqual(Object.keys(ROOTS));
    expect(rootsOf('none')).not.toContain('entry');
    expect(DATA.heavy.journal.length).toBe(200);
  });
  test('pick: three equal rows or fewer by their words, more by first, middle and last', () => {
    const rows = (n, more = {}) => Array.from({ length: n }, (_, i) => ({ site: 's', nth: i + 1, words: 'w' + i, off: false, ...more }));
    expect(pick(rows(3)).map((c) => c.name)).toEqual(['s|w0', 's|w1', 's|w2']);
    expect(pick(rows(9)).map((c) => [c.nth, c.name])).toEqual([[1, 's|first'], [5, 's|middle'], [9, 's|last']]);
    expect(pick(rows(2, { off: true }))).toEqual([]);
  });
});
