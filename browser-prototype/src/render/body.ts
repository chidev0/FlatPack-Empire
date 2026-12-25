/**
 * One body, cut like a tailor's block: every garment, haircut and accessory is
 * in the same mesh, and each person switches parts on and off. Faces are kept
 * simple on purpose, closer to a turned wooden figure than to a photograph.
 */
import { BufferAttribute, BufferGeometry } from 'three';
import { surfaceIndex, type SurfaceName } from './surfaces.ts';

export const BONE = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, thighL: 11, shinL: 12, footL: 13, thighR: 14, shinR: 15, footR: 16 } as const;
export const BONES = 17;

/** Joint positions at rest: standing, arms hanging, facing +z. The person's left is +x. */
export const REST: readonly (readonly [number, number, number])[] = [
  [0, 0.96, 0], [0, 1.08, 0], [0, 1.26, 0], [0, 1.475, -0.018], [0, 1.555, -0.008],
  [0.188, 1.42, -0.012], [0.188, 1.135, -0.012], [0.188, 0.885, -0.012],
  [-0.188, 1.42, -0.012], [-0.188, 1.135, -0.012], [-0.188, 0.885, -0.012],
  [0.09, 0.93, 0], [0.09, 0.51, 0], [0.09, 0.085, -0.02],
  [-0.09, 0.93, 0], [-0.09, 0.51, 0], [-0.09, 0.085, -0.02],
];

/** Which colour of the person a vertex takes. */
export const SLOT = { skin: 0, hair: 1, top: 2, upperArm: 3, forearm: 4, bottom: 5, shin: 6, shoe: 7, outer: 8, accent: 9, dark: 10, light: 11, sleeve: 12 } as const;
export const SLOTS = 16;

export const PART = {
  always: 0, short: 1, swept: 2, bob: 3, long: 4, tail: 5, bun: 6, curls: 7, beanie: 8, scarf: 9, beard: 10, glasses: 11,
  jacket: 12, vest: 13, apron: 14, skirt: 15, tote: 16, backpack: 17, tag: 18, radio: 19, tablet: 20, phone: 21, scanner: 22, basket: 23,
  smile: 24, flat: 25, frown: 26, calm: 27, cross: 28, cuffs: 29, collar: 30, talk: 31,
} as const;

type Ring = readonly [y: number, rx: number, rz: number, cz?: number, cx?: number];
type Skin = (x: number, y: number, z: number) => readonly [number, number, number];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const step = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const torso: Skin = (_x, y) => (y < 0.94 ? [0, 0, 0] : y < 1.12 ? [0, 1, (y - 0.94) / 0.18] : y < 1.32 ? [1, 2, (y - 1.12) / 0.2] : [2, 2, 0]);
const only = (b: number): Skin => () => [b, b, 0];
const arm = (left: boolean): Skin => {
  const [u, f, h] = left ? [BONE.armL, BONE.foreL, BONE.handL] : [BONE.armR, BONE.foreR, BONE.handR];
  return (_x, y) => (y > 1.19 ? [u, u, 0] : y > 1.08 ? [u, f, (1.19 - y) / 0.11] : y > 0.915 ? [f, f, 0] : y > 0.87 ? [f, h, (0.915 - y) / 0.045] : [h, h, 0]);
};
const leg = (left: boolean): Skin => {
  const [t, s] = left ? [BONE.thighL, BONE.shinL] : [BONE.thighR, BONE.shinR];
  return (_x, y) => (y > 0.96 ? [0, 0, 0] : y > 0.8 ? [0, t, (0.96 - y) / 0.16] : y > 0.575 ? [t, t, 0] : y > 0.445 ? [t, s, (0.575 - y) / 0.13] : [s, s, 0]);
};
const skirtSkin: Skin = (x, y) => (y > 0.92 ? [0, 0, 0] : [0, x > 0 ? BONE.thighL : BONE.thighR, Math.min(0.62, ((0.92 - y) / 0.4) * 0.62 * Math.min(1, Math.abs(x) / 0.05 + 0.35))]);

/** Coat tails: held at the hip, nudged along by whichever thigh is moving. */
const tails: Skin = (x, y, z) => (y > 0.93 ? torso(x, y, z) : [0, x > 0 ? BONE.thighL : BONE.thighR, Math.min(0.5, ((0.93 - y) / 0.14) * 0.5) * Math.min(1, Math.abs(x) / 0.06)]);

/** Head surface, reused by hair, hats and beards. */
const HEAD: readonly Ring[] = [
  [1.536, 0.0, 0.0, 0.05], [1.54, 0.024, 0.02, 0.05], [1.55, 0.043, 0.041, 0.041], [1.568, 0.0565, 0.062, 0.027], [1.592, 0.0665, 0.08, 0.015], [1.622, 0.0725, 0.0895, 0.01],
  [1.656, 0.0768, 0.096, 0.005], [1.692, 0.0785, 0.099, 0.001], [1.728, 0.0745, 0.0945, -0.003], [1.757, 0.0615, 0.078, -0.005], [1.777, 0.04, 0.051, -0.006], [1.787, 0.0, 0.0, -0.006],
];
const headAt = (y: number): [number, number, number] => {
  for (let i = 1; i < HEAD.length; i++) {
    if (y > HEAD[i][0] && i < HEAD.length - 1) continue;
    const [a, b] = [HEAD[i - 1], HEAD[i]];
    const t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
    return [lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3] ?? 0, b[3] ?? 0, t)];
  }
  return [0, 0, 0];
};

/** Depth of the face at a point, so flat features can lie on it. */
const onFace = (x: number, y: number): number => {
  const [rx, rz, cz] = headAt(y);
  return cz + rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
};

class Tailor {
  private pos: number[] = [];
  private skin: number[] = [];
  private surf: number[] = [];
  private idx: number[] = [];
  private nor: number[] = [];
  private slot = 0;
  private part = 0;
  private layer = 0;
  private rough = 0.7;
  private flags = 0;
  readonly fine: boolean;

  constructor(fine: boolean) {
    this.fine = fine;
  }
  use(slot: number, part = 0, surf: SurfaceName = 'plain', rough = 0.75, flags = 0): this {
    this.slot = slot;
    this.part = part;
    this.layer = surfaceIndex(surf);
    this.rough = rough;
    this.flags = flags;
    return this;
  }
  private vert(x: number, y: number, z: number, s: Skin): number {
    const [a, b, w] = s(x, y, z);
    this.pos.push(x, y, z);
    this.nor.push(0, 0, 0);
    this.skin.push(a, b, Math.round(w * 255), this.slot);
    this.surf.push(this.layer, this.flags, Math.round(this.rough * 255), this.part);
    return this.pos.length / 3 - 1;
  }

  /** Sheet of points, rows by columns; `wrap` joins the last column to the first. */
  sheet(rows: number, cols: number, wrap: boolean, at: (row: number, col: number) => readonly [number, number, number], s: Skin, flip = false): this {
    const ids: number[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) ids.push(this.vert(...at(r, c), s));
    const first = this.idx.length;
    for (let r = 0; r + 1 < rows; r++) {
      for (let c = 0; c < (wrap ? cols : cols - 1); c++) {
        const [a, b] = [ids[r * cols + c], ids[r * cols + ((c + 1) % cols)]];
        const [d, e] = [ids[(r + 1) * cols + c], ids[(r + 1) * cols + ((c + 1) % cols)]];
        if (flip) this.idx.push(a, b, d, b, e, d);
        else this.idx.push(a, d, b, b, d, e);
      }
    }
    this.smooth(first);
    return this;
  }
  private smooth(from: number): void {
    const { pos, nor, idx } = this;
    const touched = new Set<number>();
    for (let i = from; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      const [ux, uy, uz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
      const [vx, vy, vz] = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const k of [a, b, c]) {
        nor[k] += n[0];
        nor[k + 1] += n[1];
        nor[k + 2] += n[2];
        touched.add(k);
      }
    }
    // Poles share a position but not a vertex, so give them their neighbours' average.
    const same = new Map<string, number[]>();
    for (const k of touched) {
      const key = `${pos[k].toFixed(4)},${pos[k + 1].toFixed(4)},${pos[k + 2].toFixed(4)}`;
      const list = same.get(key);
      if (list) list.push(k);
      else same.set(key, [k]);
    }
    for (const list of same.values()) {
      const n = [0, 0, 0];
      for (const k of list) for (let i = 0; i < 3; i++) n[i] += nor[k + i];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      for (const k of list) for (let i = 0; i < 3; i++) nor[k + i] = n[i] / l;
    }
  }

  /** Stacked ellipses, top or bottom first; superellipse power below 1 squares them off. */
  loft(rings: readonly Ring[], seg: number, s: Skin, power = 1, arc?: readonly [number, number]): this {
    const n = this.fine ? seg : Math.max(5, Math.round(seg * 0.55));
    const use = this.fine || rings.length < 6 ? rings : rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1 || i === 1);
    const cols = arc ? n + 1 : n;
    const up = use[use.length - 1][0] > use[0][0];
    const pw = (v: number): number => Math.sign(v) * Math.abs(v) ** power;
    return this.sheet(use.length, cols, !arc, (r, c) => {
      const q = use[r];
      const a = arc ? lerp(arc[0], arc[1], c / n) : (c / n) * Math.PI * 2;
      return [(q[4] ?? 0) + pw(Math.sin(a)) * q[1], q[0], (q[3] ?? 0) + pw(Math.cos(a)) * q[2]];
    }, s, up);
  }

  /** Same, but stacked along z: shoes, noses. Rings are [z, half width, half height, centre y, centre x]. */
  prow(rings: readonly Ring[], seg: number, s: Skin, flat = 0): this {
    const n = this.fine ? seg : Math.max(5, Math.round(seg * 0.6));
    return this.sheet(rings.length, n, true, (r, c) => {
      const q = rings[r];
      const a = (c / n) * Math.PI * 2;
      const y = (q[3] ?? 0) + Math.sin(a) * q[2];
      return [(q[4] ?? 0) + Math.cos(a) * q[1], Math.max(flat, y), q[0]];
    }, s);
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, s: Skin, seg = 8): this {
    const n = this.fine ? seg : 5;
    const rows = this.fine ? Math.max(4, Math.round(seg * 0.65)) : 4;
    return this.sheet(rows + 1, n, true, (r, c) => {
      const v = (r / rows) * Math.PI;
      const u = (c / n) * Math.PI * 2;
      return [x + Math.sin(v) * Math.sin(u) * rx, y + Math.cos(v) * ry, z + Math.sin(v) * Math.cos(u) * rz];
    }, s);
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, s: Skin): this {
    const [a, b, c] = [w / 2, h / 2, d / 2];
    const faces: [number, number, number][][] = [
      [[a, -b, -c], [a, b, -c], [a, b, c], [a, -b, c]], [[-a, -b, c], [-a, b, c], [-a, b, -c], [-a, -b, -c]],
      [[-a, b, -c], [-a, b, c], [a, b, c], [a, b, -c]], [[-a, -b, c], [-a, -b, -c], [a, -b, -c], [a, -b, c]],
      [[-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c]], [[a, -b, -c], [-a, -b, -c], [-a, b, -c], [a, b, -c]],
    ];
    for (const f of faces) {
      const i = f.map((p) => this.vert(x + p[0], y + p[1], z + p[2], s));
      const first = this.idx.length;
      this.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
      this.smooth(first);
    }
    return this;
  }

  /** Hair and hats: a shell from the crown down to a hairline that differs front, side and back. */
  cap(line: readonly [front: number, side: number, back: number], thick: (down: number, a: number) => number, s: Skin, rows = 7, lump = 0): this {
    const n = this.fine ? 18 : 9;
    const rn = this.fine ? rows : 4;
    const edge = (a: number): number => {
      const f = Math.cos(a);
      return f > 0 ? lerp(line[1], line[0], step(0.35, 0.95, f)) : lerp(line[1], line[2], step(0.1, 0.8, -f));
    };
    return this.sheet(rn + 1, n, true, (r, c) => {
      const a = (c / n) * Math.PI * 2;
      const t = r / rn;
      const low = edge(a);
      // Even spacing over the dome, then straight down past the jaw.
      const y = low + (1.787 - low) * (1 - t ** 1.5);
      const [rx, rz, cz] = y < 1.6 ? headAt(1.6) : headAt(y);
      const o = thick(t, a) * (r === 0 ? 0.6 : 1) * (1 + lump * Math.sin(c * 2.7 + r * 1.9) * Math.sin(r * 2.3 + c));
      const pole = r === 0 ? 0 : 1;
      return [Math.sin(a) * (rx + o) * pole, y + o * Math.max(0, 1 - t * 1.6), cz + Math.cos(a) * (rz + o) * pole];
    }, s);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('aNormal', new BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute('aSkin', new BufferAttribute(new Uint8Array(this.skin), 4, false));
    g.setAttribute('aSurf', new BufferAttribute(new Uint8Array(this.surf), 4, false));
    g.setIndex(this.idx);
    return g;
  }
}

/** Torso silhouette, bottom to top. Garments are this plus a few millimetres of cloth. */
const TORSO: readonly Ring[] = [
  [0.835, 0.158, 0.118, -0.004], [0.87, 0.168, 0.126, -0.006], [0.93, 0.17, 0.124, -0.006], [1.0, 0.16, 0.112, -0.001], [1.08, 0.152, 0.105, 0.003], [1.16, 0.158, 0.109, 0.005],
  [1.25, 0.172, 0.117, 0.005], [1.33, 0.184, 0.118, 0.0], [1.39, 0.19, 0.108, -0.008], [1.432, 0.174, 0.093, -0.014], [1.462, 0.118, 0.077, -0.018], [1.478, 0.069, 0.064, -0.019],
];
const over = (rings: readonly Ring[], by: number, from = 0, to = 9): Ring[] => rings.filter((q) => q[0] >= from && q[0] <= to).map((q) => [q[0], q[1] + by, q[2] + by, q[3], q[4]]);

export function bodyGeometry(fine: boolean): BufferGeometry {
  const t = new Tailor(fine);
  const head = only(BONE.head);
  const chest = only(BONE.chest);

  // --- trunk
  t.use(SLOT.bottom, 0, 'fabric', 0.92).loft([[0.79, 0.0, 0.0, -0.004], [0.795, 0.09, 0.09, -0.004], [0.83, 0.152, 0.114, -0.005], [0.9, 0.164, 0.12, -0.006], [0.98, 0.156, 0.108, -0.002]], 16, torso);
  t.use(SLOT.top, 0, 'fabric', 0.92).loft([[0.838, 0.13, 0.095, -0.004], ...over(TORSO, 0.006)], 18, tails, 0.94);
  t.use(SLOT.skin, 0, 'plain', 0.55).loft([[1.44, 0.056, 0.056, -0.022], [1.5, 0.051, 0.053, -0.014], [1.56, 0.05, 0.054, -0.002], [1.6, 0.048, 0.055, 0.004]], 12, (_x, y) => (y < 1.47 ? [2, 3, 0.6] : y < 1.53 ? [3, 3, 0] : [3, 4, Math.min(1, (y - 1.53) / 0.05)]));
  t.use(SLOT.top, PART.collar, 'fabric', 0.92).loft([[1.462, 0.074, 0.07, -0.018], [1.486, 0.07, 0.069, -0.014], [1.512, 0.066, 0.068, -0.008], [1.512, 0.06, 0.061, -0.008], [1.48, 0.062, 0.06, -0.014]], 14, (_x, y) => [2, 3, Math.min(1, Math.max(0, (y - 1.46) / 0.06)) * 0.6]);

  // --- head
  t.use(SLOT.skin, 0, 'plain', 0.52).loft(HEAD, 18, head);
  for (const s of [-1, 1]) t.ball(s * 0.0775, 1.652, -0.004, 0.0095, 0.024, 0.0155, head, 7);
  if (fine) {
    t.prow([[0.092, 0.0085, 0.016, 1.646], [0.104, 0.0115, 0.0165, 1.642], [0.112, 0.0115, 0.0115, 1.6345], [0.1155, 0.006, 0.006, 1.6335], [0.116, 0, 0, 1.6335]], 9, head);
    t.use(SLOT.dark, 0, 'plain', 0.12, 16);
    for (const s of [-1, 1]) t.ball(s * 0.0305, 1.669, 0.0895, 0.0078, 0.0098, 0.0058, head, 9);
    t.use(SLOT.hair, PART.calm, 'plain', 0.8);
    for (const s of [-1, 1]) t.sheet(2, 5, false, (r, c) => [s * (0.0165 + c * 0.0068), 1.6865 + Math.sin(Math.PI * (0.27 + (c / 4) * 0.7)) * 0.0062 - r * 0.0046, 0.0985 - c * c * 0.0011], head, s > 0);
    t.use(SLOT.hair, PART.cross, 'plain', 0.8);
    for (const s of [-1, 1]) t.sheet(2, 5, false, (r, c) => [s * (0.0135 + c * 0.0072), 1.6795 + c * 0.0036 - r * 0.0056, 0.0998 - c * c * 0.0012], head, s > 0);
    // Mouths: up, level, down.
    for (const [part, bend] of [[PART.smile, 0.0062], [PART.flat, 0.0], [PART.frown, -0.006]] as const) {
      t.use(SLOT.dark, part, 'plain', 0.6).sheet(2, 7, false, (r, c) => {
        const x = (c - 3) / 3;
        const y = 1.5985 + bend * (x * x - 0.45) - r * (0.0046 - Math.abs(x) * 0.0024);
        return [x * 0.0215, y, onFace(x * 0.0215, y) + 0.0012];
      }, head, true);
    }
    // Open mouth while speaking; the shader works the jaw.
    t.use(SLOT.dark, PART.talk, 'plain', 0.7, 64).ball(0, 1.597, onFace(0, 1.597) - 0.0008, 0.0125, 0.0085, 0.003, head, 10);
  }
  t.use(SLOT.dark, PART.glasses, 'plain', 0.2);
  for (const s of [-1, 1]) {
    if (fine) t.sheet(13, 5, true, (r, c) => {
      const a = (r / 12) * Math.PI * 2;
      const q = (c / 5) * Math.PI * 2;
      const w = 0.0205 + Math.cos(q) * 0.0022;
      return [s * 0.0315 + Math.cos(a) * w, 1.667 + Math.sin(a) * w * 0.86, 0.1035 + Math.sin(q) * 0.0022 - Math.abs(Math.cos(a) + s) * 0.0022];
    }, head);
    t.box(s * 0.066, 1.671, 0.05, 0.003, 0.004, 0.1, head);
  }
  if (fine) t.box(0, 1.672, 0.107, 0.018, 0.003, 0.003, head);

  // --- hair
  const strand = (y: number): readonly [number, number, number] => (y > 1.52 ? [4, 4, 0] : y > 1.44 ? [4, 2, (1.52 - y) / 0.08] : [2, 2, 0]);
  const flow: Skin = (_x, y) => strand(y);
  t.use(SLOT.hair, PART.short, 'fabric', 0.86).cap([1.733, 1.672, 1.605], (d) => 0.0125 * (1 - d * 0.55), head, 7);
  t.use(SLOT.hair, PART.swept, 'fabric', 0.8).cap([1.742, 1.66, 1.592], (d, a) => 0.03 * (1 - d * 0.72) + 0.009 * Math.max(0, Math.cos(a - 0.7)) * (1 - d), head, 8, 0.12);
  t.use(SLOT.hair, PART.bob, 'fabric', 0.72).cap([1.722, 1.572, 1.548], (d) => 0.02 + 0.012 * Math.sin(d * 2.8), head, 9, 0.05);
  t.use(SLOT.hair, PART.long, 'fabric', 0.72).cap([1.735, 1.44, 1.36], (d) => 0.018 + 0.012 * Math.sin(d * 2.4), flow, 11, 0.06);
  t.use(SLOT.hair, PART.curls, 'boucle', 0.95).cap([1.748, 1.62, 1.585], (d) => 0.052 * (1 - d * 0.35), head, 9, 0.2);
  t.use(SLOT.hair, PART.tail, 'fabric', 0.75).cap([1.732, 1.668, 1.612], (d) => 0.013 * (1 - d * 0.4), head, 7);
  t.loft([[1.735, 0.0, 0.0, -0.092], [1.735, 0.022, 0.018, -0.108], [1.7, 0.03, 0.026, -0.132], [1.63, 0.029, 0.025, -0.142], [1.55, 0.023, 0.02, -0.139], [1.47, 0.012, 0.011, -0.132], [1.45, 0, 0, -0.13]], 9, only(BONE.head));
  t.use(SLOT.hair, PART.bun, 'fabric', 0.75).cap([1.732, 1.668, 1.612], (d) => 0.013 * (1 - d * 0.4), head, 7).ball(0, 1.765, -0.083, 0.044, 0.04, 0.042, head, 10);
  t.use(SLOT.hair, PART.beard, 'fabric', 0.9).sheet(fine ? 6 : 4, fine ? 13 : 7, false, (r, c) => {
    const [rn, cn] = fine ? [5, 12] : [3, 6];
    const a = lerp(-1.72, 1.72, c / cn);
    const rise = 1.6 + 0.055 * (Math.abs(a) / 1.72) ** 2.2 - (Math.abs(a) < 0.42 ? 0.018 : 0);
    const y = lerp(rise, 1.535, r / rn);
    const [rx, rz, cz] = headAt(Math.max(1.545, y));
    const o = 0.004 + 0.009 * Math.sin((r / rn) * Math.PI * 0.75);
    return [Math.sin(a) * (rx + o), y - (r === rn ? 0.006 : 0), cz + Math.cos(a) * (rz + o)];
  }, head);
  t.use(SLOT.accent, PART.beanie, 'rug', 0.95).cap([1.718, 1.684, 1.655], (d) => (d > 0.8 ? 0.0215 : 0.0165 + 0.02 * (1 - d)), head, 9);
  t.use(SLOT.accent, PART.scarf, 'fabric', 0.9).cap([1.737, 1.56, 1.46], (d) => 0.014 + 0.012 * d, flow, 11);
  t.loft([[1.57, 0.083, 0.07, 0.016], [1.53, 0.09, 0.083, 0.012], [1.49, 0.112, 0.1, 0.0], [1.45, 0.14, 0.112, -0.004], [1.42, 0.15, 0.118, -0.006]], 14, (_x, y) => strand(y + 0.02));

  // --- arms
  for (const left of [true, false]) {
    const x = left ? 0.188 : -0.188;
    const z = -0.012;
    const s = arm(left);
    const ring = (y: number, rx: number, rz = rx, dz = 0): Ring => [y, rx, rz, z + dz, x];
    t.use(SLOT.sleeve, 0, 'fabric', 0.92).loft([ring(1.462, 0), ring(1.458, 0.024), ring(1.444, 0.041), ring(1.416, 0.0545, 0.0565), ring(1.36, 0.0575, 0.0585), ring(1.29, 0.0565), ring(1.245, 0.056), ring(1.243, 0.047)], 11, s);
    t.use(SLOT.upperArm, 0, 'fabric', 0.9).loft([ring(1.262, 0.05), ring(1.2, 0.0475), ring(1.135, 0.0445, 0.046)], 11, s);
    t.use(SLOT.forearm, 0, 'fabric', 0.88).loft([ring(1.135, 0.0445, 0.046), ring(1.085, 0.0455), ring(1.02, 0.0425), ring(0.955, 0.0365, 0.037), ring(0.905, 0.0325), ring(0.893, 0.032)], 11, s);
    t.use(SLOT.sleeve, PART.cuffs, 'fabric', 0.92).loft([ring(1.188, 0.0475), ring(1.186, 0.054), ring(1.125, 0.052, 0.0535), ring(1.122, 0.046)], 11, s);
    // Hand: a mitten with a thumb and a hint of knuckles.
    const h = only(left ? BONE.handL : BONE.handR);
    t.use(SLOT.skin, 0, 'plain', 0.55).loft([ring(0.915, 0.0265), ring(0.886, 0.0255, 0.028), ring(0.862, 0.0215, 0.036, 0.002), ring(0.828, 0.0205, 0.0415, 0.004), ring(0.8, 0.0195, 0.04, 0.005), ring(0.77, 0.0175, 0.037, 0.007), ring(0.735, 0.0145, 0.031, 0.01), ring(0.712, 0.008, 0.02, 0.012), ring(0.706, 0, 0, 0.012)], 10, h, 0.85);
    const side = left ? -1 : 1;
    t.sheet(4, fine ? 6 : 5, true, (r, c) => {
      const a = (c / (fine ? 6 : 5)) * Math.PI * 2;
      const q = [0.013, 0.0125, 0.011, 0.0][r];
      return [x + side * (0.006 + r * 0.004) + Math.cos(a) * q, [0.858, 0.83, 0.802, 0.79][r], z + 0.036 + r * 0.0085 + Math.sin(a) * q];
    }, h);
  }

  // --- legs and shoes
  for (const left of [true, false]) {
    const k = left ? 1 : -1;
    const s = leg(left);
    const ring = (y: number, rx: number, rz: number, dz = 0, dx = 0.09): Ring => [y, rx, rz, dz, k * dx];
    t.use(SLOT.bottom, 0, 'fabric', 0.92).loft([ring(0.95, 0.05, 0.08, -0.004, 0.08), ring(0.91, 0.078, 0.108, -0.006, 0.084), ring(0.83, 0.084, 0.1, -0.006, 0.088), ring(0.73, 0.079, 0.088, -0.004), ring(0.62, 0.07, 0.075), ring(0.54, 0.0625, 0.0675, 0.001), ring(0.5, 0.0605, 0.066, 0.001)], 13, s);
    t.use(SLOT.shin, 0, 'fabric', 0.92).loft([ring(0.505, 0.06, 0.0655, 0.001), ring(0.44, 0.0575, 0.0645, -0.007), ring(0.34, 0.055, 0.061, -0.014), ring(0.22, 0.05, 0.054, -0.017), ring(0.12, 0.049, 0.053, -0.018), ring(0.092, 0.0505, 0.056, -0.018), ring(0.092, 0.036, 0.04, -0.018)], 12, s);
    const f = only(left ? BONE.footL : BONE.footR);
    const x = k * 0.09;
    t.use(SLOT.shoe, 0, 'leather', 0.6).prow([[-0.092, 0, 0, 0.055, x], [-0.09, 0.022, 0.03, 0.055, x], [-0.074, 0.036, 0.05, 0.056, x], [-0.03, 0.0405, 0.06, 0.058, x], [0.02, 0.0425, 0.052, 0.052, x], [0.07, 0.0465, 0.04, 0.042, x], [0.12, 0.0455, 0.031, 0.036, x], [0.158, 0.034, 0.024, 0.032, x], [0.176, 0.016, 0.014, 0.03, x], [0.18, 0, 0, 0.028, x]], 11, f, 0.012);
    t.use(SLOT.light, 0, 'plain', 0.7).prow([[-0.096, 0, 0.006, 0.011, x], [-0.09, 0.027, 0.01, 0.011, x], [-0.06, 0.04, 0.011, 0.011, x], [0.02, 0.0455, 0.011, 0.011, x], [0.11, 0.0495, 0.011, 0.011, x], [0.16, 0.036, 0.011, 0.011, x], [0.184, 0.014, 0.009, 0.011, x], [0.187, 0, 0.006, 0.011, x]], 10, f, 0.0);
  }

  // --- garments over the top
  const shell = over(TORSO, 0.02, 0.86, 1.46);
  const openCoat: Ring[] = [[0.775, 0.196, 0.156, -0.008], [0.82, 0.193, 0.15, -0.007], ...shell];
  t.use(SLOT.outer, PART.jacket, 'fabric', 0.92).loft(openCoat, 20, tails, 0.95, [0.3, Math.PI * 2 - 0.3]);
  if (fine) {
    // Inside of the coat, a collar that stands, and two chest pockets.
    t.loft([...openCoat].reverse().map((q): Ring => [q[0], q[1] - 0.007, q[2] - 0.007, q[3]]), 20, tails, 0.95, [0.3, Math.PI * 2 - 0.3]);
  }
  t.loft([[1.452, 0.108, 0.082, -0.02], [1.49, 0.077, 0.075, -0.02], [1.53, 0.075, 0.078, -0.014], [1.528, 0.068, 0.07, -0.014], [1.48, 0.068, 0.068, -0.02]], 14, (_x, y) => [2, 3, Math.min(0.5, Math.max(0, (y - 1.46) * 7))], 1, [0.55, Math.PI * 2 - 0.55]);
  for (const s of [-1, 1]) t.box(s * 0.092, 1.315, 0.13, 0.082, 0.082, 0.006, chest);
  t.use(SLOT.outer, PART.vest, 'fabric', 0.85).loft([[0.835, 0.206, 0.17, -0.007], [0.87, 0.194, 0.152, -0.006], ...over(TORSO, 0.019, 0.9, 1.44), [1.466, 0.108, 0.085, -0.018]], 20, tails, 0.95);
  t.use(SLOT.light, PART.vest, 'plain', 0.35);
  for (const y of [0.975, 1.175]) t.loft([[y - 0.026, 0.17 + 0.012, 0.117 + 0.022, 0], [y - 0.026, 0.186, 0.142, 0], [y + 0.026, 0.186, 0.142, 0.002], [y + 0.026, 0.17 + 0.012, 0.117 + 0.022, 0.002]], 20, torso, 0.95);
  for (const s of [-1, 1]) t.sheet(7, 2, false, (r, c) => {
    const y = 1.19 + r * 0.042;
    const i = TORSO.findIndex((q) => q[0] >= y);
    const [a, b] = [TORSO[Math.max(0, i - 1)], TORSO[Math.max(1, i)]];
    const k = Math.min(1, (y - a[0]) / (b[0] - a[0]));
    const x = s * (0.098 - r * 0.004) + (c - 0.5) * 0.042;
    const rx = lerp(a[1], b[1], k) + 0.026;
    return [x, y, lerp(a[3] ?? 0, b[3] ?? 0, k) + (lerp(a[2], b[2], k) + 0.026) * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2))];
  }, torso, true);
  t.use(SLOT.accent, PART.apron, 'fabric', 0.9).loft([[1.33, 0.182, 0.138, 0.002], [1.25, 0.19, 0.138, 0.005], [1.12, 0.176, 0.129, 0.005], [1.0, 0.18, 0.134, 0.0], [0.9, 0.192, 0.147, -0.004], [0.75, 0.196, 0.152, 0.0], [0.58, 0.2, 0.155, 0.004]], 14, (x, y) => (y > 0.9 ? torso(x, y, 0) : skirtSkin(x, y, 0)), 0.95, [-1.15, 1.15]);
  t.use(SLOT.bottom, PART.skirt, 'fabric', 0.92).loft([[0.47, 0.2, 0.172, 0.002], [0.474, 0.226, 0.196, 0.002], [0.56, 0.215, 0.182, 0], [0.68, 0.198, 0.16, -0.002], [0.8, 0.186, 0.14, -0.004], [0.9, 0.176, 0.13, -0.005], [0.99, 0.163, 0.114, -0.001]], 20, skirtSkin);

  // --- things people carry
  t.use(SLOT.accent, PART.tote, 'fabric', 0.95).loft([[0.72, 0.03, 0.12, -0.01, -0.25], [0.73, 0.045, 0.15, -0.01, -0.25], [0.85, 0.05, 0.16, -0.01, -0.25], [1.03, 0.028, 0.158, -0.01, -0.246], [1.035, 0.01, 0.15, -0.01, -0.246]], 12, only(BONE.pelvis), 0.7);
  for (const z of [-0.08, 0.06]) t.sheet(6, 2, false, (r, c) => [-0.246 + 0.075 * Math.sin((r / 5) * 1.5) + (c - 0.5) * 0.004, 1.02 + r * 0.088, z * (1 - r * 0.12) + (c - 0.5) * 0.02], (_x, y) => [0, 2, step(1, 1.3, y)], false);
  t.use(SLOT.accent, PART.backpack, 'fabric', 0.9).loft([[0.98, 0.0, 0.0, -0.18], [0.985, 0.1, 0.05, -0.18], [1.03, 0.135, 0.075, -0.185], [1.2, 0.14, 0.082, -0.188], [1.36, 0.125, 0.066, -0.178], [1.43, 0.08, 0.04, -0.168], [1.44, 0, 0, -0.165]], 14, chest, 0.75);
  for (const s of [-1, 1]) t.sheet(8, 2, false, (r, c) => {
    const a = lerp(-0.4, 2.9, r / 7);
    return [s * (0.108 + (c - 0.5) * 0.035), 1.3 + Math.sin(a) * 0.165 + (r > 5 ? -0.06 : 0), -0.004 - Math.cos(a) * 0.118 * -1];
  }, chest, s < 0);
  t.use(SLOT.accent, PART.tag, 'plain', 0.4).box(0.092, 1.342, 0.139, 0.062, 0.022, 0.006, chest);
  t.use(SLOT.dark, PART.tag, 'plain', 0.6).box(0.092, 1.343, 0.1425, 0.044, 0.006, 0.001, chest);
  t.use(SLOT.dark, PART.radio, 'plain', 0.45).box(-0.108, 1.36, 0.143, 0.046, 0.078, 0.028, chest).box(-0.122, 1.435, 0.14, 0.01, 0.085, 0.01, chest);
  // Left hand holds the tablet; right hand the phone, scanner or basket.
  t.use(SLOT.dark, PART.tablet, 'plain', 0.25).box(0.188 - 0.03, 0.79, 0.075, 0.016, 0.2, 0.27, only(BONE.handL)).use(SLOT.light, PART.tablet, 'plain', 0.2, 128).box(0.188 - 0.039, 0.79, 0.075, 0.002, 0.175, 0.24, only(BONE.handL));
  t.use(SLOT.dark, PART.phone, 'plain', 0.15).box(-0.188 + 0.03, 0.775, 0.02, 0.01, 0.145, 0.072, only(BONE.handR)).use(SLOT.light, PART.phone, 'plain', 0.2, 128).box(-0.188 + 0.0358, 0.777, 0.02, 0.001, 0.13, 0.064, only(BONE.handR));
  t.use(SLOT.dark, PART.scanner, 'plain', 0.4).box(-0.188, 0.765, 0.012, 0.03, 0.12, 0.036, only(BONE.handR)).use(SLOT.accent, PART.scanner, 'plain', 0.4).box(-0.188, 0.7, 0.05, 0.046, 0.06, 0.14, only(BONE.handR));
  t.use(SLOT.accent, PART.basket, 'plain', 0.5);
  const grip = only(BONE.handR);
  t.loft([[0.44, 0.0, 0.0, 0, -0.2], [0.445, 0.115, 0.175, 0, -0.2], [0.455, 0.125, 0.185, 0, -0.2], [0.63, 0.15, 0.215, 0, -0.2], [0.645, 0.158, 0.223, 0, -0.2], [0.645, 0.14, 0.206, 0, -0.2], [0.47, 0.115, 0.176, 0, -0.2], [0.468, 0, 0, 0, -0.2]], 16, grip, 0.45);
  for (const s of [-1, 1]) t.sheet(5, 5, true, (r, c) => {
    const a = (c / 5) * Math.PI * 2;
    const k = r / 4;
    return [-0.2 + Math.cos(a) * 0.006, 0.64 + k * 0.135 + (k < 1 ? 0 : 0.0), s * lerp(0.19, 0.045, k) + Math.sin(a) * 0.006];
  }, grip);
  return t.geometry();
}
