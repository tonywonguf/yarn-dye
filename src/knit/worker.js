// The work that takes long, away from the page: the stitches of an item, the colors along its yarn, and the pictures of hairs.
// In: { n, wish, have } for an item, or { n, shelf } for the lists. Out: { n, made } or { n, wrong (words) }. n: the number of
// the question.
import { MODULES } from './data/index.js';
import { fiberMap } from './engine/fiber-map.js';
import { fuzzMap } from './engine/fuzz-map.js';
import { answerWish } from './prepare.js';
import { registry } from './schema.js';
import { yarnChoices } from './yarn-choice.js';

const lib = registry(MODULES);
// Typed arrays go over without a copy.
const arrays = (x, out = []) => {
  if (ArrayBuffer.isView(x)) out.push(x.buffer);
  else if (x && typeof x === 'object') Object.values(x).forEach((y) => arrays(y, out));
  return out;
};
const send = (what) => postMessage(what, [...new Set(arrays(what))]);

// What the user can choose: the items, and the yarns with their shelf first. Plain data for the page, which does not load the modules.
const menu = (shelf) => ({
  items: [...lib.items.values()].map(({ id, label, craft, slots, options = {} }) => ({ id, label, craft, options, slots: slots.filter((s) => !s.fixed).map((s) => s.label) })),
  yarns: yarnChoices(shelf, lib),
});

// No item needs to be known for the hairs, so they start at once.
send({ n: 0, made: { fiber: fiberMap(), fuzz: fuzzMap() } });
onmessage = ({ data: { n, wish, have, shelf } }) => {
  try {
    if (shelf) postMessage({ n, made: menu(shelf) });
    else send({ n, made: answerWish(lib, wish, have) });
  } catch (e) {
    postMessage({ n, wrong: String(e?.message || e) });
  }
};
