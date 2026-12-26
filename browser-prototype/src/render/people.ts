/**
 * Draws the crowd. One texture row per person holds their bones, colours and
 * mood; every sleeve, haircut and backpack is one mesh shared by whoever is
 * wearing it. Close by they are drawn garment by garment, across the hall as
 * one piece. Nobody is ever left out.
 */
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, FrontSide, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, type Mesh, NearestFilter, NoColorSpace, RGBAFormat, ShaderMaterial,
} from 'three';
import { BONES, FAR_PARTS, PART, PARTS, SHOULDER, SLOT, SLOTS } from './anatomy.ts';
import { COMMON } from './glsl.ts';
import type { Look } from './looks.ts';
import { wren } from './manual.ts';
import { FRAGMENT, U } from './materials.ts';
import { NEEDLEWORK } from './needlework.ts';
import { LAYER, type Stage } from './stage.ts';
import type { Cut, Wardrobe } from './tailor.ts';

/** The busiest Saturday in ninety seeded days had 466 people on screen. Nobody is turned away for want of a row. */
export const MAX_PEOPLE = 640;
const COLORS = BONES * 3;
/** Texels after the colours. */
const T = { bits: COLORS + SLOTS / 4, root: COLORS + SLOTS / 4 + 1, swing: COLORS + SLOTS / 4 + 2, mood: COLORS + SLOTS / 4 + 3, gaze: COLORS + SLOTS / 4 + 4, wear: COLORS + SLOTS / 4 + 5, body: COLORS + SLOTS / 4 + 6 } as const;
const WIDTH = 88;

/** How many people can be drawn garment by garment at each distance. The rest are drawn whole. */
const NEAR = 40;
const MID = 112;

const VERTEX = /* glsl */ `
${COMMON}
in vec4 aNormal, aBones, aWeights, aSurf, aKind; in float iRow;
uniform highp sampler2D uCrowd; uniform float uTime, uLift, uCastUp;
out vec3 vPos, vLoc, vLn, vNor; out vec4 vCol, vTint; flat out vec4 vSurf; flat out vec2 vRot; out float vSeed; out vec3 vFace; flat out float vUp;
flat out int vPart, vSlot; flat out vec4 vMood, vGaze, vWear; flat out vec3 vTone, vTrim, vHair;
int row;
vec4 at(int x) { return texelFetch(uCrowd, ivec2(x, row), 0); }
vec3 dyeOf(int slot) { float c = at(${COLORS} + slot / 4)[slot & 3]; return vec3(floor(c / 65536.), mod(floor(c / 256.), 256.), mod(c, 256.)) / 255.; }
vec4 ex;
bool wears(int p) { return ((uint((p < 16 ? ex.x : ex.y) + .5) >> uint(p & 15)) & 1u) == 1u; }
// Whatever is worn underneath stays underneath.
vec3 tuck(vec3 q, int part, int slot) {
  if (part == ${PART.trousers} && slot == ${SLOT.shoe}) { vec2 leg = vec2(q.x < 0. ? -.0995 : .0995, -.012); q.xz = leg + (q.xz - leg) * mix(1., .7, smoothstep(.085, .15, q.y)); return q; }
  if (part == ${PART.skirt} && wears(${PART.coat})) q.xz *= mix(1., .78, smoothstep(.40, .52, q.y));
  else if (part == ${PART.skirt} && wears(${PART.parka})) q.xz *= mix(1., .86, smoothstep(.62, .76, q.y));
  else if ((part == ${PART.sweater} || part == ${PART.shirt}) && (wears(${PART.vest}) || wears(${PART.apron}))) q.xz *= mix(1., .93, smoothstep(.180, .160, abs(q.x)) * smoothstep(1.38, 1.32, q.y));
  return q;
}
// Straps go over whatever is thickest.
float strap(int part) {
  if (part != ${PART.crossbody} && part != ${PART.backpack} && part != ${PART.tote}) return 0.;
  return wears(${PART.puffer}) ? .017 : wears(${PART.parka}) ? .011 : wears(${PART.coat}) ? .004 : 0.;
}
// More or less of somebody, measured on the dummy so that a coat still goes over a jumper.
vec3 build(vec3 q, vec4 b, int part) {
  if (q.y > 1.5 || part == ${PART.hands} || part == ${PART.mittens}) return q;
  float side = q.x < 0. ? -1. : 1., ax = abs(q.x), t = (ax - ${SHOULDER.x}) * .5 - (q.y - ${SHOULDER.y}) * .8660254, off = -(ax - ${SHOULDER.x}) * .8660254 - (q.y - ${SHOULDER.y}) * .5;
  vec2 r = vec2(off, q.z + .012); float arm = smoothstep(.02, .09, t) * smoothstep(.15, .115, length(r));
  float trunk = smoothstep(.70, .90, q.y) * smoothstep(1.47, 1.37, q.y) * (1. - arm), hip = (q.y - .92) / .13, mid = (q.y - 1.05) / .14;
  vec3 o = q; vec2 d = normalize(vec2(q.x, q.z * 1.25) + 1e-4);
  o.xz += d * trunk * (b.x + b.z * exp(-hip * hip)); o.z += b.y * trunk * exp(-mid * mid) * smoothstep(-.02, .10, q.z);
  r = normalize(r + 1e-4) * b.x * .55 * arm * smoothstep(.52, .46, t); o += vec3(-side * .8660254 * r.x, -.5 * r.x, r.y);
  float leg = smoothstep(.16, .30, q.y) * (1. - smoothstep(.70, .90, q.y)); if (leg > 0. && ax < .22) o.xz += normalize(vec2(q.x - side * .096, q.z) + 1e-4) * b.x * .5 * leg;
  return o;
}
// Faces differ in the parts you remember: the nose, the jaw, how far the chin has got ahead of the rest.
vec3 features(vec3 q, float seed, int part) {
  float nose = fract(seed * 13.7), jaw = fract(seed * 29.3), chin = fract(seed * 7.9), low = smoothstep(1.632, 1.585, q.y) * smoothstep(1.50, 1.545, q.y);
  q.x *= 1. + low * (jaw - .45) * .22; q.y -= smoothstep(1.60, 1.56, q.y) * smoothstep(1.515, 1.55, q.y) * smoothstep(.0, .05, q.z) * (chin - .4) * .014;
  if (part == ${PART.head}) {
    vec3 d = q - vec3(0., 1.625, .088); float n = exp(-dot(d, d) / .00042) * smoothstep(.082, .092, q.z);
    q += d * n * mix(-.34, .50, nose * nose); q.y -= n * (fract(seed * 41.) - .5) * .009;
    if (abs(q.x) > .079) q.x *= 1. + (fract(seed * 17.) - .4) * .07;
  }
  return q;
}
void main() {
  row = int(iRow + .5); int part = int(aKind.y + .5), slot = int(aKind.x + .5);
  ex = at(${T.bits}); vec4 root = at(${T.root});
  vUp = root.w; vPos = vFace = position; vLoc = position * 2.3; vLn = vNor = aNormal.xyz; vCol = vTint = vec4(1.); vSurf = aSurf; vRot = vec2(1., 0.); vSeed = ex.w;
  vPart = part; vSlot = slot; vMood = vGaze = vWear = vec4(0.); vTone = vTrim = vHair = vec3(0.);
#ifdef CASTER
  if (vUp > uCastUp) { gl_Position = vec4(2., 2., 2., 1.); return; }
#endif
#ifdef WHOLE
  if (!wears(part)) { gl_Position = vec4(2., 2., 2., 1.); return; }
#endif
  vec4 r0 = vec4(0.), r1 = vec4(0.), r2 = vec4(0.);
  for (int i = 0; i < 4; i++) { float w = aWeights[i]; if (w > 0.) { int b = int(aBones[i] + .5) * 3; r0 += w * at(b); r1 += w * at(b + 1); r2 += w * at(b + 2); } }
  vec4 body = at(${T.body}); vec3 q = build(tuck(position, part, slot), body, part); q += normalize(vec3(q.x, 0., q.z * 1.2) + 1e-5) * strap(part) * smoothstep(1.50, 1.42, q.y) + vec3(0., strap(part), 0.) * smoothstep(1.38, 1.46, q.y); if (part == ${PART.head} || part == ${PART.beard}) q = features(q, ex.w, part);
#ifdef CASTER
  q -= aNormal.xyz * .016;
#else
  vCol = vec4(dyeOf(slot), 0.); vec4 wear = at(${T.wear}); bool warm = part == ${PART.beanie} || part == ${PART.scarf} || part == ${PART.hijab} || part == ${PART.cup};
  vMood = at(${T.mood}); vGaze = at(${T.gaze}); vWear = vec4(part < 5 ? wear.x : part < 11 ? wear.y : wear.z, 0., wear.w, body.w);
  vTone = toLinear(dyeOf(warm ? 3 : part == ${PART.beard} ? 0 : 12)); vTrim = toLinear(dyeOf(warm ? 12 : 3)); vHair = toLinear(dyeOf(part == ${PART.vest} ? 14 : part == ${PART.badge} ? 12 : 1));
  // Eyelids and mouths are drawn, but a jaw that never moves gives the game away.
  if (part == ${PART.head} || part == ${PART.beard}) q.y -= vMood.w * .0055 * smoothstep(1.604, 1.580, q.y) * smoothstep(.0, .05, q.z) * smoothstep(1.53, 1.56, q.y);
#endif
  vec4 p = vec4(q, 1.); vPos = vec3(dot(r0, p), dot(r1, p), dot(r2, p));
  vec4 sw = at(${T.swing}); float sway = aKind.z / 255.; if (sway > 0.) vPos += sway * (sw.xyz + sw.w * vec3(sin(uTime * 3.1 + position.y * 7. + ex.w * 20.), 0., cos(uTime * 2.3 + position.x * 9. + ex.w * 31.)));
  vPos += root.xyz; vNor = vec3(dot(r0.xyz, aNormal.xyz), dot(r1.xyz, aNormal.xyz), dot(r2.xyz, aNormal.xyz));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos + vec3(0., uLift * vUp, 0.), 1.);
}`;

/** Prints for bags and backs of shirts: the wren, and the name over the door. */
function prints(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const c = canvas.getContext('2d') as CanvasRenderingContext2D;
  c.fillStyle = '#000';
  c.fillRect(0, 0, 1024, 256);
  c.save();
  // Drawn as an outline: ink where the light is.
  wren(c, 128, 226, 214, { ink: '#fff', body: '#000', key: '#000', line: 1.7 });
  c.restore();
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.setTransform(1, 0, 0, 2, 384, 128);
  c.font = '800 58px "Bricolage Grotesque", sans-serif';
  c.fillText('ÅSLAND', 0, 4, 240);
  c.setTransform(1, 0, 0, 1, 0, 0);
  const t = new CanvasTexture(canvas);
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 4;
  return t;
}

const shape = (c: Cut): BufferGeometry => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(c.position, 3));
  g.setAttribute('aNormal', new BufferAttribute(c.normal, 4, true));
  g.setAttribute('aBones', new BufferAttribute(c.bones, 4));
  g.setAttribute('aWeights', new BufferAttribute(c.weights, 4, true));
  g.setAttribute('aSurf', new BufferAttribute(c.surf, 4));
  g.setAttribute('aKind', new BufferAttribute(c.kind, 4));
  g.setIndex(new BufferAttribute(c.position.length / 3 < 65536 ? new Uint16Array(c.index) : c.index, 1));
  return g;
};
const copies = (base: BufferGeometry): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  for (const name of Object.keys(base.attributes)) g.setAttribute(name, base.getAttribute(name));
  g.setIndex(base.getIndex());
  g.instanceCount = 0;
  return g;
};

interface Rail {
  geometry: InstancedBufferGeometry;
  mesh: Mesh;
  /** Where this part's list of rows starts, and how many are on it. */
  start: number;
  count: number;
}

export class People {
  readonly data = new Float32Array(WIDTH * 4 * MAX_PEOPLE);
  private readonly texture: DataTexture;
  private readonly lists = new Float32Array(PARTS * (NEAR + MID));
  private readonly buffer = new InstancedInterleavedBuffer(this.lists, 1, 1);
  private readonly near: (Rail | null)[] = [];
  private readonly mid: (Rail | null)[] = [];
  private readonly far: { geometry: InstancedBufferGeometry; rows: InstancedBufferAttribute; mesh: Mesh };
  /** Everybody, for the shadow maps: they only need the outline. */
  private readonly shade: { geometry: InstancedBufferGeometry; rows: InstancedBufferAttribute; mesh: Mesh };
  private counts = { near: 0, mid: 0, far: 0, all: 0 };
  private readonly stage: Stage;

  constructor(stage: Stage, rail: Wardrobe) {
    this.stage = stage;
    this.texture = new DataTexture(this.data, WIDTH, MAX_PEOPLE, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.buffer.setUsage(DynamicDrawUsage);
    const uniforms = { ...U, uCrowd: { value: this.texture }, uPrint: { value: prints() } };
    const make = (fragmentShader: string, o: { whole: boolean; caster: boolean }): ShaderMaterial =>
      new ShaderMaterial({
        glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader, uniforms,
        defines: { SKINNED: '', ...(o.whole && { WHOLE: '' }), ...(o.caster && { CASTER: '' }), ...(stage.spec.soft && { SOFT_SHADOWS: '' }) },
        // Cloth has an inside, and a deep bow shows it.
        side: o.caster ? FrontSide : DoubleSide, colorWrite: !o.caster,
      });
    const ink = FRAGMENT + NEEDLEWORK;
    const paint = make(ink, { whole: false, caster: false });
    const whole = make(ink, { whole: true, caster: false });
    stage.depthPeople = make('void main() {}', { whole: true, caster: true });
    let start = 0;
    const hang = (c: Cut, room: number): Rail | null => {
      const from = start;
      start += room;
      if (c.index.length === 0) return null;
      const geometry = copies(shape(c));
      geometry.setAttribute('iRow', new InterleavedBufferAttribute(this.buffer, 1, from));
      return { geometry, mesh: stage.add(geometry, paint, LAYER.MIRRORED), start: from, count: 0 };
    };
    for (const c of rail.near) this.near.push(hang(c, NEAR));
    for (const c of rail.mid) this.mid.push(hang(c, MID));
    const base = shape(rail.far);
    const all = (material: ShaderMaterial, layer: number): { geometry: InstancedBufferGeometry; rows: InstancedBufferAttribute; mesh: Mesh } => {
      const geometry = copies(base);
      const rows = new InstancedBufferAttribute(new Float32Array(MAX_PEOPLE), 1).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
      geometry.setAttribute('iRow', rows);
      return { geometry, rows, mesh: stage.add(geometry, material, layer) };
    };
    this.far = all(whole, LAYER.MIRRORED);
    this.shade = all(whole, LAYER.PEOPLE);
  }

  /** How many lines the picture has. */
  get lines(): number {
    return this.stage.renderer.domElement.height;
  }
  begin(): void {
    this.counts = { near: 0, mid: 0, far: 0, all: 0 };
    for (const list of [this.near, this.mid]) for (const r of list) if (r) r.count = 0;
  }
  /** Where a person's bones go in `data`. */
  offset(row: number): number {
    return row * WIDTH * 4;
  }
  /** What they have on. Only needed when it changes. */
  dress(row: number, l: Look, parts: readonly number[]): void {
    const k = this.offset(row);
    let [lo, hi] = [0, 0];
    for (const p of parts) {
      if (p < 16) lo += 2 ** p;
      else if (p < FAR_PARTS) hi += 2 ** (p - 16);
    }
    this.data.set(l.colors, k + COLORS * 4);
    if (parts.includes(PART.mittens)) this.data[k + COLORS * 4 + SLOT.hand] = l.mittens;
    this.data.set([lo, hi, 0, l.seed], k + T.bits * 4);
    this.data.set([l.pattern.top, l.pattern.outer, l.pattern.bottom, l.pattern.warm], k + T.wear * 4);
    this.data.set([l.girth, l.belly, l.hips, l.skin], k + T.body * 4);
  }
  place(row: number, x: number, y: number, z: number, up: boolean): void {
    const k = this.offset(row) + T.root * 4;
    this.data[k] = x;
    this.data[k + 1] = y;
    this.data[k + 2] = z;
    this.data[k + 3] = up ? 1 : 0;
  }
  swing(row: number, x: number, y: number, z: number, flutter: number): void {
    const k = this.offset(row) + T.swing * 4;
    this.data[k] = x;
    this.data[k + 1] = y;
    this.data[k + 2] = z;
    this.data[k + 3] = flutter;
  }
  face(row: number, smile: number, brow: number, lids: number, open: number, gx: number, gy: number, flush: number, years: number): void {
    const k = this.offset(row) + T.mood * 4;
    const d = this.data;
    d[k] = smile;
    d[k + 1] = brow;
    d[k + 2] = lids;
    d[k + 3] = open;
    d[k + 4] = gx;
    d[k + 5] = gy;
    d[k + 6] = flush;
    d[k + 7] = years;
  }
  /** `size` is how tall they stand on screen, in pixels. `held` is whatever is in their hands right now. */
  show(row: number, parts: readonly number[], held: readonly number[], size: number): void {
    (this.shade.rows.array as Float32Array)[this.counts.all++] = row;
    const close = size > 430 && this.counts.near < NEAR;
    const room = close || (size > 105 && this.counts.mid < MID);
    if (!room) {
      (this.far.rows.array as Float32Array)[this.counts.far++] = row;
      return;
    }
    if (close) this.counts.near++;
    else this.counts.mid++;
    const rails = close ? this.near : this.mid;
    for (const p of parts) {
      const r = rails[p];
      if (r) this.lists[r.start + r.count++] = row;
    }
    for (const p of held) {
      const r = rails[p];
      if (r) this.lists[r.start + r.count++] = row;
    }
  }
  end(): void {
    for (const list of [this.near, this.mid]) {
      for (const r of list) {
        if (!r) continue;
        r.geometry.instanceCount = r.count;
        r.mesh.visible = r.count > 0;
      }
    }
    this.buffer.needsUpdate = true;
    for (const [set, n] of [[this.far, this.counts.far], [this.shade, this.counts.all]] as const) {
      set.rows.clearUpdateRanges();
      set.rows.addUpdateRange(0, Math.max(1, n));
      set.rows.needsUpdate = true;
      set.geometry.instanceCount = n;
      set.mesh.visible = n > 0;
    }
    this.texture.needsUpdate = true;
  }
  /** For the curious: how many are drawn each way. */
  get tally(): Readonly<{ near: number; mid: number; far: number; all: number }> {
    return this.counts;
  }
}
