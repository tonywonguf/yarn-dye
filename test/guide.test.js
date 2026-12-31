// The Guide data and rules (src/guide.js).
import { describe, test, expect } from 'bun:test';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PARTS, QUICK_START, FACTS, HOWTOS, WORDS, HELP_TOPICS, EX, norm, guideTarget, domId, filterWords, groupWords, linkWords, helpNames, checkGuide } from '../src/guide.js';
import { EXPLAIN } from '../src/explain.js';
import { ROUTES } from '../src/route.js';

const root = join(import.meta.dir, '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const W = (id, more = {}) => ({ id, word: id.replace(/-/g, ' '), aka: [], body: ['x.'], pic: 'p', where: { href: '#/journal', label: 'j' }, seen: { file: 'f', text: 't' }, see: [], ...more });
const H = (id, more = {}) => ({ id, name: id, pic: { diagram: 'd' }, alt: 'a', steps: ['one.', 'two.'], open: { href: '#/', label: 'o' }, words: [], ...more });
const base = { parts: [{ id: 'what' }], howtos: [H('how-a')], words: [W('bin')], explain: { hex: { title: 'HEX' } }, topics: { hex: ['hex'] }, routes: ROUTES };

describe('odd inputs', () => {
  test('a number is text, not empty', () => {
    expect(norm(0)).toBe('0');
    expect(guideTarget(0)).toEqual({ kind: 'missing', id: '0' });
    expect(linkWords(0, [])).toEqual([{ text: '0' }]);
    expect(norm(null)).toBe('');
    expect(guideTarget(undefined)).toEqual({ kind: 'top', id: '' });
  });
});

describe('the real Guide data', () => {
  test('has no problem', () => {
    expect(checkGuide({ explain: EXPLAIN, routes: ROUTES })).toEqual([]);
  });
  test('every picture is drawn and every clip is on disk', async () => {
    const { PIC_NAMES } = await import('../src/ui/guide-pictures.jsx');
    const clips = readdirSync(join(root, 'public/guide')).filter((f) => f.endsWith('.webm')).map((f) => f.replace(/\.webm$/, ''));
    expect(checkGuide({ explain: EXPLAIN, routes: ROUTES, pics: PIC_NAMES, clips })).toEqual([]);
    expect(checkGuide({ explain: EXPLAIN, routes: ROUTES, pics: [], clips: [] }).length).toBeGreaterThan(0);
  });
  test('three parts, ten how-tos, a short list of words', () => {
    expect(PARTS.map((p) => p.id)).toEqual(['what', 'how', 'words']);
    expect(HOWTOS.length).toBe(10);
    expect(WORDS.length).toBeGreaterThanOrEqual(12);
    expect(WORDS.length).toBeLessThanOrEqual(20);
  });
  test('every word shows in the UI file that it names (a word cannot stay after the UI drops it)', () => {
    for (const w of WORDS) {
      const src = read(w.seen.file);
      if (!src.includes(w.seen.text)) throw new Error(`${w.id}: "${w.seen.text}" is not in ${w.seen.file}`);
    }
  });
  test('no word repeats a help (?) topic', () => {
    const help = helpNames(EXPLAIN);
    for (const w of WORDS) for (const n of [w.word, ...w.aka]) expect({ w: w.id, n, help: help.has(norm(n)) }).toEqual({ w: w.id, n, help: false });
  });
  test('every help topic of src/explain.js is in HELP_TOPICS, and no more', () => {
    expect(Object.keys(HELP_TOPICS).sort()).toEqual(Object.keys(EXPLAIN).sort());
  });
  test('colorway is a word, the styles are help topics', () => {
    const ids = WORDS.map((w) => w.id);
    expect(ids).toContain('colorway');
    for (const s of ['gradient', 'speckled', 'rgb', 'hex', 'depth-of-shade', 'white-card']) expect(ids).not.toContain(s);
    const help = helpNames(EXPLAIN);
    expect(help.has('colorway styles')).toBe(true);
    expect(help.has('gradient')).toBe(true);
    expect(help.has('colorway')).toBe(false);
  });
  test('the main words of the app are in the list', () => {
    for (const id of ['bin', 'journal', 'mix', 'colorway', 'my-colors', 'in-bins']) expect(guideTarget(id).kind).toBe('word');
  });
  test('each clip has its WebM, MP4 and still, each under 300 KB', () => {
    const clips = HOWTOS.filter((h) => h.pic.clip).map((h) => h.pic.clip);
    expect(clips.length).toBeGreaterThanOrEqual(3);
    for (const c of clips)
      for (const ext of ['webm', 'mp4', 'webp']) {
        const p = join(root, 'public/guide', `${c}.${ext}`);
        expect({ p, there: existsSync(p) }).toEqual({ p, there: true });
        expect(statSync(p).size).toBeLessThan(300 * 1024);
      }
  });
  test('example colors are hex', () => {
    for (const v of Object.values(EX)) expect(v).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe('the Guide opens only from a link that the user taps', () => {
  const files = (d) => readdirSync(join(root, d)).filter((f) => /\.(js|jsx)$/.test(f)).map((f) => `${d}/${f}`);
  // The guide button moved from the camera header to the profile.
  test('only the profile and the Guide itself link to #/guide', () => {
    const found = [...files('src'), ...files('src/actions'), ...files('src/ui')].filter((f) => read(f).includes('#/guide'));
    // src/guide.js and src/route.js name the address in rules and comments only (no link).
    expect(found.sort()).toEqual(['src/guide.js', 'src/route.js', 'src/ui/guide.jsx', 'src/ui/profile.jsx']);
    const links = (f) => (read(f).match(/href="#\/guide/g) || []).length;
    expect(links('src/ui/profile.jsx')).toBe(1);
    expect(links('src/ui/camera-screen.jsx')).toBe(0);
    expect(read('src/ui/recipe.jsx')).not.toContain('#/guide');
    expect(read('src/guide.js')).not.toMatch(/href=/);
    expect(read('src/route.js')).not.toMatch(/href=/);
  });
  test('no code sets the address to the Guide by itself', () => {
    for (const f of [...files('src'), ...files('src/actions'), ...files('src/ui')]) {
      const t = read(f);
      expect({ f, auto: /(location\.(hash|href)\s*=|location\.(assign|replace)\(|pushState\(|replaceState\()[^;\n]*guide/.test(t) }).toEqual({ f, auto: false });
    }
  });
  test('the link is a plain link in words on the profile; the camera has none', () => {
    expect(read('src/ui/profile.jsx')).toContain('Guide: pictures and words');
    expect(read('src/ui/camera-screen.jsx')).not.toContain('#/guide');
    expect(read('src/ui/recipe.jsx')).not.toContain('how it works');
  });
});

describe('norm', () => {
  test('lower case, no accents, hyphens and runs of space as one space', () => {
    expect(norm('  Semi-Solid ')).toBe('semi solid');
    expect(norm('Café  au_lait')).toBe('cafe au lait');
    expect(norm(null)).toBe('');
    expect(norm(undefined)).toBe('');
    expect(norm('ΔE')).toBe('δe');
  });
});

describe('guideTarget', () => {
  test('empty is the top', () => {
    expect(guideTarget('')).toEqual({ kind: 'top', id: '' });
    expect(guideTarget(undefined)).toEqual({ kind: 'top', id: '' });
    expect(guideTarget('  ')).toEqual({ kind: 'top', id: '' });
  });
  test('parts, how-tos and words', () => {
    expect(guideTarget('words')).toEqual({ kind: 'part', id: 'words' });
    expect(guideTarget('how-mix')).toEqual({ kind: 'how', id: 'how-mix' });
    expect(guideTarget('bin')).toEqual({ kind: 'word', id: 'bin' });
    expect(guideTarget('BIN')).toEqual({ kind: 'word', id: 'bin' });
    expect(guideTarget('my%2Dcolors')).toEqual({ kind: 'word', id: 'my-colors' });
  });
  test('unknown and bad escapes are missing, not an error', () => {
    expect(guideTarget('nothing-here')).toEqual({ kind: 'missing', id: 'nothing-here' });
    expect(guideTarget('%E0%A4%A')).toEqual({ kind: 'missing', id: '%e0%a4%a' });
  });
  test('a word and a how-to with one id: the how-to wins only when listed first', () => {
    const o = { parts: [], howtos: [{ id: 'x' }], words: [{ id: 'x' }] };
    expect(guideTarget('x', o).kind).toBe('how');
    expect(guideTarget('x', { ...o, howtos: [] }).kind).toBe('word');
  });
  test('dom id', () => {
    expect(domId('bin')).toBe('g-bin');
  });
});

describe('filterWords', () => {
  const ws = [
    W('bin', { aka: ['project bag'], body: ['Holds colors.'] }),
    W('in-bins', { word: 'in bins', aka: ['not in a bin yet'], body: ['How many.'] }),
    W('binder', { body: ['x.'] }),
    W('mix', { aka: ['bin style'], body: ['One skein.'] }),
    W('batch', { body: ['A pot from the bin.'] }),
  ];
  const ids = (q) => filterWords(ws, q).map((w) => w.id);
  test('empty search keeps all, in order', () => {
    expect(ids('')).toEqual(['bin', 'in-bins', 'binder', 'mix', 'batch']);
    expect(ids('   ')).toEqual(['bin', 'in-bins', 'binder', 'mix', 'batch']);
  });
  test('exact word, then start of word, then other names, then inside a word, then the text', () => {
    expect(ids('bin')).toEqual(['bin', 'binder', 'mix', 'in-bins', 'batch']);
  });
  test('other name exact and other name start count the same', () => {
    expect(ids('project')).toEqual(['bin']);
    expect(ids('project bag')).toEqual(['bin']);
  });
  test('inside a word', () => {
    expect(ids('nde')).toEqual(['binder']);
    expect(ids('style')).toEqual(['mix']);
  });
  test('text only, case and accents do not matter', () => {
    expect(ids('SKÉIN')).toEqual(['mix']);
    expect(ids('zzz')).toEqual([]);
  });
  test('ties go A to Z', () => {
    expect(filterWords([W('zeta', { body: ['q.'] }), W('alpha', { body: ['q.'] })], 'q').map((w) => w.id)).toEqual(['alpha', 'zeta']);
  });
  test('a word without other names or text still matches by name', () => {
    expect(filterWords([{ id: 'a', word: 'apple' }], 'app').map((w) => w.id)).toEqual(['a']);
    expect(filterWords([{ id: 'a', word: 'apple' }], 'zz')).toEqual([]);
  });
});

describe('groupWords', () => {
  test('A to Z by first letter', () => {
    const g = groupWords([W('mix'), W('bin'), W('batch'), W('journal')]);
    expect(g.map((x) => x.letter)).toEqual(['B', 'J', 'M']);
    expect(g[0].words.map((w) => w.id)).toEqual(['batch', 'bin']);
  });
  test('an empty word goes under #', () => {
    expect(groupWords([{ id: 'e', word: '' }])[0].letter).toBe('#');
  });
});

describe('linkWords', () => {
  const ws = [W('bin'), W('my-colors', { word: 'my colors' }), W('mix'), W('on-target', { word: 'on target', aka: ['off'] })];
  test('links each word once, the first time, whole words only', () => {
    expect(linkWords('Put a bin in a bin, not in bingo.', ws)).toEqual([{ text: 'Put a ' }, { text: 'bin', word: 'bin' }, { text: ' in a bin, not in bingo.' }]);
  });
  test('plural, case, and the longer name first', () => {
    expect(linkWords('Your Bins and My colors mix.', ws)).toEqual([
      { text: 'Your ' },
      { text: 'Bins', word: 'bin' },
      { text: ' and ' },
      { text: 'My colors', word: 'my-colors' },
      { text: ' ' },
      { text: 'mix', word: 'mix' },
      { text: '.' },
    ]);
  });
  test('other names are not linked: "turn it off" stays text', () => {
    expect(linkWords('Turn it off.', ws)).toEqual([{ text: 'Turn it off.' }]);
  });
  test('a used word is not linked again in the same card', () => {
    const used = new Set();
    linkWords('a bin', ws, used);
    expect(linkWords('the bin', ws, used)).toEqual([{ text: 'the bin' }]);
    expect(used.has('bin')).toBe(true);
  });
  test('word at the start and at the end, and no overlap', () => {
    expect(linkWords('bin', ws)).toEqual([{ text: 'bin', word: 'bin' }]);
    expect(linkWords('mix bin', ws)).toEqual([{ text: 'mix', word: 'mix' }, { text: ' ' }, { text: 'bin', word: 'bin' }]);
    const o = [W('a', { word: 'red yarn' }), W('b', { word: 'yarn ball' })];
    expect(linkWords('red yarn ball', o)).toEqual([{ text: 'red ' }, { text: 'yarn ball', word: 'b' }]);
  });
  test('a word right after a letter or digit is not a match; after a symbol it is', () => {
    expect(linkWords('cabin 2bin', ws)).toEqual([{ text: 'cabin 2bin' }]);
    expect(linkWords('(bin)', ws)).toEqual([{ text: '(' }, { text: 'bin', word: 'bin' }, { text: ')' }]);
  });
  test('a later whole match after a false one', () => {
    expect(linkWords('bins? no: binx bin', [W('bin')]).filter((s) => s.word).length).toBe(1);
    expect(linkWords('binx bin', [W('bin')])).toEqual([{ text: 'binx ' }, { text: 'bin', word: 'bin' }]);
  });
  test('empty text', () => {
    expect(linkWords('', ws)).toEqual([]);
    expect(linkWords(null, ws)).toEqual([]);
  });
});

describe('helpNames', () => {
  test('titles and other names, normalized', () => {
    const s = helpNames({ dos: { title: 'Depth of shade' }, x: { title: 'Light Check' } }, { dos: ['DOS', 'depth'] });
    expect([...s].sort()).toEqual(['depth', 'depth of shade', 'dos', 'light check']);
  });
});

describe('checkGuide finds each problem', () => {
  const run = (o) => checkGuide({ ...base, ...o });
  test('the base is clean', () => {
    expect(run({})).toEqual([]);
  });
  test('ids', () => {
    expect(run({ words: [W('bin'), W('bin')] })).toContain('duplicate id "bin"');
    expect(run({ parts: [{ id: 'bin' }] })).toContain('duplicate id "bin"');
    expect(run({ words: [W('Bin')] })).toContain('word id "Bin" is not lower-case words with hyphens');
    expect(run({ words: [W('a--b')] })[0]).toContain('not lower-case');
    expect(run({ words: [W('ab-')] })[0]).toContain('not lower-case');
    expect(run({ words: [W('how-bin')] })).toContain('word "how-bin" must not start with how-');
    expect(run({ howtos: [H('mix')] })).toContain('how-to "mix" must start with how-');
  });
  test('how-to rules', () => {
    expect(run({ howtos: [H('how-a', { pic: null })] })).toContain('how-to "how-a" has no picture');
    expect(run({ howtos: [H('how-a', { pic: {} })] })).toContain('how-to "how-a" has no picture');
    expect(run({ howtos: [H('how-a', { pic: { clip: 'c' } })] })).toEqual([]);
    expect(run({ howtos: [H('how-a', { alt: '' })] })).toContain('how-to "how-a" has no picture text');
    expect(run({ howtos: [H('how-a', { steps: ['one.'] })] })).toContain('how-to "how-a" needs 2 to 4 steps');
    expect(run({ howtos: [H('how-a', { steps: ['1', '2', '3', '4', '5'] })] })).toContain('how-to "how-a" needs 2 to 4 steps');
    expect(run({ howtos: [H('how-a', { steps: ['1', '2', '3', '4'] })] })).toEqual([]);
    expect(run({ howtos: [H('how-a', { steps: null })] })).toContain('how-to "how-a" needs 2 to 4 steps');
    expect(run({ howtos: [H('how-a', { open: { href: '#/nowhere' } })] })).toContain('how-to "how-a" opens an unknown screen');
    expect(run({ howtos: [H('how-a', { open: null })] })).toContain('how-to "how-a" opens an unknown screen');
    expect(run({ howtos: [H('how-a', { open: { href: 'journal' } })] })).toContain('how-to "how-a" opens an unknown screen');
    expect(run({ howtos: [H('how-a', { open: { href: '#/journal/colors' } })] })).toEqual([]);
    expect(run({ howtos: [H('how-a', { words: ['nope'] })] })).toContain('how-to "how-a" uses unknown word "nope"');
    expect(run({ howtos: [H('how-a', { words: ['bin'] })] })).toEqual([]);
    expect(run({ howtos: [H('how-a', { help: { topic: 'zzz' } })] })).toContain('how-to "how-a" points to unknown help topic "zzz"');
    expect(run({ howtos: [H('how-a', { help: { topic: 'hex' } })] })).toEqual([]);
  });
  test('pictures and clips that are not there', () => {
    expect(run({ pics: ['p'] })).toContain('how-to "how-a" diagram "d" is not drawn');
    expect(run({ pics: ['p', 'd'] })).toEqual([]);
    expect(run({ pics: ['d'] })).toContain('word "bin" picture "p" is not drawn');
    expect(run({ howtos: [H('how-a', { pic: { clip: 'c' } })], clips: [] })).toContain('how-to "how-a" clip "c" is missing');
    expect(run({ howtos: [H('how-a', { pic: { clip: 'c' } })], clips: ['c'] })).toEqual([]);
  });
  test('word rules', () => {
    expect(run({ words: [W('bin', { body: [] })] })).toContain('word "bin" needs 1 or 2 sentences of text');
    expect(run({ words: [W('bin', { body: ['a', 'b', 'c'] })] })).toContain('word "bin" needs 1 or 2 sentences of text');
    expect(run({ words: [W('bin', { body: ['a', 'b'] })] })).toEqual([]);
    expect(run({ words: [W('bin', { body: null })] })).toContain('word "bin" needs 1 or 2 sentences of text');
    expect(run({ words: [W('bin', { pic: '' })] })).toContain('word "bin" has no picture');
    expect(run({ words: [W('bin', { where: { href: '#/x' } })] })).toContain('word "bin" links to an unknown screen');
    expect(run({ words: [W('bin', { where: null })] })).toContain('word "bin" links to an unknown screen');
    expect(run({ words: [W('bin', { where: { href: '#/' } })] })).toEqual([]);
    expect(run({ words: [W('bin', { seen: { file: 'f' } })] })).toContain('word "bin" does not say where the UI shows it');
    expect(run({ words: [W('bin', { seen: { text: 't' } })] })).toContain('word "bin" does not say where the UI shows it');
    expect(run({ words: [W('bin', { seen: null })] })).toContain('word "bin" does not say where the UI shows it');
    expect(run({ words: [W('bin', { see: ['nope'] })] })).toContain('word "bin" sees bad word "nope"');
    expect(run({ words: [W('bin', { see: ['bin'] })] })).toContain('word "bin" sees bad word "bin"');
    expect(run({ words: [W('bin', { see: ['mix'] }), W('mix')] })).toEqual([]);
  });
  test('a word that a help button explains', () => {
    expect(run({ words: [W('hex')] })).toContain('word "hex" repeats the help topic "hex"');
    expect(run({ words: [W('bin', { aka: ['Hex'] })] })).toContain('word "bin" repeats the help topic "Hex"');
    expect(run({ words: [W('bin', { aka: ['HEX code'] })], topics: { hex: ['hex code'] } })).toContain('word "bin" repeats the help topic "HEX code"');
  });
  test('a new help topic must be listed', () => {
    expect(run({ explain: { hex: { title: 'HEX' }, rgb: { title: 'RGB' } } })).toContain('help topic "rgb" of src/explain.js is not in HELP_TOPICS');
  });
});

describe('quick start and true facts', () => {
  // The button is Get the recipe, and the color saves itself.
  test('three lines, the first is what the app does, one names Get the recipe', () => {
    expect(QUICK_START).toHaveLength(3);
    expect(QUICK_START[0]).toContain('dye recipe');
    expect(QUICK_START.some((l) => l.includes('“Get the recipe”'))).toBe(true);
    for (const l of QUICK_START) expect(l.length).toBeLessThan(120);
  });
  test('the catalog date matches the catalog, the privacy line is true', async () => {
    const { CATALOG_DATE } = await import('../src/catalog.js');
    expect(FACTS.catalogDate).toBe(CATALOG_DATE);
    expect(FACTS.private).toContain('The account is optional');
    expect(FACTS.private).not.toContain('No accounts');
  });
});
