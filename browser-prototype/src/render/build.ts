/**
 * Mesh builder. Everything static is written into a few big buffers in the
 * store's own metres, so the whole building draws in a couple of dozen calls.
 *
 * Boxes get a small bevel that shares its vertices with the faces: the normals
 * bend around the edge and catch light the way a real edge does, for 24
 * vertices a box.
 */
import { BufferAttribute, BufferGeometry, ShapeUtils, Sphere, Vector2, Vector3 } from 'three';
import { type SurfaceName, surfaceIndex } from './surfaces.ts';

export interface Finish {
  color: number;
  surf: number;
  /** 0 mirror, 1 chalk. */
  rough: number;
  metal: boolean;
  /** Self-lit strength, 0..8. */
  glow: number;
}

export const finish = (color: number, surf: SurfaceName = 'plain', rough = 0.6, extra: { metal?: boolean; glow?: number } = {}): Finish => ({
  color,
  surf: surfaceIndex(surf),
  rough,
  metal: extra.metal ?? false,
  glow: extra.glow ?? 0,
});

/** Cut height that never cuts. */
export const NEVER = 25.5;

const FLAG_TURN = 1;
const FLAG_METAL = 2;
export const FLAG_LEAF = 4;

type V3 = readonly [number, number, number];

export class Build {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private sur: number[] = [];
  private idx: number[] = [];
  private count = 0;

  private f: Finish = finish(0xffffff);
  private cutAt = NEVER;
  private flags = 0;
  private seed = 0;
  /** Which stroke of the drawing this belongs to: the picture gets a contour wherever two of these meet. 0 is never outlined. */
  private stroke = 1;
  private held = 0;
  private leaves = 0;
  private boards: 'auto' | 'up' | 'flat' = 'auto';
  // Placement: quarter-turn-friendly rotation about y, then a translation.
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private c = 1;
  private s = 0;

  get triangles(): number {
    return this.idx.length / 3;
  }

  use(f: Finish): this {
    this.f = f;
    return this;
  }
  /** Height above which this disappears in the overview. 0 hides it completely. */
  cut(y: number): this {
    this.cutAt = Math.min(NEVER, y);
    return this;
  }
  flag(flags: number): this {
    this.flags = flags;
    return this;
  }
  /** Give everything from here on the same outline, so a wall made of nine pieces reads as one wall. 0 lets go. */
  hold(stroke = 0): this {
    this.held = stroke;
    return this;
  }
  /** Which way the grain runs on upright faces: normally along the longest side, but cladding has opinions. */
  grain(boards: 'auto' | 'up' | 'flat' = 'auto'): this {
    this.boards = boards;
    return this;
  }
  private next(): void {
    this.stroke = (this.stroke % 14) + 1;
  }
  at(x: number, y: number, z: number, yaw = 0): this {
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
    this.seed = Math.round(((x * 12.9898 + z * 78.233) % 1) * 127);
    return this;
  }
  home(): this {
    return this.at(0, 0, 0, 0);
  }

  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, turn: boolean): number {
    const { c, s } = this;
    this.pos.push(this.ox + x * c + z * s, this.oy + y, this.oz - x * s + z * c);
    this.nor.push(nx * c + nz * s, ny, -nx * s + nz * c, this.seed / 127);
    const { color, surf, rough, metal, glow } = this.f;
    this.col.push((color >> 16) & 255, (color >> 8) & 255, color & 255, Math.round(Math.min(8, glow) * 31.875));
    // A quarter turn swaps x and z, so a grain that ran along x now runs along z.
    const quarter = Math.abs(s) > 0.7 && Math.abs(ny) > 0.7;
    this.sur.push(surf | ((this.held || this.stroke) << 4), (turn !== quarter ? FLAG_TURN : 0) | (metal ? FLAG_METAL : 0) | this.flags, Math.round(rough * 255), Math.round(this.cutAt * 10));
    return this.count++;
  }
  private tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** Box standing on y, centred on x and z, with softened edges. Grain follows the longest side. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0.006): this {
    const hx = w / 2;
    const hy = h / 2;
    const hz = d / 2;
    const cy = y + hy;
    const b = Math.min(bevel, hx * 0.45, hy * 0.45, hz * 0.45);
    const ix = hx - b;
    const iy = hy - b;
    const iz = hz - b;
    const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
    const v: number[] = [];
    // Texture u runs along x on top and front faces, along z on side faces.
    const topTurn = d > w;
    const { boards } = this;
    const frontTurn = boards === 'auto' ? (long === 1 ? true : h > w) : boards === 'up';
    const sideTurn = boards === 'auto' ? (long === 1 ? true : h > d) : boards === 'up';
    const held = this.held;
    if (!held) this.next();
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (const sx of [-1, 1]) v.push(this.vert(x + sx * hx, cy + sy * iy, z + sz * iz, sx, 0, 0, sideTurn));
    if (held) this.held = held + 1;
    else this.next();
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (const sx of [-1, 1]) v.push(this.vert(x + sx * ix, cy + sy * hy, z + sz * iz, 0, sy, 0, topTurn));
    if (held) this.held = held + 2;
    else this.next();
    for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (const sx of [-1, 1]) v.push(this.vert(x + sx * ix, cy + sy * iy, z + sz * hz, 0, 0, sz, frontTurn));
    this.held = held;
    for (const i of BOX_INDEX) this.idx.push(v[i]);
    return this;
  }
  /** Same, given two corners. */
  slab(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bevel = 0.006): this {
    return this.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, bevel);
  }

  /** Straight member between two points, rectangular section. */
  bar(a: V3, b: V3, w: number, h = w): this {
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(dx, dy, dz) || 1;
    const t: V3 = [dx / len, dy / len, dz / len];
    const ref: V3 = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const r = norm(cross(t, ref));
    const u = cross(r, t);
    const ring = (p: V3, sr: number, su: number): V3 => [p[0] + r[0] * sr * (w / 2) + u[0] * su * (h / 2), p[1] + r[1] * sr * (w / 2) + u[1] * su * (h / 2), p[2] + r[2] * sr * (w / 2) + u[2] * su * (h / 2)];
    const face = (n: V3, q: V3[]): void => {
      this.next();
      const i = q.map((p) => this.vert(p[0], p[1], p[2], n[0], n[1], n[2], false));
      this.tri(i[0], i[1], i[2]);
      this.tri(i[0], i[2], i[3]);
    };
    face(r, [ring(a, 1, -1), ring(b, 1, -1), ring(b, 1, 1), ring(a, 1, 1)].reverse());
    face(neg(r), [ring(a, -1, 1), ring(b, -1, 1), ring(b, -1, -1), ring(a, -1, -1)].reverse());
    face(u, [ring(a, 1, 1), ring(b, 1, 1), ring(b, -1, 1), ring(a, -1, 1)].reverse());
    face(neg(u), [ring(a, -1, -1), ring(b, -1, -1), ring(b, 1, -1), ring(a, 1, -1)].reverse());
    return this;
  }

  /** Round member between two points. */
  rod(a: V3, b: V3, r0: number, r1 = r0, seg = 8, caps = false): this {
    const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const ref: V3 = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(t, ref));
    const w = cross(t, u);
    const start = this.count;
    this.next();
    for (let i = 0; i <= seg; i++) {
      const q = (i / seg) * Math.PI * 2;
      const n: V3 = [u[0] * Math.cos(q) + w[0] * Math.sin(q), u[1] * Math.cos(q) + w[1] * Math.sin(q), u[2] * Math.cos(q) + w[2] * Math.sin(q)];
      this.vert(a[0] + n[0] * r0, a[1] + n[1] * r0, a[2] + n[2] * r0, n[0], n[1], n[2], true);
      this.vert(b[0] + n[0] * r1, b[1] + n[1] * r1, b[2] + n[2] * r1, n[0], n[1], n[2], true);
    }
    for (let i = 0; i < seg; i++) {
      const k = start + i * 2;
      this.tri(k, k + 1, k + 2);
      this.tri(k + 2, k + 1, k + 3);
    }
    if (caps) {
      this.next();
      for (const [p, r, n] of [[a, r0, neg(t)], [b, r1, t]] as [V3, number, V3][]) {
        const mid = this.vert(p[0], p[1], p[2], n[0], n[1], n[2], false);
        const ring: number[] = [];
        for (let i = 0; i <= seg; i++) {
          const q = (i / seg) * Math.PI * 2;
          ring.push(this.vert(p[0] + (u[0] * Math.cos(q) + w[0] * Math.sin(q)) * r, p[1] + (u[1] * Math.cos(q) + w[1] * Math.sin(q)) * r, p[2] + (u[2] * Math.cos(q) + w[2] * Math.sin(q)) * r, n[0], n[1], n[2], false));
        }
        for (let i = 0; i < seg; i++) p === a ? this.tri(mid, ring[i], ring[i + 1]) : this.tri(mid, ring[i + 1], ring[i]);
      }
    }
    return this;
  }

  /** Turned shape: [radius, height] pairs, bottom to top. Repeat a point for a hard edge. */
  lathe(x: number, y: number, z: number, profile: readonly (readonly [number, number])[], seg = 20): this {
    const rings: number[] = [];
    for (let k = 0; k < profile.length; k++) {
      const p = profile[k];
      const prev = profile[Math.max(0, k - 1)];
      const next = profile[Math.min(profile.length - 1, k + 1)];
      const hardBefore = prev[0] === p[0] && prev[1] === p[1];
      if (k === 0 || hardBefore) this.next();
      const hardAfter = next[0] === p[0] && next[1] === p[1];
      const from = hardBefore ? p : prev;
      const to = hardAfter ? p : next;
      let nr = to[1] - from[1];
      let ny = -(to[0] - from[0]);
      const l = Math.hypot(nr, ny) || 1;
      nr /= l;
      ny /= l;
      rings.push(this.count);
      for (let i = 0; i <= seg; i++) {
        const q = (i / seg) * Math.PI * 2;
        this.vert(x + Math.cos(q) * p[0], y + p[1], z + Math.sin(q) * p[0], Math.cos(q) * nr, ny, Math.sin(q) * nr, false);
      }
    }
    for (let k = 0; k + 1 < rings.length; k++) {
      if (profile[k][0] === profile[k + 1][0] && profile[k][1] === profile[k + 1][1]) continue;
      for (let i = 0; i < seg; i++) {
        const a = rings[k] + i;
        const b = rings[k + 1] + i;
        this.tri(a, b, a + 1);
        this.tri(a + 1, b, b + 1);
      }
    }
    return this;
  }
  cyl(x: number, y: number, z: number, r: number, h: number, seg = 20, top = r): this {
    return this.lathe(x, y, z, [[0, 0], [r, 0], [r, 0], [top, h], [top, h], [0, h]], seg);
  }

  /** Upholstery: a box with generous corners that swells in the middle. */
  cushion(x: number, y: number, z: number, w: number, h: number, d: number, radius = 0.07, puff = 0.03, n = 7): this {
    const half: V3 = [w / 2, h / 2, d / 2];
    const r = Math.min(radius, half[0] * 0.95, half[1] * 0.95, half[2] * 0.95);
    const point = (axis: number, sign: number, a: number, b: number): V3 => {
      const p = [0, 0, 0];
      const [ia, ib] = axis === 0 ? [2, 1] : axis === 1 ? [0, 2] : [0, 1];
      // Bunch the grid towards the edges, where the curvature is.
      const e = (t: number): number => Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.7);
      p[axis] = sign * half[axis];
      p[ia] = e(a) * half[ia];
      p[ib] = e(b) * half[ib];
      const q = p.map((v, i) => Math.max(-(half[i] - r), Math.min(half[i] - r, v)));
      const o = p.map((v, i) => v - q[i]);
      const l = Math.hypot(o[0], o[1], o[2]) || 1;
      const out = q.map((v, i) => v + (o[i] / l) * r) as [number, number, number];
      const ea = e(a);
      const eb = e(b);
      out[axis] += sign * puff * (1 - ea * ea) * (1 - eb * eb);
      return out;
    };
    this.next();
    for (let axis = 0; axis < 3; axis++) {
      for (const sign of [-1, 1]) {
        const start = this.count;
        for (let j = 0; j <= n; j++) {
          for (let i = 0; i <= n; i++) {
            const a = (i / n) * 2 - 1;
            const b = (j / n) * 2 - 1;
            const p = point(axis, sign, a, b);
            const k = 0.02;
            const pa0 = point(axis, sign, Math.max(-1, a - k), b);
            const pa1 = point(axis, sign, Math.min(1, a + k), b);
            const pb0 = point(axis, sign, a, Math.max(-1, b - k));
            const pb1 = point(axis, sign, a, Math.min(1, b + k));
            let m = cross(sub(pa1, pa0), sub(pb1, pb0));
            if (Math.hypot(...m) < 1e-9) m = sub(p, [0, 0, 0]);
            const facing = m[axis] * sign;
            m = norm(facing < 0 ? neg(m) : m);
            this.vert(x + p[0], y + half[1] + p[1], z + p[2], m[0], m[1], m[2], false);
          }
        }
        // Orientation of (a, b) relative to the outward normal differs per axis.
        const flip = (axis === 2 ? 1 : -1) * sign < 0;
        for (let j = 0; j < n; j++) {
          for (let i = 0; i < n; i++) {
            const k = start + j * (n + 1) + i;
            const [p, q, s, t] = [k, k + 1, k + n + 2, k + n + 1];
            if (flip) this.idx.push(p, s, q, p, t, s);
            else this.idx.push(p, q, s, p, s, t);
          }
        }
      }
    }
    return this;
  }

  /** Flat four-cornered panel, corners counter-clockwise seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3, both = false, turn = false): this {
    const n = norm(cross(sub(b, a), sub(d, a)));
    this.next();
    const put = (m: V3, order: readonly V3[]): void => {
      const i = order.map((p) => this.vert(p[0], p[1], p[2], m[0], m[1], m[2], turn));
      this.tri(i[0], i[1], i[2]);
      this.tri(i[0], i[2], i[3]);
    };
    put(n, [a, b, c, d]);
    if (both) put(neg(n), [d, c, b, a]);
    return this;
  }

  /** A curved leaf: base, direction, length, width, and how much it droops. */
  leaf(base: V3, yaw: number, pitch: number, length: number, width: number, droop: number, seg = 4): this {
    const start = this.count;
    // Leaves take turns between two strokes: a plant is a few outlines, not two hundred.
    const held = this.held;
    this.held = held || 12 + (this.leaves++ % 2);
    let [x, y, z] = base;
    let p = pitch;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const w = width * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.8 * (i === seg ? 0.02 : 1);
      const ny = Math.cos(p);
      const nh = -Math.sin(p);
      const fold = 0.35;
      for (const side of [-1, 0, 1]) {
        const lift = side === 0 ? -w * 0.12 : 0;
        this.vert(x + fz * side * w * 0.5, y + lift, z - fx * side * w * 0.5, fx * nh - fz * side * fold, ny, fz * nh + fx * side * fold, false);
      }
      const step = length / seg;
      x += fx * Math.cos(p) * step;
      z += fz * Math.cos(p) * step;
      y += Math.sin(p) * step;
      p -= droop / seg;
    }
    for (let i = 0; i < seg; i++) {
      const k = start + i * 3;
      for (const o of [0, 1]) {
        this.idx.push(k + o, k + o + 1, k + o + 4, k + o, k + o + 4, k + o + 3);
        this.idx.push(k + o + 1, k + o, k + o + 4, k + o + 4, k + o, k + o + 3);
      }
    }
    this.held = held;
    return this;
  }

  /** Hanging cloth from (x0, top) to (x1, bottom): folds run down it and open towards the hem. Seen from both sides. */
  drape(x0: number, x1: number, bottom: number, top: number, z: number, folds: number, depth: number, salt = 0): this {
    this.next();
    const cols = Math.max(4, Math.round(folds * 6));
    const rows = 3;
    for (const side of [1, -1]) {
      const start = this.count;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const deep = depth * (0.4 + 0.6 * t);
        for (let i = 0; i <= cols; i++) {
          const u = i / cols;
          const a = u * folds * Math.PI * 2 + salt + 0.7 * Math.sin(u * 5 + salt * 2);
          const slope = (deep * Math.cos(a) * folds * Math.PI * 2) / (x1 - x0);
          const l = Math.hypot(1, slope);
          this.vert(x0 + (x1 - x0) * u, top + (bottom - top) * t, z + deep * Math.sin(a), (-slope / l) * side, 0, side / l, true);
        }
      }
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const a = start + j * (cols + 1) + i;
          const b = a + cols + 1;
          if (side > 0) this.idx.push(a, b, a + 1, a + 1, b, b + 1);
          else this.idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    return this;
  }

  /** Lumpy sphere, for foliage and stones. */
  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, rough = 0.18, seg = 8, salt = 1): this {
    const start = this.count;
    this.next();
    const rows = Math.max(4, Math.round(seg * 0.7));
    for (let j = 0; j <= rows; j++) {
      const v = (j / rows) * Math.PI;
      for (let i = 0; i <= seg; i++) {
        const u = (i / seg) * Math.PI * 2;
        const wob = 1 + rough * Math.sin((i % seg) * 2.4 + j * 1.9 + salt * 3.1) * Math.sin(v);
        const n: V3 = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)];
        this.vert(x + n[0] * rx * wob, y + n[1] * ry * wob, z + n[2] * rz * wob, n[0], n[1], n[2], false);
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < seg; i++) {
        const a = start + j * (seg + 1) + i;
        const b = a + seg + 1;
        this.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return this;
  }

  /** Side profile [x, y] pushed out along z, for car bodies and machine housings. */
  extrude(profile: readonly (readonly [number, number])[], z0: number, z1: number, smooth = 0.5): this {
    const n = profile.length;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = profile[i];
      const [x1, y1] = profile[(i + 1) % n];
      area += x0 * y1 - x1 * y0;
    }
    const pts = area < 0 ? [...profile].reverse() : [...profile];
    const normal = (i: number): [number, number] => {
      const [x0, y0] = pts[(i + n) % n];
      const [x1, y1] = pts[(i + 1 + n) % n];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      return [(y1 - y0) / l, -(x1 - x0) / l];
    };
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % n];
      const [m, before, after] = [normal(i), normal(i - 1), normal(i + 1)];
      const soften = (o: [number, number]): [number, number] => (m[0] * o[0] + m[1] * o[1] > smooth ? [(m[0] + o[0]) / 2, (m[1] + o[1]) / 2] : m);
      if (i === 0 || m[0] * before[0] + m[1] * before[1] <= smooth) this.next();
      const [a, b] = [soften(before), soften(after)];
      const v = [this.vert(x0, y0, z0, a[0], a[1], 0, false), this.vert(x1, y1, z0, b[0], b[1], 0, false), this.vert(x1, y1, z1, b[0], b[1], 0, false), this.vert(x0, y0, z1, a[0], a[1], 0, false)];
      this.idx.push(v[0], v[2], v[1], v[0], v[3], v[2]);
    }
    const faces = ShapeUtils.triangulateShape(pts.map(([x, y]) => new Vector2(x, y)), []);
    this.next();
    for (const [z, nz] of [[z0, -1], [z1, 1]] as const) {
      const v = pts.map(([x, y]) => this.vert(x, y, z, 0, 0, nz, false));
      for (const [a, b, c] of faces) nz > 0 ? this.tri(v[a], v[b], v[c]) : this.tri(v[a], v[c], v[b]);
    }
    return this;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    const n = new Int8Array(this.nor.length);
    for (let i = 0; i < n.length; i++) n[i] = Math.round(Math.max(-1, Math.min(1, this.nor[i])) * 127);
    g.setAttribute('aNormal', new BufferAttribute(n, 4, true));
    g.setAttribute('aColor', new BufferAttribute(new Uint8Array(this.col), 4, true));
    g.setAttribute('aSurf', new BufferAttribute(new Uint8Array(this.sur), 4, false));
    g.setIndex(new BufferAttribute(this.count > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    g.boundingSphere ??= new Sphere(new Vector3(), 100);
    return g;
  }
}

// ---------------------------------------------------------------- small vector helpers

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const neg = (a: V3): V3 => [-a[0], -a[1], -a[2]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Index list for the bevelled box: vertices 0-7 carry x normals, 8-15 y, 16-23 z,
 * each ordered by (sy, sz, sx). Built once from the geometry itself, so winding
 * is right by construction.
 */
const BOX_INDEX: readonly number[] = (() => {
  const corner = (axis: number, sx: number, sy: number, sz: number): number => axis * 8 + (sy > 0 ? 4 : 0) + (sz > 0 ? 2 : 0) + (sx > 0 ? 1 : 0);
  const p = (axis: number, sx: number, sy: number, sz: number): V3 => {
    const b = 0.2;
    return axis === 0 ? [sx, sy * (1 - b), sz * (1 - b)] : axis === 1 ? [sx * (1 - b), sy, sz * (1 - b)] : [sx * (1 - b), sy * (1 - b), sz];
  };
  const out: number[] = [];
  const face = (vs: [number, number, number, number][]): void => {
    const pts = vs.map((v) => p(...v));
    const mid = pts.reduce<V3>((m, q) => [m[0] + q[0], m[1] + q[1], m[2] + q[2]], [0, 0, 0]);
    for (let i = 1; i + 1 < vs.length; i++) {
      const n = cross(sub(pts[i], pts[0]), sub(pts[i + 1], pts[0]));
      const outward = n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] > 0;
      const ids = [vs[0], vs[i], vs[i + 1]].map((v) => corner(...v));
      out.push(...(outward ? ids : [ids[0], ids[2], ids[1]]));
    }
  };
  const S = [-1, 1];
  for (const s of S) {
    face([[0, s, -1, -1], [0, s, 1, -1], [0, s, 1, 1], [0, s, -1, 1]]);
    face([[1, -1, s, -1], [1, 1, s, -1], [1, 1, s, 1], [1, -1, s, 1]]);
    face([[2, -1, -1, s], [2, 1, -1, s], [2, 1, 1, s], [2, -1, 1, s]]);
  }
  for (const a of S) {
    for (const b of S) {
      face([[0, a, b, -1], [0, a, b, 1], [1, a, b, 1], [1, a, b, -1]]);
      face([[0, a, -1, b], [0, a, 1, b], [2, a, 1, b], [2, a, -1, b]]);
      face([[1, -1, a, b], [1, 1, a, b], [2, 1, a, b], [2, -1, a, b]]);
      for (const c of S) face([[0, a, b, c], [1, a, b, c], [2, a, b, c]]);
    }
  }
  return out;
})();
