// Heather or marled: the fiber gets its color before spinning, so each ply has its own mix.
export default {
  id: 'heather',
  label: 'heather',
  method: 'before-spinning',
  byPly: true,
  field: ({ n, cum, noise, plies }) => ({ s, q, ply }, out) => {
    // Each ply follows one color and drifts into its neighbor, as a blended roving does.
    const x = (ply + 0.5) / plies + (noise(0.05, [s * 0.35, ply * 40, 0], ply) - 0.5) * 0.9;
    const t = x - Math.floor(x);
    let i = 0;
    while (i < n - 1 && t >= cum[i]) i++;
    const f = 0.12 + 0.3 * noise(0.9, q, 11 + ply);
    out[i] = 1 - f;
    out[(i + 1) % n] += f;
  },
};
