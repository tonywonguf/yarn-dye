// From the published tables of lights to the numbers of src/knit/data/lights.js.
// node scripts/knit-lab/lights.mjs FOLDER [TESTSETS]
// FOLDER has the CIE tables (https://files.cie.co.at/Publications-datasets/NAME, CC BY-SA 4.0): CIE_xyz_1931_2deg.csv,
// CIE_std_illum_D65.csv, CIE_illum_D75.csv, CIE_std_illum_A_1nm.csv, CIE_illum_LEDs.csv.
// TESTSETS has measured reflectances (nm by row, in rows or in columns). It only prints the errors for them.
import { readFileSync, writeFileSync } from 'node:fs';
import { deltaE2000, linearToSrgb, srgbToLinear } from '../../src/color.js';
import { labOf, solve } from './light-math.mjs';

const [dir, tests] = process.argv.slice(2);
const table = (file, col = 1) => {
  const rows = readFileSync(`${dir}/${file}`, 'utf8').trim().split(/\r?\n/).map((l) => l.split(',').map(Number)).filter((r) => !Number.isNaN(r[0]));
  return (nm) => {
    const i = rows.findIndex((r) => r[0] >= nm);
    if (i <= 0) return i < 0 ? 0 : rows[0][0] === nm ? rows[0][col] : 0;
    const [a, b] = [rows[i - 1], rows[i]];
    return a[col] + ((b[col] - a[col]) * (nm - a[0])) / (b[0] - a[0]);
  };
};
export const NM = Array.from({ length: 81 }, (_, i) => 380 + i * 5);
const cmf = [1, 2, 3].map((c) => table('CIE_xyz_1931_2deg.csv', c)).map((f) => NM.map(f));
const D65 = NM.map(table('CIE_std_illum_D65.csv'));
const A = NM.map(table('CIE_std_illum_A_1nm.csv'));

// adapt: how much the eye gets used to the light (0: not at all, 1: fully). level and chroma: less light looks darker and paler.
const LIGHTS = [
  { id: 'daylight', name: 'Daylight', spectrum: D65, adapt: 1, source: 'CIE standard illuminant D65' },
  { id: 'shade', name: 'Window shade', spectrum: NM.map(table('CIE_illum_D75.csv')), adapt: 0.95, source: 'CIE illuminant D75' },
  { id: 'lamp', name: 'Warm lamp', spectrum: A, adapt: 0.8, source: 'CIE standard illuminant A' },
  { id: 'led', name: 'White LED', spectrum: NM.map(table('CIE_illum_LEDs.csv', 3)), adapt: 0.9, source: 'CIE illuminant LED-B3' },
  { id: 'evening', name: 'Dim evening', spectrum: A, adapt: 0.72, level: 0.7, chroma: 0.85, source: 'CIE standard illuminant A, less light' },
];
const math = solve({ cmf, D65 });
const grid = [0.03, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
const colors = grid.flatMap((r) => grid.flatMap((g) => grid.map((b) => [r, g, b].map(srgbToLinear))));
const curves = colors.map(math.curveOf);
const sets = tests ? { smooth: curves, ...Object.fromEntries(['colorchecker24_ohta', 'munsell1269_matt_380_780_5nm'].map((f) => [f, readSet(`${tests}/${f}.csv`)])) } : { smooth: curves };

function readSet(file) {
  const rows = readFileSync(file, 'utf8').trim().split(/\r?\n/).map((l) => l.split(','));
  if (rows[0][1] === '380') return rows.slice(1).map((r) => r.slice(1, 82).map(Number)); // one row for each sample
  return rows[0].slice(1).map((_, i) => rows.slice(1).map((r) => Number(r[i + 1])));
}
const out = [];
for (const light of LIGHTS) {
  // White paper in this light must fit on the screen, or two pale colors would look the same there.
  const l = { ...light, level: Math.min(light.level || 1, 1 / Math.max(...math.seen(D65.map(() => 1), light).map((x) => x / (light.level || 1)))) };
  const m = l.id === 'daylight' ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : math.fit(colors, curves, l);
  out.push({ ...l, m });
  const row = Object.entries(sets).map(([name, set]) => {
    const e = { matrix: [], curve: [], none: [] };
    for (const R of set) {
      const day = math.seen(R, { spectrum: D65, adapt: 1 });
      if (Math.min(...day) < -0.002 || Math.max(...day) > 1.02) continue; // the screen cannot show it in daylight either
      const want = labOf(math.seen(R, l));
      e.matrix.push(deltaE2000(labOf(math.apply(m, day)), want));
      e.curve.push(deltaE2000(labOf(math.seen(math.curveOf(day), l)), want));
      e.none.push(deltaE2000(labOf(day), want));
    }
    const say = (x) => { const s = [...x].sort((a, b) => a - b); return `${(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2)} (95%: ${s[Math.floor(s.length * 0.95)].toFixed(2)}, worst ${s.at(-1).toFixed(2)})`; };
    return `  ${name} n=${e.matrix.length}: matrix ${say(e.matrix)}; curve of each color ${say(e.curve)}; size of the change ${say(e.none)}`;
  });
  console.log(`${l.id}: white ${math.apply(m, [1, 1, 1]).map((x) => (linearToSrgb(x) * 255).toFixed(0)).join(' ')}\n${row.join('\n')}`);
}
writeFileSync(new URL('../../src/knit/data/lights.js', import.meta.url), `// Made by scripts/knit-lab/lights.mjs from the tables of the CIE (CC BY-SA 4.0). Do not change it by hand.
// m: from the linear color in daylight to the linear color in this light, by rows. adapt: how much the eye gets used to it.
export default [
${out.map(({ id, name, source, adapt, m }) => `  { id: '${id}', name: '${name}', source: '${source}', adapt: ${adapt}, m: [${m.map((x) => +x.toFixed(4)).join(', ')}] },`).join('\n')}
];
`);
