/** Kitchens, children and hallways: the pieces that make a set look like somebody just left it. */
import type { Furniture } from '../sim/furniture.ts';
import { type Finish, finish, FLAG_LEAF } from './build.ts';
import { FLAGS } from './glsl.ts';
import { CLOTH, PAINT, WOOD } from './palette.ts';
import { books, bowl, chair, LEAF, legs, mug, type Pen, plantlet, SHADE_LIT, stack, table, vase, wren } from './pieces.ts';

const TILE = finish(0xe9e3d5, 'tile', 0.5);
const SAGE = finish(0x8ea18c, 'plaster', 0.86);
const COBALT = finish(0x46659a, 'plaster', 0.84);
const CREAM = finish(0xe6dac3, 'plaster', 0.86);
const LEATHER = finish(0x8f5d3c, 'leather', 0.8);
const LEMON = finish(0xd9b23c, 'plain', 0.7);
const BREAD = finish(0xb9783f, 'boucle', 0.85);
const PENCILS = [0xb0432f, 0xd49c36, 0x35588c, 0x285043, 0xbb6a48].map((c) => finish(c, 'plain', 0.7));

const pan = (pen: Pen, x: number, y: number, z: number, r: number, f: Finish, yaw = 0.6): void => {
  pen(x, y, z, yaw).use(f).lathe(0, 0, 0, [[0, 0], [r * 0.86, 0], [r, 0.014], [r, 0.13 * (r / 0.13)], [r, 0.13 * (r / 0.13)], [r * 0.93, 0.125 * (r / 0.13)], [r * 0.84, 0.02], [0, 0.02]], 20).use(WOOD.walnut).rod([0, 0.1 * (r / 0.13), r], [0, 0.112 * (r / 0.13), r + 0.17], 0.011, 0.013, 7, true);
};
const kettle = (pen: Pen, x: number, y: number, z: number, f: Finish): void => {
  pen(x, y, z, 0.7).use(f).lathe(0, 0, 0, [[0, 0], [0.098, 0], [0.104, 0.02], [0.084, 0.13], [0.04, 0.165], [0.02, 0.17], [0.02, 0.19], [0, 0.192]], 20).rod([0, 0.07, 0.08], [0, 0.15, 0.17], 0.017, 0.009, 8).use(WOOD.walnut).bar([0, 0.16, -0.08], [0, 0.25, -0.05], 0.014).bar([0, 0.25, -0.05], [0, 0.25, 0.05], 0.016).bar([0, 0.25, 0.05], [0, 0.17, 0.07], 0.014);
};
const board = (pen: Pen, x: number, y: number, z: number, yaw: number, loaf = true): void => {
  const b = pen(x, y, z, yaw).use(WOOD.oak).box(0, 0, 0, 0.44, 0.022, 0.27, 0.008);
  if (!loaf) return;
  b.use(BREAD).cushion(-0.07, 0.02, 0, 0.23, 0.11, 0.12, 0.05, 0.012, 6);
  for (let i = 0; i < 3; i++) pen(x, y, z, yaw).use(BREAD).box(0.075 + i * 0.034, 0.022 + i * 0.003, 0.004 * i, 0.014, 0.088, 0.105, 0.006);
  pen(x, y, z, yaw + 0.5).use(PAINT.steel).box(0.12, 0.026, 0.08, 0.2, 0.003, 0.026, 0.001).use(WOOD.walnut).box(-0.03, 0.024, 0.08, 0.1, 0.016, 0.024, 0.004);
};
const towel = (pen: Pen, x: number, y: number, z: number, f: Finish, w = 0.26): void => {
  const b = pen(x, y, z).use(f).drape(-w / 2, w / 2, -0.42, 0, 0.012, 1.5, 0.012, x);
  b.use(CLOTH.cream).drape(-w / 2 + 0.01, w / 2 - 0.01, -0.36, -0.31, 0.016, 1.5, 0.012, x);
};

export function kitchen(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  const doors = [SAGE, COBALT, CREAM][v];
  const top = [WOOD.oak, PAINT.stone, WOOD.birch][v];
  const home = v === 2;
  // One tall unit at the end, with a fridge in it that has never been cold.
  const tall = 0.62;
  const [x0, x1] = [-w / 2 + tall, w / 2];
  const run = x1 - x0;
  const n = Math.round(run / 0.62);
  const step = run / n;
  const b = pen().use(PAINT.graphite).box((x0 + x1) / 2, 0, -0.03, run, 0.1, d - 0.14, 0.003);
  b.use(finish(0x3a3f43, 'plain', 0.9)).box((x0 + x1) / 2, 0.1, -0.012, run - 0.01, 0.77, d - 0.05, 0.004);
  const handle = (x: number, y: number): void => {
    pen(x, y, d / 2 - 0.004).use(LEATHER).box(0, -0.03, 0, 0.022, 0.06, 0.02, 0.006).use(PAINT.brass).box(0, 0.012, 0.004, 0.01, 0.01, 0.016, 0.003);
  };
  for (let i = 0; i < n; i++) {
    const x = x0 + step * (i + 0.5);
    if (i % 3 === 1) {
      for (const [y, tallness] of [[0.12, 0.33], [0.47, 0.19], [0.68, 0.17]] as const) {
        // The middle one has been left open by somebody checking whether drawers still work.
        const out = i === 1 && y === 0.47 ? 0.2 : 0;
        pen(x, y, d / 2 - 0.022 + out).use(doors).box(0, 0, 0, step - 0.012, tallness, 0.022, 0.004);
        handle(x, y + tallness - 0.03);
        if (out) pen(x, y, d / 2 - 0.03).use(WOOD.ply).box(0, 0.02, 0.09, step - 0.05, 0.12, 0.2, 0.003).use(PAINT.steel).box(-0.1, 0.142, 0.1, 0.02, 0.004, 0.16, 0.001).box(0, 0.142, 0.1, 0.02, 0.004, 0.16, 0.001).box(0.1, 0.142, 0.1, 0.02, 0.004, 0.16, 0.001);
      }
    } else {
      pen(x, 0.12, d / 2 - 0.022).use(doors).box(0, 0, 0, step - 0.012, 0.73, 0.022, 0.004);
      handle(x + (i % 2 ? -1 : 1) * (step / 2 - 0.05), 0.8);
    }
  }
  pen().use(top).box((x0 + x1) / 2, 0.87, 0.012, run, 0.038, d + 0.012, 0.008);
  pen().use(doors).box(-w / 2 + tall / 2, 0.06, 0, tall - 0.008, h - 0.06, d - 0.02, 0.006).use(PAINT.graphite).box(-w / 2 + tall / 2, 0, -0.03, tall - 0.02, 0.06, d - 0.14, 0.003);
  pen().use(finish(0x2c3033, 'plain', 0.9)).box(-w / 2 + tall / 2, 0.9, d / 2 - 0.0085, tall - 0.03, 0.008, 0.004, 0.001);
  handle(-w / 2 + tall - 0.07, 1.16);
  handle(-w / 2 + tall - 0.07, 0.74);
  // A drawing on the fridge. There is always a drawing on the fridge.
  pen.sign('drawing-SOFA-300', -w / 2 + tall / 2 - 0.05, 1.32, d / 2 - 0.0085, 0.24, 0, { rough: 0.95 });
  pen(-w / 2 + tall / 2 - 0.05, 1.5, d / 2 - 0.004).use(PAINT.red).cyl(0, 0, 0, 0.012, 0.012, 10);

  // Tiles, then a shelf instead of cupboards wherever there is a window to look out of.
  pen().use(TILE).box((x0 + x1) / 2, 0.908, -d / 2 + 0.008, run, home ? 0.42 : 0.56, 0.014, 0.001);
  const upTo = v === 0 ? 0.62 : x1;
  const shelfY = home ? 1.36 : 1.5;
  if (home) {
    pen().use(WOOD.birch).box((x0 + x1) / 2, shelfY, -d / 2 + 0.12, run - 0.06, 0.03, 0.22, 0.006);
    for (let i = 0; i < 4; i++) bowl(pen, x0 + 0.2, shelfY + 0.03 + i * 0.028, -d / 2 + 0.12, 0.09, [PAINT.stone, PAINT.terracotta, PAINT.pot, PAINT.sage][i]);
    for (let i = 0; i < 3; i++) mug(pen, x0 + 0.46 + i * 0.12, shelfY + 0.03, -d / 2 + 0.12, [PAINT.amber, PAINT.white, PAINT.blue][i]);
    for (let i = 0; i < 4; i++) pen(x0 + 0.96 + i * 0.13, shelfY + 0.03, -d / 2 + 0.11).use(finish(0xdfe6df, 'plain', 0.2)).cyl(0, 0, 0, 0.048, 0.13 + (i % 2) * 0.04, 14).use(WOOD.birch).cyl(0, 0.13 + (i % 2) * 0.04, 0, 0.05, 0.018, 14).use([LEMON, BREAD, PAINT.soil, CLOTH.cream][i]).cyl(0, 0.004, 0, 0.045, 0.08, 12);
    plantlet(pen, x1 - 0.2, shelfY + 0.03, -d / 2 + 0.12);
  } else {
    const m = Math.max(1, Math.round((upTo - x0) / 0.62));
    const s = (upTo - x0) / m;
    pen().use(PAINT.graphite).box((x0 + upTo) / 2, shelfY + 0.01, -d / 2 + 0.16, upTo - x0 - 0.02, h - shelfY - 0.02, 0.3, 0.003);
    for (let i = 0; i < m; i++) {
      const x = x0 + s * (i + 0.5);
      if (v === 1 && i === 2) {
        // Open: plates, on show, in the order they were unpacked.
        pen().use(WOOD.birch).box(x, shelfY, -d / 2 + 0.17, s, h - shelfY, 0.31, 0.003).use(finish(0x6b5a45, 'plain', 0.9)).box(x, shelfY + 0.03, -d / 2 + 0.18, s - 0.05, h - shelfY - 0.06, 0.31, 0.002);
        for (const y of [0.05, 0.4]) for (let k = 0; k < 7; k++) pen(x - 0.02, shelfY + y + k * 0.013, -d / 2 + 0.25).use(k % 3 ? PAINT.white : PAINT.terracotta).lathe(0, 0, 0, [[0, 0], [0.1, 0.004], [0.115, 0.014], [0, 0.012]], 18);
        continue;
      }
      pen(x, shelfY, -d / 2 + 0.32).use(v ? WOOD.birch : doors).box(0, 0, 0, s - 0.01, h - shelfY, 0.02, 0.004);
    }
    pen().flag(FLAGS.LAMP).use(finish(0xffe2b4, 'plain', 0.6, { glow: 3 })).box((x0 + upTo) / 2, shelfY - 0.012, -d / 2 + 0.24, upTo - x0 - 0.2, 0.012, 0.024, 0.003).flag(0);
  }

  // Sink under the window, hob where the hood is, and a certain amount of supper.
  const sink = v === 0 ? 1.45 : home ? x0 + 0.42 : x1 - 0.75;
  pen().use(PAINT.steel).box(sink, 0.9, 0.03, 0.56, 0.012, 0.42, 0.004).use(finish(0x6a6f70, 'metal', 0.5, { metal: true })).box(sink, 0.905, 0.03, 0.48, 0.009, 0.34, 0.003);
  pen().use(PAINT.brass).rod([sink, 0.9, -0.2], [sink, 1.16, -0.2], 0.012, 0.012, 9).rod([sink, 1.16, -0.2], [sink, 1.2, -0.12], 0.012, 0.011, 9).rod([sink, 1.2, -0.12], [sink, 1.13, -0.04], 0.011, 0.01, 9);
  const hob = v === 0 ? -0.55 : home ? x1 - 0.55 : -0.6;
  pen().use(finish(0x23272a, 'plain', 0.25)).box(hob, 0.908, 0.02, 0.58, 0.007, 0.5, 0.003);
  pen.flat('hob', hob - 0.12, 0.917, 0.17, 0.17, 0.09, Math.PI + 0.12, { rough: 0.95 });
  pan(pen, hob + 0.14, 0.916, -0.08, 0.12, [PAINT.red, PAINT.graphite, PAINT.spruce][v], 1.2);
  kettle(pen, hob - 0.14, 0.916, -0.1, [PAINT.steel, PAINT.amber, PAINT.red][v]);
  board(pen, (hob + sink) / 2 + 0.04, 0.908, 0.03, 0.18, !home);
  if (home) {
    // Two cups in the sink rack, washed, because the crew does wash them.
    pen(sink + 0.42, 0.908, 0.02).use(PAINT.graphite).box(0, 0, 0, 0.24, 0.012, 0.3, 0.004);
    for (const z of [-0.07, 0.05]) mug(pen, sink + 0.42, 0.92, z, z > 0 ? PAINT.white : PAINT.terracotta);
  } else {
    vase(pen, sink + 0.42, 0.908, -0.12, 1, PAINT.pot, 5);
    for (let i = 0; i < 3; i++) pen(sink - 0.42 + i * 0.075, 0.908, -0.2).use([PAINT.spruce, WOOD.oak, PAINT.cream][i]).cyl(0, 0, 0, 0.03, 0.16 + (i % 2) * 0.06, 10, 0.022);
  }
  towel(pen, x0 + step * 2.5, 0.84, d / 2 + 0.014, [CLOTH.clay, CLOTH.amber, CLOTH.steel][v]);
  // Utensils on a rail.
  const railY = home ? 1.26 : 1.36;
  pen().use(PAINT.brass).rod([hob - 0.42, railY, -d / 2 + 0.045], [hob + 0.42, railY, -d / 2 + 0.045], 0.007, 0.007, 7);
  for (let i = 0; i < 5; i++) pen(hob - 0.32 + i * 0.16, railY, -d / 2 + 0.055).use(i % 2 ? WOOD.walnut : PAINT.steel).rod([0, 0, 0], [0, -0.17 - (i % 3) * 0.03, 0], 0.005, 0.005, 5).blob(0, -0.2 - (i % 3) * 0.03, 0, 0.026, 0.036, 0.009, 0.05, 8, i);
}

export function island(pen: Pen, it: Furniture): void {
  const { w, d, h, variant: v } = it;
  const body = v ? CREAM : finish(0xb8704f, 'plaster', 0.88);
  const b = pen().use(PAINT.graphite).box(0, 0, 0, w - 0.2, 0.09, d - 0.24, 0.003).use(body).box(-0.18, 0.09, 0, w - 0.46, h - 0.13, d - 0.14, 0.006);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.use(body).box(-w / 2 + 0.1 + (i + 0.5) * ((w - 0.46) / 3), 0.13, s * (d / 2 - 0.06), (w - 0.46) / 3 - 0.014, h - 0.22, 0.022, 0.004);
  // Open end, for the cookbooks.
  b.use(WOOD.birch).box(w / 2 - 0.2, 0.09, 0, 0.28, 0.024, d - 0.14, 0.003).box(w / 2 - 0.2, 0.5, 0, 0.28, 0.022, d - 0.14, 0.003);
  for (const s of [-1, 1]) b.box(w / 2 - 0.2, 0.09, s * (d / 2 - 0.08), 0.28, h - 0.13, 0.022, 0.003);
  b.use(v ? PAINT.stone : WOOD.birch).box(0, h - 0.045, 0, w + 0.04, 0.045, d + 0.04, 0.01);
  const end = pen.sub(w / 2 - 0.19, 0, 0, Math.PI / 2);
  books(end, -0.3, 0.522, 0, 13, 4 + v);
  for (let i = 0; i < 3; i++) bowl(end, -0.12, 0.114 + i * 0.05, 0, 0.16 - i * 0.015, [PAINT.stone, PAINT.terracotta, PAINT.pot][i]);
  board(pen, -0.36, h, 0.06, -0.25);
  bowl(pen, 0.34, h, -0.08, 0.17, WOOD.oak);
  for (let i = 0; i < 6; i++) pen(0.34, h + 0.05 + (i > 3 ? 0.05 : 0), -0.08).use(i === 2 ? LEAF[3] : LEMON).blob(Math.sin(i * 1.6) * 0.07, 0, Math.cos(i * 1.6) * 0.07, 0.04, 0.035, 0.035, 0.04, 9, i);
  if (v) {
    // Buns, forty of them, proving nothing.
    for (let i = 0; i < 12; i++) pen(-0.02 + (i % 4) * 0.095 - 0.72, h + 0.025, -0.12 + Math.floor(i / 4) * 0.1).use(BREAD).blob(0, 0, 0, 0.044, 0.03, 0.042, 0.22, 9, i);
    pen(-0.6, h, -0.02).use(PAINT.graphite).box(0, 0, 0, 0.46, 0.012, 0.34, 0.006);
  } else vase(pen, 0.72, h, 0.12, 1.3, PAINT.potDark, 7);
  // Two stools, tucked in where nobody can walk into them.
  for (const x of [-0.42, 0.3]) {
    const s = pen(x, 0, d / 2 - 0.02).use(WOOD.birch);
    legs(s, 0.26, 0.2, 0.62, 0.013, 0.03);
    s.use(CLOTH.spruce).lathe(0, 0.61, 0, [[0, 0], [0.16, 0], [0.17, 0.02], [0.16, 0.045], [0, 0.05]], 20);
  }
}

export function bunk(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(WOOD.birch);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(sx * (w / 2 - 0.035), 0, sz * (d / 2 - 0.035), 0.07, h - (sz > 0 ? 0.1 : 0), 0.07, 0.012);
  for (const [y, cover, sheet] of [[0.24, CLOTH.steel, CLOTH.cream], [1.18, CLOTH.amber, CLOTH.cream]] as const) {
    b.use(WOOD.birch).box(0, y, 0, w - 0.08, 0.12, d - 0.06, 0.01).use(sheet).cushion(0, y + 0.09, 0, w - 0.14, 0.13, d - 0.12, 0.05, 0.01, 7);
    b.use(cover).cushion(-0.2, y + 0.16, 0.01, w - 0.72, 0.11, d - 0.08, 0.05, 0.03, 8);
    pen(w / 2 - 0.36, y + 0.2, 0, 0.05).use(CLOTH.cream).cushion(0, 0, 0, 0.36, 0.13, 0.6, 0.06, 0.03, 7);
  }
  b.use(WOOD.birch);
  pen();
  for (const y of [1.5, 1.68]) b.box(-0.22, y, d / 2 - 0.035, w - 0.5, 0.07, 0.026, 0.008);
  for (const y of [1.5, 1.68]) b.box(0, y, -d / 2 + 0.035, w - 0.1, 0.07, 0.026, 0.008);
  // Ladder, front right. Pirates only.
  for (const x of [w / 2 - 0.5, w / 2 - 0.08]) b.bar([x, 0, d / 2 + 0.03], [x, h - 0.1, d / 2 + 0.005], 0.035);
  for (let y = 0.24; y < 1.6; y += 0.27) b.rod([w / 2 - 0.5, y, d / 2 + 0.026], [w / 2 - 0.08, y, d / 2 + 0.026], 0.015, 0.015, 8);
  // Pennants, cut from fabric samples.
  const flags = [CLOTH.clay, CLOTH.amber, CLOTH.sage, CLOTH.steel, CLOTH.cream];
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const [x, y] = [-w / 2 + 0.1 + t * (w - 0.7), 1.46 - 0.1 * Math.sin(t * Math.PI)];
    pen().use(flags[i % 5]).quad([x - 0.06, y, d / 2 + 0.012], [x, y - 0.13, d / 2 + 0.016], [x, y - 0.13, d / 2 + 0.016], [x + 0.06, y, d / 2 + 0.012], true);
  }
  wren(pen, -w / 2 + 0.3, 0.52, 0.2, 1.2, 1.7, PAINT.terracotta);
  // An elk, soft, older than the bed.
  const e = pen(0.1, 1.45, 0.12, 0.4).use(finish(0x7a5640, 'boucle', 0.98)).cushion(0, 0, 0, 0.3, 0.16, 0.17, 0.07, 0.02, 7).cushion(0.2, 0.1, 0, 0.16, 0.13, 0.12, 0.055, 0.015, 6);
  e.use(WOOD.birch).rod([0.17, 0.22, 0.04], [0.14, 0.32, 0.13], 0.014, 0.01, 6).rod([0.17, 0.22, -0.04], [0.14, 0.32, -0.13], 0.014, 0.01, 6);
}

export function toyShelf(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(WOOD.birch).box(0, 0, 0, w, 0.03, d, 0.004).box(0, h - 0.03, 0, w, 0.03, d, 0.006).box(0, 0.43, 0, w - 0.04, 0.02, d - 0.01, 0.003);
  for (let i = 0; i <= 4; i++) b.box(-w / 2 + 0.015 + (i * (w - 0.03)) / 4, 0.03, 0, 0.022, h - 0.06, d, 0.003);
  const tubs = [CLOTH.amber, CLOTH.clay, CLOTH.sage, CLOTH.steel];
  const step = (w - 0.03) / 4;
  for (let i = 0; i < 4; i++) {
    const x = -w / 2 + 0.015 + step * (i + 0.5);
    pen(x, 0.03, 0.01).use(tubs[i]).box(0, 0, 0, step - 0.05, 0.3, d - 0.04, 0.03).use(LEATHER).box(0, 0.2, d / 2 - 0.004, 0.08, 0.02, 0.012, 0.004);
    if (i === 1) books(pen, x - 0.15, 0.45, 0.02, 8, 21);
    if (i === 2) for (let k = 0; k < 6; k++) pen(x - 0.09 + (k % 3) * 0.085, 0.45 + Math.floor(k / 3) * 0.075, 0.05, k * 0.15).use(PENCILS[k % 5]).box(0, 0, 0, 0.072, 0.072, 0.072, 0.007);
    if (i === 3) wren(pen, x, 0.45, 0.04, -0.4, 2.1);
    if (i === 0) for (let k = 0; k < 3; k++) pen(x, 0.45, 0.03).use(PENCILS[k + 1]).lathe(0, k * 0.055, 0, [[0.028, 0], [0.11 - k * 0.026, 0], [0.12 - k * 0.026, 0.027], [0.11 - k * 0.026, 0.054], [0.028, 0.054]], 18);
  }
  // A train that has been waiting at this platform since the shop opened.
  for (let k = 0; k < 4; k++) {
    const c = pen(-0.42 + k * 0.19, h, 0.02).use(PENCILS[(k + 2) % 5]).box(0, 0.024, 0, 0.15, k ? 0.05 : 0.07, 0.075, 0.008).use(PAINT.graphite);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.rod([sx * 0.045, 0.022, sz * 0.034], [sx * 0.045, 0.022, sz * 0.046], 0.022, 0.022, 12, true);
    if (k === 0) pen(-0.42, h, 0.02).use(PAINT.red).cyl(-0.035, 0.09, 0, 0.018, 0.05, 10, 0.024);
  }
  stack(pen, 0.5, h, 0, 4, 2);
}

export function kidsTable(pen: Pen, it: Furniture): void {
  const { h } = it;
  table(pen(), 0.9, 0.6, h, WOOD.birch, PAINT.amber);
  for (const [x, z, f] of [[-0.24, 0.42, PAINT.red], [0.28, 0.43, PAINT.blue], [0.02, -0.42, PAINT.spruce]] as const) {
    const s = pen(x, 0, z, x).use(f);
    legs(s, 0.18, 0.18, 0.27, 0.014, 0.03);
    s.use(WOOD.birch).lathe(0, 0.265, 0, [[0, 0], [0.145, 0], [0.15, 0.015], [0.145, 0.03], [0, 0.03]], 20);
  }
  // Works in progress. Nobody has the heart to clear them.
  pen.flat('drawing-LAMP-40', -0.2, h + 0.003, 0.06, 0.2, 0.2, Math.PI + 0.25, { rough: 0.97 });
  pen.flat('drawing-SHELF-70', 0.19, h + 0.003, 0.08, 0.2, 0.2, Math.PI - 0.3, { rough: 0.97 });
  for (let i = 0; i < 9; i++) pen(-0.02 + Math.sin(i * 2.4) * 0.11, h + 0.006, -0.12 + Math.cos(i * 2.4) * 0.07, i * 0.8).use(PENCILS[i % 5]).rod([-0.045, 0, 0], [0.045, 0, 0], 0.0045, 0.002, 6);
  mug(pen, 0.33, h, -0.16, PAINT.amber);
}

export function tent(pen: Pen, it: Furniture): void {
  const { w, h } = it;
  const r = w / 2 - 0.02;
  const b = pen();
  const cloth = finish(0xe6d9bd, 'fabric', 0.98);
  const corner = (i: number, k = 0): [number, number, number] => {
    const a = ((i + 0.5) / 5) * Math.PI * 2;
    return [Math.sin(a) * r * (1 - k), h * 0.86 * k, Math.cos(a) * r * (1 - k)];
  };
  for (let i = 0; i < 5; i++) {
    const [x, , z] = corner(i);
    b.use(WOOD.birch).rod([x, 0, z], [-x * 0.17, h, -z * 0.17], 0.014, 0.011, 7);
  }
  for (let i = 0; i < 5; i++) {
    // The gap at the front is the door.
    if (i === 4) {
      const [a, c, t0, t1] = [corner(4), corner(5), corner(4, 0.93), corner(5, 0.93)];
      const lerp = (p: readonly number[], q: readonly number[], k: number): [number, number, number] => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
      b.use(cloth).quad(a, lerp(a, c, 0.16), t1, t0, true).quad(lerp(c, a, 0.16), c, t1, t0, true);
      continue;
    }
    b.use(i % 2 ? cloth : CLOTH.cream).quad(corner(i), corner(i + 1), corner(i + 1, 0.93), corner(i, 0.93), true);
  }
  b.flag(FLAGS.LAMP).use(SHADE_LIT).blob(0, 0.72, 0, 0.09, 0.09, 0.09, 0, 12).flag(0);
  b.use(CLOTH.clay).cushion(0.06, 0.01, -0.04, 0.62, 0.12, 0.56, 0.05, 0.03, 6).use(CLOTH.sage).cushion(-0.14, 0.11, -0.1, 0.32, 0.12, 0.3, 0.05, 0.03, 6);
  stack(pen, 0.2, 0.13, 0.04, 2, 5);
}

const COATS = [CLOTH.spruce, CLOTH.clay, CLOTH.charcoal, CLOTH.amber, CLOTH.steel];
/** A coat on a hook, with weight in its hem. */
export function coat(pen: Pen, x: number, y: number, z: number, yaw: number, f: Finish, long = 0.92): void {
  pen(x, y, z, yaw).use(f).cushion(0, -long, 0.02, 0.4, long, 0.15, 0.07, 0.02, 7).cushion(-0.2, -0.62, 0.05, 0.12, 0.56, 0.12, 0.055, 0.01, 5).cushion(0.2, -0.64, 0.05, 0.12, 0.56, 0.12, 0.055, 0.01, 5).cushion(0, -0.1, 0.06, 0.24, 0.13, 0.14, 0.055, 0.02, 5);
}
export function coatRack(pen: Pen, it: Furniture): void {
  const b = pen().use(WOOD.birch).rod([0, 0.05, 0], [0, it.h, 0], 0.021, 0.018, 10);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    b.rod([0, 0.12, 0], [Math.sin(a) * 0.23, 0, Math.cos(a) * 0.23], 0.015, 0.013, 7).rod([0, it.h - 0.16, 0], [Math.sin(a) * 0.15, it.h - 0.02, Math.cos(a) * 0.15], 0.011, 0.009, 7);
  }
  coat(pen, 0.13, it.h - 0.1, 0.06, 0.9, COATS[it.level === 1 && it.z < -15 ? 0 : 3]);
  coat(pen, -0.12, it.h - 0.12, -0.08, 3.7, COATS[2], 0.84);
  // Scarf, and an umbrella that has given up.
  pen(-0.05, it.h - 0.12, 0.14, 0.2).use(CLOTH.clay).box(0, -0.62, 0, 0.12, 0.64, 0.025, 0.01).use(CLOTH.cream).box(0, -0.56, 0, 0.122, 0.04, 0.027, 0.01).box(0, -0.48, 0, 0.122, 0.02, 0.027, 0.006);
  pen(0.19, 0, -0.1, 0.4).use(PAINT.spruce).rod([0, 0.02, 0], [-0.09, 0.62, 0], 0.012, 0.045, 9).use(WOOD.walnut).rod([-0.09, 0.62, 0], [-0.11, 0.82, 0], 0.011, 0.011, 8);
}

export function bench(pen: Pen, it: Furniture): void {
  const { w, d, h } = it;
  const b = pen().use(it.level === 1 ? WOOD.oak : WOOD.birch);
  for (let i = 0; i < 4; i++) b.box(0, h - 0.035, -d / 2 + (d / 4) * (i + 0.5), w, 0.035, d / 4 - 0.014, 0.008);
  b.use(PAINT.graphite);
  for (const s of [-1, 1]) b.box(s * (w / 2 - 0.22), h - 0.065, 0, 0.04, 0.03, d - 0.04, 0.004).box(s * (w / 2 - 0.22), 0, -d / 2 + 0.05, 0.04, h - 0.05, 0.035, 0.005).box(s * (w / 2 - 0.22), 0, d / 2 - 0.05, 0.04, h - 0.05, 0.035, 0.005);
}

export function smallTable(pen: Pen, it: Furniture): void {
  const { w, h, variant: v } = it;
  if (v === 2) {
    // Two chairs, two cups, the crossword and an unsettled matter of who pours.
    table(pen(), w, w, h, WOOD.birch, WOOD.birch, true);
    mug(pen, -0.17, h, 0.08, PAINT.terracotta);
    mug(pen, 0.16, h, -0.06, PAINT.white);
    pen(0.02, h, 0.17, 0.3).use(PAINT.white).lathe(0, 0, 0, [[0, 0], [0.06, 0], [0.09, 0.012], [0.05, 0.006], [0, 0.006]], 18).use(BREAD).blob(0.01, 0.028, 0, 0.036, 0.022, 0.034, 0.25, 9, 2);
    pen.flat('crossword', -0.06, h + 0.004, -0.14, 0.19, 0.19, 0.5, { rough: 0.95 });
    vase(pen, 0.11, h, 0.02, 0.62, PAINT.stone, 3);
    return;
  }
  table(pen(), w, w, h, v ? WOOD.birch : WOOD.oak, v ? WOOD.birch : PAINT.graphite, !v);
  if (v) {
    stack(pen, 0, h, 0.02, 3, 6);
    mug(pen, 0.09, h + 0.084, 0.03, PAINT.sage);
  } else {
    plantlet(pen, 0.05, h, -0.08);
    stack(pen, -0.05, h, 0.1, 2, 3);
  }
}

/** The flat pack that got away: shoes, a bag, whatever ends up by a door. */
export function shoes(pen: Pen, x: number, z: number, yaw: number, f: Finish): void {
  for (const s of [-1, 1]) pen(x, 0, z, yaw).use(f).cushion(s * 0.055, 0, s * 0.015, 0.085, 0.075, 0.25, 0.035, 0.006, 5).use(PAINT.graphite).box(s * 0.055, 0, s * 0.015, 0.09, 0.014, 0.255, 0.006);
}

/** A window that is not one: a lit photograph of the coast, a sill, and somebody's cup. */
export function falseWindow(pen: Pen, w: number, id: 'coast' | 'coast-dusk'): void {
  const h = (w * 460) / 720;
  const b = pen().use(WOOD.birch);
  b.box(0, -0.05, 0.02, w + 0.14, 0.05, 0.05, 0.006).box(0, h, 0.02, w + 0.14, 0.055, 0.05, 0.006);
  for (const x of [-w / 2 - 0.035, w / 2 + 0.035]) b.box(x, 0, 0.02, 0.055, h, 0.05, 0.006);
  b.box(0, 0, 0.026, 0.035, h, 0.034, 0.005).box(0, h * 0.62, 0.026, w, 0.03, 0.034, 0.005).box(0, -0.085, 0.075, w + 0.24, 0.036, 0.17, 0.008);
  pen.sign(id, 0, 0, 0.004, w, 0, { glow: 1.5, rough: 0.6, flags: FLAGS.LAMP }, h);
  // Half a curtain, because the other half was needed upstairs.
  b.use(PAINT.brass).rod([-w / 2 - 0.16, h + 0.12, 0.09], [w / 2 + 0.16, h + 0.12, 0.09], 0.009, 0.009, 7).use(CLOTH.linen).drape(w / 2 - 0.2, w / 2 + 0.13, -0.28, h + 0.12, 0.09, 4, 0.026, 1).drape(-w / 2 - 0.13, -w / 2 + 0.08, -0.28, h + 0.12, 0.09, 3, 0.026, 2);
  mug(pen, w * 0.22, -0.049, 0.09, PAINT.blue);
  const sprig = pen(-w * 0.25, -0.049, 0.09).use(PAINT.pot).cyl(0, 0, 0, 0.045, 0.08, 12, 0.055).flag(FLAG_LEAF);
  for (let i = 0; i < 9; i++) sprig.use(LEAF[i % 4]).leaf([0, 0.07, 0], i * 2.4, 1.2 - (i % 3) * 0.4, 0.13, 0.035, 1.5, 3);
  sprig.flag(0);
}

/** The kitchen chair, and what is under it. */
export function homeChair(pen: Pen, toy: boolean): void {
  chair(pen, WOOD.birch, toy ? CLOTH.amber : CLOTH.steel);
  if (!toy) return;
  const c = pen(0.04, 0, -0.02, 0.7).use(PAINT.red).box(0, 0.022, 0, 0.17, 0.04, 0.08, 0.01).box(-0.012, 0.06, 0, 0.085, 0.034, 0.07, 0.01).use(PAINT.graphite);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.rod([sx * 0.052, 0.022, sz * 0.034], [sx * 0.052, 0.022, sz * 0.047], 0.022, 0.022, 12, true);
}
