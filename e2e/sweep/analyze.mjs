// The flags of a sweep recording. Pure functions: test/sweep-analyze.test.js.
//
// A recording is the answer of window.__sw.stop() (e2e/sweep/probe.js): the boxes and the texts of each painted frame.
// A move is what the user sees move. A box that goes with its carrier (the sheet panel, the toast, the tab bar, or the page
// with its scroll) does not move, and a box that stays on the glass while its carrier goes does not move either.

export const NEAR = 1; // px: a smaller move does not show
const TINY = 0.3; // px: rounding of the browser
const QUIET = 9; // frames without a move, then a move is late
const SOFT = 3; // a planned motion takes at least this number of frames
const AWAY = 40; // frames and px: a box that is back sooner and nearer than this is a flash
const BLINK = 18; // frames: a text that shows for a shorter time is a flash
const DRAW = 60; // frames: in this time after a change of the address, the new screen is drawn

const big = (list) => list.reduce((m, d) => (Math.abs(d) > Math.abs(m) ? d : m), 0);
const small = (a, b) => (Math.abs(a) < Math.abs(b) ? a : b);

// The box of each element in each frame, on the glass: { id: [[left, top, width, height] or null, ...] }.
export function paths(rec) {
  const out = {};
  const now = {};
  rec.frames.forEach((f, i) => {
    for (const n of f.gone) delete now[n];
    for (const [n, s] of Object.entries(f.box)) now[n] = s.split(' ').map(Number);
    for (const n of Object.keys(now)) (out[n] ||= Array(rec.frames.length).fill(null))[i] = now[n];
  });
  return out;
}
// The same boxes at their places in the layout: without the transform of a soft move (src/fold.js). A soft move shows a
// box on its way, but the layout had it at its new place in one frame.
export function places(rec, glass = paths(rec)) {
  const out = {};
  const off = {};
  rec.frames.forEach((f, i) => {
    for (const [n, s] of Object.entries(f.soft || {})) off[n] = s.split(' ').map(Number);
    for (const n of Object.keys(off)) (out[n] ||= glass[n].slice())[i] = glass[n][i] && [glass[n][i][0] - off[n][0], glass[n][i][1] - off[n][1], glass[n][i][2], glass[n][i][3]];
  });
  return out;
}
const sides = (b, x = 0, y = 0) => [b[0] - x, b[1] - y, b[0] - x + b[2], b[1] - y + b[3]];
const minus = (a, b) => a.map((v, k) => v - b[k]);

// The way of each element, as the user sees it: { id: [[left, top, right, bottom] or null, ...] }. Of the move on the glass
// and the move in the carrier, each step takes the smaller one.
export function ways(rec, glass = paths(rec)) {
  const out = {};
  for (const [n, path] of Object.entries(glass)) {
    const m = rec.meta[n];
    const base = (i) => (m.frame ? glass[m.frame]?.[i] : m.fixed ? [0, 0] : [-rec.frames[i].sx, -rec.frames[i].sy]);
    let at = null;
    out[n] = path.map((b, i) => {
      if (!b || !base(i)) return (at = null);
      if (!at) return (at = sides(b));
      const seen = minus(sides(b), sides(path[i - 1]));
      const own = minus(sides(b, ...base(i)), sides(path[i - 1], ...base(i - 1)));
      return (at = at.map((v, k) => Math.round((v + small(seen[k], own[k])) * 10) / 10));
    });
  }
  return out;
}

// What a change of a box means: { move, size }. free: its text changed in that time, or it is the control under their
// finger. Such a box can get wider or smaller at its place. d: the change of the left, top, right and bottom side.
export function change(d, free = false) {
  const axis = (a, b) => (a * b > 0 ? (free ? small(a, b) : a) : free ? 0 : a);
  const move = big([axis(d[0], d[2]), axis(d[1], d[3])]);
  return { move, size: free ? 0 : big([d[2] - d[0], d[3] - d[1]]) };
}

// The way of the control under their finger, which gets smaller and larger with the press: only what its two sides go
// together. Without this, the press hides a jump in the same frames.
export function pressed(path) {
  let at = null;
  return path.map((b, i) => {
    if (!b || !at) return (at = b && [0, 0, 0, 0]);
    const d = minus(b, path[i - 1]);
    const [x, y] = [0, 1].map((k) => (d[k] * d[k + 2] > 0 ? small(d[k], d[k + 2]) : 0));
    return (at = at.map((v, k) => v + (k % 2 ? y : x)));
  });
}

// The runs of frames in which a box changes: [{ from, to, frames }]. One still frame does not end a run, and also not the
// slow end of a soft motion, which goes less than TINY in a frame.
export function runs(path) {
  const out = [];
  let r = null;
  for (let i = 1; i < path.length; i++) {
    const step = path[i] && path[i - 1] ? Math.abs(big(minus(path[i], path[i - 1]))) : null;
    if (step === null) r = null;
    else if (step > TINY) {
      if (!r || i - r.to > 2) out.push((r = { from: i - 1, to: i, frames: 0 }));
      r.to = i;
      r.frames++;
    } else if (step && r && i - r.to <= 2) r.to = i;
  }
  return out;
}

// The frames in which another screen is drawn: its title changes after a change of the address. The things of two
// screens are not at the same place.
export function redrawn(rec) {
  const out = new Set();
  const title = (f) => [...Object.keys(f.text), ...f.gone].some((n) => rec.meta[n].tag === 'h1');
  rec.frames.forEach((f, i) => {
    if (!i || f.hash === rec.frames[i - 1].hash) return;
    const k = rec.frames.findIndex((x, j) => j >= i && j < i + DRAW && title(x));
    for (let j = k < 0 ? i : k; j <= (k < 0 ? i : k) + 2; j++) out.add(j);
  });
  return out;
}

// A list of { flag, at, px, id, more }: one line for each event, with the element that moves most. more: how many other
// boxes have the same flag in the same frame. opts.own: the id of the control that the user uses (what is in it goes with its
// press), opts.ids: boxes that go with their finger, opts.typed: the user types or focuses a field, so the page can scroll to it.
export function flags(rec, { own = 0, ids = [], vh = 659, typed = false } = {}) {
  const glass = paths(rec);
  const way = ways(rec, glass);
  const F = rec.frames;
  const mark = (name) => rec.marks.find((m) => m.name === name)?.at ?? Infinity;
  const [down, up] = [mark('down'), mark('up')];
  const fresh = redrawn(rec);
  const found = [];
  const add = (flag, at, px, id, extra = {}) => found.push({ flag, at, px: Math.round(px * 10) / 10, id: Number(id), ...extra });
  const mine = new Set(ids.map(String));
  const inOwn = (n) => {
    for (let k = rec.meta[n].up; k; k = rec.meta[k].up) if (k === own) return true;
    return mine.has(n);
  };
  // Does the user see the box? In a sheet, only what is inside its panel.
  const seen = (n, i) => {
    const b = glass[n][i];
    if (!b || b[2] < 1 || b[3] < 1 || b[1] >= vh || b[1] + b[3] <= 0) return false;
    const p = rec.meta[n].frame && glass[rec.meta[n].frame][i];
    return !p || (b[1] < p[1] + p[3] && b[1] + b[3] > p[1]);
  };
  const said = {}; // the frames in which the text of an element changed
  F.forEach((f, i) => i && Object.keys(f.text).forEach((n) => (said[n] ||= []).push(i)));
  const list = Object.keys(way).filter((n) => !rec.meta[n].isFrame && !inOwn(n));
  const track = own && way[own] ? { ...way, [own]: pressed(way[own]) } : way;
  const all = Object.fromEntries(list.map((n) => [n, runs(track[n])]));
  // The frames in which something changed.
  const busy = F.map((f, i) => !!i && (Object.keys(f.text).length > 0 || f.gone.length > 0 || f.sy !== F[i - 1].sy || f.hash !== F[i - 1].hash));
  for (const rs of Object.values(all)) for (const r of rs) busy.fill(true, r.from + 1, r.to + 1);
  const still = (i) => i >= QUIET && busy.slice(i - QUIET + 1, i + 1).every((b) => !b);

  for (const n of list) {
    const p = track[n];
    const rs = all[n].filter((r) => !fresh.has(r.from + 1) && (seen(n, r.from) || seen(n, r.to)));
    let turned = false;
    for (const r of rs) {
      const free = Number(n) === own || (said[n] || []).some((i) => i >= r.from && i <= r.to + 1);
      const at = r.from + 1;
      const last = change(minus(p[r.to], p[r.from]), free);
      const peak = big(p.slice(r.from, r.to + 1).map((b) => change(minus(b, p[r.from]), free).move));
      r.move = last.move;
      if (Math.abs(peak) > NEAR) {
        if (at > down && at < up) add('finger', at, peak, n);
        // It goes away and comes back, or goes past its new place.
        else if (Math.abs(peak) > Math.abs(last.move) + NEAR) (turned = true), add('jitter', at, peak, n);
        else if (r.frames < SOFT) add(still(r.from) && r.from > up + QUIET ? 'late' : 'jump', at, last.move, n);
      } else if (rec.meta[n].control && Math.abs(last.size) > NEAR && r.frames < SOFT) add('size', at, last.size, n);
    }
    // Two motions that take it back: away with one, back with the next.
    rs.slice(1).forEach((b, k) => {
      const a = rs[k];
      if (!turned && Math.abs(a.move) > NEAR && Math.abs(b.move) > NEAR && Math.abs(big(minus(p[b.to], p[a.from]))) <= NEAR) add('jitter', a.from + 1, a.move, n);
    });
  }
  // A sheet that gets taller or shorter in one frame: all that is over the change goes with its panel. Its slide and
  // the drag of their finger are motions of many frames.
  for (const n of Object.keys(way).filter((x) => /sheet-panel/.test(rec.meta[x].cls)))
    for (const { from, to, frames } of runs(way[n])) {
      if (!way[n][to + 1] && to + 1 < F.length) continue; // it goes down and away, in the few frames that a slow computer shows
      const { move } = change(minus(way[n][to], way[n][from]));
      if (frames < SOFT && Math.abs(move) > NEAR && !(to > down && from < up) && glass[n][from][1] < vh && glass[n][to][1] < vh) add('jump', from + 1, move, n);
    }
  // The layout moved and a soft move hides it. px: the move of the layout, shown: the largest step that the user sees.
  const plain = places(rec, glass);
  const laid = ways(rec, { ...glass, ...plain });
  for (const n of list.filter((x) => plain[x])) {
    const steps = (path, free = () => false) => path.map((b, i) => (b && path[i - 1] ? change(minus(b, path[i - 1]), free(i)) : { move: 0, size: 0 }));
    const [moves, seenMoves] = [laid[n], way[n]].map((path) => steps(path).map((x) => x.move));
    steps(laid[n], (i) => Number(n) === own || (said[n] || []).includes(i)).forEach(({ move, size }, i) => {
      if (Math.abs(move) <= NEAR || fresh.has(i) || !(seen(n, i) || seen(n, i - 1))) return;
      const after = seenMoves.slice(i, i + AWAY);
      // A second change can come while the first one is on its way. A step is a part of the largest move until then.
      const most = (k) => big(moves.slice(i, i + k + 1));
      if (Math.abs(after[0]) < Math.abs(move) - NEAR) add('soft', i, move, n, { shown: Math.abs(big(after)), part: Math.max(...after.map((s, k) => part(s, most(k), k ? F[i + k].t - F[i + k - 1].t : 0))) });
      // A soft move does not hide a new size: a card is as high as its row at once.
      if (rec.meta[n].control && Math.abs(size) > NEAR) add('size', i, size, n);
    });
  }
  // A box that goes away and comes back, or a text that shows for a moment only.
  for (const n of Object.keys(glass)) {
    if (inOwn(n) || Number(n) === own) continue;
    const path = glass[n];
    path.forEach((b, i) => {
      if (b || !i || !path[i - 1] || !seen(n, i - 1) || fresh.has(i)) return;
      const back = path.findIndex((x, k) => k > i && x);
      if (back > 0 && back - i < AWAY && Math.abs(big(minus(sides(path[back]), sides(path[i - 1])))) < AWAY) add('flash', i, back - i, n);
    });
    const texts = F.flatMap((f, i) => (n in f.text ? [[i, f.text[n]]] : []));
    texts.slice(1, -1).forEach(([i, words], k) => {
      const [before, after] = [texts[k], texts[k + 2]];
      if (!rec.meta[n].live && after[0] - i < BLINK && before[1] === after[1] && seen(n, i)) add('flash', i, after[0] - i, n, { text: words });
    });
  }
  // The page scrolls by itself, and what is on it goes with it.
  F.forEach((f, i) => {
    const by = i ? f.sy - F[i - 1].sy : 0;
    if (Math.abs(by) > NEAR && !typed && !fresh.has(i)) {
      const goes = list.filter((n) => !rec.meta[n].fixed && !rec.meta[n].frame && glass[n][i] && glass[n][i - 1] && (seen(n, i) || seen(n, i - 1)));
      if (goes.filter((n) => Math.abs(glass[n][i][1] - glass[n][i - 1][1] + by) <= NEAR).length * 2 > goes.length) add('scroll', i, by, 0);
    }
    if (f.wide > NEAR && !(i && F[i - 1].wide > NEAR)) add('sideways', i, f.wide, 0);
  });
  return events(found, rec);
}

// The part of the way that a soft move goes in one frame of 17 ms. A frame that the computer shows late has the way of two
// frames, and that is a fault of the computer (the frame gate looks at it). 1 px is no step.
const FRAME = 17;
export function part(step, move, ms) {
  const p = Math.min(1, Math.max(0, Math.abs(step) - 1) / Math.abs(move));
  return 1 - (1 - p) ** (FRAME / Math.max(FRAME, ms));
}

// One line for each flag and frame: the largest move, and how many boxes go with it. cause: the shortest texts that
// changed in that frame.
export function events(found, rec) {
  const by = new Map();
  for (const x of found) {
    // The boxes of one event can start one frame apart.
    const key = [0, 1, -1].map((d) => `${x.flag} ${x.at + d}`).find((k) => by.has(k)) || `${x.flag} ${x.at}`;
    by.set(key, [...(by.get(key) || []), x]);
  }
  return [...by.values()].map((list) => {
    const top = list.reduce((a, b) => (Math.abs(b.px) > Math.abs(a.px) ? b : a));
    const f = rec.frames[top.at];
    const cause = Object.entries(f.text)
      .sort((a, b) => a[1].length - b[1].length)
      .filter(([, w]) => w)
      .slice(0, 3)
      .map(([n, w]) => `"${w.slice(0, 30)}" in ${label(rec.meta[n])}`);
    const most = (k) => Math.max(...list.map((x) => x[k] || 0));
    const shown = most('shown');
    return { ...top, ...(shown && { shown, part: most('part') }), what: top.id ? label(rec.meta[top.id]) : 'page', more: list.length - 1, cause, t: f.t - rec.frames[0].t };
  });
}
export const label = (m) => `${m.tag}${m.cls ? '.' + m.cls : ''}${m.words ? ` "${m.words.slice(0, 40)}"` : ''}${m.site ? ` ${m.site}` : ''}`;
// The flags of the recordings of a crawl (`takes` in crawl.mjs).
export const judge = (takes) => takes.flatMap(({ rec, opts, ...take }) => flags(rec, opts).map((e) => ({ ...take, ...e })));
