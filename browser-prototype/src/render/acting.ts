/**
 * What people do with themselves. Each act places the hands, the back and the
 * head; the walk looks after everything below the belt. Written the way you
 * would direct an extra: weight on one leg, thinking about the price.
 */
import { SHOULDER } from './anatomy.ts';
import { hang, J, type Pose, POSE_SIZE } from './rig.ts';
import type { Look } from './looks.ts';

const { abs, cos, max, min, PI, sin } = Math;
const clamp = (v: number, a = 0, b = 1): number => max(a, min(b, v));
const ease = (t: number): number => t * t * (3 - 2 * t);
const ramp = (a: number, b: number, v: number): number => ease(clamp((v - a) / (b - a)));
/** Up, hold, down, wait: a gesture with manners. `k` runs 0..1. */
const pulse = (k: number, a: number, b: number, c: number, d: number): number => ramp(a, b, k) * (1 - ramp(c, d, k));
const loop = (t: number, seconds: number): number => (((t / seconds) % 1) + 1) % 1;
export const chance = (n: number): number => {
  const x = sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

export type Act =
  | 'walk' | 'stand' | 'pockets' | 'folded' | 'hips' | 'behind' | 'phone' | 'list' | 'chin' | 'point' | 'touch' | 'peer' | 'open' | 'mirror' | 'measure' | 'view' | 'desk'
  | 'reach' | 'low' | 'stow' | 'lean' | 'pay' | 'sit' | 'lounge' | 'bounce' | 'eat' | 'talk' | 'listen' | 'argue' | 'wave' | 'cold' | 'look up' | 'lost'
  | 'scan' | 'serve' | 'cook' | 'lift' | 'tablet' | 'scanner' | 'usher' | 'radio' | 'drive' | 'coffee' | 'hand over' | 'mop' | 'valve';

/** Acts that keep the pose they start with for as long as they last. */
export const SEATED: ReadonlySet<Act> = new Set(['sit', 'lounge', 'bounce', 'eat', 'drive']);

/** What is in their hands while they are on the move. */
export type Load = 'none' | 'basket' | 'bag' | 'bags' | 'box' | 'tray' | 'cup';

export interface Cue {
  /** Seconds, different for everybody. */
  t: number;
  /** Seconds since this act began. */
  since: number;
  /** For work with a rhythm of its own, how far through this one: 0..1. */
  beat: number;
  /** Store metres a second. */
  speed: number;
  /** Left foot ahead of the right, -1 to 1. */
  wide: number;
  /** Where the head is looking. */
  yaw: number;
  pitch: number;
  /** Tired is low, and so is fed up. */
  energy: number;
  load: Load;
  /** Weight in the trolley, 0..1, for whoever is behind it. */
  heavy: number;
  /** Hands are spoken for by a handle. */
  gripping: number;
  /** A seat behind: metres back, and how high. */
  back: number;
  seat: number;
  /** Outdoors, in January. */
  chill: number;
  look: Look;
}

const set = (p: Pose, k: number, x: number, y: number, z: number, out: number, twist: number, bend: number, curl: number): void => {
  p[k] = x;
  p[k + 1] = y;
  p[k + 2] = z;
  p[k + 3] = out;
  p[k + 4] = twist;
  p[k + 5] = bend;
  p[k + 6] = curl;
};
const left = (p: Pose, x: number, y: number, z: number, out = 0.35, twist = 0.2, bend = 0, curl = 0.4): void => set(p, J.lx, x, y, z, out, twist, bend, curl);
const right = (p: Pose, x: number, y: number, z: number, out = 0.35, twist = 0.2, bend = 0, curl = 0.4): void => set(p, J.rx, -x, y, z, out, twist, bend, curl);
const both = (p: Pose, x: number, y: number, z: number, out = 0.35, twist = 0.2, bend = 0, curl = 0.4): void => {
  left(p, x, y, z, out, twist, bend, curl);
  right(p, x, y, z, out, twist, bend, curl);
};

/** An arm that is only hanging there, from wherever the shoulders have got to. */
function dangle(p: Pose, i: 0 | 1, swing: number, flex: number, wide: number, curl = 0.5, twist = 0.42): void {
  hang(p, i, swing, flex, wide);
  const k = i === 0 ? J.lx : J.rx;
  const lean = p[J.sPitch] * 0.72 + p[J.pPitch];
  const turn = (p[J.sYaw] * 0.8 + p[J.pYaw]) * (i === 0 ? 1 : -1);
  p[k] += p[J.px] - (p[J.sRoll] * 0.66 + p[J.pRoll]) * 0.42;
  p[k + 1] += p[J.py] - (1 - cos(lean)) * 0.42 - (i === 0 ? -1 : 1) * (p[J.sRoll] + p[J.pRoll]) * SHOULDER.x;
  p[k + 2] += p[J.pz] + sin(lean) * 0.43 - sin(turn) * SHOULDER.x;
  p[k + 3] = 0.34;
  p[k + 4] = twist;
  p[k + 5] = 0.06;
  p[k + 6] = curl;
}

/** On two feet, mostly on one of them. */
function posture(p: Pose, c: Cue): void {
  p.fill(0);
  const { slouch } = c.look.manner;
  const still = 1 - clamp(c.speed * 2);
  const breath = sin(c.t * 1.4) * (0.6 + 0.4 * c.energy);
  const w = clamp(sin(c.t * 0.19) * 3.4, -1, 1) * still;
  p[J.px] = w * 0.03;
  p[J.py] = -0.008 - abs(w) * 0.004;
  p[J.pRoll] = w * 0.052;
  p[J.sRoll] = -w * 0.074;
  p[J.pYaw] = w * 0.05;
  p[J.sYaw] = -w * 0.04;
  p[J.sPitch] = 0.015 + slouch * 0.13 + (1 - c.energy) * 0.13 + breath * 0.008 + min(1.6, c.speed) * 0.035;
  p[J.pPitch] = -slouch * 0.03 + min(1.6, c.speed) * 0.012;
  // The head stays level whatever the back is up to.
  p[J.hPitch] = c.pitch - p[J.sPitch] * 0.62 + slouch * 0.05;
  p[J.hYaw] = c.yaw;
  p[J.hRoll] = w * 0.02 + (chance(c.look.seed * 91) - 0.5) * 0.06 - c.yaw * 0.05;
  p[J.shL] = p[J.shR] = breath * 0.012 + c.chill * 0.16 - (1 - c.energy) * 0.05;
  const loose = 0.1 + slouch * 0.12;
  dangle(p, 0, 0.03 + 0.012 * breath, loose, 0.075);
  dangle(p, 1, 0.03 + 0.012 * breath, loose, 0.075);
}

/** Arms against legs, and whatever they are carrying in the way of that. */
function stride(p: Pose, c: Cue): void {
  const { swing, pocket } = c.look.manner;
  const reach = (0.15 + 0.3 * min(1.5, c.speed)) * (0.45 + swing * 0.75) * (0.55 + 0.45 * c.energy);
  const flex = 0.2 + 0.16 * min(1.6, c.speed) + (c.speed > 1.9 ? 0.7 : 0);
  for (const i of [0, 1] as const) {
    const a = (i === 0 ? -c.wide : c.wide) * reach;
    dangle(p, i, a + 0.05, flex + max(0, a) * 0.75, 0.085, 0.55, 0.5);
  }
  if (pocket && c.speed < 1.7) intoPocket(p, 1);
  p[J.hYaw] = c.yaw - (p[J.sYaw] + p[J.pYaw]) * 0.8;
}
function intoPocket(p: Pose, i: 0 | 1): void {
  set(p, i === 0 ? J.lx : J.rx, (i === 0 ? 1 : -1) * 0.196 + p[J.px], 0.985 + p[J.py], 0.062, 1.25, 0.35, 0.22, 0.75);
}

function burden(p: Pose, c: Cue): void {
  const sway = c.wide * 0.05;
  switch (c.load) {
    case 'basket':
    case 'bag':
      p[J.sRoll] -= 0.055;
      p[J.shR] -= 0.05;
      dangle(p, 1, 0.02 + sway, 0.03, 0.1, 1.5, 0.15);
      return;
    case 'bags':
      dangle(p, 0, 0.02 - sway, 0.03, 0.11, 1.5, 0.15);
      dangle(p, 1, 0.02 + sway, 0.03, 0.11, 1.5, 0.15);
      p[J.shL] = p[J.shR] = -0.06;
      return;
    case 'box':
      p[J.sPitch] -= 0.13;
      p[J.pz] += 0.02;
      p[J.hPitch] += 0.06;
      both(p, 0.215, 0.985 + 0.008 * abs(c.wide), 0.35, 0.3, -0.95, -0.1, 0.55);
      return;
    case 'tray':
      p[J.sPitch] -= 0.03;
      p[J.hPitch] += 0.16;
      both(p, 0.215, 1.075, 0.34, 0.4, -0.55, -0.1, 1.0);
      return;
    case 'cup':
      right(p, 0.16, 1.14 + 0.02 * sin(c.t * 0.9), 0.3, 0.3, 0.05, 0, 1.15);
      return;
    default:
  }
}

/** Down onto something: hips back over the seat, and a bow on the way. */
function seat(p: Pose, c: Cue, back: number, deep: number): void {
  p[J.px] = p[J.pRoll] = p[J.sRoll] = 0;
  p[J.py] = c.seat / c.look.scale + 0.1 - 0.94 - deep;
  p[J.pz] = -c.back / c.look.scale;
  p[J.pPitch] = -0.1 - back * 0.55;
  p[J.sPitch] = 0.14 - back * 0.5;
  p[J.hPitch] = c.pitch + back * 0.72 - 0.05;
  p[J.knees] = 0.16;
}

/** Seconds from the floor to the shelf and back, and when the carton is in their hands. */
export const LIFT_BEAT = 3.5;
export const carrying = (act: Act, since: number): boolean => {
  if (act === 'lift') {
    const k = loop(since, LIFT_BEAT);
    return k > 0.3 && k < 0.8;
  }
  if (act === 'reach') return loop(since, 2.6) > 0.36 && loop(since, 2.6) < 0.94;
  if (act === 'low') return loop(since, 2.8) > 0.4;
  return act === 'stow' ? loop(since, 2.2) < 0.42 : false;
};

/** Arms go round whoever they belong to: a pose worked out for a slim person, let out where needed. */
function fit(p: Pose, c: Cue): void {
  const { girth, belly } = c.look;
  for (const k of [J.lx, J.rx]) {
    const [x, y, z] = [abs(p[k]), p[k + 1] - p[J.py], p[k + 2] - p[J.pz]];
    const before = ramp(0.05, 0.17, z) * (1 - ramp(0.22, 0.32, x)) * ramp(0.82, 0.95, y) * (1 - ramp(1.32, 1.42, y));
    p[k + 2] += before * (max(0, girth) + belly * (1 - ramp(1.12, 1.26, y)));
    if (x > 0.12) p[k] += Math.sign(p[k]) * girth * 0.9 * (1 - before);
    if (z < -0.08) p[k + 2] -= max(0, girth) * 0.8;
  }
}

/** Fill in a pose. `p` must be POSE_SIZE long. */
export function play(act: Act, c: Cue, p: Pose): void {
  perform(act, c, p);
  fit(p, c);
}
function perform(act: Act, c: Cue, p: Pose): void {
  posture(p, c);
  const { t, since } = c;
  const seed = c.look.seed;
  if (act === 'walk') {
    stride(p, c);
    burden(p, c);
    return;
  }
  switch (act) {
    case 'stand':
      burden(p, c);
      return;
    case 'pockets':
      intoPocket(p, 0);
      intoPocket(p, 1);
      p[J.sPitch] -= 0.03;
      p[J.shL] += 0.05;
      p[J.shR] += 0.05;
      return;
    case 'folded': {
      // One hand tucked in, the other over the top of it.
      left(p, -0.045, 1.13, 0.15, 1.15, 0.55, 0.95, 0.5);
      right(p, -0.045, 1.17, 0.185, 1.15, 0.5, 0.95, 0.8);
      p[J.sPitch] -= 0.04;
      p[J.hRoll] += 0.05;
      return;
    }
    case 'hips':
      both(p, 0.222, 0.995 + p[J.py], 0.028, 2.3, 0.95, 0.75, 0.7);
      p[J.sPitch] -= 0.05;
      p[J.hRoll] += 0.09 * sin(t * 0.5);
      return;
    case 'behind':
      left(p, 0.03, 0.94, -0.17, 0.9, 0.6, 0.2, 0.9);
      right(p, 0.0, 0.93, -0.19, 0.9, 0.6, 0.2, 0.9);
      p[J.sPitch] -= 0.05;
      return;
    case 'phone': {
      const tap = 0.006 * sin(t * 7) * (sin(t * 0.8) > 0 ? 1 : 0);
      right(p, 0.045, 1.205 + tap, 0.27, 0.3, -1.05, 0.12, 0.62);
      if (chance(Math.floor(t / 11) + seed * 40) > 0.5) left(p, -0.015, 1.15, 0.25, 0.4, -0.9, 0.2, 0.55);
      p[J.hPitch] = 0.44;
      p[J.hYaw] = -0.06;
      p[J.sPitch] += 0.06;
      return;
    }
    case 'list': {
      right(p, 0.075, 1.16, 0.3, 0.3, -0.95, 0.05, 0.4);
      left(p, 0.09 + 0.02 * sin(t * 1.3), 1.17, 0.3, 0.45, 0.5, 0.1, 0.75);
      const up = pulse(loop(t, 6.5), 0.55, 0.62, 0.86, 0.95);
      p[J.hPitch] = 0.4 * (1 - up) - 0.05 * up;
      p[J.hYaw] = up * (chance(Math.floor(t / 6.5)) - 0.5) * 1.3;
      return;
    }
    case 'chin': {
      right(p, 0.05, 1.415, 0.178, 0.5, -0.95, 0.5, 1.15);
      left(p, -0.055, 1.13, 0.185, 0.8, 0.5, 0.6, 0.6);
      p[J.hPitch] += 0.1;
      p[J.hRoll] = 0.1 * sin(t * 0.35 + 2);
      p[J.sPitch] += 0.03;
      return;
    }
    case 'point': {
      const k = pulse(loop(since, 4.6), 0.02, 0.14, 0.52, 0.7);
      dangle(p, 0, 0.05, 0.25, 0.08);
      const [x0, y0, z0] = [-p[J.rx], p[J.ry], p[J.rz]];
      right(p, x0 + (0.2 - x0) * k, y0 + (1.33 - y0) * k, z0 + (0.5 - z0) * k + 0.03 * k * sin(t * 6), 0.35, 0.42 + k * 0.5, 0, 0.5 - 0.35 * k);
      p[J.sYaw] += 0.16 * k;
      p[J.sPitch] += 0.05 * k;
      return;
    }
    case 'touch': {
      const k = loop(t, 3.4);
      const press = pulse(k, 0.05, 0.2, 0.7, 0.9);
      right(p, 0.16 + 0.09 * sin(k * 2 * PI), 0.99 - 0.05 * press, 0.44 + 0.06 * press, 0.35, 1.1, -0.35, 0.12);
      dangle(p, 0, 0.08, 0.2, 0.08);
      p[J.sPitch] += 0.2 + 0.05 * press;
      p[J.hPitch] = 0.24;
      return;
    }
    case 'peer':
      // Hands on knees, reading the small print.
      both(p, 0.15, 0.7, 0.2, 0.9, 0.9, -0.5, 0.35);
      p[J.py] = -0.09;
      p[J.pz] = -0.12;
      p[J.pPitch] = 0.34;
      p[J.sPitch] = 0.42;
      p[J.hPitch] = -0.34 + 0.06 * sin(t * 0.7);
      p[J.px] = p[J.pRoll] = p[J.sRoll] = 0;
      return;
    case 'open': {
      const k = loop(since, 5.2);
      const out = pulse(k, 0.12, 0.32, 0.62, 0.8);
      right(p, 0.12, 1.0, 0.52 - 0.17 * out, 0.4, 1.0, 0, 1.3);
      dangle(p, 0, 0.04, 0.24, 0.08);
      p[J.sPitch] += 0.2 - 0.12 * out;
      p[J.hPitch] = 0.2 + 0.2 * out;
      return;
    }
    case 'mirror': {
      const k = loop(since, 7);
      const [hair, collar] = [pulse(k, 0.05, 0.14, 0.34, 0.44), pulse(k, 0.52, 0.6, 0.8, 0.9)];
      right(p, 0.2 - 0.09 * hair - 0.1 * collar, 0.9 + 0.76 * hair + 0.4 * collar, 0.05 + 0.03 * hair + 0.12 * collar, 0.5 + hair, 0.4 + 0.3 * hair, 0.3 * (hair + collar), 0.5);
      left(p, 0.23 - 0.13 * collar, 0.9 + 0.4 * collar, 0.05 + 0.12 * collar, 0.5, 0.4, 0.3 * collar, 0.5);
      p[J.pYaw] += 0.36 * sin(t * 0.7);
      p[J.hYaw] = -0.36 * sin(t * 0.7);
      p[J.hPitch] = -0.03;
      return;
    }
    case 'measure': {
      // Pulls it out, reads it, checks it again because it cannot be right.
      const k = pulse(loop(since, 5.6), 0.05, 0.26, 0.8, 0.96);
      both(p, 0.1 + 0.33 * k, 1.02, 0.42, 0.6, 0.9, 0, 1.1);
      p[J.hPitch] = 0.3;
      p[J.hYaw] = -0.55 * k * (loop(since, 5.6) > 0.5 ? 1 : 0.2);
      p[J.sPitch] += 0.12;
      return;
    }
    case 'view':
      both(p, 0.27, 1.085, 0.33, 0.7, 1.25, -0.25, 1.15);
      p[J.sPitch] += 0.18;
      p[J.pz] -= 0.03;
      p[J.hPitch] = 0.12 + c.pitch;
      return;
    case 'desk':
      right(p, 0.16, 0.86, 0.42, 0.35, 1.2, -0.5, 0.15);
      dangle(p, 0, 0.05, 0.22, 0.08);
      p[J.sPitch] += 0.12;
      p[J.hPitch] = 0.26;
      return;
    case 'reach': {
      // One arm in up to the elbow, then a carton comes out.
      const k = loop(since, 2.6);
      const out = ramp(0.38, 0.72, k) * (1 - ramp(0.92, 1, k));
      const go = 1 - out;
      both(p, 0.2, 1.06 - 0.02 * out, 0.33 + 0.2 * go, 0.45, -0.25 - 0.5 * out, 0, 0.35);
      p[J.sPitch] += 0.05 + 0.26 * go;
      p[J.pz] += 0.03 * go;
      p[J.hPitch] = 0.18;
      return;
    }
    case 'low': {
      const k = loop(since, 2.8);
      const down = pulse(k, 0.0, 0.3, 0.55, 0.95);
      both(p, 0.2, 0.98 - 0.44 * down, 0.34 + 0.12 * down, 0.5, -0.4, 0, 0.35);
      p[J.py] -= 0.3 * down;
      p[J.pz] = -0.16 * down;
      p[J.pPitch] = 0.34 * down;
      p[J.sPitch] += 0.42 * down;
      p[J.hPitch] = -0.12 * down + 0.15;
      return;
    }
    case 'stow': {
      const k = loop(since, 2.2);
      const over = pulse(k, 0.05, 0.35, 0.6, 0.9);
      both(p, 0.18, 1.06 - 0.1 * over, 0.32 + 0.2 * over, 0.5, -0.5 + 0.8 * over, 0, 0.35);
      p[J.sPitch] += 0.12 + 0.24 * over;
      p[J.hPitch] = 0.26;
      return;
    }
    case 'lean':
      left(p, 0.2, 1.065, 0.36, 0.95, 1.1, -0.2, 0.35);
      right(p, 0.12, 1.07, 0.37, 0.95, 1.1, -0.2, 0.35);
      p[J.sPitch] += 0.17;
      p[J.pz] -= 0.05;
      p[J.hPitch] = c.pitch - 0.06;
      return;
    case 'pay': {
      const k = pulse(loop(since, 3.4), 0.1, 0.3, 0.6, 0.85);
      right(p, 0.15, 1.0 + 0.09 * k, 0.18 + 0.27 * k, 0.4, 0.9, -0.1, 0.9);
      dangle(p, 0, 0.08, 0.3, 0.07);
      p[J.hPitch] = 0.22;
      p[J.sPitch] += 0.06 * k;
      return;
    }
    case 'hand over': {
      const k = pulse(loop(since, 3.6), 0.05, 0.25, 0.6, 0.9);
      both(p, 0.16, 1.02 + 0.05 * k, 0.26 + 0.2 * k, 0.4, -0.6, 0, 0.4);
      p[J.sPitch] += 0.1 * k;
      p[J.hPitch] = 0.12;
      return;
    }

    case 'sit':
      seat(p, c, 0, 0);
      both(p, 0.135, c.seat / c.look.scale + 0.225, 0.27 + p[J.pz], 0.8, 1.0, -0.15, 0.3);
      p[J.hYaw] = c.yaw;
      return;
    case 'lounge': {
      const k = ramp(0.4, 2.2, since);
      seat(p, c, 0.55 * k, 0.05 * k);
      left(p, 0.42 * k + 0.13 * (1 - k), c.seat + 0.24 + 0.2 * k, p[J.pz] + 0.24 - 0.12 * k, 1.1, 1.0, -0.1, 0.3);
      right(p, 0.13, c.seat + 0.24, p[J.pz] + 0.28, 0.8, 1.0, -0.15, 0.3);
      p[J.hRoll] = 0.05 * sin(t * 0.3);
      return;
    }
    case 'bounce': {
      // Everybody does this on a display bed. Everybody thinks nobody saw.
      const on = pulse(loop(since, 6), 0.12, 0.2, 0.5, 0.62);
      const up = abs(sin(since * 4.4)) * on;
      seat(p, c, 0, 0);
      p[J.py] += 0.05 * up - 0.02 * on;
      both(p, 0.3, c.seat + 0.09, p[J.pz] + 0.02, 0.6, 1.4, -0.9, 0.1);
      p[J.sPitch] = 0.08 - 0.05 * up;
      return;
    }
    case 'eat': {
      seat(p, c, 0, 0);
      const k = loop(t, 4.2);
      const bite = pulse(k, 0.1, 0.24, 0.32, 0.46);
      const chat = k > 0.55 ? 1 : 0;
      const z = p[J.pz] + 0.33;
      // From the plate to just under the mouth, wherever sitting down has put it.
      right(p, 0.13 - 0.07 * bite, 0.86 + (p[J.py] + 1.445 - 0.86) * bite, z + 0.02 - 0.075 * bite, 0.75 + 0.25 * bite, 0.7 - 1.3 * bite, 0.25 * bite, 1.05);
      left(p, 0.17, 0.85, z, 0.75, 1.1, 0, 0.6);
      p[J.sPitch] = 0.2 + 0.07 * (1 - chat);
      p[J.hPitch] = 0.26 * (1 - chat) + 0.05 + 0.03 * sin(t * 9) * (k > 0.34 && k < 0.6 ? 0.4 : 0);
      p[J.hYaw] = c.yaw * chat;
      return;
    }

    case 'talk': {
      const [g, h] = [sin(t * 2.1), sin(t * 3.3 + 1)];
      const beat = clamp(sin(t * 0.8 + 1) * 2 + 0.6);
      right(p, 0.19 - 0.03 * h, 1.06 + 0.08 * beat + 0.05 * g * beat, 0.24 + 0.07 * beat + 0.03 * h, 0.5, -0.55 + 0.4 * g * beat, -0.1, 0.35);
      if (sin(t * 0.37 + 2) > 0.1) left(p, 0.2 + 0.03 * g, 1.03 + 0.05 * h, 0.25, 0.5, -0.5 - 0.3 * h, -0.1, 0.35);
      p[J.hPitch] = c.pitch + 0.03 + 0.05 * sin(t * 2.6) - p[J.sPitch] * 0.4;
      p[J.hRoll] = 0.05 * h;
      p[J.sYaw] += 0.05 * g;
      return;
    }
    case 'listen': {
      const nod = pulse(loop(t, 3.7), 0.1, 0.14, 0.3, 0.4) * abs(sin(t * 7));
      left(p, -0.02, 0.99, 0.2, 0.5, 0.3, 0.1, 0.7);
      right(p, 0.0, 0.97, 0.22, 0.5, 0.3, 0.1, 0.7);
      p[J.hPitch] = c.pitch + 0.02 + 0.13 * nod;
      p[J.hRoll] = 0.12 * sin(t * 0.33 + 1);
      return;
    }
    case 'argue': {
      const k = abs(sin(t * 2.5));
      right(p, 0.16, 1.13 + k * 0.12, 0.34, 0.45, -0.85, -0.25, 0.2);
      left(p, 0.27, 1.02 + 0.07 * sin(t * 1.9 + 1), 0.25, 0.6, -0.8, -0.2, 0.25);
      p[J.sPitch] += 0.13;
      p[J.hYaw] = c.yaw + 0.13 * sin(t * 4.1);
      p[J.shL] = p[J.shR] = 0.12 * k;
      return;
    }
    case 'wave': {
      const k = ramp(0, 0.35, since) * (1 - ramp(1.5, 2, since));
      dangle(p, 1, 0.05, 0.2, 0.08);
      const [x0, y0, z0] = [-p[J.rx], p[J.ry], p[J.rz]];
      right(p, x0 + (0.3 + 0.07 * sin(t * 9) - x0) * k, y0 + (1.62 - y0) * k, z0 + (0.19 - z0) * k, 0.8, 0.42 + 0.95 * k, -0.1 * k, 0.5 - 0.4 * k);
      return;
    }
    case 'cold': {
      // Hands to the mouth, then under the arms. Feet that have been here since seven.
      const k = pulse(loop(t, 6), 0.1, 0.2, 0.55, 0.65);
      const rub = 0.012 * sin(t * 14) * k;
      left(p, 0.035 + rub - 0.08 * (1 - k), 1.37 * k + 1.135 * (1 - k), 0.2 * k + 0.165 * (1 - k), 0.85 + 0.3 * (1 - k), -0.2 * k + 0.55 * (1 - k), 0.2 * k + 0.95 * (1 - k), 0.65);
      right(p, 0.035 - rub - 0.085 * (1 - k), 1.36 * k + 1.175 * (1 - k), 0.2 * k + 0.205 * (1 - k), 0.85 + 0.3 * (1 - k), -0.2 * k + 0.5 * (1 - k), 0.2 * k + 0.85 * (1 - k), 0.7);
      p[J.shL] = p[J.shR] = 0.3;
      p[J.sPitch] += 0.08;
      p[J.hPitch] += 0.1;
      p[J.py] -= 0.018 * abs(sin(t * 3.4)) * (sin(t * 0.7) > 0 ? 1 : 0);
      return;
    }
    case 'look up':
      // Shading their eyes from forty-eight luminaires.
      right(p, 0.135, 1.655, 0.165, 1.9, 1.15, -0.15, 0.25);
      p[J.hPitch] = -0.3;
      p[J.sPitch] -= 0.08;
      return;
    case 'lost': {
      const k = loop(t, 5);
      p[J.hYaw] = 0.95 * sin(k * 2 * PI);
      p[J.sYaw] += 0.35 * sin(k * 2 * PI - 0.4);
      right(p, 0.2, 1.03, 0.2, 0.7, -1.2, -0.2, 0.2);
      left(p, 0.2, 1.03, 0.2, 0.7, -1.2, -0.2, 0.2);
      p[J.shL] = p[J.shR] = 0.2 * pulse(k, 0.2, 0.3, 0.45, 0.6);
      return;
    }

    case 'scan': {
      // Goods come from the right, past the glass, and leave to the left.
      const k = c.beat;
      const fetch = 1 - ramp(0.0, 0.42, k) + ramp(0.86, 1, k);
      const give = ramp(0.45, 0.8, k) * (1 - ramp(0.9, 1, k));
      right(p, 0.36 * fetch - 0.02 * (1 - fetch), 1.05 + 0.05 * (1 - fetch), 0.4 - 0.04 * fetch, 0.6, 0.55, 0, 0.75);
      left(p, 0.05 + 0.31 * give, 1.06 + 0.03 * (1 - give), 0.38 - 0.03 * give, 0.6, 0.55, 0, 0.75);
      p[J.sYaw] = 0.24 * give - 0.24 * fetch;
      p[J.sPitch] += 0.12;
      p[J.hPitch] = 0.24;
      p[J.hYaw] = 0.18 * give - 0.2 * fetch;
      return;
    }
    case 'serve': {
      const k = loop(t, 3.2);
      const over = pulse(k, 0.4, 0.58, 0.72, 0.9);
      const dip = pulse(k, 0.02, 0.16, 0.26, 0.4);
      right(p, 0.15 - 0.1 * over, 1.12 - 0.13 * dip, 0.34 + 0.14 * max(dip, over), 0.5, 0.9 - 0.6 * over, 0, 1.2);
      left(p, 0.17, 1.06, 0.34 + 0.12 * over, 0.45, -1.1, 0, 0.4);
      p[J.sPitch] += 0.12 + 0.08 * max(dip, over);
      p[J.hPitch] = 0.22 - 0.2 * over;
      p[J.sYaw] = -0.2 * dip;
      return;
    }
    case 'cook':
      right(p, 0.12 + 0.055 * sin(t * 4.6), 1.05, 0.37 + 0.045 * cos(t * 4.6), 0.5, 0.95, 0, 1.25);
      left(p, 0.2, 1.03, 0.36, 0.5, 0.8, 0, 1.1);
      p[J.sPitch] += 0.12;
      p[J.hPitch] = 0.3;
      return;
    case 'mop': {
      const k = sin(t * 3.1);
      right(p, 0.055, 1.17, 0.22 + 0.06 * k, 0.7, 0.35, 0, 1.25);
      left(p, -0.045, 0.915, 0.37 + 0.06 * k, 0.6, 0.75, 0, 1.25);
      p[J.sPitch] += 0.2 + 0.04 * k;
      p[J.pz] += 0.028 * k;
      p[J.sYaw] = 0.1;
      p[J.hPitch] = 0.32;
      return;
    }
    case 'valve': {
      // Righty tighty. A quarter turn, a new grip, a word with the pipe.
      const k = loop(t, 1.5);
      const a = k < 0.68 ? 0.75 - 1.5 * ease(k / 0.68) : -0.75 + 1.5 * ease((k - 0.68) / 0.32);
      const off = k < 0.68 ? 0 : 0.03 * sin(((k - 0.68) / 0.32) * PI);
      left(p, 0.165 * cos(a), 1.15 + 0.165 * sin(a), 0.4 - off, 0.6, 0.15, 0, 1.2);
      right(p, 0.165 * cos(a), 1.15 - 0.165 * sin(a), 0.4 - off, 0.6, 0.15, 0, 1.2);
      p[J.sPitch] += 0.16;
      p[J.sRoll] = -0.12 * a;
      p[J.hPitch] = 0.16;
      return;
    }
    case 'lift': {
      const k = loop(since, LIFT_BEAT);
      const down = pulse(k, 0.0, 0.28, 0.4, 0.68);
      const high = pulse(k, 0.6, 0.76, 0.86, 1);
      both(p, 0.2, 1.0 - 0.52 * down + 0.26 * high, 0.36 + 0.1 * down + 0.14 * high, 0.5, -0.35, 0, 0.5);
      // Knees, not back. There is a poster about it.
      p[J.py] -= 0.32 * down;
      p[J.pz] = -0.17 * down + 0.02 * high;
      p[J.pPitch] = 0.36 * down;
      p[J.sPitch] += 0.38 * down - 0.05 * high;
      p[J.hPitch] = -0.1 * down + 0.12 - 0.2 * high;
      p[J.knees] = 0.2 * down;
      p[J.px] = p[J.pRoll] = p[J.sRoll] = 0;
      return;
    }
    case 'tablet': {
      left(p, 0.1, 1.13, 0.26, 0.4, -1.1, 0.05, 0.4);
      const tap = pulse(loop(t, 1.3), 0.1, 0.25, 0.32, 0.5);
      right(p, 0.0, 1.235 - 0.02 * tap, 0.31 + 0.03 * tap, 0.55, 0.9, 0.25, 0.85);
      const up = pulse(loop(t, 9), 0.7, 0.75, 0.9, 0.97);
      p[J.hPitch] = 0.36 * (1 - up);
      p[J.hYaw] = up * (chance(Math.floor(t / 9)) - 0.5) * 1.4 + c.yaw * 0.2;
      return;
    }
    case 'scanner': {
      const k = loop(t, 2.8);
      const at = 0.09 * sin(Math.floor(t / 2.8) * 2.4);
      const aim = pulse(k, 0.05, 0.25, 0.6, 0.85);
      right(p, 0.16 + at * aim, 1.06 + 0.24 * aim + at, 0.3 + 0.16 * aim, 0.4, 0.25, -0.05, 1.1);
      dangle(p, 0, 0.05, 0.25, 0.08);
      p[J.hPitch] = 0.14 - 0.12 * aim - at;
      return;
    }
    case 'usher': {
      const k = 0.5 + 0.5 * sin(t * 2.8);
      left(p, 0.5, 1.36, 0.16, 0.5, 1.0, 0, 0.1);
      right(p, 0.3 - 0.36 * k, 1.2 + 0.08 * k, 0.36, 0.7, 0.2, 0.3 * k, 0.12);
      p[J.sYaw] = 0.12;
      p[J.hYaw] = c.yaw + 0.3 * sin(t * 0.9);
      return;
    }
    case 'radio': {
      right(p, 0.075, 1.36, 0.155, 0.75, -0.55, 0.45, 1.0);
      left(p, 0.21, 0.985, 0.03, 2.1, 0.95, 0.7, 0.7);
      p[J.hYaw] = -0.3;
      p[J.hPitch] = 0.12;
      p[J.hRoll] = 0.12;
      return;
    }
    case 'coffee': {
      const k = pulse(loop(t, 7), 0.3, 0.38, 0.48, 0.58);
      right(p, 0.13 - 0.085 * k, 1.13 + 0.285 * k, 0.29 - 0.1 * k, 0.4 + 0.3 * k, 0.05, 0.1 * k, 1.15);
      p[J.hPitch] = c.pitch - 0.16 * k;
      return;
    }
    case 'drive': {
      seat(p, c, 0.08, 0);
      const s = 0.05 * sin(t * 1.3);
      left(p, 0.13 + s, 0.79 + s * 0.6, p[J.pz] + 0.42, 0.55, 0.9, -0.1, 1.2);
      right(p, 0.13 - s, 0.79 - s * 0.6, p[J.pz] + 0.42, 0.55, 0.9, -0.1, 1.2);
      p[J.hYaw] = c.yaw;
      p[J.hPitch] = 0.05;
      return;
    }
    default:
  }
}

/** Behind something with a handle: the back does what the load tells it to. The hands come later. */
export function heave(p: Pose, c: Cue, k: number): void {
  const push = c.speed > 0.1 ? 1 : 0.35;
  p[J.sPitch] += k * (0.07 + c.heavy * 0.2 * push);
  p[J.pPitch] += k * c.heavy * 0.09 * push;
  p[J.pz] -= k * c.heavy * 0.03;
  p[J.hPitch] -= k * (0.05 + c.heavy * 0.14 * push);
  p[J.sYaw] *= 1 - 0.65 * k;
  p[J.pYaw] *= 1 - 0.25 * k;
}

/** How long it takes to stop doing one thing and start another. */
export const changeOver = (from: Act, to: Act): number => (SEATED.has(from) !== SEATED.has(to) ? 1.05 : from === 'walk' || to === 'walk' ? 0.34 : 0.5);

export function mixPose(out: Pose, a: Pose, b: Pose, k: number): void {
  for (let i = 0; i < POSE_SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * k;
}
