/** Shader code shared by everything that gets drawn. */
import { ROOF_HEIGHT, STORE } from '../sim/layout.ts';
import { BAY_ROWS, HIGH_BAY } from './fixtures.ts';
import { SURFACES } from './surfaces.ts';

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);

export const FLAGS = { TURN: 1, METAL: 2, LEAF: 4, TINT: 8, MOVE: 16, CEIL: 32, SOAK: 64, LAMP: 128 } as const;

/** Dynamic spotlights the shader will accept at once. */
export const MAX_DYNAMIC = 10;

/** Lamp lookup: one-metre cells from this corner, two layers of four lamps for each storey. */
export const LAMP_GRID = { x: -64, z: -60, w: 128, d: 160 } as const;
/** Dimmer map: one-metre cells, ground storey then upper. */
export const DIMMER = { x: -40, z: -36, w: 96, d: 72 } as const;

export const COMMON = /* glsl */ `
#define PI 3.14159265
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.; a *= .5; } return s; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec3 toLinear(vec3 c) { return c * (c * (c * .305306011 + .682171111) + .012522878); }
`;

/** Which building you are in, and on which floor of it. The block has two; the warehouse is one tall room. */
export const PLACE = /* glsl */ `
bool within(vec3 p, vec3 a, vec3 b) { return all(greaterThan(p, a)) && all(lessThan(p, b)); }
float storey(vec3 p) { return p.y > 4.74 && p.x < -3.9 ? 1. : 0.; }
float insideStore(vec3 p) {
  return within(p, vec3(-4., -1., ${f(STORE.z0)}), vec3(${f(STORE.x1)}, ${f(ROOF_HEIGHT)}, ${f(STORE.z1)}))
    || within(p, vec3(${f(STORE.x0)}, -1., -15.), vec3(-3.9, ${f(ROOF_HEIGHT)}, ${f(STORE.z1)}))
    || within(p, vec3(-26., -1., ${f(STORE.z0)}), vec3(-3.9, 4.75, -14.9))
    || within(p, vec3(-17., 4., -27.), vec3(-3.9, 7.9, -14.9)) ? 1. : 0.;
}
`;

/**
 * The cut-away. As the camera lifts into the tablet view, a height plane sweeps
 * down and stops at each vertex's own cut height, so the roof peels off first
 * and room walls drop to waist height last. The upper storey can then be lifted
 * away like the next page of the instructions.
 */
export const CUT = /* glsl */ `
uniform float uCut, uClipY, uGone;
float cutEdge(vec3 p, float cutY, float up) {
  if (p.y < uClipY) discard;
  if (up * uGone > 0. && ign(floor(gl_FragCoord.xy) + 7.) < uGone * 1.02) discard;
  if (uCut <= 0. || cutY > 25.) return 0.;
  float top = mix(${f(ROOF_HEIGHT + 2.2)}, cutY, uCut);
  float n = uCut < 1. ? (h21(floor(p.xz * 7.) + floor(p.y * 7.) * 3.1) - .5) * .5 : 0.;
  float d = p.y - top - n;
  if (d > 0.) discard;
  return uCut < 1. ? smoothstep(-.16, 0., d) : 0.;
}
`;

/**
 * What goes in alpha: a number that is the same all over one stroke of the
 * drawing and different on the next. The last pass draws a line where it jumps.
 */
export const INK = /* glsl */ `
float inkOf(float stroke, float seed) { return stroke < .5 ? 0. : .08 + .84 * fract(stroke * .0713 + seed * 7.31); }
`;

export const LIGHTING = /* glsl */ `
${PLACE}
uniform float uTime;
uniform highp sampler3D uVolA0, uVolA1, uVolB0, uVolB1;
uniform sampler2D uDimmer;
uniform vec3 uVolMin, uVolSize;
uniform vec3 uCeil, uLamp, uDay;
uniform vec3 uKeyDir, uSunDir, uSunColor;
uniform vec3 uSkyTop, uSkyLow, uGround;
uniform float uWet, uSnow;
uniform highp sampler2DShadow uShadowS, uShadowD, uShadowM;
uniform mat4 uShadowMatS, uShadowMatD, uShadowMatM;
uniform vec4 uShadowTexel; uniform vec2 uShadowTall;
uniform highp usampler2D uLampGrid;
uniform highp sampler2D uLampData;
uniform vec4 uDynPos[${MAX_DYNAMIC}], uDynDir[${MAX_DYNAMIC}], uDynCol[${MAX_DYNAMIC}];
uniform int uDynCount;
uniform vec4 uPool;
uniform float uGain;

struct Sf { vec3 alb; float rough; float metal; vec3 emit; float trans; };

float D_ggx(float nh, float a2) { float d = nh * nh * (a2 - 1.) + 1.; return a2 / (PI * d * d + 1e-6); }
vec3 specular(vec3 N, vec3 V, vec3 L, float rough, vec3 F0) {
  vec3 H = normalize(V + L); float a = rough * rough;
  float nl = max(dot(N, L), 0.), nv = max(dot(N, V), 1e-3), nh = max(dot(N, H), 0.), vh = max(dot(V, H), 0.);
  float vis = .5 / (mix(2. * nl * nv, nl + nv, a) + 1e-4);
  return (F0 + (1. - F0) * pow(1. - vh, 5.)) * min(D_ggx(nh, max(a * a, 2e-4)) * vis * nl, 24.);
}
vec3 envBrdf(vec3 F0, float rough, float nv) {
  const vec4 c0 = vec4(-1., -.0275, -.572, .022), c1 = vec4(1., .0425, 1.04, -.04);
  vec4 q = rough * c0 + c1; float a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y;
  vec2 ab = vec2(-1.04, 1.04) * a + q.zw; return F0 * ab.x + ab.y;
}
// Irradiance from an average and a dominant direction, without the negative lobe.
float lobe(vec3 dir, vec3 n) {
  float k = min(length(dir), .96); if (k < 1e-3) return 1.;
  float q = .5 + .5 * dot(dir / k, n), p = 1. + 2. * k, a = (1. - k) / (1. + k);
  return a + (1. - a) * (p + 1.) * pow(max(q, 1e-3), p);
}
// How far up the dimmers are around here: ceiling rows, then lamps.
vec2 dimmed(vec3 p) {
  vec2 q = clamp((p.xz - vec2(${f(DIMMER.x)}, ${f(DIMMER.z)})) / vec2(${f(DIMMER.w)}, ${f(DIMMER.d)}), vec2(.008), vec2(.992));
  return texture(uDimmer, vec2(q.x, (q.y + storey(p)) * .5)).rg;
}
// The rows of high-bays over the racks, smeared along a satin floor.
float highBays(vec3 p, vec3 R, float rough) {
  if (R.y < .05 || p.x < -4.) return 0.;
  float t = (${f(HIGH_BAY)} - p.y) / R.y; vec3 h = p + R * t;
  float row = (h.z + ${f(-BAY_ROWS[0])}) / 4.7; float dz = (row - clamp(floor(row + .5), 0., 6.)) * 4.7;
  float s = .09 + rough * rough * t * .62;
  return (.09 / s) * exp(-(dz * dz) / (s * s)) * smoothstep(48., 45., h.x) * smoothstep(6., 9., h.x);
}
vec3 sky(vec3 d) {
  float h = clamp(d.y, -1., 1.);
  vec3 c = mix(uSkyLow, uSkyTop, pow(max(h, 0.), .55));
  return h < 0. ? mix(uSkyLow, uGround, smoothstep(0., -.12, h)) : c;
}
const vec2 DISK[12] = vec2[12](vec2(-.326, -.406), vec2(-.840, -.074), vec2(-.696, .457), vec2(-.203, .621), vec2(.962, -.195), vec2(.473, -.480),
  vec2(.519, .767), vec2(.185, -.893), vec2(.507, .064), vec2(.896, .412), vec2(-.322, -.933), vec2(-.792, -.598));
// Spelled with gradients of nothing: that is the only form Direct3D turns into a plain fetch.
#define AT(m, c) textureGrad(m, c, vec2(0.), vec2(0.))
float pcf(highp sampler2DShadow m, vec3 c, vec2 radius) {
  if (any(lessThan(c.xy, vec2(.001))) || any(greaterThan(c.xy, vec2(.999))) || c.z > 1.) return 1.;
#ifdef SOFT_SHADOWS
  float a = ign(gl_FragCoord.xy) * 6.2831; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a)); float s = 0.;
  for (int i = 0; i < 12; i++) s += AT(m, vec3(c.xy + r * DISK[i] * radius, c.z));
  return s / 12.;
#else
  return AT(m, c);
#endif
}
// People and trolleys, as the ceiling sees them.
float underfoot(vec3 P, vec3 N) { return pcf(uShadowD, (uShadowMatD * vec4(P + N * .03 + uKeyDir * .02, 1.)).xyz, vec2(uShadowTexel.y)); }
// The winter sun, wherever a window lets it in.
float sunlit(vec3 P, vec3 N) {
#ifdef SKINNED
  // Their shadow is cast by a plainer figure than the one being lit, so stand well clear of it.
  vec3 o = P + N * .05 + uSunDir * .075;
#else
  vec3 o = P + N * .045 + uSunDir * .03;
#endif
  float s = pcf(uShadowS, (uShadowMatS * vec4(o, 1.)).xyz, uShadowTexel.x * vec2(1., 1. / uShadowTall.x));
  return s <= 0. ? 0. : min(s, pcf(uShadowM, (uShadowMatM * vec4(o, 1.)).xyz, uShadowTexel.z * vec2(1., 1. / uShadowTall.y)));
}
// The lamps near this square metre, each with its own cone and highlight.
void lamps(Sf s, vec3 P, vec3 N, vec3 V, vec3 F0, float shade, inout vec3 dif, inout vec3 spc) {
  ivec2 cell = ivec2(floor(P.xz - vec2(${f(LAMP_GRID.x)}, ${f(LAMP_GRID.z)}))); if (any(lessThan(cell, ivec2(0))) || cell.x > ${LAMP_GRID.w - 1} || cell.y > ${LAMP_GRID.d - 1}) return;
  int base = storey(P) > .5 ? ${LAMP_GRID.d * 2} : 0;
  for (int layer = 0; layer < 2; layer++) {
    uvec4 ids = texelFetch(uLampGrid, ivec2(cell.x, base + cell.y + layer * ${LAMP_GRID.d}), 0);
    for (int k = 0; k < 4; k++) {
      int id = int(ids[k]); if (id == 0) return;
      vec4 a = texelFetch(uLampData, ivec2(id, 0), 0), b = texelFetch(uLampData, ivec2(id, 1), 0), d = texelFetch(uLampData, ivec2(id, 2), 0), r = texelFetch(uLampData, ivec2(id, 3), 0);
      if (b.r + b.g <= 0. || P.x < r.x || P.z < r.y || P.x > r.z || P.z > r.w) continue;
      vec3 L = a.xyz - P; float d2 = dot(L, L); if (d2 > a.w * a.w) continue;
      float dist = sqrt(d2); L /= dist;
      float fall = 1. - pow(dist / a.w, 4.); fall = fall * fall / (d2 + .09);
      if (d.w > -.5) fall *= smoothstep(d.w, mix(d.w, 1., .55), dot(-L, d.xyz));
      else fall *= mix(1., .32, smoothstep(.1, .6, -L.y) * b.w) * (P.y < d.y ? .08 : 1.);
      float nl = dot(N, L); float wrap = s.trans * max(-nl, 0.) * .6; nl = max(nl, 0.);
      if (nl + wrap <= 0.) continue;
      float sh = mix(1., shade, .7 * max(L.y, 0.));
      vec3 c = b.rgb * uLamp * fall * sh;
      dif += c * (nl + wrap); spc += c * specular(N, V, L, max(s.rough, .2), F0);
    }
  }
}
void dynamicLights(Sf s, vec3 P, vec3 N, vec3 V, vec3 F0, inout vec3 dif, inout vec3 spc) {
  for (int i = 0; i < uDynCount; i++) {
    vec3 L = uDynPos[i].xyz - P; float d2 = dot(L, L), range = uDynPos[i].w; if (d2 > range * range) continue;
    float dist = sqrt(d2); L /= dist; float fall = 1. - pow(dist / range, 4.); fall = fall * fall / (d2 + .25);
    if (uDynDir[i].w > -.5) fall *= smoothstep(uDynDir[i].w, mix(uDynDir[i].w, 1., .4), dot(-L, uDynDir[i].xyz));
    vec3 c = uDynCol[i].rgb * fall; dif += c * max(dot(N, L), 0.); spc += c * specular(N, V, L, max(s.rough, .14), F0);
  }
}
float caustics(vec2 p, float t) {
  float c = 0.; for (int i = 0; i < 3; i++) { float k = float(i); p += .6 * vec2(sin(t * .7 + p.y * 1.7 + k), cos(t * .6 + p.x * 1.5 + k * 2.)); c += 1. / (.35 + abs(sin(p.x + t * .3) + cos(p.y - t * .2)) * 3.); }
  return clamp(c / 3. - .32, 0., 1.);
}
// Everything that reaches a point, seen from V. "soft" is baked soft shadow, on floors.
vec3 shade(Sf s, vec3 P, vec3 N, vec3 V, float soft, bool ground) {
  vec3 F0 = mix(vec3(.034), s.alb, s.metal); vec3 kd = s.alb * (1. - s.metal);
  float nv = max(dot(N, V), 1e-3); vec3 R = reflect(-V, N);
  float mv = underfoot(P, N), sun = max(dot(N, uSunDir), 0.);
  bool lit = uSunColor.r > .001 && (sun > 0. || s.trans > 0.); float sh = lit ? sunlit(P, N) : 0.;
  vec3 dif = vec3(0.), spc = vec3(0.), brdf = envBrdf(F0, s.rough, nv);
  if (insideStore(P + N * .22) > .5) {
    vec3 q = (P + N * .26 - uVolMin) / uVolSize;
    vec4 a0 = texture(uVolA0, q), a1 = texture(uVolA1, q), b0 = texture(uVolB0, q), b1 = texture(uVolB1, q);
    vec2 dim = dimmed(P); vec3 ceil = uCeil * dim.x, glow = uLamp * dim.y, dd = vec3(b0.a, a1.a, b1.a);
    // Overhead light is what a passer-by takes away; bounced light and windows come round them.
    float over = mix(1., mv, .30 + .42 * max(N.y, 0.)), amb = ground ? mix(1., soft, .62) : 1.;
    dif += (a0.rgb * ceil * lobe(a1.xyz, N) * over + b0.rgb * glow * lobe(b1.xyz, N) + uDay * a0.a * lobe(dd, N) * mix(1., mv, .25)) * amb;
    if (s.trans > 0.) dif += s.trans * .5 * (a0.rgb * ceil * lobe(a1.xyz, -N) + b0.rgb * glow);
    lamps(s, P, N, V, F0, mv, dif, spc);
    vec3 rad = a0.rgb * ceil * mix(lobe(a1.xyz, R), 1., .35) + b0.rgb * glow * lobe(b1.xyz, R) + uDay * a0.a * lobe(dd, R);
    if (ground) rad += ceil * highBays(P, R, s.rough) * 7.;
    spc += rad * brdf * mix(1., amb, .6);
    float near = uPool.z > 0. ? smoothstep(uPool.z + 1.6, uPool.z - 1., distance(P.xz, uPool.xy)) * smoothstep(3.4, .1, P.y) : 0.;
    if (near > 0. && !ground) dif += near * caustics(P.xz * 1.7 + P.y * 1.3, uTime) * .5 * ceil * (.35 + .65 * max(-N.y, 1. - abs(N.y)));
  } else {
    vec3 up = mix(uGround * .55 + uSkyLow * .12, uSkyTop * .72 + uSkyLow * .28, N.y * .5 + .5);
    // Snow lights a wall from below.
    up += uSnow * uSkyLow * .32 * (.5 - .5 * N.y);
    dif += up * (ground ? mix(1., soft, .6) : 1.) * mix(1., mv, .35 * max(N.y, 0.));
    spc += sky(R) * brdf;
    lamps(s, P, N, V, F0, 1., dif, spc);
  }
  if (lit) { dif += uSunColor * sh * (sun + s.trans * max(-dot(N, uSunDir), 0.) * .6); spc += uSunColor * sh * specular(N, V, uSunDir, max(s.rough, .28), F0); }
  dynamicLights(s, P, N, V, F0, dif, spc);
  return (kd * dif + spc) * uGain + s.emit;
}
// Air: next to nothing indoors, whatever the coast is doing outdoors.
uniform vec3 uHaze; uniform vec2 uHazeAmount;
vec3 haze(vec3 c, vec3 P, vec3 eye) {
  // A wall lies exactly on the line between in and out, so ask about the air in front of it.
  float d = distance(P, eye); bool in1 = insideStore(P + (eye - P) * (.05 / max(d, .05))) > .5;
  float k = 1. - exp(-max(d - 6., 0.) * (in1 ? uHazeAmount.x : uHazeAmount.y));
  return mix(c, (in1 ? uHaze : uSkyLow) * uGain, k);
}
`;

const sizes = `const float SIZE[${SURFACES.length}] = float[${SURFACES.length}](${SURFACES.map((s) => f(s.size)).join(', ')});`;

/** Samples the surface array along the dominant axis. Normals come back in the mesh's own space. */
export const SURFACE = /* glsl */ `
uniform highp sampler2DArray uSurf;
${sizes}
vec4 surfaceAt(int layer, vec3 loc, vec3 ln, bool turn, float seed, float detail, out vec3 bent) {
  vec3 an = abs(ln), dx = dFdx(loc), dy = dFdy(loc); vec2 uv, gx, gy; vec3 T, B;
  if (an.y >= max(an.x, an.z) - .001) { uv = loc.xz; gx = dx.xz; gy = dy.xz; T = vec3(1, 0, 0); B = vec3(0, 0, 1); }
  else if (an.x > an.z) { uv = loc.zy; gx = dx.zy; gy = dy.zy; T = vec3(0, 0, 1); B = vec3(0, 1, 0); }
  else { uv = loc.xy; gx = dx.xy; gy = dy.xy; T = vec3(1, 0, 0); B = vec3(0, 1, 0); }
  if (turn) { uv = uv.yx; gx = gx.yx; gy = gy.yx; vec3 t = T; T = B; B = t; }
  float k = 1. / SIZE[layer];
  vec4 t = textureGrad(uSurf, vec3(uv * k + vec2(seed * 7.3, seed * 3.1), float(layer)), gx * k, gy * k);
  vec2 n = (t.xy * 2. - 1.) * detail;
  bent = normalize(ln + T * n.x + B * n.y);
  return t;
}
`;
