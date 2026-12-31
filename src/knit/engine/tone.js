// The way from light to the screen. Light up to 0.8 shows as it is. Above that it rolls off softly, for red, green and blue by
// itself. So each of them has its own answer that the lab can measure with grays, and the mean color of a flat piece of wool is
// the color of the prediction, also for gold and pale colors. The GLSL text and the functions below do the same.

const START = 0.8; // where the roll-off starts
const ROOM = 1 - START;
const TOP = 0.985; // the brightest color that untone knows
export const TONE = `
vec3 tone(vec3 c){ return mix(c, 1. - ${ROOM.toFixed(2)}*exp((${START} - c)/${ROOM.toFixed(2)}), step(${START}, c)); }
vec3 untone(vec3 c){ c = min(c, ${TOP}); return mix(c, ${START} - ${ROOM.toFixed(2)}*log((1. - c)/${ROOM.toFixed(2)}), step(${START}, c)); }
vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(max(c, vec3(0.)), vec3(1./2.4)) - .055, step(.0031308, c)); }
`;

export const tone = (c) => c.map((x) => (x < START ? x : 1 - ROOM * Math.exp((START - x) / ROOM)));
// The light that shows as the linear color c on the screen: the way back. What is drawn (paper, ink) keeps its exact color
// with it, also in the mean of a still picture.
export const untone = (c) => c.map((x) => Math.min(x, TOP)).map((x) => (x < START ? x : START - ROOM * Math.log((1 - x) / ROOM)));
