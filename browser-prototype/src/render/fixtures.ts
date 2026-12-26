/**
 * Every light in the building. The bake, the shaders and the meshes all read
 * this list, so a glow always has a lamp behind it, and every lamp belongs to a
 * switch somebody can reach.
 */
import { FURNITURE, type Furniture } from '../sim/furniture.ts';
import { AISLE_X, AISLE_Z, dockX, floorOf, LANE, LANE_COUNT, laneX, type Level, LIFT, LIFT_AT, type Rect, SLAB_UNDER, STORE, UPPER_Y, VALVE_AT, WALLS, zoneAt } from '../sim/layout.ts';
import type { Circuit } from '../sim/types.ts';

/** The six switches on the wall, and two nobody touches. */
export type Feed = Circuit | 'staff' | 'outside';
export const FEEDS: readonly Feed[] = ['lobby', 'showroom', 'restaurant', 'market', 'warehouse', 'tills', 'staff', 'outside'];

// ---------------------------------------------------------------- ceiling luminaires

export interface Strip {
  /** Centre. */
  x: number;
  y: number;
  z: number;
  /** Runs east-west or north-south. */
  along: 'x' | 'z';
  length: number;
  width: number;
  feed: Feed;
  /** Relative brightness; 1 is a warehouse high-bay. */
  power: number;
  /** Order the relays close in, 0..1, so a hall comes on in rows. */
  order: number;
}

const strips: Strip[] = [];
/** A dashed line of luminaires from a to b. */
function row(along: 'x' | 'z', a: number, b: number, across: number, y: number, feed: Feed, power: number, pitch: number, length: number, width = 0.16, order = 0.5): void {
  const n = Math.max(1, Math.round((b - a) / pitch));
  for (let i = 0; i < n; i++) {
    const at = a + ((b - a) * (i + 0.5)) / n;
    strips.push({ x: along === 'x' ? at : across, y, z: along === 'x' ? across : at, along, length, width, feed, power, order });
  }
}
/** Above the racks and below the trusses. */
export const HIGH_BAY = 8.95;
/** One row over every aisle, and one outside each end rack. */
export const BAY_ROWS: readonly number[] = Array.from({ length: 7 }, (_, i) => AISLE_Z[0] + (i - 0.5) * 4.7);
BAY_ROWS.forEach((z, i) => row('x', AISLE_X.x0 - 1.4, AISLE_X.x1 + 1.4, z, HIGH_BAY, 'warehouse', 1, 4.2, 3.3, 0.18, 0.08 + 0.12 * (6 - i)));
row('z', -17, 11.4, 2.6, HIGH_BAY, 'warehouse', 0.95, 4.3, 3.3, 0.18, 0);
row('x', 8, 52, -21.6, HIGH_BAY, 'warehouse', 0.85, 4.4, 3.3, 0.18, 0.92);
row('x', 8, 52, -26.6, HIGH_BAY, 'warehouse', 0.9, 4.4, 3.3, 0.18, 1);
row('z', -16, 11, 50.4, HIGH_BAY, 'warehouse', 0.7, 4.6, 3.3, 0.18, 0.95);
row('x', 5, 41, 16.2, HIGH_BAY, 'tills', 0.95, 4.2, 3.3, 0.18, 0.2);
row('x', 5, 41, 23.4, HIGH_BAY, 'tills', 1, 4.2, 3.3, 0.18, 0.5);
row('x', -2, 52, 30.4, HIGH_BAY, 'tills', 0.7, 4.8, 3.3, 0.18, 0.8);
// The market hall sits under a slab, so its light is lower, warmer and nearer.
for (const z of [-12.4, -7.4, -2.4, 2.6, 7.4]) row('x', -36, -6, z, SLAB_UNDER - 0.12, 'market', 0.3, 6, 2.2, 0.12, 0.5 + z * 0.02);
row('x', -27, -5, 20.6, SLAB_UNDER - 0.86, 'market', 0.26, 5.6, 2, 0.12, 0.9);
row('x', -27, -5, 30.6, SLAB_UNDER - 0.86, 'market', 0.24, 5.6, 2, 0.12, 1);
// Upstairs is lit by lamps you can buy. These only keep the corners honest.
for (const z of [-12, -5.4, 1.2, 7.6]) row('x', -36, -14.4, z, UPPER_Y + 3.36, 'showroom', 0.16, 6.2, 1.8, 0.1, 0.5);
row('x', -12, -5, -8.4, UPPER_Y + 3.36, 'showroom', 0.2, 4, 1.8, 0.1, 0.6);
// Staff rooms, office and the working side of the kitchen: plain panels, one of which hums.
for (const z of [-31.4, -28, -24.4, -20.4, -16.8]) row('x', -25, -5, z, 2.93, 'staff', 0.34, 4.8, 1.2, 0.3, 0.5);
row('x', -16, -5, -21, UPPER_Y + 2.74, 'staff', 0.3, 5, 1.2, 0.3, 0.5);
row('x', -26.6, -16, 18.4, UPPER_Y + 3.1, 'restaurant', 0.3, 4.6, 1.2, 0.3, 0.3);
export const STRIPS: readonly Strip[] = strips;

// ---------------------------------------------------------------- lamps

export type LampShape = 'pendant' | 'dome' | 'globe' | 'paper' | 'spot' | 'floor' | 'desk' | 'street' | 'bare' | 'none';

export interface Lamp {
  x: number;
  y: number;
  z: number;
  level: Level;
  feed: Feed;
  color: number;
  power: number;
  range: number;
  /** Aim point for spots; undefined shines all round. */
  aim?: readonly [number, number, number];
  /** Cosine of the outer angle. */
  cone?: number;
  /** Light stays inside this box, because walls are walls. */
  room: Rect;
  shape: LampShape;
  tint?: number;
  /** Of the paper ones: some are small moons, some are not. */
  size?: number;
  /** A table top just below the flame: next to nothing gets under it. Absolute height. */
  under?: number;
}

const WARM = 0xffdcb0;
const SOFT = 0xffe2bd;
const NEUTRAL = 0xfff0dc;
const AMBER = 0xffb347;

/** The box of air a lamp can actually reach: out to the first proper wall each way. */
function roomAround(level: Level, x: number, z: number, reach: number): Rect {
  const q = { x0: x - reach, z0: z - reach, x1: x + reach, z1: z + reach };
  for (const w of WALLS) {
    if (w.level !== level || w.h < 2 || w.finish === 'rail' || w.finish === 'glass') continue;
    const [cx, cz] = [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2];
    if (w.x1 - w.x0 > w.z1 - w.z0) {
      if (x < w.x0 - 0.3 || x > w.x1 + 0.3) continue;
      if (cz < z) q.z0 = Math.max(q.z0, cz);
      else q.z1 = Math.min(q.z1, cz);
    } else {
      if (z < w.z0 - 0.3 || z > w.z1 + 0.3) continue;
      if (cx < x) q.x0 = Math.max(q.x0, cx);
      else q.x1 = Math.min(q.x1, cx);
    }
  }
  return q;
}

const FEED_OF: Partial<Record<string, Feed>> = {
  RESTAURANT: 'restaurant', LANDING: 'showroom', ENTRANCE: 'lobby', PASSAGE: 'market', RETURNS: 'market', MARKET_HALL: 'market', OFFICE: 'staff', STAFF_ROOM: 'staff', CROSSING: 'warehouse', BAY_1: 'warehouse',
  EXIT_HALL: 'tills', BISTRO: 'tills', CHECKOUTS: 'tills', RECEIVING: 'warehouse', STAGING: 'warehouse', QUARANTINE: 'warehouse',
};
const feedAt = (x: number, z: number, level: Level): Feed => FEED_OF[zoneAt(x, z, level) ?? ''] ?? (level === 1 ? 'showroom' : x < -4 ? 'market' : 'warehouse');

const out: Lamp[] = [];
interface Extra {
  shape?: LampShape;
  color?: number;
  range?: number;
  tint?: number;
  cone?: number;
  feed?: Feed;
  under?: number;
  size?: number;
}
/** `y` is above that storey's own floor. */
function hang(level: Level, x: number, z: number, y: number, power: number, o: Extra = {}): void {
  const range = o.range ?? 4.6;
  // The model home is seven metres by four with the ceiling down. What suits a department would cook it.
  const small = zoneAt(x, z, level) === 'HOME_28' ? 0.42 : 1;
  out.push({ x, y: floorOf(level) + y, z, level, feed: o.feed ?? feedAt(x, z, level), color: o.color ?? WARM, power: power * small, range, under: o.under === undefined ? undefined : floorOf(level) + o.under, room: roomAround(level, x, z, range), shape: o.shape ?? 'dome', tint: o.tint ?? 0xf3ece0, size: o.size });
}
/** In a stairwell a lamp belongs to both storeys. `y` is from the ground. */
function between(x: number, z: number, y: number, power: number, o: Extra): void {
  hang(1, x, z, y - UPPER_Y, power, o);
  hang(0, x, z, y, power, { ...o, shape: 'none' });
}
function spot(level: Level, x: number, z: number, y: number, aim: readonly [number, number, number], power: number, o: Extra = {}): void {
  const range = o.range ?? 7;
  const base = floorOf(level);
  out.push({ x, y: base + y, z, level, feed: o.feed ?? feedAt(x, z, level), color: o.color ?? WARM, power, range, aim: [aim[0], base + aim[1], aim[2]], cone: o.cone ?? 0.8, room: roomAround(level, x, z, range), shape: 'spot' });
}

/** A step out from the front of something, and a step along it. */
const front = (it: Furniture, away: number, side = 0): [number, number] => {
  const a = it.rot * (Math.PI / 2);
  return [it.x + Math.sin(a) * away + Math.cos(a) * side, it.z + Math.cos(a) * away - Math.sin(a) * side];
};
const SHADES = [0xf3ece0, 0x3c6656, 0xd8a33c, 0xb5654a, 0x2b5b84] as const;

for (const it of FURNITURE) {
  const { level, x, z, variant: v } = it;
  const shade = SHADES[v % SHADES.length];
  switch (it.kind) {
    case 'sofa3':
    case 'sofaL': {
      const [sx, sz] = front(it, 2.1);
      spot(level, sx, sz, 3.15, [x, 0.55, z], 7.5);
      break;
    }
    case 'bed': {
      const [bx, bz] = front(it, -0.7, it.w / 2 + 0.28);
      hang(level, bx, bz, 1.32, 1.9, { shape: 'globe', tint: 0xfff3df, range: 3.6 });
      const [sx, sz] = front(it, 2.3);
      spot(level, sx, sz, 3.15, [x, 0.5, z], 5.5);
      break;
    }
    case 'diningSet':
      hang(level, x, z, 1.72, 3.3, { shape: v % 2 ? 'paper' : 'dome', tint: v % 2 ? 0xfff3df : shade });
      break;
    case 'smallTable':
      if (v === 2) hang(level, x, z, 1.62, 2.2, { shape: 'paper', tint: 0xfff3df, range: 3.6 });
      break;
    case 'booth':
      hang(level, x, z, 2.05, 2.4, { shape: 'none', color: AMBER, range: 3.8, feed: 'staff' });
      break;
    case 'kidsTable':
      hang(level, x, z, 1.6, 2.4, { shape: 'dome', tint: 0xd8a33c, range: 3.8 });
      break;
    case 'island':
      for (const side of [-0.55, 0.55]) hang(level, ...front(it, 0, side), 1.86, 2, { tint: shade, range: 3.8 });
      break;
    case 'kitchen': {
      for (const side of [-it.w / 4, it.w / 4]) hang(level, ...front(it, 0.1, side), 1.42, 0.9, { shape: 'none', range: 2.4 });
      const [sx, sz] = front(it, 1.9);
      spot(level, sx, sz, 3.2, [x, 1.1, z], 6.5);
      break;
    }
    case 'officeDesk': {
      const [dx, dz] = front(it, -0.12, it.w / 2 - 0.28);
      hang(level, dx, dz, 1.12, 1.3, { shape: 'desk', range: 3 });
      break;
    }
    case 'cubeShelf':
    case 'wardrobe':
    case 'mirrorStand':
    case 'toyShelf': {
      if (level === 0) break;
      const [sx, sz] = front(it, 1.8);
      spot(level, sx, sz, 3.15, [x, 1.05, z], 5.4, { range: 6 });
      break;
    }
    case 'tent':
      hang(level, x, z, 0.62, 1, { shape: 'none', range: 2.4 });
      break;
    case 'floorLamp':
      hang(level, x, z, 1.46, 1.9, { shape: 'floor', color: SOFT, range: 3.8 });
      break;
    case 'bistroTable':
    case 'longTable':
    case 'highTable': {
      const n = Math.max(1, Math.round(Math.max(it.w, it.d) / 1.5));
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n - 0.5) * Math.max(it.w, it.d);
        hang(level, it.w >= it.d ? x + t : x, it.w >= it.d ? z : z + t, 1.92, 2.3, { tint: shade, range: 4 });
      }
      break;
    }
    case 'counterLine':
    case 'bistroCounter':
    case 'returnsCounter':
    case 'serviceDesk': {
      const n = Math.max(1, Math.round(it.w / 1.7));
      for (let i = 0; i < n; i++) hang(level, ...front(it, 0.05, ((i + 0.5) / n - 0.5) * it.w), 2.2, 2, { shape: 'pendant', tint: 0x293136, range: 3.9 });
      break;
    }
    case 'lampIsland':
      for (const side of [-1.1, 0, 1.1]) hang(level, ...front(it, 0, side), 1.95, 1.15, { shape: 'none', range: 2.9, under: 0.7 });
      break;
    case 'candleTable':
      hang(level, x, z, 1.05, 0.7, { shape: 'none', color: AMBER, range: 2.4, under: 0.76 });
      break;
    case 'gondola':
    case 'cupWall':
    case 'textileRack':
    case 'plantTable':
      hang(level, ...front(it, 0.2), 2.75, 2.4, { shape: 'dome', tint: it.kind === 'plantTable' ? 0x3c6656 : 0x293136, range: 4.6 });
      break;
    case 'promo': {
      const [sx, sz] = front(it, 1.7);
      spot(level, sx, sz, 3.6, [x, 0.9, z], 6);
      break;
    }
    case 'staffTable':
      hang(level, x, z, 1.8, 2.5, { shape: 'dome', tint: 0xd8a33c, range: 4 });
      break;
    case 'kitchenette':
      hang(level, ...front(it, 0.15), 1.5, 1, { shape: 'none', range: 2.6 });
      break;
    case 'treeBench':
      hang(level, x, z, 3.1, 2.6, { shape: 'none', range: 5.4 });
      break;
    case 'honestyBar':
      for (const side of [-0.8, 0.8]) hang(level, ...front(it, 0, side), 2, 1.9, { tint: 0xd8a33c, range: 3.6 });
      break;
  }
}

// Four dark domes along the landing, so the last look back at the rooms is a warm one.
for (const z of [1.2, 4.9, 8.6, 12.3]) hang(1, -8.4, z, 2.75, 2.7, { tint: 0x293136, range: 5.2 });
// Paper moons over both escalators, each a little higher than the one before. You ride up through them.
for (const [z, y, size] of [[25.2, 3.95, 1.25], [23.3, 5.1, 0.95], [21.4, 5.95, 1.5], [19.6, 7.05, 1.1], [18, 7.5, 0.85]]) between(-35.62, z, y, 2.1 + size, { shape: 'paper', tint: 0xfff3df, range: 5.4, size, feed: 'lobby' });
for (const [x, y, size] of [[-20.9, 3.7, 0.9], [-19.2, 4.75, 1.35], [-17.4, 5.65, 1], [-15.7, 6.75, 1.5], [-14.1, 7.4, 0.9]]) between(x, 12.05, y, 2.1 + size, { shape: 'paper', tint: 0xfff3df, range: 5.4, size, feed: 'market' });
// Nobody should have to feel about for a trolley.
for (const x of [-28.6, -26.5, -24.4]) hang(0, x, 14.9, 3.05, 2.5, { shape: 'dome', tint: 0x3c6656, range: 4.8 });
// One small lamp over each belt, dark when the lane is shut.
for (let lane = 1; lane <= LANE_COUNT; lane++) hang(0, laneX(lane) + LANE.counterDx, LANE.payZ, 2.7, 1.9, { shape: 'pendant', tint: 0x293136, color: SOFT, range: 4, feed: 'tills' });
// Work lights: over the docks, over the staging boxes, over the water.
for (const d of [1, 2, 3]) spot(0, dockX(d), STORE.z0 + 2.4, 5, [dockX(d), 0, STORE.z0 + 6], 10, { color: NEUTRAL, cone: 0.6, range: 10, feed: 'warehouse' });
spot(0, 4.6, -12.2, 5.2, [-1.6, 0.4, -12.2], 9, { color: NEUTRAL, cone: 0.6, range: 11, feed: 'warehouse' });
hang(0, VALVE_AT.x + 0.3, VALVE_AT.z + 0.5, 2.3, 1.7, { shape: 'none', color: NEUTRAL, range: 4.4, feed: 'staff' });
// The lift is a lantern on both floors.
for (const level of [0, 1] as const) hang(level, LIFT_AT.x, LIFT_AT.z, 2.5, 1.5, { shape: 'none', color: SOFT, range: 3.4, feed: 'staff' });
hang(1, LIFT.wait.x, LIFT.wait.z, 2.5, 1.6, { shape: 'globe', tint: 0xfff3df, range: 3.8 });

// ---------------------------------------------------------------- outdoors

const outdoors = (x: number, y: number, z: number, power: number, range: number, shape: LampShape, color = SOFT): void => {
  out.push({ x, y, z, level: 0, feed: 'outside', color, power, range, room: z > 0 ? { x0: -110, z0: STORE.z1, x1: 120, z1: 130 } : { x0: -90, z0: -110, x1: 120, z1: STORE.z0 }, shape });
};
for (const x of [-34.6, -31.2, -0.4, 2]) outdoors(x, 3.6, STORE.z1 + 1.5, 3.4, 7, 'none');
for (const x of [-20, 21]) outdoors(x, 4.4, STORE.z1 + 1.2, 2.2, 6.5, 'none', AMBER);
for (const d of [1, 2, 3]) outdoors(dockX(d), 5, STORE.z0 - 1, 3.4, 8, 'none', AMBER);
export const STREET_LAMPS: readonly (readonly [number, number])[] = [
  [-30, 58], [-8, 58], [14, 58], [36, 58], [-19, 81.6], [3, 81.6], [25, 81.6], [47, 81.6], [-28, 42.6], [8.6, 42.6], [30, 42.6], [8, -47], [44, -47],
];
for (const [x, z] of STREET_LAMPS) outdoors(x, 6.2, z, 15, 17, 'street');

export const LAMPS: readonly Lamp[] = out;
