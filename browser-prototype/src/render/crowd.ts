/**
 * Turns the simulation's people into people. Each of them keeps their own place
 * on the line they are walking, puts one foot in front of the other, pushes what
 * they are pushing, looks at whoever is talking and brings their mother.
 */
import { Frustum, Matrix4, type PerspectiveCamera, Sphere, Vector3 } from 'three';
import type { Sku } from '../sim/catalog.ts';
import { CONFIG } from '../sim/config.ts';
import { DECKS } from '../sim/furniture.ts';
import { type Flight, FLIGHTS, inRect, LANE, laneX, levelAt, type Level, LIFT, UPPER_Y } from '../sim/layout.ts';
import { clearance, openness } from '../sim/nav.ts';
import { POIS, type Poi } from '../sim/pois.ts';
import { afoot } from '../sim/shoppers.ts';
import { NIGHT_POSTS } from '../sim/staff.ts';
import { TICK_SECONDS } from '../sim/time.ts';
import type { Companion, Shopper, SimState, Staff, Walker } from '../sim/types.ts';
import { ESCALATOR_PACE } from '../sim/walk.ts';
import { type Act, carrying, chance, changeOver, type Cue, heave, mixPose, play, SEATED } from './acting.ts';
import { EYE_LEVEL, PART } from './anatomy.ts';
import { directCompanion, directShopper, directStaff, inHandFor, loadOf } from './directing.ts';
import { lineOf, STEP_PITCH } from './flights.ts';
import { type Body, carry, newStride, stand, type Stride, walk, wrap } from './gait.ts';
import { companionLook, type Look, shopperLook, staffLook } from './looks.ts';
import { MAX_PEOPLE, type People } from './people.ts';
import { BOX, type Props } from './props.ts';
import { FOOT, inHand, J, type Pose, POSE_SIZE, solve } from './rig.ts';
import { burdenOf, drawWheels, HANDLE, LEAD, stack, SWING, type Wheels, wheelsOf } from './rolling.ts';
import { type Spot, Track } from './track.ts';
import { cabinHeight, stepHeight, stepShift } from './ways.ts';

const { abs, atan2, cos, exp, hypot, max, min, PI, sin, sqrt } = Math;
const clamp = (v: number, a = 0, b = 1): number => max(a, min(b, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const damp = (k: number, dt: number): number => 1 - exp(-k * dt);

/** Something on wheels with somebody behind it, or left for a moment where they can see it. */
interface Rolling {
  kind: Wheels;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Which way it is left when they stop. */
  rest: number;
}

export interface Figure {
  key: string;
  row: number;
  staff: Staff | null;
  shopper: Shopper | null;
  /** Set for whoever came along with `shopper`. */
  companion: Companion | null;
  look: Look;
  x: number;
  y: number;
  z: number;
  /** Sidestep, so two people never share a spot on screen. */
  dx: number;
  dz: number;
  yaw: number;
  speed: number;
  mood: number;
  /** Metres from the eye. */
  distance: number;
  /** Outside a door that is not open yet. */
  waiting: boolean;
  seen: number;
  /** Seconds of gesturing left after speaking. */
  talking: number;

  track: Track;
  /** Metres along it, and metres a second. */
  s: number;
  v: number;
  vx: number;
  vz: number;
  act: Act;
  since: number;
  blend: number;
  span: number;
  from: Pose;
  now: Pose;
  /** How much of them is on a chair. */
  sat: number;
  stride: Stride;
  body: Body;
  last: Spot;
  /** Seconds and carried metres since the feet last had a say. */
  owed: number;
  carried: Spot;
  wide: number;
  flight: Flight | null;
  aboard: boolean;
  cart: Rolling | null;
  grip: number;
  place: number;
  forks: number;
  head: { yaw: number; pitch: number; gx: number; gy: number };
  smile: number;
  brow: number;
  sway: { x: number; y: number; z: number; vx: number; vz: number };
  outside: boolean;
  parts: readonly number[];
  held: number[];
  /** Companions: how far they have come out from behind, which side, and where they are sitting. */
  beside: number;
  side: number;
  seat: Poi | null;
  leader: Figure | null;
  /** Until this many seconds a child stays interested. */
  whim: { x: number; z: number; until: number };
  /** Holding hands with this one. */
  hand: Figure | null;
}

const here: Spot = { x: 0, y: 0, z: 0 };
const there: Spot = { x: 0, y: 0, z: 0 };

/** Seats close enough to pass the salt. */
const NEIGHBOURS = new Map<number, Poi[]>();
for (const p of POIS) {
  if (!p.rest) continue;
  NEIGHBOURS.set(p.index, POIS.filter((q) => q.rest && q !== p && q.level === p.level && hypot(q.x - p.x, q.z - p.z) < 1.75).sort((a, b) => hypot(a.x - p.x, a.z - p.z) - hypot(b.x - p.x, b.z - p.z)));
}

interface Line {
  k: Flight;
  len: number;
  ux: number;
  uz: number;
}
const LINES: readonly Line[] = FLIGHTS.map((k) => ({ k, ...lineOf(k) }));
/** The flight under a point on the way up or down, with a metre of run-up at either end. */
function lineAt(x: number, y: number, z: number, pad = 0.9): Line | null {
  for (const l of LINES) {
    const [dx, dz] = [x - l.k.foot.x, z - l.k.foot.z];
    const a = dx * l.ux + dz * l.uz;
    if (a < -pad || a > l.len + pad || abs(dx * l.uz - dz * l.ux) > l.k.width / 2 + 0.25) continue;
    if (abs(clamp(a / l.len) * UPPER_Y - y) < 1.1) return l;
  }
  return null;
}
const TREADS = 29;

export class Crowd {
  readonly figures = new Map<string, Figure>();
  readonly list: Figure[] = [];
  private readonly rows: number[] = Array.from({ length: MAX_PEOPLE }, (_, i) => MAX_PEOPLE - 1 - i);
  private readonly people: People;
  private readonly props: Props;
  private readonly aim = new Float32Array(POSE_SIZE);
  private readonly pose = new Float32Array(POSE_SIZE);
  private readonly feet = new Float32Array(FOOT * 2);
  private readonly cue: Cue;
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly ball = new Sphere(new Vector3(), 1.5);
  private frame = 0;
  /** Seconds, for fidgeting. Stops mattering when the store is paused, but breathing goes on. */
  private clock = 0;
  private live = 0;
  private dt = 0;
  private alpha = 0;
  private now = 0;
  private sim: SimState | null = null;
  private cabin = { y: 0, by: 0 };
  /** How far the conveyor has got with each till's shopping. */
  private readonly belt = new Float64Array(9);
  private readonly seats = new Set<number>();
  wet = false;
  /** Where each paper lantern hangs from its owner's hand. */
  readonly lanterns: { x: number; y: number; z: number; yaw: number }[] = [];
  /** Whoever the player is talking to turns to face them. */
  facing: string | null = null;
  /** Stand still and look this way, please. For badge photos. */
  posing = false;

  constructor(people: People, props: Props) {
    this.people = people;
    this.props = props;
    this.cue = { t: 0, since: 0, beat: 0, speed: 0, wide: 0, yaw: 0, pitch: 0, energy: 1, load: 'none', heavy: 0, gripping: 0, back: 0, seat: 0.45, chill: 0, look: null as unknown as Look };
  }

  reset(): void {
    for (const f of this.figures.values()) this.rows.push(f.row);
    this.figures.clear();
    this.list.length = 0;
    this.belt.fill(0);
    this.now = 0;
  }

  /** Someone just said something: let the hands join in for a moment. */
  speak(key: string, seconds: number): void {
    const f = this.figures.get(key);
    if (f) f.talking = max(f.talking, seconds);
  }

  private meet(key: string, staff: Staff | null, shopper: Shopper | null, companion: Companion | null, x: number, y: number, z: number, yaw: number): Figure | null {
    const row = this.rows.pop();
    if (row === undefined) return null;
    const look = staff ? staffLook(staff) : companion ? companionLook(companion, this.wet) : shopperLook(shopper as Shopper, this.wet);
    const child = look.age === 'child';
    const f: Figure = {
      key, row, staff, shopper, companion, look, x, y, z, dx: 0, dz: 0, yaw, speed: 0, mood: 0.7, distance: 0, waiting: false, seen: 0, talking: 0,
      track: new Track(), s: 0, v: 0, vx: 0, vz: 0, act: 'stand', since: 0, blend: 1, span: 0.4, from: new Float32Array(POSE_SIZE), now: new Float32Array(POSE_SIZE), sat: 0,
      stride: newStride(),
      body: { x, y, z, yaw, scale: look.scale, dx: 0, dz: 0, cx: 0, cy: 0, cz: 0, speed: 0, dt: 0, stance: 0.095 + look.girth * 0.7, splay: look.manner.splay, ahead: 0, stride: look.age === 'elder' ? 0.84 : child ? 1.12 : 1, treads: 0 },
      last: { x, y, z }, owed: 0, carried: { x: 0, y: 0, z: 0 }, wide: 0, flight: null, aboard: false, cart: null, grip: 0, place: -1, forks: 0.1,
      head: { yaw: 0, pitch: 0, gx: 0, gy: 0 }, smile: 0, brow: 0, sway: { x: 0, y: 0, z: 0, vx: 0, vz: 0 }, outside: false, parts: look.parts, held: [],
      beside: 0, side: look.seed < 0.5 ? 1 : -1, seat: null, leader: null, whim: { x: 0, z: 0, until: 0 }, hand: null,
    };
    this.people.dress(row, look, look.parts);
    this.figures.set(key, f);
    this.list.push(f);
    return f;
  }

  // ---------------------------------------------------------------- a frame

  update(s: SimState, alpha: number, dt: number, speed: number, eye: Vector3, camera: PerspectiveCamera, player: Spot | null): void {
    this.frame++;
    this.sim = s;
    this.alpha = alpha;
    this.dt = dt;
    const now = s.tick + alpha;
    // Store seconds. Counted from the clock on the wall, so nobody slides when a frame goes missing.
    const past = now - this.now;
    this.live = speed > 0 && past > 0 && past < 3 ? past * TICK_SECONDS : speed > 0 ? dt * speed : 0;
    this.now = now;
    const live = this.live;
    this.clock += speed > 0 ? min(live, dt * 1.7) : dt * 0.12;
    this.cabin.by = this.cabin.y;
    this.cabin.y = cabinHeight(s.lift, alpha);
    this.lanterns.length = 0;
    this.people.begin();
    this.matrix.multiplyMatrices(camera.projectionMatrix, this.matrix.copy(camera.matrixWorld).invert());
    this.frustum.setFromProjectionMatrix(this.matrix);
    this.seats.clear();
    for (const w of s.shoppers) if (w.state === 'eating' || w.state === 'looking') this.seats.add(w.place);
    this.tills(s, live);

    for (const w of s.staff) if (w.onDuty) this.lead(w.id, w, null, w, player);
    for (const w of s.shoppers) {
      if (!afoot(w)) continue;
      const f = this.lead(`s${w.id}`, null, w, w, player);
      if (f) for (let k = 0; k < w.party.length; k++) this.tag(f, w.party[k], k, player);
    }
    this.apart(dt, player);

    const tall = 1.75 / (2 * Math.tan((camera.fov * PI) / 360)) * this.people.lines;
    for (const f of this.list) if (f.seen === this.frame) this.draw(f, eye, tall, player);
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
  }

  // ---------------------------------------------------------------- getting about

  /** Metres a minute when there is nothing in the way. */
  private pace(staff: Staff | null, p: Shopper | null): number {
    const m = CONFIG.movement;
    if (staff) return staff.vehicle === 'forklift' ? m.forklift : staff.lane || staff.hurry ? m.hurry : staff.vehicle === 'jack' || staff.train > 0 ? m.jack : m.staff;
    return (p?.pace ?? m.shopper) * (p?.trolley === 'flatbed' ? 0.9 : 1);
  }

  /** Somebody the simulation knows by name. */
  private lead(key: string, staff: Staff | null, shopper: Shopper | null, w: Walker, player: Spot | null): Figure | null {
    const { alpha, live, dt } = this;
    const sim = this.sim as SimState;
    let f = this.figures.get(key);
    const fresh = f === undefined;
    f ??= this.meet(key, staff, shopper, null, w.px, w.py, w.pz, w.yaw) ?? undefined;
    if (!f) return null;
    f.seen = this.frame;
    f.staff = staff;
    f.shopper = shopper;
    f.mood = staff ? staff.morale : (shopper?.mood ?? 0.7);
    f.waiting = shopper?.state === 'waiting';
    const { track } = f;
    const same = track.follow(w, sim.tick);

    // Where the minute says they are. The last few steps of a walk are walked at walking pace, not spread over the minute.
    const far = track.to - track.from;
    const arrived = w.at >= w.path.length;
    const usual = max(far, arrived ? this.pace(staff, shopper) : 0);
    const raw = track.from + min(far, usual * alpha);
    const going = far > 1e-3 && usual * alpha < far ? usual / TICK_SECONDS : 0;
    if (fresh || !same || abs(raw - f.s) > 4 || live > 0.6) {
      f.s = raw;
      f.v = going;
    }
    const heavy = f.cart ? burdenOf(staff, shopper, f.cart.kind) : 0;
    const end = track.to + track.ahead(w, 3);
    const gap = raw - f.s;
    const brake = 2.6 - heavy;
    const want = min(sqrt(2 * brake * max(0, end - f.s)), going + (gap - going * 0.16) * (going > 0 ? 3 : 5), 4.2);
    if (live > 0) {
      const push = (3.2 - heavy * 1.5) * live;
      f.v += clamp(max(0, want) - f.v, -push * 2, push);
      f.s = min(end, f.s + f.v * live);
    }
    const left = end - f.s;
    track.round(f.s, min(0.24, max(0, left)), here, w);
    const [ox, oz] = [f.x, f.z];
    if (fresh || !same) {
      f.last.x = here.x;
      f.last.y = here.y;
      f.last.z = here.z;
    }
    f.x = here.x;
    f.z = here.z;
    f.aboard = w.ride === 2;
    this.level(f, f.aboard ? this.cabin.y : here.y, fresh || !same);

    // Which way. On the move they face where they are going; the last step turns towards whatever they came for.
    const drives = staff?.vehicle === 'forklift';
    let aim = w.yaw;
    if (f.v > 0.1 && left > 0.02) {
      track.at(f.s + 0.2, there, w);
      const [ax, az] = [there.x, there.z];
      track.at(f.s - 0.16, there, w);
      if (hypot(ax - there.x, az - there.z) > 0.05) aim = atan2(ax - there.x, az - there.z);
      if (arrived && left < 0.5 && !drives) aim += wrap(w.yaw - aim) * smooth(1 - left / 0.5);
    }
    if (f.place !== w.place) {
      f.place = w.place;
      f.act = f.act === 'walk' ? 'walk' : f.act;
    }
    this.push(f, w, staff, shopper, aim, left, heavy);
    const busy = f.v > 0.1;
    if (f.cart && (busy || this.holds(f))) aim = f.cart.yaw;
    else if (f.cart && f.act === 'stow') aim = atan2(f.cart.x - f.x, f.cart.z - f.z);
    if (f.key === this.facing && player && !this.posing && !busy && !drives && !SEATED.has(f.act) && abs(player.y - f.y) < 2.2 && hypot(player.x - f.x, player.z - f.z) < 6 && staff?.act !== 'work') aim = atan2(player.x - f.x, player.z - f.z);
    this.turn(f, aim, drives ? 3 : f.cart && busy ? 12 : busy ? 8 : 5.5, drives ? 1.6 : 6);
    const k = damp(9, live > 0 ? live : dt);
    if (live > 0) {
      f.vx += ((f.x - ox) / live - f.vx) * k;
      f.vz += ((f.z - oz) / live - f.vz) * k;
      if (fresh || !same) f.vx = f.vz = 0;
    }
    return f;
  }

  /** Height, the flight they are on, and what the escalator is doing about it. */
  private level(f: Figure, y: number, fresh: boolean): void {
    const line = f.aboard ? null : lineAt(f.x, y, f.z);
    f.flight = line?.k ?? null;
    let base = y;
    if (line) {
      const a = (f.x - line.k.foot.x) * line.ux + (f.z - line.k.foot.z) * line.uz;
      if (line.k.kind === 'escalator') {
        base = a <= 0 ? 0 : a >= line.len ? UPPER_Y : stepHeight(a, line.len);
        if (a > 0 && a < line.len && this.live > 0) {
          const go = (this.live / TICK_SECONDS) * ESCALATOR_PACE * line.k.runs;
          f.carried.x += line.ux * go;
          f.carried.z += line.uz * go;
          f.carried.y += stepHeight(clamp(a + go, 0, line.len), line.len) - base;
        }
      } else base = clamp(a / line.len) * UPPER_Y + (a > 0 && a < line.len ? UPPER_Y / TREADS / 2 : 0);
    } else if (f.aboard) f.carried.y += this.cabin.y - this.cabin.by;
    else base += this.deck(f.x + f.dx, f.z + f.dz, y);
    f.y = fresh || abs(base - f.y) > 1.5 || f.aboard ? base : f.y + (base - f.y) * damp(line?.k.kind === 'escalator' ? 40 : 14, this.live > 0 ? this.live : this.dt);
  }

  /** The show homes and the counters are a plank higher than the street. */
  private deck(x: number, z: number, y: number): number {
    const level = levelAt(y);
    for (const d of DECKS) if (d.level === level && inRect(d, x, z)) return 0.045;
    return 0;
  }

  private turn(f: Figure, aim: number, eager: number, most: number): void {
    const t = this.live > 0 ? min(this.live, 0.12) : this.dt * (f.key === this.facing ? 1 : 0.2);
    const by = wrap(aim - f.yaw) * damp(eager, t);
    f.yaw = wrap(f.yaw + clamp(by, -most * t, most * t));
  }

  /** Whether they have a reason to keep hold of the handle while standing still. */
  private holds(f: Figure): boolean {
    const { staff, shopper: p, cart } = f;
    if (!cart || f.companion) return cart !== null;
    if (staff) return staff.act !== 'judge' && staff.act !== 'scan';
    if (cart.kind === 'pram') return p?.state !== 'eating';
    return p !== null && (p.state === 'queued' || p.state === 'toQueue' || p.state === 'inLine' || p.state === 'paying' || p.state === 'lost' || p.ride > 0);
  }

  /** The trolley goes first and its owner follows. When they stop it is left alongside, where it is in everybody's way but theirs. */
  private push(f: Figure, w: Walker, staff: Staff | null, shopper: Shopper | null, heading: number, left: number, heavy: number): void {
    const kind = wheelsOf(staff, shopper);
    if (!kind) {
      f.cart = null;
      return;
    }
    const lead = LEAD[kind];
    if (!f.cart || f.cart.kind !== kind) f.cart = { kind, x: f.x + sin(f.yaw) * lead, y: f.y, z: f.z + cos(f.yaw) * lead, yaw: f.yaw, rest: f.yaw };
    const c = f.cart;
    const moving = f.v > 0.1;
    let aim = c.yaw;
    if (moving || left > 0.05) {
      const short = f.track.at(f.s + lead, there, w);
      const [dx, dz] = [there.x - f.x, there.z - f.z];
      aim = hypot(dx, dz) > 0.35 ? atan2(dx, dz) : heading;
      if (short > 0) {
        c.rest = this.leave(f, w, aim);
        aim += wrap(c.rest - aim) * smooth(clamp(short / (lead * 0.85)));
      }
    } else if (this.holds(f)) aim = c.rest = this.leave(f, w, c.yaw);
    const t = min(this.live, 0.12);
    const [quick, slow] = SWING[kind];
    const most = quick + (slow - quick) * heavy;
    c.yaw = wrap(c.yaw + clamp(wrap(aim - c.yaw) * damp(8, t), -most * t, most * t));
  }

  /** Which way to point it on arrival. */
  private leave(f: Figure, w: Walker, along: number): number {
    const at = POIS[w.place];
    if (!at) return along;
    if (f.staff || at.kind === 'queue' || at.kind === 'line') return at.face;
    if (at.kind === 'pay') return 0;
    if (at.kind === 'door' || at.kind === 'laneExit' || at.kind === 'outside') return along;
    // Parallel to the shelf, on whichever side has room, and preferably the way they are going next.
    const next = f.shopper?.stops[f.shopper.stop + 1];
    const to = next ? POIS[next.place] : undefined;
    let [best, score] = [at.face + PI / 2, -Infinity];
    for (const side of [1, -1]) {
      const yaw = at.face + (side * PI) / 2;
      const [ux, uz] = [sin(yaw), cos(yaw)];
      const room = openness(at.level, at.x + ux * 0.95, at.z + uz * 0.95, 0.6);
      const onward = to && to.level === at.level ? ((to.x - at.x) * ux + (to.z - at.z) * uz) / (hypot(to.x - at.x, to.z - at.z) + 0.1) : 0;
      const q = min(room, 0.45) * 4 + onward * 0.5 - abs(wrap(yaw - along)) * 0.2;
      if (q > score) [best, score] = [yaw, q];
    }
    return best;
  }

  /** Whoever came along: next to them when there is room, behind them when there is not. */
  private tag(l: Figure, c: Companion, k: number, player: Spot | null): void {
    const { live, dt } = this;
    const p = l.shopper as Shopper;
    const key = `${l.key}.${k}`;
    let f = this.figures.get(key);
    const fresh = f === undefined;
    const back = 0.72 + k * 0.62;
    if (!f) {
      l.track.at(l.s - back, there, p);
      f = this.meet(key, null, p, c, there.x, there.y, there.z, l.yaw) ?? undefined;
      if (!f) return;
      if (k % 2) f.side = -(this.figures.get(`${l.key}.0`)?.side ?? f.side);
    }
    f.seen = this.frame;
    f.shopper = p;
    f.leader = l;
    f.mood = clamp(l.mood + (chance(l.look.seed * 31 + k) - 0.5) * 0.24);
    f.waiting = l.waiting;
    const moving = l.v > 0.16;
    const [fx, fz] = [sin(l.yaw), cos(l.yaw)];
    const storey = levelAt(l.y);
    const child = c.kind === 'child';

    // Is there a chair?
    if (l.sat > 0.2 && l.place >= 0 && (p.state === 'eating' || p.state === 'looking')) {
      if (f.seat && this.seats.has(f.seat.index) && f.seat.index !== f.place) f.seat = null;
      f.seat ??= (NEIGHBOURS.get(l.place) ?? []).find((q) => !this.seats.has(q.index)) ?? null;
      if (f.seat) this.seats.add(f.seat.index);
      f.place = f.seat?.index ?? -1;
    } else {
      f.seat = null;
      f.place = -1;
    }

    let [tx, tz, aim] = [0, 0, l.yaw];
    let ease = 3.4;
    if (l.aboard) {
      const a = k * 2.2 + l.look.seed * 6;
      tx = clamp(l.x + sin(a) * 0.5, LIFT.x0 + 0.5, LIFT.x1 - 0.45);
      tz = clamp(l.z + cos(a) * 0.5, LIFT.z0 + 0.45, LIFT.z1 - 0.45);
      aim = -PI / 2;
    } else if (f.seat) {
      tx = f.seat.x;
      tz = f.seat.z;
      aim = f.seat.face;
      ease = 2.2;
    } else {
      l.track.round(l.s - back, 0.2, there, p);
      const near = child ? 0.5 : c.kind === 'elder' ? 0.52 : 0.66;
      // The trolley has one side already.
      if (!moving && l.cart && abs(wrap(l.cart.yaw - l.yaw)) > 0.6) f.side = wrap(l.cart.yaw - l.yaw) > 0 ? -1 : 1;
      const wanders = child && !moving && l.act !== 'walk' && !l.flight;
      let [bx, bz] = [l.x + fz * f.side * near + fx * (moving ? 0.04 : 0.1), l.z - fx * f.side * near + fz * (moving ? 0.04 : 0.1)];
      if (wanders) {
        const w = f.whim;
        if (this.clock > w.until) {
          const n = Math.floor(this.clock) + k * 7 + l.look.seed * 100;
          const [a, d] = [chance(n) * 2 * PI, 0.6 + chance(n + 5) * 0.75];
          [w.x, w.z] = [sin(a) * d, cos(a) * d];
          w.until = this.clock + (openness(storey, l.x + w.x, l.z + w.z, 0.4) > 0.28 && clearance(storey, l.x, l.z, l.x + w.x, l.z + w.z, 0.3) > 0.16 ? 2.4 + chance(n + 9) * 4 : 0.05);
        }
        [bx, bz] = [l.x + w.x, l.z + w.z];
      }
      const room = !l.flight && !f.flight && (f.row + this.frame) % 6 !== 0 ? f.beside > 0.5 || f.beside > 0 : !l.flight && !f.flight && openness(storey, bx, bz, 0.4) > 0.3 && clearance(storey, l.x, l.z, bx, bz, 0.3) > 0.14;
      const step = live * (room ? 1.6 : 3);
      f.beside = clamp(f.beside + (room ? max(step, 0) : -step), room ? 0.001 : 0, 1);
      const b = smooth(f.beside);
      tx = there.x + (bx - there.x) * b;
      tz = there.z + (bz - there.z) * b;
      if (wanders) aim = atan2(f.whim.x, f.whim.z) + 0.6;
      else if (!moving) aim = l.yaw - f.side * (l.act === 'stand' || l.act === 'walk' ? 0.35 : 0.22);
    }

    const [ox, oz] = [f.x, f.z];
    const away = hypot(tx - f.x, tz - f.z);
    if (fresh || away > 7 || live > 0.6) {
      f.x = tx;
      f.z = tz;
      f.vx = l.vx;
      f.vz = l.vz;
      f.last.x = f.x;
      f.last.z = f.z;
      f.last.y = l.y;
      f.yaw = l.yaw;
      f.stride.fresh = true;
      this.level(f, there.y, true);
    } else {
      // On a string: pulled towards their place, and already moving the way the leader moves.
      const steps = Math.ceil(live / 0.034);
      const [gx, gz] = f.seat ? [0, 0] : [l.vx, l.vz];
      for (let i = 0; i < steps; i++) {
        const h = live / steps;
        f.vx += ((tx - f.x) * ease * ease - 2 * ease * (f.vx - gx)) * h;
        f.vz += ((tz - f.z) * ease * ease - 2 * ease * (f.vz - gz)) * h;
        const v = hypot(f.vx, f.vz);
        const top = max(1.5, l.v + 0.9);
        if (v > top) {
          f.vx *= top / v;
          f.vz *= top / v;
        }
        f.x += f.vx * h;
        f.z += f.vz * h;
      }
      f.aboard = l.aboard && f.x > LIFT.x0 + 0.1;
      const line = lineAt(f.x, f.y, f.z);
      this.level(f, f.aboard ? this.cabin.y : line ? clamp(((f.x - line.k.foot.x) * line.ux + (f.z - line.k.foot.z) * line.uz) / line.len) * UPPER_Y : levelAt(abs(there.y - f.y) < 2 ? there.y : f.y) * UPPER_Y, false);
    }
    f.v = hypot(f.x - ox, f.z - oz) / max(live, 1e-3);
    const v = hypot(f.vx, f.vz);
    if (v > 0.3 && !(f.seat && away < 0.3)) aim = atan2(f.vx, f.vz);
    if (f.key === this.facing && player && v < 0.3) aim = atan2(player.x - f.x, player.z - f.z);
    this.turn(f, aim, v > 0.3 ? 7 : 4.5, 6);
    // Small hands get held when there are cars about, or people.
    f.hand = null;
    if (child && moving && f.beside > 0.9 && !f.flight && !l.cart && l.look.seed > 0.3 && dt >= 0) f.hand = l;
  }

  /** Personal space. The simulation lets paths cross; people on screen step aside. */
  private apart(dt: number, player: Spot | null): void {
    const list = this.list.filter((f) => f.seen === this.frame).sort((a, b) => a.x - b.x);
    const k = damp(6, min(this.live > 0 ? this.live : dt, 0.06));
    const fixed = (f: Figure): boolean => f.sat > 0.3 || f.flight !== null || f.aboard || f.act === 'drive' || f.act === 'serve' || f.act === 'cook' || f.act === 'scan' || f.act === 'valve' || f.staff?.vehicle === 'forklift';
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (fixed(a)) {
        a.dx += (0 - a.dx) * k;
        a.dz += (0 - a.dz) * k;
        continue;
      }
      let [ax, az] = [0, 0];
      const [px, pz] = [a.x + a.dx, a.z + a.dz];
      const party = a.shopper?.id;
      const shove = (x: number, z: number, room: number, weight: number, seed: number): void => {
        const [ex, ez] = [px - x, pz - z];
        const d = hypot(ex, ez);
        if (d >= room) return;
        // Exactly on top of one another: the seed decides who goes left.
        const [ux, uz] = d > 0.02 ? [ex / d, ez / d] : [cos(seed * 40), sin(seed * 40)];
        ax += ux * (room - d) * weight;
        az += uz * (room - d) * weight;
      };
      for (const way of [-1, 1]) {
        for (let j = i + way; j >= 0 && j < list.length; j += way) {
          const b = list[j];
          if (abs(b.x - a.x) > 2.6) break;
          if (abs(a.y - b.y) > 2.2 || abs(b.z - a.z) > 2.6) continue;
          const ours = party !== undefined && b.shopper?.id === party;
          const lined = a.shopper && b.shopper && a.shopper.lane > 0 && a.shopper.lane === b.shopper.lane;
          const heavy = fixed(b);
          shove(b.x + b.dx, b.z + b.dz, b.staff?.vehicle === 'forklift' ? 1.7 : ours ? 0.44 : lined ? 0.6 : 0.72, heavy ? 1 : 0.62, a.look.seed);
          if (b.cart && !ours && !lined) shove(b.cart.x, b.cart.z, 0.78, 0.8, a.look.seed);
        }
      }
      if (player && abs(player.y - a.y) < 2.2) shove(player.x, player.z, 0.85, 1.4, a.look.seed);
      let [tx, tz] = [a.dx + ax, a.dz + az];
      if (ax === 0 && az === 0) [tx, tz] = [a.dx * 0.55, a.dz * 0.55];
      const far = hypot(tx, tz);
      if (far > 0.8) [tx, tz] = [(tx / far) * 0.8, (tz / far) * 0.8];
      // Aside, but not into the shelf.
      if (far > 0.05 && openness(levelAt(a.y), a.x + tx, a.z + tz, 0.25) < 0.2) [tx, tz] = [tx * 0.3, tz * 0.3];
      a.dx += (tx - a.dx) * k;
      a.dz += (tz - a.dz) * k;
    }
  }

  // ---------------------------------------------------------------- being somebody

  private choose(f: Figure): Act {
    const { staff, shopper, companion, look } = f;
    const sim = this.sim as SimState;
    if (this.posing) return 'stand';
    if (staff?.vehicle === 'forklift') return 'drive';
    if (f.speed > 0.16 && !(f.flight?.kind === 'escalator' && f.speed < 0.3)) return 'walk';
    if (f.key === this.facing && !(staff && (staff.act === 'work' || staff.act === 'serve')) && !SEATED.has(f.act)) return f.talking > 0 ? 'talk' : shopper && f.mood < 0.34 ? 'argue' : 'listen';
    if (f.talking > 0 && !SEATED.has(f.act) && staff?.act !== 'work') return staff?.role === 'lead' || f.distance > 9 ? 'radio' : 'talk';
    if (f.flight || f.aboard) return 'stand';
    if (staff) return directStaff(staff, sim, this.clock, look.seed);
    if (!shopper) return 'stand';
    if (companion) return f.seat && hypot(f.x - f.seat.x, f.z - f.seat.z) > 0.2 ? 'stand' : directCompanion(companion, shopper, this.clock, look.seed, f.seat);
    // Not until they are there.
    if (shopper.at < shopper.path.length && shopper.state !== 'queued' && shopper.state !== 'inLine') return 'stand';
    return directShopper(shopper, this.clock, look.seed, f.cart !== null);
  }

  /** The point on somebody's face that people talk to. */
  private eyes(f: Figure, out: Spot): void {
    out.x = f.x + f.dx;
    out.y = f.y + (f.sat > 0.5 ? EYE_LEVEL - 0.44 : EYE_LEVEL) * f.look.scale;
    out.z = f.z + f.dz;
  }

  private attend(f: Figure, player: Spot | null): void {
    const { look, head } = f;
    const t = this.clock;
    const seed = look.seed;
    let [yaw, pitch] = [0.34 * sin(t * 0.31 + seed * 50) * sin(t * 0.17 + seed * 20), 0.05];
    if (f.speed > 0.3) yaw *= 1.5;
    if (f.flight?.kind === 'stair') pitch = 0.3;
    let found = false;
    const at = (x: number, y: number, z: number, most: number): void => {
      const [dx, dz] = [x - f.x - f.dx, z - f.z - f.dz];
      const rel = wrap(atan2(dx, dz) - f.yaw);
      if (abs(rel) > most) return;
      yaw = clamp(rel, -1.15, 1.15);
      pitch = clamp(-atan2(y - f.y - (EYE_LEVEL - (f.sat > 0.5 ? 0.44 : 0)) * look.scale, max(0.4, hypot(dx, dz))), -0.5, 0.6);
      found = true;
    };
    const same = player !== null && abs(player.y - f.y) < 2.2;
    if (same && player) {
      const away = hypot(player.x - f.x, player.z - f.z);
      if (f.key === this.facing && away < 7) at(player.x, player.y + 1.6, player.z, 1.7);
      else if (away < 3.4 && (f.staff !== null || seed > 0.55) && chance(Math.floor(t / 5 + seed * 9)) > 0.4) at(player.x, player.y + 1.6, player.z, 1.3);
    }
    // The people they came with, on and off, more when somebody is making a point.
    const mate = f.leader ?? (f.shopper && f.shopper.party.length > 0 ? this.figures.get(`${f.key}.0`) : undefined);
    if (!found && mate && mate.seen === this.frame && (f.act === 'talk' || f.act === 'listen' || mate.act === 'talk' || (f.act === 'eat' && sin(t * 0.9 + seed * 9) > -0.2) || chance(Math.floor(t / 3.1 + seed * 17)) > 0.68)) {
      this.eyes(mate, there);
      at(there.x, there.y, there.z, 1.6);
    }
    const t2 = this.live > 0 ? min(this.live, 0.1) : this.dt;
    const [wy, wp] = [yaw, pitch];
    // The eyes get there first.
    head.gx += (clamp((wy - head.yaw) * 2.4 + 0.25 * sin(Math.floor(t * 0.9 + seed * 7) * 4.1), -1, 1) - head.gx) * damp(16, t2);
    head.gy += (clamp((head.pitch - wp) * 2.4, -1, 1) - head.gy) * damp(16, t2);
    head.yaw += (wy - head.yaw) * damp(4.6, t2);
    head.pitch += (wp - head.pitch) * damp(4.6, t2);
  }

  private readonly ground = (x: number, z: number, out: Spot): void => {
    out.x = x;
    out.z = z;
    const line = this.line;
    if (line) {
      const { k, ux, uz, len } = line;
      const a = (x - k.foot.x) * ux + (z - k.foot.z) * uz;
      if (a > 0 && a < len) {
        let to: number;
        if (k.kind === 'escalator') {
          const shift = stepShift(k.runs, this.now);
          to = shift + Math.round((a - shift) / STEP_PITCH) * STEP_PITCH;
          out.y = stepHeight(clamp(to, 0, len), len) + 0.008;
        } else {
          const run = len / TREADS;
          const i = Math.floor(a / run);
          to = (i + 0.42) * run;
          out.y = ((i + 1) * UPPER_Y) / TREADS;
        }
        out.x += ux * (to - a);
        out.z += uz * (to - a);
        return;
      }
      out.y = a <= 0 ? (a > -1.4 && k.kind === 'escalator' ? 0.024 : 0) : UPPER_Y + (a < len + 1.3 ? 0.048 : 0);
      return;
    }
    out.y = this.floor + (this.lifted ? 0 : this.deck(x, z, this.floor));
  };
  private line: Line | null = null;
  private floor = 0;
  private lifted = false;

  private draw(f: Figure, eye: Vector3, tall: number, player: Spot | null): void {
    const { people, live, dt } = this;
    const { staff, shopper, look } = f;
    const [x, z] = [f.x + f.dx, f.z + f.dz];
    const drives = staff?.vehicle === 'forklift';
    let y = f.y;
    let [rx, rz] = [x, z];
    if (drives) {
      rx -= sin(f.yaw) * 0.4;
      rz -= cos(f.yaw) * 0.4;
      y += 0.62;
    }
    f.distance = hypot(eye.x - x, eye.y - y - 1.2, eye.z - z);
    f.talking = max(0, f.talking - dt);
    this.attend(f, player);
    this.wheels(f, x, z);
    people.place(f.row, rx, y, rz, f.y > 4.4 && x < -3.9);

    f.owed += live;
    this.ball.center.set(rx, y + 0.95, rz);
    const inView = this.frustum.intersectsSphere(this.ball);
    const size = (tall * look.scale) / f.distance;
    // Nobody is dropped; people at the far end of the hall just think a little slower.
    const wait = !inView && f.distance > 9 ? 9 : size < 60 ? 2 : 1;
    const due = f.stride.fresh || (this.frame + f.row) % wait === 0;
    if (due) this.move(f, rx, y, rz, drives);
    this.dressFor(f);
    people.show(f.row, f.parts, f.held, inView ? size : 0);

    if (shopper?.kind === 'guest' && !f.companion) this.lantern(f, rx, y, rz);
    else if (staff && this.sim?.night.open && NIGHT_POSTS[staff.id]) this.lantern(f, rx, y, rz);
    this.carries(f, rx, y, rz);
  }

  /** The feet, then the hips over them, then everything else. */
  private move(f: Figure, x: number, y: number, z: number, drives: boolean): void {
    const { people, cue, aim, pose, feet, clock } = this;
    const { look, body, stride, staff, shopper, last, carried } = f;
    const t = f.owed;
    f.owed = 0;
    const k = look.scale;
    body.x = x;
    body.y = y;
    body.z = z;
    body.yaw = f.yaw;
    body.cx = carried.x;
    body.cy = carried.y;
    body.cz = carried.z;
    body.dx = x - last.x - carried.x;
    body.dz = z - last.z - carried.z;
    if (hypot(body.dx, body.dz) > 2.4) {
      body.dx = body.dz = 0;
      stride.fresh = true;
    }
    [last.x, last.y, last.z] = [x, y, z];
    carried.x = carried.y = carried.z = 0;
    body.dt = t;
    if (t > 0) {
      const v = hypot(body.dx, body.dz) / t;
      f.speed += (v - f.speed) * damp(10, t);
    }
    body.speed = f.speed;
    this.line = f.flight ? (LINES.find((l) => l.k === f.flight) ?? null) : null;
    this.floor = f.aboard ? this.cabin.y + 0.02 : y > 2.5 ? UPPER_Y : 0;
    this.lifted = f.aboard;
    body.treads = this.line?.k.kind === 'stair' ? (2 * this.line.len) / TREADS : 0;

    // What they are doing.
    const act = this.choose(f);
    if (act !== f.act) {
      f.from.set(f.now);
      f.span = changeOver(f.act, act);
      f.act = act;
      f.blend = 0;
      f.since = 0;
    }
    const idle = max(t, this.dt * (this.live > 0 ? 0 : 0.12));
    f.since += min(idle, 0.2);
    f.blend = min(1, f.blend + idle / f.span);
    const place = f.seat ?? (POIS[f.companion ? -1 : (shopper?.place ?? -1)] as Poi | undefined);
    const heavy = f.cart ? burdenOf(staff, shopper, f.cart.kind) : 0;
    const hold = f.cart !== null && !drives && (f.speed > 0.12 || (this.holds(f) && act === 'stand')) && abs(wrap(f.cart.yaw - f.yaw)) < 0.7;
    f.grip = clamp(f.grip + (hold ? 1 : -1) * (idle / 0.32));
    cue.t = clock + look.seed * 100;
    cue.since = f.since;
    cue.speed = f.speed;
    cue.wide = f.wide;
    cue.yaw = f.head.yaw * 0.85;
    cue.pitch = f.head.pitch;
    cue.energy = staff ? 1 - staff.fatigue * 0.7 : 0.3 + f.mood * 0.7;
    cue.heavy = heavy;
    cue.gripping = f.grip;
    cue.look = look;
    cue.chill = f.outside ? 0.75 : 0;
    cue.back = drives ? 0 : (place?.rest?.back ?? 0.06);
    cue.seat = drives ? 0.46 : (place?.rest?.h ?? 0.45);
    cue.load = !f.companion && shopper && !f.cart ? loadOf(shopper).load : 'none';
    cue.beat = staff?.lane ? this.belt[staff.lane] % 1 : 0;
    play(act, cue, aim);
    if (f.cart) heave(aim, cue, f.grip);
    if (f.blend < 1) mixPose(f.now, f.from, aim, smooth(f.blend));
    else f.now.set(aim);

    const sits = SEATED.has(act);
    f.sat = clamp(f.sat + (sits ? 1 : -1) * (idle / 1.05));
    const sat = smooth(f.sat);
    body.ahead = sat * (drives ? 0.42 : max(-0.36, 0.42 - cue.back / k));
    if (sat > 0 && !drives) body.ahead *= min(1, f.since * 2 + (sits ? 0 : 1));

    if (stride.fresh) stand(stride, body, this.ground);
    walk(stride, body, this.ground);
    pose.set(f.now);
    const was = pose[J.py];
    f.wide = carry(stride, body, pose, feet, drives ? 1 : sat);
    // Hands come down with the hips.
    const drop = (pose[J.py] - was) * (1 - sat);
    pose[J.ly] += drop;
    pose[J.ry] += drop;
    if (f.grip > 0 && f.cart) this.grasp(f, x, y, z);
    if (f.flight?.kind === 'escalator' && f.speed < 0.3) this.rail(f, x, y, z);
    if (f.hand) this.holdHands(f, x, y, z);

    const at = people.offset(f.row);
    solve(pose, feet, f.yaw, k, look.head, people.data, at);
    this.express(f, act, t);
  }

  /** Both hands on the bar. */
  private grasp(f: Figure, x: number, y: number, z: number): void {
    const c = f.cart as Rolling;
    const g = HANDLE[c.kind];
    const { pose } = this;
    const k = 1 / f.look.scale;
    const [s, co] = [sin(f.yaw), cos(f.yaw)];
    const [cs, cc] = [sin(c.yaw), cos(c.yaw)];
    const m = smooth(f.grip);
    for (const side of [1, -1]) {
      const o = side === 1 ? J.lx : J.rx;
      const [hx, hz] = [c.x + cc * g.half * side + cs * g.z - x, c.z - cs * g.half * side + cc * g.z - z];
      const to = [(co * hx - s * hz) * k, (c.y + g.y - y) * k + 0.036, (s * hx + co * hz) * k - 0.074, 0.62, 1.2, -0.22, 1.2];
      for (let i = 0; i < 7; i++) pose[o + i] += (to[i] - pose[o + i]) * m;
    }
  }
  /** One hand on the rubber, as the sign asks. */
  private rail(f: Figure, x: number, y: number, z: number): void {
    const l = this.line;
    if (!l) return;
    const { pose } = this;
    const k = 1 / f.look.scale;
    const left = f.look.seed < 0.4;
    const facing = cos(f.yaw) * l.uz + sin(f.yaw) * l.ux > 0 ? 1 : -1;
    // Which side of the flight that hand is on, going up or coming down.
    const side = (left ? 1 : -1) * facing;
    const reach = l.k.width / 2 + 0.04;
    const a = (x - l.k.foot.x) * l.ux + (z - l.k.foot.z) * l.uz + 0.2 * facing;
    if (a < 0.2 || a > l.len - 0.2) return;
    const [hx, hz] = [l.k.foot.x + l.ux * a + l.uz * side * reach - x, l.k.foot.z + l.uz * a - l.ux * side * reach - z];
    const hy = (UPPER_Y * a) / l.len + 1.03 - y;
    const [s, c] = [sin(f.yaw), cos(f.yaw)];
    const o = left ? J.lx : J.rx;
    const to = [(c * hx - s * hz) * k, hy * k + 0.03, (s * hx + c * hz) * k - 0.05, 0.7, 1.15, -0.15, 0.5];
    const m = smooth(clamp(f.since * 1.6));
    for (let i = 0; i < 7; i++) pose[o + i] += (to[i] - pose[o + i]) * m;
  }
  private holdHands(f: Figure, x: number, y: number, z: number): void {
    const l = f.hand as Figure;
    const { pose } = this;
    const k = 1 / f.look.scale;
    const [hx, hz] = [(l.x + l.dx + f.x + f.dx) / 2 + sin(f.yaw) * 0.03 - x, (l.z + l.dz + f.z + f.dz) / 2 + cos(f.yaw) * 0.03 - z];
    const [s, c] = [sin(f.yaw), cos(f.yaw)];
    const lx = c * hx - s * hz;
    const o = lx > 0 ? J.lx : J.rx;
    const to = [lx * k, 0.82 * k, (s * hx + c * hz) * k, 0.5, 0.3, 0.1, 0.8];
    for (let i = 0; i < 7; i++) pose[o + i] = to[i];
    void y;
  }

  /** The face, and whatever is hanging off them. */
  private express(f: Figure, act: Act, t: number): void {
    const { people, clock } = this;
    const { look, mood, head, sway, staff } = f;
    const seed = look.seed;
    const tired = staff ? staff.fatigue : 0;
    const quick = damp(5, max(t, this.dt * 0.12));
    const glad = clamp((mood - 0.5) * 2.4, -0.95, 1) + (act === 'talk' && mood > 0.5 ? 0.2 : 0) + (look.age === 'child' && mood > 0.35 ? 0.3 : 0);
    const cross = act === 'argue' ? 1 : act === 'lost' || act === 'cold' ? -0.75 : act === 'chin' || act === 'measure' || act === 'peer' ? 0.35 : clamp((0.42 - mood) * 2.6, -0.25, 1);
    f.smile += (clamp(glad, -1, 1) - f.smile) * quick;
    f.brow += (cross - f.brow) * quick;
    const blink = (clock * 0.29 + seed * 13) % 1;
    const twice = chance(Math.floor(clock * 0.29 + seed * 13) + seed * 50) > 0.8 && blink > 0.09 && blink < 0.125;
    const lids = blink < 0.036 || twice ? 1 : clamp(0.08 + tired * 0.42 + (f.head.pitch > 0.3 ? 0.18 : 0));
    const chat = f.talking > 0 ? 0.55 + 0.45 * sin(clock * 13 + seed) * sin(clock * 7.3) : act === 'talk' || act === 'argue' ? max(0, sin(clock * 9 + seed * 9)) * 0.55 * (sin(clock * 1.1 + seed) > -0.5 ? 1 : 0) : act === 'eat' ? max(0, sin(clock * 6)) * 0.22 : 0;
    people.face(f.row, f.smile, f.brow, lids, chat, head.gx, head.gy, f.outside ? 0.75 : act === 'argue' ? 0.6 : 0.22 + 0.3 * seed, max(look.years, tired * 0.7));
    // Scarves, tails and totes: they follow, then overshoot.
    if (t > 0) {
      const h = min(t, 0.05);
      sway.vx += ((-f.vx * 0.05 - sway.x) * 90 - sway.vx * 9) * h;
      sway.vz += ((-f.vz * 0.05 - sway.z) * 90 - sway.vz * 9) * h;
      sway.x += sway.vx * h;
      sway.z += sway.vz * h;
      sway.y = 0.016 * abs(f.wide);
    }
    people.swing(f.row, clamp(sway.x, -0.14, 0.14), sway.y, clamp(sway.z, -0.14, 0.14), f.outside ? 0.014 : 0.002);
  }

  /** Mittens on at the door, whatever their mother said. */
  private dressFor(f: Figure): void {
    const out = !f.staff && f.y < 2 && (f.z + f.dz > 34.2 || f.z < -34.4);
    if (out !== f.outside) {
      f.outside = out;
      f.parts = out && f.look.mittens ? f.look.parts.map((p) => (p === PART.hands ? PART.mittens : p)) : f.look.parts;
      this.people.dress(f.row, f.look, f.parts);
    }
    f.held.length = 0;
    const p = f.blend > 0.45 && f.grip < 0.5 ? inHandFor(f.act) : undefined;
    if (p !== undefined && !(p === PART.scanner && f.staff?.lane && f.act !== 'scan')) f.held.push(p);
  }

  // ---------------------------------------------------------------- things

  private wheels(f: Figure, x: number, z: number): void {
    const { props, live } = this;
    const { staff, shopper, look } = f;
    if (staff?.vehicle === 'forklift') {
      const up = staff.act === 'work' ? 1.35 : staff.load || staff.pallet ? 0.2 : 0.06;
      f.forks += clamp(up - f.forks, -live * 0.7, live * 0.7);
      props.forklifts.put(x, f.y, z, f.yaw, 1, 1, 1, look.seed, 1, 1, 1, f.forks);
      const [px, pz] = [x + sin(f.yaw) * 1.5, z + cos(f.yaw) * 1.5];
      if (staff.pallet) props.pallet(staff.pallet, px, f.y + f.forks + 0.06, pz, f.yaw);
      else if (staff.load) stack(props, staff.load, max(1, staff.loadUnits), px, f.y + f.forks + 0.06, pz, f.yaw, look.seed);
      return;
    }
    const c = f.cart;
    if (!c) return;
    // Held things go where their owner goes. Parked ones stay where they were left.
    const lead = LEAD[c.kind];
    const [tx, tz] = [x + sin(c.yaw) * lead, z + cos(c.yaw) * lead];
    const off = hypot(tx - c.x, tz - c.z);
    if (f.v > 0.05 || this.holds(f) || off > 1.6) {
      const k = off > 2.4 ? 1 : f.grip > 0.95 ? damp(60, live) : damp(12, live);
      c.x += (tx - c.x) * k;
      c.z += (tz - c.z) * k;
    }
    c.y = f.y;
    if (f.flight) {
      const l = lineAt(c.x, f.y, c.z, 0.2);
      c.y = l ? clamp(((c.x - l.k.foot.x) * l.ux + (c.z - l.k.foot.z) * l.uz) / l.len) * UPPER_Y : f.y;
    }
    drawWheels(props, c.kind, staff, shopper, c.x, c.y, c.z, c.yaw, look.seed);
    // A trolley in one hand and the pram in the other, if there is nobody to give it to.
    if (shopper?.wheels && c.kind !== 'pram') drawWheels(props, 'pram', null, shopper, x - sin(c.yaw) * 0.86, f.y, z - cos(c.yaw) * 0.86, c.yaw + PI, look.seed);
  }

  private hold(f: Figure, left: boolean, t: number, n: number, x: number, y: number, z: number): [number, number, number] {
    const [a, b, c] = inHand(this.people.data, this.people.offset(f.row), left, t, n);
    return [a + x, b + y, c + z];
  }

  private lantern(f: Figure, x: number, y: number, z: number): void {
    const [a, b, c] = this.hold(f, false, 0.08, 0.02, x, y, z);
    this.lanterns.push({ x: a, y: b, z: c, yaw: f.yaw });
  }

  /** Whatever is in their arms right now. */
  private carries(f: Figure, x: number, y: number, z: number): void {
    const { props } = this;
    const { staff, shopper, act, look } = f;
    const middle = (): [number, number, number] => {
      const [a, b] = [this.hold(f, true, 0.09, 0.01, x, y, z), this.hold(f, false, 0.09, 0.01, x, y, z)];
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    };
    const carton = (sku: Sku, most: number): void => {
      const size = BOX[sku] ?? [0.4, 0.28, 0.32];
      const [a, b, c] = middle();
      const [w, h, d] = [min(0.62, size[0]), min(most, size[1]), min(0.36, size[2])];
      props.loads.put(a + sin(f.yaw) * 0.05, b - h * 0.45, c + cos(f.yaw) * 0.05, f.yaw, w, h, d, look.seed, 0.98, 0.95, 0.9, -1);
    };
    if (act === 'mop') {
      const [a, b, c] = this.hold(f, false, 0.09, 0.012, x, y, z);
      props.mops.put(a, b, c, f.yaw, 1, max(0.8, (b - y - 0.02) / 1.13), 1, look.seed);
      return;
    }
    if (staff) {
      if (act === 'lift' && carrying(act, f.since)) carton(this.sim?.tasks.find((t) => t.id === staff.task)?.sku ?? 'SHELF-70', 0.3);
      return;
    }
    if (!shopper || f.companion) return;
    if ((act === 'reach' || act === 'low' || act === 'stow') && carrying(act, f.since)) {
      const sku = POIS[shopper.place]?.sku;
      if (shopper.state === 'picking' && sku && sku !== 'BISTRO-PLATE') carton(sku, 0.32);
      else if (shopper.state === 'loading' && shopper.bought.length > 0) carton(shopper.bought[0], 0.32);
    }
    if (f.cart) return;
    const { load, box } = loadOf(shopper);
    const moving = act === 'walk' || act === 'stand';
    if (load === 'box' && box) {
      if (moving && f.blend > 0.5) carton(box, 0.34);
      return;
    }
    if (load === 'tray') {
      const [a, b, c] = middle();
      props.trays.put(a, b + 0.012, c, f.yaw, 1, 1, 1, look.seed);
      return;
    }
    if (load === 'none' || shopper.kind === 'guest') return;
    const pool = load === 'basket' ? props.baskets : props.carriers;
    const swing = f.wide * 0.05;
    for (const left of load === 'bags' ? [false, true] : [false]) {
      const [a, b, c] = this.hold(f, left, 0.092, 0.016, x, y, z);
      const drop = load === 'basket' ? 0.45 : 0.6;
      // Put down on the floor when the hand is wanted for something else.
      const low = b - drop < y + 0.02 || !moving;
      if (low && !moving) pool.put(x + cos(f.yaw) * (left ? 0.36 : -0.36), y + drop, z - sin(f.yaw) * (left ? 0.36 : -0.36), f.yaw + PI / 2, 1, 1, 1, look.seed, 0.16, 0.32, 0.27);
      else pool.put(a + sin(f.yaw) * swing, max(b, y + drop + 0.02), c + cos(f.yaw) * swing, f.yaw + PI / 2, 1, 1, 1, look.seed, 0.16, 0.32, 0.27);
    }
  }

  /** The conveyors: each beep moves one thing from here to there. */
  private tills(s: SimState, live: number): void {
    for (const lane of s.lanes) {
      const done = lane.current?.scanned ?? 0;
      const at = this.belt[lane.id];
      this.belt[lane.id] = !lane.current || at > done ? done : min(done, at + live / 1.7);
    }
  }

  /** What is on each belt right now: unscanned on the way in, paid for on the way out. */
  private belts(s: SimState): void {
    for (const lane of s.lanes) {
      const t = lane.current;
      if (!t) continue;
      const x = laneX(lane.id) + LANE.counterDx;
      const seed = t.shopper % 17;
      const at = this.belt[lane.id];
      for (let i = 0; i < min(7, t.items); i++) {
        const k = i - at;
        // Waiting its turn, in the cashier's hands, or sliding off towards the bags.
        const z = k >= 0 ? LANE.counterZ0 + 2.1 - k * 0.42 : k > -1 ? LANE.counterZ0 + 2.1 + smooth(-k) * (LANE.counterZ1 - LANE.counterZ0 - 3.9) : LANE.counterZ1 - 1.8 + min(1.45, (-k - 1) * 0.36);
        const big = (seed + i) % 3;
        this.props.loads.put(x - 0.1 + ((seed + i * 5) % 4) * 0.05, 0.902 + (k < 0 && k > -1 ? 0.1 * sin(-k * PI) : 0), z, ((seed + i) % 7) * 0.12 - 0.36, 0.3 + big * 0.07, 0.14 + ((seed + i * 3) % 4) * 0.05, 0.24 + big * 0.05, (i % 5) / 5, 0.98, 0.95, 0.9, -1);
      }
    }
  }

  /** Nearest person under a ray, as a standing capsule. */
  pick(o: Vector3, d: Vector3, reach: number, pad = 0.34, storey: Level | null = null): Figure | null {
    let best: Figure | null = null;
    let at = reach;
    for (const f of this.list) {
      if (storey !== null && levelAt(f.y) !== storey) continue;
      const [fx, fz] = [f.x + f.dx, f.z + f.dz];
      const [ox, oz] = [fx - o.x, fz - o.z];
      const flat = d.x * d.x + d.z * d.z;
      if (flat < 1e-6) continue;
      const t = (ox * d.x + oz * d.z) / flat;
      if (t < 0.2 || t > at) continue;
      if (hypot(o.x + d.x * t - fx, o.z + d.z * t - fz) > pad) continue;
      const y = o.y + d.y * t - f.y;
      if (y < -0.1 || y > (f.staff?.vehicle === 'forklift' ? 2.5 : 2.05 * f.look.scale)) continue;
      best = f;
      at = t;
    }
    return best;
  }
}
