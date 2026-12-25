/** One tick, in the order the Java core uses: clock, systems, economy, events, then win or loss. */
import { applyCommand, type Outcome } from '../commands/dispatch.ts';
import type { Command } from '../commands/types.ts';
import { createBus, createTrolleys, tickTraffic } from './arrivals.ts';
import { pickPromo, tickAsks } from './asks.ts';
import { createLanes, tickCheckout } from './checkout.ts';
import { CATALOG, SKUS, STOCK_LOCATIONS, type Sku, type StockLoc } from './catalog.ts';
import { CONFIG } from './config.ts';
import { tickDirector } from './director.ts';
import { LAYOUTS } from './display.ts';
import { dailyVisitors, emptyLedger, emptyStats, pallasPressure } from './economy.ts';
import { tickLights } from './hands.ts';
import { tickClaims, tickDrones, tickFlood } from './incidents.ts';
import { feed } from './log.ts';
import { dispatchTrucks, emptyCage, planProcurement, tickLogistics } from './logistics.ts';
import { createLunch } from './lunch.ts';
import { SimRandom } from './rng.ts';
import { closeStore, shoppersInside, tickShoppers } from './shoppers.ts';
import { createStaff, tickStaff } from './staff.ts';
import { margoVoice, openNight, runBeats, settleDay, tickNight } from './story.ts';
import { assignCrews, raiseRestocks } from './tasks.ts';
import { CLOSE_AT, dayOf, minuteOfDay, OPEN_AT, weekdayName } from './time.ts';
import type { FlowCounters, SimState, Walker } from './types.ts';
import { newLift, tickLift } from './walk.ts';

const bySku = <T>(make: (sku: Sku) => T): Record<Sku, T> => {
  const out = {} as Record<Sku, T>;
  for (const sku of SKUS) out[sku] = make(sku);
  return out;
};

export function createState(seed: number, scenario: SimState['scenario']): SimState {
  const stock = {} as SimState['stock'];
  const lots = {} as SimState['lots'];
  for (const loc of STOCK_LOCATIONS) {
    stock[loc as StockLoc] = {};
    lots[loc as StockLoc] = {};
  }
  const flow = bySku((): FlowCounters => ({ initial: 0, received: 0, sold: 0, refunded: 0, writtenOff: 0 }));
  const player = { priceAggression: 0, wageGenerosity: 0, qualityStandard: 0, riskTolerance: 0, automationBias: 0, staffEmpathy: 0 };

  const state: SimState = {
    seed,
    scenario,
    startTick: 0,
    tick: 0,
    status: 'RUNNING',
    ending: null,
    random: new SimRandom(seed),
    ids: { shopper: 0, pallet: 0, truck: 0, task: 0, fact: 0, commitment: 0, claim: 0, feed: 0, speech: 0, spill: 0, command: 0, car: 0, ask: 0 },
    money: { cash: CONFIG.finance.startingCash, debt: CONFIG.finance.startingDebt, negativeDays: 0, today: emptyLedger(1, CONFIG.finance.startingCash), history: [], incidentals: 0 },
    day: emptyStats(),
    priceMultiplier: bySku(() => 1),
    costMultiplier: bySku(() => 1),
    stock,
    lots,
    flow,
    damages: { units: bySku(() => 0), log: [] },
    demand: bySku((sku) => CONFIG.traffic.base * 0.75 * CATALOG[sku].demandWeight),
    inbound: Array.from({ length: 7 }, () => []),
    trucks: [],
    floor: [],
    freight: { sent: 0, good: 0, damaged: 0, second: 0 },
    stories: [],
    hurtPolicy: 'cage',
    comebacks: 0,
    overflowOpen: false,
    truckTier: 1,
    docksOpen: { 1: true, 2: true, 3: false },
    lanes: createLanes(),
    lunch: createLunch(),
    lift: newLift(),
    trolleys: createTrolleys(),
    cars: [],
    bus: createBus(),
    shoppers: [],
    staff: [],
    tasks: [],
    closed: {},
    flood: null,
    drones: null,
    spills: [],
    claims: [],
    display: { ...LAYOUTS.tucked, movedAt: 0, from: null },
    lights: { lobby: true, showroom: true, restaurant: true, market: true, warehouse: true, tills: true },
    promo: null,
    orderBias: bySku(() => 1),
    heldDesk: 0,
    asks: [],
    askAgain: {},
    hands: { pallet: null, from: null, lane: 0, served: 0, chores: 0 },
    player,
    playerBase: { ...player },
    decisions: [],
    reputation: { commercial: 0.5, people: 0.5, quality: 0.5 },
    pallasPressure: 0,
    pallasLeverage: 0,
    director: { tension: 8, target: 20, readyAt: {}, log: [] },
    spine: { fired: {}, offer: 'none', offerUntil: 0, squeezeUntilDay: 0, hoursCuts: 0, walkoutRisk: false, directiveOpen: false, cleanDay: false },
    night: { open: false, planned: false, heat: 0, raidChance: 0, shadowStock: 0, salesTonight: 0, raidTick: 0, raids: 0, nights: 0 },
    margo: 'GLITCHED',
    facts: [],
    commitments: [],
    feed: [],
    speech: [],
    undo: [],
    commandLog: [],
    trend: [],
  };
  for (const sku of SKUS) {
    const c = CATALOG[sku];
    setInitialStock(state, c.pickLoc, sku, Math.round(c.shelfCap * 0.88));
    if (c.reserveLoc) setInitialStock(state, c.reserveLoc, sku, Math.round(c.reserveCap * 0.62));
  }
  state.staff = createStaff(state);
  return state;
}

/** Opening stock, booked so every later unit can be accounted for. */
export function setInitialStock(state: SimState, loc: StockLoc, sku: Sku, units: number): void {
  const before = state.stock[loc][sku] ?? 0;
  state.stock[loc][sku] = units;
  state.lots[loc][sku] = units > 0 ? [0, units] : [];
  state.flow[sku].initial += units - before;
}

export function beginDay(state: SimState): void {
  const day = dayOf(state.tick);
  state.margo = margoVoice(state);
  state.pallasPressure = pallasPressure(day, state.reputation.commercial, state.pallasLeverage);
  const noise = state.random.logNormal('economy', CONFIG.traffic.noiseSigma);
  state.day.plannedVisitors = Math.round(dailyVisitors(day, state.reputation, state.pallasPressure, noise));
  state.spills = state.spills.filter((s) => !s.cleaned);
  state.trend = [];
  state.hands.served = 0;
  state.hands.chores = 0;
  // While nobody was looking: the baler ran, and somebody brought the trolleys in.
  emptyCage(state);
  for (const o of state.trolleys.out) {
    state.trolleys.carts += o.carts;
    state.trolleys.flatbeds += o.flatbeds;
    o.carts = o.flatbeds = 0;
  }
  if (state.startTick > 0 || day > 1) pickPromo(state);
  dispatchTrucks(state);
  planProcurement(state);
}

/** Something a scenario wants to happen at a given minute. */
export interface Cue {
  tick: number;
  run: (state: SimState) => void;
}

/** Everybody at the lift or in it, reused so a quiet minute allocates nothing. */
const riders: (Walker & { id: number | string })[] = [];

export class Sim {
  readonly state: SimState;
  private cues: Cue[];

  constructor(state: SimState, cues: readonly Cue[] = []) {
    this.state = state;
    this.cues = [...cues].sort((a, b) => a.tick - b.tick);
  }

  tick(): void {
    const s = this.state;
    if (s.status === 'ENDED') return;

    // clock
    s.tick++;
    const m = minuteOfDay(s.tick);
    const day = dayOf(s.tick);
    if (m === 0) {
      settleDay(s, day - 1);
      if (s.ending) return;
      beginDay(s);
    }

    // systems
    tickLights(s);
    tickLogistics(s);
    if (m % 15 === 0) raiseRestocks(s);
    assignCrews(s);
    tickTraffic(s);
    tickStaff(s, day);
    tickShoppers(s);
    riders.length = 0;
    for (const w of s.staff) if (w.ride) riders.push(w);
    for (const w of s.shoppers) if (w.ride) riders.push(w);
    tickLift(s, riders);
    tickCheckout(s);
    tickFlood(s);
    tickAsks(s);

    // events
    if (m === OPEN_AT) feed(s, 'good', 'spark', 'Doors open', `${weekdayName(day)}, Day ${day}. About ${s.day.plannedVisitors} expected`, 'ENTRANCE');
    if (m === CLOSE_AT) {
      closeStore(s);
      feed(s, 'info', 'moon', 'Doors closed', `${s.day.visitors} visitors, ${s.day.buyers} bought`, 'ENTRANCE');
      if (s.night.planned) openNight(s);
    }
    tickDrones(s);
    tickClaims(s);
    tickNight(s);
    if (m % 60 === 0 && m >= OPEN_AT) runBeats(s);
    tickDirector(s);
    while (this.cues.length > 0 && this.cues[0].tick <= s.tick) this.cues.shift()?.run(s);

    if (m >= OPEN_AT && m <= CLOSE_AT && m % 20 === 0) {
      const inside = shoppersInside(s);
      const mood = s.shoppers.length ? s.shoppers.reduce((n, x) => n + x.mood, 0) / s.shoppers.length : 0.6;
      s.trend.push({ tick: s.tick, sales: s.money.today.revenue, visitors: s.day.visitors, inside, mood });
    }
  }

  run(ticks: number): void {
    for (let i = 0; i < ticks && !this.state.ending; i++) this.tick();
  }

  /** Orders land in the current tick's events phase, so they work while the clock is paused. */
  submit(command: Command): Outcome {
    if (this.state.status === 'ENDED') return { status: 'blocked', text: 'It’s over', undo: null };
    this.state.commandLog.push({ tick: this.state.tick, seq: this.state.commandLog.length + 1, command });
    return applyCommand(this.state, command);
  }
}
