/**
 * Print shop. Every sign, poster, carton and floor marking in the building,
 * printed once on two big sheets. Prices, the roster and anything with a date
 * on it live on a third, smaller one that is reprinted while the store is open.
 */
import type { WebGLRenderer, CanvasTexture } from 'three';
import { CATALOG, type Sku, SKUS } from '../sim/catalog.ts';
import { RACK_BAYS, RACKS, STORE, ZONES } from '../sim/layout.ts';
import { hand } from './hand.ts';
import { assemble, box, drum, flat, picture, type Piece, PLAIN, type Style, track, wren, WREN } from './manual.ts';
import { arrow, barcode, type Cell, type Ctx, disc, type Draw, fill, fit, HEAD, INK, round, Sheet, TEXT, toTexture, write } from './press.ts';

export { Prints } from './press.ts';
export type { Cell, SignOptions } from './press.ts';

// ---------------------------------------------------------------- pieces of layout everything shares

/** Title, rule, and up to three lines with an arrow in a mustard block. Quarter turns: 0 on, 1 right, 2 back, 3 left. */
const guide = (lines: readonly (readonly [string, number])[], bg: string = INK.pine, ink: string = INK.linen): Draw => (c, w, h) => {
  fill(c, bg, 0, 0, w, h);
  const step = h / lines.length;
  lines.forEach(([text, turn], i) => {
    if (i) fill(c, 'rgba(239,229,209,.22)', 0, i * step - 1, w, 2);
    fill(c, INK.mustard, 0, i * step + (i ? 1 : 0), step, step - (i ? 1 : 0));
    arrow(c, step / 2, i * step + step / 2, step * 0.56, turn, INK.ink, 0.15);
    fit(c, text, step + 26, i * step + step * 0.66, w - step - 46, { size: step * 0.46, weight: 680, color: ink, tracking: -0.6 });
  });
};
/** A name over a department, with the wren sitting on the line if it feels like it. */
const heading = (text: string, bg: string, ink: string, bird = false): Draw => (c, w, h) => {
  fill(c, bg, 0, 0, w, h);
  fit(c, text, h * 0.34, h * 0.66, w - h * (bird ? 1.35 : 0.6), { size: h * 0.52, weight: 740, color: ink, tracking: -h * 0.012 });
  if (bird) wren(c, w - h * 0.52, h * 0.86, h * 0.72, { ink: INK.ink, body: bg === INK.linen ? INK.snow : INK.linen, key: INK.mustard, flip: true });
};
const lettering = (words: readonly string[], size: number, color: string, weight = 780): Draw => (c, w, h) => {
  c.clearRect(0, 0, w, h);
  words.forEach((line, i) => write(c, line, 6, size * 0.98 + i * size * 1.12, { size, weight, color, tracking: size > 100 ? -size * 0.035 : -1 }));
};
/** A card torn off a pad: warm paper, a pin, somebody's handwriting. */
const note = (lines: readonly string[], size: number, color: string = '#2c4470', bg = '#f4ead0'): Draw => (c, w, h) => {
  fill(c, bg, 0, 0, w, h);
  fill(c, 'rgba(120,90,50,.10)', 0, h - 6, w, 6);
  lines.forEach((l, i) => hand(c, l, 20, 26 + size + i * size * 1.75, { size, color, seed: i * 7 + l.length, shake: 0.6 }));
};

// ---------------------------------------------------------------- the big pictures

/** What the rest of the shelves are full of. Nobody has ever sold out of any of it. */
interface Tail {
  title: string;
  code: string;
  pieces: readonly Piece[];
}
const TAIL: readonly Tail[] = [
  {
    title: 'Quiet Drawer', code: 'CHST-90',
    pieces: [
      { at: [4, 0, 40], size: [4, 8, 4] }, { at: [82, 0, 4], size: [4, 8, 4] }, { at: [82, 0, 40], size: [4, 8, 4] },
      { at: [0, 8, 0], size: [90, 70, 48] }, { at: [4, 34, 48], size: [82, 18, 3] }, { at: [4, 56, 48], size: [82, 18, 3] }, { at: [4, 12, 30], size: [82, 18, 48], accent: true },
    ],
  },
  {
    title: 'Extra Leaf', code: 'TABL-160',
    pieces: [
      { at: [6, 0, 6], size: [5, 70, 5] }, { at: [149, 0, 6], size: [5, 70, 5] }, { at: [6, 0, 74], size: [5, 70, 5] }, { at: [149, 0, 74], size: [5, 70, 5] },
      { at: [0, 70, 0], size: [58, 4, 85] }, { at: [58, 84, 0], size: [44, 4, 85], accent: true }, { at: [102, 70, 0], size: [58, 4, 85] },
    ],
  },
  {
    title: 'Eight Legs', code: 'STOO-2',
    pieces: [0, 54].flatMap((x): Piece[] => [
      { at: [x + 2, 0, 2], size: [4, 42, 4] }, { at: [x + 30, 0, 2], size: [4, 42, 4] }, { at: [x + 2, 0, 30], size: [4, 42, 4] }, { at: [x + 30, 0, 30], size: [4, 42, 4] },
      { at: [x, 42, 0], size: [36, 4, 36], accent: x > 0 },
    ]),
  },
];
/** Which printed face a carton carries: products first, then the long tail, then plain freight. */
const FACES: readonly (Sku | Tail | null)[] = ['SHELF-70', 'DESK-120', 'SOFA-300', 'WARD-210', 'MIRR-80', 'LAMP-40', 'BIRCH-PALLET', 'CUP-06', ...TAIL, null];
export const labelFor = (sku: Sku): number => FACES.indexOf(sku);
export const TAIL_FACES: readonly number[] = TAIL.map((t) => FACES.indexOf(t));
export const FREIGHT_FACE = FACES.length - 1;

/** Aisle and first bin for a product, the way the shelf edge and the shopping list both print it. */
export function binsOf(sku: Sku): string {
  const k = RACKS.find((q) => q.sku === sku && q.id.startsWith('aisle'));
  if (k) return `${k.placard}·${String(k.own[0] + 1).padStart(2, '0')}–${String(k.own[1] + 1).padStart(2, '0')}`;
  return sku === 'BIRCH-PALLET' ? 'Bay 1' : sku === 'CUP-06' ? 'Market' : 'Upstairs';
}

/** Cardboard is printed in one ink. The board is the paper. */
const BOARD: Style = { ink: 'rgba(48,34,22,.88)', paper: 'rgba(255,243,222,.22)', shade: 'rgba(48,34,22,.16)', accent: 'rgba(48,34,22,.30)', line: 3.6 };
function cartonFace(c: Ctx, w: number, h: number, face: Sku | Tail | null, k: number): void {
  c.clearRect(0, 0, w, h);
  const ink = BOARD.ink;
  if (!face) {
    wren(c, w * 0.5, h * 0.62, w * 0.42, { ink, body: 'rgba(255,243,222,.25)', key: 'rgba(255,243,222,.25)', line: 1.2 });
    write(c, 'This way up, as a rule', w * 0.5, h * 0.76, { size: 32, weight: 600, color: ink, align: 'center' });
    return;
  }
  const [title, code] = typeof face === 'string' ? [CATALOG[face].title, face] : [face.title, face.code];
  fit(c, title, 34, 92, w - 70, { size: 70, weight: 780, color: ink, tracking: -2.4 });
  write(c, code, 37, 128, { size: 27, weight: 620, color: ink, font: TEXT, tracking: 0.6 });
  if (typeof face === 'string') picture(c, face, w * 0.4, h - 44, w * 0.6, h * 0.56, 0.35, BOARD);
  else {
    c.save();
    c.translate(w * 0.36, h - 64);
    c.scale(1.7, 1.7);
    c.translate(...flat([-45, 0, -25]));
    assemble(c, face.pieces, 0, { ...BOARD, line: 2.1 });
    c.restore();
  }
  // Handling marks: two birds, one box.
  wren(c, w - 78, h - 200, 58, { ink, body: 'rgba(0,0,0,0)', key: 'rgba(0,0,0,0)', line: 1.5 });
  arrow(c, w - 78, h - 292, 46, 0, ink, 0.16);
  round(c, INK.paper, w - 190, h - 168, 160, 128, 4);
  fill(c, [INK.pine, INK.mustard, INK.sage, INK.cobalt, INK.clay, INK.moss, INK.birch, INK.graphite][k % 8], w - 190, h - 168, 160, 18);
  barcode(c, w - 178, h - 138, 134, 48, k);
  write(c, typeof face === 'string' ? binsOf(face) : `PV ${2071 + k * 37}`, w - 178, h - 58, { size: 24, weight: 700, color: INK.ink, font: TEXT });
}

const WASH: readonly string[] = ['#c9d2c0', '#d9b98f', '#b9c6d6', '#e2c98f', '#d7a88d', '#bfc9c4'];

/** The rack ends. Six sheets of the manual, five metres tall, numbered in the order you will give up. */
const page = (n: number, sku: Sku): Draw => (c, w, h) => {
  fill(c, INK.paper, 0, 0, w, h);
  write(c, `${n}`, w * 0.075, h * 0.275, { size: h * 0.31, weight: 800, color: INK.ink, tracking: -8 });
  // One wash of colour behind the drawing, as if there had been money for a second ink.
  disc(c, WASH[n - 1], w * 0.55, h * 0.565, w * 0.395);
  picture(c, sku, w * 0.5, h * 0.775, w * 0.8, h * 0.4, [0.1, 0.25, 0.35, 0.6, 0.3, 0.2][n - 1], { ...PLAIN, line: 3.4, accent: [INK.sage, INK.mustard, INK.cobalt, INK.mustard, INK.clay, INK.pine][n - 1] });
  fit(c, CATALOG[sku].title, w * 0.075, h * 0.862, w * 0.85, { size: h * 0.056, weight: 760, color: INK.ink, tracking: -1.6 });
  write(c, `${sku}  ·  bins ${binsOf(sku).split('·')[1]}`, w * 0.08, h * 0.897, { size: h * 0.0205, weight: 560, color: '#6a655a', font: TEXT });
  fill(c, INK.ink, w * 0.075, h * 0.925, w * 0.85, 3);
  wren(c, w * 0.15, h * 0.982, h * 0.045, WREN);
  const needs = ['Two people. Friends, for now.', 'One person, one evening.', 'Hold it level. No, level.', 'Bulb not included. Sorry.', 'Nine screws. Count them.', 'Do the doors last.'][n - 1];
  write(c, needs, w * 0.26, h * 0.966, { size: h * 0.0215, weight: 520, color: INK.ink, font: TEXT });
};

/** Wall art for the rooms: flat shapes, four inks, no captions. */
const PRINTS: readonly Draw[] = [
  (c, w, h) => {
    fill(c, '#ead9bb', 0, 0, w, h);
    disc(c, INK.clay, w * 0.62, h * 0.36, w * 0.19);
    for (const [y, col, a] of [[0.56, '#93a593', 0.05], [0.68, '#56766a', 0.08], [0.8, INK.pine, 0.04]] as const) {
      c.fillStyle = col;
      c.beginPath();
      c.moveTo(0, h);
      c.lineTo(0, h * y);
      for (let i = 0; i <= 8; i++) c.lineTo((w * i) / 8, h * (y + a * Math.sin(i * 1.9 + y * 20)));
      c.lineTo(w, h);
      c.fill();
    }
  },
  (c, w, h) => {
    fill(c, INK.linen, 0, 0, w, h);
    c.strokeStyle = INK.pine;
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(w * 0.5, h * 0.92);
    c.quadraticCurveTo(w * 0.46, h * 0.5, w * 0.54, h * 0.12);
    c.stroke();
    for (let i = 0; i < 7; i++) {
      const y = h * (0.2 + i * 0.1);
      for (const s of [-1, 1]) {
        c.save();
        c.translate(w * 0.5, y + (s > 0 ? 18 : 0));
        c.rotate(s * (0.95 - i * 0.05));
        c.fillStyle = [INK.pine, INK.sage, INK.mustard][(i * 2 + (s > 0 ? 1 : 0)) % 3];
        c.beginPath();
        c.ellipse(0, -w * 0.17, w * 0.052, w * (0.13 + i * 0.008), 0, 0, 7);
        c.fill();
        c.restore();
      }
    }
  },
  (c, w, h) => {
    fill(c, INK.cobalt, 0, 0, w, h);
    disc(c, INK.linen, w * 0.5, h * 0.36, w * 0.25);
    disc(c, INK.cobalt, w * 0.6, h * 0.32, w * 0.22);
    c.strokeStyle = '#a9bad4';
    c.lineWidth = 6;
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      for (let x = 0; x <= w; x += 8) c.lineTo(x, h * (0.7 + i * 0.055) + Math.sin(x * 0.03 + i) * 9);
      c.stroke();
    }
  },
  (c, w, h) => {
    fill(c, '#ded3bb', 0, 0, w, h);
    disc(c, '#e8c58c', w * 0.72, h * 0.2, w * 0.13);
    for (let i = 0; i < 6; i++) {
      const x = w * (0.06 + i * 0.165);
      fill(c, INK.snow, x, 0, w * 0.075, h);
      c.fillStyle = INK.ink;
      for (let k = 0; k < 9; k++) c.fillRect(x + ((i * 13 + k * 29) % 9), h * ((k * 0.113 + i * 0.047) % 1), w * (0.03 + ((k * 7 + i) % 3) * 0.013), 6);
    }
  },
  (c, w, h) => {
    fill(c, INK.linen, 0, 0, w, h);
    const inks = [INK.clay, INK.mustard, INK.pine, INK.cobalt];
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 4; x++) {
        c.fillStyle = inks[(x * 3 + y * 5) % 4];
        c.beginPath();
        c.arc(w * (0.125 + x * 0.25), h * (0.15 + y * 0.2), w * 0.105, Math.PI * ((x + y) % 2), Math.PI * (((x + y) % 2) + 1));
        c.fill();
      }
    }
  },
  (c, w, h) => {
    fill(c, '#c97b58', 0, 0, w, h);
    c.fillStyle = INK.linen;
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(w * (0.2 + i * 0.22), h * 0.7);
      c.lineTo(w * (0.31 + i * 0.22), h * (0.28 + i * 0.09));
      c.lineTo(w * (0.42 + i * 0.22), h * 0.7);
      c.fill();
    }
    fill(c, '#7d3f2b', w * 0.12, h * 0.71, w * 0.76, h * 0.03);
  },
  (c, w, h) => {
    fill(c, INK.pine, 0, 0, w, h);
    disc(c, '#e2c98f', w * 0.5, h * 0.45, w * 0.36);
    wren(c, w * 0.5, h * 0.66, w * 0.66, { ink: INK.ink, body: INK.snow, key: INK.mustard });
    fill(c, INK.ink, w * 0.14, h * 0.662, w * 0.72, 4);
  },
  (c, w, h) => {
    // A chair, before and during. There is no after.
    fill(c, INK.snow, 0, 0, w, h);
    const s: Style = { ...PLAIN, line: 2.2, accent: '#e2b9a2' };
    c.save();
    c.translate(w * 0.5, h * 0.8);
    c.scale(2.05, 2.05);
    c.translate(...flat([-22, 0, -22]));
    assemble(c, [
      { at: [0, 0, 0], size: [4, 84, 4] }, { at: [40, 0, 0], size: [4, 84, 4], from: [34, 0, 0] }, { at: [4, 60, 0], size: [36, 18, 3], from: [0, 30, 0], accent: true },
      { at: [0, 0, 40], size: [4, 42, 4], from: [0, 0, 26] }, { at: [40, 0, 40], size: [4, 42, 4] }, { at: [0, 42, 0], size: [44, 4, 44], from: [0, 16, 0] },
    ], 0.1, s);
    c.restore();
    write(c, '4', w * 0.09, h * 0.13, { size: h * 0.11, weight: 800, color: INK.ink });
  },
];

/** The coast at Port Verran, for rooms that have no window and need one. */
const coast = (dusk: boolean): Draw => (c, w, h) => {
  const sky = c.createLinearGradient(0, 0, 0, h * 0.62);
  for (const [at, col] of dusk ? [[0, '#53678a'], [0.6, '#c79d93'], [1, '#f0c795']] as const : [[0, '#a9bfc9'], [0.7, '#dbe0d8'], [1, '#f1e2c4']] as const) sky.addColorStop(at, col);
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  disc(c, dusk ? '#f7d9a6' : '#fbf1d8', w * 0.68, h * 0.5, h * 0.055);
  const ridge = (y: number, a: number, f: number, col: string): void => {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) c.lineTo(x, h * (y + a * Math.sin(x * 0.006 * f + f) + a * 0.5 * Math.sin(x * 0.019 * f)));
    c.lineTo(w, h);
    c.fill();
  };
  ridge(0.55, 0.035, 1, dusk ? '#6f7796' : '#93a9ad');
  ridge(0.6, 0.02, 1.7, dusk ? '#565f7f' : '#7c9596');
  fill(c, dusk ? '#48587c' : '#8fa8ab', 0, h * 0.63, w, h * 0.37);
  for (let i = 0; i < 26; i++) fill(c, dusk ? 'rgba(247,217,166,.35)' : 'rgba(251,246,230,.5)', w * (0.52 + ((i * 37) % 32) / 100), h * (0.645 + i * 0.0105), 14 + ((i * 53) % 40), 2);
  // An island with one house on it. The light is on.
  c.fillStyle = '#34423f';
  c.beginPath();
  c.ellipse(w * 0.24, h * 0.69, w * 0.13, h * 0.045, 0, Math.PI, 0);
  c.fill();
  fill(c, '#9c4a36', w * 0.225, h * 0.605, w * 0.035, h * 0.045);
  fill(c, '#23272b', w * 0.22, h * 0.596, w * 0.045, h * 0.012);
  fill(c, '#ffd68e', w * 0.236, h * 0.62, w * 0.01, h * 0.014);
};

/** Training cards for the staff corridor. Drawn, because nobody reads. */
const card = (n: string, title: string, foot: string, draw: Draw): Draw => (c, w, h) => {
  fill(c, INK.snow, 0, 0, w, h);
  c.strokeStyle = INK.ink;
  c.lineWidth = 5;
  c.strokeRect(9, 9, w - 18, h - 18);
  write(c, n, 26, 92, { size: 86, weight: 800, color: INK.ink });
  write(c, title, 92, 62, { size: 34, weight: 720, color: INK.ink, tracking: -0.8 });
  c.save();
  c.translate(0, 112);
  draw(c, w, h - 180);
  c.restore();
  write(c, foot, 26, h - 30, { size: 23, weight: 520, color: '#4d4a43', font: TEXT });
};
const cross = (c: Ctx, x: number, y: number, r: number): void => {
  c.strokeStyle = INK.clay;
  c.lineWidth = 11;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x - r, y - r);
  c.lineTo(x + r, y + r);
  c.moveTo(x + r, y - r);
  c.lineTo(x - r, y + r);
  c.stroke();
};
/** Side view of an open trailer, loaded, with the order things have to come out in. */
const trailer = (c: Ctx, x: number, y: number, w: number, ink: string, paper: string, accent: string): void => {
  const h = w * 0.36;
  c.strokeStyle = ink;
  c.lineWidth = 5;
  c.lineJoin = 'round';
  c.fillStyle = paper;
  c.fillRect(x, y - h, w, h);
  c.strokeRect(x, y - h, w, h);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const bw = (w - 24) / n - 8;
    const bh = h * (0.5 + ((i * 3) % 4) * 0.1);
    c.fillStyle = i === n - 1 ? accent : paper;
    c.fillRect(x + 12 + i * (bw + 8), y - bh - 5, bw, bh);
    c.strokeRect(x + 12 + i * (bw + 8), y - bh - 5, bw, bh);
    write(c, `${n - i}`, x + 12 + i * (bw + 8) + bw / 2, y - bh / 2 + 9, { size: 36, weight: 760, color: ink, align: 'center' });
  }
  for (const q of [0.14, 0.26, 0.86]) {
    disc(c, ink, x + w * q, y + 16, 15);
    disc(c, paper, x + w * q, y + 16, 5);
  }
};

function pictures(s: Sheet): void {
  FACES.forEach((f, k) => s.paint((k % 4) * 512, Math.floor(k / 4) * 512, 512, 512, (c, w, h) => cartonFace(c, w, h, f, k)));
  (['SOFA-300', 'DESK-120', 'MIRR-80', 'LAMP-40', 'SHELF-70', 'WARD-210'] as const).forEach((sku, i) => s.put(`page-${i + 1}`, 460, 1100, page(i + 1, sku)));
  PRINTS.forEach((draw, i) => s.put(`print-${i}`, 300, 420, draw));
  s.put('coast', 720, 460, coast(false));
  s.put('coast-dusk', 720, 460, coast(true));
  s.put('truck', 1500, 275, (c, w, h) => {
    fill(c, INK.pine, 0, 0, w, h);
    fill(c, INK.mustard, 0, h - 22, w, 22);
    wren(c, 170, h - 34, 218, { ink: INK.ink, body: INK.linen, key: INK.mustard });
    write(c, 'Flatpack Empire', 312, 150, { size: 138, weight: 800, tracking: -5 });
    write(c, 'Some assembly. Always.', 318, 210, { size: 50, weight: 500, color: '#c9d3c4' });
  });
  s.put('pallas', 1100, 305, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    write(c, 'PALLAS', 16, 184, { size: 212, weight: 600, color: '#ded8ff', tracking: 22 });
    write(c, 'We already know what you need.', 28, 266, { size: 56, weight: 450, color: '#bdb3f5' });
  });
  s.put('flag-0', 230, 690, (c, w, h) => {
    fill(c, INK.pine, 0, 0, w, h);
    wren(c, w * 0.52, h * 0.4, w * 0.8, { ink: INK.ink, body: INK.linen, key: INK.mustard });
    ['Come', 'in and', 'warm', 'up.'].forEach((t, i) => write(c, t, 24, h * 0.6 + i * 58, { size: 56, weight: 760, tracking: -1.5 }));
  });
  s.put('flag-1', 230, 690, (c, w, h) => {
    fill(c, INK.mustard, 0, 0, w, h);
    c.strokeStyle = INK.ink;
    c.lineWidth = 30;
    c.lineJoin = 'round';
    c.stroke(new Path2D('M64 90 L64 330 Q64 356 90 356 L168 356'));
    ['Some', 'assembly.', 'Always.'].forEach((t, i) => fit(c, t, 22, h * 0.68 + i * 54, w - 40, { size: 48, weight: 760, color: INK.ink, tracking: -1.4 }));
  });
  s.put('flag-2', 230, 690, (c, w, h) => {
    fill(c, INK.linen, 0, 0, w, h);
    disc(c, INK.clay, w * 0.5, h * 0.27, w * 0.27);
    fill(c, INK.linen, 0, h * 0.285, w, h * 0.13);
    fill(c, INK.cobalt, 0, h * 0.285, w, 9);
    ['Open', 'late.', 'Dark', 'early.'].forEach((t, i) => write(c, t, 24, h * 0.55 + i * 60, { size: 58, weight: 760, color: INK.ink, tracking: -1.5 }));
  });

  s.put('card-lift', 400, 540, card('1', 'Heavy things', 'Ask. Somebody always says yes.', (c, w) => {
    const crate = (x: number, y: number, k: number): void => {
      c.save();
      c.translate(x, y);
      c.scale(k, k);
      c.strokeStyle = INK.ink;
      c.lineWidth = 2;
      box(c, PLAIN, [-50, 0, -15], [100, 34, 30]);
      c.restore();
    };
    crate(w * 0.42, 108, 0.86);
    wren(c, w * 0.2, 150, 84, { ...WREN, tilt: -0.25, sings: true });
    cross(c, w * 0.78, 92, 27);
    fill(c, INK.ink, 26, 180, w - 52, 3);
    crate(w * 0.5, 268, 0.86);
    wren(c, w * 0.23, 328, 84, WREN);
    wren(c, w * 0.79, 328, 84, { ...WREN, flip: true });
  }));
  s.put('card-lifo', 400, 540, card('2', 'Last on, first off', 'You cannot start with number five.', (c, w) => {
    trailer(c, 34, 148, w - 104, INK.ink, INK.snow, INK.mustard);
    arrow(c, w - 40, 98, 54, 1, INK.ink);
    wren(c, w * 0.3, 342, 118, { ...WREN, sings: true });
    c.strokeStyle = INK.ink;
    c.lineWidth = 3;
    c.beginPath();
    c.roundRect(w * 0.47, 216, 178, 82, 16);
    c.stroke();
    write(c, '5?', w * 0.47 + 89, 276, { size: 56, weight: 780, color: INK.ink, align: 'center' });
    cross(c, w * 0.47 + 142, 324, 24);
  }));
  s.put('card-hurt', 400, 540, card('3', 'If it is hurt', 'Purple ticket, cage, sleep well.', (c, w) => {
    c.save();
    c.translate(w * 0.33, 138);
    c.strokeStyle = INK.ink;
    c.lineWidth = 3.4;
    box(c, PLAIN, [-40, 0, -30], [80, 56, 60]);
    c.fillStyle = INK.snow;
    c.fill(new Path2D('M18 -52 L74 -36 L60 4 Z'));
    c.stroke(new Path2D('M2 -34 L30 -44 L38 -22 L70 -40 L62 -8 L74 8'));
    c.restore();
    round(c, '#7968c9', w * 0.63, 44, 104, 128, 8);
    write(c, 'HURT', w * 0.63 + 52, 118, { size: 33, weight: 800, align: 'center' });
    arrow(c, w * 0.5, 224, 56, 2, INK.ink);
    c.strokeStyle = INK.ink;
    c.lineWidth = 4;
    for (let i = 0; i <= 11; i++) c.strokeRect(62 + i * 24, 266, 0.1, 96);
    c.strokeRect(62, 266, 264, 96);
    wren(c, w * 0.5, 358, 68, { ...WREN, line: 1.2 });
  }));
  s.put('directory', 460, 940, (c, w, h) => {
    fill(c, INK.pine, 0, 0, w, h);
    write(c, 'Where to?', 30, 82, { size: 70, weight: 800, tracking: -2 });
    const k = (w - 60) / (STORE.x1 - STORE.x0);
    const plan = (y: number, level: 0 | 1, title: string): void => {
      write(c, title, 30, y - 14, { size: 27, weight: 680, color: '#c9d3c4' });
      const [ox, oy] = [30 - STORE.x0 * k, y - STORE.z0 * k];
      round(c, '#1a3a30', 30, y, w - 60, (STORE.z1 - STORE.z0) * k, 6);
      for (const z of Object.values(ZONES)) {
        if (!z.map || z.level !== level || z.staffOnly) continue;
        const { x0, x1, z0, z1 } = z.rect;
        round(c, z.map.color, ox + x0 * k + 1.5, oy + z0 * k + 1.5, (x1 - x0) * k - 3, (z1 - z0) * k - 3, 4);
      }
    };
    plan(150, 1, 'Upstairs');
    plan(496, 0, 'Downstairs');
    ([['Rooms you could live in', INK.sage], ['Lunch, with a view', '#5F9467'], ['The exact box you saw', '#D9A441'], ['The way out, eventually', '#D9704A']] as const).forEach(([t, col], i) => {
      disc(c, col, 44, 836 + i * 25 - 8, 8);
      write(c, t, 64, 836 + i * 25, { size: 20, weight: 540, font: TEXT, color: '#dfe3d6' });
    });
  });
  // Three birds, one sofa, one flight of stairs. It is going fine.
  s.put('parade', 1500, 420, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.save();
    c.translate(w * 0.5, h * 0.52);
    c.scale(2.5, 2.5);
    c.rotate(-0.2);
    c.strokeStyle = INK.ink;
    c.lineWidth = 2.6;
    c.lineJoin = 'round';
    const slab = (x: number, y: number, bw: number, bh: number, r: number, col: string): void => {
      c.beginPath();
      c.roundRect(x, y, bw, bh, r);
      c.fillStyle = col;
      c.fill();
      c.stroke();
    };
    slab(-120, -52, 240, 40, 12, INK.clay);
    slab(-128, -36, 34, 44, 10, '#c97a58');
    slab(94, -36, 34, 44, 10, '#c97a58');
    slab(-96, -20, 95, 18, 7, '#cf8765');
    slab(1, -20, 95, 18, 7, '#cf8765');
    slab(-100, -4, 200, 13, 4, INK.clay);
    c.restore();
    [[0.27, 0.985, -0.16], [0.5, 0.86, -0.12], [0.745, 0.73, -0.2]].forEach(([x, y, tilt], i) => wren(c, w * x, h * y, 118, { ink: INK.ink, body: INK.snow, key: INK.mustard, tilt, sings: i === 0 }));
    c.strokeStyle = INK.ink;
    c.lineWidth = 6;
    c.lineJoin = 'miter';
    c.beginPath();
    for (let i = 0; i <= 12; i++) {
      const [x, y] = [w * (0.12 + i * 0.066), h * (1.02 - (i - 1) * 0.0355)];
      c.lineTo(x, y);
      c.lineTo(x + w * 0.066, y);
    }
    c.stroke();
  });
  s.put('mural-key', 1500, 212, lettering(['Keep the little key.'], 168, INK.linen));
  s.put('mural-rain', 1500, 160, lettering(['Thank you. Mind the ice.'], 126, INK.ink));
  s.put('mural-measure', 1160, 200, lettering(['Measure twice.'], 158, INK.ink));
  s.put('facade', 1700, 280, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    wren(c, 150, 262, 250, { ink: INK.ink, body: INK.linen, key: INK.mustard, line: 0.9 });
    fit(c, 'Flatpack Empire', 316, 204, w - 330, { size: 196, weight: 800, tracking: -7 });
  });
  s.put('spines', 512, 128, (c, w, h) => {
    const inks = [INK.clay, INK.cobalt, INK.birch, INK.pine, INK.mustard, INK.linen, '#5b6670', '#a4553a', '#3b4652', INK.sage];
    for (let x = 0, i = 0; x < w; i++) {
      const bw = 16 + ((i * 29) % 20);
      const bh = h * (0.68 + ((i * 37) % 30) / 100);
      fill(c, '#1a1c1d', x, 0, bw, h - bh);
      fill(c, inks[(i * 7) % inks.length], x, h - bh, bw - 1.5, bh);
      fill(c, 'rgba(255,248,230,.6)', x + 3, h - bh + 14, bw - 7.5, 4);
      x += bw;
    }
  });
  // The product cards that stand on tables: a drawing and nothing else.
  for (const sku of ['SHELF-70', 'DESK-120', 'SOFA-300', 'WARD-210', 'MIRR-80', 'LAMP-40', 'CUP-06'] as const) {
    s.put(`drawing-${sku}`, 260, 260, (c, w, h) => {
      fill(c, INK.snow, 0, 0, w, h);
      picture(c, sku, w / 2, h - 34, w * 0.76, h * 0.74, 0.1, { ...PLAIN, line: 2.2 });
    });
  }
  s.print(2048, 1536);
}

// ---------------------------------------------------------------- signage

function signage(s: Sheet): void {
  const [P, L] = [INK.pine, INK.linen];

  // Outside.
  s.put('asland', 900, 130, lettering(['Åsland Superstore, Port Verran'], 60, INK.linen, 560));
  s.put('entrance', 620, 170, heading('Entrance', INK.mustard, INK.ink));
  s.put('exit', 460, 150, heading('Way out', P, L));
  s.put('doors', 300, 320, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    wren(c, w * 0.5, h * 0.56, 190, { ink: INK.snow, body: 'rgba(250,247,239,.18)', key: INK.mustard });
    write(c, '08–22', w * 0.5, h * 0.76, { size: 70, weight: 780, align: 'center', color: INK.snow });
    write(c, 'every day we can manage', w * 0.5, h * 0.86, { size: 23, weight: 520, align: 'center', color: INK.snow, font: TEXT });
  });
  ([['Dowel', 0], ['Cam Lock', 1], ['Hex Key', 2], ['Spare Screw', 3]] as const).forEach(([name, i]) =>
    s.put(`row-${i}`, 260, 330, (c, w, h) => {
      fill(c, [INK.cobalt, INK.clay, INK.mustard, INK.pine][i], 0, 0, w, h);
      const ink = i === 2 ? INK.ink : INK.linen;
      const st: Style = { ink, paper: 'rgba(255,255,255,.14)', shade: 'rgba(0,0,0,.18)', accent: 'rgba(255,255,255,.3)', line: 4 };
      c.save();
      c.translate(w / 2, 190);
      c.strokeStyle = ink;
      c.lineWidth = 6;
      c.lineJoin = c.lineCap = 'round';
      if (i === 0) {
        c.rotate(-0.6);
        c.beginPath();
        c.roundRect(-88, -20, 176, 40, 12);
        c.stroke();
        for (let q = -60; q < 80; q += 26) c.stroke(new Path2D(`M${q} -20 L${q - 8} 20`));
      } else if (i === 1) {
        drum(c, st, [0, 0, 0], 44, 40);
        c.stroke(new Path2D('M-20 -40 L20 -40 M0 -54 L0 -26'));
      } else if (i === 2) {
        c.lineWidth = 26;
        c.stroke(new Path2D('M-50 -96 L-50 30 Q-50 44 -36 44 L58 44'));
      } else {
        c.rotate(0.5);
        c.stroke(new Path2D('M-44 -74 L44 -74 L30 -50 L-30 -50 Z M-14 -50 L-14 60 L0 88 L14 60 L14 -50'));
        for (let q = -34; q < 64; q += 18) c.stroke(new Path2D(`M-18 ${q + 7} L18 ${q - 7}`));
      }
      c.restore();
      fit(c, name, w / 2, h - 30, w - 30, { size: 50, weight: 760, align: 'center', color: ink, tracking: -1 });
    }),
  );
  s.put('bus', 260, 400, (c, w, h) => {
    fill(c, INK.cobalt, 0, 0, w, h);
    write(c, '14', w / 2, 134, { size: 140, weight: 800, align: 'center' });
    write(c, 'Harbour – Åsland', w / 2, 180, { size: 27, weight: 620, align: 'center' });
    fill(c, INK.snow, 20, 206, w - 40, 176);
    for (let i = 0; i < 6; i++) {
      write(c, String(6 + i * 3), 38, 240 + i * 23, { size: 17, weight: 700, color: INK.ink, font: TEXT });
      for (let k = 0; k < 3; k++) write(c, ['05', '25', '45'][k], 92 + k * 46, 240 + i * 23, { size: 17, weight: 450, color: INK.ink, font: TEXT });
    }
    write(c, 'In theory.', w - 34, 372, { size: 13, weight: 560, color: '#6a655a', align: 'right', font: TEXT });
  });
  s.put('yard', 700, 230, (c, w, h) => {
    fill(c, INK.mustard, 0, 0, w, h);
    write(c, 'Deliveries', 34, 104, { size: 96, weight: 800, color: INK.ink, tracking: -3 });
    write(c, 'Ring once. Kovacs heard you.', 38, 176, { size: 44, weight: 560, color: INK.ink, tracking: -0.6 });
  });
  for (let n = 1; n <= 3; n++) {
    s.put(`dock-${n}`, 260, 260, (c, w, h) => {
      fill(c, n === 2 ? INK.mustard : INK.graphite, 0, 0, w, h);
      write(c, `${n}`, w / 2, 204, { size: 216, weight: 800, align: 'center', color: n === 2 ? INK.ink : INK.linen });
    });
  }

  // The lobby.
  s.put('up', 760, 300, (c, w, h) => {
    fill(c, P, 0, 0, w, h);
    fill(c, INK.mustard, 0, 0, 170, h);
    arrow(c, 85, h / 2, 150, 0, INK.ink, 0.14);
    write(c, 'Upstairs', 204, 124, { size: 100, weight: 800, tracking: -3 });
    write(c, 'Rooms nobody lives in,', 208, 190, { size: 42, weight: 540, color: '#d3dccf', tracking: -0.4 });
    write(c, 'and lunch.', 208, 240, { size: 42, weight: 540, color: '#d3dccf', tracking: -0.4 });
  });
  s.put('shortcut', 760, 190, (c, w, h) => {
    fill(c, L, 0, 0, w, h);
    fit(c, 'Know what you want?', 34, 84, w - 190, { size: 64, weight: 760, color: INK.ink, tracking: -1.6 });
    write(c, 'Straight through to the boxes.', 36, 142, { size: 41, weight: 540, color: '#4d4a43', tracking: -0.4 });
    arrow(c, w - 74, h / 2, 96, 0, INK.clay);
  });
  s.put('catalogue', 200, 262, (c, w, h) => {
    fill(c, INK.clay, 0, 0, w, h);
    fill(c, L, 12, 12, w - 24, h * 0.62);
    wren(c, w * 0.5, h * 0.58, 120, WREN);
    write(c, 'The Catalogue', 14, h - 58, { size: 26, weight: 780, tracking: -0.7 });
    write(c, '2071 · 312 pages of evenings', 14, h - 30, { size: 12, weight: 540, font: TEXT });
  });
  s.put('here', 150, 60, (c, w, h) => {
    fill(c, INK.mustard, 0, 0, w, h);
    write(c, 'You are here', w / 2, 38, { size: 22, weight: 740, align: 'center', color: INK.ink });
  });

  // Overhead, upstairs then down.
  const on = 0, right = 1, left = 3;
  s.put('way-street', 620, 330, guide([['Living rooms', on], ['Kitchens', on], ['Short cut to lunch', right]]));
  s.put('way-turn', 620, 220, guide([['Kitchens', on], ['Work, or near it', right]]));
  s.put('way-back', 620, 330, guide([['Bedrooms', on], ['The 28 m² home', on], ['Landing & lunch', left]]));
  s.put('way-landing', 620, 330, guide([['Restaurant', on], ['Down to the market', right], ['Lift', left]]));
  s.put('way-market', 620, 220, guide([['Market hall', on], ['Straight to the boxes', right]]));
  s.put('way-portal', 620, 220, guide([['Self-serve warehouse', on], ['Tills & way out', right]]));
  s.put('way-crossing', 620, 220, guide([['Aisles 1–6', on], ['Tills', right]]));
  s.put('way-back2', 620, 220, guide([['Market hall', on], ['Lift & lunch', left]]));
  s.put('way-hall', 620, 330, guide([['Bistro', on], ['Way out', right], ['Returns & repairs', right]]));
  for (const [id, text, bg, ink] of [
    ['zone-living', 'Living rooms', L, INK.ink], ['zone-kitchens', 'Kitchens', L, INK.ink], ['zone-work', 'Work', L, INK.ink], ['zone-bedrooms', 'Bedrooms', L, INK.ink], ['zone-children', 'Children', L, INK.ink],
    ['zone-wardrobes', 'Wardrobes', L, INK.ink], ['zone-restaurant', 'Restaurant', INK.moss, L], ['zone-market', 'Market hall', INK.moss, L], ['zone-tills', 'Tills', P, L], ['zone-selfserve', 'Self-serve warehouse', P, L],
    ['dept-cloth', 'Cloth', L, INK.ink], ['dept-table', 'Plates, cups, reasons', L, INK.ink], ['dept-frames', 'Frames & mirrors', L, INK.ink], ['dept-paper', 'Paper & string', L, INK.ink], ['dept-wax', 'Candles', L, INK.ink],
    ['dept-moons', 'Small moons', L, INK.ink], ['dept-garden', 'Winter garden', INK.moss, L],
  ] as const) s.put(id, 480, 116, heading(text, bg, ink, id.startsWith('dept') || id === 'zone-restaurant'));
  s.put('home28', 460, 250, (c, w, h) => {
    fill(c, INK.clay, 0, 0, w, h);
    write(c, '28 m²', 28, 122, { size: 118, weight: 820, tracking: -4 });
    write(c, 'One person, two cups,', 32, 172, { size: 33, weight: 560 });
    write(c, 'everything they need.', 32, 212, { size: 33, weight: 560 });
  });
  s.put('overlook', 900, 110, (c, w, h) => {
    fill(c, INK.birch, 0, 0, w, h);
    write(c, 'Everything you just saw, in boxes.', 28, 70, { size: 50, weight: 680, color: INK.ink, tracking: -1 });
  });
  s.put('telescope', 240, 90, note(['Free. Look at 06.'], 20));
  s.put('please-sit', 280, 150, (c, w, h) => {
    fill(c, INK.snow, 0, 0, w, h);
    write(c, 'Please sit.', 20, 66, { size: 46, weight: 760, color: INK.ink, tracking: -1 });
    write(c, 'That is what it is for.', 22, 108, { size: 22, weight: 520, color: '#4d4a43', font: TEXT });
  });
  s.put('hob', 280, 150, (c, w, h) => {
    fill(c, INK.snow, 0, 0, w, h);
    write(c, 'Not connected.', 20, 62, { size: 34, weight: 760, color: INK.ink, tracking: -0.8 });
    write(c, 'Somebody did try.', 22, 104, { size: 22, weight: 520, color: '#4d4a43', font: TEXT });
  });

  // Lunch.
  s.put('menu', 980, 400, (c, w, h) => {
    fill(c, '#262b2b', 0, 0, w, h);
    hand(c, 'Today', 40, 74, { size: 44, color: INK.mustard, seed: 3, shake: 0.35 });
    const left_ = [['Hot plate, dill potatoes', '11.00'], ['Pea soup, rye', '6.50'], ['Smoked trout, egg', '9.00'], ['Children under 1 m', 'free']];
    const right_ = [['Cardamom knot', '2.40'], ['Almond cake', '3.20'], ['Filter coffee', '1.50'], ['Second coffee', '0.00']];
    [left_, right_].forEach((list, k) =>
      list.forEach(([name, price], i) => {
        const [x, y] = [42 + k * 480, 142 + i * 56];
        hand(c, name, x, y, { size: 23, color: INK.chalk, seed: i + k * 9, shake: 0.35 });
        hand(c, price, x + 420, y, { size: 23, color: INK.mustard, seed: i * 3 + k, align: 'right', shake: 0.35 });
      }),
    );
    hand(c, 'The soup is honest. The queue is not.', 42, h - 26, { size: 18, color: '#93a19a', seed: 5, shake: 0.4 });
  });
  s.put('trays', 420, 150, heading('Trays. Thank you.', L, INK.ink));
  s.put('order-here', 420, 130, heading('Order here', INK.mustard, INK.ink));

  // The warehouse.
  for (const k of RACKS.filter((q) => q.id.startsWith('aisle'))) {
    s.put(`aisle-${k.placard}`, 230, 280, (c, w, h) => {
      fill(c, INK.mustard, 0, 0, w, h);
      write(c, String(Number(k.placard)), w / 2, 214, { size: 236, weight: 820, align: 'center', color: INK.ink, tracking: -8 });
      fit(c, CATALOG[k.sku].title, w / 2, 258, w - 24, { size: 31, weight: 700, align: 'center', color: INK.ink });
    });
    for (let b = 0; b < RACK_BAYS; b++) {
      const own = b >= k.own[0] && b <= k.own[1];
      s.put(`bin-${k.placard}-${b}`, 142, 58, (c, w, h) => {
        fill(c, own ? INK.mustard : INK.snow, 0, 0, w, h);
        write(c, `${Number(k.placard)}·${String(b + 1).padStart(2, '0')}`, w / 2, 45, { size: 46, weight: 780, align: 'center', color: INK.ink, tracking: -0.5 });
      });
    }
  }
  ([['bay-1', 'Bay 1', 'Birch, by the pallet'], ['bay-2', 'Bay 2', 'Reserve']] as const).forEach(([id, name, sub]) =>
    s.put(id, 420, 300, (c, w, h) => {
      fill(c, P, 0, 0, w, h);
      write(c, name, 34, 146, { size: 136, weight: 800, tracking: -4 });
      write(c, sub, 40, 208, { size: 38, weight: 540, color: '#d3dccf' });
      fill(c, INK.mustard, 40, 238, 120, 12);
    }),
  );
  s.put('flatbeds', 420, 150, (c, w, h) => {
    fill(c, INK.mustard, 0, 0, w, h);
    write(c, 'Take the big one.', 24, 66, { size: 46, weight: 760, color: INK.ink, tracking: -1 });
    write(c, 'You will need it.', 26, 116, { size: 34, weight: 540, color: INK.ink });
  });
  for (let n = 1; n <= 8; n++) {
    const wide = n === 4 || n === 8;
    s.put(`lane-${n}`, 230, 300, (c, w, h) => {
      fill(c, P, 0, 0, w, h);
      write(c, `${n}`, w / 2, wide ? 204 : 226, { size: 218, weight: 800, align: 'center' });
      if (!wide) return;
      fill(c, INK.mustard, 0, h - 62, w, 62);
      write(c, 'Flatbeds', w / 2, h - 19, { size: 40, weight: 720, align: 'center', color: INK.ink });
    });
  }
  s.put('till', 260, 180, (c, w, h) => {
    fill(c, '#17302a', 0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      fill(c, '#6f9484', 18, 24 + i * 24, 90 + ((i * 53) % 60), 9);
      fill(c, '#d9e4d6', 196, 24 + i * 24, 44, 9);
    }
    round(c, INK.mustard, 18, 128, w - 36, 36, 6);
  });
  s.put('screen', 300, 200, (c, w, h) => {
    fill(c, '#13211e', 0, 0, w, h);
    fill(c, '#24463b', 12, 12, w - 24, 30);
    for (let i = 0; i < 5; i++) {
      fill(c, '#8fb39f', 16, 58 + i * 27, 60 + ((i * 47) % 90), 9);
      fill(c, i === 2 ? INK.mustard : '#4d7a68', 196, 58 + i * 27, 84 - ((i * 31) % 50), 9);
    }
  });

  // The hall by the exit, and the desk that takes things back.
  s.put('bistro', 760, 170, heading('Åsland Bistro', INK.moss, L, true));
  s.put('returns', 760, 170, heading('Returns & repairs', INK.mustard, INK.ink));
  s.put('second', 760, 190, (c, w, h) => {
    fill(c, INK.clay, 0, 0, w, h);
    write(c, 'Second Round', 34, 108, { size: 98, weight: 800, tracking: -3 });
    write(c, 'Returned, repaired, reduced.', 38, 160, { size: 37, weight: 540 });
  });
  s.put('honesty', 620, 310, (c, w, h) => {
    fill(c, '#262b2b', 0, 0, w, h);
    hand(c, 'Honesty bar', 34, 78, { size: 46, color: INK.mustard, seed: 2, shake: 0.35 });
    ([['Filter coffee', '1.50'], ['Cardamom knot', '2.40']] as const).forEach(([what, price], i) => {
      hand(c, what, 36, 146 + i * 50, { size: 27, color: INK.chalk, seed: i, shake: 0.35 });
      hand(c, price, w - 40, 146 + i * 50, { size: 27, color: INK.mustard, seed: i + 4, align: 'right', shake: 0.35 });
    });
    fill(c, 'rgba(223,227,220,.25)', 36, 222, w - 72, 3);
    hand(c, 'Nobody checks the jar.', 36, 272, { size: 25, color: '#a9b6ae', seed: 9, shake: 0.35 });
  });
  s.put('packing', 560, 120, heading('String, scissors, optimism', L, INK.ink));
  s.put('key-cup', 200, 140, note(['Found keys.', 'Take one.'], 22));
  ([['Throws', '12'], ['Herbs', '3'], ['Cushions', '8'], ['Candles', '4']] as const).forEach(([name, price], i) =>
    s.put(`bin-${i}`, 260, 190, (c, w, h) => {
      fill(c, INK.mustard, 0, 0, w, h);
      write(c, price, w - 20, 122, { size: 136, weight: 820, color: INK.ink, align: 'right', tracking: -5 });
      write(c, '$', 22, 84, { size: 62, weight: 760, color: INK.ink });
      write(c, name, 22, 168, { size: 40, weight: 680, color: INK.ink });
    }),
  );

  // Behind the doors.
  s.put('receiving', 560, 130, heading('Receiving', INK.graphite, L));
  s.put('gates', 640, 190, (c, w, h) => {
    fill(c, INK.graphite, 0, 0, w, h);
    write(c, 'Staff and forklifts', 32, 88, { size: 64, weight: 760, tracking: -1.6 });
    write(c, 'Mostly forklifts.', 34, 146, { size: 41, weight: 520, color: INK.mustard });
  });
  s.put('quarantine', 560, 180, (c, w, h) => {
    fill(c, '#6a5bb4', 0, 0, w, h);
    write(c, 'Quarantine', 30, 98, { size: 88, weight: 800, tracking: -2.4 });
    write(c, 'Purple tickets only. No exceptions, Bram.', 32, 148, { size: 26, weight: 540, font: TEXT });
  });
  s.put('ticket', 110, 150, (c, w, h) => {
    fill(c, '#7968c9', 0, 0, w, h);
    disc(c, 'rgba(20,16,40,.6)', w / 2, 18, 7);
    write(c, 'HURT', w / 2, 76, { size: 35, weight: 800, align: 'center' });
    hand(c, 'corner', w / 2, 118, { size: 17, color: '#efeafd', align: 'center' });
  });
  s.put('safety', 600, 400, (c, w, h) => {
    fill(c, L, 0, 0, w, h);
    fill(c, P, 0, 0, w, 84);
    write(c, 'Safety in receiving', 26, 57, { size: 43, weight: 720 });
    round(c, INK.ink, 26, 112, 204, 258, 10);
    write(c, '0', 128, 322, { size: 250, weight: 800, align: 'center', color: INK.mustard });
    fill(c, L, 26, 238, 204, 4);
    ['days since', 'somebody said', '“it’ll fit”'].forEach((line, i) => write(c, line, 258, 188 + i * 60, { size: 47, weight: i === 2 ? 760 : 520, color: INK.ink, tracking: -1 }));
  });
  s.put('whiteboard', 760, 420, (c, w, h) => {
    fill(c, '#f3f4ef', 0, 0, w, h);
    const [blue, red, black] = ['#2d4f8f', '#b0432f', '#2b2f33'];
    hand(c, 'LAST ON, FIRST OFF', 30, 66, { size: 34, color: black, seed: 4 });
    hand(c, '(yes, always)', 548, 62, { size: 20, color: blue, seed: 8 });
    trailer(c, 34, 226, 330, black, '#f3f4ef', '#d9e2f1');
    arrow(c, 400, 178, 52, 1, red);
    hand(c, 'birch: NOT by', 452, 136, { size: 26, color: red, seed: 11 });
    hand(c, 'the pipe!!', 452, 184, { size: 26, color: red, seed: 12 });
    hand(c, 'look before you lift', 452, 238, { size: 18, color: blue, seed: 13 });
    ['dock 1  14:00', 'dock 2  06:40', 'dock 3  don’t ask'].forEach((l, i) => hand(c, l, 36, 306 + i * 42, { size: 22, color: black, seed: 20 + i }));
    hand(c, 'Who took the good jack?', 330, 318, { size: 22, color: blue, seed: 30 });
    hand(c, 'nobody', 380, 364, { size: 20, color: red, seed: 31 });
    hand(c, 'sure', 510, 392, { size: 22, color: blue, seed: 33 });
  });
  s.put('office', 520, 130, (c, w, h) => {
    fill(c, INK.graphite, 0, 0, w, h);
    write(c, 'Manager', 32, 84, { size: 64, weight: 700 });
    write(c, 'I. Åsland', w - 34, 84, { size: 34, weight: 500, align: 'right', color: '#b9c3c0' });
    // Somebody has put a line through the old name and not written the new one.
    fill(c, INK.mustard, w - 176, 68, 146, 5);
  });
  s.put('staff', 520, 130, (c, w, h) => {
    fill(c, INK.graphite, 0, 0, w, h);
    write(c, 'Staff', 32, 78, { size: 62, weight: 740 });
    hand(c, 'kettle’s fixed. be gentle', 196, 74, { size: 17, color: '#e2cf9c', seed: 3 });
  });
  s.put('notes', 300, 220, (c, w, h) => {
    fill(c, '#b98f5f', 0, 0, w, h);
    ['#f4e6a8', '#f1d2c0', '#cfe0d0', '#f7f1e2', '#f4e6a8', '#d6dfe8'].forEach((col, i) => {
      c.save();
      c.translate(20 + (i % 3) * 94, 18 + Math.floor(i / 3) * 100);
      c.rotate(((i * 37) % 11) * 0.012 - 0.06);
      fill(c, col, 0, 0, 78, 80);
      hand(c, ['swap', 'milk', 'Fri?', 'keys', 'no.', 'Tuva'][i], 9, 34, { size: 15, color: '#2c4470', seed: i });
      hand(c, ['w/ Liv', '+ rye', 'ask her', 'hook 3', 'why', '4:30'][i], 9, 62, { size: 12, color: '#2c4470', seed: i + 9 });
      c.restore();
    });
  });
  s.put('crossword', 300, 300, (c, w, h) => {
    fill(c, '#f3eee2', 0, 0, w, h);
    const rows = ['PLYWOOD..', 'A..A..A.B', 'LEDGER.HI', 'L..E...ER', 'ASK..BAIC', 'S..RAIN.H', '..HEX.G..', 'FJORD.E..', '...Y..S..'];
    const cell = 30;
    rows.forEach((r, y) =>
      [...r].forEach((ch, x) => {
        const [px, py] = [15 + x * cell, 15 + y * cell];
        fill(c, ch === '.' ? '#2a2f33' : '#fffdf7', px, py, cell - 2, cell - 2);
        // Half finished. Whoever was doing it stopped in the middle of a word.
        if (ch !== '.' && x + y * 1.3 < 8) hand(c, ch, px + 14, py + 23, { size: 15, color: '#2c4a78', align: 'center', seed: x * y });
      }),
    );
  });
  s.put('lockers', 512, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    ['Bram', 'Liv', 'Anja', 'Nils', 'Runa', 'Dag', 'Moa', '?'].forEach((n, i) => {
      fill(c, ['#f4ead0', '#dfe6ea', '#f1d8c8'][i % 3], i * 64 + 4, 12, 56, 38);
      hand(c, n, i * 64 + 32, 39, { size: 17, align: 'center', seed: i * 5, color: '#2b2f33' });
    });
  });
  s.put('exitrun', 340, 170, (c, w, h) => {
    fill(c, '#1f7a4d', 0, 0, w, h);
    c.strokeStyle = c.fillStyle = '#f6fff8';
    c.lineWidth = 13;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.arc(118, 36, 14, 0, 7);
    c.fill();
    c.stroke(new Path2D('M108 62 L92 96 M92 96 L116 118 L106 146 M92 96 L68 122 L42 122 M107 62 L78 66 L64 88 M107 62 L132 84 L150 78'));
    c.strokeRect(176, 24, 62, 122);
    arrow(c, 286, 86, 74, 3, '#f6fff8');
  });
  s.put('shutoff', 420, 230, (c, w, h) => {
    fill(c, L, 0, 0, w, h);
    fill(c, '#b0432f', 0, 0, w, 74);
    write(c, 'WATER  BAY 1', 24, 53, { size: 43, weight: 760, color: '#fff6ea' });
    write(c, 'Turn right to shut.', 24, 130, { size: 36, weight: 620, color: INK.ink });
    hand(c, 'then call Kovacs', 26, 190, { size: 25, color: '#2c4470', seed: 7 });
  });
  s.put('wet', 200, 320, (c, w, h) => {
    fill(c, INK.mustard, 0, 0, w, h);
    c.save();
    c.translate(w / 2 + 4, 176);
    wren(c, 0, 0, 142, { ink: INK.ink, body: INK.snow, key: INK.mustard, tilt: -0.55, sings: true });
    c.restore();
    write(c, 'Wet', w / 2, 240, { size: 66, weight: 800, align: 'center', color: INK.ink });
    write(c, 'floor', w / 2, 294, { size: 56, weight: 700, align: 'center', color: INK.ink });
  });
  s.put('clock', 260, 260, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    disc(c, INK.snow, 130, 130, 126);
    c.strokeStyle = INK.ink;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      c.lineWidth = i % 3 ? 7 : 13;
      c.beginPath();
      c.moveTo(130 + Math.cos(a) * 98, 130 + Math.sin(a) * 98);
      c.lineTo(130 + Math.cos(a) * 116, 130 + Math.sin(a) * 116);
      c.stroke();
    }
  });
  for (let m = 1; m <= 9; m++) s.put(`metre-${m}`, 90, 100, lettering([`${m}`], 92, INK.ink, 760));
  s.put('mural-screw', 560, 142, lettering(['The screw left over', 'wasn’t spare.'], 58, '#d3dccf', 560));

  // On the floor.
  const oval = (draw: (c: Ctx) => void, col: string = '#ece7db'): Draw => (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(w / 2, h / 2, w / 2 - 6, h / 2 - 6, 0, 0, 7);
    c.fill();
    draw(c);
  };
  s.put('track', 100, 130, (c, w, h) => track(c, w, h, '#ece7db'));
  s.put('track-dark', 100, 130, (c, w, h) => track(c, w, h, '#33413b'));
  s.put('roundel', 420, 420, oval((c) => {
    wren(c, 214, 300, 250, WREN);
    arrow(c, 210, 356, 76, 0, INK.ink, 0.18);
  }, INK.mustard));
  s.put('go', 300, 300, oval((c) => {
    c.globalCompositeOperation = 'destination-out';
    arrow(c, 150, 154, 164, 0, '#000', 0.2);
    c.globalCompositeOperation = 'source-over';
  }));
  s.put('walkers', 300, 300, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = '#ece7db';
    c.lineWidth = 24;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.arc(160, 44, 26, 0, 7);
    c.fill();
    c.stroke(new Path2D('M152 94 L140 172 L176 214 L186 276 M140 172 L112 220 L86 272 M152 94 L104 128 L96 168 M152 94 L190 136 L226 144'));
  });
  s.put('keepclear', 420, 420, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = INK.mustard;
    c.lineWidth = 30;
    for (let i = -w; i < w * 2; i += 104) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + h, h);
      c.stroke();
    }
    c.lineWidth = 26;
    c.strokeRect(13, 13, w - 26, h - 26);
  });
  s.put('dash', 256, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    fill(c, INK.mustard, 0, 14, w * 0.62, 36);
  });
  s.put('line', 64, 64, (c, w, h) => fill(c, '#e9e4d8', 0, 0, w, h));
  s.put('amberline', 64, 64, (c, w, h) => fill(c, INK.mustard, 0, 0, w, h));
  s.put('violetline', 64, 64, (c, w, h) => fill(c, '#7968c9', 0, 0, w, h));
  for (let n = 1; n <= 12; n++) s.put(`num-${n}`, 150, 130, (c, w, h) => (c.clearRect(0, 0, w, h), write(c, `${n}`, w / 2, 112, { size: 126, weight: 800, align: 'center', color: INK.mustard, tracking: -4 })));
  s.put('parking', 260, 260, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    write(c, 'P', w / 2, 212, { size: 230, weight: 800, align: 'center', color: '#e9e4d8' });
  });
  s.put('access', 260, 260, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = '#e9e4d8';
    c.lineWidth = 20;
    c.lineCap = c.lineJoin = 'round';
    c.beginPath();
    c.arc(112, 34, 20, 0, 7);
    c.fill();
    c.stroke(new Path2D('M112 72 V148 H176 L204 214 M112 104 H164'));
    c.beginPath();
    c.arc(114, 176, 58, 0.3, 4.4);
    c.stroke();
  });
  s.put('truckbay', 300, 300, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    write(c, 'KEEP', w / 2, 130, { size: 84, weight: 800, align: 'center', color: INK.mustard });
    write(c, 'CLEAR', w / 2, 220, { size: 84, weight: 800, align: 'center', color: INK.mustard });
  });
  s.put('stripes', 128, 128, (c, w, h) => {
    fill(c, INK.mustard, 0, 0, w, h);
    c.strokeStyle = INK.ink;
    c.lineWidth = 30;
    for (let i = -w; i < w * 2; i += 64) {
      c.beginPath();
      c.moveTo(i, h);
      c.lineTo(i + h, 0);
      c.stroke();
    }
  });
  s.print();
}

// ---------------------------------------------------------------- the reprintable sheet

export interface PaperState {
  price: (sku: Sku) => number;
  was: (sku: Sku) => number;
  roster: readonly { name: string; role: string; until: string; off: boolean }[];
  correction: string;
  day: string;
  /** For the calendar somebody in the 28 m² home keeps up to date. */
  date: { weekday: string; number: number };
  /** Pinned to the staff board: a child's drawing, a pin where one was going to be, or nothing yet. */
  pinned: 'drawing' | 'pin' | 'none';
}

const money = (cents: number): string => (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);

class Paper {
  readonly sheet: Sheet;
  readonly texture: CanvasTexture;

  constructor(renderer: WebGLRenderer) {
    this.sheet = new Sheet(1, 1024, 1);
    const blank: Draw = (c, w, h) => fill(c, '#e9e6dc', 0, 0, w, h);
    for (const sku of SKUS) this.sheet.put(`price-${sku}`, 252, 160, blank);
    this.sheet.put('board', 640, 480, blank);
    this.sheet.put('calendar', 200, 250, blank);
    this.sheet.put('pinned', 260, 200, blank);
    this.sheet.print();
    this.texture = toTexture(this.sheet, renderer);
  }
  print(s: PaperState): void {
    const { sheet } = this;
    for (const sku of SKUS) {
      const [now, was] = [s.price(sku), s.was(sku)];
      sheet.again(`price-${sku}`, (c, w, h) => {
        const cut = now < was;
        fill(c, cut ? '#e9b94f' : '#efe9da', 0, 0, w, h);
        fit(c, CATALOG[sku].title, 12, 32, w - 24, { size: 28, weight: 760, color: INK.ink, tracking: -0.6 });
        write(c, sku, 13, 51, { size: 14, weight: 560, color: '#5a5a52', font: TEXT });
        write(c, money(now), 9, 121, { size: 70, weight: 820, color: INK.ink, tracking: -3 });
        if (cut) {
          write(c, money(was), w - 14, 84, { size: 24, weight: 600, color: '#5c4a18', align: 'right' });
          fill(c, '#5c4a18', w - 66, 74, 54, 3);
        }
        // The number that matters twenty minutes from now.
        fill(c, INK.ink, 0, h - 30, w, 30);
        write(c, `${sku === 'BIRCH-PALLET' || sku === 'CUP-06' || sku === 'BISTRO-PLATE' ? '' : 'Aisle '}${binsOf(sku)}`, 12, h - 8, { size: 20, weight: 700, color: '#efe9da' });
      });
    }
    sheet.again('board', (c, w, h) => {
      fill(c, '#e9e6dc', 0, 0, w, h);
      write(c, 'On today', 24, 54, { size: 42, weight: 780, color: INK.ink });
      write(c, s.day, w - 24, 52, { size: 24, weight: 550, color: '#4c5258', align: 'right', font: TEXT });
      fill(c, INK.ink, 24, 70, w - 48, 3);
      s.roster.slice(0, 16).forEach((r, i) => {
        const x = 24 + Math.floor(i / 8) * 300;
        const y = 106 + (i % 8) * 38;
        write(c, r.name, x, y, { size: 23, weight: 650, color: r.off ? '#9a9c98' : INK.ink, font: TEXT });
        write(c, r.until, x + 276, y, { size: 20, weight: 500, color: '#5a6066', align: 'right', font: TEXT });
        if (r.off) fill(c, '#9a9c98', x, y - 9, 100, 3);
      });
      if (s.correction) {
        // Paper, tape, and handwriting: the board is wrong and somebody minded.
        c.save();
        c.translate(w / 2, h - 58);
        c.rotate(-0.018);
        fill(c, '#fbf6e4', -262, -30, 524, 62);
        fill(c, 'rgba(211,156,54,.75)', -286, -20, 46, 34);
        fill(c, 'rgba(211,156,54,.75)', 240, -18, 46, 34);
        hand(c, s.correction, 0, 11, { size: 21, color: '#2c4a78', align: 'center', seed: s.correction.length });
        c.restore();
      }
    });
    sheet.again('calendar', (c, w, h) => {
      fill(c, INK.snow, 0, 0, w, h);
      fill(c, INK.clay, 0, 0, w, 62);
      write(c, s.date.weekday, w / 2, 43, { size: 32, weight: 740, align: 'center' });
      write(c, `${s.date.number}`, w / 2, 178, { size: 128, weight: 820, align: 'center', color: INK.ink, tracking: -5 });
      hand(c, s.date.number % 7 === 2 ? 'call mother' : s.date.number % 7 === 5 ? 'rent' : 'nothing', w / 2, 226, { size: 17, align: 'center', color: '#2c4a78', seed: s.date.number });
    });
    sheet.again('pinned', (c, w, h) => {
      c.clearRect(0, 0, w, h);
      if (s.pinned === 'none') return;
      if (s.pinned === 'pin') {
        disc(c, 'rgba(0,0,0,.25)', w / 2 + 3, 24, 8);
        disc(c, INK.clay, w / 2, 20, 8);
        return;
      }
      // Crayon. That's you, with the keys. She gave you very long arms.
      c.save();
      c.translate(4, 6);
      c.rotate(0.02);
      fill(c, '#fdfaf0', 0, 0, w - 12, h - 16);
      const wax = (col: string, width: number, d: string): void => {
        c.strokeStyle = col;
        c.lineWidth = width;
        c.lineCap = c.lineJoin = 'round';
        c.stroke(new Path2D(d));
      };
      wax('#5f9467', 8, 'M8 166 L60 162 L120 168 L238 161');
      wax('#3c5c90', 6, 'M16 158 L17 104 L70 101 L71 157 M14 104 L43 80 L73 101 M38 158 L38 134 L50 134 L51 158');
      wax('#d39c36', 6, 'M214 22 A9 9 0 1 0 215 23 M190 22 L198 24 M234 30 L228 27 M212 46 L212 39');
      wax('#b8623f', 7, 'M136 78 L134 128 M134 128 L120 162 M134 128 L150 161');
      wax('#b8623f', 6, 'M136 88 L86 70 L82 122 M136 88 L190 74 L208 128');
      wax('#23272b', 4.5, 'M136 38 A18 18 0 1 0 137 38 M129 53 L129 54 M143 53 L143 54 M127 62 Q136 71 146 61');
      wax('#8a5a34', 5, 'M120 42 L126 30 M132 36 L134 26 M144 37 L150 28');
      wax('#d39c36', 5, 'M209 134 A6 6 0 1 0 210 134 M209 146 L206 160 M206 160 L212 160 M214 145 L219 157');
      hand(c, 'TUVA 6', 16, 182, { size: 14, color: '#b0432f', seed: 6, shake: 1.5, pen: 0.16 });
      c.restore();
      disc(c, INK.clay, w / 2, 14, 7);
    });
    this.texture.needsUpdate = true;
  }
}

export interface PrintShop {
  cell: (id: string) => Cell;
  atlas: CanvasTexture;
  poster: CanvasTexture;
  paper: Paper;
}

export async function openPrintShop(renderer: WebGLRenderer, size: 4096 | 2048): Promise<PrintShop> {
  const sample = 'ÅÄÖåäö Bay 1 $–—…’“”·²';
  await Promise.all([
    document.fonts.load(`800 48px ${HEAD}`, sample),
    document.fonts.load(`500 48px ${HEAD}`, sample),
    document.fonts.load(`600 24px ${TEXT}`, sample),
  ]).catch(() => undefined);
  const SPACE = 4096;
  const [signage_, poster] = [new Sheet(0, SPACE, size / SPACE), new Sheet(2, SPACE, size / SPACE)];
  signage(signage_);
  pictures(poster);
  const paper = new Paper(renderer);
  return {
    atlas: toTexture(signage_, renderer),
    poster: toTexture(poster, renderer),
    paper,
    cell(id) {
      const c = signage_.cells.get(id) ?? poster.cells.get(id) ?? paper.sheet.cells.get(id);
      if (!c) throw new Error(`Nothing printed for ${id}`);
      return c;
    },
  };
}
