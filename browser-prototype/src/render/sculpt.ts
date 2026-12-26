/**
 * Clay. A shape is a distance: negative inside, positive outside, zero on the
 * skin. Shapes are pressed together until the seams disappear, then a net is
 * laid over the result and pulled tight. No moulds, no files, no renderer.
 */
export type Clay = (x: number, y: number, z: number) => number;

const { abs, hypot, max, min, sqrt } = Math;

export const ball = (cx: number, cy: number, cz: number, r: number): Clay => (x, y, z) => hypot(x - cx, y - cy, z - cz) - r;

/** An egg: a different radius each way. */
export const egg = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): Clay => {
  const [ix, iy, iz] = [1 / rx, 1 / ry, 1 / rz];
  const small = min(rx, ry, rz);
  return (x, y, z) => {
    const [ax, ay, az] = [(x - cx) * ix, (y - cy) * iy, (z - cz) * iz];
    const k0 = sqrt(ax * ax + ay * ay + az * az);
    if (k0 < 1e-4) return -small;
    const [bx, by, bz] = [ax * ix, ay * iy, az * iz];
    return (k0 * (k0 - 1)) / sqrt(bx * bx + by * by + bz * bz);
  };
};

/** A limb: thick at one end, less so at the other. `flat` squashes it front to back. */
export const limb = (ax: number, ay: number, az: number, ra: number, bx: number, by: number, bz: number, rb: number, flat = 1): Clay => {
  const [dx, dy, dz] = [bx - ax, by - ay, bz - az];
  const l2 = dx * dx + dy * dy + dz * dz;
  const f = 1 / flat;
  return (x, y, z) => {
    const [px, py, pz] = [x - ax, y - ay, z - az];
    const t = max(0, min(1, (px * dx + py * dy + pz * dz) / l2));
    const [ex, ey, ez] = [px - dx * t, py - dy * t, (pz - dz * t) * f];
    return (sqrt(ex * ex + ey * ey + ez * ez) - (ra + (rb - ra) * t)) * (flat < 1 ? flat : 1);
  };
};

/** A box with the corners worn off. */
export const block = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, r: number): Clay => (x, y, z) => {
  const [qx, qy, qz] = [abs(x - cx) - hx + r, abs(y - cy) - hy + r, abs(z - cz) - hz + r];
  return hypot(max(qx, 0), max(qy, 0), max(qz, 0)) + min(max(qx, qy, qz), 0) - r;
};

/** A ring lying flat: a collar, a scarf, a ribbed cuff. `deep` stretches it front to back, `tip` raises the back. */
export const ring = (cx: number, cy: number, cz: number, R: number, r: number, deep = 1, tall = 1, tip = 0): Clay => (x, y, z) => {
  const [px, pz] = [x - cx, (z - cz) / deep];
  const q = hypot(px, pz) - R;
  return (hypot(q, (y - cy + (z - cz) * tip) / tall) - r) * min(1, tall, 1 / deep);
};

/** A barrel standing up: elliptical, its radii given at a few heights. */
export const barrel = (rows: readonly (readonly [y: number, rx: number, rz: number, cz?: number])[]): Clay => {
  const n = rows.length;
  return (x, y, z) => {
    let i = 1;
    while (i < n - 1 && y > rows[i][0]) i++;
    const [a, b] = [rows[i - 1], rows[i]];
    let t = (y - a[0]) / (b[0] - a[0]);
    t = max(0, min(1, t));
    const e = t * t * (3 - 2 * t);
    const [rx, rz, cz] = [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e, (a[3] ?? 0) + ((b[3] ?? 0) - (a[3] ?? 0)) * e];
    const [ux, uz] = [x / rx, (z - cz) / rz];
    const k0 = sqrt(ux * ux + uz * uz);
    const k1 = sqrt((ux / rx) ** 2 + (uz / rz) ** 2);
    const side = k0 < 1e-4 ? -min(rx, rz) : (k0 * (k0 - 1)) / k1;
    const cap = max(rows[0][0] - y, y - rows[n - 1][0]);
    return cap > 0 && side > 0 ? hypot(cap, side) : max(cap, side);
  };
};

/** Smooth union: the further apart, the less they notice each other. */
export const melt = (k: number, ...all: Clay[]): Clay => (x, y, z) => {
  let d = all[0](x, y, z);
  for (let i = 1; i < all.length; i++) {
    const e = all[i](x, y, z);
    const h = max(k - abs(d - e), 0) / k;
    d = min(d, e) - h * h * k * 0.25;
  }
  return d;
};
/** Joined end to end, where the ends already match: no swelling at the joint. */
export const chain = (...all: Clay[]): Clay => (x, y, z) => {
  let d = all[0](x, y, z);
  for (let i = 1; i < all.length; i++) d = min(d, all[i](x, y, z));
  return d;
};
/** What is in both, with a soft edge. */
export const both = (k: number, a: Clay, b: Clay): Clay => (x, y, z) => {
  const [d, e] = [a(x, y, z), b(x, y, z)];
  const h = max(k - abs(d - e), 0) / k;
  return max(d, e) + h * h * k * 0.25;
};
export const less = (k: number, a: Clay, b: Clay): Clay => both(k, a, (x, y, z) => -b(x, y, z));
export const grow = (a: Clay, by: number): Clay => (x, y, z) => a(x, y, z) - by;
/** Mirror left onto right: most of a person is the same on both sides. */
export const paired = (a: Clay): Clay => (x, y, z) => a(abs(x), y, z);
export const above = (h: number): Clay => (_x, y) => h - y;
export const below = (h: number): Clay => (_x, y) => y - h;
/** Rucks, ribs and curls: anything that moves the skin in or out a little. */
export const ruck = (a: Clay, by: Clay): Clay => (x, y, z) => a(x, y, z) + by(x, y, z);

export interface Cast {
  pos: Float32Array;
  nor: Float32Array;
  idx: Uint32Array;
}
export interface Bounds {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
}

const BLOCK = 4;

/** Lay a net of `h` metre squares over a shape. */
export function cast(f: Clay, box: Bounds, h: number): Cast {
  const nx = Math.ceil((box.x1 - box.x0) / h) + 1;
  const ny = Math.ceil((box.y1 - box.y0) / h) + 1;
  const nz = Math.ceil((box.z1 - box.z0) / h) + 1;
  const v = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
  // Most of the box is air or stuffing. Ask once per block, and only look closely near the skin.
  const reach = h * BLOCK * 0.5 * sqrt(3) * 1.35;
  for (let k0 = 0; k0 < nz; k0 += BLOCK) {
    for (let j0 = 0; j0 < ny; j0 += BLOCK) {
      for (let i0 = 0; i0 < nx; i0 += BLOCK) {
        const m = (BLOCK - 1) / 2;
        const d = f(box.x0 + (i0 + m) * h, box.y0 + (j0 + m) * h, box.z0 + (k0 + m) * h);
        const far = abs(d) > reach;
        for (let k = k0; k < min(k0 + BLOCK, nz); k++) {
          for (let j = j0; j < min(j0 + BLOCK, ny); j++) {
            for (let i = i0; i < min(i0 + BLOCK, nx); i++) v[at(i, j, k)] = far ? d : f(box.x0 + i * h, box.y0 + j * h, box.z0 + k * h);
          }
        }
      }
    }
  }

  const id = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const nor: number[] = [];
  const e = h * 0.35;
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const o = at(i, j, k);
        let mask = 0;
        for (let c = 0; c < 8; c++) if (v[o + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0)] < 0) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        let [sx, sy, sz, n] = [0, 0, 0, 0];
        for (const [a, b] of EDGES) {
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const [va, vb] = [v[o + (a & 1) + (a & 2 ? nx : 0) + (a & 4 ? nx * ny : 0)], v[o + (b & 1) + (b & 2 ? nx : 0) + (b & 4 ? nx * ny : 0)]];
          const t = va / (va - vb);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        id[o] = pos.length / 3;
        pos.push(box.x0 + (i + sx / n) * h, box.y0 + (j + sy / n) * h, box.z0 + (k + sz / n) * h);
        nor.push(0, 1, 0);
      }
    }
  }

  const idx: number[] = [];
  const quads: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    if (a >= 0 && b >= 0 && c >= 0 && d >= 0) quads.push(a, b, c, d, flip ? 1 : 0);
  };
  const face = (a: number, b: number, c: number, d: number, flip: boolean): void => {
    const gap = (p: number, q: number): number => (pos[p * 3] - pos[q * 3]) ** 2 + (pos[p * 3 + 1] - pos[q * 3 + 1]) ** 2 + (pos[p * 3 + 2] - pos[q * 3 + 2]) ** 2;
    const cut = gap(a, c) < gap(b, d);
    const tri = cut ? [a, b, c, a, c, d] : [a, b, d, b, c, d];
    if (flip) for (let t = 0; t < 6; t += 3) idx.push(tri[t], tri[t + 2], tri[t + 1]);
    else idx.push(...tri);
  };
  const [sy, sz] = [nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const o = at(i, j, k);
        const inside = v[o] < 0;
        if (inside !== v[o + 1] < 0) quad(id[o - sy - sz], id[o - sz], id[o], id[o - sy], !inside);
        if (inside !== v[o + sy] < 0) quad(id[o - 1 - sz], id[o - 1], id[o], id[o - sz], !inside);
        if (inside !== v[o + sz] < 0) quad(id[o - 1 - sy], id[o - sy], id[o], id[o - 1], !inside);
      }
    }
  }
  settle(f, pos, nor, quads, h, e);
  for (let q = 0; q < quads.length; q += 5) face(quads[q], quads[q + 1], quads[q + 2], quads[q + 3], quads[q + 4] === 1);
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx) };
}

/** Pull every knot onto the skin, then let the net even itself out, so an edge is an edge and not a staircase. */
function settle(f: Clay, pos: number[], nor: number[], quads: readonly number[], h: number, e: number): void {
  const n = pos.length / 3;
  const slope = (i: number): void => {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    const [gx, gy, gz] = [f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)];
    const l = hypot(gx, gy, gz) || 1;
    nor[i] = gx / l;
    nor[i + 1] = gy / l;
    nor[i + 2] = gz / l;
  };
  const onto = (i: number): void => {
    const by = max(-h * 0.6, min(h * 0.6, f(pos[i], pos[i + 1], pos[i + 2])));
    for (let a = 0; a < 3; a++) pos[i + a] -= nor[i + a] * by;
  };
  for (let i = 0; i < n * 3; i += 3) {
    slope(i);
    onto(i);
  }
  const sum = new Float32Array(n * 3);
  const many = new Uint8Array(n);
  for (let turn = 0; turn < 2; turn++) {
    sum.fill(0);
    many.fill(0);
    for (let q = 0; q < quads.length; q += 5) {
      for (let c = 0; c < 4; c++) {
        const [a, b] = [quads[q + c], quads[q + ((c + 1) & 3)]];
        for (let k = 0; k < 3; k++) sum[a * 3 + k] += pos[b * 3 + k];
        many[a]++;
      }
    }
    for (let i = 0; i < n; i++) {
      if (many[i] < 3) continue;
      const o = i * 3;
      for (let k = 0; k < 3; k++) pos[o + k] += (sum[o + k] / many[i] - pos[o + k]) * 0.6;
      onto(o);
    }
  }
  for (let i = 0; i < n * 3; i += 3) slope(i);
}
const EDGES: readonly (readonly [number, number])[] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];

/** A bent tube, for spectacles, straps and handles. */
export function tube(path: readonly (readonly [number, number, number])[], r: number, sides: number, closed = false, flat = 1): Cast {
  const n = path.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  let [ux, uy, uz] = [0, 0, 1];
  for (let i = 0; i < n; i++) {
    const [p, q] = [path[closed ? (i + n - 1) % n : max(0, i - 1)], path[closed ? (i + 1) % n : min(n - 1, i + 1)]];
    let [dx, dy, dz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const l = hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    // Carry the same side along the tube so it never twists.
    if (i === 0 && abs(dz) > 0.9) [ux, uy, uz] = [1, 0, 0];
    const k = ux * dx + uy * dy + uz * dz;
    ux -= dx * k;
    uy -= dy * k;
    uz -= dz * k;
    const m = hypot(ux, uy, uz) || 1;
    ux /= m;
    uy /= m;
    uz /= m;
    const [vx, vy, vz] = [dy * uz - dz * uy, dz * ux - dx * uz, dx * uy - dy * ux];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * 2 * Math.PI;
      const [c, w] = [Math.cos(a), Math.sin(a) * flat];
      const [ox, oy, oz] = [ux * c + vx * w, uy * c + vy * w, uz * c + vz * w];
      pos.push(path[i][0] + ox * r, path[i][1] + oy * r, path[i][2] + oz * r);
      const o = hypot(ox, oy, oz) || 1;
      nor.push(ox / o, oy / o, oz / o);
    }
  }
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    for (let s = 0; s < sides; s++) {
      const [a, b, c, d] = [i * sides + s, i * sides + ((s + 1) % sides), ((i + 1) % n) * sides + ((s + 1) % sides), ((i + 1) % n) * sides + s];
      idx.push(a, b, c, a, c, d);
    }
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx) };
}
