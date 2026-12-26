/**
 * Everything that can be counted. The bins people pick from, the birch in
 * Bay 1, every pallet on every painted box and the load inside a trailer follow
 * the simulation's stock one for one, so an empty shelf in the ledger is an
 * empty shelf in the aisle. The rest of the racking is other people's furniture
 * and never moves.
 */
import type { Mesh } from 'three';
import { carPose } from '../sim/arrivals.ts';
import { CATALOG, type Sku } from '../sim/catalog.ts';
import { DISPLAY_SIZE } from '../sim/display.ts';
import { FURNITURE, type Furniture } from '../sim/furniture.ts';
import {
  BAY1, CAGE_SLOTS, CART_SHELTERS, DOORS, dockX, LANE_COUNT, OVERFLOW, type Rack, RACKS, rackPoint, RESERVE_BAYS, STAGING, STORE, TRAILER, WALL,
} from '../sim/layout.ts';
import { trailerSpot } from '../sim/logistics.ts';
import type { Display, FloorArea, Pallet, SimState, Truck } from '../sim/types.ts';
import { Build, finish } from './build.ts';
import { beaconAt } from './fitout.ts';
import { FLAGS } from './glsl.ts';
import { signs, solid } from './materials.ts';
import { CLOTH, PAINT, WOOD } from './palette.ts';
import { Pool } from './pool.ts';
import { faceYaw, LEVELS } from './racks.ts';
import { FREIGHT_FACE, labelFor, Prints, type PrintShop, TAIL_FACES } from './signs.ts';
import { basketShape, carrierShape, mopShape, trayShape } from './handheld.ts';
import { LAYER, type Stage } from './stage.ts';
import { bagShape, bundleShape, CAR_KINDS, CAR_PAINT, carShape, cartonShape, cartShape, busShape, flatbedShape, forkliftShape, jackShape, palletShape, pramShape, truckShape } from './vehicles.ts';

const HALF = Math.PI / 2;

/** Outer carton for one unit, in metres: width along the shelf, height, depth into it. */
export const BOX: Partial<Record<Sku, readonly [number, number, number]>> = {
  'SHELF-70': [0.78, 0.3, 0.46],
  'DESK-120': [1.28, 0.16, 0.66],
  'SOFA-300': [2.1, 0.74, 0.86],
  'WARD-210': [2.2, 0.21, 0.62],
  'MIRR-80': [0.86, 0.12, 0.86],
  'LAMP-40': [0.42, 0.44, 0.42],
  'CUP-06': [0.36, 0.2, 0.26],
};

const rnd = (seed: number): (() => number) => {
  let k = (Math.floor(seed) * 7919 + 17) >>> 0;
  return () => {
    k = (Math.imul(k, 1664525) + 1013904223) >>> 0;
    return k / 4294967296;
  };
};

/** The feature desk: DESK-120 dressed for the crossing, on a low plinth with its own sign. */
function featureDesk(): Build {
  const b = new Build();
  const { w, d } = DISPLAY_SIZE;
  b.use(WOOD.oak).box(0, 0, 0, w, 0.07, d, 0.01).flag(FLAGS.LAMP).use(finish(0xffcf96, 'plain', 0.6, { glow: 2 })).box(0, 0.012, 0, w + 0.012, 0.012, d + 0.012, 0.002).flag(0);
  b.use(WOOD.birch).box(0, 0.74, 0.02, 1.2, 0.03, 0.6, 0.008).use(finish(0x2b2f33, 'metal', 0.6));
  for (const s of [-1, 1]) for (const z of [-0.23, 0.27]) b.bar([s * 0.55, 0.07, z], [s * 0.53, 0.74, z * 0.9], 0.03);
  b.box(0.36, 0.6, 0.02, 0.38, 0.13, 0.5, 0.008).use(WOOD.birch).box(0.36, 0.61, 0.275, 0.35, 0.11, 0.016, 0.004).use(PAINT.brass).box(0.36, 0.66, 0.288, 0.09, 0.012, 0.012, 0.003);
  // Task lamp, books, a mug, a plant: somebody could work here.
  b.use(PAINT.amber).cyl(-0.44, 0.77, -0.14, 0.075, 0.02, 18).bar([-0.44, 0.78, -0.14], [-0.5, 1.02, -0.1], 0.013).bar([-0.5, 1.02, -0.1], [-0.3, 1.2, -0.02], 0.013).lathe(-0.27, 1.12, 0, [[0.085, 0], [0.085, 0], [0.05, 0.09], [0.02, 0.12], [0, 0.12]], 16);
  b.flag(FLAGS.LAMP).use(finish(0xffe2b8, 'plain', 0.6, { glow: 6 })).cyl(-0.27, 1.121, 0, 0.07, 0.006, 14).flag(0);
  for (const [i, c] of [0x46659a, 0xece2cc, 0xb8704f].entries()) b.use(finish(c, 'plain', 0.8)).box(0.42, 0.77 + i * 0.03, -0.1, 0.24, 0.028, 0.17, 0.003);
  b.use(PAINT.spruce).cyl(0.1, 0.77, 0.14, 0.038, 0.085, 14).use(PAINT.cream).box(-0.08, 0.77, 0.12, 0.21, 0.004, 0.29, 0.001);
  b.home();
  // Chair, half pulled out, as if somebody has just gone to look at lamps.
  b.use(CLOTH.spruce).cushion(0.06, 0.45, 0.42, 0.42, 0.06, 0.4, 0.03, 0.012, 4).cushion(0.1, 0.62, 0.6, 0.4, 0.26, 0.04, 0.02, 0.012, 4).use(WOOD.birch);
  for (const [x, z] of [[-0.1, 0.27], [0.22, 0.27], [-0.09, 0.58], [0.24, 0.58]] as const) b.rod([x, 0.07, z], [x * 0.9 + 0.006, 0.45, z], 0.015, 0.017, 7);
  b.bar([-0.07, 0.45, 0.58], [-0.08, 0.86, 0.62], 0.026).bar([0.25, 0.45, 0.58], [0.27, 0.86, 0.62], 0.026);
  b.use(WOOD.birch).box(-0.66, 0.07, -0.5, 0.035, 1.1, 0.035, 0.004).use(PAINT.graphite).box(-0.66, 0.96, -0.5, 0.03, 0.34, 0.5, 0.004);
  return b;
}

function dockDoorShape(): Build {
  const b = new Build().flag(FLAGS.MOVE).cut(2.2);
  const [w, h] = [DOORS.dockWidth + 0.08, DOORS.dockHeight];
  const panel = finish(0xcac6b8, 'metal', 0.7);
  for (let i = 0; i < 7; i++) b.use(panel).box(0, (h / 7) * i + 0.004, 0, w, h / 7 - 0.012, 0.055, 0.008);
  b.use(finish(0x9fb4be, 'plain', 0.2, { glow: 0.4 }));
  for (const x of [-1.05, 0, 1.05]) b.box(x, (h / 7) * 3 + 0.13, 0, 0.6, 0.3, 0.062, 0.004);
  b.use(PAINT.rubber).box(0, -0.01, 0, w, 0.05, 0.07, 0.01);
  return b.flag(0);
}

// ---------------------------------------------------------------- filling shelves

/** x, y, z, yaw, size, seed, tint, label, then the order it leaves in. */
type Row = [number, number, number, number, number, number, number, number, number, number, number, number, number];

const room = (level: number): number => (LEVELS[level + 1] ?? LEVELS[level] + 1.05) - LEVELS[level] - 0.3;
const pitchOf = (k: Rack): number => (k.to - k.from) / k.bays;

/** One product stacked in one opening, ordered so the top layer nearest your hand goes first. */
function stackUp(out: Row[], k: Rack, face: 1 | -1, bay: number, level: number, size: readonly [number, number, number], label: number, r: () => number, fill = 1, tint: readonly [number, number, number] = [1, 1, 1]): void {
  const [w, h, d] = size;
  const pitch = pitchOf(k);
  const cols = Math.max(1, Math.floor((pitch - 0.16) / (w + 0.02)));
  const layers = Math.max(1, Math.min(9, Math.floor((room(level) * fill) / h)));
  const y0 = LEVELS[level] + (level === 0 ? 0.012 : 0.004);
  const yaw = faceYaw(k, face);
  for (let c = 0; c < cols; c++) {
    const t = pitch * (bay + 0.5) + (c - (cols - 1) / 2) * ((pitch - 0.14) / cols);
    const drift = (r() - 0.5) * 0.05;
    const own = Math.max(1, layers - (r() < 0.2 && fill < 1 ? 1 + Math.floor(r() * 2) : 0));
    for (let q = 0; q < own; q++) {
      const shade = 0.88 + r() * 0.18;
      const at = rackPoint(k, t + (r() - 0.5) * 0.02, face * (k.halfDepth - 0.05 - d / 2 + drift * 0.4));
      out.push([at.x, y0 + q * h, at.z, yaw + (r() - 0.5) * 0.035, w, h * 0.985, d, r(), shade * tint[0], shade * (0.985 + r() * 0.02) * tint[1], shade * (0.95 + r() * 0.05) * tint[2], r() < 0.93 ? label : -1, q * 100 + c]);
      // A second row behind, only where it could be seen over the first.
      if (d < 0.6 && q >= own - 2 && k.halfDepth > 1) {
        const back = rackPoint(k, t, face * (k.halfDepth - 0.08 - d * 1.5));
        out.push([back.x, y0 + q * h, back.z, yaw + (r() - 0.5) * 0.05, w, h * 0.985, d, r(), shade * 0.97 * tint[0], shade * 0.95 * tint[1], shade * 0.92 * tint[2], -1, q * 100 + c + 50]);
      }
    }
  }
}

/** Flat boxes on edge, like records. Whoever last looked through them left some leaning. */
function onEdge(out: Row[], k: Rack, face: 1 | -1, bay: number, level: number, r: () => number, tint: readonly [number, number, number]): void {
  const pitch = pitchOf(k);
  const [thick, tall, deep] = [0.1 + r() * 0.09, Math.min(room(level) - 0.04, 0.9 + r() * 0.35), 0.86];
  const n = Math.floor(((pitch - 0.3) / (thick + 0.008)) * (0.6 + r() * 0.4));
  for (let i = 0; i < n; i++) {
    const at = rackPoint(k, pitch * bay + 0.16 + (i + 0.5) * (thick + 0.008), face * (k.halfDepth - 0.06 - deep / 2 - (r() < 0.12 ? -0.05 : r() * 0.03)));
    const shade = 0.86 + r() * 0.2;
    out.push([at.x, LEVELS[level] + 0.006, at.z, faceYaw(k, face), thick, tall * (0.97 + r() * 0.03), deep, r(), shade * tint[0], shade * tint[1], shade * tint[2], -1, i]);
  }
}

const TINTS: readonly (readonly [number, number, number])[] = [[1, 1, 1], [1, 1, 1], [1.12, 1.1, 1.06], [0.92, 0.95, 0.94], [1.05, 0.97, 0.9], [1.2, 1.2, 1.2]];
const TAIL_SIZES: readonly (readonly [number, number, number])[] = [[0.62, 0.34, 0.5], [0.92, 0.24, 0.6], [0.7, 0.42, 0.7], [1.36, 0.2, 0.5], [0.46, 0.3, 0.6], [1.9, 0.26, 0.6]];

/** Everything on the racks that belongs to the four thousand products this story is not about. */
function longTail(out: Row[], pallets: Pool, wraps: Pool, k: Rack, face: 1 | -1, bay: number, level: number, seed: number): void {
  const r = rnd(seed);
  const pitch = pitchOf(k);
  const kind = r();
  const tint = TINTS[Math.floor(r() * TINTS.length)];
  if (kind < 0.09) return;
  const yaw = faceYaw(k, face) + HALF;
  if (level < 2) {
    if (kind < 0.3) onEdge(out, k, face, bay, level, r, tint);
    else {
      const size = TAIL_SIZES[Math.floor(r() * TAIL_SIZES.length)];
      stackUp(out, k, face, bay, level, size, r() < 0.7 ? TAIL_FACES[Math.floor(r() * TAIL_FACES.length)] : FREIGHT_FACE, r, 0.55 + r() * 0.45, tint);
    }
    return;
  }
  // Higher up things stay on the pallet they came on, some still in their wrapping.
  for (const side of [-0.25, 0.25]) {
    if (r() < 0.12) continue;
    const at = rackPoint(k, pitch * (bay + 0.5 + side), face * (k.halfDepth - 0.56));
    pallets.put(at.x, LEVELS[level] + 0.002, at.z, yaw, 0.98, 1, 1.02, r());
    const y = LEVELS[level] + 0.144;
    const tall = (room(level) - 0.2) * (0.55 + 0.45 * r());
    if (r() < 0.24) {
      const white = 0.92 + r() * 0.1;
      wraps.put(at.x, y, at.z, yaw, 1.02, tall, 0.96, r(), white, white, white * 0.99);
      continue;
    }
    const size = TAIL_SIZES[Math.floor(r() * 5)];
    const [w, h, d] = [size[0] > 1 ? 1.14 : 1.14 / Math.round(1.14 / size[0]), size[1], 0.48];
    const label = r() < 0.6 ? TAIL_FACES[Math.floor(r() * TAIL_FACES.length)] : FREIGHT_FACE;
    const cols = Math.max(1, Math.round(1.14 / w));
    const layers = Math.max(1, Math.floor(tall / h));
    for (let q = 0; q < layers; q++) {
      for (let c = 0; c < cols; c++) {
        for (const row of [-1, 1]) {
          if (row === -1 && k.halfDepth > 1 && q < layers - 1) continue;
          const p = rackPoint(k, pitch * (bay + 0.5 + side) + (c - (cols - 1) / 2) * w, face * (k.halfDepth - 0.56 + row * 0.25));
          const shade = 0.88 + r() * 0.16;
          out.push([p.x, y + q * h, p.z, faceYaw(k, face) + (r() - 0.5) * 0.02, w * 0.985, h * 0.985, d, r(), shade * tint[0], shade * tint[1], shade * tint[2], label, 0]);
        }
      }
    }
  }
}

const place = (pool: Pool, rows: readonly Row[]): void => {
  for (const q of rows) pool.put(q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7], q[8], q[9], q[10], q[11]);
  pool.flush();
};

/** Birch slots, safest first: the bundles nearest the leaking pipe are the first to be carried out. */
function birchSlots(tier: 0 | 1): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const pitch = (BAY1.z1 - BAY1.z0) / 4;
  for (const level of tier === 0 ? [0] : [1, 2]) {
    for (const x of [BAY1.frontX, BAY1.backX]) {
      for (let bay = 0; bay < 4; bay++) {
        for (const s of [-1, 1]) {
          if (level === 2 && !(x === BAY1.frontX && bay > 1)) continue;
          out.push([x, LEVELS[level] + (level ? 0.004 : -0.1), BAY1.z0 + pitch * (bay + 0.5) + s * 0.66, HALF]);
        }
      }
    }
  }
  const near = (p: readonly number[]): number => Math.hypot(p[0] - 2.7, p[2] + 10.4);
  return tier === 0 ? out.sort((a, b) => near(b) - near(a)) : out;
}

/** A pile for a trolley, pallet or fork: a few cartons of the right kind. Returns how high it came. */
export function pile(pool: Pool, sku: Sku, units: number, x: number, y: number, z: number, yaw: number, seed: number, fit: readonly [number, number], hurt = false): number {
  const size = BOX[sku] ?? [0.4, 0.28, 0.32];
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  // Long boxes lie along the trolley.
  const turn = size[0] > fit[0] && size[0] > size[2] ? HALF : 0;
  const [w, d] = turn ? [size[2], size[0]] : [size[0], size[2]];
  const cols = Math.max(1, Math.floor((fit[0] + 0.02) / w));
  const rows = Math.max(1, Math.floor((fit[1] + 0.02) / d));
  let top = 0;
  for (let i = 0; i < units; i++) {
    const layer = Math.floor(i / (cols * rows));
    const k = i % (cols * rows);
    const px = ((k % cols) - (cols - 1) / 2) * (w + 0.01);
    const pz = (Math.floor(k / cols) - (rows - 1) / 2) * (d + 0.01);
    const wob = ((seed * 13 + i * 7) % 9) * 0.008 - 0.032 + (hurt && i >= units - 2 ? 0.34 : 0);
    const shade = hurt && i % 3 === 1 ? 0.72 : 0.97;
    pool.put(x + px * c + pz * s, y + layer * size[1] - (hurt && i >= units - 2 ? 0.02 : 0), z - px * s + pz * c, yaw + turn + wob, size[0], size[1] * (hurt && i % 4 === 2 ? 0.8 : 0.985), size[2], ((seed + i) % 11) / 11, shade, shade * 0.98, shade * 0.95, labelFor(sku));
    top = Math.max(top, (layer + 1) * size[1]);
  }
  return top;
}

// ---------------------------------------------------------------- live scene

interface Shelf {
  pool: Pool;
  share: (s: SimState) => number;
}

interface TruckView {
  id: number;
  dock: number;
  /** Metres from the dock, away from the store. */
  out: number;
  leaving: boolean;
  cargo: readonly Pallet[];
  loaded: number;
}

const AREA: Record<FloorArea, readonly { x: number; z: number }[]> = { staging: STAGING, overflow: OVERFLOW, cage: CAGE_SLOTS };

/** Nested trolleys in one of the bays, a full row being this many. */
const NEST = 0.3;

export class Props {
  readonly carts: Pool;
  readonly flatbeds: Pool;
  readonly jacks: Pool;
  readonly forklifts: Pool;
  readonly prams: Pool;
  /** Cartons on the move: refilled every frame. */
  readonly loads: Pool;
  readonly bundles: Pool;
  readonly pallets: Pool;
  /** Big soft shop bags. */
  readonly bags: Pool;
  readonly baskets: Pool;
  readonly carriers: Pool;
  readonly trays: Pool;
  readonly mops: Pool;
  /** Everything above, for wiping the slate. */
  private readonly live: Pool[];
  readonly trucks: Pool;
  private readonly truckSides: Mesh[] = [];
  private readonly cars: Pool[] = [];
  private readonly bus: Pool;
  private readonly shelves: Shelf[] = [];
  private readonly low: Pool;
  private readonly high: Pool;
  private readonly doors: Pool;
  private readonly laneLights: Pool;
  readonly desk: Mesh;
  readonly deskSigns: Mesh;
  private readonly views = new Map<number, TruckView>();
  private readonly lift = [0, 0, 0];
  private signature = '';

  constructor(stage: Stage, shop: PrintShop) {
    const { soft } = stage.spec;
    const plain = solid({ instanced: true, soft });
    const card = solid({ instanced: true, carton: true, soft });
    const fixed = (pool: Pool, m = plain): Pool => {
      pool.mesh = stage.add(pool.geometry, m, LAYER.MIRRORED, LAYER.STATIC_INSTANCED);
      return pool;
    };
    const moving = (pool: Pool, m = plain): Pool => {
      pool.mesh = stage.add(pool.geometry, m, LAYER.MIRRORED, LAYER.MOVING_INSTANCED);
      return pool;
    };

    const box = cartonShape().geometry();
    const pallet = palletShape().geometry();
    const statics: Row[] = [];
    const still = new Pool(pallet, 760);
    const wraps = new Pool(new Build().flag(FLAGS.TINT).use(finish(0xd9dedb, 'plain', 0.3)).box(0, 0, 0, 1, 1, 1, 0.03).geometry(), 240);
    for (const [n, k] of RACKS.entries()) {
      if (k.zone === 'BAY_1') this.bayOne(statics, still, k);
      else if (k.id === 'bay2') {
        // Bay 2 holds everybody's reserve: each opening belongs to one product and empties with it.
        for (const [sku, [a, b]] of Object.entries(RESERVE_BAYS) as [Sku, readonly [number, number]][]) {
          const size = BOX[sku];
          if (!size) continue;
          const r = rnd(a * 31 + 5);
          const rows: Row[] = [];
          for (let bay = a; bay <= b; bay++) for (const level of [0, 1, 2, 3]) for (const face of k.faces) stackUp(rows, k, face, bay, level, size, labelFor(sku), r);
          rows.sort((p, q) => q[1] - p[1] || q[12] - p[12]).reverse();
          const pool = fixed(new Pool(box, Math.max(1, rows.length)), card);
          place(pool, rows);
          this.shelves.push({ pool, share: (s) => (s.stock.BAY2[sku] ?? 0) / CATALOG[sku].reserveCap });
        }
        for (let bay = 0; bay < k.bays; bay++) longTail(statics, still, wraps, k, k.faces[0], bay, 4, bay * 17 + 900);
      } else {
        const size = BOX[k.sku] ?? [0.6, 0.3, 0.5];
        const live: Row[] = [];
        const r = rnd(n * 97 + 3);
        for (const face of k.faces) {
          for (let bay = 0; bay < k.bays; bay++) {
            const own = bay >= k.own[0] && bay <= k.own[1];
            for (let level = 0; level < 5; level++) {
              if (own && level < 2) stackUp(live, k, face, bay, level, size, labelFor(k.sku), r);
              else longTail(statics, still, wraps, k, face, bay, level, n * 5000 + (face + 1) * 700 + bay * 11 + level);
            }
          }
        }
        // Eye level goes first, then the floor, and always from the top.
        live.sort((p, q) => p[12] - q[12]);
        const pool = fixed(new Pool(box, live.length), card);
        place(pool, live);
        this.shelves.push({ pool, share: (s) => (s.stock[k.loc][k.sku] ?? 0) / CATALOG[k.sku].shelfCap });
      }
    }
    const promo: Row[] = [];
    for (const it of FURNITURE.filter((f) => f.kind === 'promo')) this.promo(promo, still, it);
    this.odds(promo);
    place(fixed(new Pool(box, statics.length + promo.length), card), [...statics, ...promo]);
    fixed(still).flush();
    fixed(wraps).flush();

    const bundle = bundleShape().geometry();
    this.low = fixed(new Pool(bundle, 16));
    this.high = fixed(new Pool(bundle, 20));
    for (const [i, s] of birchSlots(0).entries()) this.low.put(s[0], s[1], s[2], s[3] + ((i * 7) % 5) * 0.012 - 0.024, 1, 1, 1, (i % 9) / 9);
    for (const [i, s] of birchSlots(1).entries()) this.high.put(s[0], s[1], s[2], s[3] + ((i * 7) % 5) * 0.012 - 0.024, 1, 1, 1, (i % 7) / 7);
    this.low.flush();
    this.high.flush();
    this.cupWall(fixed);

    this.carts = moving(new Pool(cartShape().geometry(), 260));
    this.flatbeds = moving(new Pool(flatbedShape().geometry(), 90));
    this.jacks = moving(new Pool(jackShape().geometry(), 24));
    this.forklifts = moving(new Pool(forkliftShape().geometry(), 6));
    this.prams = moving(new Pool(pramShape().geometry(), 24));
    this.loads = moving(new Pool(box, 1500), card);
    this.bundles = moving(new Pool(bundle, 70));
    this.pallets = moving(new Pool(pallet, 110));
    this.bags = moving(new Pool(bagShape().geometry(), 160));
    this.baskets = moving(new Pool(basketShape().geometry(), 180));
    this.carriers = moving(new Pool(carrierShape().geometry(), 200));
    this.trays = moving(new Pool(trayShape().geometry(), 70));
    this.mops = moving(new Pool(mopShape().geometry(), 12));
    this.live = [this.carts, this.flatbeds, this.jacks, this.forklifts, this.prams, this.loads, this.bundles, this.pallets, this.bags, this.baskets, this.carriers, this.trays, this.mops];
    this.trucks = moving(new Pool(truckShape().geometry(), 4));
    for (const kind of CAR_KINDS) for (const open of [false, true]) this.cars.push(moving(new Pool(carShape(kind, open).geometry(), 124)));
    this.bus = moving(new Pool(busShape().geometry(), 1));
    this.doors = moving(new Pool(dockDoorShape().geometry(), 3));
    this.laneLights = new Pool(new Build().flag(FLAGS.TINT).use(finish(0xffffff, 'plain', 0.4, { glow: 3.4 })).cyl(0, 0, 0, 0.085, 0.16, 16).flag(0).use(PAINT.graphite).cyl(0, 0.16, 0, 0.09, 0.03, 16).geometry(), LANE_COUNT);
    this.laneLights.mesh = stage.add(this.laneLights.geometry, plain, LAYER.MIRRORED);

    const paper = signs(soft, false);
    const sides = new Prints(shop.cell);
    const len = TRAILER.z0 - TRAILER.z1;
    for (const s of [-1, 1]) sides.up('truck', s * (TRAILER.halfWidth + 0.012), 1.35, len / 2, 11.6, s * HALF, { rough: 0.8 });
    for (let i = 0; i < 3; i++) {
      const m = stage.add(sides.geometry(), paper, LAYER.MIRRORED);
      m.visible = false;
      this.truckSides.push(m);
    }
    const prints = new Prints(shop.cell);
    prints.up('price-DESK-120', -0.643, 0.98, -0.5, 0.44, HALF, { glow: 0.2 }).up('price-DESK-120', -0.677, 0.98, -0.5, 0.44, -HALF, { glow: 0.2 });
    this.desk = stage.add(featureDesk().geometry(), solid({ soft }), LAYER.MIRRORED, LAYER.MOVING);
    this.deskSigns = stage.add(prints.geometry(), paper, LAYER.MIRRORED);
    this.desk.frustumCulled = this.deskSigns.frustumCulled = false;
  }

  /** Birch lives on the lower tiers; the top is long-stay stock nobody touches in a flood. */
  private bayOne(out: Row[], pallets: Pool, k: Rack): void {
    const r = rnd(k.mid * 31 + 7);
    const pitch = pitchOf(k);
    const face = k.faces[0];
    for (let bay = 0; bay < k.bays; bay++) {
      const birchHere = k.id === 'bay1-front' && bay > 1;
      for (const level of [2, 3, 4]) {
        if ((level === 2 && birchHere) || r() < 0.12) continue;
        const sku = (['DESK-120', 'WARD-210', 'SHELF-70'] as const)[(bay + level + (birchHere ? 0 : 1)) % 3];
        stackUp(out, k, face, bay, level, BOX[sku] ?? [1, 0.2, 0.6], labelFor(sku), r, 0.9);
        const at = rackPoint(k, pitch * (bay + 0.5), 0);
        pallets.put(at.x, LEVELS[level] - 0.012, at.z, 0, 0.9, 0.1, 2.4, r());
      }
    }
  }

  private promo(out: Row[], pallets: Pool, it: Furniture): void {
    const k = RACKS[it.variant];
    const size = BOX[k.sku] ?? [0.6, 0.3, 0.5];
    const r = rnd(it.variant * 77);
    for (const s of [-1, 1]) {
      const z = it.z + s * 0.48;
      pallets.put(it.x, 0, z, HALF, 0.78, 1, 0.98, r());
      const across = Math.max(1, Math.floor(0.94 / Math.min(size[0], size[2])));
      for (let q = 0; q < Math.floor((it.h - 0.16 - (s > 0 ? 0.22 : 0)) / size[1]); q++) for (let c = 0; c < across; c++) {
        const shade = 0.92 + r() * 0.12;
        const wide = Math.min(size[0], 0.92);
        out.push([it.x + (c - (across - 1) / 2) * (0.92 / across), 0.144 + q * size[1], z, -HALF + (r() - 0.5) * 0.05, wide, size[1] * 0.985, 0.9 / across, r(), shade, shade, shade * 0.97, labelFor(k.sku), 0]);
      }
    }
  }

  /** Boxes that ended up somewhere: by the packing benches, behind returns, under the staff stair. */
  private odds(out: Row[]): void {
    const r = rnd(4242);
    const heap = (x: number, y: number, z: number, n: number, wide: number): void => {
      for (let i = 0; i < n; i++) {
        const [w, h, d] = [0.32 + r() * 0.5, 0.18 + r() * 0.26, 0.3 + r() * 0.3];
        const s = 0.86 + r() * 0.2;
        out.push([x + (r() - 0.5) * wide, y + (i % 3) * 0.24, z + (r() - 0.5) * 0.4, r() * 6, w, h, d, r(), s, s, s * 0.96, r() < 0.3 ? FREIGHT_FACE : -1, 0]);
      }
    };
    for (const it of FURNITURE) if (it.kind === 'packBench' && it.level === 0) heap(it.x + 0.6, 0.02, it.z + (it.rot === 2 ? 0.1 : -0.1), 4, 1.6);
    heap(-25.2, 0.02, -27.6, 5, 1.2);
    heap(3, 0.02, -33.2, 5, 1.4);
    heap(52.6, 0.02, -25.2, 9, 1.4);
  }

  /** Forty-eight cups a shelf until somebody buys five and a spare. */
  private cupWall(fixed: (p: Pool) => Pool): void {
    const wall = FURNITURE.find((f) => f.kind === 'cupWall');
    const shape = new Build().flag(FLAGS.TINT).use(finish(0xffffff, 'plain', 0.45)).lathe(0, 0, 0, [[0, 0], [0.034, 0], [0.041, 0.012], [0.043, 0.085], [0.043, 0.085], [0.037, 0.083], [0.034, 0.012], [0, 0.011]], 12).rod([0.04, 0.066, 0], [0.062, 0.05, 0], 0.006, 0.006, 5).rod([0.062, 0.05, 0], [0.04, 0.024, 0], 0.006, 0.006, 5);
    const pool = fixed(new Pool(shape.geometry(), 560));
    if (!wall) return;
    const glaze = [[0.86, 0.82, 0.74], [0.24, 0.33, 0.29], [0.62, 0.3, 0.19], [0.78, 0.58, 0.24], [0.2, 0.28, 0.44], [0.42, 0.5, 0.43]] as const;
    const rows: { at: number; put: () => void }[] = [];
    const r = rnd(12);
    for (let shelf = 0; shelf < 5; shelf++) {
      for (let i = 0; i < 64; i++) {
        const x = wall.x - wall.w / 2 + 0.24 + i * ((wall.w - 0.48) / 63);
        const g = glaze[(Math.floor(i / 8) + shelf * 2) % 6];
        rows.push({ at: r() + (shelf === 2 || shelf === 3 ? 0 : 0.35), put: () => pool.put(x, 0.52 + shelf * 0.36, wall.z + 0.12 + (i % 2) * 0.1, 0.8 + (i % 5) * 0.3, 1, 1, 1, 0, g[0], g[1], g[2]) });
      }
    }
    rows.sort((a, b) => b.at - a.at).forEach((q) => q.put());
    pool.flush();
    this.shelves.push({ pool, share: (s) => 0.06 + (0.94 * (s.stock.MARKET['CUP-06'] ?? 0)) / CATALOG['CUP-06'].shelfCap });
  }

  /** Before anybody puts anything on wheels this frame. */
  begin(): void {
    for (const p of this.live) p.clear();
  }
  end(): void {
    for (const p of this.live) p.flush();
  }

  /** Follow the books. Returns true when something the slow shadow map cares about has changed. */
  update(s: SimState, alpha: number, dt: number, at: number): boolean {
    let now = '';
    for (const q of this.shelves) {
      const share = Math.max(0, Math.min(1, q.share(s)));
      q.pool.show(Math.ceil(share * q.pool.count));
      now += `${q.pool.geometry.instanceCount >> 3},`;
    }
    const [low, high] = [s.stock.BAY1_LOW['BIRCH-PALLET'] ?? 0, s.stock.BAY1_HIGH['BIRCH-PALLET'] ?? 0];
    this.low.show(low);
    this.high.show(high);

    // Lane beacons: green open, amber slow, red long queue, dark shut.
    this.laneLights.clear();
    for (const lane of s.lanes) {
      const c = !lane.open ? [0.035, 0.04, 0.04] : lane.longQueue ? [1, 0.16, 0.06] : lane.faultUntil > s.tick ? [1, 0.55, 0.08] : [0.2, 0.78, 0.4];
      const pulse = lane.open && lane.longQueue ? 0.7 + 0.5 * Math.sin(at * 5) : 1;
      const p = beaconAt(lane.id);
      this.laneLights.put(p.x, p.y, p.z, 0, 1, 1, 1, 0, c[0] * pulse, c[1] * pulse, c[2] * pulse);
    }
    this.laneLights.flush();

    this.doors.clear();
    for (const [i, d] of DOORS.dock.entries()) {
      const want = s.docksOpen[d.id] ? DOORS.dockHeight - 0.12 : 0;
      this.lift[i] += Math.max(-dt * 1.5, Math.min(dt * 1.5, want - this.lift[i]));
      this.doors.put(d.x, 0, STORE.z0 + WALL / 2, 0, 1, 1, 1, i / 3, 1, 1, 1, this.lift[i]);
    }
    this.doors.flush();

    this.showDesk(s.display);
    this.standing(s);
    this.traffic(s, alpha);
    this.updateTrucks(s.trucks, s.tick + alpha - 1, dt);
    now += `|${low}|${high}`;
    const changed = now !== this.signature;
    this.signature = now;
    return changed;
  }

  /** Pallets on their painted boxes, and the trolleys nobody is using. */
  private standing(s: SimState): void {
    for (const f of s.floor) {
      const at = AREA[f.area][f.slot];
      if (at) this.pallet(f.pallet, at.x, 0, at.z, ((f.slot * 37) % 7) * 0.012 - 0.036);
    }
    const bays = FURNITURE.filter((f) => f.kind === 'cartBay');
    // Three bays indoors: two of trolleys, one of flatbeds.
    const carts = bays.filter((f) => f.variant !== 1);
    const share = [0.42, 0.58];
    carts.forEach((bay, i) => this.nest(bay, Math.round(s.trolleys.carts * share[i]), false));
    const flat = bays.find((f) => f.variant === 1);
    if (flat) this.nest(flat, s.trolleys.flatbeds, true);
    CART_SHELTERS.forEach((q, i) => {
      const n = s.trolleys.out[i];
      if (!n) return;
      for (let k = 0; k < Math.min(20, n.carts); k++) this.carts.put(q.x - 0.55 + (k % 2) * 0.9, 0, q.z - 1.7 + Math.floor(k / 2) * NEST, 0, 1, 1, 1, k / 20);
      for (let k = 0; k < Math.min(5, n.flatbeds); k++) this.flatbeds.put(q.x + 1.25, k * 0.1, q.z - 1.3 + k * 0.34, 0, 1, 1, 1, k / 5);
    });
  }

  /** A row pushed together, handles towards whoever is coming to take one. */
  private nest(bay: Furniture, n: number, flat: boolean): void {
    const along = bay.d - 1.05;
    const files = 2;
    const per = Math.floor(along / (flat ? 0.42 : NEST)) + 1;
    const pool = flat ? this.flatbeds : this.carts;
    const yaw = bay.rot % 2 ? -HALF : 0;
    for (let i = 0; i < Math.min(n, files * per); i++) {
      const [file, k] = [i % files, Math.floor(i / files)];
      const [a, b] = [(file - 0.5) * 0.86, bay.d / 2 - 0.56 - k * (flat ? 0.42 : NEST)];
      const [x, z] = bay.rot % 2 ? [bay.x - b, bay.z + a] : [bay.x + a, bay.z + b];
      pool.put(x, 0, z, yaw + ((i * 13) % 5) * 0.008 - 0.016, 1, 1, 1, (i % 17) / 17);
    }
  }

  /** One pallet and what is on it, wherever it happens to be. Anybody who looks can see a crushed corner; the paperwork takes longer. */
  pallet(p: Pick<Pallet, 'sku' | 'units' | 'hurt'>, x: number, y: number, z: number, yaw: number): void {
    const seed = Math.abs(Math.floor(x * 13 + z * 7));
    if (p.sku === 'BIRCH-PALLET') {
      for (let i = 0; i < Math.min(2, p.units); i++) this.bundles.put(x, y + i * 0.88, z, yaw + (p.hurt && i ? 0.12 : 0), 1, 1, 1, (seed % 9) / 9);
      return;
    }
    this.pallets.put(x, y, z, yaw, 1, 1, 1, (seed % 7) / 7);
    if (p.units > 0) pile(this.loads, p.sku, Math.min(24, p.units), x, y + 0.142, z, yaw, seed % 90, [1.24, 1.02], p.hurt);
  }

  private traffic(s: SimState, alpha: number): void {
    for (const p of this.cars) p.clear();
    for (const c of s.cars) {
      const run = c.prun + (c.run - c.prun) * alpha;
      const at = carPose(c, run);
      const kind = (c.look >> 3) % 10;
      const k = kind < 5 ? 0 : kind < 8 ? 1 : 2;
      const paint = CAR_PAINT[(c.look >> 7) % CAR_PAINT.length];
      this.cars[k * 2 + (c.boot ? 1 : 0)].put(at.x, 0, at.z, at.yaw, 1, 1, 1, (c.look & 255) / 255, paint[0], paint[1], paint[2]);
      if (c.boot || c.phase !== 'parked') this.boot(c.load, at.x, at.z, at.yaw, k);
    }
    for (const p of this.cars) p.flush();
    this.bus.clear();
    const b = s.bus;
    if (b.phase !== 'away') this.bus.put(b.px + (b.x - b.px) * alpha, 0, 90, b.x >= b.px ? HALF : -HALF);
    this.bus.flush();
  }
  /** What did fit. */
  private boot(load: readonly Sku[], x: number, z: number, yaw: number, kind: number): void {
    if (!load.length) return;
    const back = kind === 1 ? 1.2 : 1.5;
    let y = 0.6;
    for (const sku of load.slice(0, 4)) y += pile(this.loads, sku, 1, x - Math.sin(yaw) * back, y, z - Math.cos(yaw) * back, yaw, 3, [1.2, 1.1]) * 0.8;
  }

  /** Where the feature desk stands, or would stand if you let go of it now. */
  showDesk(at: Pick<Display, 'x' | 'z' | 'rot'>): void {
    for (const m of [this.desk, this.deskSigns]) {
      m.position.set(at.x, 0, at.z);
      m.rotation.y = at.rot === 3 ? -HALF : at.rot * HALF;
    }
  }

  doorsReady(s: SimState): void {
    DOORS.dock.forEach((d, i) => (this.lift[i] = s.docksOpen[d.id] ? DOORS.dockHeight - 0.12 : 0));
    this.views.clear();
  }

  private updateTrucks(list: readonly Truck[], now: number, dt: number): void {
    const seen = new Set<number>();
    for (const t of list) {
      const due = t.arrivesAt - now;
      if (t.status === 'EN_ROUTE' && due > 4) continue;
      seen.add(t.id);
      let v = this.views.get(t.id);
      if (!v) {
        v = { id: t.id, dock: t.dock, out: t.status === 'EN_ROUTE' ? 30 : 0, leaving: false, cargo: [], loaded: t.loaded };
        this.views.set(t.id, v);
      }
      v.cargo = t.cargo.toArray();
      v.loaded = t.loaded;
      // Backing in is slow at the end, with a man in a yellow jacket who is not strictly necessary.
      const want = t.status === 'EN_ROUTE' ? Math.max(0, due) ** 1.35 * 4.2 : 0;
      v.out += (want - v.out) * (1 - Math.exp(-dt * 1.4));
    }
    this.trucks.clear();
    for (const m of this.truckSides) m.visible = false;
    let n = 0;
    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        v.leaving = true;
        v.out += dt * Math.min(9, 0.6 + v.out * 0.5);
        if (v.out > 60) {
          this.views.delete(id);
          continue;
        }
      }
      const x = dockX(v.dock);
      const z = TRAILER.z0 - v.out;
      this.trucks.put(x, 0, z, Math.PI, 1, 1, 1, v.id * 0.13);
      const side = this.truckSides[n++];
      if (side) {
        side.visible = true;
        side.position.set(x, 0, z);
        side.rotation.y = Math.PI;
      }
      // Last on, first off: the load shrinks from the tail.
      v.cargo.forEach((p, i) => {
        const at = trailerSpot(v.loaded, i);
        this.pallet(p, x + at.dx, TRAILER.floor, at.z - v.out, HALF);
      });
    }
    this.trucks.flush();
  }
}

