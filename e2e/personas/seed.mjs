// Seeded data for the power user: 200 dyes, 50 yarns, 300 saved colors (100 loose), 20 bins.
// Deterministic (no Math.random), so every run measures the same page.
const ROLES = ["cyan", "magenta", "yellow", "black"];
const BRANDS = [
  "Malabrigo",
  "Hedgehog",
  "Knit Picks",
  "Lion Brand",
  "Cascade",
  "Drops",
  "Rowan",
];
const WEIGHTS = [
  "lace",
  "fingering",
  "sport",
  "dk",
  "worsted",
  "aran",
  "bulky",
];
const BINS = [
  "Winter socks",
  "Gifts",
  "Etsy batch",
  "Blues",
  "Greens",
  "Speckles",
  "Pastels",
  "Sunsets",
  "Failed tries",
  "Samples",
  "Shop restock",
  "Kettle dyes",
  "Gradient sets",
  "Neutrals",
  "Fall 2026",
  "Club colorways",
  "Test skeins",
  "Brights",
  "Darks",
  "Custom orders",
];

function lcg(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}
const hex = (r) =>
  "#" +
  [0, 0, 0]
    .map(() =>
      Math.floor(r() * 256)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase();

export function powerUserData() {
  const r = lcg(42);
  const shelf = Array.from({ length: 200 }, (_, i) => ({
    id: "p" + i,
    brand: "Custom",
    number: String(i + 1),
    name: `Dye ${i + 1}`,
    hex: hex(r),
    role: ROLES[i % 4],
    custom: true,
  }));
  const yarn = Array.from({ length: 50 }, (_, i) => ({
    id: "y" + i,
    brand: BRANDS[i % BRANDS.length],
    name: `Base ${i + 1}`,
    fibers: [{ id: i % 3 ? "wool" : "silk", pct: 100 }],
    weight: WEIGHTS[i % WEIGHTS.length],
    g: 100,
    len: 400,
    unit: "yd",
    skeins: (i % 5) + 1,
    notes: i % 7 ? "" : "lot 22, a bit thicker",
  }));
  const folders = BINS.map((name, i) => ({ id: "f" + i, name, parent: null }));
  const day = Date.UTC(2026, 11, 1);
  const journal = Array.from({ length: 300 }, (_, i) => ({
    id: "c" + i,
    hex: hex(r),
    name: `Color ${i + 1}`,
    mix: "M 40% · Y 60%",
    conf: null,
    settings: { yarnG: 100, dosPct: 1, stockPct: 1, rounding: "notebook" },
    folderId: i < 100 ? null : "f" + (i % 20),
    note: "",
    savedAt: new Date(day - i * 3600e3).toISOString(),
  }));
  return {
    "yd.v1.shelf": shelf,
    "yd.v1.yarn": yarn,
    "yd.v1.folders": folders,
    "yd.v1.journal": journal,
    "yd.v1.ui": { metaOpen: false },
  };
}

// Init script body: write the data once per browser context (before the app reads it).
export const seedScript = (data) =>
  `(() => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); const d = ${JSON.stringify(data)}; for (const k in d) localStorage.setItem(k, JSON.stringify(d[k])); })();`;
