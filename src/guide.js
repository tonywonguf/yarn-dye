// The Guide: what the app is for, how-to cards and a short dictionary of app words.
// Pure data and rules, no DOM. The screen is src/ui/guide.jsx. The dictionary has only
// app words that a new user would not guess, and never a topic that a help (?) button explains (src/explain.js).

// Example colors for the pictures. They stand for yarn and dye colors (DESIGN.md rule 1).
export const EX = {
  coral: '#E8735A',
  teal: '#2F8C8A',
  plum: '#7A3E6B',
  gold: '#D9A43B',
  sky: '#7FB3D5',
  moss: '#6E8B3D',
  warm: '#F0B486',
};

// The quick start at the top of the Guide.
export const QUICK_START = [
  'Take a photo of yarn and tap it: you get its true color and a dye recipe with the jars on your shelf.',
  'Tap “Get the recipe”. The color saves itself; put colors that go together in a bin.',
  'Add your yarns on the shelf, and the recipe gives the grams for each skein.',
];

// True facts that the old how it works sheet held. The catalog date must match CATALOG_DATE (test/guide.test.js).
export const FACTS = {
  private: 'The account is optional. Signed out, your photos, shelf and journal stay on this phone. After you sign in, they sync to your account, and photo backup keeps your photos too; you can turn each off on your profile. No ads, no tracking.',
  catalogDate: 'December 2025',
};

export const PARTS = [
  { id: 'what', name: 'what it is for' },
  { id: 'how', name: 'how to' },
  { id: 'words', name: 'words' },
];

// The topics that the help (?) buttons explain, with the other names of each.
// One entry for each key of EXPLAIN (src/explain.js); test/guide.test.js checks that.
export const HELP_TOPICS = {
  hex: ['hex', 'hex code'],
  rgb: ['rgb'],
  hsl: ['hsl', 'hue', 'saturation', 'lightness'],
  hsv: ['hsv'],
  cmyk: ['cmyk', 'cyan', 'magenta', 'yellow', 'black'],
  lab: ['cielab', 'lab'],
  lch: ['lch', 'chroma'],
  name: ['nearest name', 'color name'],
  yarn: ['yarn weight'],
  dos: ['depth of shade', 'depth', 'dos'],
  stock: ['stock solution', 'stock'],
  rounding: ['notebook', 'precise', 'notebook or precise'],
  de: ['color difference', 'delta e', 'δe'],
  conf: ['light check', 'white card', 'approximate', 'light correction', 'light'],
  fiber: ['fiber', 'acid dye', 'superwash', 'which yarn takes acid dye'],
  colorway: ['colorway styles', 'colorway style', 'style', 'solid', 'semi-solid', 'tonal', 'kettle', 'gradient', 'variegated', 'space-dyed', 'speckled', 'self-striping', 'heather', 'marled'],
  pinch: ['a pinch', 'pinch'],
};

// How-to cards. pic: { clip: NAME } (public/guide/NAME.webm, .mp4, .webp) or { diagram: NAME } (src/ui/guide-pictures.jsx).
// help: a help (?) topic that this card leaves to the button, and where that button is.
export const HOWTOS = [
  {
    id: 'how-sample',
    name: 'sample a color',
    pic: { clip: 'sample' },
    alt: 'A photo of yarn opens, a finger taps the white card, then the yarn, and the color and its recipe come up.',
    steps: ['Tap the camera, or choose a photo.', 'Tap white card, then a white card or paper in the picture.', 'Tap the yarn, then “Get the recipe”.'],
    open: { href: '#/', label: 'open the camera' },
    words: ['journal'],
    help: { topic: 'conf', text: 'Under “more” on the recipe, the light line says how the white card helps.' },
  },
  {
    id: 'how-recipe',
    name: 'read the recipe card',
    pic: { diagram: 'recipe' },
    alt: 'A recipe card: the color on top, the jars with grams in the middle, and small question mark buttons next to each value.',
    steps: ['“Get the recipe” opens the card. A color from a photo saves itself.', 'The jars from your shelf come with grams of stock to pour.', 'Open “more” for depth, yarn, color data and the rest. Tap any (?) there to learn what it means.'],
    open: { href: '#/', label: 'sample a color first' },
    words: ['shelf'],
    help: { topic: 'dos', text: 'A pinch has a (?) on the card. Depth has one under more. Stock, notebook and precise have theirs in recipe settings.' },
  },
  {
    id: 'how-shelf',
    name: 'fill your shelf',
    pic: { diagram: 'shelf' },
    alt: 'Jars from the dye catalog go onto the dye shelf, and undyed yarn cakes go onto the yarn shelf.',
    steps: ['On Shelf, add the dye jars that you own. The recipe uses only these.', 'Open the yarn tab to add your undyed yarn.', 'Pick a yarn under “more” on a recipe to fill in its weight.'],
    open: { href: '#/shelf', label: 'open the shelf' },
    words: ['shelf', 'base'],
    help: { topic: 'fiber', text: 'The yarn card on a recipe has a (?) about which fibers take acid dye.' },
  },
  {
    id: 'how-journal',
    name: 'save and sort into bins',
    pic: { clip: 'journal' },
    alt: 'A color is saved, the journal opens, and a finger holds the color and drops it on a bin.',
    steps: ['A photo color saves itself. For a typed color, tap Save to journal.', 'Make a bin for a project.', 'Hold a color and drop it on a bin, or use Move.'],
    open: { href: '#/journal', label: 'open the journal' },
    words: ['journal', 'bin'],
  },
  {
    id: 'how-mix',
    name: 'mix colors in a bin',
    pic: { clip: 'mix' },
    alt: 'A gradient bin opens with a mix card; a color is added to the mix and its share changes the skein drawing.',
    steps: ['Make a bin and pick its style, such as gradient.', 'On the mix card, add colors from the bin.', 'Set the share of each color. The skein drawing and the recipe follow.'],
    open: { href: '#/journal', label: 'open the journal' },
    words: ['mix', 'share', 'colorway'],
    help: { topic: 'colorway', text: 'The (?) next to the styles says what each style looks like.' },
  },
  {
    id: 'how-name',
    name: 'name your colors',
    pic: { diagram: 'name' },
    alt: 'A named color in the middle with three rings around it: exact, normal and loose. A new pick inside a ring counts as that color.',
    steps: ['On a result, tap name this color.', 'Your colors are under Journal, my colors.', 'On the color page, more about this color sets how close a new pick must be.'],
    open: { href: '#/journal/colors', label: 'open my colors' },
    words: ['my-colors', 'close-match', 'in-bins'],
  },
  {
    id: 'how-base',
    name: 'a recipe for each yarn base',
    pic: { diagram: 'base' },
    alt: 'One color on two yarn bases: each base has its own recipe, with less or more of each dye.',
    steps: ['Open a recipe of your color, then pick a yarn under “more”.', 'Use less and more on each dye line until it matches.', 'Keep it as the recipe for that base.'],
    open: { href: '#/journal/colors', label: 'open my colors' },
    words: ['base', 'my-colors'],
  },
  {
    id: 'how-batch',
    name: 'log a batch',
    pic: { diagram: 'batch' },
    alt: 'The target color and three dyed batches next to it, each with words that say how far it drifted.',
    steps: ['On a color page, tap Log a batch.', 'Photograph the dry yarn and tap one even spot.', 'The words say how close the batch came to the target.'],
    open: { href: '#/journal/colors', label: 'open my colors' },
    words: ['batch', 'on-target'],
  },
  {
    id: 'how-sync',
    name: 'sign in, sync and back up',
    pic: { diagram: 'sync' },
    alt: 'Two phones and your account between them: the shelf, journal and bins go both ways; photos go only when photo backup is on.',
    steps: ['Tap your yarn ball, then sign in. It is optional.', 'Your shelf, journal, bins and colors then sync by themselves.', 'Photo backup is on after sign-in. You can turn it off.'],
    open: { href: '#/profile', label: 'open your profile' },
    words: ['yarn-ball'],
  },
  {
    id: 'how-tidy',
    name: 'tidy up and keep a copy',
    pic: { diagram: 'tidy' },
    alt: 'A row slides left to remove it, an Undo button brings it back, and a zip file keeps a copy of the whole journal.',
    steps: ['Slide a row to the left to remove it.', 'Changed your mind? Tap Undo at the bottom.', 'On your profile, Export zip keeps a copy of every color, bin and photo.'],
    open: { href: '#/profile', label: 'open your profile' },
    words: ['journal'],
  },
];

// The dictionary. seen: a text that the UI shows in that file (test/guide.test.js reads the file).
// where: the screen where the word shows. pic: a picture kind of src/ui/guide-pictures.jsx.
export const WORDS = [
  {
    id: 'journal',
    word: 'journal',
    aka: ['saved colors'],
    body: ['Your saved colors, each with its photo and recipe. It is the book in the bottom bar.'],
    pic: 'journal',
    where: { href: '#/journal', label: 'journal' },
    seen: { file: 'src/ui/nav-bar.jsx', text: 'Journal' },
    see: ['bin', 'my-colors'],
  },
  {
    id: 'bin',
    word: 'bin',
    aka: ['bins', 'project bag'],
    body: ['A project bag in your journal. It holds saved colors that go together, and it can hold other bins.'],
    pic: 'bin',
    where: { href: '#/journal', label: 'journal' },
    seen: { file: 'src/ui/journal.jsx', text: 'aria-label="Bins"' },
    see: ['mix', 'in-bins'],
  },
  {
    id: 'mix',
    word: 'mix',
    aka: ['bin mix', 'mix card', 'bin style', 'part', 'parts'],
    body: ['A bin with a style, such as gradient, makes one skein from its colors. The mix card on top of the bin shows that skein and its whole recipe.', 'Each part of the mix is a link to a color in the bin, so a change to that color shows in the mix.'],
    pic: 'mix',
    where: { href: '#/journal', label: 'a bin in your journal' },
    seen: { file: 'src/ui/binmix.jsx', text: 'add color to the mix' },
    see: ['share', 'colorway', 'bin'],
  },
  {
    id: 'share',
    word: 'share',
    aka: ['shares'],
    body: ['How much of the skein one color of a mix gets, in percent. The shares of a mix add up to 100%.'],
    pic: 'share',
    where: { href: '#/journal', label: 'a mix card' },
    seen: { file: 'src/ui/binmix.jsx', text: 'label="Share"' },
    see: ['mix'],
  },
  {
    id: 'colorway',
    word: 'colorway',
    aka: ['colorways'],
    body: ['The look of one dyed skein: a style and its colors. Old saved colors can have one; new ones are made as a bin mix.'],
    pic: 'colorway',
    where: { href: '#/journal', label: 'journal' },
    seen: { file: 'src/ui/colorway.jsx', text: 'Made before bins had styles' },
    see: ['mix'],
  },
  {
    id: 'my-colors',
    word: 'my colors',
    aka: ['named color', 'named colors', 'your colors', 'your color', 'looks like your'],
    body: ['Colors that you gave a name. A new pick that is close shows "looks like your …", so you find your own recipe again.'],
    pic: 'mycolors',
    where: { href: '#/journal/colors', label: 'journal, my colors' },
    seen: { file: 'src/ui/kit.jsx', text: 'my colors' },
    see: ['close-match', 'in-bins', 'base'],
  },
  {
    id: 'in-bins',
    word: 'in bins',
    aka: ['in 1 bin', 'not in a bin yet'],
    body: ['On my colors, how many bins hold this named color. Its color page lists the bins and can add it to one more.'],
    pic: 'inbins',
    where: { href: '#/journal/colors', label: 'journal, my colors' },
    seen: { file: 'src/owncolor.js', text: 'not in a bin yet' },
    see: ['bin', 'my-colors'],
  },
  {
    id: 'close-match',
    word: 'how close',
    aka: ['exact', 'normal', 'loose'],
    body: ['How near a new pick must be to count as your named color. Exact lets in only very near picks; loose lets in more.'],
    pic: 'howclose',
    where: { href: '#/journal/colors', label: 'a color page' },
    seen: { file: 'src/ui/colors.jsx', text: 'how close counts as' },
    see: ['my-colors'],
  },
  {
    id: 'shelf',
    word: 'shelf',
    aka: ['dye shelf', 'yarn shelf', 'dyes', 'yarn'],
    body: ['The dye jars and the undyed yarn that you own, on two tabs. Recipes use only the jars on your shelf.'],
    pic: 'shelf',
    where: { href: '#/shelf', label: 'shelf' },
    seen: { file: 'src/ui/nav-bar.jsx', text: 'Shelf' },
    see: ['base', 'mark-dyed'],
  },
  {
    id: 'base',
    word: 'base',
    aka: ['yarn base', 'recipe for a base'],
    body: ['One undyed yarn from your shelf. A named color keeps its own recipe for each base, because yarns take dye in different ways.'],
    pic: 'base',
    where: { href: '#/journal/colors', label: 'a color page' },
    seen: { file: 'src/ui/colors.jsx', text: 'Open a yarn base and keep the recipe for it' },
    see: ['my-colors', 'shelf'],
  },
  {
    id: 'mark-dyed',
    word: 'mark as dyed',
    aka: ['dyed', 'skeins as dyed'],
    body: ['On a recipe with a yarn from your shelf, this takes those skeins off your shelf count. Undo puts them back.'],
    pic: 'dyed',
    where: { href: '#/shelf/yarn', label: 'shelf, yarn' },
    seen: { file: 'src/ui/recipe-yarn.jsx', text: "'skeins'} as dyed" },
    see: ['shelf'],
  },
  {
    id: 'batch',
    word: 'batch',
    aka: ['batches', 'log a batch', 'lot'],
    body: ['One pot of a named color that you dyed. Log it with a photo of the dry yarn to see if it came out the same.'],
    pic: 'batch',
    where: { href: '#/journal/colors', label: 'a color page' },
    seen: { file: 'src/ui/colors.jsx', text: 'log a batch of' },
    see: ['on-target'],
  },
  {
    id: 'on-target',
    word: 'on target',
    aka: ['target', 'a little off', 'off', 'make this batch the target'],
    body: ['The target is the color that each batch is held up to. A batch is on target, a little off or off, with words that say how it moved.'],
    pic: 'target',
    where: { href: '#/journal/colors', label: 'a color page' },
    seen: { file: 'src/ui/colors.jsx', text: "'on target'" },
    see: ['batch'],
  },
  {
    id: 'share-card',
    word: 'share card',
    aka: ['swatch card'],
    body: ['A picture card of a saved color with its name and recipe, to send to a friend or to print.'],
    pic: 'card',
    where: { href: '#/journal', label: 'a saved color' },
    seen: { file: 'src/ui/recipe.jsx', text: 'Share card' },
    see: ['where-from'],
  },
  {
    id: 'where-from',
    word: 'where it came from',
    aka: ['reference photo', 'full photo', 'your card'],
    body: ['The photo saved with a color, with a ring where you tapped and the white card you used. Tap it to see it full size.'],
    pic: 'photo',
    where: { href: '#/journal', label: 'a saved color' },
    seen: { file: 'src/ui/ref-photo.jsx', text: 'where it came from' },
    see: ['journal', 'share-card'],
  },
  {
    id: 'yarn-ball',
    word: 'yarn ball',
    aka: ['avatar', 'yarn color'],
    body: ['The ball of yarn in the top right of each screen. It is you: tap it for your profile, sign-in and its color.'],
    pic: 'ball',
    where: { href: '#/profile', label: 'your profile' },
    seen: { file: 'src/ui/camera-screen.jsx', text: 'Use for my yarn ball' },
    see: ['journal'],
  },
];

// Lower case, no accents, one space, and hyphens as spaces: "Semi-Solid" and "semi solid" are the same.
export function norm(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// What #/guide/ID opens. Ids share one name space: parts, how-tos and words.
export function guideTarget(arg, { parts = PARTS, howtos = HOWTOS, words = WORDS } = {}) {
  let id = '';
  try {
    id = decodeURIComponent(String(arg ?? ''));
  } catch {
    id = String(arg ?? '');
  }
  id = id.trim().toLowerCase();
  if (!id) return { kind: 'top', id: '' };
  if (parts.some((p) => p.id === id)) return { kind: 'part', id };
  if (howtos.some((h) => h.id === id)) return { kind: 'how', id };
  if (words.some((w) => w.id === id)) return { kind: 'word', id };
  return { kind: 'missing', id };
}

// The DOM id of a Guide target.
export const domId = (id) => 'g-' + id;

// Search the words. Best first: the word itself, then the start of the word, then another name, then the text.
export function filterWords(words, q) {
  const n = norm(q);
  if (!n) return [...words];
  const scored = [];
  for (const w of words) {
    const name = norm(w.word);
    const akas = (w.aka || []).map(norm);
    let s = -1;
    if (name === n) s = 0;
    else if (name.startsWith(n)) s = 1;
    else if (akas.some((a) => a === n || a.startsWith(n))) s = 2;
    else if (name.includes(n) || akas.some((a) => a.includes(n))) s = 3;
    else if (norm((w.body || []).join(' ')).includes(n)) s = 4;
    if (s >= 0) scored.push([s, w]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].word.localeCompare(b[1].word)).map((x) => x[1]);
}

// Words A to Z in groups by their first letter: [{ letter: 'B', words: [...] }].
export function groupWords(words) {
  const by = new Map();
  for (const w of [...words].sort((a, b) => a.word.localeCompare(b.word))) {
    const l = norm(w.word).charAt(0).toUpperCase() || '#';
    if (!by.has(l)) by.set(l, []);
    by.get(l).push(w);
  }
  return [...by.entries()].map(([letter, ws]) => ({ letter, words: ws }));
}

// Split a text into plain parts and links to words. Each word links once (the first time),
// longer names first, only whole words, case does not matter. `used` is a Set of word ids that are already linked.
export function linkWords(text, words, used = new Set()) {
  const t = String(text ?? '');
  const names = [];
  // Only the word and its plural: other names such as "off" or "yarn" are too common to link.
  for (const w of words) for (const n of [w.word, w.word + 's']) names.push({ id: w.id, n: n.toLowerCase() });
  names.sort((a, b) => b.n.length - a.n.length);
  const low = t.toLowerCase();
  const hits = [];
  for (const { id, n } of names) {
    if (used.has(id)) continue;
    let from = 0;
    while (from <= low.length) {
      const at = low.indexOf(n, from);
      if (at < 0) break;
      const end = at + n.length;
      const okL = at === 0 || !/[a-z0-9]/.test(low[at - 1]);
      const okR = end === low.length || !/[a-z0-9]/.test(low[end]);
      const free = hits.every((h) => end <= h.at || at >= h.end);
      if (okL && okR && free) {
        hits.push({ id, at, end });
        used.add(id);
        break;
      }
      from = at + 1;
    }
  }
  hits.sort((a, b) => a.at - b.at);
  const out = [];
  let i = 0;
  for (const h of hits) {
    if (h.at > i) out.push({ text: t.slice(i, h.at) });
    out.push({ text: t.slice(h.at, h.end), word: h.id });
    i = h.end;
  }
  if (i < t.length) out.push({ text: t.slice(i) });
  return out;
}

// All the names that a help (?) button already explains: the EXPLAIN titles and the HELP_TOPICS names.
export function helpNames(explain, topics = HELP_TOPICS) {
  const s = new Set();
  for (const [k, e] of Object.entries(explain)) {
    s.add(norm(e.title));
    for (const n of topics[k] || []) s.add(norm(n));
  }
  return s;
}

// Every rule of the Guide data. Returns a list of problems (empty when all is well).
export function checkGuide({ parts = PARTS, howtos = HOWTOS, words = WORDS, explain, topics = HELP_TOPICS, routes, pics = null, clips = null }) {
  const bad = [];
  const ids = new Set();
  const add = (id, what) => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) bad.push(`${what} id "${id}" is not lower-case words with hyphens`);
    if (ids.has(id)) bad.push(`duplicate id "${id}"`);
    ids.add(id);
  };
  for (const p of parts) add(p.id, 'part');
  const wordIds = new Set(words.map((w) => w.id));
  const helpKeys = new Set(Object.keys(topics));
  const routeOk = (href) => {
    const m = /^#\/([a-z]*)/.exec(href || '');
    return !!m && routes.includes(m[1] || 'camera');
  };
  for (const h of howtos) {
    add(h.id, 'how-to');
    if (!h.id.startsWith('how-')) bad.push(`how-to "${h.id}" must start with how-`);
    if (!h.pic || (!h.pic.clip && !h.pic.diagram)) bad.push(`how-to "${h.id}" has no picture`);
    if (pics && h.pic && h.pic.diagram && !pics.includes(h.pic.diagram)) bad.push(`how-to "${h.id}" diagram "${h.pic.diagram}" is not drawn`);
    if (clips && h.pic && h.pic.clip && !clips.includes(h.pic.clip)) bad.push(`how-to "${h.id}" clip "${h.pic.clip}" is missing`);
    if (!h.alt) bad.push(`how-to "${h.id}" has no picture text`);
    if (!h.steps || h.steps.length < 2 || h.steps.length > 4) bad.push(`how-to "${h.id}" needs 2 to 4 steps`);
    if (!h.open || !routeOk(h.open.href)) bad.push(`how-to "${h.id}" opens an unknown screen`);
    for (const w of h.words || []) if (!wordIds.has(w)) bad.push(`how-to "${h.id}" uses unknown word "${w}"`);
    if (h.help && !helpKeys.has(h.help.topic)) bad.push(`how-to "${h.id}" points to unknown help topic "${h.help.topic}"`);
  }
  const help = helpNames(explain, topics);
  for (const w of words) {
    add(w.id, 'word');
    if (w.id.startsWith('how-')) bad.push(`word "${w.id}" must not start with how-`);
    if (!w.body || w.body.length < 1 || w.body.length > 2) bad.push(`word "${w.id}" needs 1 or 2 sentences of text`);
    if (!w.pic) bad.push(`word "${w.id}" has no picture`);
    if (pics && w.pic && !pics.includes(w.pic)) bad.push(`word "${w.id}" picture "${w.pic}" is not drawn`);
    if (!w.where || !routeOk(w.where.href)) bad.push(`word "${w.id}" links to an unknown screen`);
    if (!w.seen || !w.seen.file || !w.seen.text) bad.push(`word "${w.id}" does not say where the UI shows it`);
    for (const r of w.see || []) if (!wordIds.has(r) || r === w.id) bad.push(`word "${w.id}" sees bad word "${r}"`);
    for (const n of [w.word, ...(w.aka || [])]) if (help.has(norm(n))) bad.push(`word "${w.id}" repeats the help topic "${n}"`);
  }
  for (const k of Object.keys(explain)) if (!helpKeys.has(k)) bad.push(`help topic "${k}" of src/explain.js is not in HELP_TOPICS`);
  return bad;
}
