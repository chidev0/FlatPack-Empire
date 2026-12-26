/** From light to picture: soft corners, a pen line, bloom, and the paper it is all printed on. */
import {
  ClampToEdgeWrapping,
  DepthTexture,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  type Texture,
  UnsignedByteType,
  UnsignedInt248Type,
  DepthStencilFormat,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { COMMON } from './glsl.ts';

const VERTEX = 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const AO = /* glsl */ `
${COMMON}
uniform highp sampler2D uDepth; uniform vec2 uSize; uniform vec4 uProj; uniform vec2 uClip; uniform float uRadius, uPixels;
in vec2 vUv; out vec4 outColor;
float eye(vec2 uv) { float z = textureLod(uDepth, uv, 0.).x * 2. - 1.; return 2. * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }
vec3 at(vec2 uv) { float z = eye(uv); return vec3((uv * 2. - 1.) * uProj.xy * z, -z); }
void main() {
  vec3 p = at(vUv); if (-p.z > uClip.y * .9) { outColor = vec4(1.); return; }
  vec2 t = 1. / uSize; vec3 r = at(vUv + vec2(t.x, 0.)) - p, l = p - at(vUv - vec2(t.x, 0.)), u = at(vUv + vec2(0., t.y)) - p, d = p - at(vUv - vec2(0., t.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  float px = clamp(uRadius * uPixels / -p.z, 3., uSize.y * .16); float a = ign(gl_FragCoord.xy) * 6.2831, sum = 0.;
  for (int i = 0; i < 12; i++) {
    float k = (float(i) + .5) / 12.; float an = a + float(i) * 2.39996; vec2 uv = vUv + vec2(cos(an), sin(an)) * k * px * t; vec3 v = at(uv) - p; float d2 = dot(v, v);
    float w = max(1. - d2 / (uRadius * uRadius), 0.); sum += w * max(dot(v, n) / sqrt(d2 + 1e-4) - .08, 0.);
  }
  outColor = vec4(clamp(1. - sum * .34, 0., 1.));
}`;

const AO_BLUR = /* glsl */ `
uniform sampler2D uAo; uniform highp sampler2D uDepth; uniform vec2 uStep; uniform vec2 uClip;
in vec2 vUv; out vec4 outColor;
float eye(vec2 uv) { float z = textureLod(uDepth, uv, 0.).x * 2. - 1.; return 2. * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }
void main() { float z = eye(vUv), s = 0., w = 0.; for (int i = -3; i <= 3; i++) { vec2 uv = vUv + uStep * float(i); float k = exp(-float(i * i) * .16) * max(0., 1. - abs(eye(uv) - z) * 9. / max(z * .12, .5)); s += k * textureLod(uAo, uv, 0.).r; w += k; } outColor = vec4(w > 0. ? s / w : textureLod(uAo, vUv, 0.).r); }`;

const DOWN = /* glsl */ `
uniform sampler2D uMap; uniform vec2 uTexel; uniform float uFirst;
in vec2 vUv; out vec4 outColor;
vec3 pick(vec2 o) { return min(textureLod(uMap, vUv + o * uTexel, 0.).rgb, vec3(24.)); }
vec3 soften(vec3 c) { return c / (1. + max(c.r, max(c.g, c.b)) * uFirst); }
void main() {
  vec3 a = pick(vec2(-1, -1)), b = pick(vec2(1, -1)), c = pick(vec2(-1, 1)), d = pick(vec2(1, 1)), e = pick(vec2(0.));
  vec3 s = (soften(a) + soften(b) + soften(c) + soften(d)) * .2 + soften(e) * .2;
  if (uFirst > 0.) { s = s / max(1. - max(s.r, max(s.g, s.b)) * uFirst, .02); float l = max(s.r, max(s.g, s.b)); s *= smoothstep(.75, 1.9, l); }
  outColor = vec4(s, 1.);
}`;

const UP = /* glsl */ `
uniform sampler2D uMap, uBase; uniform vec2 uTexel; uniform float uMix;
in vec2 vUv; out vec4 outColor;
void main() {
  vec3 s = textureLod(uMap, vUv, 0.).rgb * 4.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { if (x == 0 && y == 0) continue; s += textureLod(uMap, vUv + vec2(x, y) * uTexel, 0.).rgb * (x == 0 || y == 0 ? 2. : 1.); }
  outColor = vec4(textureLod(uBase, vUv, 0.).rgb + s / 16. * uMix, 1.);
}`;

const FINISH = /* glsl */ `
${COMMON}
uniform sampler2D uMap, uBloom, uAo; uniform highp sampler2D uDepth; uniform mat4 uBack; uniform vec2 uSize, uClip;
uniform float uExposure, uBloomMix, uVignette, uGrain, uAoMix, uTilt, uFlash, uVeil, uSaturation; uniform vec3 uTint; uniform vec4 uPen;
in vec2 vUv; out vec4 outColor;
float eye(float raw) { float z = raw * 2. - 1.; return 2. * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }
// Filmic curve fitted to ACES, with the hue skew taken out of the brights.
vec3 film(vec3 c) {
  const mat3 a = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), b = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  vec3 v = a * c; vec3 n = v * (v + .0245786) - .000090537, d = v * (.983729 * v + .4329510) + .238081; return clamp(b * (n / d), 0., 1.);
}
// The pen. Where one stroke of the drawing ends and the next begins, or where
// something stands in front of something else, there is a line.
float drawn(vec2 uv, out float z, out vec3 at) {
  float raw = textureLod(uDepth, uv, 0.).x; z = eye(raw); at = vec3(0.);
  if (raw > .999999) { z = uClip.y; }
  vec4 w = uBack * vec4(uv * 2. - 1., raw * 2. - 1., 1.); at = w.xyz / w.w;
  // Pressure: a hand that leans a little harder on near things and lets go now and then.
  float press = .72 + .5 * vnoise(at.xz * 1.7 + at.y * 2.3);
  float width = uPen.x * mix(1., 1.55, smoothstep(5., 1.2, z)) * press; vec2 t = width / uSize;
  float a = textureLod(uMap, uv + t * vec2(-.5, -.5), 0.).a, b = textureLod(uMap, uv + t * vec2(.5, .5), 0.).a, c = textureLod(uMap, uv + t * vec2(-.5, .5), 0.).a, d = textureLod(uMap, uv + t * vec2(.5, -.5), 0.).a;
  float step1 = length(vec2(a - b, c - d));
  float l = textureLod(uDepth, uv - vec2(t.x, 0.), 0.).x, r = textureLod(uDepth, uv + vec2(t.x, 0.), 0.).x, u = textureLod(uDepth, uv + vec2(0., t.y), 0.).x, n = textureLod(uDepth, uv - vec2(0., t.y), 0.).x;
  // Raw depth is straight across any flat thing, however it leans, so only real edges bend it.
  float bend = max(abs(l + r - 2. * raw), abs(u + n - 2. * raw)) * z / uClip.x;
  float fade = 1. - smoothstep(uPen.y, uPen.z, z);
  return max(smoothstep(.007, .02, step1) * fade, smoothstep(.02, .06, bend) * mix(.45, 1., fade)) * uPen.w * mix(.8, 1.05, press - .5);
}
void main() {
  vec2 uv = vUv; vec4 here = textureLod(uMap, uv, 0.); vec3 c = here.rgb;
  if (uTilt > 0.) { float k = smoothstep(.16, .52, abs(uv.y - .5)) * uTilt; vec2 t = 2.6 * k / uSize; vec3 s = c; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; s += textureLod(uMap, uv + vec2(cos(a), sin(a)) * t * (1. + float(i % 2)), 0.).rgb; } c = s / 9.; }
  float ao = textureLod(uAo, uv, 0.).r, lum = dot(c, vec3(.3, .6, .1));
  // Corners go a warm grey, never black.
  c *= mix(vec3(1.), mix(vec3(.50, .47, .50), vec3(1.), ao), uAoMix * (1. - smoothstep(1., 3.2, lum)));
  float z; vec3 at; float pen = uPen.w > 0. ? drawn(uv, z, at) : 0.;
  pen *= 1. - smoothstep(.9, 2.6, lum * uExposure);
  c = mix(c, c * vec3(.30, .27, .28) + vec3(.0035, .0034, .0045), clamp(pen, 0., 1.));
  c += textureLod(uBloom, uv, 0.).rgb * uBloomMix;
  c *= uExposure * uTint; vec2 q = uv - .5; c *= 1. - uVignette * smoothstep(.16, .62, dot(q, q) * 1.35);
  // Half film, half ink on paper: the shoulder is softer and nothing gets shiny.
  c = mix(film(c), 1. - exp(-c * 1.18), .55); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, uSaturation);
  c = mix(c, vec3(.55, .9, 1.), uFlash);
  vec3 s = mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  // Between two drawings there is only paper.
  s = mix(s, vec3(.93, .905, .85), uVeil);
  // The sheet it is all printed on. Its blacks are ink and its whites are paper.
  vec2 g = gl_FragCoord.xy; float tooth = h21(g) * .55 + vnoise(g * .43) * .3 + vnoise(g * vec2(.11, .83)) * .15 - .5;
  s = mix(vec3(.047, .053, .066), vec3(.988, .974, .946), s); s += tooth * uGrain * (.45 + .55 * s.g);
  outColor = vec4(s, 1.);
}`;

export interface PostOptions {
  samples: number;
  ao: boolean;
  bloom: boolean;
}

export class Post {
  readonly main: WebGLRenderTarget;
  readonly exposure = { value: 1 };
  private readonly options: PostOptions;
  private aoA: WebGLRenderTarget;
  private aoB: WebGLRenderTarget;
  private chain: WebGLRenderTarget[] = [];
  private rise: WebGLRenderTarget[] = [];
  private readonly mesh = new Mesh(new PlaneGeometry(2, 2));
  private readonly scene = new Scene();
  private readonly flat = new OrthographicCamera();
  private readonly white: WebGLRenderTarget;
  private readonly ao: ShaderMaterial;
  private readonly blur: ShaderMaterial;
  private readonly down: ShaderMaterial;
  private readonly up: ShaderMaterial;
  readonly finish: ShaderMaterial;

  constructor(options: PostOptions) {
    this.options = options;
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.main = new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBAFormat, samples: options.samples, minFilter: LinearFilter, magFilter: LinearFilter });
    const depth = new DepthTexture(4, 4, UnsignedInt248Type);
    depth.format = DepthStencilFormat;
    depth.minFilter = depth.magFilter = NearestFilter;
    this.main.depthTexture = depth;
    this.main.stencilBuffer = true;
    const small = (): WebGLRenderTarget => new WebGLRenderTarget(4, 4, { type: UnsignedByteType, format: RedFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.aoA = small();
    this.aoB = small();
    this.white = small();
    const make = (fragmentShader: string, uniforms: Record<string, { value: unknown }>): ShaderMaterial =>
      new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending });
    this.ao = make(AO, { uDepth: { value: depth }, uSize: { value: new Vector2() }, uProj: { value: new Vector4() }, uClip: { value: new Vector2() }, uRadius: { value: 0.55 }, uPixels: { value: 1 } });
    this.blur = make(AO_BLUR, { uAo: { value: null }, uDepth: { value: depth }, uStep: { value: new Vector2() }, uClip: this.ao.uniforms.uClip });
    this.down = make(DOWN, { uMap: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } });
    this.up = make(UP, { uMap: { value: null }, uBase: { value: null }, uTexel: { value: new Vector2() }, uMix: { value: 0.9 } });
    this.finish = make(FINISH, {
      uMap: { value: this.main.texture },
      uBloom: { value: null },
      uAo: { value: null },
      uSize: { value: new Vector2() },
      uExposure: this.exposure,
      uDepth: { value: depth },
      uBack: { value: new Matrix4() },
      uClip: this.ao.uniforms.uClip,
      /** Width in pixels, where the line starts to fade, where it has gone, how hard to press. */
      uPen: { value: new Vector4(1.25, 24, 70, 0.8) },
      uBloomMix: { value: 0.07 },
      uVignette: { value: 0.22 },
      uGrain: { value: 0.03 },
      uAoMix: { value: options.ao ? 0.8 : 0 },
      uTilt: { value: 0 },
      uFlash: { value: 0 },
      uVeil: { value: 0 },
      uSaturation: { value: 1.04 },
      uTint: { value: new Vector3(1, 1, 1) },
    });
  }

  get materials(): ShaderMaterial[] {
    return [this.ao, this.blur, this.down, this.up, this.finish];
  }

  resize(w: number, h: number): void {
    this.main.setSize(w, h);
    const [hw, hh] = [Math.max(2, w >> 1), Math.max(2, h >> 1)];
    this.aoA.setSize(hw, hh);
    this.aoB.setSize(hw, hh);
    this.finish.uniforms.uSize.value.set(w, h);
    for (const t of [...this.chain, ...this.rise]) t.dispose();
    this.chain = [];
    this.rise = [];
    if (!this.options.bloom) return;
    let [x, y] = [hw, hh];
    for (let i = 0; i < 6 && y > 8; i++) {
      const make = (): WebGLRenderTarget => new WebGLRenderTarget(x, y, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping });
      this.chain.push(make());
      if (i < 5) this.rise.push(make());
      x = Math.max(2, x >> 1);
      y = Math.max(2, y >> 1);
    }
  }

  private pass(renderer: WebGLRenderer, m: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.mesh.material = m;
    renderer.setRenderTarget(to);
    renderer.render(this.scene, this.flat);
  }

  run(renderer: WebGLRenderer, camera: PerspectiveCamera, radius: number): void {
    const { width, height } = this.main;
    const u = this.finish.uniforms;
    u.uBack.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.ao.uniforms.uClip.value.set(camera.near, camera.far);
    u.uPen.value.x = 1.28 * Math.max(0.75, height / 1080);
    if (this.options.ao) {
      const a = this.ao.uniforms;
      const ty = Math.tan((camera.fov * Math.PI) / 360);
      a.uSize.value.set(this.aoA.width, this.aoA.height);
      a.uProj.value.set(ty * camera.aspect, ty, 0, 0);
      a.uRadius.value = radius;
      a.uPixels.value = this.aoA.height / (2 * ty);
      this.pass(renderer, this.ao, this.aoA);
      this.blur.uniforms.uAo.value = this.aoA.texture;
      this.blur.uniforms.uStep.value.set(1 / this.aoA.width, 0);
      this.pass(renderer, this.blur, this.aoB);
      this.blur.uniforms.uAo.value = this.aoB.texture;
      this.blur.uniforms.uStep.value.set(0, 1 / this.aoA.height);
      this.pass(renderer, this.blur, this.aoA);
      u.uAo.value = this.aoA.texture;
    } else u.uAo.value = this.white.texture;
    if (this.chain.length > 1) {
      let from: Texture = this.main.texture;
      let [w, h] = [width, height];
      this.chain.forEach((t, i) => {
        const d = this.down.uniforms;
        d.uMap.value = from;
        d.uTexel.value.set(1 / w, 1 / h);
        d.uFirst.value = i === 0 ? 0.35 : 0;
        this.pass(renderer, this.down, t);
        from = t.texture;
        w = t.width;
        h = t.height;
      });
      for (let i = this.chain.length - 2; i >= 0; i--) {
        const p = this.up.uniforms;
        p.uMap.value = from;
        p.uBase.value = this.chain[i].texture;
        p.uTexel.value.set(1 / w, 1 / h);
        this.pass(renderer, this.up, this.rise[i]);
        from = this.rise[i].texture;
        w = this.rise[i].width;
        h = this.rise[i].height;
      }
      u.uBloom.value = from;
    } else u.uBloom.value = this.white.texture;
    this.pass(renderer, this.finish, null);
  }
}
