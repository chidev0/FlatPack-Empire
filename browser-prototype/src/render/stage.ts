/** The renderer: passes, quality tiers, and who draws into what. */
import {
  type BufferGeometry,
  Color,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  type ShaderMaterial,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import type { Level } from '../sim/layout.ts';
import { type BakeQuality, ShadowView } from './light.ts';
import { depthOnly, U } from './materials.ts';
import { Post } from './post.ts';
import { compileTogether } from './surfaces.ts';

export type Tier = 'low' | 'medium' | 'high';

interface TierSpec {
  /** Ceiling on device pixels per CSS pixel. */
  ratio: number;
  samples: number;
  ao: boolean;
  bloom: boolean;
  soft: boolean;
  /** The building in the sun, people underfoot, people in the sun (0 for none). */
  shadow: number;
  moving: number;
  sun: number;
  /** Mirror resolution as a share of the frame, 0 for none. */
  mirror: number;
  bake: BakeQuality;
  floor: number;
  floorSamples: number;
  atlas: 4096 | 2048;
  surfaces: number;
}

export const TIERS: Record<Tier, TierSpec> = {
  low: { ratio: 0.8, samples: 0, ao: false, bloom: false, soft: false, shadow: 2048, moving: 1024, sun: 0, mirror: 0, bake: { cell: 0.875, rays: 24, bounces: 2 }, floor: 1536, floorSamples: 14, atlas: 2048, surfaces: 512 },
  medium: { ratio: 1, samples: 2, ao: true, bloom: true, soft: true, shadow: 4096, moving: 1536, sun: 1024, mirror: 0.34, bake: { cell: 0.5, rays: 40, bounces: 3 }, floor: 3072, floorSamples: 40, atlas: 4096, surfaces: 1024 },
  high: { ratio: 1.6, samples: 4, ao: true, bloom: true, soft: true, shadow: 6144, moving: 2048, sun: 2048, mirror: 0.5, bake: { cell: 0.4, rays: 72, bounces: 4 }, floor: 4096, floorSamples: 72, atlas: 4096, surfaces: 1024 },
};

/**
 * Draw lists. The main view sees MIRRORED and FLOOR; standing water sees only
 * MIRRORED. The others are for shadows: what stands on the ground storey, what
 * stands on the upper one, and the shell, which only the sun has to get past.
 */
export const LAYER = { MIRRORED: 0, FLOOR: 1, STATIC: 2, STATIC_INSTANCED: 3, MOVING: 4, MOVING_INSTANCED: 5, PEOPLE: 6, OVERLAY: 7, STATIC_UP: 8, SHELL: 9 } as const;

export function pickTier(renderer: WebGLRenderer): { tier: Tier; gpu: string } {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const asked = new URLSearchParams(location.search).get('quality');
  if (asked === 'low' || asked === 'medium' || asked === 'high') return { tier: asked, gpu };
  if (/swiftshader|llvmpipe|softpipe|basic render|software/i.test(gpu)) return { tier: 'low', gpu };
  if (/intel|iris|uhd|mali|adreno|powervr|videocore/i.test(gpu) && !/arc/i.test(gpu)) return { tier: 'medium', gpu };
  return { tier: 'high', gpu };
}

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** Drawn straight to the screen after grading: pins, outlines, markers. */
  readonly overlay = new Scene();
  readonly camera = new PerspectiveCamera(62, 1, 0.08, 300);
  readonly tier: Tier;
  readonly gpu: string;
  readonly spec: TierSpec;
  readonly post: Post;
  private readonly fixed: ShadowView;
  private readonly moving: ShadowView;
  private readonly sunny: ShadowView;
  private readonly mirror: WebGLRenderTarget | null;
  private readonly mirrorCamera = new PerspectiveCamera();
  private readonly depthSolid = depthOnly(false);
  private readonly depthInstanced = depthOnly(true);
  depthPeople: Material | null = null;
  private fixedStale = true;
  /** Where the sun was when the building's shadow was last drawn. */
  private readonly drawnSun = new Vector3();
  /** Drops below 1 when frames run long. */
  scale = 1;
  private size = { w: 0, h: 0 };
  /** Where the moving shadow maps should look. */
  focus = { x: 0, y: 0, z: 0, radius: 26 };
  /** Set while there is water close enough to see yourself in. */
  mirrored = false;
  aoRadius = 0.55;
  draws = 0;
  triangles = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setClearColor(new Color(0x0b1016), 1);
    this.renderer.info.autoReset = false;
    // We light and shadow everything ourselves.
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = PCFShadowMap;
    const { tier, gpu } = pickTier(this.renderer);
    this.tier = tier;
    this.gpu = gpu;
    this.spec = TIERS[tier];
    this.post = new Post({ samples: this.spec.samples, ao: this.spec.ao, bloom: this.spec.bloom });
    this.fixed = new ShadowView(this.spec.shadow);
    this.moving = new ShadowView(this.spec.moving);
    this.sunny = new ShadowView(this.spec.sun || 4);
    U.uShadowS.value = this.fixed.target.depthTexture;
    U.uShadowD.value = this.moving.target.depthTexture;
    U.uShadowM.value = this.sunny.target.depthTexture;
    for (const v of [this.fixed, this.moving, this.sunny]) {
      this.renderer.setRenderTarget(v.target);
      this.renderer.clear(true, true, false);
    }
    this.renderer.setRenderTarget(null);
    this.mirror = this.spec.mirror
      ? new WebGLRenderTarget(4, 4, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter })
      : null;
    U.uReflect.value = this.mirror?.texture ?? null;
    U.uReflectOn.value = 0;
    this.camera.layers.enable(LAYER.FLOOR);
    this.mirrorCamera.matrixAutoUpdate = true;
  }

  add(geometry: BufferGeometry, material: Material | Material[], ...layers: number[]): Mesh {
    const m = new Mesh(geometry, material);
    if (layers.length) {
      m.layers.disableAll();
      for (const l of layers) m.layers.enable(l);
    }
    if ('isInstancedBufferGeometry' in geometry) m.frustumCulled = false;
    this.scene.add(m);
    return m;
  }
  place(o: Object3D): void {
    this.scene.add(o);
  }

  resize(w: number, h: number): void {
    this.size = { w, h };
    const ratio = Math.min(window.devicePixelRatio || 1, this.spec.ratio);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.round(w * ratio), Math.round(h * ratio), false);
    const [pw, ph] = [Math.max(2, Math.round(w * ratio * this.scale)), Math.max(2, Math.round(h * ratio * this.scale))];
    this.post.resize(pw, ph);
    this.mirror?.setSize(Math.max(2, Math.round(pw * this.spec.mirror)), Math.max(2, Math.round(ph * this.spec.mirror)));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  rescale(scale: number): void {
    this.scale = scale;
    this.resize(this.size.w, this.size.h);
  }

  /** Have the driver compile everything in the scene, all at once, while something else is going on. */
  async compile(): Promise<void> {
    const { renderer } = this;
    renderer.setRenderTarget(this.post.main);
    const scene = renderer.compileAsync(this.scene, this.camera);
    const rest = compileTogether(renderer, this.post.materials);
    renderer.setRenderTarget(this.moving.target);
    const depth = compileTogether(renderer, [this.depthSolid, this.depthInstanced, ...(this.depthPeople ? [this.depthPeople as ShaderMaterial] : [])]);
    renderer.setRenderTarget(null);
    await Promise.all([scene, rest, depth]);
  }

  /** Stock moved or furniture changed: redraw the building's shadow next frame. */
  touchFixed(): void {
    this.fixedStale = true;
  }

  /** Everything that never moves on one storey, as seen down one light. */
  castFixed(view: ShadowView, level: Level): void {
    this.cast(view, [level ? LAYER.STATIC_UP : LAYER.STATIC], [], false);
  }

  private cast(view: ShadowView, solid: readonly number[], instanced: readonly number[], people: boolean): void {
    const { renderer, scene } = this;
    const cam = view.camera;
    renderer.setRenderTarget(view.target);
    renderer.clear(true, true, false);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    const pass = (layers: readonly number[], m: Material): void => {
      if (!layers.length) return;
      cam.layers.disableAll();
      for (const l of layers) cam.layers.enable(l);
      scene.overrideMaterial = m;
      renderer.render(scene, cam);
    };
    pass(solid, this.depthSolid);
    pass(instanced, this.depthInstanced);
    if (people && this.depthPeople) pass([LAYER.PEOPLE], this.depthPeople);
    scene.overrideMaterial = null;
    renderer.autoClear = auto;
    renderer.setRenderTarget(null);
  }

  private shadows(): void {
    // Shadows fall in the real store, not in the model with its lid off.
    const saved = [U.uCut.value, U.uClipY.value, U.uLift.value, U.uGone.value];
    [U.uCut.value, U.uClipY.value, U.uLift.value, U.uGone.value] = [0, -1000, 0, 0];
    const f = this.focus;
    this.moving.frame(f.x, f.y, f.z, f.radius, U.uKeyDir.value, U.uShadowMatD.value);
    this.cast(this.moving, [LAYER.MOVING], [LAYER.MOVING_INSTANCED], true);

    const sun = U.uSunDir.value;
    const up = U.uSunColor.value.x > 0.002;
    const [span, r] = [75, Math.min(f.radius, 30)];
    // A low sun sees a long flat building from the side, so its picture of it is long and flat.
    const [tall, low] = [Math.min(1, (84 * sun.y + 13) / span), Math.min(1, (r * sun.y + 5) / r)];
    if (up && (this.fixedStale || this.drawnSun.distanceToSquared(sun) > 2e-5)) {
      this.fixed.frame(8, 1, 26, span, sun, U.uShadowMatS.value, 100, tall);
      this.cast(this.fixed, [LAYER.STATIC, LAYER.STATIC_UP, LAYER.SHELL], [LAYER.STATIC_INSTANCED], false);
      this.drawnSun.copy(sun);
      this.fixedStale = false;
    }
    if (up && this.spec.sun) {
      const all = U.uCastUp.value;
      U.uCastUp.value = 1;
      this.sunny.frame(f.x, f.y + 1, f.z, r, sun, U.uShadowMatM.value, 60, low);
      this.cast(this.sunny, [LAYER.MOVING], [LAYER.MOVING_INSTANCED], true);
      U.uCastUp.value = all;
    }
    U.uShadowTexel.value.set(0.055 / (span * 2), 0.16 / (f.radius * 2), 0.06 / (r * 2), 0);
    U.uShadowTall.value.set(tall, low);
    [U.uCut.value, U.uClipY.value, U.uLift.value, U.uGone.value] = saved;
  }

  private reflect(): void {
    U.uReflectOn.value = this.mirror && this.mirrored ? 1 : 0;
    if (!this.mirror || !this.mirrored) return;
    const { camera, mirrorCamera: v } = this;
    const [f, u] = [new Vector3(0, 0, -1).transformDirection(camera.matrixWorld), new Vector3(0, 1, 0).transformDirection(camera.matrixWorld)];
    v.position.set(camera.position.x, -camera.position.y, camera.position.z);
    v.up.set(u.x, -u.y, u.z);
    v.lookAt(v.position.x + f.x, v.position.y - f.y, v.position.z + f.z);
    v.near = camera.near;
    v.far = Math.min(camera.far, 90);
    v.projectionMatrix.copy(camera.projectionMatrix);
    v.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    v.updateMatrixWorld();
    v.layers.set(LAYER.MIRRORED);
    (U.uReflectMat.value as Matrix4).multiplyMatrices(v.projectionMatrix, v.matrixWorldInverse);
    U.uClipY.value = 0.002;
    this.renderer.setRenderTarget(this.mirror);
    this.renderer.render(this.scene, v);
    this.renderer.setRenderTarget(null);
    U.uClipY.value = -1000;
  }

  render(time: number): void {
    const { renderer, camera } = this;
    renderer.info.reset();
    U.uTime.value = time;
    camera.updateMatrixWorld();
    this.shadows();
    this.reflect();
    renderer.setRenderTarget(this.post.main);
    renderer.render(this.scene, camera);
    this.post.run(renderer, camera, this.aoRadius);
    this.draws = renderer.info.render.calls;
    this.triangles = renderer.info.render.triangles;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(this.overlay, camera);
    renderer.autoClear = auto;
  }
}
