// Made by scripts/knit-lab/lights.mjs from the tables of the CIE (CC BY-SA 4.0). Do not change it by hand.
// m: from the linear color in daylight to the linear color in this light, by rows. adapt: how much the eye gets used to it.
export default [
  { id: 'daylight', name: 'Daylight', source: 'CIE standard illuminant D65', adapt: 1, m: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
  { id: 'shade', name: 'Window shade', source: 'CIE illuminant D75', adapt: 0.95, m: [0.9637, 0.0152, 0.0103, -0.0027, 0.9948, 0.0011, 0.0011, -0.0081, 1.007] },
  { id: 'lamp', name: 'Warm lamp', source: 'CIE standard illuminant A', adapt: 0.8, m: [1.0996, -0.0944, -0.0052, 0.0347, 0.7985, -0.0074, 0.0006, 0.071, 0.6526] },
  { id: 'led', name: 'White LED', source: 'CIE illuminant LED-B3', adapt: 0.9, m: [1.0178, -0.0254, 0.0076, 0.0426, 0.9408, -0.0283, -0.0006, 0.0047, 0.9164] },
  { id: 'evening', name: 'Evening', source: 'CIE standard illuminant A, less light', adapt: 0.72, m: [0.8225, 0.0247, -0.0065, 0.0565, 0.6146, -0.0001, 0.0324, 0.1119, 0.428] },
];
