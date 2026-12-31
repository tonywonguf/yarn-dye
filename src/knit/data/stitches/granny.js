// The cluster of a granny square: three double crochets into one space, then one chain over the gap. The next row works its
// clusters into the gaps. In a square, each side of a round has 4 k + 1 cells, so the two gap cells that meet at a corner
// are its chain-2 space.
import shape from '../shapes/granny.js';

export default {
  id: 'granny',
  label: 'granny clusters',
  craft: 'crochet',
  shape,
  uses: 13.6, // three double crochets of 16.6 and a chain of 4.6, for each of the four cells
  // One round of a square (4 sides of 4 k + 1), or rows of a flat piece.
  pick: (r, c, n, rows) => {
    const k = rows === 1 && n % 16 === 4 ? c % (n / 4) : c;
    return [r % shape.rows, k % shape.cols];
  },
};
