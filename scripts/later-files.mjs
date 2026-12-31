// The files that only one lazy part of the app needs (the yarn preview): the service worker brings them with their
// first use. js: { path: text } of the build. entry: the first file. part: matches the file of the lazy part.
export function laterFiles(js, entry, part) {
  const base = (f) => f.split('/').at(-1);
  const paths = Object.keys(js);
  const from = (start) => {
    const seen = new Set();
    const go = (f) => {
      if (seen.has(f) || (part.test(f) && f !== start)) return;
      seen.add(f);
      paths.filter((p) => p !== f && js[f].includes(`/${base(p)}`)).forEach(go);
    };
    go(start);
    return seen;
  };
  const first = from(entry);
  return paths.filter((p) => part.test(p)).flatMap((p) => [...from(p)]).filter((p, i, all) => !first.has(p) && all.indexOf(p) === i).sort();
}
