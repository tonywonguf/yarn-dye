// Named colors: the "my colors" tab, the page of one color,
// and the name sheet with the near-duplicate table. Loaded on demand.
import { useMemo, useState } from 'preact/hooks';
import { deltaE2000 } from '../color.js';
import { live, hexOf, hexOfLab, labOfHex, nameCheck, twins, usesOf, viewOf, binsOf, binWords, TOL_CHIPS, NAME_MAX } from '../owncolor.js';
import { Btn, Icon, Sketch, ScreenHeader } from './components.jsx';
import { backTo, nav } from './nav.js';
import { Chip, More, NoMatch, Skein, JournalTabs } from './kit.jsx';
import { NameSheet } from './name-sheet.jsx';
import { Sheet } from './sheet.jsx';
import { TextArea, TextInput, useDraft } from './text-fields.jsx';
import { batchesOf, batchWords, consistency, labelLine, dateLine, poorLight } from '../batch.js';
import { yarnTitle } from '../yarn.js';
import { useMediaUrl } from './media-url.js';
import { usePlace } from './use-place.js';
import { PhotoAgain } from './photo-sheet.jsx';
import { PhotoViewer } from './photo-viewer.jsx';
import { MoveSheet } from './move-sheet.jsx';
import { colorMark } from './colorway.jsx';
import { basesOf, kWords, recipeFor } from '../recipes.js';
import { SeeKnitted } from './see-knitted.jsx';
import { usedIn } from '../partplans.js';
import { pathOf } from '../folders.js';
import { ROLES } from '../recipe.js';

// Newest use first: the newest saved entry that links the color, else the time the color was made.
function lastUse(color, journal) {
  let t = color.createdAt || '';
  for (const e of usesOf(journal, color.id)) if (String(e.savedAt || '') > t) t = String(e.savedAt);
  return t;
}
const batchCount = (n) => (n === 1 ? '1 batch' : `${n} batches`);

export function MyColorsScreen({ colors, journal, batches = [], folders = [], me }) {
  const [q, setQ] = usePlace('q', '');
  const list = useMemo(() => {
    const l = live(colors).map((c) => ({ c, t: lastUse(c, journal), n: binsOf(journal, c.id, folders).length, nb: batchesOf(batches, c.id).length }));
    l.sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : a.c.id < b.c.id ? -1 : 1));
    return l;
  }, [colors, journal, batches, folders]);
  const shown = q.trim() ? list.filter((x) => x.c.name.toLowerCase().includes(q.trim().toLowerCase())) : list;
  return (
    <main class="screen wide">
      <ScreenHeader size="root" title="my colors" avatar={me} sub={list.length === 1 ? '1 color with your own name' : `${list.length} colors with your own name`} />
      <JournalTabs at="colors" colors={colors} />
      {list.length > 12 && (
        <Sketch class="search" seed="colsearch">
          {Icon.search()}
          <TextInput type="search" aria-label="Find a color" placeholder="find a color" value={q} onInput={(e) => setQ(e.currentTarget.value)} autoComplete="off" />
        </Sketch>
      )}
      {list.length === 0 ? (
        <div class="empty grow">
          <Skein hex="#fffdf9" height={70} />
          <span class="hand">no colors of your own yet</span>
          <span>Tap the name of a color you picked, and give it your own name.</span>
          <a class="btn primary" href="#/">
            Sample a color
          </a>
        </div>
      ) : shown.length === 0 ? (
        <NoMatch>
          <Btn onClick={() => setQ('')} seed="clear-cq">
            Clear the search
          </Btn>
        </NoMatch>
      ) : (
        <section class="grid2" data-soft aria-label="My colors">
          {shown.map(({ c, n, nb }) => (
            <Sketch as="a" class="skein-card" seed={'k' + c.id} radius="lg" href={`#/color/${c.id}`} key={c.id} data-testid="color-card">
              <Skein hex={hexOf(c)} />
              <span class="hand clamp2">{c.name}</span>
              <span class="mix num">{nb ? `${binWords(n)} · ${batchCount(nb)}` : binWords(n)}</span>
            </Sketch>
          ))}
        </section>
      )}
    </main>
  );
}

function PickPhoto({ entry, media, onOpen }) {
  const url = useMediaUrl(media, entry.hasThumb ? 'thumb:' + entry.id : null);
  return (
    <button type="button" class="ref-thumb" disabled={!entry.photoId} onClick={() => onOpen(entry)} aria-label={entry.photoId ? 'See the full photo' : 'Picked spot'}>
      {url ? <img src={url} alt="" width="256" height="256" loading="lazy" /> : <span class="thumb" style={`background:${entry.hex}`} />}
    </button>
  );
}

// One batch on the color page: crop, date, lot, base, words, the label line with Copy, and the actions.
function BatchRow({ b, color, media, onOpen, actions }) {
  const url = useMediaUrl(media, b.hasThumb ? 'bthumb:' + b.id : null);
  const words = batchWords(b, color.tol);
  const label = labelLine(color.name, b);
  return (
    <li class="batch-row" data-testid="batch-row">
      <button type="button" class="ref-thumb" disabled={!b.photoId} onClick={() => onOpen(b)} aria-label={b.photoId ? `See the photo of lot ${b.lot}` : `Lot ${b.lot}`}>
        {url ? <img src={url} alt="" width="256" height="256" loading="lazy" /> : <span class="thumb" style={`background:${hexOfLab(b.lab)}`} />}
      </button>
      <div class="batch-text">
        <span class="hand">{b.base || 'a yarn that left the shelf'}</span>
        <span class="note num">
          {dateLine(b.at)} · lot {b.lot}
        </span>
        <span class={words === 'on target' ? 'batch-words ok' : 'batch-words'} data-testid="batch-words">
          {words}
        </span>
        <span class="batch-label num" data-testid="batch-label">
          {label}
        </span>
        <PhotoAgain id={b.id} name={`Lot ${b.lot} of ${color.name}`} />
        <More id={'lot-' + b.id} label="lot options" class="batch-acts">
          <Btn type="button" seed={'cp' + b.id} class="small" onClick={() => actions.copyLabel(label)}>
            Copy label
          </Btn>
          <Btn type="button" seed={'rb' + b.id} class="small" onClick={() => actions.removeBatch(b)} aria-label={`Remove lot ${b.lot}`}>
            Remove
          </Btn>
          {words !== 'on target' && (
            <Btn type="button" seed={'mt' + b.id} class="small" onClick={() => actions.makeTarget(color.id, b)}>
              Make this batch the target
            </Btn>
          )}
        </More>
      </div>
    </li>
  );
}

// The camera in batch mode: target and batch side by side, the drift words, and Save.
export function BatchSheet({ color, pick, base, onSave }) {
  const lab = labOfHex(pick.hex);
  const b = { target: color.lab, lab };
  const words = batchWords(b, color.tol);
  const reasons = (pick.conf && pick.conf.reasons) || [];
  return (
    <section class="sheet batch-sheet" aria-label={`Batch of ${color.name}`} data-testid="batch-sheet">
      <div class="batch-pair">
        <div class="batch-sw" style={`background:${hexOf(color)}`}>
          <span class="sw-label">
            <span class="k">target</span>
            <span class="hand">{color.name}</span>
          </span>
        </div>
        <div class="batch-sw" style={`background:${pick.hex}`}>
          <span class="sw-label">
            <span class="k">this batch</span>
            <span class="hand">{base || 'your yarn'}</span>
          </span>
        </div>
      </div>
      <p class={words === 'on target' ? 'batch-words ok' : 'batch-words'} data-testid="batch-sheet-words" aria-live="polite">
        {words}
      </p>
      {pick.conf && <p class="note">{pick.conf.label}</p>}
      {reasons.map((r) => (
        <p class="warn-text" key={r}>
          {r}
        </p>
      ))}
      <Btn type="button" seed="savebatch" class="primary big block" onClick={onSave}>
        Save this batch
      </Btn>
      <a class="btn block" href={`#/color/${color.id}`}>
        Back to {color.name}
      </a>
    </section>
  );
}

// "Log a batch": choose the base from their yarn shelf, then the camera opens in batch mode.
function BaseChooser({ open, color, yarn, onClose }) {
  const go = (y) => {
    onClose();
    nav.go(`#/?batch=${color.id}&y=${y.id}`);
  };
  return (
    <Sheet open={open} onClose={onClose} title={`log a batch of ${color.name}`} about={hexOf(color)} id="batch-base-h">
      <p class="note">Which yarn did you dye?</p>
      {yarn.length === 0 ? (
        <p class="note">
          Your yarn shelf is empty. <a href="#/yarn/new">Add a yarn</a> first.
        </p>
      ) : (
        <ul class="move-list" role="list" data-testid="batch-bases">
          {yarn.map((y) => (
            <li key={y.id}>
              <button type="button" class="move-row" onClick={() => go(y)}>
                <span class="hand">{yarnTitle(y) || 'yarn'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

export function ColorPage({ id, colors, journal, recipes = [], batches = [], yarn = [], folders = [], media, me, actions, settings, shelf }) {
  const color = colors.find((c) => c.id === id);
  const [naming, setNaming] = useState(false);
  const [view, setView] = useState(null);
  const note = useDraft(color ? color.note : '', (t) => actions.setNote(id, t));
  const [logging, setLogging] = useState(false);
  const [adding, setAdding] = useState(false);
  if (!color) {
    return (
      <main class="screen" data-soft>
        <ScreenHeader back={backTo('#/journal/colors', { folders })} title="your color" avatar={me} />
        <p class="note">This color is not on this phone yet. It comes with the next sync.</p>
      </main>
    );
  }
  const hex = hexOf(color);
  const uses = usesOf(journal, color.id);
  const same = twins(colors, color);
  const poor = poorLight(color);
  const mine = batchesOf(batches, color.id);
  const steady = consistency(mine, color.tol);
  const bases = basesOf(color.id, recipes);
  const used = usedIn(journal, color.id);
  const bins = binsOf(journal, color.id, folders);
  const moreLine = `${uses.length} ${uses.length === 1 ? 'journal entry' : 'journal entries'} · how close counts`;
  const binPath = (id) => pathOf(folders, id).map((f) => f.name).join(' / ');
  return (
    <main class="screen">
      <ScreenHeader back={backTo('#/journal/colors', { folders })} title="your color" avatar={me} />
      <Sketch class="banner" radius="xl" seed={'cb' + color.id} strokeWidth={2.5} data-testid="color-banner">
        <span class="fill" style={`background:${hex}`} />
        <div class="label">
          <div class="name-row">
            <span class="hand" data-testid="color-name">{color.name}</span>
            <Sketch as="button" class="btn icon-btn" seed="rename" aria-label={`Rename ${color.name}`} onClick={() => setNaming(true)}>
              {Icon.quill()}
            </Sketch>
          </div>
          <div class="hex num">{hex}</div>
        </div>
      </Sketch>
      <SeeKnitted name={color.name} what={() => ({ hex, settings: { ...settings, ...recipeFor(color.id, settings.yarnId, recipes, settings) }, shelf })} yarn={yarn} yarnId={settings.yarnId} colors={colors} />
      {color.gone && (
        <p class="warn-text" role="status">
          You removed this color. <button type="button" class="link-btn" onClick={() => actions.restore(color.id)}>Bring it back</button>
        </p>
      )}
      {same.length > 0 && <p class="warn-text">You have {same.length + 1} colors named {color.name}.</p>}
      {poor && (
        <p class="note" data-testid="poor-light">
          Named in poor light.{' '}
          <button type="button" class="link-btn" onClick={() => setLogging(true)}>
            Set the target from a new photo
          </button>
        </p>
      )}

      <Sketch class="card" seed="cbatches" radius="lg" data-soft data-testid="color-batches">
        <h2>batches</h2>
        {steady && (
          <p class="batch-steady num" data-testid="batch-steady">
            {steady}
          </p>
        )}
        {mine.length === 0 ? (
          <p class="note">No batch yet. After you dye it, photograph the dry yarn to see how close it came.</p>
        ) : (
          <ul class="batch-list" data-soft role="list">
            {mine.map((b) => (
              <BatchRow key={b.id} b={b} color={color} media={media} onOpen={(x) => setView({ ...x, hex: hexOfLab(x.lab), photoKey: 'bphoto:' + x.photoId })} actions={actions} />
            ))}
          </ul>
        )}
        <Btn type="button" seed="logbatch" class="primary" onClick={() => setLogging(true)}>
          Log a batch
        </Btn>
      </Sketch>

      <Sketch class="card" seed="crecipes" radius="lg" data-soft data-testid="color-recipes">
        <h2>recipes</h2>
        {bases.length === 0 ? <p class="note">No recipe yet. Open a yarn base and keep the recipe for it.</p> : (
          <ul class="base-list" data-soft role="list">
            {bases.map((b) => (
              <li key={b.id}>
                <a class="base-row" href={`#/recipe/${hex.slice(1)}?c=${color.id}&y=${b.baseKey}`} data-testid="base-row">
                  <span class="hand">{b.base || 'a yarn that left the shelf'}</span>
                  <span class="note num">
                    depth {b.dos}%{ROLES.filter((r) => b.k[r]).map((r) => ` · ${r} ${kWords(b.k[r])}`).join('')}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
        <Sketch as="a" class="btn" radius="md" seed="addbase" href={`#/recipe/${hex.slice(1)}?c=${color.id}`}>
          Add a yarn base
        </Sketch>
      </Sketch>

      <Sketch class="card" seed="cbins" radius="lg" data-soft data-testid="color-bins">
        <h2>bins</h2>
        {bins.length === 0 ? (
          <p class="note">Not in a bin yet.</p>
        ) : (
          <ul class="base-list" data-soft role="list">
            {bins.map((f) => (
              <li key={f.id}>
                <a class="base-row" href={`#/journal?f=${encodeURIComponent(f.id)}`} data-testid="bin-row">
                  <span class="hand">{binPath(f.id)}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
        {!color.gone && (
          <Btn type="button" seed="addbin" onClick={() => setAdding(true)} aria-haspopup="dialog">
            {Icon.bag()} Add to bin
          </Btn>
        )}
      </Sketch>

      <Sketch class="card" seed="cnote" radius="lg">
        <label class="k muted" for="color-note">
          notes
        </label>
        <TextArea id="color-note" class="note-input" rows="3" maxLength={500} placeholder="base yarn, dips, how it came out" {...note} />
      </Sketch>

      <More id="color-more" label="more about this color" sub={moreLine}>
        <Sketch class="card" seed="cpicks" radius="lg">
          <h2>
            <span class="num">{uses.length}</span> {uses.length === 1 ? 'journal entry' : 'journal entries'}
          </h2>
          {uses.length === 0 ? (
            <p class="note">No journal entry uses it yet. Sample it and save it to your journal.</p>
          ) : (
            <div class="pick-grid">
              {uses.map((e) => (
                <div class="pick-cell" key={e.id}>
                  <PickPhoto entry={e} media={media} onOpen={setView} />
                  <a href={`#/recipe/${e.hex.slice(1)}?j=${e.id}`} class="note">
                    {viewOf(e, colors).name}
                  </a>
                </div>
              ))}
            </div>
          )}
        </Sketch>

        {used.length > 0 && (
          <Sketch class="card" seed="cused" radius="lg" data-testid="color-used">
            <h2>used in</h2>
            <ul class="used-list" role="list">
              {used.map((e) => {
                const bin = e.folderId ? pathOf(folders, e.folderId).map((f) => f.name).join(' / ') : '';
                return (
                  <li key={e.id}>
                    <a class="base-row" href={`#/recipe/${e.hex.slice(1)}?j=${e.id}`} data-testid="used-row">
                      <span class="hand">{viewOf(e, colors).name}</span>
                      <span class="note">{bin ? `in ${bin}` : 'in your journal'}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </Sketch>
        )}

        <Sketch class="card" seed="copts" radius="lg">
          <h2>how close counts as {color.name}</h2>
          <div class="toggle" role="group" aria-label="How close counts">
            {TOL_CHIPS.map((t) => (
              <Chip key={t.id} pressed={color.tol === t.tol} onClick={() => actions.setTol(color.id, t.tol)}>
                {t.label}
              </Chip>
            ))}
          </div>
          <p class="note">Exact for colors that must match lot to lot. Loose for a family of shades.</p>
        </Sketch>
        {!color.gone && (
          <button type="button" class="btn danger" onClick={() => actions.remove(color.id)}>
            Remove this color
          </button>
        )}
      </More>
      <ColorNameSheet open={naming} colors={colors} rename={color} fieldId="rename-color" onClose={() => setNaming(false)} onDone={(name) => (actions.rename(color.id, name), setNaming(false))} />
      {view && <PhotoViewer entry={view} media={media} onClose={() => setView(null)} />}
      <BaseChooser open={logging} color={color} yarn={yarn} onClose={() => setLogging(false)} />
      <MoveSheet
        open={adding}
        onClose={() => setAdding(false)}
        folders={folders}
        current={undefined}
        marks={new Set(bins.map((f) => f.id))}
        noTop
        newLabel="make and add"
        title={`add ${color.name} to a bin`}
        about={hexOf(color)}
        onPick={(to) => (actions.addToBin(color.id, to), setAdding(false))}
        onNew={(name) => (actions.addToNewBin(color.id, name), setAdding(false))}
      />
    </main>
  );
}

// Name a pick (lab) or rename a color (rename). Same name of a live color blocks the save;
// a removed one offers to come back; a close name or a close color warns.
// hex: the pick. entry: a colorway of more colors that gets its own name.
export function ColorNameSheet({ open, colors, lab = null, hex = null, rename = null, entry = null, initial, fieldId = 'color-name', onClose, onDone, onUse, onBack }) {
  const check = (v) => nameCheck(v, colors, { lab: rename ? null : lab, dist: deltaE2000, except: rename ? rename.id : null });
  // One line for a name (the same, a removed one, or a close one) and one for a color that looks the same.
  const line = (kind, c) => {
    const [words, act, tap] = {
      same: [`You already have ${c.name}.`, `Use ${c.name}`, onUse],
      back: [`Bring back ${c.name}?`, `Bring back ${c.name}`, onBack],
      close: [`Close to your ${c.name}.`, `Use ${c.name}`, onUse],
      near: [`This looks like your ${c.name}.`, `Use ${c.name}`, onUse],
    }[kind];
    return {
      key: `${kind} ${c.id}`,
      body: (
        <div class="name-line">
          <p class={kind === 'same' ? 'warn-text' : 'note'}>{words}</p>
          {tap && (
            <Btn type="button" seed={'use-' + kind} class="small" onClick={() => tap(c)}>
              {act}
            </Btn>
          )}
        </div>
      ),
    };
  };
  // The room of a line is the room of the longest name that it can show.
  const long = (list) => list.reduce((a, c) => (!a || c.name.length > a.name.length ? c : a), null);
  const others = colors.filter((c) => !rename || c.id !== rename.id);
  const [most, gone] = [long(others.filter((c) => !c.gone)), onBack && long(others.filter((c) => c.gone))];
  const room = [most && line('same', most), gone && line('back', gone)].filter(Boolean);
  const twin = open && lab && !rename ? check('x').near : null; // does not depend on the name
  return (
    <NameSheet
      open={open}
      title={rename ? `rename ${rename.name}` : 'name this color'}
      about={entry ? colorMark(viewOf(entry, colors).cw) : hex || (rename && hexOf(rename))}
      label="your name for it"
      placeholder="Sea Glass, Moss, Willow's Rose"
      fieldId={fieldId}
      maxLength={NAME_MAX}
      initial={rename ? rename.name : initial || ''}
      cta={(v) => {
        if (rename) return 'Rename';
        const r = check(v);
        return r.close || r.near ? 'Save as a new color' : 'Save the name';
      }}
      onClose={onClose}
      onDone={onDone}
      blocked={(v) => !!check(v).same}
      warn={(v) => {
        const r = check(v);
        const name = r.same ? line('same', r.same) : r.back && onBack ? line('back', r.back) : r.close ? line('close', r.close) : null;
        const near = !r.same && r.near && r.near !== r.close ? line('near', r.near) : null;
        return [
          room.length && { on: name && name.key, items: [name, ...room].filter(Boolean) },
          twin && { on: near && near.key, items: [line('near', twin)] },
        ].filter(Boolean);
      }}
    />
  );
}
