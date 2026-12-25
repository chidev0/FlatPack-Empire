/**
 * The movable feature desk (design bible, section 5).
 *
 * One object, two honest consequences: where it stands and which way it faces
 * decide how many passers-by stop to look, and how much room the stock trolley
 * has at the Bay 1 turn. The player can see both, and argue about them.
 */
import { footprint, OBSTACLES } from './furniture.ts';
import { inRect, type Rect } from './geometry.ts';
import { BAY1, DOORS, OVERFLOW } from './layout.ts';
import type { Display, SimState, Walker } from './types.ts';

export const DISPLAY_SIZE = { w: 1.5, d: 1.25, h: 1.3 } as const;
export const DISPLAY_GRID = 0.5;

/** The rack corner the trolley has to swing around: the only way in behind Bay 1. */
export const TURN = { x: BAY1.frontX + 0.65, z: BAY1.z1 } as const;
export const TROLLEY_NEEDS = 2.1;
/** Clear width people must always have through the portal and past the desk. */
export const EXIT_WIDTH = 1.4;

/** The crossing: every customer comes through here, and so does every pallet of birch. */
export const FLOOR: Rect = { x0: -3.6, z0: -6.3, x1: 8, z1: 11.4 };
const PORTAL_CLEAR: Rect = { x0: -4, z0: DOORS.portal.z0 - 0.2, x1: -1.4, z1: DOORS.portal.z1 + 0.2 };
/** Where people look as they come out of the portal: straight at the birch. */
const EYE = { x: 1.6, z: -5.2 } as const;

/** Two repeatable starting layouts, so the same flood can be replayed with one thing changed. */
export const LAYOUTS = {
  aisle: { label: 'Desk at the corner', x: 1.9, z: -4.75, rot: 3 },
  tucked: { label: 'Desk tucked in', x: 5, z: -1.5, rot: 3 },
} as const satisfies Record<string, { label: string; x: number; z: number; rot: Display['rot'] }>;
export type LayoutId = keyof typeof LAYOUTS;

export const displayRect = (d: Pick<Display, 'x' | 'z' | 'rot'>): Rect =>
  footprint({ ...d, w: DISPLAY_SIZE.w, d: DISPLAY_SIZE.d });

/** Metres between the rack corner and the desk. */
export function turnGap(d: Pick<Display, 'x' | 'z' | 'rot'>): number {
  const box = displayRect(d);
  const dx = Math.max(box.x0 - TURN.x, 0, TURN.x - box.x1);
  const dz = Math.max(box.z0 - TURN.z, 0, TURN.z - box.z1);
  return Math.hypot(dx, dz);
}

export const turnBlocked = (d: Pick<Display, 'x' | 'z' | 'rot'>): boolean => turnGap(d) < TROLLEY_NEEDS;

/**
 * How well the desk catches people coming out of the portal, 0..1. Facing them
 * matters most, then how close it stands to where they are already looking.
 */
export function displayAppeal(d: Pick<Display, 'x' | 'z' | 'rot'>): number {
  const facing = d.rot === 3 ? 1 : d.rot === 0 ? 0.6 : d.rot === 2 ? 0.35 : 0.15;
  const seen = Math.max(0, 1 - Math.hypot(d.x - EYE.x, d.z - EYE.z) / 7.5);
  return Math.min(1, 0.2 + 0.5 * facing + 0.3 * seen);
}

export interface Placement {
  legal: boolean;
  reason: string;
  gap: number;
  blocksTrolley: boolean;
  appeal: number;
}

/** Can the desk go here? Escape routes are never negotiable. */
export function checkPlacement(d: Pick<Display, 'x' | 'z' | 'rot'>): Placement {
  const box = displayRect(d);
  const gap = turnGap(d);
  const base = { gap, blocksTrolley: gap < TROLLEY_NEEDS, appeal: displayAppeal(d) };
  const no = (reason: string): Placement => ({ legal: false, reason, ...base });

  if (box.x0 < FLOOR.x0 || box.x1 > FLOOR.x1 || box.z0 < FLOOR.z0 || box.z1 > FLOOR.z1) return no('Outside the crossing');
  if (box.x0 < PORTAL_CLEAR.x1 && box.z0 < PORTAL_CLEAR.z1 && box.z1 > PORTAL_CLEAR.z0) return no('Blocks the way in');
  for (const o of OBSTACLES) {
    if (o.level === 0 && box.x0 < o.x1 && box.x1 > o.x0 && box.z0 < o.z1 && box.z1 > o.z0) return no('Something is already there');
  }
  const west = box.x0 - (box.z1 > 1.4 ? -1.2 : FLOOR.x0);
  const east = 7.2 - box.x1;
  if (Math.max(west, east) < EXIT_WIDTH) return no('Leaves no way past');
  return { legal: true, reason: base.blocksTrolley ? 'Trolley cannot make the turn' : 'Route clear', ...base };
}

// ---------------------------------------------------------------- walking round it

function stepRound(w: Walker, box: Rect, pad: number): void {
  if (!inRect(box, w.x, w.z, pad)) return;
  const west = w.x - (box.x0 - pad);
  const east = box.x1 + pad - w.x;
  const north = w.z - (box.z0 - pad);
  const south = box.z1 + pad - w.z;
  const least = Math.min(west, east, north, south);
  if (least === east) w.x = box.x1 + pad;
  else if (least === west) w.x = box.x0 - pad;
  else if (least === north) w.z = box.z0 - pad;
  else w.z = box.z1 + pad;
}

/** A pallet standing on the crossing takes up this much of somebody's afternoon. */
export const palletRect = (p: { x: number; z: number }): Rect => ({ x0: p.x - 0.6, z0: p.z - 0.5, x1: p.x + 0.6, z1: p.z + 0.5 });

/** The things on the crossing that move, so walkers step around them instead of routing around them. */
export function avoidThings(state: SimState, w: Walker): void {
  if (w.y > 0.5 || w.x < -4 || w.x > 9 || w.z < -16.5 || w.z > 12) return;
  stepRound(w, displayRect(state.display), 0.36);
  if (!state.overflowOpen) return;
  for (const f of state.floor) if (f.area === 'overflow') stepRound(w, palletRect(OVERFLOW[f.slot]), 0.36);
}
