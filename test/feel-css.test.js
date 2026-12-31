import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { appCss } from './app-css.js';

// FEEL.md static rules for the style sheets: C1, C3, C6, P1, P3, N7.
// A small block walker: each declaration is reported with its selector and the at-rules around it.

export function walk(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  const stack = [];
  let buf = '';
  for (const ch of src) {
    if (ch === '{') {
      stack.push(buf.trim());
      buf = '';
    } else if (ch === '}') {
      flush(buf, stack, out);
      buf = '';
      stack.pop();
    } else if (ch === ';') {
      flush(buf, stack, out);
      buf = '';
    } else buf += ch;
  }
  return out;
}

function flush(text, stack, out) {
  const t = text.trim();
  const i = t.indexOf(':');
  if (!t || i < 0 || !stack.length) return;
  const selector = stack[stack.length - 1];
  if (selector.startsWith('@')) return;
  out.push({ selector, at: stack.slice(0, -1), prop: t.slice(0, i).trim(), value: t.slice(i + 1).trim() });
}

const APP = walk(appCss);
const TOKENS = walk(readFileSync(new URL('../src/ui/tokens.css', import.meta.url), 'utf8'));
const ALL = [...TOKENS, ...APP];
const sels = (d) => d.selector.split(',').map((s) => s.trim());
const inReduce = (d) => d.at.some((a) => a.includes('prefers-reduced-motion'));

// Properties that a transition names, for each comma part.
export const transitionProps = (value) => {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim().split(/\s+/)[0]).filter(Boolean);
};

describe('walker', () => {
  test('finds selector, at-rules, property and value', () => {
    const d = walk('@media (x) { .a, .b:active { transform: scale(1); color: red } } .c { opacity: 0 }');
    expect(d).toEqual([
      { selector: '.a, .b:active', at: ['@media (x)'], prop: 'transform', value: 'scale(1)' },
      { selector: '.a, .b:active', at: ['@media (x)'], prop: 'color', value: 'red' },
      { selector: '.c', at: [], prop: 'opacity', value: '0' },
    ]);
  });
  test('ignores comments and declarations of at-rules', () => {
    expect(walk('/* .x { opacity: 1 } */ @font-face { font-family: a } .y { top: 0 }')).toEqual([{ selector: '.y', at: [], prop: 'top', value: '0' }]);
  });
  test('transitionProps splits on commas outside brackets', () => {
    expect(transitionProps('transform 1s cubic-bezier(0, 0, 1, 1), opacity 2s')).toEqual(['transform', 'opacity']);
    expect(transitionProps('none')).toEqual(['none']);
    expect(transitionProps('opacity var(--a, var(--b)) var(--c), transform 1s')).toEqual(['opacity', 'transform']);
  });
});

describe('FEEL.md C6: only transform and opacity animate', () => {
  const transitions = APP.filter((d) => d.prop === 'transition' || d.prop === 'transition-property');
  test('the sheet sees many transitions (the walker works on the real file)', () => {
    expect(transitions.length).toBeGreaterThan(20);
  });
  test('no transition names a property other than transform or opacity', () => {
    const bad = transitions.filter((d) => !inReduce(d)).flatMap((d) => transitionProps(d.value).filter((p) => !['transform', 'opacity', 'none'].includes(p)).map((p) => `${d.selector}: ${p}`));
    expect(bad).toEqual([]);
  });
  test('no transition: all', () => {
    expect(transitions.filter((d) => /(^|[\s,])all\b/.test(d.value)).map((d) => d.selector)).toEqual([]);
  });
});

describe('FEEL.md P1: pressed states use the press tokens', () => {
  test('tokens hold the values of FEEL.md', () => {
    const v = Object.fromEntries(TOKENS.filter((d) => d.prop.startsWith('--press-')).map((d) => [d.prop, d.value]));
    expect(v).toEqual({ '--press-sm': '0.95', '--press-md': '0.97', '--press-lg': '0.98', '--press-shutter': '0.9' });
  });
  const pressed = APP.filter((d) => d.prop === 'transform' && sels(d).some((s) => s.includes(':active')));
  test('there are pressed rules', () => {
    expect(pressed.length).toBeGreaterThan(8);
  });
  test('a pressed rule is scale(var(--press-*)) only, or none (reduced motion is not a pressed rule here)', () => {
    const bad = pressed.filter((d) => !/^scale\(var\(--press-(sm|md|lg|shutter)\)\)$/.test(d.value) && d.value !== 'none').map((d) => `${d.selector}: ${d.value}`);
    expect(bad).toEqual([]);
  });
  test('every pressable with a pressed scale uses the press class curve, not a bounce', () => {
    // The base rule of each pressed selector (the selector without :active) must not use --spring.
    const bases = new Set(pressed.flatMap((d) => sels(d).filter((s) => s.includes(':active')).map((s) => s.replace(':active', ''))));
    const bad = APP.filter((d) => d.prop === 'transition' && sels(d).some((s) => bases.has(s)) && d.value.includes('var(--spring)')).map((d) => d.selector);
    expect(bad).toEqual([]);
  });
});

describe('FEEL.md P3: hover only for a fine pointer', () => {
  test('every :hover rule sits inside @media (hover: hover) and (pointer: fine)', () => {
    const bad = APP.filter((d) => d.selector.includes(':hover') && !d.at.some((a) => a.includes('(hover: hover)') && a.includes('(pointer: fine)'))).map((d) => d.selector);
    expect(bad).toEqual([]);
  });
});

describe('FEEL.md N7: will-change only while an element moves', () => {
  const ALLOW = new Set(['.viewer-img', '.drag-ghost', '.loupe.on']);
  test('will-change only on the allowlist (open photo viewer, drag ghost, the loupe while shown)', () => {
    const bad = APP.filter((d) => d.prop === 'will-change').flatMap(sels).filter((s) => !ALLOW.has(s));
    expect(bad).toEqual([]);
  });
  test('the camera result sheet, the toast and the hidden loupe have no will-change', () => {
    const wc = APP.filter((d) => d.prop === 'will-change').flatMap(sels);
    for (const s of ['.sheet', '.toast', '.loupe']) expect(wc).not.toContain(s);
  });
});

describe('FEEL.md C1: overshoot only for things the user threw or dropped', () => {
  // The last row of the table in FEEL.md section 3: drop in a bin, swipe row settle, picker fold and knobs, toast enter, drag ghost.
  const ALLOW = [/^\.bin-card\.(drop-target|got-drop)$/, /^\.swipe-body$/, /^\.yp-(fold|knot-in|ball)$/, /^\.toast$/, /^\.drag-ghost/, /^\.finder \.marks \.mk\.settle$/];
  test('var(--spring) appears only in allowed selectors', () => {
    const bad = APP.filter((d) => /var\(--spring\)/.test(d.value)).flatMap(sels).filter((s) => !ALLOW.some((r) => r.test(s)));
    expect(bad).toEqual([]);
  });
  test('components invent no curve: no raw cubic-bezier() or linear() in app.css', () => {
    const bad = APP.filter((d) => /cubic-bezier\(|linear\(/.test(d.value)).map((d) => `${d.selector}: ${d.prop}`);
    expect(bad).toEqual([]);
  });
});

describe('FEEL.md C3: linear() only behind @supports', () => {
  test('each linear() token sits inside @supports (animation-timing-function: linear(0, 1))', () => {
    const lin = ALL.filter((d) => /linear\(/.test(d.value));
    expect(lin.length).toBeGreaterThanOrEqual(2);
    expect(lin.filter((d) => !d.at.some((a) => a.replace(/\s+/g, ' ').includes('@supports (animation-timing-function: linear(0, 1))'))).map((d) => d.prop)).toEqual([]);
  });
  test('outside @supports the spring tokens fall back to plain curves', () => {
    const base = (p) => TOKENS.find((d) => d.prop === p && !d.at.some((a) => a.startsWith('@supports')))?.value;
    expect(base('--spring')).toBe('var(--ease-out)');
    expect(base('--spring-crit')).toBe('var(--ease-drawer)');
  });
});
