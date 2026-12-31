// A swatch in single crochet. Worked flat, each second row shows its back.
export default {
  id: 'swatch-crochet',
  label: 'swatch, crochet',
  order: 2,
  craft: 'crochet',
  slots: [{ id: 'main', label: 'swatch' }],
  options: {
    width: { label: 'width', unit: 'cm', list: [10, 20, 40], start: 20, from: 5, to: 160 },
    worked: { label: 'worked', list: ['flat', 'round'], names: { round: 'in the round' }, start: 'flat' },
  },
  parts: [{ form: 'flat', stitch: { is: 'worked', of: { flat: 'single-flat', round: 'single' } }, slot: 'main', wide: { is: 'width' }, high: 14, worked: { is: 'worked' }, ends: true, sides: true, soft: 0.12, place: { at: [0, 0.5, 0], turn: [-1.5708, 0, 0] } }],
  view: { az: 0, el: 1.25 },
};
