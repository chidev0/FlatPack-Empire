/**
 * Handwriting. Signs that real people put up are not set in a typeface, so this
 * is one: single strokes, a little unsteady, never quite the same letter twice.
 */
import type { Ctx } from './press.ts';

/** Control points as two characters each: x 0-9, then y with 0 a descender, 4 the baseline, 9 the x-height, d a capital. */
const LETTERS: Record<string, string> = {
  a: '58 39 19 07 05 14 34 56|59 55 64', b: '0d 04|07 29 49 57 55 34 14 05', c: '58 39 19 07 05 14 34 55', d: '58 39 19 07 05 14 34 56|5d 54',
  e: '07 47 58 39 19 07 05 14 34 55', f: '4d 2d 1b 14|09 39', g: '58 39 19 07 05 14 34 56|59 52 30 10 01', h: '0d 04|07 29 49 57 54',
  i: '09 04|0c 0b', j: '29 22 10 00|2c 2b', k: '0d 04|49 06|17 54', l: '0d 05 14', m: '09 04|07 19 39 47 44|47 59 79 87 84', n: '09 04|07 29 49 57 54',
  o: '39 19 07 05 14 34 55 57 39', p: '09 00|07 29 49 57 55 34 14 05', q: '58 39 19 07 05 14 34 56|59 50 61', r: '09 04|06 18 39 49', s: '48 29 09 08 17 37 46 34 14 05',
  t: '1c 15 24 44|09 39', u: '09 05 14 34 55|59 54', v: '09 24 49', w: '09 14 38 54 79', x: '09 44|49 04', y: '09 05 24 45|49 42 20 00', z: '09 49 04 44',
  A: '04 3d 64|17 57', B: '0d 04|0d 3d 4b 39 09|39 57 55 34 04', C: '6b 4d 2d 0b 06 24 44 66', D: '0d 04|0d 3d 6a 67 34 04', E: '5d 0d 04 54|09 49', F: '5d 0d 04|09 49',
  G: '6b 4d 2d 0b 06 24 44 66 69 39', H: '0d 04|6d 64|09 69', I: '0d 04', J: '4d 46 24 05', K: '0d 04|5d 08|19 54', L: '0d 04 54', M: '04 0d 48 8d 84', N: '04 0d 64 6d',
  O: '4d 2d 0b 06 24 44 66 6b 4d', P: '04 0d 3d 5b 59 38 08', Q: '4d 2d 0b 06 24 44 66 6b 4d|46 73', R: '04 0d 3d 5b 59 38 08|28 54', S: '5c 3d 1d 0b 19 48 56 34 14 05',
  T: '0d 6d|3d 34', U: '0d 06 24 44 66 6d', V: '0d 34 6d', W: '0d 24 4a 64 8d', X: '0d 64|6d 04', Y: '0d 38 6d|38 34', Z: '0d 5d 04 54', Å: '04 3b 64|17 57|3d 2e 3f 4e 3d',
  0: '3d 1d 0a 06 24 34 56 5a 3d', 1: '0b 2d 24', 2: '0b 1d 3d 5b 49 04 54', 3: '0c 2d 4c 4a 29 49 56 34 14 05', 4: '3d 06 56|3a 34', 5: '5d 1d 09 39 57 55 34 04',
  6: '4d 2b 07 05 24 44 56 47 28 07', 7: '0d 5d 24', 8: '3d 1c 19 48 56 34 14 06 19 4a 4c 3d', 9: '5a 3d 1c 0a 19 38 5a|5b 44 24',
  '.': '04 05', ',': '15 03', '!': '0d 07|05 04', '?': '0c 2d 4b 39 27|25 24', "'": '0d 0b', '’': '0d 0b', '-': '07 37', ':': '08 09|04 05', '/': '03 4d', '&': '54 1b 2d 3b 07 05 24 46', '+': '07 47|29 25',
  '(': '2d 0b 06 23', ')': '0d 2b 26 03', '=': '08 48|06 46', '#': '14 2d|34 4d|0a 6a|07 57', '%': '04 5d|0d 0b|54 56',
};

const X = '0123456789';
const Y = '0123456789abcdef';

export interface HandStyle {
  size: number;
  color?: string;
  /** Pen width as a share of the size. */
  pen?: number;
  seed?: number;
  align?: 'left' | 'center' | 'right';
  /** 0 a draughtsman, 1 somebody writing on their knee. */
  shake?: number;
}

/** Width in units of size, for laying out. */
export function handWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += advance(ch);
  return w / 9;
}
const advance = (ch: string): number => {
  const g = LETTERS[ch] ?? LETTERS[ch.toLowerCase()];
  if (!g) return 4.2;
  let max = 0;
  for (const p of g.split(/[ |]/)) max = Math.max(max, X.indexOf(p[0]));
  return max + 2.1;
};

/** Writes on a baseline. Size is the height of a capital letter. */
export function hand(c: Ctx, text: string, x: number, y: number, o: HandStyle): number {
  const u = o.size / 9;
  const width = handWidth(text) * o.size;
  let at = o.align === 'center' ? x - width / 2 : o.align === 'right' ? x - width : x;
  let k = ((o.seed ?? 1) * 7919 + text.length * 131) >>> 0;
  const wob = (): number => {
    k = (Math.imul(k, 1664525) + 1013904223) >>> 0;
    return (k / 4294967296 - 0.5) * (o.shake ?? 0.5) * u * 1.1;
  };
  c.save();
  c.strokeStyle = o.color ?? '#23272b';
  c.lineWidth = o.size * (o.pen ?? 0.1);
  c.lineCap = c.lineJoin = 'round';
  for (const ch of text) {
    const glyph = LETTERS[ch] ?? LETTERS[ch.toLowerCase()];
    if (glyph) {
      const lift = wob() * 0.8;
      for (const s of glyph.split('|')) {
        const p = s.split(' ').map((q): [number, number] => [at + X.indexOf(q[0]) * u + wob(), y - (Y.indexOf(q[1]) - 4) * u + wob() + lift]);
        c.beginPath();
        c.moveTo(p[0][0], p[0][1]);
        for (let i = 1; i < p.length; i++) {
          const [a, b, d] = [p[i - 1], p[i], p[i + 1]];
          // Round the bends, keep the corners: anything sharper than a right angle is a decision.
          const bend = d ? ((b[0] - a[0]) * (d[0] - b[0]) + (b[1] - a[1]) * (d[1] - b[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(d[0] - b[0], d[1] - b[1]) || 1) : -1;
          if (d && bend > 0.05) c.quadraticCurveTo(b[0], b[1], (b[0] + d[0]) / 2, (b[1] + d[1]) / 2);
          else c.lineTo(b[0], b[1]);
        }
        c.stroke();
      }
    }
    at += advance(ch) * u;
  }
  c.restore();
  return width;
}
