/**
 * Sellable stock by location, with the DamagesStore kept strictly separate.
 *
 * Every unit also remembers which pallet it came in on. The front of the shelf
 * sells first, so "where did this box come from" has one answer.
 */
import { CATALOG, type Sku, type StockLoc } from './catalog.ts';
import { CONFIG } from './config.ts';
import { bookIncidental, clamp01, unitCost } from './economy.ts';
import type { DamageCause, Pallet, PalletStory, SimState } from './types.ts';

export const onHand = (state: SimState, loc: StockLoc, sku: Sku): number => state.stock[loc][sku] ?? 0;

/** Pallet 0 is everything that was here before anybody kept a list. */
const UNKNOWN = 0;

export function addStock(state: SimState, loc: StockLoc, sku: Sku, units: number, lots: readonly number[] = [UNKNOWN, units]): void {
  if (units < 0) throw new Error(`Cannot add ${units} units`);
  if (units === 0) return;
  state.stock[loc][sku] = onHand(state, loc, sku) + units;
  const book = (state.lots[loc][sku] ??= []);
  for (let i = 0; i < lots.length; i += 2) {
    if (lots[i + 1] <= 0) continue;
    if (book.length > 0 && book[book.length - 2] === lots[i]) book[book.length - 1] += lots[i + 1];
    else book.push(lots[i], lots[i + 1]);
  }
}

export interface Taken {
  units: number;
  /** id, units, id, units. */
  lots: number[];
}

/** Takes up to `units`, oldest first, and returns how many were really there. Stock can never go negative. */
export function takeLots(state: SimState, loc: StockLoc, sku: Sku, units: number): Taken {
  const have = onHand(state, loc, sku);
  const taken = Math.min(have, Math.max(0, units));
  state.stock[loc][sku] = have - taken;
  const book = state.lots[loc][sku] ?? [];
  const lots: number[] = [];
  let left = taken;
  let used = 0;
  while (left > 0 && used < book.length) {
    const n = Math.min(left, book[used + 1]);
    lots.push(book[used], n);
    book[used + 1] -= n;
    left -= n;
    if (book[used + 1] === 0) used += 2;
  }
  if (used > 0) book.splice(0, used);
  if (left > 0) lots.push(UNKNOWN, left);
  return { units: taken, lots };
}

export const takeStock = (state: SimState, loc: StockLoc, sku: Sku, units: number): number => takeLots(state, loc, sku, units).units;

export const shelfUnits = (state: SimState, sku: Sku): number => onHand(state, CATALOG[sku].pickLoc, sku);

export function reserveUnits(state: SimState, sku: Sku): number {
  const loc = CATALOG[sku].reserveLoc;
  return loc ? onHand(state, loc, sku) : 0;
}

export const fillRatio = (state: SimState, sku: Sku): number => clamp01(shelfUnits(state, sku) / CATALOG[sku].shelfCap);

/** A shelf reads as fully available until it drops below 30% of its facing. */
export const availability = (state: SimState, sku: Sku): number =>
  clamp01(shelfUnits(state, sku) / (CATALOG[sku].shelfCap * 0.3));

/** Damaged units leave the sellable count and enter the DamagesStore. They never come back. */
export function toDamages(state: SimState, sku: Sku, units: number, cause: DamageCause): void {
  if (units <= 0) return;
  state.damages.units[sku] += units;
  state.damages.log.push({ tick: state.tick, sku, units, cause });
  if (state.damages.log.length > 80) state.damages.log.shift();
  const share = cause === 'TRANSIT' ? CONFIG.finance.damageWriteOff : cause === 'WATER' ? 1 : 0;
  if (share > 0) bookIncidental(state, unitCost(state, sku) * units * share);
}

/** Where a good pallet belongs. */
export function homeFor(state: SimState, sku: Sku): StockLoc {
  const spec = CATALOG[sku];
  if (sku !== 'BIRCH-PALLET') return spec.reserveLoc ?? spec.pickLoc;
  const lowerSafe = !state.closed.BAY_1 && (!state.flood || state.flood.resolvedAt > 0);
  return lowerSafe && onHand(state, 'BAY1_LOW', sku) < spec.shelfCap ? 'BAY1_LOW' : 'BAY1_HIGH';
}

/** Books a pallet into sellable stock. This is the moment it counts as received. */
export function putAway(state: SimState, p: Pick<Pallet, 'id' | 'sku' | 'units'>, loc: StockLoc = homeFor(state, p.sku)): StockLoc {
  addStock(state, loc, p.sku, p.units, [p.id, p.units]);
  state.flow[p.sku].received += p.units;
  return loc;
}

// ---------------------------------------------------------------- what became of it

const STORIES = 140;

export const storyOf = (state: SimState, id: number): PalletStory | undefined => {
  // Newest last, and usually the one being asked about.
  for (let i = state.stories.length - 1; i >= 0; i--) if (state.stories[i].id === id) return state.stories[i];
  return undefined;
};

export function openStory(state: SimState, p: Pallet, dock: number, order: number, by: string): PalletStory {
  const story: PalletStory = {
    id: p.id, sku: p.sku, units: p.units, dock, order, offAt: state.tick, offBy: by, checkedAt: 0, checkedBy: '', hurt: false,
    putAt: 0, putBy: '', loc: null, shelvedAt: 0, shelvedBy: '', sold: 0, soldAt: 0, soldTo: '', soldLane: 0,
  };
  state.stories.push(story);
  if (state.stories.length > STORIES) state.stories.splice(0, state.stories.length - STORIES);
  return story;
}

/** Notes that part of a pallet reached the shelf customers pick from. */
export function noteShelved(state: SimState, lots: readonly number[], by: string): void {
  for (let i = 0; i < lots.length; i += 2) {
    const story = lots[i] ? storyOf(state, lots[i]) : undefined;
    if (story && !story.shelvedAt) {
      story.shelvedAt = state.tick;
      story.shelvedBy = by;
    }
  }
}

export function noteSold(state: SimState, lot: number, to: string, lane: number): void {
  const story = lot ? storyOf(state, lot) : undefined;
  if (!story) return;
  story.sold++;
  // Sold with a crushed corner and nobody said so. They will be back.
  if (story.hurt && story.loc !== 'SECOND') state.comebacks += 0.4;
  story.soldAt = state.tick;
  story.soldTo = to;
  story.soldLane = lane;
}
