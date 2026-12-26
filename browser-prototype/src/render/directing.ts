/**
 * Who does what while they are standing there. The simulation knows that
 * somebody is looking at a sofa; this decides that they are trying to picture it
 * against the radiator, or that their friend has seen enough sofas.
 */
import type { Companion, Shopper, SimState, Staff, Task } from '../sim/types.ts';
import { POIS, type Poi } from '../sim/pois.ts';
import { withTray } from '../sim/shoppers.ts';
import { NIGHT_POSTS } from '../sim/staff.ts';
import { CATALOG, type Sku } from '../sim/catalog.ts';
import { type Act, chance, type Load } from './acting.ts';
import { PART } from './anatomy.ts';

/** One of these, for a while, then another. Everybody changes their mind at a different moment. */
const mull = (list: readonly Act[], seed: number, clock: number, seconds = 7): Act => list[Math.floor(chance(Math.floor(clock / seconds + seed * 31) * 1.37 + seed * 97) * list.length)];

const ON_PALLETS: Partial<Record<Task['kind'], true>> = { UNLOAD: true, PUT_AWAY: true, MOVE_STOCK: true, RESTOCK: true };

export function directStaff(s: Staff, sim: SimState, clock: number, seed: number): Act {
  const task = s.task ? sim.tasks.find((t) => t.id === s.task) : undefined;
  switch (s.act) {
    case 'usher': return 'usher';
    case 'judge': return s.snag > 0 ? mull(['hips', 'folded', 'peer'], seed, clock, 3) : 'folded';
    case 'haul': return 'stand';
    case 'work':
      if (task?.kind === 'ISOLATE_WATER') return 'valve';
      if (task?.kind === 'PUMP' || task?.kind === 'CLEAN') return 'mop';
      return s.pallet || !task || !ON_PALLETS[task.kind] ? 'stand' : task.kind === 'UNLOAD' || task.kind === 'PUT_AWAY' ? 'stand' : 'lift';
    case 'serve':
      if (s.lane) return 'scan';
      if (s.role === 'bistro') return mull(['serve', 'cook', 'serve'], seed, clock, 8);
      return mull(['lean', 'talk', 'tablet', 'stand'], seed, clock, 6);
    case 'scan':
      if (task?.kind === 'REPAIR') return mull(['peer', 'scanner', 'hips'], seed, clock, 5);
      return s.role === 'inventory' || task?.kind === 'INSPECT' ? mull(['tablet', 'scanner', 'tablet'], seed, clock, 6) : mull(['scanner', 'tablet', 'peer'], seed, clock, 5);
    case 'stand': {
      if (s.lane) return mull(['lean', 'stand', 'folded', 'look up'], seed, clock, 8);
      const zone = POIS[s.place]?.zone;
      if (zone === 'STAFF_ROOM') return mull(['coffee', 'coffee', 'phone', 'pockets'], seed, clock, 11);
      if (sim.night.open && NIGHT_POSTS[s.id]) return 'stand';
      if (s.role === 'lead') return mull(['tablet', 'radio', 'folded', 'behind', 'hips'], seed, clock, 8);
      return mull(['behind', 'stand', 'folded', 'tablet', 'hips', 'behind'], seed, clock, 9);
    }
    default: return 'stand';
  }
}

const COMPANY: readonly Act[] = ['chin', 'point', 'talk', 'listen', 'folded', 'stand'];
const ALONE: readonly Act[] = ['chin', 'folded', 'stand', 'peer', 'list', 'pockets', 'phone', 'chin'];

export function directShopper(p: Shopper, clock: number, seed: number, wheels: boolean): Act {
  const place: Poi | undefined = POIS[p.place];
  switch (p.state) {
    case 'waiting': return mull(['cold', 'cold', 'pockets', 'phone'], seed, clock, 9);
    case 'fetching': return 'touch';
    case 'looking':
      if (place?.rest) return place.use === 'bed' ? (seed < 0.5 ? 'bounce' : seed < 0.72 ? 'lounge' : 'sit') : place.use === 'sofa' && seed < 0.55 ? 'lounge' : 'sit';
      if (place?.use === 'view') return seed < 0.75 ? 'view' : mull(['view', 'point'], seed, clock);
      if (place?.use === 'mirror' || place?.use === 'desk') return place.use;
      if (place?.use === 'open') return mull(['open', 'open', 'chin'], seed, clock, 6);
      if (place?.use === 'measure') return mull(['measure', 'measure', 'chin'], seed, clock, 6);
      return mull(p.party.length > 0 ? COMPANY : ALONE, seed, clock, 6);
    case 'picking': return p.timer <= 1 && wheels ? 'stow' : (p.id + p.stop) % 2 ? 'reach' : 'low';
    case 'inLine': return mull(p.mood < 0.45 ? ['folded', 'look up', 'phone', 'hips'] : ['stand', 'pockets', 'phone', 'look up', 'talk'], seed, clock, 8);
    case 'ordering': return mull(['lean', 'point', 'lean'], seed, clock, 5);
    case 'eating': return place?.rest ? 'eat' : 'coffee';
    case 'paying': return 'pay';
    case 'atReturns': return p.mood < 0.45 ? 'argue' : mull(['lean', 'talk', 'listen'], seed, clock, 5);
    case 'queued': {
      if (p.mood < 0.42) return mull(['folded', 'hips', 'look up', 'phone', 'folded'], seed, clock, 7);
      const calm: readonly Act[] = wheels ? ['stand', 'stand', 'phone', 'look up', 'stand'] : ['stand', 'phone', 'pockets', 'look up'];
      return mull(p.party.length > 0 ? [...calm, 'talk', 'listen'] : calm, seed, clock, 8);
    }
    case 'lost': return 'lost';
    case 'loading': return 'stow';
    case 'outside': return mull(['cold', 'phone', 'pockets'], seed, clock, 10);
    default: return 'stand';
  }
}

/** Whoever came along. Their job is to agree, or not to. */
export function directCompanion(c: Companion, p: Shopper, clock: number, seed: number, seat: Poi | null): Act {
  if (seat) return p.state === 'eating' ? 'eat' : c.kind === 'child' ? 'bounce' : 'sit';
  if (c.kind === 'child') return mull(['stand', 'point', 'look up', 'behind', 'hips', 'stand'], seed, clock, 4);
  switch (p.state) {
    case 'waiting':
    case 'outside': return mull(['cold', 'pockets', 'phone'], seed, clock, 9);
    case 'queued':
    case 'inLine': return mull(c.kind === 'elder' ? ['behind', 'stand', 'talk'] : ['phone', 'talk', 'folded', 'listen', 'pockets'], seed, clock, 8);
    case 'atReturns': return mull(['folded', 'listen', 'phone'], seed, clock, 7);
    case 'picking': return mull(['point', 'list', 'stand'], seed, clock, 5);
    case 'loading': return 'point';
    default: return mull(c.kind === 'elder' ? ['behind', 'listen', 'peer', 'talk'] : ['talk', 'point', 'listen', 'folded', 'phone', 'chin'], seed, clock, 6);
  }
}

/** Boxes that need both arms. */
const HEFTY: ReadonlySet<Sku> = new Set(['SHELF-70', 'MIRR-80', 'LAMP-40', 'DESK-120']);

/** What is in their hands while they walk, when it is not a handle. */
export function loadOf(p: Shopper): { load: Load; box: Sku | null } {
  if (p.trolley === 'basket') return { load: 'basket', box: null };
  if (p.kind === 'guest') return { load: 'bag', box: null };
  if (withTray(p)) return { load: 'tray', box: null };
  if (p.trolley !== 'none' || p.bought.length === 0) return { load: 'none', box: null };
  const solid = p.bought.filter((k) => k !== 'BISTRO-PLATE');
  const big = solid.find((k) => HEFTY.has(k) || CATALOG[k].bulky);
  return big ? { load: 'box', box: big } : solid.length > 1 ? { load: 'bags', box: null } : solid.length === 1 ? { load: 'bag', box: null } : { load: 'none', box: null };
}

/** The little things that belong to an act. */
const PROP: Partial<Record<Act, number>> = { phone: PART.phone, list: PART.list, tablet: PART.tablet, scanner: PART.scanner, scan: PART.scanner, coffee: PART.cup, eat: PART.fork, pay: PART.phone };
export const inHandFor = (act: Act): number | undefined => PROP[act];
