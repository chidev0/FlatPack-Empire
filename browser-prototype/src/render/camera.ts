/**
 * Two ways of standing in the store. On foot you are a person with a height and
 * a radius, on either floor or somewhere between them; on the tablet you hang
 * above a model of the place and lift the upper storey off to look underneath.
 * One key flies between them. You can also walk behind somebody for a while.
 */
import { MathUtils, type PerspectiveCamera, Vector3 } from 'three';
import { blocked, flightUnder, floorUnder, inCabin } from '../app/footing.ts';
import { type Block, clearTo } from '../app/sight.ts';
import { DECKS } from '../sim/furniture.ts';
import { inRect, type Level, STORE, UPPER_Y } from '../sim/layout.ts';
import type { SimState } from '../sim/types.ts';

export type ViewMode = 'floor' | 'tablet';

const EYE = 1.66;
const WALK = 2.7;
const RUN = 5.1;
/** Metres a second along the slope. Walking on it adds to that, as it should. */
const ESCALATOR = 0.62;

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
const { clamp, lerp, smoothstep } = MathUtils;
const wrap = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** The whole store in one look, with room at the front for the car park. */
const HOME = { x: 7, y: 0, z: 9, distance: 236, turn: 0.42, tilt: 0.82 };
const FARTHEST = 250;
/** Seconds from floor to tablet. */
const FLIGHT = 1.55;
/** Seconds for the upper storey to come away. */
const LIFT_OFF = 0.9;
/** A cut through white paper: out, then in again. */
const [OUT, IN] = [0.15, 0.3];
/** From the tablet, somebody you are following is this far away. */
const COMPANY = 46;
/** Over the shoulder on the move; three-quarters from the front once they stop, so there is a face to look at. */
const [BEHIND, BEFORE] = [0.42, 2.35];

export interface FloorInput {
  forward: number;
  right: number;
  run: boolean;
}

/** Somebody else, who may be standing in the way. */
export interface Passer {
  x: number;
  z: number;
  /** Height of the top of their hat, from the ground. */
  top: number;
  /** One of the party: they belong in the picture, just not in front of it. */
  ours: boolean;
}
/** Whoever we are walking behind, refreshed every frame by the game. */
export interface Followed {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Trolleys and children need a longer lens. */
  room: number;
  /** Cars and forklifts need a higher one. */
  high: number;
  /** Standing, sitting or parked. */
  still: boolean;
  /** Stay where you are and look after them. */
  hold: boolean;
  readonly folk: readonly Passer[];
  readonly cars: Block[];
}

export class CameraRig {
  mode: ViewMode = 'floor';
  /** 0 on foot, 1 on the tablet; `cut` and `lift` are eased from it. */
  private t = 0;
  // On foot.
  x = -30;
  z = 24;
  yaw = -2.4;
  pitch = 0.035;
  /** Height of the floor under the player. */
  ground = 0;
  private y = EYE;
  private vx = 0;
  private vz = 0;
  private bob = 0;
  private sway = 0;
  /** Counts up a unit per footfall, for the sound of shoes. */
  steps = 0;
  /** Turn towards somebody, then let go. */
  private glance: { yaw: number; pitch: number; left: number } | null = null;
  /** The lift car, handed over by the crowd so feet and floor agree. */
  readonly cabin = { liftY: 0, liftOpen: 1 };
  // On the tablet.
  readonly home = { ...HOME };
  readonly target = { ...HOME };
  private readonly orbit = { ...HOME };
  /** Which storey the tablet is showing. */
  storey: Level = 1;
  private away = 0;
  /** Share of the screen covered by panels, so the building sits in what is left. */
  readonly inset = { x: 0.1, y: 0.08 };
  // Behind somebody. Your own two feet stay exactly where they are.
  followed: Followed | null = null;
  private behind = 0;
  private readonly tail = { x: 0, y: 0, z: 0, yaw: 0, room: 0, high: 0 };
  /** Swing round the person we are following, where it is heading, and how long since a hand was on it. */
  private swing = BEHIND;
  private bound = BEHIND;
  private idle = 9;
  /** Share of the way out to the lens that is clear, and how close the player likes to be. */
  private arm = 1;
  private near = 1;
  /** Above the crowd, or in closer than the crowd: chosen with the side, eased towards. */
  private raise = 0;
  private raiseTo = 0;
  private draw = 1;
  private drawTo = 1;
  private weigh = 0;
  private rested = 0;
  /** 0 clear, 1 nothing but paper. */
  veil = 0;
  private cutting: (() => void) | null = null;
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly aimA = new Vector3();
  private readonly aimB = new Vector3();
  private readonly chase = new Vector3();
  readonly look = new Vector3(0, 0, 1);
  shake = 0;

  /** How far the roof has come off, 0..1. */
  get cut(): number {
    // The roof is out of the way before anyone has to fly through it.
    return smoothstep(this.t, 0.02, 0.36);
  }
  get lift(): number {
    return ease(clamp((this.t - 0.15) / 0.85, 0, 1));
  }
  /** How far the upper storey has been lifted off, 0..1. Only ever on the tablet. */
  get apart(): number {
    return ease(this.away) * this.cut;
  }
  get travelling(): boolean {
    return this.t > 0 && this.t < 1;
  }
  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }
  get level(): Level {
    return this.ground > UPPER_Y / 2 ? 1 : 0;
  }
  /** The floor being looked at, whichever way we are looking. */
  get showing(): Level {
    return this.mode === 'tablet' ? this.storey : this.followed ? (this.followed.y > UPPER_Y / 2 ? 1 : 0) : this.level;
  }
  /** Out of your own head, looking over somebody else's shoulder. */
  get elsewhere(): boolean {
    return this.behind > 0.5;
  }
  get inLift(): boolean {
    return inCabin(this.x, this.z) && Math.abs(this.cabin.liftY - this.ground) < 0.7;
  }

  toggle(): ViewMode {
    this.mode = this.mode === 'floor' ? 'tablet' : 'floor';
    if (this.mode === 'tablet') {
      // Rise from where you stand, onto the floor you were standing on.
      this.storey = this.level;
      this.away = this.storey === 1 ? 0 : Math.max(this.away, 0);
      Object.assign(this.target, this.home);
      if (this.t === 0) Object.assign(this.orbit, this.home);
      if (this.followed) this.accompany();
    }
    return this.mode;
  }
  snap(mode: ViewMode): void {
    this.mode = mode;
    this.t = mode === 'tablet' ? 1 : 0;
    this.away = this.storey === 0 ? 1 : 0;
    Object.assign(this.orbit, this.target);
  }
  show(storey: Level): void {
    this.storey = storey;
  }

  /** Walk the eye into the crowd somewhere else; used when picking a place from the tablet. */
  standAt(x: number, z: number, yaw: number, level: Level = 0): void {
    this.ground = level === 1 ? UPPER_Y : 0;
    [this.x, this.z] = this.free(x, z);
    this.y = this.ground + EYE;
    this.yaw = yaw;
    this.pitch = 0.02;
    this.vx = this.vz = 0;
    this.followed = this.cutting = null;
    this.behind = this.veil = 0;
  }

  turn(dx: number, dy: number): void {
    if (this.followed && this.mode === 'floor') {
      this.swing = this.bound = wrap(this.swing - dx);
      this.idle = 0;
      return;
    }
    this.glance = null;
    this.yaw = wrap(this.yaw - dx);
    this.pitch = clamp(this.pitch - dy, -1.35, 1.3);
  }
  glanceAt(x: number, y: number, z: number): void {
    const [dx, dz] = [x - this.x, z - this.z];
    this.glance = { yaw: Math.atan2(dx, dz), pitch: Math.atan2(y - this.y, Math.hypot(dx, dz)), left: 0.7 };
  }

  pan(dx: number, dy: number): void {
    // Screen pixels to floor metres, at the current height.
    const k = this.target.distance * 0.00052;
    const { turn, tilt } = this.target;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const v = dy / Math.sin(tilt);
    this.followed = null;
    this.target.x = clamp(this.target.x - (dx * c + v * s) * k, STORE.x0 - 6, STORE.x1 + 6);
    this.target.z = clamp(this.target.z - (-dx * s + v * c) * k, -50, 84);
  }
  zoom(by: number): void {
    if (this.mode === 'floor') {
      this.near = clamp(this.near * Math.exp(by), 0.62, 2.6);
      return;
    }
    this.target.distance = clamp(this.target.distance * Math.exp(by), 24, FARTHEST);
    this.target.tilt = clamp(0.6 + ((this.target.distance - 24) / (FARTHEST - 24)) * 0.24, 0.58, 0.86);
  }
  rotate(by: number): void {
    this.target.turn += by;
  }
  focus(x: number, z: number, distance = 52, level: Level = this.storey): void {
    this.storey = level;
    this.target.x = x;
    this.target.z = z;
    this.target.distance = distance;
    this.zoom(0);
  }
  showAll(): void {
    this.followed = null;
    Object.assign(this.target, this.home);
  }
  /** Go along with somebody, or come back to your own shoes. Across the store that is a cut, never a flight through the walls. */
  follow(who: Followed | null): void {
    // Whatever the last wish was, this one replaces it.
    this.cutting = null;
    if (who === this.followed) return;
    const from = this.followed ? this.tail : { x: this.x, y: this.ground, z: this.z };
    const to = who ?? { x: this.x, y: this.ground, z: this.z };
    const far = this.mode === 'floor' && (Math.hypot(to.x - from.x, to.z - from.z) > 7 || Math.abs(to.y - from.y) > 1.6);
    const go = (): void => {
      if (who) {
        Object.assign(this.tail, { x: who.x, y: who.y, z: who.z, yaw: who.yaw, room: who.room, high: who.high });
        this.swing = this.bound = who.still ? BEFORE : BEHIND;
        this.raise = this.raiseTo = 0;
        this.draw = this.drawTo = 1;
        this.idle = 9;
        this.rested = who.still ? 9 : 0;
        // Start where there is something to see, not where there is a wall.
        this.choose(who);
        this.swing = this.bound;
        this.raise = this.raiseTo;
        this.draw = this.drawTo;
        this.arm = Math.max(0.16, this.clear(this.swing, this.raise, this.draw, who));
      }
      this.followed = who;
      if (far) this.behind = who ? 1 : 0;
      if (who && this.mode === 'tablet') this.accompany();
    };
    if (far) this.cutting = go;
    else go();
  }
  /** Close enough to know them by their hat. */
  private accompany(): void {
    this.target.distance = Math.min(this.target.distance, COMPANY);
    this.zoom(0);
  }

  // ------------------------------------------------------------ walking

  /** Nearest standing room to a point, on the floor we are on. */
  private free(x: number, z: number): [number, number] {
    for (let r = 0; r < 6; r += 0.35) {
      for (let i = 0; i < 12; i++) {
        const [px, pz] = [x + Math.sin(i * 0.5236) * r, z + Math.cos(i * 0.5236) * r];
        if (!blocked(px, pz, this.ground, null, this.cabin)) return [px, pz];
        if (r === 0) break;
      }
    }
    return [x, z];
  }

  private walk(input: FloorInput, dt: number, s: SimState): void {
    if (this.glance) {
      const g = this.glance;
      this.yaw += wrap(g.yaw - this.yaw) * damp(7, dt);
      this.pitch += (g.pitch - this.pitch) * damp(7, dt);
      g.left -= dt;
      if (g.left <= 0) this.glance = null;
    }
    let len = Math.hypot(input.forward, input.right);
    // The first step brings you back to your own shoes. Only the next one goes anywhere.
    if (len > 0 && this.followed && !this.cutting) this.follow(null);
    if (this.cutting || this.behind > 0.3) {
      input = { forward: 0, right: 0, run: false };
      len = 0;
    }
    const top = input.run ? RUN : WALK;
    const [f, r] = len > 1 ? [input.forward / len, input.right / len] : [input.forward, input.right];
    const [sy, cy] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const flight = flightUnder(this.x, this.z, this.ground);
    const slope = flight?.kind === 'stair' ? 0.72 : 1;
    // Right-hand side of someone facing (sin, cos) is (-cos, sin).
    const [wx, wz] = [(sy * f - cy * r) * top * slope, (cy * f + sy * r) * top * slope];
    const grip = damp(len > 0 ? 11 : 14, dt);
    this.vx += (wx - this.vx) * grip;
    this.vz += (wz - this.vz) * grip;
    let [ex, ez] = [0, 0];
    if (flight?.kind === 'escalator') {
      const [dx, dz] = [flight.head.x - flight.foot.x, flight.head.z - flight.foot.z];
      const l = Math.hypot(dx, dz) / (flight.runs || 1);
      [ex, ez] = [(dx / l) * ESCALATOR, (dz / l) * ESCALATOR];
    }
    const [ox, oz] = [this.x, this.z];
    const n = Math.max(1, Math.ceil(((this.speed + ESCALATOR) * dt) / 0.1));
    for (let i = 0; i < n; i++) {
      const [dx, dz] = [((this.vx + ex) * dt) / n, ((this.vz + ez) * dt) / n];
      if (dx && !blocked(this.x + dx, this.z, this.ground, s, this.cabin)) this.x += dx;
      else this.vx *= 0.4;
      if (dz && !blocked(this.x, this.z + dz, this.ground, s, this.cabin)) this.z += dz;
      else this.vz *= 0.4;
      this.ground = floorUnder(this.x, this.z, this.ground, this.cabin.liftY) ?? this.ground;
    }
    const gone = Math.max(0, Math.hypot(this.x - ox, this.z - oz) - Math.hypot(ex, ez) * dt * 0.98);
    const before = Math.floor(this.bob);
    this.bob += gone / (0.74 + this.speed * 0.09);
    if (Math.floor(this.bob) !== before) this.steps++;
    this.sway += (Math.min(1, this.speed / WALK) - this.sway) * damp(8, dt);
    const { level } = this;
    const deck = DECKS.some((d) => d.level === level && inRect(d, this.x, this.z)) ? 0.03 : 0;
    // The lift is not a surprise to your knees; a stair is, slightly.
    this.y += (this.ground + EYE + deck - this.y) * (this.inLift ? 1 : damp(13, dt));
  }

  // ------------------------------------------------------------ the shot

  update(camera: PerspectiveCamera, input: FloorInput, dt: number, s: SimState): void {
    if (this.mode === 'floor' && this.t < 0.4) this.walk(input, dt, s);
    else this.vx = this.vz = 0;
    if (this.mode === 'tablet' && this.t > 0.9 && (input.forward || input.right)) this.pan(-input.right * dt * 900, input.forward * dt * 900);
    this.away = clamp(this.away + ((this.storey === 0 ? 1 : -1) * dt) / LIFT_OFF, 0, 1);

    if (this.cutting) {
      this.veil = Math.min(1, this.veil + dt / OUT);
      if (this.veil >= 1) {
        const go = this.cutting;
        this.cutting = null;
        go();
      }
    } else this.veil = Math.max(0, this.veil - dt / IN);

    const o = this.orbit;
    const g = this.target;
    const who = this.followed;
    if (who) {
      const k = damp(6.5, dt);
      const { tail } = this;
      tail.x += (who.x - tail.x) * k;
      tail.y += (who.y - tail.y) * damp(9, dt);
      tail.z += (who.z - tail.z) * k;
      if (!who.still) tail.yaw += wrap(who.yaw - tail.yaw) * damp(who.high > 1 ? 1.3 : 1.7, dt);
      tail.room += (who.room - tail.room) * damp(1.6, dt);
      tail.high += (who.high - tail.high) * damp(1.6, dt);
      if (this.mode === 'tablet') {
        g.x = who.x;
        g.z = who.z;
        this.storey = who.y > UPPER_Y / 2 ? 1 : 0;
      }
    }
    g.y = this.storey === 1 ? UPPER_Y : 0;
    const k = damp(9, dt);
    o.x += (g.x - o.x) * k;
    o.y += (g.y - o.y) * damp(4, dt);
    o.z += (g.z - o.z) * k;
    o.distance += (g.distance - o.distance) * k;
    o.turn += (g.turn - o.turn) * k;
    o.tilt += (g.tilt - o.tilt) * k;
    this.t = clamp(this.t + (this.mode === 'tablet' ? dt : -dt) / FLIGHT, 0, 1);

    const { lift } = this;
    const narrow = clamp(1.6 / camera.aspect, 1, 2.2);
    const nod = Math.sin(this.bob * Math.PI * 2) * 0.012 * this.sway;
    const rock = Math.sin(this.bob * Math.PI) * 0.014 * this.sway;
    const tremble = this.shake * 0.004;
    this.from.set(this.x - Math.cos(this.yaw) * rock, this.y + nod, this.z + Math.sin(this.yaw) * rock);
    this.look.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    // On the tablet it does not show, so there it may as well be settled.
    this.behind += ((who ? 1 : 0) - this.behind) * (this.t > 0.95 ? 1 : damp(4, dt));
    if (this.behind < 0.002 && !who) this.behind = 0;
    this.aimA.copy(this.from).addScaledVector(this.look, 9 + lift * 14);
    if (this.behind > 0) this.chaseShot(who, dt);

    const far = o.distance * narrow;
    this.to.set(o.x + Math.sin(o.turn) * Math.cos(o.tilt) * far, o.y + Math.sin(o.tilt) * far, o.z + Math.cos(o.turn) * Math.cos(o.tilt) * far);
    // The path arcs: up first, then out, so the roof has time to come away.
    const up = clamp(lift * 1.25, 0, 1);
    camera.position.set(lerp(this.from.x, this.to.x, lift ** 1.35), lerp(this.from.y, this.to.y, up ** 1.1), lerp(this.from.z, this.to.z, lift ** 1.35));
    this.aimB.set(o.x, o.y, o.z);
    this.aimA.lerp(this.aimB, clamp(lift * 1.15, 0, 1));
    if (tremble) camera.position.x += Math.sin(performance.now() * 0.05) * tremble;
    camera.up.set(0, 1, 0);
    camera.lookAt(this.aimA);
    camera.rotateZ(rock * 0.12);
    // With your back against a wall you want a wider lens.
    camera.fov = lerp(lerp(62, lerp(64, 47, smoothstep(this.arm, 0.3, 0.85)), this.behind), 19, lift);
    camera.near = lift > 0.5 ? 4 : 0.08;
    camera.far = lift > 0.02 ? 520 : 300;
    // Shift the picture, not the world, to make room for the panels.
    const { x: ix, y: iy } = this.inset;
    const wide = camera.aspect;
    if (lift > 0 && (ix || iy)) camera.setViewOffset(wide, 1, -ix * 0.5 * lift * wide, -iy * 0.5 * lift, wide, 1);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Metres out and up to the lens when nothing is in the way. */
  private boom(raise: number, draw: number): [number, number] {
    const { tail } = this;
    const reach = (2.55 + tail.room * 1.05) * this.near * draw;
    return [reach, 0.2 + reach * 0.13 + tail.high * 0.9 + raise];
  }
  /** How much of the way out is clear if the lens hangs over there. */
  private clear(swing: number, raise: number, draw: number, who: Followed | null): number {
    const { tail } = this;
    const [reach, rise] = this.boom(raise, draw);
    const angle = tail.yaw + Math.PI + swing;
    return clearTo(tail.x, tail.y + 1.5, tail.z, Math.sin(angle) * reach, rise, Math.cos(angle) * reach, this.cabin, who?.cars);
  }
  /** Of the rest of them, not just the hat: what a pillar or a counter leaves to be seen from over there. */
  private seen(swing: number, raise: number, draw: number, who: Followed): number {
    const { tail } = this;
    const [reach, rise] = this.boom(raise, draw);
    const angle = tail.yaw + Math.PI + swing;
    const [ux, uz] = [Math.sin(angle), Math.cos(angle)];
    let sum = 0;
    for (const side of [-0.42, 0.42]) {
      const [x, z] = [tail.x + uz * side, tail.z - ux * side];
      if (clearTo(x, tail.y + 0.95, z, ux * reach + tail.x - x, rise + 0.55, uz * reach + tail.z - z, this.cabin, who.cars) > 0.9) sum += 0.5;
    }
    return sum;
  }
  /** How many people's heads would be in the way, near ones counting for more. */
  private crowded(swing: number, raise: number, draw: number, who: Followed): number {
    const { tail } = this;
    const [reach, rise] = this.boom(raise, draw);
    const angle = tail.yaw + Math.PI + swing;
    const [ux, uz] = [Math.sin(angle), Math.cos(angle)];
    let sum = 0;
    for (const p of who.folk) {
      const [dx, dz] = [p.x - tail.x, p.z - tail.z];
      const along = dx * ux + dz * uz;
      const off = Math.abs(dx * uz - dz * ux);
      if (along < 0.3 || along > reach + 0.8 || off > 0.7) continue;
      const line = tail.y + 1.35 + (rise + 0.15) * Math.min(1, along / reach);
      const under = clamp((line - p.top - 0.12) / 0.45, 0, 1);
      sum += (1 - off / 0.7) * (1 - under) * (p.ours ? 0.4 : 1);
    }
    // And whoever would be breathing on the lens.
    const [ex, ez, ey] = [tail.x + ux * reach, tail.z + uz * reach, tail.y + 1.5 + rise];
    for (const p of who.folk) {
      const [dx, dz] = [p.x - ex, p.z - ez];
      const front = -(dx * ux + dz * uz);
      if (front < -0.5 || front > 1.7 || Math.abs(dx * uz - dz * ux) > 0.4 + 0.75 * Math.max(0, front)) continue;
      sum += clamp((p.top - ey + 0.75) / 0.6, 0, 1) * (1.3 - 0.5 * Math.max(0, front));
    }
    return sum;
  }

  /** The best place to watch from, right now. */
  private choose(who: Followed): void {
    const { tail } = this;
    const like = this.rested > 1.1 && tail.high < 1 ? BEFORE : BEHIND;
    let best = -9;
    for (let k = -9; k <= 9; k++) {
      const a = (k / 9) * Math.PI;
      const taste = 0.16 * Math.min(Math.abs(wrap(a - like)), Math.abs(wrap(a + like)) + 0.12) + 0.09 * Math.abs(wrap(a - this.swing));
      for (const raise of [0, 0.75]) {
        for (const draw of [1, 0.7]) {
          const free = Math.min(1, this.clear(a, raise, draw, who) * 1.08);
          const worth = free * (0.74 + 0.26 * this.seen(a, raise, draw, who)) - taste - 0.3 * Math.min(2, this.crowded(a, raise, draw, who)) - raise * 0.11 - (1 - draw) * 0.26 - (raise === this.raiseTo ? 0 : 0.03) - (draw === this.drawTo ? 0 : 0.03);
          if (worth > best) [best, this.bound, this.raiseTo, this.drawTo] = [worth, a, raise, draw];
        }
      }
    }
  }

  /** Over the shoulder, a little to one side. It looks over sofas, never through walls, and it would rather see a face than a coat. */
  private chaseShot(who: Followed | null, dt: number): void {
    const { tail } = this;
    const held = who?.hold ?? false;
    this.idle += dt;
    this.rested = who?.still ? this.rested + dt : 0;
    this.weigh -= dt;
    // Squeezed against something, look for a way out at once, whoever last touched the mouse.
    const tight = this.arm < 0.42;
    if (who && !held && (this.idle > 5 || (tight && this.idle > 0.8)) && this.weigh <= 0) {
      this.weigh = tight ? 0.15 : 0.45;
      this.choose(who);
    }
    this.swing = wrap(this.swing + wrap(this.bound - this.swing) * damp(tight ? 3.4 : 1.15, dt));
    this.raise += (this.raiseTo - this.raise) * damp(1.3, dt);
    this.draw += (this.drawTo - this.draw) * damp(1.3, dt);
    const free = this.clear(this.swing, this.raise, this.draw, who);
    // In quickly, out slowly. Nobody notices the second one.
    this.arm += (Math.max(0.16, free) - this.arm) * damp(free < this.arm ? 15 : 1.7, dt);
    const [reach, rise] = this.boom(this.raise, this.draw);
    const angle = tail.yaw + Math.PI + this.swing;
    if (!held) this.chase.set(tail.x + Math.sin(angle) * reach * this.arm, tail.y + 1.5 + rise * this.arm + (1 - this.arm) * 0.22, tail.z + Math.cos(angle) * reach * this.arm);
    this.from.lerp(this.chase, this.behind);
    // On the move look where they are going; at rest look at them.
    const ahead = this.rested > 0.4 || held ? 0.1 : 0.95;
    this.aimB.set(tail.x + Math.sin(tail.yaw) * ahead, tail.y + (tail.high > 1 ? 0.9 : 1.16 + (1 - this.arm) * 0.2), tail.z + Math.cos(tail.yaw) * ahead);
    this.aimA.lerp(this.aimB, this.behind);
  }

  /** What the moving shadow map and the rain should be centred on. */
  centre(): { x: number; y: number; z: number; radius: number } {
    if (this.t < 0.35) {
      if (this.followed) return { x: this.tail.x, y: this.tail.y, z: this.tail.z, radius: 22 };
      return { x: this.x + Math.sin(this.yaw) * 13, y: this.ground, z: this.z + Math.cos(this.yaw) * 13, radius: 25 };
    }
    const o = this.orbit;
    return { x: o.x, y: o.y, z: o.z, radius: clamp(o.distance * 0.5, 22, 62) };
  }
}
