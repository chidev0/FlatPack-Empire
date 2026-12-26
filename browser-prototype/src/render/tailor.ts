/**
 * The wardrobe. Every head of hair, coat and boot is modelled in clay round the
 * same body, sewn to the skeleton it will move with, and cut at three levels of
 * detail. People are then put together from the rail. Faces, buttons, stripes
 * and pockets are drawn on later, in ink, so they stay sharp across a hall.
 */
import { ANKLE, ARM, BONE, BONES, EYES, FAR_PARTS, FINGER, FORE, HIP, PALM, PART, PARTS, SHOULDER, SLOT, THIGH, UPPER } from './anatomy.ts';
import { above, ball, barrel, below, block, both, type Bounds, type Cast, cast, chain, type Clay, egg, grow, less, limb, melt, paired, ring, ruck, tube } from './sculpt.ts';
import { surfaceIndex, type SurfaceName } from './surfaces.ts';

const { abs, atan2, max, min, sin, cos, PI } = Math;
const ease = (a: number, b: number, v: number): number => {
  const t = max(0, min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Weights = Float32Array;
/** Which bones pull on a point. */
type Bind = (x: number, y: number, z: number, w: Weights) => void;

// ---------------------------------------------------------------- arms, in their own coordinates

/** Along the arm from the shoulder, towards the body, and forward. Always the left arm; the right is its mirror. */
const along = (x: number, y: number): number => (abs(x) - SHOULDER.x) * ARM.x + (y - SHOULDER.y) * ARM.y;
const inward = (x: number, y: number): number => (abs(x) - SHOULDER.x) * ARM.y - (y - SHOULDER.y) * ARM.x;
const armAt = (t: number, n = 0, f = 0): [number, number, number] => [SHOULDER.x + ARM.x * t + ARM.y * n, SHOULDER.y + ARM.y * t - ARM.x * n, SHOULDER.z + f];
/** Clay described in arm coordinates (t, n, f). */
const onArm = (c: Clay): Clay => (x, y, z) => c(along(x, y), inward(x, y), z - SHOULDER.z);
const sleeve = (r0: number, r1: number, r2: number, to = UPPER + FORE - 0.01): Clay => {
  // The top of an arm starts a little way down it: shoulders slope.
  const [a, b, c] = [armAt(0.022), armAt(UPPER), armAt(to)];
  return chain(limb(...a, r0 * 0.94, ...b, r1), limb(...b, r1, ...c, r2));
};
const cuff = (r: number, from: number, to: number): Clay => limb(...armAt(from), r, ...armAt(to), r);
const WRIST = UPPER + FORE;

// ---------------------------------------------------------------- how things hang

const spine = (y: number, w: Weights, k: number): void => {
  const hip = 1 - ease(0.97, 1.09, y);
  const chest = ease(1.09, 1.25, y);
  w[BONE.pelvis] += k * hip;
  w[BONE.chest] += k * chest;
  w[BONE.spine] += k * (1 - hip - chest);
};
const armChain = (left: boolean, t: number, w: Weights, k: number, hands: boolean): void => {
  const o = left ? BONE.armL : BONE.armR;
  const fore = ease(UPPER - 0.045, UPPER + 0.045, t);
  const hand = hands ? ease(WRIST - 0.022, WRIST + 0.016, t) : 0;
  w[o] += k * (1 - fore);
  w[o + 1] += k * (fore - hand);
  w[o + 2] += k * hand;
};
/** Torso and sleeves of something whose sleeve is `r` thick at the shoulder. */
const bindTop = (r: number): Bind => (x, y, z, w) => {
  const t = along(x, y);
  const n = inward(x, y);
  const off = Math.hypot(n, z - SHOULDER.z);
  // Below the armpit the side of a garment belongs to the body, however close the sleeve hangs.
  const edge = 0.152 + (r - 0.062) * 1.6;
  const free = max(ease(edge, edge + 0.036, abs(x)), ease(1.3, 1.37, y));
  const arm = ease(-0.045, 0.062, t) * (1 - ease(r + 0.006, r + 0.04, off)) * free;
  armChain(x >= 0, t, w, arm, false);
  const rest = 1 - arm;
  const clav = ease(0.055, 0.15, abs(x)) * ease(1.3, 1.4, y) * 0.85;
  w[x >= 0 ? BONE.clavL : BONE.clavR] += rest * clav;
  const neck = ease(1.455, 1.51, y) * 0.8;
  w[BONE.neck] += rest * (1 - clav) * neck;
  spine(y, w, rest * (1 - clav) * (1 - neck));
  // Hems and coat tails go with whichever thigh is under them.
  if (y < 0.965) {
    const tail = (1 - ease(0.8, 0.965, y)) * 0.84;
    const side = ease(-0.075, 0.075, x);
    for (const b of [BONE.pelvis, BONE.spine]) w[b] *= 1 - tail;
    w[BONE.thighL] += tail * side;
    w[BONE.thighR] += tail * (1 - side);
  }
};
/** For what has no sleeves: arms go through it and leave it alone. */
const bindTabard: Bind = (x, y, z, w) => {
  bindTop(-1)(x, y, z, w);
  for (const [arm, clav] of [[BONE.armL, BONE.clavL], [BONE.armR, BONE.clavR]] as const) {
    const pull = w[arm] + w[arm + 1];
    w[clav] += pull * 0.35;
    w[BONE.chest] += pull * 0.65;
    w[arm] = w[arm + 1] = 0;
  }
};
const legChain = (left: boolean, y: number, w: Weights, k: number): void => {
  const o = left ? BONE.thighL : BONE.thighR;
  const knee = HIP.y - THIGH;
  const shin = 1 - ease(knee - 0.05, knee + 0.05, y);
  w[o] += k * (1 - shin);
  w[o + 1] += k * shin;
};
const bindLegs: Bind = (x, y, _z, w) => {
  const thigh = 1 - ease(0.8, 0.965, y);
  const side = ease(-0.035, 0.035, x);
  w[BONE.pelvis] += 1 - thigh;
  legChain(true, y, w, thigh * side);
  legChain(false, y, w, thigh * (1 - side));
};
const bindSkirt: Bind = (x, y, _z, w) => {
  const down = ease(0.96, 0.62, y) * 0.84;
  const side = ease(-0.12, 0.12, x);
  const shin = ease(0.52, 0.36, y) * 0.3;
  w[BONE.pelvis] += 1 - down;
  for (const [b, k] of [[BONE.thighL, side], [BONE.thighR, 1 - side]] as const) {
    w[b] += down * k * (1 - shin);
    w[b + 1] += down * k * shin;
  }
};
const bindBoot: Bind = (x, y, z, w) => {
  const o = x >= 0 ? BONE.thighL : BONE.thighR;
  const shin = ease(ANKLE.y - 0.012, ANKLE.y + 0.05, y) * (1 - ease(0.03, 0.08, z));
  const toes = ease(0.075, 0.125, z);
  w[o + 1] += shin;
  w[o + 2] += (1 - shin) * (1 - toes);
  w[o + 3] += (1 - shin) * toes;
};
const bindHands: Bind = (x, y, _z, w) => {
  const o = x >= 0 ? BONE.armL : BONE.armR;
  const t = along(x, y);
  const hand = ease(WRIST - 0.024, WRIST + 0.014, t);
  const fingers = ease(WRIST + PALM - 0.012, WRIST + PALM + 0.01, t);
  const tips = ease(WRIST + PALM + FINGER - 0.008, WRIST + PALM + FINGER + 0.008, t);
  const fore = ease(UPPER - 0.03, UPPER + 0.03, t);
  w[o] += 1 - fore;
  w[o + 1] += fore * (1 - hand);
  w[o + 2] += hand * (1 - fingers);
  w[o + 3] += fingers * (1 - tips);
  w[o + 4] += fingers * tips;
};
const bindHead: Bind = (_x, y, _z, w) => {
  const chest = 1 - ease(1.43, 1.49, y);
  const head = ease(1.525, 1.585, y);
  w[BONE.chest] += chest;
  w[BONE.head] += (1 - chest) * head;
  w[BONE.neck] += (1 - chest) * (1 - head);
};
/** Hair and headscarves that reach the shoulders lie on them. */
const bindDrape: Bind = (_x, y, _z, w) => {
  const down = (1 - ease(1.42, 1.56, y)) * 0.75;
  w[BONE.head] += 1 - down;
  w[BONE.chest] += down;
};
const rigid = (b: number): Bind => (_x, _y, _z, w) => {
  w[b] += 1;
};
const bindBag: Bind = (_x, y, _z, w) => spine(max(y, 1.02), w, 1);

// ---------------------------------------------------------------- the rail

interface Shell {
  clay?: Clay;
  /** Something already in one piece, for wire and straps. */
  wire?: () => Cast;
  box: Bounds;
  slot: number;
  surface: SurfaceName;
  rough: number;
  bind: Bind;
  /** Net sizes: near, middling, far. Zero leaves it out. */
  net: readonly [number, number, number];
  /** How freely a point swings. */
  sway?: Clay;
  /** Which stroke of the drawing it belongs to; the slot decides when this is left out. */
  stroke?: number;
}

const cube = (x: number, y0: number, y1: number, z0: number, z1: number): Bounds => ({ x0: -x, x1: x, y0, y1, z0, z1 });
const BODY = [0.0165, 0.031, 0.06] as const;
const HEAD = [0.009, 0.0175, 0.034] as const;
const NEAR = [0.008, 0.016, 0] as const;
const ARMS = cube(0.52, 0.66, 1.56, -0.3, 0.3);

const shells: Shell[][] = Array.from({ length: PARTS }, () => []);
const make = (part: number, shell: Omit<Shell, 'rough' | 'surface'> & Partial<Pick<Shell, 'rough' | 'surface'>>): void => {
  shells[part].push({ rough: 0.9, surface: 'fabric', ...shell });
};
/** A garment for the top half: body, shoulders and sleeves in one. */
const garment = (rows: Parameters<typeof barrel>[0], shoulder: number, arm: Clay, k = 0.05): Clay =>
  melt(k, barrel(rows), limb(0.02, 1.432, -0.019, shoulder * 0.92, 0.138, 1.391, -0.014, shoulder * 0.95), arm);
const half = (c: Clay): Clay => paired(c);
const hem = (from: number, to: number, most: number): Clay => (_x, y) => ease(from, to, y) * most;
/** Folds at the elbow, where every sleeve gives up. */
const elbow: Clay = (x, y, z) => {
  const t = along(x, y);
  return 0.0042 * sin(t * 95 + z * 30) * ease(0.1, 0.2, t) * (1 - ease(0.36, 0.46, t));
};

// Skin.
const SKULL = egg(0, 1.662, -0.006, 0.08, 0.096, 0.094);
const JAW = egg(0, 1.604, 0.021, 0.0605, 0.058, 0.0625);
make(PART.head, {
  clay: half(melt(0.012,
    melt(0.013, melt(0.03, SKULL, JAW, ball(0, 1.562, 0.05, 0.0225), ball(0.034, 1.624, 0.052, 0.03), ball(0.041, 1.588, 0.012, 0.022)), limb(0, 1.42, -0.027, 0.0545, 0, 1.59, -0.021, 0.0435)),
    limb(0, 1.647, 0.083, 0.0085, 0, 1.623, 0.103, 0.0132), egg(0.0815, 1.638, -0.006, 0.0105, 0.026, 0.0175))),
  box: cube(0.11, 1.42, 1.78, -0.13, 0.14), slot: SLOT.skin, surface: 'plain', rough: 0.86, bind: bindHead, net: HEAD,
});
const digit = (f: number, long: number, r: number): Clay => limb(WRIST + PALM - 0.02, 0.003, f, r, WRIST + PALM + long, 0.006, f * 1.12, r * 0.86);
const PALMS = onArm(melt(0.02, block(WRIST + 0.05, 0, 0.002, 0.046, 0.0135, 0.0385, 0.013), limb(WRIST - 0.02, 0, 0, 0.0255, WRIST + 0.02, 0, 0, 0.0245)));
const THUMB = onArm(melt(0.012, limb(WRIST + 0.018, 0.006, 0.026, 0.0155, WRIST + 0.052, 0.014, 0.051, 0.0125), limb(WRIST + 0.052, 0.014, 0.051, 0.0125, WRIST + 0.092, 0.021, 0.058, 0.0102)));
const FOREARM = limb(...armAt(UPPER - 0.03), 0.041, ...armAt(WRIST), 0.027);
make(PART.hands, {
  clay: half(melt(0.012, FOREARM, PALMS, THUMB, onArm(melt(0.0045, digit(0.029, 0.068, 0.0098), digit(0.0098, 0.076, 0.0102), digit(-0.0098, 0.07, 0.0098), digit(-0.028, 0.054, 0.0088))))),
  box: { ...cube(0.52, 0.78, 1.2, -0.07, 0.07) }, slot: SLOT.hand, surface: 'plain', rough: 0.86, bind: bindHands, net: [0.0068, 0.0135, 0],
});
// From the far end of the hall a hand is a mitten.
make(PART.hands, {
  clay: half(melt(0.02, FOREARM, PALMS, grow(THUMB, 0.004), onArm(limb(WRIST + PALM - 0.02, 0.003, 0.001, 0.031, WRIST + PALM + 0.05, 0.005, 0.001, 0.026)))),
  box: { ...cube(0.52, 0.78, 1.2, -0.07, 0.08) }, slot: SLOT.hand, surface: 'plain', rough: 0.86, bind: bindHands, net: [0, 0, 0.034],
});
make(PART.mittens, {
  clay: half(melt(0.02, FOREARM, grow(PALMS, 0.008), grow(THUMB, 0.007), onArm(limb(WRIST + PALM - 0.02, 0.003, 0.001, 0.036, WRIST + PALM + 0.052, 0.005, 0.001, 0.03)), cuff(0.036, WRIST - 0.055, WRIST + 0.004))),
  box: { ...cube(0.53, 0.77, 1.2, -0.08, 0.08) }, slot: SLOT.hand, surface: 'boucle', rough: 0.97, bind: bindHands, net: [0.0095, 0.018, 0.034],
});

// Tops.
make(PART.sweater, {
  clay: half(ruck(melt(0.02, garment([[0.862, 0.168, 0.128, 0.002], [0.9, 0.171, 0.13, 0.002], [0.93, 0.179, 0.136, 0.002], [1.0, 0.169, 0.128, 0.004], [1.09, 0.154, 0.117, 0.006], [1.2, 0.161, 0.118, 0.002], [1.32, 0.172, 0.112, -0.006], [1.4, 0.148, 0.09, -0.012], [1.455, 0.074, 0.067, -0.014]], 0.053, sleeve(0.0615, 0.053, 0.046, WRIST - 0.04)), cuff(0.0345, WRIST - 0.04, WRIST - 0.004), ring(0, 1.464, -0.016, 0.0555, 0.0135)), elbow)),
  box: { ...ARMS, y0: 0.84, y1: 1.5 }, slot: SLOT.top, surface: 'boucle', rough: 0.98, bind: bindTop(0.062), net: BODY,
});
make(PART.shirt, {
  clay: half(melt(0.012, garment([[0.838, 0.179, 0.136, 0.002], [0.95, 0.172, 0.129, 0.003], [1.08, 0.158, 0.12, 0.005], [1.2, 0.164, 0.12, 0.002], [1.32, 0.174, 0.114, -0.006], [1.4, 0.149, 0.091, -0.012], [1.452, 0.072, 0.066, -0.014]], 0.054, limb(...armAt(0.022), 0.0588, ...armAt(UPPER + 0.015), 0.055)), cuff(0.0585, UPPER - 0.015, UPPER + 0.022))),
  box: { ...ARMS, y0: 0.82, y1: 1.5 }, slot: SLOT.top, bind: bindTop(0.063), net: BODY,
});
// A collar with points, cut open at the front, in a piece of its own so that it gets a line round it.
make(PART.shirt, {
  clay: half(less(0.003, melt(0.004, barrel([[1.428, 0.093, 0.094, -0.012], [1.448, 0.081, 0.083, -0.014], [1.482, 0.0605, 0.063, -0.018]])), (x, y, z) => (z > 0 ? (x - 0.006 - max(0, 1.482 - y) * 0.62) * 0.85 : 1))),
  box: cube(0.12, 1.4, 1.5, -0.13, 0.11), slot: SLOT.top, stroke: 13, bind: bindTop(0.03), net: [0.0085, 0.016, 0.034],
});
make(PART.parka, {
  clay: half(ruck(melt(0.02, garment([[0.7, 0.206, 0.166], [0.735, 0.211, 0.17], [0.84, 0.204, 0.163], [0.96, 0.197, 0.156], [1.06, 0.181, 0.143, 0.002], [1.16, 0.187, 0.144], [1.28, 0.193, 0.14, -0.004], [1.37, 0.178, 0.126, -0.01], [1.43, 0.128, 0.1, -0.014], [1.478, 0.082, 0.082, -0.016]], 0.066, sleeve(0.077, 0.067, 0.059, WRIST - 0.03), 0.06), cuff(0.049, WRIST - 0.03, WRIST), ring(0, 1.486, -0.02, 0.072, 0.026, 1.05, 1.25)), (x, y, z) => elbow(x, y, z) * 1.5 + 0.003 * sin(y * 46 + x * 9) * ease(1.2, 1.0, y))),
  box: { ...ARMS, y0: 0.67, y1: 1.56 }, slot: SLOT.outer, bind: bindTop(0.078), net: BODY, sway: hem(0.95, 0.68, 0.4),
});
make(PART.coat, {
  clay: half(ruck(melt(0.016, garment([[0.47, 0.212, 0.174], [0.6, 0.204, 0.168], [0.78, 0.193, 0.156], [0.93, 0.182, 0.143], [1.06, 0.165, 0.129, 0.003], [1.18, 0.172, 0.129, 0.001], [1.31, 0.183, 0.124, -0.006], [1.395, 0.152, 0.1, -0.012], [1.455, 0.08, 0.076, -0.015]], 0.059, sleeve(0.0675, 0.0585, 0.052)), ring(0, 1.463, -0.022, 0.069, 0.019, 1.08, 1.5, 0.12), limb(0.036, 1.452, 0.066, 0.014, 0.07, 1.36, 0.108, 0.009)), (x, y, z) => elbow(x, y, z) + 0.004 * sin(atan2(x, z) * 9) * ease(0.85, 0.5, y))),
  box: { ...ARMS, y0: 0.44, y1: 1.54 }, slot: SLOT.outer, bind: bindTop(0.068), net: BODY, sway: hem(0.92, 0.47, 0.8),
});
make(PART.puffer, {
  clay: half(ruck(melt(0.03, garment([[0.845, 0.176, 0.142], [0.875, 0.192, 0.157], [1.0, 0.197, 0.162], [1.15, 0.19, 0.156], [1.29, 0.196, 0.15, -0.004], [1.375, 0.176, 0.129, -0.01], [1.44, 0.11, 0.1, -0.014], [1.5, 0.084, 0.084, -0.016]], 0.068, sleeve(0.08, 0.073, 0.062, WRIST - 0.02), 0.05), ring(0, 1.492, -0.018, 0.066, 0.026, 1.05, 1.6)), (x, y) => {
    // Stitched every nine centimetres, round the body and round the arms.
    const t = along(x, y);
    const arm = ease(0.05, 0.1, t) * (1 - ease(0.085, 0.12, abs(inward(x, y))));
    return 0.017 * (abs(cos((PI * y) / 0.092)) ** 7 * (1 - arm) + abs(cos((PI * t) / 0.092)) ** 7 * arm) - 0.004;
  })),
  box: { ...ARMS, y0: 0.82, y1: 1.58 }, slot: SLOT.outer, surface: 'plain', rough: 0.55, bind: bindTop(0.08), net: [0.0135, 0.028, 0.05],
});
make(PART.vest, {
  clay: half(less(0.022, melt(0.05, barrel([[0.79, 0.198, 0.156], [0.95, 0.193, 0.151], [1.08, 0.184, 0.145, 0.003], [1.2, 0.189, 0.145], [1.31, 0.194, 0.139, -0.005], [1.385, 0.15, 0.119, -0.012], [1.44, 0.098, 0.097, -0.014]]), limb(0.02, 1.436, -0.019, 0.0615, 0.138, 1.396, -0.014, 0.0635)), limb(...armAt(0.012), 0.079, ...armAt(0.25), 0.07))),
  box: cube(0.215, 0.76, 1.51, -0.18, 0.18), slot: SLOT.outer, surface: 'plain', rough: 0.8, bind: bindTabard, net: [0.0145, 0.028, 0.05],
});
make(PART.apron, {
  clay: half(both(0.012, barrel([[0.55, 0.182, 0.15], [0.8, 0.184, 0.148], [0.95, 0.182, 0.143], [1.08, 0.172, 0.135, 0.004], [1.2, 0.176, 0.134, 0.002], [1.32, 0.182, 0.127, -0.004]]), (x, y, z) => max(-0.03 - z, (x - (0.2 - 0.075 * ease(1.0, 1.1, y))) * 0.8, y - 1.305))),
  box: cube(0.21, 0.52, 1.34, -0.06, 0.17), slot: SLOT.accent, bind: bindTabard, net: BODY, sway: hem(0.9, 0.55, 0.35),
});
make(PART.apron, {
  wire: () => tube([[0.1, 1.3, 0.118], [0.088, 1.4, 0.075], [0.07, 1.475, -0.01], [0, 1.49, -0.075], [-0.07, 1.475, -0.01], [-0.088, 1.4, 0.075], [-0.1, 1.3, 0.118]], 0.008, 5, false, 0.4),
  box: ARMS, slot: SLOT.accent, bind: bindTop(0.03), net: [1, 1, 0],
});
make(PART.hood, {
  clay: half(melt(0.035, ring(0, 1.474, -0.036, 0.078, 0.025, 1.1, 1.3, 0.1), egg(0, 1.448, -0.118, 0.105, 0.066, 0.045))),
  box: cube(0.14, 1.36, 1.56, -0.19, 0.09), slot: SLOT.lining, bind: rigid(BONE.chest), net: [0.0125, 0.022, 0.04],
});

// Bottoms, with the boots people actually wear in January.
const rucks: Clay = (_x, y, z) => 0.0045 * sin(y * 105 + z * 22) * (1 - ease(0.1, 0.24, y)) + 0.0032 * sin(y * 80 + z * 40) * ease(0.4, 0.46, y) * (1 - ease(0.54, 0.6, y));
const legs = (hip: number, knee: number, ankle: number, foot: number): Clay =>
  chain(limb(0.083, 0.845, 0, hip, 0.096, 0.49, 0.004, knee), limb(0.096, 0.49, 0.004, knee, 0.1, foot, -0.006, ankle));
make(PART.trousers, {
  clay: half(both(0.006, ruck(melt(0.045, barrel([[0.79, 0.142, 0.108], [0.855, 0.151, 0.115], [0.905, 0.143, 0.106], [0.96, 0.13, 0.095], [1.02, 0.118, 0.086]]), legs(0.081, 0.061, 0.056, 0.09)), rucks), above(0.072))),
  box: cube(0.2, 0.05, 1.05, -0.15, 0.15), slot: SLOT.bottom, bind: bindLegs, net: BODY,
});
make(PART.wide, {
  clay: half(both(0.006, ruck(melt(0.04, barrel([[0.79, 0.147, 0.113], [0.855, 0.154, 0.118], [0.905, 0.144, 0.107], [0.96, 0.13, 0.095], [1.02, 0.118, 0.086]]), legs(0.087, 0.08, 0.083, 0.08)), rucks), above(0.05))),
  box: cube(0.23, 0.03, 1.05, -0.16, 0.16), slot: SLOT.bottom, bind: bindLegs, net: BODY,
});
make(PART.skirt, {
  clay: half(ruck(barrel([[0.35, 0.226, 0.192], [0.5, 0.212, 0.178], [0.7, 0.187, 0.153], [0.85, 0.158, 0.122], [0.92, 0.143, 0.106], [0.97, 0.13, 0.095], [1.03, 0.118, 0.086]]), (x, y, z) => 0.011 * sin(atan2(x, z) * 8 + 0.7) * ease(0.9, 0.45, y))),
  box: cube(0.26, 0.31, 1.06, -0.23, 0.23), slot: SLOT.bottom, bind: bindSkirt, net: BODY, sway: hem(0.86, 0.35, 0.9),
});
make(PART.skirt, {
  clay: half(limb(0.092, 0.5, 0.004, 0.05, 0.1, 0.09, -0.01, 0.036)),
  box: cube(0.16, 0.05, 0.56, -0.07, 0.07), slot: SLOT.shin, bind: bindLegs, net: [0.015, 0.026, 0.04],
});
const UPPERS = melt(0.022, limb(0.1, 0.053, -0.038, 0.0445, 0.104, 0.046, 0.07, 0.0445), limb(0.104, 0.046, 0.07, 0.0445, 0.108, 0.038, 0.146, 0.0345), limb(0.1, 0.07, -0.014, 0.0475, 0.099, 0.2, -0.012, 0.0505));
for (const p of [PART.trousers, PART.wide, PART.skirt]) {
  make(p, { clay: half(both(0.004, UPPERS, above(0.02))), box: cube(0.17, 0, 0.27, -0.11, 0.2), slot: SLOT.shoe, surface: 'leather', rough: 0.62, bind: bindBoot, net: [0.0125, 0.021, 0.036] });
  make(p, { clay: half(both(0.003, grow(UPPERS, 0.0055), both(0.002, below(0.024), above(0)))), box: cube(0.18, -0.02, 0.05, -0.12, 0.21), slot: SLOT.dark, surface: 'plain', rough: 0.8, bind: bindBoot, net: [0.0115, 0.02, 0] });
}

// Hair.
const FACE = egg(0, 1.624, 0.09, 0.073, 0.083, 0.078);
const EAR = ball(0.088, 1.632, 0.004, 0.028);
const nape = (h: number): Clay => (_x, y, z) => h + 0.5 * z - y;
const cutHair = (volume: Clay, line = 1.6, face: Clay = FACE, ears = true): Clay => {
  const open = less(0.012, both(0.012, volume, nape(line)), face);
  return ears ? less(0.012, open, EAR) : open;
};
const HAIR = { slot: SLOT.hair, surface: 'plain', rough: 0.82, bind: bindHead, net: HEAD, box: cube(0.16, 1.5, 1.86, -0.2, 0.15) } as const;
make(PART.crop, { ...HAIR, clay: half(cutHair(melt(0.03, grow(SKULL, 0.0095), egg(0, 1.717, 0.004, 0.077, 0.056, 0.09)))) });
make(PART.swept, { ...HAIR, clay: (x, y, z) => cutHair(melt(0.03, grow(SKULL, 0.0095), egg(0.018, 1.737, 0.026, 0.077, 0.04, 0.077), egg(0.036, 1.735, 0.076, 0.046, 0.024, 0.026)))(abs(x) > 0.06 ? x : x, y, z) });
/** Where it falls to either side of: a groove over the crown, and the peak above the brow it starts from. */
const parting: Clay = (x, y, z) => 0.0075 * Math.exp(-(((x - 0.026 + z * 0.06) / 0.0075) ** 2)) * ease(1.69, 1.73, y) * ease(-0.075, -0.01, z);
const curtain = (low: number, wide: number): Clay => melt(0.03, egg(0.002, low, 0.1, wide, 0.074, 0.086), limb(0.004, 1.65, 0.108, 0.043, 0.026, 1.7, 0.104, 0.02));
make(PART.bob, { ...HAIR, clay: ruck(cutHair(melt(0.03, grow(SKULL, 0.0125), limb(0.07, 1.655, -0.004, 0.028, 0.072, 1.585, 0.004, 0.027), limb(-0.07, 1.655, -0.004, 0.028, -0.072, 1.585, 0.004, 0.027), egg(0, 1.632, -0.054, 0.08, 0.074, 0.05)), 1.572, curtain(1.608, 0.057), false), parting), sway: hem(1.64, 1.56, 0.12) });
make(PART.long, {
  ...HAIR, box: cube(0.16, 1.28, 1.8, -0.2, 0.13), bind: bindDrape, sway: hem(1.56, 1.32, 0.45),
  clay: ruck(less(0.012, melt(0.03, grow(SKULL, 0.012), limb(0, 1.65, -0.055, 0.08, 0, 1.36, -0.125, 0.072, 0.55), limb(0.068, 1.65, -0.012, 0.028, 0.094, 1.42, 0.012, 0.022), limb(-0.068, 1.65, -0.012, 0.028, -0.094, 1.42, 0.012, 0.022)), melt(0.03, curtain(1.606, 0.056), limb(0, 1.6, 0.1, 0.06, 0, 1.5, 0.1, 0.066))), (x, y, z) => parting(x, y, z) + 0.0035 * sin(atan2(x, z) * 13 + y * 9) * ease(1.62, 1.5, y)),
});
make(PART.bun, { ...HAIR, clay: half(melt(0.012, cutHair(grow(SKULL, 0.0075), 1.605), ball(0, 1.744, -0.086, 0.043))) });
make(PART.tail, { ...HAIR, box: cube(0.12, 1.4, 1.8, -0.24, 0.13), clay: half(melt(0.014, cutHair(grow(SKULL, 0.008), 1.605), melt(0.03, limb(0, 1.712, -0.098, 0.024, 0, 1.6, -0.15, 0.034), limb(0, 1.6, -0.15, 0.034, 0, 1.45, -0.152, 0.012)))), sway: (_x, y, z) => ease(-0.115, -0.14, z) * ease(1.7, 1.48, y) * 0.9 });
make(PART.curls, { ...HAIR, box: cube(0.17, 1.48, 1.88, -0.2, 0.16), clay: half(cutHair(ruck(melt(0.04, grow(SKULL, 0.026), egg(0, 1.69, -0.024, 0.112, 0.1, 0.112), egg(0.07, 1.62, -0.02, 0.045, 0.06, 0.06)), (x, y, z) => 0.011 * sin(x * 74) * sin(y * 74 + 1) * sin(z * 74)), 1.56, egg(0, 1.616, 0.1, 0.067, 0.09, 0.086), false)), sway: hem(1.6, 1.52, 0.1) });
make(PART.coils, { ...HAIR, clay: half(cutHair(ruck(grow(SKULL, 0.02), (x, y, z) => 0.0035 * sin(x * 150) * sin(y * 150) * sin(z * 150)), 1.605)) });
make(PART.thin, { ...HAIR, clay: half(both(0.01, less(0.012, both(0.012, grow(SKULL, 0.0075), nape(1.6)), EAR), melt(0.01, below(1.688), (_x, _y, z) => z + 0.03))) });
make(PART.thin, { ...HAIR, clay: half(both(0.006, grow(SKULL, 0.0055), (x, y, z) => max(1.6 - y, y - 1.69, z - 0.012, 0.055 - x))), net: [0.008, 0.017, 0] });
make(PART.beard, {
  ...HAIR, box: cube(0.1, 1.51, 1.66, -0.05, 0.13),
  clay: half(less(0.008, both(0.012, melt(0.03, grow(JAW, 0.0075), egg(0, 1.557, 0.045, 0.041, 0.04, 0.035), ball(0.03, 1.606, 0.056, 0.028)), melt(0.02, below(1.612), (x, y) => max(0.052 - x, y - 1.645))), ball(0, 1.634, 0.098, 0.022))),
});

// Hats and scarves.
const HAT = { surface: 'boucle', rough: 0.97, bind: rigid(BONE.head), net: HEAD, box: cube(0.13, 1.62, 1.86, -0.17, 0.15) } as const;
make(PART.beanie, { ...HAT, slot: SLOT.hat, clay: half(both(0.006, melt(0.02, grow(SKULL, 0.0145), egg(0, 1.742, -0.024, 0.078, 0.052, 0.082)), (_x, y, z) => 1.688 + 0.16 * z - y)) });
make(PART.beanie, { ...HAT, slot: SLOT.hat, stroke: 14, clay: half(both(0.008, grow(SKULL, 0.0215), (_x, y, z) => max(1.672 + 0.16 * z - y, y - 1.716 - 0.16 * z))) });
make(PART.pom, { ...HAT, slot: SLOT.accent, box: cube(0.06, 1.76, 1.88, -0.1, 0.05), clay: ruck(ball(0, 1.813, -0.026, 0.034), (x, y, z) => 0.0045 * sin(x * 190) * sin(y * 190) * sin(z * 190)), net: [0.0085, 0.015, 0.026], sway: () => 0.12 });
make(PART.cap, { ...HAT, surface: 'fabric', slot: SLOT.hat, box: cube(0.12, 1.65, 1.8, -0.13, 0.21), clay: half(melt(0.008, both(0.006, grow(SKULL, 0.0115), (_x, y, z) => 1.692 + 0.1 * z - y), (x, y, z) => block(0, 1.7, 0.13, 0.064, 0.0055, 0.062, 0.0055)(x, y + (z - 0.08) * 0.22 + x * x * 1.6, z))) });
make(PART.hijab, {
  slot: SLOT.scarf, box: cube(0.21, 1.32, 1.8, -0.17, 0.17), bind: bindDrape, net: [0.0105, 0.02, 0.034],
  clay: half(ruck(less(0.014, melt(0.05, grow(SKULL, 0.0145), limb(0, 1.6, -0.004, 0.08, 0, 1.47, 0.002, 0.098), egg(0, 1.428, 0.004, 0.158, 0.056, 0.124)), egg(0, 1.63, 0.105, 0.056, 0.074, 0.072)), (x, y, z) => 0.0045 * sin(y * 70 + atan2(x, z) * 3) * ease(1.6, 1.5, y))),
});
make(PART.scarf, {
  slot: SLOT.scarf, surface: 'boucle', rough: 0.98, box: { x0: -0.14, x1: 0.15, y0: 1.08, y1: 1.58, z0: -0.15, z1: 0.2 }, bind: rigid(BONE.chest), net: [0.0115, 0.021, 0.038], sway: hem(1.4, 1.12, 0.75),
  clay: melt(0.02, ruck(ring(0, 1.492, -0.014, 0.068, 0.034, 1.08, 1.2, 0.16), (x, y, z) => 0.0055 * sin(atan2(x, z) * 4 + y * 95)), limb(0.052, 1.46, 0.098, 0.036, 0.066, 1.14, 0.146, 0.044, 0.34)),
});

// Bags.
make(PART.backpack, { slot: SLOT.bag, surface: 'fabric', rough: 0.85, box: cube(0.17, 0.98, 1.42, -0.32, -0.08), bind: bindBag, net: [0.0145, 0.027, 0.05], clay: half(melt(0.012, block(0, 1.2, -0.196, 0.132, 0.182, 0.07, 0.05), block(0, 1.115, -0.258, 0.1, 0.075, 0.032, 0.026))) });
make(PART.backpack, { slot: SLOT.dark, box: ARMS, bind: bindTop(0.03), net: [1, 1, 0], wire: () => tube([[0.075, 1.38, -0.14], [0.094, 1.455, -0.075], [0.105, 1.468, -0.01], [0.112, 1.42, 0.085], [0.115, 1.32, 0.136], [0.125, 1.2, 0.137], [0.15, 1.1, 0.07], [0.12, 1.06, -0.14]], 0.017, 6, false, 0.35) });
make(PART.backpack, { slot: SLOT.dark, box: ARMS, bind: bindTop(0.03), net: [1, 1, 0], wire: () => tube([[-0.075, 1.38, -0.14], [-0.094, 1.455, -0.075], [-0.105, 1.468, -0.01], [-0.112, 1.42, 0.085], [-0.115, 1.32, 0.136], [-0.125, 1.2, 0.137], [-0.15, 1.1, 0.07], [-0.12, 1.06, -0.14]], 0.017, 6, false, 0.35) });
make(PART.tote, { slot: SLOT.bag, rough: 0.95, box: { x0: -0.33, x1: -0.2, y0: 0.68, y1: 1.06, z0: -0.2, z1: 0.18 }, bind: rigid(BONE.pelvis), net: [0.0135, 0.026, 0.045], sway: hem(1.05, 0.72, 0.5), clay: melt(0.02, block(-0.258, 0.88, -0.01, 0.026, 0.165, 0.152, 0.024), egg(-0.262, 0.78, -0.01, 0.042, 0.075, 0.13)) });
make(PART.tote, { slot: SLOT.bag, box: ARMS, bind: (x, y, z, w) => (y > 1.2 ? bindTop(0.02)(x, y, z, w) : void (w[BONE.pelvis] = 1)), net: [1, 1, 0], wire: () => tube([[-0.258, 1.04, 0.085], [-0.226, 1.22, 0.105], [-0.172, 1.41, 0.05], [-0.156, 1.475, -0.012], [-0.172, 1.41, -0.075], [-0.226, 1.22, -0.11], [-0.258, 1.04, -0.1]], 0.012, 5, false, 0.35) });
make(PART.crossbody, { slot: SLOT.bag, surface: 'leather', rough: 0.6, box: { x0: 0.12, x1: 0.28, y0: 0.8, y1: 1.02, z0: -0.09, z1: 0.18 }, bind: rigid(BONE.pelvis), net: [0.0125, 0.024, 0.045], sway: () => 0.2, clay: block(0.206, 0.9, 0.045, 0.034, 0.075, 0.098, 0.026) });
make(PART.crossbody, { slot: SLOT.dark, box: ARMS, bind: bindBag, net: [1, 1, 0], wire: () => tube([[0.2, 0.97, 0.09], [0.13, 1.1, 0.148], [0.02, 1.27, 0.15], [-0.08, 1.41, 0.09], [-0.1, 1.462, -0.012], [-0.07, 1.4, -0.12], [0.03, 1.24, -0.146], [0.14, 1.08, -0.125], [0.21, 0.97, 0]], 0.0095, 5, false, 0.4) });

// Small things.
const loop = (s: number): [number, number, number][] => Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * 2 * PI;
  return [s * (0.0335 + cos(a) * 0.0215), EYES + 0.001 + sin(a) * 0.0195, 0.0985 - abs(cos(a) * 0.0215 + 0.0335) * 0.09];
});
for (const s of [1, -1]) {
  make(PART.glasses, { slot: SLOT.dark, surface: 'plain', rough: 0.4, box: ARMS, bind: rigid(BONE.head), net: [1, 1, 0], wire: () => tube(loop(s), 0.0024, 5, true) });
  make(PART.glasses, { slot: SLOT.dark, surface: 'plain', rough: 0.4, box: ARMS, bind: rigid(BONE.head), net: [1, 1, 0], wire: () => tube([[s * 0.055, EYES + 0.004, 0.0935], [s * 0.081, EYES + 0.004, 0.06], [s * 0.087, EYES, -0.004]], 0.0022, 4) });
}
make(PART.glasses, { slot: SLOT.dark, surface: 'plain', rough: 0.4, box: ARMS, bind: rigid(BONE.head), net: [1, 1, 0], wire: () => tube([[-0.012, EYES + 0.004, 0.0972], [0, EYES + 0.007, 0.0995], [0.012, EYES + 0.004, 0.0972]], 0.0022, 4) });

/** Held in the right hand (or the left): described in arm coordinates. */
const held = (part: number, left: boolean, slot: number, c: Clay, rough = 0.4): void => {
  const f = onArm(c);
  make(part, {
    slot, surface: 'plain', rough, bind: rigid(left ? BONE.handL : BONE.handR), net: NEAR, stroke: 13,
    clay: (x, y, z) => ((left ? x : -x) < 0.1 ? 1 : f(x, y, z)), box: left ? { x0: 0.28, x1: 0.62, y0: 0.62, y1: 1.12, z0: -0.18, z1: 0.18 } : { x0: -0.62, x1: -0.28, y0: 0.62, y1: 1.12, z0: -0.18, z1: 0.18 },
  });
};
const GRASP = WRIST + PALM;
held(PART.phone, false, SLOT.dark, block(GRASP - 0.004, 0.03, 0, 0.074, 0.006, 0.037, 0.005));
held(PART.tablet, true, SLOT.dark, block(GRASP + 0.03, 0.026, 0.01, 0.092, 0.006, 0.128, 0.006));
held(PART.scanner, false, SLOT.dark, melt(0.012, block(GRASP - 0.012, 0.036, 0.0, 0.019, 0.017, 0.062, 0.012), block(GRASP + 0.026, 0.036, 0.066, 0.055, 0.021, 0.026, 0.014)));
held(PART.cup, false, SLOT.light, both(0.003, limb(GRASP + 0.002, 0.044, -0.08, 0.026, GRASP + 0.002, 0.044, 0.1, 0.0375), (_t, _n, z) => abs(z) - 0.052), 0.7);
held(PART.list, false, SLOT.light, block(GRASP + 0.045, 0.024, 0, 0.092, 0.0022, 0.066, 0.002), 0.9);
held(PART.fork, false, SLOT.accent, limb(GRASP + 0.01, 0.022, -0.055, 0.0045, GRASP + 0.02, 0.022, 0.125, 0.005), 0.4);
make(PART.badge, { slot: SLOT.light, surface: 'plain', rough: 0.5, box: { x0: 0.03, x1: 0.12, y0: 1.2, y1: 1.32, z0: 0.08, z1: 0.17 }, bind: rigid(BONE.chest), net: [0.0055, 0.012, 0], clay: block(0.078, 1.262, 0.115, 0.033, 0.0185, 0.012, 0.004) });
make(PART.radio, { slot: SLOT.dark, surface: 'plain', rough: 0.7, box: { x0: -0.16, x1: -0.05, y0: 1.22, y1: 1.47, z0: 0.06, z1: 0.18 }, bind: rigid(BONE.chest), net: [0.0065, 0.014, 0], clay: melt(0.006, block(-0.1, 1.3, 0.118, 0.026, 0.046, 0.017, 0.007), limb(-0.115, 1.34, 0.116, 0.0055, -0.115, 1.42, 0.112, 0.0045)) });

// ---------------------------------------------------------------- off to the cutting room

export interface Cut {
  position: Float32Array;
  normal: Int8Array;
  bones: Uint8Array;
  weights: Uint8Array;
  surf: Uint8Array;
  /** Colour, part, how much it swings, spare. */
  kind: Uint8Array;
  index: Uint32Array;
}

/** Sew some shells together at one level of detail: 0 near, 1 middling, 2 far. */
function sew(parts: readonly number[], lod: 0 | 1 | 2): Cut {
  const pieces: { c: Cast; s: Shell; part: number }[] = [];
  let [nv, ni] = [0, 0];
  for (const part of parts) {
    for (const s of shells[part]) {
      const h = s.net[lod];
      if (!h) continue;
      // A coarse net cuts corners, so there is a little more of everybody underneath it.
      const c = s.wire ? s.wire() : cast(lod === 2 && s.clay ? grow(s.clay, 0.005) : (s.clay as Clay), s.box, h);
      if (c.idx.length === 0) continue;
      pieces.push({ c, s, part });
      nv += c.pos.length / 3;
      ni += c.idx.length;
    }
  }
  const out: Cut = {
    position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), bones: new Uint8Array(nv * 4), weights: new Uint8Array(nv * 4), surf: new Uint8Array(nv * 4), kind: new Uint8Array(nv * 4), index: new Uint32Array(ni),
  };
  const w: Weights = new Float32Array(BONES);
  let [v, i] = [0, 0];
  for (const { c, s, part } of pieces) {
    const layer = surfaceIndex(s.surface) | ((s.stroke ?? (s.slot % 15) + 1) << 4);
    const n = c.pos.length / 3;
    for (let k = 0; k < n; k++) {
      const [x, y, z] = [c.pos[k * 3], c.pos[k * 3 + 1], c.pos[k * 3 + 2]];
      const o = (v + k) * 4;
      out.position.set([x, y, z], (v + k) * 3);
      out.normal.set([c.nor[k * 3] * 127, c.nor[k * 3 + 1] * 127, c.nor[k * 3 + 2] * 127, 0], o);
      w.fill(0);
      s.bind(x, y, z, w);
      strongest(w, out.bones, out.weights, o);
      out.surf.set([layer, 0, Math.round(s.rough * 255), 255], o);
      out.kind.set([s.slot, part, Math.round(max(0, min(1, s.sway ? s.sway(x, y, z) : 0)) * 255), 0], o);
    }
    for (let k = 0; k < c.idx.length; k++) out.index[i + k] = c.idx[k] + v;
    v += n;
    i += c.idx.length;
  }
  return out;
}

/** Keep the four that pull hardest, and make them add up. */
function strongest(w: Weights, bones: Uint8Array, weights: Uint8Array, o: number): void {
  let sum = 0;
  const top = [0, 0, 0, 0];
  const val = [0, 0, 0, 0];
  for (let b = 0; b < BONES; b++) {
    let [q, at] = [w[b], b];
    if (q < 0.004) continue;
    for (let k = 0; k < 4; k++) {
      if (q > val[k]) {
        [q, val[k]] = [val[k], q];
        [at, top[k]] = [top[k], at];
      }
    }
  }
  for (const q of val) sum += q;
  let left = 255;
  for (let k = 3; k > 0; k--) {
    const q = Math.round((val[k] / (sum || 1)) * 255);
    weights[o + k] = q;
    left -= q;
  }
  weights[o] = left;
  bones.set(top, o);
}

export interface Wardrobe {
  near: Cut[];
  mid: Cut[];
  /** Everybody's everything in one piece; each person shows the parts they wear. */
  far: Cut;
}
export function openWardrobe(): Wardrobe {
  const every = Array.from({ length: PARTS }, (_, p) => p);
  return { near: every.map((p) => sew([p], 0)), mid: every.map((p) => sew([p], 1)), far: sew(every.slice(0, FAR_PARTS), 2) };
}
