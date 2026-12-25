/** Flat shapes and the two storeys they can lie on. No opinions, no imports. */
export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** 0 is the ground, 1 is upstairs. */
export type Level = 0 | 1;

export const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });

export const inRect = (rect: Rect, x: number, z: number, pad = 0): boolean =>
  x >= rect.x0 - pad && x <= rect.x1 + pad && z >= rect.z0 - pad && z <= rect.z1 + pad;

/** Somebody halfway up an escalator belongs to the floor they are nearer. */
export const levelAt = (y: number): Level => (y > 2.5 ? 1 : 0);

/** Two people one above the other share a map square and nothing else. */
export const sameFloor = (ya: number, yb: number): boolean => Math.abs(ya - yb) < 2.2;

export const overlap = (a: Rect, b: Rect, pad = 0): boolean =>
  a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;

/** Does the segment pass within `pad` of the rectangle? (Slab test on the inflated box.) */
export function segmentHits(x0: number, z0: number, x1: number, z1: number, box: Rect, pad: number): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  let t0 = 0;
  let t1 = 1;
  for (let axis = 0; axis < 2; axis++) {
    const p = axis ? z0 : x0;
    const d = axis ? dz : dx;
    const lo = (axis ? box.z0 : box.x0) - pad;
    const hi = (axis ? box.z1 : box.x1) + pad;
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return false;
    } else {
      let a = (lo - p) / d;
      let b = (hi - p) / d;
      if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 >= t1) return false;
    }
  }
  return true;
}
