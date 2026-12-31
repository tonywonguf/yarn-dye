// Puts a prepared item (src/knit/prepare.js) on the stage. Every GPU object of it belongs to it, so a change of the item or
// of a color frees the old ones.
import { createFabric } from './engine/fabric.js';
import { texture } from './engine/gl.js';
import { linearHex } from './dye.js';
import { lampOf } from './light.js';

// tables: the points of all stitches that the page knows, by id.
export function showItem(ctx, made, tables) {
  const paint = ({ picture: p }) => texture(ctx, p.w, p.h, 'srgb8', p.data, { repeat: 'x', mips: true, layers: p.layers });
  let dye = paint(made);
  const batches = made.groups.map((g) => Object.assign(createFabric(ctx, g.packed, g.stitch, tables[g.stitch], g.dims), { look: made.look, dye, closed: made.closed, stuffed: made.stuffed && tables[g.stitch].fabric, answer: g.answer }));
  // Another color on the same stitches: only the pictures of the skeins are new.
  function dyeWith(next) {
    const old = dye;
    dye = paint(next);
    for (const b of batches) Object.assign(b, { dye, look: next.look });
    old.free();
  }
  return { batches, dyeWith, free: () => (batches.forEach((b) => b.free()), dye.free()) };
}

// The light and the paper (src/knit/data/paper.js) as the numbers of the stage. lamp: from data/lights.js.
export const placeOf = (t, lamp = lampOf('daylight')) => ({ lamp, split: -1, background: linearHex(t.background), light: t.light, ground: { y: 0, paper: linearHex(t.paper), shade: linearHex(t.shade), soft: t.shadow } });
