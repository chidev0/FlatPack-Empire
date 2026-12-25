/** The desk: buses, instruments and voices. Works the same live or rendered offline. */
import { type Bed, type Beds, renderHall, VOWELS } from './beds.ts';

export type Foley = 'tap' | 'open' | 'close' | 'good' | 'deny' | 'stamp' | 'undo' | 'send' | 'tick' | 'lift' | 'drop' | 'paper' | 'whoosh';

export interface Voice {
  pitch: number;
  /** Bigger throat below 1, smaller above. */
  size: number;
  pace: number;
}

interface Tone {
  type?: OscillatorType;
  f: number;
  to?: number;
  a: number;
  attack?: number;
  decay: number;
  at?: number;
}
interface Puff {
  f: number;
  to?: number;
  q?: number;
  a: number;
  attack?: number;
  decay: number;
  at?: number;
  kind?: BiquadFilterType;
}

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

export class Mixer {
  readonly ctx: BaseAudioContext;
  readonly master: GainNode;
  /** The last thing before the speakers. */
  readonly limit: DynamicsCompressorNode;
  /** The store, which goes behind glass when you look at the tablet. */
  readonly world: GainNode;
  readonly glass: BiquadFilterNode;
  readonly room: GainNode;
  /** The interface: dry, close, quiet. */
  readonly near: GainNode;
  readonly speech: GainNode;
  readonly music: GainNode;
  private readonly beds: Beds;
  readonly bed = {} as Record<Exclude<Bed, 'hiss'>, { gain: GainNode; filter: BiquadFilterNode; at: PannerNode | null }>;
  readonly drone: { gain: GainNode; at: PannerNode; motors: OscillatorNode[] };
  readonly piano: { gain: GainNode; at: PannerNode; tone: BiquadFilterNode };

  constructor(ctx: BaseAudioContext, beds: Beds) {
    this.ctx = ctx;
    this.beds = beds;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -14;
    limit.knee.value = 10;
    limit.ratio.value = 5;
    limit.attack.value = 0.004;
    limit.release.value = 0.2;
    limit.connect(ctx.destination);
    this.limit = limit;
    this.master = this.gain(1, limit);
    this.glass = ctx.createBiquadFilter();
    this.glass.type = 'lowpass';
    this.glass.frequency.value = 18000;
    this.glass.connect(this.master);
    this.world = this.gain(1, this.glass);
    this.near = this.gain(1.5, this.master);
    this.speech = this.gain(1.35, this.master);
    const verb = ctx.createConvolver();
    verb.buffer = renderHall(ctx.sampleRate);
    verb.connect(this.gain(0.9, this.world));
    this.room = this.gain(1, verb);
    this.music = this.gain(1, this.world);

    const loop = (name: Exclude<Bed, 'hiss'>, type: BiquadFilterType, f: number, spot: PannerNode | null, wet: number): void => {
      const src = ctx.createBufferSource();
      src.buffer = beds[name];
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = f;
      const gain = this.gain(0, spot ?? this.world);
      if (spot) spot.connect(this.world);
      if (wet > 0) gain.connect(this.gain(wet, this.room));
      src.connect(filter).connect(gain);
      src.start(0, name.length * 0.37);
      this.bed[name] = { gain, filter, at: spot };
    };
    loop('air', 'lowpass', 420, null, 0);
    loop('murmur', 'lowpass', 1500, null, 0.25);
    loop('water', 'lowpass', 7000, this.spot(2.2, 1.25), 0.16);
    loop('rain', 'highpass', 500, null, 0.1);

    // Four rotors, never quite in tune with each other.
    const at = this.spot(2.6, 1.5);
    at.connect(this.world);
    const gain = this.gain(0, at);
    const body = ctx.createBiquadFilter();
    body.type = 'bandpass';
    body.frequency.value = 620;
    body.Q.value = 0.7;
    body.connect(gain);
    const motors = [171, 173.6, 178.1, 344].map((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 3 ? 'square' : 'sawtooth';
      o.frequency.value = f;
      o.connect(this.gain(i === 3 ? 0.05 : 0.16, body));
      o.start();
      return o;
    });
    this.drone = { gain, at, motors };

    // Ceiling speakers: no bass, no top, and always a little too far away.
    const tone = ctx.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = 900;
    tone.Q.value = 0.45;
    const speakers = this.spot(7, 1.1);
    speakers.connect(this.music);
    const keys = this.gain(1, tone);
    const level = this.gain(0.5, speakers);
    tone.connect(level);
    level.connect(this.gain(0.35, this.room));
    this.piano = { gain: keys, at: speakers, tone };
  }

  gain(value: number, to?: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = value;
    if (to) g.connect(to);
    return g;
  }
  spot(reference: number, falloff: number): PannerNode {
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'exponential';
    p.refDistance = reference;
    p.rolloffFactor = falloff;
    return p;
  }
  place(p: PannerNode, x: number, y: number, z: number): void {
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
  }
  hear(x: number, y: number, z: number, yaw: number): void {
    const l = this.ctx.listener;
    const now = this.ctx.currentTime;
    const set = (p: AudioParam | undefined, v: number): void => void p?.setTargetAtTime(v, now, 0.03);
    if (!l.positionX) return;
    set(l.positionX, x);
    set(l.positionY, y);
    set(l.positionZ, z);
    set(l.forwardX, Math.sin(yaw));
    set(l.forwardZ, Math.cos(yaw));
    set(l.forwardY, 0);
  }

  // ------------------------------------------------------------ instruments

  tone(to: AudioNode, o: Tone): void {
    const t = this.ctx.currentTime + (o.at ?? 0);
    const osc = this.ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.decay);
    const g = this.gain(0, to);
    const attack = o.attack ?? 0.003;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.a, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + o.decay);
    osc.connect(g);
    osc.start(t);
    osc.stop(t + attack + o.decay + 0.02);
  }
  puff(to: AudioNode, o: Puff): void {
    const t = this.ctx.currentTime + (o.at ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.beds.hiss;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = o.kind ?? 'bandpass';
    f.frequency.setValueAtTime(o.f, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.decay);
    f.Q.value = o.q ?? 0.8;
    const g = this.gain(0, to);
    const attack = o.attack ?? 0.002;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.a, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + o.decay);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 1.6);
    src.stop(t + attack + o.decay + 0.02);
  }
  /** Somewhere to put a sound that happens once, at a place. */
  there(x: number, y: number, z: number, reference = 2, wet = 0.3): GainNode {
    const p = this.spot(reference, 1.2);
    this.place(p, x, y, z);
    p.connect(this.world);
    const bus = this.gain(1, p);
    if (wet > 0) bus.connect(this.gain(wet, this.room));
    setTimeout(() => {
      p.disconnect();
      bus.disconnect();
    }, 4000);
    return bus;
  }

  /** An electric piano with the lid shut. */
  key(midi: number, a: number, long: number, at = 0): void {
    const t = this.ctx.currentTime + at;
    const f = hz(midi);
    const car = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const tine = this.ctx.createOscillator();
    car.frequency.value = f;
    mod.frequency.value = f;
    tine.frequency.value = f * 7.02;
    const depth = this.gain(0);
    depth.gain.setValueAtTime(f * 1.5 * (0.5 + a), t);
    depth.gain.exponentialRampToValueAtTime(f * 0.12, t + long * 0.7);
    mod.connect(depth).connect(car.frequency);
    const env = this.gain(0, this.piano.gain);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(a, t + 0.008);
    env.gain.exponentialRampToValueAtTime(a * 0.32, t + long * 0.4);
    env.gain.exponentialRampToValueAtTime(0.0001, t + long);
    const spark = this.gain(0, env);
    spark.gain.setValueAtTime(0.2, t);
    spark.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    car.connect(env);
    tine.connect(spark);
    for (const o of [car, mod, tine]) {
      o.start(t);
      o.stop(t + long + 0.05);
    }
  }

  /** Three notes over the ceiling speakers, then everyone looks up. */
  chime(low = false): void {
    const bus = this.gain(0.85, this.world);
    bus.connect(this.gain(0.9, this.room));
    const notes = low ? [67, 62] : [67, 71, 74];
    notes.forEach((n, i) => {
      const at = i * 0.34;
      this.tone(bus, { f: hz(n), a: 0.13, decay: 1.5, at, attack: 0.006 });
      this.tone(bus, { f: hz(n) * 2.76, a: 0.03, decay: 0.5, at });
      this.tone(bus, { f: hz(n) * 5.4, a: 0.012, decay: 0.16, at });
    });
  }

  // ------------------------------------------------------------ voices

  /**
   * People talk in shapes, not words; the words are in the caption.
   * Pitch falls at a full stop and rises at a question.
   */
  speak(words: string, who: Voice, how: 'radio' | 'here' | 'margo', seconds: number, to: AudioNode): number {
    const { ctx } = this;
    const start = ctx.currentTime + 0.04;
    const parts = words.toLowerCase().match(/[aeiouyåäö]+|[.?!,…—]|[stkpfcxzgh]+/g) ?? [];
    const beats = parts.filter((p) => /[aeiouy]/.test(p)).length;
    const room = Math.min(seconds * 0.66, beats * 0.15) / Math.max(1, beats);
    const beat = Math.max(0.085, Math.min(0.17, room)) / who.pace;

    const out = this.gain(how === 'here' ? 1.5 : 0.42);
    if (how === 'here') out.connect(to);
    else {
      const low = ctx.createBiquadFilter();
      low.type = 'highpass';
      low.frequency.value = how === 'radio' ? 520 : 300;
      const high = ctx.createBiquadFilter();
      high.type = 'lowpass';
      high.frequency.value = how === 'radio' ? 2500 : 3600;
      const drive = ctx.createWaveShaper();
      drive.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * (how === 'radio' ? 3.4 : 1.4)));
      out.connect(low).connect(drive).connect(high).connect(this.gain(0.6, to));
    }

    const cords = ctx.createOscillator();
    cords.type = how === 'margo' ? 'square' : 'sawtooth';
    const mouth = this.gain(0);
    const throat = [0, 1, 2].map((i) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = [5, 8, 9][i];
      mouth.connect(f).connect(this.gain([1, 0.62, 0.22][i], out));
      return f;
    });
    cords.connect(mouth);
    let t = start;
    let n = 0;
    const asks = /\?\s*$/.test(words);
    for (const p of parts) {
      if (/^[.?!…—]/.test(p)) {
        t += beat * 2.1;
        continue;
      }
      if (p === ',') {
        t += beat * 1.1;
        continue;
      }
      if (!/[aeiouy]/.test(p)) {
        const s = /[sfxz]/.test(p);
        this.puff(out, { f: s ? 4200 : 1900, q: 1.1, a: s ? 0.05 : 0.09, decay: s ? 0.05 : 0.02, at: t - ctx.currentTime });
        t += s ? 0.028 : 0.012;
        continue;
      }
      const v = VOWELS[(p.charCodeAt(0) * 7 + n) % VOWELS.length];
      const long = beat * (p.length > 1 ? 1.35 : 1);
      const along = n / Math.max(1, beats - 1);
      const lilt = 1.1 - 0.22 * along + 0.07 * Math.sin(n * 2.4) + (asks && along > 0.8 ? 0.4 * (along - 0.8) * 5 : 0);
      const f = who.pitch * (how === 'margo' ? 2 ** (Math.round(lilt * 5) / 12) * 0.78 : lilt);
      cords.frequency.setTargetAtTime(f, t, how === 'margo' ? 0.001 : 0.022);
      throat.forEach((x, i) => x.frequency.setTargetAtTime(v[i] * who.size, t, 0.018));
      mouth.gain.setTargetAtTime(0.5, t, 0.012);
      mouth.gain.setTargetAtTime(0.0001, t + long * 0.66, 0.022);
      t += long;
      n++;
    }
    cords.start(start);
    cords.stop(t + 0.25);
    if (how === 'radio') {
      // The squelch, before and after.
      this.puff(to, { f: 1700, q: 0.6, a: 0.1, decay: 0.05 });
      this.puff(to, { f: 1500, q: 0.6, a: 0.14, decay: 0.09, at: t - ctx.currentTime + 0.08 });
    }
    return t - start;
  }

  // ------------------------------------------------------------ the interface

  ui(kind: Foley): void {
    const o = this.near;
    switch (kind) {
      case 'tap':
        this.puff(o, { f: 2400, a: 0.1, decay: 0.02 });
        this.tone(o, { f: 330, to: 240, a: 0.08, decay: 0.05 });
        break;
      case 'tick':
        this.puff(o, { f: 3600, a: 0.055, decay: 0.012, q: 2 });
        break;
      case 'open':
        this.tone(o, { type: 'triangle', f: hz(76), a: 0.05, decay: 0.12 });
        this.tone(o, { type: 'triangle', f: hz(81), a: 0.05, decay: 0.2, at: 0.055 });
        this.puff(o, { f: 900, to: 2600, a: 0.03, attack: 0.05, decay: 0.12 });
        break;
      case 'close':
        this.tone(o, { type: 'triangle', f: hz(79), a: 0.04, decay: 0.1 });
        this.tone(o, { type: 'triangle', f: hz(74), a: 0.04, decay: 0.15, at: 0.05 });
        break;
      case 'good':
        this.tone(o, { f: hz(81), a: 0.07, decay: 0.28 });
        this.tone(o, { f: hz(86), a: 0.07, decay: 0.5, at: 0.075 });
        this.tone(o, { f: hz(98), a: 0.012, decay: 0.2, at: 0.075 });
        break;
      case 'deny':
        this.tone(o, { type: 'triangle', f: 196, to: 180, a: 0.13, decay: 0.12 });
        this.tone(o, { type: 'triangle', f: 156, to: 140, a: 0.14, decay: 0.24, at: 0.12 });
        break;
      case 'stamp':
        this.tone(o, { f: 128, to: 52, a: 0.3, decay: 0.2, at: 0.02 });
        this.puff(o, { f: 900, a: 0.28, decay: 0.05, at: 0.02, q: 0.5 });
        this.puff(o, { f: 3800, a: 0.05, decay: 0.16, at: 0.06, q: 0.5 });
        break;
      case 'undo':
        this.puff(o, { f: 3200, to: 500, a: 0.09, attack: 0.02, decay: 0.2 });
        this.tone(o, { type: 'triangle', f: hz(81), to: hz(69), a: 0.06, decay: 0.2 });
        break;
      case 'send':
        this.puff(o, { f: 1800, q: 0.7, a: 0.12, decay: 0.05 });
        this.tone(o, { type: 'square', f: 1150, a: 0.018, decay: 0.05, at: 0.05 });
        break;
      case 'lift':
        for (let i = 0; i < 5; i++) this.puff(o, { f: 520 + i * 70, q: 2.4, a: 0.1, attack: 0.012, decay: 0.045, at: i * 0.045 });
        break;
      case 'drop':
        this.tone(o, { f: 150, to: 82, a: 0.22, decay: 0.14 });
        this.tone(o, { f: 311, to: 240, a: 0.1, decay: 0.07 });
        this.puff(o, { f: 1200, a: 0.12, decay: 0.03 });
        break;
      case 'paper':
        for (let i = 0; i < 7; i++) this.puff(o, { f: 2600 + Math.random() * 3200, q: 0.9, a: 0.03 + Math.random() * 0.07, attack: 0.008, decay: 0.02 + Math.random() * 0.05, at: i * 0.03 + Math.random() * 0.02 });
        break;
      case 'whoosh':
        this.puff(o, { f: 180, to: 1500, q: 0.7, a: 0.2, attack: 0.34, decay: 0.75 });
        this.puff(o, { f: 2400, to: 400, q: 0.5, a: 0.04, attack: 0.5, decay: 0.6, at: 0.1 });
        break;
    }
  }
}
