/**
 * Light through the day. Port Verran is a long way north: in December the sun
 * comes up over the car park at twenty to nine, never gets much higher than the
 * lamp posts, and has gone home by twenty past three.
 */
import type { Vector3 } from 'three';
import { clockMinute, dayOf } from '../sim/time.ts';
import type { Circuit, SimState } from '../sim/types.ts';
import { FEEDS, type Feed } from './fixtures.ts';
import { Dimmers } from './light.ts';
import { U } from './materials.ts';

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
type V = readonly [number, number, number];
const blend = (a: V, b: V, t: number): V => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

const SUNRISE = 8.65;
const SUNSET = 15.35;
/** Highest it gets, in radians. */
const NOON = 0.2;

export interface Weather {
  /** 0..1 falling. */
  rain: number;
  snowfall: number;
  /** How much is lying. */
  snow: number;
  /** 0 clear, 1 lid on. */
  cloud: number;
}

/** What the sky is doing. The same day always has the same weather. */
export function weatherOf(s: SimState): Weather {
  const day = dayOf(s.tick);
  const h = clockMinute(s.tick) / 60;
  if (day === 1) {
    // Snow until about nine, then one of those hard blue days, then snow again for the drive home.
    const early = 1 - ease(8.2, 9.6, h);
    const late = ease(15.6, 17.2, h);
    const fall = Math.max(early * 0.85, late);
    return { rain: 0, snowfall: fall, snow: 0.92, cloud: Math.max(early, late, 0.12) };
  }
  if (day >= 50 && day <= 57) return { rain: 1, snowfall: 0, snow: 0.34, cloud: 1 };
  const k = (day * 7919) % 7;
  const snow = 0.55 + 0.4 * Math.sin(day * 0.7) ** 2;
  if (k < 2) return { rain: 0, snowfall: 0.7, snow: Math.max(0.8, snow), cloud: 0.95 };
  if (k === 2) return { rain: 0.8, snowfall: 0, snow: snow * 0.7, cloud: 1 };
  return { rain: 0, snowfall: 0, snow, cloud: k === 3 ? 0.6 : 0.1 };
}

export interface Mood extends Weather {
  /** 0 night, 1 full day. */
  daylight: number;
  /** How bright it is where the player is standing: how far the pupils should open. */
  open: number;
  /** Low sun on snow, for whoever is out in it. */
  glare: number;
}

export class Light {
  private readonly dimmers = new Dimmers();
  private readonly ceiling = Object.fromEntries(FEEDS.map((k) => [k, 0])) as Record<Feed, number>;
  private readonly lamp = Object.fromEntries(FEEDS.map((k) => [k, 0])) as Record<Feed, number>;
  private readonly sky: Weather = { rain: 0, snowfall: 0, snow: 0.9, cloud: 0 };
  private ready = false;
  /** Which circuits closed this frame, for the thump of the relays. */
  readonly thrown: { feed: Feed; on: boolean }[] = [];
  private readonly was = new Map<Feed, boolean>();

  /** Brightness of each ceiling luminaire, for the tubes themselves. */
  get tubes(): Float32Array {
    return this.dimmers.tubes;
  }
  /** Forget the last scene: everything settles at once next frame. */
  reset(): void {
    this.ready = false;
    this.was.clear();
  }

  /** `cut` is how far the roof is off: the tablet is a model on a desk, so it gets a little studio light whatever the weather. */
  update(s: SimState, dt: number, cut: number, eye: Vector3): Mood {
    const h = clockMinute(s.tick) / 60;
    const w = weatherOf(s);
    const drift = this.ready ? 1 - Math.exp(-dt * 0.5) : 1;
    for (const k of ['rain', 'snowfall', 'snow', 'cloud'] as const) this.sky[k] += (w[k] - this.sky[k]) * drift;
    const { rain, snowfall, snow, cloud } = this.sky;

    // ---- the sun
    const day = ease(SUNRISE - 1.15, SUNRISE + 1.2, h) * (1 - ease(SUNSET - 1.1, SUNSET + 1.15, h));
    const t = (h - SUNRISE) / (SUNSET - SUNRISE);
    const height = Math.sin(Math.PI * Math.max(0, Math.min(1, t))) ** 0.8 * NOON;
    const bearing = 0.74 * (1 - 2 * t);
    const low = Math.max(0.045, height);
    U.uSunDir.value.set(Math.sin(bearing) * Math.cos(low), Math.sin(low), Math.cos(bearing) * Math.cos(low)).normalize();
    const up = ease(0, 0.05, height) * (1 - cloud * 0.97);
    const gold = 1 - ease(0.05, 0.17, height);
    const sun = 3.3 * up;
    U.uSunColor.value.set(...blend([sun, sun * 0.82, sun * 0.6], [sun, sun * 0.56, sun * 0.28], gold));

    // ---- the sky
    const rose = Math.max(0, 1 - Math.abs(h - SUNRISE) / 1.1, 1 - Math.abs(h - SUNSET) / 1.1) * (1 - cloud * 0.8);
    const blue = Math.max(0, 1 - Math.abs(h - (SUNRISE - 0.8)) / 1.1, 1 - Math.abs(h - (SUNSET + 0.9)) / 1.2);
    let top = blend([0.008, 0.012, 0.026], blend([0.2, 0.36, 0.62], [0.4, 0.45, 0.5], cloud), day);
    let rim = blend([0.018, 0.022, 0.042], blend([0.66, 0.74, 0.8], [0.52, 0.56, 0.6], cloud), day);
    top = blend(top, [0.05, 0.1, 0.24], blue * 0.75);
    rim = blend(rim, [0.16, 0.2, 0.34], blue * 0.55);
    rim = blend(rim, [0.86, 0.5, 0.38], rose * 0.6);
    const studio = cut * 0.05;
    U.uSkyTop.value.set(top[0] * (1 + cut * 0.35 * day) + studio, top[1] * (1 + cut * 0.35 * day) + studio, top[2] * (1 + cut * 0.35 * day) + studio * 1.25);
    U.uSkyLow.value.set(rim[0] * (1 + cut * 0.2 * day) + studio, rim[1] * (1 + cut * 0.2 * day) + studio, rim[2] * (1 + cut * 0.2 * day) + studio * 1.25);
    // Snow throws half the sky back up.
    const back = mix(0.1, 0.55, snow);
    U.uGround.value.set(rim[0] * back + 0.004, rim[1] * back + 0.005, rim[2] * back + 0.008);
    // What comes in at the windows, besides the sun itself.
    const pane = blend(blend([0.006, 0.009, 0.02], blend([0.5, 0.62, 0.8], [0.52, 0.57, 0.63], cloud), day), [0.12, 0.2, 0.42], blue * 0.5);
    U.uDay.value.set(...blend(pane, [0.95, 0.6, 0.42], rose * 0.4));

    // ---- the switches
    const night = s.night.open;
    this.thrown.length = 0;
    for (const f of FEEDS) {
      const on = f === 'staff' ? h > 5.4 && h < 22.4 && !night : f === 'outside' ? day < 0.55 : s.lights[f as Circuit] && !night;
      const before = this.was.get(f);
      if (before !== undefined && before !== on && f !== 'outside' && f !== 'staff') this.thrown.push({ feed: f, on });
      this.was.set(f, on);
      const lamp = on ? 1 : night ? (f === 'showroom' || f === 'staff' ? 0.62 : f === 'market' ? 0.4 : f === 'outside' ? 1 : 0.16) : f === 'staff' ? 0.3 : 0;
      const step = this.ready ? dt : 1e3;
      const pace = f === 'warehouse' ? 0.42 : f === 'outside' ? 0.3 : 0.9;
      this.ceiling[f] += Math.max(-step * 1.6, Math.min(step * pace, (on ? 1 : 0) - this.ceiling[f]));
      this.lamp[f] += (lamp - this.lamp[f]) * (this.ready ? 1 - Math.exp(-dt * 2.6) : 1);
    }
    this.ready = true;
    // On the tablet a dark store keeps a little moonlight, so the racks do not disappear.
    const ghost = 0.055 * cut;
    const seen = Object.fromEntries(FEEDS.map((f) => [f, Math.max(this.ceiling[f], ghost)])) as Record<Feed, number>;
    this.dimmers.set(seen, this.lamp);

    U.uCeil.value.set(1.0, 0.957, 0.89);
    U.uLamp.value.set(1, 1, 1);
    U.uHaze.value.set(0.17 + 0.1 * day, 0.165 + 0.11 * day, 0.155 + 0.125 * day).multiplyScalar(0.25 + 0.75 * this.ceiling.warehouse);
    U.uHazeAmount.value.set(0.0014 * (1 - cut), mix(0.0032, 0.011, Math.max(rain * 0.6, snowfall)) * (1 - cut * 0.92));
    U.uWet.value = rain;
    U.uSnow.value = snow;

    // Rough guess at how much light there is round the player, for exposure.
    const upstairs = eye.y > 4.8 && eye.x < -3.9;
    const here: Feed = eye.z > 34 || eye.z < -34 ? 'outside' : eye.x > -4 ? (eye.z > 13 ? 'tills' : 'warehouse') : upstairs ? (eye.z > 17 ? 'restaurant' : 'showroom') : eye.z > 17 && eye.x < -29 ? 'lobby' : eye.z < -15 ? 'staff' : 'market';
    const open = here === 'outside' ? 0.25 + 0.75 * day : Math.max(this.ceiling[here], this.lamp[here] * 0.62, day * (here === 'lobby' || here === 'restaurant' ? 0.8 : 0.3));
    return { rain, snowfall, snow, cloud, daylight: day, open, glare: here === 'outside' ? up : 0 };
  }
}
