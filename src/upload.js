// Bounded sync upload in shadow mode.
// Today each sync sends every item of every kind. The bounded body sends only the items whose
// change time is at or after the start of the last completed sync, and the items that changed on this
// phone since that sync (a clock can step back, tla/README.md bug 3); the answer still has all items.
// Shadow: the full body stays in use; for each sync the app checks that each item the bounded body
// leaves out is in the answer with the same or a newer change time. After SWITCH_AT compared syncs
// with 0 differences, the bounded body goes in use. The first sync of each app start stays full.
// Undo: yd.v1.ui.upload.off = true forces the full body.
export const SWITCH_AT = 500;

// state (yd.v1.ui.upload): { acct, from, n, diffs, off }
export function cleanUpload(u) {
  const o = u && typeof u === 'object' ? u : {};
  const nat = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
  return { acct: typeof o.acct === 'string' ? o.acct : '', from: nat(o.from), n: nat(o.n), diffs: nat(o.diffs), off: o.off === true };
}

// 'full' (undo flag), 'bounded' (after the switch) or 'shadow'.
export function uploadMode(u) {
  if (u.off) return 'full';
  return u.n >= SWITCH_AT && u.diffs === 0 ? 'bounded' : 'shadow';
}

// The start time of the last completed sync of this account, else 0 (send all).
export const sinceFor = (u, acct) => (u.acct === acct ? u.from : 0);

// changed: a set of `kind/id` keys of the items that changed since the last completed sync.
export function boundedBody(body, since, changed = new Set()) {
  const out = {};
  for (const [kind, items] of Object.entries(body)) out[kind] = since > 0 ? items.filter((i) => i.t >= since || changed.has(`${kind}/${i.id}`)) : items;
  return out;
}

// Only the items that changed since the last completed sync: for the request on page leave.
export function changedBody(body, changed) {
  const out = {};
  for (const [kind, items] of Object.entries(body)) out[kind] = items.filter((i) => changed.has(`${kind}/${i.id}`));
  return out;
}

// One request takes at most PART_ITEMS items and PART_BYTES bytes (the server refuses more than
// 2000 items of a kind and 1,000,000 bytes). Usually this gives one part.
const PART_ITEMS = 1000;
const PART_BYTES = 700_000;
// The size of a text in a request: a letter can have 2 to 4 bytes.
export const byteLength = (s) => new TextEncoder().encode(s).length;
export function parts(body, maxItems = PART_ITEMS, maxBytes = PART_BYTES) {
  const out = [{}];
  let items = 0;
  let bytes = 0;
  for (const [kind, list] of Object.entries(body)) {
    for (const i of list) {
      const size = byteLength(JSON.stringify(i));
      if (items > 0 && (items + 1 > maxItems || bytes + size > maxBytes)) {
        out.push({});
        items = 0;
        bytes = 0;
      }
      (out[out.length - 1][kind] ||= []).push(i);
      items += 1;
      bytes += size;
    }
  }
  return out;
}

// Items that the bounded body leaves out and the answer does not cover: missing in the answer,
// older in the answer, or our delete at the same time as a live copy there. (A delete in the answer
// at the same time is no loss: deletes win ties on the server, as src/sync.js does on the phone.)
export function shadowDiff(body, since, answer, changed = new Set()) {
  if (!(since > 0)) return 0;
  let n = 0;
  for (const [kind, items] of Object.entries(body)) {
    const got = new Map(((answer && answer[kind]) || []).map((r) => [r.id, r]));
    for (const i of items) {
      if (i.t >= since || changed.has(`${kind}/${i.id}`)) continue;
      const r = got.get(i.id);
      if (!r || r.t < i.t || (r.t === i.t && i.deleted && !r.deleted)) n++;
    }
  }
  return n;
}

// After a completed sync that started at `start`: the new start point and, in shadow, the count.
export function afterSync(u, acct, start, diff, compared) {
  const same = u.acct === acct;
  return { ...u, acct, from: start, n: same && compared ? u.n + 1 : same ? u.n : compared ? 1 : 0, diffs: same ? u.diffs + diff : diff };
}
