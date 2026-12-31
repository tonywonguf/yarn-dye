// The recipe card: the dyes for one color on their yarn, and what the user can do with a color that the user saved.
import { useEffect, useRef, useState } from 'preact/hooks';
import { deltaEHex } from '../color.js';
import { viewOf } from '../owncolor.js';
import { pct, deg, dec1, deWords } from '../format.js';
import { showDyeMethod, stepDepth } from '../dye-steps.js';
import { metaOpenAtStart } from '../store.js';
import { useExplain } from './explain-sheet.jsx';
import { Btn, Icon, Sketch, Swatch, ScreenHeader, Toast } from './components.jsx';
import { More } from './kit.jsx';
import { NameSheet } from './name-sheet.jsx';
import { busyOf, useBusy } from './use-busy.js';
import { useMix } from './use-mix.js';
import { useWide } from './use-wide.js';
import { RecipeHero } from './recipe-hero.jsx';
import { DyePot, DyeSteps, PotMore } from './recipe-pot.jsx';
import { Field } from './text-fields.jsx';
import { useSelfSave } from './use-self-save.js';
import { usePlace } from './use-place.js';
import { YarnSteps } from './yarn-steps.jsx';
import { RefPhoto } from './ref-photo.jsx';
import { backTo } from './nav.js';
import { recipeParent } from '../navlog.js';
import { ColorwayCard } from './colorway.jsx';
import { partPlans } from '../partplans.js';
import { colorwayOf, isSolid, MAX_DOS } from '../colorway.js';
import { useRecipe } from './result.jsx';
import { recipeFor } from '../recipes.js';
import { SeeKnitted } from './see-knitted.jsx';
import { BaseRecipe, FiberWarnings, YarnPick } from './recipe-yarn.jsx';
import { Swap } from './swap.jsx';

// From this ΔE on, the card says to dye a test skein first.
const SURE_DE = 5;
const verdict = (dE) => `${deWords(dE)}${dE >= SURE_DE}`;
// Where the color on the card came from, for its tag.
const FROM = { photo: 'from a photo', typed: 'a typed color' };
const fromWords = (color) => FROM[color.source] || null;

export function RecipeScreen({ color, link = null, settings, setSettings: setWork, shelf, yarn = [], onDyed, journal, onSave, onUnsave, onDelete, entryId, ui, setUi, me, media, folders, onMove, onMoveNew, onNote, onShare, onColorway, colors = [], onName, recipes = [], onKeepRecipe, onMix, fresh = false, onKeepPick, onFollow, onUnlink, message = null, onMessageEnd }) {
  // fresh: a sample for a bin mix is open, so a saved entry with the same hex is not this color.
  // held: the user removed the entry or made a colorway, so another screen comes. The card keeps its entry (or none) until
  // that screen is there (src/actions/entries.js del, save.js saveColorway).
  const held = useRef(null);
  // left: the entry that the user took out of the journal on this card. Another entry with the same hex does not take its
  // place, and Undo gives it back.
  const left = useRef(null);
  const out = left.current && left.current.hex === color.hex && left.current.id;
  const { photo, entry: own1, state: kept1, setSettings, useSave } = useSelfSave({ color, entryId, journal, setWork, onFollow });
  const saved0 = (entryId && journal.find((e) => e.id === entryId)) || (held.current ? held.current.entry : !fresh && (own1 || journal.find((e) => (out ? e.id === out : e.hex === color.hex))));
  const takeOut = (remove) => {
    left.current = saved0;
    remove(saved0.id);
  };
  const save = () => {
    left.current = null;
    onSave(r, link && link.id);
  };
  // Color on this card: a linked solid entry, or a color page link (?c=ID). Plan section 5.
  const own = (saved0 && viewOf(saved0, colors).color) || color.own || null;
  const baseKey = own && settings.yarnId ? settings.yarnId : null;
  const [k, setK] = useState({});
  const [copied, setCopied] = useState(null); // the recipe the user copied from, for the uptake line
  // The factors follow the color and the yarn. The depth comes with the card (use-work.js withRecipe);
  // when the user picks another yarn here, it comes from the recipe for that yarn, and so does the mix.
  const first = useRef(true);
  useEffect(() => {
    if (!own) return;
    const rf = recipeFor(own.id, baseKey, recipes, settings);
    setK(rf.k);
    setCopied(null);
    if (first.current) first.current = false;
    else if (rf.stored) setSettings({ ...settings, dosPct: rf.dos, jars: undefined });
  }, [own && own.id, baseKey]);
  const kept = baseKey ? recipeFor(own.id, baseKey, recipes).jars : null;
  const [pick, setPick] = useMix({ settings, setSettings, kept, saved: saved0, entryId, onMix });
  // r.jars and r.predicted are the mix in use (src/mix.js chooseMix). Everything on the card reads it there.
  const r = useRecipe(color.hex, { ...settings, ...(baseKey && { k }), jars: pick }, shelf);
  const [explain, explainSheet] = useExplain();
  const [making, setMaking] = useState(false); // the name sheet of a new colorway
  const [busy, run] = useBusy();
  const checks = useState({}); // the dyes that the user checked: key -> { grams (at that moment), name }. New grams clear the check.
  const wide = useWide();
  const method = showDyeMethod(); // the water, the acid and the dye steps: off (src/dye-steps.js)
  const c = r.rec;
  const i = r.info;
  const saved = saved0;
  useSave(() => onKeepPick(r, link && link.id));
  const [moreOpen, setMoreOpen] = usePlace('more', false); // comes back with the card
  // The save button stays for a typed color and a link. A photo card has it only after its own save is gone.
  const offered = useRef(false);
  if (kept1 && kept1.done && !saved) offered.current = true;
  const offer = kept1 || photo ? offered.current : !(entryId && saved);
  const set = (k) => (n) => setSettings({ ...settings, [k]: n });
  const conf = color.conf;
  // What is wrong with the light: a card that opens before a save. The words stay after the save, until the user leaves.
  const told = useRef(null);
  if (conf && (!saved || photo)) told.current = conf;
  // The name the user sees: their saved color for a linked solid, their colorway name, or the generic name.
  const view = saved ? viewOf(saved, colors) : null;
  // Before a save too: a save links the entry to this color, so the line about it does not come with the save.
  const theirs = view ? view.color : link;
  const shownName = view && (view.color || saved.own) ? view.name : !saved && link ? link.name : r.name.name;
  const meta = [
    ['hex', 'HEX', i.hex],
    ['rgb', 'RGB', i.rgb.join(' · ')],
    ['hsl', 'HSL', `${deg(i.hsl[0])} · ${pct(i.hsl[1])} · ${pct(i.hsl[2])}`],
    ['hsv', 'HSV', `${deg(i.hsv[0])} · ${pct(i.hsv[1])} · ${pct(i.hsv[2])}`],
    ['cmyk', 'CMYK', i.cmyk.map((v) => Math.round(v * 100)).join(' · ')],
    ['lab', 'LAB', i.lab.map(dec1).join(' · ')],
    ['lch', 'LCH', `${dec1(i.lch[0])} · ${dec1(i.lch[1])} · ${deg(i.lch[2])}`],
    ['name', 'NEAREST NAME', `${r.name.name} · ${deWords(r.name.dE)}`],
  ];
  // Save to journal, where the card does not save itself. On a phone it stays above the tab bar; on a wide screen it
  // is under the color.
  const saveBar = offer && (
    <div class="save-bar">
      <Btn kind="primary" type="button" class="big block" aria-pressed={saved ? 'true' : 'false'} onClick={() => (saved ? takeOut(onUnsave) : save())}>
        {Icon.save(!!saved)} {saved ? 'Saved, tap to unsave' : 'Save to journal'}
      </Btn>
    </div>
  );
  // What the preview shows: their colorway with its parts, or this one color.
  const cw = saved && !isSolid(colorwayOf(saved)) ? colorwayOf(saved) : null;
  const what = () => (cw ? { entry: saved, plans: partPlans(saved, colors, recipes, settings), shelf } : { hex: color.hex, settings: { ...settings, ...(baseKey && { k }), jars: pick }, shelf });
  const actions = (
    <div class="card-actions">
      <SeeKnitted name={shownName} what={what} yarn={yarn} yarnId={settings.yarnId} colors={colors} />
      <Btn type="button" seed="colorway" aria-haspopup="dialog" onClick={() => setMaking(true)}>
        {Icon.bag()} Make a colorway
      </Btn>
      <Btn type="button" seed="share" aria-busy={busyOf(busy, 'share')} onClick={() => run('share', () => onShare(saved || { id: 'unsaved', name: shownName, hex: color.hex, settings }, r, view))}>
        Share card
      </Btn>
    </div>
  );
  return (
    <main class={method ? 'screen wide recipe' : 'screen wide recipe no-method'}>
      <ScreenHeader back={backTo(recipeParent(new URLSearchParams(location.hash.split('?')[1] || ''), journal, folders), { folders, seed: 'back' })} title="recipe card" avatar={me} />

      <div class="rc-col rc-look" data-soft>
        <RecipeHero hex={color.hex} name={shownName} own={theirs} from={fromWords(color)} conf={conf} />
        {conf && conf === told.current && conf.reasons.length > 0 && <p class="warn-text">{conf.reasons.join(' ')}</p>}
        <div class="fields">
          <Field id="yarn" label="Yarn" unit="g" maxLength={6} value={settings.yarnG} onChange={set('yarnG')} />
          {photo && (
            <div class="toast-place">
              {message !== false && <Toast toast={message} onClose={onMessageEnd} placed />}
            </div>
          )}
        </div>
        <FiberWarnings yarn={yarn} settings={settings} />
        {wide && saveBar}
      </div>

      <div class="rc-col rc-pot" data-soft>
        <DyePot r={r} hex={color.hex} settings={settings} onPick={setPick} checks={checks} />

        {r.jars.lines.length > 0 && (
          <Sketch class="card" seed="expect" radius="lg" data-testid="expect">
            <h2 class="sr-only">what to expect</h2>
            <div class="compare two-up">
              <figure>
                <Swatch hex={color.hex} size={56} seed="t" />
                <figcaption>wanted</figcaption>
              </figure>
              <figure>
                <Swatch hex={r.predicted} size={56} seed="p" fades />
                <figcaption>expected</figcaption>
              </figure>
              <Swap
                on={verdict(r.jars.dE)}
                items={r.jars.mixes.map((m) => ({
                  key: verdict(m.dE),
                  body: (on) => (
                    <p class="note">
                      <b class="ink" data-testid={on ? 'expect-word' : undefined}>{deWords(m.dE)}</b>
                      {m.dE >= SURE_DE && '. Dye a small test skein first.'}
                    </p>
                  ),
                }))}
              />
            </div>
          </Sketch>
        )}
      </div>

      <div class="rc-col rc-do" data-soft>
        {method && <DyeSteps hex={color.hex} />}
        {cw && (
          <ColorwayCard key={saved.id} cw={cw} plans={partPlans(saved, colors, recipes, settings)} settings={settings} shelf={shelf} explain={explain} />
        )}

        <More id="recipe-more" label="more" start={moreOpen} onToggle={setMoreOpen} soft>
          {theirs && (
            <p class="note own-of" data-testid="own-note">
              <span>
                your color · <a href={`#/color/${theirs.id}`}>open its page</a>
              </span>
              {color.pickHex && color.pickHex !== color.hex && (
                <span class="num">
                  this pick {color.pickHex}: {deWords(deltaEHex(color.pickHex, color.hex))}
                </span>
              )}
            </p>
          )}
          {kept1 && view && view.color && (
            <button type="button" class="link" onClick={() => onUnlink(saved.id)}>
              Not this color
            </button>
          )}
          {conf && (
            <button type="button" class={`link conf ${conf.level}`} aria-haspopup="dialog" onClick={() => explain('conf', conf.label)}>
              {conf.label}
            </button>
          )}
          <div class="fields">
            <Field id="dos" label="Depth of shade" unit="%" value={settings.dosPct} max={MAX_DOS} onChange={set('dosPct')} step={{ by: stepDepth, less: 'Lighter shade', more: 'Deeper shade' }} explain={{ label: 'What is depth of shade?', onClick: () => explain('dos', `${settings.dosPct}%`) }} />
          </div>
          <YarnSteps grams={settings.yarnG} onChange={set('yarnG')} explain={explain} />
          <YarnPick yarn={yarn} settings={settings} setSettings={setSettings} explain={explain} />
          <PotMore r={r} hex={color.hex} settings={settings} setSettings={setSettings} yarn={yarn} onDyed={onDyed} onPick={setPick} explain={explain} />
          {own && onKeepRecipe && <BaseRecipe own={own} yarn={yarn} baseKey={baseKey} recipes={recipes} settings={settings} setSettings={setSettings} k={k} setK={setK} jars={r.jars.at > 0 ? pick : null} copied={copied} setCopied={setCopied} roles={c.channels.map((x) => x.role)} onKeep={onKeepRecipe} />}
          {r.jars.lines.length > 0 && (
            <button type="button" class="link" aria-haspopup="dialog" onClick={() => explain('de', `ΔE ${Math.round(r.jars.dE)} · ${deWords(r.jars.dE)}`)}>
              How sure is this?
            </button>
          )}
          {actions}
          {saved && onName && (
            <Btn type="button" seed="rename" aria-haspopup="dialog" onClick={() => onName(saved)} data-testid="recipe-rename">
              {Icon.quill()} {view.color ? 'Rename this color' : 'Name this color'}
            </Btn>
          )}
          {saved && <RefPhoto key={saved.id} entry={saved} name={shownName} cw={view.cw} media={media} folders={folders} onMove={(to) => onMove(saved.id, to)} onMoveNew={onMoveNew && ((name) => onMoveNew(saved.id, name))} onNote={(n) => onNote(saved.id, n)} />}
          <More id="meta-grid" class="meta-grid" label="color data" start={metaOpenAtStart(ui)} onToggle={(o) => setUi({ ...ui, metaOpen: o })} sub={(o) => (o ? 'tap a value to learn what it means' : 'HEX, RGB, HSL, CMYK, Lab and more')}>
            {meta.map(([key, k, v]) => (
              <Sketch as="button" type="button" class="meta-cell" seed={'m' + k} key={k} aria-haspopup="dialog" onClick={() => explain(key, v)}>
                <span class="k">{k}</span>
                <span class="v num" data-testid={'meta-' + k.toLowerCase().replace(' ', '-')}>{v}</span>
              </Sketch>
            ))}
          </More>
          {saved && (
            <button class="btn danger" onClick={() => (entryId && (held.current = { entry: saved }), takeOut(onDelete))}>
              Remove from journal
            </button>
          )}
        </More>
      </div>

      {!wide && saveBar}
      {explainSheet}
      {/* After the explainer: a closed sheet stays in the page, and the first one is the sheet in use. */}
      <NameSheet
        open={making}
        title="new colorway"
        fieldId="colorway-name"
        cta="Make colorway"
        placeholder="rainy socks"
        about={color.hex}
        onClose={() => setMaking(false)}
        onDone={(name) => {
          setMaking(false);
          held.current = { entry: saved };
          onColorway(r, name, saved || null);
        }}
      />
    </main>
  );
}
