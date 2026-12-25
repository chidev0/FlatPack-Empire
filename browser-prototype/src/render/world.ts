/** Puts the building together, bakes its light, and hands meshes to the stage. */
import { BufferAttribute, BufferGeometry, Mesh, SphereGeometry, type Vector4 } from 'three';
import { STORE } from '../sim/layout.ts';
import { Build } from './build.ts';
import { furnish, type Site } from './furnish.ts';
import { bakeFloorShadow, bakeLight, lampTables, Voxels } from './light.ts';
import { floors, glass, signs, skyDome, solid, U } from './materials.ts';
import { buildOutside } from './outside.ts';
import { Crowd } from './crowd.ts';
import { Effects } from './effects.ts';
import { People } from './people.ts';
import { Props } from './props.ts';
import { openPrintShop, Prints, type PrintShop } from './signs.ts';
import { LAYER, type Stage } from './stage.ts';
import { buildStore } from './store.ts';
import { paintSurfaces } from './surfaces.ts';

export interface World {
  shop: PrintShop;
  props: Props;
  crowd: Crowd;
  effects: Effects;
  /** Clean patch on the floor where the desk used to stand: centre, half size. */
  patch: Vector4;
  floor: Mesh;
}

/** A gridded slab, so interpolation stays accurate over eighty metres. */
function ground(x0: number, z0: number, x1: number, z1: number, step: number): BufferGeometry {
  const nx = Math.ceil((x1 - x0) / step);
  const nz = Math.ceil((z1 - z0) / step);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) pos.push(x0 + ((x1 - x0) * i) / nx, 0, z0 + ((z1 - z0) * j) / nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aSurf', new BufferAttribute(new Uint8Array((pos.length / 3) * 4).fill(255), 4, false));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export async function buildWorld(stage: Stage, progress: (share: number, what: string) => void): Promise<World> {
  const { renderer, spec } = stage;
  const pause = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

  progress(0.03, 'Mixing paint');
  await pause();
  U.uSurf.value = paintSurfaces(renderer, spec.surfaces);
  const shop = await openPrintShop(renderer, spec.atlas);
  U.uAtlas.value = shop.atlas;
  U.uPaper.value = shop.paper.texture;

  progress(0.1, 'Putting up walls');
  await pause();
  const parts = { low: new Build(), high: new Build(), racks: new Build(), tills: new Build(), rooms: new Build(), outside: new Build(), far: new Build(), glass: new Build() };
  // Prices and rosters are on their own sheet, so they get their own mesh.
  const print = new Prints(shop.cell);
  const paper = new Prints(shop.cell);
  const decals = new Prints(shop.cell);
  const isPaper = (id: string): boolean => id.startsWith('price-') || id === 'board';
  const prints = new Proxy(print, {
    get(target, key) {
      if (key !== 'up' && key !== 'flat' && key !== 'skew') return Reflect.get(target, key);
      return (id: string, ...rest: unknown[]) => {
        const sheet = isPaper(id) ? paper : target;
        (sheet[key] as (...a: unknown[]) => unknown)(id, ...rest);
        return prints;
      };
    },
  }) as Prints;
  const site: Site = { b: parts.rooms, prints, decals, glass: parts.glass, cellAspect: (id) => shop.cell(id).aspect };
  buildStore(site, parts);
  progress(0.16, 'Assembling furniture');
  await pause();
  furnish(site);
  buildOutside(site, parts.outside, parts.far);

  progress(0.24, 'Hanging signs');
  await pause();
  const paint = solid({ soft: spec.soft });
  const geo = Object.fromEntries(Object.entries(parts).map(([k, b]) => [k, b.geometry()])) as Record<keyof typeof parts, BufferGeometry>;
  for (const key of ['low', 'racks', 'tills', 'rooms', 'outside'] as const) stage.add(geo[key], paint, LAYER.MIRRORED, LAYER.STATIC);
  stage.add(geo.high, paint, LAYER.MIRRORED);
  stage.add(geo.far, paint, LAYER.MIRRORED);
  stage.add(print.geometry(), signs(spec.soft, false), LAYER.MIRRORED).renderOrder = 2;
  stage.add(paper.geometry(), signs(spec.soft, false, 'uPaper'), LAYER.MIRRORED).renderOrder = 2;
  stage.add(decals.geometry(), signs(spec.soft, true), LAYER.FLOOR).renderOrder = 1;
  stage.add(geo.glass, glass(), LAYER.MIRRORED).renderOrder = 6;

  const floorPaint = floors(spec.soft);
  const floor = stage.add(ground(STORE.x0 - 70, -60, STORE.x1 + 70, 130, 8), floorPaint, LAYER.FLOOR);
  const dome = stage.add(new SphereGeometry(1, 24, 16), skyDome(), LAYER.MIRRORED);
  dome.frustumCulled = false;
  dome.renderOrder = 5;

  progress(0.28, 'Stocking shelves');
  await pause();
  const props = new Props(stage, shop);
  const crowd = new Crowd(new People(stage), props);
  const effects = new Effects(stage);

  progress(0.32, 'Measuring the rooms');
  await pause();
  const voxels = new Voxels();
  for (const key of ['low', 'racks', 'tills', 'rooms'] as const) voxels.add(geo[key]);
  voxels.add(geo.high, 0.7);
  lampTables();
  progress(0.38, 'Turning the lights on');
  await pause();
  bakeFloorShadow(renderer, (view) => stage.castFixed(view), spec.floor, spec.floorSamples);
  await bakeLight(renderer, voxels, spec.bake, (k) => progress(0.4 + k * 0.5, 'Turning the lights on'));
  stage.touchFixed();
  return { shop, props, crowd, effects, patch: floorPaint.uniforms.uPatch.value as Vector4, floor };
}
