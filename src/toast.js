// How long a message shows ("The user can read a message").
const SHOW_MS = 2500; // the shortest time
const ACTION_MS = 6000; // with a button, for example Undo
const FAIL_MS = 7000; // something did not work
const LOOK_MS = 1000; // to see that there is a message
const CHAR_MS = 55; // to read one character

// t: { text, action, fail, ms }. ms can only make the time longer.
export function toastMs(t) {
  return Math.max(SHOW_MS, LOOK_MS + CHAR_MS * t.text.length, t.action ? ACTION_MS : 0, t.fail ? FAIL_MS : 0, t.ms || 0);
}

// A tip waits while a message with a button (Undo) shows: it must not take the button away.
export const tipWaits = (next, shown) => !!(next && next.tip && shown && shown.action);
