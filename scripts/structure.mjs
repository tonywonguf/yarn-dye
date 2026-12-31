#!/usr/bin/env bun
// The limits for the source code: long files, long functions, import cycles, unused
// imports and dead exports. test/structure.test.js runs them on src, and proves each one with a planted fault.
//
//   bun scripts/structure.mjs     the ten longest files and functions, and each problem
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FILE_LINES = 480;
export const FUNCTION_LINES = 250;
// Longer for a reason. The number is the limit of that one: it can go down, not up.
export const LONG = {
  'src/ui/camera.jsx CameraView': [370, 'the camera stream, the photo and the sampler share one canvas and one state machine'],
  'src/ui/yarn.jsx YarnForm': [320, 'one form: each field is a few lines of markup'],
  'src/ui/sheet.jsx Sheet': [270, 'one gesture state machine; its parts are measured frame by frame (FEEL.md section 4)'],
  'src/ui/picker.jsx YarnPicker': [265, 'one canvas control with its keyboard and pointer input'],
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Every source file under the folders: { path: text }.
export function readSources(folders, root = ROOT, ext = /\.(js|jsx|mjs|css)$/) {
  const out = {};
  const walk = (d) => {
    for (const f of readdirSync(join(root, d)).sort()) {
      const p = `${d}/${f}`;
      if (statSync(join(root, p)).isDirectory()) walk(p);
      else if (ext.test(f)) out[p] = readFileSync(join(root, p), 'utf8');
    }
  };
  folders.forEach(walk);
  return out;
}

const countLines = (t) => t.replace(/\n$/, '').split('\n').length;
export const fileLines = (src) => Object.entries(src).map(([file, t]) => ({ name: file, lines: countLines(t) })).sort((a, b) => b.lines - a.lines);

// Functions at the top level of a file, from their head to the closing brace at the start of a line.
export function functionLines(src) {
  const out = [];
  for (const [file, t] of Object.entries(src)) {
    const L = t.split('\n');
    L.forEach((l, i) => {
      const m = /^(?:export )?(?:default )?(?:async )?(?:function\*? (\w+)|(?:const|let) (\w+) = (?:async )?(?:\([^=]*\)|\w+) =>)/.exec(l);
      if (!m) return;
      const end = /[{(]$/.test(l) ? L.findIndex((x, k) => k > i && /^[})]/.test(x)) : i;
      out.push({ name: `${file} ${m[1] || m[2]}`, lines: end - i + 1 });
    });
  }
  return out.sort((a, b) => b.lines - a.lines);
}

// The ones over the limit. An exception has its own limit, and it must still need one.
export function tooLong(rows, limit, long = {}) {
  const out = [];
  for (const { name, lines } of rows) {
    const max = long[name] ? long[name][0] : limit;
    if (lines > max) out.push(`${name}: ${lines} lines, the limit is ${max}`);
    else if (long[name] && lines <= limit) out.push(`${name}: ${lines} lines, so it needs no exception now`);
  }
  for (const name of Object.keys(long)) if (!rows.some((r) => r.name === name)) out.push(`${name}: this exception names nothing`);
  return out;
}

const IMPORT = /^(?:import|export) (?:\{([^}]*)\}|\* as (\w+)|(\w+))(?:, \{([^}]*)\})? from '([^']+)';?/gm;
// The names of an import list: [{ from: the name in the other file, as: the name here }].
const list = (s = '') => s.split(',').map((x) => x.trim().split(' as ')).filter((x) => x[0]).map((x) => ({ from: x[0], as: x.at(-1) }));
export const withoutComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

// Files that import each other in a circle (only imports that load at once). Each circle one time.
export function cycles(src) {
  const next = Object.fromEntries(Object.entries(src).map(([f, t]) => [f, [...t.matchAll(IMPORT)].map((m) => m[5]).filter((p) => p.startsWith('.')).map((p) => normalize(join(dirname(f), p))).filter((p) => p in src)]));
  const seen = new Set();
  const found = new Map();
  const go = (f, path) => {
    const at = path.indexOf(f);
    if (at >= 0) {
      const c = path.slice(at);
      found.set([...c].sort().join(), [...c, f].join(' -> '));
      return;
    }
    if (seen.has(f)) return;
    path.push(f);
    next[f].forEach((g) => go(g, path));
    path.pop();
    seen.add(f);
  };
  Object.keys(next).forEach((f) => go(f, []));
  return [...found.values()];
}

const uses = (text, name) => (text.match(new RegExp(`(?<![\\w$-]|(?<!\\.\\.)\\.)${name}(?![\\w$])`, 'g')) || []).length;

export function unusedImports(src) {
  const out = [];
  for (const [file, t] of Object.entries(src)) {
    const code = withoutComments(t);
    const body = code.replace(IMPORT, '');
    for (const m of code.matchAll(IMPORT)) {
      if (m[0].startsWith('export')) continue;
      for (const { as } of [...list(m[1]), ...list(m[4]), ...[m[2], m[3]].filter(Boolean).map((as) => ({ as }))]) if (!uses(body, as)) out.push(`${file}: ${as}`);
    }
  }
  return out;
}

// Exports that no other file names. others: more code that can use them (tests, scripts, the server).
export function deadExports(src, others = {}) {
  const files = new Map(); // word -> how many files have it
  for (const t of Object.values({ ...src, ...others })) for (const w of new Set(withoutComments(t).match(/\w+/g))) files.set(w, (files.get(w) || 0) + 1);
  const out = [];
  for (const file of Object.keys(src)) {
    const code = withoutComments(src[file]);
    const names = [...code.matchAll(/^export (?:async )?(?:function\*?|const|let|class) (\w+)/gm)].map((m) => m[1]);
    for (const m of code.matchAll(/^export \{([^}]*)\}/gm)) names.push(...list(m[1]).map((x) => x.as));
    for (const n of names) if (files.get(n) < 2) out.push(`${file}: ${n}`);
  }
  return out;
}

export function problems(src, others) {
  return {
    files: tooLong(fileLines(src), FILE_LINES),
    functions: tooLong(functionLines(src), FUNCTION_LINES, LONG),
    cycles: cycles(src),
    unusedImports: unusedImports(src),
    deadExports: deadExports(src, others),
  };
}
export const appSources = () => readSources(['src']);
export const otherSources = () => readSources(['server', 'functions', 'scripts', 'test', 'e2e', 'bench']);

if (import.meta.main) {
  const src = appSources();
  for (const [what, rows] of [['files', fileLines(src)], ['functions', functionLines(src)]]) console.log(`${what}\n${rows.slice(0, 10).map((r) => `  ${String(r.lines).padStart(4)}  ${r.name}`).join('\n')}`);
  console.log(JSON.stringify(problems(src, otherSources()), null, 2));
}
