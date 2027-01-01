// Share card, journal export and import. Loaded on first use, so the first load stays small.
import { drawSwatchCard } from './swatch-card.js';
import { buildExport, exportText, importText, mergeImport, parseImport } from '../archive.js';
import { readFiles, writeFiles } from '../media-files.js';
import { cleanJar, defaultShelf, saveFailed } from '../store.js';
import { cleanYarn } from '../yarn.js';
import { stockG } from '../format.js';
import { ROLE_SHORT } from './components.jsx';
import { jarName } from './result.jsx';
import { BRAND } from '../brand.js';
import { canShare, download, shareFile } from './save-file.js';


export async function share({ media, setToast }, entry, r, view = null) {
  const name = view ? view.name : entry.name;
  const hex = view ? view.hex : entry.hex;
  const t = await media.get('thumb:' + entry.id).catch(() => null);
  // Each dye of the recipe, also one with no jar on their shelf: without it, the color comes out wrong.
  const jars = new Map(r.jars.lines.map((l) => [l.role, jarName(l.jar)]));
  const lines = r.rec.channels.map((c) => `${ROLE_SHORT[c.role]}  ${jars.get(c.role) || `no ${c.role} jar yet`}: ${stockG(c.stockG)} stock`);
  const s = r.rec; // the grams above are for these numbers, also when the saved ones are different
  const blob = await drawSwatchCard({ hex, name, lines: lines.length ? lines : ['no dye'], settingsLine: `${s.yarnG} g yarn · ${s.dosPct}% depth · ${s.stockPct}% stock`, thumbBlob: t && t.blob, brand: BRAND.name });
  const file = new File([blob], `${name.replace(/[^\w-]+/g, '-').toLowerCase()}-${hex.slice(1)}.png`, { type: 'image/png' });
  if (canShare(file)) shareFile(file, name);
  else {
    download(file, file.name);
    setToast({ text: 'Swatch card saved as an image. Print it or send it.' });
  }
}
export async function exportZip({ media, cur, setToast }) {
  const { files, gone } = await readFiles(media);
  const zip = buildExport({ journal: cur.journal, folders: cur.folders, shelf: cur.shelf, yarn: cur.yarn, colors: cur.colors || [], recipes: cur.recipes || [], batches: cur.batches || [] }, files);
  download(new Blob([zip], { type: 'application/zip' }), `yarn-dye-journal-${new Date().toISOString().slice(0, 10)}.zip`);
  setToast({ text: exportText(cur.journal.length, files.length, gone), fail: gone !== 0 });
}
export async function importZip({ media, cur, setFolders, setJournal, setShelf, setYarn, setColors, setRecipes, setBatches, setToast, setStorage, backupLater }, f) {
  try {
    const { doc, files, damaged } = parseImport(new Uint8Array(await f.arrayBuffer()));
    const clean = (list, one) => (list || []).map(one).filter(Boolean);
    const { next, added, kept } = mergeImport(cur, { ...doc, shelf: clean(doc.shelf, cleanJar), yarn: clean(doc.yarn, cleanYarn) }, defaultShelf());
    if (next.folders) setFolders(next.folders);
    if (next.journal) setJournal(next.journal.sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || ''))));
    if (next.shelf) setShelf(next.shelf);
    if (next.yarn) setYarn(next.yarn);
    if (next.colors) setColors(next.colors);
    if (next.recipes) setRecipes(next.recipes);
    if (next.batches) setBatches(next.batches);
    // After the lists: a second tab that starts now deletes the photos that no color uses.
    const { images, lost, error } = await writeFiles(media, files);
    if (error) saveFailed('import photo', error);
    setToast({ text: importText(added, images, kept, lost, damaged), ms: 6000, fail: lost + damaged > 0 });
    setStorage(null);
    media.usage().then((u) => setStorage((s) => ({ ...u, persisted: s ? s.persisted : null }))).catch(() => {});
    backupLater();
  } catch (e) {
    setToast({ text: e.message || 'Could not read this file.', fail: true });
  }
}
