/** Birches and spruces. Outdoors it is December, so the birches are mostly an idea and the spruces are doing the work. */
import { Build, type Finish, finish, FLAG_LEAF } from './build.ts';

const BARK = finish(0xe4dfd3, 'plaster', 0.9);
const NOTCH = finish(0x33312d, 'plain', 0.9);
const TWIG = finish(0x6b5148, 'plain', 0.9);
const NEEDLE: readonly Finish[] = [finish(0x2c4a3e, 'leaf', 0.9), finish(0x35574a, 'leaf', 0.9), finish(0x27413a, 'leaf', 0.9)];
const GREENS: readonly Finish[] = [finish(0x4f7a3f, 'leaf', 0.8), finish(0x638c48, 'leaf', 0.8), finish(0x3f6b3c, 'leaf', 0.8), finish(0x86a254, 'leaf', 0.8)];

const rnd = (seed: number): (() => number) => {
  let k = (seed * 9277 + 11) >>> 0;
  return () => {
    k = (Math.imul(k, 1664525) + 1013904223) >>> 0;
    return k / 4294967296;
  };
};

/** One metre tall, to be scaled: tiers of cut paper, each one tired in its own way. */
export function spruceShape(seed: number): Build {
  const r = rnd(seed);
  const b = new Build().use(finish(0x5a463b, 'plain', 0.9)).cyl(0, 0, 0, 0.022, 0.16, 7);
  const tiers = 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = 0.13 + t * 0.74;
    const wide = 0.235 * (1 - t) ** 0.82 + 0.022;
    const tall = 0.24 - t * 0.09;
    const n = 9 - Math.floor(t * 3);
    const spin = r() * 6;
    b.hold(1 + (i % 12)).use(NEEDLE[i % 3]);
    const rim: [number, number, number][] = [];
    for (let k = 0; k < n * 2; k++) {
      const a = spin + (k / (n * 2)) * Math.PI * 2;
      const q = wide * (k % 2 ? 0.74 : 1.02 + r() * 0.14);
      rim.push([Math.sin(a) * q, y - (k % 2 ? 0 : 0.028 + r() * 0.022), Math.cos(a) * q]);
    }
    for (let k = 0; k < rim.length; k++) {
      const [p, q] = [rim[k], rim[(k + 1) % rim.length]];
      const up = 0.16;
      b.quad(p, q, [q[0] * up, y + tall, q[2] * up], [p[0] * up, y + tall, p[2] * up], true);
    }
  }
  return b.hold();
}

/** A dark nick in the bark: a strip that follows the trunk round. */
function nick(b: Build, cx: number, cz: number, y: number, r: number, a: number, half: number, tall: number): void {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const [p, q] = [a - half + (2 * half * i) / n, a - half + (2 * half * (i + 1)) / n];
    // Thick in the middle and drawn out at the ends, like a pen that was pressed.
    const [h0, h1] = [tall * (0.16 + 0.84 * Math.sin((Math.PI * i) / n)), tall * (0.16 + 0.84 * Math.sin((Math.PI * (i + 1)) / n))];
    b.quad([cx + Math.sin(p) * r, y - h0, cz + Math.cos(p) * r], [cx + Math.sin(q) * r, y - h1, cz + Math.cos(q) * r], [cx + Math.sin(q) * r, y + h1, cz + Math.cos(q) * r], [cx + Math.sin(p) * r, y + h0, cz + Math.cos(p) * r]);
  }
}

/** One metre tall: a pale trunk with dark nicks and a crown that is only lines until May. */
export function birchShape(seed: number): Build {
  const r = rnd(seed);
  const b = new Build().use(BARK).hold(3);
  const bend = (y: number): readonly [number, number] => [0.03 * Math.sin(y * 3.1 + seed), 0.024 * Math.sin(y * 4.3 + seed * 2)];
  for (let i = 0; i < 6; i++) {
    const [y0, y1] = [i / 6.4, (i + 1) / 6.4];
    const [[ax, az], [cx, cz]] = [bend(y0), bend(y1)];
    b.rod([ax, y0, az], [cx, y1, cz], 0.017 * (1 - y0 * 0.85), 0.017 * (1 - y1 * 0.85), 8);
  }
  b.use(NOTCH);
  for (let i = 0; i < 9; i++) {
    const [y, a] = [0.05 + 0.5 * r(), r() * 6.28];
    const [cx, cz] = bend(y);
    nick(b, cx, cz, y, 0.0174 * (1 - y * 0.85) + 0.0004, a, 0.35 + 0.5 * r(), 0.0018 + 0.0016 * r());
  }
  b.hold();
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    const y = 0.34 + 0.56 * t;
    const a = i * 2.4 + r();
    const long = (0.27 - 0.17 * t) * (0.75 + 0.5 * r());
    const [sx, sz] = bend(y);
    const at = (k: number, side = 0, drop = 0): [number, number, number] => [sx + Math.sin(a + side) * long * k, y + long * (1.1 * k - 0.55 * k * k) - drop, sz + Math.cos(a + side) * long * k];
    b.use(t < 0.5 ? BARK : TWIG).rod(at(0), at(0.6), 0.005 * (1 - t * 0.4), 0.0032, 4).use(TWIG).rod(at(0.6), at(1), 0.0032, 0.0014, 3);
    // Fine stuff hangs. That is how anybody tells a birch in winter.
    for (let q = 0; q < 4; q++) {
      const k = 0.45 + q * 0.18;
      const s = (q % 2 ? 1 : -1) * (0.25 + r() * 0.4);
      b.rod(at(k), at(k + 0.1, s, 0.05 + r() * 0.07), 0.0019, 0.0009, 3);
    }
  }
  return b;
}

export function shrub(b: Build, x: number, z: number, s: number, seed: number): void {
  const r = rnd(seed);
  b.at(x, 0.04, z, r() * 6).flag(FLAG_LEAF);
  for (let i = 0; i < 4; i++) b.use(NEEDLE[Math.floor(r() * 3)]).blob((r() - 0.5) * s, s * (0.3 + 0.2 * r()), (r() - 0.5) * s, s * (0.35 + 0.2 * r()), s * (0.3 + 0.16 * r()), s * (0.35 + 0.2 * r()), 0.4, 8, i + seed);
  b.flag(0);
}

const YOUNG = finish(0xa9b457, 'leaf', 0.75);

/** The indoor kind: small leaves on fine twigs, because people stand right under it. Returns where the twigs end. */
export function indoorBirch(b: Build, x: number, z: number, h: number, seed: number): (readonly [number, number, number])[] {
  const r = rnd(seed);
  const bend = (y: number): readonly [number, number] => [0.1 * Math.sin(y * 0.9 + seed), 0.08 * Math.sin(y * 1.2 + seed * 2)];
  const [bx, bz] = bend(0);
  b.at(x - bx, 0, z - bz).cut(99).flag(0).use(BARK).hold(3);
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const [y0, y1] = [(i / steps) * h * 0.95, ((i + 1) / steps) * h * 0.95];
    const [[ax, az], [cx, cz]] = [bend(y0), bend(y1)];
    b.rod([ax, y0, az], [cx, y1, cz], 0.088 * (1 - (i / steps) * 0.8), 0.088 * (1 - ((i + 1) / steps) * 0.8), 12);
  }
  b.use(NOTCH);
  for (let i = 0; i < 62; i++) {
    const [y, a] = [h * (0.12 + 0.62 * r()), r() * 6.28];
    const [cx, cz] = bend(y);
    nick(b, cx, cz, y, 0.0885 * (1 - (y / h) * 0.84) + 0.0015, a, 0.2 + 0.75 * r() ** 2, 0.0035 + r() ** 2 * 0.012);
  }
  b.hold();
  const tips: (readonly [number, number, number])[] = [];
  const spray = (cx: number, cy: number, cz: number, n: number, wide: number): void => {
    tips.push([cx, cy, cz]);
    for (let k = 0; k < n; k++) {
      const [a, q, up] = [r() * 6.28, wide * Math.sqrt(r()), (r() - 0.42) * wide * 1.3];
      const pick = Math.floor(r() * 5);
      b.use(pick === 4 ? YOUNG : GREENS[pick]).leaf([cx + Math.sin(a) * q, cy + up, cz + Math.cos(a) * q], a + (r() - 0.5) * 1.6, 0.25 - r() * 1.1, 0.1 + r() * 0.055, 0.062 + r() * 0.03, 0.5, 2);
    }
  };
  const arms = 19;
  for (let i = 0; i < arms; i++) {
    const t = i / (arms - 1);
    const y = h * (0.37 + 0.52 * t);
    const a = i * 2.4 + r() * 0.5;
    const long = h * (0.27 - 0.17 * t) * (0.8 + 0.4 * r());
    const [sx, sz] = bend(y);
    const at = (k: number): [number, number, number] => [sx + Math.sin(a) * long * k, y + long * (0.95 * k - 0.62 * k * k), sz + Math.cos(a) * long * k];
    b.flag(0).use(BARK).rod(at(0), at(0.5), 0.024 * (1 - t * 0.5), 0.015, 6).rod(at(0.5), at(1), 0.015, 0.006, 5);
    b.flag(FLAG_LEAF).hold(2);
    for (const k of [0.34, 0.52, 0.7, 0.86, 1]) {
      const [px, py, pz] = at(k);
      const side = a + ((k * 40) % 2 > 1 ? 1 : -1) * (0.9 + r() * 0.5);
      const reach = k === 1 ? 0 : 0.16 + 0.26 * r();
      const [qx, qy, qz] = [px + Math.sin(side) * reach, py + 0.05 + 0.12 * r(), pz + Math.cos(side) * reach];
      if (reach > 0) b.flag(0).use(NOTCH).rod([px, py, pz], [qx, qy, qz], 0.006, 0.003, 4).flag(FLAG_LEAF);
      spray(qx, qy, qz, 21, 0.29);
    }
    b.hold();
  }
  const [tx, tz] = bend(h * 0.95);
  b.hold(2);
  spray(tx, h * 0.95, tz, 26, 0.24);
  spray(tx, h * 1.02, tz, 14, 0.14);
  b.hold().flag(0);
  return tips;
}
