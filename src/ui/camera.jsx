import { useEffect, useRef, useState } from 'preact/hooks';
import { TextInput } from './text-fields.jsx';
import { fromLinear, toHex, parseHex } from '../color.js';
import { samplePatch, correctWithCard, correctWithEstimate, estimateIlluminant, confidence } from '../light.js';
import { Icon, Sketch } from './components.jsx';
import { More } from './kit.jsx';
import { useLate } from './use-busy.js';
import { loupeAt, nudge } from '../gesture.js';
import { INK } from '../ink.js';
import { Swap } from './swap.jsx';
import { holdWhen, photoHeld } from '../update.js';

export const BAD_PHOTO = 'That file could not be opened as a photo.';
const BAD_HEX = 'Type a color like #FF6F61.';

// Map a point on the shown element to image pixels, for object-fit cover or contain.
export function toImageCoords(ex, ey, w, h, iw, ih, fit) {
  const scale = fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
  const ox = (w - iw * scale) / 2;
  const oy = (h - ih * scale) / 2;
  return { x: (ex - ox) / scale, y: (ey - oy) / scale, scale, ox, oy };
}
function toElementCoords(x, y, w, h, iw, ih, fit) {
  const { scale, ox, oy } = toImageCoords(0, 0, w, h, iw, ih, fit);
  return { x: x * scale + ox, y: y * scale + oy };
}

// Lives across screen changes so going to the recipe and back keeps the photo and taps.
// open: the camera screen shows. left: the time when the user left it.
const session = { canvas: null, data: null, fit: 'cover', est: null, card: null, yarn: null, open: false, left: 0 };
holdWhen(() => photoHeld(session));

function resultFrom(s) {
  if (!s.yarn) return null;
  const corrected = s.card ? correctWithCard(s.yarn.sample.lin, s.card.sample.lin) : correctWithEstimate(s.yarn.sample.lin, s.est);
  const conf = confidence({ card: s.card && s.card.sample, sample: s.yarn.sample });
  // ref: what the journal saves with the color (the photo, where the user tapped, the light).
  const ref = s.canvas
    ? { canvas: s.canvas, w: s.data.width, h: s.data.height, tap: { x: s.yarn.x, y: s.yarn.y }, card: s.card ? { x: s.card.x, y: s.card.y } : null, light: { method: s.card ? 'white card' : s.est ? s.est.method : 'none', level: conf.level } }
    : null;
  return { hex: toHex(fromLinear(corrected)), conf, source: 'photo', ref };
}

function patchRadius(data) {
  return Math.max(3, Math.round(Math.min(data.width, data.height) * 0.025));
}

// Type a hex color instead of a photo. A mistake is marked on the field, and the message goes when the text is right or empty.
function HexForm({ onColor }) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const field = useRef(null);
  function onSubmit(e) {
    e.preventDefault();
    const rgb = parseHex(text);
    setBad(!rgb);
    if (rgb) onColor({ hex: toHex(rgb), conf: null, source: 'typed' });
    else field.current?.focus();
  }
  function onInput(e) {
    const t = e.currentTarget.value;
    setText(t);
    if (!t.trim() || parseHex(t)) setBad(false);
  }
  return (
    <form class="hexrow hex-field" onSubmit={onSubmit}>
      <label for="hexin" class="sr-only">Hex color</label>
      <div class="hexrow">
        <Sketch class="search" seed="hex" style="flex:1;height:var(--tap);background:var(--card)">
          <TextInput id="hexin" inputRef={field} placeholder="#FF6F61" value={text} onInput={onInput} aria-invalid={bad ? 'true' : undefined} aria-describedby={bad ? 'hex-err' : undefined} autoComplete="off" spellcheck={false} />
        </Sketch>
        <button class="btn small" type="submit">Go</button>
      </div>
      {/* The message has its place under the field before it comes, so nothing on the card moves for it. */}
      <Swap
        on="bad"
        items={[
          { key: 'place', body: <p class="warn-text">{BAD_HEX}</p> },
          ...(bad ? [{ key: 'bad', body: <p class="warn-text" role="alert" id="hex-err">{BAD_HEX}</p> }] : []),
        ]}
      />
    </form>
  );
}

const LOUPE = 112; // CSS px
const ZOOM = 4; // loupe pixels per shown pixel
const LIVE_MS = 120; // the result sheet follows a drag at most this often

export function CameraView({ onColor, hasColor, onMode }) {
  const videoRef = useRef(null);
  const holderRef = useRef(null);
  const fileRef = useRef(null);
  const streamRef = useRef(null);
  // The camera that is opening. iOS can ask for permission first, so it can open after the user left or chose a photo.
  const opening = useRef(null);
  const [mode, setMode] = useState(session.canvas ? 'still' : 'idle');
  const [picking, setPicking] = useState(false);
  const [err, setErr] = useState('');
  // The camera opens now: the buttons that open it are busy.
  const [busy, setBusy] = useState(false);
  const late = useLate(busy);
  const [, force] = useState(0);
  const loupeRef = useRef(null);
  const marksRef = useRef(null);
  const drag = useRef(null);
  useEffect(() => onMode && onMode(busy ? 'opening' : mode), [mode, busy]);

  const stop = () => {
    opening.current = null;
    setBusy(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  useEffect(() => {
    if (session.canvas && holderRef.current) {
      holderRef.current.replaceChildren(session.canvas);
    }
    session.open = true;
    return () => {
      Object.assign(session, { open: false, left: Date.now() });
      stop();
    };
  }, []);

  async function startCamera() {
    if (opening.current) return;
    setErr('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setErr('This browser cannot open the camera. Choose a photo instead.');
      return;
    }
    const mine = (opening.current = {});
    setBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      if (opening.current !== mine) return stream.getTracks().forEach((t) => t.stop());
      opening.current = null;
      setBusy(false);
      streamRef.current = stream;
      onColor(null); // the color of the photo before
      session.canvas = null;
      session.data = null;
      session.card = null;
      session.yarn = null;
      holderRef.current?.replaceChildren();
      setPicking(false);
      setMode('live');
      requestAnimationFrame(() => {
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          v.play().catch(() => {});
        }
      });
    } catch (e) {
      if (opening.current !== mine) return;
      opening.current = null;
      setBusy(false);
      setErr(e && e.name === 'NotAllowedError' ? 'Camera access was blocked. Allow it in the browser settings, or choose a photo.' : 'The camera did not open. Choose a photo instead.');
    }
  }

  function adoptCanvas(canvas, fit) {
    canvas.className = `shot${fit === 'contain' ? ' contain' : ''}`;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    session.canvas = canvas;
    session.data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    session.fit = fit;
    session.est = estimateIlluminant(session.data, Math.max(2, Math.floor(Math.min(canvas.width, canvas.height) / 120)));
    session.card = null;
    session.yarn = null;
    setPicking(false); // the white-card tap was for the photo before
    onColor(null);
    holderRef.current?.replaceChildren(canvas);
  }

  function freeze() {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return false;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d', { willReadFrequently: true }).drawImage(v, 0, 0);
    adoptCanvas(c, 'cover');
    stop();
    setMode('still');
    return true;
  }

  async function onFile(e) {
    const file = e.currentTarget.files && e.currentTarget.files[0];
    e.currentTarget.value = '';
    if (!file) return;
    setErr('');
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height)); // same size as the saved reference photo
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close?.();
      stop();
      adoptCanvas(c, 'contain');
      setMode('still');
    } catch {
      setErr(BAD_PHOTO);
    }
  }

  // Put the yarn or card sample at an image point. Returns false when the point is off the photo.
  function sampleAt(kind, x, y) {
    const d = session.data;
    if (!d || x < 0 || y < 0 || x >= d.width || y >= d.height) return false;
    session[kind] = { x, y, sample: samplePatch(d, x, y, patchRadius(d)) };
    return true;
  }
  function done(kind) {
    if (kind === 'card' && picking) setPicking(false);
    const res = resultFrom(session);
    if (res) onColor(res);
    force((n) => n + 1);
  }

  // Press and drag on the photo: the ring follows the finger, the loupe shows the pixels under it
  // and the color follows live. A plain tap is a drag of length 0. In the live view, the press
  // freezes the frame first. Moves only write transforms (one frame each), no Preact render.
  function onDown(e) {
    if (e.button > 0) return;
    if (mode === 'live' && !freeze()) return;
    const d = session.data;
    if (!d) return;
    const layer = e.currentTarget;
    const rect = layer.getBoundingClientRect();
    const at = (ev) => toImageCoords(ev.clientX - rect.left, ev.clientY - rect.top, rect.width, rect.height, d.width, d.height, session.fit);
    const p0 = at(e);
    // Grab the card square when the press lands on it (and the user is not placing the card anew).
    let kind = picking ? 'card' : 'yarn';
    if (!picking && session.card) {
      const c = toElementCoords(session.card.x, session.card.y, rect.width, rect.height, d.width, d.height, session.fit);
      if (Math.hypot(c.x - (e.clientX - rect.left), c.y - (e.clientY - rect.top)) < 28) kind = 'card';
    }
    layer.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    drag.current = { kind, id: e.pointerId, rect, at, last: e, raf: 0, sent: 0, moved: false };
    paintDrag(p0, kind, rect, true);
  }
  function paintDrag(p, kind, rect, first) {
    const d = session.data;
    const x = Math.min(d.width - 1, Math.max(0, p.x));
    const y = Math.min(d.height - 1, Math.max(0, p.y));
    if (!sampleAt(kind, x, y)) return;
    const el = toElementCoords(x, y, rect.width, rect.height, d.width, d.height, session.fit);
    const g = marksRef.current && marksRef.current.querySelector(`[data-kind="${kind}"]`);
    if (g) {
      g.setAttribute('transform', `translate(${el.x.toFixed(1)} ${el.y.toFixed(1)})`);
      g.style.visibility = '';
    }
    const res = resultFrom(session);
    const lp = loupeRef.current;
    if (lp) {
      const scale = toImageCoords(0, 0, rect.width, rect.height, d.width, d.height, session.fit).scale;
      const cv = lp.firstChild;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== LOUPE * dpr) cv.width = cv.height = LOUPE * dpr;
      const span = LOUPE / ZOOM / scale; // image pixels across the loupe
      const g2 = cv.getContext('2d');
      g2.imageSmoothingEnabled = false;
      g2.fillStyle = '#3a3540';
      g2.fillRect(0, 0, cv.width, cv.height);
      g2.drawImage(session.canvas, x - span / 2, y - span / 2, span, span, 0, 0, cv.width, cv.height);
      const pos = loupeAt(el.x, el.y, LOUPE, rect.width);
      lp.style.transform = `translate3d(${pos.x.toFixed(1)}px,${pos.y.toFixed(1)}px,0)`;
      const shown = res ? res.hex : '';
      lp.querySelector('.lhex').textContent = shown;
      lp.style.borderColor = shown || '';
      if (first) lp.classList.add('on');
    }
    const s = drag.current;
    const now = performance.now();
    if (res && s && (first || now - s.sent > LIVE_MS)) {
      s.sent = now;
      onColor(res);
    }
  }
  function onMove(e) {
    const s = drag.current;
    if (!s || e.pointerId !== s.id) return;
    s.last = e;
    s.moved = true;
    if (!s.raf)
      s.raf = requestAnimationFrame(() => {
        s.raf = 0;
        if (drag.current === s) paintDrag(s.at(s.last), s.kind, s.rect, false);
      });
  }
  function onUp(e) {
    const s = drag.current;
    if (!s || e.pointerId !== s.id) return;
    drag.current = null;
    cancelAnimationFrame(s.raf);
    if (e.type === 'pointerup') paintDrag(s.at(e), s.kind, s.rect, false);
    loupeRef.current && loupeRef.current.classList.remove('on');
    done(s.kind);
  }
  // Keyboard: Enter takes the photo; arrow keys move the sampler (the card while placing it).
  function onKey(e) {
    const d = session.data;
    if (!d) return;
    const kind = picking ? 'card' : 'yarn';
    const from = session[kind] || { x: d.width / 2, y: d.height / 2 };
    const p = nudge(from, e.key, e.shiftKey, d.width, d.height);
    if (!p) return;
    e.preventDefault();
    sampleAt(kind, p.x, p.y);
    done(kind);
  }
  function onClickKey(e) {
    if (e.detail !== 0) return; // pointer taps are handled by onDown and onUp
    if (mode === 'live') return freeze();
    const d = session.data;
    if (!d) return;
    const kind = picking ? 'card' : 'yarn';
    if (!session[kind]) sampleAt(kind, d.width / 2, d.height / 2);
    done(kind);
  }
  // The round camera button in the bottom bar: open the camera, take the photo, or start over.
  // A retake keeps the old photo until the camera is open.
  useEffect(() => {
    const shutter = () => (mode === 'live' ? freeze() : startCamera());
    addEventListener('yd:shutter', shutter);
    return () => removeEventListener('yd:shutter', shutter);
  }, [mode]);

  const d = session.data;
  const marks = [];
  if (d && holderRef.current) {
    const r = holderRef.current.getBoundingClientRect();
    const rad = patchRadius(d);
    for (const [kind, m] of [['card', session.card], ['yarn', session.yarn]]) {
      if (!m) continue;
      const p = toElementCoords(m.x, m.y, r.width, r.height, d.width, d.height, session.fit);
      const s = Math.max(18, rad * toImageCoords(0, 0, r.width, r.height, d.width, d.height, session.fit).scale);
      marks.push({ kind, ...p, s });
    }
  }
  const status = !session.yarn
    ? null
    : session.card
      ? { cls: 'ok', text: 'Light corrected' }
      : { cls: 'warn', text: 'Approximate · no card' };
  const hint = mode === 'idle' ? '' : picking ? 'Now tap the white card or paper' : session.yarn ? 'Drag the ring to fine-tune' : mode === 'live' ? 'Tap the yarn to sample · hold still' : 'Tap the yarn to sample';

  return (
    <div class="finder" data-mode={mode} data-compact={mode === 'idle' && hasColor ? 'true' : undefined}>
      {mode === 'live' && <video ref={videoRef} playsInline muted autoPlay aria-label="Camera preview" />}
      <div ref={holderRef} class="holder" />
      {mode !== 'idle' && (
        <button
          class="tap-layer"
          aria-label={mode === 'live' ? 'Take the photo' : picking ? 'Tap the white card in the picture' : 'Tap the yarn in the picture to sample its color'}
          aria-describedby="tap-help"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onClick={onClickKey}
          onKeyDown={onKey}
          data-testid="tap-layer"
        />
      )}
      <span id="tap-help" class="sr-only">
        Drag to move the sampler and watch the color. Arrow keys move it too.
      </span>
      <svg class="marks" aria-hidden="true" ref={marksRef}>
        {['card', 'yarn'].map((kind) => {
          const m = marks.find((x) => x.kind === kind);
          const sz = m ? m.s : 18;
          return kind === 'card' ? (
            <g key="c" class="mk" data-kind="card" transform={m ? `translate(${m.x} ${m.y})` : undefined} style={m ? '' : 'visibility:hidden'}>
              <rect x={-sz} y={-sz} width={sz * 2} height={sz * 2} rx="6" fill="none" stroke="#fbf7f0" stroke-width="3" stroke-dasharray="8 6" style="filter:url(#boil)" />
            </g>
          ) : (
            <g key="y" class="mk" data-kind="yarn" transform={m ? `translate(${m.x} ${m.y})` : undefined} style={m ? '' : 'visibility:hidden'} data-testid="yarn-mark">
              <g style="filter:url(#boil)">
                <circle r={sz + 10} fill="none" stroke="#fbf7f0" stroke-width="3" stroke-dasharray="10 8" />
                <path d={`M0 ${-sz - 26}v14M0 ${sz + 12}v14M${-sz - 26} 0h14M${sz + 12} 0h14`} stroke="#fbf7f0" stroke-width="3" stroke-linecap="round" />
              </g>
            </g>
          );
        })}
      </svg>
      <div class="loupe" ref={loupeRef} aria-hidden="true" data-testid="loupe">
        <canvas />
        <span class="cross" />
        <span class="lhex num" />
      </div>
      {status && (
        <div class={`status ${status.cls}`} role="status">
          {status.cls === 'ok' && Icon.check()}
          {status.text}
        </div>
      )}
      {mode !== 'idle' && (
        <button class="card-btn" aria-pressed={picking ? 'true' : 'false'} onClick={() => { if (mode === 'live') freeze(); setPicking((v) => !v); }}>
          {session.card && Icon.check()}
          white card
        </button>
      )}
      {hint && <p class="hint">{hint}</p>}
      {mode !== 'idle' && (
        <div class="tools">
          <button class="tool" onClick={() => fileRef.current?.click()}>
            {Icon.photo()}
            <span>Photo</span>
          </button>
          {mode === 'still' && (
            <button class="tool" aria-busy={busy ? 'true' : undefined} onClick={startCamera}>
              {Icon.camera(INK)}
              <span>{late ? 'Opening…' : 'Retake'}</span>
            </button>
          )}
        </div>
      )}
      {mode === 'idle' && (
        <div class="start">
          <h2>Find the color of your yarn</h2>
          <div class="row">
            <button class="btn big" aria-busy={busy ? 'true' : undefined} onClick={startCamera}>
              {Icon.camera('currentColor')} {late ? 'Opening…' : 'Open camera'}
            </button>
            <button class="btn big ghost-dark" onClick={() => fileRef.current?.click()}>
              {Icon.photo()} Choose a photo
            </button>
          </div>
          <More id="type-color" label="type a color" class="hex-fold">
            <HexForm onColor={onColor} />
          </More>
          {/* The message has its place before it comes, so nothing over it moves. */}
          <Swap
            on={err || 'none'}
            items={[
              { key: 'none', body: <p class="warn-text hold-place">{BAD_PHOTO}</p> },
              ...(err ? [{ key: err, body: <p class="warn-text" role="alert">{err}</p> }] : []),
            ]}
          />
        </div>
      )}
      {err && mode !== 'idle' && (
        <p class="hint top" role="alert">
          {err}
        </p>
      )}
      <input ref={fileRef} type="file" accept="image/*" class="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFile} data-testid="file" />
    </div>
  );
}
