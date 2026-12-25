/**
 * Port Verran beyond the doors: a car park in the snow, a coast road with a bus
 * on it, granite, cold water, and across the bay the neighbour with the violet
 * sign. Lorries come round the back, where customers are not.
 */
import { BUS_STOP, CART_SHELTERS, DOORS, dockX, PARK, PARKING, STORE } from '../sim/layout.ts';
import { Build, finish } from './build.ts';
import { STREET_LAMPS } from './fixtures.ts';
import { FLAGS } from './glsl.ts';
import { solid } from './materials.ts';
import { PAINT, WINDOWS_WARM, WOOD } from './palette.ts';
import { Pool } from './pool.ts';
import { SLIDERS } from './fitout.ts';
import type { Parts } from './shell.ts';
import { LAYER, type Stage } from './stage.ts';
import { birchShape, shrub, spruceShape } from './trees.ts';

const N = Math.PI;
const HALF = N / 2;
const KERB = finish(0x9b9a94, 'concrete', 0.9);
const GRANITE = [finish(0x8d8a86, 'concrete', 0.95), finish(0x7c7b7a, 'concrete', 0.95), finish(0x9a928a, 'concrete', 0.95)];
const DRIFT = finish(0xc9d2dc, 'plaster', 0.98);
const TAR = finish(0x33363a, 'planks', 0.85);

const rnd = (seed: number): (() => number) => {
  let k = (seed * 9277 + 11) >>> 0;
  return () => {
    k = (Math.imul(k, 1664525) + 1013904223) >>> 0;
    return k / 4294967296;
  };
};

export function buildOutside(p: Parts): void {
  const { outside: b, prints, decals } = p;
  const r = rnd(5);
  const paint = { rough: 0.8 };
  b.home().cut(99);

  // ---- the front of the store
  prints.up('facade', -20.6, 8.9, STORE.z1 + 0.02, 12.2, 0, { rough: 0.9, glow: 0.35 });
  for (const [x0, x1, deep] of [[-37.4, -28.4, 3.4], [-3.9, 5.5, 2.7]] as const) {
    // A birch porch: four legs, a slatted lid, and a light that finds the ice for you.
    b.use(WOOD.birch);
    for (const x of [x0 + 0.2, x1 - 0.2]) for (const z of [STORE.z1 + deep - 0.25]) b.slab(x - 0.11, 0, z - 0.11, x + 0.11, 3.35, z + 0.11, 0.012);
    for (const z of [STORE.z1 + 0.12, STORE.z1 + deep - 0.25]) b.slab(x0, 3.35, z - 0.09, x1, 3.62, z + 0.09, 0.012);
    for (let x = x0 + 0.14; x < x1; x += 0.36) b.slab(x - 0.03, 3.62, STORE.z1, x + 0.03, 3.74, STORE.z1 + deep, 0.006);
    b.use(PAINT.graphite).slab(x0 - 0.1, 3.74, STORE.z1, x1 + 0.1, 3.8, STORE.z1 + deep + 0.1, 0.01);
    b.flag(FLAGS.LAMP).use(finish(0xffe0b4, 'plain', 0.6, { glow: 3 })).slab(x0 + 1.2, 3.56, STORE.z1 + 1.4, x1 - 1.2, 3.6, STORE.z1 + 1.5, 0.004).flag(0);
  }
  prints.up('entrance', SLIDERS[0].x, 2.66, STORE.z1 + 3.4 - 0.13, 1.9, 0, { rough: 0.9 });
  prints.up('exit', SLIDERS[2].x, 2.68, STORE.z1 + 2.7 - 0.13, 1.4, 0, { rough: 0.9 });
  b.home().use(PAINT.spruce).slab(SLIDERS[0].x - 1.02, 2.6, STORE.z1 + 3.14, SLIDERS[0].x + 1.02, 3.26, STORE.z1 + 3.24, 0.01).slab(SLIDERS[2].x - 0.78, 2.62, STORE.z1 + 2.44, SLIDERS[2].x + 0.78, 3.2, STORE.z1 + 2.54, 0.01);
  // Banners. Three, because two looked like an accident.
  for (const [i, x] of [-25.4, -22.6, -19.8].entries()) {
    b.home().use(PAINT.graphite).cyl(x, 0, 41.2, 0.16, 0.2, 14).use(PAINT.cream).rod([x, 0.1, 41.2], [x, 8.4, 41.2], 0.055, 0.035, 10).rod([x, 8.1, 41.2], [x + 1.36, 8.1, 41.2], 0.018, 0.018, 7);
    for (const s of [-1, 1]) prints.up(`flag-${i}`, x + 0.76, 4.1, 41.2 + s * 0.004, 1.3, s > 0 ? 0 : N, { rough: 0.95 });
    b.use(PAINT.cream).box(x + 0.76, 4.1, 41.2, 1.3, 3.9, 0.004, 0.001);
  }
  // Benches, planters with something evergreen in them, a bicycle that belongs to nobody.
  for (const x of [-14.5, -9, 12, 19.6, 27.2]) {
    b.home().use(WOOD.oak);
    for (let i = 0; i < 4; i++) b.slab(x - 1, 0.42, 35.5 + i * 0.13, x + 1, 0.46, 35.6 + i * 0.13, 0.006);
    b.use(PAINT.graphite).slab(x - 0.8, 0, 35.54, x - 0.72, 0.42, 35.94, 0.006).slab(x + 0.72, 0, 35.54, x + 0.8, 0.42, 35.94, 0.006);
  }
  for (const x of [-11.8, 15.8, 23.4, 31, 38, 44]) {
    b.home().use(WOOD.birch).slab(x - 0.8, 0, 35.3, x + 0.8, 0.62, 36.1, 0.014).use(PAINT.soil).slab(x - 0.72, 0.5, 35.38, x + 0.72, 0.6, 36.02, 0.004);
    shrub(b, x - 0.4, 35.7, 0.8, Math.round(x) + 3);
    shrub(b, x + 0.4, 35.7, 0.62, Math.round(x) + 9);
  }
  bicycle(b, 47.6, 35.3);
  snowman(b, 50.4, 38.4);

  // ---- crossing and kerbs
  for (let i = 0; i < 9; i++) decals.flat('line', -35.8 + i * 0.75, 0.006, 48.8, 0.42, 3.4, 0, paint);
  for (let i = 0; i < 9; i++) decals.flat('line', -2.6 + i * 0.75, 0.006, 48.8, 0.42, 3.4, 0, paint);
  b.home().use(KERB).slab(-46, 0, 46.3, PARK.x0 + 0.4, 0.11, 46.5, 0.02).slab(-28.8, 0, 46.3, -3.4, 0.11, 46.5, 0.02).slab(4.2, 0, 46.3, 60.4, 0.11, 46.5, 0.02);

  // ---- the car park
  for (const q of PARKING) {
    decals.flat('line', q.x - PARK.pitch / 2, 0.006, q.z, 0.09, 4.7, 0, paint);
    if (q.z < 53 && q.x < -28) decals.flat('access', q.x, 0.006, q.z, 1.5, 1.5, 0, paint);
  }
  for (const [i, lane] of PARK.lanes.entries()) for (const x of [44, 18, -8, -30]) decals.flat('go', x, 0.006, lane - 0.8 - i * 0.1, 1.4, 2.6, -HALF, paint);
  for (const [z, row] of [[52, 0], [64, 1], [69.6, 2], [81.6, 3]] as const) {
    prints.up(`row-${row}`, PARK.x0 + 0.5 * PARK.pitch, 2.3, z + 0.06, 0.95, 0, { rough: 0.9 }).up(`row-${row}`, PARK.x0 + 0.5 * PARK.pitch, 2.3, z - 0.06, 0.95, N, { rough: 0.9 });
    const x = PARK.x0 + 0.5 * PARK.pitch;
    b.home().use(PAINT.spruce).box(x, 2.27, z, 1, 1.28, 0.1, 0.01).use(PAINT.graphite).rod([x, 0, z], [x, 2.3, z], 0.045, 0.045, 10);
  }
  // Islands with a tree on them, and the snow the plough had to put somewhere.
  for (const gap of PARK.gaps) {
    if (gap === 11 || gap === 12 || gap === 21 || gap === 22) continue;
    const x = PARK.x0 + (gap + 0.5) * PARK.pitch;
    for (const z of [64, 69.6]) b.home().use(KERB).slab(x - 1.2, 0, z - 2.3, x + 1.2, 0.13, z + 2.3, 0.05);
  }
  const heaps: [number, number, number][] = [[-39.6, 50.4, 1.5], [-39.2, 66.8, 1.9], [55.2, 66.8, 1.7], [54.4, 50.6, 1.3], [53, 84.6, 1.5], [-37, 84.7, 1.2], [58.8, 40.2, 1.6], [-43.4, 38, 1.4], [50.2, -52.6, 1.8], [3.4, -58.4, 1.5]];
  for (const [x, z, h] of heaps) for (let i = 0; i < 4; i++) b.at(x, 0, z).use(DRIFT).blob((r() - 0.5) * h * 2.2, h * 0.12, (r() - 0.5) * h * 1.5, h * (0.8 + r() * 0.5), h * (0.34 + r() * 0.3), h * (0.7 + r() * 0.4), 0.2, 12, i + Math.round(x * 3));

  for (const [i, q] of CART_SHELTERS.entries()) {
    // Corrugated roof, birch rails, room for twenty and one person out of the wind.
    b.home().use(PAINT.spruce);
    for (const x of [q.x - 1.35, q.x + 1.7]) for (const z of [q.z - 2.3, q.z + 2.3]) b.rod([x, 0, z], [x, 2.2, z], 0.035, 0.035, 8);
    b.use(PAINT.graphite).slab(q.x - 1.6, 2.2, q.z - 2.6, q.x + 1.95, 2.28, q.z + 2.6, 0.01).use(WOOD.birch);
    for (const x of [q.x - 1.35, q.x + 0.78]) for (const y of [0.42, 0.86]) b.slab(x - 0.03, y, q.z - 2.3, x + 0.03, y + 0.09, q.z + 2.3, 0.008);
    b.slab(q.x - 1.35, 0.86, q.z - 2.34, q.x + 1.7, 0.95, q.z - 2.28, 0.008);
    if (i > 0) prints.up('parking', q.x + 0.18, 1.2, q.z - 2.25, 0.7, 0, { rough: 0.9 });
  }

  // ---- the road, and the bus stop with its one bench
  for (let x = -148; x < 150; x += 5) decals.flat('line', x, 0.006, 92, 2.2, 0.12, 0, paint);
  const s = BUS_STOP;
  b.home().use(PAINT.graphite);
  for (const x of [s.x - 2, s.x + 2]) for (const z of [s.z - 1.5, s.z - 0.1]) b.slab(x - 0.04, 0, z - 0.04, x + 0.04, 2.3, z + 0.04, 0.006);
  b.use(WOOD.birch).slab(s.x - 2.3, 2.3, s.z - 1.8, s.x + 2.3, 2.42, s.z + 0.2, 0.012);
  p.glass.home().cut(99).use(finish(0xd3e2e0, 'plain', 0.08, { glow: 0.3 })).slab(s.x - 1.96, 0.2, s.z - 1.51, s.x + 1.96, 2.2, s.z - 1.49, 0.001).slab(s.x - 2.01, 0.2, s.z - 1.46, s.x - 1.99, 2.2, s.z - 0.14, 0.001);
  b.use(WOOD.oak).slab(s.x - 1.5, 0.42, s.z - 1.36, s.x + 1.5, 0.47, s.z - 0.98, 0.008).use(PAINT.graphite).slab(s.x - 1.3, 0, s.z - 1.3, s.x - 1.24, 0.42, s.z - 1.04, 0.004).slab(s.x + 1.24, 0, s.z - 1.3, s.x + 1.3, 0.42, s.z - 1.04, 0.004);
  b.use(PAINT.graphite).rod([s.x + 2.9, 0, s.z + 0.6], [s.x + 2.9, 3, s.z + 0.6], 0.04, 0.04, 9).use(PAINT.amber).box(s.x + 2.9, 2.18, s.z + 0.6, 0.6, 0.84, 0.05, 0.01);
  for (const k of [-1, 1]) prints.up('bus', s.x + 2.9, 2.2, s.z + 0.6 + k * 0.028, 0.54, k > 0 ? 0 : N, { rough: 0.9 });
  b.flag(FLAGS.LAMP).use(finish(0xffe0b4, 'plain', 0.6, { glow: 3 })).slab(s.x - 1.4, 2.27, s.z - 0.9, s.x + 1.4, 2.3, s.z - 0.8, 0.002).flag(0);

  // ---- round the back
  for (const d of DOORS.dock) {
    const x = dockX(d.id);
    for (const k of [-1, 1]) decals.flat('amberline', x + k * 1.85, 0.006, -42.6, 0.13, 17, 0, paint);
    decals.flat('truckbay', x, 0.006, -53.2, 2.2, 2.2, 0, paint);
  }
  b.home().use(PAINT.graphite);
  for (let x = -20; x <= 60; x += 2.6) b.rod([x, 0, -62], [x, 2.2, -62], 0.03, 0.03, 6);
  for (const y of [0.3, 1.2, 2.14]) b.hold(4).rod([-20, y, -62], [60, y, -62], 0.014, 0.014, 5).hold();
  // Skips, a mountain of pallets, and the bench where the best ideas are had.
  for (const [x, z, f] of [[4.4, -36.4, PAINT.spruce], [44.6, -37, PAINT.terracotta]] as const) b.at(x, 0, z).use(f).extrude([[-1.7, 0.1], [-2.1, 1.35], [2.1, 1.35], [1.7, 0.1]], -0.85, 0.85, 0.9).use(PAINT.onyx).box(0, 1.3, 0, 3.9, 0.02, 1.5, 0.002).home();
  for (let i = 0; i < 12; i++) b.at(50.6 + (i % 2) * 1.35, Math.floor(i / 2) * 0.146, -36.2, (i % 3) * 0.04).use(WOOD.ply).box(0, 0.12, 0, 1.2, 0.024, 1, 0.003).box(0, 0, 0.4, 1.2, 0.12, 0.1, 0.003).box(0, 0, -0.4, 1.2, 0.12, 0.1, 0.003);
  b.home().use(WOOD.oak).slab(-29.6, 0.42, -23.6, -27.8, 0.48, -23.2, 0.008).use(PAINT.graphite).slab(-29.4, 0, -23.56, -29.34, 0.42, -23.24, 0.004).slab(-28.06, 0, -23.56, -28, 0.42, -23.24, 0.004);
  b.use(PAINT.red).cyl(-27, 0, -23.5, 0.14, 0.55, 14);
  b.use(PAINT.graphite).box(-26.2, 2.5, -21.6, 1.1, 0.08, 2.4, 0.01).flag(FLAGS.LAMP).use(finish(0xffd9a0, 'plain', 0.6, { glow: 4 })).box(-26.3, 2.44, -21.6, 0.3, 0.05, 0.5, 0.004).flag(0);

  for (const [x, z] of STREET_LAMPS) {
    // A bent birch stem with a small tin hat.
    b.home().use(PAINT.graphite).cyl(x, 0, z, 0.1, 0.5, 12, 0.08).rod([x, 0.4, z], [x, 5.6, z], 0.055, 0.045, 10).rod([x, 5.6, z], [x + 0.32, 6.15, z], 0.045, 0.04, 9).rod([x + 0.32, 6.15, z], [x + 0.86, 6.32, z], 0.04, 0.036, 9);
    b.lathe(x + 0.86, 6.1, z, [[0.36, 0], [0.36, 0], [0.33, 0.05], [0.12, 0.2], [0, 0.22]], 20).flag(FLAGS.LAMP).use(finish(0xffe0b0, 'plain', 0.6, { glow: 6 })).cyl(x + 0.86, 6.085, z, 0.27, 0.02, 18).flag(0);
  }

  shore(p, r);
}

function bicycle(b: Build, x: number, z: number): void {
  const [y, w] = [0.34, 0.33];
  b.at(x, 0, z, 0.1);
  for (const cx of [-0.52, 0.52]) {
    b.use(finish(0x2c2f30, 'plain', 0.9));
    for (let i = 0; i < 18; i++) {
      const [a, c] = [(i / 18) * 2 * N, ((i + 1) / 18) * 2 * N];
      b.rod([cx + Math.sin(a) * w, y + Math.cos(a) * w, 0], [cx + Math.sin(c) * w, y + Math.cos(c) * w, 0], 0.018, 0.018, 6);
    }
  }
  b.use(PAINT.terracotta).bar([-0.52, y, 0], [-0.18, 0.72, 0], 0.028).bar([-0.18, 0.72, 0], [0.36, 0.74, 0], 0.03).bar([-0.06, 0.32, 0], [0.38, 0.7, 0], 0.03).bar([-0.52, y, 0], [-0.06, 0.32, 0], 0.028).bar([0.52, y, 0], [0.36, 0.86, 0], 0.028);
  b.use(finish(0x5b4534, 'leather', 0.7)).cushion(-0.2, 0.82, 0, 0.24, 0.07, 0.14, 0.03, 0.01, 4).use(PAINT.steel).rod([0.3, 0.98, -0.27], [0.3, 0.98, 0.27], 0.012, 0.012, 7).bar([0.36, 0.86, 0], [0.32, 0.98, 0], 0.022);
  b.use(WOOD.ply).box(0.62, 0.72, 0, 0.3, 0.2, 0.34, 0.02);
  // A saddle of snow says how long it has been here.
  b.use(DRIFT).blob(-0.2, 0.9, 0, 0.13, 0.05, 0.08, 0, 9).blob(0.62, 0.94, 0, 0.16, 0.07, 0.18, 0, 10).home();
}

function snowman(b: Build, x: number, z: number): void {
  b.at(x, 0, z, 0.5).use(DRIFT).blob(0, 0.42, 0, 0.5, 0.45, 0.5, 0.05, 18).blob(0.02, 1.02, 0, 0.36, 0.34, 0.36, 0.05, 16).blob(0, 1.5, 0.02, 0.24, 0.23, 0.24, 0.04, 14);
  b.use(PAINT.amber).lathe(0, 1.62, 0.02, [[0.27, 0], [0.27, 0.02], [0.22, 0.03], [0.2, 0.12], [0.1, 0.19], [0, 0.2]], 18);
  b.use(finish(0xc8742f, 'plain', 0.8)).rod([0, 1.5, 0.24], [0.02, 1.48, 0.46], 0.03, 0.006, 8).use(PAINT.onyx);
  for (const s of [-1, 1]) b.blob(s * 0.08, 1.56, 0.23, 0.02, 0.022, 0.014, 0, 7).use(finish(0x6b5148, 'plain', 0.9)).rod([s * 0.3, 1.08, 0], [s * 0.78, 1.34 - (s > 0 ? 0.3 : 0), 0.1], 0.014, 0.008, 5).use(PAINT.onyx);
  // Somebody has given it a staff vest and a price gun.
  b.use(finish(0xe0a83a, 'fabric', 0.95)).lathe(0.02, 0.76, 0, [[0.4, 0], [0.4, 0], [0.385, 0.28], [0.3, 0.46], [0.29, 0.46]], 18).home();
}

/** Granite, boathouses, a pier, the sea, and what is on the other side of it. */
function shore(p: Parts, r: () => number): void {
  const { far, prints } = p;
  const rock = (b: Build, x: number, z: number, w: number, h: number, seed: number): void => {
    for (let i = 0; i < 3; i++) b.at(x, -0.7, z).use(GRANITE[(seed + i) % 3]).blob((r() - 0.5) * w * 0.9, 0, (r() - 0.5) * w * 0.4, w * (0.5 + r() * 0.3), h * (0.6 + r() * 0.5), w * (0.34 + r() * 0.2), 0.22, 12, seed + i);
  };
  for (let x = -64; x < 82; x += 5.2) rock(p.outside, x + r() * 3, 101.6 + r() * 3.4, 3 + r() * 2.6, 1.1 + r() * 0.7, Math.round(x) + 70);
  for (let i = 0; i < 40; i++) rock(far, -200 + i * 10.4 + r() * 5, 105 + r() * 8 + (Math.abs(i - 19) > 7 ? -4 : 2), 5 + r() * 5, 1.4 + r(), i + 200);
  // Boathouses on the point, lit because somebody is mending something.
  const red = finish(0x9a4a35, 'planks', 0.9);
  for (const [i, [x, z, paint]] of ([[70, 101.5, red], [77.4, 103.4, PAINT.amber], [84.6, 102, red], [92.6, 104.4, TAR]] as const).entries()) {
    const [w, h] = [5.4, 3.1];
    far.at(x, -0.1, z, (i % 2) * 0.16 - 0.1).cut(99).grain('up').use(paint).box(0, 0, 0, w, h, 7, 0.02).grain();
    far.use(paint).extrude([[-w / 2, h], [0, h + 2.1], [w / 2, h]], -3.5, 3.5).use(PAINT.graphite).bar([-w / 2 - 0.3, h - 0.18, 0], [0, h + 2.2, 0], 7.6, 0.12).bar([w / 2 + 0.3, h - 0.18, 0], [0, h + 2.2, 0], 7.6, 0.12);
    far.use(PAINT.white).box(0, 0, -3.52, 1.7, 2.3, 0.06, 0.01).use(WINDOWS_WARM).box(1.7, 1.3, -3.53, 0.8, 0.8, 0.05, 0.01).box(-1.7, 1.3, -3.53, 0.8, 0.8, 0.05, 0.01);
  }
  far.home().use(WOOD.ply).slab(74, 0.1, 106, 76, 0.3, 124, 0.02);
  for (let z = 107; z < 124; z += 3) for (const x of [74.2, 75.8]) far.rod([x, -2, z], [x, 1.1, z], 0.12, 0.12, 8);

  // Skerries, a lighthouse, the dark line of the far shore.
  const isles: [number, number, number][] = [[-52, 132, 16], [-20, 158, 11], [18, 141, 9], [44, 172, 20], [92, 150, 15], [-96, 168, 22]];
  for (const [i, [x, z, w]] of isles.entries()) for (let k = 0; k < 4; k++) rock(far, x + (r() - 0.5) * w * 1.6, z + (r() - 0.5) * w * 0.6, w * (0.4 + r() * 0.4), 1.6 + r() * 1.7, i * 9 + k + 400);
  const [lx, lz] = [18, 141];
  far.home().use(PAINT.cream).cyl(lx, 0.6, lz, 1.5, 4, 18, 1.35).cyl(lx, 6.4, lz, 1.24, 2.4, 18, 1.15).use(PAINT.terracotta).cyl(lx, 4.6, lz, 1.35, 1.8, 18, 1.24).use(PAINT.graphite).cyl(lx, 8.8, lz, 1.5, 0.16, 18).use(finish(0xffe6b0, 'plain', 0.4, { glow: 6 })).cyl(lx, 8.96, lz, 0.72, 1.1, 14).use(PAINT.graphite).lathe(lx, 10.06, lz, [[1, 0], [1, 0], [0.5, 0.6], [0, 0.85]], 16);
  const ridge = [finish(0x55636b, 'plain', 1), finish(0x6a7880, 'plain', 1)];
  for (let i = 0; i < 46; i++) {
    const x = -290 + i * 13;
    for (const q of [0, 1]) far.home().use(ridge[q]).blob(x + r() * 8, -3, 236 + q * 34 + r() * 10, 17 + r() * 12, 9 + r() * 8 + q * 9, 9, 0.16, 10, i + q * 50);
  }
  for (let i = 0; i < 34; i++) {
    // Port Verran proper, where people have already put their lamps on.
    const [x, w, h] = [-70 - i * 5.4 - r() * 3, 3.4 + r() * 3, 3 + r() * 5];
    const z = 216 + r() * 12;
    far.home().use([PAINT.cream, red, PAINT.amber, PAINT.sage, TAR][Math.floor(r() * 5)]).box(x, 0, z, w, h, 5, 0.03).use(PAINT.graphite).bar([x - w / 2 - 0.2, h - 0.1, z], [x, h + w * 0.36, z], 5.4, 0.16).bar([x + w / 2 + 0.2, h - 0.1, z], [x, h + w * 0.36, z], 5.4, 0.16);
    for (let k = 0; k < 3; k++) if (r() < 0.65) far.use(WINDOWS_WARM).box(x - w * 0.3 + k * w * 0.3, 1 + r() * (h - 2), z - 2.52, 0.6, 0.8, 0.05, 0.01);
  }
  // Pallas. No windows, one line of light, a very patient sign.
  const slab = finish(0x2a2b35, 'ribbed', 0.7);
  far.home().use(slab).slab(96, -1, 128, 176, 13, 168, 0.06).use(finish(0x1f2029, 'plain', 0.6)).slab(95.6, 12.4, 127.6, 176.4, 13.6, 168, 0.05);
  far.use(finish(0x9d8cff, 'plain', 0.5, { glow: 6 })).slab(97, 4.1, 127.86, 175, 4.22, 127.94, 0.004);
  prints.up('pallas', 128, 5.8, 127.8, 24, N, { glow: 6.5 });
  for (const x of [186, 204]) far.use(finish(0x4a4f57, 'metal', 0.8)).bar([x, 0, 160], [x + 4, 34, 160], 1.4).bar([x + 10, 0, 160], [x + 6, 34, 160], 1.4).bar([x - 14, 34, 160], [x + 32, 36, 160], 1.2);
}

/** Trees, as copies: they are the only thing out here that throws a long shadow at noon. */
export function plantTrees(stage: Stage): void {
  const paint = solid({ instanced: true, soft: stage.spec.soft });
  const r = rnd(77);
  const pools = [
    ...[1, 2, 3].map((k) => ({ kind: 0, pool: new Pool(spruceShape(k).geometry(), 90) })),
    ...[4, 9].map((k) => ({ kind: 1, pool: new Pool(birchShape(k).geometry(), 60) })),
  ];
  const put = (kind: number, x: number, z: number, h: number, y = 0): void => {
    const of = pools.filter((p) => p.kind === kind);
    of[Math.floor(r() * of.length)].pool.put(x, y, z, r() * 6.28, h, h * (0.92 + r() * 0.2), h, r());
  };
  // In the car park, where there is room.
  for (const gap of [0, 31]) for (const z of [64, 69.6]) put(1, PARK.x0 + (gap + 0.5) * PARK.pitch, z, 6 + r());
  for (const x of [-7.4, 25.8]) put(1, x, 42.9, 6.6 + r());
  put(1, 37.5, 42.6, 7.2);
  put(1, -40.8, 30, 7.4);
  put(1, -42.2, 14, 6.6);
  // West and east of the building.
  for (let z = -30; z < 46; z += 5.4) put(r() < 0.72 ? 0 : 1, -48 - r() * 8, z + r() * 3, 6 + r() * 4);
  for (let z = -44; z < 84; z += 5.2) put(0, -58 - r() * 9, z + r() * 3, 7 + r() * 5);
  for (let z = -30; z < 44; z += 5.8) put(r() < 0.75 ? 0 : 1, 63 + r() * 8, z + r() * 3, 6 + r() * 4);
  for (let z = -52; z < 82; z += 5) put(0, 74 + r() * 10, z + r() * 3, 7 + r() * 5);
  // Behind the yard: the start of a great deal of forest.
  for (let x = -60; x < 84; x += 3.6) for (const z of [-68, -75]) put(0, x + r() * 3, z - r() * 6, 7 + r() * 6);
  for (let x = -24; x > -56; x -= 5) put(r() < 0.5 ? 0 : 1, x + r() * 3, -42 - r() * 12, 6 + r() * 4);
  // Two or three to an island.
  for (const [x, z, n] of [[-52, 132, 6], [-20, 158, 3], [44, 172, 7], [92, 150, 3], [-96, 168, 8]] as const) for (let i = 0; i < n; i++) put(0, x + (r() - 0.5) * 12, z + (r() - 0.5) * 5, 3.4 + r() * 3.4, 0.5);
  for (const { pool } of pools) {
    pool.mesh = stage.add(pool.geometry, paint, LAYER.MIRRORED, LAYER.STATIC_INSTANCED);
    pool.flush();
  }
}
