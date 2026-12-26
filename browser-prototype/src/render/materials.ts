/**
 * Materials. One lighting model, a handful of vertex paths into it, and one
 * habit: everything opaque writes a number into alpha that says which stroke of
 * the drawing it belongs to, for the contour pass at the end.
 */
import {
  AddEquation,
  BackSide,
  Color,
  CustomBlending,
  DoubleSide,
  type DataTexture,
  FrontSide,
  GLSL3,
  Matrix4,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  type Side,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three';
import { LEAK_AT } from '../sim/layout.ts';
import { COMMON, CUT, INK, LIGHTING, MAX_DYNAMIC, SURFACE } from './glsl.ts';

export const lin = (hex: number): Color => new Color(hex).convertSRGBToLinear();

/** Every material points at these same boxes, so one write reaches them all. */
export const U = {
  uTime: { value: 0 },
  uCut: { value: 0 },
  uClipY: { value: -1000 },
  /** The upper storey on the tablet: metres it has been raised, and how much of it is left to see. */
  uLift: { value: 0 },
  uGone: { value: 0 },
  /** Whether people upstairs may drop shadows: not while we are looking at the floor below them. */
  uCastUp: { value: 1 },
  uGain: { value: 1 },
  uSurf: { value: null as unknown },
  uAtlas: { value: null as unknown },
  uPaper: { value: null as unknown },
  uPoster: { value: null as unknown },
  uVolA0: { value: null as unknown },
  uVolA1: { value: null as unknown },
  uVolB0: { value: null as unknown },
  uVolB1: { value: null as unknown },
  uDimmer: { value: null as unknown },
  uVolMin: { value: new Vector3() },
  uVolSize: { value: new Vector3(1, 1, 1) },
  uCeil: { value: new Vector3(1, 1, 1) },
  uLamp: { value: new Vector3(1, 1, 1) },
  uDay: { value: new Vector3(1, 1, 1) },
  /** Roughly where indoor light falls from. Only used for the shadows people stand in. */
  uKeyDir: { value: new Vector3(-0.16, 1, 0.12).normalize() },
  uSunDir: { value: new Vector3(-0.3, 0.2, 0.9).normalize() },
  uSunColor: { value: new Vector3(0, 0, 0) },
  uSkyTop: { value: new Vector3(0.5, 0.6, 0.75) },
  uSkyLow: { value: new Vector3(0.7, 0.74, 0.78) },
  uGround: { value: new Vector3(0.2, 0.2, 0.2) },
  uHaze: { value: new Vector3(0.5, 0.45, 0.4) },
  /** Per metre: indoors, outdoors. */
  uHazeAmount: { value: new Vector2(0.0016, 0.006) },
  uWet: { value: 0 },
  uSnow: { value: 0 },
  uShadowS: { value: null as unknown },
  uShadowD: { value: null as unknown },
  uShadowM: { value: null as unknown },
  uShadowMatS: { value: new Matrix4() },
  uShadowMatD: { value: new Matrix4() },
  uShadowMatM: { value: new Matrix4() },
  /** Blur radii in map units: sun on the building, people underfoot, people in the sun. */
  uShadowTexel: { value: new Vector4(0.0004, 0.002, 0.001, 0) },
  /** How squashed the two sun maps are. */
  uShadowTall: { value: new Vector2(1, 1) },
  uLampGrid: { value: null as unknown },
  uLampData: { value: null as unknown },
  uDynPos: { value: Array.from({ length: MAX_DYNAMIC }, () => new Vector4()) },
  uDynDir: { value: Array.from({ length: MAX_DYNAMIC }, () => new Vector4(0, -1, 0, -1)) },
  uDynCol: { value: Array.from({ length: MAX_DYNAMIC }, () => new Vector4()) },
  uDynCount: { value: 0 },
  /** Flood: centre x, z, radius, depth 0..1. */
  uPool: { value: new Vector4(0, 0, 0, 0) },
  uSoak: { value: 0 },
  uSoft: { value: null as unknown },
  uSoftUp: { value: null as unknown },
  uReflect: { value: null as unknown },
  uReflectMat: { value: new Matrix4() },
  uReflectOn: { value: 0 },
};
export type Uniforms = typeof U;

const VERTEX = /* glsl */ `
${COMMON}
in vec4 aNormal, aColor, aSurf;
#ifdef INSTANCED
in vec4 iA, iB, iC;
#endif
uniform float uTime, uLift, uCastUp;
out vec3 vPos, vLoc, vLn; out vec4 vCol, vTint; flat out vec4 vSurf; flat out vec2 vRot; out float vSeed; out vec3 vFace; flat out float vUp;
void main() {
  vec3 p = position, n = aNormal.xyz; int flags = int(aSurf.y + .5);
  vCol = aColor; vSurf = aSurf; vSeed = aNormal.w; vTint = vec4(1.); vRot = vec2(1., 0.); vFace = p;
#ifdef UPPER
  vUp = 1.;
#else
  vUp = 0.;
#endif
#ifdef INSTANCED
  vUp = iA.y > 4.4 && iA.x < -3.9 ? 1. : 0.;
  if ((flags & 16) != 0) p.y += iC.w;
  p *= iB.xyz; vLoc = p; vLn = n; vSeed = iB.w; vTint = iC;
  vRot = vec2(cos(iA.w), sin(iA.w));
  p = vec3(p.x * vRot.x + p.z * vRot.y, p.y, -p.x * vRot.y + p.z * vRot.x) + iA.xyz;
#else
  vLoc = p; vLn = n; p = (modelMatrix * vec4(p, 1.)).xyz; vRot = vec2(modelMatrix[0].x, modelMatrix[2].x);
#endif
  if ((flags & 4) != 0) { float w = sin(uTime * 1.1 + p.x * 1.7 + p.z * 1.3) + .5 * sin(uTime * 2.3 + p.x * 4. + p.y * 3.); p.xz += w * vec2(.006, .004) * (p.z > 34. ? 4. : 1.); }
  vPos = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p + vec3(0., uLift * vUp, 0.), 1.);
#ifdef CASTING
  if (vUp > uCastUp) gl_Position = vec4(2., 2., 2., 1.);
#endif
}`;

export const FRAGMENT = /* glsl */ `
${COMMON}
${CUT}
${LIGHTING}
${SURFACE}
${INK}
in vec3 vPos, vLoc, vLn; in vec4 vCol, vTint; flat in vec4 vSurf; flat in vec2 vRot; in float vSeed; in vec3 vFace; flat in float vUp;
uniform float uSoak, uLift;
#ifdef CARTON
uniform sampler2D uPoster;
#endif
#ifdef SKINNED
in vec3 vNor;
void dressed(inout Sf s, vec3 ln, float m, float seed, float dist);
#endif
layout(location = 0) out vec4 outColor;
void main() {
  int flags = int(vSurf.y + .5), packed = int(vSurf.x + .5), layer = packed & 15;
  float edge = cutEdge(vPos, vSurf.w * .1, vUp);
  vec3 ln = normalize(vLn), bent, eye = cameraPosition - vec3(0., uLift * vUp, 0.);
  vec3 V = normalize(eye - vPos);
  float far = clamp(1. - distance(eye, vPos) / 34., 0., 1.);
  vec4 t = surfaceAt(layer, vLoc, ln, (flags & 1) != 0, vSeed, (layer == 2 || layer == 3 ? .5 : .85) * far, bent);
#ifdef SKINNED
  vec3 N = normalize(vNor);
  { // The weave was painted on the dummy; the slope between neighbouring pixels says which way it points now.
    vec3 l1 = dFdx(vLoc), l2 = dFdy(vLoc), p1 = dFdx(vPos), p2 = dFdy(vPos), d = bent - ln; float a = dot(l1, l1), b = dot(l1, l2), c = dot(l2, l2), e = dot(d, l1), g = dot(d, l2), k = a * c - b * b;
    if (k > 1e-18) { vec2 q = clamp(vec2(c * e - b * g, a * g - b * e) / k, -900., 900.); N = normalize(N + (p1 * q.x + p2 * q.y) * 2.3); } }
#else
  vec3 N = normalize(vec3(bent.x * vRot.x + bent.z * vRot.y, bent.y, -bent.x * vRot.y + bent.z * vRot.x));
#endif
  Sf s; s.metal = (flags & 2) != 0 ? 1. : 0.; s.trans = (flags & 4) != 0 ? .7 : 0.;
  vec3 base = toLinear(vCol.rgb); if ((flags & 8) != 0) base *= vTint.rgb;
  float m = t.z * 2.; s.alb = base * m;
  if (layer == 2 || layer == 3) s.alb = base * mix(vec3(1.), vec3(m, m * m * 1.0, m * m * m), .8);
  s.rough = clamp(vSurf.z / 255. * t.w * 2., .05, 1.); s.emit = vec3(0.);
#ifdef SKINNED
  dressed(s, ln, m, vSeed, distance(eye, vPos));
#endif
#ifdef CARTON
  // Tape over the seam and a printed label on the long faces.
  vec3 fa = vFace; float ay = abs(ln.y);
  float tape = ay > .7 ? smoothstep(.052, .047, abs(fa.z)) : abs(ln.x) > .7 ? smoothstep(.052, .047, abs(fa.z)) * step(.72, fa.y) : 0.;
  s.alb = mix(s.alb, s.alb * vec3(1.16, 1.06, .86) + .015, tape * .8); s.rough = mix(s.rough, .3, tape);
  float seam = ay > .7 ? smoothstep(.006, .0, abs(fa.z)) : 0.; s.alb *= 1. - .45 * seam;
  if (abs(ln.z) > .7 && vTint.w >= 0.) {
    vec2 uv = vec2(fa.x * sign(ln.z), fa.y - .5) + .5; float k = floor(vTint.w + .5);
    vec2 g = vec2(mod(k, 4.), floor(k / 4.)); vec2 a = (g + vec2(clamp(uv.x, .004, .996), 1. - clamp(uv.y, .004, .996))) / 8.;
    vec4 l = texture(uPoster, vec2(a.x, 1. - a.y)); s.alb = mix(s.alb, l.rgb, l.a * .94); s.rough = mix(s.rough, .5, l.a);
  }
#endif
  if ((flags & 64) != 0 && uSoak > 0.) {
    float reach = smoothstep(uPool.z + .8, uPool.z - .5, distance(vPos.xz, uPool.xy));
    float line = (.10 + .42 * uSoak) * reach + .06 * (vnoise(vPos.xz * 9.) - .5);
    float wet = smoothstep(line + .05, line - .02, vPos.y) * reach; s.alb *= mix(vec3(1.), vec3(.42, .38, .34), wet); s.rough = mix(s.rough, .28, wet);
  }
  float glow = vCol.a * 8.; vec3 group = vec3(1.);
  if ((flags & 32) != 0) group = uCeil; else if ((flags & 128) != 0) group = uLamp * dimmed(vPos).y;
#ifdef SKINNED
  s.emit *= .8;
#else
  s.emit = base * glow * group;
#endif
#ifdef SKINNED
  // Dark coats on a grey floor disappear from a hundred metres up, so everyone is a little brighter there.
  s.alb = mix(s.alb, s.alb * 1.5 + .012, uCut);
#endif
  if (uWet + uSnow > 0. && insideStore(vPos) < .5) { float up = smoothstep(.2, .8, N.y); s.alb *= 1. - .38 * uWet * (.35 + .65 * up); s.rough = mix(s.rough, .16, uWet * up * .8);
#ifndef SKINNED
    // Snow settles on anything flat that holds still.
    float cap = uSnow * smoothstep(.55, .9, N.y + .22 * (fbm(vPos.xz * 1.9) - .5)) * step(.3, vSurf.z / 255.); s.alb = mix(s.alb, vec3(.78, .82, .87), cap); s.rough = mix(s.rough, .95, cap);
#endif
  }
  s.emit += vec3(.05, .13, .30) * edge * 1.6;
#ifdef EXTRA
  EXTRA
#endif
  vec3 c = shade(s, vPos, N, V, 1., false);
  float seed = vSeed;
  outColor = vec4(haze(c, vPos, eye), glow > 1.5 ? 0. : inkOf(float(packed >> 4), seed));
}`;

const DEPTH_FRAGMENT = 'void main() {}';

export interface SolidOptions {
  instanced?: boolean;
  carton?: boolean;
  side?: Side;
  soft: boolean;
  /** Belongs to the storey that lifts off. */
  upper?: boolean;
}

export function solid(o: SolidOptions): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: U,
    defines: { ...(o.instanced && { INSTANCED: '' }), ...(o.carton && { CARTON: '' }), ...(o.soft && { SOFT_SHADOWS: '' }), ...(o.upper && { UPPER: '' }) },
    side: o.side ?? FrontSide,
  });
}

export function depthOnly(instanced: boolean, side: Side = DoubleSide): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: DEPTH_FRAGMENT,
    uniforms: U,
    defines: { CASTING: '', ...(instanced && { INSTANCED: '' }) },
    side,
    colorWrite: false,
  });
}

// ---------------------------------------------------------------- printed things

const SIGN_VERTEX = /* glsl */ `
in vec4 aNormal, aSurf; in vec2 aUv; uniform float uLift;
out vec3 vPos, vN; out vec2 vUv; flat out vec4 vSurf;
void main() { vPos = (modelMatrix * vec4(position, 1.)).xyz; vN = mat3(modelMatrix) * aNormal.xyz; vUv = aUv; vSurf = aSurf; vec3 p = vPos;
#ifdef UPPER
  p.y += uLift;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;
const SIGN_UP = /* glsl */ `
#ifdef UPPER
  const float UP = 1.;
#else
  const float UP = 0.;
#endif
`;

const SIGN_FRAGMENT = /* glsl */ `
${COMMON}
${CUT}
${LIGHTING}
${SIGN_UP}
in vec3 vPos, vN; in vec2 vUv; flat in vec4 vSurf;
uniform sampler2D uAtlas, uPaper, uPoster; uniform float uLift;
layout(location = 0) out vec4 outColor;
void main() {
  cutEdge(vPos, vSurf.w * .1, UP); vec3 eye = cameraPosition - vec3(0., uLift * UP, 0.);
  // Three sheets: signage, the paper that gets reprinted, and the big pictures.
  int flags = int(vSurf.y + .5), sheet = flags & 3; vec2 gx = dFdx(vUv), gy = dFdy(vUv);
  vec4 t = sheet == 0 ? textureGrad(uAtlas, vUv, gx, gy) : sheet == 1 ? textureGrad(uPaper, vUv, gx, gy) : textureGrad(uPoster, vUv, gx, gy);
  if (t.a < .02) discard; vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
  Sf s; s.alb = t.rgb; s.rough = vSurf.z / 255.; s.metal = 0.; s.trans = 0.;
  s.emit = t.rgb * vSurf.x / 32. * ((flags & 128) != 0 ? uLamp * dimmed(vPos).y : (flags & 32) != 0 ? uCeil * dimmed(vPos).x : vec3(1.));
#ifndef DECAL
  // Lettering stays sharp however close somebody stands.
  if (t.a < .995) { s.alb = min(t.rgb / max(t.a, .3), vec3(1.)); float w = clamp(fwidth(t.a) * .7, .02, .5); t.a = smoothstep(.5 - w, .5 + w, t.a); if (t.a < .01) discard; }
#else
  // Paint wears where people walk.
  float worn = smoothstep(.30, .62, fbm(vPos.xz * 2.7) + .25 * vnoise(vPos.xz * 23.)); t.a *= mix(.45, .96, worn);
  if (uWet + uSnow > 0. && insideStore(vPos) < .5) { s.alb *= 1. - .3 * uWet; s.rough = mix(s.rough, .2, uWet); t.a *= 1. - uSnow * smoothstep(.35, .6, fbm(vPos.xz * .55 + 4.)); }
#endif
  vec3 c = shade(s, vPos, N, normalize(eye - vPos), 1., false);
  c = haze(c, vPos, eye);
  outColor = vec4(c * t.a, t.a);
}`;

/** Lays colour over what is there and leaves the contour numbers alone. */
const OVER = { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

export function signs(soft: boolean, decal: boolean, upper = false): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: SIGN_VERTEX,
    fragmentShader: SIGN_FRAGMENT,
    uniforms: U,
    defines: { ...(soft && { SOFT_SHADOWS: '' }), ...(decal && { DECAL: '' }), ...(upper && { UPPER: '' }) },
    transparent: true,
    depthWrite: !decal,
    ...OVER,
    polygonOffset: true,
    polygonOffsetFactor: decal ? -2 : -1,
    polygonOffsetUnits: decal ? -4 : -2,
  });
}

// ---------------------------------------------------------------- glass

const GLASS_FRAGMENT = /* glsl */ `
${COMMON}
${CUT}
${LIGHTING}
in vec3 vPos, vLoc, vLn; in vec4 vCol, vTint; flat in vec4 vSurf; flat in vec2 vRot; in float vSeed; in vec3 vFace; flat in float vUp;
uniform float uLift;
layout(location = 0) out vec4 outColor;
void main() {
  cutEdge(vPos, vSurf.w * .1, vUp);
  vec3 eye = cameraPosition - vec3(0., uLift * vUp, 0.), N = normalize(vec3(vLn.x * vRot.x + vLn.z * vRot.y, vLn.y, -vLn.x * vRot.y + vLn.z * vRot.x)), V = normalize(eye - vPos); if (dot(N, V) < 0.) N = -N;
  float smear = fbm(vPos.xy * 1.3 + vPos.z) ; N = normalize(N + .012 * (smear - .5));
  float f = .04 + .96 * pow(1. - max(dot(N, V), 0.), 5.);
  Sf s; s.alb = vec3(.02); s.rough = .06; s.metal = 0.; s.emit = vec3(0.); s.trans = 0.;
  vec3 c = shade(s, vPos, N, V, 1., false);
  float body = vCol.a * .9; vec3 tint = toLinear(vCol.rgb);
  if (vPos.z > 33.7 && uWet > 0.) { vec2 g = vec2(vPos.x * 26., vPos.y * 9. + uTime * (.4 + h11(floor(vPos.x * 26.)) * 1.4)); float drop = smoothstep(.34, .1, length(fract(g) - .5)) * step(.78, h21(floor(g))); c += drop * .25 * uSkyLow; f += drop * .2; }
  // Two long diagonal strokes: how anybody draws glass.
  float slash = smoothstep(.03, .0, abs(fract((vPos.x + vPos.z) * .37 + vPos.y * .52) - .5) - .012) + .7 * smoothstep(.02, .0, abs(fract((vPos.x + vPos.z) * .37 + vPos.y * .52 + .07) - .5) - .004);
  float a = clamp(f + body + slash * .10, 0., .9);
  outColor = vec4(haze(c + (tint * body * .25 + slash * .05) * mix(uSkyLow, vec3(1.), .5), vPos, eye), a);
}`;

export function glass(upper = false, instanced = false): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: GLASS_FRAGMENT,
    uniforms: U,
    defines: { ...(upper && { UPPER: '' }), ...(instanced && { INSTANCED: '' }) },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    ...OVER,
  });
}

// ---------------------------------------------------------------- floors

/** What a square metre of floor is made of, as painted into the plan by `plan.ts`. */
export const GROUND = { CONCRETE: 0, SCREED: 1, STREET: 2, ASPHALT: 3, PAVERS: 4, YARD: 5, FIELD: 6, SHORE: 7 } as const;

const FLOOR_VERTEX = /* glsl */ `
in vec4 aSurf; uniform float uLift;
out vec3 vPos; flat out vec4 vSurf;
void main() { vPos = position; vSurf = aSurf; vec3 p = position;
#ifdef UPPER
  p.y += uLift;
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`;

/** A blurred look into the mirrored view. Only standing water gets one. */
const MIRROR = /* glsl */ `
uniform sampler2D uReflect; uniform mat4 uReflectMat; uniform float uReflectOn;
vec3 mirrorAt(vec3 p, vec2 warp, float blur) {
  vec4 q = uReflectMat * vec4(p, 1.); vec2 uv = q.xy / q.w * .5 + .5 + warp;
  if (blur < .2) return textureLod(uReflect, uv, 0.).rgb;
  float a = ign(gl_FragCoord.xy) * 6.2831; vec3 c = vec3(0.); float w = 0.;
  for (int i = 0; i < 6; i++) { float k = (float(i) + .5) / 6.; float an = a + float(i) * 2.4; vec2 o = vec2(cos(an) * .55, sin(an) * 1.5) * sqrt(k) * blur * .0042; vec3 s = textureLod(uReflect, clamp(uv + o, .002, .998), 1. + blur * .55).rgb; c += min(s, vec3(6.)); w += 1.; }
  return c / w;
}
`;

const FLOOR_FRAGMENT = /* glsl */ `
${COMMON}
${CUT}
${LIGHTING}
${SURFACE}
${SIGN_UP}
in vec3 vPos; flat in vec4 vSurf;
uniform sampler2D uPlan, uSoftMap; uniform vec4 uPlanRect, uSoftRect, uPatch, uTile; uniform float uLift;
layout(location = 0) out vec4 outColor;
float line(float x, float w) { float d = abs(fract(x + .5) - .5); float a = fwidth(x) * .75; return smoothstep(w + a, max(w - a, 0.), d) * clamp(w / max(a, 1e-5) * 2., 0., 1.); }
void main() {
  if (vPos.y < uClipY) discard;
  if (UP * uGone > 0. && ign(floor(gl_FragCoord.xy) + 7.) < uGone * 1.02) discard;
  vec3 eye = cameraPosition - vec3(0., uLift * UP, 0.), N = vec3(0., 1., 0.), bent, V = normalize(eye - vPos); float dist = distance(eye, vPos);
  vec2 pu = (vPos.xz - uPlanRect.xy) / uPlanRect.zw; bool mapped = all(greaterThan(pu, vec2(0.))) && all(lessThan(pu, vec2(1.)));
  int id = mapped ? int(texelFetch(uPlan, ivec2(pu * vec2(textureSize(uPlan, 0))), 0).r * 255. + .5) : ${GROUND.FIELD};
  vec4 plan = mapped ? texture(uPlan, pu) : vec4(0., 0., 1., 0.); float wear = plan.g, drift = plan.b;
  // The beach: past the last kerb it is all shore, and the snow stops where the tide does.
  if (UP < .5 && vPos.z > 97.5) { id = ${GROUND.SHORE}; drift *= smoothstep(-.62, -.12, vPos.y); }
  bool outside = id >= ${GROUND.ASPHALT}; float fade = clamp(1. - dist / 26., 0., 1.);
  vec4 t = surfaceAt(outside ? 12 : 1, vPos, N, false, 0., .4 * fade, bent); float m = t.z * 2.;
  float big = fbm(vPos.xz * .11), mid = fbm(vPos.xz * .6 + 9.);
  Sf s; s.metal = 0.; s.emit = vec3(0.); s.trans = 0.; float near = smoothstep(80., 14., dist * (1. - uCut));
  if (id == ${GROUND.CONCRETE}) {
    // Pale, cold, and power-floated by somebody who knew how.
    s.alb = mix(vec3(.36, .365, .36), vec3(.42, .42, .41), big) * mix(1., m, .45) * (.95 + .1 * mid); s.rough = .52;
    float cut = max(line(vPos.x / 6. , .0014), line((vPos.z + 1.0) / 4.7, .0014)); s.alb *= 1. - .5 * cut * near; s.rough += .2 * cut;
    s.alb *= .985 + .03 * h21(floor(vec2(vPos.x / 6. + .5, (vPos.z + 1.0) / 4.7 + .5)));
    s.rough = mix(s.rough, .40, wear); s.alb *= 1. - .10 * wear * (.4 + .6 * mid);
    if (uPatch.w > 0.) { vec2 q = abs(vPos.xz - uPatch.xy) - uPatch.zw; float d = max(q.x, q.y); float dust = smoothstep(.0, .035, d) * smoothstep(1.1, .02, d); s.alb *= 1. - .16 * dust * (.6 + .4 * mid); s.rough += .22 * dust; s.alb *= 1. + .10 * smoothstep(.01, -.01, d); }
    { vec2 q = abs(vPos.xz - uTile.xy) - uTile.zw; float d = max(q.x, q.y); s.alb = mix(s.alb, s.alb * vec3(1.12, 1.05, .94), smoothstep(.006, -.006, d)); s.alb *= 1. - .5 * smoothstep(.014, .0, abs(d)); }
  } else if (id == ${GROUND.SCREED}) {
    // Terrazzo with a few chips in it. The chips are what is left of the old cannery.
    s.alb = mix(vec3(.44, .41, .36), vec3(.50, .465, .41), big) * (.97 + .06 * mid); s.rough = .55;
    vec2 g = vPos.xz * 7.5, c = floor(g); float pick = h21(c + 3.1); vec2 o = fract(g) - .5 - (h22(c) - .5) * .5; float chip = smoothstep(.02, -.02, length(o * vec2(1., 1. + pick)) - .07 - .10 * h21(c + 9.)) * step(.72, pick) * fade;
    vec3 ink = pick > .93 ? vec3(.42, .16, .10) : pick > .84 ? vec3(.13, .20, .17) : vec3(.70, .67, .60); s.alb = mix(s.alb, ink, chip * .7);
    float cut = max(line(vPos.x / 4. , .0016), line(vPos.z / 4., .0016)); s.alb = mix(s.alb, vec3(.40, .28, .12), cut * near * .8);
    s.alb *= 1. - .08 * wear; s.rough = mix(s.rough, .42, wear);
  } else if (id == ${GROUND.STREET}) {
    s.alb = mix(vec3(.47, .475, .43), vec3(.52, .52, .47), big) * (.98 + .04 * mid) * mix(1., m, .2); s.rough = .62;
    s.alb *= 1. - .09 * wear * (.5 + .5 * mid); s.rough = mix(s.rough, .5, wear);
    float cut = line((vPos.x + vPos.z * .0) / 2., .0012); s.alb *= 1. - .25 * cut * near;
  } else {
    if (id == ${GROUND.PAVERS}) {
      vec2 g = vPos.xz / vec2(.6, .4); g.x += .5 * mod(floor(g.y), 2.); s.alb = mix(vec3(.25, .245, .24), vec3(.33, .32, .305), h21(floor(g))) * m; s.rough = .85; float j = max(line(g.x, .012), line(g.y, .018)); s.alb *= 1. - .5 * j * near;
    } else if (id == ${GROUND.YARD}) {
      s.alb = mix(vec3(.17, .172, .175), vec3(.22, .22, .218), big) * m; s.rough = .86; float cut = max(line(vPos.x / 5., .002), line(vPos.z / 5., .002)); s.alb *= 1. - .4 * cut * near;
    } else if (id == ${GROUND.FIELD}) { s.alb = mix(vec3(.13, .14, .09), vec3(.20, .19, .12), big) * m; s.rough = .97; }
    else if (id == ${GROUND.SHORE}) { s.alb = mix(vec3(.16, .15, .14), vec3(.27, .26, .245), h21(floor(vPos.xz * 1.2 + mid * 2.))) * m; s.rough = .9; }
    else { s.alb = mix(vec3(.060, .064, .072), vec3(.088, .092, .098), big) * m; s.rough = .88; }
    float low = fbm(vPos.xz * .23 + 3.) + .25 * fbm(vPos.xz * .9), puddle = uWet * smoothstep(.56, .68, low) * step(${GROUND.ASPHALT - 0.5}, float(id)); s.alb *= 1. - .42 * uWet; s.rough = mix(mix(s.rough, .42, uWet), .05, puddle); bent = normalize(mix(bent, N, puddle));
    if (uWet > 0. && fade > 0.) { vec2 g = vPos.xz * 3.; vec2 k = floor(g); float age = fract(uTime * .9 + h21(k) * 9.); vec2 c = fract(g) - .5 - (h22(k + floor(uTime * .9 + h21(k) * 9.)) - .5) * .5; float r = length(c); float ring = sin((r - age * .45) * 44.) * smoothstep(.09, .0, abs(r - age * .45)) * (1. - age); bent = normalize(bent + vec3(c.x, 0., c.y) / max(r, .01) * ring * .22 * uWet * fade); }
    // Snow: deep where nobody goes, slush where everybody does.
    float depth = drift * 1.25 - wear * 1.1 + (fbm(vPos.xz * .42) - .5) * .55 + (mid - .5) * .30 - (1. - uSnow) * 1.35;
    float cover = smoothstep(.02, .16, depth), rim = smoothstep(.16, .05, depth) * cover; vec3 white = mix(vec3(.70, .755, .83), vec3(.84, .865, .89), smoothstep(.1, .5, depth));
    s.alb = mix(s.alb, white * (.96 + .06 * m * fade), cover); s.alb = mix(s.alb, vec3(.42, .44, .47), rim * .55); s.rough = mix(s.rough, .96, cover); bent = normalize(mix(bent, normalize(vec3((vnoise(vPos.xz * 2.1) - .5) * .5, 1., (vnoise(vPos.xz * 2.1 + 7.) - .5) * .5)), cover * fade));
  }
  // Water-darkened rim around the flood.
  if (UP < .5 && uPool.z > 0.) { float d = distance(vPos.xz, uPool.xy) + 1.3 * (fbm(vPos.xz * .8) - .5); float w = smoothstep(uPool.z + 1.1, uPool.z + .1, d); s.alb *= 1. - .42 * w; s.rough = mix(s.rough, .16, w); }
  vec2 su = (vPos.xz - uSoftRect.xy) / uSoftRect.zw; float soft = all(greaterThan(su, vec2(0.))) && all(lessThan(su, vec2(1.))) ? texture(uSoftMap, su).r : 1.;
  vec3 c = shade(s, vPos, normalize(mix(N, bent, .7)), V, soft, true);
  outColor = vec4(haze(c, vPos, eye), .03);
}`;

/** The bare floor of one storey: ground and everything outside, or the streets of the showroom. */
export function floors(soft: boolean, plan: DataTexture, rect: readonly number[], softRect: readonly number[], upper: boolean): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: FLOOR_VERTEX,
    fragmentShader: FLOOR_FRAGMENT,
    uniforms: {
      ...U,
      uPlan: { value: plan },
      uPlanRect: { value: new Vector4(...rect) },
      uSoftMap: upper ? U.uSoftUp : U.uSoft,
      uSoftRect: { value: new Vector4(...softRect) },
      uPatch: { value: new Vector4(0, 0, 0, 0) },
      uTile: { value: new Vector4(20.4, -20.1, 0.9, 0.9) },
    },
    defines: { ...(soft && { SOFT_SHADOWS: '' }), ...(upper && { UPPER: '' }) },
  });
}

// ---------------------------------------------------------------- standing water

const WATER_FRAGMENT = /* glsl */ `
${COMMON}
${CUT}
${LIGHTING}
${MIRROR}
in vec3 vPos; flat in vec4 vSurf;
uniform vec4 uSpot; uniform float uDrip;
layout(location = 0) out vec4 outColor;
float edgeAt(vec2 p) { return distance(p, uSpot.xy) + 1.35 * (fbm(p * .8) - .5) + .28 * (vnoise(p * 3.1) - .5); }
vec3 ripple(vec2 p) {
  vec2 g = vec2(0.); float t = uTime;
  for (int i = 0; i < 4; i++) { float k = float(i); vec2 d = vec2(cos(k * 2.1 + .4), sin(k * 2.1 + .4)); float f = 2.2 + k * 1.9; g += d * cos(dot(p, d) * f + t * (1.1 + k * .4) + 2. * vnoise(p * .7 + k)) * .010; }
  if (uDrip > 0.) { for (int i = 0; i < 5; i++) { float k = float(i); float a = fract(t * .85 + k * .2); vec2 c = vec2(${LEAK_AT.x.toFixed(2)}, ${LEAK_AT.z.toFixed(2)}) + (h22(vec2(k, floor(t * .85 + k * .2))) - .5) * (i < 2 ? .5 : 2.4); vec2 q = p - c; float r = length(q); g += q / max(r, .02) * sin((r - a * 2.6) * 17.) * smoothstep(.55, .0, abs(r - a * 2.6)) * (1. - a) * .055 * uDrip; } }
  return normalize(vec3(g.x, 1., g.y));
}
void main() {
  if (vPos.y < uClipY) discard;
  float d = edgeAt(vPos.xz); float body = smoothstep(uSpot.z, uSpot.z - .16, d); if (body <= 0.) discard;
  float deep = smoothstep(uSpot.z, uSpot.z - 2.4, d) * uSpot.w; vec3 N = ripple(vPos.xz), V = normalize(cameraPosition - vPos);
  float rim = smoothstep(uSpot.z - .22, uSpot.z - .06, d); N = normalize(mix(N, vec3(N.x * 3., 1., N.z * 3.), rim * .4));
  Sf s; s.alb = vec3(.012, .026, .036); s.rough = .08; s.metal = 0.; s.emit = vec3(0.); s.trans = 0.;
  vec3 c = shade(s, vPos, N, V, 1., true);
  float nv = max(dot(N, V), .02); float fr = .025 + .97 * pow(1. - nv, 5.);
  if (uReflectOn > 0.) c += mirrorAt(vPos, N.xz * .16, .1) * fr * uReflectOn;
  c += caustics(vPos.xz * 2.1, uTime * 1.4) * .035 * uCeil * (1. - deep) * uGain;
  c += rim * .03 * uCeil * uGain;
  float a = body * clamp(.34 + .36 * deep + fr * .6, 0., .94);
  outColor = vec4(haze(c, vPos, cameraPosition) * body, a);
}`;

export function water(soft: boolean, drip: number): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: FLOOR_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    uniforms: { ...U, uSpot: { value: new Vector4(0, 0, 0, 0) }, uDrip: { value: drip } },
    defines: soft ? { SOFT_SHADOWS: '' } : {},
    transparent: true,
    depthWrite: false,
    ...OVER,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
  });
}

// ---------------------------------------------------------------- the harbour

/** Height of the water in the bay. */
export const TIDE = -0.8;

const SEA_FRAGMENT = /* glsl */ `
${COMMON}
${CUT}
${LIGHTING}
in vec3 vPos; flat in vec4 vSurf;
layout(location = 0) out vec4 outColor;
// Round plates of new ice, with the raised rims they get from bumping into one another.
vec2 plates(vec2 p) {
  vec2 i = floor(p), f = fract(p); float best = 9., tone = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y); float d = length(o + .5 + (h22(i + o) - .5) * .62 - f) / (.40 + .20 * h21(i + o + 4.)); if (d < best) { best = d; tone = h21(i + o + 11.); } }
  return vec2(best, tone);
}
void main() {
  if (vPos.y < uClipY) discard;
  vec3 V = cameraPosition - vPos; float dist = length(V); V /= dist;
  // A wave thinner than a pixel stops being a shape and starts being a shimmer.
  float foot = dist * .0011 / max(V.y, .03), lost = 0.; vec2 g = vec2(0.);
  for (int i = 0; i < 6; i++) {
    float k = float(i), f = .34 * pow(1.85, k), a = .050 * pow(.84, k), keep = clamp(1.6 - f * foot * 1.2, 0., 1.); vec2 d = normalize(vec2(sin(k * 2.2 + .5), .5 + cos(k * 1.4 - .3)));
    g += d * a * keep * cos(dot(vPos.xz, d) * f + uTime * sqrt(9.8 * f) * .5 + 3. * vnoise(vPos.xz * f * .21 + k * 5.)); lost += a * a * (1. - keep * keep);
  }
  lost = sqrt(lost); vec3 N = normalize(vec3(g.x, 1., g.y)), R = reflect(-V, N); R.y = abs(R.y) + lost * 2.2; R = normalize(R);
  float fr = .02 + .98 * pow(1. - clamp(max(dot(N, V), lost + .02), 0., 1.), 5.);
  vec3 body = mix(vec3(.016, .040, .050), vec3(.030, .076, .082), fbm(vPos.xz * vec2(.03, .06) + uTime * .008)) * (uSkyTop * 1.5 + uSkyLow * .9);
  vec3 c = mix(body, sky(R), fr);
  float glint = max(dot(R, uSunDir), 0.); c += uSunColor * (pow(glint, 700.) * 5. + pow(glint, 60.) * .10);
  // The marks an illustrator would make, and no more of them than that.
  float mark = smoothstep(.80, .86, vnoise(vec2(vPos.x * .10 + uTime * .03, vPos.z * .55 - uTime * .05)) * .72 + vnoise(vec2(vPos.x * .31, vPos.z * 1.9)) * .30) * smoothstep(260., 90., dist);
  c += mark * uSkyLow * .16;
  // Slack water at the edge, and in a cold week a skin of ice on it.
  float reach = vPos.z - 103.4 + 2.4 * (fbm(vPos.xz * .33) - .5); c += smoothstep(.9 + .5 * sin(uTime * .5 + vPos.x * .2), .1, abs(reach - .5)) * uSkyLow * .35;
  float cold = uSnow * smoothstep(.45, .8, uSnow) * smoothstep(30., 2., reach + 26. * (fbm(vPos.xz * .045 + 3.) - .5));
  if (cold > .01) {
    vec2 q = plates(vPos.xz * .34 + vec2(uTime * .004, .03 * sin(uTime * .35 + vPos.x * .05))); float size = mix(.45, 1., cold), aa = clamp(fwidth(q.x), .01, .5);
    float plate = smoothstep(size + aa, size - aa, q.x), rim = smoothstep(.22, .04, abs(q.x - size + .12)) * plate;
    vec3 lit = uSkyTop * .72 + uSkyLow * .28 + uSunColor * max(uSunDir.y, 0.); c = mix(c, mix(vec3(.46, .54, .60), vec3(.74, .79, .84), q.y * .6 + rim * .5) * lit, plate * smoothstep(0., .12, cold));
  }
  outColor = vec4(haze(c * uGain, vPos, cameraPosition), .03);
}`;

export function sea(): ShaderMaterial {
  return new ShaderMaterial({ glslVersion: GLSL3, vertexShader: FLOOR_VERTEX, fragmentShader: SEA_FRAGMENT, uniforms: U });
}

// ---------------------------------------------------------------- sky

export function skyDome(): ShaderMaterial {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: `out vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
${COMMON}
uniform vec3 uSkyTop, uSkyLow, uGround, uSunDir, uSunColor; uniform float uTime, uWet, uSnow, uGain;
in vec3 vDir; layout(location = 0) out vec4 outColor;
void main() {
  vec3 d = normalize(vDir); vec3 c = mix(uSkyLow, uSkyTop, pow(max(d.y, 0.), .55));
  float grey = max(uWet, uSnow * .7);
  if (d.y > 0.) {
    // Long flat bands of cloud, the way they come in off the water.
    vec2 p = d.xz / (d.y + .13); float n = fbm(p * vec2(.7, 1.9) + uTime * .004), n2 = fbm(p * vec2(1.6, 4.2) - uTime * .003); float cl = smoothstep(.44 - .22 * grey, .66, n * .72 + n2 * .36);
    c = mix(c, mix(uSkyLow * 1.1, uSkyTop * .7 + uSkyLow * .25, grey), cl * smoothstep(0., .16, d.y) * .75);
    float s = max(dot(d, uSunDir), 0.); c += uSunColor * (pow(s, 900.) * 9. + pow(s, 24.) * .10 + pow(s, 5.) * .035) * (1. - .75 * cl);
    float dark = 1. - smoothstep(.0, .10, dot(uSkyTop, vec3(.333))); if (dark > 0.) { vec2 g = p * 26.; float st = step(.985, h21(floor(g))) * smoothstep(.22, .04, length(fract(g) - .5)); c += st * dark * (1. - cl) * .5; }
  } else c = mix(uSkyLow, uGround, smoothstep(0., -.1, d.y));
  outColor = vec4(c * uGain, 0.);
}`,
    uniforms: U,
    side: BackSide,
    depthWrite: false,
  });
}
