// The inside of the "See it knitted" sheet: the item in their yarn, the lights, and the wanted color next to the mixed one.
// It has the choices and the words. The picture is in preview-stage.jsx, the engine in src/knit.
import { useEffect, useRef, useState } from 'preact/hooks';
import { deSentence, deWords } from '../format.js';
import { createClient } from '../knit/client.js';
import { LAMPS } from '../knit/light.js';
import { against, lookOf, skeinOf } from '../knit/wish.js';
import { Btn } from './components.jsx';
import { Chip } from './kit.jsx';
import { PreviewMore } from './preview-more.jsx';
import { Stage } from './preview-stage.jsx';

// The worker with the stitches. It starts when their finger touches the button, and it goes a minute after the sheet closed.
const STAY = 60000;
let client = null;
let leave = 0;
export function warm(shelf) {
  clearTimeout(leave);
  if (client?.stopped()) client = null; // its file did not come the last time
  client ||= createClient();
  client.lists = client.menu(shelf); // the user can have a new yarn since the last time
  client.lists.catch(() => {}); // the sheet says it when it is open
  return client;
}
function cool() {
  leave = setTimeout(() => {
    client?.free();
    client = null;
  }, STAY);
}

const USUAL = { yarn: 'merino-worsted', own: null };
const last = { item: 'swatch-knit', wool: USUAL.yarn, choice: {} }; // what the user chose the last time

// The one line under the item: what the user must know most, and no more.
function lineOf(look, yarn, lamp, compare) {
  if (yarn?.why) return yarn.why;
  if (look.none) return `No jar on your shelf makes ${look.parts.length > 1 ? 'each of these colors' : 'this color'}. You see the color you asked for.`;
  if (lamp !== 'daylight') return 'Lamp colors are an estimate. Nobody measured these dyes under each lamp.';
  if (look.parts.length > 1) return 'An estimate. Your gauge, your skein length and where you start move the colors.';
  if (compare) return 'An estimate. Dye a small test skein to be sure.';
  return look.dE < 5 ? 'An estimate from your recipe. Dye a small test skein to be sure.' : `An estimate from your recipe. ${deSentence(look.dE)}`;
}

function Pick({ label, value, groups, onPick, ...rest }) {
  const some = groups.some(([, list]) => list.length);
  return (
    <select class="role-select" aria-label={label} value={value} disabled={!some} onChange={(e) => onPick(e.currentTarget.value)} {...rest}>
      {groups.map(([name, list]) => {
        const all = list.map((x) => <option key={x.id} value={x.id}>{x.label}</option>);
        return name && list.length ? <optgroup label={name} key={name}>{all}</optgroup> : all;
      })}
    </select>
  );
}

export function Preview({ name, what, yarn, yarnId, colors, onCraft }) {
  const [look] = useState(() => lookOf(name, what));
  const [knit] = useState(() => warm(yarn));
  const [menu, setMenu] = useState(null);
  const [item, setItem] = useState(last.item);
  const [wool, setWool] = useState(yarnId ? `own-${yarnId}` : last.wool);
  const [choice, setChoice] = useState(last.choice);
  const [gauge, setGauge] = useState(null); // their own stitches in 10 cm
  const [facts, setFacts] = useState(null); // of the item on the screen: { runs, coarse, per10 }
  const [second, setSecond] = useState(''); // the color of the second yarn
  const [lamp, setLamp] = useState('daylight');
  const [gray, setGray] = useState(false);
  const [compare, setCompare] = useState(null); // null: not yet, so nobody made the wanted color
  const [rival, setRival] = useState(''); // another mix in the place of the wanted color
  const [wrong, setWrong] = useState(false);
  const player = useRef(null);
  useEffect(() => {
    let here = true;
    knit.lists.then((m) => here && setMenu(m), () => here && setWrong(true));
    return () => (here = false);
  }, []);
  const it = menu?.items.find((i) => i.id === item);
  const base = menu && (menu.yarns.find((y) => y.id === wool) || menu.yarns.find((y) => y.id === USUAL.yarn));
  Object.assign(last, { item, choice, wool: yarnId ? last.wool : wool });
  const pair = against(look, rival);
  const of = (which) => {
    const one = skeinOf(pair, base || { ...USUAL, yarn: wool }, which);
    return second && it?.slots.length > 1 ? [one, { ...one, style: 'solid', parts: [{ share: 100, color: second }] }] : [one];
  };
  // Yarn is only in the lists of the worker, so it waits for them. The first picture is there all the time.
  const known = !wrong && (menu || !wool.startsWith('own-'));
  const wish = known ? { item, choice: choice[item], stitch10: gauge || undefined, skeins: of('mix'), other: compare === null ? undefined : of('want') } : null;
  const pickItem = (id) => {
    setItem(id);
    setGauge(null);
    onCraft(menu.items.find((i) => i.id === id).craft);
  };
  const pickWool = (id) => {
    setWool(id);
    setGauge(null);
  };
  const pickRival = (id) => {
    setRival(id);
    setCompare(true);
  };
  // A yarn that takes no dye shows neither color. With no jar that fits, the item has the wanted one.
  const chips = base?.why ? [] : look.none === look.parts.length ? ['want'] : ['want', 'mix'];
  const mine = (yes) => (menu?.yarns || []).filter((y) => y.mine === yes);
  return (
    <div class="pv">
      <div class="pv-pick">
        <Pick label="Item" value={item} groups={[['', menu?.items || []]]} onPick={pickItem} data-testid="pv-item" />
        <Pick label="Yarn" value={base?.id} groups={[['your shelf', mine(true)], ['usual yarns', mine(false)]]} onPick={pickWool} data-testid="pv-yarn" />
      </div>
      <Stage knit={knit} item={item} wish={wish} look={compare ? pair : look} chips={chips} second={second} show={{ lamp, gray, compare: !!compare }} player={player} label={`${it?.label || 'Swatch'} in ${name}`} wrong={wrong} onWrong={() => setWrong(true)} onFacts={setFacts} onEnd={cool} />
      <div class="chips pv-lamps" role="group" aria-label="Light">
        {LAMPS.map((l) => (
          <Chip key={l.id} pressed={lamp === l.id} onClick={() => setLamp(l.id)}>
            {l.name}
          </Chip>
        ))}
      </div>
      <Btn type="button" seed="pv-compare" class="block" aria-pressed={compare ? 'true' : 'false'} onClick={() => setCompare(!compare)} disabled={look.none === look.parts.length} data-testid="pv-compare">
        {compare ? 'Stop comparing' : rival ? 'Compare the two mixes' : 'Compare wanted and mixed'}
      </Btn>
      <p class="note" data-testid="pv-line-text">
        {compare && <b class="ink">{rival ? 'The two mixes' : 'Wanted and mixed'}: {deWords(pair.dE)}. </b>}
        {lineOf(look, base, lamp, compare)}
      </p>
      <PreviewMore player={player} item={it} choice={choice[item]} onChoice={(c) => setChoice({ ...choice, [item]: { ...choice[item], ...c } })} gray={gray} onGray={setGray} per10={facts?.per10} onGauge={setGauge} second={second} onSecond={setSecond} colors={colors} others={look.others} rival={rival} onRival={pickRival} />
    </div>
  );
}
