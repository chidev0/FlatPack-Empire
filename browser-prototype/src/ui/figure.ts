/**
 * People as they would look in an assembly manual: a few ink lines, and the
 * colour of their coat. The mouth is the only gauge in here.
 */
import { PART, SLOT } from '../render/anatomy.ts';
import type { Look } from '../render/looks.ts';
import { KNIT, SHELL } from '../render/needlework.ts';
import type { Sku } from '../sim/catalog.ts';
import type { Trolley } from '../sim/types.ts';
import { svg } from './dom.ts';

const INK = '#23282a';
const KRAFT = '#c99f68';
const hex = (n: number): string => `#${Math.max(0, Math.round(n)).toString(16).padStart(6, '0')}`;

type Kids = (SVGElement | false | null)[];
const line = { stroke: INK, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } as const;
const shape = (d: string, fill = 'none', more: Record<string, string | number> = {}): SVGElement => svg('path', { d, fill, ...line, ...more });
const disc = (cx: number, cy: number, r: number, fill: string, more: Record<string, string | number> = {}): SVGElement => svg('circle', { cx, cy, r, fill, ...line, ...more });
/** A sleeve or a trouser leg: ink outside, cloth inside. */
const limb = (d: string, fill: string, wide: number): SVGElement =>
  svg('g', {}, svg('path', { d, fill: 'none', ...line, 'stroke-width': wide + 3.4 }), svg('path', { d, fill: 'none', ...line, stroke: fill, 'stroke-width': wide }));

export interface Person {
  el: SVGElement;
  feel(mood: number): void;
}

/** Forty-eight units across, feet at a hundred. */
export function person(look: Look, push = false): Person {
  const c = (slot: keyof typeof SLOT): string => hex(look.colors[SLOT[slot]]);
  const has = (...parts: number[]): boolean => parts.some((p) => look.parts.includes(p));
  const child = look.age === 'child';
  const over = has(PART.parka, PART.coat, PART.puffer);
  const body = over ? c('outer') : c('top');
  const head = child ? 13.4 : 11.4;
  const y = 19;
  const kids: Kids = [];

  if (has(PART.backpack)) kids.push(shape('M10 38 Q9 32 16 32 L32 32 Q39 32 38 38 L39 58 Q38 63 32 63 L16 63 Q10 63 9 58 Z', c('bag')));
  if (has(PART.long, PART.bob, PART.hijab)) kids.push(shape(has(PART.bob) ? 'M10.5 18 Q9 33 14 34 L34 34 Q39 33 37.500 18 Z' : 'M10.500 17 Q8 40 13 43 L35 43 Q40 40 37.500 17 Z', has(PART.hijab) ? c('scarf') : c('hair')));
  if (has(PART.tail)) kids.push(shape('M34 14 Q43 16 41 30 Q38 33 36.500 28 Q37.500 20 33 18 Z', c('hair')));

  // Legs first, then whatever hangs over them.
  if (has(PART.skirt)) {
    kids.push(limb('M20 78 L19.500 94', c('shin'), 4.4), limb('M28 78 L28.500 94', c('shin'), 4.4));
    kids.push(shape('M15.500 56 L32.500 56 L37.500 81 Q24 85 10.500 81 Z', c('bottom')));
  } else {
    const wide = has(PART.wide) ? 9.4 : 7;
    kids.push(limb('M19.800 60 L18.600 93', c('bottom'), wide), limb('M28.200 60 L29.400 93', c('bottom'), wide));
  }
  kids.push(shape('M12.200 99 Q12 93.500 18 93.500 Q23 93.500 23 99 Z', c('shoe')), shape('M25 99 Q25 93.500 30 93.500 Q36 93.500 35.800 99 Z', c('shoe')));

  // The arm behind.
  const [mitt, hand] = look.mittens ? [hex(look.mittens), 3.6] : [c('hand'), 3];
  const sleeve = has(PART.vest) ? c('top') : body;
  const reach = push ? ['M34 40 L40 50 L47 53', 48.5, 53.4] as const : ['M33.500 40 L38.600 52 L38 64', 38, 66.5] as const;
  kids.push(limb(reach[0], sleeve, 6), disc(reach[1], reach[2], hand, mitt));

  if (has(PART.hood)) kids.push(shape('M11.500 33 Q12 23 24 23 Q36 23 36.500 33 Q31 39 24 39 Q17 39 11.500 33 Z', over ? c('lining') : c('lining')));
  if (has(PART.parka)) kids.push(shape('M14.500 35 Q24 29.500 33.500 35 L37 74 Q24 78 11 74 Z', body), shape('M24 36 L24 75.500'), shape('M14.500 59 L20 60 M28 60 L33.500 59'));
  else if (has(PART.coat)) kids.push(shape('M15 35 Q24 29.500 33 35 L38 81 Q24 85 10 81 Z', body), shape('M19 34 L24 48 L29 34 M24 48 L24 82'));
  else if (has(PART.puffer)) kids.push(shape('M13.500 35 Q24 29 34.500 35 Q39.500 50 36 65 Q24 68.500 12 65 Q8.500 50 13.500 35 Z', body), shape('M11.200 45 Q24 48.500 36.800 45 M10.800 55 Q24 58.500 37.200 55'));
  else {
    kids.push(shape('M14.500 35 Q24 30 33.500 35 L35 63 Q24 66.500 13 63 Z', body));
    if (look.pattern.top === KNIT.yoke) kids.push(shape('M14.500 43 L17.700 39.500 L20.800 43 L24 39.500 L27.200 43 L30.300 39.500 L33.500 43', 'none', { stroke: c('trim'), 'stroke-width': 1.8 }));
    if (look.pattern.top === KNIT.breton) kids.push(shape('M14 44 L34 44 M13.700 50 L34.300 50 M13.300 56 L34.700 56', 'none', { stroke: c('trim'), 'stroke-width': 1.8 }));
    if (look.pattern.top === KNIT.band) kids.push(shape('M13.800 48 L34.200 48', 'none', { stroke: c('accent'), 'stroke-width': 4, 'stroke-linecap': 'butt' }));
  }
  if (over && look.pattern.outer === SHELL.yoke) kids.push(shape('M13.800 43 Q24 46.500 34.200 43', 'none', { stroke: c('accent'), 'stroke-width': 2.600 }));
  if (has(PART.vest)) kids.push(shape('M15.500 35 Q24 31 32.500 35 L34 62 Q24 65 14 62 Z', c('outer')), shape('M14.600 50 L33.400 50 M14.300 56 L33.700 56', 'none', { stroke: '#ece6d3', 'stroke-width': 2.4 }));
  if (has(PART.apron)) kids.push(shape('M18 42 L30 42 L33.500 76 L14.500 76 Z', c('accent')));
  if (has(PART.crossbody)) kids.push(shape('M15 36 L34 60', 'none', { 'stroke-width': 2.4 }), shape('M31 58 L40 58 L39.500 67 L31.500 67 Z', c('bag')));
  if (has(PART.tote)) kids.push(shape('M8 40 Q5 48 5 54 M13 40 Q14 48 14 54', 'none', { 'stroke-width': 1.6 }), shape('M3 54 L16 54 L15 72 L4 72 Z', c('bag')));
  // The arm in front.
  const near = push ? ['M14.500 40 L20 52 L30 54.500', 31.500, 54.800] as const : ['M14.500 40 L9.400 52 L10 64', 10, 66.500] as const;
  kids.push(limb(near[0], sleeve, 6), disc(near[1], near[2], hand, mitt));

  // Head.
  kids.push(disc(24, y, head, c('skin')));
  if (has(PART.beard)) kids.push(shape(`M${24 - head} ${y + 1} Q${24 - head + 1} ${y + head + 5} 24 ${y + head + 5} Q${24 + head - 1} ${y + head + 5} ${24 + head} ${y + 1} Q${24 + head * 0.6} ${y + 5} 24 ${y + 4} Q${24 - head * 0.6} ${y + 5} ${24 - head} ${y + 1} Z`, c('hair')));
  const top = y - head;
  const [l, r] = [24 - head, 24 + head];
  const cap = (low: number, peak: number): string => `M${l - 0.4} ${y - low} Q${l + 0.5} ${top - peak} 24 ${top - peak} Q${r - 0.5} ${top - peak} ${r + 0.4} ${y - low}`;
  if (has(PART.crop, PART.swept, PART.bob, PART.long, PART.tail, PART.bun) && !has(PART.beanie, PART.cap)) {
    if (has(PART.bun)) kids.push(disc(24, top - 2.6, 4.6, c('hair')));
    kids.push(shape(`${cap(0, 1.4)} Q${r - 4} ${y - 6.5} ${has(PART.swept) ? 17 : 24} ${y - 6.2} Q${l + 3} ${y - 6} ${l - 0.4} ${y} Z`, c('hair')));
  }
  if (has(PART.curls, PART.coils) && !has(PART.beanie, PART.cap)) {
    kids.push(shape(`M${l - 1} ${y + 1} Q${l - 4} ${y - 5} ${l + 0.5} ${y - 7} Q${l + 1} ${top - 2} ${l + 7} ${top - 1} Q24 ${top - 6} ${r - 7} ${top - 1} Q${r - 1} ${top - 2} ${r - 0.5} ${y - 7} Q${r + 4} ${y - 5} ${r + 1} ${y + 1} Q${r - 3} ${y - 6} 24 ${y - 6.5} Q${l + 3} ${y - 6} ${l - 1} ${y + 1} Z`, c('hair')));
  }
  if (has(PART.thin)) kids.push(shape(`M${l - 0.5} ${y + 2} Q${l - 2} ${y - 4} ${l + 1.5} ${y - 6} M${r + 0.5} ${y + 2} Q${r + 2} ${y - 4} ${r - 1.5} ${y - 6}`, 'none', { stroke: c('hair'), 'stroke-width': 3 }));
  if (has(PART.beanie)) {
    if (has(PART.pom)) kids.push(disc(24, top - 4.4, 4, c('trim')));
    kids.push(shape(`${cap(4.5, 2.6)} Z`, c('hat')), shape(`M${l - 1} ${y - 3} Q24 ${y - 6.5} ${r + 1} ${y - 3} L${r + 0.6} ${y - 7.6} Q24 ${y - 11} ${l - 0.6} ${y - 7.600} Z`, c('trim')));
  }
  if (has(PART.cap)) kids.push(shape(`${cap(4.500, 1.200)} Z`, c('hat')), shape(`M${l - 6} ${y - 3} Q${l + 2} ${y - 7} 24 ${y - 5} L24 ${y - 3.600} Z`, c('hat')));
  if (has(PART.hijab)) kids.push(shape(`M24 ${top - 1.6} Q${l - 3} ${top - 1} ${l - 1.6} ${y + 4} Q${l} ${y + 13} 24 ${y + 15} Q${r} ${y + 13} ${r + 1.6} ${y + 4} Q${r + 3} ${top - 1} 24 ${top - 1.6} Z M24 ${top + 4} Q${l + 2.4} ${top + 5} ${l + 3} ${y + 2} Q${l + 5} ${y + 9.500} 24 ${y + 9.500} Q${r - 5} ${y + 9.500} ${r - 3} ${y + 2} Q${r - 2.400} ${top + 5} 24 ${top + 4} Z`, c('scarf'), { 'fill-rule': 'evenodd' }));
  if (has(PART.scarf)) kids.push(shape('M13.500 32 Q24 38.500 34.500 32 L35 37 Q24 43.500 13 37 Z', c('scarf')), shape('M27 39.500 L33 38 L34.500 53 L28.500 54 Z', c('scarf')));

  // Face.
  for (const x of [20, 28]) kids.push(svg('circle', { cx: x, cy: y + 0.6, r: 1.35, fill: INK }));
  if (has(PART.glasses)) kids.push(disc(19.8, y + 0.6, 3.5, 'rgba(255,255,255,.35)', { 'stroke-width': 1.4 }), disc(28.200, y + 0.600, 3.500, 'rgba(255,255,255,.35)', { 'stroke-width': 1.4 }), shape(`M23.300 ${y + 0.4} L24.700 ${y + 0.4}`, 'none', { 'stroke-width': 1.4 }));
  const mouth = shape('M20.500 25 L27.500 25', 'none', { 'stroke-width': 1.9 });
  kids.push(mouth);
  let felt = '';
  const el = svg('svg', { viewBox: push ? '1 0 52 101' : '1 0 46 101', class: 'person', 'aria-hidden': 'true' }, ...kids.filter((k): k is SVGElement => k !== false && k !== null));
  el.style.height = `${(5.3 * look.scale * (child ? 1.04 : 1)).toFixed(2)}rem`;
  return {
    el,
    feel: (mood) => {
      const bend = mood > 0.66 ? 3.2 : mood > 0.55 ? 1.4 : mood < 0.32 ? -3 : mood < 0.42 ? -1.5 : 0;
      const d = `M20.300 ${25 - bend * 0.3} Q24 ${25 + bend} 27.700 ${25 - bend * 0.3}`;
      if (d !== felt) mouth.setAttribute('d', (felt = d));
    },
  };
}

/** Outer cartons, in units of about three centimetres: width, height. */
const CARTON: Record<Sku, readonly [number, number]> = {
  'SHELF-70': [23, 9], 'DESK-120': [34, 6], 'SOFA-300': [44, 18], 'WARD-210': [46, 7], 'MIRR-80': [22, 5], 'LAMP-40': [12, 13], 'BIRCH-PALLET': [30, 12], 'BISTRO-PLATE': [0, 0], 'CUP-06': [9, 7],
};
function boxes(goods: readonly Sku[], x: number, floor: number, room: number): SVGElement[] {
  const out: SVGElement[] = [];
  let y = floor;
  for (const sku of [...goods].sort((a, b) => CARTON[b][0] - CARTON[a][0])) {
    const [w, h] = CARTON[sku];
    if (!w) continue;
    const wide = Math.min(w, room);
    y -= h;
    out.push(shape(`M${x + (room - wide) / 2} ${y} h${wide} v${h} h${-wide} Z`, KRAFT, { 'stroke-width': 1.7 }), shape(`M${x + room / 2 - 2.5} ${y} v${h} M${x + room / 2 + 2.5} ${y} v${h}`, 'none', { 'stroke-width': 0.8 }));
  }
  return out;
}

/** What they are pushing or carrying, with what is on it. Null when their hands are free. */
export function luggage(trolley: Trolley, goods: readonly Sku[]): SVGElement | null {
  const things = goods.filter((g) => g !== 'BISTRO-PLATE');
  const draw = (w: number, ...kids: SVGElement[]): SVGElement => {
    const el = svg('svg', { viewBox: `0 0 ${w} 101`, class: 'luggage', 'aria-hidden': 'true' }, ...kids);
    el.style.height = '5.3rem';
    return el;
  };
  if (trolley === 'flatbed') {
    return draw(66, shape('M5 88 L5 50 L12 50', 'none', { 'stroke-width': 2.4 }), ...boxes(things, 10, 86, 50), shape('M4 86 L62 86 L62 90 L4 90 Z', '#c99f3c'), disc(13, 94.500, 4, '#fff'), disc(54, 94.500, 4, '#fff'));
  }
  if (trolley === 'cart') {
    return draw(48, shape('M2 53 L8 53 L15 84 L42 84', 'none', { 'stroke-width': 2.4 }), ...boxes(things, 13, 75, 28), shape('M9.500 58 L45 58 L41 76 L13.500 76 Z', 'rgba(255,255,255,.4)', { 'stroke-width': 1.7 }), shape('M18 58 L20 76 M27 58 L27.500 76 M36 58 L35 76 M11 64 L43.500 64 M12.500 70 L42.500 70', 'none', { 'stroke-width': 0.9 }), disc(18, 93, 4, '#fff'), disc(39, 93, 4, '#fff'));
  }
  if (trolley === 'basket') return draw(30, ...boxes(things, 4, 92, 22), shape('M2 81 L28 81 L25 98 L5 98 Z', '#d9a636'), shape('M5 81 Q15 62 25 81', 'none'));
  if (things.length > 0) return draw(26, shape('M3 72 L23 72 L24 98 L2 98 Z', '#e9dcc1'), shape('M8 72 Q8 63 13 63 Q18 63 18 72', 'none'));
  return null;
}

/** Their own car, seen from the pavement. */
export function car(kind: 'estate' | 'hatch' | 'van', paint: readonly [number, number, number], load: readonly Sku[]): SVGElement {
  const g = (v: number): number => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  const body = `rgb(${paint.map(g).join()})`;
  const roof = kind === 'van' ? 'M8 74 L10 47 L78 47 L92 66 L92 74 Z' : kind === 'hatch' ? 'M14 70 L24 53 L66 53 L82 70 Z' : 'M8 70 L14 53 L68 53 L84 70 Z';
  const el = svg(
    'svg',
    { viewBox: '0 28 116 73', class: 'motor', 'aria-hidden': 'true' },
    ...boxes(load, 18, kind === 'van' ? 47 : 53, 44),
    shape(roof, '#8fa3aa'),
    shape(kind === 'van' ? 'M44 47 L44 72 M66 47 L66 72' : 'M40 53 L40 70 M64 53 L66 70', 'none'),
    shape('M6 70 L86 70 Q104 71 110 77 L111 89 L5 89 Q3 80 6 70 Z', body),
    shape('M50 77 L56 77', 'none'),
    disc(25, 90, 8, '#33383b'), disc(25, 90, 3, '#d9d2c3', { 'stroke-width': 1.2 }), disc(90, 90, 8, '#33383b'), disc(90, 90, 3, '#d9d2c3', { 'stroke-width': 1.2 }),
  );
  el.style.height = '3.9rem';
  return el;
}
