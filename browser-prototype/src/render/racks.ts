/**
 * Pallet racking. Every end is a page of the manual, every bay has its number
 * on a flag you can read from the far end, and the numbers are the same ones
 * the tags upstairs print.
 */
import { BAY1, type Rack, RACKS, rackPoint } from '../sim/layout.ts';
import type { Build } from './build.ts';
import { finish } from './build.ts';
import { PAINT, WOOD } from './palette.ts';
import type { Parts } from './shell.ts';

const HALF = Math.PI / 2;
/** Shelf heights. Hands reach the first two; the rest needs a truck and a licence. */
export const LEVELS = [0.12, 1.66, 3.1, 4.5, 5.85] as const;
export const RACK_TOP = 6.75;

const POST = finish(0x31594b, 'metal', 0.68);
const BEAM = finish(0xc26a40, 'metal', 0.66);
const WIRE = finish(0x858b86, 'metal', 0.72);
const FOOT = finish(0x2a2e31, 'metal', 0.7);

/** Yaw of somebody standing in the aisle's face `f`, i.e. which way that face points. */
export const faceYaw = (k: Rack, f: 1 | -1): number => (k.along === 'x' ? (f === 1 ? 0 : Math.PI) : f * HALF);
/** Puts the pen at the start of a rack with local x along it and local z across it, towards face 1 (or away from it, for the ones that run north). */
export function rackPen(b: Build, k: Rack): { b: Build; side: 1 | -1 } {
  return k.along === 'x' ? { b: b.at(k.from, 0, k.mid, 0), side: 1 } : { b: b.at(k.mid, 0, k.from, -HALF), side: -1 };
}

export function buildRacks(p: Parts): void {
  for (const k of RACKS) rack(p, k);
}

function rack(p: Parts, k: Rack): void {
  const len = k.to - k.from;
  const pitch = len / k.bays;
  const deep = k.halfDepth;
  const twin = deep > 1;
  const rows = twin ? [-deep + 0.05, -0.09, 0.09, deep - 0.05] : [-deep + 0.05, deep - 0.05];
  const { b } = rackPen(p.racks, k);
  b.cut(99);
  for (let i = 0; i <= k.bays; i++) {
    const x = pitch * i;
    b.use(POST);
    for (const z of rows) b.box(x, 0, z, 0.08, RACK_TOP, 0.09, 0.006);
    b.use(FOOT);
    for (const z of rows) b.box(x, 0, z, 0.15, 0.012, 0.15, 0.002);
    b.hold(3).use(POST);
    for (let q = 0; q < rows.length; q += 2) {
      const [a, c] = [rows[q], rows[q + 1]];
      for (let y = 0.3, s = 0; y < RACK_TOP - 1; y += 1.2, s++) b.bar([x, y, s % 2 ? a : c], [x, y + 1.2, s % 2 ? c : a], 0.028, 0.028);
    }
    b.hold();
  }
  for (const y of LEVELS.slice(1)) {
    b.use(BEAM);
    for (const z of rows) b.box(len / 2, y - 0.13, z, len, 0.12, 0.045, 0.006);
    b.hold(6).use(WIRE);
    for (let q = 0; q < rows.length; q += 2) b.box(len / 2, y - 0.02, (rows[q] + rows[q + 1]) / 2, len, 0.02, Math.abs(rows[q + 1] - rows[q]) - 0.05, 0.002);
    b.hold();
  }
  if (k.id.startsWith('aisle')) aisleSigns(p, k, pitch);
  else baySigns(p, k, pitch);
}

function aisleSigns(p: Parts, k: Rack, pitch: number): void {
  const b = p.racks.home().cut(99);
  const n = Number(k.placard);
  // The page, facing the crossing, in a birch frame.
  const [w, x] = [2.14, k.from - 0.07];
  const h = w / p.aspect(`page-${n}`);
  b.use(WOOD.birch).box(x, 0.5, k.mid, 0.05, h + 0.14, w + 0.14, 0.008);
  p.prints.up(`page-${n}`, x - 0.027, 0.57, k.mid, w, -HALF, { rough: 0.9 });
  b.use(PAINT.sage).box(k.to + 0.06, 0.5, k.mid, 0.04, 5.2, w + 0.1, 0.006);
  p.prints.up(`aisle-${k.placard}`, k.to + 0.083, 2.4, k.mid, 1.7, HALF, { rough: 0.9 });
  // Guards. The marks on them are from before.
  for (const [gx, s] of [[k.from, -1], [k.to, 1]] as const) b.use(PAINT.amber).box(gx + s * 0.13, 0.02, k.mid, 0.07, 0.34, k.halfDepth * 2 + 0.12, 0.02);
  // A blade above the promotion, for people walking up the crossing.
  for (const [gx, s] of [[k.from, -1], [k.to, 1]] as const) {
    const at = gx + s * 0.52;
    b.use(PAINT.amber).box(at, 5.94, k.mid, 0.78, 0.94, 0.06, 0.01).use(PAINT.graphite).box(gx + s * 0.1, 6.6, k.mid, 0.2, 0.05, 0.05, 0.004);
    p.prints.up(`aisle-${k.placard}`, at, 5.955, k.mid + 0.033, 0.74, 0, { rough: 0.9 }).up(`aisle-${k.placard}`, at, 5.955, k.mid - 0.033, 0.74, Math.PI, { rough: 0.9 });
  }
  for (const f of k.faces) {
    const yaw = faceYaw(k, f);
    const out = k.halfDepth * f;
    for (let i = 0; i < k.bays; i++) {
      const own = i >= k.own[0] && i <= k.own[1];
      const id = `bin-${k.placard}-${i}`;
      // On the shelf edge, where the hand goes.
      const c = rackPoint(k, pitch * (i + 0.5), out + f * 0.012);
      b.use(PAINT.graphite).box(c.x, LEVELS[1] - 0.15, c.z, 0.4, 0.17, 0.016, 0.002);
      p.prints.up(id, c.x, LEVELS[1] - 0.146, c.z + f * 0.0095, 0.38, yaw, { rough: 0.85 });
      // And on a flag, for the walk.
      const q = rackPoint(k, pitch * i + 0.06, out + f * 0.22);
      b.use(own ? PAINT.amber : PAINT.white).box(q.x, 2.2, q.z, 0.012, 0.17, 0.4, 0.002);
      p.prints.up(id, q.x - 0.008, 2.204, q.z, 0.39, -HALF, { rough: 0.85 }).up(id, q.x + 0.008, 2.204, q.z, 0.39, HALF, { rough: 0.85 });
      if (!own) continue;
      const e = rackPoint(k, pitch * (i + 0.5) + 0.52, out + f * 0.012);
      b.use(PAINT.graphite).box(e.x, LEVELS[1] - 0.17, e.z, 0.33, 0.21, 0.016, 0.002);
      p.prints.up(`price-${k.sku}`, e.x, LEVELS[1] - 0.164, e.z + f * 0.0095, 0.31, yaw, { glow: 0.1, rough: 0.8 });
    }
  }
}

function baySigns(p: Parts, k: Rack, pitch: number): void {
  const b = p.racks.home().cut(99);
  if (k.id === 'bay1-front') {
    // Both ends, and one that sticks out over the water.
    for (const [z, yaw, s] of [[k.from, Math.PI, -1], [k.to, 0, 1]] as const) {
      b.use(WOOD.birch).box(k.mid, 0.5, z + s * 0.06, 1.38, 5.4, 0.04, 0.006);
      p.prints.up('bay-1', k.mid, 3.1, z + s * 0.083, 1.32, yaw, { rough: 0.9 });
      b.use(PAINT.amber).box(k.mid, 0.02, z + s * 0.12, 1.42, 0.34, 0.07, 0.02);
    }
    b.use(PAINT.spruce).box(k.mid + 1.2, 3.7, BAY1.z1 - 0.1, 1.1, 0.8, 0.05, 0.01).use(PAINT.graphite).box(k.mid + 0.66, 4.05, BAY1.z1 - 0.1, 0.12, 0.05, 0.05, 0.004);
    p.prints.up('bay-1', k.mid + 1.2, 3.71, BAY1.z1 - 0.072, 1.08, 0, { rough: 0.9 }).up('bay-1', k.mid + 1.2, 3.71, BAY1.z1 - 0.128, 1.08, Math.PI, { rough: 0.9 });
    for (let i = 0; i < k.bays; i++) {
      const e = rackPoint(k, pitch * (i + 0.5), k.halfDepth + 0.012);
      b.use(PAINT.graphite).box(e.x, LEVELS[1] - 0.17, e.z, 0.016, 0.21, 0.33, 0.002);
      p.prints.up('price-BIRCH-PALLET', e.x + 0.0095, LEVELS[1] - 0.164, e.z, 0.31, HALF, { glow: 0.1, rough: 0.8 });
    }
  } else if (k.id === 'bay2') {
    for (const [x, yaw, s] of [[k.from, -HALF, -1], [k.to, HALF, 1]] as const) {
      b.use(WOOD.birch).box(x + s * 0.06, 0.5, k.mid, 0.04, 5.4, 1.38, 0.006);
      p.prints.up('bay-2', x + s * 0.083, 3.1, k.mid, 1.32, yaw, { rough: 0.9 });
      b.use(PAINT.amber).box(x + s * 0.12, 0.02, k.mid, 0.07, 0.34, 1.42, 0.02);
    }
  }
}
