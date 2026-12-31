import { expect, test, describe } from 'bun:test';
import { cleanColor, cleanColors, addColor, renameColor, removeColor, restoreColor, setTol, setNote, setAnchor, labOfHex, hexOfLab, hexOf, newColorId, nameKey, editDistance, closeNames, nameCheck, twins, setLink, endLink, linkOf, viewOf, usesOf, firstPartId, clampTol, cleanName, live, byId, NAME_MAX } from '../src/owncolor.js';
import { deltaE2000 } from '../src/color.js';
import { prng } from '../src/sketch.js';

const seq = (vals) => {
  let i = 0;
  return () => vals[i++ % vals.length];
};
const sea = { id: 'k-1-aaaaaa', name: 'Sea Glass', lab: [71.42, -18.3, 4.11], tol: 3, conf: 'high', note: '', createdAt: '2026-12-20T16:00:00.000Z' };

describe('saved color', () => {
  test('clean keeps the fields, rounds the anchor, limits the tolerance', () => {
    expect(cleanColor(sea)).toEqual(sea);
    const c = cleanColor({ ...sea, lab: [71.4249, -18.304, 4.105], tol: 9, conf: 'x', note: 'n'.repeat(600), name: '  Sea   Glass ' });
    expect(c.lab).toEqual([71.42, -18.3, 4.11]);
    expect(c.tol).toBe(5);
    expect(c.conf).toBe('typed');
    expect(c.note.length).toBe(500);
    expect(c.name).toBe('Sea Glass');
    expect(cleanColor({ ...sea, tol: 1 }).tol).toBe(1.5);
    expect(cleanColor({ ...sea, tol: 1.5 }).tol).toBe(1.5);
    expect(cleanColor({ ...sea, tol: 5 }).tol).toBe(5);
    expect(cleanColor({ ...sea, tol: 'x' }).tol).toBe(3);
    expect(cleanColor({ ...sea, tol: Infinity }).tol).toBe(3);
    expect(cleanColor({ ...sea, lab: [120, 0, 0] }).lab[0]).toBe(100);
    expect(cleanColor({ ...sea, lab: [-3, 0, 0] }).lab[0]).toBe(0);
    expect(cleanColor({ ...sea, gone: true }).gone).toBe(true);
    expect('gone' in cleanColor({ ...sea, gone: 'yes' })).toBe(false);
    expect(cleanColor({ ...sea, createdAt: 5 }).createdAt).toBe('');
    expect(cleanColor({ ...sea, note: 5 }).note).toBe('');
    for (const conf of ['high', 'medium', 'low', 'approximate', 'typed']) expect(cleanColor({ ...sea, conf }).conf).toBe(conf);
  });
  test('clean refuses bad items', () => {
    for (const bad of [null, 5, 'x', { ...sea, id: '' }, { ...sea, id: 'x'.repeat(81) }, { ...sea, id: 3 }, { ...sea, name: '  ' }, { ...sea, name: 7 }, { ...sea, lab: [1, 2] }, { ...sea, lab: [1, 2, NaN] }, { ...sea, lab: 'x' }, { ...sea, lab: [1, 2, '3'] }]) expect(cleanColor(bad)).toBe(null);
    expect(cleanColor({ ...sea, id: 'x'.repeat(80) }).id.length).toBe(80);
    expect(cleanColor({ ...sea, name: 'n'.repeat(70) }).name.length).toBe(NAME_MAX);
    expect(cleanColors([sea, null, { x: 1 }])).toEqual([sea]);
    expect(cleanColors('x')).toEqual([]);
  });
  test('unknown fields stay while the item fits (a later build can add a field)', () => {
    const c = cleanColor({ ...sea, later: { a: 1 }, big: 'x'.repeat(4000), small: 2, undef: undefined });
    expect(c.later).toEqual({ a: 1 });
    expect(c.small).toBe(2);
    expect('big' in c).toBe(false);
    expect('undef' in c).toBe(false);
    expect(JSON.stringify(c).length).toBeLessThan(3500);
  });
  test('largest legal color with escapes serializes under 3,500 characters', () => {
    const nasty = '"\\😀\n'.repeat(200);
    const c = cleanColor({ id: 'k-' + 'z'.repeat(78), name: nasty, lab: [99.99, -127.99, -127.99], tol: 4.99, conf: 'approximate', note: nasty, createdAt: '2026-12-20T16:00:00.000Z', gone: true, extra: nasty });
    expect(JSON.stringify(c).length).toBeLessThan(3500);
  });
  test('hex to lab (2 decimals) to hex is exact on a 17x17x17 grid and 20,000 random colors', () => {
    const h = (v) => v.toString(16).padStart(2, '0').toUpperCase();
    let bad = 0;
    for (let r = 0; r <= 255; r += 255 / 16) for (let g = 0; g <= 255; g += 255 / 16) for (let b = 0; b <= 255; b += 255 / 16) {
      const hex = '#' + h(Math.round(r)) + h(Math.round(g)) + h(Math.round(b));
      if (hexOfLab(labOfHex(hex)) !== hex) bad++;
    }
    const rnd = prng(7);
    for (let i = 0; i < 20000; i++) {
      const hex = '#' + [0, 0, 0].map(() => h(Math.floor(rnd() * 256))).join('');
      if (hexOfLab(labOfHex(hex)) !== hex) bad++;
    }
    expect(bad).toBe(0);
    expect(labOfHex('nope')).toBe(null);
  });
  test('ids have time and 6 random characters; two phones in one millisecond differ', () => {
    expect(newColorId(36 * 36, seq([0, 0.5, 0.99]))).toBe('k-100-0iz0iz');
    const a = newColorId(1000, prng(1));
    const b = newColorId(1000, prng(2));
    expect(a).not.toBe(b);
    expect(a).toMatch(/^k-rs-[0-9a-z]{6}$/);
  });
  test('add, rename, tolerance, note, anchor, remove and bring back', () => {
    const { colors, color } = addColor([], { name: 'Sea Glass', hex: '#9FD4C1', conf: 'high', now: Date.UTC(2026, 11, 20), rnd: prng(3) });
    expect(color.name).toBe('Sea Glass');
    expect(hexOf(color)).toBe('#9FD4C1');
    expect(color.conf).toBe('high');
    expect(color.tol).toBe(3);
    expect(color.createdAt).toBe('2026-12-20T00:00:00.000Z');
    expect(colors).toEqual([color]);
    expect(addColor(colors, { name: ' ', hex: '#000000' })).toEqual({ colors, color: null });
    const lab = addColor([], { name: 'L', lab: [50, 1, 2] }).color;
    expect(lab.lab).toEqual([50, 1, 2]);
    expect(lab.conf).toBe('typed');
    let cs = renameColor(colors, color.id, 'Seaglass');
    expect(cs[0].name).toBe('Seaglass');
    expect(renameColor(cs, color.id, '  ')).toBe(cs);
    expect(renameColor([...cs, sea], sea.id, 'Other')[0].name).toBe('Seaglass');
    cs = setTol(cs, color.id, 5);
    expect(cs[0].tol).toBe(5);
    cs = setNote(cs, color.id, 'two dips');
    expect(cs[0].note).toBe('two dips');
    cs = setAnchor(cs, color.id, [60, -10, 2], 'medium');
    expect(cs[0].lab).toEqual([60, -10, 2]);
    expect(cs[0].conf).toBe('medium');
    expect(setAnchor(cs, color.id, [61, 0, 0])[0].conf).toBe('medium');
    cs = removeColor(cs, color.id);
    expect(cs[0].gone).toBe(true);
    expect(live(cs)).toEqual([]);
    expect(byId(cs, color.id).name).toBe('Seaglass');
    expect(byId(cs, 'nope')).toBe(null);
    cs = restoreColor(cs, color.id);
    expect('gone' in cs[0]).toBe(false);
    expect(live(cs)).toHaveLength(1);
    expect(clampTol(2)).toBe(2);
    expect(cleanName(5)).toBe('');
  });
});

describe('names', () => {
  test('name key', () => {
    expect(nameKey('  Sea-Glass! ')).toBe('sea glass');
    expect(nameKey('Crème  Brûlée')).toBe('creme brulee');
    expect(nameKey('ＳＥＡ')).toBe('sea');
    expect(nameKey('Rot 2')).toBe('rot 2');
    expect(nameKey(null)).toBe('');
  });
  test('edit distance with swaps', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('abcd', 'abdc')).toBe(1);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('abc', '')).toBe(3);
    expect(editDistance('same', 'same')).toBe(0);
    expect(editDistance('ca', 'abc')).toBe(3);
  });
  test('close names: word order, spaces, 1 edit for 6 or less, 2 for longer', () => {
    expect(closeNames('sea glass', 'glass sea')).toBe(true);
    expect(closeNames('sea glass', 'seaglass')).toBe(true);
    expect(closeNames('rose', 'rise')).toBe(true);
    expect(closeNames('rose', 'rice')).toBe(false);
    expect(closeNames('abcdef', 'abcdxy')).toBe(false);
    expect(closeNames('abcdefg', 'abcdexy')).toBe(true);
    expect(closeNames('abcdefg', 'abcdxyz')).toBe(false);
    expect(closeNames('abc', 'abc')).toBe(false);
    expect(closeNames('', 'abc')).toBe(false);
  });
  test('near-duplicate table', () => {
    const gone = { ...sea, id: 'k-2', name: 'Moss', gone: true };
    const cs = [sea, gone, { ...sea, id: 'k-3', name: 'Ochre', lab: [70, 10, 60], tol: 2 }];
    expect(nameCheck('sea  glass', cs).same).toBe(sea);
    expect(nameCheck('Sea Glass', cs, { except: sea.id }).same).toBe(null);
    expect(nameCheck('moss', cs).back).toBe(gone);
    expect(nameCheck('moss', cs).same).toBe(null);
    expect(nameCheck('Seaglass', cs).close).toBe(sea);
    expect(nameCheck('Mosss', cs).close).toBe(null);
    expect(nameCheck('', cs)).toEqual({ same: null, back: null, close: null, near: null });
    const near = nameCheck('New', cs, { lab: [71, -18, 4], dist: deltaE2000 });
    expect(near.near).toBe(sea);
    expect(nameCheck('New', cs, { lab: [70.5, 10, 60], dist: deltaE2000 }).near.id).toBe('k-3');
    expect(nameCheck('New', cs, { lab: [20, 0, 0], dist: deltaE2000 }).near).toBe(null);
    expect(nameCheck('New', [gone], { lab: gone.lab, dist: deltaE2000 }).near).toBe(null);
    // the nearest of two that are both inside their tolerance
    const two = [{ ...sea, id: 'a', lab: [50, 0, 0] }, { ...sea, id: 'b', lab: [51, 0, 0] }];
    expect(nameCheck('x', two, { lab: [50.9, 0, 0], dist: deltaE2000 }).near.id).toBe('b');
    expect(nameCheck('x', two, { lab: [50.1, 0, 0], dist: deltaE2000 }).near.id).toBe('a');
    // d equal to the tolerance is not inside
    expect(nameCheck('x', [{ ...sea, lab: [50, 0, 0], tol: 2 }], { lab: [52, 0, 0], dist: () => 2 }).near).toBe(null);
  });
  test('twins: two live colors with one name', () => {
    const b = { ...sea, id: 'k-9', name: 'sea glass' };
    expect(twins([sea, b], sea)).toEqual([b]);
    expect(twins([sea, { ...b, gone: true }], sea)).toEqual([]);
    expect(twins([sea], sea)).toEqual([]);
  });
});

describe('links and viewOf', () => {
  const solid = { id: 'e1', name: 'teal green', hex: '#9FD4C1', colorway: { style: 'solid', parts: [{ id: 'q7', hex: '#9FD4C1', dos: 1, share: 100 }] } };
  test('the link of a solid goes on its first part, not always p1', () => {
    expect(firstPartId(solid)).toBe('q7');
    expect(firstPartId({ id: 'x', hex: '#112233' })).toBe('p1');
  });
  test('valid only while the part has the hex of the link; same hex again is valid again', () => {
    let e = setLink(solid, 'q7', sea.id, '#9fd4c1');
    expect(e.links.q7).toEqual({ id: sea.id, hex: '#9FD4C1' });
    expect(linkOf(e, { id: 'q7', hex: '#9fd4c1' })).toEqual(e.links.q7);
    expect(linkOf(e, { id: 'q7', hex: '#000000' })).toBe(null);
    expect(linkOf(e, { id: 'zz', hex: '#9FD4C1' })).toBe(null);
    expect(linkOf({ ...e, links: { q7: { id: 5, hex: '#9FD4C1' } } }, { id: 'q7', hex: '#9FD4C1' })).toBe(null);
    expect(linkOf({ ...e, links: { q7: { id: 'k', hex: 5 } } }, { id: 'q7', hex: '#9FD4C1' })).toBe(null);
    expect(linkOf({ ...e, links: [] }, { id: 'q7', hex: '#9FD4C1' })).toBe(null);
    e = endLink(e, 'q7');
    expect('links' in e).toBe(false);
    const two = setLink(setLink(solid, 'q7', 'a', '#111111'), 'q8', 'b', '#222222');
    expect(Object.keys(endLink(two, 'q7').links)).toEqual(['q8']);
  });
  test('viewOf: name and anchor of a valid link, else the entry', () => {
    const anchorHex = hexOf(sea);
    const e = setLink(solid, 'q7', sea.id, '#9FD4C1');
    let v = viewOf(e, [sea]);
    expect(v.name).toBe('Sea Glass');
    expect(v.color).toBe(sea);
    expect(v.hex).toBe(anchorHex);
    expect(v.cw.parts[0].hex).toBe(anchorHex);
    expect(v.cw.parts[0].colorName).toBe('Sea Glass');
    // the color is not on the phone yet: the stored name shows
    v = viewOf(e, []);
    expect(v.name).toBe('teal green');
    expect(v.hex).toBe('#9FD4C1');
    expect(v.color).toBe(null);
    // the hex of the part changed: no link
    const changed = { ...e, hex: '#000000', colorway: { style: 'solid', parts: [{ id: 'q7', hex: '#000000', dos: 1, share: 100 }] } };
    expect(viewOf(changed, [sea]).name).toBe('teal green');
    // a removed color still resolves its name
    expect(viewOf(e, [{ ...sea, gone: true }]).name).toBe('Sea Glass');
    // no entry name: empty string
    expect(viewOf({ id: 'z', hex: '#123456' }, []).name).toBe('');
    expect(viewOf({ id: 'z', hex: '#123456' }, []).hex).toBe('#123456');
    expect(viewOf(null, null).name).toBe('');
  });
  test('viewOf: a multi-color entry keeps its own name and resolves each linked part', () => {
    const cw = { style: 'kettle', parts: [{ id: 'a', hex: '#112233', dos: 1, share: 50 }, { id: 'b', hex: '#9FD4C1', dos: 2, share: 50 }] };
    const e = setLink({ id: 'm', name: 'Harbor', hex: '#112233', colorway: cw }, 'b', sea.id, '#9FD4C1');
    const v = viewOf(e, [sea]);
    expect(v.name).toBe('Harbor');
    expect(v.color).toBe(null);
    expect(v.hex).toBe('#112233');
    expect(v.cw.parts[1].hex).toBe(hexOf(sea));
    expect(v.cw.parts[1].dos).toBe(2);
    expect(v.cw.parts[0].hex).toBe('#112233');
    expect(usesOf([e, solid], sea.id)).toEqual([e]);
    expect(usesOf([e], 'other')).toEqual([]);
    // first part linked on a multi-color entry: still its own name
    const e2 = setLink({ ...e, links: undefined }, 'a', sea.id, '#112233');
    expect(viewOf(e2, [sea]).name).toBe('Harbor');
  });
});

// Mutation gaps.
import { cleanColor as cc, closeNames as cn, nameCheck as nc, viewOf as vo } from '../src/owncolor.js';
test('mutation gaps: a 1-character id, empty names, nameCheck without a distance, the first of two equal colors', () => {
  expect(cc({ id: 'k', name: 'x', lab: [50, 0, 0] })).not.toBe(null);
  expect(cn('', 'a')).toBe(false);
  expect(cn('a', '')).toBe(false);
  const twinsList = [
    { id: 'k-a', name: 'One', lab: [50, 0, 0], tol: 3, createdAt: '' },
    { id: 'k-b', name: 'Two', lab: [50, 0, 0], tol: 3, createdAt: '' },
  ];
  expect(nc('New', twinsList, { lab: [50, 0, 0] }).near).toBe(null);
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  expect(nc('New', twinsList, { lab: [50, 0, 0], dist: d }).near.id).toBe('k-a');
});
test('mutation gaps: a one-part colorway of any style is a solid; the hex comes from the part when the entry has none', () => {
  const colors = [{ id: 'k-1', name: 'Sea Glass', lab: [80, -20, 5], tol: 3, createdAt: '' }];
  const e = { id: 'e', name: 'generic', colorway: { style: 'kettle', parts: [{ id: 'q', hex: '#9FD4C1', dos: 1, share: 100 }] }, links: { q: { id: 'k-1', hex: '#9FD4C1' } } };
  expect(vo(e, colors).color.id).toBe('k-1');
  expect(vo(e, colors).name).toBe('Sea Glass');
  const noHex = { id: 'f', name: 'x', colorway: { style: 'kettle', parts: [{ id: 'p', hex: '#112233', dos: 1, share: 50 }, { id: 'r', hex: '#445566', dos: 1, share: 50 }] } };
  expect(vo(noHex, []).hex).toBe('#112233');
});
