// Prints the kL bench for named colors. Run: bun scripts/named-bench.mjs
import { runNamedBench } from '../bench/named-match.js';
const r = runNamedBench();
const p = (x) => (x * 100).toFixed(1) + '%';
console.log(`colors ${r.colors}`);
for (const k of ['kL1', 'kL2']) console.log(`${k}: misses ${r[k].misses}/${r[k].pairs} (${p(r[k].missRate)}), false matches ${r[k].falses}/${r[k].tests} (${p(r[k].falseRate)})`);
console.log('kL 2 goes in:', r.pickKL2 ? 'yes' : 'no');
