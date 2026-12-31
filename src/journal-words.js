// Plain journal words.
// The count line says "saved and synced" only when that is true (isSynced).
export function colorCount(n) {
  return n === 1 ? '1 color' : `${n} colors`;
}

export function journalSub(n, synced) {
  return `${colorCount(n)} · ${synced ? 'saved and synced' : 'saved on this phone'}`;
}

// True only for a signed-in account with sync on, when a sync completed and the last try did not fail (offline, busy).
export function isSynced(acct, profile, sync) {
  return !!(acct && profile && profile.syncOn === true && sync && sync.last > 0 && !sync.error);
}

// The empty journal hint names the button the user sees on the result sheet.
export const EMPTY_HINT = 'Sample a yarn, then tap “Get the recipe”.';
export const BIN_HINT = 'A bin keeps colors together: for a project, a season, or the colors of one skein.';
