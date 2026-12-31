// How many skeins are in the dye pot, for the grams of one skein.
const SKEIN_G = 100; // the usual skein, for a first guess
const FROM_G = 150; // less yarn is one skein

// settings: of the open card. picked: the yarn from their shelf, or null.
// ask: the number is a guess that the user can change, because the yarn is not on their shelf.
export function skeinsOf({ yarnG, skeins }, picked) {
  if (picked) return { n: skeins > 0 ? skeins : 1, ask: false };
  if (!(yarnG >= FROM_G)) return { n: 1, ask: false };
  return { n: skeins > 0 ? skeins : Math.round(yarnG / SKEIN_G), ask: true };
}
