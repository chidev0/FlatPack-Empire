/**
 * Where your feet are. Two floors, five flights, one lift and a car park,
 * answered by two questions: what is under this spot, and is something in it.
 * No renderer in here, so the walk from the restaurant to the docks can be tested.
 */
import { displayRect } from '../sim/display.ts';
import { FURNITURE, obstaclesOn } from '../sim/furniture.ts';
import { type Flight, FLIGHTS, inRect, LIFT, type Level, onUpperFloor, PARKING, type Rect, STORE, TRAILER, dockX, DOORS, treadAt, UPPER_Y } from '../sim/layout.ts';
import type { SimState } from '../sim/types.ts';

export const BODY = 0.27;
/** A stair riser, with some to spare. */
const STEP = 0.62;

/** Everywhere outdoors you may wander: the front, the car park, the loading yard, the staff gate. */
const GROUNDS: readonly Rect[] = [
  { x0: -46, z0: STORE.z1, x1: 60.5, z1: 88 },
  { x0: -46, z0: -34, x1: -26, z1: 88 },
  { x0: 1, z0: -60, x1: 53.6, z1: STORE.z0 },
];

/** The last tread to the slab: a steel plate, a stride long. */
const plateOf = (k: Flight): Rect => {
  const [dx, dz] = [k.head.x - k.foot.x, k.head.z - k.foot.z];
  const l = Math.hypot(dx, dz);
  const [ex, ez] = [k.head.x + (dx / l) * 1.3, k.head.z + (dz / l) * 1.3];
  const w = k.width / 2 + 0.12;
  return dx === 0 ? { x0: k.head.x - w, x1: k.head.x + w, z0: Math.min(k.head.z, ez), z1: Math.max(k.head.z, ez) } : { x0: Math.min(k.head.x, ex), x1: Math.max(k.head.x, ex), z0: k.head.z - w, z1: k.head.z + w };
};
const PLATES = FLIGHTS.map(plateOf);

export const flightUnder = (x: number, z: number, y: number): Flight | null => FLIGHTS.find((k) => Math.abs((treadAt(k, x, z) ?? 99) - y) < STEP * 1.5) ?? null;
export const inCabin = (x: number, z: number): boolean => inRect(LIFT, x, z);

/** Height of the floor under a point for somebody standing at `y`, or null when there is nothing to stand on. */
export function floorUnder(x: number, z: number, y: number, liftY: number): number | null {
  const flight = flightUnder(x, z, y);
  if (flight) return treadAt(flight, x, z);
  if (inCabin(x, z)) return Math.abs(liftY - y) < STEP ? liftY : null;
  if (y > UPPER_Y / 2) return onUpperFloor(x, z) || PLATES.some((p) => inRect(p, x, z)) ? UPPER_Y : null;
  return 0;
}

const nearRect = (q: Rect, x: number, z: number, reach: number): boolean => {
  const [dx, dz] = [Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1)];
  return dx * dx + dz * dz < reach * reach;
};

/** Sideways distance from the middle of a flight. */
const offCentre = (k: Flight, x: number, z: number): number => Math.abs(k.head.x === k.foot.x ? x - k.foot.x : z - k.foot.z);

const CHAIRS = FURNITURE.filter((it) => it.kind === 'chair');

export interface Footing {
  liftY: number;
  /** 1 when the doors are open where the cabin stands. */
  liftOpen: number;
}

export function blocked(x: number, z: number, y: number, s: SimState | null, lift: Footing): boolean {
  const level: Level = y > UPPER_Y / 2 ? 1 : 0;
  const ground = floorUnder(x, z, y, lift.liftY);
  if (ground === null || Math.abs(ground - y) > STEP * 1.5) return true;
  const flight = flightUnder(x, z, y);
  if (flight && treadAt(flight, x, z, -0.02) !== null) return offCentre(flight, x, z) > flight.width / 2 - BODY * 0.7;

  if (level === 0 && !inRect(STORE, x, z) && !GROUNDS.some((q) => inRect(q, x, z)) && !inTrailer(x, z, s)) return true;
  for (const o of obstaclesOn(level)) {
    if (!nearRect(o, x, z, BODY)) continue;
    if (o.kind === 'void') continue;
    if (o.kind === 'flight') {
      const k = FLIGHTS.find((f) => o.id === `flight-${f.id}`);
      const end = k && (level === 0 ? k.foot : k.head);
      // Stepping on at the end you are meant to is not walking into it.
      if (k && end && offCentre(k, x, z) <= k.width / 2 - BODY * 0.7 && Math.hypot(end.x - x, end.z - z) < k.width) continue;
      return true;
    }
    return true;
  }
  // The lift doors, when there is no lift behind them or it is about to go.
  if (Math.abs(x - LIFT.doorX) < BODY && Math.abs(z - LIFT.doorZ) < 0.8 && !(lift.liftOpen > 0.7 && Math.abs(lift.liftY - y) < 0.1)) return true;
  for (const c of CHAIRS) if (c.level === level && Math.hypot(c.x - x, c.z - z) < BODY + 0.2) return true;
  if (!s || level === 1) return false;
  if (nearRect(displayRect(s.display), x, z, BODY)) return true;
  if (z < STORE.z0 + 0.6) return atDock(x, z, s);
  if (z > STORE.z1 + 8) {
    for (const c of s.cars) {
      const bay = PARKING[c.bay];
      if (c.phase === 'parked' && bay && Math.abs(bay.x - x) < 0.95 + BODY && Math.abs(bay.z - z) < 2.2 + BODY) return true;
    }
  }
  return false;
}

const docked = (s: SimState | null, x: number): boolean => s !== null && s.trucks.some((t) => (t.status === 'DOCKED' || t.status === 'EMPTY') && Math.abs(x - dockX(t.dock)) < TRAILER.halfWidth - BODY);
const inTrailer = (x: number, z: number, s: SimState | null): boolean => z < TRAILER.z0 + 0.6 && z > TRAILER.z1 + BODY && docked(s, x);

/** Along the north wall it is all doors: shut, open on a trailer, or open on a drop. */
function atDock(x: number, z: number, s: SimState): boolean {
  if (inTrailer(x, z, s)) return false;
  const door = DOORS.dock.find((d) => Math.abs(x - d.x) < DOORS.dockWidth / 2);
  if (!door) return false;
  if (z < STORE.z0 + 0.3 + BODY && z > STORE.z0 - 0.5) return !(s.docksOpen[door.id] && docked(s, x));
  return s.trucks.some((t) => (t.status === 'DOCKED' || t.status === 'EMPTY') && Math.abs(x - dockX(t.dock)) < TRAILER.halfWidth + 0.2 + BODY && z < STORE.z0);
}
