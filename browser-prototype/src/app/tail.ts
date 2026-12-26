/**
 * Keeping an eye on one person, from the gate to the gate.
 *
 * It is the same person all the way: in the car, on the escalator, behind the
 * trolley, in the car again. The camera can go along or stay behind; either
 * way nobody has moved you anywhere. You are still standing where you stood.
 */
import type { Followed, Passer } from '../render/camera.ts';
import type { Crowd } from '../render/crowd.ts';
import { carById, carPose } from '../sim/arrivals.ts';
import { PARK, STORE } from '../sim/layout.ts';
import { staffById } from '../sim/tasks.ts';
import type { Shopper, SimState, Staff, Trolley } from '../sim/types.ts';

/** Half length, half width and height, as drawn: estate, hatchback, van. */
const CAR_SIZE = [[2.24, 0.86, 1.47], [1.86, 0.81, 1.44], [2.3, 0.92, 1.92]] as const;
/** Longer things want a longer lens. */
const ROOM: Record<Trolley, number> = { none: 0, basket: 0.05, cart: 0.55, flatbed: 0.8 };
const INSIDE_A_CAR = 3.1;
const INSIDE_A_BUS = 7;
/** How long you go on looking down the road after them. */
export const FAREWELL = 4.2;

export type Someone = { kind: 'shopper'; shopper: Shopper } | { kind: 'staff'; staff: Staff };

export class Tail {
  readonly who: Someone;
  readonly key: string;
  readonly at: Followed;
  /** Real seconds since they turned out of the gate, or clocked off. 0 while they are still ours. */
  gone = 0;
  private started = false;

  constructor(who: Someone) {
    this.who = who;
    this.key = who.kind === 'shopper' ? `s${who.shopper.id}` : who.staff.id;
    this.at = { x: 0, y: 0, z: 0, yaw: 0, room: 0, high: 0, still: false, hold: false, folk: [], cars: [] };
  }

  get name(): string {
    return this.who.kind === 'shopper' ? this.who.shopper.name : this.who.staff.name;
  }
  /** Sitting in something with an engine. */
  get driving(): boolean {
    return this.who.kind === 'shopper' && (this.who.shopper.state === 'riding' || this.who.shopper.state === 'seated');
  }

  /** Where they are now, whatever they are in. False on the first call if there is nobody to look at yet. */
  update(s: SimState, alpha: number, crowd: Crowd, dt: number): boolean {
    const ok = this.find(s, alpha, crowd, dt);
    if (ok) this.surroundings(s, crowd);
    return ok;
  }

  /** Whoever and whatever could get between them and a camera. */
  private surroundings(s: SimState, crowd: Crowd): void {
    const { at, key } = this;
    const folk = at.folk as Passer[];
    let n = 0;
    for (const f of crowd.list) {
      const [x, z] = [f.x + f.dx, f.z + f.dz];
      if (f.key === key || Math.abs(x - at.x) > 5.5 || Math.abs(z - at.z) > 5.5 || Math.abs(f.y - at.y) > 1.8) continue;
      const p = (folk[n] ??= { x: 0, z: 0, top: 0, ours: false });
      p.x = x;
      p.z = z;
      p.top = f.y + (f.sat > 0.5 ? 1.32 : 1.8) * f.look.scale;
      p.ours = f.key.startsWith(`${key}.`);
      n++;
    }
    folk.length = n;
    at.cars.length = 0;
    if (at.z < STORE.z1 - 1) return;
    const own = this.driving && this.who.kind === 'shopper' ? this.who.shopper.car : 0;
    for (const c of s.cars) {
      if (c.id === own) continue;
      const pose = carPose(c, c.run);
      if (Math.abs(pose.x - at.x) > 11 || Math.abs(pose.z - at.z) > 11) continue;
      const kind = (c.look >> 3) % 10;
      const [half, wide, h] = CAR_SIZE[kind < 5 ? 0 : kind < 8 ? 1 : 2];
      at.cars.push({ x: pose.x, z: pose.z, ux: Math.sin(pose.yaw), uz: Math.cos(pose.yaw), half, wide, h });
    }
  }

  private find(s: SimState, alpha: number, crowd: Crowd, dt: number): boolean {
    const { who, at } = this;
    at.hold = false;
    if (who.kind === 'staff') {
      const p = staffById(s, who.staff.id);
      if (!p || !p.onDuty || p.leftOnDay) this.gone += dt;
      return this.onFoot(crowd, p?.vehicle === 'forklift' ? 1.7 : p?.vehicle === 'jack' ? 0.8 : p && p.train > 0 ? 1.4 : 0) || this.started;
    }
    const { shopper } = who;
    if (!s.shoppers.includes(shopper)) {
      this.gone += dt;
      at.hold = at.still = true;
      return this.started;
    }
    if (!this.driving) return this.onFoot(crowd, ROOM[shopper.trolley] + Math.min(2, shopper.party.length) * 0.22) || this.started;

    const car = carById(s, shopper.car);
    if (car) {
      const run = car.prun + (car.run - car.prun) * alpha;
      const pose = carPose(car, run);
      at.x = pose.x;
      at.z = pose.z;
      at.yaw = pose.yaw;
      // Past the gate you stop and look after them.
      at.hold = car.phase === 'leaving' && pose.z > PARK.road.z0 - 1;
      at.still = car.run === car.prun;
      at.room = INSIDE_A_CAR;
    } else {
      const b = s.bus;
      at.x = b.px + (b.x - b.px) * alpha;
      at.z = 90;
      at.yaw = -Math.PI / 2;
      at.hold = shopper.state === 'seated';
      at.still = b.phase === 'stopped' || b.phase === 'away';
      at.room = INSIDE_A_BUS;
    }
    at.y = 0;
    at.high = 1.2;
    this.started = true;
    return true;
  }

  private onFoot(crowd: Crowd, room: number): boolean {
    const f = crowd.figures.get(this.key);
    if (!f) return false;
    const { at } = this;
    at.x = f.x + f.dx;
    at.y = f.y;
    at.z = f.z + f.dz;
    at.yaw = f.yaw;
    at.room = room;
    at.high = f.staff?.vehicle === 'forklift' ? 0.8 : 0;
    at.still = f.speed < 0.12 && !f.aboard;
    this.started = true;
    return true;
  }
}

/** Somebody worth following when nobody in particular was asked for: the next car to turn in, or whoever has just parked. */
export function nextIn(s: SimState): Shopper | null {
  let best: Shopper | null = null;
  let least = Infinity;
  for (const x of s.shoppers) {
    if (x.kind !== 'shopper') continue;
    const car = carById(s, x.car);
    // Furniture people first: a coffee is a short story.
    const errand = (x.wants.some((w) => w.sku !== 'BISTRO-PLATE') ? 0 : 60) + (x.journey === 'wander' ? 0 : 25);
    const wait = x.state === 'riding' && car ? Math.abs(car.run - 60) * 0.4 : x.state === 'arriving' || x.state === 'waiting' ? 40 : Infinity;
    if (wait + errand < least) {
      least = wait + errand;
      best = x;
    }
  }
  return best;
}
