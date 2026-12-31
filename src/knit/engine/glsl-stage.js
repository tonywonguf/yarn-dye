// Shaders of the stage: the paper under the wool, and the passes of the still mode.
import { COLOR } from './glsl-light.js';

export const GROUND_VS = `
uniform mat4 uVP; uniform vec4 uGround; out vec3 vP;
void main(){ vec2 p = vec2((gl_VertexID&1)*2-1, (gl_VertexID>>1)*2-1)*uGround.w; vP = vec3(uGround.x + p.x, uGround.y, uGround.z + p.y); gl_Position = uVP*vec4(vP, 1.); }
`;
// Paper takes the shadow as a thin wash of ink. Below the wool, where little sky comes in, it is dark, but never black: the
// wool and the paper send light to each other. uFloor has both parts as seen from above: red is the light, green the sky.
export const GROUND_FS = COLOR + `
in vec3 vP; out vec4 o; uniform vec3 uPaper, uShade, uDomeDir; uniform sampler2D uFloor; uniform vec4 uSpot, uBlob; uniform float uStill;
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 s = texture(uFloor, (vP.xz - uSpot.xy)/(2.*uSpot.z) + .5).rg, d = (vP.xz - uBlob.xy)/uBlob.zw;
  // In a still, each frame looks into one direction of the sky, and the mean of all frames is 0 to 1.
  float dome = uStill > .5 ? 1. - 2.5*max(0., uDomeDir.y)*(1. - s.g)*(1. - smoothstep(.7, 1.1, length(d))) : 1. - .4*exp(-dot(d, d)*4.5);
  float grain = (vn(vP.xz*9.) - .5)*.010 + (vn(vP.xz*37.) - .5)*.006;
  // It works on light, not on screen colors, so the mean of many frames keeps the color of the paper in its shadow.
  vec3 c = untone(uPaper*(1. + grain)); c = mix(uShade*c*.55, mix(uShade*c, c, .16 + .84*s.r), dome);
  o = screen() ? show(tone(c), 1.) : vec4(c, 1.);
}
`;

// The shadows on the paper as seen from above (see floor.js), and their soft edge.
export const FLOOR_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uKeyMap, uDomeMap; uniform mat4 uKeyM, uDomeM; uniform vec4 uSpot; uniform float uDeep;
float free(sampler2D map, vec4 q, float k){
  vec3 c = q.xyz*.5 + .5, e = abs(q.xyz);
  float s = any(greaterThan(e, vec3(1.))) ? 1. : exp(-k*max(0., (c.z - texture(map, c.xy).r)*uDeep));
  return mix(1., s, smoothstep(1., .72, max(max(e.x, e.y), e.z))); // no edge where the picture of the light ends
}
void main(){ vec2 p = uSpot.xy + (vUv*2. - 1.)*uSpot.z; vec4 q = vec4(p.x, uSpot.w, p.y, 1.); o = vec4(free(uKeyMap, uKeyM*q, 9.), free(uDomeMap, uDomeM*q, 5.), 0., 1.); }`;
export const SOFTEN_FS = `
in vec2 vUv; out vec4 o; uniform sampler2D uImg; uniform vec2 uDir;
void main(){ vec2 s = vec2(0.); float all = 0.; for (int i = -12; i <= 12; i++) { float x = float(i)/12.; float w = (1. - x*x)*(1. - x*x) + 1e-3; s += texture(uImg, vUv + uDir*float(i)).rg*w; all += w; } o = vec4(s/all, 0., 1.); }`;

// Still mode: one frame goes into the mean of all frames.
export const COPY_FS = 'in vec2 vUv; out vec4 o; uniform sampler2D uImg; void main(){ o = texture(uImg, vUv); }';
export const SHOW_FS = COLOR + 'in vec2 vUv; out vec4 o; uniform sampler2D uImg; uniform float uMix; void main(){ vec4 c = texture(uImg, vUv); float a = max(c.a, 1e-4); o = lit(max(c.rgb/a, 0.), min(a, 1.))*uMix; }';

// The picture that moves goes on the canvas, which can have more pixels. A curve through 16 points (Mitchell and Netravali 1988,
// in 9 reads) shows no squares, as two points alone do, and no bright lines next to an edge.
export const GROW_FS = COLOR + `
in vec2 vUv; out vec4 o; uniform sampler2D uImg; uniform vec2 uSize;
vec2 inner(vec2 x){ return (x*x*(7.*x - 12.) + 16./3.)/6.; }
vec2 outer(vec2 x){ return (x*(x*(12. - 7./3.*x) - 20.) + 32./3.)/6.; }
void main(){
  vec2 p = vUv*uSize, m = floor(p - .5) + .5, f = p - m, w2 = inner(1. - f), w = inner(f) + w2;
  vec2 x[3] = vec2[3]((m - 1.)/uSize, (m + w2/w)/uSize, (m + 2.)/uSize), k[3] = vec2[3](outer(1. + f), w, outer(2. - f));
  vec3 c = vec3(0.); for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) c += texture(uImg, vec2(x[i].x, x[j].y)).rgb*k[i].x*k[j].y;
  o = vec4(srgb(clamp(c, 0., 1.)) + (hash(gl_FragCoord.xy) - .5)/255., 1.);
}`;
