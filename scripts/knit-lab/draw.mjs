// A quick picture of a relaxed patch without a browser: balls along each yarn, from the front. node draw.mjs is not a program.
import { rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

export function drawPatch(s, file, { scale = 14, side = 1, fat = 1, repeat = 1 } = {}) {
  const [w, h] = [Math.round(s.W * scale * repeat), Math.round(s.H * scale * repeat)];
  const img = new Uint8Array(w * h * 3).fill(30);
  const z = new Float32Array(w * h).fill(-1e9);
  const L = [-0.45, 0.6, 0.66];
  const R = fat * scale;
  for (let i = 0; i < s.N; i++) {
    const j = s.next[i];
    const T = [s.x[j * 3] + s.wrap[i] - s.x[i * 3], s.x[j * 3 + 1] - s.x[i * 3 + 1], s.x[j * 3 + 2] - s.x[i * 3 + 2]];
    for (let k = 0; k < 4; k++)
      for (let ox = -1; ox <= repeat; ox++)
        for (let oy = -1; oy <= repeat; oy++) {
          const p = [0, 1, 2].map((e) => s.x[i * 3 + e] + (T[e] * k) / 4);
          const cx = (p[0] * side + ox * s.W + (side < 0 ? s.W : 0)) * scale;
          const cy = h - (p[1] + oy * s.H) * scale;
          if (cx < -R || cy < -R || cx > w + R || cy > h + R) continue;
          for (let y = Math.max(0, Math.ceil(cy - R)); y <= Math.min(h - 1, cy + R); y++)
            for (let x = Math.max(0, Math.ceil(cx - R)); x <= Math.min(w - 1, cx + R); x++) {
              const [a, b] = [(x - cx) / R, (cy - y) / R];
              const q = 1 - a * a - b * b;
              if (q <= 0) continue;
              const n = Math.sqrt(q);
              const d = p[2] * side + n * fat;
              const o = y * w + x;
              if (d <= z[o]) continue;
              z[o] = d;
              const l = Math.max(0, a * L[0] + b * L[1] + n * L[2]);
              const row = s.rowOf[i] % 3;
              const c = [[225, 120, 110], [110, 190, 180], [235, 190, 90]][row];
              const f = (0.35 + 0.65 * l) * Math.max(0.35, Math.min(1, 0.75 + d * 0.12));
              for (let e = 0; e < 3; e++) img[o * 3 + e] = c[e] * f;
            }
        }
  }
  const raw = `${file}.ppm`;
  writeFileSync(raw, Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), Buffer.from(img)]));
  execFileSync('magick', [raw, file]);
  rmSync(raw);
}
