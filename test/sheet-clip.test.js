// the sheet dialog must clip, not scroll (iPhone band of sheet text).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { appCss } from './app-css.js';

const sheet = readFileSync(new URL('../src/ui/sheet.jsx', import.meta.url), 'utf8');
const rule = appCss.match(/\n\.sheet-clip \{([^}]*)\}/)[1];

describe('sheet dialog box', () => {
  test('clips with overflow: clip after the hidden fallback', () => {
    expect(rule).toMatch(/overflow: hidden; overflow: clip;/);
  });
  test('the panel sits in the clip box, which resets its own scroll (backup without clip)', () => {
    expect(sheet).toMatch(/<div class="sheet-clip" onScroll=\{\(e\) => e\.target === e\.currentTarget && \(e\.currentTarget\.scrollTop = 0\)\}>\s*<div ref=\{panel\} class="sheet-panel">/);
  });
});
