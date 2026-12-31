// Run a generator in small time slices between frames, so heavy checks never block a tap.
// Returns a cancel function. onDone gets the generator's return value.
export function runSliced(gen, onDone, budgetMs = 6, now = () => performance.now(), later = (f) => setTimeout(f, 0)) {
  let live = true;
  const tick = () => {
    if (!live) return;
    const end = now() + budgetMs;
    for (;;) {
      const r = gen.next();
      if (r.done) {
        live = false;
        onDone(r.value);
        return;
      }
      if (now() >= end) break;
    }
    later(tick);
  };
  later(tick);
  return () => (live = false);
}
