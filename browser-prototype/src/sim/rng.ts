/**
 * Seeded randomness for the whole simulation.
 *
 * Mirrors the Java core's SimRandom: one independent stream per concern, each
 * derived from `seed ^ hash(streamName)`. Drawing from one stream never shifts
 * another, so adding a shopper decision cannot change tomorrow's truck.
 *
 * The generator is sfc32 (128-bit state). State lives in plain arrays inside
 * SimState, so it hashes and serialises with everything else.
 */
export const STREAMS = [
  'spawn',
  'shopping',
  'checkout',
  'delivery',
  'damage',
  'economy',
  'director',
  'staff',
  'night',
  'npc',
  'claims',
  'incident',
  'traffic',
  'freight',
] as const;

export type StreamName = (typeof STREAMS)[number];
type StreamState = [number, number, number, number];

/** java.lang.String#hashCode, so stream derivation matches the reference engine's scheme. */
export function javaStringHash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return h;
}

function splitmix32(state: number): [value: number, next: number] {
  const next = (state + 0x9e3779b9) | 0;
  let z = next;
  z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
  z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
  return [(z ^ (z >>> 15)) >>> 0, next];
}

export class SimRandom {
  seed: number;
  streams: Record<StreamName, StreamState>;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    const streams = {} as Record<StreamName, StreamState>;
    for (const name of STREAMS) {
      let s = (this.seed ^ javaStringHash(name)) | 0;
      const words: number[] = [];
      for (let i = 0; i < 4; i++) {
        const [value, next] = splitmix32(s);
        words.push(value);
        s = next;
      }
      streams[name] = words as StreamState;
    }
    this.streams = streams;
    for (const name of STREAMS) for (let i = 0; i < 12; i++) this.next(name);
  }

  /** Uniform in [0, 1). */
  next(stream: StreamName): number {
    const s = this.streams[stream];
    const a = s[0] | 0;
    const b = s[1] | 0;
    const c = s[2] | 0;
    const d = s[3] | 0;
    const t = (((a + b) | 0) + d) | 0;
    s[3] = (d + 1) >>> 0;
    s[0] = (b ^ (b >>> 9)) >>> 0;
    s[1] = (c + (c << 3)) >>> 0;
    s[2] = (((c << 21) | (c >>> 11)) + t) >>> 0;
    return (t >>> 0) / 4294967296;
  }

  range(stream: StreamName, lo: number, hi: number): number {
    return lo + (hi - lo) * this.next(stream);
  }

  /** Integer in [lo, hi), matching java.util.Random#nextInt(origin, bound). */
  int(stream: StreamName, lo: number, hiExclusive: number): number {
    return lo + Math.floor(this.next(stream) * (hiExclusive - lo));
  }

  chance(stream: StreamName, p: number): boolean {
    return this.next(stream) < p;
  }

  normal(stream: StreamName): number {
    const u = 1 - this.next(stream);
    const v = this.next(stream);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /** Lognormal noise with mean 1, so it never biases the quantity it multiplies. */
  logNormal(stream: StreamName, sigma: number): number {
    return Math.exp(sigma * this.normal(stream) - (sigma * sigma) / 2);
  }

  /** Index drawn in proportion to `weights`; -1 when every weight is zero. */
  weighted(stream: StreamName, weights: readonly number[]): number {
    let total = 0;
    for (const w of weights) total += w;
    if (total <= 0) return -1;
    let roll = this.next(stream) * total;
    for (let i = 0; i < weights.length; i++) {
      roll -= weights[i];
      if (roll < 0) return i;
    }
    return weights.length - 1;
  }

  pick<T>(stream: StreamName, items: readonly T[]): T {
    return items[Math.floor(this.next(stream) * items.length)];
  }
}
