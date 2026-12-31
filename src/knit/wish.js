// From a recipe card, a color or a colorway to a skein for the preview: plain data that the worker can read (schema.js,
// skeinFrom). Each part has two colors: `mix`, what the jars of their shelf give, and `want`, the color that the user asked for.
import { deltaE2000, fromLinear, labToRgb, parseHex, rgbToLab, toHex, toLinear } from '../color.js';
import { colorwayOf } from '../colorway.js';
import { chooseMix } from '../mix.js';
import { recipe } from '../recipe.js';
import { hashSeed } from '../sketch.js';

// The color of the jars in use: the best match, or the ones that the user picked (pick: src/pick.js). No jar of their shelf fits: the wanted color, and no difference (null).
const hexOfLab = (lab) => toHex(labToRgb(lab));
function partOf(share, want, rec, shelf, pick) {
  const jars = chooseMix(rec, rgbToLab(parseHex(want)), shelf, pick);
  return { share, want, jars, ...(jars.lines.length ? { mix: hexOfLab(jars.predictedLab), dE: jars.dE } : { mix: want, dE: null }) };
}
// The other mixes of their shelf for one color, with the jars that the mix in use does not have as the name.
const jarName = (j) => [j.number, j.name].filter(Boolean).join(' ');
const othersOf = ({ mixes, at, lines, predictedLab }) =>
  mixes.filter((_, i) => i !== at).map((m) => ({
    id: m.jars.map((j) => j.id).join(' '),
    name: m.jars.filter((j) => !lines.some((l) => l.jar.id === j.id)).map(jarName).join(', '),
    hex: hexOfLab(m.lab),
    dE: deltaE2000(m.lab, predictedLab), // from the mix in use, not from the wanted color
  }));
// hex: a color for one pot, with its settings and their pick of jars (settings.jars). plans: the parts of a colorway (src/partplans.js), entry: its journal entry.
export function lookOf(name, { hex, plans, entry, settings, shelf }) {
  const parts = plans ? plans.map(({ part, rec, pick }) => partOf(part.share, part.hex, rec, shelf, pick)) : [partOf(100, hex, recipe(hex, settings), shelf, settings.jars)];
  return {
    name,
    style: plans ? colorwayOf(entry).style : 'solid',
    seed: hashSeed(plans ? entry.id || entry.hex : hex),
    dE: Math.max(...parts.map((p) => p.dE ?? 0)),
    none: parts.filter((p) => p.dE === null).length, // so many colors that no jar of their shelf makes
    parts: parts.map(({ share, want, mix }) => ({ share, want, mix })),
    sides: ['wanted', 'mixed'],
    others: plans ? [] : othersOf(parts[0].jars), // a colorway has a mix for each color, so the user picks those on its page
  };
}
// The look with another mix of their shelf in the place of the wanted color, to see two mixes next to each other.
export function against(look, id) {
  const o = look.others.find((x) => x.id === id);
  return o ? { ...look, dE: o.dE, sides: ['other mix', 'this mix'], parts: [{ ...look.parts[0], want: o.hex }] } : look;
}

// which: 'mix' or 'want'. yarn: { yarn, own } from the menu of the worker.
export const skeinOf = (look, { yarn, own }, which = 'mix') => ({ yarn, own, style: look.style, seed: look.seed, parts: look.parts.map((p) => ({ share: p.share, color: p[which] })) });

// One color for a small picture of the look: the mean of its parts in light.
export function meanHex(look, which = 'mix') {
  const all = look.parts.reduce((a, p) => a + p.share, 0);
  const sum = look.parts.reduce((a, p) => toLinear(parseHex(p[which])).map((v, i) => a[i] + (v * p.share) / all), [0, 0, 0]);
  return toHex(fromLinear(sum));
}
