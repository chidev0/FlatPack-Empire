/** Wardrobe: who wears what. Shoppers are drawn from a seed; the named staff are dressed by hand. */
import type { Shopper, Staff } from '../sim/types.ts';
import { PART, SLOT, SLOTS } from './body.ts';

export interface Look {
  colors: Float32Array;
  /** Part switches, sixteen to a number. */
  lo: number;
  hi: number;
  /** Extra millimetres of person, and overall height. */
  girth: number;
  scale: number;
  seed: number;
}

const SKIN = [0xf0cdb2, 0xe6b999, 0xd9a37f, 0xc68a63, 0xa86c48, 0x87533a, 0x6a402d, 0xf3d7c2];
const HAIR = [0x2a2320, 0x3d2c22, 0x5b3d2a, 0x7c5636, 0xb98a55, 0xd9bb86, 0x8f8a84, 0xcfcac2, 0x7f3b22, 0x1d1a1a];
const TOPS = [0xece4d4, 0x2f4a63, 0xb7583a, 0xd19a37, 0x4b6b57, 0x8fa8ba, 0x3a3d42, 0xc9b59a, 0x7a3b3c, 0xd9b3a4, 0x5b7f95, 0xf1ede4, 0x6f7b5b, 0xa6613f];
const COATS = [0x33424f, 0x5d6a4c, 0xc2a171, 0x7a3a2c, 0x2b2e33, 0xd0a03c, 0x6f7f8c, 0x3d5a50, 0x9b6a45, 0x55606e];
const LEGS = [0x2e3f55, 0x41566f, 0x33363b, 0x23272c, 0x8d7b5e, 0x4d5560, 0x6b6f58, 0xb7a98c, 0x5a3f34];
const SHOES = [0xe9e5dc, 0x2a2b2d, 0x6b4a33, 0xb7b1a6, 0x3f5568, 0xa65b38];
const ACCENTS = [0xd19a37, 0xb7583a, 0x4b6b57, 0x2f4a63, 0xe7dcc6, 0x9c4a44, 0x7e8f9c, 0xc07b56];

export const UNIFORM = { spruce: 0x255247, amber: 0xe5a024, hiVis: 0xf0a01c, charcoal: 0x31363b, cream: 0xece2cf, dark: 0x1c1f22, tape: 0xdfe6e6 };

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
  private readonly c = new Float32Array(SLOTS);
  private parts = new Set<number>();
  paint(slot: number, color: number): this {
    this.c[slot] = color;
    return this;
  }
  wear(...parts: number[]): this {
    for (const p of parts) this.parts.add(p);
    return this;
  }
  done(girth: number, scale: number, seed: number): Look {
    let [lo, hi] = [0, 0];
    for (const p of this.parts) {
      if (p < 16) lo += 2 ** p;
      else hi += 2 ** (p - 16);
    }
    return { colors: this.c, lo, hi, girth, scale, seed };
  }
}

/** Skin, hair and shoes that everyone has. `sleeves`: 0 short, 1 rolled, 2 long. */
function base(skin: number, hair: number, top: number, legs: number, shoes: number, sleeves: 0 | 1 | 2): Outfit {
  return new Outfit()
    .paint(SLOT.skin, skin)
    .paint(SLOT.hair, hair)
    .paint(SLOT.top, top)
    .paint(SLOT.sleeve, top)
    .paint(SLOT.upperArm, sleeves > 0 ? top : skin)
    .paint(SLOT.forearm, sleeves === 2 ? top : skin)
    .paint(SLOT.bottom, legs)
    .paint(SLOT.shin, legs)
    .paint(SLOT.shoe, shoes)
    .paint(SLOT.outer, top)
    .paint(SLOT.accent, UNIFORM.amber)
    .paint(SLOT.dark, UNIFORM.dark)
    .paint(SLOT.light, UNIFORM.tape);
}

const HAIRCUTS = [PART.short, PART.swept, PART.bob, PART.long, PART.tail, PART.bun, PART.curls] as const;

export function shopperLook(s: Pick<Shopper, 'look' | 'trolley' | 'kind'>, wet: boolean): Look {
  const r = mix(s.look);
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
  const skin = pick(SKIN);
  // Dark or brown hair most of the time on darker skin; greys for anyone.
  const deep = SKIN.indexOf(skin) >= 3 && SKIN.indexOf(skin) <= 6;
  const hair = r() < 0.16 ? HAIR[6 + Math.floor(r() * 2)] : deep ? HAIR[[0, 1, 9][Math.floor(r() * 3)]] : pick(HAIR);
  const legs = pick(LEGS);
  const top = pick(TOPS);
  const sleeves = (wet ? 2 : Math.floor(r() * 3)) as 0 | 1 | 2;
  const o = base(skin, hair, top, legs, pick(SHOES), sleeves).paint(SLOT.accent, pick(ACCENTS));
  const roll = r();
  if (roll < 0.045) {
    /* bald */
  } else if (roll < (wet ? 0.17 : 0.09)) o.wear(PART.beanie);
  else if (roll < (wet ? 0.23 : 0.15)) o.wear(PART.scarf);
  else o.wear(pick(HAIRCUTS));
  if (roll < 0.05 || (r() < 0.2 && roll > 0.23)) o.wear(PART.beard);
  if (r() < 0.2) o.wear(PART.glasses);
  if (r() < (wet ? 0.72 : 0.34)) {
    const coat = pick(COATS);
    o.wear(PART.jacket).paint(SLOT.outer, coat).paint(SLOT.sleeve, coat).paint(SLOT.upperArm, coat).paint(SLOT.forearm, coat);
  } else if (r() < 0.3) o.wear(PART.collar);
  if (r() < 0.16) o.wear(PART.skirt).paint(SLOT.shin, r() < 0.5 ? skin : 0x2b2d31).paint(SLOT.bottom, pick([...TOPS, ...COATS]));
  if (r() < 0.12) o.wear(PART.backpack);
  else if (r() < 0.2) o.wear(PART.tote);
  if (s.trolley === 'basket') o.wear(PART.basket).paint(SLOT.accent, UNIFORM.amber);
  o.wear(PART.calm, PART.flat);
  return o.done(-0.005 + r() ** 2 * 0.026, 0.93 + r() * 0.15, r());
}

type Dress = (o: { skin: number; hair: number }) => Look;
const overshirt = (skin: number, hair: number, sleeves: 0 | 1 | 2, ...parts: number[]): Outfit =>
  base(skin, hair, UNIFORM.cream, UNIFORM.charcoal, 0x2a2b2d, 2)
    .paint(SLOT.outer, UNIFORM.spruce)
    .paint(SLOT.sleeve, UNIFORM.spruce)
    .paint(SLOT.upperArm, UNIFORM.spruce)
    .paint(SLOT.forearm, sleeves === 2 ? UNIFORM.spruce : skin)
    .wear(PART.jacket, PART.tag, PART.calm, ...(sleeves === 1 ? [PART.cuffs] : []), ...parts);
const hiVis = (skin: number, hair: number, under: number, ...parts: number[]): Outfit =>
  base(skin, hair, under, 0x3a4148, 0x4a3626, 2).paint(SLOT.outer, UNIFORM.hiVis).wear(PART.vest, PART.calm, PART.collar, ...parts);
const kitchen = (skin: number, hair: number, ...parts: number[]): Outfit =>
  base(skin, hair, 0xf0eadd, UNIFORM.charcoal, 0x2a2b2d, 1).paint(SLOT.accent, UNIFORM.spruce).wear(PART.apron, PART.cuffs, PART.collar, PART.calm, ...parts);

const NAMED: Record<string, Dress> = {
  kovacs: () => hiVis(0xe3b697, 0xa7a29b, 0x39434c, PART.short, PART.beard, PART.radio, PART.flat).done(0.03, 1.03, 0.11),
  dana: () => {
    const o = base(0xd9a37f, 0x3a2a22, UNIFORM.spruce, UNIFORM.charcoal, 0xe9e5dc, 1).wear(PART.collar, PART.cuffs, PART.tag, PART.radio, PART.bun, PART.calm, PART.flat);
    return o.done(0.002, 0.985, 0.32);
  },
  soren: () => overshirt(0xf0cdb2, 0xd9bb86, 2, PART.swept, PART.glasses, PART.flat).done(-0.002, 1.07, 0.53),
  priya: () => overshirt(0xa86c48, 0x1d1a1a, 1, PART.long, PART.tablet, PART.flat).done(-0.004, 0.96, 0.71),
  linus: () => hiVis(0xf0cdb2, 0xb98a55, 0x8c4a34, PART.beanie, PART.smile).paint(SLOT.accent, UNIFORM.spruce).done(0, 1.02, 0.24),
  bram: () => hiVis(0xe6b999, 0x5b3d2a, 0x2c3945, PART.beard, PART.flat).done(0.034, 1.06, 0.83),
  maren: () => overshirt(0xf3d7c2, 0x9a4a2a, 2, PART.bob, PART.glasses, PART.flat).done(0.006, 0.97, 0.44),
  tove: () => overshirt(0xf0cdb2, 0xd9bb86, 1, PART.tail, PART.flat).done(0, 0.98, 0.62),
  idris: () => kitchen(0x6a402d, 0x1d1a1a, PART.short, PART.beard, PART.smile).done(0.016, 1.04, 0.92),
  hana: () => overshirt(0xe6b999, 0x1d1a1a, 2, PART.bob, PART.smile).done(-0.004, 0.95, 0.17),
  yusuf: () => overshirt(0xc68a63, 0x2a2320, 1, PART.swept, PART.beard, PART.smile).done(0.004, 1.03, 0.37),
  oskar: () => overshirt(0xf0cdb2, 0x8f8a84, 2, PART.short, PART.glasses, PART.flat).done(0.02, 1.0, 0.77),
};

export function staffLook(s: Staff): Look {
  const known = NAMED[s.id];
  if (known) return known({ skin: 0, hair: 0 });
  const r = mix(s.look + 77);
  const skin = SKIN[Math.floor(r() * SKIN.length)];
  const deep = SKIN.indexOf(skin) >= 3 && SKIN.indexOf(skin) <= 6;
  const hair = deep ? HAIR[[0, 1, 9][Math.floor(r() * 3)]] : HAIR[Math.floor(r() * HAIR.length)];
  const cut = HAIRCUTS[Math.floor(r() * HAIRCUTS.length)];
  const extra = r() < 0.22 ? [PART.glasses] : [];
  const sleeves = (r() < 0.5 ? 1 : 2) as 1 | 2;
  const o =
    s.role === 'warehouse' || s.role === 'forklift' ? hiVis(skin, hair, [0x39434c, 0x2c3945, 0x6a4a3a][Math.floor(r() * 3)], r() < 0.3 ? PART.beanie : cut, PART.flat, ...extra).paint(SLOT.accent, UNIFORM.spruce)
    : s.role === 'bistro' ? kitchen(skin, hair, cut === PART.long ? PART.bun : cut, PART.flat, ...extra)
    : overshirt(skin, hair, sleeves, cut, PART.flat, ...extra);
  return o.done(-0.004 + r() * 0.026, 0.94 + r() * 0.13, r());
}

/** Faces change with mood; everything else stays on. */
export function setFace(l: Look, face: 'smile' | 'flat' | 'frown', talking: boolean): void {
  const bit = (p: number): number => 2 ** (p - 16);
  const has = (p: number): boolean => Math.floor(l.hi / bit(p)) % 2 === 1;
  for (const [p, on] of [[PART.smile, face === 'smile' && !talking], [PART.flat, face === 'flat' && !talking], [PART.frown, face === 'frown' && !talking], [PART.talk, talking], [PART.calm, face !== 'frown'], [PART.cross, face === 'frown']] as const) {
    if (has(p) !== on) l.hi += on ? bit(p) : -bit(p);
  }
}
/** Swap one carried thing on or off. */
export function setPart(l: Look, part: number, on: boolean): void {
  const high = part >= 16;
  const bit = 2 ** (part % 16);
  const has = Math.floor((high ? l.hi : l.lo) / bit) % 2 === 1;
  if (has === on) return;
  if (high) l.hi += on ? bit : -bit;
  else l.lo += on ? bit : -bit;
}
