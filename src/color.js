// Color math: sRGB, linear light, XYZ (D65), CIELAB, LCh, HSL, HSV, CMYK, CIEDE2000.
// All channel values in 0..1 unless a name says otherwise.

export const D65 = [0.95047, 1.0, 1.08883];

export function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function parseHex(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex).trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
}

export function toHex(rgb) {
  return (
    '#' +
    rgb
      .map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function rgb255(rgb) {
  return rgb.map((v) => Math.round(clamp01(v) * 255));
}

export function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export const toLinear = (rgb) => rgb.map(srgbToLinear);
export const fromLinear = (lin) => lin.map((c) => clamp01(linearToSrgb(clamp01(c))));

const M_RGB_XYZ = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.072175],
  [0.0193339, 0.119192, 0.9503041],
];
const M_XYZ_RGB = [
  [3.2404542, -1.5371385, -0.4985314],
  [-0.969266, 1.8760108, 0.041556],
  [0.0556434, -0.2040259, 1.0572252],
];

export function mul(m, v) {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

export const linearToXyz = (lin) => mul(M_RGB_XYZ, lin);
export const xyzToLinear = (xyz) => mul(M_XYZ_RGB, xyz);

const EPS = 216 / 24389;
const KAPPA = 24389 / 27;

function labF(t) {
  return t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116;
}

export function xyzToLab(xyz) {
  const [fx, fy, fz] = [labF(xyz[0] / D65[0]), labF(xyz[1] / D65[1]), labF(xyz[2] / D65[2])];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labToXyz(lab) {
  const fy = (lab[0] + 16) / 116;
  const fx = fy + lab[1] / 500;
  const fz = fy - lab[2] / 200;
  const inv = (f) => (f * f * f > EPS ? f * f * f : (116 * f - 16) / KAPPA);
  return [inv(fx) * D65[0], lab[0] > KAPPA * EPS ? fy * fy * fy : lab[0] / KAPPA, inv(fz) * D65[2]];
}

export const rgbToLab = (rgb) => xyzToLab(linearToXyz(toLinear(rgb)));
export const linearToLab = (lin) => xyzToLab(linearToXyz(lin));
export const labToRgb = (lab) => fromLinear(xyzToLinear(labToXyz(lab)));

export function labToLch(lab) {
  const c = Math.hypot(lab[1], lab[2]);
  let h = (Math.atan2(lab[2], lab[1]) * 180) / Math.PI;
  if (h < 0) h += 360;
  return [lab[0], c, h];
}

export function rgbToHsl(rgb) {
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  return [hue(r, g, b, max, d), s, l];
}

export function rgbToHsv(rgb) {
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (max === 0) return [0, 0, 0];
  return [d === 0 ? 0 : hue(r, g, b, max, d), d / max, max];
}

function hue(r, g, b, max, d) {
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

// Naive device CMYK, as color-hex.com and most web tools show it.
export function rgbToCmyk(rgb) {
  const k = 1 - Math.max(rgb[0], rgb[1], rgb[2]);
  if (k >= 1) return [0, 0, 0, 1];
  return [(1 - rgb[0] - k) / (1 - k), (1 - rgb[1] - k) / (1 - k), (1 - rgb[2] - k) / (1 - k), k];
}

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

// CIEDE2000 (Sharma, Wu, Dalal 2005), kL = kC = kH = 1.
export function deltaE2000(lab1, lab2) {
  const p = deltaE2000Parts(lab1, lab2);
  return p.dE;
}

// The terms of CIEDE2000 from lab1 to lab2, signed: L (lightness, + when lab2 is lighter),
// C (chroma, + when brighter), H (hue), after their weights, and the rotation factor RT.
// dE * dE = L*L + C*C + H*H + RT*C*H. kL = 2 counts lightness half (textile practice).
export function deltaE2000Parts(lab1, lab2, kL = 1) {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar7 = Math.pow((C1 + C2) / 2, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);
  const hp = (a, b) => {
    if (a === 0 && b === 0) return 0;
    const h = deg(Math.atan2(b, a));
    return h < 0 ? h + 360 : h;
  };
  const h1p = hp(a1p, b1);
  const h2p = hp(a2p, b2);
  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360;
    else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lbp = (L1 + L2) / 2;
  const Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbp = h1p + h2p < 360 ? hbp + 360 : hbp - 360;
    hbp /= 2;
  }
  const T =
    1 -
    0.17 * Math.cos(rad(hbp - 30)) +
    0.24 * Math.cos(rad(2 * hbp)) +
    0.32 * Math.cos(rad(3 * hbp + 6)) -
    0.2 * Math.cos(rad(4 * hbp - 63));
  const dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
  const Cbp7 = Math.pow(Cbp, 7);
  const RC = 2 * Math.sqrt(Cbp7 / (Cbp7 + Math.pow(25, 7)));
  const SL = 1 + (0.015 * Math.pow(Lbp - 50, 2)) / Math.sqrt(20 + Math.pow(Lbp - 50, 2));
  const SC = 1 + 0.045 * Cbp;
  const SH = 1 + 0.015 * Cbp * T;
  const RT = -Math.sin(rad(2 * dTheta)) * RC;
  const tl = dLp / (kL * SL);
  const tc = dCp / SC;
  const th = dHp / SH;
  return { dE: Math.sqrt(Math.max(0, tl * tl + tc * tc + th * th + RT * tc * th)), L: tl, C: tc, H: th, RT };
}

export const deltaEHex = (h1, h2) => deltaE2000(rgbToLab(parseHex(h1)), rgbToLab(parseHex(h2)));

// Everything the details panel shows.
export function describe(rgb) {
  const lab = rgbToLab(rgb);
  return {
    hex: toHex(rgb),
    rgb: rgb255(rgb),
    hsl: rgbToHsl(rgb),
    hsv: rgbToHsv(rgb),
    cmyk: rgbToCmyk(rgb),
    lab,
    lch: labToLch(lab),
  };
}
