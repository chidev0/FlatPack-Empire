/**
 * Posing. A pose is 32 numbers: how the hips and spine are held, where the
 * hands and feet are, where the head looks. Two-bone solvers do the rest, so
 * hands stay on trolley handles and feet stay on the floor.
 */
import { BONES, REST } from './body.ts';

export const POSE_SIZE = 32;
export type Pose = Float32Array;
/** Indices into a pose. */
export const J = {
  px: 0, py: 1, pz: 2, pYaw: 3, pPitch: 4, pRoll: 5, sPitch: 6, sYaw: 7, sRoll: 8, hYaw: 9, hPitch: 10, hRoll: 11,
  lx: 12, ly: 13, lz: 14, rx: 15, ry: 16, rz: 17,
  flx: 18, fly: 19, flz: 20, flp: 21, frx: 22, fry: 23, frz: 24, frp: 25,
  outL: 26, outR: 27, palmL: 28, palmR: 29, turnL: 30, turnR: 31,
} as const;

/** Floats each person occupies: three rows per bone. */
export const BONE_FLOATS = BONES * 12;

const W = new Float64Array(BONES * 12);
const A = new Float64Array(9);
const Q = new Float64Array(9);

/** Ry * Rx * Rz. Positive pitch leans forward, positive yaw turns left, positive roll tips right. */
function euler(o: Float64Array, pitch: number, yaw: number, roll: number): void {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(pitch), Math.sin(pitch), Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)];
  o[0] = cy * cz + sy * sx * sz;
  o[1] = -cy * sz + sy * sx * cz;
  o[2] = sy * cx;
  o[3] = cx * sz;
  o[4] = cx * cz;
  o[5] = -sx;
  o[6] = -sy * cz + cy * sx * sz;
  o[7] = sy * sz + cy * sx * cz;
  o[8] = cy * cx;
}

/** Child bone: parent's frame, moved to the joint, then turned by A. */
function child(b: number, p: number): void {
  const [o, q] = [b * 12, p * 12];
  const [dx, dy, dz] = [REST[b][0] - REST[p][0], REST[b][1] - REST[p][1], REST[b][2] - REST[p][2]];
  for (let r = 0; r < 3; r++) {
    const [m0, m1, m2] = [W[q + r * 4], W[q + r * 4 + 1], W[q + r * 4 + 2]];
    W[o + r * 4] = m0 * A[0] + m1 * A[3] + m2 * A[6];
    W[o + r * 4 + 1] = m0 * A[1] + m1 * A[4] + m2 * A[7];
    W[o + r * 4 + 2] = m0 * A[2] + m1 * A[5] + m2 * A[8];
    W[o + r * 4 + 3] = W[q + r * 4 + 3] + m0 * dx + m1 * dy + m2 * dz;
  }
}

/** Orient a bone so rest-down points along d and rest-front leans towards f. */
function aim(b: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, fx: number, fy: number, fz: number): void {
  const k = fx * dx + fy * dy + fz * dz;
  fx -= dx * k;
  fy -= dy * k;
  fz -= dz * k;
  const l = Math.hypot(fx, fy, fz) || 1;
  fx /= l;
  fy /= l;
  fz /= l;
  // y axis is -d, z axis is f, x = y cross z.
  const o = b * 12;
  W[o] = -dy * fz + dz * fy;
  W[o + 1] = -dx;
  W[o + 2] = fx;
  W[o + 3] = x;
  W[o + 4] = -dz * fx + dx * fz;
  W[o + 5] = -dy;
  W[o + 6] = fy;
  W[o + 7] = y;
  W[o + 8] = -dx * fy + dy * fx;
  W[o + 9] = -dz;
  W[o + 10] = fz;
  W[o + 11] = z;
}

/**
 * Two bones reaching from a joint to a target. `bend` is the way the middle
 * joint points; `front` is +1 when the front of the limb faces that way (knees)
 * and -1 when it faces away (elbows).
 */
function reach(a: number, b: number, end: number, sx: number, sy: number, sz: number, tx: number, ty: number, tz: number, bx: number, by: number, bz: number, l1: number, l2: number, front: number): void {
  let [dx, dy, dz] = [tx - sx, ty - sy, tz - sz];
  const far = Math.hypot(dx, dy, dz) || 1e-4;
  dx /= far;
  dy /= far;
  dz /= far;
  const len = Math.min(Math.max(far, Math.abs(l1 - l2) + 0.03), l1 + l2 - 0.0015);
  const k = bx * dx + by * dy + bz * dz;
  bx -= dx * k;
  by -= dy * k;
  bz -= dz * k;
  const bl = Math.hypot(bx, by, bz) || 1;
  bx /= bl;
  by /= bl;
  bz /= bl;
  const c = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len);
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  const [mx, my, mz] = [sx + (dx * c + bx * s) * l1, sy + (dy * c + by * s) * l1, sz + (dz * c + bz * s) * l1];
  const [ex, ey, ez] = [sx + dx * len, sy + dy * len, sz + dz * len];
  const [fx, fy, fz] = [bx * front, by * front, bz * front];
  aim(a, sx, sy, sz, (mx - sx) / l1, (my - sy) / l1, (mz - sz) / l1, fx, fy, fz);
  aim(b, mx, my, mz, (ex - mx) / l2, (ey - my) / l2, (ez - mz) / l2, fx, fy, fz);
  // The end bone starts in line with the lower one.
  const [o, q] = [end * 12, b * 12];
  for (let i = 0; i < 12; i++) W[o + i] = W[q + i];
  W[o + 3] = ex;
  W[o + 7] = ey;
  W[o + 11] = ez;
}

function turnBy(b: number): void {
  const o = b * 12;
  for (let r = 0; r < 3; r++) {
    const [m0, m1, m2] = [W[o + r * 4], W[o + r * 4 + 1], W[o + r * 4 + 2]];
    W[o + r * 4] = m0 * A[0] + m1 * A[3] + m2 * A[6];
    W[o + r * 4 + 1] = m0 * A[1] + m1 * A[4] + m2 * A[7];
    W[o + r * 4 + 2] = m0 * A[2] + m1 * A[5] + m2 * A[8];
  }
}

const UPPER = 0.285;
const FORE = 0.25;
const THIGH = 0.42;
const SHIN = 0.425;

/** Solve a pose into bone matrices, then place it in the world. Writes BONE_FLOATS floats at `at`. */
export function solve(p: Pose, x: number, y: number, z: number, yaw: number, scale: number, out: Float32Array, at: number): void {
  // Hips and spine.
  euler(A, p[4], p[3], p[5]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) W[r * 4 + c] = A[r * 3 + c];
  W[3] = p[0];
  W[7] = REST[0][1] + p[1];
  W[11] = p[2];
  euler(A, p[6] * 0.5, p[7] * 0.5, p[8] * 0.5);
  child(1, 0);
  child(2, 1);
  euler(A, p[10] * 0.4, p[9] * 0.4, p[11] * 0.4);
  child(3, 2);
  euler(A, p[10] * 0.6, p[9] * 0.6, p[11] * 0.6);
  child(4, 3);

  // Arms: elbows hang down and back, further out when asked.
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    const [a, h] = i === 0 ? [5, 12] : [8, 15];
    const [rx, ry, rz] = [REST[a][0] - REST[2][0], REST[a][1] - REST[2][1], REST[a][2] - REST[2][2]];
    const sx = W[27] + W[24] * rx + W[25] * ry + W[26] * rz;
    const sy = W[31] + W[28] * rx + W[29] * ry + W[30] * rz;
    const sz = W[35] + W[32] * rx + W[33] * ry + W[34] * rz;
    const o = p[26 + i];
    reach(a, a + 1, a + 2, sx, sy, sz, p[h], p[h + 1], p[h + 2], side * o, -0.42, -0.85, UPPER, FORE, -1);
    euler(A, p[28 + i], 0, 0);
    turnBy(a + 2);
  }

  // Legs: knees follow the hips, feet keep their own angle to the floor.
  const [cy, sny] = [Math.cos(p[3]), Math.sin(p[3])];
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    const [a, f] = i === 0 ? [11, 18] : [14, 22];
    const [rx, ry, rz] = [REST[a][0], REST[a][1] - REST[0][1], REST[a][2]];
    const sx = W[3] + W[0] * rx + W[1] * ry + W[2] * rz;
    const sy = W[7] + W[4] * rx + W[5] * ry + W[6] * rz;
    const sz = W[11] + W[8] * rx + W[9] * ry + W[10] * rz;
    const turn = p[30 + i];
    const [bx, bz] = [sny + side * 0.1 + Math.sin(turn) * 0.6, cy];
    reach(a, a + 1, a + 2, sx, sy, sz, REST[a + 2][0] + p[f], REST[a + 2][1] + p[f + 1], REST[a + 2][2] + p[f + 2], bx, 0, bz, THIGH, SHIN, 1);
    euler(Q, p[f + 3], turn, 0);
    const o = (a + 2) * 12;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) W[o + r * 4 + c] = Q[r * 3 + c];
  }

  // To the world: scale, turn, move, and fold in the inverse of the rest pose.
  const [c, s] = [Math.cos(yaw) * scale, Math.sin(yaw) * scale];
  for (let b = 0; b < BONES; b++) {
    const o = b * 12;
    const [rx, ry, rz] = REST[b];
    const t0 = W[o + 3] - (W[o] * rx + W[o + 1] * ry + W[o + 2] * rz);
    const t1 = W[o + 7] - (W[o + 4] * rx + W[o + 5] * ry + W[o + 6] * rz);
    const t2 = W[o + 11] - (W[o + 8] * rx + W[o + 9] * ry + W[o + 10] * rz);
    const k = at + o;
    for (let i = 0; i < 3; i++) {
      const [u, v, w] = [W[o + i], W[o + 4 + i], W[o + 8 + i]];
      out[k + i] = c * u + s * w;
      out[k + 4 + i] = scale * v;
      out[k + 8 + i] = -s * u + c * w;
    }
    out[k + 3] = c * t0 + s * t2 + x;
    out[k + 7] = scale * t1 + y;
    out[k + 11] = -s * t0 + c * t2 + z;
  }
}

// ---------------------------------------------------------------- the poses themselves

export type Act =
  | 'idle' | 'walk' | 'push' | 'pushIdle' | 'carry' | 'browse' | 'phone' | 'reach' | 'crossed' | 'sit' | 'eat'
  | 'talk' | 'argue' | 'serve' | 'scan' | 'tablet' | 'work' | 'drive' | 'usher' | 'judge' | 'pay' | 'lean' | 'shade' | 'cook';

export interface Motion {
  /** Seconds, offset per person. */
  t: number;
  /** Walk cycle, 0..1. */
  phase: number;
  /** Metres per second. */
  speed: number;
  /** 0..1, stable per person. */
  seed: number;
  /** Head turn towards something interesting. */
  lookYaw: number;
  lookPitch: number;
  /** Lower is more tired: shoulders drop, steps shorten. */
  energy: number;
}

const { sin, cos, PI, min, max, abs } = Math;
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Both hands at the sides, feet under the hips. */
function stand(o: Pose, m: Motion): void {
  o.fill(0);
  const breath = sin(m.t * 1.5 + m.seed * 9);
  // Weight on one leg, changing sides now and then.
  const shift = sin(m.t * 0.23 + m.seed * 40);
  const w = shift > 0 ? min(1, shift * 2.4) : max(-1, shift * 2.4);
  o[J.px] = w * 0.032;
  o[J.py] = -0.014 - abs(w) * 0.006;
  o[J.pRoll] = -w * 0.045;
  o[J.sRoll] = w * 0.075;
  o[J.sPitch] = 0.02 + (1 - m.energy) * 0.16 + breath * 0.007;
  o[J.pYaw] = w * 0.06;
  o[J.hYaw] = m.lookYaw;
  o[J.hPitch] = m.lookPitch - (1 - m.energy) * 0.05;
  o[J.lx] = 0.245 + w * 0.02;
  o[J.ly] = 0.888 + breath * 0.003;
  o[J.lz] = 0.03;
  o[J.rx] = -0.245 + w * 0.02;
  o[J.ry] = 0.888 + breath * 0.003;
  o[J.rz] = 0.03;
  o[J.flx] = 0.018 + (w < 0 ? 0.03 : 0);
  o[J.frx] = -0.018 - (w > 0 ? 0.03 : 0);
  o[J.flz] = w < 0 ? 0.05 : 0;
  o[J.frz] = w > 0 ? 0.05 : 0;
  o[J.turnL] = 0.16;
  o[J.turnR] = -0.16;
  o[J.outL] = o[J.outR] = 0.3;
}

function step(o: Pose, m: Motion, reachScale = 1): void {
  const v = min(m.speed, 3.4);
  const cycle = cycleLength(m.speed);
  const duty = 0.62 - min(0.12, v * 0.035);
  const a = (cycle * duty) / 2;
  const lift = 0.055 + 0.02 * v;
  for (let i = 0; i < 2; i++) {
    const p = (m.phase + i * 0.5) % 1;
    const f = i === 0 ? J.flx : J.frx;
    const side = i === 0 ? 1 : -1;
    let [y, z, pitch] = [0, 0, 0];
    if (p < duty) {
      const s = p / duty;
      z = a * (1 - 2 * s);
      if (s < 0.16) pitch = -0.34 * (1 - s / 0.16);
      if (s > 0.62) {
        // Heel comes up and the ankle rolls over the toes.
        const k = smooth((s - 0.62) / 0.38);
        pitch = 0.62 * k;
        y = 0.075 * k;
        z += 0.045 * k;
      }
    } else {
      const s = (p - duty) / (1 - duty);
      const e = smooth(s);
      z = -a + 0.045 + (2 * a - 0.045) * e;
      y = 0.075 * (1 - s) ** 2 + lift * sin(PI * s);
      pitch = s < 0.5 ? 0.62 * (1 - s * 1.6) : -0.34 * ((s - 0.5) / 0.5) + 0.124 * (1 - (s - 0.5) / 0.5);
    }
    o[f] = -side * 0.028;
    o[f + 1] = y;
    o[f + 2] = z * reachScale + 0.02;
    o[f + 3] = pitch;
  }
  const q = m.phase * PI * 2;
  o[J.py] = -0.03 - v * 0.012 + 0.018 * cos(q * 2 + 0.6);
  o[J.px] = 0.02 * sin(q);
  o[J.pRoll] = -0.045 * sin(q + 0.3);
  o[J.pYaw] = 0.13 * cos(q);
  o[J.sYaw] = -0.24 * cos(q);
  o[J.sRoll] = 0.055 * sin(q + 0.3);
  o[J.sPitch] = 0.03 + v * 0.022 + (1 - m.energy) * 0.14;
  o[J.turnL] = 0.08;
  o[J.turnR] = -0.08;
}
export const cycleLength = (speed: number): number => min(1.7, 0.82 + 0.26 * speed);

/** Hands on a bar in front, at `y` metres and `z` ahead. */
function hold(o: Pose, y: number, z: number, half: number, palm = 1.25): void {
  o[J.lx] = half;
  o[J.rx] = -half;
  o[J.ly] = o[J.ry] = y;
  o[J.lz] = o[J.rz] = z;
  o[J.palmL] = o[J.palmR] = palm;
  o[J.outL] = o[J.outR] = 0.35;
}

export const HANDLE = { y: 1.045, z: 0.4 } as const;

export function pose(act: Act, m: Motion, o: Pose): void {
  const { t, seed } = m;
  switch (act) {
    case 'walk':
    case 'carry': {
      stand(o, m);
      step(o, m);
      const q = m.phase * PI * 2;
      const swing = 0.12 + min(0.16, m.speed * 0.06);
      o[J.lx] = 0.25;
      o[J.lz] = 0.04 - cos(q) * swing;
      o[J.ly] = 0.9 + max(0, -cos(q)) * swing * 0.42;
      o[J.rx] = -0.25;
      o[J.rz] = 0.04 + cos(q) * swing;
      o[J.ry] = 0.9 + max(0, cos(q)) * swing * 0.42;
      o[J.hYaw] = m.lookYaw - o[J.pYaw] * 0.4;
      if (act === 'carry') {
        o[J.rx] = -0.275;
        o[J.rz] = 0.02 + cos(q) * 0.03;
        o[J.ry] = 0.885;
        o[J.sRoll] += 0.05;
      }
      return;
    }
    case 'push': {
      stand(o, m);
      step(o, m, 0.92);
      hold(o, HANDLE.y, HANDLE.z, 0.19);
      o[J.sPitch] += 0.1;
      o[J.sYaw] *= 0.3;
      o[J.pYaw] *= 0.6;
      o[J.hYaw] = m.lookYaw;
      return;
    }
    case 'pushIdle':
      stand(o, m);
      hold(o, HANDLE.y, HANDLE.z, 0.19);
      o[J.sPitch] += 0.07 + (1 - m.energy) * 0.1;
      return;
    case 'browse': {
      stand(o, m);
      // Hand to chin, weighing it up.
      const k = smooth(max(0, min(1, sin(t * 0.35 + seed * 20) * 2 + 0.4)));
      o[J.hPitch] += 0.14;
      o[J.hRoll] = 0.1 * sin(t * 0.4 + seed * 8);
      o[J.rx] = -0.245 + k * 0.205;
      o[J.ry] = 0.888 + k * 0.6;
      o[J.rz] = 0.03 + k * 0.13;
      o[J.palmR] = -k * 0.4;
      o[J.lx] = 0.245 - k * 0.34;
      o[J.ly] = 0.888 + k * 0.23;
      o[J.lz] = 0.03 + k * 0.2;
      o[J.outR] = 0.3 - k * 0.15;
      return;
    }
    case 'phone':
      stand(o, m);
      o[J.rx] = -0.09;
      o[J.ry] = 1.18;
      o[J.rz] = 0.31;
      o[J.palmR] = -0.55 + 0.05 * sin(t * 5 + seed * 7);
      o[J.hPitch] = 0.42;
      o[J.hYaw] = -0.12;
      o[J.sPitch] += 0.08;
      return;
    case 'reach': {
      stand(o, m);
      const k = smooth(0.5 + 0.5 * sin(t * 1.5 + seed * 10));
      hold(o, 0.98 + k * 0.42, 0.34 + k * 0.16, 0.2, -0.2);
      o[J.sPitch] = 0.05 + (1 - k) * 0.26;
      o[J.py] -= (1 - k) * 0.05;
      o[J.hPitch] = 0.2 - k * 0.4;
      return;
    }
    case 'crossed': {
      stand(o, m);
      const tap = max(0, sin(t * 7 + seed * 5)) * (sin(t * 0.5 + seed * 11) > 0 ? 1 : 0);
      o[J.lx] = -0.1;
      o[J.ly] = 1.16;
      o[J.lz] = 0.2;
      o[J.rx] = 0.12;
      o[J.ry] = 1.13;
      o[J.rz] = 0.235;
      o[J.palmL] = 0.2;
      o[J.palmR] = 0.5;
      o[J.outL] = o[J.outR] = 0.75;
      o[J.sPitch] = -0.03;
      o[J.frz] = 0.1;
      o[J.frp] = -0.26 * tap;
      o[J.hRoll] = 0.06;
      return;
    }
    case 'sit':
    case 'eat':
      stand(o, m);
      o[J.px] = 0;
      o[J.py] = -0.435;
      o[J.pz] = -0.02;
      o[J.pRoll] = o[J.sRoll] = 0;
      o[J.pPitch] = -0.06;
      o[J.sPitch] = 0.12 + 0.03 * sin(t * 0.5 + seed * 6);
      o[J.flz] = 0.42 + 0.05 * sin(seed * 30);
      o[J.frz] = 0.34 + 0.06 * cos(seed * 21);
      o[J.flx] = 0.03;
      o[J.frx] = -0.03;
      hold(o, 0.82, 0.36, 0.17, 1.2);
      o[J.outL] = o[J.outR] = 0.6;
      if (act === 'eat') {
        const k = smooth(max(0, min(1, sin(t * 1.3 + seed * 12) * 1.8)));
        o[J.rx] = -0.17 + k * 0.13;
        o[J.ry] = 0.84 + k * 0.42;
        o[J.rz] = 0.36 - k * 0.12;
        o[J.palmR] = 1.2 - k * 1.1;
        o[J.hPitch] = 0.24 - k * 0.08;
        o[J.sPitch] = 0.2;
      }
      return;
    case 'talk': {
      stand(o, m);
      const g = sin(t * 2.1 + seed * 9);
      const h = sin(t * 3.3 + seed * 4);
      o[J.rx] = -0.2 + 0.05 * h;
      o[J.ry] = 1.12 + 0.07 * g;
      o[J.rz] = 0.3 + 0.04 * h;
      o[J.palmR] = -0.35 + 0.35 * g;
      o[J.lx] = 0.21;
      o[J.ly] = 0.98 + 0.05 * sin(t * 1.7 + seed * 3);
      o[J.lz] = 0.22;
      o[J.hPitch] = 0.03 + 0.05 * sin(t * 2.6);
      o[J.hYaw] = m.lookYaw;
      o[J.hRoll] = 0.04 * h;
      return;
    }
    case 'argue': {
      stand(o, m);
      const k = abs(sin(t * 2.7 + seed * 6));
      o[J.rx] = -0.17;
      o[J.ry] = 1.16 + k * 0.12;
      o[J.rz] = 0.36;
      o[J.palmR] = -0.9;
      o[J.lx] = 0.3;
      o[J.ly] = 1.02 + 0.08 * sin(t * 2 + 1);
      o[J.lz] = 0.24;
      o[J.palmL] = -0.6;
      o[J.sPitch] = 0.12;
      o[J.hYaw] = m.lookYaw + 0.14 * sin(t * 4.2 + seed * 8);
      return;
    }
    case 'serve': {
      stand(o, m);
      const k = sin(t * 2.4 + seed * 12);
      o[J.lx] = 0.24 + 0.12 * k;
      o[J.ly] = 1.02;
      o[J.lz] = 0.38;
      o[J.rx] = -0.1 + 0.2 * k;
      o[J.ry] = 1.03 + 0.05 * abs(cos(t * 2.4 + seed * 12));
      o[J.rz] = 0.42;
      o[J.palmL] = o[J.palmR] = 1;
      o[J.sPitch] = 0.16;
      o[J.sYaw] = 0.14 * k;
      o[J.hPitch] = 0.2;
      o[J.hYaw] = 0.2 * k + m.lookYaw * 0.4;
      return;
    }
    case 'cook': {
      stand(o, m);
      hold(o, 1.0, 0.36, 0.2, 0.9);
      o[J.rx] += 0.06 * sin(t * 5 + seed * 5);
      o[J.rz] += 0.05 * cos(t * 5 + seed * 5);
      o[J.sPitch] = 0.14;
      o[J.hPitch] = 0.28;
      return;
    }
    case 'scan': {
      stand(o, m);
      const k = smooth(0.5 + 0.5 * sin(t * 0.8 + seed * 9));
      o[J.rx] = -0.1;
      o[J.ry] = 1.12 + k * 0.28;
      o[J.rz] = 0.44;
      o[J.palmR] = 0.1;
      o[J.hPitch] = 0.1 - k * 0.3;
      o[J.hYaw] = 0.1;
      return;
    }
    case 'tablet':
      stand(o, m);
      o[J.lx] = 0.1;
      o[J.ly] = 1.1;
      o[J.lz] = 0.27;
      o[J.palmL] = -0.2;
      o[J.rx] = -0.03 + 0.03 * sin(t * 4 + seed);
      o[J.ry] = 1.17 + 0.02 * sin(t * 6 + seed);
      o[J.rz] = 0.33;
      o[J.palmR] = 0.5;
      o[J.hPitch] = 0.34 + m.lookPitch * 0.3;
      o[J.hYaw] = m.lookYaw * 0.4;
      return;
    case 'work': {
      stand(o, m);
      const k = smooth(0.5 + 0.5 * sin(t * 1.9 + seed * 10));
      hold(o, 0.62 + k * 0.38, 0.42, 0.22, 0.3);
      o[J.sPitch] = 0.62 - k * 0.38;
      o[J.py] = -0.15 + k * 0.11;
      o[J.pz] = -0.07;
      o[J.pPitch] = 0.18 - k * 0.1;
      o[J.hPitch] = -0.08;
      o[J.flz] = 0.1;
      o[J.frz] = -0.08;
      return;
    }
    case 'drive':
      stand(o, m);
      o[J.px] = 0;
      o[J.py] = -0.44;
      o[J.pRoll] = o[J.sRoll] = 0;
      o[J.sPitch] = 0.06;
      o[J.flz] = 0.44;
      o[J.frz] = 0.44;
      o[J.fly] = o[J.fry] = 0.13;
      o[J.flp] = o[J.frp] = -0.2;
      hold(o, 0.83 + 0.0, 0.46, 0.13, 0.9);
      o[J.rx] += 0.03 * sin(t * 1.4);
      o[J.lx] += 0.03 * sin(t * 1.4);
      return;
    case 'usher': {
      stand(o, m);
      const k = smooth(0.5 + 0.5 * sin(t * 3 + seed * 5));
      // One arm shows the way, the other sweeps people along it.
      o[J.lx] = 0.5;
      o[J.ly] = 1.36;
      o[J.lz] = 0.16;
      o[J.palmL] = -0.1;
      o[J.rx] = -0.32 + k * 0.32;
      o[J.ry] = 1.16 + k * 0.1;
      o[J.rz] = 0.36;
      o[J.palmR] = -0.5;
      o[J.hYaw] = m.lookYaw + 0.3 * sin(t * 0.9);
      return;
    }
    case 'judge':
      stand(o, m);
      o[J.lx] = 0.235;
      o[J.ly] = 1.0;
      o[J.lz] = 0.07;
      o[J.rx] = -0.235;
      o[J.ry] = 1.0;
      o[J.rz] = 0.07;
      o[J.outL] = o[J.outR] = 1.9;
      o[J.palmL] = o[J.palmR] = -0.7;
      o[J.hRoll] = 0.14 * sin(t * 0.6);
      o[J.hPitch] = 0.12;
      return;
    case 'pay': {
      stand(o, m);
      const k = smooth(max(0, sin(t * 1.1 + seed * 9)));
      o[J.rx] = -0.12;
      o[J.ry] = 0.98 + 0.08 * k;
      o[J.rz] = 0.2 + 0.24 * k;
      o[J.palmR] = 0.8;
      o[J.hPitch] = 0.18;
      return;
    }
    case 'lean':
      stand(o, m);
      hold(o, 1.1, 0.42, 0.2, 1.3);
      o[J.sPitch] = 0.2;
      return;
    case 'shade':
      // Shielding the eyes: something is flying outside.
      stand(o, m);
      o[J.rx] = -0.1;
      o[J.ry] = 1.68;
      o[J.rz] = 0.18;
      o[J.palmR] = -1;
      o[J.hPitch] = -0.3;
      return;
    default:
      stand(o, m);
  }
}
