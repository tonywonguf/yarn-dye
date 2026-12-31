// Predict dyed yarn color and pick jars.
// Model: single-constant Kubelka-Munk in three linear-RGB bands. A catalog swatch is
// taken as that dye at REF_DOS % depth of shade on white wool.
import { deltaE2000, linearToLab, parseHex, rgbToHsl, rgbToLab, toLinear } from './color.js';
import { ROLES, recipe } from './recipe.js';

// Depth of shade (in the units of the method) that a catalog swatch shows. Fitted once: 6 gives the
// lowest mean CIEDE2000 between target and prediction for the method on the start shelf over the
// reach grid (scan 0.5..8: 28.0, 21.4, 15.3, 12.3, 10.7, 9.3 at 6, 9.1 at 8; 6 chosen as the knee).
export const REF_DOS = 6;
const SUBSTRATE = 0.9; // linear reflectance of undyed white wool
const SAME_DE = 1; // below this, two colors are the same to the eye (src/format.js)

const ks = (r) => ((1 - r) * (1 - r)) / (2 * r);
const fromKs = (k) => 1 + k - Math.sqrt(k * k + 2 * k);
const KS_SUB = ks(SUBSTRATE);
const clampR = (r) => Math.min(0.995, Math.max(0.002, r));

const unitCache = new Map();
export function unitKs(hex) {
  let u = unitCache.get(hex);
  if (!u) {
    u = toLinear(parseHex(hex)).map((r) => Math.max(0, ks(clampR(r)) - KS_SUB));
    unitCache.set(hex, u);
  }
  return u;
}

// parts: [{hex, dosPct}] -> linear RGB reflectance of the dyed yarn
export function predictLinear(parts) {
  const k = [KS_SUB, KS_SUB, KS_SUB];
  for (const p of parts) {
    const u = unitKs(p.hex);
    const f = p.dosPct / REF_DOS;
    for (let i = 0; i < 3; i++) k[i] += f * u[i];
  }
  return k.map(fromKs);
}

export const predictLab = (parts) => linearToLab(predictLinear(parts));

// CMYK role of a dye from its color: black when dark and dull, else nearest hue anchor.
const ANCHORS = { cyan: 195, magenta: 320, yellow: 55 };
export function roleOf(hex) {
  const rgb = parseHex(hex);
  const lab = rgbToLab(rgb);
  const chroma = Math.hypot(lab[1], lab[2]);
  if (lab[0] < 30 && chroma < 30) return 'black';
  if (chroma < 10) return 'black'; // greys of any lightness act as black
  const [h] = rgbToHsl(rgb);
  let best = 'yellow';
  let bestD = 999;
  for (const [role, a] of Object.entries(ANCHORS)) {
    const d = Math.min(Math.abs(h - a), 360 - Math.abs(h - a));
    if (d < bestD) {
      bestD = d;
      best = role;
    }
  }
  return best;
}

function* product(lists) {
  if (lists.length === 0) {
    yield [];
    return;
  }
  const [first, ...rest] = lists;
  for (const x of first) for (const tail of product(rest)) yield [x, ...tail];
}

// Choose jars for a recipe. shelf: [{id, hex, role, ...}]
// A big shelf (a power user with 50 jars per role) makes the full product of jars explode
// (50^4 combinations). Above EXHAUSTIVE_MAX combinations, a few rounds of coordinate descent
// (best jar per role with the others fixed) keep the KEEP best jars of each role, and only
// their product is scored. Small shelves keep the exact full search.
export const EXHAUSTIVE_MAX = 4096;
const KEEP = 6;
// Typical pure jars per role: the starting point that every jar of one role is scored against.
const PURE = { cyan: '#00A3B4', magenta: '#E5197E', yellow: '#FFC20E', black: '#2B2A33' };
function prune(usable, lists, rec, targetLab) {
  const dE = (combo) => deltaE2000(targetLab, predictLab(combo.map((d, i) => ({ hex: d.hex, dosPct: (usable[i].dyeG / rec.yarnG) * 100 }))));
  const rank = (cur) =>
    lists.map((l, i) =>
      l
        .map((d) => {
          const c = cur.slice();
          c[i] = d;
          return { d, e: dE(c) };
        })
        .sort((a, b) => a.e - b.e),
    );
  // 1. Each jar against pure partners. 2. A few rounds of best-jar-per-role with the others fixed.
  const first = rank(usable.map((c) => ({ hex: PURE[c.role] })));
  // Descent from three starts (the 1st, 2nd and 3rd best of each role) to step out of local dips.
  const found = lists.map(() => []);
  for (let start = 0; start < 3; start++) {
    const cur = first.map((r) => r[Math.min(start, r.length - 1)].d);
    for (let pass = 0; pass < 2; pass++) rank(cur).forEach((r, i) => (cur[i] = r[0].d));
    cur.forEach((d, i) => found[i].push(d));
  }
  // Keep the descent's best jars, then fill up with the best of the pure-partner ranking,
  // as many per role as the limit allows.
  const keep = Math.max(KEEP, Math.floor(EXHAUSTIVE_MAX ** (1 / lists.length)));
  return lists.map((_, i) => {
    const out = new Set(found[i]);
    for (const x of first[i]) {
      if (out.size >= keep) break;
      out.add(x.d);
    }
    return [...out];
  });
}

export function chooseJars(rec, targetLab, shelf, maxAlternatives = 3, limit = EXHAUSTIVE_MAX) {
  const needed = rec.channels;
  const missing = needed.filter((c) => !shelf.some((d) => d.role === c.role)).map((c) => c.role);
  const usable = needed.filter((c) => !missing.includes(c.role));
  let lists = usable.map((c) => shelf.filter((d) => d.role === c.role));
  if (lists.reduce((n, l) => n * l.length, 1) > limit) lists = prune(usable, lists, rec, targetLab);
  const scored = [];
  for (const combo of product(lists)) {
    const parts = combo.map((d, i) => ({ hex: d.hex, dosPct: (usable[i].dyeG / rec.yarnG) * 100 }));
    const lab = predictLab(parts);
    scored.push({ jars: combo, dE: deltaE2000(targetLab, lab), lab });
  }
  scored.sort((a, b) => a.dE - b.dE);
  const best = scored[0] || { jars: [], dE: deltaE2000(targetLab, predictLab([])), lab: predictLab([]) };
  return {
    lines: usable.map((c, i) => ({ ...c, jar: best.jars[i] })),
    dE: best.dE,
    predictedLab: best.lab,
    alternatives: scored.slice(1, 1 + maxAlternatives),
    missing,
  };
}

// The mix in use: the best match, or the jars that the user picked (pick: src/pick.js). The result of chooseJars, and
//   mixes: every mix to choose from, [{ jars, dE, lab, same }], the best match first. same: its result looks like the best match
//   at:    the place in `mixes` of the mix in use
//   gone:  the roles whose picked jar is not on the shelf. The best match is in use then
// far: other picks for the same recipe and shelf that stay in `mixes`, also when they are not among the closest ones.
export const CLOSEST = 4; // rows, with the best match
export function chooseMix(rec, targetLab, shelf, pick = null, far = []) {
  const best = chooseJars(rec, targetLab, shelf, CLOSEST - 1);
  const row = (jars, dE, lab) => ({ jars, dE, lab, same: deltaE2000(best.predictedLab, lab) < SAME_DE });
  const mixes = best.lines.length ? [row(best.lines.map((l) => l.jar), best.dE, best.predictedLab), ...best.alternatives.map((a) => row(a.jars, a.dE, a.lab))] : [];
  // Jars, and the best jar for a role that their pick does not have (a very small dye that came in with another rounding).
  const place = (ids) => {
    const mine = chooseJars(rec, targetLab, shelf.filter((d) => !ids[d.role] || ids[d.role] === d.id), 0);
    const jars = mine.lines.map((l) => l.jar);
    const at = mixes.findIndex((m) => m.jars.every((j, i) => j.id === jars[i].id));
    return { ...mine, at: at < 0 ? mixes.push(row(jars, mine.dE, mine.predictedLab)) - 1 : at };
  };
  if (best.lines.length) far.forEach(place);
  const gone = pick ? best.lines.map((l) => l.role).filter((role) => pick[role] && !shelf.some((d) => d.id === pick[role] && d.role === role)) : [];
  if (!pick || gone.length || !best.lines.length) return { ...best, mixes, at: 0, gone };
  return { ...place(pick), mixes, gone };
}

// Shelf reach: share of a hue x lightness grid that the shelf can mix within REACH_DE.
const REACH_DE = 12;
const FAMILIES = [
  [15, 'red'],
  [45, 'orange'],
  [70, 'yellow'],
  [165, 'green'],
  [200, 'teal'],
  [255, 'blue'],
  [290, 'violet'],
  [335, 'pink'],
  [361, 'red'],
];
export function family(h) {
  for (const [lim, name] of FAMILIES) if (h < lim) return name;
  return 'red';
}

function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

export const REACH_GRID = (() => {
  const g = [];
  for (let h = 0; h < 360; h += 20) for (const s of [0.55, 0.95]) for (const l of [0.3, 0.5, 0.7]) g.push({ h, rgb: hslToRgb(h, s, l) });
  return g;
})();

// reachSteps yields once per grid color, so a big shelf can be checked between frames.
export function reach(shelf, opts = {}) {
  const it = reachSteps(shelf, opts);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}
export function* reachSteps(shelf, opts = {}) {
  const per = {};
  let ok = 0;
  for (const t of REACH_GRID) {
    yield;
    const rec = recipe(t.rgb, { rounding: 'precise', ...opts });
    const res = chooseJars(rec, rgbToLab(t.rgb), shelf, 0);
    const dE = res.missing.length ? Math.max(res.dE, REACH_DE * 2) : res.dE;
    if (dE < REACH_DE) ok++;
    const fam = family(t.h);
    (per[fam] ||= []).push(dE);
  }
  const families = Object.entries(per).map(([name, ds]) => ({ name, meanDE: ds.reduce((a, b) => a + b, 0) / ds.length }));
  families.sort((a, b) => b.meanDE - a.meanDE);
  return { pct: Math.round((100 * ok) / REACH_GRID.length), weakest: families[0], families };
}

// Best single catalog dye to add, by reach gain.
export function bestAddition(shelf, catalog, baseline = reach(shelf)) {
  let best = null;
  const owned = new Set(shelf.map((d) => d.id));
  for (const d of catalog) {
    if (owned.has(d.id)) continue;
    const r = reach([...shelf, d]);
    if (!best || r.pct > best.reach.pct) best = { dye: d, reach: r };
  }
  return best && best.reach.pct > baseline.pct ? best : null;
}

export { ROLES };
