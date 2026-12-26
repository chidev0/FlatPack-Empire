/** The skeleton: twenty-five bones, standing with the arms a little out, facing +z. The person's left is +x. */

export const BONE = {
  pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4,
  clavL: 5, armL: 6, foreL: 7, handL: 8, fingersL: 9, tipsL: 10,
  clavR: 11, armR: 12, foreR: 13, handR: 14, fingersR: 15, tipsR: 16,
  thighL: 17, shinL: 18, footL: 19, toesL: 20,
  thighR: 21, shinR: 22, footR: 23, toesR: 24,
} as const;
export const BONES = 25;

/** Lengths of the limbs, joint to joint. */
export const UPPER = 0.27;
export const FORE = 0.245;
export const PALM = 0.088;
export const FINGER = 0.04;
export const THIGH = 0.41;
export const SHIN = 0.405;

/** Which way a hanging arm points at rest: down, and thirty degrees out. */
export const ARM = { x: 0.5, y: -Math.sqrt(0.75) } as const;
export const SHOULDER = { x: 0.166, y: 1.405, z: -0.012 } as const;
export const HIP = { x: 0.09, y: 0.9, z: 0 } as const;
export const ANKLE = { x: 0.1, y: HIP.y - THIGH - SHIN, z: -0.012 } as const;

const arm = (t: number): readonly [number, number, number] => [SHOULDER.x + ARM.x * t, SHOULDER.y + ARM.y * t, SHOULDER.z];
const mirror = (p: readonly [number, number, number]): readonly [number, number, number] => [-p[0], p[1], p[2]];
const LIMBS: readonly (readonly [number, number, number])[] = [
  [0.028, 1.415, 0], arm(0), arm(UPPER), arm(UPPER + FORE), arm(UPPER + FORE + PALM), arm(UPPER + FORE + PALM + FINGER),
];
const LEGS: readonly (readonly [number, number, number])[] = [[HIP.x, HIP.y, HIP.z], [0.096, HIP.y - THIGH, 0.004], [ANKLE.x, ANKLE.y, ANKLE.z], [ANKLE.x + 0.006, 0.03, 0.098]];

/** Where each joint is at rest. */
export const REST: readonly (readonly [number, number, number])[] = [
  [0, 0.94, 0], [0, 1.06, 0], [0, 1.23, -0.004], [0, 1.468, -0.018], [0, 1.556, -0.008],
  ...LIMBS, ...LIMBS.map(mirror), ...LEGS, ...LEGS.map(mirror),
];
export const PARENT: readonly number[] = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 8, 9, 2, 11, 12, 13, 14, 15, 0, 17, 18, 19, 0, 21, 22, 23];
/** Heads are modelled on a long neck, to get the scissors round, and set down this much when they are put on. */
export const DROP = 0.026;
/** The line the eyes are on, as modelled, and once standing. */
export const EYES = 1.652;
export const EYE_LEVEL = EYES - DROP;
/** Height of somebody drawn at scale 1, without a hat. */
export const TALL = 1.755 - DROP;

/** Which of a person's colours a surface takes. */
export const SLOT = {
  skin: 0, hair: 1, top: 2, trim: 3, bottom: 4, shin: 5, shoe: 6, outer: 7, lining: 8, hat: 9, scarf: 10, bag: 11, accent: 12, hand: 13, dark: 14, light: 15,
} as const;
export const SLOTS = 16;

/**
 * Everything a person can put on. The first thirty-two exist at every distance;
 * the rest are too small to miss from across the hall.
 */
export const PART = {
  head: 0, hands: 1, mittens: 2, sweater: 3, shirt: 4, parka: 5, coat: 6, puffer: 7, vest: 8, apron: 9, hood: 10,
  trousers: 11, wide: 12, skirt: 13,
  crop: 14, swept: 15, bob: 16, long: 17, bun: 18, tail: 19, curls: 20, coils: 21, thin: 22,
  beanie: 23, pom: 24, cap: 25, hijab: 26, beard: 27, scarf: 28, backpack: 29, tote: 30, crossbody: 31,
  glasses: 32, phone: 33, tablet: 34, scanner: 35, cup: 36, list: 37, badge: 38, radio: 39, fork: 40,
} as const;
export type Part = (typeof PART)[keyof typeof PART];
export const PARTS = 41;
export const FAR_PARTS = 32;
