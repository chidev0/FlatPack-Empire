/** What a building needs before it is a shop: tills, docks, doors with rubber on them, and one red wheel. */
import { CAGE_SLOTS, DOORS, LANE, LANE_COUNT, laneX, STORE, VALVE_AT, WALL, WIDE_LANES } from '../sim/layout.ts';
import { finish } from './build.ts';
import { FLAGS } from './glsl.ts';
import { PAINT, WOOD } from './palette.ts';
import { type Parts, RISER } from './shell.ts';

const HALF = Math.PI / 2;
const N = Math.PI;
const PANE = finish(0xd3e2e0, 'plain', 0.08, { glow: 0.22 });
const SIGNAL_RED = finish(0xb0432f, 'metal', 0.6);

// ---------------------------------------------------------------- tills

/** One long birch beam over eight lanes. The numbers hang from it; so do the lights. */
export const GANTRY = { z: 21.95, y: 3.5, h: 0.42 } as const;
export const beaconAt = (lane: number): { x: number; y: number; z: number } => ({ x: laneX(lane) + 0.62, y: GANTRY.y + GANTRY.h, z: GANTRY.z });

export function buildTills(p: Parts): void {
  const b = p.tills;
  const belt = finish(0x24272a, 'leather', 0.75);
  const [z0, z1, w] = [LANE.counterZ0, LANE.counterZ1, LANE.counterW];
  for (let lane = 1; lane <= LANE_COUNT; lane++) {
    const x = laneX(lane) + LANE.counterDx;
    const [a, c] = [x - w / 2, x + w / 2];
    b.home().cut(99);
    // Painted plinth, birch top, and a stripe at trolley height for the trolleys.
    b.use(PAINT.spruce).slab(a, 0.09, z0, c, 0.82, z1, 0.02).use(PAINT.onyx).slab(a + 0.05, 0, z0 + 0.05, c - 0.05, 0.09, z1 - 0.05, 0.004);
    b.grain('up').use(finish(0xddc198, 'planks', 0.66)).slab(a - 0.012, 0.16, z0 + 0.06, a, 0.76, z1 - 0.06, 0.002).grain();
    b.use(PAINT.rubber).slab(a - 0.03, 0.3, z0 + 0.02, a - 0.01, 0.39, z1 - 0.02, 0.008);
    b.use(WOOD.birch).slab(a - 0.03, 0.82, z0 - 0.03, c + 0.03, 0.875, z1 + 0.03, 0.014);
    b.use(belt).slab(a + 0.1, 0.873, z0 + 0.05, c - 0.26, 0.885, z0 + 2.12, 0.003);
    b.use(PAINT.steel).slab(a + 0.04, 0.873, z0 + 0.03, a + 0.08, 0.94, z0 + 2.2, 0.006).slab(c - 0.24, 0.873, z0 + 0.03, c - 0.2, 0.915, z0 + 2.2, 0.006);
    // Scanner bed, screen, card terminal.
    b.slab(a + 0.08, 0.873, z0 + 2.2, c - 0.2, 0.89, z0 + 2.75, 0.004).use(finish(0x13211e, 'plain', 0.14)).slab(x - 0.24, 0.889, z0 + 2.3, x + 0.04, 0.893, z0 + 2.62, 0.002);
    const pay = LANE.payZ;
    b.use(PAINT.graphite).box(x + 0.32, 0.875, pay + 0.16, 0.05, 0.32, 0.05, 0.006).box(x + 0.32, 1.16, pay + 0.16, 0.035, 0.27, 0.4, 0.01);
    p.prints.up('till', x + 0.34, 1.175, pay + 0.16, 0.35, HALF, { glow: 1.1, rough: 0.3 }, 0.24);
    b.box(x - 0.37, 0.875, pay - 0.24, 0.028, 0.19, 0.028, 0.004).box(x - 0.39, 1.05, pay - 0.24, 0.09, 0.045, 0.17, 0.012);
    // Packing end: steel, a rail of bags, and a hook for the umbrella.
    b.use(PAINT.steel).slab(a + 0.08, 0.873, z1 - 1.6, c - 0.08, 0.883, z1 - 0.08, 0.004);
    for (let i = 0; i < 5; i++) b.use([PAINT.spruce, WOOD.ply][i % 2]).box(x - 0.24 + i * 0.045, 0.34, z1 + 0.05, 0.035, 0.44, 0.05, 0.006);
    // Impulse shelf on the queue side.
    b.use(WOOD.ply).box(x, 0.18, z0 - 0.17, 0.74, 0.03, 0.28, 0.004).box(x, 0.5, z0 - 0.15, 0.74, 0.03, 0.24, 0.004);
    for (let i = 0; i < 5; i++) b.use([PAINT.terracotta, PAINT.amber, PAINT.stone, PAINT.spruce, PAINT.blue][(i + lane) % 5]).box(x - 0.28 + i * 0.14, 0.21, z0 - 0.17, 0.1, 0.18, 0.12, 0.012).cyl(x - 0.28 + i * 0.14, 0.53, z0 - 0.15, 0.042, 0.11, 10);
    // The post that holds the beam up, and the number you queue under.
    b.use(PAINT.spruce).box(c - 0.12, 0.875, GANTRY.z, 0.07, GANTRY.y - 0.875, 0.07, 0.008);
    const lx = laneX(lane) - 0.05;
    b.use(PAINT.spruce).box(lx, 2.32, GANTRY.z, 0.94, 1.23, 0.07, 0.01).use(PAINT.graphite);
    for (const s of [-1, 1]) b.box(lx + s * 0.34, 3.53, GANTRY.z, 0.03, 0.06, 0.03, 0.002);
    p.prints.up(`lane-${lane}`, lx, 2.34, GANTRY.z - 0.038, 0.9, N, { glow: 0.12, rough: 0.9 }).up(`lane-${lane}`, lx, 2.34, GANTRY.z + 0.038, 0.9, 0, { glow: 0.12, rough: 0.9 });
    p.decals.flat(`num-${lane}`, laneX(lane), 0.004, 19.9, 0.9, 0.78, 0, { rough: 0.8 });
    if (WIDE_LANES.includes(lane)) p.decals.flat('amberline', laneX(lane) - 0.62, 0.004, 23.9, 0.06, 5, 0, { rough: 0.8 });
  }
  b.use(WOOD.birch).box((laneX(1) + laneX(LANE_COUNT)) / 2 + 0.55, GANTRY.y, GANTRY.z, laneX(LANE_COUNT) - laneX(1) + 3.6, GANTRY.h, 0.2, 0.014);
  p.prints.up('zone-tills', laneX(1) - 0.1, GANTRY.y + 0.02, GANTRY.z - 0.103, 1.55, N, { rough: 0.9 }).up('zone-tills', laneX(LANE_COUNT) + 0.9, GANTRY.y + 0.02, GANTRY.z - 0.103, 1.55, N, { rough: 0.9 });
}

// ---------------------------------------------------------------- docks

export function buildDocks(p: Parts): void {
  const { ground: low, high, prints, decals } = p;
  const [out, inner] = [STORE.z0, STORE.z0 + WALL];
  const [w, h] = [DOORS.dockWidth, DOORS.dockHeight];
  for (const d of DOORS.dock) {
    const hood = d.id === 2 ? PAINT.amber : PAINT.spruce;
    low.home().cut(99);
    for (const s of [-1, 1]) {
      // Rubber lips outside, a steel frame inside, and bollards that have earned it.
      low.use(PAINT.rubber).box(d.x + s * (w / 2 + 0.02), 0, out - 0.22, 0.42, h + 0.1, 0.46, 0.03).use(hood).box(d.x + s * (w / 2 + 0.3), 0, out - 0.2, 0.18, h + 0.45, 0.5, 0.02);
      low.use(PAINT.graphite).box(d.x + s * (w / 2 + 0.05), 0, inner + 0.04, 0.12, h + 0.1, 0.1, 0.01);
      low.use(PAINT.amber).cyl(d.x + s * (w / 2 + 0.55), 0, inner + 0.7, 0.09, 1.05, 14).use(PAINT.onyx).cyl(d.x + s * (w / 2 + 0.55), 0.62, inner + 0.7, 0.093, 0.16, 14);
      low.use(PAINT.rubber).box(d.x + s * 1.25, 0.25, out - 0.5, 0.3, 0.36, 0.16, 0.02);
    }
    low.use(PAINT.rubber).box(d.x, h - 0.28, out - 0.22, w, 0.42, 0.46, 0.03).use(hood).box(d.x, h + 0.14, out - 0.2, w + 0.78, 0.3, 0.52, 0.02);
    low.use(PAINT.graphite).box(d.x, h, inner + 0.04, w + 0.2, 0.12, 0.1, 0.01);
    // The plate that bridges the gap. It bangs. Everybody in the staff room knows which dock by the bang.
    low.use(finish(0x83888b, 'metal', 0.6, { metal: true })).slab(d.x - w / 2 + 0.2, 0, out - 0.35, d.x + w / 2 - 0.2, 0.016, inner + 1.7, 0.004);
    prints.flat('stripes', d.x, 0.019, inner + 1.62, w - 0.42, 0.16, 0, { rough: 0.8 });
    // Numbers in and out, and a low one for the overview.
    high.home().cut(3).use(PAINT.graphite).box(d.x, 4.4, inner + 0.05, 1.3, 1.3, 0.06, 0.012).box(d.x, 4.72, out - 0.04, 1.34, 1.34, 0.08, 0.012);
    prints.up(`dock-${d.id}`, d.x, 4.42, inner + 0.085, 1.26, 0, { cut: 3, rough: 0.9 }).up(`dock-${d.id}`, d.x, 4.74, out - 0.085, 1.3, N, { cut: 3, glow: 0.12, rough: 0.9 });
    prints.up(`dock-${d.id}`, d.x + w / 2 + 1.1, 1.5, inner + 0.012, 0.9, 0, { rough: 0.9 });
    // Call box, and the lamp on a stalk that looks into the trailer.
    low.home().use(PAINT.graphite).box(d.x - w / 2 - 0.95, 1.05, inner + 0.05, 0.34, 0.5, 0.09, 0.01).use(finish(0x4fbf6d, 'plain', 0.4, { glow: d.open ? 2 : 0.1 })).cyl(d.x - w / 2 - 1.02, 1.42, inner + 0.1, 0.03, 0.02, 10);
    low.use(SIGNAL_RED).cyl(d.x - w / 2 - 0.88, 1.42, inner + 0.1, 0.03, 0.02, 10).use(PAINT.amber).rod([d.x - w / 2 - 0.5, 2.9, inner + 0.06], [d.x - w / 2 - 0.35, 3, inner + 0.75], 0.018, 0.018, 8);
    decals.flat('keepclear', d.x, 0.004, inner + 3.1, 4.4, 2.6, 0, { rough: 0.8 });
  }
  // Strip curtains in the two gates, heavy as wet laundry.
  for (const g of DOORS.gates) {
    const strip = finish(0xdfe6dc, 'plain', 0.24, { glow: 0.3 });
    const n = Math.round((g.x1 - g.x0) / 0.27);
    for (let i = 0; i < n; i++) p.glass.home().cut(1.6).use(strip).box(g.x0 + ((i + 0.5) * (g.x1 - g.x0)) / n, 0.14 + (i % 3) * 0.02, DOORS.gateZ - 0.09 + (i % 2) * 0.012, (g.x1 - g.x0) / n + 0.03, DOORS.gateHeight - 0.2, 0.004, 0.001);
    low.home().cut(99);
    for (const x of [g.x0 - 0.12, g.x1 + 0.12]) low.use(PAINT.amber).cyl(x, 0, DOORS.gateZ + 0.45, 0.09, 1.05, 14).use(PAINT.onyx).cyl(x, 0.62, DOORS.gateZ + 0.45, 0.093, 0.16, 14).use(PAINT.amber).cyl(x, 0, DOORS.gateZ - 0.63, 0.09, 1.05, 14);
    const mid = (g.x0 + g.x1) / 2;
    high.home().cut(1.6).use(PAINT.graphite).box(mid, 3.68, DOORS.gateZ + 0.03, 2.5, 0.78, 0.05, 0.01);
    prints.up('gates', mid, 3.7, DOORS.gateZ + 0.058, 2.44, 0, { cut: 1.6, rough: 0.9 }).up('receiving', mid, 3.7, DOORS.gateZ - 0.21, 2.4, N, { cut: 1.6, rough: 0.9 });
    decals.flat('stripes', mid, 0.004, DOORS.gateZ + 0.35, g.x1 - g.x0, 0.24, 0, { rough: 0.8 });
  }
  // The cage: numbered places for things that were fine when they left.
  prints.up('quarantine', 43.93, 1.55, -31.8, 2.2, -HALF, { rough: 0.9, both: true });
  low.home().cut(99).use(PAINT.graphite).box(43.99, 1.52, -31.8, 0.03, 0.78, 2.28, 0.006);
  for (const q of CAGE_SLOTS) {
    for (const s of [-1, 1]) decals.flat('violetline', q.x + s * 0.76, 0.004, q.z, 0.05, 1.3, 0, { rough: 0.8 }).flat('violetline', q.x, 0.004, q.z + s * 0.64, 1.56, 0.05, 0, { rough: 0.8 });
  }
}

// ---------------------------------------------------------------- doors people come in by

const panes = (p: Parts, x0: number, x1: number, z: number, h: number, open: readonly [number, number]): void => {
  // Fixed glass either side of the leaves, and a transom that rattles in a north wind.
  const b = p.ground.home().cut(99).use(PAINT.graphite);
  for (const x of [x0 + 0.04, open[0], open[1], x1 - 0.04]) b.box(x, 0, z, 0.08, h, 0.12, 0.008);
  b.slab(x0, h - 0.12, z - 0.07, x1, h, z + 0.07, 0.008).slab(x0, 2.4, z - 0.07, x1, 2.52, z + 0.07, 0.008);
  for (const [a, c] of [[x0 + 0.08, open[0] - 0.04], [open[1] + 0.04, x1 - 0.08]] as const) if (c - a > 0.1) p.glass.home().cut(99).use(PANE).slab(a, 0.06, z - 0.006, c, 2.4, z + 0.006, 0.001);
  p.glass.home().cut(99).use(PANE).slab(x0 + 0.08, 2.52, z - 0.006, x1 - 0.08, h - 0.12, z + 0.006, 0.001);
};
/** Doorways with sliding leaves: where the gap is, and how wide. The leaves themselves live with the moving things. */
export const SLIDERS = [
  { id: 'outer', x: -32.9, z: STORE.z1 - 0.18, w: 3.2 },
  { id: 'inner', x: -32.9, z: DOORS.entrance.inner + 0.05, w: 3.2 },
  { id: 'leave', x: 0.8, z: STORE.z1 - 0.18, w: 3.2 },
] as const;

export function buildDoors(p: Parts): void {
  const { ground: low, prints } = p;
  const { entrance: e, leave: l, exit } = DOORS;
  panes(p, e.x0, e.x1, SLIDERS[0].z, e.h, [SLIDERS[0].x - 1.6, SLIDERS[0].x + 1.6]);
  panes(p, l.x0, l.x1, SLIDERS[2].z, l.h, [SLIDERS[2].x - 1.6, SLIDERS[2].x + 1.6]);
  low.home().cut(99).use(PAINT.graphite).box(SLIDERS[1].x, 2.4, SLIDERS[1].z, 3.24, 0.12, 0.14, 0.008);
  // Matting the length of the porch: two metres of winter stops here, more or less.
  low.use(finish(0x35393b, 'rug', 1)).slab(e.x0 - 0.2, 0, 30.72, e.x1 + 0.2, 0.012, 33.6, 0.004).slab(e.x0 + 0.4, 0, 27.4, e.x1 - 0.4, 0.058, 30.4, 0.004).slab(l.x0 + 0.4, 0, 30.6, l.x1 - 0.4, 0.012, 33.6, 0.004);
  prints.up('doors', -35.05, 1.15, SLIDERS[0].z + 0.02, 0.62, 0, { rough: 0.4 }).up('doors', -30.75, 1.15, SLIDERS[0].z + 0.02, 0.62, 0, { rough: 0.4 });

  // Emergency exit, lit and never blocked.
  const xi = STORE.x1 - WALL;
  low.home().use(PAINT.spruce).slab(STORE.x1 - 0.1, 0, exit.z - 0.68, STORE.x1 - 0.02, 2.29, exit.z + 0.68, 0.01).use(PAINT.steel).box(STORE.x1 - 0.15, 1.02, exit.z, 0.05, 0.05, 1.1, 0.01);
  low.use(PAINT.graphite).box(xi - 0.02, 2.42, exit.z, 0.03, 0.41, 0.76, 0.006);
  prints.up('exitrun', xi - 0.04, 2.45, exit.z, 0.7, -HALF, { glow: 2.2 });
  p.decals.flat('keepclear', xi - 0.9, 0.004, exit.z, 1.5, 1.35, HALF, { rough: 0.8 });

  // The staff door off the bend, with the light that is always on.
  const s = DOORS.staff;
  low.use(PAINT.spruce).slab(s.x + 0.12, 0, s.z0, s.x + 0.18, 2.12, s.z1, 0.008).use(PAINT.steel).box(s.x + 0.08, 1, s.z0 + 0.14, 0.05, 0.05, 0.16, 0.01);
}

// ---------------------------------------------------------------- the red wheel

/** The Bay 1 shut-off, on the riser, where anybody could reach it. */
export function buildValve(p: Parts): void {
  const { x, y, z } = VALVE_AT;
  const { ground: low } = p;
  const [rz, wz] = [RISER.z, z + 0.12];
  low.home().cut(99).use(SIGNAL_RED).rod([x, 0, rz], [x, RISER.y, rz], 0.055, 0.055, 14).rod([x, y, rz], [x, y, wz], 0.022, 0.022, 10);
  for (const q of [0.55, 2.4]) low.use(PAINT.steel).rod([x, q, rz], [x, q + 0.07, rz], 0.072, 0.072, 14, true);
  low.use(PAINT.graphite).box(x, y - 0.09, rz, 0.17, 0.18, 0.14, 0.02).use(SIGNAL_RED);
  const rim = (i: number): [number, number, number] => [x + Math.sin((i / 18) * 2 * N) * 0.16, y + Math.cos((i / 18) * 2 * N) * 0.16, wz];
  for (let i = 0; i < 18; i++) low.rod(rim(i), rim(i + 1), 0.0135, 0.0135, 7);
  for (let i = 0; i < 18; i += 6) low.bar([x, y, wz], rim(i), 0.018, 0.012);
  low.use(PAINT.graphite).box(x + 0.62, 1.42, rz + 0.012, 0.6, 0.35, 0.02, 0.004);
  p.prints.up('shutoff', x + 0.62, 1.435, rz + 0.026, 0.57, 0, { rough: 0.8 });
  // A bulkhead lamp in its cage, so the wheel can be found by somebody ankle deep.
  low.use(PAINT.graphite).box(x, 2.62, rz + 0.05, 0.2, 0.26, 0.12, 0.02).flag(FLAGS.LAMP).use(finish(0xfff0d4, 'plain', 0.4, { glow: 5 })).blob(x, 2.75, rz + 0.13, 0.06, 0.08, 0.05, 0, 10).flag(0);
}

export function buildFitout(p: Parts): void {
  buildTills(p);
  buildDocks(p);
  buildDoors(p);
  buildValve(p);
}
