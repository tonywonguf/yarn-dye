// Hash routes (#/name/arg?params) and the page title of each screen.
export function parseRoute(hash) {
  const h = String(hash || '').replace(/^#\/?/, '');
  const [path, query] = h.split('?');
  const parts = path.split('/');
  const params = new URLSearchParams(query || '');
  return { name: parts[0] || 'camera', arg: parts[1] || '', params };
}

const TITLES = {
  recipe: 'recipe card',
  journal: 'journal',
  add: 'add a dye',
  profile: 'your profile',
  guide: 'guide',
};

// Every screen name that main.jsx draws. Any other name falls back to the camera.
export const ROUTES = ['camera', 'recipe', 'journal', 'color', 'shelf', 'yarn', 'add', 'profile', 'guide'];

// One unique title per screen (modern web guides: accessibility, SPA titles).
export function titleFor(route, brand) {
  let what;
  if (route.name === 'journal' && route.arg === 'colors') what = 'my colors';
  else if (route.name === 'color') what = 'your color';
  else if (route.name === 'shelf') what = route.arg === 'yarn' ? 'yarn shelf' : 'dye shelf';
  else if (route.name === 'yarn') what = route.arg === 'new' ? 'add yarn' : 'edit yarn';
  else what = TITLES[route.name];
  return what ? `${what} · ${brand}` : `${brand} · yarn color to dye recipe`;
}

// The three tab screens of the nav (FEEL.md T1). The yarn shelf is a part of the shelf tab.
export const TAB_ROUTES = ['camera', 'journal', 'shelf'];
export const isTab = (route) => !!route && TAB_ROUTES.includes(route.name);

// How a change of screen shows (FEEL.md T1 to T3):
//   'instant' = update the DOM at once, no view transition (nav taps, tab to tab, and a change that the browser already animated);
//   'fade'    = a push or a pop: the short cross-fade in src/vt.js.
// `fromNav`: the change came from a tap in the nav bar. `uaTransition`: popstate had hasUAVisualTransition (iPhone edge swipe).
export function changeKind(from, to, { fromNav = false, uaTransition = false } = {}) {
  if (uaTransition || fromNav) return 'instant';
  // A jump inside the Guide is the same screen: no cross-fade.
  if (from && from.name === 'guide' && to && to.name === 'guide') return 'instant';
  if (isTab(from) && isTab(to)) return 'instant';
  return 'fade';
}

// The Guide scrolls and focuses by itself (a part, a how-to or a word of #/guide/ID), so the router
// must not scroll to the top or focus the h1 when the new route is the Guide.
export const ownsView = (route) => !!route && route.name === 'guide';
