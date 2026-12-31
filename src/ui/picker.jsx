// The yarn-ball color picker for their avatar.
// A hue ring of wound yarn around their live yarn ball. Drag the knot around the ring for the hue;
// drag the ball itself for the shade (up lighter, down deeper, left soft, right bright).
// Every pointer move writes straight to the SVG in one animation frame: no re-render while dragging.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { TextInput } from './text-fields.jsx';
import { parseHex } from '../color.js';
import { nearestName } from '../named.js';
import { angleAt, pointAt, shadeAt, shadePoint, keyStep, hexToHsl, hslToHex, normalizeHex, inkOn, INK } from '../picker.js';
import { Icon } from './components.jsx';

const R = 124; // ring center line
const RING_W = 26;
const BALL = 66;
const PAD = BALL * 0.66; // shade dot stays inside the ball
const SEG = 72;

function arc(a0, a1, r) {
  const p0 = pointAt(a0, r);
  const p1 = pointAt(a1, r);
  return `M${p0.x.toFixed(2)} ${p0.y.toFixed(2)}A${r} ${r} 0 0 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
}
// One arc of the ring per 5 degrees, each in its own hue.
const RING = Array.from({ length: SEG }, (_, i) => {
  const a = (i * 360) / SEG;
  return { d: arc(a - 0.6, a + 360 / SEG + 0.6, R), c: `hsl(${a} 78% 58%)` };
});
// Wound strands across the ring, so it reads as yarn, not a gradient.
const STRANDS = Array.from({ length: 36 }, (_, i) => {
  const a = i * 10;
  const p0 = pointAt(a, R - RING_W / 2 + 2);
  const p1 = pointAt(a + 7, R + RING_W / 2 - 2);
  return `M${p0.x.toFixed(1)} ${p0.y.toFixed(1)}L${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
}).join('');
const B = BALL;
const LINES = [
  `M${-B * 0.9} ${-B * 0.25}c${B * 0.6} ${-B * 0.35} ${B * 1.2} ${-B * 0.3} ${B * 1.75} ${B * 0.15}`,
  `M${-B * 0.95} ${B * 0.2}c${B * 0.65} ${-B * 0.3} ${B * 1.3} ${-B * 0.2} ${B * 1.85} ${B * 0.25}`,
  `M${-B * 0.55} ${-B * 0.8}c${B * 0.4} ${B * 0.5} ${B * 0.55} ${B * 1.1} ${B * 0.35} ${B * 1.7}`,
  `M${B * 0.2} ${-B * 0.95}c${-B * 0.15} ${B * 0.6} ${-B * 0.05} ${B * 1.2} ${B * 0.4} ${B * 1.75}`,
];

const nameOf = (hex) => nearestName(parseHex(hex)).name;
const valueText = (hex) => `${nameOf(hex)}, ${hex}`;

export function YarnPicker({ value, onCommit, recent = [], journal = [], shelf = [], onEyedropper, onPicked }) {
  const svg = useRef(null);
  const el = useRef({});
  const st = useRef(hexToHsl(value) || { h: 0, s: 70, l: 60 });
  const drag = useRef(null);
  const frame = useRef(0);
  const hexIn = useRef(null);
  const exact = useRef(null); // a hex the user typed or picked, kept exactly (no HSL round trip)
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  // The picks as they were at this open. A new one goes into "recent" and out of the rows under it,
  // so the skeins would move under their finger while the user picks.
  const [groups] = useState(() =>
    [
      ['recent', recent],
      ['from your journal', journal],
      ['from your shelf', shelf],
    ].filter(([, list]) => list.length),
  );

  // Paint the current state straight into the SVG. At most once per animation frame.
  const paint = () => {
    frame.current = 0;
    const e = el.current;
    if (!e.ball) return;
    const s = st.current;
    const hex = exact.current || hslToHex(s);
    const knot = pointAt(s.h, R);
    e.knot.setAttribute('transform', `translate(${knot.x.toFixed(1)} ${knot.y.toFixed(1)})`);
    e.knotFill.setAttribute('fill', `hsl(${s.h} 78% 58%)`);
    e.ball.setAttribute('fill', hex);
    const ink = inkOn(hex);
    if (e.lines.dataset.ink !== ink) {
      e.lines.dataset.ink = ink;
      e.lines.setAttribute('stroke', ink);
      e.dot.setAttribute('stroke', ink);
    }
    const d = shadePoint(s.s, s.l, PAD);
    e.dot.setAttribute('transform', `translate(${d.x.toFixed(1)} ${d.y.toFixed(1)})`);
    const vt = valueText(hex);
    e.ring.setAttribute('aria-valuenow', String(Math.round(s.h)));
    e.ring.setAttribute('aria-valuetext', `hue ${Math.round(s.h)} degrees, ${vt}`);
    e.pad.setAttribute('aria-valuenow', String(Math.round(s.l)));
    e.pad.setAttribute('aria-valuetext', `lightness ${Math.round(s.l)}%, saturation ${Math.round(s.s)}%, ${vt}`);
    e.name.textContent = nameOf(hex);
    if (document.activeElement !== hexIn.current) hexIn.current.value = hex;
    svg.current.dataset.hex = hex;
  };
  const schedule = () => {
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  };

  // Outside changes (a quick pick, the eyedropper, sync) move the picker when no finger is down.
  // Colors this picker sent up and not yet seen back. Their echo must not undo newer input.
  const sent = useRef([]);
  // Layout effect: on open, the picker shows its value before the first paint, so a key typed
  // right after opening is not overwritten by a late sync.
  useLayoutEffect(() => {
    if (drag.current) return;
    const at = sent.current.indexOf(value);
    if (at >= 0) {
      sent.current = sent.current.slice(at + 1);
      return;
    }
    sent.current = [];
    if (value && value !== hslToHex(st.current)) {
      st.current = hexToHsl(value, st.current.h) || st.current;
      exact.current = value;
    }
    setText(value);
    paint();
    exact.current = null;
  }, [value]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const commit = () => {
    const hex = exact.current || hslToHex(st.current);
    exact.current = null;
    setText(hex);
    setBad(false);
    if (hex !== value && hex !== sent.current[sent.current.length - 1]) {
      sent.current = [...sent.current, hex].slice(-8);
      onCommit(hex);
    }
  };

  // Pointer position in the SVG's own units (the rect is read once, on pointer down).
  const local = (e, rect) => {
    const k = 300 / rect.width;
    return { x: (e.clientX - rect.left) * k - 150, y: (e.clientY - rect.top) * k - 150 };
  };
  const apply = (d, e) => {
    exact.current = null;
    const p = local(e, d.rect);
    if (d.kind === 'hue') st.current = { ...st.current, h: Math.round(angleAt(p.x, p.y) * 10) / 10 };
    else st.current = { ...st.current, ...shadeAt(p.x, p.y, PAD) };
    schedule();
  };
  const down = (e) => {
    const rect = svg.current.getBoundingClientRect();
    const p = local(e, rect);
    const dist = Math.hypot(p.x, p.y);
    const kind = dist <= BALL + 8 ? 'shade' : dist >= R - RING_W && dist <= R + RING_W ? 'hue' : null;
    if (!kind) return;
    e.preventDefault();
    drag.current = { rect, kind, id: e.pointerId };
    svg.current.setPointerCapture?.(e.pointerId);
    svg.current.classList.add('dragging', kind === 'hue' ? 'drag-hue' : 'drag-shade');
    (kind === 'hue' ? el.current.ring : el.current.pad).focus({ preventScroll: true });
    apply(drag.current, e);
  };
  const move = (e) => {
    const d = drag.current;
    if (d && e.pointerId === d.id) apply(d, e);
  };
  const up = (e) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    if (e.type === 'pointerup') apply(d, e); // the finger's last spot, even if a move was coalesced
    drag.current = null;
    svg.current.classList.remove('dragging', 'drag-hue', 'drag-shade');
    cancelAnimationFrame(frame.current);
    paint();
    commit();
  };
  const key = (target) => (e) => {
    const next = keyStep(st.current, target, e.key, e.shiftKey);
    if (!next) return;
    e.preventDefault();
    exact.current = null;
    st.current = next;
    paint();
    commit();
  };
  const typed = (v) => {
    setText(v);
    const hex = normalizeHex(v);
    setBad(!hex && v.trim().length > 0);
    if (hex) {
      st.current = hexToHsl(hex, st.current.h);
      exact.current = hex;
      schedule();
    }
  };
  // Enter or blur: commit what the field shows, even if no input event ran before.
  const commitTyped = (v) => {
    const hex = normalizeHex(v);
    if (!hex) return false;
    st.current = hexToHsl(hex, st.current.h);
    exact.current = hex;
    paint();
    commit();
    return true;
  };
  const pick = (hex) => {
    st.current = hexToHsl(hex, st.current.h);
    exact.current = hex;
    paint();
    commit();
    if (onPicked) onPicked();
  };
  const ref = (k) => (n) => (el.current[k] = n);

  return (
    <div class="yp">
      <svg ref={svg} class="yp-svg" viewBox="-150 -150 300 300" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="yarn-picker">
        <g filter="url(#boil)" aria-hidden="true">
          {RING.map((s, i) => (
            <path key={i} d={s.d} stroke={s.c} stroke-width={RING_W} fill="none" />
          ))}
          <path d={STRANDS} stroke={INK} stroke-opacity="0.22" stroke-width="1.6" stroke-linecap="round" fill="none" />
          <circle r={R - RING_W / 2} fill="none" stroke={INK} stroke-width="2.2" />
          <circle r={R + RING_W / 2} fill="none" stroke={INK} stroke-width="2.2" />
        </g>
        <g class="yp-hints" aria-hidden="true">
          <text y={-BALL - 14}>lighter</text>
          <text y={BALL + 26}>deeper</text>
          <text x={-BALL - 21} y="5">soft</text>
          <text x={BALL + 23} y="5">bright</text>
        </g>
        <g ref={ref('ring')} class="yp-ring" role="slider" tabindex="0" aria-label="Yarn hue: drag the knot around the ring, or use the arrow keys" aria-valuemin="0" aria-valuemax="359" onKeyDown={key('hue')}>
          <g ref={ref('knot')} class="yp-knot" data-testid="hue-knot">
            <g class="yp-knot-in">
              <circle r="17" fill="#fffdf9" stroke={INK} stroke-width="2.6" />
              <circle ref={ref('knotFill')} r="10" stroke={INK} stroke-width="1.6" />
              <path d="M-6 -3c4 3 8 3 12 0M-6 3c4-3 8-3 12 0" stroke={INK} stroke-width="1.4" fill="none" stroke-linecap="round" />
            </g>
          </g>
        </g>
        <g ref={ref('pad')} class="yp-pad" role="slider" tabindex="0" aria-label="Yarn shade: drag the ball up for lighter, down for deeper, left for softer, right for brighter. Arrow keys work too" aria-valuemin="8" aria-valuemax="92" onKeyDown={key('shade')} data-testid="shade-pad">
          <g class="yp-ball">
            <g class="yp-thread" aria-hidden="true">
              <path d={`M${B * 0.5} ${B * 0.8}c14 14 32 12 36 0s-8-18-17-10`} fill="none" stroke={INK} stroke-width="3" stroke-linecap="round" />
            </g>
            <circle ref={ref('ball')} r={B} />
            <g ref={ref('lines')} fill="none" stroke-width="3" stroke-linecap="round" stroke-opacity="0.5" filter="url(#boil)" aria-hidden="true">
              {LINES.map((d) => (
                <path d={d} key={d} />
              ))}
            </g>
            <circle r={B} fill="none" stroke={INK} stroke-width="3" filter="url(#boil)" />
            <g ref={ref('dot')} class="yp-dot" data-testid="shade-dot">
              <circle r="9" fill="none" stroke-width="3" />
            </g>
          </g>
        </g>
      </svg>

      <div class="yp-row">
        <label class="yp-hex" for="yp-hex">
          <span class="k muted">hex</span>
          <TextInput
            id="yp-hex"
            inputRef={hexIn}
            class="num"
            value={text}
            maxLength={7}
            spellcheck={false}
            autoComplete="off"
            autoCapitalize="characters"
            aria-invalid={bad ? 'true' : 'false'}
            aria-describedby="yp-name"
            onInput={(e) => typed(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const ok = normalizeHex(e.currentTarget.value);
              e.currentTarget.blur();
              if (ok && onPicked) onPicked();
            }}
            onBlur={(e) => {
              if (commitTyped(e.currentTarget.value)) return;
              setBad(false);
              setText(hslToHex(st.current));
            }}
          />
        </label>
        <span class="yp-name hand" id="yp-name" ref={ref('name')} />
        {bad && <p class="note yp-bad">Type 3 or 6 hex digits, like #F96 or #FF6F61.</p>}
      </div>
      {onEyedropper && (
        <button type="button" class="btn small yp-drop" onClick={onEyedropper}>
          {Icon.camera()} pick it from a photo
        </button>
      )}

      {groups.map(([label, list]) => (
        <div class="yp-picks" role="group" aria-label={label} key={label}>
          <span class="k muted">{label}</span>
          <div class="yp-skeins">
            {list.map((hex) => (
              <button type="button" class="yp-skein" key={hex} aria-label={`Use ${hex}`} aria-pressed={hex === value ? 'true' : 'false'} onClick={() => pick(hex)} data-testid="quick-pick">
                <svg viewBox="0 0 40 26" aria-hidden="true">
                  <path d="M3 13c0-6 8-9 17-9s17 3 17 9-8 9-17 9S3 19 3 13z" fill={hex} stroke={INK} stroke-width="2" />
                  <path d="M7 11c8-4 18-4 26 0M7 15c8-3 18-3 26 0" fill="none" stroke={inkOn(hex)} stroke-opacity="0.45" stroke-width="1.4" stroke-linecap="round" />
                </svg>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
