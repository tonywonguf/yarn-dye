// The bottom sheet of the app, on a native modal dialog.
import { useEffect, useRef } from 'preact/hooks';
import { Icon, Swatch } from './components.jsx';
import { releaseCurve, releaseVelocity, rubberUp, sheetCloses } from '../gesture.js';
import { clearKeyboard, lockScroll, watchKeyboard } from '../viewport.js';
import { atEnd, flip } from '../fold.js';

// While `active`, keep the room for the keyboard (--kb) on the element in `ref` current, and lock the page scroll.
function useVisualViewport(ref, active, typing, busy) {
  useEffect(() => {
    if (!active || !ref.current) return;
    // A change of the room moves the sheet on the soft spring, not in one frame.
    const stopKb = watchKeyboard(window, ref.current, { typing, busy, onShift: (el, top) => flip([el], [top]) });
    const unlock = lockScroll(document);
    return () => {
      stopKb();
      unlock();
    };
  }, [active]);
}

// Bottom sheet on a native modal dialog: focus stays inside, Esc, tap outside,
// swipe down (FEEL.md S6) and the close button all close it. The drag follows the finger,
// the release starts at the finger speed (S7), a cancelled touch never closes (S5),
// a motion in flight can be caught (S8) and ends on transitionend or a backup timer (S9).
// closedby="any" gives light dismiss natively (a tap outside fires cancel, which slides the sheet out).
// Browsers without it (Safari) keep the backdrop tap handler.
const NATIVE_LIGHT_DISMISS = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Current translateY of an element, as drawn right now (also in the middle of a transition).
const shownY = (el) => {
  const m = getComputedStyle(el).transform;
  return m && m !== 'none' ? new DOMMatrix(m).m42 : 0;
};
export const SHEET_MARK = 32; // height of the drawing before the title
const cssTime = (el) => parseFloat(getComputedStyle(el).transitionDuration) * 1000 || 0;
// The place of the panel under the screen: down by its own height and the room for the keyboard.
const under = (p) => `translateY(${p.parentElement.offsetHeight}px)`;
// about: what the sheet is about, before the title: a hex (color ball) or an own small drawing. The page behind is
// under the scrim or out of view, so the head carries it (DESIGN.md, sheets). tall: almost the full screen, for a picture.
// typing: a field in the sheet gets the focus when it opens, so the sheet keeps room for the keyboard from the start.
export function Sheet({ open, onClose, title, about = null, id, tall = false, typing = false, children }) {
  const ref = useRef(null);
  const panel = useRef(null);
  const drag = useRef(null);
  // The motion in flight: { id, kind: 'open' | 'close' | 'back', cancel }. A new motion or a catch replaces it.
  const motion = useRef({ id: 0 });
  // A close that the parent asked for (open went false) must not call onClose again:
  // the parent may already show the next sheet.
  const openNow = useRef(open);
  openNow.current = open;
  // While the sheet slides out, keep the last title and body: the parent has often cleared them.
  const last = useRef({ title, about, children });
  // The back gesture or a link changes the screen below: the sheet belongs to the old screen, so it closes.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const off = () => close.current();
    addEventListener('hashchange', off);
    return () => removeEventListener('hashchange', off);
  }, [open]);
  if (open) last.current = { title, about, children };
  const view = last.current;
  // The sheet sits on the keyboard and the page behind does not scroll.
  useVisualViewport(ref, open, typing, () => motion.current.kind === 'close');
  // Stop whatever motion is in flight; later ends of it do nothing.
  const stop = () => {
    motion.current.cancel?.();
    motion.current = { id: motion.current.id + 1 };
    ref.current?.classList.remove('still');
  };
  const resetLook = () => {
    const d = ref.current;
    if (!d) return;
    d.classList.remove('closing', 'dragging', 'holding', 'slide-away');
    d.inert = false;
    d.removeAttribute('aria-hidden');
    d.style.removeProperty('--sheet-dim');
    d.style.removeProperty('--sheet-t');
    d.style.removeProperty('--sheet-ease');
    if (panel.current) {
      panel.current.style.transition = '';
      panel.current.style.transform = '';
    }
  };
  // The last close motion ended and called onClose: the parent's close that follows needs no motion.
  const slidOut = useRef(false);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      // Opened again while it slides away (see below): go back up from where it is drawn.
      const from = d.classList.contains('slide-away') && panel.current ? shownY(panel.current) : null;
      stop();
      drag.current = null;
      slidOut.current = false;
      resetLook();
      // FEEL.md section 12: a sheet that replaces an open sheet takes over its backdrop at full strength,
      // so the screen does not get lighter between the two (no flash). The old backdrop goes at once.
      const others = [...document.querySelectorAll('dialog.sheet-dlg[open], dialog.sheet-dlg.slide-away')].filter((x) => x !== d);
      d.classList.remove('handoff-out');
      d.classList.toggle('handoff', others.length > 0);
      others.forEach((x) => x.classList.add('handoff-out'));
      d.showModal();
      // First focus goes to the title, so a tap open shows no focus ring on the close button (FEEL.md F5). Not the
      // autofocus attribute: every closed sheet is in the page, and the page would run autofocus on each screen load.
      // A child that focuses its own field (NameSheet) runs its effect later and wins.
      d.querySelector('.sheet-head h2')?.focus({ preventScroll: true });
      if (from === null) hold();
      else back(from, 0);
    } else if (open && d.open && motion.current.kind === 'close') {
      // Opened again while it slid out: go back up from where it is.
      stop();
      resetLook();
    }
    if (!open && d.open) {
      drag.current = null;
      // A close that the parent asked for (an action in the sheet, or another sheet takes over) slides out
      // like a close by the button (FEEL.md section 12), unless a close motion already ended.
      if (slidOut.current || reduced()) {
        stop();
        d.close();
        clearKeyboard(d);
      } else if (motion.current.kind !== 'close') {
        // The parent has moved on. The dialog closes at once, so the page takes taps again at once (a modal dialog
        // that slides out would block them for the whole slide), and it stays drawn with its own scrim until it has
        // slid out (class slide-away, FEEL.md F2). It takes no taps and is not in the accessibility tree, so a sheet
        // that takes over is the only one that answers.
        d.inert = true;
        d.setAttribute('aria-hidden', 'true');
        d.classList.add('slide-away', 'closing', 'holding');
        d.close();
        stop();
        painted(() => slideOut(() => (d.classList.remove('slide-away'), clearKeyboard(d))));
      }
    }
  }, [open]);
  // Start a motion after the frame that lays out and paints what changed: the sheet of an open, or the screen behind
  // after a save. In Safari that frame can take 70 ms or more, and a transition that starts in it loses that time and
  // jumps (FEEL.md section 12). A catch, a close or a new open in between cancels it.
  function painted(start) {
    const mine = motion.current.id;
    requestAnimationFrame(() => requestAnimationFrame(() => ref.current && motion.current.id === mine && start()));
  }
  // Hold the panel down (and the backdrop clear) for the first frame of an open, then let the CSS transition run.
  function hold() {
    const d = ref.current;
    const p = panel.current;
    if (!d || !p || reduced()) return;
    d.classList.add('holding');
    p.style.transition = 'none';
    p.style.transform = under(p);
    painted(() => {
      d.classList.remove('holding');
      p.style.transition = '';
      p.style.transform = '';
      moves('open', cssTime(p), () => {});
    });
  }
  // On the end of a close: the dialog that gave its backdrop to this one gets it back.
  const giveBack = () => document.querySelectorAll('dialog.sheet-dlg.handoff-out').forEach((x) => x !== ref.current && x.classList.remove('handoff-out'));
  useEffect(() => stop, []);
  // The panel starts a motion of this kind and time now. done runs one time, at its end, if no other motion takes over.
  // The scrim moves with it and ends with it (class still): WebKit also draws a scrim at its start place for one frame
  // at the end of its transition (src/fold.js atEnd), and the page behind the sheet flashed.
  const moves = (kind, duration, done) => {
    const mine = motion.current.id;
    motion.current.kind = kind;
    const cancel = atEnd(panel.current, duration, () => {
      motion.current = { id: mine + 1 };
      ref.current.classList.add('still');
      done();
    });
    if (motion.current.id === mine) motion.current.cancel = cancel;
  };
  // Run a motion of the panel to `to` (under(p) or '').
  const run = (kind, remaining, v, to, done) => {
    stop();
    const d = ref.current;
    const p = panel.current;
    const { duration, easing } = releaseCurve(remaining, v);
    d.style.setProperty('--sheet-t', `${duration}ms`);
    // The backdrop moves on the same curve as the panel (FEEL.md section 12, no lead).
    d.style.setProperty('--sheet-ease', easing);
    d.classList.remove('dragging');
    if (kind === 'close') d.classList.add('closing');
    d.style.removeProperty('--sheet-dim');
    p.style.transition = duration ? `transform ${duration}ms ${easing}` : 'none';
    p.style.transform = to;
    moves(kind, duration, done);
  };
  const closeNow = () => {
    slidOut.current = true;
    giveBack();
    onClose();
  };
  // Release of a drag that closes: starts at the finger speed (S7).
  function flingClose(v) {
    const d = ref.current;
    if (!d || !d.open) return;
    if (reduced()) return onClose();
    const p = panel.current;
    run('close', p.parentElement.offsetHeight - shownY(p), v, under(p), closeNow);
  }
  // Button, tap outside, Escape: the sheet close class (FEEL.md S11).
  function requestClose() {
    const d = ref.current;
    if (!d || !d.open || motion.current.kind === 'close') return;
    if (reduced()) return onClose();
    drag.current = null;
    slideOut(closeNow);
  }
  // Slide the panel out with the sheet close class.
  function slideOut(done) {
    const d = ref.current;
    const p = panel.current;
    stop();
    d.style.removeProperty('--sheet-t');
    d.style.removeProperty('--sheet-ease');
    d.style.removeProperty('--sheet-dim');
    d.classList.remove('dragging', 'holding');
    d.classList.add('closing');
    p.style.transition = '';
    p.style.transform = under(p);
    moves('close', cssTime(p), () => (giveBack(), done()));
  }
  const down = (e) => {
    if (e.target.closest('button')) return;
    if (drag.current) return; // a second finger: the first one owns the drag
    const p = panel.current;
    const d = ref.current;
    // Catch: stop where the sheet is drawn right now, then go on from there.
    const base = shownY(p);
    stop();
    d.classList.remove('closing', 'holding');
    d.classList.add('dragging');
    p.style.transition = 'none';
    p.style.transform = `translateY(${base}px)`;
    d.style.setProperty('--sheet-dim', String(Math.min(1, Math.max(0, 1 - base / (p.offsetHeight || 1)))));
    drag.current = { id: e.pointerId, y0: e.clientY, base, h: p.offsetHeight || 1, off: base, samples: [{ t: e.timeStamp, y: e.clientY }] };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    const s = drag.current;
    if (!s || e.pointerId !== s.id) return;
    s.samples.push({ t: e.timeStamp, y: e.clientY });
    if (s.samples.length > 32) s.samples.shift();
    s.off = rubberUp(s.base + (e.clientY - s.y0));
    panel.current.style.transform = `translateY(${s.off}px)`;
    // The scrim gets lighter as the sheet goes down (where ::backdrop cannot read it, it stays dark).
    ref.current.style.setProperty('--sheet-dim', String(Math.min(1, Math.max(0, 1 - s.off / s.h))));
  };
  const finishDrag = (e, canceled) => {
    const s = drag.current;
    if (!s || e.pointerId !== s.id) return;
    drag.current = null;
    if (!canceled) {
      const v = releaseVelocity(s.samples, e.timeStamp);
      if (sheetCloses(s.off, v, s.h)) return flingClose(v);
      return back(s.off, -v);
    }
    back(s.off, 0);
  };
  const back = (off, v) => {
    if (reduced()) return resetLook();
    run('back', Math.abs(off), v, '', () => ref.current.classList.remove('closing'));
  };
  const up = (e) => finishDrag(e, false);
  const cancel = (e) => finishDrag(e, true);
  return (
    <dialog
      ref={ref}
      class={tall ? 'sheet-dlg tall' : 'sheet-dlg'}
      closedby="any"
      aria-labelledby={id}
      onClose={() => openNow.current && onClose()}
      onCancel={(e) => {
        e.preventDefault();
        requestClose();
      }}
      onClick={NATIVE_LIGHT_DISMISS ? undefined : (e) => e.target === e.currentTarget && requestClose()}
    >
      {/* FEEL.md S12: the panel moves inside a box that clips and never scrolls; the scroll reset is a backup for browsers without overflow: clip. */}
      <div class="sheet-clip" onScroll={(e) => e.target === e.currentTarget && (e.currentTarget.scrollTop = 0)}>
      <div ref={panel} class="sheet-panel">
        <div class="sheet-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel}>
          <div class="grab" />
          {view.about && (
            <span class="sheet-about" aria-hidden="true">
              {typeof view.about === 'string' ? <Swatch hex={view.about} size={SHEET_MARK} seed="about" /> : view.about}
            </span>
          )}
          <h2 id={id} tabIndex={-1}>
            {view.title}
          </h2>
          <button type="button" class="sheet-x" aria-label="Close" onClick={requestClose}>
            {Icon.x()}
          </button>
        </div>
        <div class="sheet-body">{view.children}</div>
      </div>
      </div>
    </dialog>
  );
}
