// Frame probe. A plain script that the frame harness injects into the page:
// Playwright adds it with addInitScript, and a server for the iOS Simulator can add it to
// index.html. It is never part of the app build.
//
// window.__fp.start(label) records one sample on each animation frame until window.__fp.stop() returns them.
// A sample holds the drawn box, the opacity and the node id of each part that a transition moves:
// open dialogs, the sheet panel, its header and body, the backdrop, the screen, the nav bar, the toast and
// the open folds. It also holds the scroll offsets that cause the "band" (FEEL.md S12) and the page lock.
(() => {
  if (window.__fp) return;
  let ids = new WeakMap();
  const foldNext = new Map();
  let next = 1;
  const nid = (el) => {
    if (!el) return 0;
    if (!ids.has(el)) ids.set(el, next++);
    return ids.get(el);
  };
  const op = (el) => {
    let o = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity);
    return Math.round(o * 1000) / 1000;
  };
  const box = (el, key) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { key, id: nid(el), top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, left: Math.round(r.left), h: Math.round(r.height), op: op(el) };
  };
  // The color that shows in a layer of the dye jar: the shape on top fades in over the shape below (src/ui/tint.jsx).
  const painted = (el) => {
    const [below, above] = [...el.querySelectorAll('[fill]')];
    const rgb = (e) => [1, 3, 5].map((i) => parseInt(e.getAttribute('fill').slice(i, i + 2), 16));
    const o = parseFloat(getComputedStyle(above).opacity);
    return rgb(below).map((v, i) => Math.round(v + (rgb(above)[i] - v) * o));
  };
  const backdrop = (d) => {
    try {
      const v = parseFloat(getComputedStyle(d, '::backdrop').opacity);
      return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
    } catch {
      return null;
    }
  };
  const scrim = (d) => {
    const s = getComputedStyle(d, '::before');
    if (s.content === 'none' || s.display === 'none') return 0;
    const v = parseFloat(s.opacity);
    return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
  };
  function sample(t) {
    const parts = [];
    const dialogs = [...document.querySelectorAll('dialog[open]')];
    // A sheet that slides away after the parent closed it is closed but still drawn, with its own scrim (::before).
    const away = [...document.querySelectorAll('dialog.sheet-dlg.slide-away:not([open])')];
    [...dialogs, ...away].forEach((d, i) => {
      const b = box(d, `dialog${i}`);
      b.cls = d.className;
      b.scroll = Math.round(d.scrollTop);
      b.backdrop = d.open ? backdrop(d) : scrim(d);
      parts.push(b);
      const p = d.querySelector('.sheet-panel');
      if (p) {
        const pb = box(p, `panel${i}`);
        pb.scroll = Math.round(p.scrollTop);
        parts.push(pb);
        parts.push(box(d.querySelector('.sheet-head'), `head${i}`));
        parts.push(box(d.querySelector('.sheet-x'), `x${i}`));
        const c = d.querySelector('.sheet-clip');
        if (c) parts.push({ key: `clip${i}`, id: nid(c), scroll: Math.round(c.scrollTop) });
      }
    });
    const screens = [...document.querySelectorAll('.screen')];
    screens.forEach((s, i) => parts.push(box(s, `screen${i}`)));
    const h = document.querySelector('.screen h1, .screen h2');
    if (h) parts.push(box(h, 'heading'));
    parts.push(box(document.querySelector('nav.nav'), 'nav'));
    document.querySelectorAll('.toast').forEach((el, i) => parts.push(box(el, `toast${i}`)));
    // The dye jar: the glass, each layer with the color that shows, and what must keep its place on another mix: the
    // dye lines and the rows of the mixes.
    const glass = document.querySelector('.jar-glass');
    if (glass) parts.push(box(glass, 'glass'));
    document.querySelectorAll('.jar-layer').forEach((el, i) => parts.push({ ...box(el, `dye${i}`), rgb: painted(el) }));
    document.querySelectorAll('.dye-line').forEach((el, i) => parts.push(box(el, `line${i}`)));
    document.querySelectorAll('.mix-row').forEach((el, i) => parts.push(box(el, `mix${i}`)));
    // Folds, open or closed. The element after an open fold is kept, so it is still followed after the close.
    document.querySelectorAll('[aria-expanded][aria-controls]').forEach((el) => {
      const id = el.getAttribute('aria-controls');
      const f = document.getElementById(id);
      if (f) {
        parts.push(box(f, `fold:${id}`));
        let n = f;
        while (n && !n.nextElementSibling && !n.classList.contains('screen')) n = n.parentElement;
        if (n && n.nextElementSibling) foldNext.set(id, n.nextElementSibling);
      }
      const nx = foldNext.get(id);
      if (nx && nx.isConnected) parts.push(box(nx, `foldnext:${id}`));
    });
    return {
      t: Math.round(t * 10) / 10,
      dialogs: dialogs.length,
      screens: screens.length,
      lock: document.documentElement.classList.contains('sheet-lock'),
      sy: Math.round(scrollY),
      vt: !!document.activeViewTransition || document.documentElement.classList.contains('vt-run'),
      hash: location.hash,
      parts: parts.filter(Boolean),
    };
  }
  let rec = null;
  // Read each frame as it is painted: after all animation frame callbacks of the app ran (a FLIP sets its start
  // place in one of them) and after layout, before paint. A ResizeObserver callback runs at that step. The rAF
  // callback changes the width of a small hidden element, so the observer runs in each frame. A message task (the
  // old way) can run after a timer task of the app, and it then read a layout that was never painted (the fold
  // closed, its content not yet held). The time stays the frame time.
  let pending = [];
  const flushSamples = () => {
    const ts = pending;
    pending = [];
    if (rec) ts.forEach((t) => rec.samples.push(sample(t)));
  };
  let tick = null;
  let poke = () => {};
  if (typeof ResizeObserver === 'function') {
    tick = document.createElement('div');
    tick.setAttribute('aria-hidden', 'true');
    tick.style.cssText = 'position:fixed;left:-20px;top:0;width:1px;height:1px;visibility:hidden;pointer-events:none';
    new ResizeObserver(flushSamples).observe(tick);
    poke = () => {
      if (!tick.isConnected) document.documentElement.append(tick);
      tick.style.width = tick.style.width === '1px' ? '2px' : '1px';
    };
  } else {
    const ch = new MessageChannel();
    ch.port1.onmessage = flushSamples;
    poke = () => ch.port2.postMessage(0);
  }
  const loop = (t) => {
    if (!rec) return;
    pending.push(t);
    poke();
    requestAnimationFrame(loop);
  };
  window.__fp = {
    // Start a recording. The first sample is taken at once, before the trigger runs.
    start(label) {
      ids = new WeakMap();
      next = 1;
      rec = { label, samples: [sample(performance.now())] };
      requestAnimationFrame(loop);
    },
    // Mark the frame where the trigger ran (open, close).
    mark(name) {
      if (rec) rec.samples.push({ ...sample(performance.now()), mark: name });
    },
    stop() {
      const r = rec;
      rec = null;
      return r;
    },
    sample,
  };
})();
