// Component tests for ScreenHeader (src/ui/components.jsx, DESIGN.md "Layout grid")
// and a source check that no screen places the avatar outside it.
import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { ScreenHeader, toastLift, toastLiftAll } from '../src/ui/components.jsx';
import { appCss } from './app-css.js';

const kids = (v) => [].concat(v?.props?.children ?? []).filter((c) => c && typeof c === 'object');
const cls = (v) => v?.props?.class || '';
const slot = (v, name) => kids(v).find((c) => cls(c) === name);
const slots = (v) => kids(v).map(cls);
const ME = { type: 'button', props: { class: 'me-btn' } };

describe('ScreenHeader', () => {
  test('a root header: title, action and avatar slots in order, sub below, no lead', () => {
    const v = ScreenHeader({ size: 'root', title: 'my dye shelf', sub: '9 jars', avatar: ME, action: { type: 'a', props: {} } });
    expect(v.type).toBe('header');
    expect(cls(v)).toBe('hdr hdr--root');
    expect(v.props['data-testid']).toBe('screen-header');
    expect(slots(v)).toEqual(['hdr-title', 'hdr-action', 'hdr-avatar', 'hdr-sub']);
    const h1 = kids(slot(v, 'hdr-title'))[0];
    expect(h1.type).toBe('h1');
    expect(h1.props.children).toBe('my dye shelf');
    expect(slot(v, 'hdr-avatar').props.children).toBe(ME);
    const p = kids(slot(v, 'hdr-sub')).find((c) => c.type === 'p');
    expect(p.props.children).toBe('9 jars');
  });

  test('a back link makes the lead slot and the has-lead grid', () => {
    const onClick = () => {};
    const v = ScreenHeader({ back: { href: '#/shelf', label: 'Back to shelf', seed: 'b2', onClick }, title: 'add a dye', avatar: ME });
    expect(cls(v)).toBe('hdr hdr--sub has-lead');
    expect(slots(v)).toEqual(['hdr-lead', 'hdr-title', 'hdr-avatar']);
    const a = kids(slot(v, 'hdr-lead'))[0];
    expect(a.props.href).toBe('#/shelf');
    expect(a.props['aria-label']).toBe('Back to shelf');
    expect(a.props.seed).toBe('b2');
    expect(a.props.onClick).toBe(onClick);
    expect(a.props.as).toBe('a');
  });

  test('the avatar slot is always there, also empty (profile), so the title never moves', () => {
    const v = ScreenHeader({ back: { href: '#/', label: 'Back' }, title: 'your profile' });
    expect(slots(v)).toEqual(['hdr-lead', 'hdr-title', 'hdr-avatar']);
    expect(slot(v, 'hdr-avatar').props.children).toBeUndefined();
    expect(kids(slot(v, 'hdr-lead'))[0].props.seed).toBe('back');
  });

  test('brand replaces the h1; no sub row without sub or crumbs; sub 0 still shows', () => {
    const brand = { type: 'div', props: { class: 'brand' } };
    const v = ScreenHeader({ size: 'brand', brand, avatar: ME });
    expect(cls(v)).toBe('hdr hdr--brand');
    expect(kids(slot(v, 'hdr-title'))[0]).toBe(brand);
    expect(slot(v, 'hdr-sub')).toBeUndefined();
    const z = ScreenHeader({ title: 't', sub: 0 });
    expect(kids(slot(z, 'hdr-sub')).length + [].concat(slot(z, 'hdr-sub').props.children).filter((c) => c === 0).length).toBeGreaterThan(0);
  });

  test('crumbs alone make the sub row, above the count line', () => {
    const crumbs = { type: 'nav', props: { class: 'crumbs' } };
    const v = ScreenHeader({ size: 'root', title: 'socks', crumbs, sub: '2 colors' });
    const s = kids(slot(v, 'hdr-sub'));
    expect(s[0]).toBe(crumbs);
    expect(s[1].type).toBe('p');
    const only = ScreenHeader({ title: 'x', crumbs });
    expect(kids(slot(only, 'hdr-sub'))).toEqual([crumbs]);
  });
});

test('no stray text renders: the only text is the title and the sub', () => {
  const texts = (v, out = []) => {
    for (const c of [].concat(v?.props?.children ?? [])) {
      if (typeof c === 'string' || typeof c === 'number') out.push(c);
      else if (c && typeof c === 'object') texts(c, out);
    }
    return out;
  };
  const crumbs = { type: 'nav', props: { class: 'crumbs' } };
  const brand = { type: 'div', props: { class: 'brand' } };
  const full = ScreenHeader({ size: 'root', back: { href: '#/', label: 'Back' }, title: 'T', action: { type: 'a', props: {} }, avatar: ME, crumbs, sub: 'S' });
  expect(texts(full)).toEqual(['T', 'S']);
  expect(texts(ScreenHeader({ size: 'brand', brand, avatar: ME }))).toEqual([]);
  // The back icon is the only thing in the back link.
  const a = kids(slot(full, 'hdr-lead'))[0];
  expect([].concat(a.props.children).length).toBe(1);
});

describe('every screen uses ScreenHeader for the avatar', () => {
  const dir = new URL('../src/ui/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.jsx'));
  const src = Object.fromEntries(files.map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]));

  test('the avatar is never a direct child in JSX, only the avatar prop of ScreenHeader', () => {
    for (const [f, s] of Object.entries(src)) {
      expect({ f, hits: s.match(/>\s*\{me\}|\{me\}\s*</g) }).toEqual({ f, hits: null });
      expect({ f, hits: s.match(/<MeButton/g)?.length ?? 0 }).toEqual({ f, hits: f === 'main.jsx' ? 1 : 0 });
    }
  });

  test('every screen starts with a ScreenHeader, and the old header classes are gone', () => {
    let screens = 0;
    for (const [f, s] of Object.entries(src)) {
      for (const m of s.matchAll(/<main class="screen[^"]*"([^>]*)>\s*([\s\S]{0,40})/g)) {
        screens++;
        // The loading screen (aria-busy) holds the header row with a header-sized skeleton.
        const want = m[1].includes('aria-busy') ? '<div class="skel hdr-skel"' : '<ScreenHeader';
        expect({ f, next: m[2].trimStart().slice(0, want.length) }).toEqual({ f, next: want });
      }
      expect({ f, old: s.match(/class="(top|top-end|title-block|top-spacer)"/g) }).toEqual({ f, old: null });
    }
    expect(screens).toBeGreaterThanOrEqual(9);
  });

  test('the CSS has no old header rules', () => {
    const css = appCss;
    expect(css.match(/^\.(top|top-end|title-block|top-spacer)\b/gm)).toBeNull();
  });
});

test('the toast goes up only when it is on the same place as the row of buttons', () => {
  const toast = { top: 500, bottom: 560 };
  expect(toastLift(toast, { top: 502, bottom: 574 })).toBe(70); // 58 up to the row, and a gap of 12
  expect(toastLift(toast, { top: 502, bottom: 574 }, 0)).toBe(58);
  expect(toastLift(toast, { top: 400, bottom: 472 })).toBe(0); // the row is higher
  expect(toastLift(toast, { top: 600, bottom: 672 })).toBe(0); // the row is lower
  expect(toastLift(toast, { top: 560, bottom: 632 })).toBe(0); // they touch
  expect(toastLift(toast, { top: 440, bottom: 500 })).toBe(0);
  expect(toastLift(toast, null)).toBe(0);
});

test('the toast goes up over each row that it covers, from the lowest row up', () => {
  const toast = { top: 500, bottom: 560 };
  const save = { top: 520, bottom: 572 };
  const more = { top: 440, bottom: 484 };
  expect(toastLiftAll(toast, [])).toBe(0);
  expect(toastLiftAll(toast, [save])).toBe(52);
  expect(toastLiftAll(toast, [more])).toBe(0); // the row is higher
  expect(toastLiftAll(toast, [more, save])).toBe(132); // over "save" it is on "more", so it goes over that too
  expect(toastLiftAll(toast, [save, more])).toBe(132);
  const rows = [more, save];
  toastLiftAll(toast, rows);
  expect(rows).toEqual([more, save]);
});
