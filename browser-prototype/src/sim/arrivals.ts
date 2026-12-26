/**
 * Getting here and getting home again: cars, line 7, and the pavement.
 *
 * Nobody is conjured at the front door. A shopper is somebody who parked,
 * walked over, wiped their feet, and will eventually have to fit a wardrobe
 * into a small car.
 */
import { BUS_STOP, CART_SHELTERS, PARK, PARKING } from './layout.ts';
import type { Bus, Car, Shopper, SimState, TrolleyPark } from './types.ts';
import { CONFIG } from './config.ts';

/** Metres a minute: slow on the lanes, because of the pedestrians and the speed bumps and the snow. */
const DRIVE = 13;
const REVERSE = 5;
const BUS_PACE = 16;
/** Half a car and half a bus, bumpers included. */
const CAR = { half: 2.3, wide: 0.92 } as const;
const BUS = { half: 5.95 } as const;
/** What people leave between bumpers, in a car park, in the snow. */
const GAP = 1.4;
/** One car behind another, middle to middle. */
const KEEP = 2 * CAR.half + GAP;
/** After this many minutes in the bay with the reversing lights on, the lane lets you out. */
const COURTESY = 2;

// ---------------------------------------------------------------- cars

/** A polyline with its corners taken off, x and z. */
function rounded(points: readonly (readonly [number, number])[], radius: number): number[] {
  const out: number[] = [points[0][0], points[0][1]];
  for (let i = 1; i < points.length - 1; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const [cx, cz] = points[i + 1];
    const inn = Math.hypot(bx - ax, bz - az);
    const outt = Math.hypot(cx - bx, cz - bz);
    const r = Math.min(radius, inn * 0.5, outt * 0.5);
    const [sx, sz] = [bx + ((ax - bx) / inn) * r, bz + ((az - bz) / inn) * r];
    const [ex, ez] = [bx + ((cx - bx) / outt) * r, bz + ((cz - bz) / outt) * r];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const u = 1 - t;
      out.push(u * u * sx + 2 * u * t * bx + t * t * ex, u * u * sz + 2 * u * t * bz + t * t * ez);
    }
  }
  const [lx, lz] = points[points.length - 1];
  out.push(lx, lz);
  return out;
}

const lengthOf = (path: readonly number[]): number => {
  let l = 0;
  for (let i = 2; i < path.length; i += 2) l += Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]);
  return l;
};

export interface Pose {
  x: number;
  z: number;
  yaw: number;
}

/** Metres along a path at each of its corners. A path never changes once it is laid, so this is worked out once. */
const MARKS = new WeakMap<readonly number[], Float64Array>();
function marksOf(path: readonly number[]): Float64Array {
  let m = MARKS.get(path);
  if (!m) {
    m = new Float64Array(path.length / 2);
    for (let i = 2; i < path.length; i += 2) m[i / 2] = m[i / 2 - 1] + Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]);
    MARKS.set(path, m);
  }
  return m;
}

/** Where a car is after `run` metres of its path. Reversing cars look the other way. */
export function carPose(car: Pick<Car, 'path' | 'backs'>, run: number): Pose {
  const p = car.path;
  // Still up the road, behind whoever got here first.
  if (run < 0) return { x: p[0] - run * Math.sign(p[0] - p[2]), z: p[1], yaw: Math.atan2(p[2] - p[0], p[3] - p[1]) };
  const marks = marksOf(p);
  let k = 1;
  const last = marks.length - 1;
  while (k < last && (marks[k] < run || marks[k] - marks[k - 1] < 1e-6)) k++;
  const i = k * 2;
  const dx = p[i] - p[i - 2];
  const dz = p[i + 1] - p[i - 1];
  const t = Math.min(1, (run - marks[k - 1]) / Math.max(1e-6, marks[k] - marks[k - 1]));
  return { x: p[i - 2] + dx * t, z: p[i - 1] + dz * t, yaw: Math.atan2(dx, dz) + (run < car.backs ? Math.PI : 0) };
}

export function freeBay(state: SimState): number {
  const used = new Set<number>();
  for (const c of state.cars) if (c.phase !== 'leaving' || c.run < c.backs + 6) used.add(c.bay);
  const free = PARKING.filter((b) => !used.has(b.id));
  if (free.length === 0) return -1;
  // Close to the door or close to the way out: everybody has a theory.
  const near = (b: (typeof PARKING)[number]): number => Math.min(Math.hypot(b.x + 33, b.z - 36), Math.hypot(b.x - 1, b.z - 36) + 6);
  free.sort((a, b) => near(a) - near(b) || a.id - b.id);
  return free[Math.min(free.length - 1, Math.floor(state.random.next('traffic') ** 1.6 * Math.min(free.length, 34)))].id;
}

export function driveIn(state: SimState, shopper: number, bay: number): Car {
  const b = PARKING[bay];
  const r = PARK.road;
  const path = rounded([[r.from, r.west], [PARK.inX, r.west], [PARK.inX, b.lane], [b.x, b.lane], [b.x, b.z]], 3.4);
  // Two at once: the second one is a little further up the road.
  let run = state.bus.phase === 'coming' ? Math.min(0, r.from - state.bus.x - BUS.half - CAR.half - GAP) : 0;
  for (const c of state.cars) if (c.phase === 'arriving') run = Math.min(run, c.prun - KEEP - GAP);
  const car: Car = { id: ++state.ids.car, look: state.random.int('traffic', 0, 1 << 24), bay, shopper, phase: 'arriving', path, run, prun: run, length: lengthOf(path), backs: 0, held: 0, boot: false, load: [] };
  state.cars.push(car);
  return car;
}

/** Already here when the story starts. */
export function parkNow(car: Car): void {
  car.phase = 'parked';
  car.run = car.prun = car.length;
}

export function driveOff(car: Car): void {
  const b = PARKING[car.bay];
  const r = PARK.road;
  const back: [number, number][] = [[b.x, b.z], [b.x, b.lane], [b.x + SWING, b.lane]];
  const reversing = rounded(back, 3.4);
  const ahead = rounded([[b.x + SWING, b.lane], [PARK.outX, b.lane], [PARK.outX, r.west], [r.to, r.west]], 3.6);
  car.phase = 'leaving';
  car.boot = false;
  car.path = [...reversing, ...ahead.slice(2)];
  car.backs = lengthOf(reversing);
  car.length = lengthOf(car.path);
  car.run = car.prun = car.held = 0;
}

export const carById = (state: SimState, id: number): Car | undefined => (id ? state.cars.find((c) => c.id === id) : undefined);

/**
 * Everything bound for a lane is on one line, running west: up the road, along
 * the lane, and out to the road again. So keeping your distance is a
 * subtraction, and nobody can ever be waiting for somebody who waits for them.
 */
const LANES = PARK.lanes.map((lane) => ({
  into: lengthOf(rounded([[PARK.road.from, PARK.road.west], [PARK.inX, PARK.road.west], [PARK.inX, lane], [PARK.outX, lane]], 3.4)) + PARK.outX,
  out: lengthOf(rounded([[PARK.inX, lane], [PARK.outX, lane], [PARK.outX, PARK.road.west], [PARK.road.to, PARK.road.west]], 3.6)) - PARK.inX,
}));
const laneOf = (c: Car): number => (PARKING[c.bay].lane === PARK.lanes[0] ? 0 : 1);
/** Reversing out ends here, this far up the lane from the bay. */
const SWING = 4.2;

/** How far west of nothing in particular this car is, or was. */
function along(c: Car, run: number): number {
  const b = PARKING[c.bay];
  const l = LANES[laneOf(c)];
  return c.phase === 'arriving' ? Math.max(b.x, l.into - run) : Math.min(b.x + SWING, c.length - run - l.out);
}
const inBay = (c: Car): boolean => c.phase === 'leaving' && c.run === 0;
const backing = (c: Car): boolean => c.phase === 'leaving' && c.run > 0 && c.run < c.backs;
/** Turned in far enough at the start of this minute for the next one to get past behind. */
const turnedIn = (c: Car): boolean => c.phase === 'arriving' && c.length - c.prun < 2.7;

/** The last stretch before the two lanes become one on the way out: whoever is nearer the gate goes first. */
const ZIP = 140;
/** Metres still to go at the line where the car park meets the road. Line 7 does not stop for you. */
const GIVE_WAY = 112.6;

/** Clear road ahead, in metres. */
function room(state: SimState, car: Car, movers: readonly Car[]): number {
  const { bus } = state;
  const lane = laneOf(car);
  const coming = car.phase === 'arriving';
  const bay = PARKING[car.bay].x;
  const at = coming ? LANES[lane].into - car.run : along(car, car.run);
  const left = car.length - car.run;
  let free = Infinity;
  for (const c of movers) {
    if (c === car) continue;
    if (laneOf(c) === lane) {
      const x = along(c, c.run);
      // Let them out, if they have been waiting and we are not in front of them already.
      if (inBay(c) ? c.held <= COURTESY || at < x + KEEP : turnedIn(c)) continue;
      if (x > at || (x === at && c.id > car.id) || (coming && along(c, c.prun) < bay - 3.9)) continue;
      free = Math.min(free, at - x - KEEP);
    } else if (coming) {
      // The road in is shared as far as the first turning.
      if (c.phase === 'arriving' && c.run > car.run && along(c, c.prun) > PARK.inX + (laneOf(c) === 1 ? -3.3 : 13)) free = Math.min(free, c.run - car.run - KEEP);
    } else if (c.phase === 'leaving' && c.run >= c.backs) {
      const theirs = c.length - c.run;
      if (theirs < ZIP && (theirs < left || (theirs === left && c.id < car.id))) free = Math.min(free, Math.max(left - ZIP, left - theirs - KEEP));
    }
  }
  if (bus.phase === 'away') return free;
  const behind = BUS.half + CAR.half + GAP;
  if (coming) {
    const theirs = PARK.road.from - bus.x;
    if (bus.x > PARK.inX - 8 && theirs > car.run) free = Math.min(free, theirs - car.run - behind);
  } else if (bus.phase === 'going') {
    const theirs = bus.x - PARK.road.to;
    if (bus.x > PARK.outX - 12) free = left > GIVE_WAY - 0.01 ? Math.min(free, left - GIVE_WAY) : free;
    else if (theirs < left) free = Math.min(free, left - theirs - behind);
  }
  return free;
}

/** Nobody backs out in front of anybody. */
function mayBack(car: Car, movers: readonly Car[]): boolean {
  const { x } = PARKING[car.bay];
  const lane = laneOf(car);
  for (const c of movers) {
    if (c === car || laneOf(c) !== lane || inBay(c) || turnedIn(c)) continue;
    if (backing(c)) {
      if (Math.abs(PARKING[c.bay].x - x) < 8.6) return false;
      continue;
    }
    const to = along(c, c.run);
    // A hair's breadth, so that whoever has stopped at the line to let us out is not in the way.
    if (to < x + SWING + KEEP - 0.01 ? along(c, c.prun) > x - 3.8 : car.held <= COURTESY && to < x + SWING + KEEP + DRIVE) return false;
  }
  return true;
}

/** Half the width of road a car needs, elbows in. */
const STRIP = CAR.wide + 0.45;
/** Cars and people take turns, three minutes each: somebody waves, somebody nods. */
const carsFirst = (state: SimState, car: Car): boolean => (state.tick + laneOf(car) * 3) % 6 < 3;

/** Somebody is crossing. Somebody is always crossing. */
function people(walkers: readonly Shopper[], car: Car, first: boolean): number {
  let free = Infinity;
  const me = carPose(car, car.run);
  const way = car.phase === 'leaving' && car.run < car.backs ? -1 : 1;
  const [sin, cos] = [Math.sin(me.yaw) * way, Math.cos(me.yaw) * way];
  for (const s of walkers) {
    const dx = s.x - me.x;
    const dz = s.z - me.z;
    if (dx > 18 || dx < -18 || dz > 18 || dz < -18 || s.car === car.id) continue;
    const ahead = dx * sin + dz * cos;
    if (ahead < 1.4 || ahead > 18) continue;
    // Where they are and, when it is their turn, where they would like to be.
    const side = dx * cos - dz * sin;
    let next = side;
    if (!first && s.at < s.path.length) {
      const nx = s.path[s.at] - s.x;
      const nz = s.path[s.at + 2] - s.z;
      next += (nx * cos - nz * sin) * Math.min(1, 2.6 / Math.max(1e-6, Math.hypot(nx, nz)));
    }
    if (Math.min(side, next) > STRIP || Math.max(side, next) < -STRIP) continue;
    free = Math.min(free, Math.max(0, ahead - CAR.half - 1.1));
  }
  return free;
}

/** A strip of road that is taken this minute, seen from the car that has it. */
interface Claim {
  car: number;
  x: number;
  z: number;
  sin: number;
  cos: number;
  from: number;
  to: number;
}
/** Call after the cars have moved and before the people do. */
export function claims(state: SimState): Claim[] {
  const out: Claim[] = [];
  for (const c of state.cars) {
    if (c.phase === 'parked' || c.run < 0 || inBay(c)) continue;
    const went = c.run - c.prun;
    const first = carsFirst(state, c);
    if (went <= 0 && !first) continue;
    const p = carPose(c, c.run);
    const back = backing(c);
    const way = back ? -1 : 1;
    out.push({ car: c.id, x: p.x, z: p.z, sin: Math.sin(p.yaw) * way, cos: Math.cos(p.yaw) * way, from: -went - CAR.half - 0.2, to: CAR.half + 0.3 + (first ? (back ? REVERSE : DRIVE) : 0) });
  }
  return out;
}

/** Would the next few steps end up in front of a car? Whoever is on the road already keeps walking. */
export function mindTheCar(taken: readonly Claim[], w: Shopper, distance: number): boolean {
  let { x, z } = w;
  let left = distance;
  for (let i = w.at; i < w.path.length && left > 0; i += 4) {
    const dx = w.path[i] - x;
    const dz = w.path[i + 2] - z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) continue;
    const t = Math.min(1, left / d);
    for (const c of taken) {
      const [ox, oz] = [x - c.x, z - c.z];
      const side = ox * c.cos - oz * c.sin;
      if (Math.abs(side) <= STRIP || w.car === c.car) continue;
      const next = side + (dx * c.cos - dz * c.sin) * t;
      if (Math.abs(next) > STRIP && next * side > 0) continue;
      const ahead = ox * c.sin + oz * c.cos;
      const then = ahead + (dx * c.sin + dz * c.cos) * t;
      if (Math.max(ahead, then) >= c.from && Math.min(ahead, then) <= c.to) return true;
    }
    x += dx * t;
    z += dz * t;
    left -= d;
  }
  return false;
}

function tickCars(state: SimState): void {
  if (state.cars.length === 0) return;
  const movers: Car[] = [];
  for (const car of state.cars) {
    car.prun = car.run;
    if (car.phase !== 'parked') movers.push(car);
  }
  if (movers.length === 0) return;
  const walkers = state.shoppers.filter((s) => s.z > 48 && s.state !== 'riding' && s.state !== 'seated');
  let gone = false;
  for (const car of movers) {
    const back = car.phase === 'leaving' && car.run < car.backs;
    const onRoad = car.phase === 'arriving' ? car.run < PARK.road.from - PARK.inX : car.length - car.run < GIVE_WAY - 8;
    let pace = back ? Math.min(REVERSE, car.backs - car.run) : Math.min(onRoad ? DRIVE * 1.5 : DRIVE, car.length - car.run);
    if (inBay(car) && !mayBack(car, movers)) pace = 0;
    else if (!back) pace = Math.min(pace, room(state, car, movers));
    if (pace > 0 && !onRoad) pace = Math.min(pace, people(walkers, car, carsFirst(state, car)));
    car.held = pace > 0.05 ? 0 : car.held + 1;
    if (pace <= 0) continue;
    car.run += pace;
    if (car.run < car.length - 1e-6) continue;
    car.run = car.length;
    if (car.phase === 'arriving') car.phase = 'parked';
    else gone = true;
  }
  if (gone) state.cars = state.cars.filter((c) => c.phase !== 'leaving' || c.run < c.length);
}

// ---------------------------------------------------------------- the bus

export const createBus = (): Bus => ({ x: PARK.road.from, px: PARK.road.from, phase: 'away', timer: 6, aboard: 0 });

export const busWaiting = (state: SimState): boolean => state.bus.phase === 'stopped';

/** How far the bus gets before it is in somebody's boot. */
function clearRoad(state: SimState): number {
  let free = Infinity;
  for (const c of state.cars) {
    // On the road, or with its nose out.
    if (c.phase === 'parked' || (c.phase === 'arriving' ? c.prun > PARK.road.from - PARK.inX + 4 : c.length - c.prun > GIVE_WAY - 0.01)) continue;
    const p = carPose(c, c.prun);
    if (p.x < state.bus.x) free = Math.min(free, Math.max(0, state.bus.x - p.x - BUS.half - CAR.half - GAP));
  }
  return free;
}

function tickBus(state: SimState): void {
  const bus = state.bus;
  bus.px = bus.x;
  switch (bus.phase) {
    case 'away':
      if (--bus.timer > 0) return;
      // The last driver goes home when the last passenger does.
      if (!state.shoppers.some((s) => s.travel === 'bus')) return;
      if (state.cars.some((c) => c.phase === 'arriving' && c.run < 14)) return;
      bus.phase = 'coming';
      bus.x = bus.px = PARK.road.from;
      return;
    case 'coming':
      bus.x = Math.max(BUS_STOP.bus, bus.x - Math.min(clearRoad(state), BUS_PACE, Math.max(3, (bus.x - BUS_STOP.bus) * 0.6)));
      if (bus.x <= BUS_STOP.bus + 0.01) {
        bus.phase = 'stopped';
        bus.timer = 4;
      }
      return;
    case 'stopped':
      if (bus.aboard === 0 && --bus.timer <= 0) bus.phase = 'going';
      return;
    case 'going':
      bus.x -= Math.min(clearRoad(state), BUS_PACE, Math.max(3, (BUS_STOP.bus - bus.x) * 0.8 + 3));
      if (bus.x <= PARK.road.to) {
        bus.phase = 'away';
        bus.timer = state.random.int('traffic', 9, 20);
      }
  }
}

export function tickTraffic(state: SimState): void {
  tickCars(state);
  tickBus(state);
}

// ---------------------------------------------------------------- trolleys

export function createTrolleys(): TrolleyPark {
  const { carts, flatbeds } = CONFIG.trolleys;
  const out = CART_SHELTERS.map((_, k) => ({ carts: k === 0 ? 2 : 4, flatbeds: k === 0 ? 0 : 2 }));
  const sum = (key: 'carts' | 'flatbeds'): number => out.reduce((n, o) => n + o[key], 0);
  return { carts: carts - sum('carts'), flatbeds: flatbeds - sum('flatbeds'), out };
}

/** Which kind is running out, if either is. */
export function shortOf(state: SimState): 'carts' | 'flatbeds' | null {
  const t = state.trolleys;
  if (t.flatbeds <= CONFIG.trolleys.low && t.out.some((o) => o.flatbeds > 0)) return 'flatbeds';
  if (t.carts <= CONFIG.trolleys.low * 2 && t.out.some((o) => o.carts > 0)) return 'carts';
  return null;
}
