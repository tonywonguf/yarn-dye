// One even color. Even a good solid has a breath of difference, more on a fiber that takes dye fast.
export default {
  id: 'solid',
  label: 'solid',
  method: 'immersion',
  field: ({ noise, uneven }) => ({ q }, out) => {
    out[0] = 1 + (noise(0.11, q) - 0.5) * 0.1 * uneven;
  },
};
