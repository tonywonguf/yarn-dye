// Shared pieces used by the screens after the camera (loaded with them, not in the first load).
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon, Sketch, OwnMark } from './components.jsx';
import { foldTarget, toggleFold } from '../fold.js';
import { INK } from '../ink.js';
import { usePlace } from './use-place.js';

// Render a long list in pages: the first page at once, the next when the end comes near. Back in history draws as
// many as before.
export function useProgressive(list, page = 40) {
  const [n, setN] = usePlace('n', page);
  const end = useRef(null);
  useEffect(() => {
    const el = end.current;
    if (!el || n >= list.length || typeof IntersectionObserver === 'undefined') return undefined;
    const o = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setN((x) => x + page), { rootMargin: '600px 0px' });
    o.observe(el);
    return () => o.disconnect();
  }, [n, list.length]);
  const more = n < list.length;
  return [more ? list.slice(0, n) : list, more ? <div ref={end} class="more-sentinel" aria-hidden="true" /> : null];
}

// A search with no match, and the way out of it (children: one button).
export function NoMatch({ children }) {
  return (
    <div class="empty" data-testid="no-match">
      <Skein hex="#fffdf9" height={70} />
      <span class="hand">no match</span>
      {children}
    </div>
  );
}

export function Chip({ pressed, children, seed, class: cls = '', ...rest }) {
  return (
    <Sketch as="button" type="button" shape="pill" seed={seed || String(children)} class={`chip ${cls}`} aria-pressed={pressed ? 'true' : 'false'} {...rest}>
      {children}
    </Sketch>
  );
}

export function Jar({ hex, size = 44 }) {
  return (
    <svg width={size} height={size * 1.18} viewBox="0 0 44 52" aria-hidden="true" style="filter:url(#boil);flex:none">
      <rect x="9" y="3" width="26" height="8" rx="2" fill="#fffdf9" stroke={INK} stroke-width="2.2" />
      <path d="M7 13h30l-2 34c0 2-2 3-4 3H13c-2 0-4-1-4-3z" fill="#fffdf9" stroke={INK} stroke-width="2.2" />
      <path d="M9 26h26l-1 21c0 1.5-1.5 2-3 2H13c-1.5 0-3-.5-3-2z" fill={hex} />
      <path d="M7 13h30l-2 34c0 2-2 3-4 3H13c-2 0-4-1-4-3z" fill="none" stroke={INK} stroke-width="2.2" />
    </svg>
  );
}

export function Skein({ hex, height = 86 }) {
  return (
    <svg width="100%" height={height} viewBox="0 0 150 86" aria-hidden="true" style="filter:url(#boil)">
      <path d="M14 43c0-20 30-30 61-30s61 10 61 30-30 30-61 30S14 63 14 43z" fill={hex} stroke={INK} stroke-width="2.5" />
      <path d="M24 36c30-12 72-12 102 0M22 46c34-10 72-10 106 0M28 56c30-8 64-8 94 0" fill="none" stroke={INK} stroke-opacity="0.35" stroke-width="2" stroke-linecap="round" />
      <path d="M136 43c6 2 8 8 4 14" fill="none" stroke={INK} stroke-width="2" stroke-linecap="round" />
    </svg>
  );
}

// A project bag: a tote with handles and the colors inside peeking out as yarn balls.
export function BagDoodle({ colors = [] }) {
  const balls = colors.slice(0, 3);
  // Centered: one ball in the middle, two side by side, three in a little heap.
  const at = [[[60, 28]], [[50, 29], [70, 27]], [[42, 30], [61, 26], [79, 31]]][Math.max(0, balls.length - 1)];
  return (
    <svg width="100%" height="78" viewBox="0 0 120 78" aria-hidden="true" style="filter:url(#boil)">
      <path d="M40 24c0-14 10-20 20-20s20 6 20 20" fill="none" stroke={INK} stroke-width="2.4" stroke-linecap="round" />
      {balls.map((c, i) => (
        <g key={i}>
          <circle cx={at[i][0]} cy={at[i][1]} r="10" fill={c} stroke={INK} stroke-width="2" />
          <path d={`M${at[i][0] - 8} ${at[i][1] - 2}c5-3 11-3 16 1M${at[i][0] - 3} ${at[i][1] - 9}c-2 6-2 12 1 18`} fill="none" stroke={INK} stroke-opacity="0.45" stroke-width="1.5" stroke-linecap="round" />
        </g>
      ))}
      <path d="M22 32h76l-6 40c0 2-2 3-4 3H32c-2 0-4-1-4-3z" fill="#fffdf9" stroke={INK} stroke-width="2.4" stroke-linejoin="round" />
      <path d="M30 44c20 4 40 4 60 0" fill="none" stroke={INK} stroke-opacity="0.35" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 5" />
    </svg>
  );
}

// Center-pull yarn cake: how undyed yarn sits on their yarn shelf.
const UNDYED = '#F1E6D2';
export function Cake({ hex = UNDYED, size = 44 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style="filter:url(#boil);flex:none">
      <path d="M6 16v17c0 5 8 9 18 9s18-4 18-9V16" fill={hex} stroke={INK} stroke-width="2.2" />
      <path d="M10 22l7 16M18 24l6 17M28 24l5 17M36 22l4 13" fill="none" stroke={INK} stroke-opacity="0.35" stroke-width="1.6" stroke-linecap="round" />
      <ellipse cx="24" cy="16" rx="18" ry="7.5" fill={hex} stroke={INK} stroke-width="2.2" />
      <path d="M12 15c6-4 18-4 24 0M14 18c6 2 14 2 20 0" fill="none" stroke={INK} stroke-opacity="0.35" stroke-width="1.6" stroke-linecap="round" />
      <ellipse cx="24" cy="16" rx="4" ry="1.7" fill={INK} fill-opacity="0.55" />
      <path d="M28 16c4 1 6 -3 10 -1" fill="none" stroke={INK} stroke-width="1.8" stroke-linecap="round" />
    </svg>
  );
}

// Two or more links that look like one sketched switch (shelf: dyes and yarn; journal: journal and my colors).
// tabs: [{ href, current, id, icon, text }]
function PillTabs({ label, tabs, class: cls = '' }) {
  return (
    <nav class={`pill-tabs ${cls}`} aria-label={label}>
      {tabs.map((t) => (
        <Sketch as="a" shape="pill" seed={'tab-' + t.id} href={t.href} class="chip" aria-current={t.current ? 'page' : undefined} data-testid={'tab-' + t.id} key={t.id}>
          {t.icon} {t.text}
        </Sketch>
      ))}
    </nav>
  );
}

// Journal and my colors, on top of the journal. The count needs no colors chunk.
export function JournalTabs({ at, colors }) {
  const n = colors.filter((c) => !c.gone).length;
  return (
    <PillTabs
      label="Journal"
      tabs={[
        { id: 'journal', href: '#/journal', current: at === 'journal', icon: Icon.book(), text: 'journal' },
        { id: 'colors', href: '#/journal/colors', current: at === 'colors', icon: <OwnMark hex="#9FD4C1" size={20} />, text: n ? `my colors · ${n}` : 'my colors' },
      ]}
    />
  );
}

// Dyes or yarn on top of both shelf tabs.
export function ShelfTabs({ at }) {
  return (
    <PillTabs
      label="Shelf"
      class="shelf-tabs"
      tabs={[
        { id: 'dyes', href: '#/shelf', current: at === 'dyes', icon: <Jar hex="#E5197E" size={20} />, text: 'dyes' },
        { id: 'yarn', href: '#/shelf/yarn', current: at === 'yarn', icon: <Cake size={22} />, text: 'yarn' },
      ]}
    />
  );
}

// A part of a screen that opens in place (motion: src/fold.js, FEEL.md section 12). `sub` says what is inside,
// or what is filled in: a text, or a function of the open state. `start` is the state at the first draw,
// `onToggle` gets their choice at the tap, and `force` opens it (an error in a field inside it). With `title` the fold
// opens from the head of a card: the heading on the left, the value in use as the button, the label for screen readers.
// `under` is between the button and what opens, and shows in both states.
export function More({ id, label, sub = '', under = null, start = false, onToggle, force = 0, class: cls = '', title, soft = false, children }) {
  const [open, setOpen] = useState(start);
  const body = useRef(null);
  useEffect(() => {
    if (force) setOpen(true);
  }, [force]);
  const tap = () => {
    const to = foldTarget(body.current, open);
    if (onToggle) onToggle(to);
    toggleFold(body.current, to, setOpen);
  };
  const button = (
    <button type="button" class="fold" aria-expanded={open ? 'true' : 'false'} aria-controls={id} onClick={tap}>
      <span class={title ? 'sr-only' : 'fold-name'}>{label}</span>{' '}
      <span class="fold-sub num">{typeof sub === 'function' ? sub(open) : sub}</span>
      <span class="chev" aria-hidden="true">{Icon.chevron()}</span>
    </button>
  );
  return (
    <section class="more" aria-label={label}>
      {title ? (
        <div class="fold-head">
          <h2>{title}</h2>
          {button}
        </div>
      ) : (
        button
      )}
      {under}
      <div class={`more-body ${cls}`} id={id} ref={body} hidden={!open} data-soft={soft ? '' : undefined}>
        {children}
      </div>
    </section>
  );
}

// Small round "?" that opens an explainer. The tap area is 44px.
export function InfoBtn({ label, onClick, class: cls = '' }) {
  return (
    <button type="button" class={`info-btn ${cls}`} aria-label={label} aria-haspopup="dialog" onClick={onClick}>
      {Icon.help()}
    </button>
  );
}
