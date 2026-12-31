// Component tests for the pixel checks (e2e/frames/pixels.mjs).
// Cell series made by hand plant each artifact. Two small videos made by ffmpeg check decode, cells and the
// flags on real frames.
import { test, expect, describe as group, beforeAll, setDefaultTimeout } from 'bun:test';
import { mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PX, MARK, analyzeWindow, analyzeVideo, cells, crop, decode, probe, findMarks } from '../e2e/frames/pixels.mjs';

// The video tests start ffmpeg. On a busy computer that takes more than the 5 s of bun.
setDefaultTimeout(60000);

const N = PX.cols * PX.rows;
const flat = (v) => new Array(N).fill(v);
const still = (n, v = 100) => Array.from({ length: n }, () => flat(v));
const flags = (out) => out.map((f) => f.flag);

group('analyzeWindow', () => {
  test('a still window gives no flag', () => {
    expect(analyzeWindow(still(20), { kind: 'sheet', phase: 'open' })).toEqual([]);
  });

  test('planted: one light frame between two that agree gives flash', () => {
    const g = still(20);
    g[10] = flat(140);
    const out = analyzeWindow(g, { kind: 'tab', phase: 'open' });
    expect(out.map((f) => [f.flag, f.frame])).toEqual([['flash', 10]]);
  });

  test('a step (the neighbors do not agree) is not a flash', () => {
    const g = still(10).concat(still(10, 140));
    expect(flags(analyzeWindow(g, { kind: 'tab', phase: 'open' }))).not.toContain('flash');
  });

  test('a small change of the mean is not a flash', () => {
    const g = still(20);
    g[10] = flat(100 + PX.flash);
    expect(analyzeWindow(g, { kind: 'tab', phase: 'open' })).toEqual([]);
  });

  test('planted: a large part changes in one frame between still frames gives pop', () => {
    const g = still(20);
    for (let k = 10; k < 20; k++) g[k] = flat(100).map((v, i) => (i < PX.popCells ? 200 : v));
    const out = analyzeWindow(g, { kind: 'sheet', phase: 'open' });
    expect(out.map((f) => [f.flag, f.frame])).toEqual([['pop', 10]]);
    expect(analyzeWindow(g, { kind: 'tab', phase: 'open' })).toEqual([]);
  });

  test('a change of fewer cells is not a pop', () => {
    const g = still(20);
    for (let k = 10; k < 20; k++) g[k] = flat(100).map((v, i) => (i < PX.popCells - 1 ? 200 : v));
    expect(flags(analyzeWindow(g, { kind: 'sheet', phase: 'open' }))).not.toContain('pop');
  });

  test('a change inside a motion (frames around it move) is not a pop', () => {
    const g = Array.from({ length: 20 }, (_, k) => flat(100).map((v, i) => (i < 10 ? v + k * 5 : v)));
    for (let k = 10; k < 20; k++) g[k] = g[k].map((v, i) => (i >= 20 && i < 30 ? 200 : v));
    expect(flags(analyzeWindow(g, { kind: 'sheet', phase: 'open' }))).not.toContain('pop');
  });

  test('planted: the screen moves again after a still gap gives late', () => {
    const move = (k) => flat(100).map((v, i) => (i < 6 ? v + k * 10 : v));
    const g = [flat(100), move(1), move(2), move(3)].concat(still(PX.lateGap, 0).map(() => move(3)), [move(4), move(5)]);
    const out = analyzeWindow(g, { kind: 'toast', phase: 'open' });
    expect(out.map((f) => f.flag)).toEqual(['late']);
    expect(out[0].frame).toBe(4 + PX.lateGap);
  });

  test('a gap shorter than the limit is not late', () => {
    const move = (k) => flat(100).map((v, i) => (i < 6 ? v + k * 10 : v));
    const g = [flat(100), move(1), move(2)].concat(still(PX.lateGap - 1, 0).map(() => move(2)), [move(3)]);
    expect(analyzeWindow(g, { kind: 'toast', phase: 'open' })).toEqual([]);
  });

  test('planted: on a close the top is done long before the bottom gives lead', () => {
    const topRows = Math.floor(PX.rows * 0.3) * PX.cols;
    const n = 30;
    const g = Array.from({ length: n }, (_, k) =>
      flat(0).map((_, i) => {
        if (i < topRows) return k < 3 ? 60 : 120; // the backdrop leaves at once
        return 60 + Math.min(1, k / 25) * 60; // the panel goes slowly
      }),
    );
    const out = analyzeWindow(g, { kind: 'sheet', phase: 'close', restores: false });
    expect(flags(out)).toContain('lead');
    expect(analyzeWindow(g, { kind: 'sheet', phase: 'open', restores: false }).map((f) => f.flag)).not.toContain('lead');
  });

  test('top and bottom that end together give no lead', () => {
    const g = Array.from({ length: 30 }, (_, k) => flat(60 + Math.min(1, k / 25) * 60));
    expect(flags(analyzeWindow(g, { kind: 'sheet', phase: 'close', restores: false }))).not.toContain('lead');
  });

  test('planted: the screen after a close differs from before the open gives stuck', () => {
    const g = still(10);
    const base = flat(100).map((v, i) => (i === 7 ? 130 : v));
    const out = analyzeWindow(g, { kind: 'sheet', phase: 'close', base });
    expect(out).toEqual([{ flag: 'stuck', frame: 9, detail: '1 cells differ from the screen before the open (most 30)' }]);
    expect(analyzeWindow(g, { kind: 'sheet', phase: 'close', base, restores: false })).toEqual([]);
    expect(analyzeWindow(g, { kind: 'sheet', phase: 'close', base: flat(100 + PX.stuck) })).toEqual([]);
  });
});

group('cells', () => {
  test('the mean gray of each cell, with a mask left out', () => {
    const w = 12;
    const h = 26;
    const f = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[y * w + x] = x < 2 ? 200 : 40;
    const [c] = cells({ w, h, frames: [f] });
    expect(c.length).toBe(N);
    expect(c[0]).toBe(200);
    expect(c[1]).toBe(40);
    const [m] = cells({ w, h, frames: [f] }, { mask: [0, 0, 1, 1] });
    expect(m[0]).toBe(200);
    const [all] = cells({ w, h, frames: [f] }, { mask: [0, 0, 2, 26] });
    expect(all[0]).toBe(0);
  });
});

group('decode and flags on a real video', () => {
  let dir;
  const make = (name, vf) => {
    const p = join(dir, name);
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=144x312:r=60:d=1', '-vf', vf, '-pix_fmt', 'yuv420p', '-y', p]);
    return p;
  };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'px-'));
  });

  test('planted flash frame in a video', () => {
    const p = make('flash.mp4', "drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='eq(n,30)'");
    expect(probe(p)).toEqual({ w: 144, h: 312 });
    const v = decode(p);
    expect(v.w).toBe(PX.w);
    expect(v.h).toBe(156);
    expect(v.frames.length).toBe(60);
    const out = analyzeWindow(cells(v), { kind: 'tab', phase: 'open' });
    expect(out.map((f) => [f.flag, f.frame])).toEqual([['flash', 30]]);
  });

  test('findMarks finds each sync mark of the autopilot (6 dark frames at the left edge, 30% down)', () => {
    const box = (n) => `drawbox=x=0:y=ih*0.3:w=8:h=8:color=black:t=fill:enable='between(n,${n},${n + 5})'`;
    const p = make('marks.mp4', `drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill,${box(10)},${box(30)},${box(50)}`);
    expect(findMarks(p)).toEqual([10, 30, 50]);
    // A dark square that stays (not a mark) is not found.
    const q = make('stay.mp4', `drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill,drawbox=x=0:y=ih*0.3:w=8:h=8:color=black:t=fill:enable='gte(n,20)'`);
    expect(findMarks(q)).toEqual([]);
  });

  test('planted pop (a panel that shows at once) in a video, and a crop and time window', () => {
    const p = make('pop.mp4', "drawbox=x=0:y=ih/2:w=iw:h=ih/2:color=white:t=fill:enable='gte(n,30)'");
    const out = analyzeWindow(cells(decode(p)), { kind: 'sheet', phase: 'open' });
    expect(out.map((f) => [f.flag, f.frame])).toEqual([['pop', 30]]);
    const part = decode(p, { crop: [144, 156, 0, 156], t0: 0.25, t1: 0.75 });
    expect(part.h).toBe(78);
    expect(part.frames.length).toBe(30);
    expect(part.t0).toBe(0.25);
  });
});

// ---- Boundaries, frame numbers and detail texts (mutation run) ----
const AW = (g, o = {}) => analyzeWindow(g, { kind: 'toast', phase: 'open', ...o });
const only = (out, flag) => out.filter((f) => f.flag === flag);
// A series of n frames; cells in `idx` get `v` from frame `from` on, the rest is `base`.
const withCells = (n, idx, v, from, base = 100) => Array.from({ length: n }, (_, k) => flat(base).map((x, i) => (k >= from && idx.includes(i) ? v : x)));

group('flash limits', () => {
  test('a jump of the mean of exactly PX.flash is fine, a little more flags with frame and text', () => {
    const g = (up) => { const a = still(20); a[10] = flat(100 + up); return a; };
    expect(only(AW(g(PX.flash)), 'flash')).toEqual([]);
    expect(only(AW(g(PX.flash + 0.5)), 'flash')).toEqual([{ flag: 'flash', frame: 10, detail: 'mean gray 100, 107, 100' }]);
  });

  test('a dark frame between two lighter ones is a flash too, with its text', () => {
    const a = still(20);
    a[5] = flat(60);
    expect(only(AW(a), 'flash')).toEqual([{ flag: 'flash', frame: 5, detail: 'mean gray 100, 60, 100' }]);
  });

  test('neighbors that differ by exactly PX.flashAgree are not a flash, a little less is', () => {
    const g = (d) => { const a = still(20); for (let k = 11; k < 20; k++) a[k] = flat(100 + d); a[10] = flat(150); return a; };
    expect(only(AW(g(PX.flashAgree)), 'flash')).toEqual([]);
    expect(only(AW(g(PX.flashAgree - 0.1)), 'flash').map((f) => f.frame)).toEqual([10]);
  });

  test('each side of a flash must be over the limit, a side of exactly PX.flash is not over it', () => {
    // [mean before, mean of the frame, mean after]: the neighbors differ by less than PX.flashAgree.
    for (const [before, after] of [[100, 99.5], [99.5, 100], [100.5, 99.5], [99.5, 100.5]]) {
      const g = still(12);
      g[5] = flat(106);
      g[4] = flat(before);
      g[6] = flat(after);
      expect(only(AW(g), 'flash')).toEqual([]);
    }
    const g = still(12);
    g[5] = flat(106.5);
    g[4] = flat(100);
    g[6] = flat(100.4);
    expect(only(AW(g), 'flash').map((f) => f.frame)).toEqual([5]);
  });

  test('the text of a flash names the frame before, the frame and the frame after', () => {
    const g = still(12);
    g[5] = flat(140);
    g[6] = flat(101);
    for (let k = 7; k < 12; k++) g[k] = flat(101);
    expect(only(AW(g), 'flash')).toEqual([{ flag: 'flash', frame: 5, detail: 'mean gray 100, 140, 101' }]);
  });

  test('a step up then a step down in different directions is no flash, a ramp is none', () => {
    const ramp = Array.from({ length: 20 }, (_, k) => flat(50 + k * 10));
    expect(only(AW(ramp), 'flash')).toEqual([]);
    const down = still(10, 200).concat(still(10, 100));
    expect(only(AW(down), 'flash')).toEqual([]);
  });

  test('a flash in the second frame and in the second-last frame is found', () => {
    const a = still(12);
    a[1] = flat(150);
    a[10] = flat(150);
    expect(only(AW(a), 'flash').map((f) => f.frame)).toEqual([1, 10]);
  });
});

group('pop limits', () => {
  const popAt = (g, kind = 'sheet') => only(AW(g, { kind }), 'pop');

  test('a change of exactly PX.cell in each cell is no change; a little more over PX.popCells cells is a pop with its text', () => {
    const idx = [0, 1, 2, 3];
    expect(popAt(withCells(20, idx, 100 + PX.cell, 10))).toEqual([]);
    expect(popAt(withCells(20, idx, 100 + PX.cell + 1, 10))).toEqual([{ flag: 'pop', frame: 10, detail: `4 of ${N} cells changed in one frame, the frames around it are still` }]);
  });

  test('a pop needs at least PX.popCells cells', () => {
    expect(popAt(withCells(20, [0, 1, 2], 200, 10))).toEqual([]);
    expect(popAt(withCells(20, [0, 1, 2, 3, 4], 200, 10)).map((f) => f.detail)).toEqual([`5 of ${N} cells changed in one frame, the frames around it are still`]);
  });

  test('a pop is found in the first and the last frame that is allowed, not earlier or later', () => {
    expect(popAt(withCells(10, [0, 1, 2, 3], 200, 3)).map((f) => f.frame)).toEqual([3]);
    expect(popAt(withCells(10, [0, 1, 2, 3], 200, 7)).map((f) => f.frame)).toEqual([7]);
    expect(popAt(withCells(10, [0, 1, 2, 3], 200, 2))).toEqual([]);
    expect(popAt(withCells(10, [0, 1, 2, 3], 200, 8))).toEqual([]);
  });

  test('calm frames on both sides: each of the frames k-2, k-1, k+1 and k+2 with too many moving cells stops the pop', () => {
    const two = [10, 11];
    for (const j of [8, 9, 11, 12]) {
      // The frame j moves PX.popQuietCells + 1 cells by more than `quiet`, once.
      const g = withCells(20, [0, 1, 2, 3], 200, 10);
      for (let k = j; k < 20; k++) for (const i of two) g[k][i] = 105;
      expect(popAt(g)).toEqual([]);
    }
  });

  test('exactly PX.popQuietCells moving cells in the frames around it is still calm', () => {
    for (const j of [8, 9, 11, 12]) {
      const g = withCells(20, [0, 1, 2, 3], 200, 10);
      for (let k = j; k < 20; k++) g[k][10] = 105;
      expect(popAt(g).map((f) => f.frame)).toEqual([10]);
    }
  });

  test('a change of exactly PX.quiet in a neighbor frame is not moving', () => {
    const g = withCells(20, [0, 1, 2, 3], 200, 10);
    for (let k = 9; k < 20; k++) for (const i of [10, 11, 12]) g[k][i] = 100 + PX.quiet;
    expect(popAt(g).map((f) => f.frame)).toEqual([10]);
  });

  test('no pop on a tab swap', () => {
    expect(popAt(withCells(20, [0, 1, 2, 3], 200, 10), 'tab')).toEqual([]);
  });
});

group('late limits', () => {
  const burst = (frames, idx = [0, 1], d = 10) => {
    const g = still(frames.length ? Math.max(...frames) + 3 : 5);
    let acc = 0;
    for (let k = 1; k < g.length; k++) {
      if (frames.includes(k)) acc += d;
      g[k] = flat(100).map((v, i) => (idx.includes(i) ? v + acc : v));
    }
    return g;
  };

  test('two bursts of exactly PX.lateCells cells with exactly PX.lateGap still frames between give late with frame and text', () => {
    const out = AW(burst([1, 2 + PX.lateGap]));
    expect(out).toEqual([{ flag: 'late', frame: 2 + PX.lateGap, detail: `the screen moved again after ${PX.lateGap} still frames (${PX.lateCells} cells)` }]);
  });

  test('one frame less of gap is not late', () => {
    expect(only(AW(burst([1, 1 + PX.lateGap])), 'late')).toEqual([]);
  });

  test('a burst of one cell does not count', () => {
    expect(only(AW(burst([1, 2 + PX.lateGap], [0])), 'late')).toEqual([]);
    expect(only(AW(burst([1, 2 + PX.lateGap], [0, 1], PX.quiet)), 'late')).toEqual([]);
    expect(only(AW(burst([1, 2 + PX.lateGap], [0, 1], PX.quiet + 0.5)), 'late').map((f) => f.frame)).toEqual([2 + PX.lateGap]);
  });

  test('a long gap also gives late and the text names the whole gap; only the first late is reported', () => {
    const out = only(AW(burst([1, 12, 24])), 'late');
    expect(out).toEqual([{ flag: 'late', frame: 12, detail: 'the screen moved again after 10 still frames (2 cells)' }]);
  });

  test('motion that continues without a still gap is not late', () => {
    expect(only(AW(burst([1, 2, 3, 4, 5, 6, 7, 8, 9])), 'late')).toEqual([]);
  });
});

group('lead limits', () => {
  // top rows (30% of the height) and bottom rows (from 60%) with their own step frames.
  const topRows = Math.floor(PX.rows * 0.3);
  const botFrom = Math.ceil(PX.rows * 0.6);
  const series = (n, stepTop, stepBot, { top = [60, 120], bot = [60, 120] } = {}) =>
    Array.from({ length: n }, (_, k) => flat(90).map((_, i) => { const r = Math.floor(i / PX.cols); return r < topRows ? (k < stepTop ? top[0] : top[1]) : r >= botFrom ? (k < stepBot ? bot[0] : bot[1]) : 90; }));
  const CL = (g, extra = {}) => analyzeWindow(g, { kind: 'sheet', phase: 'close', restores: false, ...extra });

  test('the top done exactly PX.leadFrames before the bottom is fine, one more frame flags with frame and text', () => {
    expect(only(CL(series(30, 3, 3 + PX.leadFrames)), 'lead')).toEqual([]);
    expect(only(CL(series(30, 3, 4 + PX.leadFrames)), 'lead')).toEqual([{ flag: 'lead', frame: 3, detail: `the top was done ${1 + PX.leadFrames} frames before the bottom (the backdrop left before the panel)` }]);
  });

  test('lead needs the top to change by more than 4 gray levels', () => {
    expect(only(CL(series(30, 3, 20, { top: [100, 104] })), 'lead')).toEqual([]);
    expect(only(CL(series(30, 3, 20, { top: [100, 104.5] })), 'lead').map((f) => f.frame)).toEqual([3]);
    expect(only(CL(series(30, 3, 20, { top: [100, 100] })), 'lead')).toEqual([]);
  });

  test('a bottom that stays 1.5 gray levels short of the end has not settled; the settle point is the first frame of the plateau', () => {
    const g = series(16, 2, 99, { bot: [60, 60] }).map((c, k) => c.map((v, i) => (Math.floor(i / PX.cols) >= botFrom ? (k < 12 ? 60 : k < 15 ? 118.5 : 120) : v)));
    expect(only(CL(g), 'lead')).toEqual([{ flag: 'lead', frame: 2, detail: 'the top was done 13 frames before the bottom (the backdrop left before the panel)' }]);
  });

  test('a window of 4 frames or fewer has no lead check; it needs a sheet or a dialog and a close', () => {
    expect(only(CL(series(4, 1, 3)), 'lead')).toEqual([]);
    expect(only(CL(series(30, 3, 20)), 'lead').length).toBe(1);
    expect(only(analyzeWindow(series(30, 3, 20), { kind: 'dialog', phase: 'close', restores: false }), 'lead').length).toBe(1);
    expect(only(analyzeWindow(series(30, 3, 20), { kind: 'toast', phase: 'close', restores: false }), 'lead')).toEqual([]);
    expect(only(analyzeWindow(series(30, 3, 20), { kind: 'tab', phase: 'close', restores: false }), 'lead')).toEqual([]);
    expect(only(analyzeWindow(series(30, 3, 20), { kind: 'sheet', phase: 'open', restores: false }), 'lead')).toEqual([]);
  });

  test('the top is the upper 30% and the bottom the lower 40% of the rows: a change in the middle rows counts for neither', () => {
    const g = Array.from({ length: 30 }, (_, k) => flat(90).map((v, i) => { const r = Math.floor(i / PX.cols); return r >= topRows && r < botFrom && k >= 20 ? 200 : v; }));
    expect(only(CL(g), 'lead')).toEqual([]);
  });
});

group('stuck text', () => {
  test('stuck counts the cells and names the most different one', () => {
    const base = flat(100).map((v, i) => (i < 3 ? 100 + PX.stuck + 5 * (i + 1) : v));
    const out = analyzeWindow(still(10), { kind: 'sheet', phase: 'close', base });
    expect(out).toEqual([{ flag: 'stuck', frame: 9, detail: '3 cells differ from the screen before the open (most 25)' }]);
  });

  test('stuck is for a close only, and needs a base', () => {
    const base = flat(150);
    expect(analyzeWindow(still(10), { kind: 'sheet', phase: 'open', base })).toEqual([]);
    expect(analyzeWindow(still(10), { kind: 'sheet', phase: 'close', base: null })).toEqual([]);
    expect(analyzeWindow([], { kind: 'sheet', phase: 'close', base })).toEqual([]);
  });
});

group('cells math', () => {
  const mk = (w, h, fn) => {
    const f = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[y * w + x] = fn(x, y);
    return f;
  };

  test('each cell holds its own row and column (rows and columns have different values)', () => {
    const f = mk(12, 26, (x, y) => Math.floor(y / 2) * 10 + Math.floor(x / 2));
    const [c] = cells({ w: 12, h: 26, frames: [f] });
    for (let r = 0; r < PX.rows; r++) for (let q = 0; q < PX.cols; q++) expect(c[r * PX.cols + q]).toBe(r * 10 + q);
  });

  test('a cell is the mean of its pixels; the last row and the last column hold the edge pixels', () => {
    const f = mk(4, 4, (x, y) => y * 4 + x);
    const [c] = cells({ w: 4, h: 4, frames: [f] }, { cols: 2, rows: 2 });
    expect(Array.from(c)).toEqual([2.5, 4.5, 10.5, 12.5]);
  });

  test('a frame size that is not a multiple of the grid still maps each pixel to the right cell', () => {
    const f = mk(10, 7, (x, y) => (y < 4 ? 10 : 50) + (x < 5 ? 0 : 3));
    const [c] = cells({ w: 10, h: 7, frames: [f] }, { cols: 2, rows: 2 });
    expect(Array.from(c)).toEqual([10, 13, 50, 53]);
  });

  test('the mask takes pixels out: x0 and y0 are inside, x1 and y1 are outside', () => {
    const f = mk(4, 4, (x, y) => y * 4 + x);
    const [c] = cells({ w: 4, h: 4, frames: [f] }, { cols: 2, rows: 2, mask: [1, 1, 3, 3] });
    // cell (0,0) = pixels (0,0) (1,0) (0,1) without (1,1): 0, 1, 4; cell (0,1) = (2,0) (3,0) (3,1) without (2,1): 2, 3, 7
    expect(c[0]).toBeCloseTo((0 + 1 + 4) / 3, 9);
    expect(c[1]).toBeCloseTo((2 + 3 + 7) / 3, 9);
    expect(c[2]).toBeCloseTo((8 + 12 + 13) / 3, 9);
    expect(c[3]).toBeCloseTo((11 + 14 + 15) / 3, 9);
  });

  test('every frame gets its own cells', () => {
    const a = mk(4, 4, () => 10);
    const b = mk(4, 4, () => 200);
    const out = cells({ w: 4, h: 4, frames: [a, b] }, { cols: 2, rows: 2 });
    expect(out.map((c) => Array.from(c))).toEqual([[10, 10, 10, 10], [200, 200, 200, 200]]);
  });
});

group('videos: marks and analyzeVideo', () => {
  let dir;
  // A white video 144x312 at 60 fps, with `vf` on top. d = seconds.
  const gen = (name, vf, d = 1, bg = 'white') => {
    const p = join(dir, name);
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${bg}:s=144x312:r=60:d=${d}`, '-vf', vf, '-pix_fmt', 'yuv420p', '-y', p]);
    return p;
  };
  const box = (n0, n1, { x = 0, y = 'ih*0.3', c = 'black' } = {}) => `drawbox=x=${x}:y=${y}:w=8:h=8:color=${c}:t=fill:enable='between(n,${n0},${n1})'`;
  const full = (n0, n1, x = 'iw*0.2') => `drawbox=x=${x}:y=0:w=iw:h=ih:color=black:t=fill:enable='between(n,${n0},${n1})'`;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'pxv-'));
  });

  test('MARK is the strip of the autopilot mark: the left edge from 20% to 45% of the height', () => {
    expect(MARK).toEqual({ x1: 0.1, y0: 0.2, y1: 0.45 });
  });

  test('a mark that is dark for 9 frames is found; one that is dark for 10 frames or more is not a mark', () => {
    expect(findMarks(gen('m9.mp4', box(10, 18)))).toEqual([10]);
    expect(findMarks(gen('m10.mp4', box(10, 19)))).toEqual([]);
    expect(findMarks(gen('m12.mp4', box(10, 21)))).toEqual([]);
  });

  test('a square outside the strip (too high, too low, too far right) is no mark', () => {
    expect(findMarks(gen('hi.mp4', box(10, 15, { y: 'ih*0.1' })))).toEqual([]);
    expect(findMarks(gen('lo.mp4', box(10, 15, { y: 'ih*0.6' })))).toEqual([]);
    expect(findMarks(gen('right.mp4', box(10, 15, { x: 60 })))).toEqual([]);
    expect(findMarks(gen('in.mp4', box(10, 15, { y: 'ih*0.22' })))).toEqual([10]);
  });

  test('the dark level is below 60 and the light level above 180', () => {
    const hex = (c) => '0x' + c.toString(16).padStart(2, '0').repeat(3);
    const grayBox = (g, bg) => findMarks(gen(`g${g}-${bg}.mp4`, box(10, 15, { c: hex(g) }), 1, hex(bg)));
    // The video codec maps gray 58 to 59 and 59 to 64, and 181 to 180 (checked with decode).
    expect(grayBox(58, 255)).toEqual([10]);
    expect(grayBox(59, 255)).toEqual([]);
    expect(grayBox(0, 185)).toEqual([10]);
    expect(grayBox(0, 181)).toEqual([]);
  });

  test('a mark needs to be light again within the window and lights up again at its end (a mark that ends the video is not a mark)', () => {
    expect(findMarks(gen('end.mp4', box(50, 59)))).toEqual([]);
    // light again at frame 16 (the dark part is 6 frames): a mark.
    expect(findMarks(gen('ok.mp4', box(30, 35)))).toEqual([30]);
  });

  test('a dark first frame is not a start (a start needs a light frame before it)', () => {
    expect(findMarks(gen('first.mp4', box(0, 5)))).toEqual([]);
  });

  test('with two squares at different rows the first row with the most marks wins', () => {
    const p = gen('two.mp4', [box(10, 15, { y: 'ih*0.25' }), box(30, 35, { y: 'ih*0.25' }), box(15, 20, { y: 'ih*0.38' }), box(35, 40, { y: 'ih*0.38' })].join(','));
    expect(findMarks(p)).toEqual([10, 30]);
  });

  // Four marks 60 frames apart, a flash in the window 'a open' (frame 40) and in the last window (frame 220).
  const four = () => [box(10, 15), box(70, 75), box(130, 135), box(190, 195), full(40, 40), full(220, 220)].join(',');
  const phs = ['a open', 'a close', 'b open', 'b close'];

  test('analyzeVideo cuts the video at the marks and reports a planted flash with id, phase and time', () => {
    const p = gen('four.mp4', four(), 250 / 60);
    const r = analyzeVideo(p, { phases: phs, kinds: { a: 'sheet', b: 'toast' } });
    expect(r.marks).toEqual([10, 70, 130, 190]);
    expect(r.lines.length).toBe(2);
    expect(r.lines[0]).toMatch(/^video a open: flash at 0\.667 s: mean gray 25\d, \d+, 25\d$/);
    expect(r.lines[1]).toMatch(/^video b close: flash at 3\.667 s: mean gray 25\d, \d+, 25\d$/);
  });

  test('a clean video with four marks gives no line', () => {
    const p = gen('clean.mp4', [box(10, 15), box(70, 75), box(130, 135), box(190, 195)].join(','), 250 / 60);
    expect(analyzeVideo(p, { phases: phs, kinds: { a: 'sheet', b: 'toast' } })).toEqual({ marks: [10, 70, 130, 190], lines: [] });
  });

  test('a missing mark gives the mismatch line first; more marks than phases are skipped', () => {
    const p = gen('three.mp4', [box(10, 15), box(70, 75), box(130, 135)].join(','), 3);
    const r = analyzeVideo(p, { phases: phs, kinds: { a: 'sheet', b: 'toast' } });
    expect(r.marks).toEqual([10, 70, 130]);
    expect(r.lines).toEqual(['video: found 3 sync marks, expected 4; windows may be off']);
    const q = analyzeVideo(p, { phases: ['a open', 'a close'], kinds: { a: 'sheet' } });
    expect(q.lines).toEqual(['video: found 3 sync marks, expected 2; windows may be off']);
  });

  test('a screen that does not come back after a close gives stuck; restores false for that id turns it off', () => {
    // After the close mark (frame 70) the screen stays changed from frame 100: a pop in the close window, then stuck.
    const vf = [box(10, 15), box(70, 75), full(100, 400)].join(',');
    const p = gen('stuck.mp4', vf, 150 / 60);
    const r = analyzeVideo(p, { phases: ['a open', 'a close'], kinds: { a: 'sheet' } });
    expect(r.lines.map((l) => l.split(': ')[0])).toEqual(['video a close', 'video a close']);
    expect(r.lines[0]).toMatch(/^video a close: pop at 1\.667 s: \d+ of 78 cells changed/);
    expect(r.lines[1]).toMatch(/^video a close: stuck at 2\.483 s: \d+ cells differ from the screen before the open/);
    const off = analyzeVideo(p, { phases: ['a open', 'a close'], kinds: { a: 'sheet' }, restores: { a: false } });
    expect(off.lines.length).toBe(1);
    expect(off.lines[0]).toContain(': pop at ');
    const on = analyzeVideo(p, { phases: ['a open', 'a close'], kinds: { a: 'sheet' }, restores: { b: false } });
    expect(on.lines.length).toBe(2);
  });

  test('a crops folder (also a new nested one) gets one strip per flag, named with id, phase, flag and frame', () => {
    const p = gen('crops.mp4', four(), 250 / 60);
    const folder = join(dir, 'new', 'crops');
    const r = analyzeVideo(p, { phases: phs, kinds: { a: 'sheet', b: 'toast' }, crops: folder });
    const f1 = join(folder, 'a-open-flash-40.png');
    const f2 = join(folder, 'b-close-flash-220.png');
    expect(r.lines[0].endsWith(` (${f1})`)).toBe(true);
    expect(r.lines[1].endsWith(` (${f2})`)).toBe(true);
    expect(existsSync(f1)).toBe(true);
    expect(existsSync(f2)).toBe(true);
    expect(probe(f1)).toEqual({ w: 600, h: 434 });
  });
});

group('videos: exact levels, crop and window edges', () => {
  let dir;
  // Lossless 8-bit video (rgb24 in ffv1) so that the gray levels stay exact.
  const gen = (name, vf, d = 1, bg = 'white') => {
    const p = join(dir, name);
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${bg}:s=144x312:r=60:d=${d}`, '-vf', vf, '-pix_fmt', 'rgb24', '-c:v', 'ffv1', '-y', p]);
    return p;
  };
  const hex = (c) => '0x' + c.toString(16).padStart(2, '0').repeat(3);
  const box = (n0, n1, c = 'black') => `drawbox=x=0:y=ih*0.3:w=8:h=8:color=${c}:t=fill:enable='between(n,${n0},${n1})'`;
  const full = (n0, n1, x = 'iw*0.2') => `drawbox=x=${x}:y=0:w=iw:h=ih:color=black:t=fill:enable='between(n,${n0},${n1})'`;
  const area = (n0, n1, y0, y1) => `drawbox=x=0:y=ih*${y0}:w=iw*0.06:h=ih*${y1 - y0}:color=black:t=fill:enable='between(n,${n0},${n1})'`;
  const marks4 = [box(10, 15), box(70, 75), box(130, 135), box(190, 195)];
  const phs = ['a open', 'a close', 'b open', 'b close'];
  const run = (name, extraVf, o = {}) => analyzeVideo(gen(name, [...marks4, ...extraVf].join(','), 250 / 60), { phases: phs, kinds: { a: 'sheet', b: 'toast' }, ...o });
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'pxe-'));
  });

  test('a dark level of exactly 60 is not dark, 59 is; a light level of exactly 180 is not light, 181 is', () => {
    const m = (g, bg) => findMarks(gen(`l${g}-${bg}.mkv`, box(10, 15, hex(g)), 1, hex(bg)));
    expect(m(59, 255)).toEqual([10]);
    expect(m(60, 255)).toEqual([]);
    expect(m(0, 182)).toEqual([10]);
    expect(m(0, 180)).toEqual([]);
  });

  test('the mark has to get light again above 180: coming back to exactly 180 is not a mark', () => {
    const back = (c) => `drawbox=x=0:y=0:w=iw:h=ih:color=${hex(c)}:t=fill:enable='gte(n,16)'`;
    expect(findMarks(gen('back182.mkv', [box(10, 15), back(182)].join(',')))).toEqual([10]);
    expect(findMarks(gen('back180.mkv', [box(10, 15), back(180)].join(',')))).toEqual([]);
  });

  test('a mark needs a frame above 180 right before it: a frame of exactly 180 before the dark start is not a start', () => {
    const lightAgain = "drawbox=x=0:y=0:w=iw:h=ih:color=white:t=fill:enable='gte(n,16)'";
    expect(findMarks(gen('pre182.mkv', [box(10, 15), lightAgain].join(','), 1, hex(182)))).toEqual([10]);
    expect(findMarks(gen('pre180.mkv', [box(10, 15), lightAgain].join(','), 1, hex(180)))).toEqual([]);
  });

  test('changes in the mark strip are masked, changes below it are not', () => {
    // The strip (left 6%, rows 20% to 45%) goes dark for 20 frames inside the window 'a close': no flag.
    expect(run('strip.mkv', [area(100, 119, 0.2, 0.45)]).lines).toEqual([]);
    // The same area just under the strip is seen: a pop when it shows and when it goes.
    const r = run('below.mkv', [area(100, 119, 0.46, 0.9)]);
    expect(r.lines.filter((l) => l.includes(': pop at')).map((l) => l.replace(/: \d+ of 78.*/, ''))).toEqual(['video a close: pop at 1.667 s', 'video a close: pop at 2.000 s']);
  });

  test('the first 8 frames after a mark are not part of the window', () => {
    const f = (n) => full(n, n);
    expect(run('skip73.mkv', [f(73)]).lines).toEqual([]);
    expect(run('skip77.mkv', [f(77)]).lines).toEqual([]);
    const r = run('in79.mkv', [f(79)]);
    expect(r.lines.length).toBe(1);
    expect(r.lines[0]).toMatch(/^video a close: flash at 1\.317 s: /);
  });

  test('a flash in each window belongs to its own id and phase; the window ends at the next mark', () => {
    const r = run('wins.mkv', [full(40, 40), full(100, 100), full(160, 160), full(220, 220)]);
    expect(r.lines.map((l) => l.split(':')[0] + ' ' + l.split(': ')[1])).toEqual(['video a open flash at 0.667 s', 'video a close flash at 1.667 s', 'video b open flash at 2.667 s', 'video b close flash at 3.667 s']);
  });

  test('a flash in the frames just before the next mark belongs to the window that ends there', () => {
    const r = run('end.mkv', [full(67, 67)]);
    expect(r.lines.length).toBe(1);
    expect(r.lines[0]).toMatch(/^video a open: flash at 1\.117 s: /);
  });

  test('stuck compares with the screen just after the open mark, not with the screen before it', () => {
    // The screen is black before the open mark and white after it; at the close it is white again: nothing is stuck.
    const r = run('base.mkv', [full(0, 9)]);
    expect(r.lines).toEqual([]);
    // A close that ends different from the screen after the open mark is stuck, with the time of its last frame window.
    const q = run('stuck2.mkv', [full(100, 129)]);
    expect(q.lines.filter((l) => l.includes(' stuck ') || l.includes(': stuck at')).length).toBe(1);
  });

  test('crop writes the three frames k-1, k and k+1 of the flagged frame', () => {
    const p = join(dir, 'ramp.mkv');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=144x312:r=60:d=2', '-vf', "geq=lum='N*2':cb=128:cr=128", '-pix_fmt', 'rgb24', '-c:v', 'ffv1', '-y', p]);
    const v = decode(p);
    const png = join(dir, 'ramp.png');
    crop(p, 50 / 60, png);
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', png, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 });
    const at = (x) => raw[200 * 600 + x];
    const ref = (k) => v.frames[k][20 * 72 + 30];
    expect([at(100), at(300), at(500)]).toEqual([ref(49), ref(50), ref(51)]);
  });
});
