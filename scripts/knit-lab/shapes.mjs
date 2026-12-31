// Relaxes the stitches and stores their shapes: bun scripts/knit-lab/shapes.mjs ID [PICTURE_FOLDER] [JSON of other options] [--dry]
import { mkdirSync, writeFileSync } from 'node:fs';
import { cellsOf, relax } from './rods.mjs';
import { drawPatch } from './draw.mjs';
import { planOf } from './plans.mjs';

const [id, pictures, more = '{}', dry] = process.argv.slice(2);
const plan = { ...planOf(id), ...JSON.parse(more) };
const s = relax(plan, { ...plan, log: true });
if (pictures) for (const side of [1, -1]) drawPatch(s, `${pictures}/${id}_${side > 0 ? 'f' : 'b'}.png`, { scale: 20, side });
const cells = cellsOf(s, plan.points);
// Steps of 1/400 of a yarn radius, and only the change from one point to the next one.
const K = 400;
const out = [];
for (const c of cells) {
  let last = [0, 0, 0];
  for (const p of c) {
    const q = [p[0] * s.w, p[1] * s.h, p[2]].map((x) => Math.round(x * K));
    out.push(...q.map((x, k) => x - last[k]));
    last = q;
  }
}
const long = s.N ? cells.map((c) => c.slice(1).reduce((a, p, i) => a + Math.hypot((p[0] - c[i][0]) * s.w, (p[1] - c[i][1]) * s.h, p[2] - c[i][2]), 0)) : [];
const data = Buffer.from(new Int16Array(out).buffer).toString('base64');
const shift = Array.from({ length: plan.rows }, (_, r) => plan.shift ? plan.shift(r) : 0);
console.log(id, 'cells', cells.length, 'KB', (data.length / 1024).toFixed(1), 'yarn', (long.reduce((a, b) => a + b, 0) / long.length / s.w).toFixed(2), 'widths of a cell');
if (!dry) {
  const dir = new URL('../../src/knit/data/shapes/', import.meta.url).pathname;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}${id}.js`, `// Made by scripts/knit-lab/shapes.mjs. Do not change it by hand.\nexport default { cols: ${plan.cols}, rows: ${plan.rows}, points: ${plan.points}, w: ${+s.w.toFixed(4)}, h: ${+s.h.toFixed(4)}, shift: ${JSON.stringify(shift)}, step: ${K}, full: ${plan.full || 1}, data: '${data}' };\n`);
}
