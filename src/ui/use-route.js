// The open route: it follows the address. A change runs as a view transition and puts the focus on the new heading.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BRAND } from '../brand.js';
import { parseRoute as parseHash, titleFor, changeKind, ownsView } from '../route.js';
import { holdPlace } from '../place.js';
import { transition, wantsHeadingFocus } from '../vt.js';
import { nav } from './nav.js';
import { kept, leavePlace, places } from './use-place.js';

const parseRoute = () => parseHash(location.hash);

// The first screen of a new version goes to their place (src/update.js). Its lists load first, so it gets more frames.
const LATE_FRAMES = 180;
if (kept && ownsView(parseRoute())) places.want = 0; // the Guide goes to its part by itself
if (places.want) history.scrollRestoration = 'manual'; // one hand on the scroll place

// routeRef: the route of now, for async code. readRoute: read the address again after it was replaced.
export function useRoute() {
  const [route, setRoute] = useState(parseRoute());
  const first = useRef(location.hash);
  const start = useRef(true);
  // A screen change runs as a view transition (src/vt.js). The update resolves once Preact has
  // rendered the new route, or after 300 ms at most, so a slow chunk never holds the transition.
  const rendered = useRef(null);
  // Stops the scroll to their place that runs now (src/place.js).
  const hold = useRef(null);
  useLayoutEffect(() => {
    if (places.want) hold.current = holdPlace(window, places.want, start.current ? LATE_FRAMES : undefined);
    start.current = false;
    places.want = 0;
    if (rendered.current) rendered.current();
    rendered.current = null;
  }, [route]);
  useLayoutEffect(() => {
    document.title = titleFor(route, BRAND.name);
  }, [route.name, route.arg]);
  // What the last tap or popstate said about the coming hashchange (src/route.js changeKind).
  const how = useRef({ fromNav: false, ua: false });
  // The last thing that the user used: a key ('key') or a finger or the mouse ('').
  const hand = useRef('');
  const routeRef = useRef(route);
  routeRef.current = route;
  useEffect(() => {
    const onPop = (e) => {
      how.current.ua = !!e.hasUAVisualTransition; // iPhone edge swipe: the browser already animated
    };
    const onNav = (e) => {
      if (!e.defaultPrevented && e.target.closest && e.target.closest('.nav a')) how.current.fromNav = true;
    };
    const onHand = (e) => {
      hand.current = e.type === 'keydown' ? 'key' : '';
      // From their first tap on, the app puts back their place: the browser knows only the scroll place, not the cards and
      // the search. Before that, a reload keeps the scroll place of the browser.
      if (history.scrollRestoration !== 'manual') history.scrollRestoration = 'manual';
    };
    const on = () => {
      const to = parseRoute();
      const left = places.at;
      if (hold.current) hold.current();
      leavePlace();
      const kind = changeKind(routeRef.current, to, { fromNav: how.current.fromNav, uaTransition: how.current.ua });
      // The Guide scrolls to its target and focuses it by itself (src/route.js ownsView).
      const own = ownsView(to);
      how.current = { fromNav: false, ua: false };
      const fromNav = wantsHeadingFocus(document.activeElement, document.body);
      let y = 0; // their scroll place on the new screen
      const focus = () => {
        // Also when the link that the user used went away with its screen. A field or a sheet that is still there keeps the focus.
        if (own || !(fromNav || document.activeElement === document.body)) return;
        // Back with a key: the focus goes to the link that the user opened. Back to their place with a finger: the title is
        // out of view there, and VoiceOver would scroll to it.
        const back = nav.moved();
        if (back && y && hand.current !== 'key') return;
        // The new heading may come from a chunk that loads late: look for it for up to 30 frames, and stop if the user moved on.
        const hash = location.hash;
        let n = 0;
        const look = () => {
          if (location.hash !== hash) return;
          const hd = document.querySelector('main h1');
          if (hd && !hd.closest('[aria-busy]')) {
            const link = back && hand.current === 'key' && [...document.querySelectorAll('main a[href]')].find((a) => a.hash === left);
            if (!link) hd.tabIndex = -1;
            (link || hd).focus({ preventScroll: true });
          } else if (++n < 30) requestAnimationFrame(look);
        };
        look();
      };
      const update = () =>
        new Promise((done) => {
          rendered.current = done;
          // The address at the time of the update, not at the time of the change: two quick changes start two
          // view transitions, and the update of the older one can run last. It must not bring back the older screen.
          const now = parseRoute();
          y = places.enter(location.hash, nav.moved());
          if (ownsView(now)) places.want = 0;
          setRoute(now);
          if (!ownsView(now) && !y) window.scrollTo(0, 0);
          setTimeout(done, 300);
        });
      if (kind === 'instant') {
        update().then(focus);
        return;
      }
      transition(update, { reduce: matchMedia('(prefers-reduced-motion: reduce)').matches }).then(focus);
    };
    addEventListener('hashchange', on);
    addEventListener('popstate', onPop);
    addEventListener('click', onNav);
    addEventListener('keydown', onHand, true);
    addEventListener('pointerdown', onHand, true);
    const auto = () => {
      history.scrollRestoration = 'auto';
    };
    addEventListener('pagehide', auto);
    // The address changed after the first drawing and before this listener: that event is lost, so read it now.
    if (location.hash !== first.current) readRoute();
    return () => {
      removeEventListener('hashchange', on);
      removeEventListener('popstate', onPop);
      removeEventListener('click', onNav);
      removeEventListener('keydown', onHand, true);
      removeEventListener('pointerdown', onHand, true);
      removeEventListener('pagehide', auto);
    };
  }, []);
  const readRoute = () => {
    places.enter(location.hash, false);
    setRoute(parseRoute());
  };
  return { route, routeRef, readRoute };
}
