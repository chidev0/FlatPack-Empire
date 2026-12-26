/** Things in the store you can point at, from the floor or from above. */
import type { Vector3 } from 'three';
import type { Crowd } from '../render/crowd.ts';
import { DISPLAY_SIZE, displayRect } from '../sim/display.ts';
import { flooding } from '../sim/incidents.ts';
import { SWITCHES } from '../sim/hands.ts';
import { BAY1, BAY2, DOORS, inRect, LANE, LANE_COUNT, laneX, LIFT, type Level, RACKS, rackRect, type Rect, STORE, UPPER_Y, VALVE_AT, ZONES, type ZoneId, zoneAt } from '../sim/layout.ts';
import type { Circuit, SimState } from '../sim/types.ts';

export type Target =
  | { kind: 'staff'; id: string }
  | { kind: 'shopper'; id: number }
  | { kind: 'rack'; zone: ZoneId }
  | { kind: 'lane'; id: number }
  | { kind: 'dock'; id: 1 | 2 | 3 }
  | { kind: 'zone'; zone: ZoneId }
  | { kind: 'desk' }
  | { kind: 'valve' }
  | { kind: 'spill'; id: number }
  | { kind: 'switch'; id: Circuit }
  /** The lift, and the floor you want it on. */
  | { kind: 'lift'; id: Level; aboard: boolean };

const nameOf = (t: Target): string => (t.kind === 'rack' || t.kind === 'zone' ? t.zone : 'id' in t ? String(t.id) : '');
export const same = (a: Target | null, b: Target | null): boolean => a === b || (a !== null && b !== null && a.kind === b.kind && nameOf(a) === nameOf(b));

/** Outer box of an aisle or a bay, both racks of a bay together. */
export function rackBox(zone: ZoneId): Rect & { h: number } {
  if (zone === 'BAY_1') return { x0: BAY1.backX - 0.65, x1: BAY1.frontX + 0.65, z0: BAY1.z0, z1: BAY1.z1, h: 6.6 };
  if (zone === 'BAY_2') return { x0: BAY2.x0, x1: BAY2.x1, z0: BAY2.z - 0.65, z1: BAY2.z + 0.65, h: 6.6 };
  const k = RACKS.find((r) => r.zone === zone);
  return k ? { ...rackRect(k), h: 6.6 } : { ...ZONES[zone].rect, h: 0 };
}

/** Where a card or a badge about this thing should hang. */
export function anchorOf(t: Target, s: SimState, crowd: Crowd): { x: number; y: number; z: number } | null {
  switch (t.kind) {
    case 'staff':
    case 'shopper': {
      const f = crowd.figures.get(t.kind === 'staff' ? t.id : `s${t.id}`);
      return f ? { x: f.x + f.dx, y: f.y + 1.85, z: f.z + f.dz } : null;
    }
    case 'rack': {
      const b = rackBox(t.zone);
      return { x: b.x1, y: 5.2, z: b.z1 };
    }
    case 'lane':
      return { x: laneX(t.id) + LANE.counterDx, y: 3.4, z: LANE.counterZ0 };
    case 'dock':
      return { x: DOORS.dock[t.id - 1].x + 1.9, y: 4, z: STORE.z0 };
    case 'zone': {
      const { rect: r, level } = ZONES[t.zone];
      return { x: (r.x0 + r.x1) / 2, y: 1.5 + level * UPPER_Y, z: (r.z0 + r.z1) / 2 };
    }
    case 'desk':
      return { x: s.display.x, y: 1.5, z: s.display.z };
    case 'valve':
      return { ...VALVE_AT };
    case 'spill': {
      const p = s.spills.find((q) => q.id === t.id);
      return p ? { x: p.x, y: 0.6, z: p.z } : null;
    }
    case 'switch': {
      const q = SWITCHES.find((k) => k.circuit === t.id);
      return q ? { x: q.x, y: q.y, z: q.z } : null;
    }
    case 'lift':
      return { x: LIFT.doorX, y: t.id * UPPER_Y + 1.6, z: LIFT.doorZ };
  }
}

/** Distance along a ray to an upright box, or Infinity. */
function hitBox(o: Vector3, d: Vector3, r: Rect, y0: number, y1: number): number {
  let near = 0;
  let far = Infinity;
  for (const [p, v, lo, hi] of [[o.x, d.x, r.x0, r.x1], [o.y, d.y, y0, y1], [o.z, d.z, r.z0, r.z1]] as const) {
    if (Math.abs(v) < 1e-7) {
      if (p < lo || p > hi) return Infinity;
      continue;
    }
    const [a, b] = v > 0 ? [(lo - p) / v, (hi - p) / v] : [(hi - p) / v, (lo - p) / v];
    near = Math.max(near, a);
    far = Math.min(far, b);
    if (near > far) return Infinity;
  }
  return near;
}

const TILL_BOX = (id: number): Rect => ({ x0: laneX(id) + LANE.counterDx - 0.6, x1: laneX(id) + LANE.counterDx + 0.6, z0: LANE.counterZ0, z1: LANE.counterZ1 });
const DOCK_BOX = (id: number): Rect => ({ x0: DOORS.dock[id - 1].x - 1.85, x1: DOORS.dock[id - 1].x + 1.85, z0: STORE.z0 - 0.2, z1: STORE.z0 + 0.5 });
const RACK_ZONES: readonly ZoneId[] = ['AISLE_01', 'AISLE_02', 'AISLE_03', 'AISLE_04', 'AISLE_05', 'AISLE_06', 'BAY_1', 'BAY_2'];

/** What the person on the floor is looking at and close enough to do something about. Without a crowd, people do not count. */
export function pointFromFloor(o: Vector3, d: Vector3, s: SimState, crowd: Crowd | null, inLift = false): Target | null {
  let best: Target | null = null;
  let at = Infinity;
  const offer = (t: Target, distance: number, reach: number): void => {
    if (distance > reach || distance >= at) return;
    best = t;
    at = distance;
  };
  // Small things first: a wheel or a puddle is easy to miss, so they get a generous target.
  const toward = (x: number, y: number, z: number, reach: number, spread: number): number => {
    const [dx, dy, dz] = [x - o.x, y - o.y, z - o.z];
    const l = Math.hypot(dx, dy, dz);
    return l < reach && (dx * d.x + dy * d.y + dz * d.z) / l > spread ? l * 0.55 : Infinity;
  };
  if (flooding(s) && !s.flood?.isolated) offer({ kind: 'valve' }, toward(VALVE_AT.x, VALVE_AT.y, VALVE_AT.z, 2.7, 0.8), 3);
  const here: Level = o.y > UPPER_Y ? 1 : 0;
  if (inLift) return { kind: 'lift', id: here ? 0 : 1, aboard: true };
  if (here === 0) for (const p of s.spills) if (!p.cleaned) offer({ kind: 'spill', id: p.id }, toward(p.x, 0.1, p.z, 3.1, 0.78), 3);
  for (const q of SWITCHES) if (q.level === here) offer({ kind: 'switch', id: q.circuit }, toward(q.x, q.y, q.z, 2.6, 0.9), 3);
  if (Math.abs(s.lift.y - here * UPPER_Y) > 0.1) offer({ kind: 'lift', id: here, aboard: false }, toward(LIFT.doorX, here * UPPER_Y + 1.2, LIFT.doorZ + 0.5, 2.8, 0.8), 3);

  const who = crowd?.pick(o, d, 5.2, 0.42);
  if (who) offer(who.staff ? { kind: 'staff', id: who.staff.id } : { kind: 'shopper', id: who.shopper?.id ?? 0 }, Math.hypot(who.x + who.dx - o.x, who.z + who.dz - o.z) - 0.3, 5.2);
  if (here === 1) return best;
  offer({ kind: 'desk' }, hitBox(o, d, displayRect(s.display), 0, DISPLAY_SIZE.h), 3.4);
  for (let id = 1; id <= LANE_COUNT; id++) offer({ kind: 'lane', id }, hitBox(o, d, TILL_BOX(id), 0, 1.25), 3.4);
  for (const { id } of DOORS.dock) offer({ kind: 'dock', id }, hitBox(o, d, DOCK_BOX(id), 0, 4.2), 7.5);
  for (const zone of RACK_ZONES) offer({ kind: 'rack', zone }, hitBox(o, d, rackBox(zone), 0, 6.6), 4.2);
  return best;
}

/** What is under the pointer on the tablet. People are small from up there, so they get a little extra room. */
export function pointFromAbove(o: Vector3, d: Vector3, s: SimState, crowd: Crowd, storey: Level): { target: Target | null; x: number; z: number } {
  const t = d.y < -1e-4 ? (storey * UPPER_Y - o.y) / d.y : 0;
  const [x, z] = [o.x + d.x * t, o.z + d.z * t];
  const who = crowd.pick(o, d, t + 2, 0.62, storey);
  if (who) return { target: who.staff ? { kind: 'staff', id: who.staff.id } : { kind: 'shopper', id: who.shopper?.id ?? 0 }, x, z };
  let best: Target | null = null;
  let at = t;
  const offer = (target: Target, distance: number): void => {
    if (distance >= at) return;
    best = target;
    at = distance;
  };
  if (storey === 1 && inRect({ x0: STORE.x0, x1: -4, z0: STORE.z0, z1: STORE.z1 }, x, z)) {
    const room = zoneAt(x, z, 1);
    return { target: room ? { kind: 'zone', zone: room } : null, x, z };
  }
  for (const zone of RACK_ZONES) offer({ kind: 'rack', zone }, hitBox(o, d, rackBox(zone), 0, 6));
  for (let id = 1; id <= LANE_COUNT; id++) {
    offer({ kind: 'lane', id }, hitBox(o, d, TILL_BOX(id), 0, 1.3));
    offer({ kind: 'lane', id }, hitBox(o, d, { x0: laneX(id) + 0.7, x1: laneX(id) + 2, z0: LANE.counterZ0 - 0.3, z1: LANE.counterZ0 + 0.5 }, 1.3, 3.8));
  }
  for (const dock of DOORS.dock) {
    offer({ kind: 'dock', id: dock.id }, hitBox(o, d, DOCK_BOX(dock.id), 0, 4.3));
    if (s.trucks.some((v) => v.dock === dock.id && (v.status === 'DOCKED' || v.status === 'EMPTY'))) offer({ kind: 'dock', id: dock.id }, hitBox(o, d, { x0: dock.x - 1.4, x1: dock.x + 1.4, z0: STORE.z0 - 18, z1: STORE.z0 }, 0, 3.9));
  }
  offer({ kind: 'desk' }, hitBox(o, d, displayRect(s.display), 0, DISPLAY_SIZE.h));
  if (best) return { target: best, x, z };
  for (const p of s.spills) if (!p.cleaned && Math.hypot(p.x - x, p.z - z) < 1.6) return { target: { kind: 'spill', id: p.id }, x, z };
  const zone = inRect(STORE, x, z) || z < 40 ? zoneAt(x, z) : null;
  if (!zone) return { target: null, x, z };
  const dock = /^DOCK_(\d)$/.exec(zone);
  return { target: dock ? { kind: 'dock', id: Number(dock[1]) as 1 | 2 | 3 } : RACK_ZONES.includes(zone) ? { kind: 'rack', zone } : { kind: 'zone', zone }, x, z };
}
