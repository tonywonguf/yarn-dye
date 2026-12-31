// The report of a sweep: the numbers, the controls that it did not use, and the flags, worst first.
//   node e2e/sweep/report.mjs [FOLDER]    the report of the files in FOLDER (default test-results/sweep)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { judge } from './analyze.mjs';
import { allSites } from './sites.mjs';
import { PLANNED } from './planned.mjs';

export const OUT = new URL('../../test-results/sweep/', import.meta.url).pathname;

// These files have the handlers of shared controls (each number field, each fold), so the name of the control counts too.
const SHARED = /^(text-fields|kit|components|sheet)\.jsx/;

// The same fault in more than one engine, set or screen is one line. The key: the flag, the control and what moves.
export function group(events) {
  const by = new Map();
  for (const e of events) {
    const place = e.key.replace(/#\d+$/, '');
    const site = SHARED.test(place) && e.name ? `${place} "${e.name}"` : place;
    const what = e.what.replace(/ "[^"]*"/, '');
    const k = `${e.flag}|${site}|${e.how}|${what}`;
    const g = by.get(k) || { flag: e.flag, site, how: e.how, what: e.what, px: 0, n: 0, more: 0, where: new Set(), cause: new Set(), engines: new Set() };
    g.n++;
    if (Math.abs(e.px) > Math.abs(g.px)) Object.assign(g, { px: e.px, what: e.what, t: Math.round(e.t) });
    g.more = Math.max(g.more, e.more);
    g.shown = Math.max(g.shown || 0, e.shown || 0);
    g.part = Math.max(g.part || 0, e.part || 0);
    g.where.add(`${e.set} ${e.root}`);
    g.engines.add(e.engine);
    e.cause.forEach((c) => g.cause.size < 3 && g.cause.add(c));
    by.set(k, g);
  }
  return [...by.values()].sort((a, b) => Math.abs(b.px) - Math.abs(a.px));
}
// The planned moves: the first entry that fits. Gives the open flags, the faults that another change owns, and the
// entries that fit nothing. step: the part of the way that the user may see in one frame of 17 ms, so a move that is not soft is open.
// far: only for what was more than one screen away, so the user did not see where it came from.
const SCREEN = 659; // px, the page of an iPhone 15 in Safari
export function triage(groups, planned) {
  const hits = new Set();
  const known = [];
  const open = groups.filter((g) => {
    const p = planned.find((x) => ['flag', 'site', 'what', 'how'].every((k) => !x[k] || x[k].test(g[k])) && (!x.step || g.part <= x.step) && (!x.far || Math.abs(g.px) > SCREEN));
    if (p) hits.add(p);
    if (p?.owner) known.push({ ...g, why: p.why, owner: p.owner });
    return !p;
  });
  return { open, known, unused: planned.filter((p) => !hits.has(p)) };
}

const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
// files: see read(). Gives the text of the report, and the number of open flags.
export function summary(files, { planned = PLANNED, sites = allSites(), max = 150 } = {}) {
  const events = files.flatMap((f) => f.events.map((e) => ({ engine: f.engine, ...e })));
  const groups = group(events);
  const { open, known, unused } = triage(groups, planned);
  const used = new Set(files.flatMap((f) => f.used));
  const not = sites.filter((s) => !used.has(s.id));
  const kinds = {};
  for (const g of open) kinds[g.flag] = (kinds[g.flag] || 0) + 1;
  const largest = (list) => list.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const jumps = events.filter((e) => /jump|jitter|finger|late/.test(e.flag));
  const softly = events.filter((e) => e.flag === 'soft');
  const sum = (k) => files.reduce((n, f) => n + f[k], 0);
  const once = (k) => [...new Set(files.flatMap((f) => f[k]))];
  const text = [
    `SWEEP: ${files.length} runs, ${files.reduce((n, f) => n + f.states.length, 0)} states, ${sum('presses')} controls used, ${sum('frames')} frames`,
    `Handlers and links in the code: ${sites.length}. Used: ${sites.length - not.length}. Not used: ${not.length}`,
    ...not.map((s) => `  not used: ${s.id}`),
    `Flags: ${events.length} in ${groups.length} groups. Planned: ${groups.length - open.length - known.length}. ${known.length ? `Faults of another change: ${known.length}. ` : ''}Open: ${open.length} (${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')})`,
    // A soft move takes a fault from the glass, not from the layout, so the two have their own numbers.
    `Layout moves: ${jumps.length + softly.length}, the largest ${largest([...jumps, ...softly].map((e) => e.px))} px. Visible in one frame: ${jumps.length}, the largest ${largest(jumps.map((e) => e.px))} px. Soft: ${softly.length}, the largest step ${largest(softly.map((e) => e.shown))} px`,
    ...open.slice(0, max).map((g) => `  ${g.flag} ${g.px}px${g.shown ? ` (${g.shown} px a frame, ${Math.round(100 * g.part)} percent in 17 ms)` : ''} +${g.more} | ${short(g.site, 70)} ${g.how} | ${short(g.what, 90)} | ${short([...g.cause].join('; '), 110)} | ${[...g.engines].join('+')} ${g.n}x ${short([...g.where].join(', '), 60)} ${g.t}ms`),
    ...known.map((g) => `  known, ${g.owner}: ${g.flag} ${g.px}px | ${short(g.site, 70)} ${g.how} | ${short(g.what, 90)} | ${g.why}`),
    ...unused.map((p) => `  planned, but it did not come: ${p.why}`),
    ...once('missed').map((m) => `  missed: ${short(m, 170)}`),
    ...once('errors').map((m) => `  page error: ${m}`),
  ].join('\n');
  return { text, open: open.length };
}
// The files of a run, with the flags in place of the recordings.
export const read = (dir = OUT) =>
  (existsSync(dir) ? readdirSync(dir) : [])
    .filter((f) => f.endsWith('.json.gz'))
    .map((f) => {
      const { takes, ...file } = JSON.parse(gunzipSync(readFileSync(dir + f)));
      return { ...file, events: judge(takes) };
    });

// Playwright calls this at the end of the run. An open flag fails the run.
export default function teardown() {
  const { text, open } = summary(read());
  console.log('\n' + text);
  if (open) throw new Error(`The sweep has ${open} open flags.`);
}
if (process.argv[1] === new URL(import.meta.url).pathname) console.log(summary(read(process.argv[2] ? process.argv[2].replace(/\/?$/, '/') : OUT)).text);
