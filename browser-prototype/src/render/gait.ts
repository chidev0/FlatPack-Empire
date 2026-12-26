/**
 * Walking. A foot is either on the floor, where it stays exactly where it was
 * put, or on its way to where the body is about to be. The hips ride over
 * whichever leg is carrying them. Everything here is in the world, in metres
 * and in the store's own seconds.
 */
import { ANKLE, HIP, SHIN, THIGH } from './anatomy.ts';
import { FOOT, J, type Pose } from './rig.ts';

const { abs, atan2, cos, exp, hypot, max, min, PI, sin, sqrt } = Math;
const clamp = (v: number, a: number, b: number): number => max(a, min(b, v));
const ease = (t: number): number => t * t * (3 - 2 * t);
const ramp = (a: number, b: number, v: number): number => ease(clamp((v - a) / (b - a), 0, 1));
export const wrap = (a: number): number => a - Math.round(a / (2 * PI)) * 2 * PI;

/** Share of a stride a foot spends in the air. */
const AIR = 0.4;
/** Ankle to the ball of the foot, and to the heel. */
const BALL = 0.11;
const HEEL = 0.052;
const LONGEST = THIGH + SHIN - 0.004;

/** Where the floor is under a foot. On a stair it also moves the foot to the middle of a tread. */
export type Ground = (x: number, z: number, out: { x: number; y: number; z: number }) => void;

export interface Stride {
  /** Where each foot is planted: ankle x and z, floor y, yaw. */
  plant: Float64Array;
  /** The ankle when the foot last left the floor: x, y, z, yaw, pitch. */
  from: Float64Array;
  /** Both ankles right now, in the world. */
  now: Float64Array;
  /** How far through its swing each foot is; -1 while it is on the floor. */
  air: [number, number];
  phase: number;
  going: boolean;
  /** Seconds since either foot last moved. */
  still: number;
  /** Which way the body is travelling, smoothed. */
  hx: number;
  hz: number;
  hip: number;
  fresh: boolean;
}
export const newStride = (): Stride => ({ plant: new Float64Array(8), from: new Float64Array(10), now: new Float64Array(FOOT * 2), air: [-1, -1], phase: 0, going: false, still: 0, hx: 0, hz: 1, hip: 0, fresh: true });

export interface Body {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  /** How far the body moved since last time, not counting anything that carried it. */
  dx: number;
  dz: number;
  /** How far the floor itself moved: an escalator, or a lift. */
  cx: number;
  cy: number;
  cz: number;
  /** Store metres a second, smoothed. */
  speed: number;
  /** Seconds. */
  dt: number;
  /** Half the gap between the feet, and how far they turn out. */
  stance: number;
  splay: number;
  /** Where the feet go when standing: ahead of the body, for anybody sitting down. */
  ahead: number;
  /** Shorter steps for the old, the loaded and the very small. */
  stride: number;
  /** A length to walk to instead, for stairs. */
  treads: number;
}

const hit = { x: 0, y: 0, z: 0 };

/** The whole length of two steps at a given speed. */
export const strideOf = (speed: number, scale: number): number => (0.34 + 0.98 * sqrt(max(0.02, speed))) * scale;

function home(b: Body, i: 0 | 1): [number, number, number] {
  const side = i === 0 ? 1 : -1;
  const [s, c] = [sin(b.yaw), cos(b.yaw)];
  const w = side * b.stance * b.scale;
  const f = (b.ahead - 0.01) * b.scale;
  return [b.x + c * w + s * f, b.z - s * w + c * f, b.yaw + side * (0.1 + b.splay * 0.22)];
}

/** Put both feet down where they belong, for somebody who has just walked into the picture. */
export function stand(st: Stride, b: Body, ground: Ground): void {
  for (const i of [0, 1] as const) {
    const [x, z, yaw] = home(b, i);
    ground(x, z, hit);
    st.plant.set([hit.x, hit.y, hit.z, yaw], i * 4);
    st.air[i] = -1;
  }
  st.hip = b.y + 0.94 * b.scale;
  st.hx = sin(b.yaw);
  st.hz = cos(b.yaw);
  st.fresh = false;
}

/** One frame of walking or standing. Afterwards `now` holds both ankles in the world. */
export function walk(st: Stride, b: Body, ground: Ground): void {
  if (st.fresh) stand(st, b, ground);
  const { plant, from, now, air } = st;
  // Whatever carries the floor carries the feet that are on it.
  if (b.cx !== 0 || b.cy !== 0 || b.cz !== 0) {
    for (const i of [0, 4]) {
      plant[i] += b.cx;
      plant[i + 1] += b.cy;
      plant[i + 2] += b.cz;
    }
    for (const i of [0, 5]) {
      from[i] += b.cx;
      from[i + 1] += b.cy;
      from[i + 2] += b.cz;
    }
    st.hip += b.cy;
  }
  const moved = hypot(b.dx, b.dz);
  const was = st.going;
  st.going = b.speed > (was ? 0.1 : 0.2);
  const long = b.treads > 0 ? b.treads : strideOf(b.speed, b.scale) * b.stride;
  if (moved > 1e-5) {
    const k = 1 - exp(-b.dt * 9);
    st.hx += (b.dx / moved - st.hx) * k;
    st.hz += (b.dz / moved - st.hz) * k;
  }
  const hl = hypot(st.hx, st.hz) || 1;
  const [ux, uz] = [st.hx / hl, st.hz / hl];

  if (st.going) {
    if (!was) {
      // Lead with the foot that is behind, or carry on with the one in the air.
      const flying = air[0] >= 0 ? 0 : air[1] >= 0 ? 1 : null;
      const back = (i: number): number => (plant[i * 4] - b.x) * ux + (plant[i * 4 + 2] - b.z) * uz;
      const lead = flying ?? (back(0) < back(1) ? 0 : 1);
      st.phase = (lead === 0 ? 0 : 0.5) + (flying === null ? 0 : max(0, air[lead]) * AIR);
    }
    st.phase = (st.phase + moved / long) % 1;
    st.still = 0;
    for (const i of [0, 1] as const) {
      const p = (st.phase + i * 0.5) % 1;
      if (p < AIR) {
        if (air[i] < 0) lift(st, i);
        air[i] = max(air[i], p / AIR);
      } else if (air[i] >= 0) land(st, b, i, ux, uz, 0.42 * (1 - AIR) * long, ground);
    }
  } else {
    let flying = false;
    for (const i of [0, 1] as const) {
      if (air[i] < 0) continue;
      air[i] += b.dt / 0.36;
      if (air[i] >= 1) land(st, b, i, ux, uz, -1, ground);
      else flying = true;
    }
    st.still += b.dt;
    if (!flying && st.still > 0.09) {
      // Standing comfortably? If not, one small step at a time.
      let [worst, at] = [1, -1];
      for (const i of [0, 1] as const) {
        const [x, z, yaw] = home(b, i);
        ground(x, z, hit);
        const off = hypot(plant[i * 4] - hit.x, plant[i * 4 + 2] - hit.z) / (0.115 * b.scale) + abs(wrap(plant[i * 4 + 3] - yaw)) / 0.62;
        if (off > worst) [worst, at] = [off, i];
      }
      if (at >= 0) {
        lift(st, at as 0 | 1);
        st.still = 0;
      }
    }
  }

  for (const i of [0, 1] as const) {
    const [q, k, o] = [i * 4, i * 5, i * FOOT];
    if (air[i] >= 0) {
      const u = min(1, air[i]);
      const p = (st.phase + i * 0.5) % 1;
      const ahead = st.going ? (AIR - min(AIR, p)) * long + 0.42 * (1 - AIR) * long : -1;
      const [tx, ty, tz, tyaw] = aim(b, i, ux, uz, ahead, ground);
      const reach = st.going ? -0.3 * min(1, b.speed) * (b.treads ? 0.1 : 1) : 0;
      const e = ease(u);
      // Land on the heel: the ankle starts a little behind and above where it will end up.
      const [hf, hu] = heel(reach, b.scale);
      const [gx, gy, gz] = [tx + ux * hf, ty + hu, tz + uz * hf];
      const rise = (st.going ? 0.05 + 0.028 * min(2, b.speed) : 0.055) * b.scale;
      now[o] = from[k] + (gx - from[k]) * e;
      now[o + 2] = from[k + 2] + (gz - from[k + 2]) * e;
      const base = from[k + 1] + (gy - from[k + 1]) * e;
      // Going up a stair the foot has to clear the nosing before it goes forward.
      const over = max(0, ty - (from[k + 1] - ANKLE.y * b.scale)) * sin(PI * min(1, u * 1.15)) * 0.62;
      now[o + 1] = base + rise * sin(PI * u) + over;
      now[o + 3] = from[k + 3] + wrap(tyaw - from[k + 3]) * e;
      now[o + 4] = from[k + 4] * (1 - ramp(0.1, 0.75, u)) + reach * ramp(0.45, 1, u) + (st.going ? 0.16 * sin(PI * min(1, u * 1.6)) : 0.1 * sin(PI * u));
      now[o + 5] = -from[k + 4] * (1 - ramp(0, 0.35, u)) * 0.8;
      continue;
    }
    const p = (st.phase + i * 0.5) % 1;
    const s = st.going ? (p - AIR) / (1 - AIR) : 0.4;
    let pitch = 0;
    if (st.going) {
      const strike = -0.3 * min(1, b.speed) * (b.treads ? 0.1 : 1);
      pitch = s < 0.16 ? strike * (1 - ease(s / 0.16)) : 0.66 * min(1, 0.4 + b.speed * 0.55) * ramp(0.52, 1, s) * (b.treads ? 0.7 : 1);
    }
    set(now, o, plant, q, pitch, b.scale);
  }
}

/** Ankle over a planted foot whose heel is up (positive) or whose toes are (negative). */
function set(now: Float64Array, o: number, plant: Float64Array, q: number, pitch: number, scale: number): void {
  const yaw = plant[q + 3];
  const [f, u] = pitch >= 0 ? ball(pitch, scale) : heel(pitch, scale);
  now[o] = plant[q] + sin(yaw) * f;
  now[o + 1] = plant[q + 1] + u;
  now[o + 2] = plant[q + 2] + cos(yaw) * f;
  now[o + 3] = yaw;
  now[o + 4] = pitch;
  now[o + 5] = pitch > 0 ? -pitch * 0.92 : 0;
}
const ball = (p: number, k: number): [number, number] => [(BALL * (1 - cos(p)) + 0.055 * sin(p)) * k, (0.03 + 0.055 * cos(p) + BALL * sin(p)) * k];
const heel = (p: number, k: number): [number, number] => [(-HEEL + HEEL * cos(p) + ANKLE.y * sin(p)) * k, (ANKLE.y * cos(p) - HEEL * sin(p)) * k];

function aim(b: Body, i: 0 | 1, ux: number, uz: number, ahead: number, ground: Ground): [number, number, number, number] {
  const side = i === 0 ? 1 : -1;
  if (ahead < 0) {
    const [x, z, yaw] = home(b, i);
    ground(x, z, hit);
    return [hit.x, hit.y, hit.z, yaw];
  }
  const heading = atan2(ux, uz);
  // Walking brings the feet closer to one line.
  const w = side * b.stance * b.scale * (1 - 0.34 * min(1, b.speed));
  ground(b.x + ux * ahead + uz * w, b.z + uz * ahead - ux * w, hit);
  // Hips and feet share the turn when somebody walks one way and faces another.
  const face = heading + clamp(wrap(b.yaw - heading), -0.8, 0.8);
  return [hit.x, hit.y, hit.z, face + side * (0.04 + b.splay * 0.16)];
}
function lift(st: Stride, i: 0 | 1): void {
  const [k, o] = [i * 5, i * FOOT];
  for (let j = 0; j < 5; j++) st.from[k + j] = st.now[o + j];
  st.air[i] = 0;
}
function land(st: Stride, b: Body, i: 0 | 1, ux: number, uz: number, ahead: number, ground: Ground): void {
  const [x, y, z, yaw] = aim(b, i, ux, uz, ahead, ground);
  st.plant.set([x, y, z, yaw], i * 4);
  st.air[i] = -1;
  if (ahead < 0) st.still = 0;
}

/**
 * Hang the hips over the feet. Fills the lower half of the pose and writes both
 * feet in body coordinates to `out`. Returns how far the left foot is in front
 * of the right, -1 to 1, which is what the arms swing against.
 */
export function carry(st: Stride, b: Body, p: Pose, out: Float32Array, seat: number): number {
  const { now, air } = st;
  const [s, c] = [sin(b.yaw), cos(b.yaw)];
  const k = 1 / b.scale;
  const local = (o: number): void => {
    const [dx, dz] = [now[o] - b.x, now[o + 2] - b.z];
    out[o] = (c * dx - s * dz) * k;
    out[o + 1] = (now[o + 1] - b.y) * k;
    out[o + 2] = (s * dx + c * dz) * k;
    out[o + 3] = wrap(now[o + 3] - b.yaw);
    out[o + 4] = now[o + 4];
    out[o + 5] = now[o + 5];
  };
  local(0);
  local(FOOT);
  const wide = clamp((out[2] - out[FOOT + 2]) / 0.62, -1, 1);
  const go = st.going ? min(1, b.speed * 0.9) : 0;
  // Lean over the leg that is doing the work.
  const load = (air[1] >= 0 ? sin(PI * min(1, air[1])) : 0) - (air[0] >= 0 ? sin(PI * min(1, air[0])) : 0);
  p[J.px] += load * 0.026 * (1 - seat);
  p[J.pRoll] += load * 0.05 * (1 - seat);
  p[J.sRoll] -= load * 0.066 * (1 - seat);
  p[J.pYaw] -= wide * 0.15 * go;
  p[J.sYaw] += wide * 0.27 * go;

  if (seat < 1) {
    // As high as both legs allow. A trailing heel comes up before the hips come down.
    let low = 0.94 + p[J.py] * (1 - seat);
    const wantLow = low - 0.075;
    for (const i of [0, 1] as const) {
      const o = i * FOOT;
      const side = i === 0 ? 1 : -1;
      const drop = side * HIP.x * sin(p[J.pRoll]);
      for (let tries = 0; tries < 7; tries++) {
        const flat = hypot(out[o] - (p[J.px] + side * HIP.x), out[o + 2] - p[J.pz]);
        const room = LONGEST * LONGEST - flat * flat;
        const top = out[o + 1] + (room > 0 ? sqrt(room) : 0) + 0.04 - drop;
        if (top >= wantLow || air[i] >= 0 || out[o + 2] > p[J.pz] || out[o + 4] > 1.1) {
          low = min(low, max(top, out[o + 1] + 0.5));
          break;
        }
        // Roll a little further over the toes and look again.
        const next = out[o + 4] + 0.14;
        set(now, o, st.plant, i * 4, next, b.scale);
        local(o);
      }
    }
    const goal = b.y + low * b.scale;
    if (abs(goal - st.hip) > 0.6) st.hip = goal;
    st.hip += (goal - st.hip) * (1 - exp(-b.dt * 20));
    // Never higher than the legs can hold, whatever the smoothing thinks.
    const stands = (min(st.hip, goal + 0.03) - b.y) * k - 0.94;
    p[J.py] = p[J.py] * seat + stands * (1 - seat);
  } else st.hip = b.y + (0.94 + p[J.py]) * b.scale;
  return wide * go;
}
