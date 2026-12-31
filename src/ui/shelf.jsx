// The dye shelf: their jars, the colors that they reach, and the sheet of one jar.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { reach, reachSteps, bestAddition } from '../mix.js';
import { runSliced } from '../slice.js';
import { CATALOG } from '../catalog.js';
import { Icon, Sketch, ROLE_LABEL, ScreenHeader } from './components.jsx';
import { Chip, Jar, More, ShelfTabs, useProgressive } from './kit.jsx';
import { Sheet } from './sheet.jsx';
import { SwipeRow } from './gestures.jsx';
import { jarName } from './result.jsx';

// Shelves up to this size are checked at once; bigger ones in slices between frames.
const QUICK_SHELF = 16;
// A big shelf already reaches most colors, and checking every catalog jar against it would take
// seconds, so the add-a-jar tip is only worked out for shelves up to this size.
const TIP_SHELF = 24;
const ROLES4 = ['cyan', 'magenta', 'yellow', 'black'];
export function ShelfScreen({ shelf, onRemove, onRole, me }) {
  const quick = useMemo(() => (shelf.length <= QUICK_SHELF ? reach(shelf) : null), [shelf]);
  const [slow, setSlow] = useState(null);
  useEffect(() => {
    setSlow(null);
    if (quick) return undefined;
    return runSliced(reachSteps(shelf), setSlow);
  }, [shelf]);
  const r = quick || slow;
  const [found, setFound] = useState(null);
  const tip = found && r ? found.reach.pct > r.pct && found : found && null;
  // best: { dye, reach } of the catalog, null while the check runs, false when there is none. It is a tip only when it beats their shelf.
  const [jarId, setJarId] = useState(null);
  // The catalog check is heavy, so it runs in small slices between frames to keep taps instant.
  useEffect(() => {
    setFound(null);
    if (shelf.length > TIP_SHELF) return setFound(false);
    const pool = CATALOG.filter((d) => d.role !== 'black');
    let best = null;
    let i = 0;
    let t;
    const step = () => {
      const hit = bestAddition(shelf, pool.slice(i, i + 6), { pct: -1 });
      if (hit && (!best || hit.reach.pct > best.reach.pct)) best = hit;
      i += 6;
      if (i < pool.length) t = setTimeout(step, 0);
      else setFound(best || false);
    };
    t = setTimeout(step, 300);
    return () => clearTimeout(t);
  }, [shelf]);
  const ordered = useMemo(() => ROLES4.flatMap((role) => shelf.filter((d) => d.role === role)), [shelf]);
  const [shownJars, sentinel] = useProgressive(ordered, 40);
  const groups = ROLES4.map((role) => ({ role, dyes: shelf.filter((d) => d.role === role), shown: shownJars.filter((d) => d.role === role) }));
  const brands = [...new Set(shelf.map((d) => d.brand))].join(' + ');
  return (
    <main class="screen wide">
      <ScreenHeader
        size="root"
        title="my dye shelf"
        sub={`${shelf.length} ${shelf.length === 1 ? 'jar' : 'jars'}${brands ? ` · ${brands}` : ''}`}
        avatar={me}
        action={
          <a class="btn primary small" href="#/add" style="border-radius:var(--r-pill)">
            {Icon.plus(22)} add dye
          </a>
        }
      />
      <ShelfTabs at="dyes" />
      <div class="shelf-groups">
      {groups.map((g) => (
        <section class="group" data-soft key={g.role} aria-label={ROLE_LABEL[g.role]}>
          <h2 class="group-h">
            {ROLE_LABEL[g.role]} · {g.dyes.length}
          </h2>
          {g.dyes.length === 0 && <p class="note">No {g.role} jar. Recipes that need {g.role} will say so.</p>}
          {g.shown.map((d) => (
            <SwipeRow key={d.id} onRemove={() => onRemove(d)} data-testid="swipe-row">
            <Sketch as="button" type="button" class="jar-row jar-btn" seed={d.id} stroke="var(--line)" data-testid="jar-row" aria-haspopup="dialog" onClick={() => setJarId(d.id)}>
              <Jar hex={d.hex} />
              <span class="who2">
                <b>{jarName(d)}</b>
                <span>
                  {d.brand}
                  {d.fluorescent ? ' · fluorescent' : ''}
                </span>
              </span>
            </Sketch>
            </SwipeRow>
          ))}
        </section>
      ))}
      </div>
      {sentinel}
      <More id="shelf-reach" label="mixable colors" sub={r ? `${r.pct}%` : '…'}>
        <Sketch class="reach" seed="reach" radius="lg" dashed>
          <div class="reach-num" data-testid="reach-num">{r ? `${r.pct}%` : '…'}</div>
          <div style="flex:1;min-width:0">
            <div class="hand" data-testid="reach">{r ? `of colors are mixable with your jars` : 'checking your shelf…'}</div>
            <span class="reach-meter" aria-hidden="true"><i style={`transform:scaleX(${r ? r.pct / 100 : 0})`} /></span>
            <p>
              {!r ? '' : r.weakest && r.weakest.meanDE > 6 ? `Weak spot: ${r.weakest.name}s. ` : 'No big gaps. '}
              {tip === null ? 'Checking the catalog for a helpful jar…' : tip ? `Adding ${tip.dye.brand} ${tip.dye.number} ${tip.dye.name} would reach about ${tip.reach.pct}%.` : 'No single catalog jar would add much.'}
            </p>
          </div>
        </Sketch>
      </More>
      <JarSheet open={!!jarId && shelf.some((d) => d.id === jarId)} jar={shelf.find((d) => d.id === jarId)} onClose={() => setJarId(null)} onRole={onRole} onRemove={onRemove} />
    </main>
  );
}

// One jar: its color, what the recipes use it for, and remove.
function JarSheet({ open, jar, onClose, onRole, onRemove }) {
  return (
    <Sheet open={open} onClose={onClose} title={jar ? jarName(jar) : ''} id="jar-h">
      {jar && (
        <>
          <div class="jar-top">
            <Jar hex={jar.hex} size={56} />
            <p class="note num">
              {jar.brand} · {jar.hex}
              {jar.fluorescent ? ' · fluorescent' : ''}
            </p>
          </div>
          <h3 class="k muted" id="jar-role-h">
            use it as
          </h3>
          <div class="chips" role="group" aria-labelledby="jar-role-h">
            {ROLES4.map((x) => (
              <Chip key={x} seed={'role' + x} pressed={jar.role === x} onClick={() => onRole(jar.id, x)}>
                {ROLE_LABEL[x].toLowerCase()}
              </Chip>
            ))}
          </div>
          <p class="note">The recipes pick this jar when they need {jar.role}.</p>
          <button
            type="button"
            class="btn danger"
            onClick={() => {
              onClose();
              onRemove(jar);
            }}
          >
            Remove from shelf
          </button>
        </>
      )}
    </Sheet>
  );
}
