/** The loop: one store, one pair of eyes, and whichever interface is on top of it. */
import { Raycaster, Vector2, Vector3 } from 'three';
import type { DeskItem } from '../commands/desk.ts';
import { CameraRig } from '../render/camera.ts';
import { Light, type Mood } from '../render/mood.ts';
import { U } from '../render/materials.ts';
import { Overlay } from '../render/overlay.ts';
import { PaperTrail } from '../render/paper.ts';
import type { Stage } from '../render/stage.ts';
import { cabinHeight, cabinOpen } from '../render/ways.ts';
import type { World } from '../render/world.ts';
import { checkPlacement, DISPLAY_GRID, displayRect } from '../sim/display.ts';
import { inRect, type Level, UPPER_Y } from '../sim/layout.ts';
import { shopperById } from '../sim/checkout.ts';
import { POOL } from '../sim/incidents.ts';
import { staffById } from '../sim/tasks.ts';
import type { Display, ScenarioId } from '../sim/types.ts';
import { Guide } from './guide.ts';
import { Input } from './input.ts';
import { drawMarks, type Placing } from './marks.ts';
import type { Session } from './session.ts';
import { FAREWELL, nextIn, type Someone, Tail } from './tail.ts';
import { pointFromAbove, pointFromFloor, same, type Target } from './targets.ts';

/** Where you are standing when the scene opens. */
const START: Record<ScenarioId, { x: number; z: number; yaw: number; level: Level }> = {
  // At the end of the crossing, with the water coming down in front of you.
  'bay1-flood': { x: 6.6, z: -3, yaw: -2.66, level: 0 },
  // Outside, in the snow, with the eight o'clock people.
  'day-one': { x: -31.2, z: 45, yaw: Math.PI + 0.1, level: 0 },
};
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How far the upper storey is raised out of the way, in metres. */
const RAISED = 15;

export interface Holding {
  target: Target;
  /** 0..1 */
  share: number;
  seconds: number;
}

/** What the interface has to answer for. */
export interface Face {
  key(code: string): boolean;
  keyUp(code: string): void;
  frame(dt: number): void;
  /** True while a panel, a form or the title is taking all the attention. */
  readonly busy: boolean;
}

export class Game {
  readonly stage: Stage;
  readonly world: World;
  readonly session: Session;
  readonly rig = new CameraRig();
  readonly overlay: Overlay;
  readonly input: Input;
  readonly light = new Light();
  private readonly paper: PaperTrail;
  hover: Target | null = null;
  /** The card or person you have open. */
  selected: Target | null = null;
  placing: Placing | null = null;
  holding: Holding | null = null;
  /** The floor under the pointer on the tablet. */
  readonly ground = { x: 0, z: 0 };
  face: Face | null = null;
  /** Takes over the mouse while an order wheel is open. */
  steer: ((dx: number, dy: number) => void) | null = null;
  /** Takes over the camera, for the title. */
  shot: ((camera: Stage['camera'], time: number) => void) | null = null;
  /** A line on the floor to somewhere the player asked for. */
  guide: Guide | null = null;
  /** Somebody you are keeping an eye on, whether or not the camera is with them. */
  tail: Tail | null = null;
  /** What the weather is doing, for whoever wants to listen to it. */
  mood: Mood = { rain: 0, snowfall: 0, snow: 0.9, cloud: 0, daylight: 1, open: 1, glare: 0 };
  time = 0;
  frames = 0;
  /** Off while something other than the clock is stepping frames. */
  adaptive = true;
  /** Smoothed frame time in milliseconds. */
  pace = 16;
  private slow = 0;
  private smooth = 0;
  private raises = 0;
  private readonly ray = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly ahead = new Vector3();
  private readonly size = { w: 1, h: 1 };
  private handHeld = false;
  private pupil = 2;

  constructor(stage: Stage, world: World, session: Session) {
    this.stage = stage;
    this.world = world;
    this.session = session;
    this.overlay = new Overlay(stage);
    this.paper = new PaperTrail(world.shop);
    stage.post.exposure.value = 2;
    this.input = new Input(stage.renderer.domElement, {
      key: (code) => this.key(code),
      keyUp: (code) => {
        if (code === 'KeyE') this.handHeld = false;
        this.face?.keyUp(code);
      },
      look: (dx, dy) => {
        if (this.steer) this.steer(dx, dy);
        else if (this.rig.mode === 'floor' && !this.shot) this.rig.turn(dx, dy);
      },
      drag: (dx, dy, turning) => {
        if (this.rig.mode !== 'tablet' || this.placing) return;
        if (turning) this.rig.rotate(-dx * 0.006);
        else this.rig.pan(dx, dy);
      },
      wheel: (delta) => {
        if (this.placing) this.turnDesk(delta > 0 ? 1 : -1);
        else if (this.rig.mode === 'tablet' || this.along) this.rig.zoom(delta * 0.0011);
      },
      click: () => this.click(),
      doubleClick: () => {
        if (this.rig.mode === 'tablet' && !this.placing && this.input.pointer.inside) this.rig.focus(this.ground.x, this.ground.z, Math.min(64, this.rig.target.distance * 0.5));
      },
      wantsMouse: () => this.rig.mode === 'floor' && !this.shot,
    });
    session.on('caption', (c) => world.crowd.speak(c.who, c.seconds));
    session.on('reset', () => this.enter());
    this.enter();
  }

  /** A new day in the same building: everybody back to their places. */
  private enter(): void {
    const { state, scenario } = this.session;
    const { crowd, props } = this.world;
    crowd.reset();
    crowd.wet = scenario === 'bay1-flood';
    props.doorsReady(state);
    this.selected = this.hover = this.placing = this.holding = this.guide = this.tail = null;
    const at = START[scenario];
    this.rig.showAll();
    this.rig.standAt(at.x, at.z, at.yaw, at.level);
    this.rig.show(at.level);
    this.rig.snap('floor');
    this.light.reset();
  }

  resize(w: number, h: number): void {
    this.size.w = w;
    this.size.h = h;
    this.stage.resize(w, h);
  }

  // ------------------------------------------------------------ doing things

  private key(code: string): boolean {
    if (this.face?.key(code)) return true;
    if (this.shot || this.face?.busy) return false;
    if (code === 'KeyE') {
      this.handHeld = true;
      this.interact();
      return true;
    }
    if (code === 'KeyQ') {
      if (this.placing) this.turnDesk(1);
      else if (this.rig.mode === 'tablet') this.rig.rotate(Math.PI / 4);
      return true;
    }
    return false;
  }

  private click(): void {
    if (this.shot || this.face?.busy) return;
    // Where the pointer is now, not where it was a frame ago.
    this.point();
    if (this.placing) this.dropDesk();
    else if (this.rig.mode === 'tablet') this.select(this.hover);
    else if (this.input.locked) this.interact();
  }

  select(t: Target | null): void {
    this.selected = t;
    if (t?.kind === 'staff' || t?.kind === 'shopper') this.world.crowd.facing = t.kind === 'staff' ? t.id : `s${t.id}`;
    else this.world.crowd.facing = null;
  }

  /** E on foot: talk, inspect, pick up, or start turning the wheel. */
  interact(): void {
    if (this.placing) {
      this.dropDesk();
      return;
    }
    const t = this.hover;
    if (!t) {
      this.select(null);
      return;
    }
    if (t.kind === 'valve') this.holding = { target: t, share: 0, seconds: 2.6 };
    else if (t.kind === 'spill') this.holding = { target: t, share: 0, seconds: 2.2 };
    else if (t.kind === 'lane' && this.session.state.lanes[t.id - 1].faultUntil > this.session.state.tick && this.rig.mode === 'floor') this.holding = { target: t, share: 0, seconds: 2.8 };
    else if (t.kind === 'desk' && this.rig.mode === 'floor') this.liftDesk();
    else if (t.kind === 'switch') this.session.hands('SWITCH_LIGHT', { circuit: t.id, on: !this.session.state.lights[t.id] });
    else if (t.kind === 'lift') this.session.hands('CALL_LIFT', { level: t.id });
    else this.select(same(this.selected, t) ? null : t);
  }

  toggleView(): void {
    this.rig.toggle();
    this.hover = null;
    this.holding = null;
    if (this.placing) this.cancelDesk();
    if (this.rig.mode === 'tablet') this.input.unlock();
    // A conversation does not survive walking off with a tablet, but a person can stay selected.
    if (this.selected && this.selected.kind !== 'staff' && this.selected.kind !== 'shopper') this.select(null);
  }

  /** Put the tablet away and follow the line. Your feet do the rest. */
  lead(x: number, z: number, level: Level, label: string): void {
    this.guide = new Guide(x, z, level, label);
    if (this.rig.mode === 'tablet') this.toggleView();
  }

  // ------------------------------------------------------------ keeping an eye on somebody

  /** The camera is with them, not with you. You are still standing where you stood. */
  get along(): boolean {
    return this.tail !== null && this.rig.followed === this.tail.at;
  }
  /** Go along with a person. With nobody in particular in mind, whoever turns in at the gate next. */
  follow(t: Target | null): Tail | null {
    const { session, world } = this;
    const s = session.state;
    const staff = t?.kind === 'staff' ? staffById(s, t.id) : undefined;
    const shopper = t?.kind === 'shopper' ? shopperById(s, t.id) : t ? undefined : nextIn(s);
    const who: Someone | null = staff ? { kind: 'staff', staff } : shopper ? { kind: 'shopper', shopper } : null;
    if (!who) return null;
    const tail = new Tail(who);
    // Nobody to look at: off shift, or the last one through the gate.
    if (!tail.update(s, session.alpha, world.crowd, 0)) return null;
    this.tail = tail;
    this.rejoin();
    return tail;
  }
  /** The camera goes along again, after a while in your own shoes. */
  rejoin(): void {
    if (!this.tail) return;
    this.hover = this.holding = null;
    this.select(null);
    if (this.placing) this.cancelDesk();
    this.rig.follow(this.tail.at);
  }
  /** Let them get on with their day. */
  letGo(): void {
    if (this.along) this.rig.follow(null);
    this.tail = null;
  }

  // ------------------------------------------------------------ the feature desk

  liftDesk(): void {
    const { x, z, rot } = this.session.state.display;
    this.select(null);
    this.placing = { at: { x, z, rot }, check: checkPlacement({ x, z, rot }) };
  }
  cancelDesk(): void {
    this.placing = null;
  }
  turnDesk(by: 1 | -1): void {
    if (!this.placing) return;
    this.placing.at.rot = ((((this.placing.at.rot + by) % 4) + 4) % 4) as Display['rot'];
  }
  private dropDesk(): DeskItem | null {
    const p = this.placing;
    if (!p || !p.check.legal) return null;
    this.placing = null;
    const was = this.session.state.display;
    if (was.x === p.at.x && was.z === p.at.z && was.rot === p.at.rot) return null;
    return this.session.order('MOVE_DISPLAY', { ...p.at });
  }
  private carryDesk(): void {
    const p = this.placing;
    if (!p) return;
    const { rig } = this;
    const reach = Math.max(1.9, Math.min(4.2, rig.pitch < -0.12 ? 1.66 / Math.tan(-rig.pitch) : 4.2));
    const [x, z] = rig.mode === 'floor' ? [rig.x + Math.sin(rig.yaw) * reach, rig.z + Math.cos(rig.yaw) * reach] : [this.ground.x, this.ground.z];
    const snap = (v: number): number => Math.round(v / DISPLAY_GRID) * DISPLAY_GRID;
    p.at.x = snap(x);
    p.at.z = snap(z);
    p.check = checkPlacement(p.at);
    // Nobody can put a desk down where they are standing.
    if (p.check.legal && rig.mode === 'floor' && inRect(displayRect(p.at), rig.x, rig.z, 0.3)) p.check = { ...p.check, legal: false, reason: 'You are standing there' };
  }

  // ------------------------------------------------------------ hands

  private work(dt: number): void {
    const h = this.holding;
    if (!h) return;
    if (!this.handHeld || !same(this.hover, h.target)) {
      h.share -= dt * 1.6;
      if (h.share <= 0) this.holding = null;
      return;
    }
    h.share += dt / h.seconds;
    if (h.share < 1) return;
    this.holding = null;
    this.handHeld = false;
    const { target } = h;
    if (target.kind === 'valve') this.session.hands('LEND_HAND', { what: 'valve', id: 0 });
    else if (target.kind === 'spill') this.session.hands('LEND_HAND', { what: 'spill', id: target.id });
    else if (target.kind === 'lane') this.session.hands('LEND_HAND', { what: 'scanner', id: target.id });
  }

  // ------------------------------------------------------------ looking

  private point(): void {
    const { rig, stage, input, session, world } = this;
    if (this.shot || rig.travelling || this.face?.busy) {
      this.hover = null;
      return;
    }
    if (rig.mode === 'floor') {
      // You cannot shake a hand from the other end of the building.
      if (rig.followed || rig.elsewhere) {
        this.hover = null;
        return;
      }
      stage.camera.getWorldDirection(this.ahead);
      // Somebody walking past does not take your hands off the wheel.
      this.hover = this.placing ? null : pointFromFloor(stage.camera.position, this.ahead, session.state, this.holding && this.handHeld ? null : world.crowd, rig.inLift);
      return;
    }
    if (!input.pointer.inside) {
      this.hover = null;
      return;
    }
    this.ndc.set((input.pointer.x / this.size.w) * 2 - 1, 1 - (input.pointer.y / this.size.h) * 2);
    this.ray.setFromCamera(this.ndc, stage.camera);
    const { target, x, z } = pointFromAbove(this.ray.ray.origin, this.ray.ray.direction, session.state, world.crowd, rig.storey);
    this.hover = this.placing ? null : target;
    this.ground.x = x;
    this.ground.z = z;
  }

  /** World point to CSS pixels. `depth` is negative behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number; depth: number } {
    const v = this.ahead.set(x, y, z).applyMatrix4(this.stage.camera.matrixWorldInverse);
    const depth = -v.z;
    v.applyMatrix4(this.stage.camera.projectionMatrix);
    return { x: (v.x * 0.5 + 0.5) * this.size.w, y: (0.5 - v.y * 0.5) * this.size.h, depth };
  }

  // ------------------------------------------------------------ a frame

  frame(dt: number): void {
    const { stage, world, session, rig, overlay } = this;
    this.time += dt;
    this.frames++;
    session.advance(dt);
    const s = session.state;
    const running = !session.paused && s.status === 'RUNNING';

    const still = this.shot !== null || this.face?.busy;
    rig.cabin.liftY = cabinHeight(s.lift, session.alpha);
    rig.cabin.liftOpen = cabinOpen(s.lift, session.alpha);
    if (this.tail) {
      this.tail.update(s, session.alpha, world.crowd, dt);
      if (this.tail.gone > FAREWELL) this.letGo();
    }
    rig.update(stage.camera, still ? { forward: 0, right: 0, run: false } : this.input.motion(), dt, s);
    if (this.shot) this.shot(stage.camera, this.time);
    const cut = this.shot ? 0 : rig.cut;
    const lift = this.shot ? 0 : rig.lift;
    const apart = this.shot ? 0 : rig.apart;
    const eye = stage.camera.position;
    U.uCut.value = cut;
    U.uLift.value = apart * RAISED;
    U.uGone.value = smooth(0.12, 0.92, apart);
    U.uCastUp.value = this.shot ? (eye.y > UPPER_Y ? 1 : 0) : rig.showing;
    if (this.shot) {
      stage.camera.getWorldDirection(this.ahead);
      stage.focus = { x: eye.x + this.ahead.x * 14, y: eye.y > UPPER_Y ? UPPER_Y : 0, z: eye.z + this.ahead.z * 14, radius: 28 };
    } else stage.focus = rig.centre();
    // Water shows you the ceiling, and yourself, but only when it is close enough to matter.
    stage.mirrored = cut < 0.5 && eye.y < UPPER_Y - 0.4 && ((s.flood !== null && !s.flood.resolvedAt && Math.hypot(eye.x - POOL.x, eye.z - POOL.z) < 26) || s.spills.some((p) => !p.cleaned && Math.hypot(eye.x - p.x, eye.z - p.z) < 12));
    stage.aoRadius = 0.55 + lift * 0.75;
    stage.post.finish.uniforms.uTilt.value = lift * 0.32;
    stage.post.finish.uniforms.uFlash.value = rig.travelling ? Math.max(0, 1 - Math.abs(cut - 0.42) * 3.2) * 0.05 : 0;

    stage.post.finish.uniforms.uVeil.value = this.shot ? 0 : smooth(0, 1, rig.veil);

    const mood = (this.mood = this.light.update(s, running ? dt * Math.max(1, session.speed) : dt, cut, eye));
    const { open, glare } = mood;
    world.tubes(this.light.tubes);
    // Eyes get used to the dark.
    if (!this.shot) this.pupil += (2 + ((1 - open) * 1.1 - glare * 0.72) * (1 - cut) - this.pupil) * (1 - Math.exp(-dt * 1.1));
    if (!this.shot) stage.post.exposure.value = this.pupil;
    this.point();
    this.work(dt);
    this.carryDesk();

    const live = running ? dt * (session.skipping ? 3 : Math.min(2.2, session.speed)) : 0;
    world.props.begin();
    if (world.props.update(s, session.alpha, Math.max(live, dt * 0.001), this.time)) stage.touchFixed();
    if (this.placing) world.props.showDesk(this.placing.at);
    const you = lift < 0.3 && !this.shot ? { x: rig.x, y: rig.ground, z: rig.z } : null;
    world.crowd.update(s, session.alpha, dt, running ? session.speed : 0, eye, stage.camera, you);
    world.props.end();
    world.ways.update(s, session.alpha, dt, world.crowd.list, you);
    world.effects.hands = world.crowd.lanterns;
    world.effects.update(s, running ? dt : dt * 0.25, this.time, mood, cut, stage.camera);
    if (this.guide && rig.mode === 'floor' && !rig.travelling && this.guide.update(rig.x, rig.ground, rig.z, rig.level, dt)) this.guide = null;
    this.paper.update(s);
    const from = s.display.from;
    if (from) {
      const r = displayRect(from);
      world.patch.set(from.x, from.z, (r.x1 - r.x0) / 2, (r.z1 - r.z0) / 2);
    } else world.patch.set(0, 0, 0, 0);

    overlay.begin();
    if (!this.shot) drawMarks(overlay, { session, rig, crowd: world.crowd, hover: this.hover, selected: this.selected, placing: this.placing, guide: rig.mode === 'floor' ? this.guide : null, time: this.time });
    overlay.end(this.time, dt, stage.camera, this.size.w);
    stage.render(this.time);
    this.face?.frame(dt);
    this.adapt(dt);
  }

  /** Trade sharpness for smoothness when a machine is struggling, and give it back carefully. */
  private adapt(dt: number): void {
    const ms = dt * 1000;
    this.pace += (Math.min(ms, 80) - this.pace) * 0.05;
    if (!this.adaptive || this.frames < 90 || document.visibilityState !== 'visible') return;
    this.slow = this.pace > 21 ? this.slow + dt : 0;
    this.smooth = this.pace < 17.2 ? this.smooth + dt : 0;
    if (this.slow > 1.2 && this.stage.scale > 0.56) {
      this.stage.rescale(Math.max(0.55, this.stage.scale * 0.86));
      this.slow = 0;
      this.pace = 17;
    } else if (this.smooth > 12 && this.stage.scale < 1 && this.raises < 3) {
      this.stage.rescale(Math.min(1, this.stage.scale * 1.12));
      this.raises++;
      this.smooth = 0;
    }
  }
}
