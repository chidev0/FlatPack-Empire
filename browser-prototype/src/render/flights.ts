/** Ways up and down: two escalators, three stairs and a glass lift that takes its time. */
import { type Flight, FLIGHTS, LIFT, SLAB_UNDER, UPPER_Y } from '../sim/layout.ts';
import { Build, finish } from './build.ts';
import { PAINT, WOOD } from './palette.ts';
import type { Parts } from './shell.ts';

const PANE = finish(0xd3e2e0, 'plain', 0.08, { glow: 0.22 });
const HANDRAIL = finish(0x23262a, 'leather', 0.6);
const GROOVE = finish(0x8d9294, 'metal', 0.5, { metal: true });

/** Direction of a flight, length on plan, and the yaw that points local +z up it. */
export function lineOf(k: Flight): { len: number; yaw: number; ux: number; uz: number } {
  const [dx, dz] = [k.head.x - k.foot.x, k.head.z - k.foot.z];
  const len = Math.hypot(dx, dz);
  return { len, yaw: Math.atan2(dx, dz), ux: dx / len, uz: dz / len };
}

const PLATE = 1.3;

function escalator(p: Parts, k: Flight): void {
  const { len, yaw } = lineOf(k);
  const b = p.ground.at(k.foot.x, 0, k.foot.z, yaw).cut(99);
  const w = k.width / 2;
  const rise = (z: number): number => (UPPER_Y * z) / len;
  for (const s of [-1, 1]) {
    // Birch flank over a dark truss, and a birch curb the glass stands in.
    const x = s * (w + 0.14);
    b.use(WOOD.birch).bar([x, rise(0) - 0.12, -0.1], [x, rise(len) - 0.12, len + 0.1], 0.05, 0.66);
    b.use(PAINT.graphite).bar([s * (w + 0.04), rise(0) + 0.2, -0.3], [s * (w + 0.04), rise(len) + 0.2, len + 0.1], 0.16, 0.09);
    b.use(HANDRAIL).bar([s * (w + 0.04), rise(0) + 0.98, -0.15], [s * (w + 0.04), rise(len) + 0.98, len + 0.15], 0.085, 0.05);
    // The rail runs out level at both ends and folds under.
    for (const [z0, z1, y] of [[-0.95, -0.12, 0.98], [len + 0.12, len + 0.95, UPPER_Y + 0.98]] as const) {
      b.box(s * (w + 0.04), y - 0.025, (z0 + z1) / 2, 0.085, 0.05, z1 - z0, 0.012);
      const end = z0 < 0 ? z0 : z1;
      for (let i = 0; i < 6; i++) {
        const [a0, a1] = [(i / 6) * Math.PI, ((i + 1) / 6) * Math.PI];
        const q = (a: number): [number, number, number] => [s * (w + 0.04), y - 0.36 + Math.cos(a) * 0.36, end + (z0 < 0 ? -1 : 1) * Math.sin(a) * 0.36];
        b.bar(q(a0), q(a1), 0.085, 0.05);
      }
      b.use(PAINT.graphite).box(s * (w + 0.04), y - 0.98 + 0.045, (z0 + z1) / 2, 0.16, 0.24, z1 - z0 + 0.3, 0.02).use(HANDRAIL);
    }
    const g = p.glass.at(k.foot.x, 0, k.foot.z, yaw).cut(99).use(PANE);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const [z0, z1] = [(len * i) / n + 0.02, (len * (i + 1)) / n - 0.02];
      const gx = s * (w + 0.04);
      g.quad([gx, rise(z0) + 0.24, z0], [gx, rise(z1) + 0.24, z1], [gx, rise(z1) + 0.95, z1], [gx, rise(z0) + 0.95, z0], false);
    }
    for (const [z0, z1, y] of [[-0.95, 0, 0], [len, len + 0.95, UPPER_Y]] as const) g.quad([s * (w + 0.04), y + 0.28, z0], [s * (w + 0.04), y + 0.28, z1], [s * (w + 0.04), y + 0.95, z1], [s * (w + 0.04), y + 0.95, z0], false);
  }
  // Underside, then the comb plates people always step over a little too carefully.
  b.use(PAINT.spruce).bar([0, rise(0) - 0.34, 0.75], [0, rise(len) - 0.34, len + 0.1], k.width + 0.3, 0.42);
  b.use(GROOVE).box(0, 0.002, -0.75, k.width, 0.022, 1.5, 0.004).box(0, UPPER_Y + 0.03, len + PLATE / 2 - 0.02, k.width + 0.24, 0.024, PLATE + 0.1, 0.004);
  b.use(PAINT.amber).box(0, 0.024, -0.02, k.width, 0.006, 0.05, 0.001).box(0, UPPER_Y + 0.052, len + 0.03, k.width, 0.006, 0.05, 0.001);
}

/** One moving step, drawn at the origin with its nose at +z/2. */
export function stepShape(): ReturnType<Build['geometry']> {
  const b = new Build().home();
  b.use(GROOVE).box(0, -0.03, 0, 1.12, 0.03, 0.4, 0.004).use(PAINT.graphite).box(0, -0.2, -0.185, 1.12, 0.17, 0.02, 0.002);
  for (let i = 0; i < 14; i++) b.use(PAINT.graphite).box(-0.52 + i * 0.08, 0, 0, 0.012, 0.004, 0.39, 0);
  b.use(PAINT.amber).box(0, 0.001, 0.19, 1.12, 0.004, 0.02, 0);
  return b.geometry();
}
/** Steps in one revolution's worth of visible slope, and how far apart they sit on plan. */
export const STEP_PITCH = 0.35;

function stair(p: Parts, k: Flight): void {
  const { len, yaw } = lineOf(k);
  const b = p.ground.at(k.foot.x, 0, k.foot.z, yaw).cut(99);
  const w = k.width / 2;
  const n = Math.round(UPPER_Y / 0.172);
  const [rise, run] = [UPPER_Y / n, len / n];
  const steel = !!k.staffOnly;
  const [tread, riser] = steel ? [PAINT.graphite, null] : [WOOD.birch, PAINT.white];
  for (let i = 0; i < n; i++) {
    const [y, z] = [(i + 1) * rise, (i + 0.5) * run];
    b.use(tread).box(0, y - 0.045, z, k.width - 0.06, 0.045, run + 0.03, 0.006);
    if (riser) b.use(riser).box(0, y - rise, z - run / 2 + 0.02, k.width - 0.08, rise - 0.04, 0.02, 0.002);
    if (steel) b.use(PAINT.amber).box(0, y, z - run / 2 + 0.01, k.width - 0.1, 0.004, 0.04, 0);
  }
  for (const s of [-1, 1]) {
    b.use(steel ? PAINT.spruce : WOOD.birch).bar([s * w, -0.02, -0.02], [s * w, UPPER_Y - 0.02, len + 0.02], 0.055, 0.34);
    b.use(steel ? PAINT.amber : WOOD.birch).bar([s * w, 0.93, -0.12], [s * w, UPPER_Y + 0.93, len], 0.05, 0.06).bar([s * w, UPPER_Y + 0.93, len], [s * w, UPPER_Y + 1.0, len + PLATE], 0.05, 0.06);
    const posts = steel ? Math.round(len / 1.1) : Math.round(len / 0.145);
    b.use(steel ? PAINT.spruce : PAINT.graphite);
    for (let i = 0; i <= posts; i++) {
      const z = (len * i) / posts;
      const y = (UPPER_Y * i) / posts;
      b.box(s * w, y + 0.1, z, steel ? 0.04 : 0.016, 0.82, steel ? 0.04 : 0.016, 0.002);
    }
    if (steel) b.use(PAINT.spruce).bar([s * w, 0.5, 0], [s * w, UPPER_Y + 0.5, len], 0.03, 0.03);
  }
  // The last stride is a plate that bridges to the slab.
  b.use(steel ? PAINT.graphite : WOOD.birch).box(0, UPPER_Y - 0.03, len + PLATE / 2 - 0.02, k.width + 0.04, 0.07, PLATE + 0.06, 0.006);
}

// ---------------------------------------------------------------- the lift

export const LIFT_TOP = UPPER_Y + 3.1;

function shaft(p: Parts): void {
  const { x0, x1, z0, z1, doorZ } = LIFT;
  const tiers = [{ b: p.ground, g: p.glass, y0: 0, y1: SLAB_UNDER }, { b: p.upper, g: p.glassUp, y0: UPPER_Y, y1: LIFT_TOP }] as const;
  for (const { b, g, y0, y1 } of tiers) {
    b.home().cut(99).use(PAINT.spruce);
    for (const x of [x0, x1]) for (const z of [z0, z1]) b.slab(x - 0.06, y0, z - 0.06, x + 0.06, y1, z + 0.06, 0.008);
    for (const y of [y0, y0 + 2.42, y1 - 0.1]) {
      b.slab(x0, y, z0 - 0.05, x1, y + 0.1, z0 + 0.05, 0.006).slab(x0, y, z1 - 0.05, x1, y + 0.1, z1 + 0.05, 0.006).slab(x1 - 0.05, y, z0, x1 + 0.05, y + 0.1, z1, 0.006);
      if (y > y0) b.slab(x0 - 0.05, y, z0, x0 + 0.05, y + 0.1, z1, 0.006);
    }
    // Birch jambs where the doors are.
    b.use(WOOD.birch).slab(x0 - 0.09, y0, doorZ - 0.86, x0 + 0.05, y0 + 2.42, doorZ - 0.72, 0.01).slab(x0 - 0.09, y0, doorZ + 0.72, x0 + 0.05, y0 + 2.42, doorZ + 0.86, 0.01).slab(x0 - 0.09, y0 + 2.2, doorZ - 0.72, x0 + 0.05, y0 + 2.42, doorZ + 0.72, 0.01);
    b.use(PAINT.graphite).slab(x0 - 0.1, y0 + 1.0, doorZ + 0.9, x0 - 0.06, y0 + 1.22, doorZ + 1.0, 0.006).use(PAINT.amber).slab(x0 - 0.112, y0 + 1.08, doorZ + 0.93, x0 - 0.1, y0 + 1.13, doorZ + 0.97, 0.004);
    g.home().cut(99).use(PANE);
    g.slab(x0 + 0.06, y0 + 0.1, z0 - 0.006, x1 - 0.06, y1 - 0.1, z0 + 0.006, 0).slab(x0 + 0.06, y0 + 0.1, z1 - 0.006, x1 - 0.06, y1 - 0.1, z1 + 0.006, 0).slab(x1 - 0.006, y0 + 0.1, z0 + 0.06, x1 + 0.006, y1 - 0.1, z1 - 0.06, 0);
    g.slab(x0 - 0.006, y0 + 2.5, z0 + 0.06, x0 + 0.006, y1 - 0.1, z1 - 0.06, 0).slab(x0 - 0.006, y0 + 0.1, z0 + 0.06, x0 + 0.006, y0 + 2.42, doorZ - 0.86, 0).slab(x0 - 0.006, y0 + 0.1, doorZ + 0.86, x0 + 0.006, y0 + 2.42, z1 - 0.06, 0);
  }
  p.upper.home().cut(99).use(PAINT.spruce).slab(x0 - 0.08, LIFT_TOP, z0 - 0.08, x1 + 0.08, LIFT_TOP + 0.12, z1 + 0.08, 0.02);
}

/** The car itself, standing on y = 0 round its own middle. */
export function cabinShape(): { body: ReturnType<Build['geometry']>; door: ReturnType<Build['geometry']> } {
  const [w, d] = [LIFT.x1 - LIFT.x0 - 0.3, LIFT.z1 - LIFT.z0 - 0.3];
  const b = new Build().home();
  b.use(PAINT.graphite).box(0, -0.16, 0, w, 0.14, d, 0.02).use(WOOD.oak).box(0, -0.02, 0, w - 0.06, 0.02, d - 0.06, 0.004);
  b.use(WOOD.birch).box(0, 2.34, 0, w, 0.09, d, 0.02).box(w / 2 - 0.02, 0, 0, 0.04, 0.92, d - 0.1, 0.006);
  b.use(PAINT.brass).rod([w / 2 - 0.1, 0.98, -d / 2 + 0.15], [w / 2 - 0.1, 0.98, d / 2 - 0.15], 0.02, 0.02, 10);
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.use(PAINT.graphite).box(x * (w / 2 - 0.03), 0, z * (d / 2 - 0.03), 0.05, 2.34, 0.05, 0.006);
  b.use(finish(0xfff0d8, 'plain', 0.6, { glow: 3.4 })).box(0, 2.325, 0, w * 0.6, 0.014, 0.16, 0.002);
  // Two buttons on a birch post. Nobody has ever pressed only one of them.
  b.use(WOOD.birch).box(-w / 2 + 0.12, 0.86, 0.98, 0.05, 0.36, 0.16, 0.01).use(PAINT.graphite).box(-w / 2 + 0.15, 0.9, 0.98, 0.02, 0.28, 0.11, 0.004);
  b.use(finish(0xffc46a, 'plain', 0.5, { glow: 1.4 })).box(-w / 2 + 0.163, 1.07, 0.98, 0.012, 0.055, 0.055, 0.004).box(-w / 2 + 0.163, 0.96, 0.98, 0.012, 0.055, 0.055, 0.004);
  const q = new Build().home();
  q.use(PAINT.graphite).box(0, 0, 0, 0.04, 2.18, 0.06, 0.004).box(0, 0, 0.66, 0.04, 2.18, 0.06, 0.004).box(0, 0, 0.33, 0.04, 0.12, 0.7, 0.004).box(0, 2.1, 0.33, 0.04, 0.08, 0.7, 0.004);
  return { body: b.geometry(), door: q.geometry() };
}

export function buildFlights(p: Parts): void {
  for (const k of FLIGHTS) (k.kind === 'escalator' ? escalator : stair)(p, k);
  shaft(p);
}
