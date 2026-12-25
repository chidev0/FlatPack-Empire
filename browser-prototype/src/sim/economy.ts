/** Economy formulas (spec section 3). Pure functions first, then the ledger that applies them. */
import { CATALOG, SKUS, type Sku } from './catalog.ts';
import { CONFIG } from './config.ts';
import { actOf, weekdayIndex } from './time.ts';
import type { Cents, DayLedger, DayStats, Reputation, SimState } from './types.ts';

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

/** p_buy = sigmoid(b0 + bq*q - bp*(price/ref - 1) - bw*wait) */
export function purchaseProbability(q: number, priceRatio: number, wait: number): number {
  const c = CONFIG.purchase;
  return sigmoid(c.beta0 + c.betaQ * q - c.betaP * (priceRatio - 1) - c.betaW * wait);
}

/** m(R): neutral at a reputation of 0.5. */
export const trafficMultiplier = (rep: Reputation): number =>
  CONFIG.traffic.reputationFloor +
  (CONFIG.traffic.reputationSlope * (rep.commercial + rep.people + rep.quality)) / 3;

/**
 * Pallas pressure for a day: nothing in Act I, ramping to 0.35 across Act II and
 * holding. A strong commercial name blunts it; raids and leaks sharpen it.
 */
export function pallasPressure(day: number, commercial: number, leverage: number): number {
  const act = actOf(day);
  const ramp = act === 1 ? 0 : act === 2 ? (day - 30) / 30 : 1;
  const base = CONFIG.traffic.actTwoPressure * ramp * (1.25 - 0.5 * commercial);
  return clamp(base + (act === 1 ? leverage * 0.5 : leverage), 0, CONFIG.traffic.maxPressure);
}

/** V_d = B * w_d * m(R) * (1 - pi_d) * eps_d */
export function dailyVisitors(day: number, rep: Reputation, pressure: number, noise: number): number {
  const w = CONFIG.traffic.weekday[weekdayIndex(day)];
  return CONFIG.traffic.base * w * trafficMultiplier(rep) * (1 - clamp(pressure, 0, CONFIG.traffic.maxPressure)) * noise;
}

/** H_{n+1} = lambda*H_n + S_n/k */
export const nextHeat = (heat: number, sales: Cents): number =>
  CONFIG.night.lambda * heat + sales / CONFIG.night.heatScale;

/** p_raid = sigmoid((H_n - H*) / s) */
export const raidProbability = (heat: number): number =>
  sigmoid((heat - CONFIG.night.heatThreshold) / CONFIG.night.heatSpread);

export const weeklyInterest = (debt: Cents): Cents => Math.round(debt * CONFIG.finance.weeklyInterest);

// ---------------------------------------------------------------- prices

export const shelfPrice = (state: SimState, sku: Sku): Cents =>
  Math.round(CATALOG[sku].refPrice * state.priceMultiplier[sku]);

/** Cost follows the reference price, so a markdown comes straight out of margin. */
export const unitCost = (state: SimState, sku: Sku): Cents =>
  Math.round(CATALOG[sku].refPrice * (1 - CONFIG.finance.grossMargin) * state.costMultiplier[sku]);

// ---------------------------------------------------------------- ledger

export const emptyLedger = (day: number, opening: Cents): DayLedger => ({
  day,
  opening,
  revenue: 0,
  cogs: 0,
  wages: 0,
  fixed: 0,
  interest: 0,
  night: 0,
  closing: opening,
  visitors: 0,
});

const zeroBySku = (): Record<Sku, number> => Object.fromEntries(SKUS.map((s) => [s, 0])) as Record<Sku, number>;

export const emptyStats = (): DayStats => ({
  plannedVisitors: 0,
  visitors: 0,
  finished: 0,
  buyers: 0,
  units: 0,
  lostSales: 0,
  stockouts: 0,
  abandoned: 0,
  returns: 0,
  satisfactionSum: 0,
  satisfactionCount: 0,
  waitSum: 0,
  waitCount: 0,
  availabilitySum: 0,
  availabilityCount: 0,
  plates: 0,
  lunchLost: 0,
  stranded: 0,
  snags: 0,
  seconds: 0,
  promisesKept: 0,
  promisesBroken: 0,
  quits: 0,
  honestyPenalty: 0,
  salesBySku: zeroBySku(),
  unitsBySku: zeroBySku(),
  stockoutSkus: [],
});

/** A sale books revenue and cost together, so cash on screen is always margin already earned. */
export function bookSale(state: SimState, sku: Sku, price: Cents): void {
  const cost = unitCost(state, sku);
  state.money.cash += price - cost;
  state.money.today.revenue += price;
  state.money.today.cogs += cost;
  state.day.units++;
  state.day.salesBySku[sku] += price;
  state.day.unitsBySku[sku]++;
}

/** A refund reverses the sale. Cost only comes back if the unit can go back on a shelf. */
export function bookRefund(state: SimState, sku: Sku, price: Cents, resellable: boolean): void {
  const cost = resellable ? unitCost(state, sku) : 0;
  state.money.cash -= price - cost;
  state.money.today.revenue -= price;
  state.money.today.cogs -= cost;
  state.day.returns++;
}

/** Repairs, bonuses and write-offs: held until settlement, then booked under fixed costs. */
export function bookIncidental(state: SimState, amount: Cents): void {
  state.money.incidentals += Math.round(amount);
}

export function bookNight(state: SimState, amount: Cents): void {
  state.money.cash += amount;
  state.money.today.night += amount;
}

/** Wages for the day at the hours people actually worked. */
export function wageBill(state: SimState): Cents {
  let total = 0;
  for (const s of state.staff) {
    if (s.leftOnDay) continue;
    total += s.wage * s.hours + s.wage * 1.5 * s.overtime;
  }
  return Math.round(total);
}

/**
 * C_{d+1} = C_d + Rev - COGS - Wages - Fixed - I + N.
 * Revenue, cost and night income were booked live; this posts the rest and closes the day.
 */
export function settleLedger(state: SimState, day: number): DayLedger {
  const m = state.money;
  const today = m.today;
  today.wages = wageBill(state);
  today.fixed = CONFIG.finance.fixedPerDay + m.incidentals;
  today.interest = day % 7 === 0 ? weeklyInterest(m.debt) : 0;
  m.incidentals = 0;
  m.cash -= today.wages + today.fixed + today.interest;
  today.closing = m.cash;
  today.visitors = state.day.visitors;
  m.negativeDays = m.cash < 0 ? m.negativeDays + 1 : 0;
  m.history.push(today);
  m.today = emptyLedger(day + 1, m.cash);
  return today;
}

export const netOf = (d: DayLedger): Cents => d.revenue - d.cogs - d.wages - d.fixed - d.interest + d.night;

export function salesLastDays(state: SimState, days: number): Cents {
  let sum = state.money.today.revenue;
  const h = state.money.history;
  for (let i = h.length - 1; i >= 0 && i >= h.length - (days - 1); i--) sum += h[i].revenue;
  return sum;
}
