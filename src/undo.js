// Undo of one change to a list. `before` and `after` are the lists around
// the change, `now` is the list at the time of the Undo. Only the items that the change touched go
// back, so an item that a sync or a second tab brought in the meantime stays as it is.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// An item that changed again after the change: only the fields that still have the changed value go back.
function backFields(now, before, after) {
  const out = { ...now };
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (same(before[k], after[k]) || !same(now[k], after[k])) continue;
    if (before[k] === undefined) delete out[k];
    else out[k] = before[k];
  }
  return out;
}

export function revert(now, before, after) {
  const was = new Map(before.map((x) => [x.id, x]));
  const is = new Map(after.map((x) => [x.id, x]));
  // An item that the change added goes away; an item that the change edited goes back.
  const out = [];
  for (const x of now) {
    const b = was.get(x.id);
    const a = is.get(x.id);
    if (a && !b) continue;
    out.push(a && b && !same(a, b) ? (same(x, a) ? b : backFields(x, b, a)) : x);
  }
  // An item that the change removed comes back after its old neighbor.
  const have = new Set(out.map((x) => x.id));
  let prev = null;
  for (const b of before) {
    if (!is.has(b.id) && !have.has(b.id)) {
      out.splice(prev === null ? 0 : out.findIndex((x) => x.id === prev) + 1, 0, b);
      have.add(b.id);
    }
    if (have.has(b.id)) prev = b.id;
  }
  return out;
}
