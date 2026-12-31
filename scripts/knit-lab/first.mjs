// Puts the first pictures into the app. In: the folder of a run of the lab with "first=1" for each item (shots.txt: ID|item=ID&...).
// Out: public/knit/ID.webp and src/knit/data/first.js. It needs ImageMagick.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [from] = process.argv.slice(2);
const root = new URL('../..', import.meta.url).pathname;
const report = JSON.parse(readFileSync(join(from, 'report.json'), 'utf8'));
mkdirSync(join(root, 'public/knit'), { recursive: true });
const sizes = {};
for (const [id, { first }] of Object.entries(report)) {
  const to = join(root, 'public/knit', `${id}.webp`);
  execFileSync('magick', [join(from, `${id}.png`), '-colorspace', 'Gray', '-strip', '-quality', '62', '-define', 'webp:method=6', to]);
  sizes[id] = first.fill;
  console.log(id, statSync(to).size, 'bytes', first);
}
const rows = Object.entries(sizes).map(([id, s]) => `  '${id}': [${s.join(', ')}],`).join('\n');
writeFileSync(join(root, 'src/knit/data/first.js'), `// Made by scripts/knit-lab/first.mjs: how much of its picture each item fills, against the part that the camera leaves for it.\nexport default {\n${rows}\n};\n`);
