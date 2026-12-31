// Measures the shared parts of a screen header, for the cross-screen alignment test and
// scripts/layout-audit.mjs. It reads generic selectors, so it works on the
// old markup too (for the before numbers).
export const SCREENS = [
  { name: 'camera', hash: '#/', kind: 'brand' },
  { name: 'journal', hash: '#/journal', kind: 'root' },
  { name: 'dye shelf', hash: '#/shelf', kind: 'root' },
  { name: 'yarn shelf', hash: '#/shelf/yarn', kind: 'root' },
  { name: 'recipe', hash: '#/recipe/7CCEF7', kind: 'sub' },
  { name: 'add dye', hash: '#/add', kind: 'sub' },
  { name: 'add yarn', hash: '#/yarn/new', kind: 'sub' },
  { name: 'yarn not found', hash: '#/yarn/nope', kind: 'sub' },
  { name: 'profile', hash: '#/profile', kind: 'sub' },
  { name: 'my colors', hash: '#/journal/colors', kind: 'root' },
  { name: 'color page', hash: '#/color/k-lay-1', kind: 'sub' },
  { name: 'guide', hash: '#/guide', kind: 'guide' },
];

export const ENTRY = {
  id: 'c-lay-1', hex: '#7CCEF7', name: 'Pale Turquoise', mix: 'C 9.0 g', conf: { level: 'good', label: 'true color', approxDE: 2, reasons: [] },
  settings: { yarnG: 100, dosPct: 2, stockPct: 1, rounding: 'notebook' }, folderId: null, note: '', savedAt: '2026-12-19T22:14:05.120Z',
  card: null, light: { est: [1, 1, 1], card: false }, hasThumb: false, hasCard: false,
};
export const COLOR = { id: 'k-lay-1', name: 'Sea Glass', lab: [81.06, -19.86, 3.76], tol: 3, conf: 'high', note: '', createdAt: '2026-12-20T16:00:00.000Z' };
export const YARN = { id: 'y-lay-1', brand: 'Knit Picks', name: 'Bare', fibers: [{ id: 'wool', pct: 100 }], weight: 'fingering', g: 100, len: 462, unit: 'yd', skeins: 2, note: '' };

// Runs in the page. Numbers are CSS px, relative to the viewport, rounded to 0.1.
export function measure() {
  const r = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: +b.left.toFixed(1), y: +b.top.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) };
  };
  const main = document.querySelector('main.screen:not([aria-busy])');
  const head = main.querySelector(':scope > .hdr') || main.querySelector(':scope > .top');
  const title = head.querySelector('h1:not(.sr-only), .brand span');
  // The baseline: a zero-size inline box at the start of the title sits on it.
  let baseline = null;
  if (title) {
    const m = document.createElement('span');
    m.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    title.prepend(m);
    baseline = +m.getBoundingClientRect().top.toFixed(1);
    m.remove();
  }
  const sub = head.querySelector('.hdr-sub > p:last-child, .title-block > p');
  const me = document.querySelector('.me-btn');
  const chips = main.querySelector(':scope > .pill-tabs, :scope > .bin-bar');
  const after = chips || head;
  let content = after.nextElementSibling;
  while (content && (content.classList.contains('sr-only') || getComputedStyle(content).position === 'fixed')) content = content.nextElementSibling;
  // A wrapper with display: contents has no box: its first child is the content the user sees.
  while (content && getComputedStyle(content).display === 'contents') content = content.firstElementChild;
  const mainBox = main.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(main).paddingLeft);
  const hb = r(head);
  // The content top of the header: the camera header brings its own padding.
  hb.y = +(hb.y + parseFloat(getComputedStyle(head).paddingTop)).toFixed(1);
  return {
    head: hb,
    inset: +(head.getBoundingClientRect().left - mainBox.left - pad).toFixed(1),
    left: r(head.firstElementChild).x,
    title: r(title),
    titleFont: title ? getComputedStyle(title).fontSize : null,
    titlePad: title ? parseFloat(getComputedStyle(title).paddingTop) : null,
    baseline,
    sub: r(sub),
    avatar: r(me),
    avatarInHeader: !!(me && me.closest('.hdr-avatar')),
    avatars: document.querySelectorAll('.me-btn').length,
    chips: r(chips),
    content: r(content),
    nav: r(document.querySelector('.nav')),
  };
}

export async function seedLayout(page) {
  await page.addInitScript(
    ([j, y, c]) => {
      if (sessionStorage.getItem('lay')) return;
      sessionStorage.setItem('lay', '1');
      localStorage.setItem('yd.v1.journal', JSON.stringify(j));
      localStorage.setItem('yd.v1.yarn', JSON.stringify(y));
      localStorage.setItem('yd.v1.colors', JSON.stringify(c));
    },
    [[ENTRY], [YARN], [COLOR]],
  );
}
