// A photo that waited in memory is stored now: its color, batch or yarn gets it.
export function createPhotoActions({ cur, setJournal, setBatches, setYarn, backupLater }) {
  const lists = { journal: ['journal', setJournal], batch: ['batches', setBatches], yarn: ['yarn', setYarn] };
  // kind and fields: as src/keep.js gives them.
  return function photoStored(id, kind, fields) {
    const [name, set] = lists[kind];
    if (!cur.current[name].some((x) => x.id === id)) return; // the user removed it
    set(cur.current[name].map((x) => (x.id === id ? { ...x, ...fields } : x)));
    if (kind !== 'yarn') backupLater(); // yarn photos stay on this phone
  };
}
