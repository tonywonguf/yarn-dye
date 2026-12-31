// Pixel flags from a screen recording (FEEL.md section 12).
// ffmpeg decodes the video at 60 frames per second into small gray frames. Scripts compare frames; only the
// flagged frames are cut out (small PNG strips of the frame before, the frame and the frame after) for a person
// to look at.
//
// Flags in one window (one phase of one transition):
//   flash  one frame is much lighter or darker than both its neighbors, which agree with each other
//   pop    a large part of the screen changes in one frame, with no change in the frames just before and after
//          (a jump, a part that shows or goes at once, a double render)
//   lead   on a close, the top of the screen (the backdrop) is done long before the bottom (the panel)
//   late   the screen moves again after it was still for a while inside one phase (a scroll restore,
//          a part that leaves late)
//   stuck  after a close, the screen does not come back to how it was before the open
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const PX = {
  w: 72, // decoded frame width (the height keeps the aspect ratio)
  cols: 6,
  rows: 13,
  cell: 14, // a cell whose mean gray changes more than this in one frame has changed
  quiet: 3, // a cell that changes less than this is quiet
  popCells: 4, // a pop changes at least this many cells in one frame
  popQuietCells: 1, // and at most this many cells in each of the 2 frames before and after
  flash: 6, // a flash frame differs from both neighbors by more than this (mean gray of the whole frame)
  flashAgree: 2, // and the two neighbors differ by less than this
  leadFrames: 8,
  lateGap: 6, // still frames between two bursts of motion that make the second one "late"
  lateCells: 2, // a burst counts when at least this many cells change by more than `quiet` // a close where the top settles this many frames before the bottom has a lead
  stuck: 10, // a cell that differs by more than this from the frame before the open is not back
};

export function probe(path) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], { encoding: 'utf8' });
  const [w, h] = out.trim().split(',').map(Number);
  return { w, h };
}

// Gray frames as Uint8Array views, 60 per second. `crop` = [w, h, x, y] in video pixels (before the scale).
export function decode(path, { w = PX.w, crop = null, t0 = null, t1 = null } = {}) {
  const src = probe(path);
  const cw = crop ? crop[0] : src.w;
  const ch = crop ? crop[1] : src.h;
  const h = Math.max(2, Math.round((ch / cw) * w / 2) * 2);
  const vf = [crop ? `crop=${crop.join(':')}` : null, 'fps=60', `scale=${w}:${h}:flags=area`, 'format=gray'].filter(Boolean).join(',');
  const args = ['-v', 'error'];
  if (t0 !== null) args.push('-ss', String(t0));
  args.push('-i', path);
  if (t1 !== null) args.push('-t', String(t1 - (t0 || 0)));
  args.push('-vf', vf, '-f', 'rawvideo', '-');
  const buf = execFileSync('ffmpeg', args, { maxBuffer: 1 << 30 });
  const n = Math.floor(buf.length / (w * h));
  const frames = [];
  for (let i = 0; i < n; i++) frames.push(buf.subarray(i * w * h, (i + 1) * w * h));
  return { w, h, frames, t0: t0 || 0 };
}

// Mean gray of each cell of a cols x rows grid, for each frame. `mask` = [x0, y0, x1, y1] in decoded pixels to skip.
export function cells(v, { cols = PX.cols, rows = PX.rows, mask = null } = {}) {
  return v.frames.map((f) => {
    const sum = new Float64Array(cols * rows);
    const cnt = new Float64Array(cols * rows);
    for (let y = 0; y < v.h; y++) {
      const r = Math.min(rows - 1, Math.floor((y * rows) / v.h));
      for (let x = 0; x < v.w; x++) {
        if (mask && x >= mask[0] && x < mask[2] && y >= mask[1] && y < mask[3]) continue;
        const c = Math.min(cols - 1, Math.floor((x * cols) / v.w));
        sum[r * cols + c] += f[y * v.w + x];
        cnt[r * cols + c]++;
      }
    }
    return Array.from(sum, (s, i) => (cnt[i] ? s / cnt[i] : 0));
  });
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const changed = (a, b, lim) => a.reduce((n, x, i) => n + (Math.abs(x - b[i]) > lim ? 1 : 0), 0);

// Flags of one window. g = cell series of the window, base = the cells of the frame before the open (for stuck).
export function analyzeWindow(g, { kind, phase, base = null, restores = true, cols = PX.cols, rows = PX.rows } = {}) {
  const out = [];
  const lum = g.map(mean);
  for (let k = 1; k + 1 < g.length; k++) {
    const a = lum[k] - lum[k - 1];
    const b = lum[k] - lum[k + 1];
    if (Math.sign(a) === Math.sign(b) && Math.abs(a) > PX.flash && Math.abs(b) > PX.flash && Math.abs(lum[k + 1] - lum[k - 1]) < PX.flashAgree)
      out.push({ flag: 'flash', frame: k, detail: `mean gray ${lum[k - 1].toFixed(0)}, ${lum[k].toFixed(0)}, ${lum[k + 1].toFixed(0)}` });
  }
  if (kind !== 'tab') {
    const ch = g.map((c, k) => (k ? changed(c, g[k - 1], PX.cell) : 0));
    const moving = g.map((c, k) => (k ? changed(c, g[k - 1], PX.quiet) : 0));
    for (let k = 3; k + 2 < g.length; k++) {
      if (ch[k] < PX.popCells) continue;
      const calm = [k - 2, k - 1, k + 1, k + 2].every((j) => moving[j] <= PX.popQuietCells);
      if (calm) out.push({ flag: 'pop', frame: k, detail: `${ch[k]} of ${cols * rows} cells changed in one frame, the frames around it are still` });
    }
  }
  // Late: after the first burst of motion and a still gap, a second burst in the same phase.
  {
    const mv = g.map((c, k) => (k ? changed(c, g[k - 1], PX.quiet) : 0));
    let seen = false;
    let gap = 0;
    for (let k = 1; k < g.length; k++) {
      if (mv[k] >= PX.lateCells) {
        if (seen && gap >= PX.lateGap) {
          out.push({ flag: 'late', frame: k, detail: `the screen moved again after ${gap} still frames (${mv[k]} cells)` });
          break;
        }
        seen = true;
        gap = 0;
      } else if (seen) gap++;
    }
  }
  if (phase === 'close' && (kind === 'sheet' || kind === 'dialog') && g.length > 4) {
    const top = g.map((c) => mean(c.slice(0, Math.floor(rows * 0.3) * cols)));
    const bot = g.map((c) => mean(c.slice(Math.ceil(rows * 0.6) * cols)));
    const settled = (s) => {
      const end = s[s.length - 1];
      let k = s.length - 1;
      while (k > 0 && Math.abs(s[k - 1] - end) < 1.5) k--;
      return k;
    };
    const st = settled(top);
    const sb = settled(bot);
    if (sb - st > PX.leadFrames && Math.abs(top[0] - top[top.length - 1]) > 4)
      out.push({ flag: 'lead', frame: st, detail: `the top was done ${sb - st} frames before the bottom (the backdrop left before the panel)` });
  }
  if (phase === 'close' && restores && base && g.length) {
    const last = g[g.length - 1];
    const off = last.map((x, i) => Math.abs(x - base[i]));
    const bad = off.filter((d) => d > PX.stuck).length;
    if (bad) out.push({ flag: 'stuck', frame: g.length - 1, detail: `${bad} cells differ from the screen before the open (most ${Math.max(...off).toFixed(0)})` });
  }
  return out;
}

// Where a player in the page draws its sync mark: the left edge, from 30% of the page height.
// The search strip and the mask of the pixel checks cover 20% to 45% of the video height.
export const MARK = { x1: 0.1, y0: 0.2, y1: 0.45 };

// The sync marks of the autopilot: a dark square at the left edge of the page for about 6 frames.
// Returns the frame of each mark start. The search looks at a strip at the left edge of the video.
export function findMarks(path) {
  const { w: W, h: H } = probe(path);
  const v = decode(path, { w: 16, crop: [Math.round(W * MARK.x1), Math.round(H * (MARK.y1 - MARK.y0)), 0, Math.round(H * MARK.y0)] });
  let best = [];
  for (let y = 0; y < v.h; y++) {
    const s = v.frames.map((f) => (f[y * v.w + 0] + f[y * v.w + 1]) / 2);
    const starts = [];
    for (let k = 1; k < s.length; k++) if (s[k] < 60 && s[k - 1] > 180) starts.push(k);
    // A mark run is short: it is light again within 10 frames.
    const real = starts.filter((k) => s.slice(k, k + 10).some((x) => x > 180));
    if (real.length > best.length) best = real;
  }
  return best;
}

// Small PNG strip of frames k-1, k, k+1 (time in seconds), for a look at a flagged frame.
export function crop(path, t, file) {
  const dt = 1 / 60;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(Math.max(0, t - dt)), '-i', path, '-frames:v', '1', '-vf', 'fps=60,scale=200:-2,tile=3x1', file]);
}

// The whole video of a simulator run: cut at the marks, one window per phase, in the order of `phases`.
export function analyzeVideo(path, { phases, kinds, restores = {}, crops = null }) {
  const marks = findMarks(path);
  const lines = [];
  if (marks.length !== phases.length) lines.push(`video: found ${marks.length} sync marks, expected ${phases.length}; windows may be off`);
  const v = decode(path);
  const g = cells(v, { mask: [0, Math.floor(v.h * MARK.y0), Math.ceil(v.w * 0.06), Math.ceil(v.h * MARK.y1)] });
  if (crops) mkdirSync(crops, { recursive: true });
  marks.forEach((m, i) => {
    const name = phases[i];
    if (!name) return;
    const [id, phase] = name.split(' ');
    const end = i + 1 < marks.length ? marks[i + 1] : g.length;
    // Skip the mark frames themselves (6 frames, plus 2 for safety).
    const s = m + 8;
    const base = phase === 'close' && i > 0 ? g[marks[i - 1] + 8] : null;
    const flags = analyzeWindow(g.slice(s, end), { kind: kinds[id], phase, base, restores: restores[id] !== false });
    for (const f of flags) {
      const t = (s + f.frame) / 60;
      let note = '';
      if (crops) {
        const file = join(crops, `${id}-${phase}-${f.flag}-${s + f.frame}.png`);
        crop(path, t, file);
        note = ` (${file})`;
      }
      lines.push(`video ${id} ${phase}: ${f.flag} at ${t.toFixed(3)} s: ${f.detail}${note}`);
    }
  });
  return { marks, lines };
}
