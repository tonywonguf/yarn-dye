// Sweep probe. A plain script that the sweep adds to the page with addInitScript. It is never
// part of the app build.
//
// window.__sw.start() records, on each painted frame until window.__sw.stop(), the box of every control, heading and
// line of text, as the user sees it on the glass: the box, minus what the visual viewport moved over the layout. (In iPhone
// Safari the boxes already count from the visual viewport, and there pageTop is equal to scrollY.) A frame
// holds only what changed, so a long recording stays small. e2e/sweep/analyze.mjs gives the flags.
(() => {
  if (window.__sw) return;
  const CONTROL = 'button, a[href], input:not([type=file]), textarea, select, [role=slider], [role=switch]';
  // The part that an element moves with. Its own box is recorded too, so a planned motion of the part (a sheet that
  // opens) is not a move of each thing in it.
  const FRAME = '.sheet-panel, .toast, nav.nav, .drag-ghost, dialog.viewer';
  const TRACK = `${CONTROL}, ${FRAME}, h1, h2, h3, p, label, legend, img, li, .card, .hand, .note, .num, .fold-name, .hdr-avatar`;
  let ids = new WeakMap();
  let next = 1;
  let rec = null;
  const r1 = (v) => Math.round(v * 10) / 10;
  const words = (el) => (el.getAttribute('aria-label') || (el.matches('input, textarea, select') ? el.id || el.name || el.placeholder : el.textContent) || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  // The text that the user sees in it now. A place holder is a text too.
  const says = (el) => (el.matches('input:not([type=checkbox], [type=radio], [type=range]), textarea') ? el.value || el.placeholder : el.matches('select') ? el.selectedOptions[0]?.text || '' : el.textContent.replace(/\s+/g, ' ').trim());
  const off = (a, b) => [a.left - b.left, a.top - b.top];
  const shown = (el) => (el.checkVisibility ? el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) : el.getClientRects().length > 0) && el.getClientRects().length > 0;
  // The place in the code of the handler of a control (e2e/sweep/sites.mjs): Preact keeps the handlers on the element.
  function siteOf(el) {
    if (el.dataset.site) return el.dataset.site;
    for (const v of Object.values(el)) if (v && typeof v === 'object') for (const f of Object.values(v)) if (typeof f === 'function' && f.site) return f.site;
    return '';
  }
  const isFixed = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return true;
    return false;
  };
  // The box of the panel `h` while `read` runs. was: its box at the start of this frame.
  function beside(h, was, read) {
    let now = h.getBoundingClientRect();
    for (let k = 0, last = was; k < 5 && now.top !== last.top; k++) {
      last = now;
      read();
      now = h.getBoundingClientRect();
    }
    return now;
  }
  const holder = (el) => el.parentElement && el.parentElement.closest(FRAME);
  function id(el) {
    let n = ids.get(el);
    if (n) return n;
    n = next++;
    ids.set(el, n);
    const f = holder(el);
    const c = el.closest(CONTROL);
    rec.meta[n] = {
      tag: el.tagName.toLowerCase(),
      cls: typeof el.className === 'string' ? el.className.split(' ').slice(0, 3).join('.') : '',
      words: words(el),
      control: c === el,
      inside: c && c !== el ? id(c) : 0, // the control that holds it: it moves with the press of that control
      frame: f ? id(f) : 0,
      isFrame: el.matches(FRAME),
      site: siteOf(el),
      fixed: isFixed(el), // it does not scroll with the page
      live: !!el.closest('[aria-live], [role=status], [role=alert]'),
      up: (el.parentElement && el.parentElement.closest(TRACK) && id(el.parentElement.closest(TRACK))) || 0,
    };
    return n;
  }
  function sample(t) {
    const vv = window.visualViewport || { pageTop: scrollY, height: innerHeight };
    const pan = vv.pageTop - scrollY;
    const de = document.documentElement;
    const f = { t: r1(t), sy: r1(scrollY), sx: r1(scrollX), wide: Math.max(0, de.scrollWidth - de.clientWidth), vt: r1(pan), vh: r1(vv.height), hash: location.hash, fade: !!document.activeViewTransition || de.classList.contains('vt-run'), box: {}, soft: {}, text: {}, gone: [] };
    const here = new Set();
    const at = new Map(); // the box of each panel in this frame
    // What moves softly now (src/fold.js): the layout has it at its new place, and a transform shows it on its way.
    const soft = [...document.querySelectorAll('[style*="transform:"]')].filter((el) => !el.matches(FRAME)).map((el) => [el, new DOMMatrix(getComputedStyle(el).transform)]);
    for (const el of document.querySelectorAll(TRACK)) {
      if (!shown(el)) continue;
      const n = id(el);
      here.add(n);
      let b = el.getBoundingClientRect();
      if (rec.meta[n].isFrame) at.set(el, b);
      // In WebKit, the box of a moving panel changes between two reads in one frame. So a box in a panel counts from
      // the panel as it is at this read: the panel is at the same place before and after it.
      const h = at.size ? holder(el) : null;
      const [x, y] = h && at.has(h) ? off(at.get(h), beside(h, at.get(h), () => (b = el.getBoundingClientRect()))) : [0, 0];
      const s = [r1(b.left + x), r1(b.top - pan + y), r1(b.width), r1(b.height)].join(' ');
      if (rec.last[n] !== s) f.box[n] = (rec.last[n] = s);
      if (rec.meta[n].isFrame) continue;
      const way = soft.filter(([e]) => e.contains(el));
      const o = way.length ? [r1(way.reduce((a, [, m]) => a + m.m41, 0)), r1(way.reduce((a, [, m]) => a + m.m42, 0))].join(' ') : '0 0';
      if ((rec.soft[n] || '0 0') !== o) f.soft[n] = rec.soft[n] = o;
      const w = says(el);
      if (rec.words[n] !== w) (rec.words[n] = w), (f.text[n] = w.length > 80 ? `${w.slice(0, 74)}… ${w.length}` : w);
    }
    for (const n of rec.here) if (!here.has(n)) f.gone.push(n), delete rec.last[n];
    rec.here = here;
    // The panel scroll of an open sheet: a change moves what the user sees in it.
    f.ps = [...document.querySelectorAll('.sheet-panel')].filter(shown).map((p) => r1(p.scrollTop)).join(' ');
    return f;
  }
  // Read the page as it is painted: a ResizeObserver callback runs after all frame callbacks and the layout
  // (e2e/frames/probe.js has the reasons).
  const tick = document.createElement('div');
  tick.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px;visibility:hidden;pointer-events:none';
  let due = [];
  new ResizeObserver(() => {
    const ts = due;
    due = [];
    if (rec) ts.forEach((t) => rec.frames.push(sample(t)));
  }).observe(tick);
  // One loop only: two of them in a frame would change the width two times, and then no size changed.
  let on = false;
  const loop = (t) => {
    on = !!rec;
    if (!rec) return;
    due.push(t);
    if (!tick.isConnected) document.documentElement.append(tick);
    tick.style.width = tick.style.width === '1px' ? '2px' : '1px';
    requestAnimationFrame(loop);
  };
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => rec && rec.shifts.push({ t: r1(e.startTime), v: Math.round(e.value * 1e4) / 1e4, input: e.hadRecentInput }))).observe({ type: 'layout-shift' });
  } catch {
    /* only Chromium has layout-shift entries */
  }
  window.__sw = {
    start() {
      ids = new WeakMap();
      next = 1;
      rec = { meta: {}, frames: [], shifts: [], marks: [], last: {}, words: {}, soft: {}, here: new Set() };
      rec.frames.push(sample(performance.now()));
      if (!on) requestAnimationFrame(loop);
      on = true;
    },
    // Name the next frame: 'down' (the finger is on the control), 'up', 'key', 'pan'. `el`: the control.
    // ids: the control and all that is in it.
    mark(name, el = null) {
      if (rec) rec.marks.push({ name, at: rec.frames.length, id: el ? id(el) : 0, ids: el ? [el, ...el.querySelectorAll(TRACK)].map(id) : [] });
    },
    stop() {
      const { meta, frames, shifts, marks } = rec;
      rec = null;
      return { meta, frames, shifts, marks };
    },
    recording: () => !!rec,
    CONTROL,
    words,
    shown,
    // The controls that the user can use now: under an open sheet, only those in the sheet. key: the place in the code, or
    // the words, with a number for a list of equal rows. __sw.el(key) gives the element.
    controls() {
      const root = [...document.querySelectorAll('dialog[open]')].at(-1) || document;
      const n = {};
      return [...root.querySelectorAll(CONTROL)]
        .filter((el) => shown(el) && !el.closest('[inert], [aria-hidden=true]') && el.getBoundingClientRect().width > 1)
        .map((el) => {
          const site = siteOf(el) || `${el.tagName.toLowerCase()} ${words(el)}`;
          n[site] = (n[site] || 0) + 1;
          return { key: `${site}#${n[site]}`, site, nth: n[site], words: words(el), kind: el.matches('select') ? 'select' : el.matches('input, textarea') && !/checkbox|radio|range|color/.test(el.type) ? (/decimal|numeric/.test(el.inputMode) ? 'number' : 'field') : 'press', off: !!el.disabled || el.getAttribute('aria-disabled') === 'true', el };
        });
    },
    el: (key) => window.__sw.controls().find((c) => c.key === key)?.el || null,
    // The screen, the open sheet and the open folds.
    state() {
      const d = [...document.querySelectorAll('dialog[open]')].at(-1);
      const folds = [...document.querySelectorAll('[aria-expanded=true]')].filter(shown).map((e) => e.getAttribute('aria-controls') || words(e));
      return [location.hash.replace(/^#\/?/, ''), d ? d.querySelector('h2, h1')?.textContent.trim() || d.className : '', folds.join(','), document.querySelector('.finder') ? document.querySelector('.finder canvas.shot') ? 'photo' : document.querySelector('video') ? 'live' : '' : ''].join(' | ');
    },
  };
  // The open of a screen: the recording starts with the first drawing (e2e/sweep/crawl.mjs sets the cookie).
  // The blank page before it has no cookies: a read of them is an error there.
  if (location.origin !== 'null' && /swopen=1/.test(document.cookie)) addEventListener('DOMContentLoaded', () => window.__sw.start());
})();
