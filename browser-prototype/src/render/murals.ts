/** Painted walls: the things a store says once, in letters a metre high. */
import { DOORS, STORE, WALL } from '../sim/layout.ts';
import { type Build, type Finish, finish } from './build.ts';
import { PAINT, type Site } from './furnish.ts';

const BLUE = finish(0x2a5f8a, 'plaster', 0.82);
/** One amber, seen from three sides. */
const KEY: readonly Finish[] = [finish(0xb57b1b, 'plaster', 0.7), finish(0xe5a024, 'plaster', 0.7), finish(0xf5c566, 'plaster', 0.7)];
const TAPE = finish(0xe5a024, 'plaster', 0.6);
const INKED = finish(0x1e2b3a, 'plaster', 0.7);

type P = readonly [number, number];

/** A flat ribbon along a path on the wall, between two distances from its middle line. */
function ribbon(b: Build, path: readonly P[], from: number, to: number, z: number): void {
  const side = path.map((_, i): P => {
    const [a, c] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
    return [-(c[1] - a[1]) / len, (c[0] - a[0]) / len];
  });
  const at = (i: number, d: number): readonly [number, number, number] => [path[i][0] + side[i][0] * d, path[i][1] + side[i][1] * d, z];
  for (let i = 0; i + 1 < path.length; i++) b.quad(at(i, from), at(i + 1, from), at(i + 1, to), at(i, to));
}

export function murals(site: Site, b: Build): void {
  const { prints } = site;

  // Behind the tills, for everybody in the queue: a hex key eighteen metres long.
  const [ex, ez, west] = [STORE.x1 - WALL, 15.1, -Math.PI / 2];
  const iso = 1.3;
  b.at(ex, 0, ez, west).cut(iso).use(BLUE);
  for (let i = 0; i < 7; i++) b.box(-9 + i * 3, 0.3, 0.015, 2.988, 3.86, 0.03, 0.003);
  const [kx, ky, r] = [-9.2, 1.2, 0.62];
  const bend = Array.from({ length: 9 }, (_, i): P => {
    const a = Math.PI + (i / 8) * (Math.PI / 2);
    return [kx + r + Math.cos(a) * r, ky + r + Math.sin(a) * r];
  });
  const path: P[] = [[kx, 3.62], ...bend, [9.1, ky]];
  ([[-0.25, -0.1], [-0.1, 0.12], [0.12, 0.25]] as const).forEach(([from, to], i) => {
    b.use(KEY[i]);
    ribbon(b, path, from, to, 0.034);
  });
  // The size, the way a drawing gives it.
  b.use(PAINT.cream);
  for (const y of [ky - 0.25, ky + 0.25]) b.box(9.55, y - 0.008, 0.034, 0.7, 0.016, 0.004, 0.001);
  b.box(9.72, ky - 0.25, 0.034, 0.016, 0.5, 0.004, 0.001);
  const onEast = (x: number): number => ez + x;
  prints.up('mural-key', ex - 0.036, 1.78, onEast(-2.05), 12.3, west, { rough: 0.8, cut: iso });
  prints.up('mural-screw', ex - 0.036, 1.86, onEast(6.75), 4.5, west, { rough: 0.8, cut: iso });
  prints.up('mural-size', ex - 0.036, 1.52, onEast(9.72), 0.86, west, { rough: 0.8, cut: iso });

  // By the trolleys: a tape measure at its real length.
  const [sz, x0, y] = [STORE.z1 - WALL, DOORS.entrance.x0 - 0.62, 1.78];
  b.at(x0, 0, sz, Math.PI).cut(99).use(TAPE).box(4.6, y, 0.012, 9.24, 0.32, 0.024, 0.003).use(INKED);
  for (let i = 0; i <= 92; i++) {
    const tall = i % 10 === 0 ? 0.32 : i % 5 === 0 ? 0.17 : 0.09;
    b.box(i / 10, y + 0.32 - tall, 0.025, i % 10 === 0 ? 0.018 : 0.01, tall, 0.004, 0.001);
  }
  for (let m = 1; m <= 9; m++) prints.up(`metre-${m}`, x0 - m - (m === 9 ? -0.12 : 0.13), y + 0.035, sz - 0.028, 0.19, Math.PI, { rough: 0.7 });
  prints.up('mural-measure', x0 - 3.99, 2.42, sz - 0.012, 7.98, Math.PI, { rough: 0.8 });

  // Over the doors, for people on their way out.
  prints.up('mural-rain', 0, 4.86, sz - 0.012, 8.4, Math.PI, { rough: 0.8, cut: 4.3 });

  // Receiving keeps its own statistics.
  const [rx, rz] = [-14.4, 24.7];
  b.at(rx, 0, rz, west).cut(1.2).use(PAINT.graphite).box(0, 1.42, 0.02, 1.76, 1.17, 0.04, 0.008);
  prints.up('safety', rx - 0.043, 1.45, rz, 1.7, west, { rough: 0.6, cut: 1.2 });
  b.home().cut(99);
}
