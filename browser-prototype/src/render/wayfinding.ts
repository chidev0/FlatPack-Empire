/**
 * How anybody finds anything. A line of bird tracks on the floor, a few boards
 * where the way divides, names over departments, and some paint on walls.
 */
import { DECKS } from '../sim/furniture.ts';
import type { Level } from '../sim/geometry.ts';
import { BAY2, DOORS, floorOf, RACKS, SLAB_UNDER, STAGING, STORE, TRUSS_HEIGHT, UPPER_Y, WALL } from '../sim/layout.ts';
import { GUIDE } from '../sim/pois.ts';
import { type Finish, finish } from './build.ts';
import { PAINT, WOOD } from './palette.ts';
import { DECK_Y, type Parts } from './shell.ts';

const HALF = Math.PI / 2;
const N = Math.PI;

/** Height of whatever shoes touch here, for things painted or put on it. */
export function topOf(level: Level, x: number, z: number): number {
  const deck = DECKS.some((d) => d.level === level && x > d.x0 && x < d.x1 && z > d.z0 && z < d.z1);
  return floorOf(level) + (deck ? DECK_Y : 0);
}

/** Hanging board on two rods, printed both sides. */
function hang(p: Parts, level: Level, front: string, back: string | null, x: number, y: number, z: number, w: number, yaw: number, body: Finish = PAINT.spruce): void {
  const [b, prints] = level ? [p.upperHigh, p.printsUp] : [p.high, p.prints];
  const tall = w / p.aspect(front);
  const y0 = floorOf(level) + y;
  const cut = floorOf(level) + 2.2;
  const top = level ? UPPER_Y + (z > 17 ? 4.3 : 3.8) : x < -4 ? SLAB_UNDER : TRUSS_HEIGHT;
  b.at(x, 0, z, yaw).cut(cut).use(body).box(0, y0 - 0.025, 0, w + 0.05, tall + 0.05, 0.05, 0.008).use(PAINT.onyx);
  for (const s of [-1, 1]) b.rod([s * w * 0.42, y0 + tall, 0], [s * w * 0.42, top, 0], 0.007, 0.007, 5);
  const [dx, dz] = [Math.sin(yaw) * 0.0275, Math.cos(yaw) * 0.0275];
  prints.up(front, x + dx, y0, z + dz, w, yaw, { cut, rough: 0.9 });
  if (back) prints.up(back, x - dx, y0, z - dz, w, yaw + N, { cut, rough: 0.9 }, tall);
}
/** The same, screwed to something. */
function plate(p: Parts, level: Level, id: string, x: number, y: number, z: number, w: number, yaw: number, cut = 99, body: Finish = PAINT.graphite): void {
  const [b, prints] = level ? [cut < 99 ? p.upperHigh : p.upper, p.printsUp] : [cut < 99 ? p.high : p.ground, p.prints];
  const tall = w / p.aspect(id);
  const y0 = floorOf(level) + y;
  const at = cut < 99 ? floorOf(level) + cut : 99;
  b.at(x, 0, z, yaw).cut(at).use(body).box(0, y0 - 0.018, 0.012, w + 0.036, tall + 0.036, 0.024, 0.005);
  prints.up(id, x + Math.sin(yaw) * 0.0265, y0, z + Math.cos(yaw) * 0.0265, w, yaw, { cut: at, rough: 0.9 });
}

/** Follow the wren: left foot, right foot, all the way to lunch. */
function tracks(p: Parts): void {
  for (const { level, points } of GUIDE) {
    const decals = level ? p.decalsUp : p.decals;
    let carry = 0.3;
    let foot = 0;
    let since = 0;
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1];
      const [bx, bz] = points[i];
      const len = Math.hypot(bx - ax, bz - az);
      const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
      const yaw = Math.atan2(ux, uz);
      for (; carry < len; carry += 0.46) {
        const s = foot++ % 2 ? 1 : -1;
        const [x, z] = [ax + ux * carry - uz * s * 0.085, az + uz * carry + ux * s * 0.085];
        since += 0.46;
        if (since > 9.4) {
          // Every so often the bird itself, in case anybody has lost faith.
          decals.flat('roundel', x, topOf(level, x, z) + 0.005, z, 0.84, 0.84, yaw, { rough: 0.85 });
          since = 0;
          carry += 0.6;
          continue;
        }
        if (since < 0.8 && since > 0.1 && foot > 4) continue;
        const wood = topOf(level, x, z) > floorOf(level) + 0.01;
        decals.flat(wood ? 'track-dark' : 'track', x, topOf(level, x, z) + 0.004, z, 0.13, 0.17, yaw + s * 0.14, { rough: 0.85 });
      }
      carry -= len;
    }
  }
}

export function buildWayfinding(p: Parts): void {
  tracks(p);

  // ---- arriving
  hang(p, 0, 'up', null, -35.6, 3.05, 26.9, 2.7, 0);
  plate(p, 0, 'shortcut', -29.02, 3.42, 19.1, 3.1, -HALF, 1.1, PAINT.white);
  plate(p, 0, 'parade', -37.635, 0.95, 22.1, 7.2, HALF, 2.6, finish(0xeae2d2, 'plaster', 0.92));

  // ---- upstairs, in the order somebody intended
  hang(p, 1, 'way-street', null, -35.3, 2.4, 14.25, 1.8, 0);
  hang(p, 1, 'zone-living', 'zone-living', -31.6, 2.78, 11.6, 2, 0, PAINT.white);
  hang(p, 1, 'way-turn', 'zone-living', -31.6, 2.72, -6.9, 2, 0);
  hang(p, 1, 'zone-kitchens', 'zone-kitchens', -23.4, 2.78, -8.9, 2, -HALF, PAINT.white);
  hang(p, 1, 'zone-work', 'zone-work', -13.4, 2.78, -9.4, 1.7, -HALF, PAINT.white);
  hang(p, 1, 'way-back', null, -18.9, 2.5, -3.9, 1.8, N);
  hang(p, 1, 'zone-bedrooms', 'zone-bedrooms', -18.9, 2.78, 0.2, 1.7, N, PAINT.white);
  hang(p, 1, 'zone-children', null, -15.2, 2.78, -3.5, 1.6, N, PAINT.white);
  hang(p, 1, 'zone-wardrobes', null, -23.4, 2.78, 13.9, 1.6, 0, PAINT.white);
  plate(p, 1, 'home28', -18.02, 1.15, 8.3, 0.86, HALF, 1.2);
  hang(p, 1, 'way-landing', null, -9.4, 2.5, 10.4, 1.9, N);
  plate(p, 1, 'zone-restaurant', -10.3, 3.18, 16.99, 2.4, N, 1.05, PAINT.spruce);
  plate(p, 1, 'overlook', -4.17, 0.86, 5.4, 1.7, -HALF, 99, WOOD.birch);
  plate(p, 1, 'please-sit', -25.41, 1.35, 8.2, 0.3, -HALF, 1.2, PAINT.white);
  plate(p, 1, 'menu', -20.4, 2.45, 17.2, 3.5, 0, 1.05, PAINT.onyx);
  plate(p, 1, 'order-here', -15.9, 2.5, 17.2, 1.5, 0, 1.05);
  plate(p, 1, 'office', -13.4, 2.18, -14.62, 1.1, 0, 1.05);

  // ---- market hall
  hang(p, 0, 'way-market', null, -24.6, 2.42, 11.6, 1.9, HALF);
  hang(p, 0, 'dept-garden', 'dept-garden', -31.4, 2.6, 7.2, 1.9, HALF, PAINT.spruce);
  hang(p, 0, 'dept-frames', 'dept-paper', -28.1, 2.6, 5, 1.9, -HALF, PAINT.white);
  hang(p, 0, 'dept-cloth', 'dept-cloth', -31.2, 2.6, -8, 1.7, HALF, PAINT.white);
  hang(p, 0, 'dept-table', 'dept-table', -23.6, 2.6, -11.6, 1.9, 0, PAINT.white);
  hang(p, 0, 'dept-wax', 'dept-wax', -18.2, 2.6, -6.9, 1.6, HALF, PAINT.white);
  hang(p, 0, 'dept-moons', 'dept-moons', -9.4, 2.6, -8, 1.8, HALF, PAINT.white);
  plate(p, 0, 'way-portal', -4.195, 3.42, -2.55, 2.7, -HALF, 2.6);
  plate(p, 0, 'zone-market', -31.2, 3.5, 17.2, 2.6, 0, 1.1, PAINT.spruce);

  // ---- the big room
  hang(p, 0, 'way-crossing', 'way-back2', 1.7, 4.15, -2.55, 2.7, -HALF);
  hang(p, 0, 'zone-selfserve', 'zone-selfserve', 5.2, 6.9, 12.6, 6.2, 0);
  hang(p, 0, 'way-hall', null, 13.4, 3, 28.9, 2.2, N);
  plate(p, 0, 'mural-key', STORE.x1 - WALL - 0.002, 7.12, 0.2, 17.6, -HALF, 1.3, finish(0x234a3d, 'plaster', 0.92));
  hexKey(p);
  tape(p);
  plate(p, 0, 'mural-rain', 0.8, 3.42, STORE.z1 - WALL - 0.002, 7.6, N, 1.3, WALLED);
  plate(p, 0, 'mural-screw', 43.2, 4.3, STORE.z1 - WALL - 0.002, 4.6, N, 1.3, finish(0x234a3d, 'plaster', 0.92));
  plate(p, 0, 'bistro', 17, 3.75, STORE.z1 - WALL - 0.002, 5, N, 1.3, PAINT.spruce);

  // ---- returns
  plate(p, 0, 'returns', -17, 3.46, 21.18, 4.4, N, 1.1, PAINT.amber);
  plate(p, 0, 'second', -7.4, 2.2, 26.48, 2.6, 0, 1.1);

  // ---- behind the doors
  plate(p, 0, 'safety', -3.98, 1.5, -27.2, 1.9, HALF, 2.6);
  plate(p, 0, 'whiteboard', -3.98, 1.2, -22.9 - 0.9, 1.9, HALF, 2.6, PAINT.white);
  plate(p, 0, 'card-lift', -20.6, 1.12, -22.6, 0.62, 0, 1.2, PAINT.white);
  plate(p, 0, 'card-lifo', -19.8, 1.12, -22.6, 0.62, 0, 1.2, PAINT.white);
  plate(p, 0, 'card-hurt', -19, 1.12, -22.6, 0.62, 0, 1.2, PAINT.white);
  plate(p, 0, 'board', -11.4, 1.05, -20.41, 1.78, N, 1.2);
  p.prints.up('pinned', -10.12, 1.28, -20.43, 0.5, N, { cut: 1.2, rough: 0.95 });
  plate(p, 0, 'notes', -13.2, 1.3, -20.41, 0.95, N, 1.2, WOOD.birch);
  plate(p, 0, 'staff', -13.1, 2.24, -22.6, 1.2, 0, 1.2);
  plate(p, 0, 'clock', -8.2, 2.1, -33.62, 0.42, 0, 2.4, PAINT.white);
  plate(p, 0, 'yard', 19, 4.55, STORE.z0 - 0.002, 4.6, N, 3);

  floorPaint(p);
}
const WALLED = finish(0xcfd1cb, 'ribbed', 0.8);

/** Sixteen metres of it, along the far wall over the racks, where the landing can read it. */
function hexKey(p: Parts): void {
  const KEY = [finish(0xa87823, 'plaster', 0.9), finish(0xd39c36, 'plaster', 0.9), finish(0xe6bd68, 'plaster', 0.9)];
  const x = STORE.x1 - WALL - 0.03;
  const b = p.high.home().cut(1.3).use(finish(0x234a3d, 'plaster', 0.92)).slab(x + 0.004, 6.9, -33.6, x + 0.028, 9.55, 33.6, 0.002);
  // One long arm north of the words, one short one up at the end, which is how you know which way round to hold it.
  const [y, zEnd, zBend] = [7.6, -10.2, -29.6];
  ([[-0.3, -0.11], [-0.11, 0.13], [0.13, 0.3]] as const).forEach(([from, to], i) => {
    b.use(KEY[i]).slab(x - 0.012, y + from, zBend + 0.5, x + 0.002, y + to, zEnd, 0.001);
    const r = 0.62;
    let last: [number, number][] | null = null;
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * HALF;
      const at = (d: number): [number, number] => [zBend + 0.5 - Math.sin(a) * (r + d), y + r - Math.cos(a) * (r + d)];
      const now = [at(-from), at(-to)];
      if (last) b.quad([x - 0.012, last[0][1], last[0][0]], [x - 0.012, last[1][1], last[1][0]], [x - 0.012, now[1][1], now[1][0]], [x - 0.012, now[0][1], now[0][0]], true);
      last = now;
    }
    b.slab(x - 0.012, y + r, zBend + 0.5 - r + from, x + 0.002, 9.35, zBend + 0.5 - r + to, 0.001);
  });
}

/** A tape measure at its real length, for couples. */
function tape(p: Parts): void {
  const [x0, y, z] = [16, 2.1, DOORS.gateZ + 0.001];
  const b = p.high.home().cut(1.6).use(finish(0xd39c36, 'plaster', 0.85)).slab(x0, y, z, x0 + 9.26, y + 0.32, z + 0.02, 0.003).use(finish(0x23272b, 'plaster', 0.85));
  for (let i = 0; i <= 92; i++) {
    const tall = i % 10 === 0 ? 0.32 : i % 5 === 0 ? 0.17 : 0.09;
    b.box(x0 + 0.04 + i / 10, y + 0.32 - tall, z + 0.021, i % 10 === 0 ? 0.018 : 0.01, tall, 0.004, 0.001);
  }
  for (let m = 1; m <= 9; m++) p.prints.up(`metre-${m}`, x0 + 0.04 + m - 0.13, y + 0.03, z + 0.024, 0.18, 0, { rough: 0.9, cut: 1.6 });
  p.prints.up('mural-measure', x0 + 3.7, 2.62, z + 0.012, 7.3, 0, { rough: 0.95, cut: 1.6 });
}

function floorPaint({ decals }: Parts): void {
  const paint = { rough: 0.85 };
  const y = 0.004;
  // Crossing: people one way, forklifts the other, and a line that says so.
  for (let z = -5.6; z < 11.6; z += 1.1) decals.flat('dash', 6.9, y, z + 0.5, 0.1, 0.9, HALF, paint);
  for (const z of [-3.4, 8.2]) decals.flat('go', 3.4, y, z, 1.1, 1.1, HALF, paint);
  decals.flat('walkers', -2.9, y, -2.6, 0.9, 0.9, HALF, paint);
  for (const k of RACKS.filter((q) => q.id.startsWith('aisle'))) {
    for (let x = k.from; x < k.to; x += 1.1) for (const f of [-1, 1]) decals.flat('dash', x + 0.5, y, k.mid + f * (k.halfDepth + 0.34), 0.9, 0.08, 0, paint);
  }
  for (let z = -16.8; z < -7; z += 1.1) decals.flat('dash', 2.2, y, z + 0.5, 0.09, 0.9, HALF, paint);
  // Receiving: twelve boxes, and what happens when they are full.
  STAGING.forEach((q, i) => {
    for (const s of [-1, 1]) decals.flat('amberline', q.x + s * 0.78, y, q.z, 0.06, 1.6, 0, paint).flat('amberline', q.x, y, q.z + s * 0.77, 1.62, 0.06, 0, paint);
    decals.flat(`num-${i + 1}`, q.x, y, q.z, 0.62, 0.54, 0, paint);
  });
  for (let x = BAY2.x0; x < BAY2.x1; x += 1.1) decals.flat('dash', x + 0.5, y, BAY2.z - 1.05, 0.9, 0.08, 0, paint);
  for (let x = -3; x < 43; x += 1.1) decals.flat('dash', x + 0.5, y, -24.6, 0.9, 0.08, 0, paint);
  decals.flat('truckbay', 10.4, y, -24.2, 1.7, 1.7, 0, paint);
  // Where the second forklift lives. It hits the box about half the time.
  for (const s of [-1, 1]) decals.flat('amberline', 41.4 + s * 1.15, y, -30.4, 0.09, 4.2, 0, paint);
  decals.flat('amberline', 41.4, y, -28.3, 2.39, 0.09, 0, paint);
  // The hall: arrows for people with their hands full.
  for (const x of [8, 30, 44]) decals.flat('go', x, y, 29.1, 1, 1, -HALF, paint);
}
