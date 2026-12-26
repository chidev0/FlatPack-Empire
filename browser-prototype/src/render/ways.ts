/** Everything that runs on a rail: front doors, escalator steps, the glass lift, and the switches on the wall. */
import { SWITCHES } from '../sim/hands.ts';
import { FLIGHTS, LIFT, LIFT_AT, UPPER_Y } from '../sim/layout.ts';
import type { Lift, SimState } from '../sim/types.ts';
import { ESCALATOR_PACE } from '../sim/walk.ts';
import { Build, finish } from './build.ts';
import { SLIDERS } from './fitout.ts';
import { cabinShape, lineOf, STEP_PITCH, stepShape } from './flights.ts';
import { FLAGS } from './glsl.ts';
import { glass, solid } from './materials.ts';
import { PAINT, WOOD } from './palette.ts';
import { Pool } from './pool.ts';
import { LAYER, type Stage } from './stage.ts';

const HALF = Math.PI / 2;
const LEAF = { w: 1.62, h: 2.4 } as const;
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** The cabin eases away from a floor and eases into the next. Everybody standing in it uses the same number. */
export function cabinHeight(lift: Lift, alpha: number): number {
  const [a, b] = [lift.py, lift.y];
  if (a === b) return b;
  const leaving = a < 0.01 || a > UPPER_Y - 0.01;
  const arriving = b < 0.01 || b > UPPER_Y - 0.01;
  const t = leaving && arriving ? smooth(alpha) : leaving ? alpha * alpha : arriving ? 1 - (1 - alpha) ** 2 : alpha;
  return a + (b - a) * t;
}
export const cabinOpen = (lift: Lift, alpha: number): number => lift.popen + (lift.open - lift.popen) * Math.min(1, alpha * 1.6);

/** How far along the flight the first step is, and how high each one sits. They lie flat where they meet the floor. */
export const stepShift = (runs: number, minutes: number): number => {
  const k = ((minutes * ESCALATOR_PACE) / STEP_PITCH) * runs;
  return (k - Math.floor(k)) * STEP_PITCH;
};
export function stepHeight(z: number, len: number): number {
  const slope = UPPER_Y / len;
  const near = Math.min(1, Math.max(0, z / 0.4));
  const far = Math.min(1, Math.max(0, (len - z) / 0.4));
  return near < 1 ? slope * z * smooth(near) : far < 1 ? UPPER_Y - (UPPER_Y - slope * z) * smooth(far) : slope * z;
}

function leafShape(): Build {
  const b = new Build().home().cut(99).use(PAINT.graphite);
  const { w, h } = LEAF;
  b.box(0.025, 0.01, 0, 0.05, h - 0.02, 0.045, 0.006).box(w - 0.025, 0.01, 0, 0.05, h - 0.02, 0.045, 0.006).box(w / 2, 0.01, 0, w, 0.1, 0.045, 0.006).box(w / 2, h - 0.07, 0, w, 0.06, 0.045, 0.006);
  // The pale band at eye height, so nobody walks into the cleaner's best work.
  return b.use(PAINT.cream).box(w / 2, 1.42, 0, w - 0.1, 0.035, 0.012, 0.001);
}

/** A breaker plate with a lever a gloved hand can find in the dark. */
function switchShape(): Build {
  const b = new Build().home().cut(99);
  b.use(WOOD.birch).box(0, -0.2, 0.012, 0.3, 0.4, 0.024, 0.008).use(PAINT.graphite).box(0, -0.15, 0.036, 0.2, 0.3, 0.03, 0.01);
  b.use(PAINT.onyx).box(0, -0.09, 0.052, 0.05, 0.2, 0.006, 0.002);
  b.flag(FLAGS.MOVE).use(PAINT.amber).bar([0, 0.01, 0.05], [0, 0.01, 0.13], 0.035, 0.03).box(0, -0.022, 0.135, 0.075, 0.064, 0.035, 0.012).flag(0);
  return b.flag(FLAGS.TINT).use(finish(0xffffff, 'plain', 0.4, { glow: 2.6 })).cyl(0.068, 0.106, 0.05, 0.013, 0.008, 10).flag(0);
}

export class Ways {
  private readonly frames: Pool;
  private readonly panes: Pool;
  private readonly steps: Pool;
  private readonly cabin: Pool;
  private readonly gates: Pool;
  private readonly switches: Pool;
  /** How far each pair of front doors stands open, 0..1. */
  readonly open = SLIDERS.map(() => 0);

  constructor(stage: Stage) {
    const paint = solid({ instanced: true, soft: stage.spec.soft });
    const add = (b: ReturnType<Build['geometry']>, n: number, ...layers: number[]): Pool => {
      const pool = new Pool(b, n);
      pool.mesh = stage.add(pool.geometry, paint, LAYER.MIRRORED, ...layers);
      return pool;
    };
    const { body, door } = cabinShape();
    this.frames = add(leafShape().geometry(), SLIDERS.length * 2, LAYER.MOVING_INSTANCED);
    this.steps = add(stepShape(), 60);
    this.cabin = add(body, 1, LAYER.MOVING_INSTANCED);
    this.gates = add(door, 6);
    this.switches = add(switchShape().geometry(), SWITCHES.length);
    const pane = new Build().home().cut(99).use(finish(0xd3e2e0, 'plain', 0.08, { glow: 0.22 })).box(0.5, 0, 0, 1, 1, 0.012, 0);
    this.panes = new Pool(pane.geometry(), SLIDERS.length * 2 + 6);
    this.panes.mesh = stage.add(this.panes.geometry, glass(false, true), LAYER.MIRRORED);
    this.panes.mesh.renderOrder = 6;
  }

  update(s: SimState, alpha: number, dt: number, people: readonly { x: number; z: number; y: number; waiting?: boolean }[], player: { x: number; y: number; z: number } | null): void {
    const { frames, panes, steps, cabin, gates } = this;
    for (const p of [frames, panes, steps, cabin, gates, this.switches]) p.clear();

    SLIDERS.forEach((d, i) => {
      const near = (p: { x: number; y: number; z: number }): boolean => p.y < 2 && Math.abs(p.x - d.x) < 2.3 && Math.abs(p.z - d.z) < 2.1;
      const want = (player !== null && near(player)) || people.some((p) => !p.waiting && near(p)) ? 1 : 0;
      this.open[i] += Math.max(-dt * 0.95, Math.min(dt * 1.7, want - this.open[i]));
      const o = smooth(this.open[i]) * (LEAF.w - 0.12);
      for (const side of [1, -1]) {
        const [x, yaw] = [d.x + side * o, side === 1 ? 0 : Math.PI];
        frames.put(x, 0.012, d.z + side * 0.004, yaw, 1, 1, 1, 0.3);
        panes.put(x + side * 0.05, 0.11, d.z + side * 0.004, yaw, LEAF.w - 0.1, LEAF.h - 0.18, 1, 0.3);
      }
    });

    // The steps keep the store's time: they stop when it stops.
    for (const k of FLIGHTS) {
      if (k.kind !== 'escalator') continue;
      const { len, yaw, ux, uz } = lineOf(k);
      const shift = stepShift(k.runs, s.tick + alpha);
      for (let z = shift - STEP_PITCH; z < len + STEP_PITCH * 0.5; z += STEP_PITCH) {
        const at = Math.max(-0.1, Math.min(len + 0.1, z));
        steps.put(k.foot.x + ux * at, stepHeight(Math.max(0, Math.min(len, z)), len) + (z > len - 0.1 ? -0.004 : 0.006), k.foot.z + uz * at, yaw, 1, 1, 1, 0.5);
      }
    }

    const y = cabinHeight(s.lift, alpha);
    const ajar = smooth(cabinOpen(s.lift, alpha));
    cabin.put(LIFT_AT.x, y + 0.02, LIFT_AT.z, 0, 1, 1, 1, 0.2);
    const leaves = (x: number, at: number, open: number): void => {
      for (const side of [1, -1]) {
        const z = LIFT.doorZ + side * open * 0.64;
        gates.put(x, at, z, side === 1 ? 0 : Math.PI, 1, 1, 1, 0.4);
        // Glass runs along local x, so a quarter turn lays it along the doorway.
        panes.put(x, at + 0.12, z + side * 0.03, side === 1 ? -HALF : HALF, 0.6, 1.98, 1, 0.4);
      }
    };
    leaves(LIFT.x0 + 0.16, y + 0.02, ajar);
    for (const level of [0, 1]) leaves(LIFT.x0 + 0.02, level * UPPER_Y + 0.02, Math.abs(y - level * UPPER_Y) < 0.02 ? ajar : 0);

    for (const q of SWITCHES) {
      const on = s.lights[q.circuit];
      this.switches.put(q.x, q.y, q.z, q.yaw, 1, 1, 1, 0.1, on ? 0.12 : 1, on ? 0.75 : 0.52, on ? 0.3 : 0.06, on ? 0.075 : -0.075);
    }
    for (const p of [frames, panes, steps, cabin, gates, this.switches]) p.flush();
  }
}
