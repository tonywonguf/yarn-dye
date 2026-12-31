// The full screen photo with pinch zoom and the markers of the taps.
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './components.jsx';
import { useMediaUrl } from './media-url.js';
import { INK } from '../ink.js';
import { keepIn, zoomAt } from '../gesture.js';

const clampZoom = (z) => Math.min(6, Math.max(1, z));

export function PhotoViewer({ entry, media, onClose }) {
  // A batch passes its own photo key (bphoto:, src/media.js).
  const url = useMediaUrl(media, entry.photoKey || 'photo:' + entry.photoId);
  const dlg = useRef(null);
  const stage = useRef(null);
  const [t, setT] = useState({ z: 1, x: 0, y: 0 });
  const pts = useRef(new Map());
  const g = useRef(null);
  const lastTap = useRef(0);
  const w = (entry.photoSize && entry.photoSize.w) || 4;
  const h = (entry.photoSize && entry.photoSize.h) || 3;
  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) d.showModal();
  }, []);
  // Keep the photo inside the frame when zoomed.
  const size = (el) => ({ w: el.offsetWidth, h: el.offsetHeight });
  const bound = (n) => (stage.current ? keepIn(n, size(stage.current.firstElementChild), size(stage.current)) : { z: 1, x: 0, y: 0 });
  const down = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const now = performance.now();
    const s = stage.current.getBoundingClientRect();
    const at = zoomAt(2.5, e.clientX - s.left - s.width / 2, e.clientY - s.top - s.height / 2);
    if (pts.current.size === 1) {
      if (now - lastTap.current < 300) {
        setT((o) => (o.z > 1 ? { z: 1, x: 0, y: 0 } : bound(at)));
        lastTap.current = 0;
      } else lastTap.current = now;
    }
    g.current = start(t);
  };
  const start = (from) => {
    const p = [...pts.current.values()];
    const c = p.length > 1 ? { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 } : p[0];
    const dist = p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0;
    return { from, c, dist, n: p.length };
  };
  const move = (e) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.current;
    const p = [...pts.current.values()];
    if (!s || p.length !== s.n) return;
    const c = p.length > 1 ? { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 } : p[0];
    if (p.length > 1 && s.dist > 0) {
      const z = clampZoom((s.from.z * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)) / s.dist);
      setT(bound({ z, x: s.from.x + (c.x - s.c.x), y: s.from.y + (c.y - s.c.y) }));
    } else if (s.from.z > 1) setT(bound({ z: s.from.z, x: s.from.x + (c.x - s.c.x), y: s.from.y + (c.y - s.c.y) }));
  };
  const up = (e) => {
    pts.current.delete(e.pointerId);
    g.current = pts.current.size ? start(t) : null;
  };
  // The dialog closes before it goes away, so the browser gives the focus back to the button that opened it.
  const close = () => {
    dlg.current?.close();
    onClose();
  };
  const marker = (p, kind) => {
    if (!p) return null;
    const cx = p.x * w;
    const cy = p.y * h;
    const r = Math.min(w, h) * 0.035;
    return kind === 'card' ? (
      <g data-testid="marker-card">
        <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} fill="none" stroke={INK} stroke-width={r * 0.32} />
        <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} fill="none" stroke="#fbf7f0" stroke-width={r * 0.14} />
      </g>
    ) : (
      <g data-testid="marker-tap">
        <circle cx={cx} cy={cy} r={r} fill="none" stroke={INK} stroke-width={r * 0.32} />
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#fbf7f0" stroke-width={r * 0.14} />
      </g>
    );
  };
  return (
    <dialog ref={dlg} class="viewer" aria-label="Full reference photo" onCancel={(e) => (e.preventDefault(), close())}>
      <div class="viewer-bar">
        <span class="note">pinch or double-tap to zoom</span>
        <button type="button" class="viewer-x" aria-label="Close photo" onClick={close}>
          {Icon.x()}
        </button>
      </div>
      {url === null && <p class="viewer-none">This photo is not on this phone.</p>}
      <div class="viewer-stage" ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="viewer-stage">
        <div class="viewer-img" style={`aspect-ratio:${w}/${h};--ar:${w / h};transform:translate(${t.x}px,${t.y}px) scale(${t.z})`} data-zoom={t.z.toFixed(2)}>
          {url && <img src={url} alt="The full photo this color was picked from" width={w} height={h} draggable={false} />}
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
            {marker(entry.tap, 'tap')}
            {marker(entry.card, 'card')}
          </svg>
        </div>
      </div>
      <p class="viewer-legend">
        <span>○ your tap</span>
        {entry.card && <span>□ white card</span>}
      </p>
    </dialog>
  );
}
