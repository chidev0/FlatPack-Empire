/** Everything with wheels. Origins sit on the floor, noses point to +z, and whatever a hand has to hold says where it is. */
import { TRAILER } from '../sim/layout.ts';
import { Build, type Finish, finish } from './build.ts';
import { FLAGS } from './glsl.ts';
import { CLOTH, PAINT, WOOD } from './palette.ts';

const HALF = Math.PI / 2;

/** Where the hands go: height, distance behind the origin, half the gap between them. */
export interface Grip {
  y: number;
  z: number;
  half: number;
}
export const GRIP = {
  cart: { y: 1.03, z: -0.56, half: 0.2 },
  flatbed: { y: 1.02, z: -0.62, half: 0.24 },
  jack: { y: 1.12, z: -0.66, half: 0.13 },
  pram: { y: 0.98, z: -0.46, half: 0.19 },
} as const satisfies Record<string, Grip>;

const WIRE = finish(0x9aa19f, 'metal', 0.55);
const WHEEL = finish(0x2c2f30, 'plain', 0.85);

export function cartShape(): Build {
  const b = new Build();
  // One outline for the whole basket: it is drawn with the wire, not around it.
  b.hold(3).use(WIRE);
  const [zb, zf] = [-0.42, 0.46];
  const side = (z: number, y: number): number => 0.235 + ((zf - z) / (zf - zb)) * 0.06 + (y - 0.52) * 0.09;
  const floorY = (z: number): number => 0.5 + ((z - zb) / (zf - zb)) * 0.08;
  const top = 0.98;
  for (const y of [0, 0.34, 0.67, 1]) {
    const at = (z: number): number => floorY(z) + (top - floorY(z)) * y;
    const w = y === 1 ? 0.018 : 0.0085;
    for (const s of [-1, 1]) b.bar([s * side(zb, at(zb)), at(zb), zb], [s * side(zf, at(zf)), at(zf), zf], w);
    b.bar([-side(zf, at(zf)), at(zf), zf], [side(zf, at(zf)), at(zf), zf], w).bar([-side(zb, at(zb)), at(zb), zb], [side(zb, at(zb)), at(zb), zb], w);
  }
  for (let i = 0; i <= 8; i++) {
    const z = zb + ((zf - zb) * i) / 8;
    for (const s of [-1, 1]) b.bar([s * side(z, floorY(z)), floorY(z), z], [s * side(z, top), top, z], 0.0085);
    b.bar([-side(z, floorY(z)), floorY(z), z], [side(z, floorY(z)), floorY(z), z], 0.0085);
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.105;
    for (const z of [zb, zf]) b.bar([x, floorY(z), z], [x * 1.1, top, z], 0.0085);
    b.bar([x, floorY(zb), zb], [x, floorY(zf), zf], 0.0085);
  }
  b.hold();
  for (const s of [-1, 1]) {
    b.use(PAINT.spruce).bar([s * 0.29, 0.99, zb], [s * 0.255, 1.03, GRIP.cart.z], 0.024).bar([s * 0.255, 0.5, zb + 0.02], [s * 0.25, 0.19, zb + 0.06], 0.026).bar([s * 0.25, 0.19, zb + 0.04], [s * 0.2, 0.17, zf - 0.04], 0.026);
    for (const [x, z] of [[s * 0.25, zb + 0.08], [s * 0.19, zf - 0.07]] as const) b.use(PAINT.graphite).box(x, 0.1, z, 0.034, 0.08, 0.05, 0.004).use(WHEEL).rod([x - 0.016, 0.06, z - 0.02], [x + 0.016, 0.06, z - 0.02], 0.06, 0.06, 14, true);
  }
  // Birch handle. It is the one part people touch, so it is the one part that is nice.
  b.use(WOOD.birch).rod([-0.29, GRIP.cart.y, GRIP.cart.z], [0.29, GRIP.cart.y, GRIP.cart.z], 0.019, 0.019, 12, true);
  b.use(PAINT.amber).box(0, 0.93, zb + 0.03, 0.4, 0.07, 0.022, 0.008);
  return b;
}

export function flatbedShape(): Build {
  const b = new Build();
  const g = GRIP.flatbed;
  b.use(PAINT.spruce).box(0, 0.2, 0.12, 0.7, 0.045, 1.3, 0.012).use(WOOD.ply).box(0, 0.246, 0.12, 0.64, 0.01, 1.24, 0.002).use(PAINT.spruce);
  for (const s of [-1, 1]) b.rod([s * 0.31, 0.24, -0.5], [s * 0.31, g.y, g.z], 0.018, 0.018, 9);
  b.rod([-0.31, 0.62, -0.555], [0.31, 0.62, -0.555], 0.012, 0.012, 7).use(WOOD.birch).rod([-0.31, g.y, g.z], [0.31, g.y, g.z], 0.021, 0.021, 12, true);
  for (const x of [-0.26, 0.26]) for (const z of [-0.4, 0.66]) b.use(PAINT.graphite).box(x, 0.13, z, 0.06, 0.07, 0.08, 0.006).use(WHEEL).rod([x - 0.02, 0.075, z], [x + 0.02, 0.075, z], 0.075, 0.075, 16, true);
  return b;
}

export function jackShape(): Build {
  const b = new Build();
  const g = GRIP.jack;
  b.use(PAINT.amber);
  for (const s of [-1, 1]) b.box(s * 0.19, 0.055, 0.32, 0.16, 0.05, 1.16, 0.012);
  b.box(0, 0.06, -0.34, 0.54, 0.34, 0.2, 0.03).use(PAINT.graphite).rod([0, 0.34, -0.38], [0, g.y - 0.02, g.z + 0.02], 0.022, 0.02, 10).box(0, 0.99, -0.61, 0.11, 0.13, 0.05, 0.012);
  b.rod([-0.18, g.y, g.z], [0.18, g.y, g.z], 0.019, 0.019, 10, true).use(WHEEL);
  for (const s of [-1, 1]) b.rod([s * 0.1 - 0.03, 0.09, -0.4], [s * 0.1 + 0.03, 0.09, -0.4], 0.09, 0.09, 16, true).rod([s * 0.19 - 0.04, 0.04, 0.82], [s * 0.19 + 0.04, 0.04, 0.82], 0.04, 0.04, 10, true);
  return b;
}

/** Counterbalance truck. Parts flagged MOVE ride up the mast. */
export function forkliftShape(): Build {
  const b = new Build();
  b.at(0, 0, 0, -HALF).use(PAINT.amber).extrude([[-1.18, 0.36], [-1.2, 0.92], [-1.08, 1.02], [-0.5, 1.02], [-0.42, 0.62], [0.26, 0.6], [0.34, 0.86], [0.56, 0.86], [0.62, 0.3], [-0.9, 0.24]], -0.52, 0.52, 0.75).home();
  b.use(PAINT.graphite).box(0, 0.28, -0.1, 1.08, 0.12, 1.5, 0.02).box(0, 1.02, -0.86, 0.84, 0.05, 0.5, 0.02);
  // Seat, wheel, levers, and a thermos in the place meant for the manual.
  b.use(finish(0x2f3437, 'leather', 0.8)).cushion(0, 0.98, -0.42, 0.46, 0.12, 0.46, 0.05, 0.015, 4).cushion(0, 1.08, -0.68, 0.44, 0.46, 0.12, 0.05, 0.015, 4);
  b.use(PAINT.onyx).rod([0, 0.86, 0.32], [0, 1.35, 0.06], 0.022, 0.022, 8).lathe(0, 1.34, 0.045, [[0.14, 0], [0.165, 0.012], [0.14, 0.024], [0.13, 0.012], [0.14, 0]], 18);
  for (const x of [0.24, 0.31]) b.rod([x, 0.86, 0.36], [x, 1.02, 0.31], 0.008, 0.008, 5).blob(x, 1.03, 0.31, 0.018, 0.018, 0.018, 0, 6);
  b.use(PAINT.red).cyl(-0.36, 1.07, -0.9, 0.045, 0.24, 14).use(PAINT.steel).cyl(-0.36, 1.31, -0.9, 0.036, 0.05, 14);
  b.use(PAINT.graphite);
  for (const s of [-1, 1]) b.bar([s * 0.46, 0.84, 0.48], [s * 0.43, 2.12, 0.2], 0.06, 0.05).bar([s * 0.46, 1, -0.98], [s * 0.43, 2.12, -0.78], 0.06, 0.05).bar([s * 0.43, 2.12, 0.2], [s * 0.43, 2.12, -0.78], 0.06, 0.05);
  for (let i = 0; i < 6; i++) b.bar([-0.43, 2.14, 0.18 - i * 0.19], [0.43, 2.14, 0.18 - i * 0.19], 0.035, 0.03);
  for (const s of [-1, 1]) {
    b.use(WHEEL).rod([s * 0.36, 0.33, 0.46], [s * 0.56, 0.33, 0.46], 0.33, 0.33, 22, true).rod([s * 0.38, 0.27, -0.78], [s * 0.54, 0.27, -0.78], 0.27, 0.27, 20, true);
    b.use(PAINT.cream).rod([s * 0.54, 0.33, 0.46], [s * 0.568, 0.33, 0.46], 0.17, 0.15, 16, true).rod([s * 0.52, 0.27, -0.78], [s * 0.548, 0.27, -0.78], 0.14, 0.12, 16, true);
    b.use(finish(0xfff3d6, 'plain', 0.2, { glow: 3 })).box(s * 0.42, 1.92, 0.27, 0.12, 0.08, 0.05, 0.01);
    b.use(PAINT.graphite).box(s * 0.33, 0.12, 0.74, 0.08, 2.1, 0.12, 0.01);
  }
  b.box(0, 2.16, 0.74, 0.74, 0.07, 0.1, 0.01).box(0, 1.15, 0.74, 0.62, 0.05, 0.05, 0.006);
  b.use(finish(0xff9d2e, 'plain', 0.3, { glow: 3 })).cyl(0.3, 2.17, -0.6, 0.055, 0.1, 12);
  b.flag(FLAGS.MOVE).use(PAINT.graphite).box(0, 0.12, 0.84, 0.86, 0.1, 0.05, 0.008).box(0, 0.52, 0.84, 0.86, 0.08, 0.05, 0.008);
  for (let i = -3; i <= 3; i++) b.box(i * 0.13, 0.14, 0.85, 0.02, 0.86, 0.03, 0.004);
  for (const s of [-1, 1]) b.use(PAINT.steel).box(s * 0.26, 0.05, 0.88, 0.11, 0.56, 0.05, 0.008).box(s * 0.26, 0.05, 1.42, 0.11, 0.04, 1.08, 0.008);
  return b.flag(0);
}

export function pramShape(): Build {
  const b = new Build();
  const g = GRIP.pram;
  b.use(PAINT.graphite);
  for (const s of [-1, 1]) {
    b.bar([s * 0.2, g.y, g.z], [s * 0.22, 0.2, 0.3], 0.02).bar([s * 0.21, 0.6, -0.12], [s * 0.22, 0.2, -0.3], 0.02);
    for (const z of [-0.3, 0.3]) b.use(WHEEL).rod([s * 0.22, 0.16, z], [s * 0.26, 0.16, z], 0.16, 0.16, 18, true).use(PAINT.cream).rod([s * 0.255, 0.16, z], [s * 0.265, 0.16, z], 0.07, 0.07, 12, true).use(PAINT.graphite);
  }
  b.use(WOOD.birch).rod([-0.2, g.y, g.z], [0.2, g.y, g.z], 0.018, 0.018, 10, true);
  b.flag(FLAGS.TINT).use(CLOTH.cream).cushion(0, 0.56, 0.04, 0.42, 0.28, 0.74, 0.1, 0.02, 7).lathe(0, 0.82, 0.24, [[0.2, 0], [0.2, 0.04], [0.16, 0.16], [0.07, 0.23], [0, 0.24]], 14).flag(0);
  b.use(CLOTH.clay).cushion(0, 0.8, -0.08, 0.34, 0.09, 0.4, 0.04, 0.02, 5);
  return b;
}

// ---------------------------------------------------------------- on the road

export const CAR_PAINT: readonly (readonly [number, number, number])[] = [
  0xc9cdc8, 0x59676f, 0x8f3f2d, 0x3e5a4c, 0xc79a3f, 0x2f4658, 0xe3dccb, 0x7d8f86, 0x9c5a3c, 0x34383c, 0xb9b09c, 0x5c7480,
].map((c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255].map((v) => v * v * (v * 0.305306011 + 0.682171111) + v * 0.012522878) as [number, number, number]);
export const CAR_KINDS = ['estate', 'hatch', 'van'] as const;

/** Square, honest cars, of the sort that start in January. */
export function carShape(kind: (typeof CAR_KINDS)[number], open: boolean): Build {
  const b = new Build();
  const body = finish(0xffffff, 'plain', 0.5);
  const pane = finish(0x465760, 'plain', 0.24);
  const [half, w, tall] = kind === 'estate' ? [2.24, 0.86, 1.47] : kind === 'hatch' ? [1.86, 0.81, 1.44] : [2.3, 0.92, 1.92];
  b.at(0, 0, 0, -HALF).flag(FLAGS.TINT).use(body);
  // Profile, nose to the right.
  const hood = kind === 'van' ? 1.05 : 0.88;
  b.extrude([[-half, 0.36], [-half, hood - 0.02], [-half + 0.05, hood], [half - 1.25, hood], [half - 0.08, hood - 0.1], [half, hood - 0.18], [half, 0.36], [half - 0.08, 0.26], [-half + 0.08, 0.26]], -w, w, 0.8);
  const front = kind === 'van' ? half - 0.95 : half - 1.28;
  const roof: [number, number][] = kind === 'hatch' ? [[-half + 0.16, hood], [-half + 0.5, tall - 0.04], [front - 0.62, tall - 0.04], [front, hood]] : [[-half + 0.05, hood], [-half + (open ? 0.05 : 0.2), tall - 0.04], [front - (kind === 'van' ? 0.4 : 0.56), tall - 0.04], [front, hood]];
  b.flag(0).use(pane).extrude(roof, -w + 0.07, w - 0.07, 0.86).flag(FLAGS.TINT).use(body);
  const [p0, p1] = [roof[1], roof[2]];
  b.extrude([[p0[0] - 0.04, p0[1] - 0.02], [p0[0], p0[1] + 0.045], [p1[0], p1[1] + 0.045], [p1[0] + 0.08, p1[1] - 0.02]], -w + 0.06, w - 0.06, 0.86);
  for (const s of [-1, 1]) {
    // Pillars, thick ones, drawn with a ruler.
    for (const [x0, x1] of [[roof[0][0] + 0.05, p0[0] + 0.05], [-0.5, -0.47], [front - 0.03, p1[0] + 0.02]] as const) b.flag(FLAGS.TINT).use(body).bar([x0, hood - 0.02, s * (w - 0.085)], [x1, tall - 0.02, s * (w - 0.11)], 0.075, 0.04);
    for (const wx of [-half + 0.78, half - 0.8]) {
      b.flag(0).use(WHEEL).rod([wx, 0.32, s * (w - 0.18)], [wx, 0.32, s * (w + 0.015)], 0.32, 0.32, 20, true).use(PAINT.steel).rod([wx, 0.32, s * (w - 0.02)], [wx, 0.32, s * (w + 0.024)], 0.18, 0.16, 14, true);
    }
    b.flag(0).use(finish(0xfff2da, 'plain', 0.3, { glow: 0.6 })).box(half - 0.02, hood - 0.36, s * (w - 0.24), 0.06, 0.14, 0.26, 0.02).use(finish(0xa3392a, 'plain', 0.4, { glow: 0.5 })).box(-half + 0.01, hood - 0.36, s * (w - 0.13), 0.05, 0.24, 0.16, 0.012);
    b.flag(FLAGS.TINT).use(body).box(front - 0.18, hood, s * (w + 0.05), 0.12, 0.11, 0.12, 0.03);
    if (kind === 'estate') b.flag(0).use(PAINT.graphite).box(-0.7, tall + 0.03, s * (w - 0.2), 2.1, 0.035, 0.035, 0.008);
  }
  b.flag(0).use(PAINT.graphite).box(half - 0.03, 0.32, 0, 0.14, 0.13, w * 2 - 0.02, 0.03).box(-half + 0.03, 0.32, 0, 0.14, 0.13, w * 2 - 0.02, 0.03).box(half + 0.005, hood - 0.34, 0, 0.03, 0.12, 0.7, 0.008);
  b.use(PAINT.cream).box(half + 0.045, 0.36, 0, 0.012, 0.09, 0.44, 0.003).box(-half - 0.045, 0.52, 0, 0.012, 0.09, 0.44, 0.003);
  if (open) {
    // The lid, up, and a dark space that is always smaller than you remember.
    const y = kind === 'van' ? tall : tall - 0.02;
    b.flag(FLAGS.TINT).use(body).bar([-half + 0.06, y, 0], [-half - 0.72, y + 0.36, 0], w * 2 - 0.16, 0.05).flag(0).use(pane).bar([-half - 0.12, y + 0.045, 0], [-half - 0.52, y + 0.23, 0], w * 2 - 0.36, 0.06);
    b.use(finish(0x33383b, 'rug', 1)).box(-half + 0.55, hood - 0.36, 0, 1.12, 0.03, w * 2 - 0.2, 0.004).use(PAINT.onyx).box(-half + 0.004, hood - 0.34, 0, 0.02, 0.34, w * 2 - 0.22, 0.004);
  }
  return b.home();
}

export function busShape(): Build {
  const b = new Build();
  const [half, w, h] = [5.6, 1.24, 3];
  const [cream, green, pane] = [finish(0xe6dcc4, 'plain', 0.5), PAINT.spruce, finish(0x4a5d66, 'plain', 0.2, { glow: 0.12 })];
  b.at(0, 0, 0, -HALF).use(green).box(0, 0.34, 0, half * 2, 0.86, w * 2, 0.06).use(cream).box(0, 1.2, 0, half * 2 - 0.04, 0.12, w * 2 - 0.02, 0.02).box(0, 2.42, 0, half * 2 - 0.02, h - 2.42, w * 2 - 0.02, 0.1);
  b.use(pane).box(0, 1.32, 0, half * 2 - 0.1, 1.12, w * 2 - 0.08, 0.02).use(cream);
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 8; i++) b.box(-half + 0.12 + (i * (half * 2 - 0.24)) / 8, 1.3, s * (w - 0.03), 0.1, 1.16, 0.05, 0.008);
    for (const wx of [-3.5, 3.5]) b.use(WHEEL).rod([wx, 0.46, s * (w - 0.3)], [wx, 0.46, s * (w + 0.02)], 0.46, 0.46, 22, true).use(PAINT.steel).rod([wx, 0.46, s * w], [wx, 0.46, s * (w + 0.03)], 0.24, 0.22, 14, true).use(cream);
    b.use(finish(0xfff2da, 'plain', 0.3, { glow: 2 })).box(half, 0.62, s * 0.86, 0.05, 0.18, 0.34, 0.03).use(finish(0xa3392a, 'plain', 0.4, { glow: 1.2 })).box(-half, 0.72, s * 0.98, 0.05, 0.3, 0.16, 0.02).use(cream);
  }
  // Doors on the kerb side, which for a bus heading east is the store side.
  b.use(PAINT.graphite).box(half - 1.1, 0.4, -w - 0.005, 1.1, 1.98, 0.03, 0.01).box(-0.6, 0.4, -w - 0.005, 1.2, 1.98, 0.03, 0.01).use(finish(0xffd9a0, 'plain', 0.5, { glow: 1.6 })).box(half + 0.01, 2.5, 0, 0.02, 0.26, 1.5, 0.004);
  return b.home();
}

/** Lorry and trailer, tail at the dock. Origin is the tail, centred; it points to +z. */
export function truckShape(): Build {
  const b = new Build();
  const { halfWidth: w, height: h } = TRAILER;
  const len = TRAILER.z0 - TRAILER.z1;
  const side = finish(0xe4dac4, 'ribbed', 0.75);
  b.use(side).slab(-w, 0.98, 0, -w + 0.05, h, len, 0.006).slab(w - 0.05, 0.98, 0, w, h, len, 0.006).slab(-w, 0.98, len - 0.06, w, h, len, 0.01).slab(-w, h - 0.06, 0, w, h, len, 0.01);
  b.use(PAINT.graphite).slab(-w, 0.86, 0, w, 0.99, len, 0.01);
  // Inside the box the floor drops to the dock plate, so the trailer reads as deep from the store.
  b.use(finish(0x9a8a70, 'planks', 0.85)).slab(-w + 0.05, 0.005, 0.1, w - 0.05, TRAILER.floor, len - 0.06, 0.004).use(side).slab(-w, 0.02, 0, -w + 0.05, 0.98, 1.4, 0.004).slab(w - 0.05, 0.02, 0, w, 0.98, 1.4, 0.004);
  for (const z of [8.6, 9.8, 11]) for (const s of [-1, 1]) b.use(WHEEL).rod([s * (w - 0.42), 0.5, z], [s * (w - 0.02), 0.5, z], 0.5, 0.5, 22, true).use(PAINT.steel).rod([s * (w - 0.05), 0.5, z], [s * (w + 0.01), 0.5, z], 0.27, 0.24, 14, true);
  for (const s of [-1, 1]) b.use(PAINT.spruce).slab(s * w - 0.014, 0.99, 0.02, s * w + 0.014, 1.14, len - 0.02, 0.002).use(side).at(s * (w + 0.03), 0, 0.02, s * 0.12).box(0, 0.98, 1.2, 0.05, h - 1, 2.3, 0.008).home();
  const z0 = len + 0.62;
  b.at(0, 0, z0, -HALF).use(PAINT.spruce).extrude([[0, 0.72], [0, 3.05], [0.35, 3.3], [1.55, 3.2], [2.08, 2.05], [2.14, 0.72]], -1.2, 1.2, 0.8);
  const dark = finish(0x46565e, 'plain', 0.2);
  b.use(dark).extrude([[1.62, 3.08], [2.1, 2.05], [2.12, 2.05], [1.66, 3.1]], -1.05, 1.05).home();
  for (const s of [-1, 1]) {
    b.use(dark).box(s * 1.205, 1.95, z0 + 1.3, 0.012, 0.9, 0.95, 0.004);
    b.use(WHEEL).rod([s * 0.75, 0.5, z0 + 1.35], [s * 1.2, 0.5, z0 + 1.35], 0.5, 0.5, 22, true).rod([s * 0.75, 0.5, z0 - 0.7], [s * 1.2, 0.5, z0 - 0.7], 0.5, 0.5, 22, true).use(PAINT.graphite).box(s * 1.36, 1.9, z0 + 1.9, 0.2, 0.7, 0.1, 0.02);
    b.use(finish(0xfff0d4, 'plain', 0.2, { glow: 1.8 })).box(s * 0.85, 0.86, z0 + 2.14, 0.42, 0.2, 0.05, 0.02);
    b.use(finish(0xb5382a, 'plain', 0.3, { glow: 1.4 })).box(s * 1, 0.7, -0.01, 0.34, 0.12, 0.04, 0.01);
  }
  b.use(PAINT.graphite).box(0, 0.36, z0 + 1.95, 2.3, 0.4, 0.42, 0.05).box(0, 0.62, len / 2 + 5.6, 0.9, 0.28, 5, 0.03).use(PAINT.amber).box(0, 3.3, z0 + 0.9, 1.5, 0.14, 0.24, 0.04);
  return b;
}

// ---------------------------------------------------------------- what goes on them

/** One cardboard box, a metre a side, printed and taped by its shader. */
export const cartonShape = (): Build => new Build().flag(FLAGS.TINT).use(finish(0xc69e6e, 'card', 0.92)).box(0, 0, 0, 1, 1, 1, 0.012);

const DECK = finish(0xc3a273, 'wood', 0.8);
const BLOCK = finish(0xa98a5e, 'wood', 0.85);
/** Standard timber, 1.2 by 1, three runners. */
export function palletShape(w = 1.2, d = 1): Build {
  const b = new Build().use(DECK);
  for (let i = 0; i < 6; i++) b.box(-w / 2 + 0.06 + (i * (w - 0.12)) / 5, 0.118, 0, 0.115, 0.022, d, 0.003);
  for (const z of [-d / 2 + 0.05, 0, d / 2 - 0.05]) b.use(DECK).box(0, 0, z, w, 0.02, 0.1, 0.003).use(BLOCK).box(-w / 2 + 0.07, 0.02, z, 0.13, 0.098, 0.1, 0.004).box(0, 0.02, z, 0.13, 0.098, 0.1, 0.004).box(w / 2 - 0.07, 0.02, z, 0.13, 0.098, 0.1, 0.004);
  return b;
}

/** A strapped bundle of birch boards on a pallet. Soaks from the bottom. */
export function bundleShape(): Build {
  const b = new Build().flag(FLAGS.SOAK);
  b.use(finish(0xc3a273, 'wood', 0.8));
  for (let i = 0; i < 6; i++) b.box(-0.54 + i * 0.216, 0.118, 0, 0.115, 0.022, 1, 0.003);
  for (const z of [-0.45, 0, 0.45]) b.box(0, 0, z, 1.2, 0.118, 0.1, 0.004);
  const edge: Finish[] = [finish(0xe2c79c, 'wood', 0.7), finish(0xd6b888, 'wood', 0.72), finish(0xeacfa6, 'wood', 0.68)];
  for (let i = 0; i < 14; i++) b.use(edge[(i * 5) % 3]).box((i % 3) * 0.004 - 0.004, 0.146 + i * 0.052, (i % 2) * 0.006 - 0.003, 1.13, 0.05, 0.93, 0.004);
  const top = 0.146 + 14 * 0.052;
  b.use(finish(0xb98f60, 'card', 0.9));
  for (const x of [-0.565, 0.565]) for (const z of [-0.465, 0.465]) b.box(x, 0.15, z, 0.05, top - 0.14, 0.05, 0.004);
  b.use(PAINT.spruce);
  for (const x of [-0.34, 0.34]) b.box(x, 0.14, 0, 0.034, top - 0.13, 0.945, 0.002).box(x, top - 0.002, 0, 0.034, 0.006, 0.945, 0.001);
  // The tag: paper, one line of it amber.
  for (const s of [-1, 1]) b.use(PAINT.cream).box(0, 0.42, s * 0.468, 0.3, 0.22, 0.006, 0.001).use(PAINT.amber).box(0, 0.58, s * 0.472, 0.3, 0.05, 0.004, 0.001).use(PAINT.onyx).box(-0.03, 0.45, s * 0.472, 0.18, 0.07, 0.004, 0.001);
  return b.flag(0);
}

/** A big paper bag with a wren on it somewhere, too small to see from here. */
export const bagShape = (): Build => new Build().flag(FLAGS.TINT).use(finish(0xffffff, 'fabric', 0.9)).cushion(0, 0, 0, 0.42, 0.3, 0.5, 0.1, 0.05, 5).home();
