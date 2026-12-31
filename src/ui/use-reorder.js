// Drag a row of a list to a new place by its grip.
import { useLayoutEffect, useRef } from 'preact/hooks';
import { reorderTarget, shiftFor } from '../colorway.js';

// Drag a part by its grip (FEEL.md 6b): it follows the finger 1:1, the others move aside,
// the release drops it in its new place with the small settle bounce.
// Drag to reorder rows by part id (FEEL.md 6b). ids: the part ids in shown order. onMove(from, to) by
// index in ids. A drag is cancelled when the list changes under it (a sync, another edit).
export function useReorder(listRef, ids, onMove, sel = '.cw-part') {
  const drag = useRef(null);
  const flip = useRef(null);
  const key = ids.join('|');
  const rows = () => (listRef.current ? [...listRef.current.querySelectorAll(`:scope > ${sel}`)] : []);
  const clear = (list) => {
    for (const r of rows()) {
      r.style.transition = 'none';
      r.style.transform = '';
    }
    list.classList.remove('dragging');
  };
  const down = (e, i) => {
    if (drag.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const list = listRef.current;
    const els = rows();
    if (!list || !els[i]) return;
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
    const heights = els.map((r) => r.offsetHeight + gap);
    drag.current = { id: e.pointerId, from: i, to: i, y0: e.clientY, dy: 0, heights, top: els[i].offsetTop, key, partId: ids[i] };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    list.classList.add('dragging');
    els[i].classList.add('lifted');
    els[i].style.transition = 'none';
    e.preventDefault();
  };
  const move = (e) => {
    const s = drag.current;
    if (!s || e.pointerId !== s.id) return;
    if (s.key !== key) return end(e, true);
    s.dy = e.clientY - s.y0;
    const els = rows();
    if (!els[s.from]) return end(e, true);
    els[s.from].style.transform = `translateY(${s.dy}px)`;
    const to = reorderTarget(s.from, s.dy, s.heights);
    if (to !== s.to) {
      s.to = to;
      els.forEach((r, k) => {
        if (k === s.from) return;
        r.style.transition = '';
        r.style.transform = `translateY(${shiftFor(k, s.from, to, s.heights[s.from])}px)`;
      });
    }
  };
  const end = (e, canceled) => {
    const s = drag.current;
    if (!s || e.pointerId !== s.id) return;
    drag.current = null;
    const list = listRef.current;
    const els = rows();
    const el = els[s.from];
    if (el) el.classList.remove('lifted');
    if (!list || !el || s.key !== key) {
      // The list changed under the finger: drop nothing, put every row back.
      for (const r of els) {
        r.style.transition = 'none';
        r.style.transform = '';
        r.classList.remove('lifted');
      }
      if (list) list.classList.remove('dragging');
      return;
    }
    if (canceled || s.to === s.from) {
      // A cancelled touch is not a move: everything goes back (FEEL.md O3).
      els.forEach((r, k) => {
        r.style.transition = k === s.from ? 'transform var(--dur-spring) var(--spring)' : '';
        r.style.transform = '';
      });
      list.classList.remove('dragging');
      return;
    }
    // Drop: commit now, then play the last bit of the motion from where the finger left it (FLIP).
    flip.current = { id: s.partId, top: s.top + s.dy };
    onMove(s.from, s.to);
  };
  // After the new order renders: neighbors are already in place; the dropped row settles.
  useLayoutEffect(() => {
    const f = flip.current;
    if (!f || !listRef.current) return;
    flip.current = null;
    const list = listRef.current;
    clear(list);
    const el = list.querySelector(`:scope > [data-part="${f.id}"]`);
    if (!el) return;
    el.style.transform = `translateY(${f.top - el.offsetTop}px)`;
    el.getBoundingClientRect();
    el.style.transition = 'transform var(--dur-spring) var(--spring)';
    el.style.transform = '';
    el.querySelector('.cw-grip')?.focus({ preventScroll: true });
  }, [key]);
  return { down, move, up: (e) => end(e, false), cancel: (e) => end(e, true) };
}
