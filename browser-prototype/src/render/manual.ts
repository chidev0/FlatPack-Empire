/**
 * The assembly manual. Everything the store sells, drawn the way it comes in
 * the box: thirty degrees, one line weight, no words. The wren does the pointing.
 */
import type { Sku } from '../sim/catalog.ts';
import { type Ctx, disc, INK } from './press.ts';

export type V3 = readonly [number, number, number];
const [CX, CY] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
/** x runs down to the right, z down to the left, y up. */
export const flat = ([x, y, z]: V3): [number, number] => [(x - z) * CX, (x + z) * CY - y];

export interface Style {
  ink: string;
  paper: string;
  /** Faces turned away from the light. */
  shade: string;
  /** The one part of the drawing that gets colour. */
  accent: string;
  /** Line width in drawing units (centimetres). */
  line: number;
}
export const PLAIN: Style = { ink: INK.ink, paper: INK.snow, shade: '#e4dac5', accent: INK.mustard, line: 1.5 };

export interface Piece {
  at?: V3;
  size?: V3;
  /** Where it hangs in the air before it is fitted. */
  from?: V3;
  accent?: boolean;
  /** Anything a box cannot say. The pen is already moved. */
  extra?: (c: Ctx, s: Style) => void;
}

const poly = (c: Ctx, fillWith: string | null, ...p: V3[]): void => {
  c.beginPath();
  p.forEach((v, i) => {
    const [x, y] = flat(v);
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  });
  c.closePath();
  if (fillWith) {
    c.fillStyle = fillWith;
    c.fill();
  }
  c.stroke();
};
export const box = (c: Ctx, s: Style, [x, y, z]: V3, [w, h, d]: V3, accent = false): void => {
  const [X, Y, Z] = [x + w, y + h, z + d];
  poly(c, accent ? s.accent : s.paper, [x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]);
  poly(c, s.shade, [X, y, Z], [X, y, z], [X, Y, z], [X, Y, Z]);
  poly(c, accent ? s.accent : s.paper, [x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]);
};
/** Upright cylinder. A circle on the floor is a flat ellipse on the page. */
export const drum = (c: Ctx, s: Style, [x, y, z]: V3, r: number, h: number, top = r, fillWith = s.paper): void => {
  const [px, py] = flat([x, y, z]);
  const [a, b] = [1.2247, 0.7071];
  c.beginPath();
  c.ellipse(px, py, r * a, r * b, 0, 0, Math.PI);
  c.lineTo(px - top * a, py - h);
  c.ellipse(px, py - h, top * a, top * b, 0, Math.PI, 0, true);
  c.closePath();
  c.fillStyle = fillWith;
  c.fill();
  c.stroke();
  c.beginPath();
  c.ellipse(px, py - h, top * a, top * b, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();
};
const line = (c: Ctx, ...p: V3[]): void => {
  c.beginPath();
  p.forEach((v, i) => (i ? c.lineTo(...flat(v)) : c.moveTo(...flat(v))));
  c.stroke();
};

/** Draws pieces in order, `k` of the way to being finished. Unfitted ones trail a dashed line to where they belong. */
export function assemble(c: Ctx, pieces: readonly Piece[], k: number, s: Style = PLAIN): void {
  c.save();
  c.strokeStyle = s.ink;
  c.lineWidth = s.line;
  c.lineJoin = c.lineCap = 'round';
  for (const p of pieces) {
    const off: V3 = p.from ? [p.from[0] * (1 - k), p.from[1] * (1 - k), p.from[2] * (1 - k)] : [0, 0, 0];
    if (p.from && k < 0.98 && p.at && p.size) {
      c.save();
      c.setLineDash([s.line * 3, s.line * 2.6]);
      c.lineWidth = s.line * 0.7;
      const [x, y, z] = p.at;
      const [w, h, d] = p.size;
      const corners: V3[] = off[1] > 0 ? [[x, y, z + d], [x + w, y, z + d], [x + w, y, z]] : off[0] !== 0 ? [[off[0] > 0 ? x : x + w, y, z + d], [off[0] > 0 ? x : x + w, y + h, z + d]] : [[x, y, z], [x + w, y, z], [x + w, y + h, z]];
      for (const q of corners) line(c, q, [q[0] + off[0], q[1] + off[1], q[2] + off[2]]);
      c.restore();
    }
    c.save();
    c.translate(...flat(off));
    if (p.at && p.size) box(c, s, p.at, p.size, p.accent);
    p.extra?.(c, s);
    c.restore();
  }
  c.restore();
}

// ---------------------------------------------------------------- the range

const T = 5;
const [W, H, D] = [104, 150, 40];
const row = (H - T) / 3;
const knob = (at: V3) => (c: Ctx, s: Style): void => disc(c, s.ink, ...flat(at), s.line * 1.3);
const dome = (at: V3, r: number, tall: number, inside = true) => (c: Ctx, s: Style): void => {
  const [x, y] = flat(at);
  c.beginPath();
  c.moveTo(x - r * 1.2247, y);
  c.bezierCurveTo(x - r * 1.18, y - tall * 0.95, x - r * 0.42, y - tall * 1.04, x, y - tall * 1.04);
  c.bezierCurveTo(x + r * 0.42, y - tall * 1.04, x + r * 1.18, y - tall * 0.95, x + r * 1.2247, y);
  c.ellipse(x, y, r * 1.2247, r * 0.7071, 0, 0, Math.PI);
  c.closePath();
  c.fillStyle = s.accent;
  c.fill();
  c.stroke();
  if (!inside) return;
  c.beginPath();
  c.ellipse(x, y, r * 1.2247, r * 0.7071, 0, 0, Math.PI * 2);
  c.stroke();
};
const cup = (at: V3, accent = false) => (c: Ctx, s: Style): void => {
  const [x, y] = flat([at[0], at[1] + 7, at[2]]);
  c.beginPath();
  c.ellipse(x + 11, y + 1, 4.6, 5, 0, -1.4, 1.7);
  c.stroke();
  drum(c, s, at, 7.4, 13, 8.6, accent ? s.accent : s.paper);
};

export const DRAWN: Partial<Record<Sku, { pieces: readonly Piece[]; size: V3 }>> = {
  'SHELF-70': {
    size: [W, H, D],
    pieces: [
      { at: [0, 0, 0], size: [T, H, D] },
      { at: [T, 0, 0], size: [W - 2 * T, T, D] },
      { at: [W / 2 - T / 2, T, 0], size: [T, row - T, D] },
      { at: [T, row, 0], size: [W - 2 * T, T, D] },
      { at: [W / 2 - T / 2, row + T, 0], size: [T, row - T, D] },
      { at: [T, row * 2, 0], size: [W - 2 * T, T, D], from: [0, 0, 74], accent: true },
      { at: [W / 2 - T / 2, row * 2 + T, 0], size: [T, row - T, D] },
      { at: [W - T, 0, 0], size: [T, H, D] },
      { at: [-1, H, -1], size: [W + 2, T, D + 2], from: [0, 46, 0] },
    ],
  },
  'DESK-120': {
    size: [120, 74, 60],
    pieces: [
      { at: [3, 0, 3], size: [4, 70, 4] },
      { at: [113, 0, 3], size: [4, 70, 4] },
      { at: [3, 0, 53], size: [4, 70, 4] },
      { at: [70, 52, 8], size: [40, 17, 48], from: [0, 0, 62], accent: true, extra: knob([90, 61, 56]) },
      { at: [113, 0, 53], size: [4, 70, 4] },
      { at: [0, 70, 0], size: [120, 4, 60], from: [0, 44, 0] },
    ],
  },
  'SOFA-300': {
    size: [220, 80, 90],
    pieces: [
      { at: [6, 0, 80], size: [5, 10, 5] },
      { at: [209, 0, 6], size: [5, 10, 5] },
      { at: [209, 0, 80], size: [5, 10, 5] },
      { at: [0, 10, 0], size: [220, 22, 90] },
      { at: [0, 32, 0], size: [220, 46, 20] },
      { at: [0, 32, 20], size: [20, 26, 70], from: [-46, 0, 0] },
      { at: [20, 32, 20], size: [90, 15, 70] },
      { at: [110, 32, 20], size: [90, 15, 70], from: [0, 54, 0], accent: true },
      { at: [23, 47, 20], size: [84, 34, 15] },
      { at: [200, 32, 20], size: [20, 26, 70], from: [46, 0, 0] },
    ],
  },
  'MIRR-80': {
    size: [80, 170, 6],
    pieces: [
      { at: [0, 0, 0], size: [7, 170, 6] },
      { at: [7, 0, 0], size: [66, 7, 6] },
      { at: [7, 163, 0], size: [66, 7, 6] },
      {
        at: [7, 7, 1], size: [66, 156, 3], from: [0, 0, 78], accent: true,
        extra: (c, s) => {
          c.save();
          c.strokeStyle = s.paper;
          c.lineWidth = s.line * 2.2;
          line(c, [18, 84, 4], [44, 134, 4]);
          line(c, [30, 78, 4], [58, 132, 4]);
          c.restore();
        },
      },
      { at: [73, 0, 0], size: [7, 170, 6], from: [40, 0, 0] },
    ],
  },
  'LAMP-40': {
    size: [44, 66, 44],
    pieces: [
      { extra: (c, s) => drum(c, s, [0, 0, 0], 13, 3) },
      { extra: (c, s) => drum(c, s, [0, 3, 0], 1.6, 44) },
      { extra: (c, s) => (disc(c, s.paper, ...flat([0, 52, 0]), 5.4), c.beginPath(), c.arc(...flat([0, 52, 0]), 5.4, 0, 7), c.stroke()) },
      { extra: (c, s) => (c.save(), c.setLineDash([s.line * 3, s.line * 2.6]), (c.lineWidth = s.line * 0.7), line(c, [0, 58, 0], [0, 78, 0]), c.restore()) },
      { extra: dome([0, 78, 0], 20, 27) },
    ],
  },
  'WARD-210': {
    size: [120, 208, 58],
    pieces: [
      { at: [4, 0, 50], size: [5, 8, 5] },
      { at: [111, 0, 4], size: [5, 8, 5] },
      { at: [111, 0, 50], size: [5, 8, 5] },
      {
        at: [0, 8, 0], size: [120, 200, 58],
        extra: (c, s) => {
          // The half nobody has shut yet: a rail, and the other coat.
          poly(c, s.shade, [5, 13, 58], [58, 13, 58], [58, 203, 58], [5, 203, 58]);
          line(c, [5, 186, 58], [58, 186, 58]);
          line(c, [5, 48, 58], [58, 48, 58]);
          const p = (x: number, y: number): [number, number] => flat([x, y, 58]);
          c.beginPath();
          c.moveTo(...p(32, 186));
          c.lineTo(...p(32, 178));
          c.lineTo(...p(18, 166));
          c.lineTo(...p(14, 92));
          c.lineTo(...p(48, 92));
          c.lineTo(...p(46, 166));
          c.lineTo(...p(32, 178));
          c.fillStyle = s.paper;
          c.fill();
          c.stroke();
          line(c, [32, 178, 58], [31, 92, 58]);
        },
      },
      { at: [60, 13, 58], size: [56, 190, 4], from: [0, 0, 52], accent: true, extra: knob([67, 104, 62]) },
    ],
  },
  'BIRCH-PALLET': {
    size: [120, 84, 100],
    pieces: [
      { at: [0, 0, 0], size: [120, 3, 100] },
      { at: [0, 3, 0], size: [120, 9, 12] },
      { at: [0, 3, 44], size: [120, 9, 12] },
      { at: [0, 3, 88], size: [120, 9, 12] },
      { at: [0, 12, 0], size: [120, 3, 100] },
      ...[0, 1, 2, 3, 4, 5].map((i): Piece => ({ at: [3, 15 + i * 9, 3], size: [114, 9, 94], ...(i === 5 && { from: [0, 40, 0] as const, accent: true }) })),
      { extra: (c) => [28, 86].forEach((x) => line(c, [x, 15, 97], [x, 60, 97])) },
    ],
  },
  'CUP-06': {
    size: [62, 40, 40],
    pieces: [
      { extra: cup([0, 0, 0]) }, { extra: cup([24, 0, 0]) }, { extra: cup([0, 15, 0]) }, { extra: cup([0, 0, 24]) }, { extra: cup([24, 0, 24]) },
      { extra: cup([56, 0, 10], true) },
    ],
  },
};

/** Fits a drawing into a box on the page, bottom centre at x, y. */
export function picture(c: Ctx, sku: Sku, x: number, y: number, w: number, h: number, k = 0.0, s: Style = PLAIN): void {
  const d = DRAWN[sku];
  if (!d) return;
  // Measure by asking every corner of every piece where it would land.
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (p: V3): void => {
    const [px, py] = flat(p);
    b[0] = Math.min(b[0], px);
    b[1] = Math.min(b[1], py);
    b[2] = Math.max(b[2], px);
    b[3] = Math.max(b[3], py);
  };
  for (const p of d.pieces) {
    if (!p.at || !p.size) continue;
    const f = p.from ?? [0, 0, 0];
    for (const i of [0, 1]) for (const j of [0, 1]) for (const l of [0, 1]) grow([p.at[0] + p.size[0] * i + f[0] * (1 - k), p.at[1] + p.size[1] * j + f[1] * (1 - k), p.at[2] + p.size[2] * l + f[2] * (1 - k)]);
  }
  if (b[0] === Infinity) for (const p of [[-d.size[0] / 2, 0, -d.size[2] / 2], [d.size[0], 0, d.size[2] / 2], [0, d.size[1] * 1.6, 0]] as V3[]) grow(p);
  const scale = Math.min(w / (b[2] - b[0]), h / (b[3] - b[1]));
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.translate(-(b[0] + b[2]) / 2, -b[3]);
  assemble(c, d.pieces, k, { ...s, line: s.line / scale });
  c.restore();
}

// ---------------------------------------------------------------- the wren

export interface WrenStyle {
  ink: string;
  body: string;
  key: string;
  /** Mirror, so it looks left. */
  flip?: boolean;
  tilt?: number;
  /** Line weight relative to normal. */
  line?: number;
  /** Beak open: it has an opinion. */
  sings?: boolean;
}
export const WREN: WrenStyle = { ink: INK.ink, body: INK.snow, key: INK.mustard };

/** Round bird, cocked tail. The tail is the little key. Drawn about s across, feet at (x, y). */
export function wren(c: Ctx, x: number, y: number, s: number, o: WrenStyle = WREN): void {
  c.save();
  c.translate(x, y);
  c.scale(((o.flip ? -1 : 1) * s) / 100, s / 100);
  c.translate(-52, -98);
  if (o.tilt) {
    c.translate(52, 60);
    c.rotate(o.tilt);
    c.translate(-52, -60);
  }
  const lw = 4 * (o.line ?? 1);
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = o.ink;
  c.lineWidth = lw;
  // Legs first, then the tail, then everything the feathers cover.
  c.stroke(new Path2D('M48 80 L45 96 M37 98 L45 96 L54 98 M61 79 L62 96 M54 98 L62 96 L71 98'));
  const tail = new Path2D('M36 56 L15 44 L27 9');
  c.lineJoin = 'round';
  c.lineCap = 'butt';
  c.lineWidth = 11 + lw * 1.6;
  c.stroke(tail);
  c.strokeStyle = o.key;
  c.lineWidth = 11;
  c.save();
  c.stroke(new Path2D('M36 56 L15 44 L26.4 10.8'));
  c.restore();
  c.strokeStyle = o.ink;
  c.lineWidth = lw * 0.55;
  c.stroke(new Path2D('M34 54.8 L16 44.6 L27.2 12'));
  c.lineCap = 'round';
  c.lineWidth = lw;
  const body = new Path2D('M81 39 C79 23 60 17 47 27 C36 35 30 43 22 52 C24 73 42 86 59 81 C77 76 86 58 81 39 Z');
  c.fillStyle = o.body;
  c.fill(body);
  c.stroke(body);
  // Beak, eye, the pale stripe every wren wears over it, and a wing.
  c.fillStyle = o.key;
  const beak = o.sings ? new Path2D('M80.6 35 L97 30 L83 40.5 L95 47 L81.4 45 Z') : new Path2D('M80.6 36 L97 41.5 L81.6 46 Z');
  c.fill(beak);
  c.stroke(beak);
  disc(c, o.ink, 68, 38, 3.4 * Math.max(1, (o.line ?? 1) * 0.9));
  c.stroke(new Path2D('M35 50 C40 66 58 68 63 52 M43 55 C47 60 53 60 57 54'));
  c.restore();
}

/** One footprint, toes towards the top. A line of these is how you find the restaurant. */
export function track(c: Ctx, w: number, h: number, color: string): void {
  c.clearRect(0, 0, w, h);
  c.save();
  c.scale(w / 100, h / 130);
  c.strokeStyle = color;
  c.lineWidth = 11;
  c.lineCap = 'round';
  c.stroke(new Path2D('M50 122 L50 14 M50 74 L16 30 M50 74 L84 30'));
  c.restore();
}
