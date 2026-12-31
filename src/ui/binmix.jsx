// The mix of a bin (logic in src/binmix.js). One pinned card at the top of
// a bin with a style: the skein in that style, one row per linked color (share, depth, reorder,
// remove), the whole-skein recipe, and the add color sheet.
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { parseHex, rgbToLab } from '../color.js';
import { chooseMix } from '../mix.js';
import { stockG, dyeG, isTrace, parseAmount } from '../format.js';
import { announce } from '../live.js';
import { STYLES, MAX_PARTS, MAX_DOS, styleOf } from '../colorway.js';
import { binPlans, addChoices, binStyle } from '../binmix.js';
import { viewOf, hexOf } from '../owncolor.js';
import { Btn, Icon, Sketch, OwnMark } from './components.jsx';
import { Chip, InfoBtn, Jar, Skein } from './kit.jsx';
import { Sheet } from './sheet.jsx';
import { TextInput, useDraft } from './text-fields.jsx';
import { ColorwaySwatch, colorMark } from './colorway.jsx';
import { useReorder } from './use-reorder.js';
import { jarName } from './result.jsx';

// The style chips of the new bin sheet and of bin options. No hint text.
export function StyleChips({ value, onPick, id = 'bin-style' }) {
  return (
    <div class="field">
      <span class="k muted" id={id + '-k'}>
        style
      </span>
      <div class="cw-styles" role="group" aria-labelledby={id + '-k'} data-testid="style-chips">
        {STYLES.map((s) => (
          <Chip key={s.id} seed={id + s.id} pressed={value === s.id} onClick={() => onPick(s.id)} data-testid={'bin-style-' + s.id}>
            {s.name}
          </Chip>
        ))}
      </div>
    </div>
  );
}

// A number field that commits on blur, on Enter or when it goes away, so clearing it to type a new value does not jump.
function NumField({ id, label, unit, value, onCommit, max = Infinity }) {
  const draft = useDraft(
    String(value),
    (t) => {
      const n = parseAmount(t);
      if (n !== null && n > 0 && n !== value) onCommit(Math.min(max, n));
    },
    0,
  );
  return (
    <div class="field">
      <div class="field-k">
        <label for={id}>{label}</label>
      </div>
      <Sketch class="box" seed={id}>
        <TextInput id={id} inputMode="decimal" {...draft} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), draft.onBlur())} />
        <span class="unit">{unit}</span>
      </Sketch>
    </div>
  );
}

const entryHref = (e) => `#/recipe/${e.hex.slice(1)}?j=${encodeURIComponent(e.id)}`;
const fmtG = (g) => `${Math.round(g * 10) / 10} g`;

// bin: the folder. actions: src/actions/mix.js. onAdd(): open the add sheet; onReplace(partId).
export function BinMixCard({ bin, journal, colors, recipes, work, shelf, explain, actions, onAdd, onReplace }) {
  const list = useRef(null);
  const focusNext = useRef(null);
  const style = binStyle(bin);
  const st = styleOf(style);
  const { cw, plans, parts, scaled } = useMemo(() => binPlans(bin, journal, colors, recipes, work), [bin, journal, colors, recipes, work]);
  const byId = useMemo(() => new Map(plans.map((p) => [p.id, { ...p, jars: chooseMix(p.rec, rgbToLab(parseHex(p.part.hex)), shelf, p.pick) }])), [plans, shelf]);
  const nameOf = (p) => (byId.get(p.id) ? byId.get(p.id).name : 'a color');
  const ids = parts.map((p) => p.id);
  const move = (from, to, keyboard) => {
    const t = Math.max(0, Math.min(parts.length - 1, to));
    if (t === from) return;
    if (keyboard) focusNext.current = `[data-part="${parts[from].id}"] .cw-grip`;
    announce(`${nameOf(parts[from])} moved to place ${t + 1} of ${parts.length}`);
    actions.move(bin.id, parts[from].id, t);
  };
  const drag = useReorder(list, ids, (a, b) => move(a, b, false));
  const remove = (i) => {
    const next = parts[i + 1] || parts[i - 1];
    focusNext.current = next ? `[data-part="${next.id}"] .cw-x` : '[data-testid="mix-add"]';
    actions.remove(bin.id, parts[i].id);
  };
  useLayoutEffect(() => {
    const sel = focusNext.current;
    focusNext.current = null;
    if (sel && list.current) (list.current.parentElement.querySelector(sel) || null)?.focus({ preventScroll: true });
  }, [ids.join('|')]);

  if (!parts.length) {
    return (
      <Sketch class="card cw-card mix-card mix-empty" seed={'mix' + bin.id} radius="lg" data-soft data-testid="mix-card" data-empty="true">
        <div class="mix-empty-art" aria-hidden="true">
          <Skein hex="var(--paper-2)" height={96} />
        </div>
        <h2>start the mix</h2>
        <p class="note">
          {bin.name} is {st.name}. Add its colors here.
        </p>
        <Btn kind="primary" class="block" onClick={() => actions.sample(bin.id)} data-testid="mix-sample">
          {Icon.camera('currentColor')} sample a color
        </Btn>
        <Btn seed="mix-mine" class="block" onClick={onAdd} data-testid="mix-add">
          add from my colors
        </Btn>
      </Sketch>
    );
  }
  const okCount = plans.length;
  return (
    <Sketch class="card cw-card mix-card" seed={'mix' + bin.id} radius="lg" data-soft data-testid="mix-card">
      <div class="cw-head">
        <h2>the mix</h2>
        <span class="note" data-testid="mix-style">
          {st.name}
        </span>
        <InfoBtn label="What are colorway styles?" onClick={() => explain('colorway', st.name)} />
      </div>
      {cw ? <ColorwaySwatch cw={cw} /> : null}
      {okCount < st.min && <p class="note" data-testid="mix-more">Add one more color.</p>}
      {scaled && (
        <p class="note" data-testid="mix-scaled">
          {okCount ? `The recipe uses the ${okCount === 1 ? 'color' : `${okCount} colors`} still in this bin, with the shares scaled to 100%.` : 'No color of this mix is in this bin now.'}
        </p>
      )}
      <ol class="cw-parts" data-soft ref={list} aria-label={`Colors in the mix of ${bin.name}`}>
        {parts.map((p, i) => {
          const pl = byId.get(p.id);
          const name = nameOf(p);
          const grip = (
            <button
              type="button"
              class="cw-grip"
              aria-label={`Move ${name}. Arrow keys move it up or down.`}
              onPointerDown={(e) => drag.down(e, i)}
              onPointerMove={drag.move}
              onPointerUp={drag.up}
              onPointerCancel={drag.cancel}
              onLostPointerCapture={drag.cancel}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  move(i, i + (e.key === 'ArrowUp' ? -1 : 1), true);
                }
              }}
            >
              {Icon.grip()}
            </button>
          );
          const x = (
            <button type="button" class="cw-x" aria-label={`Remove ${name} from the mix`} onClick={() => remove(i)} data-testid="mix-remove">
              {Icon.x()}
            </button>
          );
          if (!pl) {
            return (
              <li class="cw-part mix-missing" key={p.id} data-part={p.id} data-testid="mix-part" data-state={p.state}>
                <div class="cw-row">
                  {grip}
                  <span class="cw-dot" style={`background:${p.hex}`} aria-hidden="true" />
                  <div class="cw-name">
                    <span class="k">{p.state === 'unusable' ? 'can not be used in a mix' : 'no longer in this bin'}</span>
                    <span class="note num">{p.share}%</span>
                  </div>
                  {x}
                </div>
                <Btn seed={'mix-rep' + p.id} class="block" onClick={() => onReplace(p.id)} data-testid="mix-replace">
                  replace
                </Btn>
              </li>
            );
          }
          const total = pl.jars.lines.reduce((a, l) => a + l.dyeG, 0);
          return (
            <li class="cw-part" key={p.id} data-part={p.id} data-testid="mix-part" data-state="ok">
              <div class="cw-row">
                {grip}
                <span class="cw-dot" style={`background:${pl.part.hex}`} aria-hidden="true" />
                <div class="cw-name">
                  <a class={pl.color ? 'hand cw-own' : 'k'} href={entryHref(pl.entry)} data-testid="mix-name">
                    {pl.color && <OwnMark hex={pl.part.hex} size={16} />}
                    {name}
                  </a>
                </div>
                {x}
              </div>
              <div class="cw-fields">
                <NumField id={`mix-dos-${p.id}`} label="Depth" unit="%" value={pl.part.dos} max={MAX_DOS} onCommit={(n) => actions.depth(pl.entry.id, n)} />
                <NumField id={`mix-share-${p.id}`} label="Share" unit="%" value={p.share} max={100} onCommit={(n) => actions.share(bin.id, p.id, n)} />
              </div>
              <div class="cw-dyes" data-testid="mix-dyes">
                <p class="note num" data-testid="mix-grams">
                  {pl.part.share}% of the yarn: {fmtG(pl.yarnG)}
                </p>
                {pl.rec.channels.length === 0 && <p class="note">White, no dye.</p>}
                {pl.jars.lines.map((l) => (
                  <div class={`cw-dye${isTrace(l.dyeG, total) ? ' trace' : ''}`} key={l.role}>
                    <Jar hex={l.jar.hex} size={22} />
                    <span class="cw-jar">{jarName(l.jar)}</span>
                    <span class="cw-amt">
                      <b class="num">{stockG(l.stockG)} stock</b>
                      <span class="num muted">{dyeG(l.dyeG)} dye</span>
                    </span>
                  </div>
                ))}
                {pl.jars.missing.map((m) => (
                  <p class="warn-text" key={m}>
                    No {m} jar on your shelf.
                  </p>
                ))}
              </div>
              <div class="cw-move">
                <button type="button" class="focus-show" disabled={i === 0} onClick={() => move(i, i - 1, true)}>
                  Move {name} up
                </button>
                <button type="button" class="focus-show" disabled={i === parts.length - 1} onClick={() => move(i, i + 1, true)}>
                  Move {name} down
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {parts.length < MAX_PARTS ? (
        <Btn seed="mix-add" class="block" onClick={onAdd} data-testid="mix-add">
          {Icon.plus(22)} add color
        </Btn>
      ) : (
        <p class="note">{MAX_PARTS} colors is the most for one mix.</p>
      )}
    </Sketch>
  );
}

// "add color": the colors in this bin first, then one list of their other colors. A color from that
// list is copied into the bin first (the caller does it). onPick(choice) with choice.kind bin, color or entry.
// replace: the id of a part that left the bin. The picked color takes its place.
export function AddPartSheet({ open, onClose, bin, journal, colors, replace = null, onPick }) {
  const [q, setQ] = useState('');
  const { inBin, others } = useMemo(() => (bin ? addChoices(bin, journal, colors) : { inBin: [], others: [] }), [bin, journal, colors]);
  const { cw, parts } = useMemo(() => (bin ? binPlans(bin, journal, colors, [], {}) : { cw: null, parts: [] }), [bin, journal, colors]);
  const old = replace && parts.find((p) => p.id === replace);
  const many = inBin.length + others.length > 12;
  const key = q.trim().toLowerCase();
  const hit = (name) => !key || String(name).toLowerCase().includes(key);
  const here = inBin.filter((x) => hit(viewOf(x.entry, colors).name || 'unnamed'));
  const rest = others.filter((x) => hit(x.name));
  const row = (k, hex, name, meta, onClick, disabled = false, own = false) => (
    <li key={k}>
      <button type="button" class="move-row" onClick={onClick} disabled={disabled} aria-disabled={disabled ? 'true' : undefined} data-testid="add-row">
        <span class="move-name">
          <span class="cw-dot mix-dot" style={`background:${hex}`} aria-hidden="true" />
          {own && <OwnMark hex={hex} size={16} />}
          <span class="hand">{name}</span>
        </span>
        <span class="note">{meta}</span>
      </button>
    </li>
  );
  return (
    <Sheet open={!!open} onClose={onClose} title={replace ? 'replace with' : 'add color to the mix'} about={old ? old.hex : cw && colorMark(cw)} id="mix-add-h">
      {many && (
        <Sketch class="search" seed="mix-search">
          <label for="mix-search" class="sr-only">
            search colors
          </label>
          <TextInput id="mix-search" type="search" placeholder="search colors" value={q} onInput={(e) => setQ(e.currentTarget.value)} enterKeyHint="search" />
        </Sketch>
      )}
      {here.length > 0 && (
        <section class="mix-group" aria-labelledby="mix-in-h">
          <h3 class="k muted" id="mix-in-h">
            in this bin
          </h3>
          <ul class="move-list">
            {here.map((x) => {
              const v = viewOf(x.entry, colors);
              return row('in' + x.entry.id, v.hex, v.name || 'unnamed', x.inMix ? 'in the mix' : 'add', () => onPick({ kind: 'bin', entry: x.entry }), x.inMix, !!v.color);
            })}
          </ul>
        </section>
      )}
      {rest.length > 0 && (
        <section class="mix-group" aria-labelledby="mix-other-h">
          <h3 class="k muted" id="mix-other-h">
            your other colors
          </h3>
          <p class="note">A color from here is copied into {bin ? bin.name : 'this bin'} first, with its photo and recipe. The original stays where it is.</p>
          <ul class="move-list">{rest.map((x) => row(x.kind + x.id, x.kind === 'color' ? hexOf(x.color) : x.hex, x.name, 'copy in', () => onPick(x.kind === 'color' ? { kind: 'color', color: x.color } : { kind: 'entry', entry: x.entry }), false, x.kind === 'color'))}</ul>
        </section>
      )}
      {!here.length && !rest.length && <p class="note">{key ? 'No color has that name.' : 'No colors yet. Sample one with the camera.'}</p>}
    </Sheet>
  );
}
