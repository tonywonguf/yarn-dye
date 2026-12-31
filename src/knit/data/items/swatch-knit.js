// A swatch: true for each thing that the user makes with this yarn, because only the width decides how the colors fall.
export default {
  id: 'swatch-knit',
  label: 'swatch, knit',
  order: 1,
  craft: 'knit',
  slots: [{ id: 'main', label: 'swatch' }],
  options: {
    stitch: { label: 'stitch', list: ['stockinette', 'garter', 'rib-1x1', 'rib'], names: { 'rib-1x1': 'rib 1x1', rib: 'rib 2x2' }, start: 'stockinette' },
    width: { label: 'width', unit: 'cm', list: [10, 20, 40], start: 20, from: 5, to: 160 },
    worked: { label: 'worked', list: ['flat', 'round'], names: { round: 'in the round' }, start: 'flat' },
  },
  parts: [{ form: 'flat', stitch: { is: 'stitch' }, slot: 'main', wide: { is: 'width' }, high: 14, worked: { is: 'worked' }, ends: true, curl: { is: 'stitch', of: { stockinette: 0.35, garter: 0, 'rib-1x1': 0, rib: 0 } }, soft: 0.12, place: { at: [0, 0.5, 0], turn: [-1.5708, 0, 0] } }],
  view: { az: 0, el: 1.25 },
};
