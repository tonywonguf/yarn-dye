// When the app takes a new version (src/update.js): the events of the page, and what stops it.
import { useEffect, useRef } from 'preact/hooks';
import { createChooser, createUpdater, held, unsaved, versionOf } from '../update.js';
import { keepPlaces } from './use-place.js';

const TRIED = 'yd.update';
const FIELD = 'input:not([type=file], [type=checkbox], [type=radio], [type=range]), textarea';
const HANDS = ['pointerdown', 'keydown', 'wheel', 'change', 'cancel'];

const tried = {
  get() {
    try {
      return JSON.parse(sessionStorage.getItem(TRIED));
    } catch {
      return null;
    }
  },
  set: (x) => {
    try {
      sessionStorage.setItem(TRIED, JSON.stringify(x));
      return true;
    } catch {
      return false;
    }
  },
};
// An open sheet, or a field that the user uses.
const typed = () => !!document.querySelector('dialog[open]') || [...document.querySelectorAll(FIELD)].some((f) => unsaved(f, document.activeElement));

// A part of the app did not load: takes the new version when there is one, and gives true then. whole: it is the open
// screen, so nothing of theirs is on it. Before the app started, it does nothing.
let mendNow = async () => false;
export const mend = (whole = false) => mendNow(whole);

// away(): the open screen is not one that can load again. keeps(): something else of theirs is only in memory (main.jsx).
export function useUpdate(away, keeps) {
  const ref = useRef();
  ref.current = { away, keeps };
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    let reg = null;
    const chooser = createChooser();
    const meta = document.querySelector('meta[name=version]');
    const newest = () => fetch('/').then((r) => (r.ok ? r.text().then(versionOf) : null)).catch(() => null);
    const holds = () => document.visibilityState !== 'visible' || chooser.on() || held() || typed() || ref.current.keeps();
    const up = createUpdater({
      version: meta ? meta.content : '',
      next: () => (sw.controller ? newest() : Promise.resolve(null)),
      ask: () => reg && reg.update(),
      load() {
        keepPlaces();
        location.reload();
      },
      busy: () => holds() || ref.current.away(),
      tried,
    });
    mendNow = (whole) => up.mend(newest, () => holds() || (!whole && ref.current.away()));
    const front = () => document.visibilityState === 'visible' && up.front();
    const shown = (e) => e.persisted && front();
    const hand = (e) => {
      if (e.type === 'pointerdown') chooser.touch();
      else if (e.target.type === 'file') chooser.close();
      up.touch();
    };
    const choose = (e) => {
      if (e.target.type === 'file') chooser.open();
    };
    // The browser looks for a new version by itself too, but only a second after the last request of the page.
    const register = () => up.check(() => sw.register('/sw.js').then((r) => (reg = r).update()));
    HANDS.forEach((t) => addEventListener(t, hand, { capture: true, passive: true }));
    addEventListener('click', choose, true);
    addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', front);
    sw.addEventListener('controllerchange', up.look);
    up.front();
    if (document.readyState === 'complete') register();
    else addEventListener('load', register);
    return () => {
      mendNow = async () => false;
      HANDS.forEach((t) => removeEventListener(t, hand, true));
      removeEventListener('click', choose, true);
      removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', front);
      sw.removeEventListener('controllerchange', up.look);
      removeEventListener('load', register);
    };
  }, []);
}
