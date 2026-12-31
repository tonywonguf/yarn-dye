// Add a dye: search the catalog, or make a jar from a photo of its label or from a hex.
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { parseHex, toHex, fromLinear } from '../color.js';
import { deWords } from '../format.js';
import { roleOf } from '../mix.js';
import { CATALOG_DATE, search } from '../catalog.js';
import { samplePatch, estimateIlluminant, correctWithEstimate } from '../light.js';
import { Btn, Icon, Sketch, Swatch, ROLE_LABEL, ScreenHeader } from './components.jsx';
import { Chip, Jar, NoMatch } from './kit.jsx';
import { TextInput } from './text-fields.jsx';
import { BAD_PHOTO, toImageCoords } from './camera.jsx';
import { backTo } from './nav.js';
import { jarName } from './result.jsx';
import { usePlace } from './use-place.js';

export function AddDyeScreen({ shelf, onAdd, me }) {
  const [q, setQ] = usePlace('q', '');
  const [brand, setBrand] = usePlace('brand', 'all');
  const [limit, setLimit] = usePlace('limit', 30);
  const hits = useMemo(() => search(q, { brand, limit: 200 }), [q, brand]);
  const owned = new Set(shelf.map((d) => d.id));
  const by = hits[0]?.by;
  return (
    <main class="screen">
      <ScreenHeader back={backTo('#/shelf', { seed: 'back2' })} title="add a dye" avatar={me} />
      <Sketch class="search" seed="search">
        {Icon.search()}
        <label class="sr-only" for="q">
          Search dyes by name, number or color
        </label>
        <TextInput id="q" type="search" placeholder="name, number or #hex" value={q} onInput={(e) => { setQ(e.currentTarget.value); setLimit(30); }} autoComplete="off" spellcheck={false} />
      </Sketch>
      <div class="chips" role="group" aria-label="Brand">
        {[['all', 'All brands'], ['Jacquard', 'Jacquard'], ['Dharma', 'Dharma']].map(([k, label]) => (
          <Chip key={k} pressed={brand === k} onClick={() => setBrand(k)}>
            {label}
          </Chip>
        ))}
      </div>
      <p class="note" role="status" data-testid="hit-count">
        {hits.length} {hits.length === 1 ? 'match' : 'matches'}
        {by === 'color' ? ' · closest colors first' : ' · search by name, number or #hex color'}
      </p>
      {hits.length === 0 && (
        <NoMatch>
          {brand !== 'all' && search(q, { brand: 'all', limit: 1 }).length > 0 ? (
            <Btn onClick={() => setBrand('all')} seed="all-brands">
              Look in all brands
            </Btn>
          ) : (
            <Btn onClick={() => setQ('')} seed="clear-q">
              Clear the search
            </Btn>
          )}
        </NoMatch>
      )}
      <div class="group">
        {hits.slice(0, limit).map(({ dye: d, score, by: kind }) => {
          const on = owned.has(d.id);
          return (
            <Sketch class="jar-row" seed={'c' + d.id} key={d.id} data-testid="hit" style="grid-template-columns:auto 1fr auto">
              <Jar hex={d.hex} />
              <div class="who2">
                <b>{jarName(d)}</b>
                <span class="num">
                  {d.brand} · {d.hex} · {ROLE_LABEL[d.role].toLowerCase()}
                  {kind === 'color' ? ` · ${deWords(score)}` : ''}
                </span>
              </div>
              <Chip pressed={on} seed={'a' + d.id} class="add-pill" aria-label={on ? `${d.name} is on your shelf` : `Add ${d.name}`} onClick={() => !on && onAdd({ ...d, custom: false })}>
                {on ? 'on shelf' : 'add'}
              </Chip>
            </Sketch>
          );
        })}
        {hits.length > limit && (
          <Btn onClick={() => setLimit(limit + 60)} seed="more">
            Show more
          </Btn>
        )}
      </div>
      <div data-soft>
        <CustomDye onAdd={onAdd} />
      </div>
      <p class="note">Catalog colors come from the Jacquard and Dharma product pages as archived in {CATALOG_DATE}. Real dye on wool can differ.</p>
    </main>
  );
}

function CustomDye({ onAdd }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [hex, setHex] = useState('');
  const [role, setRole] = useState('');
  const [msg, setMsg] = useState('');
  // The field that the message is about: 'name', 'hex' or ''. It has the focus, and the message goes when it is right.
  const [bad, setBad] = useState('');
  const nameRef = useRef(null);
  const hexRef = useRef(null);
  const title = useRef(null);
  const say = (text, field = '') => {
    setMsg(text);
    setBad(field);
    const el = { name: nameRef, hex: hexRef }[field]?.current;
    if (el) el.focus();
  };
  const mark = (field) => (bad === field ? { 'aria-invalid': 'true', 'aria-describedby': 'custom-msg' } : {});
  // The button "Add a custom dye" goes away with the tap, so the focus goes to the title of the form.
  useLayoutEffect(() => {
    if (open) title.current?.focus({ preventScroll: true });
  }, [open]);
  const fileRef = useRef(null);
  const canvasRef = useRef(null);
  const [img, setImg] = useState(null);
  const rgb = parseHex(hex);
  const autoRole = rgb ? roleOf(toHex(rgb)) : null;

  async function onFile(e) {
    const file = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!file) return;
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
    if (!bmp) return say(BAD_PHOTO);
    const k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
    const c = canvasRef.current;
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    setImg({ data, est: estimateIlluminant(data, 2) });
    say('Tap the dyed swatch in the photo.');
  }
  function onTap(e) {
    if (!img) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const p = toImageCoords(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height, img.data.width, img.data.height, 'contain');
    if (p.x < 0 || p.y < 0 || p.x >= img.data.width || p.y >= img.data.height) return;
    const s = samplePatch(img.data, p.x, p.y, Math.max(3, Math.round(Math.min(img.data.width, img.data.height) * 0.03)));
    setHex(toHex(fromLinear(correctWithEstimate(s.lin, img.est))));
    say('Color taken (approximate light correction).');
  }
  function save(e) {
    e.preventDefault();
    if (!name.trim()) return say('Give the dye a name.', 'name');
    if (!rgb) return say('Type a color like #3A7D44.', 'hex');
    onAdd({ id: `custom-${Date.now().toString(36)}`, name: name.trim(), brand: brand.trim() || 'Custom', number: '', hex: toHex(rgb), role: role || autoRole, custom: true });
    setName('');
    setBrand('');
    setHex('');
    setRole('');
    setImg(null);
    say('Added to your shelf.');
  }
  if (!open)
    return (
      <Sketch key="closed" class="card dashed" seed="custom" radius="lg" dashed>
        <p class="note">
          Not in the list? <b style="color:var(--ink)">Add your own</b>: name, brand and a color from a photo of a dyed test swatch.
        </p>
        <Btn onClick={() => setOpen(true)} seed="open-custom">
          Add a custom dye
        </Btn>
      </Sketch>
    );
  // A mistake shows in the gap under its field. Any other message has its own line above the button.
  const wrong = (field) =>
    bad === field && (
      <span class="warn-text row-msg" role="status" id="custom-msg">
        {msg}
      </span>
    );
  const news = bad ? '' : msg;
  return (
    <Sketch key="open" as="form" class="card custom" seed="custom-f" radius="lg" onSubmit={save}>
      <h2 ref={title} tabIndex={-1}>
        custom dye
      </h2>
      <div class="row">
        <label class="field" for="cname">
          Name
          <Sketch class="box" seed="cname">
            <TextInput id="cname" inputRef={nameRef} {...mark('name')} autoCapitalize="words" class="text-input" value={name} onInput={(e) => (setName(e.currentTarget.value), bad === 'name' && e.currentTarget.value.trim() && say(''))} placeholder="Moss" autoComplete="off" />
          </Sketch>
        </label>
        <label class="field" for="cbrand">
          Brand
          <Sketch class="box" seed="cbrand">
            <TextInput id="cbrand" autoCapitalize="words" class="text-input" value={brand} onInput={(e) => setBrand(e.currentTarget.value)} placeholder="Custom" autoComplete="off" />
          </Sketch>
        </label>
        {wrong('name')}
      </div>
      <div class="row">
        <label class="field" for="chex">
          Color
          <Sketch class="box" seed="chex">
            <TextInput id="chex" inputRef={hexRef} {...mark('hex')} class="text-input" value={hex} onInput={(e) => (setHex(e.currentTarget.value), bad === 'hex' && parseHex(e.currentTarget.value) && say(''))} placeholder="#3A7D44" autoComplete="off" spellcheck={false} />
          </Sketch>
        </label>
        <label class="field" for="crole">
          Role
          <Sketch class="box" seed="crole">
            <select id="crole" class="text-input" value={role || autoRole || ''} onChange={(e) => setRole(e.currentTarget.value)}>
              {!autoRole && <option value="">pick</option>}
              {['cyan', 'magenta', 'yellow', 'black'].map((x) => (
                <option value={x} key={x}>
                  {ROLE_LABEL[x]}
                </option>
              ))}
            </select>
          </Sketch>
        </label>
        {wrong('hex')}
      </div>
      <div class="picker" hidden={!img}>
        <canvas ref={canvasRef} aria-hidden="true" />
        <button type="button" class="tap-layer" aria-label="Tap the dyed swatch to take its color" onClick={onTap} />
      </div>
      <div style="display:flex;gap:var(--s2);align-items:center">
        <Btn type="button" onClick={() => fileRef.current?.click()} seed="cphoto">
          {Icon.photo()} Color from a photo
        </Btn>
        {rgb && <Swatch hex={toHex(rgb)} size={40} seed="cs" />}
      </div>
      <input ref={fileRef} type="file" accept="image/*" class="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} data-testid="custom-file" />
      <span class="note form-news" role="status" id={news ? 'custom-msg' : undefined}>
        {news}
      </span>
      <button class="btn primary block" type="submit">
        Save to shelf
      </button>
    </Sketch>
  );
}
