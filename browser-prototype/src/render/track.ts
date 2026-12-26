/**
 * Where somebody has been, and where they are about to be. The simulation
 * moves people a minute at a time; this keeps the whole line they walked, corner
 * by corner, so a figure can be anywhere along it, a trolley a little further on
 * and a companion a little further back.
 */
import { BY_LIFT } from '../sim/nav.ts';
import type { Walker } from '../sim/types.ts';

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** How much of the past to remember, in metres. */
const MEMORY = 7;
const near: Spot = { x: 0, y: 0, z: 0 };

export class Track {
  /** x, y, z and metres from the start, four numbers a point. */
  private readonly p: number[] = [];
  private tick = -1;
  /** Where last minute ended and where this one does, in metres along the line. */
  from = 0;
  to = 0;

  private push(x: number, y: number, z: number): void {
    const { p } = this;
    const n = p.length;
    if (n === 0) {
      p.push(x, y, z, 0);
      return;
    }
    const d = Math.hypot(x - p[n - 4], z - p[n - 2]);
    // Going up in a lift gets you nowhere, as the crow walks.
    if (d < 1e-4) p[n - 3] = y;
    else p.push(x, y, z, p[n - 1] + d);
  }

  private begin(w: Walker): void {
    this.p.length = 0;
    this.push(w.px, w.py, w.pz);
    this.from = 0;
  }

  /** Take in whatever happened since the last look. False when they are suddenly somewhere else entirely. */
  follow(w: Walker, tick: number): boolean {
    if (tick === this.tick) return true;
    const { p } = this;
    const missed = tick - this.tick - 1;
    this.tick = tick;
    let same = true;
    const n = p.length;
    if (n === 0) this.begin(w);
    else {
      const jump = Math.hypot(w.px - p[n - 4], w.pz - p[n - 2]);
      if (jump > 0.03 && (missed <= 0 || jump > 3 + missed * 4 || Math.abs(w.py - p[n - 3]) > 2.5)) {
        this.begin(w);
        same = false;
      } else this.push(w.px, w.py, w.pz);
      this.from = p[p.length - 1];
    }
    for (let i = 0; i < w.trail.length; i += 3) this.push(w.trail[i], w.trail[i + 1], w.trail[i + 2]);
    this.push(w.x, w.y, w.z);
    this.to = p[p.length - 1];
    let old = 0;
    while (old + 8 < p.length && p[old + 7] < this.from - MEMORY) old += 4;
    if (old > 0) p.splice(0, old);
    return same;
  }

  /** The point `s` metres along. Past the end it follows the plan; returns how far short of `s` the plan stops. */
  at(s: number, out: Spot, w: Walker | null): number {
    const { p } = this;
    const n = p.length;
    // Somebody who has not taken a step yet has only ever been here.
    if (s >= p[n - 1] || n < 8) {
      let left = s - p[n - 1];
      let [x, y, z] = [p[n - 4], p[n - 3], p[n - 2]];
      if (w) {
        for (let i = w.at; i < w.path.length && left > 0; i += 4) {
          if (w.path[i + 3] === BY_LIFT) break;
          const [nx, ny, nz] = [w.path[i], w.path[i + 1], w.path[i + 2]];
          const d = Math.hypot(nx - x, nz - z);
          if (d >= left) {
            const t = left / d;
            x += (nx - x) * t;
            y += (ny - y) * t;
            z += (nz - z) * t;
            left = 0;
            break;
          }
          left -= d;
          [x, y, z] = [nx, ny, nz];
        }
      }
      out.x = x;
      out.y = y;
      out.z = z;
      return left;
    }
    let i = n - 8;
    while (i > 0 && p[i + 3] > s) i -= 4;
    const [a, b] = [p[i + 3], p[i + 7]];
    const t = b > a ? Math.max(0, Math.min(1, (s - a) / (b - a))) : 1;
    out.x = p[i] + (p[i + 4] - p[i]) * t;
    out.y = p[i + 1] + (p[i + 5] - p[i + 1]) * t;
    out.z = p[i + 2] + (p[i + 6] - p[i + 2]) * t;
    return 0;
  }

  /** The same with its corners rubbed off: nobody turns on a sixpence except in a drill hall. */
  round(s: number, r: number, out: Spot, w: Walker | null): number {
    const short = this.at(s, out, w);
    let { x, y, z } = out;
    this.at(s - r, near, w);
    x = x * 0.5 + near.x * 0.25;
    y = y * 0.5 + near.y * 0.25;
    z = z * 0.5 + near.z * 0.25;
    this.at(s + r, near, w);
    out.x = x + near.x * 0.25;
    out.y = y + near.y * 0.25;
    out.z = z + near.z * 0.25;
    return short;
  }

  /** Metres of plan left beyond this minute, up to `most`. */
  ahead(w: Walker, most: number): number {
    const { p } = this;
    let [x, z, sum] = [p[p.length - 4], p[p.length - 2], 0];
    for (let i = w.at; i < w.path.length && sum < most; i += 4) {
      if (w.path[i + 3] === BY_LIFT) break;
      sum += Math.hypot(w.path[i] - x, w.path[i + 2] - z);
      [x, z] = [w.path[i], w.path[i + 2]];
    }
    return Math.min(most, sum);
  }
}
