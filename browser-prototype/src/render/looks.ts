/** Who wears what. Shoppers are dressed from a seed, for January; the people with names are dressed by hand. */
import type { Companion, Shopper, Staff } from '../sim/types.ts';
import { PART, SLOT, SLOTS } from './anatomy.ts';
import { KNIT, LEGWEAR, SHELL, WARM, WEAVE } from './needlework.ts';

/** What kind of body it is, for whoever has to move it. */
export type Age = 'child' | 'adult' | 'elder';

export interface Look {
  colors: Float32Array;
  parts: number[];
  pattern: { top: number; outer: number; bottom: number; warm: number };
  /** Extra metres of person all round, in front, and at the hips. */
  girth: number;
  belly: number;
  hips: number;
  /** 0 clear, 1 stubble, 2 freckles. */
  skin: number;
  years: number;
  scale: number;
  /** Heads are bigger on children. */
  head: number;
  age: Age;
  seed: number;
  /** Mittens for outdoors, by colour; 0 for people who say they never get cold. */
  mittens: number;
  /** How they carry themselves: shoulders, arms, feet. All 0..1. */
  manner: { slouch: number; swing: number; splay: number; pocket: boolean };
}

const SKIN = [0xe6bd9f, 0xdba985, 0xcd946d, 0xb87b55, 0x9b6240, 0x7c4b34, 0x613a29, 0xe9c6ad];
const HAIR = [0x2a2320, 0x3d2c22, 0x5b3d2a, 0x7c5636, 0xb98a55, 0xd9bb86, 0x7f3b22, 0xa9572f, 0x1d1a1a];
const GREY = [0x8f8a84, 0xcfcac2, 0xe4e0d8, 0x6d6a67];
/** Jumpers, coats and trousers: a wardrobe of dyes that all came out of the same few pots. */
const KNITS = [0xe9dfca, 0x2f4a63, 0xb4573a, 0xcf9a3b, 0x49685a, 0x8aa1ad, 0x3b3f45, 0xc6b190, 0x7d3a3a, 0xd3a898, 0x5a7a88, 0x6d7859, 0xa7603f, 0xded3bf];
const COATS = [0x33424f, 0x55644a, 0xb9945f, 0x7e3a2b, 0x2d3136, 0xc99539, 0x687984, 0x37544a, 0x95633f, 0x50606d, 0xa8a08e, 0x5a3b48];
const LEGS = [0x2f3e52, 0x43566c, 0x34383d, 0x262a2f, 0x867556, 0x4c545e, 0x666b55, 0xa99a7e, 0x573f34];
const DENIM = [0x3b506b, 0x2c3b52, 0x5b7490, 0x23282f];
const BOOTS = [0x2a2b2d, 0x6b4a33, 0x8d6540, 0x3f4a50, 0x4b2f26, 0xa88a62];
const SPICE = [0xcf9a3b, 0xb4573a, 0x4b6b57, 0x2f4a63, 0xe7dcc6, 0x9c4a44, 0x7e95a0, 0xc07b56, 0xefe7d6];

export const UNIFORM = { spruce: 0x255247, amber: 0xe0a02c, hiVis: 0xeb8f1e, charcoal: 0x33383d, cream: 0xe9dfcb, dark: 0x1f2226, tape: 0xe4e2d8 } as const;

const mix = (seed: number): (() => number) => {
  let k = seed >>> 0 || 1;
  return () => {
    k = (k + 0x6d2b79f5) >>> 0;
    let t = Math.imul(k ^ (k >>> 15), 1 | k);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

class Outfit {
  readonly look: Look;
  constructor(skin: number, hair: number, seed: number) {
    const colors = new Float32Array(SLOTS);
    this.look = {
      colors, parts: [PART.head, PART.hands], pattern: { top: 0, outer: 0, bottom: 0, warm: 0 }, girth: 0, belly: 0, hips: 0, skin: 0, years: 0.3, scale: 1, head: 1.05, age: 'adult', seed, mittens: 0,
      manner: { slouch: 0.2, swing: 0.5, splay: 0.4, pocket: false },
    };
    this.paint({ skin, hand: skin, hair, dark: UNIFORM.dark, light: UNIFORM.tape, accent: UNIFORM.amber, trim: UNIFORM.cream, shoe: 0x2a2b2d, lining: 0xb9a487 });
  }
  paint(c: Partial<Record<keyof typeof SLOT, number>>): this {
    for (const [name, v] of Object.entries(c)) this.look.colors[SLOT[name as keyof typeof SLOT]] = v;
    return this;
  }
  wear(...parts: number[]): this {
    for (const p of parts) if (!this.look.parts.includes(p)) this.look.parts.push(p);
    return this;
  }
  shed(...parts: number[]): this {
    this.look.parts = this.look.parts.filter((p) => !parts.includes(p));
    return this;
  }
  set(o: Partial<Omit<Look, 'colors' | 'parts' | 'pattern' | 'manner'>>): this {
    Object.assign(this.look, o);
    return this;
  }
  cloth(p: Partial<Look['pattern']>): this {
    Object.assign(this.look.pattern, p);
    return this;
  }
  carry(m: Partial<Look['manner']>): this {
    Object.assign(this.look.manner, m);
    return this;
  }
}

const HAIRCUTS = [PART.crop, PART.swept, PART.bob, PART.long, PART.tail, PART.bun, PART.curls, PART.swept, PART.bob] as const;
/** Haircuts that still fit under a hat. */
const UNDER_HAT: readonly number[] = [PART.crop, PART.bob, PART.long, PART.thin];

function dressed(seed: number, age: Age, wet: boolean): Look {
  const r = mix(seed);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
  const other = <T,>(list: readonly T[], not: T): T => {
    const v = pick(list);
    return v === not ? list[(list.indexOf(v) + 1 + Math.floor(r() * (list.length - 1))) % list.length] : v;
  };
  const tone = pick(SKIN);
  const deep = SKIN.indexOf(tone) >= 3 && SKIN.indexOf(tone) <= 6;
  const years = age === 'elder' ? 0.86 + r() * 0.14 : age === 'child' ? 0 : r() ** 1.3 * 0.8;
  const grey = age !== 'child' && r() < (age === 'elder' ? 0.92 : years > 0.55 ? 0.4 : 0.03);
  const fair = SKIN.indexOf(tone) < 2 || SKIN.indexOf(tone) === 7;
  const hair = grey ? pick(GREY) : deep ? HAIR[[0, 1, 8][Math.floor(r() * 3)]] : pick(fair ? HAIR : HAIR.slice(0, 4));
  const o = new Outfit(tone, hair, r());
  if (age !== 'child') o.set({ head: 1.05 });

  // Head first.
  const covered = age === 'adult' && r() < 0.06;
  const cold = r();
  let cut: number = deep && r() < 0.45 ? PART.coils : pick(HAIRCUTS);
  if (age === 'elder') cut = r() < 0.4 ? PART.thin : r() < 0.5 ? PART.bob : r() < 0.6 ? PART.curls : PART.bun;
  if (covered) o.wear(PART.hijab).paint({ scarf: pick(SPICE.slice(0, 4).concat(0x9c4a44, 0x7e95a0, 0x3b3f45)), trim: 0xefe7d6 });
  else if (cold < (age === 'child' ? 0.62 : 0.34)) {
    const hat = pick(SPICE);
    o.wear(r() < 0.86 || age === 'child' ? PART.beanie : PART.cap).paint({ hat, trim: other(SPICE, hat) }).cloth({ warm: Math.floor(r() * 3) });
    if (UNDER_HAT.includes(cut) && cut !== PART.thin) o.wear(cut);
    if (o.look.parts.includes(PART.beanie) && r() < (age === 'child' ? 0.75 : 0.3)) o.wear(PART.pom);
  } else if (r() > 0.035 || age === 'child') o.wear(cut);
  if (!covered && age !== 'child' && cut !== PART.bun && cut !== PART.tail && cut !== PART.long && cut !== PART.bob && r() < 0.34) o.wear(PART.beard);
  else if (age === 'adult' && r() < 0.22) o.set({ skin: 1 });
  else if (!deep && r() < 0.2) o.set({ skin: 2 });
  if (r() < (age === 'elder' ? 0.62 : age === 'child' ? 0.12 : 0.22)) o.wear(PART.glasses);

  // Then the layers, outermost last.
  const knit = pick(KNITS);
  const accent = other(SPICE, knit);
  o.paint({ top: knit, accent, trim: o.look.colors[SLOT.trim] === UNIFORM.cream ? pick([0xefe7d6, 0x23303c, 0xb4573a, 0xe7dcc6]) : o.look.colors[SLOT.trim] });
  const coat = r();
  const colour = age === 'child' ? pick([0xc99539, 0xb4573a, 0x4c7f8c, 0x55644a, 0x9c4a44, 0x3f6a86]) : pick(COATS);
  o.paint({ outer: colour, lining: pick([0xb9a487, 0xd8c7a4, 0x6d5a48, colour]) });
  if (coat < (wet ? 0.44 : 0.3)) {
    o.wear(PART.parka).cloth({ outer: r() < 0.3 ? SHELL.yoke : SHELL.plain });
    if (r() < 0.72) o.wear(PART.hood);
  } else if (coat < (wet ? 0.6 : 0.5) && age !== 'child') o.wear(PART.coat).cloth({ outer: r() < 0.34 ? SHELL.check : SHELL.plain });
  else if (coat < (wet ? 0.8 : 0.68)) {
    o.wear(PART.puffer).cloth({ outer: r() < 0.36 ? SHELL.yoke : SHELL.plain });
    if (r() < 0.24) o.wear(PART.hood).paint({ lining: colour });
  } else if (r() < 0.62) o.wear(PART.sweater).cloth({ top: pick([KNIT.plain, KNIT.breton, KNIT.yoke, KNIT.yoke, KNIT.band, KNIT.rib, KNIT.raglan]) });
  else {
    o.wear(PART.sweater, PART.hood).paint({ lining: knit }).cloth({ top: r() < 0.5 ? KNIT.plain : KNIT.raglan });
  }
  if (!covered && !o.look.parts.includes(PART.hood) && r() < 0.42) {
    const scarf = pick(SPICE);
    o.wear(PART.scarf).paint({ scarf });
    if (!o.look.parts.includes(PART.beanie)) o.cloth({ warm: Math.floor(r() * 3) }).paint({ trim: other(SPICE, scarf) });
  }

  // Legs.
  const skirt = !o.look.parts.includes(PART.parka) && age !== 'elder' ? 0.13 : 0.07;
  const boots = pick(BOOTS);
  o.paint({ shoe: boots });
  if (cut !== PART.crop && cut !== PART.thin && r() < skirt * 2 && !o.look.parts.includes(PART.beard)) {
    const wool = pick([...COATS, ...KNITS]);
    o.wear(PART.skirt).paint({ bottom: wool, shin: pick([0x2b2d31, 0x3a2f2c, 0x54606a]) }).cloth({ bottom: r() < 0.45 ? LEGWEAR.check : LEGWEAR.plain });
  } else {
    const kind = r();
    if (kind < 0.42) o.paint({ bottom: pick(DENIM) }).cloth({ bottom: LEGWEAR.denim });
    else o.paint({ bottom: pick(LEGS) }).cloth({ bottom: kind < 0.6 ? LEGWEAR.cord : LEGWEAR.plain });
    o.wear(r() < 0.3 ? PART.wide : PART.trousers);
  }

  // And what they came with.
  const bag = r();
  o.paint({ bag: pick([0xe6dac1, 0x2f4a63, 0x55644a, 0xb4573a, 0x3b3f45, 0xc6a26a]) });
  if (age !== 'child') {
    if (bag < 0.13) o.wear(PART.backpack);
    else if (bag < 0.27) o.wear(PART.tote).paint({ bag: 0xe6dac1 });
    else if (bag < 0.4) o.wear(PART.crossbody).paint({ bag: pick([0x6b4a33, 0x2d3136, 0x8d6540]) });
  } else if (bag < 0.2) o.wear(PART.backpack);

  const wide = r();
  o.set({
    age, years, girth: age === 'child' ? 0.004 : -0.006 + wide ** 2 * 0.036, belly: age === 'child' ? 0.004 : Math.max(0, wide - 0.45) ** 1.5 * 0.13 + (years > 0.5 ? r() * 0.02 : 0), hips: r() * 0.018,
    scale: age === 'child' ? 0.6 + r() * 0.16 : (age === 'elder' ? 0.92 : 0.95) + r() * 0.13, head: age === 'child' ? 1.3 - r() * 0.08 : 1.02,
  });
  if (age === 'child') o.look.head = 1.62 - o.look.scale * 0.55;
  if (r() < (age === 'child' ? 0.95 : 0.6)) o.look.mittens = pick([...SPICE, 0x3b3f45, 0x2f4a63]);
  return o.carry({ slouch: age === 'elder' ? 0.75 + r() * 0.25 : r() * 0.7, swing: 0.25 + r() * 0.75, splay: r(), pocket: age === 'adult' && r() < 0.24 }).look;
}

export const shopperLook = (s: Pick<Shopper, 'look' | 'party'>, wet: boolean): Look => dressed(s.look, 'adult', wet);
export const companionLook = (c: Companion, wet: boolean): Look => dressed(c.look, c.kind === 'child' ? 'child' : c.kind === 'elder' ? 'elder' : 'adult', wet);

// ---------------------------------------------------------------- people who work here

/** The house polo: spruce, an amber band, a wren over the heart. */
const floor = (skin: number, hair: number, seed: number, ...parts: number[]): Outfit =>
  new Outfit(skin, hair, seed).paint({ top: UNIFORM.spruce, bottom: UNIFORM.charcoal, accent: UNIFORM.amber, trim: UNIFORM.cream, shoe: 0x33302d }).wear(PART.shirt, PART.trousers, PART.badge, ...parts).cloth({ top: WEAVE.crew, bottom: LEGWEAR.plain });
/** The house jumper, for whoever feels the cold. Everybody's aunt knitted one like it. */
const jumper = (skin: number, hair: number, seed: number, ...parts: number[]): Outfit =>
  floor(skin, hair, seed, ...parts).shed(PART.shirt).wear(PART.sweater).cloth({ top: KNIT.yoke });
const dock = (skin: number, hair: number, seed: number, under: number, ...parts: number[]): Outfit =>
  new Outfit(skin, hair, seed).paint({ top: under, outer: UNIFORM.hiVis, bottom: 0x3f474d, accent: UNIFORM.amber, trim: 0x20262b, shoe: 0x6b4a33 }).wear(PART.sweater, PART.vest, PART.trousers, ...parts).cloth({ top: KNIT.plain, bottom: LEGWEAR.work });
const kitchen = (skin: number, hair: number, seed: number, ...parts: number[]): Outfit =>
  new Outfit(skin, hair, seed).paint({ top: 0xeee7d8, accent: UNIFORM.spruce, trim: UNIFORM.amber, hat: UNIFORM.spruce, bottom: UNIFORM.charcoal, shoe: 0x2a2b2d }).wear(PART.shirt, PART.apron, PART.trousers, ...parts).cloth({ top: WEAVE.plain, outer: SHELL.plain });

const NAMED: Record<string, () => Look> = {
  kovacs: () => dock(0xe3b697, 0xa7a29b, 0.11, 0x39434c, PART.crop, PART.beard, PART.radio).cloth({ top: KNIT.rib }).set({ girth: 0.026, belly: 0.05, scale: 1.03, years: 0.85 }).carry({ slouch: 0.3, swing: 0.35, splay: 0.9 }).look,
  dana: () => floor(0xcd946d, 0x3a2a22, 0.32, PART.bun, PART.radio).set({ girth: 0.002, hips: 0.01, scale: 0.985, years: 0.45 }).carry({ slouch: 0.02, swing: 0.75, splay: 0.3 }).look,
  soren: () => jumper(0xe6bd9f, 0xd9bb86, 0.53, PART.swept, PART.glasses).set({ girth: -0.005, scale: 1.085, years: 0.3 }).carry({ slouch: 0.55, swing: 0.4 }).look,
  priya: () => floor(0x9b6240, 0x1d1a1a, 0.71, PART.long).set({ girth: -0.003, hips: 0.012, scale: 0.95, years: 0.3 }).carry({ slouch: 0.1, swing: 0.6 }).look,
  linus: () => dock(0xe6bd9f, 0xb98a55, 0.24, 0x8c4a34, PART.beanie).paint({ hat: 0x2f4a63, trim: 0xcf9a3b }).set({ scale: 1.02, years: 0.1, skin: 2 }).cloth({ warm: WARM.stripes }).carry({ slouch: 0.5, swing: 0.9 }).look,
  bram: () => dock(0xdba985, 0x5b3d2a, 0.83, 0x2c3945, PART.crop, PART.beard).set({ girth: 0.034, belly: 0.03, scale: 1.07, years: 0.35 }).carry({ slouch: 0.35, swing: 0.55, splay: 0.8 }).look,
  maren: () => jumper(0xe9c6ad, 0x9a4a2a, 0.44, PART.bob, PART.glasses).set({ girth: 0.008, hips: 0.014, scale: 0.965, years: 0.5, skin: 2 }).look,
  tove: () => floor(0xe6bd9f, 0xd9bb86, 0.62, PART.tail).set({ scale: 0.98, years: 0.15 }).carry({ slouch: 0.1, swing: 0.7 }).look,
  idris: () => kitchen(0x613a29, 0x1d1a1a, 0.92, PART.coils, PART.beard).set({ girth: 0.014, belly: 0.024, scale: 1.045, years: 0.4 }).carry({ slouch: 0.1, swing: 0.7 }).look,
  hana: () => floor(0xdba985, 0x1d1a1a, 0.17, PART.bob).set({ girth: -0.004, scale: 0.94, years: 0.12 }).look,
  yusuf: () => floor(0xb87b55, 0x2a2320, 0.37, PART.swept, PART.beard).set({ scale: 1.035, years: 0.3 }).carry({ slouch: 0, swing: 0.9 }).look,
  oskar: () => jumper(0xe6bd9f, 0x8f8a84, 0.77, PART.thin, PART.glasses).set({ girth: 0.018, belly: 0.034, scale: 1, years: 0.9 }).carry({ slouch: 0.6, swing: 0.3 }).look,
};

export function staffLook(s: Pick<Staff, 'id' | 'look' | 'role'>): Look {
  const known = NAMED[s.id];
  if (known) return known();
  const r = mix(s.look + 77);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
  const skin = pick(SKIN);
  const deep = SKIN.indexOf(skin) >= 3 && SKIN.indexOf(skin) <= 6;
  const years = r() * 0.85;
  const fair = SKIN.indexOf(skin) < 2 || SKIN.indexOf(skin) === 7;
  const hair = years > 0.6 && r() < 0.45 ? pick(GREY) : deep ? HAIR[[0, 1, 8][Math.floor(r() * 3)]] : pick(fair ? HAIR : HAIR.slice(0, 4));
  const cut = deep && r() < 0.4 ? PART.coils : pick(HAIRCUTS);
  const extra = [...(r() < 0.24 ? [PART.glasses] : []), ...((cut === PART.crop || cut === PART.swept || cut === PART.coils) && r() < 0.4 ? [PART.beard] : [])];
  const seed = r();
  const o =
    s.role === 'warehouse' || s.role === 'forklift'
      ? r() < 0.36
        ? dock(skin, hair, seed, pick([0x39434c, 0x2c3945, 0x6a4a3a, 0x49685a]), PART.beanie, ...(UNDER_HAT.includes(cut) ? [cut] : []), ...extra).paint({ hat: pick([0x2d3136, 0x255247, 0xb4573a]) })
        : dock(skin, hair, seed, pick([0x39434c, 0x2c3945, 0x6a4a3a, 0x49685a]), cut, ...extra)
      : s.role === 'bistro' ? kitchen(skin, hair, seed, cut === PART.long || cut === PART.bob ? PART.bun : cut, ...extra)
      : r() < 0.42 ? jumper(skin, hair, seed, cut, ...extra)
      : floor(skin, hair, seed, cut, ...extra);
  const wide = r();
  return o.set({ girth: -0.005 + wide ** 2 * 0.032, belly: Math.max(0, wide - 0.5) * 0.09, hips: r() * 0.014, scale: 0.945 + r() * 0.13, years }).carry({ slouch: r() * 0.6, swing: 0.3 + r() * 0.6, splay: r() }).look;
}
