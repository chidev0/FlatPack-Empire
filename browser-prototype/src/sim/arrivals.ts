/**
 * Getting here and getting home again: cars, line 7, and the pavement.
 *
 * Nobody is conjured at the front door. A shopper is somebody who parked,
 * walked over, wiped their feet, and will eventually have to fit a wardrobe
 * into a small car.
 */
import { BUS_STOP, CART_SHELTERS, PARK, PARKING } from './layout.ts';
import type { Bus, Car, SimState, TrolleyPark } from './types.ts';
import { CONFIG } from './config.ts';

/** Metres a minute: slow on the lanes, because of the pedestrians and the speed bumps and the snow. */
const DRIVE = 13;
const REVERSE = 5;
const BUS_PACE = 16;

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

/** Where a car is after `run` metres of its path. Reversing cars look the other way. */
export function carPose(car: Pick<Car, 'path' | 'backs'>, run: number): Pose {
  const p = car.path;
  let left = Math.max(0, run);
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2];
    const dz = p[i + 1] - p[i - 1];
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) continue;
    if (left <= d || i === p.length - 2) {
      const t = Math.min(1, left / d);
      const yaw = Math.atan2(dx, dz) + (run < car.backs ? Math.PI : 0);
      return { x: p[i - 2] + dx * t, z: p[i - 1] + dz * t, yaw };
    }
    left -= d;
  }
  return { x: p[0], z: p[1], yaw: 0 };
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
  const car: Car = { id: ++state.ids.car, look: state.random.int('traffic', 0, 1 << 24), bay, shopper, phase: 'arriving', path, run: 0, prun: 0, length: lengthOf(path), backs: 0, boot: false, load: [] };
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
  const back: [number, number][] = [[b.x, b.z], [b.x, b.lane], [b.x + 4.2, b.lane]];
  const reversing = rounded(back, 3.4);
  const ahead = rounded([[b.x + 4.2, b.lane], [PARK.outX, b.lane], [PARK.outX, r.west], [r.to, r.west]], 3.6);
  car.phase = 'leaving';
  car.boot = false;
  car.path = [...reversing, ...ahead.slice(2)];
  car.backs = lengthOf(reversing);
  car.length = lengthOf(car.path);
  car.run = car.prun = 0;
}

export const carById = (state: SimState, id: number): Car | undefined => (id ? state.cars.find((c) => c.id === id) : undefined);

function tickCars(state: SimState): void {
  if (state.cars.length === 0) return;
  let gone = false;
  for (const car of state.cars) {
    car.prun = car.run;
    if (car.phase === 'parked') continue;
    const pose = carPose(car, car.run);
    // Somebody is crossing. Somebody is always crossing.
    const [fx, fz] = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
    const held =
      car.run > car.backs &&
      pose.z < 87 &&
      state.shoppers.some((s) => {
        if (s.z < 34 || s.car === car.id) return false;
        const ahead = (s.x - pose.x) * fx + (s.z - pose.z) * fz;
        return ahead > 1.5 && ahead < 7 && Math.abs((s.x - pose.x) * fz - (s.z - pose.z) * fx) < 1.5;
      });
    const pace = car.run < car.backs ? REVERSE : pose.z > 88 ? DRIVE * 1.5 : held ? 1.5 : DRIVE;
    car.run = Math.min(car.length, car.run + pace);
    if (car.run < car.length) continue;
    if (car.phase === 'arriving') car.phase = 'parked';
    else gone = true;
  }
  if (gone) state.cars = state.cars.filter((c) => c.phase !== 'leaving' || c.run < c.length);
}

// ---------------------------------------------------------------- the bus

export const createBus = (): Bus => ({ x: PARK.road.from, px: PARK.road.from, phase: 'away', timer: 6, aboard: 0 });

export const busWaiting = (state: SimState): boolean => state.bus.phase === 'stopped';

function tickBus(state: SimState): void {
  const bus = state.bus;
  bus.px = bus.x;
  switch (bus.phase) {
    case 'away':
      if (--bus.timer > 0) return;
      // The last driver goes home when the last passenger does.
      if (!state.shoppers.some((s) => s.travel === 'bus')) return;
      bus.phase = 'coming';
      bus.x = bus.px = PARK.road.from;
      return;
    case 'coming':
      bus.x = Math.max(BUS_STOP.bus, bus.x - Math.min(BUS_PACE, Math.max(3, (bus.x - BUS_STOP.bus) * 0.6)));
      if (bus.x <= BUS_STOP.bus + 0.01) {
        bus.phase = 'stopped';
        bus.timer = 4;
      }
      return;
    case 'stopped':
      if (bus.aboard === 0 && --bus.timer <= 0) bus.phase = 'going';
      return;
    case 'going':
      bus.x -= Math.min(BUS_PACE, Math.max(3, (BUS_STOP.bus - bus.x) * 0.8 + 3));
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
