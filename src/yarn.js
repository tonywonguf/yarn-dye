// Yarn shelf (undyed yarn): fibers, weight classes, cleaning, search and dye warnings. Pure.

// Acid dye uptake: good = protein fibers, fast = takes dye quickly (uneven if rushed), none = acid dye does not color it.
export const FIBERS = [
  { id: 'merino', label: 'merino', uptake: 'good' },
  { id: 'wool', label: 'wool', uptake: 'good' },
  { id: 'sw-merino', label: 'superwash merino', uptake: 'fast' },
  { id: 'sw-wool', label: 'superwash wool', uptake: 'fast' },
  { id: 'nylon', label: 'nylon', uptake: 'fast' },
  { id: 'silk', label: 'silk', uptake: 'good' },
  { id: 'bfl', label: 'BFL', uptake: 'good' },
  { id: 'alpaca', label: 'alpaca', uptake: 'good' },
  { id: 'mohair', label: 'mohair', uptake: 'good' },
  { id: 'cashmere', label: 'cashmere', uptake: 'good' },
  { id: 'yak', label: 'yak', uptake: 'good' },
  { id: 'angora', label: 'angora', uptake: 'good' },
  { id: 'cotton', label: 'cotton', uptake: 'none' },
  { id: 'linen', label: 'linen', uptake: 'none' },
  { id: 'hemp', label: 'hemp', uptake: 'none' },
  { id: 'bamboo', label: 'bamboo viscose', uptake: 'none' },
  { id: 'acrylic', label: 'acrylic', uptake: 'none' },
  { id: 'polyester', label: 'polyester', uptake: 'none' },
];
const FIBER = new Map(FIBERS.map((f) => [f.id, f]));
export const fiberOf = (id) => FIBER.get(id);
export const fiberLabel = (id) => (FIBER.get(id) || { label: id }).label;

// Craft Yarn Council classes as Ravelry names them, with the usual wraps per inch (lowest of the range).
export const WEIGHTS = [
  { id: 'lace', label: 'lace', cyc: 0, wpi: 18 },
  { id: 'fingering', label: 'fingering', cyc: 1, wpi: 14 },
  { id: 'sport', label: 'sport', cyc: 2, wpi: 12 },
  { id: 'dk', label: 'DK', cyc: 3, wpi: 11 },
  { id: 'worsted', label: 'worsted', cyc: 4, wpi: 9 },
  { id: 'aran', label: 'aran', cyc: 4, wpi: 8 },
  { id: 'bulky', label: 'bulky', cyc: 5, wpi: 7 },
  { id: 'super-bulky', label: 'super bulky', cyc: 6, wpi: 5 },
  { id: 'jumbo', label: 'jumbo', cyc: 7, wpi: 0 },
];
const WEIGHT = new Map(WEIGHTS.map((w) => [w.id, w]));
export const weightLabel = (id) => (WEIGHT.get(id) || { label: '' }).label;

// The weight class for a wraps-per-inch count: the first class whose lowest count it reaches.
export function weightFromWpi(wpi) {
  if (!Number.isFinite(wpi) || wpi <= 0) return '';
  return WEIGHTS.find((w) => wpi >= w.wpi).id;
}

export const YD_TO_M = 0.9144;
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
// The lowest and highest number that the shelf keeps for one yarn. The form tells them the same limits (yarn-view.js rangeError).
export const LIMITS = { g: [0.1, 5000], len: [1, 20000], wpi: [1, 60], skeins: [0, 999] };
const num = (v, [min, max]) => (Number.isFinite(v) && v >= min && v <= max ? v : null);
const text = (v, n) => String(v ?? '').trim().slice(0, n);

export function cleanFibers(list) {
  if (!Array.isArray(list)) return [];
  const sum = new Map();
  for (const f of list) {
    if (!f || !FIBER.has(f.id) || !Number.isFinite(f.pct)) continue;
    const p = Math.round(f.pct);
    if (p < 1 || p > 100) continue;
    sum.set(f.id, Math.min(100, (sum.get(f.id) || 0) + p));
  }
  return [...sum].slice(0, 6).map(([id, pct]) => ({ id, pct }));
}

export function cleanYarn(y) {
  if (!y || typeof y.id !== 'string' || !y.id) return null;
  const brand = text(y.brand, 40);
  const name = text(y.name, 60);
  if (!brand && !name) return null;
  const g = num(y.g, LIMITS.g);
  const len = num(y.len, LIMITS.len);
  return {
    id: y.id,
    brand,
    name,
    fibers: cleanFibers(y.fibers),
    weight: WEIGHT.has(y.weight) ? y.weight : '',
    wpi: num(y.wpi, LIMITS.wpi),
    g: g === null ? null : r1(g),
    len: len === null ? null : Math.round(len),
    unit: y.unit === 'm' ? 'm' : 'yd',
    skeins: r2(num(y.skeins, LIMITS.skeins) ?? 0),
    photo: y.photo === true,
    notes: text(y.notes, 500),
  };
}

export const yarnTitle = (y) => [y.brand, y.name].filter(Boolean).join(' ');

// Take skeins off one yarn (never below zero). Returns the same list when nothing changes.
export function useSkeins(yarns, id, n) {
  if (!(n > 0) || !yarns.some((y) => y.id === id)) return yarns;
  return yarns.map((y) => (y.id === id ? { ...y, skeins: r2(Math.max(0, y.skeins - n)) } : y));
}

export function upsertYarn(yarns, y) {
  const c = cleanYarn(y);
  if (!c) return yarns;
  return yarns.some((x) => x.id === c.id) ? yarns.map((x) => (x.id === c.id ? c : x)) : [...yarns, c];
}
export const removeYarn = (yarns, id) => yarns.filter((y) => y.id !== id);
