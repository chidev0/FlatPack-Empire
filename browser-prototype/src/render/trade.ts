/** The working half of the furniture: what goods stand on, what food is served from, and where the crew keep their coats. */
import type { Furniture } from '../sim/furniture.ts';
import { RACKS } from '../sim/layout.ts';
import { Build, type Finish, finish, FLAG_LEAF } from './build.ts';
import { FLAGS } from './glsl.ts';
import { CLOTH, PAINT, WOOD } from './palette.ts';
import { bowl, chair, deskLamp, framed, LEAF, legs, mug, type Pen, plant, plantlet, rnd, SHADE_LIT, stack, table, vase } from './pieces.ts';
import { indoorBirch } from './trees.ts';

const CARTON: readonly Finish[] = [finish(0xb98f60, 'card', 0.95), finish(0xc39a6b, 'card', 0.95), finish(0xa98258, 'card', 0.95)];
const BREAD = finish(0xb06a34, 'boucle', 0.85);
const CAKE = finish(0xe2c48b, 'boucle', 0.88);
const PANE = finish(0xdff0ee, 'plain', 0.1, { glow: 0.3 });
const WARM_STRIP = finish(0xffe1b0, 'plain', 0.6, { glow: 3 });

export function bistroTable(pen: Pen, it: Furniture): void {
  const b = pen();
  b.use(PAINT.onyx).cyl(0, 0, 0, 0.24, 0.02, 24).rod([0, 0.02, 0], [0, 0.72, 0], 0.028);
  b.use([WOOD.birch, WOOD.oak, WOOD.birch][(it.variant ?? 0) % 3]).lathe(0, 0.72, 0, [[0, 0], [0.42, 0], [0.45, 0.018], [0.45, 0.034], [0.45, 0.034], [0, 0.034]], 32);
  const y = 0.754;
  if (it.variant !== 1) vase(pen, 0.02, y, 0.03, 0.62, PAINT.stone, 3);
  pen(0.2, y, -0.14, 0.4).use(PAINT.white).lathe(0, 0, 0, [[0, 0], [0.07, 0], [0.115, 0.014], [0.11, 0.016], [0.06, 0.006], [0, 0.006]], 20).use(finish(0xb9743a, 'boucle', 0.8)).blob(0, 0.03, 0, 0.045, 0.028, 0.045, 0.2, 8, 3);
  mug(pen, -0.2, y, 0.14, PAINT.white);
}


/** Island shelving in the market hall: small goods, colour-blocked. */
export function gondola(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(WOOD.ply).box(0, 0, 0, w, 0.12, d, 0.008).box(0, 0.12, 0, 0.03, h - 0.12, d - 0.3, 0.004);
  for (const s of [-1, 1]) b.box(s * (w / 2 - 0.02), 0.12, 0, 0.035, h - 0.12, d - 0.16, 0.004);
  const r = rnd(Math.round(it.x * 13 + it.z * 7));
  const v = it.variant ?? 0;
  const goods: readonly Finish[] = [
    [CLOTH.clay, CLOTH.amber, CLOTH.linen, CLOTH.sage, CLOTH.steel],
    [PAINT.terracotta, PAINT.stone, PAINT.spruce, PAINT.pot, PAINT.potDark],
    [finish(0xe7d8bd, 'plain', 0.6), finish(0xb5654a, 'plain', 0.6), finish(0x3a5b52, 'plain', 0.6), finish(0xd99b2f, 'plain', 0.6), finish(0x46617a, 'plain', 0.6)],
  ][v];
  for (const face of [0, Math.PI]) {
    for (let j = 0; j < 3; j++) {
      const y = 0.12 + j * 0.4;
      const deep = 0.5 - j * 0.07;
      if (j) pen(0, y, 0, face).use(WOOD.ply).box(0, -0.022, deep / 2, w - 0.06, 0.022, deep, 0.004);
      const step = v === 0 ? 0.38 : v === 1 ? 0.23 : 0.2;
      for (let x = -w / 2 + 0.24, i = 0; x < w / 2 - 0.16; x += step, i++) {
        const f = goods[(Math.floor(i / 2.5) + j) % 5];
        if (r() < 0.06) continue;
        const s = face ? -1 : 1;
        const p = pen.sub(s * x, y, (s * deep) / 2, face);
        if (v === 0) for (let k = 0; k < 3; k++) p(0, k * 0.075, 0, (r() - 0.5) * 0.08).use(f).cushion(0, 0, 0, 0.33, 0.08, 0.3, 0.03, 0.01, 4);
        else if (v === 1) vase(p, 0, 0, (r() - 0.5) * 0.12, 0.9 + r() * 0.5, f, j === 2 ? 3 : 0);
        else for (let k = 0; k < 2; k++) p(0, 0, 0.1 - k * 0.17).use(f).cyl(0, 0, 0, 0.045, 0.14 + r() * 0.05, 12).use(WOOD.birch).cyl(0, 0.15, 0, 0.046, 0.015, 12);
      }
    }
  }
  if (v === 1) for (const x of [-1, 0, 1]) plantlet(pen, x, h, 0);
}


export function carton(b: Build, x: number, y: number, z: number, w: number, h: number, d: number, k: number): void {
  b.use(CARTON[k % 3]).box(x, y, z, w, h, d, 0.006).use(finish(0xd6b585, 'plain', 0.35)).box(x, y + h, z, w + 0.002, 0.0015, 0.05, 0.0005);
}
export function pallet(b: Build, x: number, y: number, z: number, w = 1.2, d = 1): void {
  b.use(finish(0xb7905f, 'wood', 0.85));
  for (const dz of [-1, 0, 1]) b.box(x, y, z + dz * (d / 2 - 0.05), w, 0.022, 0.1, 0.003);
  for (const dz of [-1, 0, 1]) for (const dx of [-1, 0, 1]) b.box(x + dx * (w / 2 - 0.07), y + 0.022, z + dz * (d / 2 - 0.05), 0.12, 0.075, 0.1, 0.003);
  for (let i = 0; i < 7; i++) b.box(x - w / 2 + 0.05 + (i * (w - 0.1)) / 6, y + 0.097, z, 0.1, 0.022, d, 0.003);
}

export function palletStack(pen: Pen, it: Furniture): void {
  const b = pen();
  pallet(b, 0, 0, 0);
  const r = rnd(Math.round(it.x * 11 + it.z * 29));
  if (it.variant === 3) {
    // Returns: nothing the same size, nothing quite square.
    let y = 0.12;
    for (let k = 0; k < 5 && y < it.h; k++) {
      const h = 0.18 + r() * 0.22;
      const c = pen((r() - 0.5) * 0.2, 0, (r() - 0.5) * 0.16, (r() - 0.5) * 0.4);
      carton(c, 0, y, 0, 0.6 + r() * 0.4, h, 0.5 + r() * 0.3, k);
      y += h;
    }
    return;
  }
  const rows = Math.round((it.h - 0.12) / 0.3);
  for (let j = 0; j < rows; j++) for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) if (j < rows - 1 || r() > 0.25) carton(b, -0.29 + i * 0.58, 0.12 + j * 0.3, -0.24 + k * 0.48, 0.56 - r() * 0.02, 0.295, 0.46, Math.floor(r() * 3));
  if (it.variant === 0) b.use(finish(0xe5a024, 'plain', 0.5)).box(0, 0.12, 0, 1.17, 0.012 + rows * 0.3 - 0.3, 0.025, 0.002);
}


export function returnsShelf(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(PAINT.graphite);
  for (let i = 0; i <= 4; i++) for (const s of [-1, 1]) b.box(-w / 2 + 0.03 + (i * (w - 0.06)) / 4, 0, s * (d / 2 - 0.03), 0.05, h, 0.05, 0.004);
  const r = rnd(Math.round(it.x * 5 + it.z * 3));
  for (let j = 0; j < 4; j++) {
    const y = 0.1 + j * 0.56;
    pen().use(WOOD.ply).box(0, y, 0, w, 0.028, d - 0.02, 0.004);
    if (j === 3) continue;
    for (let x = -w / 2 + 0.36; x < w / 2 - 0.2; x += 0.62 + r() * 0.2) {
      const k = r();
      if (k < 0.62) carton(pen(x, 0, 0, (r() - 0.5) * 0.3), 0, y + 0.028, 0, 0.36 + r() * 0.2, 0.2 + r() * 0.24, 0.34 + r() * 0.14, Math.floor(k * 9));
      else if (k < 0.76) deskLamp(pen, x, y + 0.028, 0, r() * 3, PAINT.onyx, false);
      else if (k < 0.9) pen(x, y + 0.028, 0, r()).use(CLOTH.clay).cushion(0, 0, 0, 0.4, 0.3, 0.34, 0.08, 0.05, 5);
    }
  }
}


export function lockers(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const n = 9;
  const b = pen().use(PAINT.graphite).box(0, 0, -0.01, w, h, d - 0.03, 0.006);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w / n) * (i + 0.5);
    const f = [PAINT.spruce, PAINT.deep, PAINT.spruce, PAINT.amber, PAINT.deep, PAINT.spruce, PAINT.deep, PAINT.spruce, PAINT.deep][i];
    // Number four has been kicked. Twice.
    const dent = i === 3 ? 0.012 : 0;
    b.use(f).box(x, 0.06, d / 2 - 0.022 - dent, w / n - 0.018, h - 0.1, 0.02, 0.004);
    b.use(PAINT.onyx);
    for (let k = 0; k < 3; k++) b.box(x, h - 0.24 - k * 0.035, d / 2 - 0.009 - dent, 0.2, 0.012, 0.004, 0.001);
    b.use(PAINT.steel).box(x + w / n / 2 - 0.05, 1, d / 2 - 0.004 - dent, 0.014, 0.1, 0.014, 0.003);
  }
  carton(pen(-1.1, 0, 0, 0.1), 0, h, 0, 0.5, 0.24, 0.4, 1);
  pen(0.8, h, 0.02, 0.4).use(PAINT.amber).lathe(0, 0, 0, [[0.14, 0], [0.13, 0.02], [0.12, 0.09], [0.06, 0.15], [0, 0.16]], 14);
}


export function kitchenette(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(PAINT.spruce).box(0, 0.08, 0, w, h - 0.12, d - 0.03, 0.008).use(PAINT.onyx).box(0, 0, -0.04, w - 0.05, 0.08, d - 0.12, 0.003).use(WOOD.birch).box(0, h - 0.04, 0, w + 0.02, 0.04, d + 0.01, 0.008);
  for (let i = 0; i < 4; i++) b.use(PAINT.spruce).box(-w / 2 + (w / 4) * (i + 0.5), 0.1, d / 2 - 0.014, w / 4 - 0.014, h - 0.17, 0.018, 0.004).use(PAINT.brass).box(-w / 2 + (w / 4) * (i + 0.5), h - 0.13, d / 2 + 0.004, 0.12, 0.012, 0.014, 0.004);
  b.use(PAINT.steel).box(-0.5, h - 0.006, 0, 0.5, 0.008, 0.38, 0.003).rod([-0.5, h, -0.2], [-0.5, h + 0.26, -0.2], 0.012).rod([-0.5, h + 0.26, -0.2], [-0.5, h + 0.22, -0.04], 0.01);
  // The kettle: third repair, tape and all.
  b.use(PAINT.steel).lathe(0.4, h, 0, [[0, 0], [0.1, 0], [0.105, 0.02], [0.085, 0.16], [0.05, 0.2], [0, 0.205]], 18).use(PAINT.amber).lathe(0.4, h + 0.075, 0, [[0.101, 0], [0.101, 0], [0.097, 0.035], [0.097, 0.035]], 18).use(PAINT.onyx).rod([0.49, h + 0.05, 0], [0.5, h + 0.16, 0], 0.011).rod([0.5, h + 0.16, 0], [0.44, h + 0.19, 0], 0.011);
  for (let i = 0; i < 5; i++) mug(pen, 0.72 + (i % 3) * 0.11, h, -0.08 + Math.floor(i / 3) * 0.13, [PAINT.white, PAINT.amber, PAINT.spruce, PAINT.terracotta, PAINT.blue][i]);
}


export function staffTable(pen: Pen, it: Furniture): void {
  table(pen(), 1.5, 0.8, it.h, WOOD.oak, PAINT.onyx);
  for (const [x, z, a] of [[-0.42, 0.58, Math.PI], [0.42, 0.58, Math.PI], [-0.42, -0.58, 0], [0.42, -0.58, 0.3]] as const) {
    const p = pen.sub(x, 0, z, a);
    chair(p, WOOD.birch, x > 0 ? CLOTH.steel : CLOTH.clay);
  }
  mug(pen, -0.3, it.h, 0.12, PAINT.amber);
  mug(pen, 0.36, it.h, -0.16, PAINT.white);
  bowl(pen, 0.02, it.h, 0, 0.14, WOOD.birch);
  for (let i = 0; i < 4; i++) pen(0.02, it.h + 0.07, 0).use(finish(i % 2 ? 0xc8452f : 0x8fa83f, 'plain', 0.4)).blob(Math.cos(i * 1.6) * 0.06, 0, Math.sin(i * 1.6) * 0.06, 0.04, 0.038, 0.04, 0.05, 8, i);
}


/** A birch in a pot you can sit round. The lights went up one December and nobody had the heart. */
const FAIRY = finish(0xffd9a4, 'plain', 0.6, { glow: 7 });
const STRIP_LIGHT = finish(0xffcf94, 'plain', 0.6, { glow: 2.6 });
export function treeBench(pen: Pen, it: Furniture): void {
  const R = it.w / 2;
  const v = it.variant ?? 0;
  const h = 4.7 + v * 0.5;
  const b = pen().use(PAINT.stone).lathe(0, 0, 0, [[0, 0], [0.5, 0], [0.52, 0.02], [0.57, 0.6], [0.57, 0.63], [0.5, 0.63], [0.49, 0.56]], 30).use(PAINT.soil).cyl(0, 0.54, 0, 0.5, 0.03, 20);
  b.use(WOOD.birch).lathe(0, 0, 0, [[0.6, 0.4], [R - 0.02, 0.4], [R, 0.41], [R, 0.435], [R - 0.02, 0.45], [0.6, 0.45], [0.6, 0.4]], 48);
  for (let i = 0; i < 26; i++) pen(0, 0, 0, (i / 26) * Math.PI * 2).use(PAINT.onyx).box(0, 0.4503, (R + 0.6) / 2, 0.007, 0.0012, R - 0.64, 0.0004);
  for (let i = 0; i < 8; i++) pen(0, 0, 0, (i / 8) * Math.PI * 2 + 0.2).use(PAINT.graphite).box(0, 0, R - 0.16, 0.035, 0.36, 0.035, 0.004).box(0, 0.36, (R + 0.55) / 2, 0.04, 0.04, R - 0.62, 0.004);
  pen().flag(FLAGS.LAMP).use(STRIP_LIGHT).lathe(0, 0, 0, [[R - 0.1, 0.375], [R - 0.045, 0.375], [R - 0.045, 0.395], [R - 0.1, 0.395], [R - 0.1, 0.375]], 48).flag(0);
  const r = rnd(v * 31 + 9);
  for (let i = 0; i < 9; i++) {
    const a = i * 0.698 + r() * 0.4;
    const s = pen(Math.sin(a) * (0.24 + 0.14 * r()), 0.56, Math.cos(a) * (0.24 + 0.14 * r()));
    for (let k = 0; k < 9; k++) s.flag(FLAG_LEAF).use(LEAF[(i + k) % 4]).leaf([0, 0, 0], k * 0.7 + r(), 1.3 - r() * 0.7, 0.2 + r() * 0.2, 0.05, 1.4, 4);
    s.flag(0);
  }
  const tips = indoorBirch(pen(), it.x, it.z, h, 71 + v * 6);
  const t = pen().cut(99).flag(FLAGS.LAMP).use(FAIRY);
  for (const [i, [x, y, z]] of tips.entries()) if (i % 2) t.blob(x + (r() - 0.5) * 0.3, y - 0.05 - 0.12 * r(), z + (r() - 0.5) * 0.3, 0.017, 0.021, 0.017, 0, 5);
  t.flag(0);
}


/** Where the second forklift sleeps. */
export function charger(pen: Pen, it: Furniture): void {
  const b = pen().use(PAINT.graphite).box(0, 0, 0, it.w, 0.06, it.d + 0.1, 0.01).box(0, 0.06, 0, it.w - 0.1, it.h - 0.06, it.d - 0.1, 0.03).use(PAINT.amber).box(0, it.h, 0, it.w - 0.06, 0.05, it.d - 0.06, 0.012);
  b.use(finish(0x74d0b4, 'plain', 0.4, { glow: 2.2 })).box(0, 0.98, it.d / 2 - 0.048, 0.24, 0.02, 0.006, 0.002).box(-0.06, 1.06, it.d / 2 - 0.048, 0.12, 0.012, 0.006, 0.002);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 14; i++) {
    const p = (q: number): [number, number, number] => [0.13 * Math.sin((q / 14) * 6.283), 0.62 + 0.17 * Math.cos((q / 14) * 6.283), it.d / 2 - 0.02 + k * 0.02];
    b.use(PAINT.rubber).rod(p(i), p(i + 1), 0.012, 0.012, 5);
  }
}

// ---------------------------------------------------------------- the market hall

/** Four moods of the same lamp, thirty-odd times, just before it gets cold. */
export function lampIsland(pen: Pen, it: Furniture): void {
  const { w, d, variant: v } = it;
  const b = pen().use(WOOD.birch).box(0, 0, 0, w, 0.5, d, 0.01).use(PAINT.white).box(0, 0.5, 0, w + 0.02, 0.03, d + 0.02, 0.006);
  b.use(WOOD.birch).box(0, 0.53, 0, w * 0.62, 0.32, d * 0.42, 0.01);
  const heads = [PAINT.onyx, PAINT.amber, PAINT.spruce, PAINT.cream, PAINT.blue];
  for (let i = 0; i < 6; i++) {
    const x = -w / 2 + 0.26 + i * 0.54;
    deskLamp(pen, x, 0.53, 0.36, 0.15 * (i % 3), heads[(i + v) % 5]);
    deskLamp(pen, x, 0.53, -0.36, Math.PI, heads[(i + 2) % 5]);
  }
  for (let i = 0; i < 3; i++) {
    const x = -0.66 + i * 0.66;
    pen().use(WOOD.oak).cyl(x, 0.85, 0, 0.07, 0.03, 16).use(PAINT.brass).rod([x, 0.88, 0], [x, 1.1, 0], 0.008);
    // The Small Moon itself: paper, a bulb, and a good deal of confidence.
    pen().flag(FLAGS.LAMP).use(SHADE_LIT).blob(x, 1.2, 0, 0.13, 0.12, 0.13, 0, 14).flag(0);
  }
  // A frame overhead carries three more, so the island glows from across the hall.
  pen().use(PAINT.graphite);
  for (const s of [-1, 1]) b.rod([s * (w / 2 - 0.05), 0.5, 0], [s * (w / 2 - 0.05), 2.4, 0], 0.016);
  b.rod([-w / 2 + 0.05, 2.4, 0], [w / 2 - 0.05, 2.4, 0], 0.016);
  [-1.1, 0, 1.1].forEach((x, i) => {
    const size = 0.19 + ((i + v) % 3) * 0.05;
    b.use(PAINT.onyx).rod([x, 2.4, 0], [x, 1.98 + size, 0], 0.004, 0.004, 5);
    b.flag(FLAGS.LAMP).use(SHADE_LIT).blob(x, 1.98, 0, size, size * 0.92, size, 0, 18).flag(0);
    for (const k of [-0.6, 0, 0.6]) b.use(finish(0xd9b98c, 'plain', 0.9)).lathe(x, 1.98 + size * 0.92 * k - 0.002, 0, [[size * Math.sqrt(1 - k * k) + 0.001, 0], [size * Math.sqrt(1 - k * k) + 0.003, 0.002], [size * Math.sqrt(1 - k * k) + 0.001, 0.004]], 20);
  });
  for (const [z, turn] of [[d / 2 + 0.006, 0], [-d / 2 - 0.006, Math.PI]] as const) pen.sign('price-LAMP-40', 0, 0.12, z, 0.44, turn, { rough: 0.8 });
}

const WOOLS = [
  [0xd8cbb3, 0xcfa777, 0xb7674a, 0x8c3f2e, 0x5b3a30, 0xcc9438, 0xe3c36e],
  [0x2d5648, 0x5f7a72, 0x869a86, 0xb9c2a4, 0xe6dac5, 0x3f618f, 0x24456b],
  [0xeee4d2, 0x8c8a84, 0x454a50, 0xb7674a, 0xcc9438, 0x2d5648, 0x46659a],
].map((row) => row.map((c) => finish(c, 'fabric', 0.98)));
const RUGS = WOOLS.map((row) => row.map((f) => ({ ...f, surf: finish(0, 'rug').surf })));

/** Rugs and curtains on a tall frame, to be walked round and stroked. */
export function textileRack(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  const b = pen().use(WOOD.birch);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) b.box(sx * (w / 2 - 0.03), 0, sz * (d / 2 - 0.05), 0.06, h, 0.06, 0.008);
    b.box(sx * (w / 2 - 0.03), 0.06, 0, 0.05, 0.08, d - 0.1, 0.006).box(sx * (w / 2 - 0.03), h - 0.07, 0, 0.05, 0.07, d - 0.06, 0.006);
  }
  for (const z of [-0.26, 0, 0.26]) b.use(PAINT.graphite).rod([-w / 2 + 0.05, h - 0.04, z], [w / 2 - 0.05, h - 0.04, z], 0.013, 0.013, 8);
  const cloth = v === 1 ? RUGS[v] : WOOLS[v];
  for (const [r, z] of [-0.26, 0, 0.26].entries()) {
    const n = 5;
    const step = (w - 0.2) / n;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.1 + step * i;
      const f = cloth[(i + r * 2) % 7];
      const low = 0.34 + ((i * 7 + r * 3) % 5) * 0.09;
      pen().use(f);
      if (v === 1) {
        // Rugs do not fold; they hang there and wait.
        b.box(x + step / 2, low, z, step - 0.07, h - 0.06 - low, 0.022, 0.006).use(CLOTH.cream).box(x + step / 2, low + 0.12, z, step - 0.066, 0.035, 0.026, 0.004).box(x + step / 2, low + 0.2, z, step - 0.066, 0.014, 0.026, 0.003).box(x + step / 2, h - 0.34, z, step - 0.066, 0.035, 0.026, 0.004);
      } else b.drape(x + 0.03, x + step - 0.03, low, h - 0.05, z, 3.5, 0.032, i * 1.7 + r);
    }
  }
}

/** Rugs rolled and shelved end out, or bolts of cloth standing up like a crowd at a concert. */
export function rollRack(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  const r = rnd(v * 31 + 7);
  const b = pen().use(WOOD.birch);
  const bays = Math.round(w / 1.15);
  for (let i = 0; i <= bays; i++) b.box(-w / 2 + 0.03 + (i * (w - 0.06)) / bays, 0, 0, 0.05, h, d, 0.008);
  if (v === 0) {
    for (let j = 0; j < 4; j++) b.use(WOOD.birch).box(0, 0.04 + j * 0.48, 0, w - 0.06, 0.035, d - 0.02, 0.005);
    const step = (w - 0.06) / bays;
    for (let k = 0; k < bays; k++) for (let j = 0; j < 4; j++) {
      let x = -w / 2 + 0.1 + k * step;
      for (let i = 0; i < 5; i++) {
        const q = 0.085 + r() * 0.03;
        if (x + q * 2 > -w / 2 + (k + 1) * step - 0.03) break;
        const f = RUGS[(j + k) % 3][Math.floor(r() * 7)];
        const out = d / 2 - 0.03 + r() * 0.06;
        const y = 0.075 + j * 0.48 + q;
        pen().use(f).rod([x + q, y, -d / 2 + 0.05], [x + q, y, out], q, q, 14, true).use(CLOTH.cream).rod([x + q, y, out], [x + q, y, out + 0.003], q * 0.62, q * 0.62, 12, true).use(f).rod([x + q, y, out + 0.002], [x + q, y, out + 0.005], q * 0.4, q * 0.4, 10, true);
        if (r() < 0.5 && j < 3) pen().use(f).rod([x + q * 1.9, y + q * 1.7, -d / 2 + 0.05], [x + q * 1.9, y + q * 1.7, out - 0.04], q * 0.9, q * 0.9, 14, true).use(CLOTH.cream).rod([x + q * 1.9, y + q * 1.7, out - 0.04], [x + q * 1.9, y + q * 1.7, out - 0.036], q * 0.5, q * 0.5, 12, true);
        x += q * 2 + 0.012;
      }
    }
    return;
  }
  b.use(WOOD.birch).box(0, 0.1, 0.02, w, 0.04, d - 0.06, 0.006).box(0, h - 0.4, -d / 2 + 0.05, w, 0.09, 0.05, 0.006);
  for (let i = 0, x = -w / 2 + 0.16; x < w / 2 - 0.12; i++) {
    const q = 0.058 + r() * 0.02;
    const tall = 1.45 + r() * 0.35;
    const f = WOOLS[i % 3][(i * 3 + Math.floor(r() * 2)) % 7];
    const lean = 0.14 + r() * 0.03;
    pen().use(f).rod([x, 0.14, 0.12], [x + (r() - 0.5) * 0.03, 0.14 + tall, 0.12 - lean - 0.1], q, q, 12, true).use(CARTON[0]).rod([x, 0.13, 0.121], [x, 0.14 + tall + 0.05, 0.12 - lean - 0.105], 0.02, 0.02, 8, true);
    x += q * 2 + 0.012;
  }
  // The metre rule, on a string, because the last one went home with somebody.
  pen().use(PAINT.amber).box(w / 2 - 0.3, 0.9, d / 2 + 0.004, 0.035, 1, 0.008, 0.002);
}

/** Shelves for the stock that lives here; the cups themselves come and go with the count. */
export function cupWall(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const back = finish(0x2f5a4a, 'plaster', 0.9);
  const b = pen().use(back).box(0, 0, -d / 2 + 0.03, w, h, 0.05, 0.004).use(WOOD.birch).box(0, 0, 0, w, 0.42, d, 0.008);
  for (const s of [-1, 1]) b.box(s * (w / 2 - 0.02), 0.42, -0.06, 0.04, h - 0.42, d - 0.12, 0.006);
  for (let i = 0; i < 5; i++) b.use(WOOD.birch).box(0, 0.48 + i * 0.36, 0.09, w - 0.08, 0.036, 0.32, 0.005);
  for (let i = 1; i < 4; i++) b.box(-w / 2 + (w / 4) * i, 0.42, -0.02, 0.026, h - 0.42, d - 0.16, 0.004);
  // Drawers along the bottom, for people who believe there are more in the back.
  for (let i = 0; i < 8; i++) {
    const x = -w / 2 + (w / 8) * (i + 0.5);
    b.use(WOOD.ply).box(x, 0.05, d / 2 - 0.006, w / 8 - 0.02, 0.33, 0.016, 0.004).use(PAINT.brass).box(x, 0.3, d / 2 + 0.006, 0.09, 0.012, 0.012, 0.003);
  }
  for (const x of [-w / 4, w / 4]) pen.sign('price-CUP-06', x, 0.1, d / 2 + 0.014, 0.4, 0, { rough: 0.8 });
  pen.sign('key-cup', w / 2 - 0.6, 0.54, 0.258, 0.24, 0, { rough: 0.9 });
}

/** Everything green that survives a car journey in December. */
export function plantTable(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  const b = pen().use(WOOD.birch).box(0, h - 0.24, 0, w, 0.03, d, 0.006).box(0, h - 0.24, d / 2 - 0.015, w, 0.13, 0.03, 0.006).box(0, h - 0.24, -d / 2 + 0.015, w, 0.13, 0.03, 0.006);
  for (const s of [-1, 1]) b.box(s * (w / 2 - 0.015), h - 0.24, 0, 0.03, 0.13, d, 0.006);
  b.box(0, h - 0.21, -0.22, w - 0.1, 0.24, 0.42, 0.006).box(0, 0.22, 0, w - 0.2, 0.026, d - 0.2, 0.004);
  legs(b.use(WOOD.birch), w - 0.2, d - 0.2, h - 0.24, 0.03, 0);
  const r = rnd(v * 17 + Math.round(it.z * 3 + it.x));
  const pots = [PAINT.terracotta, PAINT.pot, PAINT.potDark, PAINT.sage];
  // `plant` works in world space, so walk each one out through the pen's own frame.
  const put = (x: number, y: number, z: number, tall: number, kind: number, k: number): void => {
    const at = pen.sub(x, y, z, r() * 6);
    plant(at, tall, kind, k, pots[(k + v) % 4]);
  };
  let k = 0;
  for (let x = -w / 2 + 0.2; x < w / 2 - 0.1; x += 0.34) put(x, h + 0.03, -0.24 + (r() - 0.5) * 0.08, 0.5 + r() * 0.35, (v + (k % 2)) % 3, k++);
  for (let x = -w / 2 + 0.16; x < w / 2 - 0.08; x += 0.27) put(x, h - 0.21, 0.28 + (r() - 0.5) * 0.08, 0.32 + r() * 0.2, (v + 1 + (k % 3)) % 3, k++);
  for (const x of [-0.8, 0.1, 0.8]) put(x, 0.246, 0.1, 0.44, 2, k++);
  if (v === 1) {
    // Six small spruces for people with small rooms.
    for (let i = 0; i < 3; i++) {
      const at = pen.sub(-0.9 + i * 0.9, h + 0.03, -0.42);
      at().use(CLOTH.linen).cyl(0, 0, 0, 0.08, 0.13, 12, 0.095);
      for (let q = 0; q < 5; q++) at().flag(FLAG_LEAF).use(LEAF[2]).lathe(0, 0.12 + q * 0.12, 0, [[0.02, 0.03], [0.21 - q * 0.037, 0], [0.012, 0.17]], 9);
      at().flag(0);
    }
  }
}

/** Candles by colour, matches by the till, and one that is actually lit. */
export function candleTable(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  table(pen(), w, d, h, WOOD.oak, PAINT.graphite);
  const b = pen().use(WOOD.birch).box(0, h, -0.1, w * 0.72, 0.14, d * 0.5, 0.008).box(0, h + 0.14, -0.16, w * 0.4, 0.13, d * 0.3, 0.008);
  const wax = [[0xb5402e, 0xc8603a, 0xd98a4a, 0xe6bd68], [0xeee4d2, 0xd8cbb3, 0xb9c2a4, 0x869a86], [0x24456b, 0x46659a, 0x9fb1c4, 0xeee4d2]][v % 3].map((c) => finish(c, 'plain', 0.7));
  const r = rnd(v * 13 + 5);
  const top = (x: number, z: number): number => (Math.abs(x) < w * 0.2 && Math.abs(z + 0.16) < d * 0.15 ? h + 0.27 : Math.abs(x) < w * 0.36 && Math.abs(z + 0.1) < d * 0.25 ? h + 0.14 : h);
  for (let i = 0; i < 11; i++) for (let j = 0; j < 6; j++) {
    const [x, z] = [-w / 2 + 0.15 + i * ((w - 0.3) / 10), -d / 2 + 0.13 + j * ((d - 0.26) / 5)];
    if (r() < 0.16) continue;
    const [q, tall] = [0.028 + r() * 0.018, 0.09 + r() * 0.15];
    const y = top(x, z);
    pen(x + (r() - 0.5) * 0.03, y, z + (r() - 0.5) * 0.03).use(wax[Math.floor((i / 11) * 4)]).cyl(0, 0, 0, q, tall, 10).use(PAINT.onyx).rod([0, tall, 0], [0.002, tall + 0.014, 0], 0.0022, 0.0018, 4);
  }
  // The tester. Fire regulations have been explained to it.
  const [lx, lz] = [w / 2 - 0.22, d / 2 - 0.16];
  b.use(PAINT.graphite).box(lx, h, lz, 0.17, 0.012, 0.17, 0.003).box(lx, h + 0.27, lz, 0.17, 0.012, 0.17, 0.003);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.rod([lx + sx * 0.075, h, lz + sz * 0.075], [lx + sx * 0.075, h + 0.27, lz + sz * 0.075], 0.006, 0.006, 5);
  b.use(wax[3]).cyl(lx, h + 0.012, lz, 0.035, 0.12, 12).flag(FLAGS.LAMP).use(finish(0xffb75e, 'plain', 0.5, { glow: 7 })).blob(lx, h + 0.16, lz, 0.011, 0.026, 0.011, 0, 8).flag(0);
}

/** Frames leaning on frames, with a mirror in front so everybody stops. */
export function easel(pen: Pen, it: Furniture): void {
  const { w, h, variant: v } = it;
  const b = pen().use(WOOD.birch);
  for (const s of [-1, 1]) b.bar([s * (w / 2 - 0.06), 0, 0.3], [s * (w / 2 - 0.22), h, -0.03], 0.045).bar([s * (w / 2 - 0.06), 0, -0.31], [s * (w / 2 - 0.22), h, -0.05], 0.04);
  b.box(0, 0.42, 0.24, w - 0.12, 0.035, 0.14, 0.006).box(0, 0.42, -0.24, w - 0.12, 0.03, 0.14, 0.006);
  const lean = (x: number, w0: number, h0: number, id: string | null, wood: Finish, z: number): void => {
    // Everything leans at the same tired angle.
    const [y0, y1, z0, z1] = [0.457, 0.457 + h0, z + 0.05, z + 0.05 - h0 * 0.21];
    const t = 0.03;
    pen().use(wood).bar([x - w0 / 2, y0, z0], [x - w0 / 2, y1, z1], t).bar([x + w0 / 2, y0, z0], [x + w0 / 2, y1, z1], t).bar([x - w0 / 2, y0 + t / 2, z0], [x + w0 / 2, y0 + t / 2, z0], t).bar([x - w0 / 2, y1, z1], [x + w0 / 2, y1, z1], t);
    if (id) pen().use(PAINT.white).quad([x - w0 / 2, y0, z0 + 0.004], [x + w0 / 2, y0, z0 + 0.004], [x + w0 / 2, y1, z1 + 0.004], [x - w0 / 2, y1, z1 + 0.004], true);
    else pen().use(PAINT.mirror).quad([x - w0 / 2, y0, z0 + 0.004], [x + w0 / 2, y0, z0 + 0.004], [x + w0 / 2, y1, z1 + 0.004], [x - w0 / 2, y1, z1 + 0.004], true);
    if (id) pen.sign(id, x, y0 + h0 * 0.08, z0 + 0.016, w0 * 0.8, 0, { rough: 0.8 }, h0 * 0.8);
  };
  lean(-0.26, 0.5, 0.86, null, v ? WOOD.oak : WOOD.birch, 0.22);
  lean(0.3, 0.44, 0.62, null, PAINT.graphite, 0.24);
  pen.sign('price-MIRR-80', 0.32, 0.12, 0.31, 0.36, 0, { rough: 0.8 });
  pen().use(PAINT.graphite).box(0.32, 0.1, 0.29, 0.4, 0.3, 0.016, 0.004);
  framed(pen.sub(0, h * 0.62, -0.16, Math.PI), `print-${(v * 3 + 1) % 6}`, 0.4, WOOD.oak);
  framed(pen.sub(-0.38, h * 0.36, -0.2, Math.PI), `print-${(v * 3 + 2) % 6}`, 0.32);
  framed(pen.sub(0.4, h * 0.36, -0.2, Math.PI), `print-${(v * 3) % 6}`, 0.32, PAINT.graphite);
}

/** Two pallets of the aisle's own goods and a price on a stick. The cartons come with the stock. */
export function promo(pen: Pen, it: Furniture): void {
  pen().use(PAINT.graphite).box(0, 0, 0.44, 0.05, 1.62, 0.05, 0.006).box(0, 1.62, 0.44, 0.66, 0.44, 0.03, 0.008);
  pen.sign(`price-${RACKS[it.variant].sku}`, 0, 1.64, 0.457, 0.62, 0, { rough: 0.7 });
}

/** A slatted tub of things nobody came in for. */
export function bin(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  const r = rnd(Math.round(it.x * 17 + it.z * 5));
  const b = pen().use(PAINT.onyx).box(0, 0.06, 0, w - 0.08, h * 0.62, d - 0.08, 0.004).use(WOOD.birch);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const y = 0.06 + i * ((h - 0.06) / 4);
    b.box(0, y, s * (d / 2 - 0.012), w, (h - 0.06) / 4 - 0.026, 0.022, 0.005).box(s * (w / 2 - 0.012), y, 0, 0.022, (h - 0.06) / 4 - 0.026, d - 0.05, 0.005);
  }
  b.use(PAINT.graphite);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (w / 2 - 0.04), 0, sz * (d / 2 - 0.04), 0.04, h - 0.01, 0.04, 0.004);
  const top = h * 0.66;
  const cloth = [CLOTH.amber, CLOTH.clay, CLOTH.cream, CLOTH.spruce, CLOTH.steel, CLOTH.sage];
  if (v === 0) {
    // Throws, rolled.
    for (let j = 0; j < 2; j++) for (let i = 0; i < 4 - j; i++) for (const s of [-1, 1]) {
      const [x, y, c] = [-0.3 + i * 0.2 + j * 0.1, top + 0.1 + j * 0.165, cloth[Math.floor(r() * 6)]];
      pen().use(c).rod([x, y, s * 0.02], [x, y, s * 0.4], 0.098, 0.098, 14, true).use(CLOTH.linen).rod([x, y, s * 0.4], [x, y, s * 0.404], 0.05, 0.05, 10, true);
    }
  } else if (v === 1) for (let i = 0; i < 9; i++) plantlet(pen, -0.27 + (i % 3) * 0.27 + (r() - 0.5) * 0.03, h - 0.09, -0.27 + Math.floor(i / 3) * 0.27);
  else if (v === 2) {
    // Cushions, in the order people let go of them.
    for (let i = 0; i < 11; i++) pen((r() - 0.5) * 0.4, top - 0.02 + Math.floor(i / 4) * 0.105, (r() - 0.5) * 0.4, r() * 6.28).use(cloth[i % 6]).cushion(0, 0, 0, 0.4, 0.13, 0.4, 0.05, 0.05, 5);
  } else for (let i = 0; i < 25; i++) {
    const [x, z] = [-0.32 + (i % 5) * 0.16, -0.32 + Math.floor(i / 5) * 0.16];
    if (r() > 0.88) continue;
    pen(x, h - 0.1, z).use([PAINT.cream, PAINT.amber, PAINT.terracotta][i % 3]).cyl(0, 0, 0, 0.052, 0.13, 10).use(PAINT.onyx).rod([0, 0.13, 0], [0, 0.15, 0], 0.003, 0.003, 4);
  }
  pen().use(PAINT.graphite).rod([w / 2 - 0.04, h, d / 2 - 0.04], [w / 2 - 0.04, 1.3, d / 2 - 0.04], 0.009, 0.009, 6);
  for (const [z, turn] of [[d / 2 - 0.025, 0], [d / 2 - 0.055, Math.PI]] as const) pen.sign(`bin-${v}`, w / 2 - 0.16, 1.12, z, 0.32, turn, { rough: 0.8 });
}

// ---------------------------------------------------------------- lunch

/** A heated well with something in it. */
const well = (pen: Pen, x: number, y: number, z: number, w: number, f: Finish, lumps: number, seed: number): void => {
  pen().use(PAINT.steel).box(x, y, z, w, 0.04, 0.5, 0.008).use(f).cushion(x, y + 0.02, z, w - 0.08, 0.035, 0.42, 0.015, 0.015, 5);
  const r = rnd(seed);
  for (let i = 0; i < lumps; i++) pen().use(f).blob(x + (r() - 0.5) * (w - 0.2), y + 0.06, z + (r() - 0.5) * 0.32, 0.034 + r() * 0.012, 0.026, 0.034, 0.16, 7, i);
};
const till = (pen: Pen, x: number, y: number, z: number): void => {
  pen(x, y, z).use(PAINT.onyx).box(0, 0, 0, 0.18, 0.012, 0.14, 0.004).box(0, 0.01, 0, 0.035, 0.12, 0.02, 0.003).box(0, 0.12, 0, 0.42, 0.27, 0.022, 0.006);
  pen.sign('till', x, y + 0.13, z - 0.0125, 0.39, Math.PI, { glow: 1, rough: 0.3 }, 0.25);
  pen(x + 0.38, y, z + 0.2).use(PAINT.graphite).box(0, 0, 0, 0.09, 0.03, 0.17, 0.008);
};
const slats = (pen: Pen, w: number, d: number, h: number, body: Finish): void => {
  const b = pen().use(body).box(0, 0.08, -0.02, w, h - 0.13, d - 0.1, 0.01).use(PAINT.onyx).box(0, 0, -0.06, w - 0.1, 0.08, d - 0.2, 0.004).use(WOOD.birch).hold(9);
  for (let x = -w / 2 + 0.05; x < w / 2; x += 0.1) b.box(x, 0.1, d / 2 - 0.055, 0.05, h - 0.18, 0.03, 0.006);
  b.hold();
};
const trayRail = (pen: Pen, w: number, d: number, y: number): void => {
  const b = pen().use(PAINT.steel);
  for (const z of [0.1, 0.18, 0.26]) b.rod([-w / 2, y, d / 2 + z], [w / 2, y, d / 2 + z], 0.013, 0.013, 8);
  for (let x = -w / 2 + 0.3; x < w / 2; x += 1.6) b.box(x, y - 0.06, d / 2 + 0.13, 0.03, 0.045, 0.32, 0.004);
};

/** Twelve metres of lunch, read from right to left: trays, hot, hot, cold, sweet, pay. */
export function counterLine(pen: Pen, it: Furniture): void {
  const { w, d } = it;
  const h = 0.94;
  slats(pen, w, d, h, PAINT.spruce);
  pen().use(PAINT.stone).box(0, h - 0.05, 0, w + 0.06, 0.05, d + 0.05, 0.012);
  trayRail(pen, w, d, 0.84);
  // Trays and cutlery, where the line comes in.
  for (let i = 0; i < 14; i++) pen(5.45, h + i * 0.016, 0.04, (i % 3) * 0.02).use(i % 5 ? WOOD.ply : WOOD.oak).box(0, 0, 0, 0.44, 0.013, 0.33, 0.006);
  for (let i = 0; i < 3; i++) pen(4.98, h, -0.16 + i * 0.16).use(PAINT.steel).cyl(0, 0, 0, 0.055, 0.13, 14).use(finish(0xb9bdbd, 'metal', 0.4, { metal: true })).rod([-0.02, 0.05, 0], [-0.03, 0.2, 0.01], 0.005, 0.005, 5).rod([0.02, 0.05, 0], [0.03, 0.21, -0.01], 0.005, 0.005, 5).rod([0, 0.05, 0.02], [0.01, 0.2, 0.03], 0.005, 0.005, 5);
  // Plate of the Day: what is in it is on the board; that there is enough of it is Farida's business.
  const foods: [Finish, number][] = [[finish(0x9c5a31, 'boucle', 0.85), 22], [finish(0xe3d09a, 'boucle', 0.85), 26], [finish(0x6f8f45, 'boucle', 0.8), 30], [finish(0x8a3b46, 'boucle', 0.7), 0], [finish(0xc98a3e, 'boucle', 0.85), 18], [finish(0xe9dfc6, 'boucle', 0.85), 0]];
  foods.forEach(([f, n], i) => well(pen, 4.4 - i * 0.76, h, -0.04, 0.7, f, n, i + 3));
  // Heat lamps on a rail over the hot side, glass in front of it.
  const b = pen().use(PAINT.graphite);
  for (const x of [4.82, 0.2]) b.rod([x, h, -0.2], [x, h + 0.62, -0.2], 0.016, 0.016, 8);
  b.rod([0.2, h + 0.62, -0.2], [4.82, h + 0.62, -0.2], 0.016, 0.016, 8);
  for (let i = 0; i < 6; i++) {
    const x = 4.4 - i * 0.76;
    pen().use(PAINT.brass).lathe(x, h + 0.42, -0.1, [[0.11, 0], [0.11, 0], [0.07, 0.1], [0.022, 0.16], [0, 0.16]], 16).rod([x, h + 0.58, -0.1], [x, h + 0.62, -0.2], 0.008, 0.008, 6).flag(FLAGS.LAMP).use(finish(0xffc07a, 'plain', 0.6, { glow: 6 })).cyl(x, h + 0.425, -0.1, 0.085, 0.008, 14).flag(0);
  }
  pen.pane().use(PANE).box(2.5, h + 0.08, 0.38, 4.7, 0.34, 0.01, 0.002);
  // Cold: open sandwiches, salads, small bowls of beetroot nobody admits to liking.
  const caseX = -1.55;
  pen().use(PAINT.graphite).box(caseX, h, 0.02, 2.6, 0.03, 0.66, 0.006).box(caseX, h + 0.46, -0.06, 2.6, 0.026, 0.44, 0.006);
  for (const s of [-1, 1]) pen().box(caseX + s * 1.29, h, -0.06, 0.02, 0.48, 0.44, 0.003);
  pen().flag(FLAGS.LAMP).use(WARM_STRIP).box(caseX, h + 0.445, 0.08, 2.4, 0.012, 0.03, 0.002).flag(0);
  pen.pane().use(PANE).box(caseX, h + 0.03, 0.34, 2.58, 0.43, 0.01, 0.002);
  const greens = [LEAF[1], LEAF[3], finish(0x8a3b46, 'boucle', 0.8), finish(0xd9992b, 'boucle', 0.8)];
  for (let i = 0; i < 10; i++) pen(caseX - 1.14 + (i % 5) * 0.56, h + 0.03, i < 5 ? 0.16 : -0.12).use(PAINT.white).lathe(0, 0, 0, [[0, 0], [0.09, 0.003], [0.13, 0.016], [0, 0.01]], 18).use(BREAD).box(0, 0.016, 0, 0.13, 0.018, 0.09, 0.006).use(greens[i % 4]).blob(0, 0.05, 0, 0.055, 0.022, 0.04, 0.3, 9, i).use(finish(0xe08a62, 'plain', 0.7)).blob(0.02, 0.066, 0.01, 0.03, 0.012, 0.022, 0.3, 7, i);
  // Sweet: cake under domes, cinnamon knots, coffee that has opinions.
  for (const [i, x] of [-3.3, -3.85].entries()) {
    pen(x, h, -0.02).use(WOOD.walnut).cyl(0, 0, 0, 0.19, 0.02, 24).use(i ? BREAD : CAKE).cyl(0, 0.02, 0, 0.14, 0.09, 24).use(i ? CAKE : finish(0x8a3b46, 'plain', 0.7)).cyl(0, 0.11, 0, 0.142, 0.014, 24);
    pen.pane(x, h, -0.02).use(PANE).lathe(0, 0.021, 0, [[0.175, 0], [0.175, 0.12], [0.13, 0.19], [0, 0.22]], 22);
  }
  for (let i = 0; i < 12; i++) pen(-4.34 + (i % 4) * 0.11, h + 0.012, -0.14 + Math.floor(i / 4) * 0.12).use(BREAD).blob(0, 0.025, 0, 0.05, 0.03, 0.05, 0.28, 9, i);
  pen(-4.18, h, -0.02).use(PAINT.graphite).box(0, 0, 0, 0.54, 0.012, 0.42, 0.005);
  pen(-4.86, h, -0.16).use(PAINT.deep).box(0, 0, 0, 0.5, 0.56, 0.42, 0.03).use(PAINT.steel).box(0, 0.1, 0.24, 0.42, 0.03, 0.12, 0.004).box(0, 0.56, 0, 0.46, 0.02, 0.38, 0.004).use(PAINT.onyx).rod([-0.1, 0.36, 0.2], [-0.1, 0.31, 0.32], 0.018).rod([0.1, 0.36, 0.2], [0.1, 0.31, 0.32], 0.018);
  for (let i = 0; i < 8; i++) mug(pen, -4.98 + (i % 4) * 0.09, h + 0.58, -0.24 + Math.floor(i / 4) * 0.1, [PAINT.white, PAINT.terracotta, PAINT.sage][i % 3]);
  till(pen, -5.55, h, 0.02);
  till(pen, 4.1 - 3.62, h, 0.02);
}

export function bistroCounter(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  slats(pen, w, d, h, finish(0xb8704f, 'plaster', 0.88));
  pen().use(PAINT.stone).box(0, h - 0.05, 0, w + 0.06, 0.05, d + 0.05, 0.012);
  // Glass case of things in buns, a griddle, mustard by the litre.
  const x0 = -1.75;
  pen().use(PAINT.graphite).box(x0, h, 0.02, 2.6, 0.03, 0.62, 0.006).box(x0, h + 0.42, -0.08, 2.6, 0.026, 0.42, 0.006);
  for (const s of [-1, 1]) pen().box(x0 + s * 1.29, h, -0.08, 0.02, 0.44, 0.42, 0.003);
  pen().flag(FLAGS.LAMP).use(WARM_STRIP).box(x0, h + 0.405, 0.05, 2.4, 0.012, 0.03, 0.002).flag(0);
  pen.pane().use(PANE).box(x0, h + 0.03, 0.32, 2.58, 0.39, 0.01, 0.002);
  for (let i = 0; i < 20; i++) pen(x0 - 1.12 + (i % 10) * 0.248, h + 0.07, i < 10 ? 0.16 : -0.06).use(i % 5 === 3 ? CAKE : BREAD).blob(0, 0, 0, 0.066, 0.042, 0.054, 0.2, 8, i);
  pen(0.5, h, -0.04).use(PAINT.steel).box(0, 0, 0, 0.86, 0.07, 0.52, 0.01).use(PAINT.graphite).box(0, 0.07, 0, 0.78, 0.008, 0.44, 0.003);
  for (let i = 0; i < 9; i++) pen(0.5 - 0.32 + i * 0.08, h + 0.098, -0.04).use(finish(0xa3502f, 'plain', 0.45)).rod([0, 0, -0.11], [0, 0, 0.11], 0.019, 0.019, 9, true);
  for (const [i, f] of [PAINT.amber, PAINT.red, PAINT.white].entries()) pen(1.2 + i * 0.13, h, 0.18).use(f).cyl(0, 0, 0, 0.04, 0.17, 12, 0.034).use(PAINT.graphite).rod([0, 0.17, 0], [0.05, 0.22, 0], 0.01, 0.008, 6);
  pen(1.95, h, -0.12).use(PAINT.deep).box(0, 0, 0, 0.56, 0.5, 0.42, 0.03).use(PAINT.steel).box(0, 0.1, 0.24, 0.46, 0.03, 0.12, 0.004).use(PAINT.onyx).rod([0, 0.34, 0.2], [0, 0.3, 0.32], 0.018);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4 - i; k++) pen(2.42 + k * 0.08 + i * 0.04, h + i * 0.09, -0.1).use(k % 2 ? PAINT.cream : PAINT.terracotta).lathe(0, 0, 0, [[0.024, 0], [0.034, 0.085], [0.03, 0.085], [0.022, 0.006]], 12);
  till(pen, 3.05, h, 0.02);
}

export function longTable(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  table(pen(), w, d, h, WOOD.oak, PAINT.spruce);
  const seats = [CLOTH.spruce, CLOTH.clay, CLOTH.amber, CLOTH.steel];
  [-1.25, -0.42, 0.42, 1.25].forEach((x, i) => {
    chair(pen.sub(x, 0, -0.82, 0), WOOD.birch, seats[i]);
    chair(pen.sub(x, 0, 0.82, Math.PI), WOOD.birch, seats[(i + 2) % 4]);
  });
  for (const x of [-0.9, 0.75]) vase(pen, x, h, 0, 0.8, x < 0 ? PAINT.stone : PAINT.terracotta, 4);
  pen(0, h, 0.02).use(finish(0xcfe0dc, 'plain', 0.2)).lathe(0, 0, 0, [[0, 0], [0.055, 0], [0.06, 0.02], [0.05, 0.15], [0.038, 0.2], [0.044, 0.22]], 16);
  bowl(pen, 0.24, h, -0.08, 0.1, WOOD.birch);
}

export function highTable(pen: Pen, it: Furniture): void {
  const { w, h, variant: v } = it;
  pen().use(PAINT.onyx).cyl(0, 0, 0, 0.23, 0.02, 24).rod([0, 0.02, 0], [0, h - 0.035, 0], 0.03).use(WOOD.birch).lathe(0, h - 0.035, 0, [[0, 0], [w / 2 - 0.02, 0], [w / 2, 0.018], [w / 2, 0.035], [w / 2, 0.035], [0, 0.035]], 32);
  pen(0.05, h, 0.03).use(PAINT.steel).box(0, 0, 0, 0.1, 0.11, 0.07, 0.006).use(PAINT.white).box(0, 0.02, 0, 0.09, 0.1, 0.055, 0.003);
  if (v) mug(pen, -0.16, h, -0.08, PAINT.terracotta);
}

/** Where trays go. Whether trays go there is between people and their conscience. */
export function trayTrolley(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(PAINT.steel);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.rod([sx * (w / 2 - 0.03), 0.1, sz * (d / 2 - 0.03)], [sx * (w / 2 - 0.03), h, sz * (d / 2 - 0.03)], 0.015, 0.015, 8).use(PAINT.rubber).rod([sx * (w / 2 - 0.05), 0.05, sz * (d / 2 - 0.03)], [sx * (w / 2 - 0.02), 0.05, sz * (d / 2 - 0.03)], 0.05, 0.05, 12, true).use(PAINT.steel);
  const r = rnd(9);
  for (let i = 0; i < 9; i++) {
    const y = 0.18 + i * 0.15;
    for (const sx of [-1, 1]) b.use(PAINT.steel).box(sx * (w / 2 - 0.045), y, 0, 0.02, 0.014, d - 0.06, 0.002);
    if (i === 6 || i === 8) continue;
    b.use(WOOD.ply).box(0, y + 0.014, 0.01, w - 0.1, 0.013, d - 0.08, 0.005).use(PAINT.white).lathe(-0.12 + r() * 0.1, y + 0.027, 0, [[0, 0], [0.08, 0.003], [0.115, 0.016], [0, 0.01]], 16);
    mug(pen, 0.2, y + 0.027, 0.08, [PAINT.white, PAINT.terracotta][i % 2]);
  }
  pen().use(WOOD.birch).box(0, h, 0, w, 0.03, d, 0.006);
  pen().use(PAINT.white).box(0, h + 0.03, 0.1, 0.62, 0.24, 0.02, 0.004);
  pen.sign('trays', 0, h + 0.044, 0.112, 0.58, 0, { rough: 0.9 });
}

/** You take a coffee, you put something in the jar. It has never once come up short. */
export function honestyBar(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(PAINT.spruce).box(0, 0.08, 0, w, h - 0.13, d - 0.1, 0.012).use(PAINT.onyx).box(0, 0, 0, w - 0.12, 0.08, d - 0.2, 0.004).use(WOOD.oak).box(0, h - 0.05, 0, w + 0.08, 0.05, d + 0.06, 0.014);
  for (let x = -w / 2 + 0.07; x < w / 2; x += 0.14) b.box(x, 0.11, d / 2 - 0.04, 0.07, h - 0.2, 0.022, 0.006);
  // A frame to hang the lamps and the sign from.
  b.use(PAINT.graphite);
  for (const q of [-1, 1]) b.rod([q * (w / 2 - 0.06), h, -d / 2 + 0.08], [q * (w / 2 - 0.06), 2.62, -d / 2 + 0.08], 0.017);
  b.rod([-w / 2 + 0.06, 2.62, -d / 2 + 0.08], [w / 2 - 0.06, 2.62, -d / 2 + 0.08], 0.017).box(0, 2.12, -d / 2 + 0.08, 1.02, 0.5, 0.025, 0.006);
  pen.sign('honesty', 0, 2.13, -d / 2 + 0.094, 0.99, 0, { rough: 0.9 });
  // Two urns, a tower of cups, the knots under glass, and the jar.
  for (const x of [-1.15, -0.78]) {
    pen().use(PAINT.steel).cyl(x, h, -0.12, 0.13, 0.42, 22).lathe(x, h + 0.42, -0.12, [[0.135, 0], [0.12, 0.03], [0.02, 0.05], [0.02, 0.075], [0, 0.08]], 20);
    pen().use(PAINT.onyx).box(x, h + 0.08, 0.03, 0.035, 0.05, 0.07, 0.006).box(x, h, 0.1, 0.16, 0.012, 0.12, 0.004);
  }
  for (let k = 0; k < 4; k++) for (let i = 0; i < 5 - k; i++) pen().use(i % 2 ? PAINT.cream : PAINT.terracotta).lathe(-0.46 + i * 0.09 + k * 0.045, h + k * 0.075, -0.16, [[0.026, 0], [0.036, 0.07], [0.033, 0.07], [0.024, 0.006]], 12);
  pen().use(WOOD.walnut).cyl(0.36, h, -0.04, 0.24, 0.025, 28);
  for (let i = 0; i < 12; i++) {
    const [a, q] = i < 8 ? [i * 0.785, 0.15] : [(i - 8) * 1.57 + 0.3, 0.07];
    pen().use(BREAD).blob(0.36 + Math.sin(a) * q, h + 0.055 + (i < 8 ? 0 : 0.06), -0.04 + Math.cos(a) * q, 0.056, 0.034, 0.056, 0.3, 8, i);
  }
  pen.pane(0.36, 0, -0.04).use(PANE).lathe(0, h + 0.026, 0, [[0.225, 0], [0.225, 0.14], [0.19, 0.21], [0.1, 0.25], [0, 0.26]], 26);
  pen().use(PAINT.steel).blob(0.36, h + 0.3, -0.04, 0.018, 0.018, 0.018, 0, 8);
  pen.pane(1.08, 0, 0).use(PANE).lathe(0, h, 0, [[0.09, 0], [0.1, 0.02], [0.1, 0.2], [0.08, 0.23], [0.085, 0.25]], 20);
  const r = rnd(5);
  for (let i = 0; i < 26; i++) pen().use(i % 3 ? PAINT.brass : PAINT.steel).cyl(1.08 + (r() - 0.5) * 0.11, h + 0.006 + i * 0.0035, (r() - 0.5) * 0.11, 0.015, 0.003, 10);
}

// ---------------------------------------------------------------- finding your way

/** A tall green slab at the crossroads, for people who would rather not ask. */
export function directory(pen: Pen, it: Furniture): void {
  pen().use(PAINT.graphite).box(0, 0, 0, it.w + 0.1, 0.05, it.d + 0.16, 0.01).use(PAINT.spruce).box(0, 0.05, 0, it.w, it.h - 0.05, 0.13, 0.012);
  for (const s of [1, -1]) pen.sign('directory', 0, 0.09, s * 0.068, it.w - 0.06, s > 0 ? 0 : Math.PI, { rough: 0.85 });
}

/** Paper, pencil, tape measure: the three things a person needs, in that order. */
export function catalogStand(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  pen().use(WOOD.birch).box(0, 0, 0, w, h - 0.28, d, 0.01).use(PAINT.spruce).box(0, h - 0.28, -d / 2 + 0.03, w, 0.62, 0.04, 0.008);
  pen.sign('catalogue', 0, h - 0.24, -d / 2 + 0.054, 0.38, 0, { rough: 0.85 });
  for (const [x, n] of [[-0.19, 11], [0.06, 7]] as const) for (let i = 0; i < n; i++) {
    pen(x, h - 0.28 + i * 0.009, 0.05, ((i * 7) % 5) * 0.02 - 0.04).use(i % 2 ? PAINT.cream : PAINT.white).box(0, 0, 0, 0.2, 0.008, 0.27, 0.001);
    if (i === n - 1) pen.flat('catalogue', x, h - 0.28 + n * 0.009 + 0.002, 0.05, 0.2, 0.27, Math.PI, { rough: 0.8 });
  }
  pen(0.26, h - 0.28, 0.1).use(PAINT.terracotta).cyl(0, 0, 0, 0.045, 0.1, 14);
  for (let i = 0; i < 8; i++) pen(0.26, h - 0.2, 0.1).use(WOOD.birch).rod([Math.sin(i * 2.4) * 0.015, 0, Math.cos(i * 2.4) * 0.015], [Math.sin(i * 2.4) * 0.032, 0.09, Math.cos(i * 2.4) * 0.032], 0.0045, 0.0045, 5);
  // Paper tapes on a peg, already mostly gone.
  pen(0.26, h - 0.12, -0.12).use(PAINT.graphite).rod([0, 0, -0.08], [0, 0, 0.06], 0.006, 0.006, 6);
  for (let i = 0; i < 4; i++) pen(0.26, h - 0.12, -0.04 + i * 0.025, 0.1 * i).use(PAINT.amber).box(0, -0.4 + i * 0.02, 0, 0.024, 0.4, 0.001, 0.0004);
}

/** Free. Look at aisle six. */
export function telescope(pen: Pen, it: Furniture): void {
  const { h } = it;
  pen().use(PAINT.graphite).cyl(0, 0, 0, 0.17, 0.03, 22).use(PAINT.spruce).rod([0, 0.03, 0], [0, h - 0.24, 0], 0.045, 0.038, 14).use(PAINT.brass).blob(0, h - 0.18, 0, 0.075, 0.075, 0.075, 0, 14);
  pen(0, h - 0.13, 0, 0.12).use(PAINT.spruce).rod([0, 0.02, -0.26], [0, -0.05, 0.3], 0.052, 0.068, 18, true).use(PAINT.brass).rod([0, 0.026, -0.31], [0, 0.02, -0.26], 0.034, 0.04, 16, true).rod([0, -0.05, 0.3], [0, -0.053, 0.325], 0.076, 0.076, 20, true).use(PAINT.onyx).rod([0, -0.053, 0.325], [0, -0.0533, 0.327], 0.058, 0.058, 18, true);
  pen(0, h - 0.52, 0.02).use(PAINT.white).box(0, 0, 0.035, 0.27, 0.115, 0.014, 0.003);
  pen.sign('telescope', 0, h - 0.514, 0.0635, 0.25, 0, { rough: 0.9 });
}

/** Rails for the trolleys to queue between. */
export function cartBay(pen: Pen, it: Furniture): void {
  const { w, d, variant: v } = it;
  const c = pen().use(WOOD.birch);
  const [x, z] = [w / 2 - 0.05, d / 2 - 0.1];
  for (const s of [-1, 1]) {
    for (const q of [-z, 0, z]) c.box(s * x, 0, q, 0.07, 1, 0.07, 0.01);
    c.box(s * x, 0.88, 0, 0.05, 0.1, d - 0.1, 0.01).use(PAINT.spruce).box(s * x, 0.3, 0, 0.035, 0.06, d - 0.1, 0.008).use(WOOD.birch);
  }
  c.box(0, 0.88, -z, w - 0.1, 0.1, 0.05, 0.01);
  if (v !== 1) return;
  pen().use(PAINT.graphite).rod([-x, 1, -z], [-x, 2.1, -z], 0.02, 0.02, 8).rod([x, 1, -z], [x, 2.1, -z], 0.02, 0.02, 8).use(PAINT.amber).box(0, 1.52, -z, w - 0.06, 0.62, 0.04, 0.008);
  for (const s of [1, -1]) pen.sign('flatbeds', 0, 1.55, -z + s * 0.022, w - 0.2, s > 0 ? 0 : Math.PI, { rough: 0.9 }, 0.56);
}

// ---------------------------------------------------------------- work

export function counter(pen: Pen, it: Furniture, front: Finish, top: Finish): void {
  const { w, d, h } = it;
  const b = pen().use(front).box(0, 0.08, 0, w, h - 0.13, d - 0.08, 0.012).use(PAINT.onyx).box(0, 0, -0.02, w - 0.12, 0.08, d - 0.2, 0.004);
  b.use(top).box(0, h - 0.05, 0, w + 0.05, 0.05, d + 0.05, 0.012).use(WOOD.birch).hold(9);
  for (let x = -w / 2 + 0.06; x < w / 2; x += 0.12) b.box(x, 0.11, d / 2 - 0.03, 0.06, h - 0.2, 0.022, 0.006);
  b.hold();
  const n = Math.max(1, Math.round(w / 3));
  for (let i = 0; i < n; i++) till(pen, (i - (n - 1) / 2) * (w / n), h, -0.06);
  // Things waiting to be forgiven.
  const r = rnd(Math.round(w * 9));
  for (let i = 0; i < 4; i++) carton(pen(-w / 2 + 0.8 + i * 2.7 + r(), h, 0.08, (r() - 0.5) * 0.6), 0, 0, 0, 0.34 + r() * 0.2, 0.14 + r() * 0.16, 0.3 + r() * 0.1, i);
  pen(w / 2 - 0.5, h, 0.1).use(PAINT.brass).lathe(0, 0.01, 0, [[0.045, 0], [0.045, 0], [0.034, 0.03], [0.01, 0.045], [0, 0.046]], 16).use(PAINT.onyx).cyl(0, 0, 0, 0.05, 0.01, 16);
}

export function packBench(pen: Pen, it: Furniture): void {
  const { w, d, h, level } = it;
  const c = pen().use(WOOD.birch).box(0, h - 0.05, 0, w, 0.05, d, 0.01).use(PAINT.graphite);
  legs(c, w - 0.2, d - 0.16, h - 0.05, 0.028, 0);
  c.use(WOOD.ply).box(0, 0.2, 0, w - 0.22, 0.03, d - 0.18, 0.004);
  for (let k = 0; k < 4; k++) c.use(CARTON[k % 3]).box(-w * 0.36 + k * w * 0.24, 0.23, 0, w * 0.17, 0.05 + (k % 2) * 0.05, 0.44, 0.004);
  // String, scissors on a chain, a roll of paper, optimism.
  pen(-w / 2 + 0.3, h, 0).use(CLOTH.linen).cyl(0, 0, 0, 0.07, 0.1, 16).use(PAINT.amber).rod([0.3, 0.08, -0.1], [0.3, 0.08, 0.1], 0.08, 0.08, 16, true);
  pen(w / 2 - 0.62, h, 0).use(PAINT.graphite).box(-0.32, 0, 0, 0.02, 0.18, 0.2, 0.004).box(0.32, 0, 0, 0.02, 0.18, 0.2, 0.004).use(finish(0xb08a5c, 'card', 0.95)).rod([-0.3, 0.14, 0], [0.3, 0.14, 0], 0.09, 0.09, 18, true);
  pen(0.1, h, 0.1, 0.4).use(PAINT.steel).bar([-0.07, 0.008, 0], [0.09, 0.008, 0.02], 0.012, 0.004).bar([-0.07, 0.01, 0.02], [0.09, 0.01, 0], 0.012, 0.004).use(PAINT.red).lathe(-0.1, 0, 0.03, [[0.018, 0], [0.028, 0], [0.028, 0.008], [0.018, 0.008]], 10).lathe(-0.1, 0, -0.01, [[0.018, 0], [0.028, 0], [0.028, 0.008], [0.018, 0.008]], 10);
  if (level === 0 && it.z > 32) {
    pen().use(PAINT.graphite).box(-w / 2 + 0.08, h, -d / 2 + 0.05, 0.03, 0.72, 0.03, 0.004).box(w / 2 - 0.08, h, -d / 2 + 0.05, 0.03, 0.72, 0.03, 0.004).use(PAINT.white).box(0, h + 0.4, -d / 2 + 0.05, w - 0.1, 0.4, 0.03, 0.006);
    pen.sign('packing', 0, h + 0.42, -d / 2 + 0.067, 1.6, 0, { rough: 0.9 });
  }
}

/** Kovacs' booth. Three point six metres of heated opinion with a view of the docks. */
export function booth(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const paint = finish(0x2f5a4a, 'planks', 0.85);
  const b = pen().grain('up').use(paint);
  const [x, z] = [w / 2, d / 2];
  for (const s of [-1, 1]) b.box(0, 0.05, s * (z - 0.05), w, 0.95, 0.09, 0.008).box(s * (x - 0.05), 0.05, 0, 0.09, 0.95, d - 0.18, 0.008);
  b.grain().use(WOOD.birch);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (x - 0.05), 0, sz * (z - 0.05), 0.12, h - 0.1, 0.12, 0.01);
  for (const s of [-1, 1]) b.box(0, 1, s * (z - 0.05), w, 0.06, 0.12, 0.01).box(s * (x - 0.05), 1, 0, 0.12, 0.06, d, 0.01).box(0.3, 1, s * (z - 0.05), 0.07, h - 1.12, 0.08, 0.008);
  b.use(PAINT.graphite).box(0, h - 0.14, 0, w + 0.24, 0.14, d + 0.24, 0.02);
  const g = pen.pane().use(PANE);
  for (const s of [-1, 1]) g.box(0, 1.06, s * (z - 0.05), w - 0.2, h - 1.2, 0.01, 0.001).box(s * (x - 0.05), 1.06, 0, 0.01, h - 1.2, d - 0.2, 0.001);
  // The door, ajar the width of a boot.
  pen(0.95, 0.05, z - 0.02).use(PAINT.amber).box(0, 0, 0, 0.86, 1.98, 0.05, 0.008).use(PAINT.graphite).box(-0.34, 0.95, 0.03, 0.03, 0.12, 0.03, 0.006).use(finish(0x26302f, 'plain', 0.4)).box(0.02, 1.15, 0.024, 0.52, 0.62, 0.006, 0.002);
  // Inside: a desk, a kettle, a heater, and the only comfortable chair on the ground floor.
  pen(-0.6, 0.05, z - 0.55).use(WOOD.oak).box(0, 0.7, 0, 1.7, 0.04, 0.66, 0.008).use(PAINT.graphite).box(-0.75, 0, 0, 0.04, 0.7, 0.5, 0.004).box(0.75, 0, 0, 0.04, 0.7, 0.5, 0.004);
  deskLamp(pen, -1.15, 0.79, z - 0.6, 2.4, PAINT.amber);
  mug(pen, -0.4, 0.79, z - 0.5, PAINT.red);
  stack(pen, -0.02, 0.79, z - 0.56, 5, 2);
  pen(-0.75, 0.79, z - 0.66).use(PAINT.graphite).box(0, 0, 0, 0.3, 0.16, 0.1, 0.012).use(PAINT.steel).rod([0.12, 0.16, 0], [0.24, 0.52, 0], 0.003, 0.003, 4);
  pen(-0.5, 0.05, 0.4, 2.8).use(CLOTH.clay).cushion(0, 0.42, 0, 0.56, 0.14, 0.52, 0.06, 0.02, 6).cushion(0, 0.52, -0.25, 0.54, 0.6, 0.12, 0.05, 0.02, 6).use(PAINT.graphite).rod([0, 0, 0], [0, 0.42, 0], 0.03).cyl(0, 0, 0, 0.26, 0.03, 18);
  pen(1.2, 0.05, -z + 0.28).use(PAINT.graphite).box(0, 0, 0, 0.6, 0.46, 0.14, 0.012);
  for (let i = 0; i < 3; i++) pen(1.2, 0.05, -z + 0.355).flag(FLAGS.LAMP).use(finish(0xff8a45, 'plain', 0.6, { glow: 3.6 })).box(0, 0.12 + i * 0.1, 0, 0.5, 0.022, 0.012, 0.003).flag(0);
  pen(-1.2, 0.05, -z + 0.4).use(PAINT.spruce).box(0, 0, 0, 0.8, 0.86, 0.44, 0.01).use(PAINT.steel).lathe(-0.16, 0.86, 0, [[0, 0], [0.1, 0], [0.105, 0.02], [0.085, 0.16], [0.05, 0.2], [0, 0.205]], 18).use(PAINT.red).cyl(0.18, 0.86, 0, 0.06, 0.12, 14);
  pen.sign('calendar', 0.7, 1.32, -z + 0.112, 0.32, 0, { rough: 0.95 });
  pen.sign('drawing-WARD-210', 0.2, 1.36, -z + 0.112, 0.26, 0, { rough: 0.95 });
  pen().use(PAINT.white).box(0.45, 1.24, -z + 0.1, 1, 0.56, 0.014, 0.004);
  // On the roof: a dead spruce in a bucket, cones, and one football. It came over the fence.
  pen(-0.8, h, 0.4).use(PAINT.amber);
  for (let i = 0; i < 3; i++) pen(-0.8 + i * 0.34, h, 0.5 - i * 0.2).use(PAINT.red).box(0, 0, 0, 0.28, 0.02, 0.28, 0.006).cyl(0, 0.02, 0, 0.1, 0.42, 14, 0.025).use(PAINT.white).cyl(0, 0.2, 0, 0.066, 0.07, 14, 0.053);
  pen(0.9, h + 0.11, -0.7).use(PAINT.white).blob(0, 0, 0, 0.11, 0.11, 0.11, 0, 14);
}

/** Cardboard goes in, a cube comes out. The most satisfying job in the building. */
export function baler(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(PAINT.spruce).box(0, 0.1, -0.12, w, h - 0.1, d - 0.3, 0.02).use(PAINT.graphite).box(0, 0, -0.1, w - 0.1, 0.1, d - 0.3, 0.004);
  b.use(finish(0x1f2624, 'plain', 0.9)).box(-0.12, 0.3, d / 2 - 0.262, 1.5, 1.2, 0.02, 0.002);
  for (let k = 0; k < 9; k++) b.use(CARTON[k % 3]).box(-0.12 + ((k * 5) % 3) * 0.03 - 0.03, 0.31 + k * 0.095, d / 2 - 0.24, 1.42 - (k % 4) * 0.05, 0.088, 0.05, 0.012);
  b.use(PAINT.graphite);
  for (const y of [0.3, 1.5]) b.box(-0.12, y, d / 2 - 0.2, 1.62, 0.07, 0.07, 0.008);
  for (let i = 0; i < 6; i++) b.box(-0.84 + i * 0.288, 0.3, d / 2 - 0.2, 0.035, 1.24, 0.035, 0.004);
  b.use(PAINT.steel).rod([-0.4, h, -0.12], [-0.4, h + 0.36, -0.12], 0.07, 0.07, 14, true).rod([0.3, h, -0.12], [0.3, h + 0.36, -0.12], 0.07, 0.07, 14, true).use(PAINT.amber).box(0, h + 0.36, -0.12, 1.2, 0.09, 0.34, 0.01);
  b.box(w / 2 - 0.2, 0.95, d / 2 - 0.24, 0.24, 0.44, 0.06, 0.008).use(PAINT.red).rod([w / 2 - 0.2, 1.27, d / 2 - 0.21], [w / 2 - 0.2, 1.27, d / 2 - 0.17], 0.045, 0.045, 14, true).use(finish(0x57b070, 'plain', 0.5, { glow: 1.6 })).rod([w / 2 - 0.2, 1.1, d / 2 - 0.21], [w / 2 - 0.2, 1.1, d / 2 - 0.19], 0.028, 0.028, 12, true);
}

/** The floor scale. It rounds up; everybody knows. */
export function scale(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  pen().use(PAINT.steel).box(0, 0, 0.06, w, 0.07, d - 0.12, 0.01).use(finish(0x7d8486, 'ribbed', 0.6, { metal: true })).box(0, 0.07, 0.06, w - 0.1, 0.006, d - 0.22, 0.002).use(PAINT.graphite).box(0, 0, -d / 2 + 0.05, 0.09, h - 0.3, 0.08, 0.008).use(PAINT.amber).box(0, h - 0.32, -d / 2 + 0.07, 0.42, 0.3, 0.11, 0.014).use(finish(0xffb04a, 'plain', 0.5, { glow: 2.4 }));
  for (let i = 0; i < 4; i++) for (const y of [0, 0.07]) pen().box(-0.12 + i * 0.08, h - 0.22 + y, -d / 2 + 0.128, 0.045, 0.01, 0.004, 0.001).box(-0.142 + i * 0.08, h - 0.215 + y, -d / 2 + 0.128, 0.008, 0.06, 0.004, 0.001);
}
