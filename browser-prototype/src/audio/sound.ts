/** Listens to the store on the player's behalf. Everything is synthesised; there are no recordings. */
import type { Game } from '../app/game.ts';
import type { Caption } from '../app/session.ts';
import { LEAK, POOL, poolRadius } from '../sim/incidents.ts';
import { DECKS } from '../sim/furniture.ts';
import { DOORS, inRect, LANE, laneX } from '../sim/layout.ts';
import { shoppersInside } from '../sim/shoppers.ts';
import { minuteOfDay } from '../sim/time.ts';
import type { SimState } from '../sim/types.ts';
import { type Beds, renderBeds } from './beds.ts';
import { type Foley, Mixer, type Voice } from './mixer.ts';

export type { Foley };

const VOICES: Record<string, Voice> = {
  kovacs: { pitch: 92, size: 0.9, pace: 0.94 },
  dana: { pitch: 184, size: 1.08, pace: 1.02 },
  soren: { pitch: 122, size: 0.97, pace: 1.06 },
  priya: { pitch: 201, size: 1.1, pace: 1.12 },
  linus: { pitch: 136, size: 0.99, pace: 1.08 },
  bram: { pitch: 84, size: 0.87, pace: 0.9 },
  maren: { pitch: 190, size: 1.06, pace: 0.96 },
  tove: { pitch: 208, size: 1.12, pace: 1.04 },
  idris: { pitch: 106, size: 0.92, pace: 1 },
  hana: { pitch: 218, size: 1.13, pace: 1.1 },
  yusuf: { pitch: 114, size: 0.94, pace: 1.04 },
  oskar: { pitch: 100, size: 0.92, pace: 0.92 },
};
const voiceOf = (id: string): Voice => {
  const known = VOICES[id];
  if (known) return known;
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  const high = h % 2 === 0;
  return { pitch: (high ? 172 : 96) + (h % 47), size: (high ? 1.04 : 0.9) + (h % 11) / 110, pace: 0.95 + (h % 7) / 40 };
};

/** Eight bars that never quite resolve, for people deciding between two lamps. */
const DAY = [[50, 57, 61, 64, 66], [47, 57, 62, 66, 69], [43, 59, 62, 66, 69], [45, 55, 59, 62, 66], [42, 57, 61, 64, 69], [43, 57, 59, 62, 66], [40, 55, 59, 62, 66], [45, 55, 57, 62, 64]];
const NIGHT = [[38, 53, 57, 60, 64], [46, 53, 57, 62, 64], [43, 53, 58, 62, 65], [45, 55, 58, 61, 64]];

export class Sound {
  on = true;
  level = 0.8;
  private mixer: Mixer | null = null;
  private live: AudioContext | null = null;
  private beds: Beds | null = null;
  private game: Game | null = null;
  private steps = 0;
  private readonly scans = new Map<number, number>();
  private readonly trucks = new Map<number, string>();
  private pallets = 0;
  private bar = 0;
  private nextBar = 0;
  private drip = 0;
  private creak = 0;
  private closedZones = 0;
  private hush = 0;
  private duck = 0;
  private said = '';
  private motor = 0;

  bind(game: Game): void {
    this.game = game;
    const { session } = game;
    session.on('caption', (c) => this.caption(c));
    session.on('margo', () => this.margo());
    session.on('closed', () => this.mixer?.chime(true));
    session.on('reset', () => this.sync());
    // Rendering the loops takes a moment, so it happens while the page is still being drawn.
    try {
      this.beds = renderBeds();
    } catch {
      this.beds = null;
    }
  }

  /** Browsers only allow sound after a click or a key press. */
  start(): void {
    if (this.live) {
      if (this.live.state === 'suspended') void this.live.resume();
      return;
    }
    if (!this.beds || typeof AudioContext === 'undefined') return;
    this.live = new AudioContext({ latencyHint: 'interactive' });
    this.mixer = new Mixer(this.live, this.beds);
    this.mixer.master.gain.value = 0;
    this.sync();
    this.apply(1.2);
  }
  private sync(): void {
    const s = this.game?.session.state;
    if (!s) return;
    this.scans.clear();
    this.trucks.clear();
    for (const t of s.trucks) this.trucks.set(t.id, t.status);
    this.pallets = s.trucks.reduce((a, t) => a + t.cargo.size(), 0);
    this.closedZones = Object.keys(s.closed).length;
    this.steps = this.game?.rig.steps ?? 0;
  }
  private apply(glide = 0.08): void {
    if (!this.mixer || !this.live) return;
    this.mixer.master.gain.setTargetAtTime(this.on ? this.level ** 1.6 * 1.75 : 0, this.live.currentTime, glide);
  }
  setOn(on: boolean): void {
    this.on = on;
    this.start();
    this.apply();
  }
  setLevel(level: number): void {
    this.level = level;
    this.apply();
  }
  ui(kind: Foley): void {
    if (this.on) this.mixer?.ui(kind);
  }

  // ------------------------------------------------------------ people

  private caption(c: Caption): void {
    const { mixer, game } = this;
    if (!mixer || !game || !this.on) return;
    const f = game.world.crowd.figures.get(c.who);
    const close = f !== undefined && Math.hypot(f.x - game.rig.x, f.z - game.rig.z) < 9 && game.rig.mode === 'floor';
    const byRadio = c.kind === 'radio' || !close;
    if (byRadio) mixer.speak(c.text, voiceOf(c.who), 'radio', c.seconds, mixer.speech);
    else mixer.speak(c.text, voiceOf(c.who), 'here', c.seconds, mixer.there(f.x, 1.6, f.z, 1.6, 0.22));
  }
  /** Her line changes often; she only opens her mouth when it is a new kind of thing to say. */
  private margo(): void {
    const { mixer, game } = this;
    if (!mixer || !game || !this.on) return;
    const { margo, state } = game.session;
    if (!margo.text || margo.key === this.said) return;
    this.said = margo.key;
    // Never over a person.
    if (game.session.speaking) return;
    const glitched = state.margo === 'GLITCHED';
    [81, 88].forEach((n, i) => mixer.tone(mixer.near, { type: 'triangle', f: 440 * 2 ** ((n + (glitched && i ? -1 : 0) - 69) / 12), a: 0.035, decay: 0.16, at: i * 0.07 }));
    mixer.speak(margo.text.slice(0, 60), { pitch: { GLITCHED: 208, CORPORATE: 196, CREW_PATCHED: 220 }[state.margo], size: 1.16, pace: glitched ? 1.3 : 1.15 }, 'margo', 2.2, mixer.gain(0.85, mixer.speech));
  }

  // ------------------------------------------------------------ every frame

  frame(dt: number): void {
    const { mixer, live, game } = this;
    if (!mixer || !live || !game || live.state !== 'running') return;
    const { session, rig } = game;
    const s = session.state;
    const now = live.currentTime;
    const set = (p: AudioParam, v: number, glide = 0.35): void => void p.setTargetAtTime(v, now, glide);

    // On the tablet you hear the store through a floor.
    const { lift } = rig;
    mixer.hear(rig.x * (1 - lift) + lift * 0, 1.62 + lift * 9, rig.z * (1 - lift) + lift * 4, rig.yaw);
    set(mixer.glass.frequency, 18000 * 0.085 ** lift, 0.12);
    this.hush += ((session.now < session.quietUntil ? 1 : 0) - this.hush) * (1 - Math.exp(-dt * (session.now < session.quietUntil ? 7 : 1.1)));
    // The room steps back when somebody speaks, and stops when Dana does.
    this.duck += ((session.speaking ? 1 : 0) - this.duck) * (1 - Math.exp(-dt * (session.speaking ? 9 : 2.2)));
    const quiet = (1 - this.hush * 0.82) * (1 - this.duck * 0.45);
    set(mixer.world.gain, (session.paused ? 0.22 : 1) * (1 - lift * 0.42) * quiet, 0.1);

    const inside = shoppersInside(s);
    const m = minuteOfDay(s.tick);
    const lights = m > 200 && m < 1090;
    const { rain } = game.mood;
    const door = Math.max(0, 1 - Math.hypot(rig.x, rig.z - 31) / 14, ...DOORS.dock.map((d, i) => (s.docksOpen[(i + 1) as 1 | 2 | 3] ? 1 - Math.hypot(rig.x - d.x, rig.z - 31) / 12 : 0)), rig.z > 32.5 ? 1 : 0);
    set(mixer.bed.air.gain.gain, lights ? 0.07 : 0.045);
    set(mixer.bed.murmur.gain.gain, Math.min(1, inside / 130) ** 0.8 * 0.09);
    set(mixer.bed.rain.gain.gain, rain * (0.025 + door * 0.18));
    set(mixer.bed.rain.filter.frequency, 420 + (1 - door) * 900);

    const f = s.flood;
    const flowing = f !== null && !f.resolvedAt && !f.isolated;
    if (mixer.bed.water.at) mixer.place(mixer.bed.water.at, LEAK.x, 1.4, LEAK.z);
    set(mixer.bed.water.gain.gain, flowing ? 0.66 : 0, flowing ? 0.3 : 0.9);
    if (f && !f.resolvedAt && f.isolated && !session.paused) {
      this.drip -= dt;
      if (this.drip <= 0) {
        this.drip = 0.35 + Math.random() * 1.5;
        const to = mixer.there(LEAK.x + Math.random() - 0.5, 0.3, LEAK.z + Math.random() - 0.5, 1.8, 0.7);
        mixer.tone(to, { f: 620 + Math.random() * 500, to: 1500 + Math.random() * 500, a: 0.11, decay: 0.06 });
      }
    }

    const d = s.drones;
    if (d) {
      const at = DOORS.dock[d.dock - 1];
      mixer.place(mixer.drone.at, at.x + Math.sin(game.time * 0.5) * 2.4, 3.4, 35 + Math.cos(game.time * 0.37) * 2);
      this.motor = game.time;
      mixer.drone.motors.forEach((o, i) => set(o.frequency, [171, 173.6, 178.1, 344][i] * (1 + 0.035 * Math.sin(this.motor * (0.9 + i * 0.23))), 0.1));
    }
    set(mixer.drone.gain.gain, d ? 1.5 : 0, 0.8);

    this.walking(mixer, s);
    this.work(mixer, s);
    this.tune(mixer, s, now, lights);

    const h = game.holding;
    this.creak -= dt;
    if (h && h.target.kind === 'valve' && this.creak <= 0) {
      this.creak = 0.16 + Math.random() * 0.1;
      const p = 240 + h.share * 260;
      mixer.tone(mixer.near, { type: 'sawtooth', f: p, to: p * 1.22, a: 0.025, attack: 0.03, decay: 0.1 });
      mixer.puff(mixer.near, { f: 1500, q: 3, a: 0.03, decay: 0.05 });
    } else if (h && this.creak <= 0) {
      this.creak = 0.3;
      mixer.puff(mixer.near, { f: 700, to: 1500, q: 0.8, a: 0.09, attack: 0.09, decay: 0.14 });
    }
  }

  private walking(mixer: Mixer, s: SimState): void {
    const { rig } = this.game as Game;
    if (rig.steps === this.steps) return;
    this.steps = rig.steps;
    const foot = rig.steps % 2 ? 1 : 0.86;
    const wet = rig.level === 0 && s.flood && !s.flood.resolvedAt && Math.hypot(rig.x - POOL.x, rig.z - POOL.z) < poolRadius(s.flood.level);
    const wood = DECKS.some((d) => d.level === rig.level && inRect(d, rig.x, rig.z));
    const loud = Math.min(1, 0.5 + rig.speed * 0.12);
    if (wet) {
      mixer.puff(mixer.near, { f: 900, to: 2600, q: 0.6, a: 0.3 * loud, attack: 0.012, decay: 0.13 });
      mixer.tone(mixer.near, { f: 340 * foot, to: 760, a: 0.05, decay: 0.07, at: 0.05 });
    } else if (wood) {
      mixer.tone(mixer.near, { f: 142 * foot, to: 96, a: 0.1 * loud, decay: 0.07 });
      mixer.puff(mixer.near, { f: 640, a: 0.05 * loud, decay: 0.03 });
    } else {
      mixer.puff(mixer.near, { f: 380 * foot, q: 0.7, a: 0.4 * loud, decay: 0.045 });
      mixer.puff(mixer.near, { f: 2100, q: 0.8, a: 0.08 * loud, decay: 0.03, at: 0.012 });
    }
  }

  /** The sounds of other people doing their jobs. */
  private work(mixer: Mixer, s: SimState): void {
    for (const lane of s.lanes) {
      const n = lane.served * 100 + (lane.current?.scanned ?? 0);
      const before = this.scans.get(lane.id);
      this.scans.set(lane.id, n);
      if (before === undefined || n === before || !lane.open) continue;
      const to = mixer.there(laneX(lane.id), 1.1, (LANE.counterZ0 + LANE.counterZ1) / 2, 2.4, 0.4);
      mixer.tone(to, { type: 'square', f: 1244 + lane.id * 7, a: 0.05, decay: 0.07 });
      if (lane.faultUntil > s.tick) mixer.tone(to, { type: 'square', f: 420, a: 0.05, decay: 0.12, at: 0.16 });
    }
    let left = 0;
    for (const t of s.trucks) {
      left += t.cargo.size();
      const was = this.trucks.get(t.id);
      if (was === t.status) continue;
      this.trucks.set(t.id, t.status);
      if (was === undefined || (t.status !== 'DOCKED' && t.status !== 'DEPARTED')) continue;
      const to = mixer.there(DOORS.dock[t.dock - 1].x, 2, -36, 6, 0.5);
      if (t.status === 'DOCKED') for (let i = 0; i < 4; i++) mixer.tone(to, { type: 'square', f: 1010, a: 0.05, attack: 0.02, decay: 0.32, at: i * 0.72 });
    }
    if (left < this.pallets) {
      const truck = s.trucks.find((t) => t.status === 'DOCKED' || t.status === 'EMPTY');
      const to = mixer.there(DOORS.dock[(truck?.dock ?? 2) - 1].x, 0.5, -31, 3.4, 0.7);
      mixer.tone(to, { f: 92, to: 48, a: 0.5, decay: 0.2 });
      mixer.puff(to, { f: 520, a: 0.16, decay: 0.07 });
    }
    this.pallets = left;
    const shut = Object.keys(s.closed).length;
    if (shut > this.closedZones) mixer.chime();
    this.closedZones = shut;
  }

  /** Store music, one bar at a time. */
  private tune(mixer: Mixer, s: SimState, now: number, lights: boolean): void {
    const night = s.night.open;
    mixer.place(mixer.piano.at, night ? -10 : -16, 3.4, 7);
    mixer.music.gain.setTargetAtTime(lights || night ? 1 : 0, now, 1.5);
    if (now < this.nextBar - 0.3) return;
    if (this.nextBar < now) this.nextBar = now + 0.1;
    const chords = night ? NIGHT : DAY;
    const chord = chords[this.bar++ % chords.length];
    const beat = night ? 1.05 : 0.82;
    const at = this.nextBar - now;
    const soft = 0.12 + Math.random() * 0.03;
    mixer.key(chord[0], soft * 1.1, beat * 3.6, at);
    chord.slice(1).forEach((n, i) => mixer.key(n, soft * 0.72, beat * 3.2, at + 0.02 + i * 0.016 + (Math.random() < 0.3 ? beat : 0)));
    // A little figure on top, when it feels like it.
    const top = chord.slice(2);
    for (let b = 1; b < 4; b += 0.5) if (Math.random() < 0.34) mixer.key(top[Math.floor(Math.random() * top.length)] + 12, soft * (0.5 + Math.random() * 0.4), beat * 1.7, at + b * beat);
    this.nextBar += beat * 4;
  }
}
