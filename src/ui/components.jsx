import { useLayoutEffect, useMemo, useRef, useState, useEffect } from 'preact/hooks';
import { sketchPaths } from '../sketch.js';
import { ICONS, iconPaths, pathParts, strokeFor } from '../icon-paths.js';
import { INK } from '../ink.js';
import { toastMs } from '../toast.js';
import { Tint } from './tint.jsx';
import { places } from './use-place.js';

const RADIUS = { sm: 10, md: 14, lg: 20, xl: 28 };

// Outline paths are pure in (size, shape, seed), so they are cached across renders and screens.
const pathCache = new Map();
function roughPaths(key, make) {
  let p = pathCache.get(key);
  if (!p) {
    p = make();
    if (pathCache.size > 1500) pathCache.delete(pathCache.keys().next().value);
    pathCache.set(key, p);
  }
  return p;
}

// One shared observer: an outline is measured and drawn only when it comes near the screen,
// so a list of 300 cards draws the dozen that are visible, not all of them.
let io = null;
const seen = new WeakMap();
function watch(el, cb) {
  if (typeof IntersectionObserver === 'undefined') return cb(), () => {};
  io ||= new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const f = seen.get(e.target);
        io.unobserve(e.target);
        seen.delete(e.target);
        f && f();
      }
    },
    { rootMargin: '400px 0px' },
  );
  seen.set(el, cb);
  io.observe(el);
  return () => {
    seen.delete(el);
    io.unobserve(el);
  };
}

// Hand-drawn outline (src/sketch.js) behind the children.
export function Sketch({ as: Tag = 'div', shape = 'box', radius = 'md', seed = 'x', dashed = false, stroke = INK, strokeWidth = 2, class: cls = '', children, ...rest }) {
  const ref = useRef(null);
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    let ro = null;
    const start = () => {
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      ro = new ResizeObserver(measure);
      ro.observe(el);
    };
    // Near the screen now: draw in this frame (no flash of a missing outline). Else: when it comes near.
    const r = el.getBoundingClientRect();
    // Back in history: the page scrolls to their place after this drawing, so look there.
    const top = places.want ? places.want - scrollY : 0;
    const near = typeof innerHeight === 'undefined' || (r.top < top + innerHeight + 400 && r.bottom > top - 400);
    const stop = near ? (start(), () => {}) : watch(el, start);
    return () => {
      stop();
      ro && ro.disconnect();
    };
  }, [Tag]);
  const paths = useMemo(() => {
    if (!size || size.w < 4 || size.h < 4) return [];
    const { w, h } = size;
    const r = RADIUS[radius] ?? 14;
    return roughPaths(`${shape}|${r}|${seed}|${w}|${h}`, () => sketchPaths({ shape, w, h, r, seed }));
  }, [size, shape, radius, seed]);
  return (
    <Tag ref={ref} class={`sk ${cls}`} {...rest}>
      <svg class="sk-svg" aria-hidden="true" focusable="false">
        {paths.map((d, i) => (
          <path key={i} d={d} stroke={stroke} stroke-width={i ? strokeWidth * 0.8 : strokeWidth} fill="none" stroke-linecap="round" stroke-dasharray={dashed ? '7 6' : undefined} />
        ))}
      </svg>
      {children}
    </Tag>
  );
}

export function Btn({ kind = 'ghost', seed, class: cls = '', children, ...rest }) {
  if (kind === 'primary') return <button class={`btn primary ${cls}`} {...rest}>{children}</button>;
  return (
    <Sketch as="button" seed={seed || String(children)} radius="md" class={`btn ${cls}`} {...rest}>
      {children}
    </Sketch>
  );
}

// Shared wobble filter for doodles. Rendered once in the app.
export function Boil() {
  return (
    <svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
      <filter id="boil">
        <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" />
        <feDisplacementMap in="SourceGraphic" scale="2.6" />
      </filter>
    </svg>
  );
}

// Color fill is plain CSS under a stroke-only Rough outline, so the two always line up.
// right: a second color for the right half, to compare the two.
// fades: another color fades in.
export function Swatch({ hex, right = hex, size = 60, seed = 'sw', fades = false }) {
  return (
    <Sketch shape="circle" seed={seed} strokeWidth={2.5} class="swatch" style={`width:${size}px;height:${size}px`}>
      {fades ? (
        <Tint id={hex} hex={hex} shape={({ fill, class: cls = '', ref }) => <span class={`fill ${cls}`} ref={ref} style={`background:${fill}`} />} />
      ) : (
        <span class="fill" style={`background:${right === hex ? hex : `linear-gradient(90deg, ${hex} 50%, ${right} 50%)`}`} />
      )}
    </Sketch>
  );
}

export function YarnBall({ size = 34, color = INK }) {
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true" style="filter:url(#boil)">
      <circle cx="17" cy="17" r="13" fill="none" stroke={color} stroke-width="2.2" />
      <path d="M6 14c7-4 15-4 22 2M5 20c8-3 16-2 23 3M10 7c5 6 7 14 5 23M20 5c-2 8-1 16 4 24" fill="none" stroke={color} stroke-width="1.8" stroke-linecap="round" />
    </svg>
  );
}

// The sign of "your color": a small yarn ball in the color (the ball of the bin doodle).
export function OwnMark({ hex, size = 22 }) {
  return (
    <svg class="own-mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style="filter:url(#boil);flex:none">
      <circle cx="12" cy="12" r="9.5" fill={hex} stroke={INK} stroke-width="2" />
      <path d="M4.5 10c5-3 10-3 15 1M8.5 3.5c-1.5 5.5-1.5 11 1 16.5" fill="none" stroke={INK} stroke-opacity="0.45" stroke-width="1.5" stroke-linecap="round" />
    </svg>
  );
}

// Hand-drawn UI icon from src/icon-paths.js (rules: docs/doodle-icons.md). The line is the
// ink color (currentColor) and renders ICON_PX (2.4 px) wide at every size; the shared Boil filter gives the wobble.
export function Doodle({ name, size = 24, filled = false, color = 'currentColor' }) {
  return (
    <svg class="ic" width={size} height={size} viewBox="0 0 48 48" fill="none" stroke={color} stroke-width={strokeFor(size)} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="filter:url(#boil)">
      {/* Safari sizes the filter from the box of the shapes. A flat icon (minus) has no height, so Safari drew nothing. */}
      <path d="M0 0h48v48H0z" stroke="none" />
      {iconPaths(ICONS, name).map((p, i) => {
        const { d, fill } = pathParts(p, filled);
        return <path key={i} d={d} fill={fill ? color : undefined} />;
      })}
    </svg>
  );
}

export const Icon = {
  camera: (c = 'currentColor') => <Doodle name="camera" size={40} color={c} />,
  book: () => <Doodle name="journal" size={28} />,
  jar: () => <Doodle name="shelf" size={28} />,
  back: () => <Doodle name="back" size={28} />,
  save: (filled) => <Doodle name="save" size={28} filled={filled} />,
  search: () => <Doodle name="search" size={26} />,
  x: () => <Doodle name="x" size={26} />,
  check: () => <Doodle name="check" size={22} />,
  chevron: () => <Doodle name="chevron" size={26} />,
  info: () => <Doodle name="info" size={28} />,
  photo: () => <Doodle name="image" size={26} />,
  plus: (size = 26) => <Doodle name="plus" size={size} />,
  minus: (size = 26) => <Doodle name="minus" size={size} />,
  grip: () => <Doodle name="grip" size={24} />,
  help: () => <Doodle name="help" size={30} />,
  bag: () => <Doodle name="bag" size={24} />,
  trash: () => <Doodle name="trash" size={24} />,
  quill: (size = 22) => <Doodle name="quill" size={size} />,
};

// The toast rises in (--spring) and, when it goes, fades out and drops a little for TOAST_OUT_MS before it
// leaves the page (FEEL.md section 12: never show or go in one frame). A new message is a new element, so it rises again.
const TOAST_OUT_MS = 180; // --dur
// How far the toast goes up so that it does not cover a row of buttons (for example Get the recipe).
export const toastLift = (toast, row, gap = 12) => (row && row.top < toast.bottom && row.bottom > toast.top ? toast.bottom - row.top + gap : 0);
// The rows that the user needs while a toast shows: the main button, and "more" on the recipe card.
const ROWS = '.result-actions, .save-bar, .rc-do > .more > .fold';
// The same for each row, from the lowest one up: over one row it can come on the next one.
export const toastLiftAll = (toast, rows) =>
  [...rows].sort((a, b) => b.top - a.top).reduce((up, row) => up + toastLift({ top: toast.top - up, bottom: toast.bottom - up }, row), 0);
// placed: it is in a place that the screen keeps free for it (.toast-place), not over the page.
export function Toast({ toast, onClose, placed = false }) {
  const last = useRef(null);
  const box = useRef(null);
  const n = useRef(0);
  const [, tick] = useState(0);
  if (toast && toast !== last.current) {
    last.current = toast;
    n.current++;
  }
  // The message that a finger, the mouse or the focus holds: its time starts again when the user lets it go.
  const [held, setHeld] = useState(null);
  const hold = () => setHeld(toast);
  const free = () => setHeld(null);
  useEffect(() => {
    if (!toast || held === toast) return undefined;
    const t = setTimeout(onClose, toastMs(toast));
    return () => clearTimeout(t);
  }, [toast, held]);
  useEffect(() => {
    if (toast || !last.current) return undefined;
    const t = setTimeout(() => {
      last.current = null;
      tick((x) => x + 1);
    }, TOAST_OUT_MS);
    return () => clearTimeout(t);
  }, [toast]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!toast || !el || placed) return;
    const rows = [...document.querySelectorAll(ROWS)].map((e) => e.getBoundingClientRect());
    // offsetTop leaves out the move of the enter animation.
    el.style.setProperty('--toast-lift', `${toastLiftAll({ top: el.offsetTop, bottom: el.offsetTop + el.offsetHeight }, rows)}px`);
  }, [toast]);
  const draw = toast || last.current;
  if (!draw) return null;
  return (
    <div ref={box} key={n.current} class={toast ? 'toast' : 'toast leaving'} role="status" aria-hidden={toast ? undefined : 'true'} onPointerEnter={hold} onPointerLeave={free} onFocusIn={hold} onFocusOut={free}>
      <span>{draw.text}</span>
      {draw.action && (
        <button
          tabIndex={toast ? undefined : -1}
          onClick={() => {
            draw.action.run();
            onClose();
          }}
        >
          {draw.action.label}
        </button>
      )}
    </div>
  );
}

export const ROLE_LABEL = { cyan: 'Cyan', magenta: 'Magenta', yellow: 'Yellow', black: 'Black' };
export const ROLE_SHORT = { cyan: 'C', magenta: 'M', yellow: 'Y', black: 'K' };

// The one header of every screen (DESIGN.md "Layout grid"). Fixed slots, so the
// shared parts sit on the same lines on every screen: lead (back), title, action, avatar on one
// 44 px row, then sub (crumbs and a count line). size: 'root' (tab screens, large title), 'sub'
// (pushed screens) or 'brand' (camera). The avatar slot is always there; without an avatar
// (the profile, which is the avatar's own page) it stays empty, so the title does not move.
export function ScreenHeader({ size = 'sub', back, title, brand, action, avatar, crumbs, sub }) {
  return (
    <header class={`hdr hdr--${size}${back ? ' has-lead' : ''}`} data-testid="screen-header">
      {back && (
        <div class="hdr-lead">
          <Sketch as="a" href={back.href} class="btn icon-btn" seed={back.seed || 'back'} aria-label={back.label} onClick={back.onClick}>
            {Icon.back()}
          </Sketch>
        </div>
      )}
      <div class="hdr-title">{brand || <h1>{title}</h1>}</div>
      {action && <div class="hdr-action">{action}</div>}
      <div class="hdr-avatar">{avatar}</div>
      {(crumbs || sub != null) && (
        <div class="hdr-sub">
          {crumbs}
          {sub != null && <p>{sub}</p>}
        </div>
      )}
    </header>
  );
}
