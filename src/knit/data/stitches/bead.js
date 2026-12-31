// A round bead, like the safety eye of a toy: one short thread that swells to a ball. Its size is the `size` of its slot.
import { drawn } from '../../engine/shape.js';

const shape = drawn({ cols: 1, rows: 1, points: 24, w: 2, h: 2, free: true, round: true, at: () => ({ at: (t) => [(1 - Math.cos(t * Math.PI)) / 2, 0.5, 0], thick: (t) => Math.sin(t * Math.PI) }) });
export default { id: 'bead', label: 'bead', craft: 'any', shape, uses: 0.05 };
