// The dye journal: their bins like project bags, the colors in them with their crops, and the sheets that change both.
import { useRef, useState } from 'preact/hooks';
import { childrenOf, pathOf, countIn, MAX_DEPTH, depthOf, isInside } from '../folders.js';
import { Btn, Icon, Sketch, ScreenHeader, OwnMark } from './components.jsx';
import { Sheet } from './sheet.jsx';
import { Skein, useProgressive, JournalTabs, BagDoodle } from './kit.jsx';
import { NameSheet } from './name-sheet.jsx';
import { nav } from './nav.js';
import { useBinDrag } from './gestures.jsx';
import { ColorwayHank, colorMark } from './colorway.jsx';
import { colorwayLine, isSolid, styleOf } from '../colorway.js';
import { viewOf } from '../owncolor.js';
import { openRecipe } from '../recipe-target.js';
import { wholeAmounts } from '../format.js';
import { isMixed, binPlans, binStyle, mixOf } from '../binmix.js';
import { BinMixCard, AddPartSheet, StyleChips } from './binmix.jsx';
import { useExplain } from './explain-sheet.jsx';
import { journalSub, EMPTY_HINT, BIN_HINT } from '../journal-words.js';
import { useMediaUrl } from './media-url.js';
import { places } from './use-place.js';
import { MoveSheet } from './move-sheet.jsx';
import { mixLine } from './result.jsx';

const styleName = (f) => styleOf(binStyle(f)).name;

// The colors of a colorway as one chip fill: bands in order, by share.
function chipFill(cw) {
  if (isSolid(cw) || cw.parts.length < 2) return cw.parts[0].hex;
  let at = 0;
  const stops = cw.parts.map((p) => {
    const s = `${p.hex} ${at}% ${(at += p.share)}%`;
    return s;
  });
  return `conic-gradient(${stops.join(', ')})`;
}

function Thumb({ media, entry, view, size }) {
  const url = useMediaUrl(media, entry.hasThumb ? 'thumb:' + entry.id : null);
  const cw = view.cw;
  if (!entry.hasThumb) return isSolid(cw) ? <Skein hex={view.hex} /> : <ColorwayHank cw={cw} detail={0} />;
  // Until the crop loads, the square shows the color, so the card does not jump from a skein to a photo.
  return (
    <span class="thumb" style={`background:${view.hex};${size ? `width:${size}px;height:${size}px` : ''}`}>
      {url && <img src={url} alt="" width="256" height="256" loading="lazy" decoding="async" class="thumb-in" />}
      <span class="thumb-chip" style={`background:${chipFill(cw)}`} />
    </span>
  );
}

const href = (id) => (id ? `#/journal?f=${encodeURIComponent(id)}` : '#/journal');

export function JournalScreen({ journal, colors = [], folders, folderId, media, me, actions, recipes = [], work = {}, shelf = [], synced = false }) {
  const view = (e) => viewOf(e, colors);
  const here = folderId && folders.some((f) => f.id === folderId) ? folderId : null;
  const path = here ? pathOf(folders, here) : [];
  const bins = childrenOf(folders, here);
  const list = journal.filter((e) => (e.folderId ?? null) === here || (!here && e.folderId && !folders.some((f) => f.id === e.folderId)));
  const [sheet, setSheet] = useState(null); // { kind: 'new' | 'rename' | 'bin' | 'move' | 'entry', folder, entry }
  const close = () => setSheet(null);
  const root = useRef(null);
  const [shown, sentinel] = useProgressive(list, 40);
  const heights = places.get('cards', {}); // back in history: the height of each card when the user left (use-route.js)
  const entryById = (id) => journal.find((e) => e.id === id);
  // Long-press lifts a color onto a bin; a hold without a move (or the keyboard button) opens the move sheet.
  useBinDrag(root, {
    onDrop: (id, bin) => actions.moveEntry(id, bin),
    onMenu: (id) => entryById(id) && setSheet({ kind: 'entry', entry: entryById(id) }),
  });
  const colorsIn = (id) => journal.filter((e) => e.folderId === id || (e.folderId && isInside(folders, e.folderId, id))).map((e) => view(e).hex);
  const title = here ? path[path.length - 1].name : 'my dye journal';
  const canNest = depthOf(folders, here) < MAX_DEPTH;
  // A bin with a style has one pinned mix.
  const folder = here ? path[path.length - 1] : null;
  const mixed = !!folder && isMixed(folder);
  const [adding, setAdding] = useState(null); // { replace: partId | null } while the add color sheet is open
  const [explain, explainSheet] = useExplain();
  const mixN = folder ? mixOf(folder).parts.length : 0;
  const mixMark = (f) => {
    const { cw } = binPlans(f, journal, colors, [], {});
    return cw && colorMark(cw);
  };
  return (
    <main class="screen wide" ref={root} data-soft>
      <ScreenHeader
        size="root"
        title={title}
        avatar={me}
        crumbs={
          here && (
            <nav class="crumbs" aria-label="Bins">
              <a href={href(null)}>journal</a>
              {path.slice(0, -1).map((f) => (
                <span key={f.id}>
                  <span aria-hidden="true"> › </span>
                  <a href={href(f.id)}>{f.name}</a>
                </span>
              ))}
            </nav>
          )
        }
        sub={here ? countLine(countIn(folders, journal, here), bins.length) : journalSub(journal.length, synced)}
      />
      {!here && <JournalTabs at="journal" colors={colors} />}
      <div class="bin-bar">
        {canNest && (here || journal.length > 0 || bins.length > 0) && (
          <Btn seed="newbin" class="small" onClick={() => setSheet({ kind: 'new' })}>
            {Icon.bag()} new bin
          </Btn>
        )}
        {here && (
          <Btn seed="binmenu" class="small" onClick={() => setSheet({ kind: 'bin', folder: path[path.length - 1] })} aria-haspopup="dialog">
            bin options
          </Btn>
        )}
      </div>
      {!here && canNest && folders.length === 0 && journal.length > 0 && (
        <p class="note bin-first" data-testid="bin-first">
          {BIN_HINT}
        </p>
      )}

      {mixed && <BinMixCard bin={folder} journal={journal} colors={colors} recipes={recipes} work={work} shelf={shelf} explain={explain} actions={actions.mix} onAdd={() => setAdding({ replace: null })} onReplace={(partId) => setAdding({ replace: partId })} />}

      {bins.length > 0 && (
        <section class="grid2" data-soft aria-label="Bins">
          {bins.map((f) => (
            <Sketch as="a" class="bin-card" seed={'bin' + f.id} radius="lg" href={href(f.id)} key={f.id} data-testid="bin-card" data-bin-id={f.id} draggable={false}>
              <BagDoodle colors={colorsIn(f.id)} />
              <span class="hand clamp1">{f.name}</span>
              <span class="note">{countLine(countIn(folders, journal, f.id), childrenOf(folders, f.id).length)}</span>
            </Sketch>
          ))}
          {canNest && (
            <Sketch as="button" type="button" class="bin-card bin-new" seed="bin-new" radius="lg" onClick={() => setSheet({ kind: 'new' })} data-testid="bin-new-card">
              {Icon.bag()}
              <span class="hand">make a new bin</span>
            </Sketch>
          )}
        </section>
      )}

      {list.length === 0 && bins.length === 0 && !mixed ? (
        <div class="empty grow">
          <Skein hex="#fffdf9" height={70} />
          <span class="hand">{here ? 'an empty bin' : 'no colors yet'}</span>
          <span>{here ? 'Open a saved color and tap “move to bin” to put it here.' : EMPTY_HINT}</span>
          <a class="btn primary" href={here ? '#/journal' : '#/'}>
            {here ? 'Open the journal' : 'Sample a color'}
          </a>
        </div>
      ) : (
        list.length > 0 && (
          <section class="grid2" data-soft aria-label="Colors" aria-describedby={bins.length ? 'drag-hint' : undefined}>
            {bins.length > 0 && (
              <p class="sr-only" id="drag-hint">
                Hold a color, then drag it onto a bin. Or use its bin button.
              </p>
            )}
            {shown.map((e) => {
              const v = view(e);
              return (
                <div class="card-cell" key={e.id} style={heights[e.id] ? `contain-intrinsic-height:auto ${heights[e.id]}px` : undefined}>
                  <Sketch as="a" class="skein-card" seed={e.id} radius="lg" href={`#/recipe/${e.hex.slice(1)}?j=${e.id}`} data-testid="journal-card" data-entry-id={e.id} draggable={false}>
                    <Thumb media={media} entry={e} view={v} />
                    <span class="hand clamp2 own-of">
                      {v.color && <OwnMark hex={v.hex} size={18} />}
                      {v.name}
                    </span>
                    <span class="code num">{v.hex}</span>
                    <span class="mix num">{isSolid(v.cw) ? wholeAmounts(mixLine(openRecipe(e, { colors, recipes, settings: work }).channels)) : colorwayLine(v.cw)}</span>
                  </Sketch>
                  {folders.length > 0 ? (
                    <button type="button" class="card-move" aria-label={`Move ${v.name} to a bin`} aria-haspopup="dialog" onClick={() => setSheet({ kind: 'entry', entry: e })} data-testid="card-move">
                      {Icon.bag()}
                    </button>
                  ) : null}
                </div>
              );
            })}
            {sentinel}
          </section>
        )
      )}

      <NameSheet
        open={sheet && (sheet.kind === 'new' || sheet.kind === 'rename')}
        title={sheet && sheet.kind === 'rename' ? 'rename bin' : here ? `new bin in ${title}` : 'new bin'}
        initial={sheet && sheet.kind === 'rename' ? sheet.folder.name : ''}
        cta={sheet && sheet.kind === 'rename' ? 'Rename' : 'Make bin'}
        onClose={close}
        onDone={(name) => {
          if (sheet.kind === 'rename') actions.renameFolder(sheet.folder.id, name);
          else actions.addFolder(name, here, 'solid');
          close();
        }}
      >
        {sheet && sheet.kind === 'new' && (
          <p class="note" data-testid="bin-hint">
            {BIN_HINT}
          </p>
        )}
      </NameSheet>
      <Sheet open={sheet && sheet.kind === 'style'} onClose={close} title={sheet && sheet.folder ? `style of ${sheet.folder.name}` : 'style'} about={sheet && sheet.folder && mixMark(sheet.folder)} id="bin-style-h">
        {sheet && sheet.folder && (
          <div class="sheet-actions">
            <StyleChips
              value={binStyle(sheet.folder)}
              id="bin-style"
              onPick={(s) => {
                actions.mix.setStyle(sheet.folder.id, s);
                close();
              }}
            />
          </div>
        )}
      </Sheet>
      <AddPartSheet
        open={!!adding && mixed}
        onClose={() => setAdding(null)}
        bin={folder}
        journal={journal}
        colors={colors}
        replace={adding && adding.replace}
        onPick={(choice) => {
          if (adding.replace) actions.mix.replace(folder.id, adding.replace, choice);
          else actions.mix.add(folder.id, choice);
          setAdding(null);
        }}
      />
      {explainSheet}
      <Sheet open={sheet && sheet.kind === 'bin'} onClose={close} title={sheet && sheet.folder ? sheet.folder.name : 'bin'} id="bin-h">
        {sheet && sheet.folder && (
          <div class="sheet-actions">
            <Btn seed="b-ren" onClick={() => setSheet({ kind: 'rename', folder: sheet.folder })}>
              Rename
            </Btn>
            <Btn seed="b-move" onClick={() => setSheet({ kind: 'move', folder: sheet.folder })}>
              Move to another bin
            </Btn>
            <Btn seed="b-style" onClick={() => setSheet({ kind: 'style', folder: sheet.folder })} data-testid="bin-style-btn">
              Style: {styleName(sheet.folder)}
            </Btn>
            <button
              type="button"
              class="btn danger"
              onClick={() => {
                const parent = sheet.folder.parent;
                actions.deleteFolder(sheet.folder.id);
                close();
                nav.done(href(parent));
              }}
            >
              Unpack this bin
            </button>
            <p class="note">Unpacking keeps every color: they move up one level.{mixN > 0 ? ` The mix of ${mixN} ${mixN === 1 ? 'color' : 'colors'} goes away.` : ''} You can undo it.</p>
          </div>
        )}
      </Sheet>
      <MoveSheet
        open={sheet && sheet.kind === 'entry'}
        onClose={close}
        folders={folders}
        current={sheet && sheet.entry ? sheet.entry.folderId ?? null : null}
        title={sheet && sheet.entry ? `move ${view(sheet.entry).name || 'this color'}` : 'move'}
        about={sheet && sheet.entry && colorMark(view(sheet.entry).cw)}
        onPick={(to) => {
          actions.moveEntry(sheet.entry.id, to);
          close();
        }}
        onNew={(name) => {
          actions.moveToNew(sheet.entry.id, name);
          close();
        }}
      />
      <MoveSheet
        id="move-bin-h"
        open={sheet && sheet.kind === 'move'}
        onClose={close}
        folders={folders}
        current={sheet && sheet.folder ? sheet.folder.parent : null}
        moving={sheet && sheet.folder ? sheet.folder.id : null}
        title={sheet && sheet.folder ? `move ${sheet.folder.name}` : 'move'}
        onPick={(to) => {
          actions.moveFolder(sheet.folder.id, to);
          close();
        }}
      />
    </main>
  );
}

function countLine(colors, bins) {
  const c = colors === 1 ? '1 color' : `${colors} colors`;
  return bins ? `${c} · ${bins === 1 ? '1 bin' : `${bins} bins`}` : c;
}
