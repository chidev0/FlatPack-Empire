/**
 * The crowd. Each shopper wants one to three things. They park, come in, look
 * at rooms, eat, pick from shelves, queue, pay, and take it all back to the
 * car. The only "AI" is the logistic purchase utility from spec section 3,
 * compared against one fixed draw per person.
 *
 * One person is one record from the road to the road. Nothing here ever swaps
 * a shopper for another, and nothing takes their things away but the till.
 */
import { busWaiting, carById, claims, driveIn, driveOff, freeBay, mindTheCar, parkNow } from './arrivals.ts';
import { CATALOG, SKUS, type Sku } from './catalog.ts';
import { cartNeedsWideLane, expectedWait, joinLane, onSold, shopperById, shortestLane, tailOf } from './checkout.ts';
import { CONFIG } from './config.ts';
import { avoidThings, displayAppeal } from './display.ts';
import { bookRefund, bookSale, clamp01, purchaseProbability, shelfPrice } from './economy.ts';
import { inRect } from './geometry.ts';
import { addStock, availability, noteSold, onHand, shelfUnits, takeLots, toDamages } from './inventory.ts';
import { ZONES, type ZoneId } from './layout.ts';
import { feed } from './log.ts';
import { joinLunch, leaveLunch, lunchWait, sellPlate, tickLunch } from './lunch.ts';
import { effortBetween, ON_FOOT, WITH_CART, type Mode } from './nav.ts';
import { FIRST_NAMES, INITIALS } from './names.ts';
import {
  ALL_LOOKS, bayPlace, BUS_QUEUE, CARTS, DOOR_BACK, DOOR_IN, DOOR_OUT, DOWNSTAIRS, FLATBEDS, FRONT, LOOKS_BY_SKU, LUNCH_SPOTS, ORDERS, PICKS_BY_SKU, type Poi, POIS,
  RETURN_DESKS, ROADS, SEATS, SHELTERS, UPSTAIRS,
} from './pois.ts';
import { isLive, openRestock } from './tasks.ts';
import { CLOSE_AT, minuteOfDay, OPEN_AT } from './time.ts';
import type { Companion, Journey, MissReason, Moment, Shopper, SimState, Stop, Trolley, Want } from './types.ts';
import { inZone, levelOf, newWalker, placeAt, sendTo, settle, step, walksThrough } from './walk.ts';

/** The rooms, not the aisles: night guests stay where the lamps are. */
const NIGHT_LOOKS = UPSTAIRS.filter((p) => p.zone !== 'LANDING' && p.zone !== 'WORKSPACES');

/** The corner by the returns desk where the dented ones get another go. */
const SECOND_ROUND = ALL_LOOKS.filter((p) => p.id.startsWith('look-second'));

/** On the premises but not in the store. */
const OUT: Partial<Record<Shopper['state'], true>> = { riding: true, arriving: true, waiting: true, outside: true, loading: true, cartBack: true, seated: true };
export const indoors = (s: Shopper): boolean => OUT[s.state] === undefined;
/** Writes a line in somebody's day. */
export function jot(state: SimState, s: Shopper, what: Moment['what'], more: Omit<Moment, 'at' | 'what' | 'place'> = {}): void {
  s.diary.push({ at: state.tick, what, place: s.place, ...more });
}
/** Somebody you could actually see: not still in the car. */
export const afoot = (s: Shopper): boolean => s.state !== 'riding' && s.state !== 'seated';
/** Carrying a tray and looking for a chair. */
export const withTray = (s: Shopper): boolean => s.state === 'walking' && s.stops[s.stop]?.kind === 'seat' && s.stops[s.stop - 1]?.kind === 'order';

// ---------------------------------------------------------------- arrivals

/** Relative footfall per opening hour, 08:00 to 22:00: a lunch peak and an after-work peak. */
const HOURLY = [0.55, 0.9, 1.35, 1.7, 1.45, 0.95, 0.8, 1.15, 1.75, 1.6, 0.95, 0.5, 0.2, 0.04];
const DAY_LENGTH = CLOSE_AT - OPEN_AT;
/** People set off before the doors open. */
const LEAD = 22;
const CUMULATIVE: Float64Array = (() => {
  const out = new Float64Array(DAY_LENGTH + 1);
  let sum = 0;
  for (let m = 0; m < DAY_LENGTH; m++) {
    sum += HOURLY[Math.floor(m / 60)];
    out[m + 1] = sum;
  }
  for (let m = 0; m <= DAY_LENGTH; m++) out[m] /= sum;
  return out;
})();

export const arrivalsBy = (planned: number, minutesOpen: number): number =>
  Math.round(planned * CUMULATIVE[Math.max(0, Math.min(DAY_LENGTH, minutesOpen))]);

/** Share of recent sales that come back, before defects and broken trust push it up. */
const RETURN_RATE = 0.025;

/** A sign at the aisle end, and everybody suddenly needs one. */
const PROMO_PULL = 1.9;

function drawWants(state: SimState): Want[] {
  const rnd = state.random;
  const lines = rnd.weighted('shopping', CONFIG.purchase.linesPerBasket) + 1;
  const appeal = displayAppeal(state.display);
  const weights = SKUS.map((sku) => {
    let w = CATALOG[sku].demandWeight;
    if (sku === 'DESK-120') w *= 0.75 + 0.5 * appeal;
    if (state.promo?.sku === sku) w *= PROMO_PULL;
    return w;
  });
  const wants: Want[] = [];
  for (let i = 0; i < lines; i++) {
    const sku = SKUS[rnd.weighted('shopping', weights)];
    if (sku === 'BISTRO-PLATE' && wants.some((w) => w.sku === sku)) continue;
    wants.push({ sku, got: false, missed: null });
  }
  return wants;
}

// ---------------------------------------------------------------- the visit

const trolleyFor = (wants: readonly Want[]): Trolley => {
  const goods = wants.filter((w) => w.sku !== 'BISTRO-PLATE');
  if (goods.length === 0) return 'none';
  if (goods.some((w) => CATALOG[w.sku].bulky || w.sku === 'DESK-120')) return 'flatbed';
  if (goods.length > 1 || goods.some((w) => w.sku === 'SHELF-70')) return 'cart';
  return 'basket';
};

const isMeal = (sku: Sku): boolean => sku === 'BISTRO-PLATE';

/** What kind of visit this is going to be. About a third have been before and know the short cut. */
function journeyFor(state: SimState, wants: readonly Want[]): Journey {
  const m = minuteOfDay(state.tick);
  if (wants.every((w) => isMeal(w.sku))) {
    const noon = m > OPEN_AT + 170 && m < OPEN_AT + 390;
    return state.random.chance('shopping', noon ? 0.86 : 0.62) ? 'lunch' : 'snack';
  }
  if (m > CLOSE_AT - 150) return 'direct';
  return state.random.chance('shopping', 0.36) ? 'direct' : 'wander';
}

function planVisit(state: SimState, journey: Journey, wants: readonly Want[], needs: Trolley, party: readonly Companion[]): Stop[] {
  const rnd = state.random;
  const stop = (p: Poi, kind: Stop['kind'], lo: number, hi: number, want = -1): Stop => ({ place: p.index, kind, dwell: rnd.int('shopping', lo, hi), want });
  const looks = (from: readonly Poi[], favour: (p: Poi) => number, n: number): Poi[] => {
    const out: Poi[] = [];
    for (let k = 0; k < n; k++) {
      const p = from[rnd.weighted('shopping', from.map(favour))];
      if (p && out.every((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) > 2.2)) out.push(p);
    }
    return out;
  };
  const byPath = (a: Poi, b: Poi): number => (a.along ?? 0) - (b.along ?? 0);
  const looking = (p: Poi): Stop => (p.rest ? stop(p, 'look', 5, 13) : stop(p, 'look', 3, 8));

  const meal = wants.findIndex((w) => isMeal(w.sku));
  const goods = wants.map((w, i) => ({ sku: w.sku, i })).filter((w) => !isMeal(w.sku));
  const lunch = (): Stop[] => [stop(LUNCH_SPOTS[0], 'order', 2, 4, meal), stop(rnd.pick('shopping', SEATS.upstairs), 'seat', 10, 22, meal)];
  const snack = (): Stop[] => [stop(rnd.pick('shopping', ORDERS.byTheDoor), 'order', 2, 4, meal), stop(rnd.pick('shopping', SEATS.byTheDoor), 'seat', 4, 9, meal)];

  if (journey === 'lunch') return lunch();
  if (journey === 'snack') return snack();

  const out: Stop[] = [];
  const upstairs = journey === 'wander';
  const upstairsMeal = meal >= 0 && upstairs && rnd.chance('shopping', 0.8);
  if (upstairs) {
    const child = party.some((c) => c.kind === 'child');
    const wanted = goods.filter(() => rnd.chance('shopping', 0.72)).flatMap(({ sku }) => {
      const at = LOOKS_BY_SKU[sku].filter((p) => p.level === 1);
      return at.length > 0 ? [rnd.pick('shopping', at)] : [];
    });
    const extra = looks(UPSTAIRS.filter((p) => p.zone !== 'LANDING'), (p) => (p.zone === 'HOME_28' ? 2.4 : p.zone === 'CHILDREN' ? (child ? 7 : 0.4) : p.rest ? 1.3 : 1), rnd.int('shopping', 1, 4));
    const rooms = [...new Set([...wanted, ...extra])].sort(byPath);
    out.push(...rooms.map(looking));
    if (upstairsMeal) out.push(...lunch());
    if (rnd.chance('shopping', 0.42)) out.push(looking(rnd.pick('shopping', UPSTAIRS.filter((p) => p.zone === 'LANDING'))));
  }

  const cups = goods.filter((g) => g.sku === 'CUP-06').map((g) => ({ p: rnd.pick('shopping', PICKS_BY_SKU[g.sku]), i: g.i }));
  const heavy = needs === 'flatbed';
  if (!heavy && needs !== 'none') out.push(stop(rnd.pick('shopping', upstairs || cups.length > 0 ? CARTS.slice(0, 4) : CARTS.slice(4)), 'cart', 1, 3));
  const hall = upstairs ? looks(DOWNSTAIRS, () => 1, rnd.int('shopping', 0, 3)) : [];
  const market = [...hall.map((p) => ({ p, s: looking(p) })), ...cups.map(({ p, i }) => ({ p, s: stop(p, 'pick', 2, 5, i) }))];
  out.push(...market.sort((a, b) => byPath(a.p, b.p)).map((m) => m.s));
  if (heavy) out.push(stop(rnd.pick('shopping', FLATBEDS), 'cart', 1, 3));

  const picks = goods.filter((g) => g.sku !== 'CUP-06').map((g) => stop(rnd.pick('shopping', PICKS_BY_SKU[g.sku]), 'pick', 2, 6, g.i));
  out.push(...nearestFirst(picks, 0, -2.5), { place: 0, kind: 'till', dwell: 0, want: -1 });
  out.push(stop(rnd.pick('shopping', SECOND_ROUND), 'second', 3, 7));
  if (meal >= 0 && !upstairsMeal) out.push(...snack());
  return out;
}

/** Always the closest thing next. People do not zig-zag across a store on purpose. */
function nearestFirst(stops: readonly Stop[], x: number, z: number): Stop[] {
  const left = [...stops];
  const out: Stop[] = [];
  while (left.length > 0) {
    let best = 0;
    let bestD = Infinity;
    left.forEach((stop, i) => {
      const p = POIS[stop.place];
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    const [next] = left.splice(best, 1);
    out.push(next);
    ({ x, z } = POIS[next.place]);
  }
  return out;
}

/** They will be at the restaurant an hour or so after they turn in at the gate. */
function hungry(state: SimState): boolean {
  const m = minuteOfDay(state.tick) - OPEN_AT + 70;
  const noon = m > 190 && m < 350;
  const evening = m > 560 && m < 680;
  return state.random.chance('shopping', noon ? 0.85 : evening ? 0.45 : 0.1);
}

/** Who they brought. Sofas are chosen by committee. */
function partyFor(state: SimState, journey: Journey): Companion[] {
  const rnd = state.random;
  if (journey === 'return' || journey === 'night') return [];
  const roll = rnd.next('spawn');
  const one = (kind: Companion['kind']): Companion => ({ kind, look: rnd.int('spawn', 0, 1 << 24) });
  if (roll < 0.52) return [];
  if (roll < 0.76) return [one('partner')];
  if (roll < 0.86) return [one('friend')];
  if (roll < 0.94) return [one('child')];
  if (roll < 0.97) return [one('partner'), one('child')];
  return [one('elder')];
}

export interface Arrival {
  wants?: Want[];
  journey?: Journey;
  travel?: Shopper['travel'];
  /** Already counted at the door, for people who come by the busload. */
  counted?: boolean;
}

export function spawnShopper(state: SimState, how: Arrival = {}): Shopper {
  const rnd = state.random;
  const returner = !how.wants && rnd.chance('shopping', returnShare(state));
  const wants = how.wants ?? (returner ? [] : drawWants(state));
  // Upstairs smells of dinner at the hours when that matters, whatever the list says.
  if (!how.wants && !returner && wants.length < 3 && hungry(state) && !wants.some((w) => isMeal(w.sku))) wants.push({ sku: 'BISTRO-PLATE', got: false, missed: null });
  const journey = how.journey ?? (returner ? 'return' : journeyFor(state, wants));
  const party = partyFor(state, journey);
  const needs = returner ? 'cart' : trolleyFor(wants);
  const stops: Stop[] = returner
    ? [{ place: rnd.pick('shopping', RETURN_DESKS).index, kind: 'returns', dwell: rnd.int('shopping', 5, 10), want: -1 }]
    : planVisit(state, journey, wants, needs, party);
  if (!how.counted) state.day.visitors++;
  return enter(state, returner ? 'returner' : 'shopper', journey, wants, stops, needs, party, how.travel);
}

/** Night guests come for the rooms, take no trolley, join no queue, and are in nobody's numbers. */
export function spawnGuest(state: SimState): Shopper {
  const rnd = state.random;
  const stops: Stop[] = [];
  for (let i = rnd.int('night', 3, 6); i > 0; i--) {
    const p = rnd.pick('night', NIGHT_LOOKS);
    if (stops.every((s) => s.place !== p.index)) stops.push({ place: p.index, kind: 'look', dwell: rnd.int('night', 9, 26), want: -1 });
  }
  stops.sort((a, b) => (POIS[a.place].along ?? 0) - (POIS[b.place].along ?? 0));
  return enter(state, 'guest', 'night', [], stops, 'none', [], rnd.chance('night', 0.5) ? 'car' : 'foot');
}

function enter(
  state: SimState, kind: Shopper['kind'], journey: Journey, wants: Want[], stops: Stop[], needs: Trolley, party: Companion[], travel?: Shopper['travel'],
): Shopper {
  const rnd = state.random;
  const s: Shopper = {
    ...newWalker(rnd.range('spawn', -0.25, 1)),
    id: ++state.ids.shopper,
    name: `${rnd.pick('spawn', FIRST_NAMES)} ${INITIALS[rnd.int('spawn', 0, INITIALS.length)]}.`,
    look: rnd.int('spawn', 0, 1 << 24),
    kind,
    journey,
    party,
    pace: CONFIG.movement.shopper * rnd.range('spawn', 0.86, 1.16) * (party.some((c) => c.kind === 'child' || c.kind === 'elder') ? 0.9 : 1),
    wheels: rnd.chance('spawn', 0.035),
    travel: 'foot',
    car: 0,
    state: 'arriving',
    stops,
    stop: 0,
    timer: 0,
    wants,
    resolve: rnd.next('shopping'),
    cart: [],
    lots: [],
    bought: [],
    trolley: 'none',
    needs,
    spent: 0,
    mood: clamp01(0.5 + 0.2 * state.reputation.quality + rnd.range('spawn', -0.14, 0.12)),
    patience: rnd.int('spawn', 26, 52),
    lane: 0,
    queuedAt: 0,
    enteredAt: state.tick,
    thought: '',
    helped: false,
    lostAt: 0,
    diary: [],
  };
  s.thought = openingThought(s);
  state.shoppers.push(s);

  const roll = rnd.next('traffic');
  // Nobody takes a wardrobe home on line 7. Twice.
  s.travel = travel ?? (needs === 'flatbed' || kind === 'returner' || roll < 0.62 ? 'car' : roll < 0.86 ? 'bus' : 'foot');
  if (s.travel === 'car') {
    const bay = freeBay(state);
    if (bay < 0) s.travel = 'foot';
    else {
      s.car = driveIn(state, s.id, bay).id;
      s.state = 'riding';
      placeAt(s, bayPlace(bay));
      jot(state, s, 'came');
      return s;
    }
  }
  if (s.travel === 'bus') {
    // They are on it already; `alight` puts them down.
    s.state = 'riding';
    placeAt(s, BUS_QUEUE[s.id % BUS_QUEUE.length]);
    jot(state, s, 'came');
    return s;
  }
  placeAt(s, ROADS[s.id % ROADS.length]);
  jot(state, s, 'came');
  setOff(state, s);
  return s;
}

/** Puts somebody straight into the store, car and all. For stories that start in the middle. */
export function already(state: SimState, s: Shopper, at: Poi): void {
  const car = carById(state, s.car);
  if (car) parkNow(car);
  placeAt(s, at);
  s.enteredAt = state.tick;
  jot(state, s, 'in');
}

/** Yesterday's sales drive today's returns, amplified by any claim that turned out to be untrue. */
function returnShare(state: SimState): number {
  const h = state.money.history;
  if (h.length === 0 || state.day.plannedVisitors === 0) return 0;
  const broken = state.claims.some((c) => c.discoveredAt > 0 && state.tick - c.discoveredAt < 5 * 1440) ? 0.03 : 0;
  const rate = RETURN_RATE + broken + 0.03 * Math.max(0, 0.5 - state.reputation.quality);
  const unitsYesterday = h[h.length - 1].revenue / 8500;
  return Math.min(0.14, (unitsYesterday * rate + state.comebacks) / state.day.plannedVisitors);
}

// ---------------------------------------------------------------- thoughts

const FIND: Record<Sku, string> = {
  'SHELF-70': 'Two of those cube shelves would fix the hallway.',
  'DESK-120': 'A desk that fits under the window. That’s all I’m asking.',
  'SOFA-300': 'If that sofa is as deep as it looks, I’m not getting up.',
  'WARD-210': 'Sliding doors. The bedroom finally makes sense.',
  'MIRR-80': 'A mirror by the door. Then maybe I’ll leave on time.',
  'LAMP-40': 'Something warm for the desk. Not another ceiling light.',
  'BIRCH-PALLET': 'Enough birch for the whole workshop.',
  'BISTRO-PLATE': 'I came for lunch. The furniture is a bonus.',
  'CUP-06': 'Six cups. We break about one a year.',
};
/** What a room does to people, by room. */
const ROOMS: Partial<Record<ZoneId, readonly string[]>> = {
  HOME_28: ['Twenty-eight square metres. Somebody could be happy in here.', 'There’s a dent in the bed. I like whoever lives here.', 'The calendar’s right. Who changes the calendar?'],
  LANDING: ['Oh. It keeps going.', 'You are here. My box is there. Fine.', 'So that’s where they keep the rest of it.'],
  KITCHENS: ['Every drawer in our kitchen sticks. This one doesn’t.', 'I would cook. In this one, I would cook.'],
  CHILDREN: ['She’s been in the tent for ten minutes. It’s very quiet.', 'We could get one bunk bed and have a second child later.'],
  BEDROOMS: ['Just for a second. Shoes off.', 'It’s softer than ours. Don’t tell anyone I said that.'],
  WORKSPACES: ['If I had this desk I would answer emails.', 'It goes up and down. Everything should go up and down.'],
  RESTAURANT: ['You can see the harbour from here. And our car.'],
};
const AFTER_HOURS = [
  'It’s nicer like this. You can hear the lamps.',
  'A friend said ask for the grey page. Which one is the grey page?',
  'My grandmother had this chair. They said nobody made it anymore.',
  'Cash. No box, no manual. I’ll work it out.',
  'Nobody’s told me to hurry. When did that last happen?',
  'If anyone asks, I’m walking the dog.',
];
const openingThought = (s: Shopper): string => {
  if (s.kind === 'returner') return 'It wobbled. I have the receipt somewhere.';
  if (s.kind === 'guest') return AFTER_HOURS[s.id % AFTER_HOURS.length];
  return s.wants.length > 0 ? FIND[s.wants[0].sku] : 'Just looking. That’s what I said last time.';
};

export function react(s: Shopper, thought: string, mood: number): void {
  s.thought = thought;
  s.mood = clamp01(s.mood + mood);
}

// ---------------------------------------------------------------- itinerary

export const zoneClosed = (state: SimState, zone: ZoneId): boolean => state.closed[zone] !== undefined;
const modeOf = (s: Shopper): Mode => (s.wheels || s.trolley === 'cart' || s.trolley === 'flatbed' ? WITH_CART : ON_FOOT);

/** Shoppers go round a rope. Crew step over it. When there is no way at all, they stop and look for somebody to ask. */
function send(state: SimState, s: Shopper, to: Poi): boolean {
  if (sendTo(s, to, modeOf(s), Object.keys(state.closed) as ZoneId[])) {
    s.lostAt = 0;
    return true;
  }
  s.state = 'lost';
  s.timer = 6;
  if (s.lostAt > 0) return false;
  s.lostAt = state.tick;
  state.day.stranded++;
  jot(state, s, 'lost');
  react(s, 'Excuse me. How do you get out of here?', -0.05);
  return false;
}

const takenBy = (state: SimState, place: number, me: Shopper): boolean =>
  state.shoppers.some((o) => o !== me && o.place === place && o.state !== 'leaving' && indoors(o));

/** The place on the list, or one just like it that nobody is standing in. */
function roomAt(state: SimState, s: Shopper, stop: Stop): Poi | null {
  const p = POIS[stop.place];
  if (stop.kind === 'seat') {
    const all = p.level === 1 ? SEATS.upstairs : SEATS.byTheDoor;
    if (!takenBy(state, p.index, s)) return p;
    const free = all.filter((q) => !takenBy(state, q.index, s));
    return free.length > 0 ? free[s.id % free.length] : null;
  }
  if (!takenBy(state, p.index, s)) return p;
  const like =
    stop.kind === 'pick' && p.sku ? PICKS_BY_SKU[p.sku]
    : stop.kind === 'cart' ? (p.id.startsWith('flat') ? FLATBEDS : CARTS.filter((q) => q.zone === p.zone))
    : stop.kind === 'returns' ? RETURN_DESKS
    : stop.kind === 'order' ? ORDERS.byTheDoor
    : [];
  let best: Poi | null = null;
  for (const q of like) {
    if (takenBy(state, q.index, s) || zoneClosed(state, q.zone)) continue;
    if (!best || Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(best.x - p.x, best.z - p.z)) best = q;
  }
  return best ?? p;
}

export function goToStop(state: SimState, s: Shopper): void {
  while (s.stop < s.stops.length) {
    const next = s.stops[s.stop];
    if (next.kind === 'till') {
      if (s.cart.length > 0) {
        headForTills(state, s);
        return;
      }
      s.stop++;
      continue;
    }
    // Decided over the menu, not after twenty minutes in the line.
    if (next.kind === 'order' && !fancies(state, s, next.want)) {
      s.stop += 2;
      continue;
    }
    if (next.kind === 'cart' && (s.trolley !== 'none' || !stillShopping(s))) {
      s.stop++;
      continue;
    }
    if (next.kind === 'second') {
      // Worth a detour only if the thing they went without is standing there at half price.
      next.want = s.wants.findIndex((w) => !w.got && w.missed !== null && onHand(state, 'SECOND', w.sku) > 0);
      if (next.want < 0) {
        s.stop++;
        continue;
      }
    }
    const upstairsMeal = next.kind === 'order' && POIS[next.place].level === 1;
    const place = upstairsMeal ? LUNCH_SPOTS[Math.min(state.lunch.line.length, LUNCH_SPOTS.length - 1)] : roomAt(state, s, next);
    if (!place) {
      react(s, 'A tray, a plate, and nowhere to sit.', -0.08);
      s.stop++;
      continue;
    }
    if (!upstairsMeal) next.place = place.index;
    if (!zoneClosed(state, place.zone)) {
      s.state = 'walking';
      send(state, s, place);
      return;
    }
    if (next.kind === 'pick') {
      miss(state, s, next.want, 'closed');
      if (place.zone === 'BAY_1' && state.flood) {
        const sku = s.wants[next.want].sku;
        state.flood.lostMargin += Math.round(CATALOG[sku].refPrice * CONFIG.finance.grossMargin);
      }
    }
    s.stop++;
  }
  headForTills(state, s);
}

const stillShopping = (s: Shopper): boolean => s.wants.some((w) => !isMeal(w.sku) && !w.got && !w.missed);

export function headForTills(state: SimState, s: Shopper): void {
  if (s.cart.length === 0) {
    leave(state, s);
    return;
  }
  const lane = shortestLane(state, cartNeedsWideLane(s.cart));
  if (!lane) {
    abandon(state, s, 'Every till is shut. Unbelievable.');
    return;
  }
  s.state = 'toQueue';
  s.lane = lane.id;
  send(state, s, tailOf(state, lane));
}

export function leave(state: SimState, s: Shopper): void {
  s.state = 'leaving';
  s.lane = 0;
  // The baskets live by the tills.
  if (s.trolley === 'basket') s.trolley = 'none';
  // Out past the tills with a trolley; otherwise whichever door is nearer.
  const here = POIS[s.place];
  const back = s.bought.length === 0 && s.trolley === 'none' && here && effortBetween(here, DOOR_BACK) + 8 < effortBetween(here, DOOR_OUT);
  send(state, s, back ? DOOR_BACK : DOOR_OUT);
}

function miss(state: SimState, s: Shopper, want: number, reason: MissReason): void {
  const w = s.wants[want];
  if (!w || w.got || w.missed) return;
  w.missed = reason;
  jot(state, s, 'without', { sku: w.sku, why: reason });
  state.day.lostSales += shelfPrice(state, w.sku);
}

/** Gives up on the basket. Goods go back on the shelf they came from. */
function abandon(state: SimState, s: Shopper, thought: string): void {
  s.cart.forEach((sku, i) => {
    addStock(state, CATALOG[sku].pickLoc, sku, 1, [s.lots[i] ?? 0, 1]);
    state.day.lostSales += shelfPrice(state, sku);
  });
  jot(state, s, 'gaveUp', { n: s.cart.length, waited: s.queuedAt ? state.tick - s.queuedAt : 0 });
  s.cart = [];
  s.lots = [];
  s.wants.forEach((w) => {
    if (w.got && !isMeal(w.sku)) {
      w.got = false;
      w.missed = 'queue';
    }
  });
  state.day.abandoned++;
  react(s, thought, -0.25);
  s.stop = s.stops.length;
  leave(state, s);
}

/** Quality as the shopper sees it: is it on the shelf, does this store have a good name, does the claim impress? */
export function perceivedQuality(state: SimState, sku: Sku): number {
  const claimed = state.claims.some((c) => c.active && c.sku === sku) ? 0.12 : 0;
  return clamp01(0.55 * availability(state, sku) + 0.45 * (0.5 + 0.5 * state.reputation.quality) + claimed);
}

export function buyChance(state: SimState, sku: Sku): number {
  const wait = isMeal(sku) ? Math.min(14, 1 + lunchWait(state) * 0.35) : expectedWait(state);
  return purchaseProbability(perceivedQuality(state, sku), state.priceMultiplier[sku], wait);
}

/** Is it there, and is it worth it? Records why not. */
function fancies(state: SimState, s: Shopper, want: number): boolean {
  const w = s.wants[want];
  if (!w || w.missed) return false;
  if (w.got) return true;
  state.day.availabilitySum += availability(state, w.sku);
  state.day.availabilityCount++;
  if (shelfUnits(state, w.sku) <= 0) {
    miss(state, s, want, 'stockout');
    state.day.stockouts++;
    if (!state.day.stockoutSkus.includes(w.sku)) {
      state.day.stockoutSkus.push(w.sku);
      feed(state, 'warn', 'box', `Stockout: ${w.sku}`, `${s.name} left without one`, POIS[s.place].zone);
    }
    const reserve = CATALOG[w.sku].reserveLoc && onHand(state, CATALOG[w.sku].reserveLoc as 'BAY2', w.sku) > 0;
    react(s, w.sku === 'DESK-120' ? 'The desk comes in three boxes. I can only find two.' : reserve ? 'The label’s here. The box isn’t. Is there one out the back?' : 'Empty shelf. Of course it is.', -0.16);
    return false;
  }
  if (s.resolve >= buyChance(state, w.sku)) {
    w.missed = 'price';
    jot(state, s, 'without', { sku: w.sku, why: 'price' });
    react(s, state.priceMultiplier[w.sku] > 1.02 ? 'That was cheaper last month.' : 'Not today. Maybe after payday.', -0.05);
    return false;
  }
  return true;
}

function decide(state: SimState, s: Shopper, want: number): boolean {
  if (!fancies(state, s, want)) return false;
  const w = s.wants[want];
  // Both hands and a chin will do for one box. Not for a wardrobe.
  if (CATALOG[w.sku].bulky && s.trolley !== 'flatbed') {
    miss(state, s, want, 'closed');
    react(s, 'It weighs sixty kilos and there isn’t a flatbed in the building.', -0.14);
    return false;
  }
  const taken = takeLots(state, CATALOG[w.sku].pickLoc, w.sku, 1);
  s.cart.push(w.sku);
  s.lots.push(taken.lots[0]);
  jot(state, s, 'got', { sku: w.sku, n: taken.lots[0] });
  w.got = true;
  return true;
}

// ---------------------------------------------------------------- per-tick

/** Reached the place on the list. */
function arrive(state: SimState, s: Shopper): void {
  const stop = s.stops[s.stop];
  const place = POIS[s.place];
  s.yaw = place.face;
  s.timer = stop.dwell;
  switch (stop.kind) {
    case 'look':
      jot(state, s, 'look');
      s.state = 'looking';
      break;
    case 'second':
      s.state = 'looking';
      break;
    case 'cart':
      s.state = 'fetching';
      break;
    case 'pick':
      s.state = 'picking';
      break;
    case 'order':
      if (place.level === 1) joinLunch(state, s);
      else s.state = 'ordering';
      break;
    case 'seat':
      s.state = 'eating';
      break;
    default:
      s.state = 'atReturns';
  }
}

/** Finds a trolley, or finds out what it is like without one. */
function fetchTrolley(state: SimState, s: Shopper): boolean {
  const park = state.trolleys;
  if (s.needs === 'basket') s.trolley = 'basket';
  else if (s.needs === 'flatbed' && park.flatbeds > 0) {
    park.flatbeds--;
    s.trolley = 'flatbed';
  } else if (s.needs === 'cart' && park.carts > 0) {
    park.carts--;
    s.trolley = 'cart';
  } else if (s.timer > -9) {
    s.thought = s.needs === 'flatbed' ? 'No flatbeds. They’ll be outside, in the snow, all of them.' : 'Not one trolley. Not one.';
    s.mood = clamp01(s.mood - 0.012);
    return false;
  } else {
    // Settled for a basket and a sore shoulder.
    s.trolley = 'basket';
    state.day.stranded++;
    s.mood = clamp01(s.mood - 0.06);
  }
  jot(state, s, 'trolley', { n: s.trolley === 'flatbed' ? 2 : s.trolley === 'cart' ? 1 : 0 });
  return true;
}

function finishStop(state: SimState, s: Shopper): void {
  const stop = s.stops[s.stop];
  const place = POIS[stop.place];
  switch (stop.kind) {
    case 'look': {
      const lines = ROOMS[place.zone];
      if (s.kind === 'guest') react(s, AFTER_HOURS[(s.id + s.stop + 1) % AFTER_HOURS.length], 0.015);
      else react(s, lines && (s.id + s.stop) % 2 === 0 ? lines[(s.id + s.stop) % lines.length] : s.thought, 0.015);
      break;
    }
    case 'cart':
      if (!fetchTrolley(state, s)) return;
      break;
    case 'pick':
      if (decide(state, s, stop.want)) react(s, s.cart.length > 1 ? 'That’s two. We said one.' : 'Got it. Now, which box is the heavy one?', 0.04);
      break;
    case 'order':
      if (place.level === 0) {
        if (!snackBarStaffed(state)) {
          if (s.timer > -8) return;
          miss(state, s, stop.want, 'queue');
          state.day.lunchLost++;
          react(s, 'There’s a bell. Nobody comes when you ring the bell.', -0.08);
          s.stop++;
          break;
        }
        plate(state, s);
        return;
      }
      break;
    case 'second':
      secondRound(state, s, stop.want);
      break;
    case 'seat':
      react(s, place.level === 1 ? 'All right. Now I can face the warehouse.' : 'Mustard on the scarf. Worth it.', 0.04);
      break;
    case 'returns':
      processReturn(state, s);
      break;
  }
  s.stop++;
  goToStop(state, s);
}

/** Half price, honest ticket, one new corner bracket. Paid for at the returns desk. */
function secondRound(state: SimState, s: Shopper, want: number): void {
  const w = s.wants[want];
  const taken = w ? takeLots(state, 'SECOND', w.sku, 1) : null;
  if (!w || !taken || taken.units === 0) return;
  const price = Math.round(shelfPrice(state, w.sku) / 2);
  bookSale(state, w.sku, price);
  state.flow[w.sku].sold++;
  noteSold(state, taken.lots[0], s.name, 0);
  state.day.seconds++;
  jot(state, s, 'got', { sku: w.sku, n: taken.lots[0], paid: price });
  w.got = true;
  w.missed = null;
  s.bought.push(w.sku);
  s.spent += price;
  react(s, 'Half price, and they wrote on the ticket what was wrong with it.', 0.12);
}

const snackBarStaffed = (state: SimState): boolean => state.staff.some((p) => p.onDuty && !p.clockingOff && !p.lane && !p.task && p.at >= p.path.length && POIS[p.place].id === 'post-snack');

/** A plate changes hands, upstairs or by the door. */
function plate(state: SimState, s: Shopper): void {
  const stop = s.stops[s.stop];
  const w = s.wants[stop.want];
  if (sellPlate(state, s)) {
    onSold(state, 'BISTRO-PLATE');
    jot(state, s, 'eat', { sku: 'BISTRO-PLATE', paid: shelfPrice(state, 'BISTRO-PLATE') });
    w.got = true;
    if (s.wants.every((x) => isMeal(x.sku))) state.day.buyers++;
    react(s, POIS[stop.place].level === 1 ? 'Hot plate, window seat. The sofa can wait.' : 'One coin, one bun, no regrets.', 0.06);
    s.stop++;
  } else {
    miss(state, s, stop.want, 'stockout');
    react(s, 'They’ve run out. Of lunch.', -0.14);
    s.stop += 2;
  }
  goToStop(state, s);
}

function processReturn(state: SimState, s: Shopper): void {
  const rnd = state.random;
  const goods = SKUS.filter((sku) => !isMeal(sku));
  const sku = goods[rnd.weighted('shopping', goods.map((g) => CATALOG[g].demandWeight))];
  // Some of these are the ones that went out with a crushed corner.
  const ours = state.comebacks >= 1;
  if (ours) state.comebacks -= 1;
  const resellable = !ours && rnd.chance('shopping', 0.6);
  jot(state, s, 'returned', { sku, paid: shelfPrice(state, sku) });
  bookRefund(state, sku, shelfPrice(state, sku), resellable);
  state.flow[sku].refunded++;
  if (resellable) addStock(state, CATALOG[sku].pickLoc, sku, 1);
  else {
    toDamages(state, sku, 1, 'RETURN');
    state.flow[sku].writtenOff++;
  }
  if (ours) react(s, 'The corner was crushed before I ever opened it. Somebody here knew that.', -0.12);
  else react(s, 'No argument, just a refund. Fine. I’ll be back.', 0.1);
}

function waitInQueue(state: SimState, s: Shopper): void {
  const waited = state.tick - s.queuedAt;
  if (waited > 6) {
    s.mood = clamp01(s.mood - 0.012);
    if (s.mood < 0.42) s.thought = 'This line hasn’t moved. This is taking too long.';
    else if (waited > 10) s.thought = 'Next time I’m bringing a book.';
  }
  if (waited > s.patience) {
    const lane = state.lanes[s.lane - 1];
    lane.queue.remove(s.id);
    abandon(state, s, 'Forget it. I’m leaving the trolley here.');
  }
}

function waitForLunch(state: SimState, s: Shopper): void {
  const waited = state.tick - s.queuedAt;
  if (waited > 5) {
    s.mood = clamp01(s.mood - 0.01);
    if (waited > 9) s.thought = state.lunch.servers < 0.5 ? 'There’s nobody serving. There’s a queue, and nobody serving.' : 'It smells wonderful. It’s been smelling wonderful for a while.';
  }
  if (waited > 14 + s.patience * 0.4) {
    leaveLunch(state, s);
    miss(state, s, s.stops[s.stop].want, 'queue');
    state.day.lunchLost++;
    react(s, 'I’ll eat at home.', -0.14);
    s.stop += 2;
    goToStop(state, s);
  }
}

// ---------------------------------------------------------------- coming and going

const openNow = (state: SimState, s: Shopper): boolean => {
  const m = minuteOfDay(state.tick);
  return s.kind === 'guest' ? state.night.open : m >= OPEN_AT && m < CLOSE_AT;
};

const wayIn = (s: Shopper): Poi => (s.journey === 'snack' ? DOOR_OUT : DOOR_IN);

/** Out of the car, off the bus, or along the pavement. */
function setOff(state: SimState, s: Shopper): void {
  s.state = 'arriving';
  const early = !openNow(state, s) && s.kind !== 'guest';
  send(state, s, early ? FRONT[s.id % FRONT.length] : wayIn(s));
}

function goHome(state: SimState, s: Shopper): void {
  const car = carById(state, s.car);
  // Nothing on it, or nowhere to take it: the shelter by the door will do.
  if ((!car || s.bought.length === 0) && s.trolley !== 'none') {
    s.state = 'cartBack';
    send(state, s, SHELTERS[0]);
    return;
  }
  s.state = 'outside';
  s.timer = 0;
  send(state, s, car ? bayPlace(car.bay) : s.travel === 'bus' ? BUS_QUEUE[s.id % BUS_QUEUE.length] : ROADS[s.id % ROADS.length]);
}

function dropTrolley(state: SimState, s: Shopper): void {
  const k = SHELTERS.findIndex((p) => p.index === s.place);
  const shelter = state.trolleys.out[Math.max(0, k)];
  if (s.trolley === 'flatbed') shelter.flatbeds++;
  else if (s.trolley === 'cart') shelter.carts++;
  s.trolley = 'none';
}

/** Standing by the car, at the stop, or at the end of the pavement. True when they are gone for good. */
function atTheKerb(state: SimState, s: Shopper): void {
  const car = carById(state, s.car);
  if (car) {
    s.yaw = POIS[s.place].face;
    if (s.bought.length > 0 || s.trolley !== 'none') {
      s.state = 'loading';
      s.timer = 2 + Math.min(9, s.bought.length * 3);
      car.boot = true;
    } else {
      s.state = 'seated';
      driveOff(car);
    }
    return;
  }
  if (s.travel === 'bus') {
    s.yaw = POIS[s.place].face;
    if (busWaiting(state)) s.state = 'seated';
    return;
  }
  s.state = 'seated';
}

function tickOne(state: SimState, s: Shopper, taken: ReturnType<typeof claims>): void {
  settle(s);
  // Look left, look right, look left again.
  const cross = (distance: number): boolean => (s.z <= 48 || taken.length === 0 || !mindTheCar(taken, s, distance)) && step(s, distance);
  const pace = s.pace * (s.trolley === 'flatbed' ? 0.9 : 1);
  switch (s.state) {
    case 'riding': {
      const car = carById(state, s.car);
      if (car) {
        if (car.phase === 'parked') setOff(state, s);
      } else if (state.bus.phase === 'stopped' && state.bus.aboard > 0 && s.id % 2 === state.tick % 2) {
        placeAt(s, BUS_QUEUE[s.id % BUS_QUEUE.length]);
        setOff(state, s);
      }
      break;
    }
    case 'arriving':
      if (!cross(pace * 1.08)) break;
      s.yaw = POIS[s.place].face;
      if (openNow(state, s)) {
        if (s.place === wayIn(s).index) {
          s.enteredAt = state.tick;
          jot(state, s, 'in');
          goToStop(state, s);
        } else send(state, s, wayIn(s));
      } else if (minuteOfDay(state.tick) < OPEN_AT && s.kind !== 'guest') {
        s.state = 'waiting';
        s.yaw = Math.PI;
      } else {
        react(s, 'Closed. The sign says closed. I can read.', -0.1);
        goHome(state, s);
      }
      break;
    case 'waiting':
      s.thought = 'It’s nice, isn’t it. The snow. Is it eight yet?';
      if (openNow(state, s) && minuteOfDay(state.tick) >= OPEN_AT + (s.id % 3)) {
        s.state = 'arriving';
        send(state, s, wayIn(s));
      }
      break;
    case 'walking':
      if (step(s, pace)) arrive(state, s);
      avoidThings(state, s);
      break;
    case 'looking':
    case 'picking':
    case 'fetching':
    case 'eating':
    case 'atReturns':
      if (--s.timer <= 0) finishStop(state, s);
      break;
    case 'inLine':
      if (step(s, pace)) s.yaw = POIS[s.place].face;
      waitForLunch(state, s);
      break;
    case 'ordering':
      if (step(s, pace)) s.yaw = POIS[s.place].face;
      if (POIS[s.place].level === 0) {
        if (--s.timer <= 0) finishStop(state, s);
      } else waitForLunch(state, s);
      break;
    case 'toQueue': {
      const there = step(s, pace);
      avoidThings(state, s);
      if (!there) break;
      const lane = state.lanes[s.lane - 1];
      const best = shortestLane(state, cartNeedsWideLane(s.cart));
      if (!lane.open || (best && best !== lane && best.queue.size() + 2 <= lane.queue.size())) headForTills(state, s);
      else joinLane(state, lane, s);
      break;
    }
    case 'queued':
      if (step(s, pace)) s.yaw = POIS[s.place].face;
      waitInQueue(state, s);
      break;
    case 'paying':
      if (step(s, pace)) s.yaw = Math.PI / 2;
      break;
    case 'lost':
      // Turn on the spot, look at the signs, catch somebody's eye.
      s.yaw += 0.9;
      if (--s.timer > 0) break;
      s.stop++;
      goToStop(state, s);
      break;
    case 'leaving':
      if (step(s, pace)) {
        jot(state, s, 'out');
        if (s.kind !== 'guest') {
          state.day.finished++;
          state.day.satisfactionSum += s.mood;
          state.day.satisfactionCount++;
        }
        goHome(state, s);
      }
      avoidThings(state, s);
      break;
    case 'outside':
      if (cross(pace * 1.05)) atTheKerb(state, s);
      break;
    case 'cartBack':
      if (cross(pace)) {
        dropTrolley(state, s);
        goHome(state, s);
      }
      break;
    case 'loading': {
      if (--s.timer > 0) break;
      const car = carById(state, s.car);
      if (car) {
        car.load = [...s.bought];
        car.boot = false;
        if (s.bought.length > 0) jot(state, s, 'packed', { n: s.bought.length });
      }
      s.bought = [];
      if (s.trolley === 'none') goHome(state, s);
      else {
        s.state = 'cartBack';
        const near = SHELTERS.slice(1).reduce((a, b) => (Math.hypot(a.x - s.x, a.z - s.z) <= Math.hypot(b.x - s.x, b.z - s.z) ? a : b));
        send(state, s, near);
      }
      break;
    }
    case 'seated':
      break;
  }
}

/** Off the premises. Drivers stay on the books until the car turns out of the gate. */
const hasLeft = (state: SimState, s: Shopper): boolean => s.state === 'seated' && !carById(state, s.car);

export function tickShoppers(state: SimState): void {
  const m = minuteOfDay(state.tick);
  if (m >= OPEN_AT - LEAD && m < CLOSE_AT - LEAD) {
    const due = arrivalsBy(state.day.plannedVisitors, m - OPEN_AT + LEAD + 1);
    // A burst (a coach, a rush event) still files in a few at a time.
    for (let n = 0; state.day.visitors < due && n < 4; n++) spawnShopper(state);
  }
  if (state.shoppers.length === 0) return;
  // Whoever is on the bus when it stops gets off it.
  if (state.bus.phase === 'stopped') state.bus.aboard = state.shoppers.reduce((n, s) => n + (s.state === 'riding' && !s.car ? 1 : 0), 0);
  tickLunch(state, (id) => shopperById(state, id), (s) => plate(state, s));
  let gone = false;
  const taken = claims(state);
  for (const s of state.shoppers) {
    tickOne(state, s, taken);
    if (hasLeft(state, s)) gone = true;
  }
  if (gone) state.shoppers = state.shoppers.filter((s) => !hasLeft(state, s));
}

/** Paid, packed, and on to whatever was left of the plan. */
export function afterTills(state: SimState, s: Shopper): void {
  if (s.stops[s.stop]?.kind === 'till') s.stop++;
  goToStop(state, s);
}

/** The manager walks somebody to what they came for, or tells them straight that it is not there. */
export function guide(state: SimState, s: Shopper): { ok: boolean; text: string } {
  if (s.state === 'queued' || s.state === 'paying' || s.state === 'leaving' || !indoors(s)) return { ok: false, text: 'They are done shopping' };
  const want = s.wants.findIndex((w) => !w.got && !isMeal(w.sku));
  if (want < 0) return { ok: false, text: 'They have everything they came for' };
  const w = s.wants[want];
  if (shelfUnits(state, w.sku) > 0) {
    const spots = PICKS_BY_SKU[w.sku].filter((p) => !zoneClosed(state, p.zone));
    if (spots.length === 0) return { ok: false, text: 'That area is closed' };
    const here = POIS[s.place];
    const near = spots.reduce((a, b) => (effortBetween(here, a) <= effortBetween(here, b) ? a : b));
    if (w.missed) state.day.lostSales = Math.max(0, state.day.lostSales - shelfPrice(state, w.sku));
    w.missed = null;
    if (s.state === 'inLine' || s.state === 'ordering') leaveLunch(state, s);
    // Whatever they were doing can wait: this comes next.
    const rest = s.stops.slice(s.stop).filter((stop) => !(stop.kind === 'pick' && stop.want === want));
    if (s.state !== 'walking' && rest.length > 0 && rest[0].kind !== 'till') rest.shift();
    if (rest.every((stop) => stop.kind !== 'till')) rest.push({ place: 0, kind: 'till', dwell: 0, want: -1 });
    const wheels: Stop[] = CATALOG[w.sku].bulky && s.trolley !== 'flatbed' && !rest.some((stop) => stop.kind === 'cart') ? [{ place: FLATBEDS[0].index, kind: 'cart', dwell: 1, want: -1 }] : [];
    s.stops = [...wheels, { place: near.index, kind: 'pick', dwell: 2, want }, ...rest];
    s.stop = 0;
    react(s, 'Right this way, apparently. Somebody actually knew.', 0.16);
    s.patience += 12;
    goToStop(state, s);
    return { ok: true, text: `Showing ${s.name} to the ${w.sku}` };
  }
  const reserve = CATALOG[w.sku].reserveLoc;
  if (reserve && onHand(state, reserve, w.sku) > 0) {
    const busy = state.tasks.some((t) => isLive(t) && t.kind === 'RESTOCK' && t.sku === w.sku);
    if (!busy) openRestock(state, w.sku, 'player', 8, 3);
    react(s, 'They’re bringing one down from the back. I can wait for that.', 0.12);
    s.patience += 25;
    if (s.state === 'picking' || s.state === 'looking') s.timer += 22;
    return { ok: true, text: `None on the shelf. A ${w.sku} is coming from the back` };
  }
  react(s, 'Sold out until the truck comes. At least they told me straight.', 0.05);
  return { ok: true, text: `No ${w.sku} anywhere. Honest, at least` };
}

/** Closing time: anyone still browsing heads out. People already queuing are served. */
export function closeStore(state: SimState): void {
  for (const s of state.shoppers) {
    if (!indoors(s) || s.state === 'queued' || s.state === 'paying' || s.state === 'leaving' || (s.state === 'lost' && s.timer > 0)) continue;
    if (s.state === 'inLine' || s.state === 'ordering') leaveLunch(state, s);
    s.stop = s.stops.length;
    headForTills(state, s);
  }
}

/** Sends everyone inside a zone out and drops any stops they still had there. */
export function clearZone(state: SimState, zone: ZoneId): number {
  let moved = 0;
  const area = ZONES[zone];
  for (const s of state.shoppers) {
    if (!indoors(s) || s.state === 'queued' || s.state === 'paying') continue;
    const inside = inZone(s, area);
    const stop = s.stops[s.stop];
    const bound = stop !== undefined && stop.kind !== 'till' && POIS[stop.place].zone === zone;
    if (inside) {
      moved++;
      react(s, 'Water? In a furniture store? I’m going, I’m going.', -0.05);
    }
    if (bound) goToStop(state, s);
    else if (inside && (s.state === 'looking' || s.state === 'picking')) {
      s.stop++;
      goToStop(state, s);
    } else if ((s.state === 'walking' || s.state === 'toQueue' || s.state === 'leaving') && walksThrough(s, area.rect, area.level)) send(state, s, POIS[s.place]);
  }
  return moved;
}

/** The lamps go off, or somebody shouts. */
export function sendGuestsHome(state: SimState, thought: string): void {
  for (const s of state.shoppers) {
    if (s.kind !== 'guest' || s.state === 'leaving' || !indoors(s)) continue;
    s.stop = s.stops.length;
    s.thought = thought;
    leave(state, s);
  }
}
export const guestsInside = (state: SimState): number => state.shoppers.reduce((n, s) => n + (s.kind === 'guest' && indoors(s) ? 1 : 0), 0);

export const shoppersIn = (state: SimState, zone: ZoneId): number => {
  const area = ZONES[zone];
  let n = 0;
  for (const s of state.shoppers) if (indoors(s) && levelOf(s) === area.level && inRect(area.rect, s.x, s.z)) n++;
  return n;
};

export const shoppersInside = (state: SimState): number => {
  let n = 0;
  for (const s of state.shoppers) if (indoors(s)) n++;
  return n;
};
