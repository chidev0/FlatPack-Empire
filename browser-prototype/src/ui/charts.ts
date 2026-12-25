/** Small charts for dark glass. One series, one colour, one axis each. */
import { div, el, span, svg, text } from './dom.ts';

/** Checked against the glass for contrast and for colour-blind readers. */
export const SERIES = { sales: '#4a9bd1', tension: '#c98020' } as const;

const rem = (): number => parseFloat(getComputedStyle(document.documentElement).fontSize);
const nice = (max: number): number => {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, max)));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((v) => v >= max) ?? max;
};

export interface Point {
  label: string;
  /** Fuller name for the tooltip. */
  long: string;
  value: number;
  /** The day isn't over yet. */
  partial?: boolean;
}

interface Frame {
  el: HTMLElement;
  plot: SVGElement;
  tip: (x: number, y: number, value: string, label: string) => void;
  hush: () => void;
  w: number;
  h: number;
}
function frame(title: string, w: number, h: number): Frame {
  const plot = svg('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}` });
  const [value, label] = [el('b'), span()];
  const tip = div('tip hide', value, label);
  const host = div('plot', plot, tip);
  host.style.width = `${w}px`;
  return {
    el: div('chart', el('h4', '', title), host),
    plot,
    w,
    h,
    tip: (x, y, v, l) => {
      text(value, v);
      text(label, l);
      tip.classList.remove('hide');
      tip.style.left = `${Math.max(48, Math.min(w - 48, x))}px`;
      tip.style.top = `${y}px`;
    },
    hush: () => tip.classList.add('hide'),
  };
}
const words = (x: number, y: number, s: string, anchor: 'start' | 'middle' | 'end', cls = 'tick'): SVGElement => svg('text', { x, y, 'text-anchor': anchor, class: cls }, s);

function grid(f: Frame, top: number, y: (v: number) => number, x0: number, format: (v: number) => string, low = 0): void {
  for (const v of [low, (low + top) / 2, top]) {
    f.plot.appendChild(svg('line', { x1: x0, x2: f.w, y1: y(v), y2: y(v), class: v === low ? 'base' : 'grid' }));
    f.plot.appendChild(words(x0 - 6, y(v) + 4, format(v), 'end'));
  }
}

/** Columns with a rounded top on a common baseline. */
export function columns(title: string, data: Point[], format: (v: number) => string, wide: number, high: number): HTMLElement {
  const k = rem();
  const f = frame(title, wide * k, high * k);
  const [x0, y0, y1] = [3.2 * k, f.h - 1.5 * k, 0.7 * k];
  const top = nice(Math.max(...data.map((d) => d.value)));
  const y = (v: number): number => y0 - (Math.max(0, v) / top) * (y0 - y1);
  grid(f, top, y, x0, format);
  const band = (f.w - x0) / data.length;
  const w = Math.min(24, band * 0.62);
  data.forEach((d, i) => {
    const cx = x0 + band * (i + 0.5);
    const [ty, r] = [y(d.value), Math.min(4, (y0 - y(d.value)) / 2)];
    const g = svg('g', { class: `col${d.partial ? ' partial' : ''}`, tabindex: 0, role: 'img', 'aria-label': `${d.long}: ${format(d.value)}` });
    g.appendChild(svg('path', { d: `M${cx - w / 2} ${y0}V${ty + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${y0}Z`, fill: SERIES.sales }));
    g.appendChild(svg('rect', { x: x0 + band * i, y: y1, width: band, height: y0 - y1, fill: 'transparent' }));
    const show = (): void => f.tip(cx, ty, format(d.value), d.long);
    g.addEventListener('pointerenter', show);
    g.addEventListener('focus', show);
    g.addEventListener('pointerleave', f.hush);
    g.addEventListener('blur', f.hush);
    f.plot.appendChild(g);
    if (i % Math.ceil(data.length / 8) === (data.length - 1) % Math.ceil(data.length / 8)) f.plot.appendChild(words(cx, f.h - 0.3 * k, d.label, 'middle'));
  });
  return f.el;
}

/** One line, an optional threshold with its name on it, and a crosshair. */
export function line(title: string, data: Point[], format: (v: number) => string, wide: number, high: number, o: { color?: string; mark?: { name: string; value: number }; low?: number } = {}): HTMLElement {
  const k = rem();
  const f = frame(title, wide * k, high * k);
  const color = o.color ?? SERIES.sales;
  const [x0, y0, y1] = [3.2 * k, f.h - 1.5 * k, 0.9 * k];
  const top = nice(Math.max(...data.map((d) => d.value), o.mark?.value ?? 0));
  const low = Math.min(o.low ?? 0, ...data.map((d) => d.value));
  const y = (v: number): number => y0 - ((v - low) / (top - low)) * (y0 - y1);
  const x = (i: number): number => x0 + 8 + ((f.w - x0 - 20) * i) / Math.max(1, data.length - 1);
  grid(f, top, y, x0, format, low);
  if (o.mark) {
    const my = y(o.mark.value);
    f.plot.append(svg('line', { x1: x0, x2: f.w, y1: my, y2: my, class: 'mark' }), words(x0 + 6, my - 5, `${o.mark.name} ${format(o.mark.value)}`, 'start', 'tick named'));
  }
  const d = data.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
  const end = data.length - 1;
  f.plot.append(
    svg('path', { d: `${d}L${x(end)} ${y0}L${x(0)} ${y0}Z`, fill: color, opacity: 0.1 }),
    svg('path', { d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }),
    svg('circle', { cx: x(end), cy: y(data[end].value), r: 4.5, fill: color, class: 'spot' }),
  );
  data.forEach((p, i) => {
    if (i % Math.ceil(data.length / 7) === end % Math.ceil(data.length / 7)) f.plot.appendChild(words(x(i), f.h - 0.3 * k, p.label, i === end ? 'end' : 'middle'));
  });
  const hair = svg('line', { y1, y2: y0, class: 'hair', visibility: 'hidden' });
  const spot = svg('circle', { r: 4.5, fill: color, class: 'spot', visibility: 'hidden' });
  const pad = svg('rect', { x: x0, y: 0, width: f.w - x0, height: y0, fill: 'transparent' });
  pad.addEventListener('pointermove', (e) => {
    const box = f.plot.getBoundingClientRect();
    const at = Math.max(0, Math.min(end, Math.round((((e as PointerEvent).clientX - box.left - x0 - 8) / Math.max(1, f.w - x0 - 20)) * end)));
    const p = data[at];
    for (const [a, v] of [['x1', x(at)], ['x2', x(at)], ['visibility', 'visible']] as const) hair.setAttribute(a, String(v));
    for (const [a, v] of [['cx', x(at)], ['cy', y(p.value)], ['visibility', 'visible']] as const) spot.setAttribute(a, String(v));
    f.tip(x(at), y(p.value), format(p.value), p.long);
  });
  pad.addEventListener('pointerleave', () => {
    hair.setAttribute('visibility', 'hidden');
    spot.setAttribute('visibility', 'hidden');
    f.hush();
  });
  f.plot.append(hair, spot, pad);
  return f.el;
}

/** −1 to 1 around a middle that means nothing in particular. */
export function lean(left: string, right: string): { el: HTMLElement; set: (v: number) => void } {
  const fill = span('fill');
  return {
    el: div('lean', span('', left), div('track', fill), span('', right)),
    set: (v) => {
      const x = Math.max(-1, Math.min(1, v));
      fill.style.left = `${x < 0 ? 50 + x * 50 : 50}%`;
      fill.style.width = `${Math.abs(x) * 50}%`;
      fill.dataset.side = x < 0 ? 'l' : 'r';
    },
  };
}
