// Shader parts that every program shares: the way to the screen, noise, and the light in wool.
import { TONE } from './tone.js';

// uLamp: from the color in daylight to the color in the lamp of the room (src/knit/data/lights.js). uOut 0: to the screen. 1: light for the mean of a still. 2: only the color of the dye. 3: depth (cm from the eye). 4: the
// place on the item (slot, part of the yarn, 0). 5: as 0, but in linear light, for a picture with many samples (live.js).
export const COLOR = `
uniform float uExposure; uniform int uOut; uniform mat3 uLamp;
${TONE}float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x+q.y)*q.z); }
bool screen(){ return uOut == 0 || uOut == 5; }
vec4 show(vec3 c, float a){ c = clamp(c*uLamp, 0., 1.); if (uOut == 5) return vec4(c*a, a); return vec4((srgb(c) + (hash(gl_FragCoord.xy)-.5)/255.)*a, a); }
vec4 lit(vec3 c, float a){ c *= uExposure; return screen() ? show(tone(c), a) : vec4(c*a, a); }
vec4 plain(vec3 c, float a){ return screen() ? show(c, a) : vec4(untone(c)*a, a); }
`;

// Wool is not a hard thing: light goes into it, and less of it comes out the deeper it goes. So a shadow is not on or off.
// It is how much wool lies between a point and the light (cm), from a depth picture that the light sees.
export const SHADOW = `
uniform sampler2D uKeyMap, uDomeMap; uniform mat4 uKeyM, uDomeM; uniform float uDeep, uStill, uSoft; uniform vec3 uKeyDir, uDomeDir;
float wooly(sampler2D map, mat4 m, vec3 p, vec2 off){
  vec3 c = (m*vec4(p, 1.)).xyz*.5 + .5; c.xy += off;
  if (any(lessThan(c, vec3(0.))) || any(greaterThan(c, vec3(1.)))) return 0.;
  return max(0., (c.z - texture(map, c.xy).r)*uDeep);
}
// base: how fast light of any color gets lost (1/cm). The color of the dye adds to it, but only on the first part of the way:
// what comes out of deep wool has met many fibers, and it is weak, not orange.
float base = 1.;
vec3 pass(float d, vec3 k){ float x = d*base; return exp(-x - min(x, 1.5)*(k/base - 1.)); }
float away = 0.; // how far from here the wool is that takes the light (cm): the next yarn, or another part of the item
vec3 fromKey(vec3 p, vec3 k){
  if (uStill > .5) { away = wooly(uKeyMap, uKeyM, p, vec2(0.)); return pass(away, k); }
  // The fast picture has one hard shadow in place of a soft one, so some light stays in it: it looks more like the still one.
  float r = uSoft; vec4 d = vec4(wooly(uKeyMap, uKeyM, p, vec2(.38, .92)*r), wooly(uKeyMap, uKeyM, p, vec2(-.92, .38)*r), wooly(uKeyMap, uKeyM, p, vec2(-.38, -.92)*r), wooly(uKeyMap, uKeyM, p, vec2(.92, -.38)*r));
  away = min(min(d.x, d.y), min(d.z, d.w)); return .2 + .2*(pass(d.x, k) + pass(d.y, k) + pass(d.z, k) + pass(d.w, k));
}
`;

// Light on wool. N: normal, F: way of the fibers, C: color of the dyed fiber, k: how fast light gets lost in it (1/cm).
// open: how much of the sky a point sees between the yarns around it, from the shape of the stitch.
export const WOOL = `
uniform vec3 uKeyCol, uSkyCol, uGroundCol;
float front(float m){ const float w = .26; return m > 0. ? (m + w)/(1. + w) : w/(1. + w)*exp(m*3.4); }
float along(vec3 F, vec3 L){ float x = dot(F, L); return sqrt(max(0., 1. - x*x)); }
// Light that hits the yarn next to it comes back with its color. all: the light on a flat piece.
// Light wool sends it on again and again, so it has soft shadows, and dark wool has deep ones. Red, green and
// blue never mix here, or the color answers would be wrong (src/knit/answer.js).
vec3 near(float open, vec3 C, vec3 all){ vec3 x = min(C, .9)*(1. - open); return x*.3*all/(1. - x*.86); }
vec3 wool(vec3 p, vec3 N, vec3 F, vec3 C, vec3 k, float open){
  vec3 all = uKeyCol*.45 + (uSkyCol + uGroundCol)*.5;
  vec3 key = uKeyCol*front(dot(N, uKeyDir))*mix(1., along(F, uKeyDir)*1.2, .4)*fromKey(p, k);
  vec3 sky = uStill < .5 ? mix(uGroundCol, uSkyCol, N.y*.5 + .5)*open
    // In a still, each frame looks into one direction of the sky. The mean of all frames is the sky.
    : mix(uGroundCol, uSkyCol, uDomeDir.y*.5 + .5)*front(dot(N, uDomeDir))*2.6*pass(wooly(uDomeMap, uDomeM, p, vec2(0.)), k);
  // Below a fold or an arm there is less light to send on.
  return C*(key + sky + near(open, C, all*(1. - .5*smoothstep(.5, 1.4, away))));
}
// The shine: one clear lobe from the skin of the fiber and one with the color of the dye.
float lobe(float th, float shift, float rough){ float d = (th - shift)/rough; return exp(-d*d*.5)/rough*.4; }
vec3 shine(vec3 p, vec3 N, vec3 F, vec3 V, vec3 C, vec3 k, float open, vec4 sheen){
  vec3 H = normalize(uKeyDir + V); float th = dot(F, H); float nl = clamp(dot(N, uKeyDir)*1.3 + .2, 0., 1.);
  float fr = .3 + .7*pow(1. - clamp(dot(H, V), 0., 1.), 3.);
  return uKeyCol*fromKey(p, k*1.5)*nl*open*sheen.x*(lobe(th, -sheen.z, sheen.y)*fr*.3 + lobe(th, sheen.z*1.4, sheen.y*1.7)*sqrt(C)*.4);
}
`;
