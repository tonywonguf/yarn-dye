// Frame flags from probe samples (FEEL.md section 12).
// Input: the samples of one phase (open or close) of one transition, as e2e/frames/probe.js records them.
// Output: a list of flags { flag, frame, t, detail }. An empty list means the phase has no artifact.
// Pure functions, no browser: test/frames-analyze.test.js plants each artifact and checks the flag.

// Limits. Each one is a share of the motion or a number of CSS pixels.
export const LIMITS = {
  jumpShare: 0.4, // one frame may not move a panel more than 40% of its whole travel
  minTravel: 40, // a motion shorter than this has no jump check
  popShare: 0.25, // a sliding panel shows first (open) or last (close) at least this share of its height away from rest
  back: 2, // px a panel may move against its direction
  shift: 1, // px the content under an overlay may move
  dip: 0.15, // the backdrop may not get lighter during an open (or darker during a close) by more than this
  lead: 0.3, // the backdrop may differ from the shown part of the panel by at most this
  tintShare: 0.4, // a layer of the jar may go at most this part of the way to its new color in one frame
  tintBack: 0.05, // and this part back
  fadeAtJump: 0.2, // a fold that changes its height in one frame is at most this opaque in that frame
};

const NESTED = 0.8; // a share of the largest change of height
const part = (s, key) => s.parts.find((p) => p.key === key) || null;
const frames = (samples) => samples.filter((s) => !s.mark);
// The index of the dialog whose panel has node id `id` in sample s (-1 when it is not there).
const idxOf = (s, id) => {
  const p = s.parts.find((x) => /^panel\d+$/.test(x.key) && x.id === id);
  return p ? Number(p.key.slice(5)) : -1;
};
const dialogsOpen = (s) => s.parts.filter((p) => /^dialog\d+$/.test(p.key));

function flagger() {
  const out = [];
  const add = (flag, s, i, detail) => out.push({ flag, frame: i, t: s ? s.t : null, detail });
  return [out, add];
}

// Kinds: 'sheet', 'dialog', 'toast', 'fold', 'dye' (another mix in the dye jar, FEEL.md 6c), 'tab' (a tab swap: instant), 'push' (a pushed screen: cross-fade).
export function analyzePhase(samples, { kind, phase, viewportH = 844 } = {}) {
  const fs = frames(samples);
  const [out, add] = flagger();
  if (!fs.length) return [{ flag: 'no-frames', frame: 0, t: null, detail: 'the probe recorded no frame' }];
  const last = fs[fs.length - 1];

  // Double render: two modal dialogs that stay (a dialog that slides out may share the screen with the next one),
  // two screens, or a part that is made again while it shows.
  fs.forEach((s, i) => {
    const staying = dialogsOpen(s).filter((d) => !/\bclosing\b/.test(d.cls || ''));
    if (staying.length > 1) add('double', s, i, `${staying.length} dialogs open at once`);
    if (s.screens > 1) add('double', s, i, `${s.screens} screens in the page at once`);
  });

  if (kind === 'sheet' || kind === 'dialog') {
    // The panel under test, by node id: on an open the one that is there at the end, on a close the one at the start.
    const ref = phase === 'close' ? fs[0] : last;
    const refPanel = ref.parts.find((p) => /^panel\d+$/.test(p.key) && (phase === 'close' || !/\bclosing\b/.test((part(ref, 'dialog' + p.key.slice(5)) || {}).cls || '')));
    const pid = refPanel ? refPanel.id : null;
    const ps = fs.map((s) => {
      const k = pid === null ? -1 : idxOf(s, pid);
      return k < 0 ? null : { ...part(s, 'panel' + k), k };
    });
    // A part of this sheet made again while it shows.
    for (const pre of ['panel', 'x']) {
      let id = null;
      ps.forEach((p, i) => {
        const q = p ? part(fs[i], pre + p.k) : null;
        if (!q) return (id = null);
        if (id !== null && q.id !== id) add('double', fs[i], i, `${pre} of the sheet was made again during the ${phase}`);
        id = q.id;
      });
    }
    // Band: the dialog or the clip scrolled, so sheet text shows outside the panel (FEEL.md S12).
    fs.forEach((s, i) => {
      for (const p of s.parts) if (/^(dialog|clip)\d+$/.test(p.key) && p.scroll > 0) add('band', s, i, `${p.key} scrolled by ${p.scroll} px`);
    });
    const shown = ps.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
    if (kind === 'sheet' && shown.length) {
      const first = ps[shown[0]];
      const lastP = ps[shown[shown.length - 1]];
      const rest = phase === 'open' ? lastP.top : first.top;
      const h = Math.max(first.h, lastP.h, 1);
      // Pop: the panel shows at rest in its first frame (open) or leaves from near rest (close).
      if (phase === 'open' && first.top - rest < LIMITS.popShare * h && first.top < viewportH - 1)
        add('pop', fs[shown[0]], shown[0], `the panel showed at ${Math.round(first.top - rest)} px from rest in its first frame (no slide in)`);
      if (phase === 'close' && !ps[ps.length - 1] && lastP.top - rest < LIMITS.popShare * h && lastP.top < viewportH - 1)
        add('pop', fs[shown[shown.length - 1]], shown[shown.length - 1], `the panel left from ${Math.round(lastP.top - rest)} px below rest (no slide out)`);
      // Jump and back: one motion is monotone and has no single big step.
      const travel = Math.abs(lastP.top - first.top);
      const dir = Math.sign(lastP.top - first.top);
      for (let k = 1; k < shown.length; k++) {
        if (shown[k] !== shown[k - 1] + 1) continue;
        const d = ps[shown[k]].top - ps[shown[k - 1]].top;
        if (travel >= LIMITS.minTravel && Math.abs(d) > LIMITS.jumpShare * travel)
          add('jump', fs[shown[k]], shown[k], `the panel moved ${Math.round(d)} px in one frame (${Math.round((100 * Math.abs(d)) / travel)}% of ${Math.round(travel)} px)`);
        if (dir && d * dir < -LIMITS.back) add('back', fs[shown[k]], shown[k], `the panel moved ${Math.round(-d * dir)} px against its direction`);
      }
      // Flash: the darkest backdrop of all open dialogs only gets darker on an open and lighter on a close.
      const dark = fs.map((s) => {
        const v = dialogsOpen(s).map((d) => d.backdrop).filter((x) => x !== null && x !== undefined);
        return v.length ? Math.max(...v) : dialogsOpen(s).length ? null : 0;
      });
      let peak = null;
      dark.forEach((v, i) => {
        if (v === null || (i === 0 && phase === 'open' && !ps[0])) return void (peak = v === null ? peak : v);
        if (phase === 'open') {
          if (peak !== null && v < peak - LIMITS.dip) add('flash', fs[i], i, `the backdrop went lighter from ${peak} to ${v} while a sheet opened`);
          peak = peak === null ? v : Math.max(peak, v);
        } else {
          if (peak !== null && v > peak + LIMITS.dip) add('flash', fs[i], i, `the backdrop went darker from ${peak} to ${v} while a sheet closed`);
          peak = peak === null ? v : Math.min(peak, v);
        }
      });
      // Lead: the backdrop of this sheet follows the part of the panel that shows. Frames with a second
      // dialog are left out: during a hand-off the new backdrop is full from the start on purpose.
      const bottom = phase === 'open' ? first.top : lastP.top;
      const span = Math.abs(bottom - rest);
      if (span >= LIMITS.minTravel) {
        ps.forEach((p, i) => {
          if (!p || dialogsOpen(fs[i]).length > 1) return;
          const b = (part(fs[i], 'dialog' + p.k) || {}).backdrop;
          if (b === null || b === undefined) return;
          const showing = Math.min(1, Math.max(0, (bottom - p.top) / span));
          if (Math.abs(b - showing) > LIMITS.lead) add('lead', fs[i], i, `the backdrop was ${b} while ${Math.round(showing * 100)}% of the panel showed`);
        });
      }
    }
    // Stuck: after a close, nothing modal is left.
    if (phase === 'close') {
      if (last.dialogs > 0) add('stuck', last, fs.length - 1, 'a dialog is still open after the close');
      if (last.lock) add('stuck', last, fs.length - 1, 'the page scroll lock is still on after the close');
    }
  }

  // Layout shift: the content under a sheet, dialog or toast and the nav bar stay where they are.
  if (kind === 'sheet' || kind === 'dialog' || kind === 'toast') {
    for (const key of ['heading', 'nav']) {
      const base = part(fs[0], key);
      if (!base) continue;
      fs.forEach((s, i) => {
        const p = part(s, key);
        // A change of screen (the hash) moves the content on purpose: only the same screen counts.
        if (p && p.id === base.id && s.hash === fs[0].hash && Math.abs(p.top - base.top) > LIMITS.shift) add('shift', s, i, `${key} moved ${Math.round(p.top - base.top)} px under the ${kind}`);
      });
    }
  }

  if (kind === 'toast') {
    const ts = fs.map((s) => part(s, 'toast0'));
    const idx = ts.map((p, i) => (p ? i : -1)).filter((i) => i >= 0);
    fs.forEach((s, i) => {
      if (part(s, 'toast1')) add('double', s, i, 'two toasts at once');
      const t = part(s, 'toast0');
      const n = part(s, 'nav');
      if (t && n && t.op > 0.05 && t.bottom > n.top + 1) add('overlap', s, i, `the toast covers the nav bar by ${Math.round(t.bottom - n.top)} px`);
    });
    if (phase === 'open' && idx.length) {
      const a = ts[idx[0]];
      const z = ts[idx[idx.length - 1]];
      if (a.op > 0.9 && Math.abs(a.top - z.top) < 2) add('pop', fs[idx[0]], idx[0], 'the toast showed at full opacity in its place in its first frame');
    }
    if (phase === 'close' && idx.length) {
      const z = ts[idx[idx.length - 1]];
      if (!part(last, 'toast0') && z.op > 0.5) add('pop', fs[idx[idx.length - 1]], idx[idx.length - 1], `the toast left at opacity ${z.op} (no fade out)`);
      if (part(last, 'toast0')) add('stuck', last, fs.length - 1, 'the toast is still there after its close');
    }
  }

  if (kind === 'fold') {
    // The fold box changes its height in one frame (layout does not animate, FEEL.md C6). In that frame its
    // content must be (almost) clear, and the content under it must move there by transform, not jump.
    // A screen can have more folds: follow the one whose height changes most.
    const keys = [...new Set(fs.flatMap((s) => s.parts.map((p) => p.key)).filter((k) => k.startsWith('fold:')))];
    const travel = (k) => {
      const h = fs.map((s) => part(s, k)?.h ?? 0);
      return Math.max(...h) - Math.min(...h);
    };
    // A fold inside an open fold (the recipe card, "more") makes the outer one as much higher. Of the folds that
    // change about as much, the lowest one is the fold that the user tapped.
    const high = (k) => Math.max(...fs.map((s) => part(s, k)?.h ?? 0));
    const most = Math.max(0, ...keys.map(travel));
    const key = keys.filter((k) => travel(k) >= NESTED * most).sort((a, b) => high(a) - high(b))[0];
    if (key) {
      const nkey = 'foldnext:' + key.slice(5);
      const hs = fs.map((s) => part(s, key));
      const full = Math.max(...hs.filter(Boolean).map((p) => p.h));
      for (let i = 1; i < hs.length; i++) {
        const a = hs[i - 1] ? hs[i - 1].h : 0;
        const b = hs[i] ? hs[i].h : 0;
        if (full < LIMITS.minTravel || Math.abs(b - a) <= 0.6 * full) continue;
        const shown = b > a ? hs[i] : hs[i - 1];
        if (shown && shown.op > LIMITS.fadeAtJump) add('pop', fs[i], i, `${key} ${b > a ? 'showed' : 'went'} at opacity ${shown.op} in one frame`);
      }
      const ns = fs.map((s) => part(s, nkey));
      for (let i = 1; i < ns.length; i++) {
        if (!ns[i] || !ns[i - 1] || ns[i].id !== ns[i - 1].id) continue;
        // Page positions: a scroll of the page is not a jump of the content.
        const d = ns[i].top + (fs[i].sy || 0) - ns[i - 1].top - (fs[i - 1].sy || 0);
        if (full >= LIMITS.minTravel && Math.abs(d) > LIMITS.jumpShare * full) add('jump', fs[i], i, `the content under ${key} moved ${Math.round(d)} px in one frame`);
      }
    }
  }

  if (kind === 'dye') {
    // The color of a layer goes from the old one to the new one in small steps, and never back.
    for (const { key, rgb: to } of last.parts.filter((p) => /^dye\d+$/.test(p.key))) {
      const ps = fs.map((s) => part(s, key));
      if (!ps[0]) continue;
      const from = ps[0].rgb;
      const way = to.map((v, i) => v - from[i]);
      const all = way.reduce((x, v) => x + v * v, 0);
      if (!all) continue; // the same dye as before
      const gone = ps.map((p) => (p ? p.rgb.reduce((x, v, i) => x + (v - from[i]) * way[i], 0) / all : null));
      for (let i = 1; i < gone.length; i++) {
        if (gone[i] === null || gone[i - 1] === null) continue;
        const d = gone[i] - gone[i - 1];
        if (d > LIMITS.tintShare) add('pop', fs[i], i, `${key} went ${Math.round(d * 100)}% of the way to its new color in one frame`);
        if (d < -LIMITS.tintBack) add('back', fs[i], i, `${key} went ${Math.round(-d * 100)}% back to its old color`);
      }
    }
    // Shift: only the colors and the texts change. The jar, its layers, the dye lines and the rows stay where they are on
    // the page. The tap itself can scroll the page (e2e/mix-steady.spec.mjs checks that the app does not).
    const y = (s, p) => p.top + (s.sy || 0);
    for (const p of fs[0].parts.filter((q) => /^(glass|(dye|line|mix)\d+)$/.test(q.key)))
      fs.forEach((s, i) => {
        const q = part(s, p.key);
        if (!q) add('shift', s, i, `${p.key} is not there while the mix changed`);
        else if (Math.abs(y(s, q) - y(fs[0], p)) > LIMITS.shift) add('shift', s, i, `${p.key} moved ${Math.round(y(s, q) - y(fs[0], p))} px while the mix changed`);
        else if (Math.abs(q.h - p.h) > LIMITS.shift) add('shift', s, i, `${p.key} got ${Math.round(q.h - p.h)} px higher while the mix changed`);
      });
  }

  if (kind === 'tab' || kind === 'push') {
    // The heading changes once. More than one change means a screen showed in between.
    const ids = [];
    fs.forEach((s) => {
      const h = part(s, 'heading');
      if (h && ids[ids.length - 1] !== h.id) ids.push(h.id);
    });
    if (ids.length > 2) add('double', last, fs.length - 1, `the screen heading changed ${ids.length - 1} times`);
    if (kind === 'tab') fs.forEach((s, i) => s.vt && add('flash', s, i, 'a view transition ran on a tab swap (FEEL.md T1)'));
    const n0 = part(fs[0], 'nav');
    fs.forEach((s, i) => {
      const n = part(s, 'nav');
      if (n0 && n && Math.abs(n.top - n0.top) > LIMITS.shift) add('shift', s, i, `the nav bar moved ${Math.round(n.top - n0.top)} px`);
    });
  }
  return out;
}

// Cut one recording into its phases at the marks: { open: [...], close: [...] }.
export function phases(samples) {
  const out = {};
  let cur = null;
  for (const s of samples) {
    if (s.mark) {
      cur = s.mark;
      out[cur] = [];
    }
    if (cur) out[cur].push(s);
  }
  return out;
}

// One line per flag and detail kind, for a test message and the report. Flags of one kind in a row of
// frames are one line with the count: "flash at frame 48 (+8 frames)".
export function describe(id, phase, flags) {
  const out = [];
  let prev = null;
  for (const f of flags) {
    const same = prev && prev.flag === f.flag && f.frame - prev.lastFrame <= 1 && prev.detail.split(' ')[1] === f.detail.split(' ')[1];
    if (same) {
      prev.n++;
      prev.lastFrame = f.frame;
      continue;
    }
    prev = { ...f, n: 0, lastFrame: f.frame };
    out.push(prev);
  }
  return out.map((f) => `${id} ${phase}: ${f.flag} at frame ${f.frame} (${f.t} ms)${f.n ? ` (+${f.n} frames)` : ''}: ${f.detail}`);
}
