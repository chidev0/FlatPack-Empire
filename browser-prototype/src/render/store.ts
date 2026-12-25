/** The building: shell, roof, racking, tills, docks and the signs that tell you where you are. */
import {
  AISLE_X,
  BAY1,
  BAY2,
  CUT_HEIGHT,
  DECKS,
  DOORS,
  LANE,
  LANE_COUNT,
  laneX,
  RACKS,
  type Rack,
  ROOF_HEIGHT,
  STORE,
  TRUSS_HEIGHT,
  WALL,
  WALLS,
  type WallSegment,
} from '../sim/layout.ts';
import { Build, type Finish, finish } from './build.ts';
import { LAMPS, STRIP, STRIP_X } from './fixtures.ts';
import { PAINT, pallet, type Site, WOOD } from './furnish.ts';
import { FLAGS } from './glsl.ts';
import { murals } from './murals.ts';

const HALF = Math.PI / 2;
const N = Math.PI;

const WALLPAINT: Record<WallSegment['finish'], Finish> = {
  plaster: finish(0xece6da, 'plaster', 0.88),
  sage: finish(0x74897a, 'plaster', 0.88),
  slate: finish(0x3f4d5b, 'plaster', 0.85),
  clay: finish(0xb06a4e, 'plaster', 0.88),
  birch: finish(0xdcc39c, 'planks', 0.55),
  glass: finish(0xbfd3d6, 'plain', 0.1),
  cladding: finish(0xb9bcb6, 'ribbed', 0.62),
};
const STEEL_OUT = finish(0x23445e, 'ribbed', 0.5);
const CAP = finish(0x2a333c, 'metal', 0.55);
const TRUSS = finish(0xc9c8c2, 'metal', 0.55);
const DECKING = finish(0x8d8a83, 'ribbed', 0.75);
const DUCT = finish(0xb4b7b6, 'metal', 0.38);
const LED = finish(0xfff6e8, 'plain', 0.6, { glow: 6.5 });
const CONCRETE = finish(0xb6b2a8, 'concrete', 0.7);

/** Upright members of the pallet racking. */
const POST = finish(0x2a567c, 'metal', 0.45);
const BEAM = finish(0xd98a2b, 'metal', 0.45);
const MESH = finish(0x6d747a, 'metal', 0.6);

export const LEVELS = [0.12, 1.62, 3.0, 4.3, 5.45] as const;
export const RACK_TOP = 6.5;

export interface Shell {
  /** Below the cut: casts shadows, always visible. */
  low: Build;
  /** Roof and everything that lifts off with it. */
  high: Build;
  racks: Build;
  tills: Build;
}

export function buildStore(site: Site, shell: Shell): void {
  walls(site, shell);
  rooms(shell);
  roof(shell);
  RACKS.forEach((k) => rack(site, shell.racks, k));
  tills(site, shell.tills);
  docks(site, shell);
  frontDoor(site, shell);
  corners(site, shell);
  fixtures(shell);
  wayfinding(site, shell);
  murals(site, shell.low);
}

// ---------------------------------------------------------------- walls and rooms

function walls(site: Site, { low, high }: Shell): void {
  for (const w of WALLS) {
    if (w.finish === 'glass') {
      glazed(site, low, w);
      continue;
    }
    const f = WALLPAINT[w.finish];
    const cut = w.isoHeight;
    const along = w.x1 - w.x0 > w.z1 - w.z0;
    if (w.exterior) {
      // Two skins: ribbed steel outside, pale lining inside.
      const m = along ? (w.z0 + w.z1) / 2 : (w.x0 + w.x1) / 2;
      const outLow = along ? w.z0 < 0 : w.x0 < 0;
      const skin = (b: Build, y0: number, y1: number): void => {
        const a: [number, number, number, number] = along ? [w.x0, w.z0, w.x1, m] : [w.x0, w.z0, m, w.z1];
        const c: [number, number, number, number] = along ? [w.x0, m, w.x1, w.z1] : [m, w.z0, w.x1, w.z1];
        b.use(outLow ? STEEL_OUT : f).slab(a[0], y0, a[1], a[2], y1, a[3], 0.004);
        b.use(outLow ? f : STEEL_OUT).slab(c[0], y0, c[1], c[2], y1, c[3], 0.004);
      };
      low.home().cut(99);
      skin(low, 0, cut);
      low.use(CAP).slab(w.x0 - 0.02, cut - 0.05, w.z0 - 0.02, w.x1 + 0.02, cut + 0.004, w.z1 + 0.02, 0.004);
      low.use(CONCRETE).slab(w.x0 - 0.05, 0, w.z0 - 0.05, w.x1 + 0.05, 0.22, w.z1 + 0.05, 0.01);
      high.home().cut(cut);
      skin(high, cut, w.h);
      continue;
    }
    low.home().cut(99).use(f).slab(w.x0, 0, w.z0, w.x1, cut, w.z1, 0.006);
    if (cut < w.h) {
      low.use(CAP).slab(w.x0 - 0.006, cut - 0.03, w.z0 - 0.006, w.x1 + 0.006, cut + 0.002, w.z1 + 0.006, 0.003);
      high.home().cut(cut).use(f).slab(w.x0, cut, w.z0, w.x1, w.h, w.z1, 0.006);
      high.use(PAINT.white).slab(w.x0 - 0.02, w.h - 0.02, w.z0 - 0.02, w.x1 + 0.02, w.h + 0.06, w.z1 + 0.02, 0.006);
    } else low.use(PAINT.white).slab(w.x0 - 0.02, w.h - 0.02, w.z0 - 0.02, w.x1 + 0.02, w.h + 0.06, w.z1 + 0.02, 0.006);
    // Skirting.
    low.use(PAINT.white).slab(w.x0 - 0.012, 0, w.z0 - 0.012, w.x1 + 0.012, 0.1, w.z1 + 0.012, 0.004);
  }
}

function glazed(site: Site, b: Build, w: WallSegment): void {
  const along = w.x1 - w.x0 > w.z1 - w.z0;
  const [mx, mz] = [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2];
  const len = along ? w.x1 - w.x0 : w.z1 - w.z0;
  const n = Math.max(1, Math.round(len / 1.5));
  const cut = w.isoHeight < w.h ? w.isoHeight : 99;
  b.at(mx, 0, mz, along ? 0 : HALF).cut(99).use(PAINT.graphite).box(0, 0, 0, len, 0.12, 0.1, 0.004);
  b.cut(cut).box(0, w.h - 0.08, 0, len, 0.08, 0.1, 0.004).box(0, 2.15, 0, len, 0.05, 0.07, 0.004);
  for (let i = 0; i <= n; i++) b.box(-len / 2 + (len * i) / n, 0.12, 0, 0.05, w.h - 0.2, 0.08, 0.004);
  site.glass.at(mx, 0, mz, along ? 0 : HALF).cut(cut).use(finish(0xcfe3e4, 'plain', 0.08, { glow: 0.35 })).box(0, 0.12, 0, len - 0.04, w.h - 0.2, 0.014, 0.002);
  b.cut(99);
}

const DECK: Record<(typeof DECKS)[number]['finish'], Finish> = {
  birch: finish(0xd9bc92, 'planks', 0.42),
  oak: finish(0xb98f62, 'planks', 0.45),
  tile: finish(0xc9c4b8, 'tile', 0.4),
  rubber: finish(0x3a3f43, 'leather', 0.8),
};

function rooms({ low, high }: Shell): void {
  for (const d of DECKS) {
    low.home().cut(99).use(DECK[d.finish]).slab(d.x0, 0, d.z0, d.x1, 0.045, d.z1, 0.012);
    // A thread of warm light under the lip, where a room meets the street.
    if (d.id.startsWith('deck-b') || d.id.startsWith('deck-c')) {
      if (d.id === 'deck-bistro') continue;
      const e = finish(0xffcf96, 'plain', 0.6, { glow: 2.6 });
      low.flag(FLAGS.LAMP).use(e);
      if (d.x0 < -29) low.slab(d.x0 - 0.012, 0.012, d.z0 + 0.05, d.x0 - 0.002, 0.03, d.z1 - 0.05, 0.001);
      if (d.x1 > -5) low.slab(d.x1 + 0.002, 0.012, d.z0 + 0.05, d.x1 + 0.012, 0.03, d.z1 - 0.05, 0.001);
      if (d.id.startsWith('deck-c')) {
        low.slab(d.x0 - 0.012, 0.012, d.z0, d.x0 - 0.002, 0.03, d.z1, 0.001).slab(d.x1 + 0.002, 0.012, d.z0, d.x1 + 0.012, 0.03, d.z1, 0.001);
        low.slab(d.x0, 0.012, d.z0 - 0.012, d.x1, 0.03, d.z0 - 0.002, 0.001).slab(d.x0, 0.012, d.z1 + 0.002, d.x1, 0.03, d.z1 + 0.012, 0.001);
      }
      low.flag(0);
    }
  }

  // White portal frames turn each bay of the showroom into a doorway.
  const frame = (x: number, z0: number, z1: number, cut: number): void => {
    const t = 0.24;
    const post = (z: number): void => {
      low.home().cut(99).use(PAINT.white).slab(x - t / 2, 0, z - t / 2, x + t / 2, Math.min(cut, 3.0), z + t / 2, 0.012);
      if (cut < 3) high.home().cut(cut).use(PAINT.white).slab(x - t / 2, cut, z - t / 2, x + t / 2, 3.0, z + t / 2, 0.012);
    };
    post(z0);
    post(z1);
    high.home().cut(cut < 3 ? cut : 2.98).use(PAINT.white).slab(x - t / 2, 3.0, z0 - t / 2, x + t / 2, 3.3, z1 + t / 2, 0.012);
    high.flag(FLAGS.LAMP).use(finish(0xffd9a4, 'plain', 0.6, { glow: 3 })).slab(x - 0.02, 2.985, z0 + 0.2, x + 0.02, 2.998, z1 - 0.2, 0.002).flag(0);
  };
  frame(-29.62, 2.29, 10.29, 1.2);
  frame(-29.62, 10.29, 18.2, 1.2);
  frame(-29.62, -4.08, 2.29, 1.2);
  frame(-4.58, 10.9, 18.1, 1.2);
  frame(-4.58, 3.49, 10.9, 1.2);
  frame(-4.58, -4.1, 3.49, 1.2);
  // Header beams back to the spine walls, and slatted birch overhead in the hero room.
  for (const [x0, x1, z] of [[-29.62, -21.7, 2.29], [-29.62, -21.7, 10.29], [-29.62, -21.7, 18.29], [-29.62, -21.7, -4.08], [-11.9, -4.58, 10.9], [-11.9, -4.58, 3.49], [-11.9, -4.58, -4.1], [-11.9, -4.58, 18.1]] as const) {
    high.home().cut(1.2).use(PAINT.white).slab(x0, 3.06, z - 0.11, x1, 3.3, z + 0.11, 0.01);
  }
  for (let i = 0; i < 26; i++) high.home().cut(1.2).use(WOOD.birch).slab(-29.4, 3.32, 6.2 + i * 0.16, -21.8, 3.42, 6.24 + i * 0.16, 0.004);
  for (let i = 0; i < 22; i++) high.home().cut(1.2).use(WOOD.oak).slab(-29.4, 3.32, 14.6 + i * 0.165, -21.8, 3.42, 14.64 + i * 0.165, 0.004);
  // Track rails for the spots.
  high.cut(1.2).use(PAINT.onyx);
  for (const [x0, x1, z] of [[-29.2, -22.2, 8.5], [-29.2, -22.2, 0.4], [-29.2, -22.2, 16.4], [-11.6, -5, 12.8], [-11.6, -5, 5.4], [-11.6, -5, -2]] as const) high.home().slab(x0, 3.54, z - 0.02, x1, 3.58, z + 0.02, 0.003);
}

// ---------------------------------------------------------------- roof

function roof({ high }: Shell): void {
  const b = high.home().cut(CUT_HEIGHT);
  b.use(DECKING).slab(STORE.x0, ROOF_HEIGHT, STORE.z0, STORE.x1, ROOF_HEIGHT + 0.12, STORE.z1, 0.01);
  // Trusses east-west, every eight metres.
  const [y0, y1] = [TRUSS_HEIGHT, ROOF_HEIGHT - 0.24];
  for (let z = -28; z <= 28; z += 8) {
    b.use(TRUSS).slab(STORE.x0, y0, z - 0.07, STORE.x1, y0 + 0.13, z + 0.07, 0.006).slab(STORE.x0, y1, z - 0.07, STORE.x1, y1 + 0.13, z + 0.07, 0.006);
    const step = 1.6;
    for (let x = STORE.x0, i = 0; x < STORE.x1 - 0.1; x += step, i++) b.bar([x, i % 2 ? y1 : y0 + 0.1, z], [x + step, i % 2 ? y0 + 0.1 : y1, z], 0.06, 0.06);
  }
  // Purlins north-south on top of them.
  for (let x = STORE.x0 + 3.2; x < STORE.x1; x += 3.2) b.slab(x - 0.05, ROOF_HEIGHT - 0.12, STORE.z0, x + 0.05, ROOF_HEIGHT, STORE.z1, 0.004);
  // Two long spiral ducts with drops, and a sprinkler main that matters later.
  for (const [x, r, y] of [[-29.2, 0.42, 6.6], [22.6, 0.5, 6.5]] as const) {
    b.use(DUCT);
    for (let z = STORE.z0 + 1; z < STORE.z1 - 1; z += 2.4) b.rod([x, y, z], [x, y, z + 2.36], r, r, 20).rod([x, y, z + 2.34], [x, y, z + 2.42], r + 0.025, r + 0.025, 20);
    // Collars where they go through the end walls.
    for (const [z, s] of [[STORE.z0 + WALL, 1], [STORE.z1 - WALL, -1]] as const) b.rod([x, y, z], [x, y, z + s * 0.72], r, r, 20).rod([x, y, z], [x, y, z + s * 0.035], r + 0.11, r + 0.11, 24, true);
    for (let z = STORE.z0 + 5; z < STORE.z1 - 3; z += 7.2) b.rod([x, y - r + 0.05, z], [x, y - r - 0.35, z], 0.2, 0.2, 16).lathe(x, y - r - 0.5, z, [[0.34, 0], [0.34, 0], [0.2, 0.16]], 18);
  }
  b.use(finish(0x8f3b2e, 'metal', 0.5));
  for (const x of [-35.1, -12.8, 12.8, 36]) {
    b.rod([x, 6.95, STORE.z0 + 0.5], [x, 6.95, STORE.z1 - 0.5], 0.055, 0.055, 10);
    for (let z = STORE.z0 + 3; z < STORE.z1; z += 6) b.rod([x, 6.95, z], [x, ROOF_HEIGHT - 0.1, z], 0.012, 0.012, 5).cyl(x, 6.8, z + 1.5, 0.03, 0.12, 8);
  }
  // Cable trays.
  b.use(MESH);
  for (const x of [-20.4, 6.4]) b.slab(x - 0.2, 7.02, STORE.z0 + 1, x + 0.2, 7.05, STORE.z1 - 1, 0.004).slab(x - 0.22, 7.02, STORE.z0 + 1, x - 0.2, 7.12, STORE.z1 - 1, 0.002).slab(x + 0.2, 7.02, STORE.z0 + 1, x + 0.22, 7.12, STORE.z1 - 1, 0.002);
  // The ceiling rows.
  for (const x of STRIP_X) {
    for (let z = STORE.z0 + 0.9; z + STRIP.length < STORE.z1 - 0.4; z += STRIP.length + STRIP.gap) {
      b.flag(0).use(PAINT.white).slab(x - 0.12, STRIP.y + 0.012, z, x + 0.12, STRIP.y + 0.075, z + STRIP.length, 0.01);
      b.flag(FLAGS.CEIL).use(LED).slab(x - STRIP.width / 2, STRIP.y, z + 0.04, x + STRIP.width / 2, STRIP.y + 0.014, z + STRIP.length - 0.04, 0.003).flag(0);
      b.use(PAINT.steel).rod([x, STRIP.y + 0.07, z + 0.5], [x, ROOF_HEIGHT - 0.1, z + 0.5], 0.006, 0.006, 4).rod([x, STRIP.y + 0.07, z + 2.9], [x, ROOF_HEIGHT - 0.1, z + 2.9], 0.006, 0.006, 4);
    }
  }
}

// ---------------------------------------------------------------- racking

function rack(site: Site, b: Build, k: Rack): void {
  const len = k.z1 - k.z0;
  const pitch = len / k.bays;
  const deep = k.halfDepth;
  const rows = deep > 1 ? [-deep + 0.05, -0.09, 0.09, deep - 0.05] : [-deep + 0.05, deep - 0.05];
  b.home().cut(99);
  for (let i = 0; i <= k.bays; i++) {
    const z = k.z0 + pitch * i;
    b.use(POST);
    for (const dx of rows) b.box(k.x + dx, 0, z, 0.09, RACK_TOP, 0.075, 0.008).use(MESH).box(k.x + dx, 0, z, 0.15, 0.012, 0.13, 0.002).use(POST);
    for (let q = 0; q < rows.length; q += 2) {
      const [a, c] = [k.x + rows[q], k.x + rows[q + 1]];
      for (let y = 0.3, s = 0; y < RACK_TOP - 1; y += 1.05, s++) b.bar([s % 2 ? a : c, y, z], [s % 2 ? c : a, y + 1.05, z], 0.03, 0.03);
    }
  }
  for (const y of LEVELS.slice(1)) {
    b.use(BEAM);
    for (const dx of rows) b.box(k.x + dx, y - 0.13, (k.z0 + k.z1) / 2, 0.045, 0.12, len, 0.006);
    b.use(MESH);
    for (let q = 0; q < rows.length; q += 2) b.box(k.x + (rows[q] + rows[q + 1]) / 2, y - 0.02, (k.z0 + k.z1) / 2, Math.abs(rows[q + 1] - rows[q]) - 0.05, 0.02, len, 0.002);
  }
  // Rack-end guards, then the placard everyone navigates by.
  const small = deep < 1;
  for (const [z, s] of [[k.z1 + 0.02, 1], [k.z0 - 0.02, -1]] as const) {
    if (!small) b.use(PAINT.amber).box(k.x, 0.02, z + s * 0.06, deep * 2 + 0.1, 0.36, 0.06, 0.02);
    b.use(finish(0xc7cac8, 'metal', 0.6)).box(k.x, small ? 0.4 : 0.42, z + s * 0.02, deep * 2 - 0.02, RACK_TOP - 0.5, 0.025, 0.004);
  }
  const south = k.z1 + 0.055;
  if (!small) {
    b.use(PAINT.deep).box(k.x, 2.5, south + 0.02, 1.5, 1.92, 0.05, 0.01);
    site.prints.up(`aisle-${k.placard}`, k.x, 2.52, south + 0.049, 1.46, 0);
    // Blade signs stick out so the number also reads from down the aisle.
    for (const s of [-1, 1]) {
      b.use(PAINT.deep).box(k.x + s * (deep + 0.28), 3.35, k.z1 - 0.3, 0.52, 0.68, 0.05, 0.01);
      site.prints.up(`aisle-${k.placard}`, k.x + s * (deep + 0.28), 3.37, k.z1 - 0.273, 0.5, 0).up(`aisle-${k.placard}`, k.x + s * (deep + 0.28), 3.37, k.z1 - 0.327, 0.5, N);
    }
    // Live prices on both faces.
    for (const s of [-1, 1]) {
      for (let i = 0; i < k.bays; i++) {
        const z = k.z0 + pitch * (i + 0.5);
        b.use(PAINT.graphite).box(k.x + s * (deep + 0.004), 1.465, z, 0.02, 0.19, 0.31, 0.003);
        site.prints.up(`price-${k.sku}`, k.x + s * (deep + 0.017), 1.475, z, 0.28, s * HALF, { glow: 0.14 });
      }
    }
  } else if (k.id.endsWith('front')) {
    const id = k.zone === 'BAY_1' ? 'bay-1' : 'bay-2';
    for (const [z, yaw, y] of [[k.z0 - 0.09, N, 2.35], [k.z1 + 0.09, 0, 2.35]] as const) {
      b.use(PAINT.deep).box(k.x, y, z, 1.34, 0.98, 0.05, 0.01);
      site.prints.up(id, k.x, y + 0.02, z + (yaw ? -0.028 : 0.028), 1.3, yaw);
    }
    b.use(PAINT.deep).box(k.x + deep + 0.42, 3.62, k.z0 + 0.16, 0.86, 0.64, 0.05, 0.01).use(PAINT.graphite).box(k.x + deep + 0.02, 3.9, k.z0 + 0.16, 0.06, 0.06, 0.06, 0.004);
    site.prints.up(id, k.x + deep + 0.42, 3.64, k.z0 + 0.132, 0.84, N).up(id, k.x + deep + 0.42, 3.64, k.z0 + 0.188, 0.84, 0);
    for (let i = 0; i < k.bays; i++) {
      const z = k.z0 + pitch * (i + 0.5);
      b.use(PAINT.graphite).box(k.x + deep + 0.004, 1.465, z, 0.02, 0.19, 0.31, 0.003);
      site.prints.up(`price-${k.sku}`, k.x + deep + 0.017, 1.475, z, 0.28, HALF, { glow: 0.14 });
    }
  }
}

// ---------------------------------------------------------------- checkouts

function tills(site: Site, b: Build): void {
  const { prints } = site;
  const belt = finish(0x202326, 'leather', 0.6);
  for (let lane = 1; lane <= LANE_COUNT; lane++) {
    const x = laneX(lane) + LANE.counterDx;
    const [z0, z1, w] = [LANE.counterZ0, LANE.counterZ1, LANE.counterW];
    b.home().cut(99);
    b.use(PAINT.deep).slab(x - w / 2, 0.08, z0, x + w / 2, 0.84, z1, 0.02).use(PAINT.onyx).slab(x - w / 2 + 0.05, 0, z0 + 0.05, x + w / 2 - 0.05, 0.08, z1 - 0.05, 0.004);
    b.use(WOOD.birch).slab(x - w / 2 - 0.02, 0.84, z0 - 0.02, x + w / 2 + 0.02, 0.89, z1 + 0.02, 0.012);
    b.use(PAINT.amber).slab(x - w / 2 - 0.006, 0.62, z0 + 0.1, x - w / 2 + 0.002, 0.68, z1 - 0.1, 0.002);
    b.use(belt).slab(x - w / 2 + 0.1, 0.888, z0 + 0.06, x + w / 2 - 0.26, 0.9, z0 + 2.3, 0.003);
    b.use(PAINT.steel).slab(x - w / 2 + 0.04, 0.888, z0 + 0.03, x - w / 2 + 0.09, 0.96, z0 + 2.4, 0.006).slab(x + w / 2 - 0.24, 0.888, z0 + 0.03, x + w / 2 - 0.2, 0.93, z0 + 2.4, 0.006);
    // Scanner bed, screen, card terminal.
    b.slab(x - w / 2 + 0.08, 0.888, z0 + 2.42, x + w / 2 - 0.2, 0.905, z0 + 2.95, 0.004).use(finish(0x102028, 'plain', 0.08)).slab(x - 0.22, 0.904, z0 + 2.52, x + 0.06, 0.908, z0 + 2.84, 0.002);
    b.use(PAINT.graphite).box(x + 0.32, 0.89, 18.62, 0.05, 0.36, 0.05, 0.006).box(x + 0.32, 1.2, 18.62, 0.035, 0.27, 0.4, 0.008);
    prints.up('till', x + 0.342, 1.215, 18.62, 0.36, HALF, { glow: 1.1, rough: 0.2 }, 0.24);
    b.box(x - 0.36, 0.89, 18.2, 0.03, 0.2, 0.03, 0.004).box(x - 0.38, 1.07, 18.2, 0.09, 0.05, 0.17, 0.01);
    // Bagging end.
    b.use(PAINT.steel).slab(x - w / 2 + 0.08, 0.888, z1 - 1.55, x + w / 2 - 0.08, 0.9, z1 - 0.08, 0.004);
    b.use(PAINT.white).box(x + 0.05, 0.3, z1 + 0.05, 0.5, 0.42, 0.06, 0.01);
    // The number, up on a mast. The mast also carries the lane light (a live object).
    b.use(PAINT.graphite).box(x + 0.3, 0.88, z0 + 0.14, 0.09, 2.5, 0.09, 0.008);
    b.use(PAINT.deep).box(x + 0.3, 2.42, z0 + 0.14, 0.62, 0.84, 0.16, 0.014);
    prints.up(`lane-${lane}`, x + 0.3, 2.43, z0 + 0.052, 0.6, N, { glow: 0.35 }).up(`lane-${lane}`, x + 0.3, 2.43, z0 + 0.228, 0.6, 0, { glow: 0.35 });
    // Impulse shelf on the queue side.
    b.use(WOOD.ply).box(x - 0.02, 0.18, z0 - 0.17, 0.72, 0.03, 0.28, 0.004).box(x - 0.02, 0.5, z0 - 0.15, 0.72, 0.03, 0.24, 0.004);
    for (let i = 0; i < 5; i++) b.use([PAINT.terracotta, PAINT.amber, PAINT.stone, PAINT.spruce, PAINT.blue][(i + lane) % 5]).box(x - 0.3 + i * 0.14, 0.21, z0 - 0.17, 0.1, 0.18, 0.12, 0.012).cyl(x - 0.3 + i * 0.14, 0.53, z0 - 0.15, 0.042, 0.11, 10);
  }
  // Rails that keep lines apart.
  b.use(PAINT.steel);
  for (let lane = 1; lane <= LANE_COUNT; lane++) {
    const x = laneX(lane) + LANE.counterDx;
    b.rod([x - 0.4, 0.86, 13.6], [x - 0.4, 0.86, 15.36], 0.018).rod([x - 0.4, 0, 13.6], [x - 0.4, 0.86, 13.6], 0.02);
  }
}

// ---------------------------------------------------------------- docks and front door

function docks(site: Site, { low, high }: Shell): void {
  const { prints } = site;
  const zi = STORE.z1 - WALL;
  for (const d of DOORS.dock) {
    const [w, h] = [DOORS.dockWidth, DOORS.dockHeight];
    low.home().cut(99);
    // Header above the opening.
    low.use(WALLPAINT.cladding).slab(d.x - w / 2, h, zi, d.x + w / 2, CUT_HEIGHT, STORE.z1 - WALL / 2, 0.004).use(STEEL_OUT).slab(d.x - w / 2, h, STORE.z1 - WALL / 2, d.x + w / 2, CUT_HEIGHT, STORE.z1, 0.004);
    high.home().cut(CUT_HEIGHT).use(WALLPAINT.cladding).slab(d.x - w / 2, CUT_HEIGHT, zi, d.x + w / 2, ROOF_HEIGHT, STORE.z1 - WALL / 2, 0.004).use(STEEL_OUT).slab(d.x - w / 2, CUT_HEIGHT, STORE.z1 - WALL / 2, d.x + w / 2, ROOF_HEIGHT, STORE.z1, 0.004);
    // Rubber shelter outside, steel frame inside, a plate across the gap.
    const hood = d.id === 2 ? PAINT.amber : PAINT.graphite;
    for (const s of [-1, 1]) {
      low.use(PAINT.rubber).box(d.x + s * (w / 2 + 0.02), 0, STORE.z1 + 0.22, 0.42, h + 0.1, 0.46, 0.03).use(hood).box(d.x + s * (w / 2 + 0.3), 0, STORE.z1 + 0.2, 0.18, h + 0.45, 0.5, 0.02);
      low.use(PAINT.graphite).box(d.x + s * (w / 2 + 0.05), 0, zi - 0.04, 0.12, h + 0.1, 0.1, 0.01);
      low.use(PAINT.amber).cyl(d.x + s * (w / 2 + 0.55), 0, zi - 0.7, 0.09, 1.05, 14).use(PAINT.onyx).cyl(d.x + s * (w / 2 + 0.55), 0.62, zi - 0.7, 0.093, 0.16, 14);
      low.use(PAINT.rubber).box(d.x + s * 1.25, 0.25, STORE.z1 + 0.5, 0.3, 0.36, 0.16, 0.02);
    }
    low.use(PAINT.rubber).box(d.x, h - 0.28, STORE.z1 + 0.22, w, 0.42, 0.46, 0.03).use(hood).box(d.x, h + 0.14, STORE.z1 + 0.2, w + 0.78, 0.3, 0.52, 0.02);
    low.use(PAINT.graphite).box(d.x, h, zi - 0.04, w + 0.2, 0.12, 0.1, 0.01);
    low.use(finish(0x83888b, 'metal', 0.5, { metal: true })).slab(d.x - w / 2 + 0.2, 0, zi - 1.7, d.x + w / 2 - 0.2, 0.016, STORE.z1 + 0.35, 0.004);
    prints.flat('stripes', d.x, 0.019, zi - 1.62, w - 0.42, 0.16, 0, { rough: 0.7 });
    // Numbers in and out.
    low.use(PAINT.graphite).box(d.x, h + 0.16 - 0.9, zi - 0.62, 0.001, 0.001, 0.001, 0.0001);
    high.home().cut(CUT_HEIGHT).use(PAINT.graphite).box(d.x, 4.5, zi - 0.06, 1.1, 1.1, 0.06, 0.012);
    prints.up(`dock-${d.id}`, d.x, 4.52, zi - 0.095, 1.06, N, { cut: CUT_HEIGHT });
    high.use(PAINT.graphite).box(d.x, 4.72, STORE.z1 + 0.04, 1.34, 1.34, 0.08, 0.012);
    prints.up(`dock-${d.id}`, d.x, 4.74, STORE.z1 + 0.085, 1.3, 0, { cut: CUT_HEIGHT, glow: 0.25 });
    // And a low one for the overview, on the shelter itself.
    prints.up(`dock-${d.id}`, d.x - w / 2 - 1.05, 2.5, STORE.z1 + 0.012, 1, 0, { glow: 0.2 });
    low.use(PAINT.graphite).box(d.x + w / 2 + 0.95, 1.05, zi - 0.05, 0.34, 0.5, 0.09, 0.01);
  }
  // Chargers and a wrapping station fill the corner.
  low.use(PAINT.amber).box(-41.2, 0, 22.8, 0.5, 1.3, 0.7, 0.02).box(-41.2, 0, 23.8, 0.5, 1.3, 0.7, 0.02).use(PAINT.onyx).box(-40.94, 0.7, 22.8, 0.02, 0.4, 0.5, 0.004).box(-40.94, 0.7, 23.8, 0.02, 0.4, 0.5, 0.004);
  for (let i = 0; i < 4; i++) pallet(low, -41, i * 0.122, 29.6);
  for (let i = 0; i < 7; i++) pallet(low, -40.9, i * 0.122, 28.2);
  for (const [x, z] of [[-15.1, 24.4], [-15.1, 27]] as const) low.use(PAINT.graphite).box(x, 0, z, 0.9, 0.1, 1.4, 0.01).use(finish(0xdfe6e8, 'plain', 0.2)).cyl(x, 0.1, z, 0.24, 1, 16);
}

function frontDoor(site: Site, { low, high }: Shell): void {
  const { entrance } = DOORS;
  const [x0, x1, h] = [entrance.x0, entrance.x1, entrance.h];
  const zi = STORE.z1 - WALL;
  low.home().cut(99).use(WALLPAINT.cladding).slab(x0, h, zi, x1, CUT_HEIGHT, STORE.z1 - WALL / 2, 0.004).use(STEEL_OUT).slab(x0, h, STORE.z1 - WALL / 2, x1, CUT_HEIGHT, STORE.z1, 0.004);
  high.home().cut(CUT_HEIGHT).use(WALLPAINT.cladding).slab(x0, CUT_HEIGHT, zi, x1, ROOF_HEIGHT, STORE.z1 - WALL / 2, 0.004).use(STEEL_OUT).slab(x0, CUT_HEIGHT, STORE.z1 - WALL / 2, x1, ROOF_HEIGHT, STORE.z1, 0.004);
  // Frames with a way in, a way out, and glass between.
  low.use(PAINT.graphite);
  for (const x of [x0 + 0.05, -2.95, -0.62, 0.62, 2.95, x1 - 0.05]) low.box(x, 0, STORE.z1 - 0.14, 0.1, h, 0.14, 0.008);
  low.slab(x0, h - 0.16, STORE.z1 - 0.21, x1, h, STORE.z1 - 0.07, 0.008);
  const pane = finish(0xcfe3e4, 'plain', 0.08, { glow: 0.2 });
  for (const [a, b] of [[x0 + 0.1, -2.98], [-0.58, 0.58], [2.98, x1 - 0.1]] as const) site.glass.home().cut(99).use(pane).slab(a, 0.05, STORE.z1 - 0.147, b, h - 0.16, STORE.z1 - 0.133, 0.002);
  low.use(finish(0x3b3f42, 'rug', 1)).slab(x0 + 0.3, 0, 28.6, x1 - 0.3, 0.012, 31.5, 0.004);
  // Canopy.
  low.use(PAINT.amber).slab(x0 - 1.2, 3.62, STORE.z1, x1 + 1.2, 4.24, STORE.z1 + 3.1, 0.03).use(PAINT.white).slab(x0 - 1.1, 3.58, STORE.z1 + 0.1, x1 + 1.1, 3.62, STORE.z1 + 3, 0.004);
  for (const x of [x0 - 0.95, x1 + 0.95]) low.use(PAINT.deep).box(x, 0, STORE.z1 + 2.75, 0.32, 3.6, 0.32, 0.02);
  low.flag(FLAGS.LAMP).use(finish(0xffe5bd, 'plain', 0.6, { glow: 4 }));
  for (const x of [-3, -1, 1, 3]) low.box(x, 3.572, STORE.z1 + 1.6, 0.9, 0.01, 0.16, 0.002);
  low.flag(0);
  site.prints.up('entrance', 0, 3.68, STORE.z1 + 3.112, 2.4, 0, { glow: 0.35 });
  for (const x of [x0 - 0.95, x1 + 0.95]) site.prints.up('go', x, 2.4, STORE.z1 + 2.914, 0.28, 0);
  // Shop windows beside the door.
  for (const s of [-1, 1]) {
    const x = s * 8.6;
    low.use(PAINT.graphite).box(x, 0.45, STORE.z1 + 0.03, 6.6, 2.5, 0.08, 0.01).flag(FLAGS.LAMP).use(finish(0xffdcae, 'plain', 0.4, { glow: 0.7 })).box(x, 0.55, STORE.z1 + 0.075, 6.4, 2.3, 0.01, 0.002).flag(0);
    for (let i = 0; i < 3; i++) site.prints.up(`print-${(i + (s > 0 ? 3 : 0)) % 6}`, x - 2 + i * 2, 0.75, STORE.z1 + 0.088, 1.3, 0, { glow: 0.5 });
  }
  high.home().cut(CUT_HEIGHT);
  site.prints.up('facade', 0.4, 5.1, STORE.z1 + 0.03, 15.5, 0, { cut: CUT_HEIGHT, glow: 0.8 }).up('asland', 21.6, 5.5, STORE.z1 + 0.03, 9, 0, { cut: CUT_HEIGHT, glow: 0.6 });
  // The band that carries the colour when the roof is off.
  low.use(PAINT.deep).slab(-13.4, 3.05, STORE.z1, x0 - 1.25, 4.2, STORE.z1 + 0.06, 0.004).slab(x1 + 1.25, 3.05, STORE.z1, STORE.x1, 4.2, STORE.z1 + 0.06, 0.004);
  site.prints.up('asland', 21.6, 3.16, STORE.z1 + 0.064, 5.2, 0, { glow: 0.4 });
}

// ---------------------------------------------------------------- bistro, returns, office

function corners(site: Site, { low, high }: Shell): void {
  const { prints } = site;
  low.home().cut(99);
  // Bistro back wall: birch boards, open shelves, a hood, the menu.
  low.use(finish(0xdcc39c, 'planks', 0.55)).slab(-41.6, 0, STORE.z0 + WALL, -20.8, 3.1, STORE.z0 + WALL + 0.05, 0.004);
  for (const y of [1.5, 1.95]) low.use(WOOD.oak).slab(-40.6, y, STORE.z0 + WALL + 0.05, -31.4, y + 0.035, STORE.z0 + WALL + 0.36, 0.005);
  for (let i = 0; i < 30; i++) {
    const x = -40.4 + i * 0.3;
    if (i % 7 === 3) continue;
    low.use([PAINT.white, PAINT.stone, PAINT.spruce, PAINT.terracotta][(i * 5) % 4]).cyl(x, i % 2 ? 1.535 : 1.985, STORE.z0 + WALL + 0.2, 0.05 + (i % 3) * 0.025, 0.07 + (i % 4) * 0.05, 12);
  }
  low.use(PAINT.steel).slab(-31, 0.05, STORE.z0 + WALL + 0.05, -26.6, 0.92, STORE.z0 + WALL + 0.62, 0.01).slab(-31, 2.1, STORE.z0 + WALL + 0.05, -26.6, 2.6, STORE.z0 + WALL + 0.8, 0.02);
  low.use(PAINT.onyx).slab(-30.6, 0.2, STORE.z0 + WALL + 0.62, -29.4, 0.8, STORE.z0 + WALL + 0.64, 0.004).slab(-29.1, 0.2, STORE.z0 + WALL + 0.62, -27.9, 0.8, STORE.z0 + WALL + 0.64, 0.004);
  prints.up('menu', -38.1, 2.14, STORE.z0 + WALL + 0.4, 2.1, 0, { glow: 0.8 }).up('menu', -35.8, 2.14, STORE.z0 + WALL + 0.4, 2.1, 0, { glow: 0.8 });
  low.use(PAINT.graphite).slab(-39.2, 2.1, STORE.z0 + WALL + 0.3, -34.7, 3.16, STORE.z0 + WALL + 0.39, 0.008);
  // Names on walls, facing the people walking up.
  const board = (id: string, x: number, y: number, z: number, w: number, tall: number, yaw: number, f: Finish): void => {
    low.at(x, 0, z, yaw).use(f).box(0, y - 0.03, -0.025, w + 0.08, tall + 0.06, 0.05, 0.008);
    prints.up(id, x + Math.sin(yaw) * 0.004, y, z + Math.cos(yaw) * 0.004, w, yaw, { glow: 0.3 });
    low.home();
  };
  board('bistro', -25.8, 2.42, -14.26, 3.2, 0.64, 0, PAINT.spruce);
  board('returns', 25.94, 2.4, -23.7, 0.01, 0.01, -HALF, PAINT.amber);
  // Returns: a long amber fascia over the opening, visible across the hall.
  low.use(PAINT.amber).slab(25.92, 2.3, -27.4, 26.06, 3.2, -20, 0.02);
  prints.up('returns', 25.91, 2.36, -23.7, 4.9, -HALF, { glow: 0.3 });
  low.use(finish(0xe0a02c, 'plaster', 0.8)).slab(26.18, 0, STORE.z0 + WALL, 41.6, 1.1, STORE.z0 + WALL + 0.02, 0.002);
  // Office wall: the e-paper board nobody trusts, notes, and a clock.
  const wz = -17.02;
  low.use(PAINT.graphite).box(36.35, 0.98, wz + 0.02, 1.86, 1.42, 0.05, 0.012);
  prints.up('board', 36.35, 1.02, wz + 0.05, 1.78, 0, { glow: 0.22, rough: 0.7 });
  prints.up('notes', 30.5, 1.3, wz + 0.012, 0.95, 0, { rough: 0.9 });
  low.use(PAINT.onyx).at(35.4, 2.62, wz + 0.02).cyl(0, 0, 0, 0.001, 0.001, 4);
  low.home();
  prints.up('clock', 35.35, 2.5, wz + 0.02, 0.4, 0, { rough: 0.3 });
  prints.up('office', 28.97, 2.3, -14.9, 1.5, -HALF, { glow: 0.25 }).up('staff', 28.97, 2.3, -7.9, 1.5, -HALF, { glow: 0.25 });
  high.cut(CUT_HEIGHT);
}

// ---------------------------------------------------------------- lamps you can see

function fixtures({ low, high }: Shell): void {
  const bulb = finish(0xffd29a, 'plain', 0.6, { glow: 7 });
  const inside = finish(0xffe2ba, 'plain', 0.7, { glow: 1.6 });
  for (const l of LAMPS) {
    const tint = finish(l.tint ?? 0x293136, 'metal', 0.45);
    // Pendants hang from the roof in the first-person view; in the overview the cord goes and the shade stays.
    if (l.shape === 'dome' || l.shape === 'pendant' || l.shape === 'globe') {
      const top = l.y > 2.2 || l.x > 6 ? 6.8 : 3.4;
      high.home().cut(Math.min(CUT_HEIGHT, l.y + 0.3)).use(PAINT.onyx).rod([l.x, l.y + 0.2, l.z], [l.x, top, l.z], 0.005, 0.005, 5);
      low.home().cut(99);
      if (l.shape === 'dome') {
        low.use(tint).lathe(l.x, l.y - 0.07, l.z, [[0.24, 0], [0.24, 0], [0.235, 0.05], [0.17, 0.155], [0.06, 0.215], [0.03, 0.27], [0, 0.27]], 28);
        low.flag(FLAGS.LAMP).use(inside).lathe(l.x, l.y - 0.068, l.z, [[0.03, 0.2], [0.16, 0.14], [0.232, 0]], 24).use(bulb).blob(l.x, l.y, l.z, 0.05, 0.05, 0.05, 0, 10).flag(0);
      } else if (l.shape === 'pendant') {
        low.use(tint).lathe(l.x, l.y - 0.04, l.z, [[0.11, 0], [0.11, 0], [0.1, 0.16], [0.03, 0.22], [0, 0.22]], 20);
        low.flag(FLAGS.LAMP).use(bulb).cyl(l.x, l.y - 0.03, l.z, 0.085, 0.012, 16).flag(0);
      } else low.flag(FLAGS.LAMP).use(finish(l.tint ?? 0xfff3df, 'plain', 0.4, { glow: 2.2 })).blob(l.x, l.y, l.z, 0.17, 0.17, 0.17, 0, 20).flag(0).use(PAINT.brass).cyl(l.x, l.y + 0.16, l.z, 0.04, 0.05, 12);
    } else if (l.shape === 'spot' && l.aim) {
      const d = [l.aim[0] - l.x, l.aim[1] - l.y, l.aim[2] - l.z];
      const n = Math.hypot(d[0], d[1], d[2]);
      const [ux, uy, uz] = [d[0] / n, d[1] / n, d[2] / n];
      const a = [l.x - ux * 0.13, l.y - uy * 0.13, l.z - uz * 0.13] as const;
      const c = [l.x + ux * 0.07, l.y + uy * 0.07, l.z + uz * 0.07] as const;
      high.home().cut(l.y > 3.6 ? CUT_HEIGHT - 0.6 : 1.2).use(PAINT.onyx).rod(a, c, 0.05, 0.062, 14, true).rod([l.x, l.y + 0.02, l.z], [l.x, l.y > 3.6 ? 6.9 : 3.56, l.z], 0.008, 0.008, 5);
      high.flag(FLAGS.LAMP).use(bulb).rod(c, [c[0] + ux * 0.004, c[1] + uy * 0.004, c[2] + uz * 0.004], 0.05, 0.05, 14, true).flag(0);
    }
  }
}

// ---------------------------------------------------------------- wayfinding

/** Hanging board on two rods, printed both sides. */
function hang(site: Site, high: Build, front: string, back: string, x: number, y: number, z: number, w: number, yaw: number, body: Finish, glow = 0.3): void {
  const tall = w / site.cellAspect(front);
  high.at(x, 0, z, yaw).cut(3).use(body).box(0, y - 0.03, 0, w + 0.06, tall + 0.06, 0.07, 0.012).use(PAINT.steel);
  for (const s of [-1, 1]) high.rod([s * w * 0.42, y + tall, 0], [s * w * 0.42, ROOF_HEIGHT - 0.2, 0], 0.008, 0.008, 5);
  high.home();
  const [dx, dz] = [Math.sin(yaw) * 0.038, Math.cos(yaw) * 0.038];
  site.prints.up(front, x + dx, y, z + dz, w, yaw, { cut: 3, glow }).up(back, x - dx, y, z - dz, w, yaw + N, { cut: 3, glow });
}

/** Where the Bay 1 shut-off wheel turns. */
export const VALVE = { x: -40.75, y: 1.12, z: 17.08 } as const;
const SIGNAL_RED = finish(0xb23a2e, 'metal', 0.42);

function wayfinding(site: Site, { high, low }: Shell): void {
  const { prints } = site;
  // Dock Street: the big one, square in view from the first step, then the amber one beyond it.
  hang(site, high, 'b2', 'wayback', -31.6, 3.25, 8.2, 2.5, N, PAINT.deep, 0.32);
  hang(site, high, 'way', 'way', -33, 3.3, 15.2, 1.9, N, PAINT.amber, 0.35);
  hang(site, high, 'dockstreet', 'receiving', -33.3, 3.42, -5.4, 2.6, N, PAINT.onyx, 0.25);
  // Main concourse.
  hang(site, high, 'wayback', 'way', -1.2, 3.35, 22.6, 2.4, 0, PAINT.amber, 0.35);
  hang(site, high, 'b1', 'b1', -2.2, 3.3, 13.4, 2.3, 0, PAINT.deep, 0.32);
  hang(site, high, 'wayback', 'way', 1.4, 3.4, -1.6, 2.1, 0, PAINT.amber, 0.35);
  hang(site, high, 'selfserve', 'selfserve', -6.4, 3.7, -8.3, 6.4, 0, PAINT.deep, 0.35);
  hang(site, high, 'selfserve', 'selfserve', 12.8, 3.7, -8.3, 6.4, 0, PAINT.deep, 0.35);
  hang(site, high, 'market', 'market', 20, 3.5, 3.4, 4.6, 0, PAINT.spruce, 0.35);
  hang(site, high, 'service', 'service', -9.6, 2.95, 21.4, 3.2, 0, PAINT.deep, 0.35);
  hang(site, high, 'bistro', 'bistro', -33, 3.36, -12.9, 3.4, 0, PAINT.spruce, 0.35);

  // Emergency exit, lit and never blocked.
  low.home().cut(99).use(PAINT.spruce).slab(STORE.x0 + 0.02, 0, DOORS.exit.z - 0.68, STORE.x0 + 0.1, 2.31, DOORS.exit.z + 0.68, 0.01).use(PAINT.steel).box(STORE.x0 + 0.15, 1.02, DOORS.exit.z, 0.05, 0.05, 1.1, 0.01);
  low.use(PAINT.white).slab(STORE.x0, 0, DOORS.exit.z - 0.74, STORE.x0 + WALL, 2.32, DOORS.exit.z - 0.68, 0.006).slab(STORE.x0, 0, DOORS.exit.z + 0.68, STORE.x0 + WALL, 2.32, DOORS.exit.z + 0.74, 0.006).slab(STORE.x0, 2.3, DOORS.exit.z - 0.74, STORE.x0 + WALL, CUT_HEIGHT, DOORS.exit.z + 0.74, 0.006);
  prints.up('exitrun', STORE.x0 + WALL + 0.04, 2.45, DOORS.exit.z, 0.7, HALF, { glow: 2.4 });
  low.use(PAINT.graphite).box(STORE.x0 + WALL + 0.02, 2.42, DOORS.exit.z, 0.03, 0.41, 0.76, 0.006);

  // The Bay 1 shut-off: a red wheel on the riser, where anybody could reach it.
  const { x: vx, y: vy, z: vz } = VALVE;
  // It faces east, the way everybody comes at it.
  const px = vx - 0.16;
  low.home().cut(99).use(SIGNAL_RED).rod([px, 0, vz], [px, CUT_HEIGHT, vz], 0.055, 0.055, 14).rod([px, vy, vz], [vx, vy, vz], 0.022, 0.022, 10);
  high.home().cut(0).use(SIGNAL_RED).rod([px, CUT_HEIGHT, vz], [px, 6.75, vz], 0.055, 0.055, 14);
  for (const y of [0.55, 2.4]) low.use(PAINT.steel).rod([px, y, vz], [px, y + 0.07, vz], 0.072, 0.072, 14, true);
  low.use(PAINT.graphite).box(px, vy - 0.09, vz, 0.17, 0.18, 0.17, 0.02).use(SIGNAL_RED);
  const rim = (i: number): [number, number, number] => [vx, vy + Math.cos((i / 18) * 2 * Math.PI) * 0.155, vz + Math.sin((i / 18) * 2 * Math.PI) * 0.155];
  for (let i = 0; i < 18; i++) low.rod(rim(i), rim(i + 1), 0.0125, 0.0125, 7);
  for (let i = 0; i < 18; i += 6) low.bar([vx, vy, vz], rim(i), 0.018, 0.012);
  prints.up('shutoff', px + 0.078, 1.62, vz, 0.42, HALF);
  low.use(PAINT.graphite).box(px + 0.066, 1.612, vz, 0.012, 0.245, 0.44, 0.004);
  // The bulkhead lamp over it, in its cage.
  low.use(PAINT.graphite).rod([px, 2.36, vz], [px + 0.5, 2.36, vz], 0.013, 0.013, 8).lathe(px + 0.5, 2.27, vz, [[0.02, 0.1], [0.1, 0.055], [0.105, 0.04], [0.02, 0.085]], 18);
  for (let i = 0; i < 6; i++) low.rod([px + 0.5 + Math.sin(i) * 0.07, 2.32, vz + Math.cos(i) * 0.07], [px + 0.5 + Math.sin(i) * 0.05, 2.17, vz + Math.cos(i) * 0.05], 0.004, 0.004, 5);
  low.flag(FLAGS.LAMP).use(finish(0xfff0d4, 'plain', 0.4, { glow: 6 })).blob(px + 0.5, 2.25, vz, 0.05, 0.075, 0.05, 0, 10).flag(0);

  // On the floor: where to walk, where not to.
  const decal = { rough: 0.6 };
  site.decals.flat('go', -32.4, 0.004, 3.1, 1.5, 0.95, 0, decal).flat('go', -32.4, 0.004, 11.6, 1.5, 0.95, 0, decal).flat('go', -33.2, 0.004, -9, 1.5, 0.95, 0, decal);
  site.decals.flat('go', 0.6, 0.004, 25.4, 1.9, 1.25, N, decal).flat('go', 0.6, 0.004, 9.6, 1.9, 1.25, N, decal).flat('fork', 0.6, 0.004, -5.9, 2.2, 1.45, N, decal).flat('go', -24, 0.004, -6.4, 1.7, 1.1, -HALF, decal).flat('go', 22, 0.004, -6.3, 1.7, 1.1, HALF, decal);
  for (const x of AISLE_X) for (const s of [-1, 1]) for (let z = -29; z < -9.6; z += 1.1) site.decals.flat('dash', x + s * 1.62, 0.004, z + 0.5, 0.1, 0.9, HALF, decal);
  for (let z = BAY2.z0; z < BAY1.z1; z += 1.1) site.decals.flat('dash', -35.55, 0.004, z + 0.5, 0.1, 0.9, HALF, decal);
  for (let z = -4; z < 18; z += 0.9) site.decals.flat('line', -30.45, 0.004, z + 0.3, 0.05, 0.6, 0, decal);
  for (const d of DOORS.dock) site.decals.flat('keepclear', d.x, 0.004, 28.2, 4.2, 2.6, 0, decal);
  site.decals.flat('walkers', -31, 0.004, 20.4, 0.9, 0.9, N, decal).flat('walkers', -8, 0.004, 24.4, 0.9, 0.9, N, decal);
  site.decals.flat('keepclear', -40.9, 0.004, DOORS.exit.z, 1.5, 1.35, HALF, decal);
  for (let z = 20.6; z < 27; z += 0.9) site.decals.flat('line', -36, 0.004, z + 0.3, 0.05, 0.6, 0, decal);
  // The second forklift's parking space, which it hits about half the time.
  for (const s of [-1, 1]) site.decals.flat('amberline', 22.8 + s * 1.15, 0.004, -12.9, 0.09, 4.2, 0, decal);
  site.decals.flat('amberline', 22.8, 0.004, -15, 2.39, 0.09, 0, decal);
  prints.up('second', 22.9, 2.5, STORE.z0 + WALL + 0.012, 3.6, 0, { rough: 0.6 });
}
