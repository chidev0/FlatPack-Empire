/** Everything somebody could take home, one function per kind, each drawn in its own frame: x right, z out of the front. */
import type { Furniture } from '../sim/furniture.ts';
import { Build, type Finish, finish, FLAG_LEAF } from './build.ts';
import { FLAGS } from './glsl.ts';
import { CLOTH, PAINT, WOOD } from './palette.ts';
import type { Prints, SignOptions } from './press.ts';

/** What a piece is drawn onto. Upstairs and downstairs have one each. */
export interface Easel {
  b: Build;
  prints: Prints;
  decals: Prints;
  glass: Build;
}
/** Moves the pen to a spot in the item's own frame: x right, z out of the front. */
export interface Pen {
  (x?: number, y?: number, z?: number, yaw?: number): Build;
  /** Something printed, standing up. Turn 0 faces the front. */
  sign: (id: string, x: number, y: number, z: number, w: number, turn?: number, look?: SignOptions, h?: number) => void;
  /** Something printed, lying down, readable from the front unless turned. */
  flat: (id: string, x: number, y: number, z: number, w: number, d: number, turn?: number, look?: SignOptions) => void;
  /** Something you can see through. */
  pane: (x?: number, y?: number, z?: number, yaw?: number) => Build;
  /** The same pen, put down somewhere else. */
  sub: (x: number, y: number, z: number, yaw?: number) => Pen;
}
export function penFor(on: Easel, x0: number, y0: number, z0: number, yaw0: number): Pen {
  const [c, s] = [Math.cos(yaw0), Math.sin(yaw0)];
  const at = (x: number, z: number): [number, number] => [x0 + x * c + z * s, z0 - x * s + z * c];
  const pen = ((x = 0, y = 0, z = 0, yaw = 0) => {
    const [wx, wz] = at(x, z);
    return on.b.at(wx, y0 + y, wz, yaw0 + yaw);
  }) as Pen;
  pen.sign = (id, x, y, z, w, turn = 0, look = {}, h) => {
    const [wx, wz] = at(x, z);
    on.prints.up(id, wx, y0 + y, wz, w, yaw0 + turn, look, h);
  };
  pen.flat = (id, x, y, z, w, d, turn = Math.PI, look = {}) => {
    const [wx, wz] = at(x, z);
    on.prints.flat(id, wx, y0 + y, wz, w, d, yaw0 + turn, look);
  };
  pen.pane = (x = 0, y = 0, z = 0, yaw = 0) => {
    const [wx, wz] = at(x, z);
    return on.glass.at(wx, y0 + y, wz, yaw0 + yaw);
  };
  pen.sub = (x, y, z, yaw = 0) => {
    const [wx, wz] = at(x, z);
    return penFor(on, wx, y0 + y, wz, yaw0 + yaw);
  };
  return pen;
}

export const LEAF = [finish(0x3f6b43, 'leaf', 0.55), finish(0x557f4b, 'leaf', 0.55), finish(0x2f5a45, 'leaf', 0.5), finish(0x7a9a5c, 'leaf', 0.6)];
export const BULB = finish(0xffd6a0, 'plain', 0.6, { glow: 5 });
export const SHADE_LIT = finish(0xffe2b8, 'fabric', 0.9, { glow: 1.5 });

export const rnd = (seed: number): (() => number) => {
  let k = (seed * 7919 + 17) >>> 0;
  return () => {
    k = (Math.imul(k, 1664525) + 1013904223) >>> 0;
    return k / 4294967296;
  };
};

// ---------------------------------------------------------------- plants

export function plant(pen: Pen, h: number, kind: number, seed: number, pot: Finish = [PAINT.pot, PAINT.terracotta, PAINT.potDark][seed % 3]): void {
  const r = rnd(seed + 3);
  const ph = Math.min(0.42, h * 0.27);
  const pr = Math.min(0.2, h * 0.14);
  const b = pen().flag(0).use(pot).lathe(0, 0, 0, [[0, 0], [pr * 0.78, 0], [pr * 0.8, 0.01], [pr, ph], [pr, ph], [pr * 0.88, ph], [pr * 0.86, ph - 0.03]], 16);
  b.use(PAINT.soil).cyl(0, ph - 0.05, 0, pr * 0.88, 0.02, 12);
  const leaf = LEAF[(kind + (seed % 2) * 3) % 4];
  if (kind === 0) {
    // Broad paddle leaves on long stems.
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4 + r();
      const stem = h * (0.36 + 0.5 * r());
      const lean = 0.05 + 0.16 * r();
      const [tx, tz] = [Math.sin(a) * lean * h, Math.cos(a) * lean * h];
      b.flag(FLAG_LEAF).use(LEAF[2]).rod([0, ph - 0.03, 0], [tx, stem, tz], 0.009, 0.006, 5);
      b.use(i % 3 ? leaf : LEAF[1]).leaf([tx, stem, tz], a, 0.55 - 0.5 * r(), h * 0.27, h * 0.17, 1.15, 5);
    }
  } else if (kind === 1) {
    // A little fig tree.
    const t = h * 0.62;
    b.use(WOOD.walnut).rod([0, ph - 0.03, 0], [0.02, t, 0.01], 0.018, 0.012, 7);
    for (let i = 0; i < 30; i++) {
      const a = i * 2.4;
      const y0 = t * 0.72 + (h - t * 0.72) * ((i % 10) / 10);
      b.flag(FLAG_LEAF).use(LEAF[(i + seed) % 3]).leaf([Math.sin(a) * 0.035, y0, Math.cos(a) * 0.035], a, 0.5 - 0.7 * r(), h * 0.17 * (0.75 + 0.5 * r()), h * 0.095, 0.9, 4);
    }
  } else {
    // Grassy, arching.
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4 + r();
      b.flag(FLAG_LEAF).use(LEAF[(i % 2) * 3]).leaf([Math.sin(a) * 0.05, ph - 0.03, Math.cos(a) * 0.05], a, 1.45 - 0.6 * r(), h * (0.55 + 0.3 * r()), 0.045, 1.7, 5);
    }
  }
  b.flag(0);
}

/** A trough of mixed green, for room dividers and the bistro edge. */
export function trough(pen: Pen, w: number, d: number, h: number, wood: Finish, seed: number): void {
  const r = rnd(seed);
  pen().use(wood).box(0, 0.05, 0, w, h - 0.05, d, 0.012).use(PAINT.onyx).box(0, 0, 0, w - 0.08, 0.05, d - 0.08).use(PAINT.soil).box(0, h - 0.01, 0, w - 0.08, 0.02, d - 0.08);
  for (let i = 0; i < w * 9; i++) {
    const x = -w / 2 + 0.12 + ((w - 0.24) * (i + r())) / (w * 9);
    const b = pen(x, h, (r() - 0.5) * (d - 0.2));
    for (let k = 0; k < 6; k++) b.flag(FLAG_LEAF).use(LEAF[Math.floor(r() * 4)]).leaf([0, 0, 0], k * 1.05 + r(), 1.35 - r() * 0.7, 0.22 + r() * 0.26, 0.05 + r() * 0.05, 1.1, 3);
  }
  pen().flag(0);
}

// ---------------------------------------------------------------- small things that make a room

export const books = (pen: Pen, x: number, y: number, z: number, n: number, seed: number): void => {
  const r = rnd(seed);
  const inks = [0x8c3f2e, 0x23506f, 0xe3d3b4, 0x214c43, 0xd9992b, 0xece2cc, 0x5b6670, 0xb5654a];
  let at = x;
  for (let i = 0; i < n; i++) {
    const w = 0.022 + r() * 0.022;
    pen().use(finish(inks[Math.floor(r() * 8)], 'plain', 0.75)).box(at + w / 2, y, z, w, 0.18 + r() * 0.07, 0.15, 0.002);
    at += w + 0.001;
  }
};
export const stack = (pen: Pen, x: number, y: number, z: number, n: number, seed: number): void => {
  const inks = [0xece2cc, 0x23506f, 0xb5654a, 0x214c43, 0xe5a024];
  for (let i = 0; i < n; i++) pen(x, y + i * 0.028, z, ((i * 37 + seed) % 9) * 0.05).use(finish(inks[(i + seed) % 5], 'plain', 0.7)).box(0, 0, 0, 0.24 - i * 0.015, 0.026, 0.17, 0.002);
};
export const vase = (pen: Pen, x: number, y: number, z: number, s: number, f: Finish, stems = 0): void => {
  pen(x, y, z).use(f).lathe(0, 0, 0, [[0, 0], [0.045 * s, 0], [0.075 * s, 0.05 * s], [0.07 * s, 0.13 * s], [0.028 * s, 0.2 * s], [0.032 * s, 0.24 * s]], 14);
  const b = pen(x, y, z);
  for (let i = 0; i < stems; i++) {
    const a = i * 2.4;
    b.use(WOOD.walnut).rod([0, 0.2 * s, 0], [Math.sin(a) * 0.07 * s, (0.46 + 0.05 * (i % 3)) * s, Math.cos(a) * 0.07 * s], 0.003, 0.002, 4);
    b.flag(FLAG_LEAF).use(i % 2 ? finish(0xe8d9b8, 'leaf', 0.9) : LEAF[1]).blob(Math.sin(a) * 0.07 * s, (0.48 + 0.05 * (i % 3)) * s, Math.cos(a) * 0.07 * s, 0.022 * s, 0.045 * s, 0.022 * s, 0.1, 6, i).flag(0);
  }
};
export const bowl = (pen: Pen, x: number, y: number, z: number, r: number, f: Finish): void => {
  pen(x, y, z).use(f).lathe(0, 0, 0, [[0, 0], [r * 0.45, 0], [r, r * 0.42], [r, r * 0.42], [r * 0.93, r * 0.42], [r * 0.4, 0.02], [0, 0.018]], 16);
};
export const mug = (pen: Pen, x: number, y: number, z: number, f: Finish): void => {
  pen(x, y, z).use(f).cyl(0, 0, 0, 0.038, 0.09, 12).use(finish(0x3b2415, 'plain', 0.3)).cyl(0, 0.078, 0, 0.033, 0.006, 10);
};
export const deskLamp = (pen: Pen, x: number, y: number, z: number, yaw: number, f: Finish, lit = true): void => {
  const b = pen(x, y, z, yaw).use(f).cyl(0, 0, 0, 0.085, 0.018, 18).rod([0, 0.01, 0], [0, 0.27, -0.07], 0.009).rod([0, 0.27, -0.07], [0, 0.43, 0.12], 0.009);
  b.lathe(0, 0.345, 0.15, [[0.075, 0], [0.075, 0], [0.05, 0.075], [0.018, 0.1], [0, 0.1]], 16);
  if (lit) b.flag(FLAGS.LAMP).use(BULB).cyl(0, 0.352, 0.15, 0.055, 0.01, 12).flag(0);
};
export const pillow = (pen: Pen, x: number, y: number, z: number, yaw: number, f: Finish, s = 0.44): void => {
  pen(x, y, z, yaw).use(f).cushion(0, 0, 0, s, s * 0.92, 0.11, 0.05, 0.045, 6);
};
// ---------------------------------------------------------------- furniture, one function per kind

export const legs = (b: Build, w: number, d: number, h: number, r: number, splay = 0.03): void => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.rod([sx * (w / 2 + splay), 0, sz * (d / 2 + splay)], [(sx * w) / 2, h, (sz * d) / 2], r * 0.72, r, 8);
};

export function chair(pen: Pen, wood: Finish, seat: Finish): void {
  const b = pen().use(wood);
  legs(b, 0.36, 0.36, 0.44, 0.017, 0.035);
  for (const sx of [-1, 1]) b.rod([sx * 0.18, 0.44, -0.18], [sx * 0.2, 0.84, -0.245], 0.015, 0.012, 8);
  b.box(0, 0.7, -0.232, 0.42, 0.13, 0.022, 0.01);
  b.use(seat).cushion(0, 0.435, 0, 0.44, 0.045, 0.42, 0.03, 0.006, 5);
}

export function sofa(pen: Pen, it: Furniture, f: Finish): void {
  const { w, d } = it;
  const wood = it.variant === 1 ? WOOD.oak : WOOD.birch;
  const b = pen().use(wood);
  legs(b, w - 0.3, d - 0.25, 0.15, 0.024, 0.02);
  b.box(0, 0.14, 0, w - 0.06, 0.07, d - 0.06, 0.012);
  const seat = (w - 0.38) / 3;
  b.use(f).cushion(0, 0.2, -d / 2 + 0.13, w - 0.1, 0.52, 0.22, 0.08, 0.015, 8);
  for (const s of [-1, 1]) b.cushion(s * (w / 2 - 0.1), 0.2, 0.02, 0.19, 0.42, d - 0.08, 0.075, 0.012, 7);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * seat;
    b.cushion(x, 0.22, 0.1, seat - 0.012, 0.21, d - 0.32, 0.06, 0.03, 8);
    b.cushion(x, 0.41, -d / 2 + 0.3, seat - 0.03, 0.36, 0.17, 0.07, 0.035, 7);
  }
  const accents = [CLOTH.amber, CLOTH.spruce, CLOTH.clay, CLOTH.cream];
  const v = it.variant ?? 0;
  pillow(pen, -w / 2 + 0.38, 0.42, 0.02, 0.35, accents[v % 4]);
  pillow(pen, w / 2 - 0.4, 0.42, 0.0, -0.4, accents[(v + 3) % 4]);
  pillow(pen, w / 2 - 0.68, 0.42, 0.05, -0.12, accents[(v + 1) % 4], 0.36);
  if (v !== 2) {
    // A throw over one arm, falling the way throws do.
    const c = pen().use(v === 0 ? CLOTH.cream : CLOTH.steel);
    c.box(-w / 2 + 0.1, 0.612, 0.16, 0.225, 0.02, 0.46, 0.008).box(-w / 2 - 0.006, 0.3, 0.16, 0.016, 0.32, 0.46, 0.006).box(-w / 2 + 0.206, 0.43, 0.16, 0.016, 0.19, 0.46, 0.006);
  }
}

export function armchair(pen: Pen, f: Finish, wood: Finish): void {
  const b = pen().use(wood);
  legs(b, 0.56, 0.5, 0.36, 0.02, 0.04);
  for (const s of [-1, 1]) {
    b.box(s * 0.36, 0.55, 0.03, 0.055, 0.03, 0.62, 0.012);
    b.rod([s * 0.35, 0.36, 0.26], [s * 0.36, 0.56, 0.28], 0.016).rod([s * 0.35, 0.36, -0.24], [s * 0.36, 0.56, -0.26], 0.016);
  }
  b.use(f).cushion(0, 0.3, 0.03, 0.62, 0.17, 0.62, 0.07, 0.035, 7).cushion(0, 0.44, -0.3, 0.62, 0.46, 0.17, 0.08, 0.03, 7);
}

export function table(b: Build, w: number, d: number, h: number, top: Finish, leg: Finish, round = false): void {
  if (round) {
    b.use(top).lathe(0, h - 0.035, 0, [[0, 0], [w / 2 - 0.03, 0], [w / 2, 0.02], [w / 2, 0.035], [w / 2, 0.035], [0, 0.035]], 32);
  } else b.use(top).box(0, h - 0.035, 0, w, 0.035, d, 0.01);
  b.use(leg);
  legs(b, w * (round ? 0.52 : 0.8), d * (round ? 0.52 : 0.72), h - 0.035, 0.022, 0.045);
}

/** Two round ones overlapping, or one long one. Either way, somebody's mug. */
export function coffeeTable(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  if (v === 0) {
    table(pen(-0.18), 0.86, 0.86, h, WOOD.oak, WOOD.oak, true);
    table(pen(0.4, 0, 0.14), 0.5, 0.5, h - 0.09, WOOD.birch, WOOD.oak, true);
    stack(pen, -0.3, h, 0.06, 3, 4);
    bowl(pen, 0.02, h, -0.12, 0.13, WOOD.walnut);
    mug(pen, 0.42, h - 0.09, 0.14, PAINT.pot);
    return;
  }
  table(pen(), w, d, h, WOOD.birch, PAINT.onyx);
  stack(pen, 0.28, h, 0, 4, 2);
  vase(pen, -0.3, h, 0, 1, PAINT.potDark, 5);
}

/** Open grid shelving. Some cells hold baskets, books or nothing. */
export function cubeShelf(pen: Pen, it: Furniture, wood: Finish, inside: Finish): void {
  const { w, d, h } = it;
  const cols = Math.max(2, Math.round(w / 0.38));
  const rows = Math.max(2, Math.round(h / 0.38));
  const b = pen().use(wood);
  const t = 0.03;
  b.box(0, 0, 0, w, t, d, 0.003).box(0, h - t, 0, w, t, d, 0.003);
  for (let i = 0; i <= cols; i++) b.box(-w / 2 + t / 2 + ((w - t) * i) / cols, t, 0, i % cols ? 0.018 : t, h - 2 * t, d, 0.003);
  for (let j = 1; j < rows; j++) b.box(0, (h * j) / rows - 0.009, 0, w - t, 0.018, d - 0.004, 0.003);
  b.use(inside).box(0, t, -d / 2 + 0.008, w - 0.04, h - 2 * t, 0.01, 0.001);
  const r = rnd(Math.round(it.x * 31 + it.z * 17));
  const [cw, ch] = [(w - t) / cols, h / rows];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = -w / 2 + t / 2 + cw * (i + 0.5);
      const y = ch * j + 0.02;
      const k = r();
      if (k < 0.3) books(pen, x - cw * 0.42, y, 0.02, 4 + Math.floor(r() * 6), Math.floor(r() * 99));
      else if (k < 0.52) pen().use([CLOTH.linen, CLOTH.grey, CLOTH.sage, CLOTH.clay][Math.floor(r() * 4)]).box(x, y, 0.01, cw * 0.84, ch * 0.74, d * 0.86, 0.02).use(PAINT.onyx).box(x, y + ch * 0.45, d * 0.44 + 0.012, 0.09, 0.02, 0.006, 0.003);
      else if (k < 0.64) vase(pen, x, y, 0.03, 0.95, [PAINT.pot, PAINT.terracotta, PAINT.potDark][Math.floor(r() * 3)], 3);
      else if (k < 0.74) stack(pen, x, y, 0.02, 3 + Math.floor(r() * 3), Math.floor(r() * 9));
      else if (k < 0.82) bowl(pen, x, y, 0.02, 0.11, [PAINT.stone, PAINT.spruce, WOOD.oak][Math.floor(r() * 3)]);
    }
  }
}

export function ladderShelf(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(PAINT.onyx);
  for (const s of [-1, 1]) {
    b.rod([s * (w / 2 - 0.02), 0, d / 2], [s * (w / 2 - 0.02), h, -d / 2 + 0.06], 0.013).rod([s * (w / 2 - 0.02), 0, -d / 2 + 0.02], [s * (w / 2 - 0.02), h, -d / 2 + 0.03], 0.013);
  }
  for (let j = 0; j < 5; j++) {
    const y = 0.14 + j * 0.44;
    const deep = d * (1 - j * 0.13);
    pen().use(it.variant ? WOOD.oak : WOOD.birch).box(0, y, -d / 2 + deep / 2 + 0.01, w - 0.03, 0.026, deep, 0.006);
    const z = -d / 2 + deep / 2 + 0.01;
    if (j === 0) stack(pen, -0.2, y + 0.026, z, 4, 2);
    if (j === 1) books(pen, -0.4, y + 0.026, z, 11, 5);
    if (j === 2) {
      vase(pen, 0.26, y + 0.026, z, 1, PAINT.terracotta, 4);
      bowl(pen, -0.2, y + 0.026, z, 0.12, PAINT.stone);
    }
    if (j === 3) books(pen, -0.05, y + 0.026, z, 9, 8);
    if (j === 4) plantlet(pen, -0.2, y + 0.026, z);
  }
}
export const plantlet = (pen: Pen, x: number, y: number, z: number): void => {
  const b = pen(x, y, z).use(PAINT.pot).cyl(0, 0, 0, 0.05, 0.09, 12, 0.062).flag(FLAG_LEAF);
  for (let i = 0; i < 12; i++) b.use(LEAF[i % 4]).leaf([0, 0.08, 0], i * 2.4, 1.1 - (i % 4) * 0.35, 0.2 + (i % 3) * 0.05, 0.05, 1.8, 4);
  b.flag(0);
};

export function wardrobe(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const oak = it.variant ? WOOD.birch : WOOD.oak;
  const b = pen().use(PAINT.onyx).box(0, 0, -0.01, w, h, d - 0.03, 0.006);
  b.use(oak).box(-w / 4 - 0.01, 0.05, d / 2 - 0.022, w / 2 - 0.01, h - 0.1, 0.022, 0.004);
  if (it.variant) b.use(PAINT.mirror).box(w / 4, 0.05, d / 2 - 0.03, w / 2 - 0.02, h - 0.1, 0.014, 0.003);
  else {
    // Left half open to show coats and shelves.
    b.use(finish(0x17191b, 'plain', 0.9)).box(w / 4, 0.05, d / 2 - 0.034, w / 2 - 0.05, h - 0.1, 0.012, 0.002);
    b.use(PAINT.steel).rod([0.05, 1.86, d / 2 - 0.02], [w / 2 - 0.05, 1.86, d / 2 - 0.02], 0.012);
    [CLOTH.sage, CLOTH.linen, CLOTH.clay, CLOTH.steel, CLOTH.grey].forEach((f, i) => b.use(f).cushion(0.17 + i * 0.13, 0.92 + (i % 2) * 0.12, d / 2 - 0.03, 0.09, 0.86 - (i % 2) * 0.12, 0.12, 0.04, 0.01, 4));
    b.use(oak).box(w / 4, 0.5, d / 2 - 0.03, w / 2 - 0.05, 0.022, 0.1, 0.003);
  }
  b.use(PAINT.brass).box(-0.06, 0.95, d / 2 - 0.004, 0.014, 0.3, 0.018, 0.004);
}

export function bed(pen: Pen, it: Furniture): void {
  const { w, d, variant: v } = it;
  const wood = v === 0 ? WOOD.oak : WOOD.birch;
  const b = pen().use(wood).box(0, 0.12, 0, w, 0.18, d, 0.02).box(0, 0.12, -d / 2 + 0.04, w + 0.06, v === 2 ? 0.6 : 0.86, 0.06, 0.02);
  legs(b, w - 0.24, d - 0.24, 0.13, 0.03, 0.01);
  const [sheet, cover, fold] = [[CLOTH.cream, CLOTH.sage, CLOTH.linen], [CLOTH.cream, CLOTH.clay, CLOTH.cream], [CLOTH.linen, CLOTH.steel, CLOTH.cream]][v % 3];
  if (v === 2) {
    // Somebody sat on the edge of this one, then got up. It has never been straightened: the crew voted.
    b.use(sheet).cushion(0, 0.28, 0.04, w - 0.06, 0.2, d - 0.14, 0.07, -0.05, 10);
    pen(0.12, 0.4, 0.42, 0.09).use(cover).cushion(0, 0, 0, w - 0.08, 0.13, d - 1, 0.06, 0.045, 10);
    pen(-0.3, 0.46, -0.05, 0.62).use(fold).cushion(0, 0, 0, 0.8, 0.12, 0.36, 0.055, 0.03, 8);
    pen(-0.2, 0.44, -d / 2 + 0.36, 0.22).use(CLOTH.cream).cushion(0, 0, 0, 0.66, 0.16, 0.42, 0.08, -0.03, 8);
    pen(0.4, 0.47, -d / 2 + 0.28, -0.5).use(CLOTH.amber).cushion(0, 0, 0, 0.42, 0.15, 0.36, 0.07, 0.04, 6);
    return;
  }
  b.use(sheet).cushion(0, 0.28, 0.04, w - 0.06, 0.2, d - 0.14, 0.07, 0.01, 8);
  b.use(cover).cushion(0, 0.36, 0.34, w + 0.04, 0.17, d - 0.68, 0.075, 0.03, 10);
  b.use(fold).cushion(0, 0.42, -0.22, w + 0.045, 0.125, 0.42, 0.055, 0.02, 9);
  for (const s of [-1, 1]) {
    pen(s * w * 0.235, 0.44, -d / 2 + 0.3, s * 0.05).use(CLOTH.cream).cushion(0, 0, 0, w * 0.38, 0.17, 0.44, 0.08, 0.05, 7);
    pen(s * w * 0.225, 0.55, -d / 2 + 0.34, s * -0.08).use(CLOTH.linen).cushion(0, 0, 0, w * 0.29, 0.16, 0.36, 0.07, 0.05, 6);
  }
  pen(0.32 * (w / 1.8), 0.5, 0.72, 0.2).use(v ? CLOTH.spruce : CLOTH.amber).box(0, 0, 0, 0.9, 0.035, 0.46, 0.014);
}

export function sideboard(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const wood = [WOOD.birch, WOOD.oak, WOOD.walnut][(it.variant ?? 0) % 3];
  const b = pen().use(wood);
  legs(b, w - 0.24, d - 0.14, 0.2, 0.02, 0.02);
  b.box(0, 0.19, 0, w, h - 0.19, d, 0.01);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * (w / 3);
    b.use(i === 1 ? PAINT.cream : wood).box(x, 0.215, d / 2, w / 3 - 0.02, h - 0.25, 0.014, 0.003);
    b.use(PAINT.onyx).box(x + (i === 1 ? 0 : i ? -1 : 1) * (w / 6 - 0.07), h - 0.2, d / 2 + 0.012, 0.014, 0.1, 0.012, 0.003);
  }
  deskLamp(pen, -w / 2 + 0.28, h, 0, 0.4, [PAINT.onyx, PAINT.amber, PAINT.spruce][(it.variant ?? 0) % 3]);
  vase(pen, w / 2 - 0.34, h, 0.02, 1.35, PAINT.stone, 6);
  stack(pen, 0.12, h, 0.02, 3, it.variant ?? 0);
  bowl(pen, 0.42, h, 0.04, 0.1, PAINT.terracotta);
}

export function officeDesk(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  const b = pen();
  const wood = v % 2 ? WOOD.oak : WOOD.birch;
  table(b, w, d, h, wood, PAINT.onyx);
  b.use(PAINT.onyx).box(0, h - 0.1, -d / 2 + 0.06, w - 0.2, 0.06, 0.02, 0.004);
  b.use(wood).box(w / 2 - 0.26, 0.24, 0, 0.38, h - 0.3, d - 0.12, 0.006).use([PAINT.cream, PAINT.amber, PAINT.sage, PAINT.blue, PAINT.cream][v % 5]);
  for (let i = 0; i < 3; i++) b.box(w / 2 - 0.26, 0.26 + i * 0.145, d / 2 - 0.055, 0.35, 0.13, 0.012, 0.003);
  // Screen faces whoever sits here, so its back faces the visitor.
  pen(-0.12, h, -0.12).use(PAINT.onyx).box(0, 0, 0, 0.22, 0.012, 0.16, 0.004).box(0, 0.01, -0.03, 0.04, 0.14, 0.02, 0.004).box(0, 0.12, 0, 0.62, 0.36, 0.022, 0.006);
  pen.sign('screen', -0.12, h + 0.135, -0.12 + 0.0125, 0.59, 0, { glow: 1.1, rough: 0.2 }, 0.33);
  pen(-0.12, h, 0.14).use(PAINT.cream).box(0, 0, 0, 0.42, 0.016, 0.13, 0.004);
  deskLamp(pen, -w / 2 + 0.16, h, -0.1, 0.8, [PAINT.amber, PAINT.onyx, PAINT.spruce, PAINT.red, PAINT.brass][v % 5]);
  mug(pen, 0.3, h, 0.1, PAINT.spruce);
  if (v === 0) {
    // Staged as if someone just got up: a crossword, half done.
    pen.flat('crossword', 0.12, h + 0.004, 0.2, 0.21, 0.21, Math.PI + 0.16, { rough: 0.8 });
    pen(0.25, h + 0.006, 0.25, 0.9).use(PAINT.amber).rod([-0.07, 0.004, 0], [0.07, 0.004, 0], 0.004, 0.004, 6);
  } else if (v === 4) {
    // The manager's own. The pile on the left is Tuesday.
    for (let i = 0; i < 3; i++) stack(pen, 0.42 + i * 0.13, h, -0.16 + (i % 2) * 0.2, 5 - i, i * 3);
    pen(-0.56, h, 0.2, 0.3).use(PAINT.cream).box(0, 0, 0, 0.21, 0.018, 0.3, 0.002).box(0.014, 0.018, 0.01, 0.21, 0.004, 0.3, 0.001);
    mug(pen, 0.16, h, 0.22, PAINT.white);
    mug(pen, 0.07, h, 0.05, PAINT.amber);
    wren(pen, 0.24, h, -0.3, 2.6, 1);
  } else {
    stack(pen, 0.5, h, -0.1, 7, 3);
    stack(pen, 0.48, h, 0.16, 4, 1);
    if (v === 2) plantlet(pen, 0.2, h, -0.24);
  }
}

export function officeChair(pen: Pen): void {
  const b = pen().use(PAINT.onyx);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.rod([0, 0.09, 0], [Math.sin(a) * 0.27, 0.05, Math.cos(a) * 0.27], 0.017, 0.013, 6).cyl(Math.sin(a) * 0.27, 0, Math.cos(a) * 0.27, 0.026, 0.05, 8);
  }
  b.use(PAINT.steel).rod([0, 0.08, 0], [0, 0.42, 0], 0.024);
  b.use(CLOTH.spruce).cushion(0, 0.41, 0, 0.5, 0.09, 0.48, 0.04, 0.02, 6).cushion(0, 0.58, -0.23, 0.46, 0.46, 0.07, 0.035, 0.02, 6);
  b.use(PAINT.onyx).box(0, 0.42, -0.26, 0.05, 0.36, 0.02, 0.005);
}

export function mirrorStand(pen: Pen, it: Furniture): void {
  const { w, h } = it;
  const wood = it.variant ? WOOD.oak : WOOD.birch;
  const b = pen().use(wood);
  const [iw, t] = [w - 0.12, 0.045];
  b.box(0, 0.06, 0, iw, t, 0.04, 0.006).box(0, h - t, 0, iw, t, 0.04, 0.006).box(-iw / 2 + t / 2, 0.06, 0, t, h - 0.06, 0.04, 0.006).box(iw / 2 - t / 2, 0.06, 0, t, h - 0.06, 0.04, 0.006);
  for (const s of [-1, 1]) b.box(s * (iw / 2 - 0.02), 0, -0.05, 0.05, 0.06, 0.34, 0.008);
  b.use(PAINT.mirror).box(0, 0.1, 0.004, iw - 0.08, h - 0.15, 0.012, 0.002);
  b.use(finish(0x8d6b47, 'wood', 0.8)).box(0, 0.09, -0.016, iw - 0.05, h - 0.12, 0.01, 0.002);
}

export function floorLamp(pen: Pen, it: Furniture): void {
  const f = it.variant ? PAINT.brass : PAINT.onyx;
  const b = pen().use(f).cyl(0, 0, 0, 0.15, 0.022, 24).rod([0, 0.02, 0], [0, 1.44, 0], 0.011);
  b.flag(FLAGS.LAMP).use(SHADE_LIT).lathe(0, 1.32, 0, [[0.2, 0], [0.2, 0], [0.135, 0.28], [0.135, 0.28], [0.13, 0.28], [0.193, 0]], 24).flag(0);
}

export function diningSet(pen: Pen, it: Furniture): void {
  const wood = it.variant ? WOOD.oak : WOOD.birch;
  table(pen(), 2, 0.95, 0.75, wood, wood);
  const seat = it.variant ? CLOTH.amber : CLOTH.spruce;
  for (const s of [-1, 1]) {
    for (const x of [-0.6, 0, 0.6]) {
      const a = s > 0 ? Math.PI : 0;
      const off = ((x * 7 + s * 3) % 1) * 0.12;
      const p = pen.sub(x, 0, s * 0.78, a + off);
      chair(p, wood, seat);
    }
    for (const x of [-0.6, 0, 0.6]) {
      pen(x, 0.75, s * 0.3).use(CLOTH.linen).box(0, 0, 0, 0.4, 0.004, 0.28, 0.001).use(PAINT.white).lathe(0, 0.004, 0, [[0, 0], [0.09, 0], [0.13, 0.014], [0.125, 0.016], [0.08, 0.006], [0, 0.006]], 20);
      pen(x + 0.19, 0.75, s * 0.16).use(finish(0xbcd4d2, 'plain', 0.12)).cyl(0, 0, 0, 0.032, 0.11, 12, 0.036);
    }
  }
  vase(pen, 0, 0.75, 0, 1.5, it.variant ? PAINT.spruce : PAINT.terracotta, 9);
}


export function sofaCorner(pen: Pen, it: Furniture): void {
  const f = it.variant === 1 ? CLOTH.steel : CLOTH.grey;
  const [w, d] = [it.w, it.d];
  const b = pen().use(WOOD.birch).box(0, 0.12, -d / 2 + 0.5, w - 0.06, 0.07, 0.92, 0.012).box(-w / 2 + 0.5, 0.12, 0.25, 0.92, 0.07, d - 0.56, 0.012);
  b.use(f).cushion(0, 0.18, -d / 2 + 0.12, w, 0.54, 0.22, 0.08, 0.015, 8).cushion(-w / 2 + 0.12, 0.18, 0.05, 0.22, 0.54, d - 0.12, 0.08, 0.015, 8);
  for (let i = 0; i < 3; i++) b.cushion(-w / 2 + 0.6 + i * 0.86, 0.2, -d / 2 + 0.6, 0.84, 0.21, 0.76, 0.06, 0.03, 8);
  b.cushion(-w / 2 + 0.6, 0.2, 0.5, 0.78, 0.21, d - 1.12, 0.06, 0.03, 8);
  b.cushion(w / 2 - 0.1, 0.18, -d / 2 + 0.52, 0.19, 0.4, 0.96, 0.07, 0.012, 6);
  pillow(pen, 0.2, 0.41, -d / 2 + 0.36, 0.1, CLOTH.amber);
  pillow(pen, 0.72, 0.41, -d / 2 + 0.4, -0.3, CLOTH.cream);
  pillow(pen, -w / 2 + 0.36, 0.41, 0.6, 1.4, CLOTH.clay);
}

/** The bird itself, turned from an offcut of birch. Its tail is the little key. */
export function wren(pen: Pen, x: number, y: number, z: number, yaw: number, s: number, f: Finish = WOOD.birch): void {
  const b = pen(x, y, z, yaw).hold(5).use(f).blob(0, 0.062 * s, 0, 0.034 * s, 0.032 * s, 0.05 * s, 0.03, 12).blob(0, 0.094 * s, 0.032 * s, 0.024 * s, 0.022 * s, 0.026 * s, 0.02, 10).hold();
  b.use(PAINT.amber).rod([0, 0.094 * s, 0.052 * s], [0, 0.09 * s, 0.084 * s], 0.0055 * s, 0.001 * s, 6);
  b.use(PAINT.graphite).rod([0, 0.07 * s, -0.036 * s], [0, 0.135 * s, -0.072 * s], 0.0062 * s, 0.0062 * s, 6, true).rod([0, 0.135 * s, -0.072 * s], [0, 0.148 * s, -0.046 * s], 0.0062 * s, 0.0062 * s, 6, true);
  for (const q of [-1, 1]) b.rod([q * 0.012 * s, 0, 0.004 * s], [q * 0.012 * s, 0.036 * s, 0], 0.0026 * s, 0.0026 * s, 5).box(q * 0.012 * s, 0, 0.01 * s, 0.012 * s, 0.003 * s, 0.024 * s, 0.001).blob(q * 0.0205 * s, 0.1 * s, 0.043 * s, 0.0036 * s, 0.0036 * s, 0.0036 * s, 0, 6);
}

/** Framed print on whatever is behind the pen. */
export function framed(pen: Pen, id: string, w: number, wood: Finish = WOOD.birch, aspect = 1.4): void {
  const h = w * aspect;
  const b = pen().use(wood);
  b.box(0, 0, 0.012, w + 0.05, 0.025, 0.026, 0.003).box(0, h + 0.025, 0.012, w + 0.05, 0.025, 0.026, 0.003);
  b.box(-w / 2 - 0.0125, 0.02, 0.012, 0.025, h + 0.01, 0.026, 0.003).box(w / 2 + 0.0125, 0.02, 0.012, 0.025, h + 0.01, 0.026, 0.003);
  pen.sign(id, 0, 0.025, 0.014, w, 0, { rough: 0.5 }, h);
}
/** The slim price stand by every room set. */
export function totem(pen: Pen, sku: string): void {
  pen().use(PAINT.graphite).box(0, 0, 0, 0.3, 0.02, 0.22, 0.004).use(WOOD.birch).box(0, 0.02, 0, 0.035, 0.94, 0.03, 0.004).use(PAINT.graphite).box(0, 0.94, 0.012, 0.42, 0.28, 0.022, 0.006);
  pen.sign(`price-${sku}`, 0, 0.955, 0.0245, 0.39, 0, { rough: 0.7 });
}
export function rug(pen: Pen, w: number, d: number, f: Finish, round = false, edge: Finish = CLOTH.linen): void {
  const b = pen();
  if (round) b.use(f).lathe(0, 0, 0, [[w / 2, 0], [w / 2, 0.01], [w / 2 - 0.02, 0.018], [0, 0.018]], 48);
  else {
    b.use(f).box(0, 0, 0, w, 0.016, d, 0.006).use(edge);
    for (const s of [-1, 1]) b.box((s * (w - 0.3)) / 2, 0.001, 0, 0.09, 0.0165, d - 0.02, 0.002).box((s * (w - 0.62)) / 2, 0.001, 0, 0.03, 0.0165, d - 0.02, 0.002);
  }
}
