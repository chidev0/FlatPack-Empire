/**
 * Shared movement for shoppers and staff: along the floor, up the escalator,
 * down the stairs, and into a lift with five strangers.
 */
import { inRect, sameFloor, type Rect } from './geometry.ts';
import { dockX, floorOf, levelAt, LIFT, LIFT_AT, TRAILER, UPPER_Y, type Level } from './layout.ts';
import { BY_LIFT, ESCALATOR, layPath, NOWHERE, ON_FOOT, routeBetween, routeFrom, segmentHits, STAIRS, type Mode } from './nav.ts';
import { POIS, type Poi } from './pois.ts';
import type { Lift, SimState, Walker } from './types.ts';

/** Metres a minute, however late you are. */
export const ESCALATOR_PACE = 1.15;
/** Taking the escalator steps two at a time is frowned upon and effective. */
const ON_THE_STEPS = 0.35;
const STAIR_PACE = 0.5;

/** Move along the path for one minute. Returns true once the walker has arrived. */
export function step(w: Walker, distance: number): boolean {
  const path = w.path;
  let left = 1;
  while (w.at < path.length) {
    const via = path[w.at + 3];
    if (via === BY_LIFT) {
      // The cabin does the rest; `tickLift` lets us in and out.
      if (w.ride === 0) w.ride = 1;
      return false;
    }
    const dx = path[w.at] - w.x;
    const dy = path[w.at + 1] - w.y;
    const dz = path[w.at + 2] - w.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const pace = via === ESCALATOR ? ESCALATOR_PACE + (w.hurry ? distance * ON_THE_STEPS : 0) : via === STAIRS ? distance * STAIR_PACE : distance;
    if (d > 1e-6) w.yaw = Math.atan2(dx, dz);
    const go = pace * left;
    if (d > go) {
      const t = go / d;
      w.x += dx * t;
      w.y += dy * t;
      w.z += dz * t;
      return false;
    }
    w.x = path[w.at];
    w.y = path[w.at + 1];
    w.z = path[w.at + 2];
    w.at += 4;
    left -= pace > 0 ? d / pace : left;
    // Leave the corner where the renderer can find it, so nobody is drawn cutting through the shelf.
    if (w.at < path.length) w.trail.push(w.x, w.y, w.z);
  }
  return true;
}

/** Called once per tick before anybody moves. */
export function settle(w: Walker): void {
  w.px = w.x;
  w.py = w.y;
  w.pz = w.z;
  if (w.trail.length > 0) w.trail.length = 0;
}

export const levelOf = (w: Walker): Level => levelAt(w.y);

/** Set off for a place. False when there is no way there; the walker stays put and somebody has to think of something. */
export function sendTo(w: Walker, to: Poi, mode: Mode = ON_FOOT, shut = NOWHERE): boolean {
  // Half way up an escalator the only way is up: finish the flight, then turn round.
  const rest = midFlight(w);
  const here = POIS[w.place];
  let route;
  if (rest > 0) {
    const end = w.at + rest - 4;
    const [ex, ey, ez] = [w.path[end], w.path[end + 1], w.path[end + 2]];
    route = routeFrom(levelAt(ey), ex, ez, to, mode, shut);
    if (!route) return false;
    w.path = [...w.path.slice(w.at, w.at + rest), ...layPath(route, w.lean)];
  } else if (w.z < TRAILER.z0 + 0.3 && w.y < 0.5 && w.x > 12) {
    // Out of the trailer the way you went in: there is only the one end.
    const x = dockX(w.x < 19 ? 1 : w.x < 29 ? 2 : 3);
    const z = TRAILER.z0 + 1.2;
    route = routeFrom(0, x, z, to, mode, shut);
    if (!route) return false;
    w.path = [x, 0, z, 0, ...layPath(route, w.lean)];
  } else {
    const settled = w.at >= w.path.length && here !== undefined && Math.abs(here.x - w.x) + Math.abs(here.z - w.z) + Math.abs(here.y - w.y) < 0.05;
    route = settled ? routeBetween(here, to, mode, shut) : routeFrom(levelOf(w), w.x, w.z, to, mode, shut);
    if (!route) return false;
    w.path = layPath(route, w.lean);
  }
  w.at = 0;
  w.place = to.index;
  return true;
}

/** How many path numbers it takes to get off the flight or out of the lift we are on. */
function midFlight(w: Walker): number {
  if (w.at >= w.path.length) return 0;
  if (w.ride === 2) return 4;
  w.ride = 0;
  const flat = Math.abs(w.y - floorOf(levelOf(w))) < 1e-6;
  return flat ? 0 : 4;
}

/** Does the rest of the walk go through here? */
export function walksThrough(w: Walker, area: Rect, level: Level): boolean {
  let [x, y, z] = [w.x, w.y, w.z];
  for (let i = w.at; i < w.path.length; i += 4) {
    const [nx, ny, nz] = [w.path[i], w.path[i + 1], w.path[i + 2]];
    if ((levelAt(y) === level || levelAt(ny) === level) && segmentHits(x, z, nx, nz, area, 0)) return true;
    [x, y, z] = [nx, ny, nz];
  }
  return false;
}

/** Straight shuffle to a nearby spot on the same floor, used for closing gaps in a queue. */
export function shuffleTo(w: Walker, to: Poi, x = to.x, z = to.z): void {
  w.path = [x, w.y, z, 0];
  w.at = 0;
  w.place = to.index;
}

export function placeAt(w: Walker, at: Poi): void {
  w.x = w.px = at.x;
  w.y = w.py = at.y;
  w.z = w.pz = at.z;
  w.yaw = at.face;
  w.path = [];
  w.trail = [];
  w.at = 0;
  w.ride = 0;
  w.place = at.index;
}

/** A walker with nowhere to be. */
export const newWalker = (lean: number): Walker => ({
  x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, yaw: 0, path: [], trail: [], at: 0, lean, place: 0, ride: 0, hurry: false,
});

/** Close enough to talk, bump into or smell the coffee: on this floor, not the one above. */
export const within = (a: { x: number; y: number; z: number }, x: number, y: number, z: number, reach: number): boolean =>
  sameFloor(a.y, y) && Math.hypot(a.x - x, a.z - z) < reach;

/** Inside a zone, on its own storey. */
export const inZone = (w: Walker, zone: { rect: Rect; level: Level }): boolean => levelOf(w) === zone.level && inRect(zone.rect, w.x, w.z);

// ---------------------------------------------------------------- the lift

/** Where each passenger stands: backs to the glass, eyes on the floor numbers. */
const STANDS: readonly (readonly [number, number])[] = [[0.75, 0.6], [0.75, -0.6], [0.05, 0.75], [0.05, -0.75], [0.75, 0], [-0.35, 0]];

export const newLift = (): Lift => ({ y: 0, py: 0, open: 1, popen: 1, dwell: 0, calls: [false, false], aboard: [] });

/** Where the cabin is standing, or -1 between floors. */
export const liftLevel = (lift: Lift): Level | -1 => (lift.y < 0.01 ? 0 : lift.y > UPPER_Y - 0.01 ? 1 : -1);

/** Ask for the lift, by body or by button. */
export const callLift = (lift: Lift, level: Level): void => {
  if (liftLevel(lift) !== level || lift.open < 1) lift.calls[level] = true;
};

/** One minute in the life of a lift: arrive, let out, let in, close, go. */
export function tickLift(state: SimState, everyone: Iterable<Walker & { id: number | string }>): void {
  const lift = state.lift;
  lift.py = lift.y;
  lift.popen = lift.open;
  const waiting: (Walker & { id: number | string })[] = [];
  const riding: (Walker & { id: number | string })[] = [];
  for (const w of everyone) {
    if (w.ride === 1) {
      if (w.at >= w.path.length || w.path[w.at + 3] !== BY_LIFT) w.ride = 0;
      else {
        waiting.push(w);
        callLift(lift, levelOf(w));
      }
    } else if (w.ride === 2) riding.push(w);
  }
  const level = liftLevel(lift);
  if (level >= 0 && lift.dwell > 0) {
    if (lift.open < 1) lift.open = 1;
    else {
      for (const w of riding) {
        if (levelAt(w.path[w.at + 1]) !== level) continue;
        // Out, and past whoever is trying to get in first.
        w.trail.push(LIFT.doorX - 0.3, floorOf(level), LIFT.doorZ);
        [w.x, w.y, w.z] = [w.path[w.at], w.path[w.at + 1], w.path[w.at + 2]];
        w.yaw = -Math.PI / 2;
        w.at += 4;
        w.ride = 0;
        lift.aboard = lift.aboard.filter((id) => id !== w.id);
      }
      for (const w of waiting) {
        if (lift.aboard.length >= LIFT.room || levelOf(w) !== level) continue;
        const slot = STANDS[lift.aboard.length];
        lift.aboard.push(w.id);
        w.trail.push(LIFT.doorX - 0.2, floorOf(level), LIFT.doorZ);
        w.x = LIFT_AT.x + slot[0];
        w.z = LIFT_AT.z + slot[1];
        w.y = floorOf(level);
        w.yaw = -Math.PI / 2;
        w.ride = 2;
        lift.dwell = Math.max(lift.dwell, 2);
      }
      if (level !== -1) lift.calls[level] = false;
      lift.dwell--;
    }
    return;
  }
  // Doors shut. Is anybody going anywhere?
  const other = level >= 0 ? ((1 - level) as Level) : null;
  if (level >= 0) {
    if (waiting.some((w) => levelOf(w) === level) && lift.aboard.length < LIFT.room) {
      lift.dwell = 2;
      lift.open = 1;
      return;
    }
    const wanted = other !== null && (lift.calls[other] || riding.some((w) => levelAt(w.path[w.at + 1]) === other));
    if (!wanted) {
      lift.open = 1;
      return;
    }
    if (lift.open > 0) {
      lift.open = 0;
      return;
    }
    lift.y += other === 1 ? UPPER_Y / 2 : -UPPER_Y / 2;
    lift.going = other as Level;
  } else {
    lift.y = lift.going === 1 ? UPPER_Y : 0;
    lift.dwell = 2;
  }
  for (const w of riding) w.y = lift.y;
}
