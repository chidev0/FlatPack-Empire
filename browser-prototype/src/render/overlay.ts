/** Marks laid over the finished picture: mood pins, outlines, rings. Depth-aware, never tone-mapped. */
import { BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, type PerspectiveCamera, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4 } from 'three';
import type { Stage } from './stage.ts';

export type PinIcon = 'smile' | 'flat' | 'frown' | 'ask' | 'talk' | 'water' | 'truck' | 'drone' | 'queue' | 'spill' | 'box' | 'alert' | 'tool' | 'desk' | 'coins' | 'returns';
const ICONS: readonly PinIcon[] = ['smile', 'flat', 'frown', 'ask', 'talk', 'water', 'truck', 'drone', 'queue', 'spill', 'box', 'alert', 'tool', 'desk', 'coins', 'returns'];

export interface Pin {
  x: number;
  y: number;
  z: number;
  icon: PinIcon;
  /** The disc behind the symbol. Faces are inked dark, everything else white. */
  color: number;
  size: number;
  alpha: number;
  /** Shown even through walls. */
  always?: boolean;
}

const CELL = 128;

/** Symbols as single strokes, drawn white; the shader inks them. */
function drawIcons(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELL * 4;
  const c = canvas.getContext('2d') as CanvasRenderingContext2D;
  c.lineCap = c.lineJoin = 'round';
  const path = (d: string, w = 9): void => {
    c.lineWidth = w;
    c.stroke(new Path2D(d));
  };
  const dot = (x: number, y: number, r: number): void => {
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  };
  const draw: Record<PinIcon, () => void> = {
    smile: () => { dot(46, 52, 7); dot(82, 52, 7); path('M40 74 Q64 98 88 74'); },
    flat: () => { dot(46, 54, 7); dot(82, 54, 7); path('M43 82 L85 82'); },
    frown: () => { dot(46, 56, 7); dot(82, 56, 7); path('M42 90 Q64 68 86 90'); path('M36 40 L52 46 M92 40 L76 46', 7); },
    ask: () => { path('M46 50 Q46 32 64 32 Q83 32 83 49 Q83 61 70 66 Q64 69 64 79', 11); dot(64, 97, 7.5); },
    talk: () => { path('M30 38 H98 V82 H62 L46 98 V82 H30 Z'); dot(50, 60, 5.5); dot(64, 60, 5.5); dot(78, 60, 5.5); },
    water: () => { path('M64 26 Q92 62 92 78 A28 28 0 0 1 36 78 Q36 62 64 26 Z'); path('M50 80 Q52 92 63 94', 7); },
    truck: () => { path('M22 42 H74 V84 H22 Z M74 56 H92 L106 70 V84 H74'); c.save(); c.globalCompositeOperation = 'destination-out'; dot(42, 88, 14); dot(88, 88, 14); c.restore(); path('M42 80 a8 8 0 1 0 .1 0 M88 80 a8 8 0 1 0 .1 0', 7); },
    drone: () => { path('M48 58 H80 V74 H48 Z M48 60 L32 46 M80 60 L96 46 M48 72 L34 88 M80 72 L94 88', 8); path('M18 42 H46 M82 42 H110', 8); path('M64 82 V96', 7); },
    queue: () => { dot(36, 44, 10); dot(64, 44, 10); dot(92, 44, 10); path('M36 64 V92 M64 64 V92 M92 64 V92', 16); },
    spill: () => { path('M28 84 Q30 70 46 74 Q50 58 68 66 Q86 58 90 74 Q104 76 98 88 Q86 100 62 96 Q34 98 28 84 Z', 8); path('M64 28 V48 M46 36 L52 48 M82 36 L76 48', 8); },
    box: () => { path('M28 46 L64 30 L100 46 V84 L64 100 L28 84 Z M28 46 L64 62 L100 46 M64 62 V100', 8); },
    alert: () => { path('M64 28 V74', 14); dot(64, 96, 8.5); },
    tool: () => { path('M38 92 L72 58 M66 42 A20 20 0 0 1 90 32 L80 46 L84 52 L98 42 A20 20 0 0 1 82 66 Z', 10); },
    desk: () => { path('M24 52 H104 M32 52 V94 M96 52 V94 M66 52 V72 H96', 9); path('M44 50 V36 L58 28', 7); },
    coins: () => { path('M64 30 A34 34 0 1 0 64.1 30 M76 50 Q64 42 54 50 Q48 60 64 64 Q80 68 74 78 Q64 86 51 78 M64 38 V90', 8); },
    returns: () => { path('M44 34 L26 52 L44 70 M28 52 H80 Q102 54 102 74 Q100 94 78 94 H50', 10); },
  };
  ICONS.forEach((id, i) => {
    c.save();
    c.translate((i % 4) * CELL, Math.floor(i / 4) * CELL);
    c.strokeStyle = c.fillStyle = '#fff';
    draw[id]();
    c.restore();
  });
  return canvas;
}

const DEPTH = /* glsl */ `
uniform highp sampler2D uDepth; uniform vec2 uScreen; uniform vec2 uClip;
float eyeAt(vec2 uv) { float z = texture(uDepth, uv).x * 2. - 1.; return 2. * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }
`;

const PIN_VERTEX = /* glsl */ `
${DEPTH}
in vec4 iAt, iInk, iLook; out vec2 vQ; out vec4 vInk; flat out vec2 vIcon; out float vSeen;
void main() {
  vec4 c = projectionMatrix * viewMatrix * vec4(iAt.xyz, 1.); vec2 n = c.xy / c.w, uv = n * .5 + .5; float seen = 0.;
  // Five looks at the depth of the picture decide how much of the pin is hidden.
  for (int i = 0; i < 5; i++) { vec2 o = i == 0 ? vec2(0.) : vec2(i < 3 ? (i == 1 ? 1. : -1.) : 0., i < 3 ? 0. : (i == 3 ? 1. : -1.)); vec2 at = uv + o * iAt.w * .35 / uScreen; seen += step(c.w - .35, eyeAt(at)); }
  vSeen = max(seen / 5., iLook.y); vQ = position.xy; vInk = iInk; vIcon = vec2(iLook.x, iLook.z);
  vec2 px = vec2(position.x, position.y + .62) * iAt.w; gl_Position = c.w < .2 ? vec4(2., 2., 2., 1.) : vec4(n + px * 2. / uScreen, 0., 1.);
}`;
const PIN_FRAGMENT = /* glsl */ `
uniform sampler2D uIcons; in vec2 vQ; in vec4 vInk; flat in vec2 vIcon; in float vSeen; layout(location = 0) out vec4 outColor;
float drop(vec2 p) { // A teardrop: circle on top, tip pointing at whatever it is about.
  p.y -= .06; float r = .36; float d = length(p) - r; vec2 q = vec2(abs(p.x), p.y); vec2 tip = vec2(0., -.62); vec2 t = vec2(r * .82, -r * .57); vec2 e = tip - t; vec2 n = normalize(vec2(-e.y, e.x)); if (n.x < 0.) n = -n; float s = dot(q - t, n); return p.y < -r * .57 && p.y > -.62 ? min(d, s) : d; }
void main() {
  float d = drop(vQ), w = fwidth(d); float body = smoothstep(w, -w, d); float shade = smoothstep(.13, -.02, drop(vQ + vec2(-.012, .04))) * .42;
  vec2 g = (vQ - vec2(0., .06)) / .5 + .5; float icon = 0.; if (all(greaterThan(g, vec2(0.))) && all(lessThan(g, vec2(1.)))) { vec2 cell = vec2(mod(vIcon.x, 4.), floor(vIcon.x / 4.)); icon = texture(uIcons, vec2((cell.x + g.x) / 4., 1. - (cell.y + 1. - g.y) / 4.)).a; }
  float disc = smoothstep(w, -w, length(vQ - vec2(0., .06)) - .292); vec3 ink = vIcon.y > .5 ? vec3(1.) : vec3(.10, .14, .18);
  vec3 c = mix(vec3(.965, .94, .89) * (.93 + .1 * smoothstep(-.4, .4, vQ.y)), mix(vInk.rgb, ink, icon), disc);
  float a = vInk.a * mix(.16, 1., vSeen); float k = max(body, shade); outColor = vec4(mix(vec3(0.), c, body / max(k, .001)), k * a);
}`;

const LINE_VERTEX = /* glsl */ `
in vec4 iA, iB, iInk; uniform vec2 uScreen; uniform float uTime; out vec4 vInk; out float vSide; out float vDepth; out float vAlong;
void main() {
  vec4 a = projectionMatrix * viewMatrix * vec4(iA.xyz, 1.), b = projectionMatrix * viewMatrix * vec4(iB.xyz, 1.); float near = .12;
  if (a.w < near && b.w < near) { gl_Position = vec4(2., 2., 2., 1.); return; }
  if (a.w < near) a = mix(b, a, (b.w - near) / (b.w - a.w)); if (b.w < near) b = mix(a, b, (a.w - near) / (a.w - b.w));
  vec2 p = a.xy / a.w * uScreen, q = b.xy / b.w * uScreen, d = normalize(q - p + 1e-5), n = vec2(-d.y, d.x); vec4 c = mix(a, b, position.y); vec2 s = mix(p, q, position.y) + n * position.x * iA.w * 2. + d * (position.y - .5) * iA.w;
  vInk = iInk; vSide = position.x * 2.; vDepth = c.w; vAlong = mix(0., distance(iA.xyz, iB.xyz), position.y); gl_Position = vec4(s / uScreen, 0., 1.);
}`;
const LINE_FRAGMENT = /* glsl */ `
${DEPTH}
in vec4 vInk; in float vSide, vDepth, vAlong; layout(location = 0) out vec4 outColor;
void main() { float seen = step(vDepth - .12 - vDepth * .004, eyeAt(gl_FragCoord.xy / uScreen)); float e = smoothstep(1., .55, abs(vSide)); outColor = vec4(vInk.rgb, vInk.a * e * mix(.2, 1., seen)); }`;

const RING_VERTEX = 'out vec2 vQ; out float vDepth; uniform vec4 uAt; void main() { vQ = position.xz * 2.; vec4 c = projectionMatrix * viewMatrix * vec4(uAt.xyz + vec3(position.x, 0., position.z) * uAt.w * 2., 1.); vDepth = c.w; gl_Position = c; }';
const RING_FRAGMENT = /* glsl */ `
${DEPTH}
uniform float uTime, uShow; uniform vec3 uInk; in vec2 vQ; in float vDepth; layout(location = 0) out vec4 outColor;
void main() { float r = length(vQ), a = atan(vQ.y, vQ.x) / 6.28318; float band = smoothstep(.06, .03, abs(r - .84)); float dash = smoothstep(.36, .32, abs(fract(a * 14. + uTime * .16) - .5)); float inner = smoothstep(.84, .2, r) * .13; float seen = step(vDepth - .25, eyeAt(gl_FragCoord.xy / uScreen)); outColor = vec4(uInk, (band * dash + inner) * uShow * mix(.12, 1., seen)); }`;

const MAX_PINS = 96;
const MAX_LINES = 160;

const buffer = (n: number): InstancedBufferAttribute => new InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
const quad = (y0: number, y1: number): InstancedBufferGeometry => {
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, y0, 0, 0.5, y0, 0, 0.5, y1, 0, -0.5, y1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = 0;
  return g;
};
const rgb = (hex: number): [number, number, number] => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

export class Overlay {
  private readonly stage: Stage;
  private readonly shared: { uDepth: { value: unknown }; uScreen: { value: Vector2 }; uClip: { value: Vector2 }; uTime: { value: number } };
  private readonly at = buffer(MAX_PINS);
  private readonly ink = buffer(MAX_PINS);
  private readonly look = buffer(MAX_PINS);
  private readonly pins = quad(-0.62, 0.62);
  private readonly a = buffer(MAX_LINES);
  private readonly b = buffer(MAX_LINES);
  private readonly lineInk = buffer(MAX_LINES);
  private readonly lines = quad(0, 1);
  private readonly ring: Mesh;
  private readonly ringAt = { value: new Vector4(0, 0, 0, 0.5) };
  private readonly ringShow = { value: 0 };
  private readonly ringInk = { value: new Vector3(0.9, 0.63, 0.14) };
  private pinCount = 0;
  private lineCount = 0;
  private ringWant = false;

  constructor(stage: Stage) {
    this.stage = stage;
    this.shared = { uDepth: { value: stage.post.main.depthTexture }, uScreen: { value: new Vector2(1, 1) }, uClip: { value: new Vector2(0.1, 400) }, uTime: { value: 0 } };
    const icons = new CanvasTexture(drawIcons());
    icons.colorSpace = SRGBColorSpace;
    icons.minFilter = LinearMipmapLinearFilter;
    icons.magFilter = LinearFilter;
    icons.generateMipmaps = true;
    const flat = { glslVersion: GLSL3, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide } as const;
    const put = (g: BufferGeometry, m: ShaderMaterial, order: number): Mesh => {
      const mesh = new Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      stage.overlay.add(mesh);
      return mesh;
    };
    this.pins.setAttribute('iAt', this.at);
    this.pins.setAttribute('iInk', this.ink);
    this.pins.setAttribute('iLook', this.look);
    put(this.pins, new ShaderMaterial({ ...flat, vertexShader: PIN_VERTEX, fragmentShader: PIN_FRAGMENT, uniforms: { ...this.shared, uIcons: { value: icons } } }), 3);
    this.lines.setAttribute('iA', this.a);
    this.lines.setAttribute('iB', this.b);
    this.lines.setAttribute('iInk', this.lineInk);
    put(this.lines, new ShaderMaterial({ ...flat, vertexShader: LINE_VERTEX, fragmentShader: LINE_FRAGMENT, uniforms: this.shared }), 2);
    const disc = new BufferGeometry();
    disc.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]), 3));
    disc.setIndex([0, 2, 1, 0, 3, 2]);
    this.ring = put(disc, new ShaderMaterial({ ...flat, vertexShader: RING_VERTEX, fragmentShader: RING_FRAGMENT, uniforms: { ...this.shared, uAt: this.ringAt, uShow: this.ringShow, uInk: this.ringInk } }), 1);
  }

  begin(): void {
    this.pinCount = this.lineCount = 0;
    this.ringWant = false;
  }

  pin(p: Pin): void {
    if (this.pinCount >= MAX_PINS || p.alpha < 0.02) return;
    const i = this.pinCount++;
    this.at.setXYZW(i, p.x, p.y, p.z, p.size);
    this.ink.setXYZW(i, ...rgb(p.color), p.alpha);
    const icon = ICONS.indexOf(p.icon);
    this.look.setXYZW(i, icon, p.always ? 1 : 0, icon > 2 ? 1 : 0, 0);
  }

  line(a: readonly [number, number, number], b: readonly [number, number, number], width: number, color: number, alpha = 1): void {
    if (this.lineCount >= MAX_LINES) return;
    const i = this.lineCount++;
    this.a.setXYZW(i, a[0], a[1], a[2], width);
    this.b.setXYZW(i, b[0], b[1], b[2], 0);
    this.lineInk.setXYZW(i, ...rgb(color), alpha);
  }

  /** Edges of a box; pass equal heights for a rectangle on the floor. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, width: number, color: number, alpha = 1): void {
    const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const;
    for (let i = 0; i < 4; i++) {
      const [p, q] = [corners[i], corners[(i + 1) % 4]];
      this.line([p[0], y0, p[1]], [q[0], y0, q[1]], width, color, alpha);
      if (y1 <= y0) continue;
      this.line([p[0], y1, p[1]], [q[0], y1, q[1]], width, color, alpha);
      this.line([p[0], y0, p[1]], [p[0], y1, p[1]], width, color, alpha);
    }
  }

  circle(x: number, y: number, z: number, radius: number, color: number): void {
    this.ringWant = true;
    this.ringAt.value.set(x, y + 0.02, z, radius);
    this.ringInk.value.set(...rgb(color));
  }

  end(time: number, dt: number, camera: PerspectiveCamera, cssWidth: number): void {
    const { width, height } = this.stage.renderer.domElement;
    this.shared.uScreen.value.set(width, height);
    this.shared.uClip.value.set(camera.near, camera.far);
    this.shared.uTime.value = time;
    this.shared.uDepth.value = this.stage.post.main.depthTexture;
    // Sizes are given in CSS pixels.
    const k = width / Math.max(1, cssWidth);
    for (let i = 0; i < this.pinCount; i++) this.at.setW(i, this.at.getW(i) * k);
    for (let i = 0; i < this.lineCount; i++) this.a.setW(i, this.a.getW(i) * k);
    for (const t of [this.at, this.ink, this.look, this.a, this.b, this.lineInk]) t.needsUpdate = true;
    this.pins.instanceCount = this.pinCount;
    this.lines.instanceCount = this.lineCount;
    this.ringShow.value += ((this.ringWant ? 1 : 0) - this.ringShow.value) * (1 - Math.exp(-dt * 10));
    this.ring.visible = this.ringShow.value > 0.02;
  }
}
