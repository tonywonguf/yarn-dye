// Yarn shelf (their undyed yarn) and the add or edit form. Photos stay on the phone (media key yarn:ID).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { FIBERS, WEIGHTS, cleanYarn, fiberLabel, weightFromWpi, weightLabel, yarnTitle } from '../yarn.js';
import { SEARCH_FROM, blendSum, blendText, detailLine, fiberOrder, lengthIn, searchYarn, suggestions, totals, usualFibers, yarnErrors } from '../yarn-view.js';
import { parseAmount } from '../format.js';
import { newId } from '../store.js';
import { yarnKey } from '../media.js';
import { fitLong, encodeUnder } from '../photo.js';
import { Btn, Icon, Sketch, ScreenHeader } from './components.jsx';
import { backTo } from './nav.js';
import { PhotoAgain } from './photo-sheet.jsx';
import { Swap } from './swap.jsx';
import { Cake, Chip, More, NoMatch, ShelfTabs, Skein, useProgressive } from './kit.jsx';
import { TextArea, TextInput } from './text-fields.jsx';
import { useMediaUrl } from './media-url.js';
import { usePlace } from './use-place.js';
import { SwipeRow } from './gestures.jsx';
import { announce } from '../live.js';
import { createDrafts } from '../draft.js';
import { holdWhen } from '../update.js';
import { BAD_PHOTO } from './camera.jsx';
import { busyOf, useBusy } from './use-busy.js';

const YARN_PHOTO_MAX = 900;
const YARN_PHOTO_BYTES = 160 * 1024;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const lengthText = (y) => (y.len ? `${y.len} ${y.unit}` : '');

function YarnThumb({ y, media, size = 52 }) {
  const url = useMediaUrl(media, y.photo ? yarnKey(y.id) : null);
  if (url) return <img class="yarn-thumb" src={url} alt="" width={size} height={size} loading="lazy" decoding="async" style={`width:${size}px;height:${size}px`} />;
  return <Cake size={size} />;
}

export function YarnShelf({ yarn, media, onRemove, me }) {
  const [q, setQ] = usePlace('q', '');
  const search = yarn.length >= SEARCH_FROM;
  const hits = useMemo(() => (search ? searchYarn(yarn, q) : yarn), [yarn, q, search]);
  const [shownHits, sentinel] = useProgressive(hits, 40);
  const t = totals(yarn);
  return (
    <main class="screen wide">
      <ScreenHeader
        size="root"
        title="my yarn shelf"
        sub={<span class="num" data-testid="yarn-totals">{plural(yarn.length, 'yarn', 'yarns')} · {plural(t.skeins, 'skein', 'skeins')} · {t.grams} g</span>}
        avatar={me}
        action={
          <a class="btn primary small" href="#/yarn/new" style="border-radius:var(--r-pill)">
            {Icon.plus(22)} add yarn
          </a>
        }
      />
      <ShelfTabs at="yarn" />
      {yarn.length === 0 ? (
        <Sketch class="card empty-yarn" seed="yempty" radius="lg" dashed>
          <Skein hex="#F1E6D2" height={72} />
          <h2>undyed yarn lives here</h2>
          <p class="note">Add each base with its fiber, weight and skeins. The recipe card can then fill the grams for you and warn you when a fiber will not take acid dye.</p>
          <a class="btn primary block" href="#/yarn/new">
            Add my first yarn
          </a>
        </Sketch>
      ) : (
        <>
          {search && (
            <>
              <Sketch class="search" seed="ysearch">
                {Icon.search()}
                <label class="sr-only" for="yq">
                  Search yarn by brand, name, fiber, weight or notes
                </label>
                <TextInput id="yq" type="search" placeholder="brand, fiber, weight or notes" value={q} onInput={(e) => setQ(e.currentTarget.value)} autoComplete="off" spellcheck={false} />
              </Sketch>
              <p class="note" role="status" data-testid="yarn-count">
                {q.trim() ? `${plural(hits.length, 'match', 'matches')} of ${yarn.length}` : `${yarn.length} yarns`}
              </p>
            </>
          )}
          {hits.length === 0 && (
            <NoMatch>
              <Btn onClick={() => setQ('')} seed="clear-yq">
                Clear the search
              </Btn>
            </NoMatch>
          )}
          <div class="group yarn-group">
            {shownHits.map((y) => (
              <SwipeRow key={y.id} onRemove={() => onRemove(y)}>
              <Sketch class={`yarn-row${y.skeins === 0 ? ' used-up' : ''}`} seed={'y' + y.id} data-testid="yarn-row">
                <a class="yarn-main" href={'#/yarn/' + y.id}>
                  <YarnThumb y={y} media={media} />
                  <span class="who2">
                    <b>{yarnTitle(y)}</b>
                    <span>{[weightLabel(y.weight), blendText(y.fibers)].filter(Boolean).join(' · ') || 'no fiber or weight yet'}</span>
                    <span class="num" data-testid="yarn-stock">
                      {y.skeins === 0 ? 'used up' : plural(y.skeins, 'skein', 'skeins')}
                      {y.g ? ` · ${y.g} g` : ''}
                      {y.len ? ` · ${lengthText(y)}` : ''}
                    </span>
                  </span>
                </a>
              </Sketch>
              </SwipeRow>
            ))}
            {sentinel}
          </div>
        </>
      )}
    </main>
  );
}

// Text of an optional amount: '' or a number above 0.
const amountOf = (t) => (String(t).trim() === '' ? null : parseAmount(t));
const textOf = (n) => (n == null ? '' : String(n));
// Skeins on hand: empty or 0 is 0; otherwise a number above 0, or null when it is not a number.
const skeinsOf = (t) => (/^\s*0*([.,]0*)?\s*$/.test(String(t)) ? 0 : parseAmount(t));

function readPhoto(file) {
  return createImageBitmap(file, { imageOrientation: 'from-image' }).then((bmp) => {
    const { w, h } = fitLong(bmp.width, bmp.height, YARN_PHOTO_MAX);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    bmp.close && bmp.close();
    return encodeUnder((type, q) => new Promise((res) => c.toBlob(res, type, q)), YARN_PHOTO_BYTES);
  });
}

const OPEN_MS = 10000; // a photo that is not open after this time counts as a file that does not open
// The photo that the user chooses goes to `take`. `opening` has it while it opens, for a save before that.
function usePhotoFile(take) {
  const opening = useRef();
  const [msg, setMsg] = useState('');
  const onFile = async (e) => {
    const file = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!file) return;
    const read = (opening.current = Promise.race([readPhoto(file).catch(() => null), new Promise((r) => setTimeout(r, OPEN_MS, null))]));
    const b = await read;
    if (opening.current !== read) return; // the user chose another one
    opening.current = undefined;
    setMsg(b ? '' : BAD_PHOTO);
    if (b) take(b);
  };
  return [msg, opening, onFile];
}

// What the user typed and did not save, per yarn (src/draft.js). extra: { photo, blob }.
const drafts = createDrafts('yd.yarn-draft');
holdWhen(() => drafts.some((d) => !!(d.extra && d.extra.blob))); // a new photo is only in memory (src/update.js)

export function YarnForm({ yarn, id, media, onSave, onDelete, onLeave, me }) {
  const old = id === 'new' ? null : yarn.find((y) => y.id === id);
  const start = () => ({
    brand: old ? old.brand : '',
    name: old ? old.name : '',
    fibers: old ? old.fibers : [],
    weight: old ? old.weight : '',
    wpi: textOf(old && old.wpi),
    g: textOf(old ? old.g : 100),
    len: textOf(old && old.len),
    unit: old ? old.unit : 'yd',
    skeins: textOf(old ? old.skeins : 1),
    notes: old ? old.notes : '',
  });
  const [draft] = useState(() => drafts.get(id));
  const [kept, setKept] = useState(!!draft); // the form shows text from before: say it
  const [f, setF] = useState(() => ({ ...start(), ...(draft && draft.fields) }));
  const [photo, setPhoto] = useState(draft && draft.extra ? draft.extra.photo : old ? old.photo : false);
  const [blob, setBlob] = useState((draft && draft.extra && draft.extra.blob) || null);
  const [photoMsg, opening, onFile] = usePhotoFile((b) => (setBlob(b), setPhoto(true)));
  // Going back by accident must not lose the form. The draft goes away with a save, a remove or "Start over".
  const saved = useRef(false);
  useLayoutEffect(() => {
    const changed = blob || !!photo !== !!(old && old.photo) || JSON.stringify(f) !== JSON.stringify(start());
    if (changed && !saved.current) drafts.set(id, f, { photo, blob });
    else drafts.clear(id);
  }, [f, photo, blob]);
  useEffect(() => () => !saved.current && drafts.get(id) && onLeave && onLeave(id), []);
  const startOver = () => {
    setF(start());
    setPhoto(old ? old.photo : false);
    setBlob(null);
    setKept(false);
    setTried(false);
    announce(old ? 'The yarn is as you saved it.' : 'The form is empty.');
  };
  const [tried, setTried] = useState(false);
  const [fibers, setFibers] = useState(() => usualFibers(f.fibers).map((x) => x.id));
  const allFibers = fibers.length === FIBERS.length;
  const [busy, run] = useBusy();
  // "more fibers" goes away when the user taps it, so the focus goes to the first chip that it added.
  const fiberBox = useRef(null);
  const firstNew = useRef(-1);
  const moreFibers = () => {
    const shown = fiberOrder(fibers, f.fibers);
    firstNew.current = shown.length;
    setFibers(fiberOrder(shown, FIBERS));
  };
  useLayoutEffect(() => {
    if (allFibers && firstNew.current >= 0) fiberBox.current?.querySelectorAll('button')[firstNew.current]?.focus({ preventScroll: true });
  }, [allFibers]);
  const fileRef = useRef(null);
  const errBox = useRef(null);
  const [fails, setFails] = useState(0);
  // After a failed submit, focus goes to the error list, and the live region reads it once. The list is the last part of
  // the form, so the button that the user taps stays under their finger.
  useEffect(() => {
    if (!fails || !errBox.current) return;
    errBox.current.focus({ preventScroll: true });
    errBox.current.scrollIntoView({ block: 'nearest' }); // not under the tab bar (yarn.css)
  }, [fails]);
  const stored = useMediaUrl(media, old && old.photo && !blob ? yarnKey(old.id) : null);
  const fresh = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => fresh && URL.revokeObjectURL(fresh), [fresh]);
  const preview = photo ? fresh || stored : null;
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const brands = useMemo(() => suggestions(yarn, 'brand'), [yarn]);
  const names = useMemo(() => suggestions(yarn, 'name'), [yarn]);

  if (id !== 'new' && !old) {
    return (
      <main class="screen">
        <ScreenHeader back={backTo('#/shelf/yarn', { seed: 'yback' })} title="yarn" avatar={me} />
        <p class="note">This yarn is not on your shelf any more.</p>
      </main>
    );
  }

  const sum = blendSum(f.fibers);
  const has = (fid) => f.fibers.some((x) => x.id === fid);
  const toggleFiber = (fid) => set('fibers')(has(fid) ? f.fibers.filter((x) => x.id !== fid) : [...f.fibers, { id: fid, pct: Math.max(0, 100 - sum) }]);
  const setPct = (fid, t) => {
    const n = Math.round(Number(String(t).replace(',', '.')));
    set('fibers')(f.fibers.map((x) => (x.id === fid ? { ...x, pct: Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0 } : x)));
  };
  const wpi = amountOf(f.wpi);
  const wpiClass = wpi ? weightFromWpi(wpi) : '';
  const g = amountOf(f.g);
  const len = amountOf(f.len);
  const skeins = skeinsOf(f.skeins);
  const wrong = yarnErrors(f, { g, len, wpi, skeins });
  const errors = wrong.map((x) => x.text);
  const inFold = wrong.some((x) => x.field === 'len' || x.field === 'wpi'); // an error in a field of the fold opens it
  // After a try, a field with a mistake points to the list of the mistakes.
  const mark = (...fields) => (tried && wrong.some((x) => fields.includes(x.field)) ? { 'aria-invalid': 'true', 'aria-describedby': 'yarn-errors' } : {});
  const step = (d) => set('skeins')(String(Math.max(0, Math.round(((skeins || 0) + d) * 100) / 100)));

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (errors.length) {
      setFails((n) => n + 1);
      announce(errors.join(' '));
      return;
    }
    run('save', async () => {
      const late = await opening.current; // the photo that the user chose just now
      if (late === null) return; // not a photo: the form says it
      const y = cleanYarn({ id: old ? old.id : newId('y'), brand: f.brand, name: f.name, fibers: f.fibers, weight: f.weight, wpi, g, len, unit: f.unit, skeins, photo: !!(late || photo), notes: f.notes });
      saved.current = true;
      drafts.clear(id);
      return onSave(y, late || (photo && blob) || null);
    });
  };

  return (
    <main class="screen">
      <ScreenHeader back={backTo('#/shelf/yarn', { seed: 'yback' })} title={old ? 'edit yarn' : 'add yarn'} avatar={me} />
      {kept && (
        <p class="note yf-kept" data-testid="yarn-draft">
          This yarn is not saved yet.
          <button type="button" class="link" onClick={startOver}>
            Start over
          </button>
        </p>
      )}
      <form class="yarn-form" onSubmit={submit} noValidate>
        <div class="row">
          <label class="field" for="ybrand">
            Brand
            <Sketch class="box" seed="ybrand">
              <TextInput id="ybrand" {...mark('name')} autoCapitalize="words" class="text-input" list="ybrands" value={f.brand} onInput={(e) => set('brand')(e.currentTarget.value)} placeholder="Malabrigo" autoComplete="off" maxLength={40} />
            </Sketch>
          </label>
          <label class="field" for="yname">
            Yarn name
            <Sketch class="box" seed="yname">
              <TextInput id="yname" {...mark('name')} autoCapitalize="words" class="text-input" list="ynames" value={f.name} onInput={(e) => set('name')(e.currentTarget.value)} placeholder="Rios" autoComplete="off" maxLength={60} />
            </Sketch>
          </label>
        </div>
        <datalist id="ybrands">
          {brands.map((b) => (
            <option value={b} key={b} />
          ))}
        </datalist>
        <datalist id="ynames">
          {names.map((b) => (
            <option value={b} key={b} />
          ))}
        </datalist>

        <fieldset class="yf-set" data-soft>
          <legend>Fiber</legend>
          <div class="chips" role="group" aria-label="Fibers" ref={fiberBox}>
            {fiberOrder(fibers, f.fibers).map((x) => (
              <Chip key={x} seed={'yf' + x} pressed={has(x)} onClick={() => toggleFiber(x)}>
                {fiberLabel(x)}
              </Chip>
            ))}
            {!allFibers && (
              <button type="button" class="link" onClick={moreFibers}>
                more fibers
              </button>
            )}
          </div>
          {f.fibers.map((x) => (
            <div class="yf-pct" key={x.id}>
              <label for={'pct-' + x.id}>{fiberLabel(x.id)}</label>
              <Sketch class="box" seed={'p' + x.id}>
                <TextInput id={'pct-' + x.id} {...mark('blend', 'pct')} class="text-input" inputMode="numeric" value={String(x.pct)} onInput={(e) => setPct(x.id, e.currentTarget.value)} autoComplete="off" />
                <span class="unit">%</span>
              </Sketch>
            </div>
          ))}
          {f.fibers.length > 0 && (
            <p class={sum === 100 ? 'note' : 'warn-text'} data-testid="blend-sum">
              {sum === 100 ? `Blend: ${blendText(f.fibers)}` : `Blend is at ${sum}%`}
            </p>
          )}
        </fieldset>

        <div class="row yf-have">
          <label class="field" for="yg">
            Grams per skein
            <Sketch class="box" seed="yg">
              <TextInput id="yg" {...mark('g')} class="text-input" inputMode="decimal" value={f.g} onInput={(e) => set('g')(e.currentTarget.value)} autoComplete="off" />
              <span class="unit">g</span>
            </Sketch>
          </label>
          <div class="field">
            <label for="yskeins">Skeins on hand</label>
            <div class="stepper" role="group" aria-label="Skeins on hand">
              <Sketch as="button" type="button" shape="circle" seed="sminus" class="step-btn" aria-label="One skein less" onClick={() => step(-1)} disabled={!(skeins > 0)}>
                {Icon.minus()}
              </Sketch>
              <TextInput id="yskeins" {...mark('skeins')} class="step-input num" inputMode="decimal" value={f.skeins} onInput={(e) => set('skeins')(e.currentTarget.value)} autoComplete="off" />
              <Sketch as="button" type="button" shape="circle" seed="splus" class="step-btn" aria-label="One skein more" onClick={() => step(1)}>
                {Icon.plus()}
              </Sketch>
            </div>
          </div>
        </div>
        <p class="note num" data-testid="yarn-total">
          {plural(skeins || 0, 'skein', 'skeins')}
          {g && skeins ? ` · ${Math.round(g * skeins)} g` : ''}
        </p>

        <More id="yarn-more" label="more about this yarn" sub={detailLine(f, !!photo)} force={tried && inFold ? fails : 0}>
          <div class="yf-photo">
            {preview ? <img src={preview} alt="Photo of this yarn" class="yf-img" width="84" height="84" /> : <Cake size={84} />}
            <div class="yf-photo-btns">
              <Btn type="button" seed="yphoto" onClick={() => fileRef.current && fileRef.current.click()}>
                {Icon.photo()} {preview ? 'Change photo' : 'Add a photo'}
              </Btn>
              <Swap
                on={preview ? 'remove' : photoMsg ? 'msg' : 'note'}
                items={[
                  { key: 'note', body: <span class="note">The photo stays on this phone.</span> },
                  {
                    key: 'remove',
                    body: (
                      <button type="button" class="link" onClick={() => (setPhoto(false), setBlob(null))}>
                        Remove photo
                      </button>
                    ),
                  },
                  { key: 'msg', body: (on) => <span class="warn-text" role={on ? 'alert' : undefined}>{BAD_PHOTO}</span> },
                ]}
              />
              {preview && photoMsg && (
                <span class="warn-text" role="alert">
                  {photoMsg}
                </span>
              )}
            </div>
            {old && <PhotoAgain id={old.id} name={yarnTitle(old)} />}
            <input ref={fileRef} type="file" accept="image/*" class="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} data-testid="yarn-file" />
          </div>

          <fieldset class="yf-set">
            <legend>Weight</legend>
            <div class="chips" role="group" aria-label="Yarn weight">
              {WEIGHTS.map((w) => (
                <Chip key={w.id} seed={'yw' + w.id} pressed={f.weight === w.id} onClick={() => set('weight')(f.weight === w.id ? '' : w.id)}>
                  {w.label}
                </Chip>
              ))}
            </div>
            <div class="row">
              <label class="field" for="ywpi">
                Wraps per inch
                <Sketch class="box" seed="ywpi">
                  <TextInput id="ywpi" {...mark('wpi')} class="text-input" inputMode="decimal" value={f.wpi} onInput={(e) => set('wpi')(e.currentTarget.value)} placeholder="optional" autoComplete="off" />
                </Sketch>
              </label>
              <div class="yf-hint">
                {wpiClass && wpiClass !== f.weight && (
                  <button type="button" class="link" onClick={() => set('weight')(wpiClass)}>
                    {wpi} wraps is about {weightLabel(wpiClass)}. Use it
                  </button>
                )}
              </div>
            </div>
          </fieldset>

          <div class="row">
            <label class="field" for="ylen">
              Length per skein
              <Sketch class="box" seed="ylen">
                <TextInput id="ylen" {...mark('len')} class="text-input" inputMode="decimal" value={f.len} onInput={(e) => set('len')(e.currentTarget.value)} autoComplete="off" />
                <Swap as="span" class="unit" on={f.unit} items={['yd', 'm'].map((key) => ({ key, body: key }))} />
              </Sketch>
            </label>
            <div class="yf-hint">
              {len && (
                <p class="note num yf-same">
                  = {lengthIn({ len, unit: f.unit }, f.unit === 'yd' ? 'm' : 'yd')} {f.unit === 'yd' ? 'm' : 'yd'}
                </p>
              )}
              <div class="chips" role="group" aria-label="Length unit">
                <Chip seed="uyd" pressed={f.unit === 'yd'} onClick={() => set('unit')('yd')}>
                  yards
                </Chip>
                <Chip seed="um" pressed={f.unit === 'm'} onClick={() => set('unit')('m')}>
                  meters
                </Chip>
              </div>
            </div>
          </div>
          <label class="field" for="ynotes">
            Notes
            <TextArea id="ynotes" class="note-input" value={f.notes} maxLength={500} onInput={(e) => set('notes')(e.currentTarget.value)} placeholder="Where you bought it, lot number, how it took the dye" />
          </label>
        </More>

        <button class="btn primary big block" type="submit" aria-busy={busyOf(busy, 'save')}>
          {old ? 'Save yarn' : 'Add to yarn shelf'}
        </button>
        {old && (
          <button type="button" class="btn danger" onClick={() => ((saved.current = true), drafts.clear(id), onDelete(old))}>
            Remove from shelf
          </button>
        )}
        {tried && errors.length > 0 && (
          <div class="yf-errors" id="yarn-errors" ref={errBox} tabIndex={-1} data-testid="yarn-errors">
            {errors.map((x) => (
              <p class="warn-text" key={x}>
                {x}
              </p>
            ))}
          </div>
        )}
      </form>
    </main>
  );
}
