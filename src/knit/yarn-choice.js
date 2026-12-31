// The yarns that the user can choose in the preview: their own shelf first, then the usual ones. Each one is a yarn module
// (schema.js) with words about it.
import { fiberOf, fiberLabel, weightLabel, yarnTitle, YD_TO_M } from '../yarn.js';
import { blendText } from '../yarn-view.js';
import { gaugeOf } from './build.js';
import { blendFiber } from './look.js';

export const TAKES_MIN = 0.35; // with a smaller share of wool, silk or nylon, a dyed picture would not be true

// The size of a yarn for each weight class: radius in the fabric (cm), and the usual meters in 100 g.
const SIZE = { lace: [0.045, 840], fingering: [0.062, 420], sport: [0.08, 300], dk: [0.1, 230], worsted: [0.122, 200], aran: [0.135, 165], bulky: [0.17, 110], 'super-bulky': [0.23, 65], jumbo: [0.32, 35] };
const FLUFFY = ['mohair', 'angora'];
const near = (a, b) => Math.abs(Math.log(a / b));
const closest = (list, cost) => list.reduce((best, x) => (cost(x) < cost(best) ? x : best));

const metersIn100 = (y) => (y.g && y.len ? ((y.unit === 'm' ? y.len : y.len * YD_TO_M) / y.g) * 100 : null);
const shared = (a, b) => a.reduce((sum, f) => sum + Math.min(f.pct, (b.find((x) => x.id === f.id) || { pct: 0 }).pct), 0);

// A yarn of their shelf as a yarn module. The plies and the twist come from the house yarn that is most like it.
// yarn: the id of that house yarn, own: the yarn module.
export function fromShelf(y, house) {
  const per100 = metersIn100(y);
  const weight = y.weight || (per100 ? closest(Object.keys(SIZE), (w) => near(SIZE[w][1], per100)) : 'dk');
  const [radius, usual] = SIZE[weight];
  const fibers = y.fibers.length ? y.fibers : [{ id: 'wool', pct: 100 }];
  const title = yarnTitle(y).toLowerCase();
  const special = house.filter((h) => h.called && title.includes(h.called));
  const like = closest(special.length ? special : house.filter((h) => !h.called), (h) => near(h.radius, radius) - shared(fibers, h.fibers) / 100);
  // Only a fluffy yarn is knit so open and with two strands. A smooth lace yarn is not.
  const { held, open, ...plain } = like;
  const fluffy = fibers.some((f) => FLUFFY.includes(f.id) && f.pct >= 25);
  return { yarn: like.id, own: { ...(fluffy ? like : plain), id: `own-${y.id}`, label: yarnTitle(y), weight, fibers, radius, per100: Math.min(1600, Math.max(20, Math.round(per100 || usual))) } };
}

const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const noDye = (yarn) => yarn.fibers.filter((f) => fiberOf(f.id)?.uptake === 'none');

// One line about the look: how this yarn shows its color.
function lookLine(f, { fibers, flecks, heather }) {
  if (flecks) return 'small flecks, some of them keep their own color';
  if (heather) return 'two colors in the bare yarn, so each color comes out deeper than its chip';
  const silk = fibers.some((x) => x.id === 'silk' && x.pct >= 25);
  const halo = f.halo.density * f.halo.length;
  if (halo > 0.6) return f.sheen[0] > 0.4 ? 'a shiny halo, the color glows' : 'a soft halo, the color blurs a little';
  if (silk || f.sheen[0] > 0.3) return 'shiny, colors look deep';
  if (f.uneven > 1.15) return 'takes dye fast, clear and bright';
  return 'soft and matte, colors look calm';
}

// Why acid dye does not hold on this yarn, and what does. Null for a yarn that takes it.
export function whyNot(yarn, takes) {
  if (takes >= TAKES_MIN) return null;
  const none = noDye(yarn);
  const plant = none.filter((f) => ['cotton', 'linen', 'hemp', 'bamboo'].includes(f.id));
  const main = plant.length ? plant : none;
  const names = list(main.map((f) => fiberLabel(f.id)));
  const verb = main.length === 1 ? 'needs' : 'need';
  const small = takes > 0 ? 'Only a small part of this yarn takes acid dye, so the color would stay very pale.' : 'Acid dye holds on wool, silk and nylon. On this yarn it washes out.';
  return `${small} ${names.replace(/^./, (c) => c.toUpperCase())} ${verb} ${plant.length ? 'a fiber-reactive dye' : 'a disperse dye and a lot of heat'}.`;
}

// Everything that a row of the list needs. shelfFibers: false when the user did not write the fibers down.
function choice(id, yarn, base, fibers, { mine, known = true }) {
  const f = blendFiber(fibers, yarn.fibers);
  const pale = noDye(yarn);
  const why = whyNot(yarn, f.takes);
  const look = why ? 'acid dye does not hold on it' : lookLine(f, yarn);
  return {
    id,
    ...base,
    mine,
    label: yarn.label,
    meta: [known ? blendText(yarn.fibers) : 'no fibers on the shelf, shown as wool', weightLabel(yarn.weight)].join(' · '),
    look: !why && pale.length ? `${look}, the ${list(pale.map((x) => fiberLabel(x.id)))} ${pale.length === 1 ? 'stays' : 'stay'} pale` : look,
    why,
    per10: Math.round(10 / gaugeOf(yarn).w), // stitches in 10 cm of stockinette
  };
}

// shelf: their cleaned yarns. lib: from registry().
export function yarnChoices(shelf, lib) {
  const house = [...lib.yarns.values()];
  return [
    ...shelf.map((y) => {
      const { yarn, own } = fromShelf(y, house);
      return choice(own.id, own, { yarn, own }, lib.fibers, { mine: true, known: y.fibers.length > 0 });
    }),
    ...house.map((h) => choice(h.id, h, { yarn: h.id, own: null }, lib.fibers, { mine: false })),
  ];
}
