/** Just enough DOM: build once, then write only what changed. */
export type Child = Node | string | number | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  add(node, ...children);
  return node;
}
export const div = (cls = '', ...children: Child[]): HTMLDivElement => el('div', cls, ...children);
export const span = (cls = '', ...children: Child[]): HTMLSpanElement => el('span', cls, ...children);

export function add(node: Node, ...children: Child[]): void {
  for (const c of children) if (c !== null && c !== undefined && c !== false) node.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
}
export function fill(node: Node, ...children: Child[]): void {
  node.textContent = '';
  add(node, ...children);
}

export function button(cls: string, children: Child | Child[], act: (e: MouseEvent) => void, label = ''): HTMLButtonElement {
  const b = el('button', cls, ...(Array.isArray(children) ? children : [children]));
  b.type = 'button';
  if (label) {
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  b.addEventListener('click', (e) => {
    act(e);
    // Focus goes back to the store, so Space pauses instead of pressing the same button again.
    if (e.detail > 0) b.blur();
  });
  return b;
}

interface Memo {
  text?: string;
  cls?: Map<string, boolean>;
  css?: Map<string, string>;
  attr?: Map<string, string>;
}
const memos = new WeakMap<Element, Memo>();
const memo = (node: Element): Memo => {
  let m = memos.get(node);
  if (!m) memos.set(node, (m = {}));
  return m;
};

export function text(node: Element, value: string | number): boolean {
  const v = String(value);
  const m = memo(node);
  if (m.text === v) return false;
  m.text = v;
  node.textContent = v;
  return true;
}
export function flag(node: Element, cls: string, on: boolean): boolean {
  const m = memo(node);
  const map = (m.cls ??= new Map());
  if (map.get(cls) === on) return false;
  map.set(cls, on);
  node.classList.toggle(cls, on);
  return true;
}
export function css(node: HTMLElement | SVGElement, prop: string, value: string): void {
  const m = memo(node);
  const map = (m.css ??= new Map());
  if (map.get(prop) === value) return;
  map.set(prop, value);
  node.style.setProperty(prop, value);
}
export function attr(node: Element, name: string, value: string): void {
  const m = memo(node);
  const map = (m.attr ??= new Map());
  if (map.get(name) === value) return;
  map.set(name, value);
  node.setAttribute(name, value);
}
/** Restarts a CSS animation class. */
export function pulse(node: HTMLElement, cls: string): void {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number> = {}, ...children: Child[]): SVGElement {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  add(node, ...children);
  return node;
}

interface Rows<T, R> {
  make(item: T): R;
  update(row: R, item: T): void;
}

/** A keyed list whose rows slide in and fade out. */
export class List<T, R extends { el: HTMLElement }> {
  readonly rows = new Map<string | number, R>();
  private readonly host: HTMLElement;
  private readonly key: (item: T) => string | number;
  private readonly by: Rows<T, R>;
  private readonly leave: number;

  constructor(host: HTMLElement, key: (item: T) => string | number, make: (item: T) => R, update: (row: R, item: T) => void, leave = 200) {
    this.host = host;
    this.key = key;
    this.by = { make, update };
    this.leave = leave;
  }

  render(items: readonly T[]): void {
    const seen = new Set<string | number>();
    let before: ChildNode | null = this.host.firstChild;
    for (const item of items) {
      const k = this.key(item);
      seen.add(k);
      let row = this.rows.get(k);
      if (!row) {
        row = this.by.make(item);
        row.el.classList.add('enter');
        this.rows.set(k, row);
      }
      this.by.update(row, item);
      while (before && (before as HTMLElement).classList?.contains('leaving')) before = before.nextSibling;
      if (row.el !== before) this.host.insertBefore(row.el, before);
      else before = before.nextSibling;
    }
    for (const [k, row] of this.rows) {
      if (seen.has(k)) continue;
      this.rows.delete(k);
      row.el.classList.add('leaving');
      setTimeout(() => row.el.remove(), this.leave);
    }
  }
}

/** A round gauge: amber while someone is on it, grey while nobody is. */
export function ring(size = 20, stroke = 2.6): { el: SVGElement; set: (share: number) => void } {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const arc = svg('circle', { cx: size / 2, cy: size / 2, r, class: 'arc', 'stroke-width': stroke, 'stroke-dasharray': c, 'stroke-dashoffset': c, transform: `rotate(-90 ${size / 2} ${size / 2})` });
  const node = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'ring' }, svg('circle', { cx: size / 2, cy: size / 2, r, class: 'track', 'stroke-width': stroke }), arc);
  return { el: node, set: (share) => css(arc, 'stroke-dashoffset', `${(c * (1 - Math.max(0, Math.min(1, share)))).toFixed(1)}`) };
}

export function bar(cls = ''): { el: HTMLElement; set: (share: number) => void } {
  const inner = span('fill');
  return { el: div(`bar ${cls}`, inner), set: (share) => css(inner, 'transform', `scale(${Math.max(0, Math.min(1, share)).toFixed(3)}, 1)`) };
}
