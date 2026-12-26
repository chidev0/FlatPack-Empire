/**
 * Eight FIFO lanes. Customers join the shortest open queue, as the Java
 * CheckoutManager does. A line is as long as what people are pushing in it.
 */
import { CATALOG, type Sku } from './catalog.ts';
import { CONFIG } from './config.ts';
import { bookSale, clamp01, shelfPrice } from './economy.ts';
import { noteSold } from './inventory.ts';
import { LANE_COUNT, WIDE_LANES } from './layout.ts';
import { feed } from './log.ts';
import { type Poi, poi, queueAt, queueSlot, SLOT_PITCH } from './pois.ts';
import { afterTills, jot } from './shoppers.ts';
import { ArrayQueue } from './structures.ts';
import { staffById } from './tasks.ts';
import { CREW } from './nav.ts';
import type { Lane, Shopper, SimState, Staff, Trolley } from './types.ts';
import { sendTo, shuffleTo } from './walk.ts';

export const SELF_SERVICE = 'self-service';
/** You, in a borrowed tabard. */
export const MANAGER = 'manager';

/** Metres each customer keeps between themselves and whoever is ahead: a trolley is pushed, so it goes in front. */
const AHEAD: Record<Trolley, number> = { none: 0.85, basket: 0.9, cart: 1.65, flatbed: 2 };

export const createLanes = (): Lane[] =>
  Array.from({ length: LANE_COUNT }, (_, i) => ({
    id: i + 1,
    open: false,
    wide: WIDE_LANES.includes(i + 1),
    held: false,
    cashier: null,
    queue: new ArrayQueue<number>(40),
    current: null,
    served: 0,
    takings: 0,
    waitEstimate: 0,
    longQueue: false,
    faultUntil: 0,
  }));

/** Shoppers are appended with rising ids and removed in place, so the list stays sorted. */
export function shopperById(state: SimState, id: number): Shopper | undefined {
  const list = state.shoppers;
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = list[mid].id;
    if (v === id) return list[mid];
    if (v < id) lo = mid + 1;
    else hi = mid - 1;
  }
  return undefined;
}

const lengthOf = (lane: Lane): number => lane.queue.size() + (lane.current ? 1 : 0);

/** Shortest open line, counting whoever is being served; the first lane wins ties. Flatbeds need a wide lane if one is open. */
export function shortestLane(state: SimState, flatbed: boolean): Lane | null {
  const open = state.lanes.filter((l) => l.open);
  const wide = open.filter((l) => l.wide);
  const usable = flatbed && wide.length > 0 ? wide : open;
  let best: Lane | null = null;
  for (const lane of usable) if (!best || lengthOf(lane) < lengthOf(best)) best = lane;
  return best;
}

/** Nobody in a line believes a number bigger than this, so nobody is told one. */
export const waitWords = (minutes: number): string => (minutes > 45 ? 'over 45 min' : `about ${Math.max(1, Math.round(minutes))} min`);

/** Expected wait for someone deciding whether to buy, in minutes. */
export function expectedWait(state: SimState): number {
  let best = Infinity;
  for (const lane of state.lanes) if (lane.open && lane.waitEstimate < best) best = lane.waitEstimate;
  return best === Infinity ? 20 : best;
}

/** Puts somebody on a till. */
export function seatFor(lane: Lane, s: Staff): void {
  lane.cashier = s.id;
  lane.open = true;
  lane.held = false;
  s.lane = lane.id;
  s.vehicle = 'none';
  sendTo(s, poi(`cashier-${lane.id}`), CREW);
}

export function joinLane(state: SimState, lane: Lane, shopper: Shopper): void {
  lane.queue.enqueue(shopper.id);
  shopper.state = 'queued';
  shopper.lane = lane.id;
  shopper.queuedAt = state.tick;
  jot(state, shopper, 'line', { n: lane.id });
}

const eachWaiting = (state: SimState, lane: Lane, visit: (s: Shopper, back: number) => void): number => {
  // The first trolley stops at the line on the floor, not the first shoes.
  let back = -AHEAD.none;
  for (let i = 0; i < lane.queue.size(); i++) {
    const s = shopperById(state, lane.queue.slots[(lane.queue.front + i) % lane.queue.capacity] as number);
    if (!s) continue;
    back += AHEAD[s.trolley];
    visit(s, back);
    if (s.party.length > 1) back += 0.35;
  }
  return back + AHEAD.none;
};

/** Where the next person would stand. */
export const tailOf = (state: SimState, lane: Lane): Poi => queueSlot(lane.id, Math.round(eachWaiting(state, lane, () => {}) / SLOT_PITCH));

const itemTicks = (state: SimState, lane: Lane): number => {
  const [lo, hi] = CONFIG.checkout.itemTicks;
  const base = state.random.int('checkout', lo, hi + 1);
  return state.tick < lane.faultUntil ? base * 3 : base;
};

function startNext(state: SimState, lane: Lane): void {
  const shopper = shopperById(state, lane.queue.dequeue());
  if (!shopper) return;
  shopper.state = 'paying';
  shuffleTo(shopper, poi(`pay-${lane.id}`));
  const waited = state.tick - shopper.queuedAt;
  state.day.waitSum += waited;
  state.day.waitCount++;
  lane.current = { shopper: shopper.id, items: shopper.cart.length, scanned: 0, ticksLeft: itemTicks(state, lane) };
}

function complete(state: SimState, lane: Lane, shopper: Shopper): void {
  let total = 0;
  shopper.cart.forEach((sku, i) => {
    const price = shelfPrice(state, sku);
    bookSale(state, sku, price);
    state.flow[sku].sold++;
    onSold(state, sku);
    noteSold(state, shopper.lots[i] ?? 0, shopper.name, lane.id);
    total += price;
  });
  lane.takings += total;
  lane.served++;
  lane.current = null;
  state.day.buyers++;
  if (lane.cashier === MANAGER) state.hands.served++;
  // Paid for is not the same as gone: it stays on the trolley all the way to the car.
  shopper.bought = [...shopper.bought, ...shopper.cart];
  shopper.cart = [];
  shopper.lots = [];
  // The basket stays; a paper bag goes.
  if (shopper.trolley === 'basket') shopper.trolley = 'none';
  shopper.spent += total;
  jot(state, shopper, 'paid', { n: lane.id, paid: total, waited: state.tick - shopper.queuedAt });
  shopper.mood = clamp01(shopper.mood + 0.04);
  shopper.lane = 0;
  shopper.thought = shopper.mood > 0.6 ? 'Home by tonight. Building it by Sunday.' : 'Finally. Let’s just get to the car.';
  afterTills(state, shopper);
}

/** Sales of a product under a deceptive claim are chances for someone to notice. */
export function onSold(state: SimState, sku: Sku): void {
  for (const claim of state.claims) if (claim.active && claim.sku === sku) claim.exposures++;
  if (sku === 'BIRCH-PALLET' && state.flood && !state.flood.resolvedAt) state.flood.soldDuring++;
}

export const cashierReady = (state: SimState, lane: Lane): boolean => {
  if (lane.cashier === SELF_SERVICE) return true;
  if (lane.cashier === MANAGER) return state.hands.lane === lane.id;
  if (!lane.cashier) return false;
  const s = staffById(state, lane.cashier);
  if (!s || !s.onDuty || s.lane !== lane.id) return false;
  const spot = poi(`cashier-${lane.id}`);
  return Math.abs(s.x - spot.x) + Math.abs(s.z - spot.z) < 0.6;
};

export function tickCheckout(state: SimState): void {
  const c = CONFIG.checkout;
  for (const lane of state.lanes) {
    if (!lane.current && lane.queue.isEmpty()) {
      lane.waitEstimate = 0;
      lane.longQueue = false;
      continue;
    }
    if (cashierReady(state, lane)) {
      if (!lane.current) startNext(state, lane);
      else if (--lane.current.ticksLeft <= 0) {
        const tx = lane.current;
        const shopper = shopperById(state, tx.shopper);
        if (!shopper) lane.current = null;
        else if (tx.scanned < tx.items) {
          tx.scanned++;
          tx.ticksLeft = tx.scanned === tx.items ? c.paymentTicks : itemTicks(state, lane);
        } else complete(state, lane, shopper);
      }
    }

    const waiting = lane.queue.size();
    eachWaiting(state, lane, (shopper, back) => {
      const spot = queueAt(lane.id, back);
      const end = shopper.path.length;
      const [tx, tz] = shopper.at < end ? [shopper.path[end - 4], shopper.path[end - 2]] : [shopper.x, shopper.z];
      if (Math.abs(tx - spot.x) + Math.abs(tz - spot.z) > 0.3) shuffleTo(shopper, queueSlot(lane.id, Math.round(back / SLOT_PITCH)), spot.x, spot.z);
    });

    const perShopper = 7.6 * (state.tick < lane.faultUntil ? 2.6 : 1);
    lane.waitEstimate = waiting * perShopper + (lane.current ? Math.min(6, lane.current.ticksLeft + 2) : 0);
    const long = waiting >= c.longQueue || (waiting >= 3 && lane.waitEstimate > c.longWait * 2);
    if (long && !lane.longQueue) {
      feed(state, 'warn', 'queue', `Checkout ${lane.id} backup`, `${waiting} waiting, ${waitWords(lane.waitEstimate)}`, 'CHECKOUTS');
      lane.longQueue = true;
    } else if (lane.longQueue && waiting <= c.longQueue - 2) {
      lane.longQueue = false;
    }
  }
}

export const cartNeedsWideLane = (cart: readonly Sku[]): boolean => cart.some((sku) => CATALOG[sku].bulky || sku === 'DESK-120');
