// The navigation bar: Journal, the shutter and Shelf, with the marker under the open tab.
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { Icon } from './components.jsx';

// Put the nav marker under the open tab. It slides only when it was shown before and the change is a tab change
// (`slide`); on first paint, on a resize, and from or to hidden it jumps (FEEL.md T6, T8).
function placeMark(nav, mark, slide) {
  if (!nav || !mark) return;
  const dot = nav.querySelector('a[aria-current="page"] .nav-dot');
  if (!dot) {
    mark.dataset.show = '0';
    return;
  }
  const n = nav.getBoundingClientRect();
  const d = dot.getBoundingClientRect();
  const wasShown = mark.dataset.show === '1';
  mark.dataset.still = slide && wasShown ? '0' : '1';
  mark.getBoundingClientRect(); // flush, so a slide starts from the old place
  mark.style.setProperty('--mark-x', `${d.left - n.left}px`);
  mark.style.setProperty('--mark-y', `${d.top - n.top}px`);
  mark.style.setProperty('--mark-w', `${d.width}px`);
  mark.dataset.show = '1';
}

// camMode: what the camera does now ('idle', 'opening', 'live' or 'still'). It names the shutter.
export function NavBar({ route, camMode }) {
  // The marker under the open tab is one element that slides (FEEL.md T4 to T8). It sits where the open tab's dot is.
  const navRef = useRef(null);
  const markRef = useRef(null);
  useLayoutEffect(() => placeMark(navRef.current, markRef.current, true), [route.name, route.arg]);
  useEffect(() => {
    if (!navRef.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => placeMark(navRef.current, markRef.current, false));
    ro.observe(navRef.current);
    navRef.current.querySelectorAll('a').forEach((a) => ro.observe(a));
    return () => ro.disconnect();
  }, []);
  const active = route.name === 'recipe' ? 'camera' : route.name === 'add' || route.name === 'yarn' ? 'shelf' : route.name === 'color' ? 'journal' : route.name;
  return (
    <nav class="nav" aria-label="Main" ref={navRef}>
      <a href="#/journal" aria-current={active === 'journal' ? 'page' : undefined}>
        {Icon.book()}
        Journal
        <i class="nav-dot" aria-hidden="true" />
      </a>
      <a
        href="#/"
        class="shoot"
        aria-label={route.name !== 'camera' ? 'Camera' : camMode === 'live' ? 'Take the photo' : camMode === 'still' ? 'Take a new photo' : 'Open the camera'}
        aria-current={active === 'camera' ? 'page' : undefined}
        aria-busy={route.name === 'camera' && camMode === 'opening' ? 'true' : undefined}
        data-shutter={route.name === 'camera' ? camMode : undefined}
        data-testid="shutter"
        onClick={(e) => {
          // On the camera screen this is the shutter: open the camera, take the photo, or start over.
          if (route.name !== 'camera') return;
          e.preventDefault();
          dispatchEvent(new Event('yd:shutter'));
        }}
      >
        {Icon.camera()}
      </a>
      <a href="#/shelf" aria-current={active === 'shelf' ? 'page' : undefined}>
        {Icon.jar()}
        Shelf
        <i class="nav-dot" aria-hidden="true" />
      </a>
      <i class="nav-mark" aria-hidden="true" ref={markRef} data-show="0" />
    </nav>
  );
}
