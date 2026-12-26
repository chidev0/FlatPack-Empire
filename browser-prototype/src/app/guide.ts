/**
 * "Show me the way." Nobody is teleported anywhere in this building, so when
 * the tablet says something needs you, it paints a line to follow and leaves
 * the walking to you. Upstairs, downstairs, and through the staff door.
 */
import type { Level } from '../sim/layout.ts';
import { CREW, layPath, routeFrom } from '../sim/nav.ts';
import { POIS, type Poi } from '../sim/pois.ts';

/** Close enough to stop pointing. */
const THERE = 3.2;
const AGAIN = 0.4;

export class Guide {
  readonly to: Poi;
  readonly label: string;
  /** x, y, z, how: from the player's feet to the place. */
  path: number[] = [];
  private wait = 0;
  private readonly at: { x: number; z: number };

  constructor(x: number, z: number, level: Level, label: string) {
    this.at = { x, z };
    this.label = label;
    // Any place somebody can stand will do, as long as it is on the right floor.
    this.to = POIS.reduce((a, b) => (cost(b, x, z, level) < cost(a, x, z, level) ? b : a));
  }

  /** Metres still to go. */
  get left(): number {
    let [n, x, z] = [0, this.path[0] ?? 0, this.path[2] ?? 0];
    for (let i = 4; i < this.path.length; i += 4) {
      n += Math.hypot(this.path[i] - x, this.path[i + 2] - z);
      [x, z] = [this.path[i], this.path[i + 2]];
    }
    return n;
  }

  /** Follow the player's feet. True once they have arrived, or there is no way to go. */
  update(x: number, y: number, z: number, level: Level, dt: number): boolean {
    if (level === this.to.level && Math.min(Math.hypot(this.at.x - x, this.at.z - z), Math.hypot(this.to.x - x, this.to.z - z)) < THERE) return true;
    this.wait -= dt;
    if (this.wait > 0) {
      [this.path[0], this.path[1], this.path[2]] = [x, y, z];
      return false;
    }
    this.wait = AGAIN;
    const route = routeFrom(level, x, z, this.to, CREW);
    if (!route) return true;
    this.path = [x, y, z, 0, ...layPath(route, 0)];
    return false;
  }
}

const cost = (p: Poi, x: number, z: number, level: Level): number => Math.hypot(p.x - x, p.z - z) + (p.level === level ? 0 : 1000) + (p.kind === 'car' || p.kind === 'seat' ? 2 : 0);
