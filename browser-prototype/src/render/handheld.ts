/** Things people carry. Origins are where the hand goes, unless it takes two. */
import { Build, finish } from './build.ts';
import { FLAGS } from './glsl.ts';
import { CLOTH, PAINT, WOOD } from './palette.ts';

/** A shop basket, hanging from its birch grip. */
export function basketShape(): Build {
  const b = new Build().home();
  const top = -0.23;
  const low = -0.45;
  b.hold(5).use(finish(0x2e5a4c, 'fabric', 0.85));
  // Four leaning sides and a floor, open at the top.
  const [w0, d0, w1, d1] = [0.15, 0.1, 0.2, 0.14];
  for (const s of [-1, 1]) {
    b.quad([s * w0, low, -d0 * s], [s * w0, low, d0 * s], [s * w1, top, d1 * s], [s * w1, top, -d1 * s], true);
    b.quad([w0 * s, low, s * d0], [-w0 * s, low, s * d0], [-w1 * s, top, s * d1], [w1 * s, top, s * d1], true);
  }
  b.box(0, low - 0.006, 0, w0 * 2, 0.014, d0 * 2, 0.004).hold();
  b.use(PAINT.graphite);
  for (const s of [-1, 1]) b.bar([-w1, top, s * d1], [w1, top, s * d1], 0.014).bar([s * w1, top, -d1], [s * w1, top, d1], 0.014).rod([s * w1 * 0.96, top, 0], [s * 0.075, -0.012, 0], 0.007, 0.007, 6);
  return b.use(WOOD.birch).rod([-0.085, -0.008, 0], [0.085, -0.008, 0], 0.014, 0.014, 8, true);
}

/** The paper carrier, folded flat for ninety years and then used once. */
export function carrierShape(): Build {
  const b = new Build().home();
  b.hold(6).use(finish(0xcdb083, 'card', 0.95)).box(0, -0.6, 0, 0.33, 0.38, 0.15, 0.012);
  b.flag(FLAGS.TINT).use(finish(0xffffff, 'card', 0.95)).box(0, -0.5, 0, 0.334, 0.12, 0.154, 0.004).flag(0).hold();
  b.use(finish(0xb08a5c, 'fabric', 1));
  for (const s of [-1, 1]) b.rod([-0.07, -0.225, s * 0.06], [-0.04, -0.012, s * 0.008], 0.004, 0.004, 5).rod([0.07, -0.225, s * 0.06], [0.04, -0.012, s * 0.008], 0.004, 0.004, 5).rod([-0.04, -0.012, s * 0.008], [0.04, -0.012, s * 0.008], 0.004, 0.004, 5);
  return b;
}

/** Lunch, on a tray, held at both ends. Origin is the middle of the tray. */
export function trayShape(): Build {
  const b = new Build().home();
  b.use(WOOD.birch).box(0, -0.012, 0, 0.42, 0.012, 0.31, 0.004);
  for (const s of [-1, 1]) b.box(s * 0.208, -0.006, 0, 0.012, 0.028, 0.31, 0.004).box(0, -0.006, s * 0.153, 0.42, 0.022, 0.01, 0.003);
  b.use(finish(0xf0e8d8, 'plain', 0.4)).lathe(-0.055, 0.001, 0.01, [[0, 0], [0.06, 0], [0.112, 0.014], [0.108, 0.018], [0.06, 0.006], [0, 0.005]], 22);
  // Potatoes, something green, and a sauce with a following.
  b.use(finish(0xe0bd72, 'plain', 0.8)).blob(-0.1, 0.022, 0.02, 0.026, 0.02, 0.023, 0.12, 8, 1).blob(-0.085, 0.02, -0.03, 0.022, 0.018, 0.025, 0.12, 8, 2);
  b.use(finish(0x7a4a2c, 'plain', 0.7)).blob(-0.035, 0.02, 0.035, 0.034, 0.018, 0.026, 0.1, 9, 3).use(finish(0x5c7d3c, 'plain', 0.8)).blob(-0.03, 0.018, -0.035, 0.03, 0.016, 0.024, 0.2, 9, 4);
  b.use(PAINT.spruce).lathe(0.13, 0.001, -0.07, [[0, 0], [0.03, 0], [0.037, 0.08], [0.034, 0.08], [0.028, 0.01], [0, 0.008]], 16);
  b.use(finish(0xe4e0d6, 'fabric', 1)).box(0.13, 0.001, 0.06, 0.09, 0.006, 0.13, 0.002).use(PAINT.steel).box(0.12, 0.008, 0.06, 0.012, 0.003, 0.17, 0.001).box(0.145, 0.008, 0.06, 0.012, 0.003, 0.17, 0.001);
  return b;
}

/** Long-handled squeegee. Origin is the upper hand; the blade is on the floor ahead. */
export function mopShape(): Build {
  const b = new Build().home();
  // Drawn upright, 1.42 long, and leaned over by whoever holds it: see `lean` in the pool's yaw and scale.
  b.use(WOOD.birch).rod([0, 0.12, -0.02], [0, -1.05, 0.62], 0.013, 0.013, 8, true).use(PAINT.graphite).box(0, -1.08, 0.64, 0.05, 0.06, 0.06, 0.008);
  return b.use(CLOTH.clay).box(0, -1.13, 0.65, 0.52, 0.05, 0.05, 0.01);
}
