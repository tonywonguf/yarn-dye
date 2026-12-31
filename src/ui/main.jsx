// The app: the lists on this phone, the choice of the screen, and what each screen gets.
// The jobs are in their own files: use-*.js (route, account, backup, work, messages) and src/actions (each change of their lists).
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import './tokens.css';
import './app.css';
import { createBinActions } from '../actions/bins.js';
import { createColorActions } from '../actions/colors.js';
import { createEntryActions } from '../actions/entries.js';
import { createMixActions } from '../actions/mix.js';
import { createPhotoActions } from '../actions/photos.js';
import { createSaves } from '../actions/save.js';
import { keptEntry, pickState, savesItself } from '../kept.js';
import { createShelfActions } from '../actions/shelf.js';
import { createData } from '../data.js';
import { uniqueColors, pushRecent } from '../ink.js';
import { isSynced } from '../journal-words.js';
import { linkFor, matchColor } from '../match.js';
import { byId, labOfHex } from '../owncolor.js';
import { recipeTarget } from '../recipe-target.js';
import { watchSoft } from '../soft.js';
import { screenChange } from '../vt.js';
import { parseRoute } from '../route.js';
import { calm, track } from '../update.js';
import { MeButton } from './avatar.jsx';
import { CameraScreen } from './camera-screen.jsx';
import { Boil, Toast } from './components.jsx';
import { NamingSheet } from './naming-sheet.jsx';
import { NavBar } from './nav-bar.jsx';
import { nav } from './nav.js';
import { AddDyeScreen, ColorPage, GuideScreen, JournalScreen, load, loadScreen, MyColorsScreen, PhotoSheet, ProfileScreen, RecipeScreen, ShelfScreen, YarnForm, YarnShelf } from './parts.jsx';
import { idle, loadServices, media, ops, photos, store } from './services.js';
import { useAccount } from './use-account.js';
import { useBackup } from './use-backup.js';
import { useLostPhoto } from './use-lost-photo.js';
import { useMessages } from './use-messages.js';
import { kept } from './use-place.js';
import { useRoute } from './use-route.js';
import { useUpdate } from './use-update.js';
import { useWork } from './use-work.js';

function App() {
  const { route, routeRef, readRoute } = useRoute();
  // Every list on this phone, with its saves, change times, Undo and sync answers (src/data.js).
  const [, redraw] = useState(0);
  const dataRef = useRef(null);
  if (!dataRef.current) dataRef.current = createData({ store, onChange: () => redraw((n) => n + 1), onLocal: () => account.later(), onFull: (local) => notSaved(local) });
  const data = dataRef.current;
  const cur = useRef(data.cur); // the lists of now, for async code
  const { shelf, journal, folders, yarn, colors, recipes, batches, profile, settings } = data.cur;
  // What the name sheet asks for (src/ui/naming-sheet.jsx), or null.
  const [naming, setNaming] = useState(null);
  // The photo that the phone did not store (src/ui/photo-sheet.jsx), or null.
  const [lost, setLost] = useState(null);
  const [ui, setUiState] = useState(() => store.loadUi());
  const [color, setColor] = useState(null);
  const [camMode, setCamMode] = useState('idle');
  const [storage, setStorage] = useState(null);
  const { toast, setToast, notSaved } = useMessages(() => exportZip());
  // True while a save runs, so a second tap does not save again.
  const saving = useRef(false);
  // "sample a color" on an empty or open bin mix: the next save goes into that bin and its mix.
  const mixTarget = useRef(null);
  const [mixPending, setMixPending] = useState(false);
  const setMixTarget = (t) => {
    mixTarget.current = t;
    setMixPending(!!t);
  };
  const go = (hash, replace = false) => nav.go(hash, replace);
  // A mix sample ends when the user leaves the camera and the recipe without saving.
  useEffect(() => {
    if (mixTarget.current && route.name !== 'camera' && route.name !== 'recipe') setMixTarget(null);
  }, [route.name]);
  // Each setter gives back the Undo of its own change.
  const [setShelf, setJournal, setFolders, setYarn, setColors, setRecipes, setBatches] = ['shelf', 'journal', 'folder', 'yarn', 'color', 'recipe', 'batch'].map((kind) => (list) => data.put(kind, list));
  const { setProfile } = data;
  const setDefaults = (st) => {
    data.setDefaults(st);
    setWork(cur.current.settings);
  };
  const setUi = (u) => {
    setUiState(u);
    store.saveUi(u);
  };

  // Both hooks call each other only later, in an event or a timer: the backup asks for a sync before it removes a photo.
  const backup = useBackup({ cur, setProfile, setToast, syncNow: () => account.syncNow(), canRemove: () => account.synced() });
  const account = useAccount({ data, cur, setToast, setUi, routeRef, readRoute, onDefaults: () => setWork(cur.current.settings), backup });
  const [work, setWork] = useWork({ route, journal, cur, color });
  // Storage numbers for the profile page.
  useEffect(() => {
    if (route.name !== 'profile') return;
    Promise.all([media.usage(), navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : null])
      .then(([u, persisted]) => setStorage({ ...u, persisted }))
      .catch(() => setStorage({ bytes: 0, photos: 0, crops: 0, persisted: null }));
  }, [route.name, journal]);

  const { recipeColor, entryId } = recipeTarget({ route, color, journal, colors });
  // Is the pick on the camera one of their colors? (src/match.js)
  const match = color && route.name === 'camera' ? matchColor(labOfHex(color.hex), colors) : null;
  // The color of theirs that a save links to, on the sheet and on the recipe card.
  const link = route.name === 'recipe' && recipeColor && recipeColor.own ? recipeColor.own : linkFor(route.name === 'recipe' ? recipeColor : color, colors);

  const lostPhoto = useLostPhoto({ lost, setLost, setToast, photoStored: createPhotoActions({ cur, setJournal, setBatches, setYarn, backupLater: backup.later }) });
  // What every change of their lists needs (src/actions). tell: the message after a save with a photo. math: the recipe math, which loads with its first use.
  const app = { cur, nav, go, setToast, setShelf, setJournal, setFolders, setYarn, setColors, setRecipes, setBatches, media, work, saving, tell: lostPhoto.tell, keepPhoto: photos.keepPhoto, keepYarn: photos.keepYarn, math: () => load('result'), backupLater: backup.later, loadUi: store.loadUi, setUi };
  const { save, keepPick, saveBatch, saveColorway } = createSaves(app, { route, color, setColor, recipeColor, mixTarget, setMixTarget });
  const { del, moveTo, moveToNew, setNote, setName, setMix, follow, unlink } = createEntryActions(app, { entryId });
  const colorActions = createColorActions(app, { setNaming });
  const folderActions = { ...createBinActions(app), moveEntry: moveTo, moveToNew, mix: createMixActions(app, { setMixTarget }) };
  const { removeDye, addDye, setDyeRole, saveYarn, leftYarn, deleteYarn, markDyed } = createShelfActions(app, { onForm: route.name === 'yarn' });
  // Share card, export and import load their code (zip, swatch card) only when used.
  const opsCtx = () => ({ media, cur: cur.current, work, setToast, setFolders, setJournal, setShelf, setYarn, setColors, setRecipes, setBatches, setStorage, backupLater: backup.later });
  const share = (entry, r, view) => track(ops().then((m) => m.share(opsCtx(), entry, r, view)));
  const exportZip = () => track(ops().then((m) => m.exportZip(opsCtx())));
  const importZip = (f) => track(ops().then((m) => m.importZip(opsCtx(), f)));
  // What a new version of the app would take away (src/update.js): the open screen or camera, a message with its Undo, a save, a bin that waits for a sample.
  useUpdate(() => !calm(route), () => (route.name === 'camera' && camMode !== 'idle') || !!toast || saving.current || mixPending);

  const me = <MeButton acct={account.acct} profile={profile} />;
  const picking = route.name === 'camera' && route.params.get('pick') === 'avatar';
  // Batch mode: the camera from "Log a batch" on the page of a color.
  const batchOf = route.name === 'camera' && !picking && route.params.get('batch') ? byId(colors, route.params.get('batch')) : null;
  const batchBase = route.params.get('y') || '';
  const batch = batchOf && { color: batchOf, baseKey: batchBase, yarn: yarn.find((y) => y.id === batchBase) || null };
  const usePicked = () => {
    const p = cur.current.profile;
    setProfile({ ...p, color: color.hex, colorSet: true, recent: pushRecent(p.recent, color.hex) });
    screenChange().then(() => setColor(null)); // not before: the camera got short for one frame
    nav.done('#/profile');
    setToast({ text: `Your yarn ball is now ${color.hex}`, ms: 2500 });
  };
  const closeToast = () => setToast(null);
  // The recipe card shows the message of its own save in its own place. On another screen it is at the bottom.
  // One message at a time: the place that does not have the message draws nothing, also not a message that goes.
  const onCard = !!(toast && toast.onCard) && route.name === 'recipe' && savesItself(recipeColor, entryId) && toast.onCard === pickState(recipeColor);
  let screen;
  if (route.name === 'recipe' && recipeColor) {
    screen = <RecipeScreen colors={colors} recipes={recipes} onKeepRecipe={colorActions.keepRecipe} onName={colorActions.nameEntry} color={recipeColor} link={link} settings={work} setSettings={setWork} shelf={shelf} yarn={yarn} onDyed={markDyed} journal={journal} onSave={save} onUnsave={(id) => del(id, true)} onDelete={del} entryId={entryId} ui={ui} setUi={setUi} me={me} media={media} folders={folders} onMove={moveTo} onMoveNew={moveToNew} onNote={setNote} onMix={setMix} onShare={share} onColorway={(r, name, saved) => saveColorway(r, name, link && link.id, saved)} fresh={mixPending} onKeepPick={keepPick} onFollow={follow} onUnlink={unlink} message={onCard || !toast ? toast : false} onMessageEnd={closeToast} />;
  } else if (route.name === 'journal' && route.arg === 'colors') {
    screen = <MyColorsScreen colors={colors} journal={journal} batches={batches} folders={folders} me={me} />;
  } else if (route.name === 'color') {
    screen = <ColorPage key={route.arg} id={route.arg} colors={colors} journal={journal} recipes={recipes} batches={batches} yarn={yarn} folders={folders} media={media} me={me} actions={colorActions} settings={work} shelf={shelf} />;
  } else if (route.name === 'journal') {
    screen = <JournalScreen synced={isSynced(account.acct, profile, account.syncState)} colors={colors} journal={journal} folders={folders} folderId={route.params.get('f')} media={media} me={me} actions={folderActions} recipes={recipes} work={work} shelf={shelf} />;
  } else if (route.name === 'shelf' && route.arg === 'yarn') {
    screen = <YarnShelf yarn={yarn} media={media} onRemove={deleteYarn} me={me} />;
  } else if (route.name === 'shelf') {
    screen = <ShelfScreen shelf={shelf} onRemove={removeDye} onRole={setDyeRole} me={me} />;
  } else if (route.name === 'yarn') {
    screen = <YarnForm key={route.arg} yarn={yarn} id={route.arg} media={media} onSave={saveYarn} onDelete={deleteYarn} onLeave={leftYarn} me={me} />;
  } else if (route.name === 'guide') {
    screen = <GuideScreen key="guide" me={me} arg={route.arg} />;
  } else if (route.name === 'add') {
    screen = <AddDyeScreen shelf={shelf} onAdd={addDye} me={me} />;
  } else if (route.name === 'profile') {
    screen = (
      <ProfileScreen
        quick={{
          journal: uniqueColors(journal.map((e) => e.hex), 6, profile.recent),
          shelf: uniqueColors(shelf.map((d) => d.hex), 6, profile.recent),
        }}
        acct={account.acct}
        profile={profile}
        setProfile={setProfile}
        settings={settings}
        setDefaults={setDefaults}
        sync={account.syncState}
        onSignIn={account.signIn}
        onSignOut={account.signOut}
        onDelete={account.deleteData}
        storage={storage}
        backup={backup.state}
        onBackup={backup.setOn}
        onAskWipe={backup.askWipe}
        onWipe={backup.wipe}
        onExport={exportZip}
        onImport={importZip}
      />
    );
  } else {
    screen = (
      <CameraScreen me={me} color={color} setColor={setColor} onMode={setCamMode} picking={picking} onPick={usePicked} batch={batch} onSaveBatch={saveBatch} settings={work} shelf={shelf} colors={colors} match={match} link={link} setNaming={setNaming} entry={color && keptEntry(color, color.hex, journal)} onRelink={(id, own) => (own ? colorActions.linkEntry(id, own) : unlink(id))} />
    );
  }
  return (
    <>
      <Boil />
      {screen}
      <NavBar route={route} camMode={camMode} />
      {!onCard && <Toast toast={toast} onClose={closeToast} />}
      <NamingSheet naming={naming} setNaming={setNaming} colors={colors} colorActions={colorActions} onEntryName={setName} />
      <PhotoSheet lost={lost} onClose={lostPhoto.onClose} onStored={lostPhoto.onStored} />
    </>
  );
}

// The first page of a new version (src/update.js) draws its screen at once, without a skeleton before it.
const draw = () => render(<App />, document.getElementById('app'));
if (kept) loadScreen(parseRoute(location.hash)).then(draw);
else draw();
watchSoft();
// After the first paint, fetch the other screens while the browser is idle (also for offline use), and the
// parts that a save, a sync and the export need: an update can take their files away while this page is open.
// It waits a moment after load, so on a slow network it does not compete with the first paint.
const early = () => {
  ['result', 'screens', 'journal', 'yarn', 'profile', 'colors', 'guide', 'photo'].forEach((k) => load(k).catch(() => {}));
  loadServices();
};
addEventListener('load', () => setTimeout(() => idle(early), 1200));
