// Prints the synthetic lighting bench numbers. Run: bun scripts/lighting-bench.mjs
import { runBench } from '../bench/lighting.js';
const r = runBench();
const f = (x) => x.toFixed(2);
console.log(`colors ${r.colors}, samples ${r.samples}`);
console.log(`white card:   mean ${f(r.card.mean)}  p95 ${f(r.card.p95)}  max ${f(r.card.max)}  (CIEDE2000)`);
console.log(`no card (fallback, approximate): mean ${f(r.fallback.mean)}  p95 ${f(r.fallback.p95)}`);
console.log(`no correction: mean ${f(r.uncorrected.mean)}  p95 ${f(r.uncorrected.p95)}`);
for (const l of r.perLight) console.log(`  ${l.light.padEnd(22)} mean ${f(l.mean)}  max ${f(l.max)}`);
