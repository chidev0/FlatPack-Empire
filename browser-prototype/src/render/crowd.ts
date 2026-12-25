/** Turns the simulation's people into figures: where they are, how they stand, and what they are pushing. */
import type { PerspectiveCamera, Vector3 } from 'three';
import type { Sku } from '../sim/catalog.ts';
import { DECKS, inRect, LANE, laneX } from '../sim/layout.ts';
import { POIS } from '../sim/pois.ts';
import { NIGHT_POSTS } from '../sim/staff.ts';
import type { Shopper, SimState, Staff } from '../sim/types.ts';
import { BONE, PART } from './body.ts';
import { type Look, setFace, setPart, shopperLook, staffLook } from './looks.ts';
import { MAX_PEOPLE, type People } from './people.ts';
import { type Act, cycleLength, type Motion, pose, type Pose, POSE_SIZE, solve } from './pose.ts';
import { BOX, pile, type Props } from './props.ts';
import type { Pool } from './pool.ts';

export interface Figure {
  key: string;
  row: number;
  staff: Staff | null;
  shopper: Shopper | null;
  look: Look;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  phase: number;
  act: Act;
  /** 0..1 through the change of pose. */
  blend: number;
  from: Pose;
  now: Pose;
  /** Trolley, pallet jack or forklift: it keeps its own place so it can be parked. */
  cart: { x: number; z: number; yaw: number; held: number };
  forks: number;
  mood: number;
  /** Metres from the eye. */
  distance: number;
  seen: number;
  /** Sidestep, so two people never share a spot on screen. */
  dx: number;
  dz: number;
  /** Seconds of gesturing left after speaking. */
  talking: number;
  busy: number;
}

const PI = Math.PI;
const wrap = (a: number): number => a - Math.round(a / (2 * PI)) * 2 * PI;
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);

/** Goods as they sit in a wire trolley: x, y, z, then size. */
const IN_CART: Partial<Record<Sku, readonly [number, number, number]>> = { 'SHELF-70': [0.42, 0.26, 0.7], 'LAMP-40': [0.36, 0.34, 0.36], 'MIRR-80': [0.09, 0.56, 0.7], 'DESK-120': [0.14, 0.5, 0.86] };

export class Crowd {
  readonly figures = new Map<string, Figure>();
  readonly list: Figure[] = [];
  private readonly rows: number[] = Array.from({ length: MAX_PEOPLE }, (_, i) => MAX_PEOPLE - 1 - i);
  private readonly people: People;
  private readonly props: Props;
  private readonly bags: Pool;
  private readonly target = new Float32Array(POSE_SIZE);
  private readonly motion: Motion = { t: 0, phase: 0, speed: 0, seed: 0, lookYaw: 0, lookPitch: 0, energy: 1 };
  private frame = 0;
  private clock = 0;
  wet = false;
  private night = false;
  /** Where each paper lantern hangs from its owner's hand. */
  readonly lanterns: { x: number; y: number; z: number; yaw: number }[] = [];
  /** Whoever the player is talking to turns to face them. */
  facing: string | null = null;

  constructor(people: People, props: Props) {
    this.people = people;
    this.props = props;
    this.bags = props.bags;
  }

  reset(): void {
    for (const f of this.figures.values()) this.rows.push(f.row);
    this.figures.clear();
    this.list.length = 0;
  }

  /** Someone just said something: let the hands join in for a moment. */
  speak(key: string, seconds: number): void {
    const f = this.figures.get(key);
    if (f) f.talking = Math.max(f.talking, seconds);
  }

  private meet(key: string, staff: Staff | null, shopper: Shopper | null, x: number, z: number, yaw: number): Figure | null {
    const row = this.rows.pop();
    if (row === undefined) return null;
    const look = staff ? staffLook(staff) : shopperLook(shopper as Shopper, this.wet);
    const f: Figure = {
      key, row, staff, shopper, look, x, y: 0, z, yaw, speed: 0, phase: look.seed, act: 'idle', blend: 1,
      from: new Float32Array(POSE_SIZE), now: new Float32Array(POSE_SIZE),
      cart: { x: x + Math.sin(yaw) * 0.95, z: z + Math.cos(yaw) * 0.95, yaw, held: 1 },
      forks: 0.1, dx: 0, dz: 0, mood: 0.7, distance: 0, seen: 0, talking: 0, busy: 0,
    };
    this.figures.set(key, f);
    this.list.push(f);
    return f;
  }

  private actFor(f: Figure, moving: boolean): Act {
    const { staff: s, shopper: p, look } = f;
    if (f.key === this.facing && !moving) return f.mood < 0.34 && p ? 'argue' : s?.vehicle === 'forklift' ? 'drive' : 'talk';
    if (s) {
      if (s.vehicle === 'forklift') return 'drive';
      if (moving) return s.act === 'haul' ? 'push' : 'walk';
      if (f.talking > 0) return 'talk';
      switch (s.act) {
        case 'work': return 'work';
        case 'usher': return 'usher';
        case 'judge': return 'judge';
        case 'haul': return 'pushIdle';
        case 'serve': return s.role === 'bistro' ? 'cook' : 'serve';
        case 'scan': return s.role === 'inventory' || (this.clock * 0.05 + look.seed) % 1 < 0.5 ? 'tablet' : 'scan';
        case 'stand': return s.role === 'lead' && (this.clock * 0.04 + look.seed) % 1 < 0.4 ? 'judge' : s.lane ? 'lean' : 'idle';
        default: return 'idle';
      }
    }
    if (!p) return 'idle';
    const wheels = p.trolley === 'cart' || p.trolley === 'flatbed';
    if (moving) return wheels ? 'push' : p.trolley === 'basket' || p.kind === 'guest' ? 'carry' : 'walk';
    const beat = (this.clock * 0.045 + look.seed * 3) % 1;
    switch (p.state) {
      case 'looking': return POIS[p.place].rest ? 'sit' : beat < 0.62 ? 'browse' : beat < 0.8 ? 'phone' : 'idle';
      case 'picking': return 'reach';
      case 'ordering': return 'lean';
      case 'eating': return 'eat';
      case 'paying': return 'pay';
      case 'atReturns': return p.mood < 0.45 ? 'argue' : 'lean';
      case 'queued': return p.mood < 0.42 ? (beat < 0.6 || !wheels ? 'crossed' : 'pushIdle') : wheels ? 'pushIdle' : beat < 0.45 ? 'phone' : 'idle';
      default: return wheels ? 'pushIdle' : 'idle';
    }
  }

  update(s: SimState, alpha: number, dt: number, running: boolean, eye: Vector3, camera: PerspectiveCamera, player: { x: number; z: number } | null): void {
    this.frame++;
    const live = running ? dt : dt * 0.12;
    this.clock += live;
    const { props } = this;
    props.carts.clear();
    props.flatbeds.clear();
    props.jacks.clear();
    props.forklifts.clear();
    props.loads.clear();
    props.bundles.clear();
    this.bags.clear();
    this.people.begin();
    this.lanterns.length = 0;
    this.night = s.night.open;
    const near = 1.75 / (2 * Math.tan((camera.fov * PI) / 360)) / 0.2;

    for (const w of s.staff) if (w.onDuty) this.one(w.id, w, null, w.x, w.z, w.px, w.pz, w.yaw, w.morale, alpha, dt, live, eye, near, player);
    for (const w of s.shoppers) if (w.state !== 'outside') this.one(`s${w.id}`, null, w, w.x, w.z, w.px, w.pz, w.yaw, w.mood, alpha, dt, live, eye, near, player);
    this.apart(dt, player);
    this.belts(s);

    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      if (f.seen === this.frame) continue;
      this.rows.push(f.row);
      this.figures.delete(f.key);
      this.list[i] = this.list[this.list.length - 1];
      this.list.pop();
    }
    this.people.end();
    for (const pool of [props.carts, props.flatbeds, props.jacks, props.forklifts, props.loads, props.bundles, this.bags]) pool.flush();
  }

  private one(key: string, staff: Staff | null, shopper: Shopper | null, wx: number, wz: number, px: number, pz: number, wyaw: number, mood: number, alpha: number, dt: number, live: number, eye: Vector3, near: number, player: { x: number; z: number } | null): void {
    const x = px + (wx - px) * alpha;
    const z = pz + (wz - pz) * alpha;
    const f = this.figures.get(key) ?? this.meet(key, staff, shopper, x, z, wyaw);
    if (!f) return;
    f.seen = this.frame;
    f.staff = staff;
    f.shopper = shopper;
    f.mood = mood;
    const step = Math.hypot(wx - px, wz - pz);
    const moved = Math.hypot(x - f.x, z - f.z);
    if (moved > 6) {
      // A new scene, not a stride.
      f.yaw = wyaw;
      f.cart.x = x + Math.sin(wyaw) * 0.95;
      f.cart.z = z + Math.cos(wyaw) * 0.95;
      f.cart.yaw = wyaw;
    }
    f.x = x;
    f.z = z;
    const moving = step > 0.12;
    if (dt > 0 && live > dt * 0.5) f.speed += ((moved > 6 ? 0 : moved / dt) - f.speed) * damp(8, dt);
    const drives = staff?.vehicle === 'forklift';
    let aim = wyaw;
    let lookYaw = 0.35 * Math.sin(this.clock * 0.31 + f.look.seed * 50) * Math.sin(this.clock * 0.17 + f.look.seed * 20);
    let lookPitch = 0.04;
    if (player) {
      const away = Math.hypot(player.x - x, player.z - z);
      const bearing = Math.atan2(player.x - x, player.z - z);
      if (key === this.facing && away < 6 && !moving && !drives && shopper?.state !== 'eating' && !(staff && staff.act === 'work')) aim = bearing;
      const rel = wrap(bearing - f.yaw);
      const curious = key === this.facing || (away < 3.6 && (staff !== null || f.look.seed > 0.45));
      if (curious && Math.abs(rel) < 1.5) {
        lookYaw = Math.max(-1.05, Math.min(1.05, rel));
        lookPitch = 0;
      }
    }
    f.yaw += wrap(aim - f.yaw) * damp(drives ? 4.5 : moving ? 9 : 6, dt);
    const deck = DECKS.some((d) => inRect(d, x, z)) ? 0.045 : 0;
    f.y += (deck - f.y) * damp(16, dt);
    f.phase = (f.phase + (live > dt * 0.5 && moved < 6 ? moved : 0) / cycleLength(f.speed)) % 1;
    f.talking = Math.max(0, f.talking - dt);
    f.distance = Math.hypot(eye.x - x, eye.y - 1.2, eye.z - z);

    const act = this.actFor(f, moving);
    if (act !== f.act) {
      f.from.set(f.now);
      f.act = act;
      f.blend = 0;
    }
    const m = this.motion;
    m.t = this.clock;
    m.phase = f.phase;
    m.speed = Math.max(0.6, f.speed);
    m.seed = f.look.seed;
    m.lookYaw = lookYaw;
    m.lookPitch = lookPitch;
    m.energy = staff ? 1 - staff.fatigue * 0.6 : 0.35 + mood * 0.65;
    pose(act, m, this.target);
    f.blend = Math.min(1, f.blend + dt * 3.6);
    if (f.blend < 1) {
      const k = f.blend * f.blend * (3 - 2 * f.blend);
      for (let i = 0; i < POSE_SIZE; i++) f.now[i] = f.from[i] + (this.target[i] - f.from[i]) * k;
    } else f.now.set(this.target);

    setFace(f.look, mood > 0.68 ? 'smile' : mood < 0.4 ? 'frown' : 'flat', f.talking > 0);
    setPart(f.look, PART.phone, act === 'phone');
    if (staff) {
      setPart(f.look, PART.scanner, act === 'scan');
      if (staff.id !== 'priya') setPart(f.look, PART.tablet, act === 'tablet');
    }

    if (act === 'sit') {
      // Back onto the bench.
      const k = damp(4, dt);
      f.dx += (-Math.sin(f.yaw) * 0.74 - f.dx) * k;
      f.dz += (-Math.cos(f.yaw) * 0.74 - f.dz) * k;
    }
    let [bx, by, bz] = [x + f.dx, f.y, z + f.dz];
    if (drives) {
      bx -= Math.sin(f.yaw) * 0.42;
      bz -= Math.cos(f.yaw) * 0.42;
      by += 0.65;
    }
    solve(f.now, bx, by, bz, f.yaw, f.look.scale, this.people.data, this.people.offset(f.row));
    if (shopper?.kind === 'guest' || (this.night && staff && NIGHT_POSTS[staff.id])) {
      const m = this.people.data;
      const k = this.people.offset(f.row) + BONE.handR * 12;
      const hand = (r: number): number => m[k + r * 4] * -0.19 + m[k + r * 4 + 1] * 0.755 + m[k + r * 4 + 2] * 0.02 + m[k + r * 4 + 3];
      this.lanterns.push({ x: hand(0), y: hand(1), z: hand(2), yaw: f.yaw });
    }
    this.people.dress(f.row, f.look);
    this.people.show(f.row, f.distance < near);
    this.wheels(f, act, dt, live);
  }

  /** Personal space. The simulation lets paths cross; people on screen step aside. */
  private apart(dt: number, player: { x: number; z: number } | null): void {
    const { list } = this;
    const k = damp(7, Math.min(dt, 0.05));
    const fixed = (f: Figure): boolean => f.act === 'sit' || f.act === 'eat' || f.act === 'drive' || f.act === 'serve' || f.act === 'cook';
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.seen !== this.frame || fixed(a)) continue;
      let [ax, az] = [0, 0];
      const [px, pz] = [a.x + a.dx, a.z + a.dz];
      for (let j = 0; j < list.length; j++) {
        const b = list[j];
        if (i === j || b.seen !== this.frame) continue;
        const [ex, ez] = [px - b.x - b.dx, pz - b.z - b.dz];
        const room = b.act === 'drive' ? 1.7 : 0.76;
        const d = Math.hypot(ex, ez);
        if (d >= room) continue;
        const push = (room - d) * (fixed(b) ? 1 : 0.62);
        // Exactly on top of one another: the seed decides who goes left.
        const [ux, uz] = d > 0.02 ? [ex / d, ez / d] : [Math.cos(a.look.seed * 40), Math.sin(a.look.seed * 40)];
        ax += ux * push;
        az += uz * push;
      }
      if (player) {
        const [ex, ez] = [px - player.x, pz - player.z];
        const d = Math.hypot(ex, ez) || 0.01;
        if (d < 0.85) {
          ax += (ex / d) * (0.85 - d) * 1.4;
          az += (ez / d) * (0.85 - d) * 1.4;
        }
      }
      let [tx, tz] = [a.dx + ax, a.dz + az];
      if (ax === 0 && az === 0) [tx, tz] = [a.dx * 0.6, a.dz * 0.6];
      const far = Math.hypot(tx, tz);
      if (far > 0.8) [tx, tz] = [(tx / far) * 0.8, (tz / far) * 0.8];
      a.dx += (tx - a.dx) * k;
      a.dz += (tz - a.dz) * k;
    }
  }

  private wheels(f: Figure, act: Act, dt: number, live: number): void {
    const { props } = this;
    const { staff, shopper, cart } = f;
    const [sin, cos] = [Math.sin(f.yaw), Math.cos(f.yaw)];
    const [hx, hz] = [f.x + f.dx, f.z + f.dz];
    if (staff?.vehicle === 'forklift') {
      const up = staff.act === 'work' ? 1.55 : staff.load ? 0.22 : 0.08;
      f.forks += Math.max(-live * 0.9, Math.min(live * 0.9, up - f.forks));
      props.forklifts.put(f.x, 0, f.z, f.yaw, 1, 1, 1, f.look.seed, 1, 1, 1, f.forks);
      if (staff.load) this.load(staff.load, Math.max(1, staff.loadUnits), f.x + sin * 1.5, f.forks + 0.07, f.z + cos * 1.5, f.yaw, f.look.seed);
      return;
    }
    const jack = staff !== null && (staff.act === 'haul' || (staff.act === 'work' && (staff.leg === 1 || staff.leg === 3))) && staff.task > 0;
    const wheeled = jack || shopper?.trolley === 'cart' || shopper?.trolley === 'flatbed';
    if (!wheeled) return;
    const ahead = jack ? 1.02 : shopper?.trolley === 'flatbed' ? 0.9 : 0.95;
    const [tx, tz] = [hx + sin * ahead, hz + cos * ahead];
    const pushing = act === 'push' || act === 'pushIdle';
    if (pushing || Math.hypot(cart.x - f.x, cart.z - f.z) > 1.9) {
      cart.held = Math.min(1, cart.held + dt * 3);
      const k = cart.held >= 1 ? 1 : damp(10, dt);
      cart.x += (tx - cart.x) * k;
      cart.z += (tz - cart.z) * k;
      cart.yaw += wrap(f.yaw - cart.yaw) * (cart.held >= 1 ? 1 : damp(10, dt));
    } else cart.held = 0;

    if (jack && staff) {
      props.jacks.put(cart.x, 0, cart.z, cart.yaw, 1, 1, 1, f.look.seed);
      if (staff.load) this.load(staff.load, Math.max(1, staff.loadUnits), cart.x + Math.sin(cart.yaw) * 0.32, 0.1, cart.z + Math.cos(cart.yaw) * 0.32, cart.yaw, f.look.seed);
      return;
    }
    if (!shopper) return;
    const seed = Math.floor(f.look.seed * 97);
    if (shopper.trolley === 'flatbed') {
      props.flatbeds.put(cart.x, 0, cart.z, cart.yaw, 1, 1, 1, f.look.seed);
      let y = 0.256;
      for (const sku of shopper.cart.slice(0, 4)) {
        if (sku === 'BIRCH-PALLET') {
          props.bundles.put(cart.x + Math.sin(cart.yaw) * 0.12, y, cart.z + Math.cos(cart.yaw) * 0.12, cart.yaw + PI / 2, 0.92, 0.72, 0.62, f.look.seed);
          y += 0.66;
          continue;
        }
        const size = BOX[sku];
        if (!size) continue;
        pile(props.loads, sku, 1, cart.x + Math.sin(cart.yaw) * 0.12, y, cart.z + Math.cos(cart.yaw) * 0.12, cart.yaw, seed + shopper.cart.length, [0.7, 1.3]);
        y += size[1];
      }
      return;
    }
    props.carts.put(cart.x, 0, cart.z, cart.yaw, 1, 1, 1, f.look.seed);
    const [cs, cc] = [Math.sin(cart.yaw), Math.cos(cart.yaw)];
    let slot = 0;
    for (const sku of shopper.cart.slice(0, 5)) {
      const size = IN_CART[sku];
      if (!size) continue;
      const side = size[0] < 0.2;
      const ox = side ? (slot % 2 ? 0.17 : -0.17) : 0;
      const oz = side ? 0 : size[2] < 0.5 ? (slot % 2 ? 0.2 : -0.18) : 0.02;
      const oy = 0.57 + (side ? 0 : Math.floor(slot / 2) * 0.27);
      props.loads.put(cart.x + ox * cc + oz * cs, oy, cart.z - ox * cs + oz * cc, cart.yaw + (((seed + slot) % 5) - 2) * 0.03, size[0], size[1], size[2], f.look.seed, 0.98, 0.95, 0.9, -1);
      slot++;
    }
    if (shopper.cart.length > 0 && f.look.seed < 0.72) {
      const c = f.look.seed < 0.45 ? [0.86, 0.5, 0.07] : [0.09, 0.27, 0.42];
      this.bags.put(cart.x - cs * 0.06, 0.6 + Math.min(0.2, slot * 0.07), cart.z - cc * 0.06, cart.yaw + 0.2, 1, 0.8 + Math.min(0.5, slot * 0.14), 1, f.look.seed, c[0], c[1], c[2]);
    }
  }

  /** A pallet's worth of one product. */
  private load(sku: Sku, units: number, x: number, y: number, z: number, yaw: number, seed: number): void {
    if (sku === 'BIRCH-PALLET') {
      for (let i = 0; i < Math.min(2, units); i++) this.props.bundles.put(x, y + i * 0.9, z, yaw + PI / 2, 1, 1, 1, seed);
      return;
    }
    pile(this.props.loads, sku, Math.min(10, Math.max(2, Math.ceil(units / 2))), x, y + 0.02, z, yaw, Math.floor(seed * 50), [0.95, 1.2]);
  }

  /** What is on each belt right now: unscanned on the way in, paid for on the way out. */
  private belts(s: SimState): void {
    for (const lane of s.lanes) {
      const t = lane.current;
      if (!t) continue;
      const x = laneX(lane.id) + LANE.counterDx;
      const seed = t.shopper % 17;
      for (let i = 0; i < Math.min(7, t.items); i++) {
        const done = i < t.scanned;
        const z = done ? LANE.counterZ1 - 0.35 - (i % 4) * 0.36 : LANE.counterZ0 + 2.1 - (i - t.scanned) * 0.42;
        const big = (seed + i) % 3;
        this.props.loads.put(x - 0.1 + ((seed + i * 5) % 4) * 0.05, 0.902, z, ((seed + i) % 7) * 0.12 - 0.36, 0.3 + big * 0.07, 0.14 + ((seed + i * 3) % 4) * 0.05, 0.24 + big * 0.05, (i % 5) / 5, 0.98, 0.95, 0.9, -1);
      }
    }
  }

  /** Nearest person under a ray, as a standing capsule. */
  pick(o: Vector3, d: Vector3, reach: number, pad = 0.34): Figure | null {
    let best: Figure | null = null;
    let at = reach;
    for (const f of this.list) {
      const [fx, fz] = [f.x + f.dx, f.z + f.dz];
      const [ox, oz] = [fx - o.x, fz - o.z];
      const flat = d.x * d.x + d.z * d.z;
      if (flat < 1e-6) continue;
      const t = (ox * d.x + oz * d.z) / flat;
      if (t < 0.2 || t > at) continue;
      if (Math.hypot(o.x + d.x * t - fx, o.z + d.z * t - fz) > pad) continue;
      const y = o.y + d.y * t;
      if (y < -0.1 || y > (f.staff?.vehicle === 'forklift' ? 2.5 : 2.05)) continue;
      best = f;
      at = t;
    }
    return best;
  }
}
