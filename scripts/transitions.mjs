#!/usr/bin/env bun
// Inventory of every transition in the app (FEEL.md section 12):
// sheets, dialogs, toasts, folds and changes of screen, each with the code that starts it.
// It reads src/ui and src/actions by text, so it needs no build. The frame harness (e2e/frames) must have
// a scenario for each id; test/transitions.test.js fails when one is missing.
//
//   bun scripts/transitions.mjs            write docs/transitions.json and docs/transitions.md
//   bun scripts/transitions.mjs --check    exit 1 when the two files are stale
//   bun scripts/transitions.mjs --json     print the inventory
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['src/actions', 'src/ui'];

// The source files, as { file, lines }.
export function readSources(root = ROOT) {
  return DIRS.filter((d) => existsSync(join(root, d))).flatMap((d) =>
    readdirSync(join(root, d))
      .filter((f) => /\.(jsx|js)$/.test(f))
      .sort()
      .map((f) => ({ file: `${d}/${f}`, lines: readFileSync(join(root, d, f), 'utf8').split('\n') })),
  );
}

// The JSX tag that starts on line i, up to its closing '>' at depth 0 (max 40 lines).
export function tagText(lines, i) {
  let s = '';
  let depth = 0;
  for (let k = i; k < Math.min(lines.length, i + 40); k++) {
    const l = lines[k];
    for (let c = k === i ? l.indexOf('<') : 0; c < l.length; c++) {
      const ch = l[c];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      s += ch;
      if (ch === '>' && depth === 0) return s;
    }
    s += '\n';
  }
  return s;
}

// The value of a JSX prop: name="x" gives x, name={expr} gives expr.
export function prop(tag, name) {
  const q = new RegExp(`\\s${name}=("([^"]*)"|\\{)`).exec(tag);
  if (!q) return null;
  if (q[2] !== undefined) return q[2];
  let depth = 1;
  let i = q.index + q[0].length;
  const start = i;
  for (; i < tag.length && depth; i++) {
    if (tag[i] === '{') depth++;
    else if (tag[i] === '}') depth--;
  }
  return tag.slice(start, i - 1).trim();
}

// What a person sees on the control on line i: aria-label, else data-testid, else the first text.
export function labelAt(lines, i) {
  const near = lines.slice(Math.max(0, i - 1), i + 4).join(' ');
  const here = lines[i];
  const a = /aria-label=(?:"([^"]+)"|\{[^}]*?'([^']+)')/.exec(here) || /aria-label="([^"]+)"/.exec(near);
  if (a) return a[1] || a[2];
  const t = /data-testid="([^"]+)"/.exec(here);
  if (t) return t[1];
  // Plain words after a tag end; code such as `setX(true)}>` has brackets and does not match.
  const txt = />\s*([A-Za-z][A-Za-z ,.'’:?!-]{1,40}?)\s*(?:<|\{|$)/.exec(lines.slice(i, i + 4).join(' '));
  return txt ? txt[1].trim() : '';
}

const where = (file, i) => `${file}:${i + 1}`;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// The state that an open={...} expression reads: { v: 'sheet', kind: 'style' } or { v: 'naming' }.
export function openState(expr) {
  if (!expr) return null;
  const kinds = [...expr.matchAll(/kind === '([a-z-]+)'/g)].map((m) => m[1]);
  const v = /^!*\(?\s*!*([a-zA-Z_][\w]*)/.exec(expr);
  return v ? { v: v[1], kinds } : null;
}

// Every call that makes `state` truthy: setX(true|{...}|value), for the kinds when given.
// Only the file of the sheet is searched: state names repeat across screens.
export function setters(sources, state, onlyFile) {
  if (!state) return [];
  const setter = 'set' + state.v[0].toUpperCase() + state.v.slice(1);
  const out = [];
  for (const { file, lines } of sources) {
    if (onlyFile && file !== onlyFile) continue;
    lines.forEach((l, i) => {
      const re = new RegExp(`\\b${setter}\\((?!null|false|\\(|\\s*\\))`, 'g');
      if (!re.test(l)) return;
      if (state.kinds.length && !state.kinds.some((k) => l.includes(`kind: '${k}'`))) return;
      if (/const \[/.test(l)) return;
      out.push({ at: where(file, i), label: labelAt(lines, i) });
    });
  }
  return out;
}

// The files that can open a sheet when its state comes in as a prop: the file that owns the state and renders
// the component (fn), and each file with no state of that name. A file with its own state of that name does not count.
export function openers(sources, state, fn) {
  const owns = (s) => s.lines.some((l) => l.includes(`const [${state.v}, `));
  return sources.filter((s) => !owns(s) || s.lines.some((l) => l.includes(`<${fn} `)));
}

// Components that take an `open` prop and render a <Sheet> with it, also through another
// wrapper (ColorNameSheet renders NameSheet): name -> defining file.
export function sheetWrappers(sources) {
  const map = {};
  for (let grew = true; grew; ) {
    grew = false;
    for (const { file, lines } of sources) {
      let fn = null;
      lines.forEach((l) => {
        const f = /^(?:export )?function ([A-Z]\w*)\((\{[^}]*\bopen\b)?/.exec(l);
        if (f) fn = f[2] ? f[1] : null;
        if (!fn || fn === 'Sheet' || map[fn]) return;
        for (const m of l.matchAll(/<([A-Z]\w*)\b/g)) {
          if (m[1] === 'Sheet' || (map[m[1]] && m[1] !== fn)) {
            map[fn] = file;
            grew = true;
            return;
          }
        }
      });
    }
  }
  return map;
}

export function inventory(sources = readSources()) {
  const items = [];
  const add = (x) => items.push(x);
  const wrappers = sheetWrappers(sources);
  const wrapperNames = Object.keys(wrappers);
  for (const { file, lines } of sources) {
    let fn = null; // the component or hook that holds line i
    lines.forEach((l, i) => {
      const fnHead = /^(?:export )?function (\w+)\(/.exec(l);
      if (fnHead) fn = fnHead[1];
      // 1. A sheet: <Sheet id=...> used directly, or a wrapper used with open={...}.
      const m = [...l.matchAll(/<([A-Z]\w*)\b/g)].find((x) => x[1] === 'Sheet' || wrapperNames.includes(x[1]));
      if (m && !/function /.test(l)) {
        const name = m[1];
        const tag = tagText(lines, i);
        const openExpr = prop(tag, 'open');
        // A sheet inside a wrapper that passes its own open prop on: the uses of the wrapper are listed instead.
        if (wrappers[fn] === file && openExpr && /^!*open$/.test(openExpr)) return;
        const st = openState(openExpr);
        const id = prop(tag, 'id') || prop(tag, 'fieldId');
        const key = name === 'Sheet' ? `sheet:${id || slug(file + i)}` : `sheet:${name}${st && st.kinds.length ? ':' + st.kinds.join('+') : ''}@${file.split('/').pop().replace(/\..*/, '')}`;
        const passedIn = st && lines.some((x) => x.startsWith(`export function ${fn}(`) && new RegExp(`\\b${st.v}\\b`).test(x));
        let triggers = passedIn ? setters(openers(sources, st, fn), st) : setters(sources, st, file);
        if (id === 'explain-h') triggers = explainTriggers(sources);
        add({ id: key, kind: 'sheet', component: name, at: where(file, i), open: openExpr, triggers });
        return;
      }
      // 2. A native dialog that is not a sheet (the full photo viewer).
      if (/<dialog\b/.test(l) && !/sheet-dlg/.test(tagText(lines, i))) {
        const tag = tagText(lines, i);
        const comp = fn;
        const uses = [];
        for (const s2 of sources) s2.lines.forEach((l2, k) => new RegExp(`<${comp}\\b`).test(l2) && uses.push({ at: where(s2.file, k), label: `${comp} in ${s2.file.split('/').pop()}` }));
        add({ id: `dialog:${prop(tag, 'class') || slug(file)}`, kind: 'dialog', component: comp, at: where(file, i), open: 'showModal()', triggers: uses });
      }
      // 3. A fold (a part that opens in place): aria-expanded with aria-controls.
      const f = /aria-controls="([^"]+)"/.exec(l);
      if (f && /aria-expanded/.test(l)) {
        const k = `fold:${f[1]}`;
        const prev = items.find((x) => x.id === k);
        const t = { at: where(file, i), label: labelAt(lines, i) };
        if (prev) prev.triggers.push(t);
        else add({ id: k, kind: 'fold', component: 'fold', at: where(file, i), open: 'aria-expanded', triggers: [t] });
      }
      // 3b. The shared fold: <More id="x"> or <More id={'lot-' + b.id}> (one item for each lot: fold:lot).
      if (/<More\b/.test(l)) {
        const tag = tagText(lines, i);
        const id = prop(tag, 'id') || '';
        const key = /^'([a-z-]*?)-?' \+/.exec(id);
        add({ id: `fold:${key ? key[1] : id}`, kind: 'fold', component: 'More', at: where(file, i), open: 'aria-expanded', triggers: [{ at: where(file, i), label: prop(tag, 'label') || '' }] });
      }
      // 4. A toast.
      const t = /setToast\(\s*\{\s*text:\s*(?:'([^']*)'|`([^`]*)`|(\w+))/.exec(l) || (/setToast\(\s*$/.test(l) && /text:\s*(?:'([^']*)'|`([^`]*)`)/.exec(lines[i + 1] || ''));
      if (t) {
        // One Toast component shows every message, so all messages are one transition with many triggers.
        const text = (t[1] || t[2] || t[3] || '').slice(0, 48);
        add({ id: 'toast', kind: 'toast', component: 'Toast', at: 'src/ui/components.jsx', open: 'setToast', triggers: [{ at: where(file, i), label: text }] });
      }
    });
  }
  for (const r of routes(sources)) add(r);
  // Join same-id items (a toast text used twice), keep all triggers.
  const byId = new Map();
  for (const x of items) {
    const p = byId.get(x.id);
    if (p) p.triggers.push(...x.triggers.filter((t) => !p.triggers.some((q) => q.at === t.at)));
    else byId.set(x.id, x);
  }
  return [...byId.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
}

// Each explain(key) call opens the one explainer sheet of its screen.
function explainTriggers(sources) {
  const out = [];
  for (const { file, lines } of sources) {
    lines.forEach((l, i) => {
      const m = /explain\('([a-z]+)'/.exec(l);
      if (m) out.push({ at: where(file, i), label: `${m[1]}: ${labelAt(lines, i)}` });
    });
  }
  return out;
}

// Changes of screen: one item per route name, with each link, go() or done() that leads there.
export function routes(sources) {
  const by = new Map();
  for (const { file, lines } of sources) {
    lines.forEach((l, i) => {
      for (const m of l.matchAll(/(?:href=|go\(|done\(|hash = )\{?\s*[`'"]#\/([a-z]*)/g)) {
        const name = m[1] || 'camera';
        if (!by.has(name)) by.set(name, { id: `route:${name}`, kind: 'route', component: 'route', at: where(file, i), open: `#/${name}`, triggers: [] });
        by.get(name).triggers.push({ at: where(file, i), label: labelAt(lines, i) });
      }
    });
  }
  return [...by.values()];
}

export function markdown(items) {
  const rows = items.map((x) => `| ${x.id} | ${x.kind} | ${x.at} | ${x.triggers.length} | ${x.triggers.slice(0, 3).map((t) => `${t.label || '?'} (${t.at})`.replace(/\|/g, '/')).join('<br>')}${x.triggers.length > 3 ? '<br>...' : ''} |`);
  const counts = Object.entries(items.reduce((c, x) => ((c[x.kind] = (c[x.kind] || 0) + 1), c), {}))
    .map(([k, n]) => `${n} ${k}`)
    .join(', ');
  return `# Transitions

Made by \`bun scripts/transitions.mjs\`. Do not edit by hand. The frame harness (\`e2e/frames\`) has one scenario for each id, and \`test/transitions.test.js\` fails when one is missing.

Count: ${items.length} (${counts}).

| Id | Kind | Code | Triggers | First triggers |
|---|---|---|---|---|
${rows.join('\n')}
`;
}

if (import.meta.main) {
  const items = inventory();
  const json = JSON.stringify(items, null, 1) + '\n';
  const md = markdown(items);
  const jp = join(ROOT, 'docs/transitions.json');
  const mp = join(ROOT, 'docs/transitions.md');
  if (process.argv.includes('--json')) console.log(json);
  else if (process.argv.includes('--check')) {
    const ok = existsSync(jp) && readFileSync(jp, 'utf8') === json && existsSync(mp) && readFileSync(mp, 'utf8') === md;
    if (!ok) {
      console.error('docs/transitions.* is stale: run bun scripts/transitions.mjs');
      process.exit(1);
    }
    console.log(`transitions: ${items.length} items, up to date`);
  } else {
    writeFileSync(jp, json);
    writeFileSync(mp, md);
    console.log(`transitions: wrote ${items.length} items to docs/transitions.json and docs/transitions.md`);
  }
}
