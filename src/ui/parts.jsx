// The parts that load later: one chunk for each screen, a skeleton while it loads, and "Try again".
import { h } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { mend } from './use-update.js';

// Code splitting: the camera screen ships in the first load. Every other screen is its own chunk,
// fetched on first use and prefetched when the browser is idle after the first paint.
const chunks = {
  screens: () => import('./screens.jsx'),
  journal: () => import('./journal.jsx'),
  yarn: () => import('./yarn.jsx'),
  profile: () => import('./profile.jsx'),
  colors: () => import('./colors.jsx'),
  // The result sheet and the recipe math load when the first color is picked (or at idle).
  result: () => import('./result.jsx'),
  // The Guide: only from the profile.
  guide: () => import('./guide.jsx'),
  // The sheet of a photo that the phone did not store.
  photo: () => import('./photo-sheet.jsx'),
};
const loaded = {};
// A failed import is forgotten, so the next use (or the next idle prefetch) tries again.
export const load = (k) =>
  (loaded[k] ||= chunks[k]().then(
    (m) => (loaded[k + ':m'] = m),
    (e) => {
      delete loaded[k];
      throw e;
    },
  ));
// The code of the screen of a route. The first drawing of a new version waits for it (main.jsx).
export function loadScreen({ name, arg }) {
  const k = name === 'journal' && arg === 'colors' ? 'colors' : { journal: 'journal', color: 'colors', shelf: arg === 'yarn' ? 'yarn' : 'screens', profile: 'profile', guide: 'guide' }[name];
  return k ? load(k).catch(() => {}) : Promise.resolve();
}
// The module of a part, or null until it is in. failed: it did not load, and again() tries one more time. An update can
// take the files of this version away. Then the page loads the new version, but not when something of theirs is only in
// memory (src/update.js mend). whole: the part is the open screen.
function usePart(chunk, when = true, whole = false) {
  const m = loaded[chunk + ':m'];
  const [failed, setFailed] = useState(false);
  const [n, tick] = useState(0);
  useEffect(() => {
    if (!m && when) load(chunk).then(() => tick((x) => x + 1), () => mend(whole).then((went) => went || setFailed(true)));
  }, [m, when, n]);
  const again = () => {
    setFailed(false);
    tick((x) => x + 1);
  };
  return { m, failed: failed && !m, again };
}
const Again = ({ as: Tag = 'section', class: cls, again }) => (
  <Tag class={cls}>
    <p role="alert">This part of the app did not load. Your colors are safe on this phone.</p>
    <button type="button" class="btn primary block" onClick={again}>
      Try again
    </button>
  </Tag>
);
function lazy(chunk, name) {
  return function Lazy(props) {
    const { m, failed, again } = usePart(chunk, true, true);
    if (m) return h(m[name], props);
    if (failed) return <Again as="main" class="screen" again={again} />;
    return (
      <main class="screen" aria-busy="true">
        <div class="skel hdr-skel" />
        <div class="skel" />
        <div class="skel" />
      </main>
    );
  };
}
// Until the recipe math is in, the sheet keeps its place with a short skeleton.
export function ResultSheet(props) {
  const { m, failed, again } = usePart('result');
  if (m) return h(m.ResultSheet, props);
  if (failed) return <Again class="sheet" again={again} />;
  return (
    <section class="sheet" aria-busy="true" aria-label="Sampled color">
      <div class="skel" style="min-height:56px" />
      <div class="skel" />
    </section>
  );
}
export const RecipeScreen = lazy('screens', 'RecipeScreen');
export const ShelfScreen = lazy('screens', 'ShelfScreen');
export const AddDyeScreen = lazy('screens', 'AddDyeScreen');
export const YarnShelf = lazy('yarn', 'YarnShelf');
export const YarnForm = lazy('yarn', 'YarnForm');
export const JournalScreen = lazy('journal', 'JournalScreen');
export const ProfileScreen = lazy('profile', 'ProfileScreen');
export const MyColorsScreen = lazy('colors', 'MyColorsScreen');
export const ColorPage = lazy('colors', 'ColorPage');
export const BatchSheet = lazy('colors', 'BatchSheet');
export const GuideScreen = lazy('guide', 'GuideScreen');
// These sheets load with their first use; until then nothing shows.
export function ColorNameSheet(props) {
  const { m } = usePart('colors', props.open);
  return m ? h(m.ColorNameSheet, props) : null;
}
export function PhotoSheet(props) {
  const { m } = usePart('photo', !!props.lost);
  return m ? h(m.PhotoSheet, props) : null;
}
