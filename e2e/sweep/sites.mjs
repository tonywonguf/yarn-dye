// The site of each handler in the code: file, line and name of every on...={} and href in the
// .jsx files. The sweep counts how many of them it used, so the number of controls that exist comes from the code.
//   bun scripts/build.mjs --sites    a build for the sweep only: each handler tells window.__sites when it runs
import { readFileSync, readdirSync } from 'node:fs';

// The end of the {...} that starts at `i`, past strings, templates, comments and inner brackets.
export function braceEnd(s, i) {
  for (let d = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'") {
      // A quote in the text of an element (don't) is not a string: a string ends on its line.
      const m = new RegExp(`^${c}(?:\\\\.|[^\\\\\\n${c}])*${c}`).exec(s.slice(i, i + 400));
      if (m) i += m[0].length - 1;
    } else if (c === '`') {
      for (i++; s[i] !== '`'; i++) {
        if (s[i] === '\\') i++;
        else if (s[i] === '$' && s[i + 1] === '{') i = braceEnd(s, i + 1);
      }
    } else if (c === '/' && s[i + 1] === '*') i = s.indexOf('*/', i) + 1;
    else if (c === '/' && s[i + 1] === '/' && s[i - 1] !== ':') i = s.indexOf('\n', i);
    else if (c === '{') d++;
    else if (c === '}' && --d === 0) return i;
  }
  throw new Error('no end of {');
}

// The code with each handler wrapped, and its sites: [{ id: 'x.jsx:12 onClick', kind: 'onClick' | 'href' }].
// Two handlers with one name on one line get a number.
export function rewrite(src, file) {
  const sites = [];
  const seen = {};
  const site = (at, kind) => {
    const base = `${file}:${src.slice(0, at).split('\n').length} ${kind}`;
    seen[base] = (seen[base] || 0) + 1;
    const id = seen[base] > 1 ? `${base} ${seen[base]}` : base;
    sites.push({ id, kind });
    return id;
  };
  const inComment = (i) => /^\s*(\/\/|\*)/.test(src.slice(src.lastIndexOf('\n', i) + 1, i + 1));
  const edits = [...src.matchAll(/(?<=\s)(on[A-Z]\w*|href)=(?=[{"])/g)].filter((m) => !inComment(m.index)).flatMap((m) => {
    const id = site(m.index, m[1]);
    const from = m.index + m[0].length;
    if (m[1] === 'href') return [[m.index, `data-site="${id}" `]];
    return [[from + 1, `globalThis.__site(${JSON.stringify(id)}, (`], [braceEnd(src, from), '))']];
  });
  // From the last one to the first one, so the places of the others stay right.
  let code = src;
  for (const [i, t] of edits.sort((a, b) => b[0] - a[0])) code = code.slice(0, i) + t + code.slice(i);
  return { code, sites };
}

const UI = new URL('../../src/ui/', import.meta.url).pathname;
export const allSites = (dir = UI) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.jsx'))
    .sort()
    .flatMap((f) => rewrite(readFileSync(dir + f, 'utf8'), f).sites);

// Runs before the app: a handler marks its site when it runs. One function keeps one wrapper, so an effect that
// depends on it does not run again.
export const RUNTIME = `(() => {
  const used = (globalThis.__sites = new Set());
  const made = new WeakMap();
  globalThis.__site = (id, f) => {
    if (typeof f !== 'function') return f;
    let by = made.get(f);
    if (!by) made.set(f, (by = new Map()));
    if (!by.has(id)) {
      const w = function (...a) { used.add(id); return f.apply(this, a); };
      w.site = f.site || id; // through a shared component, the place that gave the handler
      by.set(id, w);
    }
    return by.get(id);
  };
  addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[data-site]'); if (a) used.add(a.dataset.site); }, true);
})();`;

// The plugin for Bun.build.
export const plugin = {
  name: 'sites',
  setup(b) {
    b.onLoad({ filter: /src\/ui\/[\w-]+\.jsx$/ }, ({ path }) => ({ contents: rewrite(readFileSync(path, 'utf8'), path.split('/').pop()).code, loader: 'jsx' }));
  },
};
