/**
 * Two ways of standing in the store. On foot you are a person with a height and
 * a radius, on either floor or somewhere between them; on the tablet you hang
 * above a model of the place and lift the upper storey off to look underneath.
 * One key flies between them. You can also walk behind somebody for a while.
 */
import { MathUtils, type PerspectiveCamera, Vector3 } from 'three';
import { blocked, flightUnder, floorUnder, inCabin } from '../app/footing.ts';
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

export interface FloorInput {
  forward: number;
  right: number;
  run: boolean;
}

/** Whoever we are walking behind, refreshed every frame by the game. */
export interface Followed {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Trolleys and children need a longer lens. */
  room: number;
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
  // Behind somebody.
  followed: Followed | null = null;
  private behind = 0;
  private readonly tail = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Swing round the person we are following. */
  private swing = 0;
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
    this.followed = null;
  }

  turn(dx: number, dy: number): void {
    if (this.followed && this.mode === 'floor') {
      this.swing = wrap(this.swing - dx);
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
  follow(who: Followed | null): void {
    if (who && !this.followed) {
      Object.assign(this.tail, { x: who.x, y: who.y, z: who.z, yaw: who.yaw });
      this.swing = 0.45;
    }
    this.followed = who;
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
    const len = Math.hypot(input.forward, input.right);
    if (len > 0) this.followed = null;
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

    const o = this.orbit;
    const g = this.target;
    const who = this.followed;
    if (who) {
      const k = damp(5, dt);
      this.tail.x += (who.x - this.tail.x) * k;
      this.tail.y += (who.y - this.tail.y) * k;
      this.tail.z += (who.z - this.tail.z) * k;
      this.tail.yaw += wrap(who.yaw - this.tail.yaw) * damp(1.6, dt);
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
    this.behind += ((who && this.mode === 'floor' ? 1 : 0) - this.behind) * damp(4, dt);
    this.aimA.copy(this.from).addScaledVector(this.look, 9 + lift * 14);
    if (this.behind > 0.002) this.chaseShot(who);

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
    camera.fov = lerp(lerp(62, 48, this.behind), 19, lift);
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

  /** Over the shoulder, a little to one side, and never through a wall if there is a shorter way. */
  private chaseShot(who: Followed | null): void {
    const { tail } = this;
    const reach = 2.9 + (who?.room ?? 0) * 0.9;
    const angle = tail.yaw + Math.PI + this.swing;
    const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
    let clear = reach;
    for (let d = 0.8; d <= reach; d += 0.25) {
      if (!blocked(tail.x + dx * d, tail.z + dz * d, Math.abs(tail.y - UPPER_Y) < 0.6 ? UPPER_Y : tail.y < 0.6 ? 0 : tail.y, null, this.cabin)) continue;
      // A sofa is not a wall: the camera goes over it.
      clear = Math.max(1.5, d - 0.25);
      break;
    }
    this.chase.set(tail.x + dx * clear, tail.y + 1.72 + (reach - clear) * 0.28, tail.z + dz * clear);
    this.from.lerp(this.chase, this.behind);
    this.aimB.set(tail.x + Math.sin(tail.yaw) * 1.4, tail.y + 1.18, tail.z + Math.cos(tail.yaw) * 1.4);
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
