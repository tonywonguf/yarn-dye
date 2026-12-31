// Component tests for the transition inventory (scripts/transitions.mjs).
// Small source files made by hand check each part; the last tests check the real app: the docs are current and
// the frame harness has a scenario for each transition.
import { test, expect, describe as group } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { tagText, prop, labelAt, openers, openState, setters, sheetWrappers, inventory, routes, markdown, readSources } from '../scripts/transitions.mjs';
import { SCENARIOS } from '../e2e/frames/scenarios.mjs';

const src = (file, text) => ({ file: `src/ui/${file}`, lines: Array.isArray(text) ? text : text.split('\n') });

group('parts', () => {
  test('tagText reads one JSX tag over lines, with braces', () => {
    const lines = ['  <Sheet id="a" open={x > 1 && y}', '    onClose={() => set(null)}>', '  <p>body</p>'];
    expect(tagText(lines, 0)).toBe('<Sheet id="a" open={x > 1 && y}\n    onClose={() => set(null)}>');
  });

  test('prop reads a string or an expression with nested braces; a missing prop is null', () => {
    const tag = '<Sheet id="about-h" open={sheet?.kind === \'move\' && f({ a: 1 })} title="Move">';
    expect(prop(tag, 'id')).toBe('about-h');
    expect(prop(tag, 'open')).toBe("sheet?.kind === 'move' && f({ a: 1 })");
    expect(prop(tag, 'onClose')).toBeNull();
    expect(prop('<X data-id="1">', 'id')).toBeNull();
  });

  test('labelAt: aria-label, then data-testid, then plain text', () => {
    expect(labelAt(['<button aria-label="Close about" onClick={x}>'], 0)).toBe('Close about');
    expect(labelAt(["<button aria-label={on ? 'Hide' : 'Show'}>"], 0)).toBe('Hide');
    expect(labelAt(['<button data-testid="me-btn" onClick={go}>'], 0)).toBe('me-btn');
    expect(labelAt(['<button onClick={() => setOpen(true)}>', '  New bin', '</button>'], 0)).toBe('New bin');
    expect(labelAt(['setOpen(true);'], 0)).toBe('');
  });

  test('openState reads the state and the kinds', () => {
    expect(openState("sheet?.kind === 'style' || sheet?.kind === 'move'")).toEqual({ v: 'sheet', kinds: ['style', 'move'] });
    expect(openState('!!naming')).toEqual({ v: 'naming', kinds: [] });
    expect(openState(null)).toBeNull();
  });

  test('setters finds the calls that open, by kind, in one file only', () => {
    const a = src('a.jsx', ["const [sheet, setSheet] = useState(null);", "<button onClick={() => setSheet({ kind: 'move' })}>Move</button>", "<button onClick={() => setSheet({ kind: 'style' })}>Style</button>", 'setSheet(null);', 'setSheet(false);']);
    const b = src('b.jsx', ["<button onClick={() => setSheet({ kind: 'move' })}>Other</button>"]);
    expect(setters([a, b], { v: 'sheet', kinds: ['move'] }, 'src/ui/a.jsx')).toEqual([{ at: 'src/ui/a.jsx:2', label: 'Move' }]);
    expect(setters([a, b], { v: 'sheet', kinds: [] }, 'src/ui/a.jsx').map((s) => s.at)).toEqual(['src/ui/a.jsx:2', 'src/ui/a.jsx:3']);
    expect(setters([a, b], null)).toEqual([]);
  });

  test('openers: the owner of the state that renders the sheet, and files with no such state; not a file with its own state of that name', () => {
    const owner = src('main.jsx', ['const [naming, setNaming] = useState(null);', '<NamingSheet naming={naming} />']);
    const other = src('colors.jsx', ['const [naming, setNaming] = useState(false);', 'setNaming(true)']);
    const act = src('actions.js', ['setNaming({ rename: c });']);
    const all = [owner, other, act];
    expect(openers(all, { v: 'naming', kinds: [] }, 'NamingSheet').map((s) => s.file)).toEqual(['src/ui/main.jsx', 'src/ui/actions.js']);
  });

  test('sheetWrappers finds components with an open prop that render a Sheet, also through another wrapper', () => {
    const k = src('kit.jsx', ['export function NameSheet({ open, title }) {', '  return <Sheet open={open} title={title} />;', '}', 'function Plain({ x }) {', '  return <Sheet open={x} />;', '}']);
    const c = src('colors.jsx', ['function ColorNameSheet({ open, color }) {', '  return <NameSheet open={open} />;', '}']);
    expect(sheetWrappers([k, c])).toEqual({ NameSheet: 'src/ui/kit.jsx', ColorNameSheet: 'src/ui/colors.jsx' });
  });

  test('routes lists each route name with its links', () => {
    const a = src('a.jsx', ['<a href="#/journal">Journal</a>', "go('#/recipe/' + hex)", '<a href="#/">Camera</a>', '<a href="#/journal/colors">Colors</a>', "nav.done('#/shelf/yarn')"]);
    const r = routes([a]);
    expect(r.map((x) => [x.id, x.triggers.length])).toEqual([
      ['route:journal', 2],
      ['route:recipe', 1],
      ['route:camera', 1],
      ['route:shelf', 1],
    ]);
  });

  test('inventory: a sheet, a wrapper use, a dialog, a fold and toasts', () => {
    const k = src('kit.jsx', ['export function NameSheet({ open, title }) {', '  return <Sheet open={open} title={title} />;', '}']);
    const j = src('journal.jsx', [
      'function Journal() {',
      '  const [naming, setNaming] = useState(false);',
      '  <button onClick={() => setNaming(true)}>New bin</button>',
      '  <NameSheet open={naming} title="New bin" />',
      '  <Sheet id="about-h" open={about} title="About" />',
      "  <button aria-expanded={o} aria-controls=\"meta\" onClick={t}>Color data</button>",
      '  <More id="extra" label="more about it">',
      "  <More id={'lot-' + b.id} label=\"lot options\">",
      "  setToast({ text: 'Saved' });",
      "  setToast({ text: 'Saved' });",
      '  setToast(',
      "    { text: 'Removed' });",
      '}',
      'function Viewer() {',
      '  return <dialog class="viewer" ref={r} />;',
      '}',
      'function Page() { return <Viewer />; }',
    ]);
    const items = inventory([k, j]);
    expect(items.map((x) => x.id)).toEqual(['dialog:viewer', 'fold:extra', 'fold:lot', 'fold:meta', 'sheet:about-h', 'sheet:NameSheet@journal', 'toast']);
    const by = Object.fromEntries(items.map((x) => [x.id, x]));
    expect(by['sheet:NameSheet@journal'].triggers).toEqual([{ at: 'src/ui/journal.jsx:3', label: 'New bin' }]);
    expect(by['dialog:viewer'].triggers.map((t) => t.at)).toEqual(['src/ui/journal.jsx:17']);
    expect(by['fold:meta'].triggers).toEqual([{ at: 'src/ui/journal.jsx:6', label: 'Color data' }]);
    expect(by['fold:extra'].triggers).toEqual([{ at: 'src/ui/journal.jsx:7', label: 'more about it' }]);
    expect(by['fold:lot'].component).toBe('More');
    expect(by.toast.triggers.map((t) => t.label)).toEqual(['Saved', 'Saved', 'Removed']);
    expect(markdown(items)).toContain('Count: 7 (1 dialog, 3 fold, 2 sheet, 1 toast).');
  });
});

group('the app', () => {
  const items = inventory(readSources());
  const ids = new Set(items.map((x) => x.id));
  const covered = new Set(SCENARIOS.flatMap((s) => s.ids));

  test('docs/transitions.json and docs/transitions.md are current', () => {
    expect(execFileSync('bun', ['scripts/transitions.mjs', '--check'], { encoding: 'utf8' })).toContain('up to date');
  });

  test('the frame harness has a scenario for each transition', () => {
    expect([...ids].filter((id) => !covered.has(id))).toEqual([]);
  });

  test('each scenario names transitions that exist', () => {
    expect([...covered].filter((id) => !ids.has(id))).toEqual([]);
  });

  test('each transition has a trigger', () => {
    expect(items.filter((x) => !x.triggers.length).map((x) => x.id)).toEqual([]);
  });

  test('each skipped scenario says why, and is not the only cover of a sheet', () => {
    for (const s of SCENARIOS.filter((x) => x.skip)) {
      expect(typeof s.skip).toBe('string');
      expect(s.kind).not.toBe('sheet');
    }
  });
});
