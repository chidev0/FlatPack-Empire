/**
 * What the floor is made of and who has been walking on it. Before opening day a
 * few hundred pretend shoppers walk the whole trip, and the floor is polished,
 * and the snow trodden down, exactly where their feet went.
 */
import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three';
import { BLOCK, dockX, type Level, NOTCH, PARK, PARKING, type Rect, STORE } from '../sim/layout.ts';
import { CREW, layPath, type Mode, ON_FOOT, routeBetween, WITH_CART } from '../sim/nav.ts';
import { BUS_QUEUE, DOOR_IN, DOOR_OUT, DOWNSTAIRS, LUNCH_SPOTS, type Poi, POIS, poisOf, SEATS, UPSTAIRS } from '../sim/pois.ts';
import { SimRandom } from '../sim/rng.ts';
import { GROUND } from './materials.ts';

/** Texels a metre. */
const PX = 8;
export const PLAN_RECT = [
  { x: -62, z: -64, w: 140, d: 168 },
  { x: -39, z: -28, w: 36, d: 63 },
] as const;

class Sheet {
  readonly w: number;
  readonly h: number;
  private readonly id: Uint8Array;
  private readonly wear: Float32Array;
  private readonly drift: Float32Array;
  private readonly q: (typeof PLAN_RECT)[number];

  constructor(level: Level, base: number, drift: number) {
    this.q = PLAN_RECT[level];
    this.w = this.q.w * PX;
    this.h = this.q.d * PX;
    this.id = new Uint8Array(this.w * this.h).fill(base);
    this.wear = new Float32Array(this.w * this.h);
    this.drift = new Float32Array(this.w * this.h).fill(drift);
  }
  private each(r: Rect, visit: (k: number) => void): void {
    const c = (v: number, most: number): number => Math.max(0, Math.min(most, Math.round(v * PX)));
    const [x0, x1] = [c(r.x0 - this.q.x, this.w), c(r.x1 - this.q.x, this.w)];
    const [z0, z1] = [c(r.z0 - this.q.z, this.h), c(r.z1 - this.q.z, this.h)];
    for (let j = z0; j < z1; j++) for (let i = x0; i < x1; i++) visit(j * this.w + i);
  }
  lay(r: Rect, id: number, drift = 0): this {
    this.each(r, (k) => {
      this.id[k] = id;
      this.drift[k] = drift;
    });
    return this;
  }
  snow(r: Rect, drift: number): this {
    this.each(r, (k) => (this.drift[k] = drift));
    return this;
  }
  /** One pass of something this wide along a line. */
  tread(ax: number, az: number, bx: number, bz: number, radius: number, weight: number): this {
    const { q, w, h, wear } = this;
    const reach = radius * PX;
    const [x0, z0, x1, z1] = [(ax - q.x) * PX, (az - q.z) * PX, (bx - q.x) * PX, (bz - q.z) * PX];
    const len2 = (x1 - x0) ** 2 + (z1 - z0) ** 2 || 1;
    for (let j = Math.max(0, Math.floor(Math.min(z0, z1) - reach)); j <= Math.min(h - 1, Math.ceil(Math.max(z0, z1) + reach)); j++) {
      for (let i = Math.max(0, Math.floor(Math.min(x0, x1) - reach)); i <= Math.min(w - 1, Math.ceil(Math.max(x0, x1) + reach)); i++) {
        const t = Math.max(0, Math.min(1, ((i + 0.5 - x0) * (x1 - x0) + (j + 0.5 - z0) * (z1 - z0)) / len2));
        const d = Math.hypot(i + 0.5 - x0 - (x1 - x0) * t, j + 0.5 - z0 - (z1 - z0) * t) / reach;
        if (d < 1) wear[j * w + i] += weight * (1 - d * d);
      }
    }
    return this;
  }
  texture(): DataTexture {
    const out = new Uint8Array(this.w * this.h * 4);
    for (let k = 0; k < this.id.length; k++) {
      out[k * 4] = this.id[k];
      out[k * 4 + 1] = Math.round(255 * (1 - Math.exp(-this.wear[k])));
      out[k * 4 + 2] = Math.round(255 * Math.min(1, this.drift[k]));
      out[k * 4 + 3] = 255;
    }
    const t = new DataTexture(out, this.w, this.h, RGBAFormat, UnsignedByteType);
    t.minFilter = t.magFilter = LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  }
}

const r = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });

export function groundPlans(): readonly [DataTexture, DataTexture] {
  const down = new Sheet(0, GROUND.FIELD, 1);
  const up = new Sheet(1, GROUND.STREET, 0);

  // Outside, from the sea in.
  down.lay(r(-62, 97.5, 78, 104), GROUND.SHORE, 0.7);
  down.lay(r(-62, PARK.road.z0 - 0.4, 78, PARK.road.z1 + 0.4), GROUND.ASPHALT, 0.55);
  down.lay(r(-62, PARK.road.z0 - 2.6, 78, PARK.road.z0 - 0.4), GROUND.PAVERS, 0.6);
  down.lay(r(-44.4, 46.4, 60.4, PARK.road.z0 - 2.6), GROUND.ASPHALT, 0.85);
  down.lay(r(PARK.inX - 3, 80, PARK.inX + 3, PARK.road.z0), GROUND.ASPHALT, 0.5).lay(r(PARK.outX - 3, 80, PARK.outX + 3, PARK.road.z0), GROUND.ASPHALT, 0.5);
  down.lay(r(-46, STORE.z1, 60.5, 46.4), GROUND.PAVERS, 0.72);
  // The way through the middle of the parked cars.
  for (const [a, b] of [[11, 13], [21, 23]] as const) down.lay(r(PARK.x0 + a * PARK.pitch, 46, PARK.x0 + b * PARK.pitch, 86), GROUND.PAVERS, 0.6);
  // Swept by the doors, and dry under the canopy.
  down.snow(r(-37.4, STORE.z1, -28.4, STORE.z1 + 3.4), 0.05).snow(r(-3.6, STORE.z1, 5.2, STORE.z1 + 3.4), 0.05);
  // Behind: the yard, the lorry road, and the path to the staff door.
  down.lay(r(-1, -62, 57, STORE.z0), GROUND.YARD, 0.62).lay(r(56, -61, 78, -49), GROUND.ASPHALT, 0.6);
  down.lay(r(-32, NOTCH.z0 - 2, NOTCH.x1, NOTCH.z1), GROUND.PAVERS, 0.55).lay(r(-46, STORE.z0, STORE.x0, STORE.z1 + 12), GROUND.PAVERS, 0.6);

  // Inside.
  down.lay(r(BLOCK.x0, NOTCH.z1, BLOCK.x1, BLOCK.z1), GROUND.SCREED).lay(r(NOTCH.x1, STORE.z0, BLOCK.x1, NOTCH.z1), GROUND.SCREED).lay(r(BLOCK.x1, STORE.z0, STORE.x1, STORE.z1), GROUND.CONCRETE);

  // Now send everybody round.
  const rng = new SimRandom(2071);
  const pick = (from: readonly Poi[]): Poi => from[rng.int('traffic', 0, from.length)];
  const lean = (): number => (rng.int('traffic', 0, 101) / 100) * 1.1 - 0.55;
  const walk = (from: Poi, to: Poi, mode: Mode, radius: number, weight: number): void => {
    const route = routeBetween(from, to, mode);
    if (!route) return;
    const p = layPath(route, lean());
    for (let i = 4; i < p.length; i += 4) {
      if (Math.abs(p[i + 1] - p[i - 3]) > 0.5) continue;
      (p[i + 1] > 2.5 ? up : down).tread(p[i - 4], p[i - 2], p[i], p[i + 2], radius, weight);
    }
  };
  const picks = poisOf('pick');
  const lanes = POIS.filter((p) => p.id.startsWith('lane-exit') || p.id.startsWith('queue-') && p.id.endsWith('-0'));
  const bays = POIS.filter((p) => p.id.startsWith('bay-'));
  for (let n = 0; n < 150; n++) {
    let at = DOOR_IN;
    const stops: Poi[] = n % 5 === 0 ? [pick(DOWNSTAIRS), pick(DOWNSTAIRS)] : [pick(UPSTAIRS), pick(UPSTAIRS), pick(UPSTAIRS), ...(n % 3 ? [] : [pick(LUNCH_SPOTS), pick(SEATS.upstairs)]), pick(DOWNSTAIRS)];
    for (const stop of stops) {
      walk(at, stop, ON_FOOT, 0.42, 0.045);
      at = stop;
    }
    for (const stop of [pick(picks), pick(picks), pick(lanes), DOOR_OUT]) {
      walk(at, stop, WITH_CART, 0.5, 0.04);
      at = stop;
    }
    // And home again through the snow, which remembers better than concrete does.
    const car = bays.length ? pick(bays) : null;
    if (car) {
      walk(car, DOOR_IN, ON_FOOT, 0.3, 0.5);
      walk(DOOR_OUT, car, WITH_CART, 0.42, 0.45);
    }
    if (n % 4 === 0) walk(pick(BUS_QUEUE), DOOR_IN, ON_FOOT, 0.32, 0.3);
  }
  const works = POIS.filter((p) => p.kind === 'work' || p.kind === 'post');
  for (let n = 0; n < 90; n++) walk(pick(works), pick(works), CREW, 0.45, 0.05);

  // Tyres: two lines each, and they never quite agree.
  const wheels = (points: readonly (readonly [number, number])[], half: number, passes: number, weight: number, width = 0.17): void => {
    for (let n = 0; n < passes; n++) {
      const off = (rng.int('traffic', 0, 101) / 100 - 0.5) * 0.9;
      for (let i = 1; i < points.length; i++) {
        const [[ax, az], [bx, bz]] = [points[i - 1], points[i]];
        const l = Math.hypot(bx - ax, bz - az) || 1;
        const [nx, nz] = [-(bz - az) / l, (bx - ax) / l];
        for (const s of [-1, 1]) down.tread(ax + nx * (s * half + off), az + nz * (s * half + off), bx + nx * (s * half + off), bz + nz * (s * half + off), width, weight);
      }
    }
  };
  const { road } = PARK;
  wheels([[-62, road.west], [78, road.west]], 0.76, 9, 0.7);
  wheels([[-62, road.east], [78, road.east]], 0.76, 9, 0.7);
  for (const lane of PARK.lanes) wheels([[PARK.inX, road.west], [PARK.inX, lane], [PARK.outX, lane], [PARK.outX, road.west]], 0.76, 8, 0.7);
  for (const b of PARKING) if (rng.int('traffic', 0, 10) < 7) wheels([[b.x + 1.2, b.lane], [b.x, b.z - (b.z - b.lane) * 0.45], [b.x, b.z]], 0.76, 2, 0.6);
  for (const d of [1, 2, 3]) {
    const x = dockX(d);
    wheels([[78, -55], [x + 14, -55], [x + 3, -52], [x, -47], [x, STORE.z0 - 0.5]], 0.98, 5, 0.6, 0.26);
  }
  return [down.texture(), up.texture()];
}
