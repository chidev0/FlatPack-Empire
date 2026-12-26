/**
 * From a few numbers to twenty-five bones. A pose says how the hips and back
 * are held, where the wrists are and which way the palms face; the feet say
 * where they are standing. Elbows, knees and shoulders work themselves out.
 */
import { ANKLE, ARM, BONE, BONES, DROP, FINGER, FORE, HIP, PALM, REST, SHIN, SHOULDER, THIGH, UPPER } from './anatomy.ts';

/** Indices into a pose. Metres and radians, facing +z, the person's left at +x. */
export const J = {
  px: 0, py: 1, pz: 2, pYaw: 3, pPitch: 4, pRoll: 5,
  sPitch: 6, sYaw: 7, sRoll: 8, hYaw: 9, hPitch: 10, hRoll: 11, shL: 12, shR: 13,
  /** Wrist, then how far out the elbow is, palm down (+) or up (-), wrist bend, and how closed the hand is. */
  lx: 14, ly: 15, lz: 16, lOut: 17, lTwist: 18, lBend: 19, lCurl: 20,
  rx: 21, ry: 22, rz: 23, rOut: 24, rTwist: 25, rBend: 26, rCurl: 27,
  /** Knees apart. */
  knees: 28,
} as const;
export const POSE_SIZE = 30;
export type Pose = Float32Array;

/** Per foot: ankle x, y, z, yaw, pitch (heel up is positive), toe bend. */
export const FOOT = 6;
export const BONE_FLOATS = BONES * 12;

const { sin, cos, sqrt, max, min, hypot } = Math;
const W = new Float64Array(BONES * 12);
const A = new Float64Array(9);

/** Ry * Rx * Rz. Positive pitch leans forward, positive yaw turns left, positive roll tips right. */
function euler(pitch: number, yaw: number, roll: number): void {
  const [cx, sx, cy, sy, cz, sz] = [cos(pitch), sin(pitch), cos(yaw), sin(yaw), cos(roll), sin(roll)];
  A[0] = cy * cz + sy * sx * sz;
  A[1] = -cy * sz + sy * sx * cz;
  A[2] = sy * cx;
  A[3] = cx * sz;
  A[4] = cx * cz;
  A[5] = -sx;
  A[6] = -sy * cz + cy * sx * sz;
  A[7] = sy * sz + cy * sx * cz;
  A[8] = cy * cx;
}

/** The parent's frame, moved to the child's joint, then turned by A. */
function child(b: number, p: number): void {
  const [o, q] = [b * 12, p * 12];
  const [rb, rp] = [REST[b], REST[p]];
  const [dx, dy, dz] = [rb[0] - rp[0], rb[1] - rp[1], rb[2] - rp[2]];
  for (let r = 0; r < 12; r += 4) {
    const [m0, m1, m2] = [W[q + r], W[q + r + 1], W[q + r + 2]];
    W[o + r] = m0 * A[0] + m1 * A[3] + m2 * A[6];
    W[o + r + 1] = m0 * A[1] + m1 * A[4] + m2 * A[7];
    W[o + r + 2] = m0 * A[2] + m1 * A[5] + m2 * A[8];
    W[o + r + 3] = W[q + r + 3] + m0 * dx + m1 * dy + m2 * dz;
  }
}

/** A bone whose length runs along `a`, palm side towards `m`, thumb side towards `t`. */
function lay(b: number, side: number, x: number, y: number, z: number, ax: number, ay: number, az: number, mx: number, my: number, mz: number, tx: number, ty: number, tz: number): void {
  const o = b * 12;
  const [a0, a1, m0, m1] = [side * ARM.x, ARM.y, side * ARM.y, -ARM.x];
  W[o] = ax * a0 + mx * m0;
  W[o + 1] = ax * a1 + mx * m1;
  W[o + 2] = tx;
  W[o + 3] = x;
  W[o + 4] = ay * a0 + my * m0;
  W[o + 5] = ay * a1 + my * m1;
  W[o + 6] = ty;
  W[o + 7] = y;
  W[o + 8] = az * a0 + mz * m0;
  W[o + 9] = az * a1 + mz * m1;
  W[o + 10] = tz;
  W[o + 11] = z;
}

const clamp = (v: number, a: number, b: number): number => max(a, min(b, v));

function arm(p: Pose, i: 0 | 1): void {
  const side = i === 0 ? 1 : -1;
  const clav = i === 0 ? BONE.clavL : BONE.clavR;
  const k = i === 0 ? J.lx : J.rx;
  const c = BONE.chest * 12;
  const R2 = REST[2];
  const [x, y, z] = [p[k], p[k + 1], p[k + 2]];
  // The collarbone gives a little towards whatever is being reached for.
  const [rx, ry, rz] = [side * SHOULDER.x - R2[0], SHOULDER.y - R2[1], SHOULDER.z - R2[2]];
  const [gx, gy, gz] = [x - (W[c + 3] + W[c] * rx + W[c + 1] * ry + W[c + 2] * rz), y - (W[c + 7] + W[c + 4] * rx + W[c + 5] * ry + W[c + 6] * rz), z - (W[c + 11] + W[c + 8] * rx + W[c + 9] * ry + W[c + 10] * rz)];
  const far = hypot(gx, gy, gz);
  const lift = p[J.shL + i] + 0.5 * clamp(gy / 0.5 + 0.1, 0, 1);
  const forward = clamp((far - 0.4) / 0.14, 0, 1) * clamp((gx * W[c + 2] + gy * W[c + 6] + gz * W[c + 10]) / 0.4, -0.4, 1) * 0.42;
  euler(0, -side * forward, side * lift);
  child(clav, BONE.chest);
  const q = clav * 12;
  const R5 = REST[clav];
  const [cx, cy, cz] = [side * SHOULDER.x - R5[0], SHOULDER.y - R5[1], SHOULDER.z - R5[2]];
  const sx = W[q + 3] + W[q] * cx + W[q + 1] * cy + W[q + 2] * cz;
  const sy = W[q + 7] + W[q + 4] * cx + W[q + 5] * cy + W[q + 6] * cz;
  const sz = W[q + 11] + W[q + 8] * cx + W[q + 9] * cy + W[q + 10] * cz;

  let [dx, dy, dz] = [x - sx, y - sy, z - sz];
  const l = hypot(dx, dy, dz) || 1e-4;
  dx /= l;
  dy /= l;
  dz /= l;
  const len = clamp(l, 0.09, UPPER + FORE - 0.0015);
  // Elbows hang down and back, further out when asked, and go where the chest goes.
  const [ox, oy, oz] = [side * p[k + 3], -0.5, -0.8];
  let bx = W[c] * ox + W[c + 1] * oy + W[c + 2] * oz;
  let by = W[c + 4] * ox + W[c + 5] * oy + W[c + 6] * oz;
  let bz = W[c + 8] * ox + W[c + 9] * oy + W[c + 10] * oz;
  const along = bx * dx + by * dy + bz * dz;
  bx -= dx * along;
  by -= dy * along;
  bz -= dz * along;
  const bl = hypot(bx, by, bz) || 1;
  bx /= bl;
  by /= bl;
  bz /= bl;
  const co = clamp((UPPER * UPPER + len * len - FORE * FORE) / (2 * UPPER * len), -1, 1);
  const si = sqrt(1 - co * co);
  const [ux, uy, uz] = [dx * co + bx * si, dy * co + by * si, dz * co + bz * si];
  const [ex, ey, ez] = [sx + ux * UPPER, sy + uy * UPPER, sz + uz * UPPER];
  const [fx, fy, fz] = [(sx + dx * len - ex) / FORE, (sy + dy * len - ey) / FORE, (sz + dz * len - ez) / FORE];
  // The hinge: towards the body on either side.
  const [mx, my, mz] = [side * (by * dz - bz * dy), side * (bz * dx - bx * dz), side * (bx * dy - by * dx)];
  const thumb = (ax: number, ay: number, az: number): [number, number, number] => [side * (my * az - mz * ay), side * (mz * ax - mx * az), side * (mx * ay - my * ax)];
  const tu = thumb(ux, uy, uz);
  lay(clav + 1, side, sx, sy, sz, ux, uy, uz, mx, my, mz, tu[0], tu[1], tu[2]);
  const tf = thumb(fx, fy, fz);
  const twist = p[k + 4];
  const half = twist * 0.5;
  const [ch, sh] = [cos(half), sin(half)];
  lay(clav + 2, side, ex, ey, ez, fx, fy, fz, mx * ch - tf[0] * sh, my * ch - tf[1] * sh, mz * ch - tf[2] * sh, tf[0] * ch + mx * sh, tf[1] * ch + my * sh, tf[2] * ch + mz * sh);
  const [ct, st] = [cos(twist), sin(twist)];
  const [nx, ny, nz] = [mx * ct - tf[0] * st, my * ct - tf[1] * st, mz * ct - tf[2] * st];
  const [hx, hy, hz] = [tf[0] * ct + mx * st, tf[1] * ct + my * st, tf[2] * ct + mz * st];
  // Hand, fingers, fingertips: each bends a little further round the thumb's axis than the last.
  let turn = p[k + 5];
  let [wx, wy, wz] = [ex + fx * FORE, ey + fy * FORE, ez + fz * FORE];
  const curl = p[k + 6];
  for (let j = 0; j < 3; j++) {
    const [cb, sb] = [cos(turn), sin(turn)];
    const [ax, ay, az] = [fx * cb + nx * sb, fy * cb + ny * sb, fz * cb + nz * sb];
    lay(clav + 3 + j, side, wx, wy, wz, ax, ay, az, nx * cb - fx * sb, ny * cb - fy * sb, nz * cb - fz * sb, hx, hy, hz);
    const step = j === 0 ? PALM : FINGER;
    wx += ax * step;
    wy += ay * step;
    wz += az * step;
    turn += j === 0 ? curl : curl * 0.95;
  }
}

function leg(p: Pose, feet: ArrayLike<number>, i: 0 | 1): void {
  const side = i === 0 ? 1 : -1;
  const b = i === 0 ? BONE.thighL : BONE.thighR;
  const f = i * FOOT;
  const R0 = REST[0];
  const [rx, ry, rz] = [side * HIP.x - R0[0], HIP.y - R0[1], HIP.z - R0[2]];
  const sx = W[3] + W[0] * rx + W[1] * ry + W[2] * rz;
  const sy = W[7] + W[4] * rx + W[5] * ry + W[6] * rz;
  const sz = W[11] + W[8] * rx + W[9] * ry + W[10] * rz;
  const [tx, ty, tz, yaw, pitch, toe] = [feet[f], feet[f + 1], feet[f + 2], feet[f + 3], feet[f + 4], feet[f + 5]];
  let [dx, dy, dz] = [tx - sx, ty - sy, tz - sz];
  const l = hypot(dx, dy, dz) || 1e-4;
  dx /= l;
  dy /= l;
  dz /= l;
  // Trousers forgive two centimetres of make-believe.
  const give = max(1, min(1.04, l / (THIGH + SHIN - 0.0015)));
  const [l1, l2] = [THIGH * give, SHIN * give];
  const len = clamp(l, 0.16, l1 + l2 - 0.0012);
  // Knees point between the hips and the toes.
  const [hx, hz] = [W[2], W[10]];
  let [bx, by, bz] = [hx + sin(yaw) + side * p[J.knees] * W[0], 0, hz + cos(yaw) + side * p[J.knees] * W[8]];
  // Sitting or stepping up, a knee goes up as well as out.
  by = 0.0;
  const along = bx * dx + by * dy + bz * dz;
  bx -= dx * along;
  by -= dy * along;
  bz -= dz * along;
  const bl = hypot(bx, by, bz) || 1;
  bx /= bl;
  by /= bl;
  bz /= bl;
  const co = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1);
  const si = sqrt(1 - co * co);
  const [ux, uy, uz] = [dx * co + bx * si, dy * co + by * si, dz * co + bz * si];
  const [kx, ky, kz] = [sx + ux * l1, sy + uy * l1, sz + uz * l1];
  const [vx, vy, vz] = [(sx + dx * len - kx) / l2, (sy + dy * len - ky) / l2, (sz + dz * len - kz) / l2];
  const [xx, xy, xz] = [by * dz - bz * dy, bz * dx - bx * dz, bx * dy - by * dx];
  const shaft = (at: number, x: number, y: number, z: number, ax: number, ay: number, az: number): void => {
    const o = at * 12;
    W[o] = xx;
    W[o + 1] = -ax;
    W[o + 2] = ay * xz - az * xy;
    W[o + 3] = x;
    W[o + 4] = xy;
    W[o + 5] = -ay;
    W[o + 6] = az * xx - ax * xz;
    W[o + 7] = y;
    W[o + 8] = xz;
    W[o + 9] = -az;
    W[o + 10] = ax * xy - ay * xx;
    W[o + 11] = z;
  };
  shaft(b, sx, sy, sz, ux, uy, uz);
  shaft(b + 1, kx, ky, kz, vx, vy, vz);
  // The foot keeps its own angle to the floor, and the toes theirs.
  const o = (b + 2) * 12;
  euler(pitch, yaw, 0);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) W[o + r * 4 + c] = A[r * 3 + c];
  W[o + 3] = tx;
  W[o + 7] = ty;
  W[o + 11] = tz;
  euler(toe, 0, 0);
  child(b + 3, b + 2);
}

/** Solve a pose and write its bones, turned to face `yaw` but still standing at the origin. `head` is for children. */
export function solve(p: Pose, feet: ArrayLike<number>, yaw: number, scale: number, head: number, out: Float32Array, at: number): void {
  euler(p[J.pPitch], p[J.pYaw], p[J.pRoll]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) W[r * 4 + c] = A[r * 3 + c];
  W[3] = p[J.px];
  W[7] = REST[0][1] + p[J.py];
  W[11] = p[J.pz];
  euler(p[J.sPitch] * 0.5, p[J.sYaw] * 0.45, p[J.sRoll] * 0.5);
  child(BONE.spine, BONE.pelvis);
  euler(p[J.sPitch] * 0.5, p[J.sYaw] * 0.55, p[J.sRoll] * 0.5);
  child(BONE.chest, BONE.spine);
  euler(p[J.hPitch] * 0.4, p[J.hYaw] * 0.4, p[J.hRoll] * 0.4);
  child(BONE.neck, BONE.chest);
  euler(p[J.hPitch] * 0.6, p[J.hYaw] * 0.6, p[J.hRoll] * 0.6);
  child(BONE.head, BONE.neck);
  for (let r = 1; r < 12; r += 4) W[BONE.head * 12 + r + 2] -= W[BONE.neck * 12 + r] * DROP;
  arm(p, 0);
  arm(p, 1);
  leg(p, feet, 0);
  leg(p, feet, 1);

  const [c, s] = [cos(yaw) * scale, sin(yaw) * scale];
  for (let b = 0; b < BONES; b++) {
    const o = b * 12;
    const [rx, ry, rz] = REST[b];
    const g = b === BONE.head ? head : b === BONE.neck ? (1 + head) / 2 : 1;
    if (g !== 1) for (let r = 0; r < 12; r += 4) for (let j = 0; j < 3; j++) W[o + r + j] *= g;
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
    out[k + 3] = c * t0 + s * t2;
    out[k + 7] = scale * t1;
    out[k + 11] = -s * t0 + c * t2;
  }
}

/** Where a wrist would be with the arm hanging at `swing` forward and the elbow bent by `flex`, for a body standing straight. */
export function hang(out: Pose, i: 0 | 1, swing: number, flex: number, wide = 0.07): void {
  const side = i === 0 ? 1 : -1;
  const k = i === 0 ? J.lx : J.rx;
  const [a, b] = [swing, swing + flex];
  out[k] = side * (SHOULDER.x + wide);
  out[k + 1] = SHOULDER.y - 0.01 - (cos(a) * UPPER + cos(b) * FORE) * 0.992;
  out[k + 2] = SHOULDER.z + (sin(a) * UPPER + sin(b) * FORE);
}

/** World point of something held in a hand: `t` along it from the wrist, `n` off the palm. Reads solved bones. */
export function inHand(bones: Float32Array, at: number, left: boolean, t: number, n: number): [number, number, number] {
  const side = left ? 1 : -1;
  const o = at + (left ? BONE.handL : BONE.handR) * 12;
  const w = UPPER + FORE + t;
  const [x, y, z] = [side * (SHOULDER.x + ARM.x * w + ARM.y * n), SHOULDER.y + ARM.y * w - ARM.x * n, SHOULDER.z];
  return [bones[o] * x + bones[o + 1] * y + bones[o + 2] * z + bones[o + 3], bones[o + 4] * x + bones[o + 5] * y + bones[o + 6] * z + bones[o + 7], bones[o + 8] * x + bones[o + 9] * y + bones[o + 10] * z + bones[o + 11]];
}

export const FLAT_ANKLE = ANKLE.y;
