/** Loops, rendered once from arithmetic. A store has a sound even when nothing is happening in it. */

const TAU = Math.PI * 2;
const RATE = 24000;

/** Small fast generator: the same store hum on every machine. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fold the tail over the head, so the loop point can't be heard. */
function seamless(raw: Float32Array, fade: number): Float32Array {
  const n = raw.length - fade;
  const out = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
  }
  return out;
}
function level(data: Float32Array, rms: number): Float32Array {
  let sum = 0;
  for (const v of data) sum += v * v;
  const k = rms / Math.sqrt(sum / data.length || 1);
  for (let i = 0; i < data.length; i++) data[i] = Math.max(-1, Math.min(1, data[i] * k));
  return data;
}

function white(seconds: number, seed: number): Float32Array {
  const r = dice(seed);
  return Float32Array.from({ length: Math.round(seconds * RATE) }, () => r() * 2 - 1);
}
/** Big fans a long way up: brown noise with a little mains in it. */
function air(): Float32Array {
  const src = white(7.5, 11);
  const out = new Float32Array(src.length);
  let [a, b] = [0, 0];
  for (let i = 0; i < src.length; i++) {
    a += (src[i] - a) * 0.018;
    b += (a - b) * 0.09;
    const t = i / RATE;
    out[i] = b * 9 + 0.09 * Math.sin(TAU * 58 * t) + 0.05 * Math.sin(TAU * 116.4 * t + 1) + 0.02 * Math.sin(TAU * 174.8 * t);
  }
  return level(seamless(out, RATE), 0.16);
}

const VOWELS: readonly (readonly [number, number, number])[] = [
  [730, 1090, 2440],
  [530, 1840, 2480],
  [390, 1990, 2550],
  [570, 840, 2410],
  [440, 1020, 2240],
  [640, 1190, 2390],
];

/** Twenty people talking at once, none of them to you. */
function murmur(): Float32Array {
  const n = Math.round(10 * RATE);
  const out = new Float32Array(n);
  const r = dice(23);
  for (let v = 0; v < 20; v++) {
    const pitch = v % 2 ? 105 + r() * 50 : 175 + r() * 70;
    const loud = 0.35 + r() * 0.65;
    let i = Math.floor(r() * RATE);
    let phase = r();
    while (i < n - RATE * 0.3) {
      // A phrase, then a breath.
      const syllables = 3 + Math.floor(r() * 9);
      for (let s = 0; s < syllables && i < n - RATE * 0.3; s++) {
        const len = Math.round((0.1 + r() * 0.13) * RATE);
        const [f1, f2] = VOWELS[Math.floor(r() * VOWELS.length)];
        const bend = pitch * (1.12 - (0.24 * s) / syllables) * (0.95 + r() * 0.1);
        const [w1, w2] = [2 * Math.cos((TAU * f1) / RATE) * 0.985, 2 * Math.cos((TAU * f2) / RATE) * 0.98];
        let [a1, a2, b1, b2] = [0, 0, 0, 0];
        for (let k = 0; k < len; k++) {
          phase += bend / RATE;
          let x = 0;
          if (phase >= 1) {
            phase -= 1;
            x = 1;
          }
          const y1 = x + w1 * a1 - 0.97 * a2;
          a2 = a1;
          a1 = y1;
          const y2 = x + w2 * b1 - 0.96 * b2;
          b2 = b1;
          b1 = y2;
          out[i + k] += (y1 + y2 * 0.45) * loud * Math.sin((Math.PI * k) / len) ** 1.3;
        }
        i += Math.round(len * (0.86 + r() * 0.3));
      }
      i += Math.round((0.35 + r() * 1.9) * RATE);
    }
  }
  return level(seamless(out, Math.round(RATE * 1.2)), 0.12);
}

/** Water falling on water: hiss for the fall, bubbles for the landing. */
function water(): Float32Array {
  const src = white(6.6, 37);
  const out = new Float32Array(src.length);
  let [lo, hi] = [0, 0];
  for (let i = 0; i < src.length; i++) {
    lo += (src[i] - lo) * 0.5;
    hi += (src[i] - hi) * 0.075;
    out[i] = (lo - hi) * 0.34;
  }
  const r = dice(41);
  for (let d = 0; d < 620; d++) {
    const at = Math.floor(r() * (src.length - RATE * 0.12));
    const f = 260 + r() ** 2 * 1700;
    const len = Math.round((0.02 + r() * 0.05) * RATE);
    const a = (0.1 + r() * 0.34) * (600 / (f + 300));
    let phase = 0;
    for (let k = 0; k < len; k++) {
      phase += (f * (1 + (0.6 * k) / len)) / RATE;
      out[at + k] += Math.sin(TAU * phase) * a * Math.exp((-5 * k) / len);
    }
  }
  return level(seamless(out, Math.round(RATE * 0.6)), 0.15);
}

/** Rain on eighty metres of sheet metal. */
function rain(): Float32Array {
  const src = white(6.6, 53);
  const out = new Float32Array(src.length);
  let [a, b] = [0, 0];
  for (let i = 0; i < src.length; i++) {
    a += (src[i] - a) * 0.62;
    b += (src[i] - b) * 0.16;
    out[i] = (a - b) * 0.3;
  }
  const r = dice(59);
  for (let d = 0; d < 1500; d++) {
    const at = Math.floor(r() * (src.length - 800));
    const f = 900 + r() * 2600;
    const a2 = 0.06 + r() ** 3 * 0.42;
    for (let k = 0; k < 420; k++) out[at + k] += Math.sin((TAU * f * k) / RATE) * a2 * Math.exp(-k / 62);
  }
  return level(seamless(out, Math.round(RATE * 0.6)), 0.13);
}

/**
 * The hall itself, for the reverb: two and a bit seconds of steel, concrete and cardboard.
 * A convolver insists on the device's own sample rate, so this one waits until there is a device.
 */
export function renderHall(rate: number): AudioBuffer {
  const make = (seed: number): Float32Array => {
    const r = dice(seed);
    const n = Math.round(2.3 * rate);
    const out = new Float32Array(n);
    // The same tone at any rate.
    const k = 24000 / rate;
    let lo = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      // Highs die first.
      lo += (r() * 2 - 1 - lo) * (1 - (1 - (0.62 * Math.exp(-t * 1.5) + 0.05)) ** k);
      out[i] = lo * Math.exp(-t * 2.5) * Math.min(1, t * 60);
    }
    for (const [ms, a] of [[19, 0.5], [31, 0.42], [47, 0.34], [68, 0.26]] as const) out[Math.round(((ms + seed * 0.13) / 1000) * rate)] += a;
    return level(out, 0.05);
  };
  return wrap(rate, make(67), make(71));
}

export type Bed = 'air' | 'murmur' | 'water' | 'rain' | 'hiss';
export type Beds = Record<Bed, AudioBuffer>;

const wrap = (sampleRate: number, ...channels: Float32Array[]): AudioBuffer => {
  const b = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate });
  channels.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  return b;
};
export const renderBeds = (): Beds => ({
  air: wrap(RATE, air()),
  murmur: wrap(RATE, murmur()),
  water: wrap(RATE, water()),
  rain: wrap(RATE, rain()),
  hiss: wrap(RATE, level(white(2, 5), 0.3)),
});
export { VOWELS };
