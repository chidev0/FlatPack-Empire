/**
 * The press itself: sheets that lay themselves out, a few drawing helpers, and
 * the quads the results get pasted onto. What to print is decided elsewhere.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type WebGLRenderer } from 'three';
import { NEVER } from './build.ts';

/** Eight tins of paint and a bottle of ink. */
export const INK = {
  ink: '#23272b',
  linen: '#efe5d1',
  paper: '#f5efe1',
  snow: '#faf7ef',
  pine: '#234a3d',
  moss: '#2f5b4b',
  mustard: '#d39c36',
  clay: '#b8623f',
  cobalt: '#3c5c90',
  birch: '#dbc094',
  sage: '#8b9e88',
  graphite: '#343a40',
  chalk: '#dfe3dc',
} as const;
export const HEAD = '"Schibsted Grotesk Variable", "Schibsted Grotesk", sans-serif';
export const TEXT = '"Inter Variable", Inter, sans-serif';

export interface Cell {
  /** Which sheet it was printed on: 0 signage, 1 the reprintable paper, 2 the big pictures. */
  sheet: 0 | 1 | 2;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  aspect: number;
}
export type Ctx = CanvasRenderingContext2D;
export type Draw = (c: Ctx, w: number, h: number) => void;

export class Sheet {
  readonly canvas = document.createElement('canvas');
  readonly ctx: Ctx;
  readonly cells = new Map<string, Cell>();
  private readonly jobs: { id: string; w: number; h: number; draw: Draw }[] = [];
  private readonly side: number;
  private readonly no: Cell['sheet'];
  /** Share of the paper used, for whoever is wondering whether one more poster fits. */
  used = 0;

  constructor(no: Cell['sheet'], side: number, scale: number) {
    this.no = no;
    this.side = side;
    this.canvas.width = this.canvas.height = side * scale;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    this.ctx = ctx;
    ctx.scale(scale, scale);
  }
  put(id: string, w: number, h: number, draw: Draw): void {
    this.jobs.push({ id, w, h, draw });
  }
  /** Lays everything out and prints it: tallest first, each into the lowest gap in the skyline. The top left corner can be kept free. */
  print(keepW = 0, keepH = 0): void {
    let sky = keepW > 0 ? [{ x: 0, y: keepH + 4, w: keepW + 4 }, { x: keepW + 4, y: 0, w: this.side - keepW - 4 }] : [{ x: 0, y: 0, w: this.side }];
    let area = keepW * keepH;
    for (const { id, w, h, draw } of this.jobs.sort((a, b) => b.h - a.h || b.w - a.w)) {
      let at: { x: number; y: number } | null = null;
      for (const { x } of sky) {
        if (x + w > this.side) continue;
        const y = Math.max(...sky.filter((s) => s.x < x + w && s.x + s.w > x).map((s) => s.y));
        if (!at || y < at.y) at = { x, y };
      }
      if (!at || at.y + h > this.side) throw new Error(`Print sheet is full at ${id}`);
      const { x, y } = at;
      this.paint(x, y, w, h, draw);
      area += w * h;
      this.cells.set(id, { sheet: this.no, u0: x / this.side, v0: 1 - (y + h) / this.side, u1: (x + w) / this.side, v1: 1 - y / this.side, aspect: w / h });
      const [x1, next] = [Math.min(this.side, x + w + 4), [] as typeof sky];
      for (const s of sky) {
        if (s.x < x) next.push({ x: s.x, y: s.y, w: Math.min(s.w, x - s.x) });
        if (s.x + s.w > x1) next.push({ x: Math.max(s.x, x1), y: s.y, w: s.x + s.w - Math.max(s.x, x1) });
      }
      sky = [...next, { x, y: y + h + 4, w: x1 - x }].sort((a, b) => a.x - b.x);
    }
    this.used = area / (this.side * this.side);
    this.jobs.length = 0;
  }
  paint(x: number, y: number, w: number, h: number, draw: Draw): void {
    const c = this.ctx;
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    draw(c, w, h);
    c.restore();
  }
  /** Reprint one cell. */
  again(id: string, draw: Draw): void {
    const k = this.cells.get(id);
    if (!k) throw new Error(`Nothing printed for ${id}`);
    const s = this.side;
    this.paint(k.u0 * s, (1 - k.v1) * s, (k.u1 - k.u0) * s, (k.v1 - k.v0) * s, draw);
  }
}

export function toTexture(s: Sheet, renderer: WebGLRenderer): CanvasTexture {
  const t = new CanvasTexture(s.canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true;
  return t;
}

// ---------------------------------------------------------------- drawing helpers

export const fill = (c: Ctx, color: string, x: number, y: number, w: number, h: number): void => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
export const round = (c: Ctx, color: string, x: number, y: number, w: number, h: number, r: number): void => {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
};
export const disc = (c: Ctx, color: string, x: number, y: number, r: number): void => {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};
export interface TextStyle {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  font?: string;
  tracking?: number;
}
export const write = (c: Ctx, text: string, x: number, y: number, o: TextStyle): number => {
  c.font = `${o.weight ?? 700} ${o.size}px ${o.font ?? HEAD}`;
  c.fillStyle = o.color ?? INK.linen;
  c.textAlign = o.align ?? 'left';
  c.textBaseline = 'alphabetic';
  c.letterSpacing = `${o.tracking ?? 0}px`;
  c.fillText(text, x, y);
  const w = c.measureText(text).width;
  c.letterSpacing = '0px';
  return w;
};
/** Shrinks to fit, for product names with ambitions. */
export const fit = (c: Ctx, text: string, x: number, y: number, room: number, o: TextStyle): number => {
  c.font = `${o.weight ?? 700} ${o.size}px ${o.font ?? HEAD}`;
  c.letterSpacing = `${o.tracking ?? 0}px`;
  const w = c.measureText(text).width;
  return write(c, text, x, y, w > room ? { ...o, size: (o.size * room) / w } : o);
};
/** Plain drawn arrow. `turn` in quarter turns clockwise from up. */
export const arrow = (c: Ctx, x: number, y: number, s: number, turn = 0, color: string = INK.linen, weight = 0.17): void => {
  c.save();
  c.translate(x, y);
  c.rotate((turn * Math.PI) / 2);
  c.strokeStyle = color;
  c.lineWidth = s * weight;
  c.lineCap = 'butt';
  c.lineJoin = 'miter';
  c.beginPath();
  c.moveTo(0, s * 0.5);
  c.lineTo(0, -s * 0.42);
  c.moveTo(-s * 0.38, -s * 0.04);
  c.lineTo(0, -s * 0.42);
  c.lineTo(s * 0.38, -s * 0.04);
  c.stroke();
  c.restore();
};
export const barcode = (c: Ctx, x: number, y: number, w: number, h: number, seed: number, color = '#22201c'): void => {
  c.fillStyle = color;
  let k = seed * 7 + 3;
  for (let q = 0; q < w; ) {
    k = (k * 73 + 41) % 997;
    const bar = 1.5 + (k % 4) * 1.6;
    if (k % 2) c.fillRect(x + q, y, bar, h);
    q += bar + 1.2;
  }
};

// ---------------------------------------------------------------- putting them up

export interface SignOptions {
  glow?: number;
  rough?: number;
  cut?: number;
  /** Lamp or ceiling group for lit signs. */
  flags?: number;
  /** Print on the back as well. */
  both?: boolean;
}

/** Collects printed quads into one mesh. */
export class Prints {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private sur: number[] = [];
  private idx: number[] = [];
  private readonly cell: (id: string) => Cell;

  constructor(cell: (id: string) => Cell) {
    this.cell = cell;
  }

  private quad(p: readonly number[][], n: readonly [number, number, number], c: Cell, o: SignOptions): void {
    const base = this.pos.length / 3;
    const uv = [[c.u0, c.v0], [c.u1, c.v0], [c.u1, c.v1], [c.u0, c.v1]];
    p.forEach((v, i) => {
      this.pos.push(v[0], v[1], v[2]);
      this.nor.push(n[0] * 127, n[1] * 127, n[2] * 127, 0);
      this.uv.push(uv[i][0], uv[i][1]);
      this.sur.push(Math.round(Math.min(7.9, o.glow ?? 0) * 32), (o.flags ?? 0) | c.sheet, Math.round((o.rough ?? 0.72) * 255), Math.round(Math.min(NEVER, o.cut ?? NEVER) * 10));
    });
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Upright panel, bottom edge at y, facing (sin yaw, cos yaw). Height defaults to the print's own shape. */
  up(id: string, x: number, y: number, z: number, w: number, yaw: number, o: SignOptions = {}, h?: number): this {
    const c = this.cell(id);
    const tall = h ?? w / c.aspect;
    const face = (a: number): void => {
      const [rx, rz] = [Math.cos(a) * (w / 2), -Math.sin(a) * (w / 2)];
      this.quad([[x - rx, y, z - rz], [x + rx, y, z + rz], [x + rx, y + tall, z + rz], [x - rx, y + tall, z - rz]], [Math.sin(a), 0, Math.cos(a)], c, o);
    };
    face(yaw);
    if (o.both) face(yaw + Math.PI);
    return this;
  }

  /** Flat on something. The top of the print points along yaw. */
  flat(id: string, x: number, y: number, z: number, w: number, d: number, yaw: number, o: SignOptions = {}): this {
    const c = this.cell(id);
    const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
    const [rx, rz] = [-fz, fx];
    const p = (a: number, b: number): number[] => [x + (rx * a * w) / 2 + (fx * b * d) / 2, y, z + (rz * a * w) / 2 + (fz * b * d) / 2];
    this.quad([p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)], [0, 1, 0], c, o);
    return this;
  }

  /** Any four corners, bottom-left first, counter-clockwise from the front. */
  skew(id: string, corners: readonly number[][], normal: readonly [number, number, number], o: SignOptions = {}): this {
    this.quad(corners, normal, this.cell(id), o);
    return this;
  }

  get empty(): boolean {
    return this.idx.length === 0;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('aNormal', new BufferAttribute(new Int8Array(this.nor), 4, true));
    g.setAttribute('aUv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aSurf', new BufferAttribute(new Uint8Array(this.sur), 4, false));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
