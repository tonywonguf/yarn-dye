// The yarn shader: it finds each point of a stitch in the table of its shape and puts it on the fabric.
import { COLOR, SHADOW, WOOL } from './glsl-light.js';

// Slots: up to 6 yarns in one picture. uYarn: twist (turns for 1 cm), plies, ply depth, radius (cm).
// uSkein: first layer, layers, loop (cm), wraps. uHair: density, length (cm), curl, width (cm). uSheen: strength, roughness, shift, gloss.
const SLOTS = `
uniform vec4 uYarn[6]; uniform vec4 uSkein[6]; uniform vec4 uHair[6]; uniform vec4 uSheen[6]; uniform vec4 uBody[6];
const float TAU = 6.2831853;
float h1(float x){ return fract(sin(x*127.1)*43758.5453); }
`;
const CELL = `
uniform sampler2D uCells, uShape; uniform vec3 uDim; uniform int uCellW; uniform float uPoints, uFree;
layout(location=0) in vec4 aQ; layout(location=1) in uint iCell;
vec4 cell(int k){ int i = int(iCell)*6 + k; return texelFetch(uCells, ivec2(i % uCellW, i / uCellW), 0); }
vec3 unoct(vec2 e){ vec3 v = vec3(e, 1. - abs(e.x) - abs(e.y)); if (v.z < 0.) v.xy = (1. - abs(v.yx))*vec2(v.x >= 0. ? 1. : -1., v.y >= 0. ? 1. : -1.); return normalize(v); }
struct Yarn { vec3 p, T, R, N; vec4 near; float s, s0, slot, seed, r, way, slope; };
// The yarn at the part t of a stitch.
Yarn yarn(float t){
  vec4 a = cell(0), b = cell(1), c = cell(2), d = cell(3), m = cell(4), n = cell(5);
  int code = int(c.w + .5); bool flip = (code & 8) > 0; float slot = float(code & 7); int row = code >> 4;
  float x = t*uPoints; int i = int(min(floor(x), uPoints - 1.)); float f = x - float(i);
  #define PT(j, k) texelFetch(uShape, ivec2((i + 1 + (j))*3 + (k), row), 0)
  vec4 q0 = PT(-1, 0), q1 = PT(0, 0), q2 = PT(1, 0), q3 = PT(2, 0);
  vec4 P = .5*(2.*q1 + (q2 - q0)*f + (2.*q0 - 5.*q1 + 4.*q2 - q3)*f*f + (3.*q1 - q0 - 3.*q2 + q3)*f*f*f);
  vec4 G = .5*((q2 - q0) + 2.*(2.*q0 - 5.*q1 + 4.*q2 - q3)*f + 3.*(3.*q1 - q0 - 3.*q2 + q3)*f*f);
  vec3 R = mix(PT(0, 1), PT(1, 1), f).xyz; vec4 near = mix(PT(0, 2), PT(1, 2), f);
  vec2 k = clamp(P.xy, 0., 1.);
  vec3 X = mix(b.xyz - a.xyz, d.xyz - c.xyz, k.y), Y = mix(c.xyz - a.xyz, d.xyz - b.xyz, k.x);
  float high = uDim.z*floor(d.w)/31.; // flatness (cloth.js)
  vec3 na = unoct(m.xy), nb = unoct(m.zw), nc = unoct(n.xy), nd = unoct(n.zw), N = normalize(mix(mix(na, nb, k.x), mix(nc, nd, k.x), k.y));
  Yarn y; y.N = N; y.r = uYarn[int(slot)].w; vec3 ux = X/uDim.x, uy = Y/uDim.y;
  // Where a loop reaches over its cell, it goes along the fabric there, and bends down where the fabric turns.
  vec2 o = P.xy - k; float fall = .5*(o.x*o.x*dot(mix(nb - na, nd - nc, k.y), X) + o.y*o.y*dot(mix(nc - na, nd - nb, k.x), Y));
  y.p = mix(mix(a.xyz, b.xyz, k.x), mix(c.xyz, d.xyz, k.x), k.y) + (X - N*dot(X, N))*o.x + (Y - N*dot(Y, N))*o.y + N*(P.z*high - fall);
  vec3 go = X*G.x + Y*G.y + N*G.z*high; y.T = normalize(go);
  y.slope = clamp(G.w*y.r/max(length(go), 1e-5), -40., 40.); // how fast it gets thicker
  vec3 r = ux*R.x + uy*R.y + N*R.z; y.R = normalize(r - y.T*dot(r, y.T));
  y.near = vec4(ux*near.x + uy*near.y + N*near.z, near.w);
  y.r *= P.w; y.way = flip ? -1. : 1.; // the yarn runs the other way, and its twist stays the same
  y.s0 = a.w; y.s = (flip ? 1. - t : t)*b.w; y.slot = slot; y.seed = fract(d.w);
  return y;
}
// How much of the sky is open in the direction d.
float open(vec4 near, vec3 d){ return exp(-.5*max(0., near.w*.62 + dot(near.xyz, d)*1.15)); }
`;
// The angle of a corner around the yarn. A half tube (aQ.w) turns its open side away from uFrom: the eye, or the way to the light (w 0).
const ROUND = `
uniform vec4 uFrom;
float round1(Yarn y, vec3 B){ if (aQ.w < .5) return aQ.y; vec3 e = uFrom.xyz - y.p*uFrom.w; return aQ.y + atan(dot(e, B), dot(e, y.R)); }
`;
const PLY = 'float plyX(float ph){ return fract(ph)*2. - 1.; }\n'; // the place across a ply: -1 and 1 are the grooves
const OUT = 'out vec3 vP, vD, vT; out vec4 vQ, vNear; flat out int vSlot; out vec2 vS;\n';

const TUBE_MAIN = `
uniform mat4 uVP; uniform float uBump, uFill;
void main(){
  Yarn y = yarn(aQ.x); vec4 Y = uYarn[int(y.slot)];
  // What the user sees of the far side of a toy is not wool: it is the filling, close behind the gap.
  float fill = uFill*smoothstep(-.35, -.7, dot(y.N, normalize(uFrom.xyz - y.p*uFrom.w)));
  vec3 B = cross(y.T, y.R); float q = round1(y, B); vec3 d = y.R*cos(q) + B*sin(q);
  float tw = (fract(y.s0*Y.x) + y.s*Y.x)*y.way + 8.; float ph = (q/TAU + tw)*Y.y; float x = plyX(ph);
  // Where another yarn presses, this one is flat. Where it is free, it is round and a little thicker.
  float o = open(y.near, d); float r = y.r*mix(.62, 1.04, smoothstep(.1, .75, o))*aQ.z;
  r *= 1. + uBump*Y.z*.8*(sqrt(max(0., 1. - x*x*.9)) - .72)*step(1.5, Y.y);
  // Hand-spun life: the yarn is a little thicker here and thinner there.
  r *= 1. + uBody[int(y.slot)].z*(sin(y.s0*1.7 + y.s*2.3 + y.seed*3.) + .6*sin(y.s0*.61 + y.s*5.1));
  vP = y.p + d*r; vD = normalize(d - y.T*(y.slope - (1. - aQ.z)*2.)); vT = y.T; vQ = vec4(q, tw, fill, y.seed); vNear = y.near; vS = vec2(y.s0, y.s); vSlot = int(y.slot);
  gl_Position = uVP*vec4(vP, 1.);
}
`;

// A loose hair. Some lie on the yarn and make its surface soft, some stand out and make the halo.
const HAIR_MAIN = `
uniform mat4 uVP; uniform vec3 uEye; uniform float uPx, uSeed, uMany, uFine; out vec3 vA;
vec3 hair(Yarn y, vec3 d, vec3 c, float t, float L, float id, float lift, float curl, float wave){
  float lean = (h1(id) - .5)*1.7; float side = (h1(id + 1.) - .5)*1.5; float w = 3.5 + h1(id + 7.)*7.; float g = id*40.;
  // It leaves the yarn, goes along with it and falls back to it.
  return L*(d*(lift*t*(1. - .62*t)) + y.T*(lean*t + curl*.5*t*t) + c*(side*t*(.4 + lift) + curl*.4*t*t)
    + wave*sqrt(t)*(y.T*sin(w*t + g) + c*cos(w*t*1.3 + g) + d*sin(w*t*.8 + g*2.)*lift));
}
void main(){
  // Most hairs stay where they are in all frames of a still, so they are sharp. The others are new each time: a mist.
  float n = aQ.w + float(int(iCell) % 4096)*.7548 + uSeed*step(.62, fract(aQ.w*7.31)); float id = h1(n);
  Yarn y = yarn(h1(n + 2.)); int sl = int(y.slot); vec4 Z = uHair[sl];
  if (uFree > .5) y = yarn(.45 + .55*h1(n + 2.));
  float a = h1(n + 4.)*TAU; float t = aQ.y;
  vec3 B = cross(y.T, y.R); vec3 d = y.R*cos(a) + B*sin(a); vec3 c = cross(y.T, d);
  float up = h1(n + 5.); float lift = mix(.14, 1.25, up)*mix(.4, 1., open(y.near, d));
  float L = Z.y*.85*(.35 + .9*h1(n + 3.))*mix(.7, 1.15, up);
  vec3 root = y.p + d*y.r*.93; float curl = Z.z*(h1(n + 6.)*2. - 1.);
  if (uFree > .5) { d = normalize(d*.7 + y.T); L *= .7; }
  vec3 q = root + hair(y, d, c, t, L, id, lift, curl, Z.z*.085), q2 = root + hair(y, d, c, t + .03, L, id, lift, curl, Z.z*.085);
  vec3 V = normalize(uEye - q); vec3 T = normalize(q2 - q + 1e-6); vec3 S = normalize(cross(T, V) + 1e-6);
  float px = uPx*length(uEye - q); float w = Z.w*(1. - .5*t); float W = max(w, px*uFine);
  // Few ribbons stand for many hairs: each one covers as much as they do together.
  vA = vec3(min(.85, .85*w*Z.x*uMany/W)*smoothstep(0., .08, t)*(1. - smoothstep(.55, 1., t)*.8), aQ.z, h1(n + 8.));
  vP = q + S*aQ.z*W; vD = normalize(d*.6 + V*.5); vT = T; vQ = vec4(a, 0., lift, y.seed); vNear = y.near; vS = vec2(y.s0, y.s); vSlot = sl;
  gl_Position = uVP*vec4(vP, 1.);
}
`;

// The skins of hairs that lie close: aQ is the part of the stitch, the angle and the number of the skin.
const FUZZ_MAIN = `
uniform mat4 uVP; out vec3 vA;
void main(){
  Yarn y = yarn(aQ.x); vec4 Y = uYarn[int(y.slot)], Z = uHair[int(y.slot)];
  vec3 B = cross(y.T, y.R); float q = round1(y, B); vec3 d = y.R*cos(q) + B*sin(q); float o = open(y.near, d);
  float wave = 1. + .5*sin(y.s0*3.1 + y.s*3.1 + q*2. + aQ.z*2.) + .3*sin((y.s0 + y.s)*7.3 - q*3.);
  float out1 = Z.y*(.025 + .085*aQ.z + .03*aQ.z*aQ.z)*mix(.2, 1., smoothstep(.1, .8, o))*wave;
  float r = y.r*mix(.62, 1.04, smoothstep(.1, .75, o)) + out1;
  // One picture of hairs goes around the yarn a whole number of times.
  float many = max(1., floor(TAU*Y.w/.8 + .5)); float size = TAU*Y.w/many;
  vA = vec3(fract(y.s0/size) + y.s/size + aQ.z*.37, q/TAU*many + aQ.z*.21 + y.s*.5, aQ.z);
  vP = y.p + d*r; vD = d; vT = y.T; vQ = vec4(q, 0., aQ.x, y.seed); vNear = y.near; vS = vec2(y.s0, y.s); vSlot = int(y.slot);
  gl_Position = uVP*vec4(vP, 1.);
}
`;

const FRAG_HEAD = `
in vec3 vP, vD, vT; in vec4 vQ, vNear; flat in int vSlot; in vec2 vS; out vec4 o; uniform vec3 uEye; uniform highp sampler2DArray uDye; uniform sampler2D uFiber; uniform float uCut;
// uAnswer: from the color that the user sees to the color of the wool (src/knit/answer.js). seen: the first of the two.
uniform float uAnswer[16], uOther[6], uSplit; vec3 seen;
float gain(float x){ float f = clamp(x, 0., 1.)*15.; int i = min(int(f), 14); return mix(uAnswer[i], uAnswer[i + 1], f - float(i)); }
vec3 dye(float ply){
  vec4 K = uSkein[vSlot]; float x = (vS.x + vS.y)/K.z; float y = (floor(mod(x, K.w)) + .5)/K.w;
  seen = textureGrad(uDye, vec3(x, y, K.x + mod(ply, K.y) + (gl_FragCoord.x < uSplit ? uOther[vSlot] : 0.)), vec2(dFdx(vS.y)/K.z, 0.), vec2(dFdy(vS.y)/K.z, 0.)).rgb;
  vec3 r = sqrt(seen); return seen*vec3(gain(r.r), gain(r.g), gain(r.b));
}
float open(vec4 near, vec3 d){ return exp(-.5*max(0., near.w*.62 + dot(near.xyz, d)*1.15)); }
// uBody: how deep light goes into the yarn (parts of its radius), and how much more the dark colors stop it.
// The cube keeps the shadows of cream wool from orange, and dark wool keeps its deep ones.
vec3 loss(vec3 C){ vec4 b = uBody[vSlot]; vec3 d = max(1. - C, 0.); base = 1./(b.x*uYarn[vSlot].w); return (1. + b.y*d*d*d)*base; }
vec4 give(vec3 c, float a){
  if (uOut < 2 || uOut == 5) return lit(c, a);
  return uOut == 2 ? vec4(seen*a, a) : uOut == 3 ? vec4(vec3(length(uEye - vP)), 1.) : vec4(float(vSlot), fract((vS.x + vS.y)/uSkein[vSlot].z), 0., 1.);
}
`;

const TUBE_FRAG = `
void main(){
  vec4 Y = uYarn[vSlot]; vec3 D = normalize(vD), T = normalize(vT); vec3 A0 = cross(T, D); vec3 V = normalize(uEye - vP);
  float ph = (vQ.x/TAU + vQ.y)*Y.y; float near = 1. - smoothstep(.16, .75, fwidth(ph)); float many = step(1.5, Y.y);
  float ply = floor(mod(ph, Y.y)); float x = plyX(ph);
  // The plies go around the yarn at this angle. Each one is a round strand, so its sides look away and the light gets lost
  // in the groove between two of them.
  float turn = TAU*Y.x*Y.w, c1 = inversesqrt(1. + turn*turn);
  vec3 P = normalize(T - A0*turn*mix(.6, 1., many)); vec3 A = normalize(A0 - P*dot(A0, P));
  float round2 = near*many; float tilt = x*(.8 + .35*x*x)*Y.z*.95*round2; vec3 N = normalize(D*cos(tilt) + A*sin(tilt));
  float groove = smoothstep(.3, 1., abs(x))*round2;
  // Fine fibers: a map of short hairs in the way of the ply, a little closer to the way of the yarn. u goes along them (cm).
  float id = h1(ply + vQ.w*17.); float across = x*c1*TAU*.5*Y.w/Y.y; float on = (vS.y + fract(vS.x*.13)*7.)/c1 - across*turn;
  vec2 uv = vec2(on + across*.35, across - on*.35)*vec2(4.2, 3.6) + vec2(id*3.7, id*9.1);
  // Four sizes of them: single fibers when the user looks close, and soft tufts from far away.
  vec4 f = texture(uFiber, uv), f2 = texture(uFiber, uv*vec2(.8, .43) + .37), f3 = texture(uFiber, uv*vec2(1.9, 1.7) + .71), f4 = texture(uFiber, uv*vec2(.36, .21) + .19);
  float st = uBody[vSlot].w*.78; float hh = (f.r*.9 + f2.r*1.2 + f3.r*.6 + f4.r*1.5)/2.6 - .8077; float lean = f.g + f2.g + f3.g*.6 + f4.g - 1.8;
  N = normalize(N + A*lean*1.05*st);
  vec3 F = normalize(mix(P, T, .3) + A*(f.b - .5)*1.3*st); F = normalize(F - N*dot(F, N));
  // No two fibers take the dye in the same way: some are paler, some deeper. A ply also changes slowly on its way.
  float slow = (sin(on*2.1 + id*40.) + sin(on*4.7 + id*71.))*.5;
  vec3 C = dye(ply); C = max(C, 1.)*pow(clamp(C, .001, 1.), vec3(1. - clamp((hh*.65 + slow*.1)*st, -.5, .5))); vec3 k = loss(C);
  float op = open(vNear, N)*(1. - groove*.45*Y.z)*clamp(1. + hh*1.5*st, .35, 1.5); vec3 p = vP + D*Y.w*.05;
  vec3 deep = pass(groove*Y.z*.2*Y.w, k);
  vec3 c = wool(p, N, F, C, k, op)*deep; c *= max(.4, 1. + hh*1.3*st);
  c += shine(p, N, F, V, C, k, op, uSheen[vSlot])*deep;
  // Glass and lacquer: the window and the sky in it.
  float g = uSheen[vSlot].w;
  if (g > 0.) { vec3 H = normalize(uKeyDir + V); float rim = pow(1. - clamp(dot(D, V), 0., 1.), 5.); c += g*(uKeyCol*pow(clamp(dot(D, H), 0., 1.), 420.)*1.1 + uSkyCol*(.03 + .5*rim)*(D.y*.5 + .5)); }
  // Pale filling with some of the color of the wool around the gap, in the soft light that gets there.
  c = mix(c, (C*.5 + .3)*(uKeyCol*.45 + (uSkyCol + uGroundCol)*.5)*.34, vQ.z);
  o = give(c, 1.);
}
`;
// The light on one hair. bright: some hairs catch the light and some do not, so the user sees them on their own yarn.
const HAIR_LIGHT = `
in vec3 vA;
void hair(float a, vec3 T, float bright){
  vec3 V = normalize(uEye - vP); vec3 C = dye(0.); vec3 k = loss(C)*.8;
  // A single hair takes light from all sides, and light from behind goes through it.
  float back = pow(clamp(dot(-V, uKeyDir)*.5 + .5, 0., 1.), 3.); float op = mix(open(vNear, vD), 1., .35);
  vec3 c = uKeyCol*fromKey(vP, k)*along(T, uKeyDir)*(.78 + .9*back);
  if (uStill > .5) c += mix(uGroundCol, uSkyCol, uDomeDir.y*.5 + .5)*along(T, uDomeDir)*1.25*pass(wooly(uDomeMap, uDomeM, vP, vec2(0.)), k);
  else c += (uSkyCol + uGroundCol)*.42*op;
  c *= mix(.62, 1.5, bright*bright);
  vec3 H = normalize(uKeyDir + V); vec3 glint = uKeyCol*fromKey(vP, k)*lobe(dot(T, H), .05, .12)*(.1 + uSheen[vSlot].x)*.35*mix(vec3(1.), sqrt(C), .65);
  o = give(mix(C, sqrt(C), .12)*c + glint, a);
}
`;
const HAIR_FRAG = 'void main(){ hair((1. - vA.y*vA.y)*vA.x, normalize(vT), vA.z); }';
const FUZZ_FRAG = `
void main(){
  vec4 f = texture(uFiber, vA.xy); vec4 Z = uHair[vSlot];
  // A very hairy yarn has twice as many of them.
  if (Z.x > 1.) { vec4 g = texture(uFiber, vA.yx*vec2(.93, 1.) + vec2(.43, .17 + .29*vA.z)); g.r *= min(1., Z.x - 1.); g.b = 1. - g.b; if (g.r > f.r) f = g; }
  float a = f.r*min(1., Z.x)*(1. - .16*vA.z)*.88; if (a < .02) discard;
  float w = .5*atan(f.a*2. - 1., f.b*2. - 1.); vec3 T = normalize(vT), D = normalize(vD);
  hair(a, normalize(T*cos(w) + cross(T, D)*sin(w)), f.g);
}
`;

const head = SLOTS + CELL;
export const TUBE_VS = head + ROUND + PLY + OUT + TUBE_MAIN;
export const HAIR_VS = head + OUT + HAIR_MAIN;
export const FUZZ_VS = head + ROUND + OUT + FUZZ_MAIN;
const frag = SLOTS + COLOR + SHADOW + WOOL + PLY + FRAG_HEAD;
export const TUBE_FS = frag + TUBE_FRAG;
export const HAIR_FS = frag + HAIR_LIGHT + HAIR_FRAG;
export const FUZZ_FS = frag + HAIR_LIGHT + FUZZ_FRAG;
export const DEPTH_FS = 'void main(){}';
