// Sync of shelf jars and journal entries between the phone and the server.
// Each item has a change time t (ms). The newest change wins. A delete is kept as a
// tombstone, so an old copy on another phone cannot bring the item back.
// meta: { [id]: { t, d? } } where d = 1 marks a tombstone. Items without meta have t = 0,
// so any stamped change on the server or another phone wins over them.

export const MAX_ITEMS = 2000;
const MAX_DATA = 4096;
export const MAX_SKEW = 86_400_000; // accept phone clocks up to one day ahead

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The time of a new change: always after the version that this phone saw. A phone with a slow clock, or
// two changes in one millisecond, would else lose the newer change (tla/README.md, bugs 1 and 2).
const tick = (m, now) => ({ t: Math.max(now, m ? m.t + 1 : 0) });

// New meta after a local change from prev to next.
export function stamp(prev, next, meta, now) {
  const out = { ...meta };
  const before = new Map(prev.map((x) => [x.id, x]));
  const after = new Set();
  for (const x of next) {
    after.add(x.id);
    const old = before.get(x.id);
    if (!old || !same(old, x) || (out[x.id] && out[x.id].d)) out[x.id] = tick(meta[x.id], now);
  }
  for (const id of before.keys()) if (!after.has(id)) out[id] = { ...tick(meta[id], now), d: 1 };
  return out;
}

export function toItems(list, meta) {
  const live = new Set(list.map((x) => x.id));
  const items = list.map((x) => ({ id: x.id, t: meta[x.id] ? meta[x.id].t : 0, data: x }));
  for (const [id, m] of Object.entries(meta)) if (m.d && !live.has(id)) items.push({ id, t: m.t, deleted: true });
  return items;
}

// b wins a full tie (b is the server copy when the phone merges).
const wins = (a, b) => a.t > b.t || (a.t === b.t && !!a.deleted && !b.deleted);

export function mergeItems(a, b) {
  const m = new Map();
  for (const x of a) m.set(x.id, x);
  for (const y of b) {
    const x = m.get(y.id);
    if (!x || !wins(x, y)) m.set(y.id, y);
  }
  return [...m.values()];
}

// Items to a list and meta. Local order is kept; new items follow in item order.
export function applyItems(items, local, sort) {
  const meta = {};
  const byId = new Map();
  for (const x of items) {
    meta[x.id] = x.deleted ? { t: x.t, d: 1 } : { t: x.t };
    if (!x.deleted) byId.set(x.id, x.data);
  }
  const list = [];
  for (const x of local) if (byId.has(x.id)) {
    list.push(byId.get(x.id));
    byId.delete(x.id);
  }
  list.push(...byId.values());
  if (sort) list.sort(sort);
  return { list, meta };
}

// A change time that the server refuses (a phone clock that is more than MAX_SKEW ahead) becomes the
// time of the server, or the time after the copy of the server (`items`), so the change still wins.
// Returns the same meta when all times are good.
export function healTimes(meta, serverNow, items = []) {
  let out = meta;
  for (const [id, m] of Object.entries(meta)) {
    if (m.t <= serverNow + MAX_SKEW) continue;
    const theirs = items.find((x) => x.id === id);
    out = { ...out, [id]: { ...m, t: Math.max(serverNow, theirs ? theirs.t + 1 : 0) } };
  }
  return out;
}

const goodItem = (x, now) => {
  if (!x || typeof x.id !== 'string' || x.id.length < 1 || x.id.length > 80) return null;
  if (!Number.isFinite(x.t) || x.t < 0 || x.t > now + MAX_SKEW) return null;
  if (x.deleted) return { id: x.id, t: x.t, deleted: true, data: null };
  if (!x.data || typeof x.data !== 'object') return null;
  const data = JSON.stringify(x.data);
  return data.length > MAX_DATA ? null : { id: x.id, t: x.t, deleted: false, data };
};

// Server side: the items of a phone as rows ready to store. One bad item never stops the others: it is
// skipped and counted. Null: this is not a list of items.
export function checkItems(items, now) {
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return null;
  const rows = items.map((x) => goodItem(x, now)).filter(Boolean);
  return { rows, refused: items.length - rows.length };
}
