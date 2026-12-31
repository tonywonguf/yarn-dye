// Component tests for the hand-drawn icon set (src/icon-paths.js, src/ui/components.jsx Doodle and Icon).
import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { GRID, ICONS, ICON_PX, iconPaths, pathParts, strokeFor } from '../src/icon-paths.js';
import { EXTRA, SPARE } from '../src/icon-extra.js';
import { Doodle, Icon } from '../src/ui/components.jsx';

const ALL = { ...ICONS, ...EXTRA, ...SPARE };
const nums = (d) =>
  d
    .replace(/^\*/, '')
    .match(/-?\d*\.?\d+/g)
    .map(Number);
const kids = (v) => [].concat(v.props.children).flat().filter(Boolean);

describe('strokeFor', () => {
  test('keeps the rendered line at ICON_PX at every size', () => {
    expect(ICON_PX).toBe(2.4);
    expect(strokeFor(48)).toBe(2.4);
    expect(strokeFor(24)).toBe(4.8);
    expect(strokeFor(28)).toBe(4.11);
    expect(strokeFor(24, 2)).toBe(4);
    for (const s of [18, 22, 26, 30, 40]) expect((strokeFor(s) * s) / GRID).toBeCloseTo(ICON_PX, 1);
  });
  test('falls back to the set stroke for a missing or bad size', () => {
    expect(strokeFor(0)).toBe(3.4);
    expect(strokeFor(-5)).toBe(3.4);
    expect(strokeFor(undefined)).toBe(3.4);
    expect(strokeFor(NaN)).toBe(3.4);
  });
});

describe('iconPaths and pathParts', () => {
  test('a known name gives its paths, an unknown or inherited name gives none', () => {
    expect(iconPaths(ICONS, 'x')).toBe(ICONS.x);
    expect(iconPaths(ICONS, 'nope')).toEqual([]);
    expect(iconPaths(ICONS, 'toString')).toEqual([]);
    expect(iconPaths(ICONS, '__proto__')).toEqual([]);
  });
  test('a * path is filled only when the icon is filled', () => {
    expect(pathParts('*M 1 2', true)).toEqual({ d: 'M 1 2', fill: true });
    expect(pathParts('*M 1 2', false)).toEqual({ d: 'M 1 2', fill: false });
    expect(pathParts('M 1 2', true)).toEqual({ d: 'M 1 2', fill: false });
  });
});

describe('the drawings follow the style guide', () => {
  test('every path uses only M, C, L, l and Z, and starts with M', () => {
    for (const [name, paths] of Object.entries(ALL)) {
      expect(paths.length, name).toBeGreaterThan(0);
      for (const p of paths) {
        const d = p.replace(/^\*/, '');
        expect(d.startsWith('M '), name).toBe(true);
        expect(/^[MCLlZ0-9 .,\-]+$/.test(d), `${name}: ${d}`).toBe(true);
        expect(/[AaQqSsTtHhVv]/.test(d), name).toBe(false);
      }
    }
  });
  test('every point stays inside the 48 grid with the set margin (6 to 44)', () => {
    for (const [name, paths] of Object.entries(ALL)) {
      // dot paths end in "l .01 0": relative, so skip those two numbers
      for (const p of paths)
        for (const v of nums(p.replace(/ l \.01 0$/, ''))) {
          expect(v, name).toBeGreaterThanOrEqual(6);
          expect(v, name).toBeLessThanOrEqual(44);
        }
    }
  });
  test('the 10 test icons are new: not in the free set', () => {
    expect(Object.keys(EXTRA).length).toBe(10);
    const freeList = readFileSync(new URL('../docs/doodle-icons-free-names.txt', import.meta.url), 'utf8').split('\n');
    for (const n of Object.keys(EXTRA)) {
      expect(freeList.includes(n), n).toBe(false);
    }
  });
  test('the app does not import the test icons', () => {
    const ui = readdirSync(new URL('../src/ui/', import.meta.url)).filter((f) => /\.jsx?$/.test(f)).map((f) => readFileSync(new URL('../src/ui/' + f, import.meta.url), 'utf8'));
    expect(ui.some((s) => s.includes('icon-extra'))).toBe(false);
  });
});

describe('Doodle', () => {
  // The first path is the box of the icon with no ink: without it Safari draws nothing for a flat icon.
  const ink = (v) => kids(v).slice(1);
  test('each icon starts with an empty box of the full size', () => {
    const [box] = kids(Doodle({ name: 'minus' }));
    expect([box.props.d, box.props.stroke, box.props.fill]).toEqual(['M0 0h48v48H0z', 'none', undefined]);
  });
  test('renders currentColor strokes, the boil filter, round ends and no accessible name', () => {
    const v = Doodle({ name: 'camera', size: 40 });
    expect(v.type).toBe('svg');
    expect(v.props.viewBox).toBe('0 0 48 48');
    expect(v.props.width).toBe(40);
    expect(v.props.height).toBe(40);
    expect(v.props.stroke).toBe('currentColor');
    expect(v.props.fill).toBe('none');
    expect(v.props['stroke-width']).toBe(strokeFor(40));
    expect(v.props['stroke-linecap']).toBe('round');
    expect(v.props['stroke-linejoin']).toBe('round');
    expect(v.props['aria-hidden']).toBe('true');
    expect(v.props.focusable).toBe('false');
    expect(v.props.style).toBe('filter:url(#boil)');
    expect(v.props.class).toBe('ic');
    const paths = ink(v);
    expect(paths.length).toBe(ICONS.camera.length);
    expect(paths.map((p) => p.props.d)).toEqual(ICONS.camera);
    expect(paths.every((p) => p.props.fill === undefined)).toBe(true);
  });
  test('defaults to 24 px; a filled save fills with the stroke color', () => {
    expect(Doodle({ name: 'x' }).props.width).toBe(24);
    const on = ink(Doodle({ name: 'save', filled: true, color: '#123456' }));
    expect(on[0].props.fill).toBe('#123456');
    expect(on[0].props.d.startsWith('M ')).toBe(true);
    expect(ink(Doodle({ name: 'save' }))[0].props.fill).toBe(undefined);
  });
  test('an unknown name renders an empty svg', () => {
    expect(ink(Doodle({ name: 'nope' }))).toEqual([]);
  });
  test('every Icon helper draws a known icon at a size that reads (18 px or more)', () => {
    for (const [k, f] of Object.entries(Icon)) {
      const v = f();
      expect(v.type, k).toBe(Doodle);
      expect(ICONS[v.props.name], k).toBeDefined();
      expect(v.props.size ?? 24, k).toBeGreaterThanOrEqual(18);
    }
    expect(Icon.save(true).props.filled).toBe(true);
    expect(Icon.camera('#2b2a33').props.color).toBe('#2b2a33');
    expect(Icon.plus(22).props.size).toBe(22);
  });
});
