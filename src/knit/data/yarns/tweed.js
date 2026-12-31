// Wool with small knots of other fibers. The white ones are viscose and take no acid dye. The dark ones are wool that got its color
// before, so the new dye goes over it.
export default {
  id: 'tweed',
  label: 'tweed worsted',
  order: 90,
  weight: 'worsted',
  fibers: [{ id: 'wool', pct: 100 }],
  plies: 2,
  twist: 1.2,
  depth: 0.7,
  radius: 0.125,
  per100: 185,
  flecks: { every: 18, long: 0.5, colors: [{ hex: '#A4552B', keep: 0.9 }, { hex: '#38302D', keep: 0.9 }, { hex: '#FBF6EA', keep: 0 }, { hex: '#6B6A60', keep: 0.9 }] },
  called: 'tweed',
};
