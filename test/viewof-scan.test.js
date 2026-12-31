// Every place that shows the name of a journal entry reads viewOf:
// a direct read of entry.name in src/ui is allowed only on these lines.
import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';

const ALLOW = [
  'const name = own ? own.name : entry.name;', // a fresh pick: their color or the generic name
  'const name = view ? view.name : entry.name;', // share card without a view (fallback)
  '// a multi-color entry gets its own name (entry.name, own: true).',
  "e.name.textContent = nameOf(hex);", // picker.jsx: an element, not an entry
  "e && e.name === 'NotAllowedError'", // camera.jsx: an error
];

test('no screen reads entry.name directly', () => {
  const dir = new URL('../src/ui/', import.meta.url);
  const bad = [];
  for (const f of readdirSync(dir)) {
    if (!/\.(jsx|js)$/.test(f)) continue;
    readFileSync(new URL(f, dir), 'utf8')
      .split('\n')
      .forEach((line, i) => {
        if (/\b(e|entry|saved)\.name\b/.test(line) && !ALLOW.some((a) => line.includes(a))) bad.push(`${f}:${i + 1}: ${line.trim()}`);
      });
  }
  expect(bad).toEqual([]);
});
