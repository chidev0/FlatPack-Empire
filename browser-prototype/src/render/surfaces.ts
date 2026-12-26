/**
 * Every material in the store comes from one texture array, painted on the GPU
 * at start-up. Each layer tiles, and stores a normal (xy), an albedo multiplier
 * and a roughness multiplier.
 */
import {
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  NoBlending,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  type Texture,
  UnsignedByteType,
  WebGLArrayRenderTarget,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

/** Order matters: the index is the texture layer. `size` is metres per tile. */
export const SURFACES = [
  { name: 'plain', size: 1.3 },
  { name: 'concrete', size: 3.2 },
  { name: 'wood', size: 1.3 },
  { name: 'planks', size: 1.92 },
  { name: 'fabric', size: 0.22 },
  { name: 'boucle', size: 0.34 },
  { name: 'rug', size: 0.46 },
  { name: 'plaster', size: 1.7 },
  { name: 'metal', size: 0.8 },
  { name: 'ribbed', size: 1.2 },
  { name: 'card', size: 0.9 },
  { name: 'tile', size: 0.6 },
  { name: 'asphalt', size: 2.4 },
  { name: 'block', size: 1.6 },
  { name: 'leaf', size: 0.3 },
  { name: 'leather', size: 0.3 },
] as const;
export type SurfaceName = (typeof SURFACES)[number]['name'];
export const surfaceIndex = (name: SurfaceName): number => SURFACES.findIndex((s) => s.name === name);

export const NOISE = /* glsl */ `
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.; a *= .5; } return s; }
`;

const PAINT = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 outColor;
${NOISE}
// Value noise that repeats every "per" cells.
float pn(vec2 uv, vec2 per) { vec2 p = uv * per, i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  vec2 a = mod(i, per), b = mod(i + 1., per);
  return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y); }
float pf(vec2 uv, vec2 per) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * pn(uv, per); per *= 2.; a *= .5; } return s / .97; }
// Distance to nearest feature point, and that cell's id.
vec2 cells(vec2 uv, float per) { vec2 p = uv * per, i = floor(p), f = fract(p); float d = 9., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 c = mod(i + g, per); vec2 o = h22(c + 7.);
    float q = length(g + o - f); if (q < d) { d = q; id = h21(c); } } return vec2(d, id); }

// x height, y albedo multiplier (1 = unchanged), z roughness multiplier
vec3 grain(vec2 uv, float seed) {
  float warp = pf(uv + seed, vec2(2., 5.)) - .5;
  float rings = .5 + .5 * sin(6.2831 * (uv.y * 7. + warp * 1.7 + seed * 3.));
  float fine = pn(uv + seed, vec2(5., 170.));
  float pores = smoothstep(.72, .95, pn(uv + seed * 2., vec2(9., 240.)));
  float broad = pf(uv + seed, vec2(3., 12.));
  float a = 1.0 + .07 * (rings - .5) + .09 * (broad - .5) + .07 * (fine - .5) - .10 * pores;
  return vec3(.5 + .12 * fine - .3 * pores, a, .95 + .18 * (fine - .5) + .15 * pores);
}
vec3 surf(vec2 uv) {
#if LAYER == 1
  // polished concrete
  float cloud = pf(uv, vec2(3.)), mid = pf(uv + .37, vec2(11.)), fine = pn(uv, vec2(260.));
  vec2 c = cells(uv, 34.); float stone = smoothstep(.34, .2, c.x) * (c.y - .5);
  float pit = smoothstep(.10, .03, cells(uv + .5, 46.).x) * step(.82, h21(floor(uv * 46.)));
  float scuff = smoothstep(.62, .8, pn(uv, vec2(5., 60.))) * smoothstep(.45, .7, pf(uv + .2, vec2(4.)));
  return vec3(.5 + .05 * fine - .4 * pit, 1. + .20 * (cloud - .5) + .12 * (mid - .5) + .06 * (fine - .5) + .07 * stone - .3 * pit - .05 * scuff,
    .86 + .55 * (cloud - .5) + .35 * (mid - .5) + .3 * scuff + .4 * pit);
#elif LAYER == 2
  return grain(uv, 0.);
#elif LAYER == 3
  // floorboards
  float rows = 10.; float r = floor(uv.y * rows); float shift = h11(r + 3.) ; float x = uv.x + shift;
  float seg = floor(x * 1.0); float id = h21(vec2(r, mod(seg, 1.) + 5.));
  vec3 g = grain(vec2(uv.x + id * 5., fract(uv.y * rows) / 6. + id), id);
  float gy = abs(fract(uv.y * rows) - .5) * 2.; float gx = min(fract(x), 1. - fract(x)) * 1.92;
  float gap = max(smoothstep(.972, .995, gy), smoothstep(.0035, .0012, gx));
  return vec3(mix(g.x, 0., gap), g.y * (.90 + .2 * id) * (1. - .55 * gap), g.z + .3 * gap);
#elif LAYER == 4
  // linen weave
  float n = 26.; vec2 t = uv * n; float over = step(.5, fract((floor(t.x) + floor(t.y)) * .5));
  float a = sin(3.14159 * fract(t.x)), b = sin(3.14159 * fract(t.y));
  float h = mix(a * .55 + .45 * b * .4, b * .55 + .45 * a * .4, over);
  float slub = pn(uv, vec2(3., 26.)) * .5 + pn(uv, vec2(26., 3.)) * .5;
  return vec3(h, .80 + .26 * h + .22 * (slub - .5) + .08 * (pn(uv, vec2(120.)) - .5), 1.15);
#elif LAYER == 5
  // boucle
  vec2 c = cells(uv, 15.); float h = 1. - smoothstep(0., .75, c.x); float f = pn(uv, vec2(90.));
  return vec3(h * .9 + .1 * f, .80 + .26 * h + .10 * (c.y - .5), 1.2);
#elif LAYER == 6
  // hand-loomed rug
  float rows = 22.; float r = fract(uv.y * rows + .3 * (pn(uv, vec2(12.)) - .5)); float loop = sin(3.14159 * fract(uv.x * 30. + .5 * mod(floor(uv.y * rows), 2.)));
  float h = sin(3.14159 * r) * (.65 + .35 * loop);
  return vec3(h, .80 + .24 * h + .16 * (pf(uv, vec2(6.)) - .5), 1.25);
#elif LAYER == 7
  // rolled paint
  float f = pf(uv, vec2(60.)), b = pf(uv, vec2(3.));
  return vec3(.5 + .5 * (f - .5), 1. + .035 * (f - .5) + .05 * (b - .5), 1. + .12 * (b - .5));
#elif LAYER == 8
  // powder coat
  float f = pf(uv, vec2(90.)), b = pf(uv, vec2(5.)); float s = smoothstep(.80, .92, pn(uv, vec2(3., 150.))) * step(.55, pn(uv, vec2(7.)));
  return vec3(.5 + .35 * (f - .5), 1. + .06 * (b - .5) + .06 * s, 1. + .2 * (b - .5) - .1 * s);
#elif LAYER == 9
  // standing-seam cladding, ribs along v
  float x = fract(uv.x * 8.); float rib = smoothstep(.0, .09, x) * smoothstep(.30, .21, x); float b = pf(uv, vec2(4.));
  float streak = pn(uv, vec2(48., 2.));
  return vec3(rib, 1. + .08 * (b - .5) + .06 * (streak - .5) - .10 * smoothstep(.36, .30, x) * step(.21, x), 1. + .2 * (b - .5));
#elif LAYER == 10
  // corrugated board
  float f = pf(uv, vec2(80., 40.)), b = pf(uv, vec2(4.)); float flute = .5 + .5 * sin(uv.x * 6.2831 * 130.); float fleck = smoothstep(.86, .96, pn(uv, vec2(130., 60.)));
  float scuff = smoothstep(.6, .8, pn(uv, vec2(14., 40.))) * smoothstep(.5, .75, b);
  return vec3(.5 + .06 * flute + .08 * f, 1. + .14 * (b - .5) + .10 * (f - .5) - .16 * fleck + .02 * flute + .07 * scuff, 1.05);
#elif LAYER == 11
  // stoneware tile
  vec2 t = uv * 4.; vec2 f = abs(fract(t) - .5) * 2.; float gap = smoothstep(.95, .985, max(f.x, f.y)); float id = h21(mod(floor(t), 4.));
  float edge = smoothstep(.86, .95, max(f.x, f.y));
  return vec3(1. - .3 * edge - .7 * gap, (.93 + .12 * id + .06 * (pf(uv, vec2(24.)) - .5)) * (1. - .28 * gap), mix(.75, 2., gap));
#elif LAYER == 12
  // asphalt
  vec2 c = cells(uv, 90.); float f = pf(uv, vec2(8.)); float st = 1. - smoothstep(.1, .55, c.x);
  float crack = smoothstep(.018, .004, abs(pf(uv + .11, vec2(5.)) - .5)) * smoothstep(.55, .7, pf(uv, vec2(3.)));
  return vec3(st * .8 - crack, .82 + .30 * st * c.y + .30 * (f - .5) - .4 * crack, 1. + .3 * (f - .5));
#elif LAYER == 13
  // painted blockwork, four courses to the tile
  vec2 t = uv * vec2(4., 8.); t.x += .5 * mod(floor(t.y), 2.); vec2 f = abs(fract(t) - .5) * 2.; float gap = max(smoothstep(.955, .985, f.x), smoothstep(.91, .97, f.y)); float id = h21(mod(floor(t), vec2(4., 8.)));
  float rough = pf(uv, vec2(50.));
  return vec3(.6 + .2 * rough - .6 * gap, (.985 + .03 * id + .04 * (rough - .5)) * (1. - .16 * gap), 1.1);
#elif LAYER == 14
  // leaf
  float v = abs(fract(uv.x * 10. + uv.y * 4.) - .5) * 2.; float f = pf(uv, vec2(20.));
  return vec3(.5 + .25 * v, .86 + .16 * v + .22 * (f - .5), .95);
#elif LAYER == 15
  // leather, rubber
  vec2 c = cells(uv, 26.); float h = smoothstep(0., .5, c.x);
  return vec3(1. - h * .6, 1. + .10 * (c.y - .5) - .10 * smoothstep(.45, .7, c.x), 1. + .25 * (c.y - .5));
#else
  float f = pf(uv, vec2(70.)), b = pf(uv, vec2(4.));
  return vec3(.5 + .15 * (f - .5), 1. + .025 * (f - .5) + .04 * (b - .5), 1. + .08 * (b - .5));
#endif
}
void main() { outColor = vec4(surf(vUv), 1.); }`;

/** How deep each one is cut. */
const BUMP = [0.25, 0.9, 0.9, 1.5, 2.6, 3.2, 3, 0.55, 0.5, 6, 0.7, 2.4, 3.2, 3, 1.2, 1.4];
/** Heights into slopes. Its own pass, so no shader has to paint the same spot five times over. */
const SLOPE = /* glsl */ `
precision highp float;
uniform highp sampler2D uMap; uniform float uBump;
out vec4 outColor;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), size = textureSize(uMap, 0); vec3 c = texelFetch(uMap, p, 0).rgb;
  float dx = texelFetch(uMap, ivec2((p.x + 1) % size.x, p.y), 0).r - texelFetch(uMap, ivec2((p.x + size.x - 1) % size.x, p.y), 0).r;
  float dy = texelFetch(uMap, ivec2(p.x, (p.y + 1) % size.y), 0).r - texelFetch(uMap, ivec2(p.x, (p.y + size.y - 1) % size.y), 0).r;
  outColor = vec4(clamp(-vec2(dx, dy) * uBump, -.95, .95) * .5 + .5, clamp(c.yz * .5, 0., 1.));
}`;

export async function paintSurfaces(renderer: WebGLRenderer, size = 1024): Promise<Texture> {
  const target = new WebGLArrayRenderTarget(size, size, SURFACES.length, {
    format: RGBAFormat,
    type: UnsignedByteType,
    colorSpace: NoColorSpace,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    depthBuffer: false,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const height = new WebGLRenderTarget(size, size, { format: RGBAFormat, type: HalfFloatType, depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter });
  const flat = { glslVersion: GLSL3, vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', depthTest: false, depthWrite: false, blending: NoBlending } as const;
  const paints = SURFACES.map((_, i) => new ShaderMaterial({ ...flat, fragmentShader: PAINT, defines: { LAYER: i } }));
  const slope = new ShaderMaterial({ ...flat, fragmentShader: SLOPE, uniforms: { uMap: { value: height.texture }, uBump: { value: 1 } } });
  const quad = new Mesh<PlaneGeometry, ShaderMaterial>(new PlaneGeometry(2, 2), slope);
  quad.frustumCulled = false;
  const scene = new Scene();
  scene.add(quad);
  const camera = new OrthographicCamera();
  const draw = (material: ShaderMaterial, to: WebGLRenderTarget, layer = 0): void => {
    quad.material = material;
    renderer.setRenderTarget(to, layer);
    renderer.render(scene, camera);
  };
  // Seventeen little programs that can all be compiled at once.
  renderer.setRenderTarget(height);
  await compileTogether(renderer, [...paints, slope]);
  for (let i = 0; i < SURFACES.length; i++) {
    draw(paints[i], height);
    slope.uniforms.uBump.value = BUMP[i];
    // Mip levels are rebuilt once, on the last layer.
    target.texture.generateMipmaps = i === SURFACES.length - 1;
    draw(slope, target, i);
  }
  renderer.setRenderTarget(null);
  for (const m of [...paints, slope]) m.dispose();
  quad.geometry.dispose();
  height.dispose();
  return target.texture;
}

/** Hand every program to the driver before waiting for any of them. Uses whichever render target is set, so the variants match. */
export async function compileTogether(renderer: WebGLRenderer, materials: readonly ShaderMaterial[]): Promise<void> {
  const scene = new Scene();
  const g = new PlaneGeometry(2, 2);
  for (const m of materials) scene.add(new Mesh(g, m));
  await renderer.compileAsync(scene, new OrthographicCamera());
  g.dispose();
}
