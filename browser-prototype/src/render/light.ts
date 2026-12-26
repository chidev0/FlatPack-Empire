/**
 * The light bake. At start-up the finished building is dropped into a voxel
 * grid and every half metre of air asks what it can see: the ceiling rows, the
 * lamps, the sky through whichever window is nearest, and what the walls and
 * floors throw back. All on the GPU, a slice at a time so the loading screen
 * keeps moving. What the bake stores is light at full power; the switches on the
 * wall turn it down afterwards.
 */
import {
  AddEquation,
  type BufferGeometry,
  ClampToEdgeWrapping,
  CustomBlending,
  Data3DTexture,
  DataTexture,
  DepthTexture,
  FloatType,
  GLSL3,
  HalfFloatType,
  LessEqualCompare,
  LinearFilter,
  type Material,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  OneFactor,
  OrthographicCamera,
  PlaneGeometry,
  RedFormat,
  RGBAFormat,
  RGBAIntegerFormat,
  RGFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  Vector3,
  WebGL3DRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { type Level, ROOF_HEIGHT, STORE, UPPER_Y } from '../sim/layout.ts';
import { type Feed, FEEDS, LAMPS, STRIPS } from './fixtures.ts';
import { COMMON, DIMMER, LAMP_GRID, PLACE } from './glsl.ts';
import { lin, U } from './materials.ts';
import { compileTogether } from './surfaces.ts';

const VOX = 0.25;
/** The air is sampled every half metre of height, so the slab between the floors is exactly one cell and nothing leaks through it. */
const RISE = 0.5;
const VX = Math.round((STORE.x1 - STORE.x0) / VOX);
const NY = Math.ceil((ROOF_HEIGHT + 0.2) / RISE);
const VY = Math.round((NY * RISE) / VOX);
const VZ = Math.round((STORE.z1 - STORE.z0) / VOX);

const SRGB = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);

/** Coverage-weighted colour of everything solid, a quarter metre at a time. */
export class Voxels {
  private sum = new Float32Array(VX * VY * VZ * 4);

  add(g: BufferGeometry, weight = 1): void {
    const p = g.getAttribute('position').array as Float32Array;
    const c = g.getAttribute('aColor').array as Uint8Array;
    const index = g.getIndex()?.array as Uint16Array | Uint32Array;
    const { sum } = this;
    const gap = (i: number, j: number): number => (p[i] - p[j]) ** 2 + (p[i + 1] - p[j + 1]) ** 2 + (p[i + 2] - p[j + 2]) ** 2;
    for (let t = 0; t < index.length; t += 3) {
      let a = index[t] * 3;
      let b = index[t + 1] * 3;
      let d = index[t + 2] * 3;
      // Start from the corner facing the longest side, so a long thin beam costs a line of samples and not a square of them.
      const [ab, bd, da] = [gap(a, b), gap(b, d), gap(d, a)];
      if (ab >= bd && ab >= da) [a, d] = [d, a];
      else if (da >= bd) [a, b] = [b, a];
      const ux = p[b] - p[a];
      const uy = p[b + 1] - p[a + 1];
      const uz = p[b + 2] - p[a + 2];
      const vx = p[d] - p[a];
      const vy = p[d + 1] - p[a + 1];
      const vz = p[d + 2] - p[a + 2];
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      if (area < 0.0006) continue;
      const n = Math.min(420, Math.max(1, Math.ceil(Math.hypot(ux, uy, uz) / 0.14)));
      const m = Math.min(420, Math.max(1, Math.ceil(Math.hypot(vx, vy, vz) / 0.14)));
      const share = (area / (n * m)) * weight;
      const k = (index[t] * 4) | 0;
      const [r, gg, bb] = [SRGB[c[k]], SRGB[c[k + 1]], SRGB[c[k + 2]]];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < m; j++) {
          let s = (i + 0.5) / n;
          let q = (j + 0.5) / m;
          if (s + q > 1) {
            s = 1 - s;
            q = 1 - q;
          }
          const x = ((p[a] + ux * s + vx * q - STORE.x0) / VOX) | 0;
          const y = ((p[a + 1] + uy * s + vy * q) / VOX) | 0;
          const z = ((p[a + 2] + uz * s + vz * q - STORE.z0) / VOX) | 0;
          if (x < 0 || y < 0 || z < 0 || x >= VX || y >= VY || z >= VZ) continue;
          const o = (x + VX * (y + VY * z)) * 4;
          sum[o] += r * share;
          sum[o + 1] += gg * share;
          sum[o + 2] += bb * share;
          sum[o + 3] += share;
        }
      }
    }
  }

  texture(): Data3DTexture {
    const out = new Uint8Array(this.sum.length);
    for (let i = 0; i < out.length; i += 4) {
      const w = this.sum[i + 3];
      if (w <= 0) continue;
      for (let k = 0; k < 3; k++) out[i + k] = Math.min(255, Math.round(Math.sqrt(this.sum[i + k] / w) * 255));
      out[i + 3] = Math.min(255, Math.round((w / (VOX * VOX)) * 0.62 * 255));
    }
    this.sum = new Float32Array(0);
    const t = new Data3DTexture(out, VX, VY, VZ);
    t.format = RGBAFormat;
    t.type = UnsignedByteType;
    t.minFilter = t.magFilter = NearestFilter;
    t.wrapS = t.wrapT = t.wrapR = ClampToEdgeWrapping;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  }
}

// ---------------------------------------------------------------- lamp lookup

let lampPower: Float32Array | null = null;
let lampTexture: DataTexture | null = null;

/** Which lamps matter to each square metre of each storey, eight at most. */
export function lampTables(): void {
  const n = LAMPS.length + 1;
  const data = new Float32Array(n * 4 * 4);
  LAMPS.forEach((l, i) => {
    const k = i + 1;
    const c = lin(l.color);
    const put = (row: number, v: readonly number[]): void => data.set(v, (row * n + k) * 4);
    put(0, [l.x, l.y, l.z, l.range]);
    // A shaded pendant sends most of its light down; bare bulbs and floor lamps glow all round.
    put(1, [c.r * l.power, c.g * l.power, c.b * l.power, l.shape === 'dome' || l.shape === 'pendant' ? 1 : 0]);
    if (l.aim) {
      const d = new Vector3(l.aim[0] - l.x, l.aim[1] - l.y, l.aim[2] - l.z).normalize();
      put(2, [d.x, d.y, d.z, l.cone ?? 0.8]);
    } else put(2, [0, l.under ?? -1, 0, -1]);
    put(3, [l.room.x0, l.room.z0, l.room.x1, l.room.z1]);
  });
  lampPower = data.slice(n * 4, n * 8);
  lampTexture = new DataTexture(data, n, 4, RGBAFormat, FloatType);
  lampTexture.minFilter = lampTexture.magFilter = NearestFilter;
  lampTexture.needsUpdate = true;

  const { w, d, x: ox, z: oz } = LAMP_GRID;
  const grid = new Uint8Array(w * d * 4 * 4);
  for (const level of [0, 1] as const) {
    for (let gz = 0; gz < d; gz++) {
      for (let gx = 0; gx < w; gx++) {
        const [x, z] = [gx + ox + 0.5, gz + oz + 0.5];
        const near: [number, number][] = [];
        LAMPS.forEach((l, i) => {
          if (l.level !== level) return;
          const cx = Math.max(gx + ox, Math.min(gx + ox + 1, l.x));
          const cz = Math.max(gz + oz, Math.min(gz + oz + 1, l.z));
          const far = Math.hypot(cx - l.x, cz - l.z);
          if (far > l.range || x < l.room.x0 - 0.5 || x > l.room.x1 + 0.5 || z < l.room.z0 - 0.5 || z > l.room.z1 + 0.5) return;
          const at = l.aim ? Math.hypot(x - l.aim[0], z - l.aim[2]) : far;
          near.push([i + 1, l.power / (0.6 + Math.min(far, at) ** 2)]);
        });
        near.sort((a, b) => b[1] - a[1]);
        near.slice(0, 8).forEach(([id], k) => {
          grid[((level * 2 + (k > 3 ? 1 : 0)) * d * w + gz * w + gx) * 4 + (k % 4)] = id;
        });
      }
    }
  }
  const lampGrid = new DataTexture(grid, w, d * 4, RGBAIntegerFormat, UnsignedByteType);
  lampGrid.internalFormat = 'RGBA8UI';
  lampGrid.minFilter = lampGrid.magFilter = NearestFilter;
  lampGrid.unpackAlignment = 1;
  lampGrid.needsUpdate = true;
  U.uLampData.value = lampTexture;
  U.uLampGrid.value = lampGrid;
}

// ---------------------------------------------------------------- the switches

/**
 * What the wall switches do to baked light. Every square metre remembers which
 * luminaires it owes its light to, so when a department goes dark its own light
 * leaves and the neighbour's stays, and the warehouse can come on row by row.
 */
export class Dimmers {
  /** Brightness of each ceiling luminaire just now. */
  readonly tubes = new Float32Array(STRIPS.length).fill(1);
  private readonly data = new Uint8Array(DIMMER.w * DIMMER.d * 2 * 2);
  private readonly texture = new DataTexture(this.data, DIMMER.w, DIMMER.d * 2, RGFormat, UnsignedByteType);
  private readonly owed: { strip: Uint16Array; share: Float32Array; lamp: Float32Array };
  private last = '';

  constructor() {
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
    U.uDimmer.value = this.texture;
    const cells = DIMMER.w * DIMMER.d * 2;
    this.owed = { strip: new Uint16Array(cells * NEAREST), share: new Float32Array(cells * NEAREST), lamp: new Float32Array(cells * FEEDS.length) };
    const best: [number, number][] = [];
    for (const level of [0, 1] as const) {
      for (let j = 0; j < DIMMER.d; j++) {
        for (let i = 0; i < DIMMER.w; i++) {
          const [x, z] = [DIMMER.x + i + 0.5, DIMMER.z + j + 0.5];
          const c = level * DIMMER.w * DIMMER.d + j * DIMMER.w + i;
          const floor = level * UPPER_Y;
          best.length = 0;
          STRIPS.forEach((s, k) => {
            if (!shares(level, x, s.x, s.y)) return;
            const h = s.y - floor - 1.2;
            const d2 = (s.x - x) ** 2 + (s.z - z) ** 2;
            best.push([k, (s.power * h) / (d2 + h * h) ** 1.5]);
          });
          best.sort((a, b) => b[1] - a[1]);
          const top = best.slice(0, NEAREST);
          const all = top.reduce((sum, [, w]) => sum + w, 0) || 1;
          top.forEach(([k, w], n) => {
            this.owed.strip[c * NEAREST + n] = k;
            this.owed.share[c * NEAREST + n] = w / all;
          });
          let glow = 1e-6;
          LAMPS.forEach((l) => {
            if (l.level !== level) return;
            const w = l.power / ((l.x - x) ** 2 + (l.z - z) ** 2 + 2) ** 1.4;
            if (w < 0.002) return;
            this.owed.lamp[c * FEEDS.length + FEEDS.indexOf(l.feed)] += w;
            glow += w;
          });
          for (let k = 0; k < FEEDS.length; k++) this.owed.lamp[c * FEEDS.length + k] /= glow;
        }
      }
    }
  }

  /** `ceiling` and `lamp` say how far up each feed is, 0..1. Cheap when nothing changed. */
  set(ceiling: Record<Feed, number>, lamp: Record<Feed, number>): void {
    const key = FEEDS.map((k) => `${ceiling[k].toFixed(3)},${lamp[k].toFixed(3)}`).join();
    if (key === this.last) return;
    this.last = key;
    // Relays close one after another. A hall takes a couple of seconds, near rows first.
    STRIPS.forEach((s, k) => {
      const v = ceiling[s.feed];
      this.tubes[k] = Math.max(0, Math.min(1, v * 1.9 - s.order * 0.9 * (v < 1 ? 1 : 0)));
    });
    const { strip, share, lamp: glow } = this.owed;
    const cells = DIMMER.w * DIMMER.d * 2;
    const f = FEEDS.map((k) => lamp[k]);
    for (let c = 0; c < cells; c++) {
      let [a, b] = [0, 0];
      for (let n = 0; n < NEAREST; n++) a += share[c * NEAREST + n] * this.tubes[strip[c * NEAREST + n]];
      for (let k = 0; k < f.length; k++) b += glow[c * f.length + k] * f[k];
      this.data[c * 2] = Math.round(Math.min(1, a) * 255);
      this.data[c * 2 + 1] = Math.round(Math.min(1, b) * 255);
    }
    this.texture.needsUpdate = true;
    if (!lampTexture || !lampPower) return;
    const n = LAMPS.length + 1;
    const out = lampTexture.image.data as Float32Array;
    LAMPS.forEach((l, i) => {
      for (let k = 0; k < 3; k++) out[(n + i + 1) * 4 + k] = (lampPower as Float32Array)[(i + 1) * 4 + k] * lamp[l.feed];
    });
    lampTexture.needsUpdate = true;
  }
}
const NEAREST = 10;
/** Light from this luminaire can get to this column of this storey at all. */
const shares = (level: Level, x: number, sx: number, sy: number): boolean => {
  if (x > -4) return level === 1 || sx > -4;
  return level === 1 ? sy > UPPER_Y : sy < UPPER_Y && sx <= -4;
};

// ---------------------------------------------------------------- the bake

const f = (n: number): string => (Number.isInteger(n) ? `${n}.0` : `${n}`);
/** Colour of the tubes: the warehouse is a cold morning, the market hall is not. */
const TUBE: Record<Feed, readonly [number, number, number]> = {
  lobby: [1, 0.95, 0.86], showroom: [1, 0.93, 0.8], restaurant: [1, 0.94, 0.83], market: [1, 0.92, 0.79], warehouse: [0.93, 0.985, 1.03], tills: [1, 0.975, 0.93], staff: [0.95, 1, 0.93], outside: [1, 0.9, 0.75],
};
/** Strength of a warehouse high-bay, tuned by eye against the lamps. */
const TUBE_POWER = 13;

function stripTable(): DataTexture {
  const n = STRIPS.length;
  const data = new Float32Array(n * 2 * 4);
  STRIPS.forEach((s, i) => {
    data.set([s.x, s.y, s.z, (s.along === 'x' ? 1 : -1) * s.length], i * 4);
    data.set([...TUBE[s.feed].map((c) => c * s.power * TUBE_POWER), 0], (n + i) * 4);
  });
  const t = new DataTexture(data, n, 2, RGBAFormat, FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}

const GATHER = /* glsl */ `
${COMMON}
${PLACE}
precision highp sampler3D;
uniform sampler3D uVox, uA0, uA1, uB0, uB1, uD0, uD1, uD2, uD3;
uniform highp sampler2D uLampData, uStripData; uniform int uLampN, uStripN; uniform float uLayer, uSpin, uLast; uniform vec3 uDims;
in vec2 vUv;
layout(location = 0) out vec4 oA0; layout(location = 1) out vec4 oA1; layout(location = 2) out vec4 oB0; layout(location = 3) out vec4 oB1;
const vec3 LO = vec3(${f(STORE.x0)}, 0., ${f(STORE.z0)}); const vec3 HI = vec3(${f(STORE.x1)}, ${f(VY * VOX)}, ${f(STORE.z1)});
const vec3 LUM = vec3(.3, .6, .1);
#ifndef RAYS
#define RAYS 64
#endif
vec4 vox(vec3 p) { return texelFetch(uVox, ivec3((p - LO) / ${f(VOX)}), 0); }
vec3 uvw(vec3 p) { return (p - LO) / (HI - LO); }
float lobe(vec3 dir, vec3 n) { float k = min(length(dir), .96); if (k < 1e-3) return 1.; float q = .5 + .5 * dot(dir / k, n), p = 1. + 2. * k, a = (1. - k) / (1. + k); return a + (1. - a) * (p + 1.) * pow(max(q, 1e-3), p); }
// How much of a straight line is air.
float clear(vec3 a, vec3 b, float jitter) {
  vec3 d = b - a; float len = length(d); d /= len; float t = .22 + .2 * jitter, tr = 1.;
  for (int i = 0; i < 96; i++) { if (t > len - .4) break; tr *= 1. - vox(a + d * t).a; t += ${f(VOX)}; if (tr < .02) return 0.; } return tr;
}
// Outside: a bright low overcast, and snow underneath it.
float skyAt(vec3 d) { return d.y > 0. ? .95 + .5 * d.y : .72; }
void main() {
  // Slices run along z, so a layer is an x-y sheet.
  vec3 P = LO + (HI - LO) * vec3(vUv, (uLayer + .5) / uDims.z);
  oA0 = oA1 = oB0 = oB1 = vec4(0.);
#ifdef DIRECT
    // Straight from the tube and the bulb. Lamps only matter here for what they bounce; surfaces light themselves per pixel.
    vec3 c = vec3(0.), dir = vec3(0.);
    for (int i = 1; i < uLampN; i++) {
      vec4 a = texelFetch(uLampData, ivec2(i, 0), 0), b = texelFetch(uLampData, ivec2(i, 1), 0), d = texelFetch(uLampData, ivec2(i, 2), 0), r = texelFetch(uLampData, ivec2(i, 3), 0);
      if (P.x < r.x || P.z < r.y || P.x > r.z || P.z > r.w || abs(P.y - a.y) > a.w) continue;
      vec3 L = a.xyz - P; float d2 = dot(L, L); if (d2 > a.w * a.w) continue; float dist = sqrt(d2); L /= dist;
      float fall = 1. - pow(dist / a.w, 4.); fall = fall * fall / (d2 + .25); if (d.w > -.5) fall *= smoothstep(d.w, mix(d.w, 1., .55), dot(-L, d.xyz));
      if (fall < .004) continue; fall *= clear(P, a.xyz, .5); vec3 e = b.rgb * fall * .25; c += e; dir += L * dot(e, LUM);
    }
    float l = dot(c, LUM); oB0 = vec4(c, 0.); oB1 = vec4(l > 1e-5 ? dir / l : vec3(0.), 0.);
    c = dir = vec3(0.); float j = h21(gl_FragCoord.xy + uLayer * 9.7);
    for (int i = 0; i < uStripN; i++) {
      vec4 s = texelFetch(uStripData, ivec2(i, 0), 0); vec3 e = texelFetch(uStripData, ivec2(i, 1), 0).rgb;
      vec3 to = s.xyz - P; float d2 = dot(to, to); if (to.y < -2.2 || dot(e, LUM) / d2 < .035) continue;
      vec3 axis = s.w > 0. ? vec3(1., 0., 0.) : vec3(0., 0., 1.); float len = abs(s.w);
      for (int k = 0; k < 2; k++) {
        vec3 at = s.xyz + axis * len * (k == 0 ? -.27 : .27) + axis * (j - .5) * len * .4 - vec3(0., .16, 0.); vec3 L = at - P; float q2 = dot(L, L); L /= sqrt(q2);
        // Reflectors throw nearly all of it down; the ceiling gets the rest.
        float out1 = .09 + .91 * pow(max(L.y, 0.), 1.15);
        vec3 g = e * out1 / (q2 + .5) * .125; if (dot(g, LUM) < .0006) continue;
        g *= clear(P, at, j); c += g; dir += L * dot(g, LUM);
      }
    }
    l = dot(c, LUM); oA0 = vec4(c, 0.); oA1 = vec4(l > 1e-5 ? dir / l : vec3(0.), 0.);
#else
  vec3 a = vec3(0.), b = vec3(0.), ad = vec3(0.), bd = vec3(0.), dd = vec3(0.); float day = 0.;
  float spin = h21(gl_FragCoord.xy + uLayer * 17.31 + uSpin * 5.7) * 6.2831;
  for (int i = 0; i < RAYS; i++) {
    float k = float(i) + .5; float y = 1. - 2. * k / float(RAYS); float s = sqrt(1. - y * y), an = k * 2.39996323 + spin; vec3 d = vec3(cos(an) * s, y, sin(an) * s);
    float t = .2, tr = 1.; vec3 ra = vec3(0.), rb = vec3(0.); float rd = 0.;
    for (int j = 0; j < 150; j++) {
      vec3 q = P + d * t;
      if (q.y <= .02) {
        vec3 h = vec3(q.x, .25, q.z), u = uvw(h);
        if (all(greaterThan(u, vec3(0.))) && all(lessThan(u, vec3(1.)))) {
          vec3 alb = vec3(.33, .325, .31) * tr; vec4 a0 = textureLod(uA0, u, 0.), a1 = textureLod(uA1, u, 0.), b0 = textureLod(uB0, u, 0.), b1 = textureLod(uB1, u, 0.);
          ra += alb * a0.rgb * lobe(a1.xyz, vec3(0., 1., 0.)); rb += alb * b0.rgb * lobe(b1.xyz, vec3(0., 1., 0.)); rd += alb.g * a0.a * lobe(vec3(b0.a, a1.a, b1.a), vec3(0., 1., 0.));
        } else rd += tr * skyAt(d);
        break;
      }
      if (any(lessThanEqual(q, LO)) || any(greaterThanEqual(q, HI))) { rd += tr * skyAt(d); break; }
      vec4 v = vox(q);
      if (v.a > .01) {
        vec3 u = uvw(q - d * .42), alb = v.rgb * v.rgb * v.a * tr; vec4 a0 = textureLod(uA0, u, 0.), a1 = textureLod(uA1, u, 0.), b0 = textureLod(uB0, u, 0.), b1 = textureLod(uB1, u, 0.);
        ra += alb * a0.rgb * lobe(a1.xyz, -d); rb += alb * b0.rgb * lobe(b1.xyz, -d); rd += dot(alb, vec3(.333)) * a0.a * lobe(vec3(b0.a, a1.a, b1.a), -d);
        tr *= 1. - v.a; if (tr < .03) break;
      }
      t += ${f(VOX)} * (t > 14. ? 1.7 : t > 7. ? 1.3 : 1.);
    }
    a += ra; b += rb; day += rd; ad += d * dot(ra, LUM); bd += d * dot(rb, LUM); dd += d * rd;
  }
  float n = 1. / float(RAYS); a *= n; b *= n; day *= n; ad *= n; bd *= n; dd *= n;
  // Add what arrives directly. For lamps the last round leaves that to the pixels.
  ivec3 me = ivec3(ivec2(gl_FragCoord.xy), int(uLayer)); vec4 d0 = texelFetch(uD0, me, 0), d1 = texelFetch(uD1, me, 0), d2 = texelFetch(uD2, me, 0), d3 = texelFetch(uD3, me, 0);
  a += d0.rgb; ad += d1.xyz * dot(d0.rgb, LUM); if (uLast < .5) { b += d2.rgb; bd += d3.xyz * dot(d2.rgb, LUM); }
  dd /= max(day, 1e-4);
  oA0 = vec4(a, day); oA1 = vec4(ad / max(dot(a, LUM), 1e-4), dd.y); oB0 = vec4(b, dd.x); oB1 = vec4(bd / max(dot(b, LUM), 1e-4), dd.z);
#endif
}`;

const SMOOTH = /* glsl */ `
${COMMON}
precision highp sampler3D;
uniform sampler3D uA0, uA1, uB0, uB1, uVox; uniform float uLayer; uniform vec3 uDims;
in vec2 vUv;
layout(location = 0) out vec4 oA0; layout(location = 1) out vec4 oA1; layout(location = 2) out vec4 oB0; layout(location = 3) out vec4 oB1;
float solid(ivec3 c) { vec3 p = (vec3(c) + .5) / uDims; return textureLod(uVox, p, 0.).a; }
void main() {
  ivec3 c = ivec3(ivec2(gl_FragCoord.xy), int(uLayer)); ivec3 m = ivec3(uDims) - 1; vec4 a0 = vec4(0.), a1 = a0, b0 = a0, b1 = a0; float w = 0.;
  // Average with neighbours in open air; cells buried in a wall borrow from outside it.
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 q = clamp(c + ivec3(x, y, z), ivec3(0), m); float k = (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.) * (z == 0 ? 2. : 1.) * (1.02 - solid(q)); k *= k;
    a0 += k * texelFetch(uA0, q, 0); a1 += k * texelFetch(uA1, q, 0); b0 += k * texelFetch(uB0, q, 0); b1 += k * texelFetch(uB1, q, 0); w += k;
  }
  oA0 = a0 / w; oA1 = a1 / w; oB0 = b0 / w; oB1 = b1 / w;
}`;

function volume(nx: number, ny: number, nz: number): WebGL3DRenderTarget {
  const options = { format: RGBAFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false } as const;
  const t = new WebGL3DRenderTarget(nx, ny, nz, { ...options, count: 4 });
  for (let i = 0; i < 4; i++) {
    const tex = new Data3DTexture(null, nx, ny, nz);
    Object.assign(tex, options);
    tex.wrapR = ClampToEdgeWrapping;
    Object.assign(tex, { isRenderTargetTexture: true });
    t.textures[i] = tex;
  }
  return t;
}

const FULL_VERTEX = 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

class Quad {
  readonly scene = new Scene();
  readonly mesh: Mesh;
  private camera = new OrthographicCamera();
  constructor() {
    this.mesh = new Mesh(new PlaneGeometry(2, 2));
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  draw(renderer: WebGLRenderer, material: Material, target: WebGLRenderTarget | WebGL3DRenderTarget | null, layer = 0): void {
    this.mesh.material = material;
    renderer.setRenderTarget(target as WebGLRenderTarget | null, layer);
    renderer.render(this.scene, this.camera);
  }
}

export interface BakeQuality {
  cell: number;
  rays: number;
  bounces: number;
}

/** Everything the driver has to compile for the bake. Ask for it early and it is ready by the time the walls are up. */
export interface BakeKit {
  q: BakeQuality;
  uniforms: Record<string, { value: unknown }>;
  direct: ShaderMaterial;
  bounce: ShaderMaterial;
  smooth: ShaderMaterial;
  ready: Promise<void>;
}
export function bakeKit(renderer: WebGLRenderer, q: BakeQuality): BakeKit {
  const uniforms: BakeKit['uniforms'] = {};
  for (const k of ['uVox', 'uA0', 'uA1', 'uB0', 'uB1', 'uD0', 'uD1', 'uD2', 'uD3', 'uStripData', 'uDims']) uniforms[k] = { value: null };
  for (const k of ['uLampN', 'uStripN', 'uLast', 'uLayer', 'uSpin']) uniforms[k] = { value: 0 };
  uniforms.uLampData = U.uLampData;
  const make = (fragmentShader: string, defines: Record<string, number>): ShaderMaterial =>
    new ShaderMaterial({ glslVersion: GLSL3, vertexShader: FULL_VERTEX, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: NoBlending });
  const kit = { q, uniforms, direct: make(GATHER, { DIRECT: 1 }), bounce: make(GATHER, { RAYS: q.rays }), smooth: make(SMOOTH, {}) };
  const like = volume(4, 4, 4);
  renderer.setRenderTarget(like);
  const ready = compileTogether(renderer, [kit.direct, kit.bounce, kit.smooth]).then(() => like.dispose());
  renderer.setRenderTarget(null);
  return { ...kit, ready };
}

export async function bakeLight(renderer: WebGLRenderer, voxels: Voxels, kit: BakeKit, progress: (done: number) => void): Promise<void> {
  const { q, uniforms } = kit;
  await kit.ready;
  const nx = Math.round((STORE.x1 - STORE.x0) / q.cell);
  const ny = NY;
  const nz = Math.round((STORE.z1 - STORE.z0) / q.cell);
  const vox = voxels.texture();
  const tubes = stripTable();
  const quad = new Quad();
  uniforms.uVox.value = vox;
  uniforms.uDims.value = new Vector3(nx, ny, nz);
  uniforms.uStripData.value = tubes;
  uniforms.uLampN.value = LAMPS.length + 1;
  uniforms.uStripN.value = STRIPS.length;

  const direct = volume(nx, ny, nz);
  let front = volume(nx, ny, nz);
  let back = volume(nx, ny, nz);
  const read = (from: WebGL3DRenderTarget): void => {
    [uniforms.uA0.value, uniforms.uA1.value, uniforms.uB0.value, uniforms.uB1.value] = from.textures;
  };
  const steps = (q.bounces + 3) * nz;
  let done = 0;
  let mark = performance.now();
  const sweep = async (material: ShaderMaterial, target: WebGL3DRenderTarget): Promise<void> => {
    for (let z = 0; z < nz; z++) {
      uniforms.uLayer.value = z;
      quad.draw(renderer, material, target, z);
      done++;
      if (performance.now() - mark > 24 || z % 16 === 15) {
        renderer.setRenderTarget(null);
        // Flush, so a slow GPU never collects one enormous frame.
        renderer.getContext().flush();
        progress(done / steps);
        await new Promise((ok) => setTimeout(ok, 0));
        mark = performance.now();
      }
    }
  };

  read(back);
  [uniforms.uD0.value, uniforms.uD1.value, uniforms.uD2.value, uniforms.uD3.value] = back.textures;
  await sweep(kit.direct, direct);
  [uniforms.uD0.value, uniforms.uD1.value, uniforms.uD2.value, uniforms.uD3.value] = direct.textures;
  for (let b = 0; b < q.bounces; b++) {
    uniforms.uSpin.value = b;
    uniforms.uLast.value = b === q.bounces - 1 ? 1 : 0;
    read(b === 0 ? direct : back);
    await sweep(kit.bounce, front);
    [front, back] = [back, front];
  }
  for (let i = 0; i < 2; i++) {
    read(back);
    await sweep(kit.smooth, front);
    [front, back] = [back, front];
  }
  [front, back] = [back, front];
  renderer.setRenderTarget(null);

  [U.uVolA0.value, U.uVolA1.value, U.uVolB0.value, U.uVolB1.value] = front.textures;
  U.uVolMin.value.set(STORE.x0, 0, STORE.z0);
  U.uVolSize.value.set(STORE.x1 - STORE.x0, NY * RISE, STORE.z1 - STORE.z0);
  for (const t of [back, direct]) t.dispose();
  vox.dispose();
  tubes.dispose();
  for (const m of [kit.direct, kit.bounce, kit.smooth]) m.dispose();
}

// ---------------------------------------------------------------- shadows

/** An orthographic look down the key light at a rectangle of floor. */
export class ShadowView {
  readonly camera = new OrthographicCamera();
  readonly target: WebGLRenderTarget;
  private readonly bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  constructor(size: number) {
    this.target = new WebGLRenderTarget(size, size, { depthBuffer: true });
    const d = new DepthTexture(size, size, UnsignedIntType);
    d.compareFunction = LessEqualCompare;
    d.minFilter = d.magFilter = LinearFilter;
    this.target.depthTexture = d;
  }

  /** Frames a circle around a point, snapped to whole texels so nothing swims. `tall` squashes it for a sun near the horizon. */
  frame(x: number, y: number, z: number, radius: number, dir: Vector3, out: Matrix4, reach = 80, tall = 1): void {
    const cam = this.camera;
    const size = this.target.width;
    cam.left = -radius;
    cam.right = radius;
    cam.bottom = -radius * tall;
    cam.top = radius * tall;
    cam.near = 1;
    cam.far = reach * 2 + 30;
    cam.position.set(x, y, z).addScaledVector(dir, reach);
    if (dir.y > 0.9) cam.up.set(0, 0, -1);
    else cam.up.set(0, 1, 0);
    cam.lookAt(x, y, z);
    cam.updateMatrixWorld();
    const texel = (radius * 2) / size;
    const local = new Vector3(0, 0, 0).applyMatrix4(cam.matrixWorldInverse);
    const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    cam.position.addScaledVector(right, local.x % texel).addScaledVector(up, local.y % (texel * tall));
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    out.multiplyMatrices(this.bias, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }
}

/** The part of each storey that keeps a baked shadow map of its own floor. */
export const SOFT_RECT = [
  { x: -46, z: -40, w: 106, d: 84, y: 0 },
  { x: -39, z: -28, w: 36, d: 63, y: UPPER_Y },
] as const;

/**
 * Soft shadows on the floors: the average of many hard ones, taken from all
 * over the ceiling. Contact shadows stay crisp and tall things smear, because
 * that is what actually happens. Each storey gets its own, cast only by what
 * stands on it.
 */
export function bakeFloorShadow(renderer: WebGLRenderer, level: Level, cast: (view: ShadowView, level: Level) => void, size: number, samples: number): void {
  const q = SOFT_RECT[level];
  const view = new ShadowView(level ? 1536 : 2560);
  const k = size / SOFT_RECT[0].w;
  const target = new WebGLRenderTarget(Math.round(q.w * k), Math.round(q.d * k), { type: HalfFloatType, format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  const m = new Matrix4();
  const material = new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: FULL_VERTEX,
    fragmentShader: `precision highp sampler2DShadow; uniform sampler2DShadow uMap; uniform mat4 uMat; uniform vec4 uRect; uniform float uShare, uY; in vec2 vUv; out vec4 o;
      void main() { vec3 p = vec3(uRect.x + vUv.x * uRect.z, uY + .012, uRect.y + vUv.y * uRect.w); vec3 c = (uMat * vec4(p, 1.)).xyz; c.z -= .00008; o = vec4(texture(uMap, c) * uShare); }`,
    uniforms: { uMap: { value: view.target.depthTexture }, uMat: { value: m }, uRect: { value: [q.x, q.z, q.w, q.d] }, uShare: { value: 1 / samples }, uY: { value: q.y } },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneFactor,
  });
  const quad = new Quad();
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear(true, false, false);
  const dir = new Vector3();
  for (let i = 0; i < samples; i++) {
    const a = i * 2.39996;
    const lean = Math.sqrt((i + 0.5) / samples) * 0.85;
    dir.set(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize();
    view.frame(q.x + q.w / 2, q.y, q.z + q.d / 2, Math.hypot(q.w, q.d) / 2, dir, m, 60);
    cast(view, level);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    quad.draw(renderer, material, target);
    renderer.autoClear = auto;
  }
  renderer.setRenderTarget(null);
  view.target.dispose();
  view.target.depthTexture?.dispose();
  material.dispose();
  const slot = level ? 'uSoftUp' : 'uSoft';
  U[slot].value = target.texture;
}
