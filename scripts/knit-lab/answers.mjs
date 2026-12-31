// Writes src/knit/data/answers.js from the report of shoot.mjs.
//   node scripts/knit-lab/answers.mjs --shots > shots.txt     the lines for shoot.mjs, one for each stitch
//   node scripts/knit-lab/answers.mjs out/report.json         the file, from the numbers of that run
import { readFileSync, writeFileSync } from 'node:fs';
import { ANSWERS, SIZES } from '../../src/knit/data/answers.js';

const SHOT = `wide=13&high=12&grays=1&calib=1&few=1&cast=2&dpr=1&yarn=${SIZES}`;

if (process.argv[2] === '--shots') {
  const extra = process.argv.slice(3); // new stitches
  for (const id of new Set([...Object.keys(ANSWERS), ...extra])) console.log(`${id}|stitch=${id}&${SHOT}|600x600`);
} else {
  const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const [first] = Object.values(report);
  const [grays, sizes] = [0, 3].map((k) => [...new Set(first.calib.map((x) => x[k]))]);
  const list = (x) => JSON.stringify(x).replaceAll(',', ', ');
  // One line of a measurement: gray, moving, still, size, moving without hairs.
  const table = (r, k) => list(sizes.map((s) => r.calib.filter((x) => x[3] === s).map((x) => x[k])));
  const one = ([id, r]) => `  '${id}': {\n    live: ${table(r, 1)},\n    bare: ${table(r, 4)},\n    still: ${table(r, 2)},\n  },\n`;
  const file = new URL('../../src/knit/data/answers.js', import.meta.url);
  const top = readFileSync(file, 'utf8').split('export const SIZES')[0];
  writeFileSync(file, `${top}export const SIZES = ${list(sizes)};\nexport const GRAYS = ${list(grays)};\nexport const ANSWERS = {\n${Object.entries(report).map(one).join('')}};\n`);
  console.log(`${Object.keys(report).length} stitches`);
}
