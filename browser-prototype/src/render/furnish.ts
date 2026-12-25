/**
 * Puts every piece where the floorplan says it goes, then dresses the rooms by
 * eye: rugs, pictures, curtains, prices, and one small home somebody could have
 * walked out of ten minutes ago.
 */
import { FURNITURE, type Furniture } from '../sim/furniture.ts';
import type { Level } from '../sim/geometry.ts';
import { type Finish, finish } from './build.ts';
import { CLOTH, PAINT, WOOD } from './palette.ts';
import {
  armchair, bed, chair, coffeeTable, cubeShelf, diningSet, type Easel, floorLamp, framed, ladderShelf, mirrorStand, officeChair, officeDesk, type Pen, penFor, plant, rug, sideboard,
  sofa, sofaCorner, stack, totem, trough, wardrobe, wren,
} from './pieces.ts';
import { bench, bunk, coat, coatRack, falseWindow, homeChair, island, kidsTable, kitchen, shoes, smallTable, tent, toyShelf } from './rooms.ts';
import type { Parts } from './shell.ts';
import {
  baler, bin, bistroCounter, bistroTable, booth, candleTable, cartBay, catalogStand, charger, counter, counterLine, cupWall, directory, easel, gondola, highTable, honestyBar,
  kitchenette, lampIsland, lockers, longTable, packBench, palletStack, plantTable, promo, returnsShelf, rollRack, scale, staffTable, telescope, textileRack, trayTrolley, treeBench,
} from './trade.ts';
import { topOf } from './wayfinding.ts';

const HALF = Math.PI / 2;
const N = Math.PI;
const yawOf = (rot: number): number => (rot === 3 ? -HALF : rot * HALF);
const wool = (c: number): Finish => finish(c, 'rug', 1);

const easelOf = (p: Parts, level: Level): Easel =>
  level ? { b: p.upper, prints: p.printsUp, decals: p.decalsUp, glass: p.glassUp } : { b: p.ground, prints: p.prints, decals: p.decals, glass: p.glass };

/** One piece, in its own frame. A new kind of furniture that nobody has drawn stops the build here. */
function place(pen: Pen, it: Furniture, i: number): void {
  const v = it.variant;
  switch (it.kind) {
    case 'sofa3': return sofa(pen, it, [CLOTH.amber, CLOTH.linen, CLOTH.spruce][v]);
    case 'sofaL': return sofaCorner(pen, it);
    case 'armchair': return armchair(pen, [CLOTH.spruce, CLOTH.cream, CLOTH.clay][v], v === 1 ? WOOD.oak : WOOD.birch);
    case 'coffee': return coffeeTable(pen, it);
    case 'sideboard': return sideboard(pen, it);
    case 'cubeShelf': return cubeShelf(pen, it, v ? WOOD.birch : WOOD.ply, v ? finish(0x55626d, 'plain', 0.85) : finish(0xe9ddc6, 'plain', 0.85));
    case 'ladderShelf': return ladderShelf(pen, it);
    case 'wardrobe': return wardrobe(pen, it);
    case 'officeDesk': return officeDesk(pen, it);
    // The small ones belong to the 28 m² home. The rest have wheels.
    case 'chair': return it.w < 0.52 ? homeChair(pen, it.x < -22.5) : officeChair(pen);
    case 'diningSet': return diningSet(pen, it);
    case 'bed': return bed(pen, it);
    case 'mirrorStand': return mirrorStand(pen, it);
    case 'plant': return plant(pen, it.h, v, i + 5);
    case 'floorLamp': return floorLamp(pen, it);
    case 'kitchen': return kitchen(pen, it);
    case 'island': return island(pen, it);
    case 'bunk': return bunk(pen, it);
    case 'toyShelf': return toyShelf(pen, it);
    case 'kidsTable': return kidsTable(pen, it);
    case 'tent': return tent(pen, it);
    case 'coatRack': return coatRack(pen, it);
    case 'bench': return bench(pen, it);
    case 'smallTable': return smallTable(pen, it);
    case 'gondola': return gondola(pen, it);
    case 'lampIsland': return lampIsland(pen, it);
    case 'textileRack': return textileRack(pen, it);
    case 'rollRack': return rollRack(pen, it);
    case 'cupWall': return cupWall(pen, it);
    case 'plantTable': return plantTable(pen, it);
    case 'candleTable': return candleTable(pen, it);
    case 'easel': return easel(pen, it);
    case 'bin': return bin(pen, it);
    case 'promo': return promo(pen, it);
    case 'palletStack': return palletStack(pen, it);
    case 'bistroTable':
      bistroTable(pen, it);
      for (const [dx, dz, a] of [[-0.78, 0, HALF], [0.78, 0, -HALF], [0, -0.78, 0], [0, 0.78, N]] as const) chair(pen.sub(dx, 0, dz, a), WOOD.oak, [CLOTH.spruce, CLOTH.clay, CLOTH.amber][v]);
      return;
    case 'bistroCounter': return bistroCounter(pen, it);
    case 'counterLine': return counterLine(pen, it);
    case 'longTable': return longTable(pen, it);
    case 'highTable': return highTable(pen, it);
    case 'trayTrolley': return trayTrolley(pen, it);
    case 'honestyBar': return honestyBar(pen, it);
    case 'directory': return directory(pen, it);
    case 'catalogStand': return catalogStand(pen, it);
    case 'telescope': return telescope(pen, it);
    case 'treeBench': return treeBench(pen, it);
    case 'planter': return trough(pen, it.w, it.d, it.h * 0.55, WOOD.oak, i);
    case 'cartBay': return cartBay(pen, it);
    case 'serviceDesk': return counter(pen, it, PAINT.blue, WOOD.birch);
    case 'returnsCounter': return counter(pen, it, PAINT.amber, PAINT.white);
    case 'returnsShelf': return returnsShelf(pen, it);
    case 'lockers': return lockers(pen, it);
    case 'staffTable': return staffTable(pen, it);
    case 'kitchenette': return kitchenette(pen, it);
    case 'packBench': return packBench(pen, it);
    case 'charger': return charger(pen, it);
    case 'booth': return booth(pen, it);
    case 'baler': return baler(pen, it);
    case 'scale': return scale(pen, it);
    default: {
      const undrawn: never = it.kind;
      return undrawn;
    }
  }
}

/** Upstairs, room by room. Coordinates are the building's own; height is above whatever the floor is there. */
function dressRooms(up: Easel): void {
  const on = (x: number, z: number, yaw = 0, y = 0): Pen => penFor(up, x, topOf(1, x, z) + y, z, yaw);

  // ---- rugs
  rug(on(-35.3, 9.75), 2.5, 3.1, wool(0xcbbfa9));
  rug(on(-34.9, 3.55), 2.2, 3, wool(0xa85f45));
  rug(on(-36.1, -2.65), 2.4, 2.4, wool(0x4e6c80), true);
  rug(on(-27.55, 9.7), 2.6, 3.2, wool(0xe8ddca), false, CLOTH.clay);
  rug(on(-27.8, 3.2), 2.9, 3.1, wool(0x9fae9c));
  rug(on(-28.1, -3.9), 2.3, 3, wool(0xd9b27a));
  rug(on(-21, -12.7), 3.2, 3.1, wool(0xb9ad99));
  rug(on(-22.45, -4.7), 1.2, 2.5, wool(0x8d5a49));
  rug(on(-22.45, 2.75), 1.1, 2.3, wool(0x5f7a72));
  rug(on(-15.7, -0.25), 2.3, 2.3, wool(0xd9a441), true);
  rug(on(-9.7, -20.6), 3, 2.6, wool(0x4e6c80));

  // ---- curtains, where the windows are real
  for (const z of [9.7, 3.5, -2.7]) {
    const c = on(-37.55, z, HALF);
    c().use(PAINT.brass).rod([-1.55, 2.94, 0], [1.55, 2.94, 0], 0.011, 0.011, 8).use(z > 0 && z < 5 ? CLOTH.clay : CLOTH.linen);
    c().drape(-1.52, -1.14, 0.06, 2.94, 0, 4, 0.03, z).drape(1.14, 1.52, 0.06, 2.94, 0, 4, 0.03, z + 2);
  }

  // ---- pictures. Yaw is the way the wall looks.
  const page = 1100 / 460;
  framed(on(-35.05, 6.785, 0, 1.42), 'print-0', 0.44);
  framed(on(-36.1, 6.785, 0, 1.36), 'print-1', 0.56, WOOD.oak);
  framed(on(-36.35, 0.585, 0, 1.24), 'print-3', 0.48);
  framed(on(-35.55, 0.585, 0, 1.24), 'print-5', 0.48, WOOD.oak);
  framed(on(-36.75, -5.615, 0, 1.3), 'print-2', 0.44);
  framed(on(-28.05, 6.385, 0, 1.3), 'print-4', 0.46);
  framed(on(-27.3, 6.385, 0, 1.3), 'print-1', 0.46, WOOD.oak);
  framed(on(-25.41, 10.1, -HALF, 1.34), 'print-5', 0.5);
  framed(on(-25.41, 9.3, -HALF, 1.34), 'print-2', 0.5);
  framed(on(-28.6, 0.585, 0, 1.36), 'print-0', 0.4);
  framed(on(-27.75, 0.585, 0, 0.92), 'page-3', 0.62, WOOD.birch, page);
  framed(on(-27.2, -6.395, 0, 1.34), 'print-4', 0.5, WOOD.oak);
  framed(on(-17.905, -12.3, -HALF, 1.3), 'print-3', 0.6, WOOD.oak);
  framed(on(-25.215, -5.1, HALF, 1.34), 'print-1', 0.4);
  framed(on(-25.215, -4.3, HALF, 1.34), 'print-4', 0.4);
  framed(on(-25.215, 2.75, HALF, 1.3), 'print-3', 0.56, WOOD.birch);
  framed(on(-15.9, -3.115, 0, 1.24), 'drawing-LAMP-40', 0.36, PAINT.amber, 1);
  framed(on(-15.35, -3.115, 0, 1.24), 'drawing-SOFA-300', 0.36, PAINT.red, 1);
  // The landing gets the instructions at full size. This is as close as the shop comes to a chapel.
  framed(on(-12.815, 0.5, HALF, 0.5), 'page-1', 0.86, WOOD.birch, page);
  framed(on(-12.815, 4.4, HALF, 0.5), 'page-6', 0.86, WOOD.birch, page);
  // The office: one good print, one page of the manual, no motivational anything.
  framed(on(-11.4, -26.635, 0, 1.2), 'coast-dusk', 1.5, WOOD.birch, 460 / 720);
  framed(on(-14.415, -22.6, HALF, 0.6), 'page-2', 0.7, WOOD.oak, page);
  framed(on(-6.2, 17.185, 0, 1.3), 'print-2', 0.8, WOOD.oak);

  // ---- prices, always at the corner nearest the street
  for (const [x, z, yaw, sku] of [
    [-33.7, 12.4, HALF, 'SOFA-300'], [-33.7, 0.95, HALF, 'SOFA-300'], [-33.7, 0.05, HALF, 'SHELF-70'],
    [-29.75, 12.2, -HALF, 'SOFA-300'], [-29.75, 0.95, -HALF, 'SHELF-70'], [-29.75, -1.95, -HALF, 'SHELF-70'],
    [-12.7, -13.9, -HALF, 'DESK-120'], [-20.7, -7.1, HALF, 'WARD-210'], [-20.7, 0.95, HALF, 'WARD-210'], [-13.4, 1.95, -HALF, 'MIRR-80'],
  ] as const) totem(on(x, z, yaw), sku);

  home(on);
}

/** Twenty-eight square metres. Bed, stove, table, view. Nobody lives here; several people have asked. */
function home(on: (x: number, z: number, yaw?: number, y?: number) => Pen): void {
  rug(on(-22.2, 6.95), 1.5, 1.1, wool(0xa85f45));
  // The view: a lit photograph of the bay, at the height you would see it from the pillow.
  falseWindow(on(-25.215, 7.85, HALF, 1.28), 1.2, 'coast');
  // Dated, and turned every morning by whoever opens.
  on(-23.2, 5.005, 0, 1.36)().use(WOOD.birch).box(0, 0.4, 0.008, 0.33, 0.022, 0.016, 0.003);
  on(-23.2, 5.005, 0, 1.36).sign('calendar', 0, 0.02, 0.009, 0.31, 0, { rough: 0.95 });
  on(-23.75, 5.005, 0, 1.5).sign('drawing-MIRR-80', 0, 0, 0.004, 0.22, 0, { rough: 0.97 });
  // Coats by the door, shoes under the coats, one of them on its way out.
  const hooks = on(-18.21, 5.75, -HALF);
  hooks().use(WOOD.birch).box(0, 1.6, 0.012, 1.05, 0.09, 0.024, 0.005).use(PAINT.brass);
  for (const x of [-0.42, -0.14, 0.14, 0.42]) hooks().rod([x, 1.645, 0.02], [x, 1.66, 0.075], 0.008, 0.01, 7);
  coat(hooks, -0.38, 1.64, 0.02, 0, CLOTH.amber);
  coat(hooks, 0.14, 1.64, 0.02, 0, CLOTH.charcoal, 1);
  hooks(0.42, 1.14, 0.06).use(CLOTH.linen).box(0, 0, 0, 0.3, 0.34, 0.07, 0.02).use(WOOD.walnut).rod([-0.08, 0.34, 0], [0, 0.5, 0], 0.007, 0.007, 6).rod([0.08, 0.34, 0], [0, 0.5, 0], 0.007, 0.007, 6);
  shoes(hooks, -0.36, 0.19, 0.12, PAINT.terracotta);
  shoes(hooks, 0.12, 0.2, -0.06, PAINT.graphite);
  shoes(hooks, 0.46, 0.36, 0.7, PAINT.spruce);
  // A stool for a bedside table: three books, the glasses on top, and the bird.
  const stool = on(-24.75, 6.85);
  stool().use(WOOD.birch).lathe(0, 0.42, 0, [[0, 0], [0.16, 0], [0.17, 0.014], [0.17, 0.03], [0, 0.03]], 24);
  for (let i = 0; i < 3; i++) stool().rod([Math.sin(i * 2.1) * 0.15, 0, Math.cos(i * 2.1) * 0.15], [Math.sin(i * 2.1) * 0.1, 0.42, Math.cos(i * 2.1) * 0.1], 0.012, 0.014, 7);
  stack(stool, 0, 0.45, 0, 3, 7);
  stool(0.02, 0.538, 0.01, 0.4).use(PAINT.graphite).lathe(-0.034, 0, 0, [[0.024, 0], [0.028, 0], [0.028, 0.004], [0.024, 0.004]], 12).lathe(0.034, 0, 0, [[0.024, 0], [0.028, 0], [0.028, 0.004], [0.024, 0.004]], 12).box(0, 0.001, 0, 0.02, 0.003, 0.004, 0.001);
  wren(stool, -0.09, 0.45, 0.09, 0.9, 1);
  // Slippers, exactly where feet would find them.
  shoes(on(-22.85, 7.6), 0, 0, HALF + 0.2, CLOTH.cream);
}

function dressGround(down: Easel): void {
  const on = (x: number, z: number, yaw = 0, y = 0): Pen => penFor(down, x, topOf(0, x, z) + y, z, yaw);
  rug(on(-7.8, 31.3), 3.2, 1.7, wool(0x8d5a49));
  // The staff room: a rug from Second Round, a print nobody bought, a bird somebody turned on their lunch.
  rug(on(-14.3, -26.6), 1.6, 2.6, wool(0x5f7a72));
  framed(on(-16.615, -26.6, HALF, 1.34), 'print-0', 0.56, WOOD.oak);
  wren(on(-15.9, -24.95), 0, 0, 0, HALF, 1.4, WOOD.oak);
}

export function furnish(p: Parts): void {
  const easels = [easelOf(p, 0), easelOf(p, 1)] as const;
  for (const e of easels) e.b.home().flag(0).cut(99).hold().grain();
  FURNITURE.forEach((it, i) => {
    const pen = penFor(easels[it.level], it.x, topOf(it.level, it.x, it.z), it.z, yawOf(it.rot));
    pen().flag(0).hold();
    place(pen, it, i);
  });
  for (const e of easels) e.b.home().flag(0).hold();
  dressRooms(easels[1]);
  dressGround(easels[0]);
  for (const e of easels) e.b.home().flag(0).hold();
}
