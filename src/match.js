// Is this pick one of their colors?
// Tiers by CIEDE2000 d to each live anchor: own (d < tol), near (d < 6), none. "same" (d < 1)
// is an inner tier for the duplicate rule. Light changes the words, not the thresholds.
import { deltaE2000, deltaE2000Parts, parseHex, rgbToLab } from './color.js';

export const NEAR = 6;
const SAME = 1;

// The best match: best tier, then the smallest d, then the smaller tolerance, then the newer
// color, then the id. A total order, so two phones always agree.
export function matchColor(lab, colors, { kL = 1 } = {}) {
  let best = null;
  for (const c of colors) {
    if (c.gone) continue;
    const d = kL === 1 ? deltaE2000(lab, c.lab) : deltaE2000Parts(lab, c.lab, kL).dE;
    const tier = d < c.tol ? 0 : d < NEAR ? 1 : 2;
    if (tier === 2) continue;
    const cand = { tier, d, c };
    if (!best || better(cand, best)) best = cand;
  }
  if (!best) return { tier: 'none', color: null, d: null, same: false };
  return { tier: best.tier === 0 ? 'own' : 'near', color: best.c, d: best.d, same: best.d < SAME };
}
function better(a, b) {
  if (a.tier !== b.tier) return a.tier < b.tier;
  if (a.d !== b.d) return a.d < b.d;
  if (a.c.tol !== b.c.tol) return a.c.tol < b.c.tol;
  const ta = String(a.c.createdAt || '');
  const tb = String(b.c.createdAt || '');
  if (ta !== tb) return ta > tb;
  return a.c.id < b.c.id;
}

// Light of the pick: high or a typed hex says the name; medium "looks like"; low "maybe".
export function lightOf(conf) {
  if (!conf || conf === 'typed' || conf === 'high') return 'sure';
  return conf === 'medium' ? 'likely' : 'maybe';
}
export function ownLine(name, conf) {
  const l = lightOf(conf);
  return l === 'sure' ? name : l === 'likely' ? `looks like your ${name}` : `maybe your ${name}`;
}
// Save to journal: a sure pick links at once (with "Not this color" on the toast);
// other light offers the link as a chip.
export const autoLink = (conf) => lightOf(conf) === 'sure';

// The color of theirs that a save of this pick links to, or null: the one the user named from it, the one the user
// confirmed with the chip, or a sure match. The result sheet and the recipe card use this one rule.
export function linkFor(pick, colors) {
  if (!pick) return null;
  const said = pick.namedId || pick.linkId;
  const mine = said && colors.find((c) => c.id === said && !c.gone);
  if (mine) return mine;
  const m = matchColor(rgbToLab(parseHex(pick.hex)), colors);
  return m.tier === 'own' && autoLink(pick.conf && pick.conf.level) ? m.color : null;
}

// Words for the difference from a target T to a measured M (sections 4 and 6).
// A term is said when its size is 1 or more and at least 40 percent of the largest term.
// At most two words, the largest first.
export function diffWords(T, M) {
  const p = deltaE2000Parts(T, M);
  const terms = [
    { k: 'L', v: p.L, w: p.L > 0 ? 'lighter' : 'deeper' },
    { k: 'C', v: p.C, w: p.C > 0 ? 'brighter' : 'duller' },
    { k: 'H', v: p.H, w: hueWord(T, M) },
  ];
  const max = Math.max(...terms.map((t) => Math.abs(t.v)));
  const said = terms
    .filter((t) => Math.abs(t.v) >= 1 && Math.abs(t.v) >= 0.4 * max && t.w)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v))
    .slice(0, 2);
  return said.map((t) => degree(Math.abs(t.v)) + t.w);
}
export function degree(v) {
  if (v < 2) return 'a touch ';
  if (v < 4) return 'a little ';
  if (v <= 8) return '';
  return 'much ';
}
// The direction of a hue change in the a*b* plane. For a target with chroma under 5 the raw
// change of a and b decides.
export function hueWord(T, M) {
  const da = M[1] - T[1];
  const db = M[2] - T[2];
  const cT = Math.hypot(T[1], T[2]);
  let va = da;
  let vb = db;
  if (cT >= 5) {
    // the part of the change that is across the chroma direction (a hue turn)
    const ua = T[1] / cT;
    const ub = T[2] / cT;
    const along = da * ua + db * ub;
    va = da - along * ua;
    vb = db - along * ub;
  }
  if (Math.hypot(va, vb) < 1e-9) return '';
  if (Math.abs(va) >= Math.abs(vb)) return va > 0 ? 'redder' : 'greener';
  return vb > 0 ? 'yellower' : 'bluer';
}
// "near your Sea Glass · a little lighter"
export function nearLine(match, lab) {
  const w = diffWords(match.color.lab, lab);
  return `near your ${match.color.name}` + (w.length ? ' · ' + w.join(', ') : '');
}
