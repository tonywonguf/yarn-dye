// Component tests for the fold motion (src/fold.js, FEEL.md section 12).
// Small fake elements stand in for the DOM: each has a parent, children, a style object and a top that the test sets.
import { test, expect, describe as group, beforeEach, afterEach } from 'bun:test';
import { springValue } from '../src/spring.js';
import {
  flipDeltas,
  nestedDeltas,
  followers,
  toggleFold,
  flip,
  flipFold,
  foldTarget,
  FADE_IN_MS,
  FADE_OUT_MS,
  OPEN_FROM,
  MOVE_MS,
  MAX_STEP_MS,
  moveAt,
  stepMs,
  atEnd,
  BACKUP_MS,
  EARLY_MS,
} from '../src/fold.js';

function el(name, cls = '', kids = []) {
  const e = {
    name,
    cls,
    top: 0,
    style: {},
    parentElement: null,
    children: kids,
    listeners: {},
    matches: (sel) => sel === '.' + cls,
    contains(x) {
      for (let n = x; n; n = n.parentElement) if (n === e) return true;
      return false;
    },
    getBoundingClientRect: () => ({ top: e.top }),
    addEventListener(t, f) {
      e.listeners[t] = f;
    },
    removeEventListener(t) {
      delete e.listeners[t];
    },
  };
  kids.forEach((k, i) => {
    k.parentElement = e;
    k.nextElementSibling = kids[i + 1] || null;
  });
  return e;
}

group('flipDeltas and nestedDeltas', () => {
  test('the move back to the old place; less than 0.5 px is no move', () => {
    expect(flipDeltas([100, 200, 300], [100, 260, 300.4])).toEqual([null, -60, null]);
    expect(flipDeltas([100], [99.5])).toEqual([0.5]);
  });

  test('an element inside a moved element keeps only the rest of its move', () => {
    expect(nestedDeltas([-60, -60, -80], [-1, 0, 0])).toEqual([-60, null, -20]);
    // It did not move, so it goes against the move of what holds it.
    expect(nestedDeltas([-60, null, null], [-1, 0, 1])).toEqual([-60, 60, null]);
    expect(nestedDeltas([-60, -40], [-1, -1])).toEqual([-60, -40]);
    expect(nestedDeltas([null, -40], [-1, 0])).toEqual([null, -40]);
    expect(nestedDeltas([-60, -60.4], [-1, 0])).toEqual([-60, null]);
  });
});

group('moveAt and stepMs', () => {
  test('the place on the soft spring, and 1 from the end of the move', () => {
    expect(moveAt(0)).toBe(0);
    expect(moveAt(84)).toBeCloseTo(springValue(84), 12);
    expect(moveAt(84)).toBeGreaterThan(0.49);
    expect(moveAt(84)).toBeLessThan(0.51);
    expect(moveAt(MOVE_MS - 1)).toBeLessThan(1);
    expect(moveAt(MOVE_MS - 1)).toBeGreaterThan(0.998);
    expect(moveAt(MOVE_MS)).toBe(1);
    expect(moveAt(MOVE_MS + 50)).toBe(1);
  });

  test('a frame adds its time, at most MAX_STEP_MS, never less than 0', () => {
    expect(stepMs(100, 1000, 1016)).toBe(116);
    expect(stepMs(100, 1000, 1000 + MAX_STEP_MS)).toBe(100 + MAX_STEP_MS);
    expect(stepMs(100, 1000, 1075)).toBe(100 + MAX_STEP_MS);
    expect(stepMs(100, 1000, 990)).toBe(100);
    expect(MAX_STEP_MS).toBe(34);
  });
});

group('followers', () => {
  test('all children of the screen and the elements after the fold inside its block, not the fold', () => {
    const fold = el('fold');
    const after = el('after');
    const before = el('before');
    const card = el('card', '', [before, fold, after]);
    const tail = el('tail');
    const head = el('head');
    const screen = el('screen', 'screen', [head, card, tail]);
    el('root', '', [screen]);
    expect(followers(fold).map((x) => x.name)).toEqual(['head', 'card', 'tail', 'after']);
  });

  test('a fold that is a child of the screen', () => {
    const fold = el('fold');
    const screen = el('screen', 'screen', [el('a'), fold, el('b')]);
    expect(followers(fold).map((x) => x.name)).toEqual(['a', 'b']);
    expect(screen.children.length).toBe(3);
  });

  test('a wrapper with display: contents has no box, so its children are the ones that move', () => {
    const real = globalThis.getComputedStyle;
    globalThis.getComputedStyle = (x) => ({ display: x.name.startsWith('col') ? 'contents' : 'block' });
    try {
      const fold = el('fold');
      const card = el('card', '', [fold, el('after')]);
      el('screen', 'screen', [el('head'), el('col-pot', '', [card, el('expect')]), el('col-do', '', [el('steps'), el('actions')])]);
      expect(followers(fold).map((x) => x.name)).toEqual(['head', 'card', 'expect', 'steps', 'actions', 'after']);
    } finally {
      globalThis.getComputedStyle = real;
    }
  });

  test('no screen: the elements after the fold up to the root', () => {
    const fold = el('fold');
    el('root', '', [el('box', '', [fold, el('x')]), el('y')]);
    expect(followers(fold).map((x) => x.name)).toEqual(['x', 'y']);
    expect(followers(fold, '.other').map((x) => x.name)).toEqual(['x', 'y']);
  });
});

group('toggleFold', () => {
  let frames;
  let timers;
  let reduce;
  let cleared;
  let now;
  // One frame: the callbacks get the frame time, which goes up by `ms`.
  const flush = (ms = 16) => {
    now += ms;
    const f = frames;
    frames = [];
    f.forEach((x) => x(now));
  };
  // Frames until no callback is left (max 200).
  const runOut = (ms = 16) => {
    for (let i = 0; i < 200 && frames.length; i++) flush(ms);
    return frames.length;
  };
  beforeEach(() => {
    frames = [];
    now = 1000;
    timers = [];
    reduce = false;
    cleared = [];
    globalThis.__realClearTimeout = globalThis.clearTimeout;
    globalThis.clearTimeout = (t) => cleared.push(t);
    globalThis.requestAnimationFrame = (f) => frames.push(f);
    globalThis.matchMedia = () => ({ matches: reduce });
    globalThis.document = { documentElement: {}, addEventListener() {}, removeEventListener() {} };
    globalThis.__realSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (f, ms) => {
      const t = [f, ms];
      timers.push(t);
      return t;
    };
  });
  afterEach(() => {
    delete globalThis.requestAnimationFrame;
    delete globalThis.matchMedia;
    delete globalThis.document;
    globalThis.setTimeout = globalThis.__realSetTimeout;
    globalThis.clearTimeout = globalThis.__realClearTimeout;
  });

  // A screen: a header, a block with the fold and a row under it, and a footer.
  function scene() {
    const fold = el('fold');
    const row = el('row');
    const block = el('block', '', [fold, row]);
    const header = el('header');
    const footer = el('footer');
    const screen = el('screen', 'screen', [header, block, footer]);
    header.top = 0;
    block.top = 50;
    row.top = 100;
    footer.top = 200;
    const layout = (open) => {
      row.top = open ? 300 : 100;
      footer.top = open ? 400 : 200;
    };
    return { fold, row, block, header, footer, screen, layout };
  }

  test('open: the fold shows clear, the content under it is held at its old place, then moves on the spring', () => {
    const s = scene();
    const calls = [];
    toggleFold(s.fold, true, (o) => {
      calls.push(o);
      s.layout(o);
    });
    expect(calls).toEqual([true]);
    expect(s.fold.style).toEqual({ transition: 'none', opacity: OPEN_FROM, willChange: 'opacity' });
    flush(); // frame 1: hold, and the fade starts (hold() read the layout first)
    expect(s.row.style).toEqual({ transition: 'none', transform: 'translateY(-200px)', willChange: 'transform' });
    expect(s.footer.style).toEqual({ transition: 'none', transform: 'translateY(-200px)', willChange: 'transform' });
    expect(s.header.style).toEqual({});
    expect(s.block.style).toEqual({});
    expect(s.fold.style).toEqual({
      transition: `opacity ${FADE_IN_MS}ms var(--ease-out)`,
      opacity: '',
      willChange: 'opacity',
    });
    flush(); // frame 2: release (no move yet: the move starts at this frame time)
    expect(s.row.style.transform).toBe('translateY(-200px)');
    flush(16); // frame 3: 16 ms of the spring
    expect(s.row.style.transform).toBe(`translateY(${-200 * (1 - springValue(16))}px)`);
    expect(s.footer.style.transform).toBe(s.row.style.transform);
    expect(s.row.style.transition).toBe('none'); // a CSS transition of the element does not join in
    flush(16);
    expect(s.row.style.transform).toBe(`translateY(${-200 * (1 - springValue(32))}px)`);
    // The end: no transform, no transition, no will-change (FEEL.md N7), the fold hint goes too.
    expect(runOut()).toBe(0);
    expect(s.row.style).toEqual({ transition: '', transform: '', willChange: '' });
    expect(s.footer.style).toEqual({ transition: '', transform: '', willChange: '' });
    expect(s.fold.style.willChange).toBe('');
    expect(s.header.style).toEqual({});
  });

  test('flip: an element moves from the place before a layout change, from the next frame', () => {
    const s = scene();
    const before = [s.footer.top];
    s.footer.top = 120; // the layout changed (the sheet moved up over the keyboard)
    flip([s.footer, s.row], [before[0], s.row.top]);
    expect(s.footer.style).toEqual({ transition: 'none', transform: 'translateY(80px)', willChange: 'transform' });
    expect(s.row.style).toEqual({}); // it did not move
    flush(); // release
    flush(16);
    expect(s.footer.style.transform).toBe(`translateY(${80 * (1 - springValue(16))}px)`);
    expect(runOut()).toBe(0);
    expect(s.footer.style).toEqual({ transition: '', transform: '', willChange: '' });
    // The nearest part that holds it counts, in each order of the list.
    flip([s.block, s.screen, s.row], [s.block.top + 50, s.screen.top + 30, s.row.top + 50]);
    expect([s.block, s.screen, s.row].map((e) => e.style.transform || '')).toEqual(['translateY(20px)', 'translateY(30px)', '']);
    expect(runOut()).toBe(0);
    flip([s.row], [s.row.top]); // nothing moved: no frame
    expect(frames.length).toBe(0);
    reduce = true;
    flip([s.footer], [0]);
    expect(s.footer.style.transform).toBe('');
    expect(frames.length).toBe(0);
  });

  test('a slow frame moves by at most MAX_STEP_MS of the curve, and the move ends at MOVE_MS of curve time', () => {
    const s = scene();
    toggleFold(s.fold, true, (o) => s.layout(o));
    flush();
    flush();
    flush(75); // a frame of 75 ms
    expect(s.row.style.transform).toBe(`translateY(${-200 * (1 - springValue(MAX_STEP_MS))}px)`);
    let n = 0;
    while (frames.length && n < 100) {
      flush(16);
      n++;
    }
    // 460 ms of curve time: 34 ms in the slow frame, then 16 ms frames.
    expect(n).toBe(Math.ceil((MOVE_MS - MAX_STEP_MS) / 16));
    expect(s.row.style.transform).toBe('');
  });

  test('the fade hint goes at once when nothing moves', () => {
    const fold = el('fold');
    el('screen', 'screen', [el('head'), fold]);
    toggleFold(fold, true, () => {});
    expect(fold.style.willChange).toBe('opacity');
    flush();
    flush();
    expect(fold.style.willChange).toBe('');
    expect(frames.length).toBe(0);
  });

  test('a new move takes over the elements of a move that still runs; the old move goes on with the rest', () => {
    const s = scene();
    toggleFold(s.fold, true, (o) => s.layout(o));
    flush();
    flush();
    flush(16);
    // A second fold on the same screen holds only the footer.
    const other = el('other');
    s.footer.top = 400;
    const screen2 = el('screen', 'screen', [other, s.footer]);
    s.footer.parentElement = screen2;
    toggleFold(other, true, () => (s.footer.top = 450));
    flush(); // hold of the second move, a frame of the first
    expect(s.footer.style.transform).toBe('translateY(-50px)');
    const rowAt = s.row.style.transform;
    expect(rowAt).not.toBe('');
    flush(16);
    expect(s.row.style.transform).not.toBe(rowAt); // the first move goes on for the row
    expect(s.footer.style.transform).toBe('translateY(-50px)'); // release frame of the second move
    expect(runOut()).toBe(0);
    expect(s.row.style).toEqual({ transition: '', transform: '', willChange: '' });
    expect(s.footer.style).toEqual({ transition: '', transform: '', willChange: '' });
  });

  test('a new move on all elements stops the old one, which then writes nothing more', () => {
    const s = scene();
    toggleFold(s.fold, true, (o) => s.layout(o));
    flush();
    flush();
    flush(16);
    toggleFold(s.fold, false, (o) => s.layout(o));
    timers.at(-1)[0]();
    flush(); // hold of the close (the old move stops first)
    expect(s.row.style).toEqual({ transition: 'none', transform: 'translateY(200px)', willChange: 'transform' });
    flush(16); // release frame of the close
    expect(s.row.style.transform).toBe('translateY(200px)');
    expect(runOut()).toBe(0);
    expect(s.row.style).toEqual({ transition: '', transform: '', willChange: '' });
  });

  test('close: the fold fades out first, then goes, and the content under it moves up', () => {
    const s = scene();
    s.layout(true);
    const calls = [];
    toggleFold(s.fold, false, (o) => {
      calls.push(o);
      s.layout(o);
    });
    expect(s.fold.style).toEqual({
      transition: `opacity ${FADE_OUT_MS}ms var(--ease-out)`,
      opacity: '0',
      willChange: '',
    });
    expect(calls).toEqual([]);
    expect(timers.map((t) => t[1])).toEqual([FADE_OUT_MS]);
    timers[0][0]();
    expect(calls).toEqual([false]);
    flush();
    expect(s.row.style).toEqual({ transition: 'none', transform: 'translateY(200px)', willChange: 'transform' });
    expect(s.fold.style).toEqual({ transition: '', opacity: '', willChange: '' });
    flush();
    flush(16);
    expect(s.footer.style.transform).toBe(`translateY(${200 * (1 - springValue(16))}px)`);
    expect(runOut()).toBe(0);
    expect(s.footer.style).toEqual({ transition: '', transform: '', willChange: '' });
  });

  // The fade of a fold, whose time stands at `at` ms when a timer ends.
  const fading = (at, playState = 'running') => {
    const s = scene();
    s.layout(true);
    const fade = { transitionProperty: 'opacity', playState, currentTime: at };
    s.fold.getAnimations = () => [{ transitionProperty: 'transform', playState: 'running', currentTime: 0 }, fade];
    const calls = [];
    toggleFold(s.fold, false, (o) => {
      calls.push(o);
      s.layout(o);
    });
    const end = (i) => timers[i][0]();
    return { ...s, fade, calls, end, waits: () => timers.map((t) => t[1]) };
  };

  test('close on a busy phone: the fade that started late gets its time, then the fold goes', () => {
    const f = fading(50);
    f.end(0);
    expect(f.calls).toEqual([]);
    expect(f.waits()).toEqual([FADE_OUT_MS, 70]);
    f.fade.currentTime = FADE_OUT_MS;
    f.end(1);
    expect(f.calls).toEqual([false]);
    expect(timers.length).toBe(2);
  });

  test('close: a fade with one frame left, or one that ended, does not wait', () => {
    for (const [at, state] of [[FADE_OUT_MS - 20, 'running'], [FADE_OUT_MS, 'finished'], [null, 'idle']]) {
      timers = [];
      const f = fading(at, state);
      f.end(0);
      expect(f.calls).toEqual([false]);
      expect(timers.length).toBe(1);
    }
    timers = [];
    const f = fading(FADE_OUT_MS - 21);
    f.end(0);
    expect(f.waits()).toEqual([FADE_OUT_MS, 21]);
  });

  test('close: a fade that stands still (a hidden page) waits BACKUP_MS more in all', () => {
    const f = fading(60);
    f.end(0);
    f.end(1);
    expect(f.waits()).toEqual([FADE_OUT_MS, 60, 40]);
    expect(f.calls).toEqual([]);
    f.end(2);
    expect(f.calls).toEqual([false]);
    expect(f.waits().slice(1).reduce((n, x) => n + x)).toBe(BACKUP_MS);
    // A fade that did not start has no time.
    timers = [];
    const g = fading(null);
    g.end(0);
    g.end(1);
    expect(g.waits()).toEqual([FADE_OUT_MS, BACKUP_MS]);
    expect(g.calls).toEqual([false]);
  });

  test('a tap in the time that a late fade gets opens the fold again', () => {
    const f = fading(50);
    f.end(0);
    expect(foldTarget(f.fold, true)).toBe(true);
    flipFold(f.fold, true, () => f.calls.push('x'));
    expect(cleared).toEqual([timers[1]]);
    expect(f.fold.style.opacity).toBe('');
    expect(f.calls).toEqual([]);
  });

  test('a moved block holds its children with it (nested move)', () => {
    const s = scene();
    // The fold sits in the header area: the whole block moves, the row inside it moves by the same amount.
    const layout = (o) => {
      s.block.top = o ? 150 : 50;
      s.row.top = o ? 200 : 100;
      s.footer.top = o ? 300 : 200;
    };
    const fold = el('fold2');
    s.header.children = [fold];
    fold.parentElement = s.header;
    fold.nextElementSibling = null;
    toggleFold(fold, true, layout);
    flush();
    expect(s.block.style.transform).toBe('translateY(-100px)');
    expect(s.row.style).toEqual({});
    expect(s.footer.style.transform).toBe('translateY(-100px)');
  });

  test('a tap during the fade-out of a close opens it again; a second close does nothing', () => {
    const s = scene();
    s.layout(true);
    const calls = [];
    const apply = (o) => {
      calls.push(o);
      s.layout(o);
    };
    toggleFold(s.fold, false, apply);
    expect(timers.length).toBe(1);
    toggleFold(s.fold, false, apply); // a second close (for example a second pick)
    expect(timers.length).toBe(1);
    expect(s.fold.style.opacity).toBe('0');
    expect(foldTarget(s.fold, true)).toBe(true); // saved at the tap: open
    expect(foldTarget(null, true)).toBe(false);
    expect(foldTarget(null, false)).toBe(true);
    flipFold(s.fold, true, apply); // the state is still open: the toggle means "open again"
    expect(s.fold.style).toEqual({
      transition: `opacity ${FADE_IN_MS}ms var(--ease-out)`,
      opacity: '',
      willChange: '',
    });
    expect(cleared).toEqual([timers[0]]);
    expect(calls).toEqual([]);
    // After the cancel a toggle closes again (no close is pending).
    flipFold(s.fold, true, apply);
    expect(timers.length).toBe(2);
    timers[1][0]();
    expect(calls).toEqual([false]);
    // After the close ended, a toggle opens.
    flipFold(s.fold, false, apply);
    expect(calls).toEqual([false, true]);
  });

  test('after runs when the open move has ended, not before', () => {
    const s = scene();
    const done = [];
    toggleFold(s.fold, true, s.layout, () => done.push('after'));
    flush();
    expect(timers).toEqual([]);
    flush();
    expect(timers.map((t) => t[1])).toEqual([MOVE_MS]);
    expect(done).toEqual([]);
    timers[0][0]();
    expect(done).toEqual(['after']);
    // A close has no after.
    toggleFold(s.fold, false, s.layout, () => done.push('close'));
    timers[1][0]();
    flush();
    flush();
    expect(done).toEqual(['after']);
  });

  test('a touch before the open move ends cancels after (no scroll under their finger)', () => {
    const s = scene();
    const handlers = {};
    const opts = [];
    globalThis.document = {
      addEventListener: (t, f, o) => {
        handlers[t] = f;
        opts.push(['add', o]);
      },
      removeEventListener: (t, f, o) => {
        delete handlers[t];
        opts.push(['remove', o]);
      },
    };
    try {
      const done = [];
      toggleFold(s.fold, true, s.layout, () => done.push('after'));
      flush();
      flush();
      expect(typeof handlers.pointerdown).toBe('function');
      handlers.pointerdown();
      expect(cleared).toEqual([timers[0]]);
      // Without a touch, the timer runs after and takes its listener away.
      toggleFold(s.fold, false, s.layout);
      timers[1][0]();
      flush();
      flush();
      toggleFold(s.fold, true, s.layout, () => done.push('after2'));
      flush();
      flush();
      timers[2][0]();
      expect(done).toEqual(['after2']);
      expect(handlers.pointerdown).toBeUndefined();
      // In the capture phase (a tap on a control that stops the event still counts), once, and taken away in
      // the same phase.
      expect(opts).toEqual([
        ['add', { capture: true, once: true }],
        ['add', { capture: true, once: true }],
        ['remove', true],
      ]);
    } finally {
      delete globalThis.document;
    }
  });

  test('reduced motion: after runs at once on an open only', () => {
    const s = scene();
    reduce = true;
    const done = [];
    toggleFold(
      s.fold,
      true,
      () => done.push('open'),
      () => done.push('after'),
    );
    toggleFold(
      s.fold,
      false,
      () => done.push('close'),
      () => done.push('after2'),
    );
    expect(done).toEqual(['open', 'after', 'close']);
  });

  test('reduced motion or no fold: the state changes at once, with no motion', () => {
    const s = scene();
    reduce = true;
    const calls = [];
    toggleFold(s.fold, true, (o) => calls.push(o));
    toggleFold(null, false, (o) => calls.push(o));
    expect(calls).toEqual([true, false]);
    expect(frames.length + timers.length).toBe(0);
    expect(s.fold.style).toEqual({});
  });
});

group('atEnd: the end of a CSS transition', () => {
  // A transition of 260 ms: frames and timers run by hand.
  function start(duration = 260, { animation = 'transform' } = {}) {
    const e = el('panel');
    const move = { transitionProperty: animation, currentTime: 0 };
    e.getAnimations = () => (animation ? [{ transitionProperty: 'opacity', currentTime: 999 }, move] : []);
    const frames = [];
    const timers = new Map();
    const keep = [globalThis.requestAnimationFrame, globalThis.setTimeout, globalThis.clearTimeout];
    globalThis.requestAnimationFrame = (f) => frames.push(f);
    globalThis.setTimeout = (f, ms) => (timers.set(timers.size + 1, { f, ms }), timers.size);
    globalThis.clearTimeout = (n) => timers.delete(n);
    let done = 0;
    let cancel;
    try {
      cancel = atEnd(e, duration, () => done++);
    } finally {
      [globalThis.requestAnimationFrame, globalThis.setTimeout, globalThis.clearTimeout] = keep;
    }
    const run = (f) => {
      const old = [globalThis.requestAnimationFrame, globalThis.clearTimeout];
      globalThis.requestAnimationFrame = (g) => frames.push(g);
      globalThis.clearTimeout = (n) => timers.delete(n);
      try {
        f();
      } finally {
        [globalThis.requestAnimationFrame, globalThis.clearTimeout] = old;
      }
    };
    return { e, frames, timers, done: () => done, cancel: () => run(cancel), frame: (at) => run(() => ((move.currentTime = at), frames.splice(0).forEach((f) => f()))), timer: () => run(() => [...timers.values()][0].f()), event: (x) => run(() => e.listeners.transitionend(x)) };
  }

  test('it ends before the last frames of the transition, one time, with no transition left', () => {
    const m = start();
    m.frame(0);
    m.frame(260 - EARLY_MS);
    expect(m.done()).toBe(0);
    m.frame(261 - EARLY_MS);
    expect(m.done()).toBe(1);
    expect(m.e.style.transition).toBe('none');
    expect([m.frames.length, m.timers.size, m.e.listeners.transitionend]).toEqual([0, 0, undefined]);
  });
  test('without the animation (an older browser): transitionend of the transform of this element, or the timer', () => {
    const m = start(260, { animation: null });
    expect(m.frames.length).toBe(0);
    m.event({ target: m.e, propertyName: 'opacity' });
    m.event({ target: {}, propertyName: 'transform' });
    expect(m.done()).toBe(0);
    m.event({ target: m.e, propertyName: 'transform' });
    expect(m.done()).toBe(1);
    const n = start(260, { animation: null });
    expect([...n.timers.values()][0].ms).toBe(260 + BACKUP_MS);
    n.timer();
    expect(n.done()).toBe(1);
  });
  test('no time: it ends at once', () => {
    const m = start(0);
    expect(m.done()).toBe(1);
    expect([m.frames.length, m.timers.size]).toEqual([0, 0]);
  });
  test('a cancel: done does not run, and the transition of the next motion stays', () => {
    const m = start();
    const late = [...m.timers.values()][0].f;
    m.cancel();
    m.frame(300);
    late();
    expect(m.done()).toBe(0);
    expect(m.e.style.transition).toBeUndefined();
    expect([m.frames.length, m.timers.size, m.e.listeners.transitionend]).toEqual([0, 0, undefined]);
  });
});
