/**
 * Åsland Superstore, on two floors: the single source of spatial truth.
 *
 * The nav graph, player collision, minimap, light bake and every 3D mesh read
 * from this file, so nothing can be drawn where a shopper cannot walk around it.
 *
 * Metres. +x is east, +z is south (towards the car park), y is up.
 * Yaw 0 faces +z; forward = (sin yaw, cos yaw).
 *
 * The western part of the building is two storeys: rooms and a restaurant
 * above, the market hall below. East of x = -4 there is no upper floor at all,
 * only racking and a roof a long way up. That edge is the point of the plan.
 */
import type { Sku, StockLoc } from './catalog.ts';
import { inRect, r, type Level, type Rect } from './geometry.ts';

export { inRect, levelAt, type Level, type Rect } from './geometry.ts';

export const STORE: Rect = r(-38, -34, 54, 34);
/** Bite out of the north-west corner: bins, bikes and the staff door. */
export const NOTCH: Rect = r(-38, -34, -26, -15);
/** Everything with a second storey over it. */
export const BLOCK: Rect = r(-38, -34, -4, 34);

export const WALL = 0.36;
/** Finished floor of the upper storey, and what it is made of. */
export const UPPER_Y = 5;
export const SLAB = 0.5;
export const SLAB_UNDER = UPPER_Y - SLAB;
export const TRUSS_HEIGHT = 9.7;
export const ROOF_HEIGHT = 11.6;
/** Partition heights, measured from the floor they stand on. */
export const ROOM_HEIGHT = 2.7;

export const floorOf = (level: Level): number => level * UPPER_Y;

// ---------------------------------------------------------------- zones

export const ZONE_IDS = [
  'SHOWROOM_B1',
  'SHOWROOM_B2',
  'SELF_SERVE',
  'BAY_1',
  'BAY_2',
  'CHECKOUTS',
  'MARKET_HALL',
  'RECEIVING',
  'DOCK_1',
  'DOCK_2',
  'DOCK_3',
  'RETURNS',
  'BISTRO',
  'OFFICE',
  'ENTRANCE',
  'AISLE_01',
  'AISLE_02',
  'AISLE_03',
  'AISLE_04',
  'AISLE_05',
  'AISLE_06',
  // Wave 2: the second storey and everything a customer never used to see.
  'RESTAURANT',
  'LANDING',
  'KITCHENS',
  'WORKSPACES',
  'BEDROOMS',
  'CHILDREN',
  'HOME_28',
  'CROSSING',
  'PASSAGE',
  'EXIT_HALL',
  'STAGING',
  'QUARANTINE',
  'STAFF_ROOM',
  'YARD',
  'PARKING',
] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

export const isZone = (value: unknown): value is ZoneId =>
  typeof value === 'string' && (ZONE_IDS as readonly string[]).includes(value);

export interface Zone {
  id: ZoneId;
  label: string;
  level: Level;
  rect: Rect;
  /** ZoneType in the Java core. */
  javaType: string;
  /** Minimap block; zones without one are drawn as part of a parent. */
  map?: { label: string; color: string };
  /** Customers have no business here. */
  staffOnly?: true;
}

/** Rack centre lines for aisles 01-06, north to south, and how far they run. */
export const AISLE_Z = [-14.3, -9.6, -4.9, -0.2, 4.5, 9.2] as const;
export const AISLE_X = { x0: 9, x1: 45 } as const;
export const RACK_HALF_DEPTH = 1.1;
export const RACK_BAYS = 12;
export const BAY_LENGTH = (AISLE_X.x1 - AISLE_X.x0) / RACK_BAYS;

const aisleRect = (i: number): Rect => r(AISLE_X.x0 - 0.6, AISLE_Z[i] - 2.35, AISLE_X.x1 + 0.6, AISLE_Z[i] + 2.35);

const zone = (id: ZoneId, label: string, level: Level, rect: Rect, javaType: string, map?: Zone['map'], staffOnly?: true): Zone => ({
  id,
  label,
  level,
  rect,
  javaType,
  ...(map && { map }),
  ...(staffOnly && { staffOnly }),
});

const ZONE_LIST: readonly Zone[] = [
  // Upstairs.
  zone('SHOWROOM_B1', 'Showroom B1', 1, r(-38, -7.5, -25.4, 17), 'SHOWROOM', { label: 'LIVING', color: '#4E7FA8' }),
  zone('SHOWROOM_B2', 'Showroom B2', 1, r(-25.4, -15, -13, 17), 'SHOWROOM', { label: 'ROOMS', color: '#5B86A6' }),
  zone('KITCHENS', 'Kitchens', 1, r(-38, -15, -17.7, -7.5), 'SHOWROOM', { label: 'KITCHENS', color: '#6C93A8' }),
  zone('WORKSPACES', 'Workspaces', 1, r(-17.7, -15, -4, -1.5), 'SHOWROOM', { label: 'WORK', color: '#7A8FA0' }),
  zone('BEDROOMS', 'Bedrooms', 1, r(-25.4, -7.5, -17.5, 5), 'SHOWROOM'),
  zone('CHILDREN', 'Children', 1, r(-17.5, -3.3, -13, 1.4), 'SHOWROOM'),
  zone('HOME_28', 'The 28 m² home', 1, r(-25.4, 5, -18.2, 9), 'SHOWROOM', { label: '28 m²', color: '#B5654A' }),
  zone('LANDING', 'The Landing', 1, r(-13, -1.5, -4, 17), 'ENTRANCE', { label: 'LANDING', color: '#8C9AA6' }),
  zone('RESTAURANT', 'Window Restaurant', 1, r(-29, 17, -4, 34), 'FOOD_COURT', { label: 'RESTAURANT', color: '#5F9467' }),
  zone('OFFICE', 'Manager’s Office', 1, r(-17, -27, -4, -15), 'STAFF_ONLY', { label: 'OFFICE', color: '#8A7A9E' }, true),
  // Downstairs, public.
  zone('ENTRANCE', 'Entrance', 0, r(-38, 17, -29, 34), 'ENTRANCE', { label: 'ENTRANCE', color: '#7C8794' }),
  zone('PASSAGE', 'The Short Cut', 0, r(-29, 17, -4, 21.2), 'ENTRANCE'),
  zone('RETURNS', 'Returns & Second Round', 0, r(-29, 21.2, -4, 34), 'DAMAGES', { label: 'RETURNS', color: '#3F8C8C' }),
  zone('MARKET_HALL', 'Market Hall', 0, r(-38, -15, -4, 17), 'MARKET_HALL', { label: 'MARKET HALL', color: '#8FA98C' }),
  zone('CROSSING', 'The Crossing', 0, r(-4, -6.4, 9, 12), 'WAREHOUSE_GRID'),
  zone('BAY_1', 'Bay 1', 0, r(-4, -18, 4.6, -6.4), 'WAREHOUSE_GRID'),
  zone('SELF_SERVE', 'Self-Serve', 0, r(-4, -18, 54, 12), 'WAREHOUSE_GRID', { label: 'SELF-SERVE', color: '#D9A441' }),
  zone('CHECKOUTS', 'Checkouts', 0, r(6.2, 12, 40, 27.6), 'CHECKOUT', { label: 'CHECKOUTS', color: '#D9704A' }),
  zone('EXIT_HALL', 'Exit Hall', 0, r(-4, 27.6, 54, 34), 'ENTRANCE'),
  zone('BISTRO', 'Åsland Bistro', 0, r(11, 29.9, 31, 34), 'FOOD_COURT', { label: 'BISTRO', color: '#5F9467' }),
  zone('AISLE_01', 'Aisle 01', 0, aisleRect(0), 'WAREHOUSE_GRID'),
  zone('AISLE_02', 'Aisle 02', 0, aisleRect(1), 'WAREHOUSE_GRID'),
  zone('AISLE_03', 'Aisle 03', 0, aisleRect(2), 'WAREHOUSE_GRID'),
  zone('AISLE_04', 'Aisle 04', 0, aisleRect(3), 'WAREHOUSE_GRID'),
  zone('AISLE_05', 'Aisle 05', 0, aisleRect(4), 'WAREHOUSE_GRID'),
  zone('AISLE_06', 'Aisle 06', 0, aisleRect(5), 'WAREHOUSE_GRID'),
  // Downstairs, behind the doors.
  zone('RECEIVING', 'Receiving', 0, r(-4, -34, 54, -18), 'RECEIVING', { label: 'RECEIVING', color: '#5E6B78' }, true),
  zone('BAY_2', 'Bay 2', 0, r(10.4, -21.4, 43.6, -18), 'WAREHOUSE_GRID', undefined, true),
  zone('STAGING', 'Staging Lanes', 0, r(15.8, -30.4, 32.2, -25.6), 'RECEIVING', undefined, true),
  zone('QUARANTINE', 'Quarantine', 0, r(44, -34, 54, -25.6), 'DAMAGES', { label: 'QUARANTINE', color: '#7968C9' }, true),
  zone('DOCK_1', 'Dock 1', 0, r(11.5, -48, 16.5, -30.4), 'RECEIVING', undefined, true),
  zone('DOCK_2', 'Dock 2', 0, r(21.5, -48, 26.5, -30.4), 'RECEIVING', undefined, true),
  zone('DOCK_3', 'Dock 3', 0, r(31.5, -48, 36.5, -30.4), 'RECEIVING', undefined, true),
  zone('STAFF_ROOM', 'Staff Corridor', 0, r(-26, -34, -4, -15), 'STAFF_ONLY', { label: 'STAFF', color: '#8A7A9E' }, true),
  zone('YARD', 'Loading Yard', 0, r(-38, -64, 60, -34), 'RECEIVING', undefined, true),
  zone('PARKING', 'Car Park', 0, r(-46, 34, 62, 90), 'ENTRANCE'),
];

export const ZONES = Object.fromEntries(ZONE_LIST.map((z) => [z.id, z])) as Record<ZoneId, Zone>;

/** The most specific zone containing a point, for "where am I" and incident reports. */
const LOOKUP_ORDER: readonly ZoneId[] = [
  'HOME_28', 'CHILDREN', 'BEDROOMS', 'KITCHENS', 'WORKSPACES', 'LANDING', 'RESTAURANT', 'OFFICE', 'SHOWROOM_B1', 'SHOWROOM_B2',
  'BAY_1', 'BAY_2', 'STAGING', 'QUARANTINE', 'DOCK_1', 'DOCK_2', 'DOCK_3',
  'AISLE_01', 'AISLE_02', 'AISLE_03', 'AISLE_04', 'AISLE_05', 'AISLE_06',
  'CROSSING', 'BISTRO', 'EXIT_HALL', 'CHECKOUTS', 'RECEIVING', 'STAFF_ROOM', 'SELF_SERVE',
  'MARKET_HALL', 'PASSAGE', 'RETURNS', 'ENTRANCE', 'YARD', 'PARKING',
];
export function zoneAt(x: number, z: number, level: Level = 0): ZoneId | null {
  for (const id of LOOKUP_ORDER) if (ZONES[id].level === level && inRect(ZONES[id].rect, x, z)) return id;
  return null;
}

/** Is this place part of that one? The rooms belong to a showroom, the aisles to self-serve. */
export const zoneHolds = (outer: ZoneId, x: number, z: number, level: Level): boolean =>
  ZONES[outer].level === level && inRect(ZONES[outer].rect, x, z);

/** The bays read as one purple warehouse block on the minimap. */
export const WAREHOUSE_MAP_BLOCK = { label: 'BAY 1', color: '#7E6AA8', rect: r(-4, -18, 4.6, -6.4) };

// ---------------------------------------------------------------- racking

export interface Rack {
  id: string;
  zone: ZoneId;
  loc: StockLoc;
  sku: Sku;
  /** Which way it runs. */
  along: 'x' | 'z';
  /** Centre of the rack across its depth, and the two ends along it. */
  mid: number;
  from: number;
  to: number;
  bays: number;
  halfDepth: number;
  /** Which sides can be picked from: 1 is south (or east), -1 is north (or west). */
  faces: readonly (1 | -1)[];
  /** The bays that hold this rack's own product, first to last. The rest is the long tail of the catalogue. */
  own: readonly [number, number];
  placard: string;
}

/** Bay 1 stands against the receiving wall, so the only way round the front rack is its south corner. */
export const BAY1 = { z0: -17.8, z1: -6.8, frontX: 1.2, backX: -3.05 } as const;
export const BAY2 = { x0: 11, x1: 43, z: -18.85 } as const;

const AISLE_SKU: readonly Sku[] = ['SOFA-300', 'DESK-120', 'MIRR-80', 'LAMP-40', 'SHELF-70', 'WARD-210'];
const AISLE_OWN: readonly (readonly [number, number])[] = [[2, 6], [5, 9], [1, 4], [3, 7], [4, 8], [6, 10]];

export const RACKS: readonly Rack[] = [
  ...AISLE_Z.map(
    (z, i): Rack => ({
      id: `aisle-${i + 1}`,
      zone: `AISLE_0${i + 1}` as ZoneId,
      loc: `A0${i + 1}` as StockLoc,
      sku: AISLE_SKU[i],
      along: 'x',
      mid: z,
      from: AISLE_X.x0,
      to: AISLE_X.x1,
      bays: RACK_BAYS,
      halfDepth: RACK_HALF_DEPTH,
      faces: [-1, 1],
      own: AISLE_OWN[i],
      placard: `0${i + 1}`,
    }),
  ),
  { id: 'bay1-front', zone: 'BAY_1', loc: 'BAY1_LOW', sku: 'BIRCH-PALLET', along: 'z', mid: BAY1.frontX, from: BAY1.z0, to: BAY1.z1, bays: 4, halfDepth: 0.65, faces: [1], own: [0, 3], placard: 'BAY 1' },
  { id: 'bay1-back', zone: 'BAY_1', loc: 'BAY1_HIGH', sku: 'BIRCH-PALLET', along: 'z', mid: BAY1.backX, from: BAY1.z0, to: BAY1.z1, bays: 4, halfDepth: 0.65, faces: [1], own: [0, 3], placard: 'BAY 1' },
  { id: 'bay2', zone: 'BAY_2', loc: 'BAY2', sku: 'SHELF-70', along: 'x', mid: BAY2.z, from: BAY2.x0, to: BAY2.x1, bays: 12, halfDepth: 0.65, faces: [-1], own: [0, 11], placard: 'BAY 2' },
];

export const rackRect = (k: Rack): Rect =>
  k.along === 'x' ? r(k.from, k.mid - k.halfDepth, k.to, k.mid + k.halfDepth) : r(k.mid - k.halfDepth, k.from, k.mid + k.halfDepth, k.to);

/** A point `t` metres along a rack and `d` metres off its centre line, towards face 1. */
export const rackPoint = (k: Rack, t: number, d: number): { x: number; z: number } =>
  k.along === 'x' ? { x: k.from + t, z: k.mid + d } : { x: k.mid + d, z: k.from + t };

/** Which bays of Bay 2 hold whose reserve, so a pallet always goes home to the same place. */
export const RESERVE_BAYS: Partial<Record<Sku, readonly [number, number]>> = {
  'SOFA-300': [0, 1],
  'SHELF-70': [2, 4],
  'DESK-120': [5, 6],
  'MIRR-80': [7, 7],
  'LAMP-40': [8, 9],
  'CUP-06': [10, 10],
  'WARD-210': [11, 11],
};

/** Printed on the shelf edge, the showroom tag and the customer's list: aisle, then bin. */
export const binLabel = (k: Rack, bay: number): string => `${k.placard}·${String(bay + 1).padStart(2, '0')}`;

/** The Bay 1 main: where it goes wrong, where the water settles, and the wheel that stops it. */
export const PIPE = { x: 2.7, y: 7.9, z0: -17.6, z1: -6 } as const;
export const LEAK_AT = { x: PIPE.x, y: 7.7, z: -10.4 } as const;
export const POOL_AT = { x: 2.9, z: -10.1 } as const;
export const VALVE_AT = { x: -0.95, y: 1.15, z: -17.86 } as const;

// ---------------------------------------------------------------- ways up and down

export interface Flight {
  id: 'up' | 'up-stair' | 'down' | 'down-stair' | 'staff-stair';
  kind: 'escalator' | 'stair';
  /** Bottom and top of the slope, at the centre line. */
  foot: { x: number; z: number };
  head: { x: number; z: number };
  width: number;
  /** Escalators only run one way: 1 climbs, -1 descends. */
  runs: 1 | -1 | 0;
  staffOnly?: true;
}

export const FLIGHTS: readonly Flight[] = [
  { id: 'up', kind: 'escalator', foot: { x: -36.7, z: 26.5 }, head: { x: -36.7, z: 17.8 }, width: 1.15, runs: 1 },
  { id: 'up-stair', kind: 'stair', foot: { x: -34.5, z: 26.5 }, head: { x: -34.5, z: 17.8 }, width: 1.9, runs: 0 },
  { id: 'down', kind: 'escalator', foot: { x: -21.7, z: 11 }, head: { x: -13, z: 11 }, width: 1.15, runs: -1 },
  { id: 'down-stair', kind: 'stair', foot: { x: -21.7, z: 13.1 }, head: { x: -13, z: 13.1 }, width: 1.9, runs: 0 },
  { id: 'staff-stair', kind: 'stair', foot: { x: -23.6, z: -25.5 }, head: { x: -17, z: -25.5 }, width: 1.4, runs: 0, staffOnly: true },
];

/** The glass lift at the corner of the landing. Doors face west on both floors. */
export const LIFT = { x0: -7, z0: 12.9, x1: -4.4, z1: 15.7, doorX: -7, doorZ: 14.3, wait: { x: -8.6, z: 14.3 }, room: 6 } as const;
export const LIFT_AT = { x: (LIFT.x0 + LIFT.x1) / 2, z: (LIFT.z0 + LIFT.z1) / 2 } as const;

export const flightRect = (k: Flight): Rect => {
  const [x0, x1] = [Math.min(k.foot.x, k.head.x), Math.max(k.foot.x, k.head.x)];
  const [z0, z1] = [Math.min(k.foot.z, k.head.z), Math.max(k.foot.z, k.head.z)];
  const w = k.width / 2 + 0.12;
  return x1 - x0 > z1 - z0 ? r(x0, z0 - w, x1, z1 + w) : r(x0 - w, z0, x1 + w, z1);
};

/** Height of a flight's tread under a point, or null when the point is not on it. */
export function treadAt(k: Flight, x: number, z: number, pad = 0): number | null {
  const box = flightRect(k);
  if (!inRect(box, x, z, pad)) return null;
  const dx = k.head.x - k.foot.x;
  const dz = k.head.z - k.foot.z;
  const t = ((x - k.foot.x) * dx + (z - k.foot.z) * dz) / (dx * dx + dz * dz);
  return Math.max(0, Math.min(1, t)) * UPPER_Y;
}

// ---------------------------------------------------------------- floors

/** Where the upper storey has a floor. Holes are for looking down through and riding up. */
export const UPPER_FLOORS: readonly Rect[] = [
  r(-38, -15, -4, 9.9),
  r(-38, 9.9, -21.9, 14.5),
  r(-13, 9.9, -4, 14.5),
  r(-38, 14.5, -4, 17),
  r(-29, 17, -4, 34),
  r(-17, -27, -4, -15),
];
export const onUpperFloor = (x: number, z: number, pad = 0): boolean => UPPER_FLOORS.some((q) => inRect(q, x, z, pad));

/** The two holes: one over the lobby, one over the way down. */
export const VOIDS = { lobby: r(-38, 17, -29, 34), descent: r(-21.9, 9.9, -13, 14.5) } as const;

/** Every ceiling somebody walks under, lowest first. The light and the acoustics both ask. */
export interface Ceiling {
  id: string;
  rect: Rect;
  level: Level;
  /** Height of the underside. */
  y: number;
  kind: 'soffit' | 'beams' | 'baffles' | 'slats' | 'plain' | 'open';
}
export const CEILINGS: readonly Ceiling[] = [
  { id: 'threshold', rect: r(-18.2, 5.5, -13, 8.5), level: 1, y: UPPER_Y + 2.28, kind: 'soffit' },
  { id: 'home', rect: r(-25.4, 5, -18.2, 9), level: 1, y: UPPER_Y + 2.46, kind: 'plain' },
  { id: 'cut-through', rect: r(-30.2, -1.4, -20.2, 0.4), level: 1, y: UPPER_Y + 2.3, kind: 'soffit' },
  { id: 'shortcut', rect: r(-28, 14.5, -13, 17), level: 1, y: UPPER_Y + 2.55, kind: 'soffit' },
  { id: 'office', rect: r(-17, -27, -4, -15), level: 1, y: UPPER_Y + 2.8, kind: 'plain' },
  { id: 'showroom', rect: r(-38, -15, -13, 17), level: 1, y: UPPER_Y + 3.5, kind: 'baffles' },
  { id: 'workspaces', rect: r(-13, -15, -4, -1.5), level: 1, y: UPPER_Y + 3.5, kind: 'baffles' },
  { id: 'restaurant', rect: r(-29, 17, -4, 34), level: 1, y: UPPER_Y + 4.3, kind: 'slats' },
  { id: 'staff', rect: r(-26, -34, -4, -15), level: 0, y: 3, kind: 'plain' },
  { id: 'market', rect: r(-38, -15, -4, 17), level: 0, y: SLAB_UNDER, kind: 'beams' },
  { id: 'passage', rect: r(-29, 17, -4, 34), level: 0, y: SLAB_UNDER - 0.7, kind: 'slats' },
];

// ---------------------------------------------------------------- walls

export interface WallSegment extends Rect {
  id: string;
  level: Level;
  /** Height of the bottom edge and the wall above it. */
  y0: number;
  h: number;
  finish: 'plaster' | 'sage' | 'slate' | 'birch' | 'clay' | 'glass' | 'cladding' | 'linen' | 'cobalt' | 'mustard' | 'rail' | 'mesh' | 'block';
  /** In the isometric view, walls between the camera and a room drop to this height above their own floor. */
  isoHeight: number;
  exterior?: boolean;
}

export const DOORS = {
  dock: [
    { id: 1 as const, x: 14, open: true },
    { id: 2 as const, x: 24, open: true },
    { id: 3 as const, x: 34, open: false },
  ],
  dockWidth: 3.7,
  dockHeight: 3.9,
  entrance: { x0: -35.6, x1: -30.2, h: 3.1, inner: 30.6 },
  leave: { x0: -1.8, x1: 3.4, h: 3.1 },
  /** Emergency exit, east wall. */
  exit: { x: 54, z: 14.6, w: 1.4, h: 2.3 },
  portal: { x: -4, z0: -4.4, z1: -0.7, h: 3.3 },
  /** Strip curtains between receiving and the shop floor. */
  gates: [
    { x0: 3.4, x1: 7.6 },
    { x0: 46, x1: 49.6 },
  ],
  gateZ: -18,
  gateHeight: 3.6,
  staff: { x: -26, z0: -22.4, z1: -20.8 },
} as const;

const T = 0.18; // interior partition thickness
export const PARTITION = T;

const walls: WallSegment[] = [];
/** Every gap somebody can walk through, so routes aim for the middle of it. */
export interface Doorway {
  wall: string;
  level: Level;
  /** Which way the wall runs; you walk across it. */
  along: 'x' | 'z';
  x: number;
  z: number;
  w: number;
}
const doorways: Doorway[] = [];
type Finish = WallSegment['finish'];
/** A run of wall from a to b with doorways cut out of it. */
function run(
  id: string,
  along: 'x' | 'z',
  at: number,
  a: number,
  b: number,
  level: Level,
  h: number,
  finish: Finish,
  isoHeight: number,
  gaps: readonly (readonly [number, number])[] = [],
  thick = T,
  exterior = false,
): void {
  let from = a;
  let n = 0;
  const cut = (to: number): void => {
    if (to - from < 0.02) return;
    const rect = along === 'x' ? r(from, at, to, at + thick) : r(at, from, at + thick, to);
    walls.push({ id: `${id}-${n++}`, ...rect, level, y0: floorOf(level), h, finish, isoHeight, exterior });
  };
  for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
    cut(g0);
    from = g1;
    const [mid, across] = [(g0 + g1) / 2, at + thick / 2];
    doorways.push({ wall: id, level, along, x: along === 'x' ? mid : across, z: along === 'x' ? across : mid, w: g1 - g0 });
  }
  cut(b);
}

{
  // Outside walls. The two-storey part is drawn in two lifts so the top one can come away.
  const full = ROOF_HEIGHT;
  const low = UPPER_Y - SLAB * 0.5;
  const high = ROOF_HEIGHT - UPPER_Y;
  const doors = DOORS.dock.map((d): [number, number] => [d.x - DOORS.dockWidth / 2, d.x + DOORS.dockWidth / 2]);
  run('north', 'x', -34, -4, 54, 0, full, 'cladding', 3, doors, WALL, true);
  run('north-staff', 'x', -34, -26, -4, 0, low, 'cladding', 2.4, [], WALL, true);
  run('east', 'z', 54 - WALL, -34, 34, 0, full, 'cladding', 1.3, [[DOORS.exit.z - DOORS.exit.w / 2, DOORS.exit.z + DOORS.exit.w / 2]], WALL, true);
  run('south', 'x', 34 - WALL, -4, 54, 0, full, 'cladding', 1.3, [[DOORS.leave.x0, DOORS.leave.x1]], WALL, true);
  run('south-block', 'x', 34 - WALL, -38, -4, 0, low, 'cladding', 1.3, [[DOORS.entrance.x0, DOORS.entrance.x1]], WALL, true);
  run('west', 'z', -38, -15, 34, 0, low, 'cladding', 2.6, [], WALL, true);
  run('notch-s', 'x', -15 - 0, -38, -26, 0, low, 'cladding', 2.6, [], WALL, true);
  run('notch-e', 'z', -26, -34, -15, 0, low, 'cladding', 2.6, [[DOORS.staff.z0, DOORS.staff.z1]], WALL, true);
  run('south-up', 'x', 34 - WALL, -38, -4, 1, high, 'cladding', 1.05, [], WALL, true);
  run('west-up', 'z', -38, -15, 34, 1, high, 'cladding', 2.4, [], WALL, true);
  run('north-up', 'x', -15, -38, -17, 1, high, 'cladding', 2.4, [], WALL, true);

  // The line between the block and the warehouse.
  const line = 'x-line';
  run(line, 'z', -4 - T, -34, 34, 0, low, 'block', 2.6, [[-22.4, -20.8], [DOORS.portal.z0, DOORS.portal.z1], [17.4, 20.8], [28.4, 32.4]]);
  run('edge', 'z', -4 - T, -27, 0, 1, high, 'plaster', 2.4);
  run('edge-rail', 'z', -4 - T, 0, 12.6, 1, 1.08, 'rail', 1.08);
  run('edge-lift', 'z', -4 - T, 12.6, 16, 1, high, 'glass', 2.4);
  run('edge-s', 'z', -4 - T, 16, 34, 1, high, 'plaster', 1.05);

  // Ground floor of the block.
  const g = low;
  run('market-n', 'x', -15, -26, -4, 0, g, 'plaster', 2.6, [[-9.8, -8.4]]);
  run('market-s', 'x', 17, -33.4, -4, 0, g, 'birch', 1.1, [[-33.2, -29.2], [-12.4, -8.2]]);
  run('market-s-w', 'x', 17, -38, -33.4, 0, g, 'birch', 1.1);
  run('lobby-e', 'z', -29, 17, 34, 0, g, 'birch', 1.1, [[17.2, 21]]);
  run('passage-s', 'x', 21.2, -29, -4, 0, g, 'plaster', 1.1, [[-21, -13]]);
  run('returns-w', 'x', 26.5, -29, -24.4, 0, g, 'sage', 1.1);
  run('returns-e', 'x', 26.5, -12.8, -11, 0, g, 'sage', 1.1, [[-12.6, -11.4]]);
  run('returns-side', 'z', -11, 26.5, 34, 0, g, 'sage', 1.1);
  // Staff corridor, lockers, break room and the stair up to the office.
  run('corridor-n', 'x', -22.8, -26, -4, 0, 3, 'plaster', 1.2, [[-25.4, -24], [-13.8, -12.4]]);
  run('corridor-s', 'x', -20.4, -26, -4, 0, 3, 'sage', 1.2, [[-22.6, -21.2], [-9.8, -8.4]]);
  run('break-w', 'z', -16.8, -34, -22.8, 0, 3, 'plaster', 1.2);
  run('locker-e', 'z', -15.2, -20.4, -15, 0, 3, 'plaster', 1.2);
  run('hall-w', 'z', -10.4, -20.4, -15, 0, 3, 'plaster', 1.2);
  // Two sets of sliding doors with the weather left between them.
  run('vest-n', 'x', DOORS.entrance.inner, -35.9, -29.9, 0, 3.1, 'glass', 1.1, [[-34.5, -31.3]], 0.1);
  run('vest-w', 'z', -35.98, DOORS.entrance.inner, 33.64, 0, 3.1, 'glass', 1.1, [], 0.1);
  run('vest-e', 'z', -29.92, DOORS.entrance.inner, 33.64, 0, 3.1, 'glass', 1.1, [], 0.1);
  // Low birch either side of the tills. There is one way out and it has a scanner on it.
  run('tills-w', 'x', 24, -4, 6.5, 0, 1.05, 'birch', 1.05, [[4.9, 6.1]], 0.12);
  run('tills-e', 'x', 24, 39.1, 53.64, 0, 1.05, 'birch', 1.05, [[39.4, 40.6]], 0.12);
  // The wall behind which everything arrives. It stops well short of the roof.
  run('receiving-s', 'x', -18 - T, -4, 54, 0, 4.6, 'block', 1.6, [[DOORS.gates[0].x0, DOORS.gates[0].x1], [DOORS.gates[1].x0, DOORS.gates[1].x1]]);
  run('cage-w', 'z', 44, -34, -25.6, 0, 2.6, 'mesh', 2.6, [[-29.6, -27]], 0.08);
  run('cage-s', 'x', -25.6, 44, 54, 0, 2.6, 'mesh', 2.6, [], 0.08);

  // Upstairs, the rooms. West side of the first street.
  const R = ROOM_HEIGHT;
  run('l1', 'x', 12.8, -38, -33.4, 1, R, 'plaster', 1.2);
  run('l2', 'x', 6.6, -38, -33.4, 1, R, 'sage', 1.2);
  run('l3', 'x', 0.4, -38, -33.4, 1, R, 'clay', 1.2);
  run('k1', 'x', -5.8, -38, -33.4, 1, R, 'linen', 1.2);
  // The spine between the two streets.
  run('spine', 'z', -25.4, -6.4, 14.4, 1, R, 'plaster', 1.2, [[-1.4, 0.4]]);
  run('l4-s', 'x', 12.6, -30, -25.4, 1, R, 'mustard', 1.2);
  run('l4', 'x', 6.2, -30, -25.4, 1, R, 'cobalt', 1.2);
  run('l5', 'x', 0.4, -30, -25.4, 1, R, 'linen', 1.2);
  run('l6-s', 'x', -1.58, -30, -25.4, 1, R, 'slate', 1.2);
  run('l6-n', 'x', -6.58, -30, -25.4, 1, R, 'plaster', 1.2);
  // Kitchens along the north wall.
  run('k2', 'z', -31.2, -14.8, -10.8, 1, R, 'plaster', 1.2);
  run('k3', 'z', -24.3, -14.8, -10.8, 1, R, 'plaster', 1.2);
  run('k4', 'z', -17.9, -14.8, -10.8, 1, R, 'plaster', 1.2);
  // Bedrooms.
  run('b1-n', 'x', -7.6, -25.4, -20.5, 1, R, 'slate', 1.2);
  run('b1-s', 'x', -1.58, -25.4, -20.4, 1, R, 'slate', 1.2);
  run('b2-n', 'x', 0.4, -25.4, -20.4, 1, R, 'clay', 1.2);
  // Children and the hallway with the mirrors.
  run('c1-n', 'x', -3.3, -17.4, -13, 1, R, 'mustard', 1.2);
  run('c1-s', 'x', 1.4, -17.4, -13, 1, R, 'sage', 1.2);
  // The home, and the low dark throat behind it.
  run('home-n', 'x', 5 - T, -25.4, -18.2, 1, 2.46, 'linen', 1.2, [[-20.5, -19.4]]);
  run('home-s', 'x', 9, -25.4, -13, 1, R, 'linen', 1.2);
  run('home-e', 'z', -18.2, 5, 9, 1, 2.46, 'linen', 1.2, [[6.5, 7.6]]);
  run('throat-n', 'x', 5.5 - T, -16.4, -13, 1, R, 'slate', 1.2);
  run('throat-s', 'x', 8.5, -18, -13, 1, R, 'slate', 1.2);
  // The landing.
  run('landing-w', 'z', -13, -1.5, 17, 1, 3.5, 'slate', 1.2, [[5.5, 8.5], [9.9, 14.5], [14.7, 17]]);
  run('landing-w2', 'z', -13, -3.3, -1.5, 1, 3.5, 'slate', 1.2);
  run('landing-n', 'x', -1.5, -13, -4, 1, 3.5, 'slate', 1.2, [[-9.6, -7.2]]);
  run('descent-n', 'x', 9.72, -21.9, -13, 1, 1.08, 'rail', 1.08);
  run('descent-s', 'x', 14.5, -21.9, -13, 1, 1.08, 'rail', 1.08);
  run('descent-w', 'z', -22.08, 9.2, 14.5, 1, R, 'plaster', 1.2);
  // Over the lobby.
  run('void-rail', 'x', 17, -33.4, -29, 1, 1.08, 'rail', 1.08);
  run('void-rail-w', 'x', 17, -38, -37.4, 1, 1.08, 'rail', 1.08);
  run('restaurant-w', 'z', -29, 17, 34, 1, 1.08, 'rail', 1.08);
  run('restaurant-n', 'x', 17, -29, -4, 1, high, 'sage', 1.05, [[-12.6, -8]]);
  // The office.
  run('office-s', 'x', -15, -17, -4, 1, 2.8, 'plaster', 1.05, [[-16.6, -15.2]]);
  run('office-w', 'z', -14.6, -27, -15, 1, 2.8, 'plaster', 1.05, [[-17.4, -16]]);
  run('office-n', 'x', -27, -17, -4, 1, 2.8, 'plaster', 2.4, [], WALL, true);
  run('stair-side', 'x', -24.4, -17, -14.6, 1, 1.08, 'rail', 1.08, [[-16.2, -14.8]]);
}
export const WALLS: readonly WallSegment[] = walls;
export const DOORWAYS: readonly Doorway[] = doorways;

/** Places customers do not walk into, whether or not there is a sign. */
export const STAFF_AREAS: readonly (Rect & { level: Level })[] = [
  { level: 0, ...r(-4, -34, 54, -18) },
  { level: 0, ...r(-26, -34, -4, -14.95) },
  { level: 0, ...r(-3.9, -18, 0.6, -6.9) },
  { level: 0, ...r(-29, 26.4, -11, 34) },
  { level: 0, ...r(6.2, 21.3, 39, 27.3) },
  { level: 0, ...r(4.6, 23.6, 6.6, 24.6) },
  { level: 0, ...r(38.6, 23.6, 41, 24.6) },
  { level: 0, ...r(13.2, 32.9, 20.8, 34) },
  { level: 0, ...r(-46, -34, -26, -15) },
  { level: 1, ...r(-17, -27, -4, -14.95) },
  { level: 1, ...r(-27.4, 17.1, -15, 20.2) },
];

/** Holes in walls that let light and looks through but not people. Measured from the floor up. */
export interface Opening {
  /** Wall family, i.e. the id before the piece number. */
  wall: string;
  a: number;
  b: number;
  /** Absolute heights. */
  y0: number;
  y1: number;
  kind: 'window' | 'wired' | 'shop' | 'clerestory' | 'plain';
}
export const OPENINGS: readonly Opening[] = [
  // The lobby is a lantern: glass from the doors to the roof.
  { wall: 'south-block', a: -37.2, b: -35.8, y0: 0.3, y1: 4.5, kind: 'shop' },
  { wall: 'south-up', a: -37.2, b: -29.8, y0: 5.4, y1: 10.6, kind: 'shop' },
  { wall: 'west-up', a: 18.6, b: 32.6, y0: 6, y1: 10.4, kind: 'window' },
  // Restaurant windows, over the car park to the harbour.
  ...[-27.4, -23.4, -19.4, -15.4, -11.4, -7.4].map((x): Opening => ({ wall: 'south-up', a: x - 1.7, b: x + 1.7, y0: 5.65, y1: 8.7, kind: 'window' })),
  { wall: 'edge-s', a: 23.6, b: 32.6, y0: 5.95, y1: 7.7, kind: 'plain' },
  // Winter garden and the living rooms above it.
  ...[3.4, 7, 10.6].map((z): Opening => ({ wall: 'west', a: z - 1.5, b: z + 1.5, y0: 0.7, y1: 3.9, kind: 'window' })),
  ...[-12.4, -2.7, 3.5, 9.7].map((z): Opening => ({ wall: 'west-up', a: z - 1.15, b: z + 1.15, y0: 5.85, y1: 7.8, kind: 'window' })),
  // Shop windows either side of the way out, and the bistro.
  { wall: 'south-block', a: -27, b: -12.4, y0: 0.9, y1: 3.4, kind: 'shop' },
  { wall: 'south-block', a: -9.8, b: -5, y0: 0.4, y1: 3.4, kind: 'shop' },
  { wall: 'south', a: 11.6, b: 30.4, y0: 0.5, y1: 3.6, kind: 'shop' },
  // A band of glass high in the south wall, for a sun that never gets up properly.
  ...[1.5, 9.5, 17.5, 25.5, 33.5, 41.5, 49].map((x): Opening => ({ wall: 'south', a: x - 3.3, b: x + 3.3, y0: 6.6, y1: 9.4, kind: 'clerestory' })),
  // Staff windows onto the yard.
  { wall: 'north-staff', a: -14.6, b: -6.4, y0: 1, y1: 2.5, kind: 'window' },
  // The office sees the rooms through wired glass, and receiving through plain.
  { wall: 'office-s', a: -13.8, b: -5.4, y0: 5.95, y1: 7.5, kind: 'wired' },
  { wall: 'edge', a: -25.4, b: -16.4, y0: 5.95, y1: 7.6, kind: 'plain' },
];

// ---------------------------------------------------------------- checkouts

export const LANE_COUNT = 8;
export const LANE_PITCH = 3.95;
export const laneX = (lane: number): number => 8.2 + (lane - 1) * LANE_PITCH;
export const LANE = {
  counterDx: 1.15,
  counterW: 0.95,
  counterZ0: 21.7,
  counterZ1: 26.5,
  payZ: 24.1,
  headZ: 20.7,
  /** How far north a line runs before it has to bend along the racks. */
  tailZ: 12.6,
  exitZ: 28.1,
  cashierDx: 2.15,
  cashierZ: 24.9,
} as const;
/** Flatbed trolleys only fit these lanes, so losing one backs up the other. */
export const WIDE_LANES: readonly number[] = [4, 8];

// ---------------------------------------------------------------- receiving

/** Dock 2's trailer, seen from inside through the open door. */
export const TRAILER = { z0: -34.1, z1: -47.6, halfWidth: 1.28, floor: 0.02, height: 3.7 } as const;
export const dockX = (dock: number): number => DOORS.dock[dock - 1].x;

/** Painted boxes on the receiving floor. When they are full, the truck waits. */
export const STAGING: readonly { x: number; z: number }[] = [-29.2, -26.9].flatMap((z) => [17.2, 19, 20.8, 27.2, 29, 30.8].map((x) => ({ x, z })));
/** Where pallets go when somebody decides the crossing can take it. */
export const OVERFLOW: readonly { x: number; z: number }[] = [
  { x: 6.6, z: -8.4 },
  { x: 6.6, z: -10.6 },
  { x: 6.6, z: -12.8 },
  { x: 6.6, z: -15 },
];
export const CAGE_SLOTS: readonly { x: number; z: number }[] = [-32.4, -30.6, -27.2].flatMap((z) => [46.6, 48.4, 50.2, 52].map((x) => ({ x, z })));

// ---------------------------------------------------------------- outside

/** Car park: rows of bays either side of two driving lanes. Trucks never come this way. */
export const PARK = {
  x0: -37,
  pitch: 2.8,
  perRow: 32,
  rows: [
    { z: 52, face: -1 as const },
    { z: 64, face: 1 as const },
    { z: 69.6, face: -1 as const },
    { z: 81.6, face: 1 as const },
  ],
  lanes: [58, 75.6],
  /** Bays left out for the footpath through the middle and the trees. */
  gaps: [0, 11, 12, 21, 22, 31],
  /** One way round: in at the east end, out at the west. Traffic keeps right. */
  inX: 57.5,
  outX: -41.5,
  road: { z0: 88, z1: 96, west: 90, east: 94, from: 150, to: -150 },
} as const;

/** Where the cars go. People keep to the edges of it, and cross it when they have to. */
export const DRIVEWAYS: readonly Rect[] = [
  ...PARK.lanes.map((z) => r(PARK.outX, z - 1.5, PARK.inX, z + 1.5)),
  r(PARK.outX - 1.5, PARK.lanes[0] - 1.5, PARK.outX + 1.5, PARK.road.z0),
  r(PARK.inX - 1.5, PARK.lanes[0] - 1.5, PARK.inX + 1.5, PARK.road.z0),
];

export interface Bay {
  id: number;
  x: number;
  z: number;
  /** 1 parks nose-south, -1 nose-north. */
  face: 1 | -1;
  lane: number;
}
export const PARKING: readonly Bay[] = PARK.rows.flatMap((row, j) =>
  Array.from({ length: PARK.perRow }, (_, i) => i)
    .filter((i) => !(PARK.gaps as readonly number[]).includes(i))
    .map((i) => ({ x: PARK.x0 + (i + 0.5) * PARK.pitch, z: row.z, face: row.face, lane: PARK.lanes[j >> 1] })),
).map((b, id) => ({ id, ...b }));

/** The parked rows as solid blocks: people walk round them by the footpaths. */
export const PARKED_ROWS: readonly Rect[] = PARK.rows.flatMap((row) => {
  const out: Rect[] = [];
  let from = -1;
  for (let i = 0; i <= PARK.perRow; i++) {
    const open = i === PARK.perRow || (PARK.gaps as readonly number[]).includes(i);
    if (!open && from < 0) from = i;
    if (open && from >= 0) {
      out.push(r(PARK.x0 + from * PARK.pitch, row.z - 2.5, PARK.x0 + i * PARK.pitch, row.z + 2.5));
      from = -1;
    }
  }
  return out;
});

export const CART_SHELTERS: readonly { x: number; z: number }[] = [
  // By the way out, for people who came on the bus.
  { x: 8.6, z: 37.8 },
  { x: -4.8, z: 52 },
  { x: 23.2, z: 52 },
  { x: -4.8, z: 69.6 },
  { x: 23.2, z: 69.6 },
];
export const BUS_STOP = { x: -22, z: 85.2, bus: -25.5 } as const;
