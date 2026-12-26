/** Puts the building together, bakes its light, and hands meshes to the stage. */
import { BufferAttribute, BufferGeometry, type Mesh, SphereGeometry, type Vector4 } from 'three';
import { LIFT, type Rect, UPPER_FLOORS, UPPER_Y } from '../sim/layout.ts';
import { Build, finish } from './build.ts';
import { Crowd } from './crowd.ts';
import { Effects } from './effects.ts';
import { buildFitout } from './fitout.ts';
import { STRIPS } from './fixtures.ts';
import { buildFlights } from './flights.ts';
import { furnish } from './furnish.ts';
import { FLAGS } from './glsl.ts';
import { groundPlans, PLAN_RECT } from './groundplan.ts';
import { bakeFloorShadow, bakeKit, bakeLight, lampTables, SOFT_RECT, Voxels } from './light.ts';
import { floors, glass, sea, signs, skyDome, solid, TIDE, U } from './materials.ts';
import { buildOutside, plantTrees } from './outside.ts';
import { People } from './people.ts';
import { Pool } from './pool.ts';
import { Props } from './props.ts';
import { buildRacks } from './racks.ts';
import { ballast, buildShell, minus, type Parts } from './shell.ts';
import { openPrintShop, Prints, type PrintShop } from './signs.ts';
import { LAYER, type Stage } from './stage.ts';
import { paintSurfaces } from './surfaces.ts';
import { openWardrobe } from './tailor.ts';
import { buildWayfinding } from './wayfinding.ts';
import { Ways } from './ways.ts';

export interface World {
  shop: PrintShop;
  props: Props;
  crowd: Crowd;
  effects: Effects;
  ways: Ways;
  /** Clean patch on the floor where the desk used to stand: centre, half size. */
  patch: Vector4;
  floor: Mesh;
  /** Turn the tubes themselves up and down, one number for each ceiling luminaire. */
  tubes: (levels: Float32Array) => void;
}

/** Gridded slabs, so interpolation stays accurate over eighty metres. `y` may follow the lie of the land. */
function slabs(rects: readonly (Rect & { step?: number })[], y: (x: number, z: number) => number, step: number): BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const q of rects) {
    const nx = Math.max(1, Math.ceil((q.x1 - q.x0) / (q.step ?? step)));
    const nz = Math.max(1, Math.ceil((q.z1 - q.z0) / (q.step ?? step)));
    const from = pos.length / 3;
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const [x, z] = [q.x0 + ((q.x1 - q.x0) * i) / nx, q.z0 + ((q.z1 - q.z0) * j) / nz];
        pos.push(x, y(x, z), z);
      }
    }
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = from + j * (nx + 1) + i;
        idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aSurf', new BufferAttribute(new Uint8Array((pos.length / 3) * 4).fill(255), 4, false));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** The land ends at the coast road, and then it slopes off into the harbour. */
const BEACH = { from: 98.5, to: 107, deep: -1.5 } as const;
const land = (_x: number, z: number): number => {
  const t = Math.max(0, Math.min(1, (z - BEACH.from) / (BEACH.to - BEACH.from)));
  return BEACH.deep * t * t * (3 - 2 * t);
};

/** The tubes in the ceiling. They dim with their own row, which is how you can tell which row that is. */
function luminaires(stage: Stage): (levels: Float32Array) => void {
  const b = new Build().home().cut(0);
  b.use(finish(0xc9cdca, 'metal', 0.6)).box(0, 0, 0, 1, 0.07, 1, 0.002);
  b.flag(FLAGS.TINT | FLAGS.CEIL).use(finish(0xffffff, 'plain', 0.6, { glow: 4 })).box(0, -0.018, 0, 0.97, 0.018, 0.72, 0.001).flag(0);
  const pool = new Pool(b.geometry(), STRIPS.length);
  pool.mesh = stage.add(pool.geometry, solid({ instanced: true, soft: false }), LAYER.MIRRORED);
  const last = new Float32Array(STRIPS.length).fill(-1);
  return (levels) => {
    if (last.every((v, i) => v === levels[i])) return;
    last.set(levels);
    pool.clear();
    STRIPS.forEach((s, i) => {
      const t = 0.05 + 0.95 * levels[i];
      pool.put(s.x, s.y, s.z, s.along === 'x' ? 0 : Math.PI / 2, s.length, 1, s.width, 0, t, t, t);
    });
    pool.flush();
  };
}

export async function buildWorld(stage: Stage, progress: (share: number, what: string) => void): Promise<World> {
  const { renderer, spec } = stage;
  const { soft } = spec;
  const pause = (): Promise<void> => new Promise((ok) => setTimeout(ok, 0));

  progress(0.03, 'Mixing paint');
  await pause();
  // The driver can be getting on with these while we put up walls.
  const kit = bakeKit(renderer, spec.bake);
  U.uSurf.value = await paintSurfaces(renderer, spec.surfaces);
  const shop = await openPrintShop(renderer, spec.atlas);
  U.uAtlas.value = shop.atlas;
  U.uPoster.value = shop.poster;
  U.uPaper.value = shop.paper.texture;

  progress(0.1, 'Putting up walls');
  await pause();
  const sheet = (): Prints => new Prints(shop.cell);
  const parts: Parts = {
    ground: new Build(), high: new Build(), under: new Build(), upper: new Build(), upperHigh: new Build(), racks: new Build(), tills: new Build(), outside: new Build(), far: new Build(),
    glass: new Build(), glassUp: new Build(), prints: sheet(), printsUp: sheet(), decals: sheet(), decalsUp: sheet(), aspect: (id) => shop.cell(id).aspect,
  };
  buildShell(parts);
  buildFlights(parts);
  buildRacks(parts);
  buildFitout(parts);
  buildWayfinding(parts);

  progress(0.16, 'Assembling furniture');
  await pause();
  furnish(parts);
  buildOutside(parts);
  plantTrees(stage);

  progress(0.24, 'Hanging signs');
  await pause();
  const paint = solid({ soft });
  const paintUp = solid({ soft, upper: true });
  const geo = {
    ground: parts.ground.geometry(), racks: parts.racks.geometry(), tills: parts.tills.geometry(), outside: parts.outside.geometry(), upper: parts.upper.geometry(),
    high: parts.high.geometry(), under: parts.under.geometry(), upperHigh: parts.upperHigh.geometry(), far: parts.far.geometry(),
  };
  for (const key of ['ground', 'racks', 'tills', 'outside'] as const) stage.add(geo[key], paint, LAYER.MIRRORED, LAYER.STATIC);
  stage.add(geo.upper, paintUp, LAYER.MIRRORED, LAYER.STATIC_UP);
  // The roof, the slab and the ceilings keep the sun out but throw no shadow of their own on the floor.
  for (const key of ['high', 'under'] as const) stage.add(geo[key], paint, LAYER.MIRRORED, LAYER.SHELL);
  stage.add(geo.upperHigh, paintUp, LAYER.MIRRORED, LAYER.SHELL);
  stage.add(geo.far, paint, LAYER.MIRRORED);
  stage.add(parts.prints.geometry(), signs(soft, false), LAYER.MIRRORED).renderOrder = 2;
  stage.add(parts.printsUp.geometry(), signs(soft, false, true), LAYER.MIRRORED).renderOrder = 2;
  stage.add(parts.decals.geometry(), signs(soft, true), LAYER.FLOOR).renderOrder = 1;
  stage.add(parts.decalsUp.geometry(), signs(soft, true, true), LAYER.FLOOR).renderOrder = 1;
  stage.add(parts.glass.geometry(), glass(), LAYER.MIRRORED).renderOrder = 6;
  stage.add(parts.glassUp.geometry(), glass(true), LAYER.MIRRORED).renderOrder = 6;

  const plans = groundPlans();
  const box = (q: { x: number; z: number; w: number; d: number }): number[] => [q.x, q.z, q.w, q.d];
  const floorPaint = floors(soft, plans[0], box(PLAN_RECT[0]), box(SOFT_RECT[0]), false);
  const floor = stage.add(slabs([{ x0: -150, z0: -130, x1: 170, z1: BEACH.from }, { x0: -150, z0: BEACH.from, x1: 170, z1: BEACH.to, step: 1.7 }], land, 8), floorPaint, LAYER.FLOOR);
  const shaft: Rect = { x0: LIFT.x0, z0: LIFT.z0, x1: LIFT.x1, z1: LIFT.z1 };
  stage.add(slabs(UPPER_FLOORS.flatMap((q) => minus(q, shaft)), () => UPPER_Y, 4), floors(soft, plans[1], box(PLAN_RECT[1]), box(SOFT_RECT[1]), true), LAYER.FLOOR);
  stage.add(slabs([{ x0: -420, z0: 101, x1: 440, z1: 420 }], () => TIDE, 20), sea(), LAYER.FLOOR);
  const dome = stage.add(new SphereGeometry(1, 24, 16), skyDome(), LAYER.MIRRORED);
  dome.frustumCulled = false;
  dome.renderOrder = 5;

  progress(0.28, 'Stocking shelves');
  await pause();
  const props = new Props(stage, shop);
  const crowd = new Crowd(new People(stage, openWardrobe()), props);
  const effects = new Effects(stage);
  const ways = new Ways(stage);
  const tubes = luminaires(stage);

  const ready = stage.compile();

  progress(0.32, 'Measuring the rooms');
  await pause();
  const voxels = new Voxels();
  for (const key of ['ground', 'racks', 'tills', 'upper', 'under', 'upperHigh'] as const) voxels.add(geo[key]);
  voxels.add(geo.high, 0.7);
  // Things the light has to go round but nobody has to look at.
  voxels.add(ballast().geometry());
  lampTables();

  progress(0.38, 'Turning the lights on');
  await pause();
  for (const level of [0, 1] as const) bakeFloorShadow(renderer, level, (view, at) => stage.castFixed(view, at), spec.floor, spec.floorSamples);
  await bakeLight(renderer, voxels, kit, (k) => progress(0.4 + k * 0.5, 'Turning the lights on'));
  stage.touchFixed();
  progress(0.94, 'Sweeping up');
  await ready;
  return { shop, props, crowd, effects, ways, patch: floorPaint.uniforms.uPatch.value as Vector4, floor, tubes };
}
