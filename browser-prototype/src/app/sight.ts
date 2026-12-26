/**
 * What a camera may look over and what it may not look through. A sofa is no
 * obstacle to anybody standing up; a wall, a rack and a wardrobe are. One
 * height for every hand's breadth of floor, on both storeys, and on top of
 * that the things that hang (lamps) and the things that park (cars).
 */
import { LAMPS } from '../render/fixtures.ts';
import { obstaclesOn } from '../sim/furniture.ts';
import { inRect, LIFT, type Level, onUpperFloor, SLAB_UNDER, STORE, UPPER_Y } from '../sim/layout.ts';
import type { Footing } from './footing.ts';

const CELL = 0.2;
/** A lens is not a point. */
const PAD = 0.2;
const [X0, Z0] = [STORE.x0 - 2, STORE.z0 - 2];
const NX = Math.ceil((STORE.x1 + 2 - X0) / CELL);
const NZ = Math.ceil((STORE.z1 + 8 - Z0) / CELL);
/** Clear height over the showroom floor. */
const TOP = 3.6;

/** Something with wheels, seen from above. */
export interface Block {
  x: number;
  z: number;
  /** Which way it points. */
  ux: number;
  uz: number;
  half: number;
  wide: number;
  h: number;
}

// Lamps hang where people want light, which is also where a camera wants to be.
interface Shade {
  x: number;
  y: number;
  z: number;
  r: number;
}
const SHADES = new Map<number, Shade[]>();
const shadeKey = (x: number, z: number): number => (Math.floor(x / 2) + 100) * 1000 + Math.floor(z / 2) + 100;
const WIDE = { dome: 0.25, pendant: 0.14, globe: 0.17, paper: 0.32 } as const;
for (const l of LAMPS) {
  if (l.feed === 'outside' || !(l.shape in WIDE)) continue;
  const shade: Shade = { x: l.x, y: l.y, z: l.z, r: WIDE[l.shape as keyof typeof WIDE] * (l.size ?? 1) + 0.3 };
  for (const i of [-2, 0, 2]) for (const k of [-2, 0, 2]) {
    const key = shadeKey(l.x + i, l.z + k);
    const list = SHADES.get(key);
    if (list) list.push(shade);
    else SHADES.set(key, [shade]);
  }
}
function lampAt(x: number, y: number, z: number): boolean {
  const list = SHADES.get(shadeKey(x, z));
  if (!list) return false;
  for (const l of list) {
    const flat = Math.hypot(l.x - x, l.z - z);
    if (flat < l.r && Math.abs(l.y - y) < l.r) return true;
    // And the flex it hangs from, if you were about to put a lens on it.
    if (flat < 0.12 && y > l.y && y < l.y + 1.6) return true;
  }
  return false;
}

let tall: [Float32Array, Float32Array] | null = null;
function heights(): [Float32Array, Float32Array] {
  if (tall) return tall;
  tall = ([0, 1] as const).map((level: Level) => {
    const grid = new Float32Array(NX * NZ);
    for (const o of obstaclesOn(level)) {
      if (o.kind === 'void' || o.kind === 'flight' || o.h < 0.9) continue;
      const [i0, i1] = [Math.max(0, Math.floor((o.x0 - PAD - X0) / CELL)), Math.min(NX - 1, Math.floor((o.x1 + PAD - X0) / CELL))];
      const [k0, k1] = [Math.max(0, Math.floor((o.z0 - PAD - Z0) / CELL)), Math.min(NZ - 1, Math.floor((o.z1 + PAD - Z0) / CELL))];
      for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) grid[k * NX + i] = Math.max(grid[k * NX + i], o.h);
    }
    return grid;
  }) as [Float32Array, Float32Array];
  return tall;
}

/** Is there something in the way at this very spot? */
export function solid(x: number, y: number, z: number, lift: Footing): boolean {
  if (y < 0.12) return true;
  const [i, k] = [Math.floor((x - X0) / CELL), Math.floor((z - Z0) / CELL)];
  if (i < 0 || k < 0 || i >= NX || k >= NZ) return false;
  const [down, up] = heights();
  if (x < -4 && inRect(STORE, x, z)) {
    const shaft = inRect(LIFT, x, z, PAD);
    if (y > SLAB_UNDER - PAD && y < UPPER_Y + 0.12 && !shaft && onUpperFloor(x, z, PAD)) return true;
    if (y > UPPER_Y + TOP) return true;
    // The cabin has a roof, and a door that is shut more often than not.
    if (shaft && (y > lift.liftY + 2.25 || y < lift.liftY)) return true;
    if (Math.abs(x - LIFT.doorX) < PAD && Math.abs(z - LIFT.doorZ) < 0.85 && !(lift.liftOpen > 0.75 && Math.abs(y - lift.liftY - 1.5) < 1.6)) return true;
    if (y > SLAB_UNDER) return up[k * NX + i] > y - UPPER_Y;
  }
  return down[k * NX + i] > y;
}

const NO_CARS: readonly Block[] = [];
/** How much of the way from one point to another is clear, 0..1. The near end may brush past things; the lens may not. */
export function clearTo(x: number, y: number, z: number, dx: number, dy: number, dz: number, lift: Footing, cars: readonly Block[] = NO_CARS): number {
  const steps = Math.max(4, Math.ceil(Math.hypot(dx, dy, dz) / 0.16));
  for (let n = 1; n <= steps; n++) {
    const t = n / steps;
    const [px, py, pz] = [x + dx * t, y + dy * t, z + dz * t];
    let hit = solid(px, py, pz, lift) || lampAt(px, py, pz);
    const pad = t > 0.4 ? 0.3 : 0;
    for (const c of cars) {
      if (hit) break;
      const [ex, ez] = [px - c.x, pz - c.z];
      hit = py < c.h + pad && Math.abs(ex * c.ux + ez * c.uz) < c.half + pad && Math.abs(ex * c.uz - ez * c.ux) < c.wide + pad;
    }
    if (hit) return Math.max(0, (n - 1.4) / steps);
  }
  return 1;
}
