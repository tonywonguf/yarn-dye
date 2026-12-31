#!/usr/bin/env bun
// Writes src/knit/data/index.js, the import list of the preview modules, from the folders. A new fiber, yarn,
// placement, stitch or item is one new file; run this after you add it. --check fails when it is out of date.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(new URL('..', import.meta.url).pathname, 'src/knit/data');
const KINDS = ['fibers', 'yarns', 'placements', 'stitches', 'items'];
export function makeIndex(dir = DIR) {
  const lines = ['// Made by scripts/knit-index.mjs from the folders. Do not edit.'];
  const lists = [];
  for (const kind of KINDS) {
    const names = readdirSync(join(dir, kind)).filter((f) => f.endsWith('.js') && !f.startsWith('_')).sort();
    const vars = names.map((f) => `${kind}_${f.slice(0, -3).replace(/\W/g, '_')}`);
    names.forEach((f, i) => lines.push(`import ${vars[i]} from './${kind}/${f}';`));
    lists.push(`  ${kind}: [${vars.join(', ')}],`);
  }
  return `${lines.join('\n')}\n\nexport const MODULES = {\n${lists.join('\n')}\n};\n`;
}
if (import.meta.main) {
  const file = join(DIR, 'index.js');
  const text = makeIndex();
  if (process.argv.includes('--check')) {
    if (readFileSync(file, 'utf8') !== text) {
      console.error('src/knit/data/index.js is out of date: run bun scripts/knit-index.mjs');
      process.exit(1);
    }
  } else writeFileSync(file, text);
}
