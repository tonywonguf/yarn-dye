// The switch of "See it knitted". The button is on for everybody. A phone that opens the app one
// time at /?knitted=0 does not have it from then on, and /?knitted=1 brings it back. To take it from everybody, set ON to
// false: then only a phone that opened /?knitted=1 has it.
const ON = true;
const KEY = 'yd.v1.knitted';

// search: of the address. store: localStorage. on: for a phone that did not choose.
export function knittedOn(search, store, on = ON) {
  const q = new URLSearchParams(search).get('knitted');
  const asked = q === '1' || q === '0' ? q : null;
  let kept = null;
  try {
    if (asked) store().setItem(KEY, asked);
    kept = store().getItem(KEY);
  } catch {
    // a browser that keeps nothing: only the address counts
  }
  const says = asked || kept;
  return says === '1' || (says !== '0' && on);
}
