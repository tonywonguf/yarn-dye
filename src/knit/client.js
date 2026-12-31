// The page's side of the worker (src/knit/worker.js): it asks, and gets a promise of the answer.
export function createClient(url = new URL('./knit-worker.js', document.baseURI)) {
  const waits = new Map();
  let worker = null;
  let stopped = null; // why it does not run: its file did not come, or this phone cannot start one
  let n = 0;
  const wait = (k) => new Promise((yes, no) => (stopped ? no(stopped) : waits.set(k, { yes, no })));
  const hairs = wait(0);
  hairs.catch(() => {}); // the lists say it to their
  const stop = (why) => {
    stopped = new Error(why || 'the worker stopped');
    for (const w of waits.values()) w.no(stopped);
    waits.clear();
  };
  try {
    worker = new Worker(url, { type: 'module' });
    worker.onerror = (e) => stop(e.message);
    worker.onmessage = ({ data }) => {
      const w = waits.get(data.n);
      waits.delete(data.n);
      if (data.wrong) w?.no(new Error(data.wrong));
      else w?.yes(data.made);
    };
  } catch (e) {
    stop(e.message);
  }
  const send = (what) => {
    n += 1;
    if (!stopped) worker.postMessage({ n, ...what });
    return wait(n);
  };
  // ask(wish, have): the numbers of an item. menu(shelf): what the user can choose, with the yarns of their shelf. stopped(): it
  // gives no more answers, so the next opening needs a new one.
  return { ask: (wish, have) => send({ wish, have }), menu: (shelf) => send({ shelf }), hairs, stopped: () => !!stopped, free: () => worker?.terminate() };
}
