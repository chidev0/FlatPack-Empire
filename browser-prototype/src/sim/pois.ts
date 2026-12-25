/**
 * Places people can stand: shelf faces, room viewpoints, queue slots, posts.
 * Agents only ever travel between these, which keeps routes cacheable.
 */
import { SKUS, type Sku } from './catalog.ts';
import { footprint, FURNITURE, type Furniture } from './furniture.ts';
import type { Level } from './geometry.ts';
import {
  BAY1, BAY2, BUS_STOP, CAGE_SLOTS, CART_SHELTERS, dockX, floorOf, LANE, LANE_COUNT, laneX, LIFT, OVERFLOW, PARKING, RACK_BAYS, RACKS, rackPoint, RESERVE_BAYS,
  STAGING, zoneAt, type Rack, type ZoneId,
} from './layout.ts';

export type PoiKind =
  | 'outside'
  | 'door'
  | 'car'
  | 'cart'
  | 'look'
  | 'pick'
  | 'line'
  | 'order'
  | 'seat'
  | 'queue'
  | 'pay'
  | 'laneExit'
  | 'returns'
  | 'post'
  | 'work';

/** What somebody can do here besides stand. The renderer picks the gesture; the sim only cares how long it takes. */
export type Use = 'sofa' | 'chair' | 'bed' | 'bench' | 'desk' | 'open' | 'view' | 'mirror' | 'measure';

export interface Poi {
  index: number;
  id: string;
  kind: PoiKind;
  level: Level;
  x: number;
  y: number;
  z: number;
  /** Yaw to hold on arrival. */
  face: number;
  zone: ZoneId;
  sku?: Sku;
  lane?: number;
  slot?: number;
  /** Bay number on the shelf edge, for picks. */
  bay?: number;
  use?: Use;
  /** Something to sit on behind you: how far back, and how high. */
  rest?: { back: number; h: number };
  /** Metres along the painted path, so people see the rooms in the order somebody intended. */
  along?: number;
}

const N = Math.PI;
const S = 0;
const E = Math.PI / 2;
const W = -Math.PI / 2;

// ---------------------------------------------------------------- the painted path

/** Follow the wren. Upstairs from the escalator to the landing; downstairs from the escalator to the portal. */
export const GUIDE: readonly { level: Level; points: readonly (readonly [number, number])[] }[] = [
  {
    level: 1,
    points: [
      [-36.7, 16.1], [-34.2, 15.2], [-32, 13.4], [-31.6, 11], [-31.6, -6.4], [-30.6, -8.6], [-28.4, -9.1], [-14.6, -9.1], [-12.9, -10.4], [-8.4, -11.4], [-6.2, -10],
      [-6, -6.2], [-7.6, -4.6], [-12.4, -4.6], [-17.4, -4.7], [-18.9, -3.4], [-18.9, 3.6], [-17.4, 5.6], [-16.6, 7], [-13, 7], [-9, 7],
    ],
  },
  {
    level: 0,
    points: [
      [-23.2, 11.6], [-26.4, 11], [-29.6, 9], [-30, 6.6], [-30, -2], [-29.8, -7], [-28.6, -8.8], [-23.6, -8.8], [-19.2, -8.8], [-19, -6], [-17, -3], [-13.8, -4],
      [-13.4, -7.6], [-9.3, -7.8], [-4.9, -7.2], [-5, -3.4], [-4, -2.55], [-1, -2.55],
    ],
  },
];

const alongGuide = (level: Level, x: number, z: number): number => {
  const line = GUIDE[level === 1 ? 0 : 1].points;
  let best = Infinity;
  let at = 0;
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const len = Math.hypot(bx - ax, bz - az);
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
    const d = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
    if (d < best - 0.01) {
      best = d;
      at = run + t * len;
    }
    run += len;
  }
  return Math.round(at * 10) / 10;
};

// ---------------------------------------------------------------- the list

type Extra = Partial<Pick<Poi, 'sku' | 'lane' | 'slot' | 'bay' | 'rest' | 'use'>>;
const list: Omit<Poi, 'index'>[] = [];
const add = (id: string, kind: PoiKind, level: Level, x: number, z: number, face: number, zone: ZoneId, extra: Extra = {}): void => {
  const along = kind === 'look' || (kind === 'pick' && zone === 'MARKET_HALL') ? { along: alongGuide(level, x, z) } : {};
  list.push({ id, kind, level, x, y: floorOf(level), z, face, zone, ...along, ...extra });
};

// Car park, bus stop, the pavement people walk in from, and the doors.
for (const b of PARKING) add(`bay-${b.id}`, 'car', 0, b.x, b.z - b.face * 3.15, b.face === 1 ? S : N, 'PARKING');
[0, 1, 2, 3, 4, 5].forEach((k) => add(`bus-${k}`, 'outside', 0, BUS_STOP.x - 3 + k * 1.15, BUS_STOP.z + 1.3 - (k % 2) * 0.5, S, 'PARKING'));
/** Early birds, stamping their feet. */
[[-33, 35.6], [-31.6, 36], [-34.5, 36.1], [-32.4, 37.2], [-35.2, 37.5], [-30.6, 37.4], [-33.6, 38.4], [-31.4, 38.8]].forEach(([x, z], k) => add(`front-${k}`, 'outside', 0, x, z, N, 'PARKING'));
add('road-west', 'outside', 0, -76, 86, W, 'PARKING');
add('road-east', 'outside', 0, 92, 86, E, 'PARKING');
CART_SHELTERS.forEach((c, k) => add(`shelter-${k}`, 'cart', 0, c.x + 1.85, c.z + 0.6, W, 'PARKING'));
add('door-in', 'door', 0, -32.9, 29.4, N, 'ENTRANCE');
add('door-back', 'door', 0, -31.7, 29.2, S, 'ENTRANCE');
add('door-out', 'door', 0, 0.8, 32.2, S, 'EXIT_HALL');
[-29, -27.7, -26.4, -25.1].forEach((x, k) => add(`carts-${k}`, 'cart', 0, x + 0.5, 14.1, S, 'MARKET_HALL'));
[2.4, 3.7, 5, 6.3].forEach((z, k) => add(`flatbeds-${k}`, 'cart', 0, -1.1, z, W, 'CROSSING'));
[7.9, 9.1, 10.3].forEach((z, k) => add(`carts-${k + 4}`, 'cart', 0, -1.1, z, W, 'CROSSING'));

// ---- upstairs, and what each spot is for

const look = (id: string, level: Level, x: number, z: number, face: number, zone: ZoneId, sku?: Sku, use?: Use): void =>
  add(`look-${id}`, 'look', level, x, z, face, zone, { ...(sku && { sku }), ...(use && { use }) });

look('l1-a', 1, -33.4, 10.9, W - 0.3, 'SHOWROOM_B1', 'SOFA-300');
look('l1-b', 1, -33.3, 8.2, W + 0.35, 'SHOWROOM_B1', 'SOFA-300', 'measure');
look('l1-c', 1, -33.6, 7.9, N + 0.8, 'SHOWROOM_B1', 'SHELF-70');
look('l2-a', 1, -33, 4.4, W, 'SHOWROOM_B1', 'SOFA-300');
look('l2-b', 1, -33.4, 2.1, W + 0.3, 'SHOWROOM_B1', 'SOFA-300');
look('l3-a', 1, -33.7, -1.3, S + 2.4, 'SHOWROOM_B1', 'SHELF-70');
look('l3-b', 1, -34, -4, N + 0.6, 'SHOWROOM_B1', 'SHELF-70');
look('l4-a', 1, -29.4, 10.4, E, 'SHOWROOM_B1', 'SOFA-300');
look('l4-b', 1, -29.6, 8, E + 0.3, 'SHOWROOM_B1', 'LAMP-40');
look('l5-a', 1, -26.9, 5.2, E, 'SHOWROOM_B1', 'SHELF-70');
look('l5-b', 1, -27.3, 1.2, E, 'SHOWROOM_B1', 'MIRR-80', 'mirror');
look('l6-a', 1, -26.9, -5.7, E, 'SHOWROOM_B1', 'SHELF-70', 'measure');
look('l6-b', 1, -26.9, -4, E, 'SHOWROOM_B1', 'SHELF-70', 'open');
look('l6-c', 1, -27.2, -2.5, E, 'SHOWROOM_B1', 'SHELF-70');
look('k1-a', 1, -36.2, -11.6, W, 'KITCHENS', undefined, 'open');
look('k1-b', 1, -36.2, -9.4, W, 'KITCHENS', undefined, 'open');
look('k1-c', 1, -34, -10.6, W, 'KITCHENS');
look('k2-a', 1, -29.4, -13.4, N, 'KITCHENS', undefined, 'open');
look('k2-b', 1, -26.4, -13.4, N, 'KITCHENS', undefined, 'open');
look('k2-c', 1, -27.8, -11.1, N, 'KITCHENS');
look('k3-a', 1, -22.8, -11, N - 0.5, 'KITCHENS', 'LAMP-40');
look('k3-b', 1, -19.2, -11, N + 0.5, 'KITCHENS', 'DESK-120');
look('w-a', 1, -11.2, -12, N, 'WORKSPACES', 'DESK-120');
look('w-b', 1, -8, -12.1, N, 'WORKSPACES', 'DESK-120', 'measure');
look('w-c', 1, -11.6, -9.2, S, 'WORKSPACES', 'DESK-120');
look('w-d', 1, -7.2, -7, W, 'WORKSPACES', 'DESK-120');
look('w-e', 1, -5.7, -11.2, E, 'WORKSPACES', 'SHELF-70');
look('w-f', 1, -5.7, -5.9, E, 'WORKSPACES', 'SHELF-70');
look('b1-a', 1, -21.4, -4.4, W, 'BEDROOMS');
look('b1-b', 1, -22.4, -6.1, N, 'BEDROOMS', 'WARD-210', 'open');
look('b2-a', 1, -21.6, 2.9, W, 'BEDROOMS');
look('b2-b', 1, -22.4, 1.9, N, 'BEDROOMS', 'WARD-210', 'open');
look('b2-c', 1, -21.1, 3.4, S, 'BEDROOMS', 'MIRR-80', 'mirror');
look('c1-a', 1, -16.9, -1.9, E - 0.3, 'CHILDREN');
look('c1-b', 1, -14.9, -2, N, 'CHILDREN');
look('m1-a', 1, -14.6, 2.6, E, 'SHOWROOM_B2', 'MIRR-80', 'mirror');
look('m1-b', 1, -14.6, 3.7, E, 'SHOWROOM_B2', 'MIRR-80', 'mirror');
look('m1-c', 1, -16, 2.9, N, 'SHOWROOM_B2', 'WARD-210', 'open');
look('robe-a', 1, -23.8, 10.6, W, 'SHOWROOM_B2', 'WARD-210', 'open');
look('robe-b', 1, -23.8, 12.6, W, 'SHOWROOM_B2', 'WARD-210', 'open');
look('home-a', 1, -21, 7.1, W, 'HOME_28', 'SHELF-70');
look('home-b', 1, -22.5, 7.5, W + 0.2, 'HOME_28');
look('home-c', 1, -20.4, 7.6, S, 'HOME_28', undefined, 'open');
look('home-d', 1, -20.2, 6.2, W - 0.2, 'HOME_28');
[0.7, 4.5, 7.6, 11.6].forEach((z, k) => look(`rail-${k}`, 1, -4.65, z, E, 'LANDING', undefined, 'view'));

// ---- downstairs

look('garden-a', 0, -34.7, 10.4, W, 'MARKET_HALL');
look('garden-b', 0, -34.7, 6, E, 'MARKET_HALL');
look('garden-c', 0, -34.7, 3.4, W, 'MARKET_HALL');
look('cloth-a', 0, -31.4, -9.4, W, 'MARKET_HALL');
look('cloth-b', 0, -33.8, -6.6, N, 'MARKET_HALL');
look('cloth-c', 0, -36.2, -8.2, W, 'MARKET_HALL');
look('bins-a', 0, -35.4, -1.3, N, 'MARKET_HALL');
look('table-a', 0, -25.9, -8.8, N, 'MARKET_HALL', 'CUP-06');
look('table-b', 0, -21.2, -8.8, S, 'MARKET_HALL', 'CUP-06');
look('frames-a', 0, -26.8, 8.1, N, 'MARKET_HALL', 'MIRR-80');
look('frames-b', 0, -24.7, 8.1, N, 'MARKET_HALL', 'MIRR-80', 'measure');
look('paper-a', 0, -25.9, 2.3, N, 'MARKET_HALL');
look('paper-b', 0, -20.4, 2.3, S, 'MARKET_HALL');
look('wax-a', 0, -16.2, -8.8, W, 'MARKET_HALL');
look('wax-b', 0, -16.4, 8.3, N, 'MARKET_HALL');
look('moons-a', 0, -11.6, -10.7, N, 'MARKET_HALL', 'LAMP-40');
look('moons-b', 0, -7, -10.7, S, 'MARKET_HALL', 'LAMP-40');
look('moons-c', 0, -11, -7.7, E - 0.5, 'MARKET_HALL', 'LAMP-40');
look('moons-d', 0, -9.6, 0.7, S, 'MARKET_HALL', 'LAMP-40');
look('moons-e', 0, -9.6, 3.5, N, 'MARKET_HALL', 'LAMP-40');
look('last-a', 0, -10.2, 6.8, S, 'MARKET_HALL');
look('last-b', 0, -7.2, 5.2, E, 'MARKET_HALL');
look('second-sofa', 0, -7.6, 31.4, S, 'RETURNS', 'SOFA-300');
look('second-table', 0, -9.5, 26.4, N + 0.6, 'RETURNS', 'DESK-120');
look('honesty', 0, 7.6, 31.8, S, 'EXIT_HALL');

// ---------------------------------------------------------------- somewhere to sit

/** Anything soft gets sat on. The stand spot is what the route uses; the seat is behind it. */
const REST: Partial<Record<Furniture['kind'], { at: readonly number[]; h: number; seat: number; use: Use }>> = {
  sofa3: { at: [-0.62, 0.62], h: 0.42, seat: 0.12, use: 'sofa' },
  sofaL: { at: [-0.7, 0.35], h: 0.42, seat: -0.42, use: 'sofa' },
  armchair: { at: [0], h: 0.42, seat: 0.05, use: 'sofa' },
  bench: { at: [-0.45, 0.45], h: 0.45, seat: 0, use: 'bench' },
  bed: { at: [-0.35, 0.35], h: 0.5, seat: 0.62, use: 'bed' },
};
/** A place along a piece's front, `out` metres from its centre. */
const infront = (it: Furniture, side: number, out: number): { x: number; z: number } => {
  const a = it.rot * E;
  return { x: it.x + Math.sin(a) * out + Math.cos(a) * side, z: it.z + Math.cos(a) * out - Math.sin(a) * side };
};
for (const it of FURNITURE) {
  const rest = REST[it.kind];
  const zone = zoneAt(it.x, it.z, it.level);
  if (rest && zone && zone !== 'OFFICE' && zone !== 'STAFF_ROOM') {
    rest.at.forEach((side, k) => {
      const out = it.d / 2 + 0.36;
      const p = infront(it, side, out);
      add(`rest-${it.id}-${k}`, 'look', it.level, p.x, p.z, it.rot * E, zone, { rest: { back: out - rest.seat, h: rest.h }, use: rest.use, ...(it.sku && { sku: it.sku }) });
    });
  }
  // The bench round the birch in the lobby.
  if (it.kind === 'treeBench') {
    [0.4, 0.4 + E, 0.4 + N, 0.4 - E].forEach((a, k) =>
      add(`rest-birch-${k}`, 'look', it.level, it.x + Math.sin(a) * 1.22, it.z + Math.cos(a) * 1.22, a, 'ENTRANCE', { rest: { back: 0.62, h: 0.45 }, use: 'bench' }),
    );
  }
}

// ---------------------------------------------------------------- shelf faces

const facing = (k: Rack, face: 1 | -1): number => (k.along === 'x' ? (face === 1 ? N : S) : face === 1 ? W : E);
for (const rack of RACKS.filter((k) => k.id.startsWith('aisle'))) {
  const aisle = Number(rack.placard);
  let k = 0;
  for (let bay = rack.own[0]; bay <= rack.own[1]; bay++, k++) {
    for (const face of rack.faces) {
      const p = rackPoint(rack, ((bay + 0.5) * (rack.to - rack.from)) / RACK_BAYS + face * 0.4, face * (rack.halfDepth + 0.68));
      add(`pick-${aisle}-${face === 1 ? 's' : 'n'}${k}`, 'pick', 0, p.x, p.z, facing(rack, face), rack.zone, { sku: rack.sku, bay });
    }
  }
}
const BAY1_Z = [-16.2, -14, -11.8, -9.6, -7.6] as const;
BAY1_Z.forEach((z, k) => add(`pick-bay1-${k}`, 'pick', 0, BAY1.frontX + 1.5, z, W, 'BAY_1', { sku: 'BIRCH-PALLET', bay: Math.min(3, k) }));
[-26.4, -24.7, -23, -21.3, -19.6].forEach((x, k) => add(`pick-cups-${k}`, 'pick', 0, x, -13.35, N, 'MARKET_HALL', { sku: 'CUP-06', bay: k }));

// ---------------------------------------------------------------- eating

/** Along the tray rail, then wherever there is a chair. */
[-17.4, -20, -22.6, -25.2].forEach((x, k) => add(`order-${k}`, 'order', 1, x, 21.75, N, 'RESTAURANT', { sku: 'BISTRO-PLATE', slot: k }));
/** The lunch line backs up out of the door, where anybody on the landing can count it. */
const LUNCH_LINE: readonly (readonly [number, number])[] = [
  [-15, 22], [-14.1, 22.1], [-13.2, 22], [-12.3, 21.9], [-11.4, 21.6], [-10.7, 20.9], [-10.4, 20], [-10.3, 19.1], [-10.3, 18.2], [-10.3, 17.1], [-10.3, 16.1], [-10.2, 15.1],
];
LUNCH_LINE.forEach(([x, z], k) => {
  const [px, pz] = k === 0 ? [-16, 21.9] : LUNCH_LINE[k - 1];
  add(`line-${k}`, 'line', 1, x, z, Math.atan2(px - x, pz - z), z < 17 ? 'LANDING' : 'RESTAURANT', { slot: k });
});
FURNITURE.filter((it) => it.kind === 'bistroTable').forEach((t, i) => {
  for (const [k, dx, dz, face] of [['w', -0.78, 0, E], ['e', 0.78, 0, W], ['n', 0, -0.78, S], ['s', 0, 0.78, N]] as const) {
    add(`seat-${i}-${k}`, 'seat', 1, t.x + dx, t.z + dz, face, 'RESTAURANT', { rest: { back: 0.06, h: 0.45 }, slot: i });
  }
});
FURNITURE.filter((it) => it.kind === 'longTable').forEach((t) => {
  [-1.25, -0.42, 0.42, 1.25].forEach((dx, k) => {
    add(`seat-long-n${k}`, 'seat', 1, t.x + dx, t.z - 0.78, S, 'RESTAURANT', { rest: { back: 0.06, h: 0.45 }, slot: 90 });
    add(`seat-long-s${k}`, 'seat', 1, t.x + dx, t.z + 0.78, N, 'RESTAURANT', { rest: { back: 0.06, h: 0.45 }, slot: 90 });
  });
});
/** By the exit nobody sits down. */
[14.8, 17, 19.2].forEach((x, k) => add(`snack-${k}`, 'order', 0, x, 31.35, S, 'BISTRO', { sku: 'BISTRO-PLATE', slot: k }));
FURNITURE.filter((it) => it.kind === 'highTable').forEach((t, i) => {
  [[-0.72, -0.1, E], [0.72, 0.1, W], [0.05, -0.74, S]].forEach(([dx, dz, face], k) => add(`stand-${i}-${k}`, 'seat', 0, t.x + dx, t.z + dz, face, 'BISTRO', { slot: i }));
});

// ---------------------------------------------------------------- checkout lanes

/** Metres back from the head of a line, to a place on the floor. Long lines bend west along the racks. */
export function queueAt(lane: number, back: number): { x: number; z: number; face: number } {
  const x = laneX(lane);
  const straight = LANE.headZ - LANE.tailZ;
  const sway = Math.sin(back * 1.1 + lane) * 0.1;
  if (back <= straight) return { x: x + sway, z: LANE.headZ - back, face: S };
  const turn = Math.min(back - straight, 11);
  return { x: x - turn, z: LANE.tailZ + sway - (lane % 2) * 0.5, face: turn < 0.5 ? S : E };
}
export const QUEUE_SLOTS = 11;
export const SLOT_PITCH = 1.6;
for (let lane = 1; lane <= LANE_COUNT; lane++) {
  const x = laneX(lane);
  for (let slot = 0; slot < QUEUE_SLOTS; slot++) {
    const q = queueAt(lane, slot * SLOT_PITCH);
    add(`queue-${lane}-${slot}`, 'queue', 0, q.x, q.z, q.face, 'CHECKOUTS', { lane, slot });
  }
  add(`pay-${lane}`, 'pay', 0, x + 0.12, LANE.payZ, E, 'CHECKOUTS', { lane });
  add(`lane-exit-${lane}`, 'laneExit', 0, x, LANE.exitZ, S, 'CHECKOUTS', { lane });
  add(`cashier-${lane}`, 'post', 0, x + LANE.cashierDx, LANE.cashierZ, W, 'CHECKOUTS', { lane });
}

// Returns desk.
[-21.6, -18.6, -15.6].forEach((x, k) => {
  add(`returns-${k}`, 'returns', 0, x, 25.5, S, 'RETURNS');
  add(`post-returns-staff-${k}`, 'post', 0, x + 0.2, 27.9, N, 'RETURNS');
});

// ---------------------------------------------------------------- staff posts and work spots

const post = (id: string, level: Level, x: number, z: number, face: number, zone: ZoneId): void => add(`post-${id}`, 'post', level, x, z, face, zone);
post('crossing', 0, 5.3, -4.3, W + 0.5, 'CROSSING');
post('floor-living', 1, -32.6, 5.2, E, 'SHOWROOM_B1');
post('floor-kitchens', 1, -24.9, -10, S, 'KITCHENS');
post('floor-work', 1, -12.7, -5.4, W, 'WORKSPACES');
post('floor-rooms', 1, -19.7, -0.9, E, 'SHOWROOM_B2');
post('floor-home', 1, -20.2, 4.2, S, 'BEDROOMS');
post('landing', 1, -10.8, 4.6, W, 'LANDING');
post('arrivals', 1, -33, 16, W, 'SHOWROOM_B1');
post('greeter', 0, -30, 26.2, S - 0.6, 'ENTRANCE');
post('door', 0, -2.4, 31, E, 'EXIT_HALL');
post('service', 0, -21.4, 27.9, N, 'RETURNS');
post('market', 0, -28.3, 11, W, 'MARKET_HALL');
post('market-b', 0, -18.6, -6.2, N, 'MARKET_HALL');
post('market-c', 0, -13.2, -4.6, E, 'MARKET_HALL');
post('checkout-lead', 0, 22, 13.9, S, 'CHECKOUTS');
post('checkout-help', 0, 14, 13.7, S, 'CHECKOUTS');
post('checkout-rover', 0, 30, 13.8, S, 'CHECKOUTS');
post('checkout-rover-b', 0, 38.4, 14, S, 'CHECKOUTS');
post('inventory', 0, 7, -7.2, E, 'CROSSING');
post('aisles', 0, 17, 2.1, N, 'SELF_SERVE');
post('aisles-b', 0, 31, -11.9, N, 'SELF_SERVE');
post('receiving', 0, 2.2, -28.6, E, 'RECEIVING');
post('receiving-b', 0, 12.4, -24.4, N, 'RECEIVING');
post('receiving-c', 0, 24, -24, N, 'RECEIVING');
post('receiving-d', 0, 34.6, -28, W, 'RECEIVING');
post('receiving-e', 0, 38.4, -24.4, N, 'RECEIVING');
post('bay2-north', 0, 20, -20.5, S, 'BAY_2');
post('bay2-south', 0, 33, -20.5, S, 'BAY_2');
post('forklift-park', 0, 39.6, -31.4, S, 'RECEIVING');
post('forklift-park-b', 0, 41.8, -31.4, S, 'RECEIVING');
post('quarantine', 0, 45.4, -28.3, E, 'QUARANTINE');
post('office', 1, -6.1, -20.6, W, 'OFFICE');
post('window', 1, -9.6, -15.8, S, 'OFFICE');
post('staff-room', 0, -14, -28.4, E, 'STAFF_ROOM');
post('staff-room-b', 0, -10.9, -29.9, W, 'STAFF_ROOM');
post('kitchenette', 0, -6, -29.6, E, 'STAFF_ROOM');
post('lockers', 0, -23.4, -16.9, S, 'STAFF_ROOM');
post('lockers-b', 0, -19.4, -16.9, S, 'STAFF_ROOM');
post('board', 0, -16, -18.4, E, 'STAFF_ROOM');
post('staff-gate', 0, -44.4, -27.5, W, 'YARD');
[-17.6, -20.2, -22.8, -25.4].forEach((x, k) => post(`kitchen-${k}`, 1, x, 19.4, S, 'RESTAURANT'));
post('snack', 0, 16.8, 33.35, N, 'BISTRO');

const work = (id: string, x: number, z: number, face: number, zone: ZoneId, level: Level = 0): void => add(`work-${id}`, 'work', level, x, z, face, zone);
BAY1_Z.forEach((z, k) => work(`bay1-${k}`, BAY1.frontX + 1.6, z, W, 'BAY_1'));
work('bay1-dry', -1.35, -10, W, 'BAY_1');
work('bay1-dry-b', -1.35, -14.4, W, 'BAY_1');
work('bay1-turn', 1.9, -5.35, W, 'BAY_1');
work('bay1-valve', -0.95, -16.7, W, 'BAY_1');
work('bay1-edge', 3.6, -6.6, N, 'BAY_1');
work('bay1-usher', 5.2, -6.9, W, 'BAY_1');
for (const [sku, [a, b]] of Object.entries(RESERVE_BAYS)) work(`bay2-${sku}`, BAY2.x0 + ((a + b + 1) / 2) * ((BAY2.x1 - BAY2.x0) / 12), BAY2.z - 1.75, S, 'BAY_2');
for (const dock of [1, 2, 3]) {
  const zone = `DOCK_${dock}` as ZoneId;
  work(`dock${dock}`, dockX(dock), -32.4, N, zone);
  work(`dock${dock}-inside`, dockX(dock), -36.6, N, zone);
}
STAGING.forEach((p, k) => work(`staging-${k}`, p.x, p.z + (k < 6 ? -1.25 : 1.25), k < 6 ? S : N, 'STAGING'));
OVERFLOW.forEach((p, k) => work(`overflow-${k}`, p.x - 1.3, p.z, E, 'CROSSING'));
CAGE_SLOTS.forEach((p, k) => work(`cage-${k}`, p.x, p.z + (k < 4 ? 1.15 : k < 8 ? 1.15 : -1.15), k < 8 ? N : S, 'QUARANTINE'));
work('inspect', 8.4, -30.3, N, 'RECEIVING');
work('cups', -23, -12.9, N, 'MARKET_HALL');
work('baler', 49.6, -22.4, E, 'RECEIVING');
work('kitchen', -13.9, 18.7, W, 'RESTAURANT', 1);
work('second', -8.6, 28.4, E, 'RETURNS');

// ---------------------------------------------------------------- lookups

export const POIS: readonly Poi[] = list.map((p, index) => ({ index, ...p }));

const byId = new Map(POIS.map((p) => [p.id, p]));
export function poi(id: string): Poi {
  const found = byId.get(id);
  if (!found) throw new Error(`Unknown place: ${id}`);
  return found;
}

export const poisOf = (kind: PoiKind): readonly Poi[] => POIS.filter((p) => p.kind === kind);

const bySku = (kinds: readonly PoiKind[]): Record<Sku, readonly Poi[]> => {
  const out = {} as Record<Sku, readonly Poi[]>;
  for (const sku of SKUS) out[sku] = POIS.filter((p) => kinds.includes(p.kind) && p.sku === sku);
  return out;
};
export const LOOKS_BY_SKU = bySku(['look']);
export const PICKS_BY_SKU = bySku(['pick']);
export const ALL_LOOKS = poisOf('look');
/** What there is to look at on each floor. The lobby bench and the way out are for waiting, not shopping. */
export const UPSTAIRS = ALL_LOOKS.filter((p) => p.level === 1);
export const DOWNSTAIRS = ALL_LOOKS.filter((p) => p.zone === 'MARKET_HALL');
export const ORDERS = { upstairs: POIS.filter((p) => p.kind === 'order' && p.level === 1), byTheDoor: POIS.filter((p) => p.kind === 'order' && p.level === 0) } as const;
export const SEATS = { upstairs: POIS.filter((p) => p.kind === 'seat' && p.level === 1), byTheDoor: POIS.filter((p) => p.kind === 'seat' && p.level === 0) } as const;
export const LUNCH_SPOTS = poisOf('line');
export const RETURN_DESKS = poisOf('returns');
export const CARTS = POIS.filter((p) => p.id.startsWith('carts-'));
export const FLATBEDS = POIS.filter((p) => p.id.startsWith('flatbeds-'));
export const SHELTERS = POIS.filter((p) => p.id.startsWith('shelter-'));
export const FRONT = POIS.filter((p) => p.id.startsWith('front-'));
export const BUS_QUEUE = POIS.filter((p) => p.id.startsWith('bus-'));
export const bayPlace = (bay: number): Poi => poi(`bay-${bay}`);
export const DOOR_IN = poi('door-in');
export const DOOR_BACK = poi('door-back');
export const DOOR_OUT = poi('door-out');
export const ROADS = [poi('road-west'), poi('road-east')] as const;
export const queueSlot = (lane: number, slot: number): Poi => poi(`queue-${lane}-${Math.min(slot, QUEUE_SLOTS - 1)}`);
export const LIFT_WAIT = LIFT.wait;

/** Footprints never move, so this can be asked for freely. */
export const boxOf = (id: string) => {
  const it = FURNITURE.find((q) => q.id === id);
  return it ? footprint(it) : null;
};
