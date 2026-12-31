// Jacquard and Dharma acid dye catalog and search.
import data from './data/catalog.json';
import { deltaE2000, parseHex, rgbToLab } from './color.js';
import { roleOf } from './mix.js';

export const CATALOG_SOURCES = data.sources;
export const CATALOG_DATE = 'December 2025';

export const CATALOG = data.dyes.map((d) => ({
  id: `${d.brand} ${d.number}`,
  brand: d.brand,
  number: d.number,
  name: d.name,
  hex: d.hex.toUpperCase(),
  role: roleOf(d.hex),
  fluorescent: !!d.fluorescent,
  lab: rgbToLab(parseHex(d.hex)),
}));

export const byId = (id) => CATALOG.find((d) => d.id === id);

// The shelf on day one.
export const DEFAULT_SHELF_IDS = [
  'Jacquard 643', 'Jacquard 640', 'Jacquard 624', 'Jacquard 620', 'Jacquard 601',
  'Dharma 476', 'Dharma 424', 'Dharma 406', 'Dharma 445',
];

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9# ]/g, '');

// query: name words, a number, or a color (#hex). brand: 'all' | 'Jacquard' | 'Dharma'.
export function search(query, { brand = 'all', list = CATALOG, limit = 60 } = {}) {
  const pool = brand === 'all' ? list : list.filter((d) => d.brand === brand);
  const q = norm(String(query || '').trim());
  if (!q) return pool.slice(0, limit).map((d) => ({ dye: d, score: 0, by: 'all' }));
  const asHex = /^#?[0-9a-f]{6}$/.test(q) || /^#[0-9a-f]{3}$/.test(q) ? parseHex(q) : null;
  if (asHex) {
    const lab = rgbToLab(asHex);
    return pool
      .map((d) => ({ dye: d, score: deltaE2000(lab, d.lab), by: 'color' }))
      .sort((a, b) => a.score - b.score)
      .slice(0, limit);
  }
  if (/^\d+$/.test(q)) {
    return pool
      .filter((d) => d.number.includes(q))
      .map((d) => ({ dye: d, score: d.number === q ? 0 : d.number.startsWith(q) ? 1 : 2, by: 'number' }))
      .sort((a, b) => a.score - b.score || a.dye.number.localeCompare(b.dye.number))
      .slice(0, limit);
  }
  const words = q.split(/\s+/).filter(Boolean);
  return pool
    .map((d) => {
      const hay = norm(`${d.brand} ${d.number} ${d.name} ${d.role}`);
      if (!words.every((w) => hay.includes(w))) return null;
      const name = norm(d.name);
      const score = name.startsWith(words[0]) ? 0 : name.split(' ').some((p) => p.startsWith(words[0])) ? 1 : 2;
      return { dye: d, score, by: 'name' };
    })
    .filter(Boolean)
    .sort((a, b) => a.score - b.score || a.dye.name.localeCompare(b.dye.name))
    .slice(0, limit);
}
