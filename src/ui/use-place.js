// The one memory of the places on each screen (src/place.js), and view state that comes back with a move in history.
import { useState } from 'preact/hooks';
import { createPlaces } from '../place.js';

export const places = createPlaces();
const KEPT = 'yd.places';
// The page of the old version wrote the places, and this is the page of the new version (src/update.js): true.
export const kept = typeof location !== 'undefined' && takePlaces();
function takePlaces() {
  let text = null;
  try {
    text = sessionStorage.getItem(KEPT);
    sessionStorage.removeItem(KEPT);
  } catch {
    /* blocked: the page starts as after any reload */
  }
  if (text && places.load(text, location.hash)) return true;
  places.enter(location.hash, false);
  return false;
}
// The height of each journal card. A card far off the screen has an estimated height (motion.css .card-cell), so the
// same scroll place shows other cards until each card has its own height again.
const cardHeights = () => Object.fromEntries([...document.querySelectorAll('.card-cell')].map((c) => [c.firstElementChild.dataset.entryId, c.getBoundingClientRect().height]));
// The user leaves the screen that shows: keep its scroll place and its cards.
export function leavePlace() {
  places.leave(window.scrollY);
  places.set('cards', cardHeights());
}
export function keepPlaces() {
  leavePlace();
  try {
    sessionStorage.setItem(KEPT, places.dump());
  } catch {
    /* blocked or full: the new page starts at the scroll place of the browser */
  }
}

// useState for a value that belongs to the screen of the address: a search text, the number of drawn cards.
export function usePlace(key, initial) {
  const [, draw] = useState(0);
  const set = (v) => {
    places.set(key, typeof v === 'function' ? v(places.get(key, initial)) : v);
    draw((n) => n + 1);
  };
  return [places.get(key, initial), set];
}
