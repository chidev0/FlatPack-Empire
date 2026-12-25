/**
 * Everything that stands on a floor, upstairs and down, and therefore
 * everything somebody has to walk around.
 */
import type { Sku } from './catalog.ts';
import { overlap, r, type Level, type Rect } from './geometry.ts';
import {
  AISLE_X, AISLE_Z, CART_SHELTERS, DOORS, FLIGHTS, flightRect, LANE, LANE_COUNT, laneX, LIFT, PARKED_ROWS, RACK_HALF_DEPTH, RACKS, rackRect,
  SLAB_UNDER, STORE, UPPER_FLOORS, UPPER_Y, VOIDS, WALLS,
} from './layout.ts';

export type FurnitureKind =
  // Rooms.
  | 'sofa3' | 'sofaL' | 'armchair' | 'coffee' | 'sideboard' | 'cubeShelf' | 'ladderShelf' | 'wardrobe' | 'officeDesk' | 'chair'
  | 'diningSet' | 'bed' | 'mirrorStand' | 'plant' | 'floorLamp' | 'kitchen' | 'island' | 'bunk' | 'toyShelf' | 'kidsTable' | 'tent'
  | 'coatRack' | 'bench' | 'smallTable'
  // Market hall.
  | 'gondola' | 'lampIsland' | 'textileRack' | 'rollRack' | 'cupWall' | 'plantTable' | 'candleTable' | 'easel' | 'bin' | 'promo' | 'palletStack'
  // Eating.
  | 'bistroTable' | 'bistroCounter' | 'counterLine' | 'longTable' | 'highTable' | 'trayTrolley' | 'honestyBar'
  // Finding your way.
  | 'directory' | 'catalogStand' | 'telescope' | 'treeBench' | 'planter' | 'cartBay'
  // Work.
  | 'serviceDesk' | 'returnsCounter' | 'returnsShelf' | 'lockers' | 'staffTable' | 'kitchenette' | 'packBench' | 'charger' | 'booth' | 'baler' | 'scale';

export interface Furniture {
  id: string;
  kind: FurnitureKind;
  level: Level;
  x: number;
  z: number;
  /** Quarter turns; 0 faces south (+z), 1 east, 2 north, 3 west. */
  rot: 0 | 1 | 2 | 3;
  w: number;
  d: number;
  h: number;
  variant: number;
  /** The product this piece is selling. */
  sku?: Sku;
}

const placed: Omit<Furniture, 'id'>[] = [];
let level: Level = 0;
const f = (kind: FurnitureKind, x: number, z: number, rot: Furniture['rot'], w: number, d: number, h: number, variant = 0, sku?: Sku): void => {
  placed.push({ kind, level, x, z, rot, w, d, h, variant, ...(sku && { sku }) });
};

/** Standard sizes, so a sofa is the same sofa everywhere it turns up. */
const sofa = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('sofa3', x, z, rot, 2.6, 1, 0.8, v, 'SOFA-300');
const corner = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('sofaL', x, z, rot, 2.8, 2.1, 0.8, v, 'SOFA-300');
const easy = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('armchair', x, z, rot, 0.85, 0.85, 0.85, v);
const coffee = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('coffee', x, z, rot, 1.25, 0.65, 0.42, v);
const cubes = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('cubeShelf', x, z, rot, 1.45, 0.4, v === 1 ? 1.1 : 1.85, v, 'SHELF-70');
const ladder = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('ladderShelf', x, z, rot, 1, 0.4, 2, v);
const robe = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('wardrobe', x, z, rot, 1.8, 0.62, 2.15, v, 'WARD-210');
const desk = (x: number, z: number, rot: Furniture['rot'], v = 0): void => {
  f('officeDesk', x, z, rot, 1.6, 0.75, 0.76, v, 'DESK-120');
  const out = [[0, 0.72], [0.72, 0], [0, -0.72], [-0.72, 0]][rot];
  f('chair', x + out[0], z + out[1], ((rot + 2) % 4) as Furniture['rot'], 0.55, 0.55, 0.9, v);
};
const glass = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('mirrorStand', x, z, rot, 0.9, 0.35, 1.9, v, 'MIRR-80');
const plant = (x: number, z: number, v = 0, h = 1.5): void => f('plant', x, z, 0, 0.55, 0.55, h, v);
const lamp = (x: number, z: number, v = 0): void => f('floorLamp', x, z, 0, 0.4, 0.4, 1.62, v, 'LAMP-40');
const side = (x: number, z: number, rot: Furniture['rot'], v = 0): void => f('sideboard', x, z, rot, 2, 0.45, 0.75, v);
const dining = (x: number, z: number, v = 0): void => f('diningSet', x, z, 0, 2.2, 2.3, 0.78, v);

// ---------------------------------------------------------------- upstairs

level = 1;

// Where the escalator lets you off.
f('catalogStand', -30.2, 16.3, 2, 0.7, 0.5, 1.15);
plant(-37.3, 14, 0, 1.9);
f('directory', -28.4, 13.3, 3, 1.1, 0.3, 2.1, 1);

// First street, west side: living rooms with real windows and real weather.
sofa(-36.95, 9.7, 1, 0);
coffee(-35.35, 9.7, 1, 0);
easy(-35, 11.95, 2, 0);
lamp(-37.2, 11.8, 0);
plant(-37.1, 7.5, 0, 1.75);
cubes(-34.7, 7.05, 0, 1);

corner(-36.45, 3.5, 1, 1);
coffee(-34.4, 3.6, 1, 1);
side(-35.9, 0.9, 0, 1);
ladder(-34.2, 6.3, 2, 0);
plant(-37.15, 5.9, 1, 1.3);

easy(-36.7, -1.3, 1, 2);
easy(-36.6, -3.9, 1, 1);
f('smallTable', -36.5, -2.6, 1, 0.5, 0.5, 0.5);
ladder(-37.05, 0.1, 2, 1);
cubes(-35.3, 0.1, 2, 0);
cubes(-35.2, -5.35, 0, 0);
lamp(-37.2, -5.1, 1);

// First street, east side.
sofa(-26.05, 9.6, 3, 2);
coffee(-27.65, 9.6, 3, 0);
easy(-27.6, 11.9, 2, 1);
lamp(-25.9, 11.8, 0);
side(-27.4, 6.75, 0, 2);
plant(-25.9, 7.1, 2, 1.3);

dining(-27.8, 3.2, 0);
cubes(-25.75, 5.1, 3, 0);
glass(-25.75, 1.2, 3, 0);
plant(-29.4, 5.7, 0, 1.4);

cubes(-25.75, -5.62, 3, 0);
cubes(-25.75, -4.1, 3, 1);
cubes(-25.75, -2.5, 3, 0);
easy(-28.1, -5.7, 0, 0);
lamp(-29.2, -5.9, 2);

// Kitchens, along the north wall.
f('kitchen', -37.3, -10.5, 1, 4.4, 0.64, 2.25, 0);
f('island', -35.2, -10.5, 1, 1.9, 0.9, 0.92, 0);
f('kitchen', -27.75, -14.35, 0, 5, 0.64, 2.25, 1);
f('island', -27.75, -12.35, 0, 2.2, 0.9, 0.92, 1);
dining(-21, -12.7, 1);
side(-21.2, -14.38, 0, 0);
plant(-18.5, -14.2, 1, 1.6);

// Workspaces, under the manager's window.
desk(-12.3, -13.85, 0, 2);
desk(-9.5, -13.85, 0, 1);
desk(-6.7, -13.85, 0, 3);
desk(-10.6, -7.55, 2, 1);
desk(-10.6, -6.65, 0, 0);
desk(-8.7, -7.55, 2, 3);
desk(-8.7, -6.65, 0, 2);
cubes(-4.6, -11.2, 3, 0);
ladder(-4.55, -9.2, 3, 1);
cubes(-4.6, -5.9, 3, 1);
plant(-4.8, -14.2, 0, 1.8);
plant(-4.8, -3, 1, 1.4);
easy(-12.1, -2.5, 1, 2);

// Bedrooms.
f('bed', -24.05, -4.7, 1, 1.8, 2.1, 0.95, 0);
robe(-22.6, -7.05, 0, 0);
lamp(-24.9, -6.2, 0);
easy(-21, -2.3, 3, 0);
plant(-24.9, -2.1, 2, 1.2);
f('bed', -24.05, 2.75, 1, 1.6, 2.1, 0.95, 1);
robe(-22.3, 0.95, 0, 1);
glass(-21.1, 4.45, 2, 1);
f('smallTable', -24.9, 4.2, 1, 0.45, 0.45, 0.5, 1);

// Children.
f('bunk', -13.65, -0.9, 3, 2.1, 1.05, 1.9);
f('toyShelf', -15.9, -2.85, 0, 1.6, 0.4, 0.9);
f('kidsTable', -15.8, -0.7, 0, 0.9, 0.6, 0.48);
f('tent', -16.6, 0.65, 1, 1.1, 1.1, 1.5);

// The hallway: mirrors, coats, last look before leaving.
glass(-13.45, 2.5, 3, 0);
glass(-13.45, 3.7, 3, 1);
robe(-15.9, 1.95, 0, 1);
f('coatRack', -13.6, 4.75, 3, 0.5, 0.5, 1.75);

// The 28 m² home. Somebody lives here, on paper.
f('bed', -24.1, 7.85, 1, 1.4, 2.05, 0.8, 2);
f('kitchen', -20.35, 8.62, 2, 2.6, 0.62, 2.1, 2);
f('smallTable', -22.3, 5.75, 0, 0.75, 0.75, 0.74, 2);
f('chair', -22.95, 5.75, 1, 0.5, 0.5, 0.85, 2);
f('chair', -21.65, 5.75, 3, 0.5, 0.5, 0.85, 2);
ladder(-24.6, 5.3, 0, 0);

// Wardrobes on the short cut.
robe(-24.85, 10.4, 1, 0);
robe(-24.85, 12.6, 1, 1);
glass(-22.4, 11.6, 3, 1);

// The landing.
f('bench', -5.5, 2.6, 1, 1.8, 0.45, 0.45);
f('telescope', -4.75, 6.4, 1, 0.4, 0.4, 1.35);
f('bench', -5.5, 9.6, 1, 1.8, 0.45, 0.45);
f('directory', -12.55, 2.6, 1, 1.1, 0.3, 2.1, 2);
plant(-12.4, -0.8, 0, 2);
plant(-4.75, -0.8, 1, 1.7);

// The restaurant above the car park.
f('counterLine', -21.2, 20.6, 0, 12, 0.95, 1.2);
f('trayTrolley', -28.3, 23.4, 1, 0.8, 0.6, 1.6);
f('longTable', -21.4, 25, 0, 3.4, 0.9, 0.76);
for (const x of [-27.4, -23.4, -19.4, -15.4, -11.4, -7.4]) f('bistroTable', x, 32, 0, 0.9, 0.9, 0.76, Math.abs(Math.round(x)) % 3);
for (const x of [-25.4, -21.4, -17.4, -13.4, -9.4]) f('bistroTable', x, 28.5, 0, 0.9, 0.9, 0.76, (Math.abs(Math.round(x)) + 1) % 3);
f('bistroTable', -10.6, 25, 0, 0.9, 0.9, 0.76, 1);
f('bistroTable', -6.6, 25, 0, 0.9, 0.9, 0.76, 2);
f('planter', -5, 19.4, 1, 1.8, 0.5, 0.9, 1);
f('planter', -15.8, 25, 1, 1.6, 0.5, 0.9, 1);

// The manager's office.
f('officeDesk', -7.4, -20.6, 3, 1.8, 0.8, 0.76, 4);
f('chair', -6.3, -20.6, 3, 0.55, 0.55, 0.9);
cubes(-9.6, -26.4, 0, 0);
ladder(-7.6, -26.45, 0, 1);
easy(-12.6, -25.4, 1, 2);
plant(-13.9, -15.7, 0, 1.6);
f('coatRack', -13.9, -18.4, 1, 0.5, 0.5, 1.75);

// ---------------------------------------------------------------- downstairs, public

level = 0;

// The lobby.
f('treeBench', -31.3, 23.4, 0, 1.5, 1.5, 0.45, 2);
f('directory', -29.35, 28.4, 3, 1.1, 0.3, 2.3, 0);
f('catalogStand', -33.9, 28.5, 0, 0.7, 0.5, 1.15);
plant(-29.6, 30, 0, 1.8);

// The short cut and the returns desk.
f('bin', -26.6, 20.5, 0, 0.9, 0.9, 0.72, 0);
f('bin', -25.4, 20.5, 0, 0.9, 0.9, 0.72, 2);
f('bench', -8.6, 20.8, 2, 1.8, 0.45, 0.45);
f('returnsCounter', -18.6, 26.6, 2, 11, 0.9, 1.1);
f('bench', -26.6, 22, 0, 1.8, 0.45, 0.45);
f('returnsShelf', -25.8, 33.2, 2, 5.4, 0.6, 2.2, 0);
f('returnsShelf', -14.2, 33.2, 2, 5.4, 0.6, 2.2, 1);
f('packBench', -20, 31.6, 0, 3, 0.8, 0.95);
f('palletStack', -28.2, 28.6, 0, 1.2, 1, 1.1, 3);

// Second Round: returned, repaired, reduced.
sofa(-7.6, 33, 2, 2);
f('armchair', -10.2, 31.6, 1, 0.85, 0.85, 0.85, 2);
side(-10.65, 23.6, 1, 2);
dining(-7.8, 24.4, 0);
f('palletStack', -5, 22.2, 0, 1.2, 1, 0.9, 3);

// Market hall. Textiles in the north-west, under coloured cloth.
f('rollRack', -37.3, -10.4, 1, 4.6, 0.7, 2);
f('rollRack', -34.4, -14.3, 0, 4.4, 0.7, 2, 1);
f('textileRack', -33.8, -10.9, 0, 3.4, 0.9, 2.3, 0);
f('textileRack', -33.8, -8, 0, 3.4, 0.9, 2.3, 1);
f('textileRack', -33.8, -5.1, 0, 3.4, 0.9, 2.3, 2);
f('bin', -36.6, -2.3, 0, 0.9, 0.9, 0.72, 1);
f('bin', -35.4, -2.3, 0, 0.9, 0.9, 0.72, 3);
f('bin', -34.2, -2.3, 0, 0.9, 0.9, 0.72, 0);
// Ceramics and everything you did not come in for.
f('cupWall', -23, -14.35, 0, 8.4, 0.6, 2.2, 0, 'CUP-06');
f('gondola', -25.9, -10.4, 0, 3.4, 1.1, 1.35, 0);
f('gondola', -21.2, -10.4, 0, 3.4, 1.1, 1.35, 1);
f('gondola', -25.9, -7.2, 0, 3.4, 1.1, 1.35, 2);
f('gondola', -21.2, -7.2, 0, 3.4, 1.1, 1.35, 0);
f('candleTable', -17.6, -8.8, 1, 2.2, 1.1, 0.8, 0);
// Lamps, just before it gets cold.
f('lampIsland', -11.6, -12.2, 0, 3.2, 1.1, 1.35, 0, 'LAMP-40');
f('lampIsland', -7, -12.2, 0, 3.2, 1.1, 1.35, 1, 'LAMP-40');
f('lampIsland', -11.6, -9.2, 0, 3.2, 1.1, 1.35, 2, 'LAMP-40');
f('lampIsland', -7, -9.2, 0, 3.2, 1.1, 1.35, 0, 'LAMP-40');
f('lampIsland', -9.4, -6.2, 0, 3.2, 1.1, 1.35, 1, 'LAMP-40');
// Winter garden, along the west windows.
f('plantTable', -36.2, 11.2, 1, 2.6, 1.2, 0.8, 0);
f('plantTable', -36.2, 7.2, 1, 2.6, 1.2, 0.8, 1);
f('plantTable', -36.2, 3.2, 1, 2.6, 1.2, 0.8, 2);
f('plantTable', -33.2, 9.2, 1, 2.6, 1.2, 0.8, 1);
f('plantTable', -33.2, 5.2, 1, 2.6, 1.2, 0.8, 0);
// Frames, mirrors, paper.
f('easel', -26.8, 6.9, 0, 1.4, 0.7, 1.7, 0, 'MIRR-80');
f('easel', -24.6, 6.9, 0, 1.4, 0.7, 1.7, 1, 'MIRR-80');
f('gondola', -25.9, 3.8, 0, 3.4, 1.1, 1.35, 1);
f('gondola', -25.9, 0.8, 0, 3.4, 1.1, 1.35, 2);
f('gondola', -20.4, 3.8, 0, 3.4, 1.1, 1.35, 0);
f('gondola', -20.4, 0.8, 0, 3.4, 1.1, 1.35, 1);
f('candleTable', -16.4, 7, 0, 2.2, 1.1, 0.8, 1);
// The last things before the portal.
f('lampIsland', -9.6, 2, 0, 3.2, 1.1, 1.35, 2, 'LAMP-40');
f('candleTable', -6, 5.2, 1, 2.2, 1.1, 0.8, 2);
f('gondola', -10.2, 5.2, 0, 3.2, 1.1, 1.35, 2);
f('gondola', -10.2, 8.4, 0, 3.2, 1.1, 1.35, 0);
f('cartBay', -26.9, 15.7, 1, 1.9, 4.4, 1.05, 0);

// The Crossing. Flatbeds and carts wait under the balcony.
f('cartBay', -2.8, 4, 0, 1.9, 4.6, 1.05, 2);
f('cartBay', -2.8, 9, 0, 1.9, 4.2, 1.05, 1);
for (const i of [1, 4, 5]) f('promo', AISLE_X.x0 - 1.05, AISLE_Z[i], 3, 1.9, 1, 1.2, i);
f('directory', 3.6, 13.2, 3, 1.1, 0.3, 2.3, 3);

// Between the tills: things nobody came in for.
for (const lane of [1, 2, 3, 4, 5, 6, 7]) for (const [k, z] of [18.8, 16].entries()) f('bin', laneX(lane) + 2.05, z, 0, 0.9, 0.9, 0.72, (lane + k * 2) % 4);

// The exit hall: a bistro you eat standing up, coffee on trust, string and scissors.
f('bistroCounter', 17, 32.5, 2, 7, 0.9, 1.15);
f('highTable', 22.6, 31.2, 0, 0.7, 0.7, 1.08, 0);
f('highTable', 25.2, 32.3, 0, 0.7, 0.7, 1.08, 1);
f('highTable', 27.8, 31.2, 0, 0.7, 0.7, 1.08, 2);
f('honestyBar', 7.6, 33, 2, 3, 0.85, 1.05);
f('packBench', 35, 32.8, 2, 3, 0.8, 0.95);
f('packBench', 39.4, 32.8, 2, 3, 0.8, 0.95);
f('packBench', 43.8, 32.8, 2, 3, 0.8, 0.95);
f('planter', 49.6, 32.6, 0, 2.4, 0.8, 0.9);
f('plant', -3, 33, 0, 0.7, 0.7, 1.8, 0);

// ---------------------------------------------------------------- downstairs, behind the doors

// Receiving. Kovacs has a booth with a kettle in it.
f('booth', -1.2, -31.4, 1, 3.6, 3.4, 2.5);
f('scale', 8.4, -31.6, 0, 1.6, 1.3, 1.3);
f('packBench', 5.4, -33, 0, 2.2, 0.8, 0.95, 1);
f('palletStack', -2.6, -24.2, 0, 1.2, 1, 1.4, 0);
f('palletStack', -2.6, -26, 0, 1.2, 1, 1.1, 1);
f('charger', 39.4, -33.4, 0, 0.5, 0.36, 1.45);
f('charger', 41.4, -33.4, 0, 0.5, 0.36, 1.45);
f('baler', 51.6, -22.4, 3, 2.4, 1.6, 2.2);
f('palletStack', 51.8, -19.6, 0, 1.2, 1, 1.5, 2);

// Staff corridor: lockers, the board, somewhere to sit down for once.
f('lockers', -23.85, -15.6, 2, 3.4, 0.55, 1.95);
f('lockers', -19.6, -15.6, 2, 3.4, 0.55, 1.95, 1);
f('bench', -21.8, -17.6, 0, 1.8, 0.4, 0.45);
f('staffTable', -12.6, -29, 0, 1.9, 1.7, 0.76);
f('staffTable', -8.4, -27, 0, 1.9, 1.7, 0.76, 1);
f('kitchenette', -5, -29.6, 3, 2.6, 0.62, 0.95);
sofa(-15.9, -26.6, 1, 2);
plant(-15.9, -32.9, 1, 1.5);

export const FURNITURE: readonly Furniture[] = placed.map((it, i) => ({ id: `${it.kind}-${i}`, ...it }));

export const footprint = (it: Pick<Furniture, 'x' | 'z' | 'rot' | 'w' | 'd'>): Rect => {
  const w = it.rot % 2 === 0 ? it.w : it.d;
  const d = it.rot % 2 === 0 ? it.d : it.w;
  return r(it.x - w / 2, it.z - d / 2, it.x + w / 2, it.z + d / 2);
};

// ---------------------------------------------------------------- floors people can hear

/** Floor finishes, for the meshes and for the sound of shoes. */
export const DECKS: readonly (Rect & { id: string; level: Level; finish: 'birch' | 'oak' | 'tile' | 'rubber' | 'lino' | 'stone' })[] = [
  { id: 'l1', level: 1, ...r(-37.64, 6.78, -33.2, 12.8), finish: 'birch' },
  { id: 'l2', level: 1, ...r(-37.64, 0.58, -33.2, 6.6), finish: 'oak' },
  { id: 'l3', level: 1, ...r(-37.64, -5.62, -33.2, 0.4), finish: 'birch' },
  { id: 'l4', level: 1, ...r(-30, 6.38, -25.4, 12.6), finish: 'oak' },
  { id: 'l5', level: 1, ...r(-30, 0.58, -25.4, 6.2), finish: 'birch' },
  { id: 'l6', level: 1, ...r(-30, -6.4, -25.4, -1.58), finish: 'birch' },
  { id: 'k1', level: 1, ...r(-37.64, -14.64, -33.4, -5.98), finish: 'tile' },
  { id: 'k2', level: 1, ...r(-31, -14.64, -24.3, -10.8), finish: 'tile' },
  { id: 'k3', level: 1, ...r(-24.1, -14.64, -17.9, -10.8), finish: 'oak' },
  { id: 'work', level: 1, ...r(-13, -14.64, -4.2, -3.3), finish: 'birch' },
  { id: 'b1', level: 1, ...r(-25.2, -7.42, -20.4, -1.58), finish: 'oak' },
  { id: 'b2', level: 1, ...r(-25.2, 0.58, -20.4, 4.8), finish: 'birch' },
  { id: 'c1', level: 1, ...r(-17.4, -3.12, -13, 1.4), finish: 'lino' },
  { id: 'm1', level: 1, ...r(-17.4, 1.58, -13, 5.3), finish: 'oak' },
  { id: 'home', level: 1, ...r(-25.2, 5, -18.2, 9), finish: 'oak' },
  { id: 'robes', level: 1, ...r(-25.2, 9.2, -22.08, 14.4), finish: 'birch' },
  { id: 'landing', level: 1, ...r(-13, -1.5, -4.2, 17), finish: 'birch' },
  { id: 'restaurant', level: 1, ...r(-29, 17.2, -4.2, 33.64), finish: 'oak' },
  { id: 'office', level: 1, ...r(-17, -27, -4.2, -15), finish: 'birch' },
  { id: 'lobby', level: 0, ...r(-37.64, 17.2, -29, 33.64), finish: 'stone' },
  { id: 'garden', level: 0, ...r(-37.64, 0.8, -31.6, 13.4), finish: 'tile' },
  { id: 'returns', level: 0, ...r(-29, 21.4, -4.2, 33.64), finish: 'tile' },
  { id: 'bistro', level: 0, ...r(11, 29.9, 31, 33.64), finish: 'tile' },
  { id: 'staff', level: 0, ...r(-25.64, -33.64, -4.2, -15.2), finish: 'lino' },
];

// ---------------------------------------------------------------- posts that hold it all up

export interface Column {
  x: number;
  z: number;
  level: Level;
  /** Radius for a round birch-clad column, half-width for steel. */
  r: number;
  h: number;
  kind: 'birch' | 'steel';
}
export const COLUMNS: readonly Column[] = [
  ...[[-31.8, -12.6], [-31.8, 0.4], [-31.8, 13.6], [-23.5, -4.9], [-17.9, -4.9], [-22.9, 5.6], [-14.6, -11], [-14.2, 1.2], [-13.4, 8.6]].map(
    ([x, z]): Column => ({ x, z, level: 0, r: 0.26, h: SLAB_UNDER, kind: 'birch' }),
  ),
  ...[2, 4, 6].map((lane): Column => ({ x: laneX(lane) + LANE.counterDx, z: LANE.counterZ1 + 0.45, level: 0, r: 0.17, h: 9.7, kind: 'steel' })),
  ...[[45.9, -4.9], [45.9, 4.5], [40.6, 27.2]].map(([x, z]): Column => ({ x, z, level: 0, r: 0.17, h: 9.7, kind: 'steel' })),
];

// ---------------------------------------------------------------- obstacles

export interface Obstacle extends Rect {
  id: string;
  level: Level;
  /** Height above its own floor. */
  h: number;
  kind: 'wall' | 'rack' | 'counter' | 'furniture' | 'void' | 'flight' | 'post';
}

const counters: Obstacle[] = Array.from({ length: LANE_COUNT }, (_, i) => {
  const cx = laneX(i + 1) + LANE.counterDx;
  return { id: `lane-${i + 1}`, level: 0, ...r(cx - LANE.counterW / 2, LANE.counterZ0, cx + LANE.counterW / 2, LANE.counterZ1), h: 1, kind: 'counter' };
});

/** The upper storey's edges, as boxes nobody can step into. */
const edges: Obstacle[] = [
  { id: 'void-lobby', level: 1, ...VOIDS.lobby, h: 9, kind: 'void' },
  { id: 'void-descent', level: 1, ...VOIDS.descent, h: 9, kind: 'void' },
  { id: 'void-north', level: 1, ...r(STORE.x0, STORE.z0, -17, -15), h: 9, kind: 'void' },
  { id: 'void-east', level: 1, ...r(-4, STORE.z0, STORE.x1, STORE.z1), h: 9, kind: 'void' },
];

const shafts: Obstacle[] = ([0, 1] as const).flatMap((l) => {
  const t = 0.12;
  return [
    { id: `lift-n-${l}`, level: l, ...r(LIFT.x0, LIFT.z0 - t, LIFT.x1, LIFT.z0), h: 3, kind: 'wall' as const },
    { id: `lift-s-${l}`, level: l, ...r(LIFT.x0, LIFT.z1, LIFT.x1, LIFT.z1 + t), h: 3, kind: 'wall' as const },
    { id: `lift-e-${l}`, level: l, ...r(LIFT.x1, LIFT.z0 - t, LIFT.x1 + t, LIFT.z1 + t), h: 3, kind: 'wall' as const },
    { id: `lift-w1-${l}`, level: l, ...r(LIFT.x0 - t, LIFT.z0 - t, LIFT.x0, LIFT.doorZ - 0.75), h: 3, kind: 'wall' as const },
    { id: `lift-w2-${l}`, level: l, ...r(LIFT.x0 - t, LIFT.doorZ + 0.75, LIFT.x0, LIFT.z1 + t), h: 3, kind: 'wall' as const },
  ];
});

/** Chairs are left out because people have to reach them to sit. */
export const OBSTACLES: readonly Obstacle[] = [
  ...WALLS.map((w): Obstacle => ({ id: w.id, level: w.level, x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1, h: w.h, kind: 'wall' })),
  ...RACKS.map((k): Obstacle => ({ id: k.id, level: 0, ...rackRect(k), h: 7.4, kind: 'rack' })),
  ...counters,
  ...FURNITURE.filter((it) => it.kind !== 'chair').map((it): Obstacle => ({ id: it.id, level: it.level, ...footprint(it), h: it.h, kind: 'furniture' })),
  ...COLUMNS.map((c, i): Obstacle => ({ id: `column-${i}`, level: c.level, ...r(c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r), h: c.h, kind: 'post' })),
  ...FLIGHTS.map((k): Obstacle => ({ id: `flight-${k.id}`, level: 0, ...flightRect(k), h: 2.2, kind: 'flight' })),
  ...shafts,
  ...edges,
  ...PARKED_ROWS.map((q, i): Obstacle => ({ id: `parked-${i}`, level: 0, ...q, h: 1.5, kind: 'post' })),
  ...CART_SHELTERS.map((c, i): Obstacle => ({ id: `shelter-${i}`, level: 0, ...r(c.x - 1.2, c.z - 2.3, c.x + 1.2, c.z + 2.3), h: 2.2, kind: 'furniture' })),
];
export const obstaclesOn = (l: Level): readonly Obstacle[] => BY_LEVEL[l];
const BY_LEVEL: readonly [readonly Obstacle[], readonly Obstacle[]] = [OBSTACLES.filter((o) => o.level === 0), OBSTACLES.filter((o) => o.level === 1)];

/** Things that overlap by accident. The layout test keeps this empty. */
export function clashes(): string[] {
  const out: string[] = [];
  const solid = OBSTACLES.filter((o) => o.kind !== 'void');
  for (let i = 0; i < solid.length; i++) {
    for (let j = i + 1; j < solid.length; j++) {
      const [a, b] = [solid[i], solid[j]];
      if (a.level !== b.level || (a.kind === 'wall' && b.kind === 'wall') || a.id.startsWith('lift') || b.id.startsWith('lift')) continue;
      if (overlap(a, b, -0.03)) out.push(`${a.id} / ${b.id}`);
    }
  }
  for (const o of solid) {
    if (o.level !== 1 || o.kind === 'wall') continue;
    const [x, z] = [(o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2];
    if (!UPPER_FLOORS.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1)) out.push(`${o.id} is standing on nothing`);
  }
  return out;
}

/** Clear headroom, for the camera and for anybody carrying a wardrobe. */
export const HEADROOM = UPPER_Y - 0.6;
export const doorwayWidth = (id: 'portal' | 'gate'): number =>
  id === 'portal' ? DOORS.portal.z1 - DOORS.portal.z0 : DOORS.gates[0].x1 - DOORS.gates[0].x0;
export const RACK_END = AISLE_X.x0 - RACK_HALF_DEPTH;
