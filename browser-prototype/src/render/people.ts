/** Draws the crowd: one texture row per person, two levels of detail, one shader. */
import { type BufferGeometry, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, type Mesh, NearestFilter, RGBAFormat, ShaderMaterial } from 'three';
import { bodyGeometry, BONES, SLOTS } from './body.ts';
import { COMMON } from './glsl.ts';
import type { Look } from './looks.ts';
import { FRAGMENT, U } from './materials.ts';
import { BONE_FLOATS } from './pose.ts';
import { LAYER, type Stage } from './stage.ts';

export const MAX_PEOPLE = 256;
const WIDTH = 56;
const COLORS = BONES * 3;
const EXTRA = COLORS + SLOTS / 4;

const VERTEX = /* glsl */ `
${COMMON}
in vec3 aNormal; in vec4 aSkin, aSurf; in float iRow;
uniform highp sampler2D uCrowd; uniform float uTime;
out vec3 vPos, vLoc, vLn, vNor; out vec4 vCol, vTint; flat out vec4 vSurf; flat out vec2 vRot; out float vSeed; out vec3 vFace;
void main() {
  int row = int(iRow + .5), part = int(aSurf.w + .5), slot = int(aSkin.w + .5), flags = int(aSurf.y + .5);
  vec4 ex = texelFetch(uCrowd, ivec2(${EXTRA}, row), 0);
  vPos = vFace = position; vLoc = position * 2.3; vLn = vNor = aNormal; vCol = vTint = vec4(1.); vSurf = vec4(aSurf.xyz, 255.); vRot = vec2(1., 0.); vSeed = ex.w;
  if (part > 0) { uint m = uint((part < 16 ? ex.x : ex.y) + .5); if (((m >> uint(part & 15)) & 1u) == 0u) { gl_Position = vec4(2., 2., 2., 1.); return; } }
#ifdef CASTER
  // Badges and radios are too thin to shade anything but themselves.
  if (part == 18 || part == 19) { gl_Position = vec4(2., 2., 2., 1.); return; }
#endif
  float packed = texelFetch(uCrowd, ivec2(${COLORS} + slot / 4, row), 0)[slot % 4];
  vCol = vec4(vec3(floor(packed / 65536.), mod(floor(packed / 256.), 256.), mod(packed, 256.)) / 255., (flags & 128) != 0 ? .11 : 0.);
  int a = int(aSkin.x + .5) * 3, b = int(aSkin.y + .5) * 3; float w = aSkin.z / 255.;
  vec4 r0 = texelFetch(uCrowd, ivec2(a, row), 0), r1 = texelFetch(uCrowd, ivec2(a + 1, row), 0), r2 = texelFetch(uCrowd, ivec2(a + 2, row), 0);
  if (w > 0.) { r0 = mix(r0, texelFetch(uCrowd, ivec2(b, row), 0), w); r1 = mix(r1, texelFetch(uCrowd, ivec2(b + 1, row), 0), w); r2 = mix(r2, texelFetch(uCrowd, ivec2(b + 2, row), 0), w); }
  // Build: a little more person all round, except the head, hands and what they carry.
  vec3 q = position; bool soft = a < 9 || (a >= 15 && a != 21 && a != 30 && a != 39 && a != 48); if (soft) q += vec3(aNormal.x, 0., aNormal.z) * ex.z;
  if ((flags & 16) != 0) { float b = fract(uTime * .19 + ex.w * 7.3); q.y = mix(q.y, 1.669, .9 * smoothstep(.0, .010, b) * smoothstep(.034, .02, b)); }
  if ((flags & 64) != 0) q.y = mix(1.597, q.y, .25 + .75 * abs(sin(uTime * 9.3 + ex.w * 20.) * sin(uTime * 5.1 + ex.w * 9.)));
  vec4 p = vec4(q, 1.); vPos = vec3(dot(r0, p), dot(r1, p), dot(r2, p));
  vNor = vec3(dot(r0.xyz, aNormal), dot(r1.xyz, aNormal), dot(r2.xyz, aNormal));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.);
}`;

export class People {
  readonly data = new Float32Array(WIDTH * 4 * MAX_PEOPLE);
  private readonly texture: DataTexture;
  private readonly near: { geometry: InstancedBufferGeometry; rows: InstancedBufferAttribute; mesh: Mesh };
  private readonly far: { geometry: InstancedBufferGeometry; rows: InstancedBufferAttribute; mesh: Mesh };
  private counts = [0, 0];

  constructor(stage: Stage) {
    this.texture = new DataTexture(this.data, WIDTH, MAX_PEOPLE, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    const uniforms = { ...U, uCrowd: { value: this.texture } };
    const make = (fragmentShader: string, shadow: boolean): ShaderMaterial =>
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader,
        uniforms,
        defines: { SKINNED: '', ...(shadow && { CASTER: '' }), ...(stage.spec.soft && { SOFT_SHADOWS: '' }) },
        side: DoubleSide,
        colorWrite: !shadow,
      });
    const paint = make(FRAGMENT, false);
    stage.depthPeople = make('void main() {}', true);
    const mesh = (base: BufferGeometry): { geometry: InstancedBufferGeometry; rows: InstancedBufferAttribute; mesh: Mesh } => {
      const geometry = new InstancedBufferGeometry();
      for (const name of ['position', 'aNormal', 'aSkin', 'aSurf']) geometry.setAttribute(name, base.getAttribute(name));
      geometry.setIndex(base.getIndex());
      const rows = new InstancedBufferAttribute(new Float32Array(MAX_PEOPLE), 1).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
      geometry.setAttribute('iRow', rows);
      geometry.instanceCount = 0;
      return { geometry, rows, mesh: stage.add(geometry, paint, LAYER.MIRRORED, LAYER.PEOPLE) };
    };
    this.near = mesh(bodyGeometry(true));
    this.far = mesh(bodyGeometry(false));
  }

  begin(): void {
    this.counts = [0, 0];
  }
  /** Where a person's bones go in `data`. */
  offset(row: number): number {
    return row * WIDTH * 4;
  }
  dress(row: number, l: Look): void {
    const k = this.offset(row) + BONE_FLOATS;
    this.data.set(l.colors, k);
    this.data.set([l.lo, l.hi, l.girth, l.seed], k + SLOTS);
  }
  show(row: number, close: boolean): void {
    const set = close ? this.near : this.far;
    (set.rows.array as Float32Array)[this.counts[close ? 0 : 1]++] = row;
  }
  end(): void {
    for (const [i, set] of [this.near, this.far].entries()) {
      set.rows.needsUpdate = true;
      set.geometry.instanceCount = this.counts[i];
      set.mesh.visible = this.counts[i] > 0;
    }
    this.texture.needsUpdate = true;
  }
}
