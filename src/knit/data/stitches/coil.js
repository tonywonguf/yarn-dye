// Yarn laid side by side with no loops: a sewn eye, a nose, a mouth line.
import { drawn } from '../../engine/shape.js';

const shape = drawn({ cols: 1, rows: 1, points: 4, w: 1.4, h: 1.4, bare: true, at: () => ({ at: (t) => [t, 0.5, 0] }) });
export default { id: 'coil', label: 'sewn yarn', craft: 'any', shape, uses: 0.33 };
