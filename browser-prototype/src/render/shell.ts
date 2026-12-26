/**
 * The building: walls with holes in them, floors with holes in them, and a
 * great deal of roof. Everything here is read off the floor plan, so a doorway
 * people can walk through is always a doorway you can see.
 */
import { COLUMNS, DECKS } from '../sim/furniture.ts';
import {
  CEILINGS,
  DOORS,
  DOORWAYS,
  type Level,
  LIFT,
  OPENINGS,
  type Opening,
  PIPE,
  type Rect,
  ROOF_HEIGHT,
  SLAB_UNDER,
  STORE,
  TRUSS_HEIGHT,
  UPPER_FLOORS,
  UPPER_Y,
  VOIDS,
  WALL,
  WALLS,
  type WallSegment,
} from '../sim/layout.ts';
import { Build, type Finish, finish } from './build.ts';
import { LAMPS } from './fixtures.ts';
import { FLAGS } from './glsl.ts';
import { PAINT, WOOD } from './palette.ts';
import type { Prints } from './signs.ts';

const HALF = Math.PI / 2;

/** Everything built once, sorted by what has to disappear when. */
export interface Parts {
  /** Ground storey and warehouse up to where the tablet cuts them. */
  ground: Build;
  /** The rest of those walls, the roof, and what hangs from it. */
  high: Build;
  /** What is fixed to the underside of the upper floor. */
  under: Build;
  /** The upper storey: slab, walls, rails. */
  upper: Build;
  upperHigh: Build;
  racks: Build;
  tills: Build;
  outside: Build;
  far: Build;
  glass: Build;
  glassUp: Build;
  prints: Prints;
  printsUp: Prints;
  /** Paint on floors. */
  decals: Prints;
  decalsUp: Prints;
  /** Width over height of a print. */
  aspect: (id: string) => number;
}

/** Where the Bay 1 main comes up the receiving wall, and where the visible low part of it stops. */
export const RISER = { x: -0.95, y: 3, z: -17.92 } as const;

/** Above this the warehouse is roof, and the tablet does without. */
export const ROOF_CUT = 7.6;

const WALLPAINT: Record<WallSegment['finish'], Finish> = {
  plaster: finish(0xeae2d2, 'plaster', 0.92),
  sage: finish(0x8fa18d, 'plaster', 0.92),
  slate: finish(0x55616b, 'plaster', 0.9),
  clay: finish(0xb8704f, 'plaster', 0.92),
  linen: finish(0xd9ccb3, 'plaster', 0.92),
  cobalt: finish(0x46659a, 'plaster', 0.9),
  mustard: finish(0xcb9c40, 'plaster', 0.92),
  birch: finish(0xdcc096, 'planks', 0.66),
  glass: finish(0xc4d3d3, 'plain', 0.1),
  rail: finish(0xddc198, 'wood', 0.6),
  mesh: finish(0x6d746f, 'metal', 0.7),
  block: finish(0xdad6ca, 'block', 0.9),
  cladding: finish(0xcfd1cb, 'ribbed', 0.8),
};
/** Tarred pine for the part people love, pale tin for the part that does the work. */
const TAR = finish(0x33363a, 'planks', 0.82);
const TIN = finish(0xb3b4aa, 'ribbed', 0.72);
const PLINTH = finish(0x9a988f, 'concrete', 0.9);
const POCHE = finish(0x262b33, 'plain', 0.9);
const TRUSS = finish(0xbfc3bf, 'metal', 0.7);
const DECKING = finish(0xa9aaa3, 'ribbed', 0.85);
const DUCT = finish(0xb9bdbb, 'metal', 0.6);
const SPRINKLER = finish(0x9c4a36, 'metal', 0.6);
const PANE = finish(0xd3e2e0, 'plain', 0.08, { glow: 0.22 });

const OUTWARD: Record<string, 1 | -1> = {
  north: -1, 'north-staff': -1, 'north-up': -1, 'notch-s': -1, 'notch-e': -1, 'office-n': -1, west: -1, 'west-up': -1, east: 1, south: 1, 'south-block': 1, 'south-up': 1,
  'office-out': -1, 'gable-n': -1, 'line-up': -1, 'stairwell-n': -1, 'stairwell-s': 1, 'stairwell-w': -1,
};
const TINNED = new Set(['north', 'east', 'south', 'line-up']);
export const family = (id: string): string => id.replace(/-\d+$/, '');

/** Bits of outside wall nobody walks near, so the floor plan does not mention them. */
const outer = (id: string, level: Level, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, isoHeight: number, f: WallSegment['finish'] = 'plaster'): WallSegment => ({
  id: `${id}-0`, level, x0, z0, x1, z1, y0, h: y1 - y0, finish: f, isoHeight, exterior: true,
});
const HIDDEN: readonly WallSegment[] = [
  outer('office-out', 1, -17.3, -24.4, -17, -15, UPPER_Y, 7.9, 2.4),
  outer('gable-n', 1, -17, -15.3, -4, -15, 7.8, ROOF_HEIGHT, 0),
  outer('line-up', 0, -4.3, STORE.z0, -4, -27, 4.75, ROOF_HEIGHT, 0, 'cladding'),
  outer('stairwell-n', 0, -21.4, -26.7, -17, -26.5, 4.6, 7.7, 0),
  outer('stairwell-s', 0, -21.4, -24.6, -17, -24.4, 4.6, 7.7, 0),
  outer('stairwell-w', 0, -21.6, -26.7, -21.4, -24.4, 4.6, 6.4, 0),
];

/** The bottom of the wall above a doorway, or null where the gap goes all the way up. */
function headAt(wall: string, z: number): number | null {
  if (wall === 'north') return DOORS.dockHeight;
  if (wall === 'south' || wall === 'south-block') return DOORS.leave.h;
  if (wall === 'east') return 2.3;
  if (wall === 'x-line') return z < -10 ? 2.2 : z < 0 ? DOORS.portal.h : 3.3;
  if (wall === 'receiving-s') return DOORS.gateHeight;
  if (wall === 'market-s' || wall === 'lobby-e') return 3.4;
  if (wall === 'passage-s' || wall === 'restaurant-n') return 3.1;
  if (wall === 'landing-w') return z < 9 ? 2.28 : z > 14.6 ? 2.55 : null;
  if (wall === 'landing-n') return 2.6;
  if (wall === 'spine') return 2.3;
  if (/^(corridor|notch|market-n|returns|home|office)/.test(wall)) return 2.15;
  return null;
}

/** One rectangle with another cut out of it. */
export function minus(q: Rect, hole: Rect): Rect[] {
  if (hole.x0 >= q.x1 || hole.x1 <= q.x0 || hole.z0 >= q.z1 || hole.z1 <= q.z0) return [q];
  const [x0, x1] = [Math.max(q.x0, hole.x0), Math.min(q.x1, hole.x1)];
  const [z0, z1] = [Math.max(q.z0, hole.z0), Math.min(q.z1, hole.z1)];
  return [
    { ...q, z1: z0 },
    { ...q, z0: z1 },
    { x0: q.x0, x1: x0, z0, z1 },
    { x0: x1, x1: q.x1, z0, z1 },
  ].filter((p) => p.x1 - p.x0 > 0.01 && p.z1 - p.z0 > 0.01);
}
const SHAFT: Rect = { x0: LIFT.x0, z0: LIFT.z0, x1: LIFT.x1, z1: LIFT.z1 };

// ---------------------------------------------------------------- walls

const isAlong = (w: Rect): boolean => w.x1 - w.x0 > w.z1 - w.z0;

function wall(p: Parts, w: WallSegment): void {
  const along = isAlong(w);
  const [a, b] = along ? [w.x0, w.x1] : [w.z0, w.z1];
  const fam = family(w.id);
  const top = w.y0 + w.h;
  // The wall flat on the bench: along it is x, up it is z. Windows may sit above one another.
  let solid: Rect[] = [{ x0: a, x1: b, z0: w.y0, z1: top }];
  for (const o of OPENINGS) {
    if (o.wall !== fam || o.b <= a || o.a >= b) continue;
    solid = solid.flatMap((q) => minus(q, { x0: o.a, x1: o.b, z0: o.y0, z1: o.y1 }));
    pane(p, w, o);
  }
  for (const q of solid) panel(p, w, q.x0, q.x1, q.z0, q.z1);
  if (w.exterior) return;
  // Trim: a capping where a partition stops short of the ceiling, a skirting where it meets the floor.
  const b1 = w.level ? p.upper : p.ground;
  b1.home().cut(99);
  if (w.h < 3.6 && top < (w.level ? 99 : 3.05)) (w.isoHeight < w.h ? (w.level ? p.upperHigh : p.high) : b1).home().cut(w.isoHeight < w.h ? w.y0 + w.isoHeight : 99).use(PAINT.white).slab(w.x0 - 0.015, top - 0.02, w.z0 - 0.015, w.x1 + 0.015, top + 0.035, w.z1 + 0.015, 0.006);
  if (w.h > 1.2) b1.home().cut(99).use(w.finish === 'birch' ? WOOD.oak : PAINT.white).slab(w.x0 - 0.012, w.y0, w.z0 - 0.012, w.x1 + 0.012, w.y0 + 0.11, w.z1 + 0.012, 0.004);
}

/** A piece of a wall, split where the tablet cuts it. */
function panel(p: Parts, w: WallSegment, a0: number, a1: number, y0: number, y1: number): void {
  if (a1 - a0 < 0.004 || y1 - y0 < 0.004) return;
  const [low, high] = w.level ? [p.upper, p.upperHigh] : [p.ground, p.high];
  const cut = w.y0 + w.isoHeight;
  const [x0, x1, z0, z1] = isAlong(w) ? [a0, a1, w.z0, w.z1] : [w.x0, w.x1, a0, a1];
  if (y0 < cut) {
    const y = Math.min(y1, cut);
    leaf(low.home().cut(99), w, x0, z0, x1, z1, y0, y);
    // Where the knife went through, the way a section is drawn: solid ink.
    if (y === cut && y1 > cut) low.hold(9).use(POCHE).slab(x0 + 0.002, y - 0.02, z0 + 0.002, x1 - 0.002, y + 0.001, z1 - 0.002, 0).hold();
  }
  if (y1 > cut) leaf(high.home().cut(cut), w, x0, z0, x1, z1, Math.max(y0, cut), y1);
}

/** Square-edged on purpose: pieces of one wall have to meet without a joint to draw a line along. */
function leaf(b: Build, w: WallSegment, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): void {
  const inner = WALLPAINT[w.finish];
  const fam = family(w.id);
  b.hold(5);
  if (!w.exterior) {
    // Blockwork wears a painted dado, because forklifts.
    const dado = w.finish === 'block' ? 1.35 : 0;
    const f = w.finish === 'birch' ? b.grain('up') : b;
    if (dado > y0 && w.level === 0) {
      f.use(WALLPAINT.sage).slab(x0, y0, z0, x1, Math.min(y1, dado), z1, 0);
      if (y1 > dado) f.use(inner).slab(x0, dado, z0, x1, y1, z1, 0);
    } else f.use(inner).slab(x0, y0, z0, x1, y1, z1, 0);
    b.grain().hold();
    return;
  }
  const along = isAlong(w);
  const side = OUTWARD[fam];
  const tin = TINNED.has(fam);
  const m = along ? (w.z0 + w.z1) / 2 : (w.x0 + w.x1) / 2;
  const skin = (out: boolean, f: Finish, ya: number, yb: number): void => {
    if (yb - ya < 0.004) return;
    const low = out === side < 0;
    b.grain(f === TAR ? 'up' : 'flat').use(f);
    if (along) b.slab(x0, ya, low ? z0 : m, x1, yb, low ? m : z1, 0);
    else b.slab(low ? x0 : m, ya, z0, low ? m : x1, yb, z1, 0);
  };
  const base = w.level === 0 && y0 < 0.1 ? 0.55 : y0;
  if (base > y0) skin(true, PLINTH, y0, Math.min(base, y1));
  skin(true, tin ? TIN : TAR, Math.max(y0, base), y1);
  // Indoors the warehouse is lined and painted to forklift height; the rest is plaster.
  if (tin && fam !== 'line-up' && y0 < 2.4) {
    skin(false, WALLPAINT.sage, y0, Math.min(2.4, y1));
    if (y1 > 2.4) skin(false, inner, 2.4, y1);
  } else skin(false, tin ? inner : WALLPAINT.plaster, y0, y1);
  b.grain().hold();
}

const FRAME: Record<Opening['kind'], Finish> = { window: WOOD.birch, wired: PAINT.white, shop: PAINT.graphite, clerestory: PAINT.graphite, plain: PAINT.white };
const MULLION: Record<Opening['kind'], number> = { window: 1.7, wired: 2.1, shop: 2.05, clerestory: 1.1, plain: 2.4 };

/** Frame, glass, and somewhere to put a plant. */
function pane(p: Parts, w: WallSegment, o: Opening): void {
  const along = isAlong(w);
  const len = o.b - o.a;
  const mid = (o.a + o.b) / 2;
  const [x, z] = along ? [mid, (w.z0 + w.z1) / 2] : [(w.x0 + w.x1) / 2, mid];
  const deep = along ? w.z1 - w.z0 : w.x1 - w.x0;
  const cut = w.y0 + w.isoHeight;
  const b = w.level ? p.upperHigh : p.high;
  const f = FRAME[o.kind];
  const h = o.y1 - o.y0;
  b.at(x, 0, z, along ? 0 : HALF).cut(Math.max(cut, w.y0 + 0.01)).use(f);
  const t = o.kind === 'window' ? 0.07 : 0.055;
  // Lining the whole depth of the wall, then the frame itself.
  b.box(0, o.y0 - 0.001, 0, len, 0.03, deep + 0.02, 0.004).box(0, o.y1 - 0.03, 0, len, 0.03, deep + 0.02, 0.004);
  for (const s of [-1, 1]) b.box(s * (len / 2 - 0.015), o.y0, 0, 0.03, h, deep + 0.02, 0.004);
  b.box(0, o.y0 + 0.03, 0, len - 0.06, t, 0.08, 0.004).box(0, o.y1 - 0.03 - t, 0, len - 0.06, t, 0.08, 0.004);
  const n = Math.max(1, Math.round(len / MULLION[o.kind]));
  for (let i = 0; i <= n; i++) b.box(-len / 2 + 0.03 + t / 2 + ((len - 0.06 - t) * i) / n, o.y0 + 0.03, 0, t, h - 0.06, 0.08, 0.004);
  if (h > 3.4) for (let y = o.y0 + 1.7; y < o.y1 - 0.8; y += 1.7) b.box(0, y, 0, len - 0.06, t * 0.8, 0.07, 0.004);
  if (o.kind === 'window') {
    const inward = -(OUTWARD[family(w.id)] ?? 1) * (along ? 1 : -1);
    b.box(0, o.y0 - 0.03, inward * (along ? 1 : 1) * (deep / 2 + 0.1), len + 0.12, 0.035, 0.24, 0.008);
  }
  if (o.kind === 'wired') {
    b.use(PAINT.onyx);
    for (let k = -len / 2 + 0.1; k < len / 2; k += 0.11) b.box(k, o.y0 + 0.08, 0, 0.0035, h - 0.16, 0.0035, 0);
    for (let y = o.y0 + 0.14; y < o.y1 - 0.08; y += 0.11) b.box(0, y, 0, len - 0.1, 0.0035, 0.0035, 0);
  }
  (w.level ? p.glassUp : p.glass).at(x, 0, z, along ? 0 : HALF).cut(Math.max(cut, w.y0 + 0.01)).use(PANE).box(0, o.y0 + 0.05, 0, len - 0.08, h - 0.1, 0.012, 0.001);
}

/** Walls you can see through on purpose: the porch, and the corner by the lift. */
function curtain(p: Parts, w: WallSegment): void {
  const along = isAlong(w);
  const len = along ? w.x1 - w.x0 : w.z1 - w.z0;
  const [x, z] = [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2];
  const n = Math.max(1, Math.round(len / 1.35));
  const cut = w.y0 + w.isoHeight;
  const b = w.level ? p.upper : p.ground;
  const hi = w.level ? p.upperHigh : p.high;
  b.at(x, w.y0, z, along ? 0 : HALF).cut(99).use(PAINT.graphite).box(0, 0, 0, len, 0.1, 0.1, 0.004);
  hi.at(x, w.y0, z, along ? 0 : HALF).cut(cut).use(PAINT.graphite).box(0, w.h - 0.09, 0, len, 0.09, 0.1, 0.004);
  for (let y = 2.3; y < w.h - 0.5; y += 2.1) hi.box(0, y, 0, len, 0.05, 0.07, 0.004);
  for (let i = 0; i <= n; i++) hi.box(-len / 2 + 0.03 + ((len - 0.06) * i) / n, 0.1, 0, 0.055, w.h - 0.15, 0.08, 0.004);
  (w.level ? p.glassUp : p.glass).at(x, w.y0, z, along ? 0 : HALF).cut(cut).use(PANE).box(0, 0.1, 0, len - 0.04, w.h - 0.18, 0.012, 0.001);
}

/** Birch to lean on. Glass where there is something to look at, spindles where there is not. */
function rail(p: Parts, w: WallSegment): void {
  const along = isAlong(w);
  const len = along ? w.x1 - w.x0 : w.z1 - w.z0;
  const [x, z] = [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2];
  const fam = family(w.id);
  const b = p.upper.at(x, w.y0, z, along ? 0 : HALF).cut(99);
  b.use(WOOD.birch).box(0, w.h - 0.07, 0, len + 0.04, 0.07, 0.13, 0.018);
  b.use(PAINT.graphite).box(0, 0.02, 0, len, 0.05, 0.05, 0.004);
  if (fam === 'edge-rail' || fam === 'restaurant-w' || fam === 'void-rail') {
    const n = Math.max(1, Math.round(len / 1.4));
    for (let i = 0; i <= n; i++) b.box(-len / 2 + 0.03 + ((len - 0.06) * i) / n, 0, 0, 0.045, w.h - 0.05, 0.045, 0.004);
    p.glassUp.at(x, w.y0, z, along ? 0 : HALF).cut(99).use(PANE).box(0, 0.08, 0, len - 0.05, w.h - 0.19, 0.012, 0.001);
  } else {
    const n = Math.max(2, Math.round(len / 0.115));
    b.use(WOOD.birch);
    for (let i = 0; i <= n; i++) b.box(-len / 2 + 0.02 + ((len - 0.04) * i) / n, 0.06, 0, 0.026, w.h - 0.12, 0.034, 0.003);
  }
}

/** The purple-ticket pen. You are supposed to see in and not get in. */
function mesh(p: Parts, w: WallSegment): void {
  const along = isAlong(w);
  const len = along ? w.x1 - w.x0 : w.z1 - w.z0;
  const [x, z] = [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2];
  const b = p.ground.at(x, 0, z, along ? 0 : HALF).cut(99);
  const n = Math.max(1, Math.round(len / 2));
  b.use(PAINT.spruce);
  for (let i = 0; i <= n; i++) b.box(-len / 2 + 0.03 + ((len - 0.06) * i) / n, 0, 0, 0.06, w.h, 0.06, 0.004);
  b.box(0, w.h - 0.05, 0, len, 0.05, 0.05, 0.004).box(0, 0.08, 0, len, 0.04, 0.04, 0.004);
  b.hold(3).use(WALLPAINT.mesh);
  for (let k = -len / 2 + 0.1; k < len / 2; k += 0.1) b.box(k, 0.1, 0, 0.006, w.h - 0.14, 0.006, 0);
  for (let y = 0.2; y < w.h; y += 0.2) b.box(0, y, 0.004, len, 0.006, 0.006, 0);
  b.hold();
}

/** What closes a doorway off above head height, and the frame round it. */
function heads(p: Parts): void {
  for (const d of DOORWAYS) {
    const over = headAt(d.wall, d.z);
    const w = WALLS.find((q) => family(q.id) === d.wall && q.level === d.level);
    if (over === null || !w || w.h - over < 0.12) continue;
    const thick = isAlong(w) ? w.z1 - w.z0 : w.x1 - w.x0;
    const half = d.w / 2;
    const segment: WallSegment = { ...w, ...(d.along === 'x' ? { x0: d.x - half, x1: d.x + half, z0: d.z - thick / 2, z1: d.z + thick / 2 } : { x0: d.x - thick / 2, x1: d.x + thick / 2, z0: d.z - half, z1: d.z + half }) };
    const fits: WallSegment = { ...segment, isoHeight: Math.min(w.isoHeight, over) };
    lintel(p, fits, d.w, w.y0 + over, w.y0 + w.h, thick);
    // Lined in birch, the width of a hand.
    if (d.w > 6 || thick < 0.12) continue;
    const b = (d.level ? p.upperHigh : p.high).at(d.x, w.y0, d.z, d.along === 'x' ? 0 : HALF).cut(w.y0 + w.isoHeight).use(w.finish === 'block' || w.exterior ? PAINT.graphite : WOOD.birch);
    for (const s of [-1, 1]) b.box(s * (half - 0.03), 0, 0, 0.06, over, thick + 0.05, 0.006);
    b.box(0, over - 0.06, 0, d.w, 0.06, thick + 0.05, 0.006);
  }
}
function lintel(p: Parts, w: WallSegment, width: number, y0: number, y1: number, thick: number): void {
  // Same skins as the wall it belongs to. `leaf` works out the direction from the shape, so hand it a long one.
  const b = (w.level ? p.upperHigh : p.high).home().cut(w.y0 + w.isoHeight);
  if (width > thick * 1.2) {
    const along = isAlong(w);
    let solid: Rect[] = [{ x0: along ? w.x0 : w.z0, x1: along ? w.x1 : w.z1, z0: y0, z1: y1 }];
    for (const o of OPENINGS) if (o.wall === family(w.id)) solid = solid.flatMap((q) => minus(q, { x0: o.a, x1: o.b, z0: o.y0, z1: o.y1 }));
    for (const q of solid) leaf(b, w, along ? q.x0 : w.x0, along ? w.z0 : q.x0, along ? q.x1 : w.x1, along ? w.z1 : q.x1, q.z0, q.z1);
  }
  else b.hold(5).use(WALLPAINT[w.finish]).slab(w.x0, y0, w.z0, w.x1, y1, w.z1, 0).hold();
}

// ---------------------------------------------------------------- floors and ceilings

const DECK: Record<(typeof DECKS)[number]['finish'], Finish> = {
  birch: finish(0xdcc199, 'planks', 0.66),
  oak: finish(0xbb9266, 'planks', 0.66),
  tile: finish(0xcbc5b6, 'tile', 0.62),
  rubber: finish(0x3c4145, 'leather', 0.85),
  lino: finish(0xa9b09f, 'plain', 0.7),
  stone: finish(0xb7b1a5, 'tile', 0.6),
};
export const DECK_Y = 0.045;

function floorsAndCeilings(p: Parts): void {
  // The slab, with a hole for the lift. Its top sits a hair under the floor that is drawn on it.
  for (const q of UPPER_FLOORS.flatMap((f) => minus(f, SHAFT))) p.upper.home().cut(99).hold(5).use(WALLPAINT.plaster).slab(q.x0, SLAB_UNDER, q.z0, q.x1, UPPER_Y - 0.01, q.z1, 0.002).hold();
  for (const d of DECKS) {
    const b = d.level ? p.upper : p.ground;
    for (const q of minus(d, SHAFT)) b.home().cut(99).use(DECK[d.finish]).slab(q.x0, d.level * UPPER_Y, q.z0, q.x1, d.level * UPPER_Y + DECK_Y, q.z1, 0.012);
  }
  // Fascias round the two holes, and the long birch edge over the warehouse.
  const u = p.upper.home().cut(99).use(WOOD.birch);
  const [l, d] = [VOIDS.lobby, VOIDS.descent];
  const [y0, y1] = [SLAB_UNDER - 0.12, UPPER_Y + 0.05];
  u.slab(l.x0 + WALL, y0, l.z0 - 0.02, l.x1 + 0.04, y1, l.z0 + 0.04, 0.008).slab(l.x1 - 0.04, y0, l.z0, l.x1 + 0.02, y1, l.z1 - WALL, 0.008);
  u.slab(d.x0 - 0.02, y0, d.z0 - 0.02, d.x1 + 0.02, y1, d.z0 + 0.04, 0.008).slab(d.x0 - 0.02, y0, d.z1 - 0.04, d.x1 + 0.02, y1, d.z1 + 0.02, 0.008).slab(d.x0 - 0.02, y0, d.z0, d.x0 + 0.04, y1, d.z1, 0.008);
  u.slab(-4.0, y0, -0.1, -3.86, y1, 12.7, 0.01);
  // The flat roof over the staff rooms, which the office uses as a place not to look at.
  const flat: Rect = { x0: -26, z0: STORE.z0, x1: -4, z1: -15 };
  const well: Rect = { x0: -21.6, z0: -26.7, x1: -17, z1: -24.4 };
  for (const q of minus(flat, { x0: -17, z0: -27, x1: -4, z1: -15 }).flatMap((k) => minus(k, well))) p.high.home().cut(0).hold(6).use(DECKING).slab(q.x0, SLAB_UNDER, q.z0, q.x1, 4.78, q.z1, 0.01).hold();
  p.high.home().cut(0).use(PLINTH).slab(-26.1, 4.75, STORE.z0 - 0.06, -4, 5, STORE.z0 + 0.3, 0.02).slab(-26.1, 4.75, STORE.z0, -25.75, 5, -15, 0.02);
  // Lids: the office, and the stair that climbs out of the lockers.
  p.upperHigh.home().cut(UPPER_Y + 2.4).hold(6).use(DECKING).slab(-17.35, 7.86, -27.05, -4, 8.02, -15, 0.02).hold();
  p.high.home().cut(0).hold(6).use(DECKING).slab(-21.7, 7.6, -26.8, -17, 7.78, -24.3, 0.02).hold();

  for (const c of CEILINGS) {
    const q = c.rect;
    const b = (c.level ? p.upperHigh : p.under).home().cut(0);
    if (c.kind === 'plain' || c.kind === 'soffit') {
      b.hold(6).use(c.kind === 'soffit' ? finish(0x6f7a70, 'plaster', 0.92) : PAINT.white).slab(q.x0, c.y, q.z0, q.x1, c.y + 0.08, q.z1, 0.004).hold();
    } else if (c.kind === 'baffles') {
      // Felt, hung on edge: from below it is a ceiling, from the side it is a reason the room is quiet.
      const felt = [finish(0xd8cdb8, 'fabric', 0.98), finish(0xc7bda8, 'fabric', 0.98)];
      const n = Math.round((q.x1 - q.x0) / 0.62);
      for (let i = 0; i < n; i++) b.use(felt[(i * 7) % 5 === 0 ? 1 : 0]).slab(q.x0 + 0.3 + i * 0.62, c.y, q.z0 + 0.2, q.x0 + 0.34 + i * 0.62, c.y + 0.34, q.z1 - 0.2, 0.006);
      b.use(PAINT.onyx);
      for (let z = q.z0 + 2; z < q.z1; z += 4.4) b.slab(q.x0 + 0.2, c.y + 0.34, z - 0.02, q.x1 - 0.2, c.y + 0.38, z + 0.02, 0.003);
    } else if (c.kind === 'slats' && c.level === 1) {
      // Over the restaurant the slats rise towards the windows like the inside of a boat.
      const n = Math.round((q.z1 - q.z0 - 0.6) / 0.21);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        b.use(i % 5 === 3 ? WOOD.oak : WOOD.birch).slab(q.x0 + 0.1, c.y - 1.05 + 1.25 * t ** 1.5, q.z0 + 0.4 + i * 0.21, q.x1 - 0.25, c.y - 0.98 + 1.25 * t ** 1.5, q.z0 + 0.445 + i * 0.21, 0.004);
      }
    } else if (c.kind === 'slats') {
      const n = Math.round((q.x1 - q.x0) / 0.26);
      for (let i = 0; i < n; i++) b.use(WOOD.birch).slab(q.x0 + 0.1 + i * 0.26, c.y, q.z0 + 0.2, q.x0 + 0.15 + i * 0.26, c.y + 0.07, q.z1 - WALL, 0.004);
    } else {
      // Glulam on birch columns, and the underside of somebody else's living room.
      for (const x of [-31.8, -23.4, -17.9, -14.2, -8.4]) b.use(WOOD.birch).slab(x - 0.14, c.y - 0.42, q.z0 + 0.1, x + 0.14, c.y, q.z1, 0.012);
      for (let z = q.z0 + 1.8; z < q.z1; z += 2.4) b.use(WOOD.ply).slab(q.x0 + WALL, c.y - 0.16, z - 0.05, q.x1 - 0.2, c.y, z + 0.05, 0.006);
    }
  }
  for (const c of COLUMNS) {
    const b = p.ground.at(c.x, 0, c.z).cut(99);
    if (c.kind === 'birch') b.hold(9).use(WOOD.birch).cyl(0, 0.12, 0, c.r, 1.5, 28).hold().use(PAINT.graphite).cyl(0, 0, 0, c.r + 0.03, 0.12, 28);
    else b.use(PAINT.sage).box(0, 0, 0, c.r * 2, 3.2, c.r * 2, 0.012).use(PAINT.amber).box(0, 0, 0, c.r * 2 + 0.03, 1.1, c.r * 2 + 0.03, 0.012);
    const t = p.high.at(c.x, 0, c.z);
    if (c.kind === 'birch') t.cut(1.62).hold(9).use(WOOD.birch).cyl(0, 1.62, 0, c.r, c.h - 1.62, 28).hold();
    else t.cut(3.2).use(PAINT.sage).box(0, 3.2, 0, c.r * 2, c.h - 3.2, c.r * 2, 0.012);
  }
}

// ---------------------------------------------------------------- roof

/** Rooflights over the aisles: five wide, three deep. */
export const ROOFLIGHTS: readonly Rect[] = [10, 18, 26, 34, 42].flatMap((x) => [-11.95, -2.55, 6.85].map((z) => ({ x0: x - 2.5, z0: z - 0.9, x1: x + 2.5, z1: z + 0.9 })));
/** Steel frames run north-south, so the aisles look down a long line of them. */
export const TRUSS_X: readonly number[] = [-2, 6, 14, 22, 30, 38, 46];

function roof(p: Parts): void {
  const b = p.high.home().cut(ROOF_CUT);
  const lids: Rect[] = [{ x0: STORE.x0, z0: -15, x1: STORE.x1, z1: STORE.z1 }, { x0: -4, z0: STORE.z0, x1: STORE.x1, z1: -15 }];
  b.hold(6).use(DECKING);
  let left = lids;
  for (const h of ROOFLIGHTS) left = left.flatMap((q) => minus(q, h));
  for (const q of left) b.slab(q.x0, ROOF_HEIGHT, q.z0, q.x1, ROOF_HEIGHT + 0.14, q.z1, 0.002);
  b.hold();
  for (const h of ROOFLIGHTS) {
    b.use(PAINT.white);
    b.slab(h.x0 - 0.06, ROOF_HEIGHT - 0.05, h.z0 - 0.06, h.x1 + 0.06, ROOF_HEIGHT + 0.5, h.z0, 0.01).slab(h.x0 - 0.06, ROOF_HEIGHT - 0.05, h.z1, h.x1 + 0.06, ROOF_HEIGHT + 0.5, h.z1 + 0.06, 0.01);
    b.slab(h.x0 - 0.06, ROOF_HEIGHT - 0.05, h.z0, h.x0, ROOF_HEIGHT + 0.5, h.z1, 0.01).slab(h.x1, ROOF_HEIGHT - 0.05, h.z0, h.x1 + 0.06, ROOF_HEIGHT + 0.5, h.z1, 0.01);
    for (let x = h.x0 + 1.25; x < h.x1 - 0.1; x += 1.25) b.slab(x - 0.03, ROOF_HEIGHT + 0.4, h.z0, x + 0.03, ROOF_HEIGHT + 0.46, h.z1, 0.004);
    p.glass.home().cut(ROOF_CUT).use(PANE).slab(h.x0, ROOF_HEIGHT + 0.46, h.z0, h.x1, ROOF_HEIGHT + 0.475, h.z1, 0.001);
  }
  // Frames.
  const [y0, y1] = [TRUSS_HEIGHT, ROOF_HEIGHT - 0.22];
  for (const x of TRUSS_X) {
    b.use(TRUSS).slab(x - 0.08, y0, STORE.z0 + WALL, x + 0.08, y0 + 0.15, STORE.z1 - WALL, 0.006).slab(x - 0.08, y1, STORE.z0 + WALL, x + 0.08, y1 + 0.15, STORE.z1 - WALL, 0.006);
    const n = 32;
    const step = (STORE.z1 - STORE.z0 - WALL * 2) / n;
    for (let i = 0; i < n; i++) {
      const z = STORE.z0 + WALL + i * step;
      b.bar([x, i % 2 ? y1 : y0 + 0.1, z], [x, i % 2 ? y0 + 0.1 : y1, z + step], 0.07, 0.07);
    }
  }
  b.hold(7);
  for (let z = STORE.z0 + 2.2; z < STORE.z1; z += 2.35) b.slab(z < -15 ? -4 : STORE.x0 + WALL, ROOF_HEIGHT - 0.13, z - 0.04, STORE.x1 - WALL, ROOF_HEIGHT, z + 0.04, 0.003);
  b.hold();
  // Air: one long duct over the tills, one over the crossing.
  b.use(DUCT);
  for (let x = -1.5; x < 51; x += 2.4) b.rod([x, 8.35, 19.6], [x + 2.36, 8.35, 19.6], 0.44, 0.44, 20).rod([x + 2.32, 8.35, 19.6], [x + 2.42, 8.35, 19.6], 0.465, 0.465, 20);
  for (let x = 4; x < 50; x += 7.8) b.rod([x, 7.98, 19.6], [x, 7.62, 19.6], 0.2, 0.2, 16).lathe(x, 7.46, 19.6, [[0.36, 0], [0.36, 0], [0.2, 0.17]], 18);
  for (let z = -16; z < 18; z += 2.4) b.rod([5.4, 8.7, z], [5.4, 8.7, z + 2.36], 0.32, 0.32, 18).rod([5.4, 8.7, z + 2.32], [5.4, 8.7, z + 2.42], 0.345, 0.345, 18);
  // Sprinklers. The one over Bay 1 has a past.
  b.use(SPRINKLER).rod([PIPE.x, PIPE.y, PIPE.z0], [PIPE.x, PIPE.y, PIPE.z1], 0.075, 0.075, 14);
  for (const z of [-15.4, -12.9, -7.9]) b.rod([PIPE.x, PIPE.y, z - 0.08], [PIPE.x, PIPE.y, z + 0.08], 0.105, 0.105, 14, true).rod([PIPE.x, PIPE.y, z], [PIPE.x, ROOF_HEIGHT - 0.1, z], 0.014, 0.014, 6);
  b.rod([PIPE.x, PIPE.y, PIPE.z0], [PIPE.x, PIPE.y, RISER.z], 0.075, 0.075, 12).rod([PIPE.x, PIPE.y, RISER.z], [RISER.x, PIPE.y, RISER.z], 0.055, 0.055, 12).rod([RISER.x, RISER.y, RISER.z], [RISER.x, PIPE.y, RISER.z], 0.055, 0.055, 12);
  for (let z = -14.3; z < 12; z += 4.7) {
    b.rod([7.8, 8.6, z + 1.2], [46.5, 8.6, z + 1.2], 0.035, 0.035, 8);
    for (let x = 10; x < 46; x += 4) b.cyl(x, 8.48, z + 1.2, 0.025, 0.1, 8);
  }
}

// ---------------------------------------------------------------- lamps you can see

function fixtures(p: Parts): void {
  const bulb = finish(0xffd6a0, 'plain', 0.6, { glow: 6 });
  const inside = finish(0xffe4c0, 'plain', 0.8, { glow: 1.5 });
  for (const l of LAMPS) {
    if (l.feed === 'outside' || l.shape === 'none' || l.shape === 'floor' || l.shape === 'desk') continue;
    const tint = finish(l.tint ?? 0x363c42, 'plain', 0.7);
    const [low, high] = l.level ? [p.upper, p.upperHigh] : [p.ground, p.high];
    const base = l.level * UPPER_Y;
    const roofed = l.level === 0 && l.x < -4;
    const top = roofed ? SLAB_UNDER : l.level ? UPPER_Y + 3.5 : TRUSS_HEIGHT;
    if (l.shape === 'dome' || l.shape === 'pendant' || l.shape === 'globe' || l.shape === 'paper') {
      // A bedside globe sits on its table; everything else hangs.
      if (l.shape !== 'globe' || l.y - base > 1.5) high.home().cut(Math.min(base + 2.9, l.y + 0.3)).use(PAINT.onyx).rod([l.x, l.y + 0.2, l.z], [l.x, top, l.z], 0.006, 0.006, 5);
      low.home().cut(99);
      if (l.shape === 'dome') {
        low.use(tint).lathe(l.x, l.y - 0.07, l.z, [[0.24, 0], [0.24, 0], [0.235, 0.05], [0.17, 0.155], [0.06, 0.215], [0.03, 0.27], [0, 0.27]], 26);
        low.flag(FLAGS.LAMP).use(inside).lathe(l.x, l.y - 0.068, l.z, [[0.03, 0.2], [0.16, 0.14], [0.232, 0]], 22).use(bulb).blob(l.x, l.y, l.z, 0.05, 0.05, 0.05, 0, 10).flag(0);
      } else if (l.shape === 'pendant') {
        low.use(tint).lathe(l.x, l.y - 0.04, l.z, [[0.12, 0], [0.12, 0], [0.11, 0.17], [0.03, 0.23], [0, 0.23]], 20);
        low.flag(FLAGS.LAMP).use(bulb).cyl(l.x, l.y - 0.03, l.z, 0.09, 0.012, 16).flag(0);
      } else if (l.shape === 'paper') {
        // A paper lamp is a stack of hoops with an opinion about draughts.
        const f = finish(0xfff1dc, 'fabric', 0.95, { glow: 1.7 });
        low.flag(FLAGS.LAMP).use(f);
        const size = l.size ?? 1;
        for (let i = 0; i < 9; i++) {
          const r = (k: number): number => size * (0.05 + 0.25 * Math.sin((Math.PI * (k + 0.35)) / 9.7));
          low.lathe(l.x, l.y + (i * 0.045 - 0.2) * size, l.z, [[r(i), 0], [r(i) + 0.012 * size, 0.022 * size], [r(i + 1), 0.045 * size]], 26);
        }
        low.flag(0);
      } else low.flag(FLAGS.LAMP).use(finish(l.tint ?? 0xfff3df, 'plain', 0.6, { glow: 2 })).blob(l.x, l.y, l.z, 0.15, 0.15, 0.15, 0, 20).flag(0).use(PAINT.brass).cyl(l.x, l.y - 0.2, l.z, 0.05, 0.05, 12);
    } else if (l.shape === 'spot' && l.aim) {
      const d = [l.aim[0] - l.x, l.aim[1] - l.y, l.aim[2] - l.z];
      const n = Math.hypot(d[0], d[1], d[2]);
      const [ux, uy, uz] = [d[0] / n, d[1] / n, d[2] / n];
      const a = [l.x - ux * 0.13, l.y - uy * 0.13, l.z - uz * 0.13] as const;
      const c = [l.x + ux * 0.07, l.y + uy * 0.07, l.z + uz * 0.07] as const;
      high.home().cut(base + 0.1).use(PAINT.onyx).rod(a, c, 0.05, 0.062, 14, true).rod([l.x, l.y + 0.02, l.z], [l.x, Math.min(top, l.y + 0.36), l.z], 0.009, 0.009, 5);
      high.flag(FLAGS.LAMP).use(bulb).rod(c, [c[0] + ux * 0.004, c[1] + uy * 0.004, c[2] + uz * 0.004], 0.05, 0.05, 14, true).flag(0);
    }
  }
}

export function buildShell(p: Parts): void {
  for (const w of [...WALLS, ...HIDDEN]) {
    if (w.finish === 'glass') curtain(p, w);
    else if (w.finish === 'rail') rail(p, w);
    else if (w.finish === 'mesh') mesh(p, w);
    else wall(p, w);
  }
  heads(p);
  floorsAndCeilings(p);
  roof(p);
  fixtures(p);
  // The belt between the storeys, outside.
  const belt = p.ground.home().cut(4.6).grain('flat').use(PAINT.spruce);
  const [o, i] = [0.05, 0.02];
  belt.slab(STORE.x0 - o, 4.62, STORE.z1 - i, -4, 5.04, STORE.z1 + o, 0.006).slab(STORE.x0 - o, 4.62, -15, STORE.x0 + i, 5.04, STORE.z1 + o, 0.006).slab(STORE.x0 - o, 4.62, -15 - o, -26, 5.04, -15 + i, 0.006);
  belt.grain();
}

/** Extra ballast for the light bake, so nothing leaks through a floor that is really half a metre of concrete. */
export function ballast(): Build {
  const b = new Build();
  b.home().use(WALLPAINT.plaster);
  for (const q of UPPER_FLOORS.flatMap((f) => minus(f, SHAFT))) for (const y of [4.58, 4.7, 4.82]) b.slab(q.x0, y, q.z0, q.x1, y + 0.05, q.z1, 0);
  return b;
}
