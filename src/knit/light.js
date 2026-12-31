// The light on the item: from which side it comes, and which lamp it is. Both are only numbers for the stage, so a change of
// them never builds the item again.
import { fromLinear, parseHex, toHex, toLinear } from '../color.js';
import LIGHTS from './data/lights.js';

export const TURN = { start: -0.44, from: -1, to: 1 }; // from the left to the right of the picture. 0: from their side
const WIDE = { lying: 1.75, standing: 1.15 }; // radians to each side
const FLAT = 0.583; // the part of the main light that a flat piece got when the colors were measured
const MOST = 1.7;
// The colors were measured on a flat piece that stands. A piece that lies looks up to the sky, and a toy turns its top and its
// cheeks to the light, so both get more. This takes it back: the mean of all wool in the picture is the color of the chip.
const LESS = { lying: 0.9, standing: 0.8 };
const SOFT = 1.06; // on a toy that stands, the fast picture has harder shadows than the still one

// light: from data/paper.js. turn: where it comes from. az: the way the user looks, so the light stays in the room when the user turns the
// item. A light from the side gives longer shadows. The piece that the user looks at gets as much light as before, so its color stays.
export function aim(light, { turn = TURN.start, az = 0, stands = false } = {}) {
  const side = turn * (stands ? WIDE.standing : WIDE.lying);
  const up = 0.67 - 0.24 * turn * turn;
  const out = Math.cos(up);
  const dir = [Math.sin(az + side) * out, Math.sin(up), Math.cos(az + side) * out];
  const more = Math.min(MOST, FLAT / Math.max(0.2, stands ? out * Math.cos(side) : dir[1]));
  return { ...light, dir, exposure: light.exposure * (stands ? LESS.standing : LESS.lying), live: light.live * (stands ? SOFT : 1), key: light.key.map((x) => x * more) };
}

// The lamps on their screen. The light of a window without sun is not one of them: the user would see no change (Delta E 0.4).
export const LAMPS = ['daylight', 'led', 'lamp', 'evening'].map((id) => LIGHTS.find((l) => l.id === id));
export const lampOf = (id) => LIGHTS.find((l) => l.id === id) || LIGHTS[0];
// A linear color in this lamp.
export const inLamp = ({ m }, c) => [0, 3, 6].map((r) => Math.min(1, Math.max(0, m[r] * c[0] + m[r + 1] * c[1] + m[r + 2] * c[2])));
// A color of the page in this lamp, for the plain chips next to the item.
export const hexInLamp = (id, hex) => toHex(fromLinear(inLamp(lampOf(id), toLinear(parseHex(hex)))));
