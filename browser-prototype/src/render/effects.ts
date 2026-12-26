/** Weather, water, and uninvited drones: everything in the scene that moves without legs. */
import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, type Mesh, OneFactor, OneMinusSrcAlphaFactor, type PerspectiveCamera, ShaderMaterial, Vector3, Vector4, ZeroFactor } from 'three';
import { flooding, LEAK, POOL, poolRadius } from '../sim/incidents.ts';
import { displayRect } from '../sim/display.ts';
import { DOORS, inRect, ROOF_HEIGHT, STORE, UPPER_Y } from '../sim/layout.ts';
import type { SimState } from '../sim/types.ts';
import { Build, finish } from './build.ts';
import { PAINT } from './palette.ts';
import { COMMON, FLAGS, MAX_DYNAMIC } from './glsl.ts';
import { solid, U, water } from './materials.ts';
import type { Mood } from './mood.ts';
import { Pool } from './pool.ts';
import { LAYER, type Stage } from './stage.ts';

const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
const { sin, cos } = Math;

// ---------------------------------------------------------------- moving spotlights

/** Up to six lights that may move. First come, first lit. */
class Spots {
  private n = 0;
  begin(): void {
    this.n = 0;
  }
  add(x: number, y: number, z: number, range: number, dir: readonly [number, number, number] | null, cone: number, r: number, g: number, b: number): void {
    if (this.n >= MAX_DYNAMIC) return;
    U.uDynPos.value[this.n].set(x, y, z, range);
    const l = dir ? Math.hypot(dir[0], dir[1], dir[2]) || 1 : 1;
    if (dir) U.uDynDir.value[this.n].set(dir[0] / l, dir[1] / l, dir[2] / l, cone);
    else U.uDynDir.value[this.n].set(0, -1, 0, -1);
    U.uDynCol.value[this.n].set(r, g, b, 1);
    this.n++;
  }
  end(): void {
    U.uDynCount.value = this.n;
  }
  get left(): number {
    return MAX_DYNAMIC - this.n;
  }
}

/** Colour goes over what is there; the contour numbers underneath are left alone, or every snowflake gets an outline. */
const over = { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** A quad drawn `count` times; the shader decides where each copy goes. */
function streaks(count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
}

// ---------------------------------------------------------------- burst pipe

const JET = 520;
const LEAK_VERTEX = /* glsl */ `
${COMMON}
uniform float uTime, uFlow, uCut; uniform vec3 uFrom;
out vec2 vQ; out float vA; out vec3 vP;
void main() {
  float id = float(gl_InstanceID), a = h11(id * 1.37 + .5), b = h11(id * 2.11 + 3.), c = h11(id * 3.71 + 7.), d = h11(id * 5.3 + 1.7);
  bool fall = gl_InstanceID < ${JET}, mist = gl_InstanceID >= ${JET + 190};
  float life = fall ? 1.19 : mist ? 2.6 : .42; float t = fract(uTime / life + a) * life; float turn = floor(uTime / life + a);
  float e = h11(id + turn * 13.1), f = h11(id * 1.9 + turn * 7.7);
  vec3 o = uFrom, v; vQ = position.xy; vec3 p; float w, len;
  if (fall) {
    bool jet = d < .32; float an = 6.2831 * e; v = jet ? vec3(cos(an) * 1.7 - .5, 1.1 - 2.2 * f, sin(an) * 1.7) : vec3((e - .5) * .55, -.6 - f * .8, (f - .5) * .55);
    o += vec3((c - .5) * .5, 0., (b - .5) * .12); p = o + v * t + vec3(0., -4.9 * t * t, 0.); v.y -= 9.8 * t; w = jet ? .011 : .017; len = clamp(length(v) * .032, .02, .3); vA = .5;
  } else if (mist) {
    v = vec3(0., 1., 0.); p = vec3(o.x + (e - .5) * 1.9, .1 + t * .28, o.z + (f - .5) * 1.9); w = .7 + t * .35; len = w; vA = .05 * sin(PI * t / life);
  } else {
    float an = 6.2831 * e; float s = .6 + 1.3 * f; v = vec3(cos(an) * s, 2.1 * (.5 + .5 * b), sin(an) * s); o = vec3(o.x + (c - .5) * 1.4, .02, o.z + (b - .5) * 1.4); p = o + v * t + vec3(0., -4.9 * t * t, 0.); v.y -= 9.8 * t; w = .012; len = .035; vA = .6 * (1. - t / life);
  }
  vec3 eye = normalize(cameraPosition - p), dir = normalize(v); vec3 side = mist ? normalize(cross(vec3(0., 1., 0.), eye)) : normalize(cross(dir, eye));
  float wide = max(w, distance(cameraPosition, p) * .00085); vA *= w / wide;
  p += side * position.x * wide - (mist ? vec3(0., -1., 0.) : dir) * (position.y - (mist ? .5 : 0.)) * len; vP = p;
  bool off = h11(id * 7.1) > uFlow || p.y < .004 || p.y > mix(20., 3.4, uCut);
  if (mist) vQ = position.xy + vec2(0., -.5); else vQ.y = 9.;
  gl_Position = off ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const LEAK_FRAGMENT = /* glsl */ `
uniform vec3 uCeil; uniform float uGain; uniform float uClipY; uniform vec3 uBeacon;
in vec2 vQ; in float vA; in vec3 vP; layout(location = 0) out vec4 outColor;
void main() { if (vP.y < uClipY) discard; float a = vA; if (vQ.y < 5.) a *= exp(-dot(vQ, vQ) * 14.) ; else a *= 1. - abs(vQ.x) * 1.4; vec3 c = (vec3(.62, .7, .74) * uCeil * 1.25 + uBeacon) * uGain; outColor = vec4(c * a, a); }`;

// ---------------------------------------------------------------- rain

const RAIN = 3000;
/** Dry places: the store itself, the porch by the doors, and anywhere the camera has the roof off. */
const DRY = /* glsl */ `
bool dry(vec3 p) {
  if (p.y > ${(ROOF_HEIGHT + 0.2).toFixed(1)}) return false;
  return (p.x > ${(STORE.x0 - 0.15).toFixed(2)} && p.x < ${(STORE.x1 + 0.15).toFixed(2)} && p.z > ${(STORE.z0 - 0.15).toFixed(2)} && p.z < ${(STORE.z1 + 0.15).toFixed(2)})
    || (p.x > -39.4 && p.x < -26.4 && p.z < 38.3 && p.z > 33. && p.y < 4.6);
}`;
const RAIN_VERTEX = /* glsl */ `
${COMMON}
uniform float uTime, uWet; uniform vec4 uBox; uniform float uThick; uniform vec3 uFocus;
out float vA; out vec2 vQ;
${DRY}
void main() {
  float id = float(gl_InstanceID); vec3 q = vec3(h11(id * 1.31 + .7), h11(id * 2.73 + 5.), h11(id * 4.19 + 9.)); float speed = 9. + 4. * h11(id * 7.7);
  vec3 size = uBox.xyz; vec3 v = vec3(-1.1, -speed, .8); vec3 p = q * size + v * uTime; p = mod(p - uFocus + size * .5, size) - size * .5 + uFocus; p.y = max(p.y, 0.) ; vQ = position.xy;
  bool inside = dry(p);
  vec3 eye = normalize(cameraPosition - p), dir = normalize(v), side = normalize(cross(dir, eye)); float w = .006, wide = max(w, distance(cameraPosition, p) * uThick); vA = (w / wide) * uBox.w * uWet;
  p += side * position.x * wide - dir * position.y * .46;
  gl_Position = inside || h11(id * 9.1) > uWet ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const RAIN_FRAGMENT = /* glsl */ `
uniform vec3 uSkyLow; uniform float uGain; in float vA; in vec2 vQ; layout(location = 0) out vec4 outColor;
void main() { float a = vA * (1. - abs(vQ.x) * 1.6) * sin(vQ.y * 3.14159); outColor = vec4((uSkyLow * 1.5 + .05) * uGain * a, a); }`;

// ---------------------------------------------------------------- snow

const FLAKES = 7000;
/** Big wet Port Verran flakes: they rock on the way down and never quite arrive where they were going. */
const SNOW_VERTEX = /* glsl */ `
${COMMON}
uniform float uTime, uFall; uniform vec4 uBox; uniform float uThick; uniform vec3 uFocus;
out float vA; out vec2 vQ; flat out float vId;
${DRY}
void main() {
  float id = float(gl_InstanceID); vec3 q = vec3(h11(id * 1.17 + .3), h11(id * 2.41 + 4.), h11(id * 3.83 + 8.)); float k = h11(id * 6.1 + 2.), slow = .85 + .6 * k;
  vec3 size = uBox.xyz, p = q * size + vec3(-.55, -slow, .4) * uTime; p.x += .34 * sin(uTime * (.7 + k) + id); p.z += .3 * cos(uTime * (.9 - .4 * k) + id * 1.7);
  p = mod(p - uFocus + size * .5, size) - size * .5 + uFocus; vQ = position.xy - vec2(0., .5); vId = id;
  float w = .017 + .024 * k * k, wide = max(w, distance(cameraPosition, p) * uThick); vA = min(1., (w * w) / (wide * wide) * 1.6) * uBox.w;
  vec3 eye = normalize(cameraPosition - p), side = normalize(cross(vec3(0., 1., 0.), eye)), up = cross(eye, side); float a = id + uTime * (k - .5) * 2.; vec2 r = mat2(cos(a), sin(a), -sin(a), cos(a)) * vQ;
  p += (side * r.x + up * r.y) * wide * 2.;
  gl_Position = p.y < .02 || dry(p) || h11(id * 9.7) > uFall ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const SNOW_FRAGMENT = /* glsl */ `
uniform vec3 uSkyLow, uSkyTop; uniform float uGain; in float vA; in vec2 vQ; flat in float vId; layout(location = 0) out vec4 outColor;
void main() {
  // Six petals, near enough. Up close somebody cut it out of paper.
  float r = length(vQ) * 2., a = atan(vQ.y, vQ.x); float edge = .62 + .24 * cos(a * 6.); float k = (1. - smoothstep(edge - .22, edge, r)) * vA; if (k < .004) discard;
  outColor = vec4((uSkyLow * 1.1 + uSkyTop * .35 + .07) * uGain * k, k);
}`;

// ---------------------------------------------------------------- drones

function droneShape(): Build {
  const b = new Build();
  const shell = finish(0x24222f, 'plain', 0.35);
  b.use(shell).blob(0, 0, 0, 0.26, 0.11, 0.34, 0, 14).box(0, -0.12, 0.02, 0.2, 0.1, 0.3, 0.03);
  b.use(finish(0x8a78e6, 'plain', 0.3, { glow: 3.2 })).box(0, 0.03, 0.335, 0.2, 0.025, 0.02, 0.004).box(0, 0.03, -0.335, 0.14, 0.02, 0.02, 0.004);
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
    const [ax, az] = [x * 0.46, z * 0.44];
    b.use(shell).bar([x * 0.16, 0.02, z * 0.16], [ax, 0.05, az], 0.05, 0.035).cyl(ax, 0.02, az, 0.035, 0.09, 10);
    // Guard ring with a violet edge light.
    b.use(shell).lathe(ax, 0.07, az, [[0.27, 0], [0.285, 0.014], [0.27, 0.028], [0.258, 0.014], [0.27, 0]], 22);
    b.use(finish(0x8a78e6, 'plain', 0.3, { glow: 1.9 })).lathe(ax, 0.062, az, [[0.272, 0], [0.28, 0], [0.28, 0.006], [0.272, 0.006]], 22);
  }
  // Skids, and the lens that does the looking.
  b.use(PAINT.graphite);
  for (const s of [-1, 1]) b.rod([s * 0.17, -0.1, 0.12], [s * 0.24, -0.28, 0.16], 0.009, 0.009, 6).rod([s * 0.17, -0.1, -0.12], [s * 0.24, -0.28, -0.16], 0.009, 0.009, 6).rod([s * 0.24, -0.28, -0.24], [s * 0.24, -0.28, 0.24], 0.01, 0.01, 6);
  b.use(shell).blob(0, -0.17, 0.12, 0.075, 0.075, 0.075, 0, 10).use(finish(0xff3a4e, 'plain', 0.2, { glow: 7.5 })).blob(0, -0.185, 0.175, 0.036, 0.036, 0.03, 0, 8);
  return b;
}
const rotorShape = (): Build => new Build().use(finish(0x4a4660, 'plain', 0.4)).box(0, 0, 0, 0.5, 0.006, 0.035, 0.002).box(0, -0.004, 0, 0.04, 0.02, 0.04, 0.004);

const BEAM_VERTEX = /* glsl */ `
in vec4 iTip, iAim; uniform float uTime; out vec3 vP; out float vT; out vec3 vN; out float vK; flat out vec3 vTip;
void main() {
  vTip = iTip.xyz; vec3 d = iAim.xyz, up = abs(d.y) > .95 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), s = normalize(cross(up, d)), u = cross(d, s);
  vec3 r = s * position.x + u * position.y; vT = position.z; vP = iTip.xyz + d * position.z * iTip.w + r * position.z * iAim.w; vN = normalize(r - d * (iAim.w / iTip.w)); vK = step(.001, iTip.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`;
const BEAM_FRAGMENT = /* glsl */ `
${COMMON}
#define SILL ${(STORE.z0 + 0.12).toFixed(2)}
uniform float uTime, uGain, uClipY; uniform vec3 uBeam; uniform vec3 uDoors[3]; in vec3 vP, vN; in float vT, vK; flat in vec3 vTip; layout(location = 0) out vec4 outColor;
// Light from the yard only comes in where a door is up: x, half width, height.
float through(vec3 p) { if (p.z < SILL || vTip.z > SILL) return 1.; vec2 h = mix(vTip.xy, p.xy, (vTip.z - SILL) / (vTip.z - p.z)); float k = 0.; for (int i = 0; i < 3; i++) if (uDoors[i].z > 0.) k = max(k, smoothstep(.35, -.45, max(abs(h.x - uDoors[i].x) - uDoors[i].y, h.y - uDoors[i].z))); return k; }
void main() { if (vP.y < uClipY || vK < .5) discard; float k = through(vP); if (k <= 0.) discard; k *= mix(.26, 1., 1. - smoothstep(SILL - 2.4, SILL + .4, vP.z)); vec3 V = normalize(cameraPosition - vP); float f = pow(abs(dot(normalize(vN), V)), 1.7); float dust = .55 + .75 * fbm(vP.xz * 1.6 + vec2(vP.y * 1.9 - uTime * .7, uTime * .22));
  float a = f * dust * (1. - smoothstep(.55, 1., vT)) * (.25 + .75 * exp(-vT * 2.2)); outColor = vec4(uBeam * a * k * uGain, 0.); }`;

function coneGeometry(copies: number): { g: InstancedBufferGeometry; tip: InstancedBufferAttribute; aim: InstancedBufferAttribute } {
  const seg = 28;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r < 2; r++) for (let i = 0; i <= seg; i++) pos.push(cos((i / seg) * Math.PI * 2), sin((i / seg) * Math.PI * 2), r === 0 ? 0.004 : 1);
  for (let i = 0; i < seg; i++) idx.push(i, i + 1, i + seg + 1, i + 1, i + seg + 2, i + seg + 1);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  const make = (): InstancedBufferAttribute => new InstancedBufferAttribute(new Float32Array(copies * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
  const [tip, aim] = [make(), make()];
  g.setAttribute('iTip', tip);
  g.setAttribute('iAim', aim);
  g.instanceCount = 0;
  return { g, tip, aim };
}

interface Drone {
  p: Vector3;
  v: Vector3;
  yaw: number;
  aim: Vector3;
  here: number;
}

// ---------------------------------------------------------------- bay furniture that comes out when things go wrong

const PUMP = { x: 4.2, z: -13.6 } as const;
const HOSE = [[4.5, -13.5], [5, -14.2], [5.3, -16], [5, -18.4], [3.4, -21.6], [2.6, -25], [3.2, -28.6], [6.4, -30.9], [10, -31.6], [12.9, -32.6], [13, -36.5]] as const;

function pumpShape(): Build {
  const b = new Build();
  b.use(PAINT.amber).cushion(0, 0.12, 0, 0.62, 0.42, 0.4, 0.06, 0.01, 4).use(PAINT.graphite).box(0, 0.05, 0, 0.68, 0.07, 0.46, 0.01).cyl(0.16, 0.5, 0, 0.09, 0.12, 14).box(-0.16, 0.53, 0, 0.2, 0.03, 0.18, 0.01);
  for (const s of [-1, 1]) b.rod([s * 0.3, 0.09, 0.26], [s * 0.36, 0.09, 0.26], 0.09, 0.09, 12, true).bar([s * 0.33, 0.1, -0.24], [s * 0.33, 0.92, -0.34], 0.025);
  b.rod([-0.33, 0.92, -0.34], [0.33, 0.92, -0.34], 0.015, 0.015, 8).use(finish(0x4fdc8a, 'plain', 0.3, { glow: 4 })).cyl(0.2, 0.545, 0.14, 0.018, 0.02, 8);
  // Lay-flat hose: out through the strip curtain, round the empty pallets and under Door 1.
  b.use(finish(0x2f6f9c, 'plain', 0.5));
  const path = HOSE.map(([x, z], i): [number, number, number] => [x - PUMP.x, i === 0 ? 0.2 : 0.034, z - PUMP.z]);
  const joints = 72;
  for (let i = 0; i < joints; i++) {
    const at = (t: number): [number, number, number] => {
      const q = (t / joints) * (path.length - 1);
      const k = Math.min(path.length - 2, Math.floor(q));
      const [a, c, d, e] = [path[Math.max(0, k - 1)], path[k], path[k + 1], path[Math.min(path.length - 1, k + 2)]];
      const f = q - k;
      return [0, 1, 2].map((n) => 0.5 * (2 * c[n] + (d[n] - a[n]) * f + (2 * a[n] - 5 * c[n] + 4 * d[n] - e[n]) * f * f + (3 * c[n] - a[n] - 3 * d[n] + e[n]) * f * f * f)) as [number, number, number];
    };
    b.rod(at(i), at(i + 1), 0.045, 0.045, 7);
  }
  return b;
}
function wetSignShape(): Build {
  const b = new Build();
  const yellow = finish(0xf2b51d, 'plain', 0.5);
  for (const s of [-1, 1]) {
    b.use(yellow).quad([-0.15, 0.02, s * 0.17], [0.15, 0.02, s * 0.17], [0.11, 0.62, s * 0.02], [-0.11, 0.62, s * 0.02], true);
    b.use(PAINT.onyx).quad([-0.075, 0.24, s * 0.123], [0.075, 0.24, s * 0.123], [0.0, 0.42, s * 0.08], [0.0, 0.42, s * 0.08], true);
    b.use(yellow).bar([-0.15, 0.02, s * 0.17], [-0.11, 0.62, s * 0.02], 0.02).bar([0.15, 0.02, s * 0.17], [0.11, 0.62, s * 0.02], 0.02);
  }
  return b.box(0, 0.6, 0, 0.12, 0.05, 0.05, 0.01);
}
function beaconShape(): Build {
  const b = new Build();
  b.use(PAINT.graphite).cyl(0, 0, 0, 0.17, 0.03, 18).cyl(0, 0.03, 0, 0.02, 0.92, 8).cyl(0, 0.95, 0, 0.075, 0.05, 16).use(finish(0xffa21f, 'plain', 0.25, { glow: 5 })).cyl(0, 1.0, 0, 0.062, 0.11, 16).blob(0, 1.11, 0, 0.062, 0.035, 0.062, 0, 10);
  return b;
}
/** Pleated paper on a wire. What people carry when the big lights are off. */
function lanternShape(): Build {
  const b = new Build();
  b.use(PAINT.graphite).rod([0, 0.01, 0], [0, -0.1, 0], 0.0035, 0.0035, 5).cyl(0, -0.118, 0, 0.036, 0.02, 14).cyl(0, -0.372, 0, 0.034, 0.014, 14);
  const pleats: [number, number][] = [];
  for (let i = 0; i <= 18; i++) pleats.push([0.034 + 0.088 * Math.sin((Math.PI * i) / 18) ** 0.62 * (i % 2 ? 1.035 : 0.965), -0.36 + (0.245 * i) / 18]);
  b.use(finish(0xffbe78, 'plain', 0.8, { glow: 2.3 })).lathe(0, 0, 0, pleats, 22);
  return b;
}
const postShape = (): Build => new Build().use(PAINT.graphite).cyl(0, 0, 0, 0.17, 0.035, 20, 0.15).use(PAINT.steel).cyl(0, 0.035, 0, 0.024, 0.93, 12).use(PAINT.amber).cyl(0, 0.965, 0, 0.034, 0.045, 12);
const beltShape = (): Build => new Build().flag(FLAGS.TINT).use(finish(0xffffff, 'fabric', 0.7)).box(0, 0.86, 0, 1, 0.055, 0.008, 0.001);

/** Where the bay is roped off: along the crossing, and up the side the aisles are on. The crew work inside the rope. */
const ROPES: readonly (readonly (readonly [number, number])[])[] = [
  [[-3.4, -4.95], [-1.7, -4.85], [0.1, -4.8], [1.9, -4.75], [3.5, -4.85], [4.9, -5.4]],
  [[4.9, -5.4], [4.95, -7.4]],
  [[7.9, -8.2], [7.9, -10.4], [7.9, -12.6], [7.9, -14.8], [7.9, -16.6]],
];
/** Where the warning light stands. */
const BEACON = { x: 4.1, z: -8.6 } as const;

const puddleGrid = (): BufferGeometry => {
  const n = 12;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(i / n - 0.5, 0, j / n - 0.5);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i;
    idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aSurf', new BufferAttribute(new Uint8Array((pos.length / 3) * 4).fill(255), 4, false));
  g.setIndex(idx);
  return g;
};

/** Baked in place, because the water shader works in world coordinates. */
const puddleAt = (x: number, y: number, z: number, size: number): BufferGeometry => {
  const g = puddleGrid();
  const p = g.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, x + p.getX(i) * size, y, z + p.getZ(i) * size);
  g.computeBoundingSphere();
  return g;
};

export class Effects {
  readonly spots = new Spots();
  private readonly stage: Stage;
  private readonly pool: Mesh;
  private readonly spills: { mesh: Mesh; id: number; size: number }[] = [];
  private readonly leak: Mesh;
  private readonly flow = { value: 0 };
  private readonly beaconLight = { value: new Vector3() };
  private readonly rain: Mesh;
  private readonly snow: Mesh;
  private readonly fall = { value: 0 };
  private readonly box = { value: new Vector4(30, 14, 30, 0.42) };
  private readonly thick = { value: 0.0011 };
  private readonly focus = { value: new Vector3() };
  private readonly bodies: Pool;
  private readonly rotors: Pool;
  private readonly beams: ReturnType<typeof coneGeometry>;
  private readonly beamMesh: Mesh;
  private readonly lanterns: Pool;
  /** Filled in by the crowd each frame. */
  hands: readonly { x: number; y: number; z: number; yaw: number }[] = [];
  private readonly doors = DOORS.dock.map((d) => new Vector3(d.x, DOORS.dockWidth / 2, 0));
  private readonly signs: Pool;
  private readonly beacons: Pool;
  private readonly posts: Pool;
  private readonly belts: Pool;
  private readonly pump: Mesh;
  readonly drones: Drone[] = [];
  private level = 0;
  private barrier = 0;

  constructor(stage: Stage) {
    this.stage = stage;
    const { soft } = stage.spec;
    this.pool = stage.add(puddleAt(POOL.x, 0.012, POOL.z, 19), water(soft, 1), LAYER.FLOOR);
    this.pool.renderOrder = 3;
    for (let i = 0; i < 6; i++) {
      const mesh = stage.add(puddleAt(0, 0.012, 0, 3), water(soft, 0), LAYER.FLOOR);
      mesh.renderOrder = 3;
      mesh.visible = false;
      this.spills.push({ mesh, id: -1, size: 0 });
    }
    const uniforms = { ...U, uFlow: this.flow, uFrom: { value: new Vector3(LEAK.x, LEAK.y, LEAK.z) }, uBeacon: this.beaconLight };
    this.leak = stage.add(streaks(JET + 190 + 14), new ShaderMaterial({ glslVersion: GLSL3, vertexShader: LEAK_VERTEX, fragmentShader: LEAK_FRAGMENT, uniforms, side: DoubleSide, ...over }), LAYER.MIRRORED);
    this.leak.renderOrder = 7;
    this.rain = stage.add(streaks(RAIN), new ShaderMaterial({ glslVersion: GLSL3, vertexShader: RAIN_VERTEX, fragmentShader: RAIN_FRAGMENT, uniforms: { ...U, uBox: this.box, uThick: this.thick, uFocus: this.focus }, side: DoubleSide, ...over }), LAYER.MIRRORED);
    this.rain.renderOrder = 8;
    this.snow = stage.add(streaks(FLAKES), new ShaderMaterial({ glslVersion: GLSL3, vertexShader: SNOW_VERTEX, fragmentShader: SNOW_FRAGMENT, uniforms: { ...U, uFall: this.fall, uBox: this.box, uThick: this.thick, uFocus: this.focus }, side: DoubleSide, ...over }), LAYER.MIRRORED);
    this.snow.renderOrder = 8;

    const paint = solid({ instanced: true, soft });
    const pool = (b: Build, n: number, ...layers: number[]): Pool => {
      const p = new Pool(b.geometry(), n);
      p.mesh = stage.add(p.geometry, paint, ...layers);
      return p;
    };
    this.bodies = pool(droneShape(), 6, LAYER.MIRRORED, LAYER.MOVING_INSTANCED);
    this.rotors = pool(rotorShape(), 24, LAYER.MIRRORED);
    this.signs = pool(wetSignShape(), 14, LAYER.MIRRORED, LAYER.MOVING_INSTANCED);
    this.beacons = pool(beaconShape(), 3, LAYER.MIRRORED, LAYER.MOVING_INSTANCED);
    this.posts = pool(postShape(), 24, LAYER.MIRRORED, LAYER.MOVING_INSTANCED);
    this.belts = pool(beltShape(), 24, LAYER.MIRRORED, LAYER.MOVING_INSTANCED);
    this.lanterns = pool(lanternShape(), 24, LAYER.MIRRORED);
    this.beams = coneGeometry(4);
    this.beamMesh = stage.add(this.beams.g, new ShaderMaterial({ glslVersion: GLSL3, vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT, uniforms: { ...U, uBeam: { value: new Vector3(1.5, 0.09, 0.14) }, uDoors: { value: this.doors } }, side: DoubleSide, ...over }), LAYER.MIRRORED);
    this.beamMesh.renderOrder = 9;
    this.pump = stage.add(pumpShape().geometry(), solid({ soft }), LAYER.MIRRORED, LAYER.MOVING);
    this.pump.position.set(PUMP.x, 0, PUMP.z);
    this.pump.visible = false;
  }

  update(s: SimState, dt: number, time: number, mood: Mood, iso: number, camera: PerspectiveCamera): void {
    this.spots.begin();
    this.waterWorks(s, dt, time);
    this.weather(mood, iso, camera);
    this.fly(s, dt, time);
    this.glow(time, camera);
    this.spots.end();
  }

  /** Every lantern glows; the nearest few also light what is round them, fading in as they come close. */
  private glow(time: number, camera: PerspectiveCamera): void {
    this.lanterns.clear();
    const near = this.hands.map((h) => ({ h, d: Math.hypot(h.x - camera.position.x, h.z - camera.position.z) })).sort((a, b) => a.d - b.d);
    const room = this.spots.left;
    const edge = near[room]?.d ?? Infinity;
    near.forEach(({ h, d }, i) => {
      this.lanterns.put(h.x, h.y, h.z, h.yaw, 1, 1, 1, (h.x * 7.3) % 1);
      if (i >= room) return;
      const k = Math.min(1, (edge - d) / 3) * (0.95 + 0.05 * sin(time * 7 + i * 2.1));
      this.spots.add(h.x, h.y - 0.26, h.z, 4.6, null, 0, 1.75 * k, 0.92 * k, 0.34 * k);
    });
    this.lanterns.flush();
  }

  private waterWorks(s: SimState, dt: number, time: number): void {
    const f = s.flood;
    const wet = f && !f.resolvedAt ? f.level : 0;
    this.level += (wet - this.level) * damp(1.4, dt);
    const radius = this.level < 0.004 ? 0 : poolRadius(this.level);
    const spot = (this.pool.material as ShaderMaterial).uniforms.uSpot.value as Vector4;
    const gushing = f !== null && flooding(s) && !f.isolated;
    this.flow.value += ((gushing ? 1 : 0) - this.flow.value) * damp(gushing ? 5 : 1.1, dt);
    (this.pool.material as ShaderMaterial).uniforms.uDrip.value = this.flow.value;
    spot.set(POOL.x, POOL.z, radius, Math.min(1, this.level * 1.5));
    this.pool.visible = radius > 0;
    this.leak.visible = this.flow.value > 0.01;
    U.uPool.value.set(POOL.x, POOL.z, radius, this.level);
    U.uSoak.value = Math.min(1, this.level * 1.3);

    // Spills: a small one each, and a sign beside it.
    this.signs.clear();
    const active = s.spills.filter((p) => !p.cleaned).slice(0, this.spills.length);
    this.spills.forEach((view, i) => {
      const want = active.find((p) => p.id === view.id) ?? active.find((p) => !this.spills.some((v) => v.id === p.id) && view.size < 0.02 && i >= 0);
      if (want && view.id !== want.id) {
        view.id = want.id;
        view.mesh.geometry.dispose();
        view.mesh.geometry = puddleAt(want.x, 0.012, want.z, 3.4);
        (view.mesh.material as ShaderMaterial).uniforms.uSpot.value.set(want.x, want.z, 0, 0.3);
      }
      const live = active.some((p) => p.id === view.id);
      view.size += ((live ? 0.95 : 0) - view.size) * damp(live ? 2.2 : 1.2, dt);
      (view.mesh.material as ShaderMaterial).uniforms.uSpot.value.z = view.size;
      view.mesh.visible = view.size > 0.03;
      if (!live && view.size < 0.03) view.id = -1;
      const spill = active.find((p) => p.id === view.id);
      if (spill) this.signs.put(spill.x + 0.95, 0, spill.z + 0.35, 0.5 + i);
    });

    this.beacons.clear();
    const alarm = f !== null && !f.resolvedAt;
    if (alarm) {
      const r = radius;
      for (const [a, k] of [[0.35, 1.0], [2.5, 0.98], [-1.7, 0.9]] as const) this.signs.put(POOL.x + sin(a) * (r + 0.4) * k, 0, POOL.z + cos(a) * (r + 0.4) * k, a + 0.3);
      // A warning light that sweeps the racks, the ceiling and everyone's patience.
      const { x: bx, z: bz } = BEACON;
      this.beacons.put(bx, 0, bz, 0);
      const turn = time * 3.1;
      const strength = f && f.isolated ? 7 : 15;
      this.spots.add(bx, 1.06, bz, 13, [sin(turn), 0.12, cos(turn)], 0.55, strength, strength * 0.46, strength * 0.06);
      const face = Math.max(0, cos(turn - Math.atan2(LEAK.x - bx, LEAK.z - bz)));
      this.beaconLight.value.set(0.9 * face * face, 0.4 * face * face, 0.03 * face * face);
    } else this.beaconLight.value.set(0, 0, 0);
    this.beacons.flush();
    this.signs.flush();
    this.pump.visible = f !== null && f.isolated && !f.resolvedAt;

    const shut = s.closed.BAY_1 !== undefined;
    this.barrier += ((shut ? 1 : 0) - this.barrier) * damp(4.5, dt);
    this.posts.clear();
    this.belts.clear();
    if (this.barrier > 0.02) {
      const y = (1 - this.barrier) * -1.05;
      // The rope stops at the feature desk, because the desk got there first.
      const desk = displayRect(s.display);
      const free = ([x, z]: readonly [number, number]): boolean => !inRect(desk, x, z, 0.22);
      for (const rope of ROPES) {
        for (const p of rope) if (free(p)) this.posts.put(p[0], y, p[1], 0);
        for (let i = 0; i + 1 < rope.length; i++) {
          const [a, b] = [rope[i], rope[i + 1]];
          if (!free(a) || !free(b)) continue;
          this.belts.put((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.atan2(a[1] - b[1], b[0] - a[0]), Math.hypot(b[0] - a[0], b[1] - a[1]), 1, 1, 0, 0.92, 0.38, 0.03);
        }
      }
    }
    this.posts.flush();
    this.belts.flush();
  }

  private weather({ rain, snowfall }: Mood, iso: number, camera: PerspectiveCamera): void {
    this.rain.visible = rain > 0.02;
    this.snow.visible = snowfall > 0.02;
    this.fall.value = snowfall;
    if (iso > 0.5) {
      this.box.value.set(170, 34, 130, 0.42);
      this.thick.value = 0.00042;
      this.focus.value.set(this.stage.focus.x, 17, this.stage.focus.z + 14);
      return;
    }
    // Indoors, weather is something you see through a window, so centre it on the nearest outside air.
    const { x, y, z } = camera.position;
    const out = z > STORE.z1 || z < STORE.z0;
    const far = Math.min(Math.abs(z - STORE.z1), Math.abs(z - STORE.z0)) > 14 && !out;
    this.box.value.set(far ? 52 : 30, 13, far ? 32 : 30, 0.55);
    this.thick.value = 0.0011;
    const north = z < -8;
    const reach = far ? 16 : 15;
    this.focus.value.set(x, Math.max(6, (y > UPPER_Y ? y : y + 3) + 0.5), out ? z : north ? STORE.z0 - reach : STORE.z1 + reach);
  }

  private fly(s: SimState, dt: number, time: number): void {
    const d = s.drones;
    const want = d ? Math.min(3, d.count) : 0;
    this.doors.forEach((o, i) => {
      // A docked trailer fills the opening.
      const open = s.docksOpen[(i + 1) as 1 | 2 | 3] && !s.trucks.some((t) => t.dock === i + 1 && (t.status === 'DOCKED' || t.status === 'EMPTY'));
      o.z = open ? DOORS.dockHeight : 0;
    });
    while (this.drones.length < want) {
      const k = this.drones.length;
      this.drones.push({ p: new Vector3(4 + k * 5, 17 + k * 2, -88), v: new Vector3(), yaw: 0, aim: new Vector3(14, 0, -40), here: 0 });
    }
    this.bodies.clear();
    this.rotors.clear();
    const { tip, aim } = this.beams;
    let n = 0;
    for (let k = this.drones.length - 1; k >= 0; k--) {
      const q = this.drones[k];
      const on = d !== null && k < want;
      const door = DOORS.dock[(d?.dock ?? 1) - 1].x;
      const slow = time * 0.33 + k * 2.4;
      // Mostly outside in the rain; now and then one dips down for a look through the door.
      const dip = Math.max(0, sin(slow * 0.9 + k)) ** 3;
      const goal = on
        ? new Vector3(door + (k === 1 ? 3.4 : -0.2) + 2.3 * sin(slow), 3.9 + 0.5 * sin(slow * 1.7) + (k % 2) * 0.9 - dip * 1.05, -37.6 - (k % 2) * 2 - 1.1 * cos(slow * 0.8) + dip * 2.9)
        : new Vector3(8 + k * 6, 22, -104);
      const pull = goal.clone().sub(q.p);
      const far = pull.length();
      pull.multiplyScalar(Math.min(1, 9 / Math.max(far, 0.01)) * 1.5);
      const before = q.v.clone();
      q.v.lerp(pull, damp(1.9, dt));
      q.p.addScaledVector(q.v, dt);
      if (!on && far < 6) {
        this.drones.splice(k, 1);
        continue;
      }
      q.here += ((on && far < 9 ? 1 : 0) - q.here) * damp(1.2, dt);
      const look = new Vector3(door + 3.1 * sin(time * 0.52 + k * 3), 0.02, -31.2 + dip * 3.4 + 2.7 * sin(time * 0.37 + k * 1.9) - (k % 2) * 4);
      if (look.z > STORE.z0) {
        // To see inside it has to look through the door.
        const t = Math.max(0.05, (STORE.z0 - q.p.z) / Math.max(0.1, look.z - q.p.z));
        const through = Math.min(door + 0.8, Math.max(door - 0.8, q.p.x + (look.x - q.p.x) * t));
        look.x = q.p.x + (through - q.p.x) / t;
      }
      q.aim.lerp(look, damp(2.4, dt));
      const bearing = far > 12 ? Math.atan2(q.v.x, q.v.z) : Math.atan2(q.aim.x - q.p.x, q.aim.z - q.p.z);
      q.yaw += (((bearing - q.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * damp(3, dt);
      const [x, y, z] = [q.p.x, q.p.y + 0.03 * sin(time * 5 + k), q.p.z];
      const lean = q.v.clone().sub(before).length();
      this.bodies.put(x, y, z, q.yaw, 1, 1 - Math.min(0.1, lean), 1, k * 0.3);
      for (const [i, [a, b]] of ([[1, 1], [-1, 1], [1, -1], [-1, -1]] as const).entries()) {
        const [ox, oz] = [a * 0.46, b * 0.44];
        this.rotors.put(x + ox * cos(q.yaw) + oz * sin(q.yaw), y + 0.115, z - ox * sin(q.yaw) + oz * cos(q.yaw), (i % 3 ? 1 : -1) * (time * 31 + i));
      }
      const [lx, ly, lz] = [x + sin(q.yaw) * 0.17, y - 0.185, z + cos(q.yaw) * 0.17];
      const dir = q.aim.clone().sub(new Vector3(lx, ly, lz));
      const len = dir.length();
      dir.normalize();
      if (q.here > 0.05 && n < 4) {
        tip.setXYZW(n, lx, ly, lz, len * 1.04);
        aim.setXYZW(n, dir.x, dir.y, dir.z, len * 0.2);
        n++;
        const p = 62 * q.here;
        this.spots.add(lx, ly, lz, len + 5, [dir.x, dir.y, dir.z], 0.972, p, p * 0.075, p * 0.11);
      }
    }
    this.beams.g.instanceCount = n;
    this.beamMesh.visible = n > 0;
    tip.needsUpdate = aim.needsUpdate = true;
    this.bodies.flush();
    this.rotors.flush();
  }
}
