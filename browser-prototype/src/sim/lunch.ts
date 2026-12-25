/**
 * The tray line upstairs. A plate goes out when somebody is there to serve it,
 * so lending the kitchen's hands to the tills is a decision with a smell.
 */
import { CATALOG } from './catalog.ts';
import { CONFIG } from './config.ts';
import { bookSale, clamp01, shelfPrice } from './economy.ts';
import { levelAt } from './layout.ts';
import { noteSold, takeLots } from './inventory.ts';
import { LUNCH_SPOTS, ORDERS, POIS } from './pois.ts';
import type { Lunch, Shopper, SimState } from './types.ts';
import { shuffleTo } from './walk.ts';

export const createLunch = (): Lunch => ({ line: [], slots: ORDERS.upstairs.map(() => 0), budget: 0, servers: 0 });

/** Hands actually behind the counter upstairs. */
export function serversAtWork(state: SimState): number {
  let n = 0;
  for (const s of state.staff) {
    if (!s.onDuty || s.clockingOff || s.lane || s.task || s.role !== 'bistro') continue;
    if (levelAt(s.y) === 1 && s.at >= s.path.length && POIS[s.place].id.startsWith('post-kitchen-')) n += 0.6 + 0.6 * s.skill * (1 - 0.35 * s.fatigue);
  }
  return n;
}

export function joinLunch(state: SimState, s: Shopper): void {
  state.lunch.line.push(s.id);
  s.state = 'inLine';
  s.queuedAt = state.tick;
}

export function leaveLunch(state: SimState, s: Shopper): void {
  const l = state.lunch;
  l.line = l.line.filter((id) => id !== s.id);
  l.slots = l.slots.map((id) => (id === s.id ? 0 : id));
}

/** One plate, one sale. Returns false when the kitchen has run out. */
export function sellPlate(state: SimState, s: Shopper): boolean {
  const taken = takeLots(state, CATALOG['BISTRO-PLATE'].pickLoc, 'BISTRO-PLATE', 1);
  if (taken.units === 0) return false;
  const price = shelfPrice(state, 'BISTRO-PLATE');
  bookSale(state, 'BISTRO-PLATE', price);
  state.flow['BISTRO-PLATE'].sold++;
  state.day.plates++;
  s.spent += price;
  noteSold(state, taken.lots[0], s.name, 0);
  return true;
}

/** Moves the line up and hands plates over. `served` gets everybody whose turn it was. */
export function tickLunch(state: SimState, find: (id: number) => Shopper | undefined, served: (s: Shopper) => void): void {
  const l = state.lunch;
  l.servers = serversAtWork(state);
  if (l.line.length === 0 && l.slots.every((id) => id === 0)) {
    l.budget = 0;
    return;
  }
  // First come, first served, in the first gap along the rail.
  for (let k = 0; k < l.slots.length && l.line.length > 0; k++) {
    if (l.slots[k]) continue;
    const s = find(l.line[0]);
    if (!s || s.state !== 'inLine') {
      l.line.shift();
      k--;
      continue;
    }
    if (s.at < s.path.length) break;
    l.line.shift();
    l.slots[k] = s.id;
    s.state = 'ordering';
    shuffleTo(s, ORDERS.upstairs[k]);
  }
  l.line.forEach((id, i) => {
    const s = find(id);
    const spot = LUNCH_SPOTS[Math.min(i, LUNCH_SPOTS.length - 1)];
    if (s && POIS[s.place] !== spot && s.at >= s.path.length) shuffleTo(s, spot);
  });
  l.budget = Math.min(1.5, l.budget + CONFIG.lunch.perServer * l.servers);
  for (let k = 0; k < l.slots.length && l.budget >= 1; k++) {
    const s = l.slots[k] ? find(l.slots[k]) : undefined;
    if (l.slots[k] && !s) l.slots[k] = 0;
    if (!s || s.at < s.path.length) continue;
    l.budget -= 1;
    l.slots[k] = 0;
    s.mood = clamp01(s.mood + 0.02);
    served(s);
  }
}

/** Minutes before the last person in line eats, as they would guess it. */
export const lunchWait = (state: SimState): number => {
  const waiting = state.lunch.line.length + state.lunch.slots.filter(Boolean).length;
  const rate = CONFIG.lunch.perServer * state.lunch.servers;
  return rate > 0.01 ? waiting / rate : waiting > 0 ? 60 : 0;
};
