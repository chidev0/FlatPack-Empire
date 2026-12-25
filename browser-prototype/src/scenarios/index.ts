/** Two ways in: an ordinary Tuesday from the first key in the lock, or the flood, mid-morning on Day 54. */
import { remember } from '../npc/memory.ts';
import { CATALOG, type Sku } from '../sim/catalog.ts';
import { openAsk } from '../sim/asks.ts';
import { MANAGER, seatFor } from '../sim/checkout.ts';
import { LAYOUTS, type LayoutId } from '../sim/display.ts';
import { beginDay, createState, type Cue, setInitialStock, Sim } from '../sim/engine.ts';
import { sendDrones } from '../sim/director.ts';
import { emptyLedger } from '../sim/economy.ts';
import { startFlood } from '../sim/incidents.ts';
import { feed, say } from '../sim/log.ts';
import { createTruck } from '../sim/logistics.ts';
import { CREW } from '../sim/nav.ts';
import { CARTS, FLATBEDS, LOOKS_BY_SKU, PICKS_BY_SKU, type Poi, poi, queueSlot } from '../sim/pois.ts';
import { already, headForTills, spawnShopper } from '../sim/shoppers.ts';
import { takeLots } from '../sim/inventory.ts';
import { leaveTask, unseat } from '../sim/staff.ts';
import { staffById } from '../sim/tasks.ts';
import { tickAt, weekdayIndex } from '../sim/time.ts';
import type { FactEvent, ScenarioId, Shopper, SimState, Truck } from '../sim/types.ts';
import { sendTo } from '../sim/walk.ts';

export interface ScenarioOptions {
  seed?: number;
  layout?: LayoutId;
}

export const SCENARIOS: Record<ScenarioId, { label: string; when: string; blurb: string }> = {
  'bay1-flood': {
    label: 'Bay 1 Flood',
    when: 'Day 54 · 11:42 AM',
    blurb: 'A pipe goes over the birch on the busiest day of the week. Pallas is watching. Dana hasn’t forgotten.',
  },
  'day-one': {
    label: 'Tuesday',
    when: 'Day 1 · 6:30 AM',
    blurb: 'Snow, new keys, and the lights are off. Doors at eight. Nothing goes wrong today that you couldn’t have seen coming.',
  },
};

export function createScenario(id: ScenarioId, options: ScenarioOptions = {}): Sim {
  return id === 'day-one' ? dayOne(options) : bayOneFlood(options);
}

// ---------------------------------------------------------------- Day 1

/**
 * An ordinary Tuesday. Half past six, snow, the lights are off and the truck is
 * ten minutes away. Nothing here is a disaster. Several things are decisions.
 */
function dayOne({ seed = 1204, layout = 'aisle' }: ScenarioOptions): Sim {
  const state = createState(seed, 'day-one');
  const at = (h: number, m: number): number => tickAt(1, h, m);
  state.display = { ...LAYOUTS[layout], movedAt: 0, from: null };
  state.lights = { lobby: false, showroom: false, restaurant: false, market: false, warehouse: false, tills: false };
  state.promo = { sku: 'LAMP-40', until: tickAt(5, 4, 0) };
  beginDay(state);
  state.trucks = [];

  // Last on, first off: the lamps are at the doors, the birch is at the back.
  const early = createTruck(state, 2, at(6, 41), manifest([['BIRCH-PALLET', 1, 4], ['BISTRO-PLATE', 120, 1], ['SHELF-70', 12, 4], ['CUP-06', 40, 2], ['LAMP-40', 30, 4]]));
  settleDamage(early, [2]);
  // Fourteen pallets after lunch, and the only desks in the county are on the one with the crushed corner.
  const late = createTruck(state, 1, at(14, 4), manifest([['SOFA-300', 2, 3], ['WARD-210', 4, 3], ['MIRR-80', 15, 2], ['DESK-120', 8, 1], ['LAMP-40', 30, 3], ['SHELF-70', 12, 2]]));
  settleDamage(late, [8]);
  setInitialStock(state, 'A02', 'DESK-120', 11);
  setInitialStock(state, 'BAY2', 'DESK-120', 5);
  setInitialStock(state, 'A04', 'LAMP-40', 74);

  const fact = (npc: string, event: FactEvent, text: string, tags: string[], salience: number, valence: number): void => {
    remember(state, npc, event, text, tags, salience, valence);
  };
  fact('dana', 'HELPED', 'Ilse handed me the keys to the showroom before she handed you the store.', ['trust', 'showroom', 'ilse'], 0.6, 0.4);
  fact('kovacs', 'HELPED', 'Ilse and I poured the floor in Bay 1. It has never drained right.', ['bay_1', 'flood', 'ilse'], 0.6, 0.2);

  // Dana opens up with you today, and is down for the after-work rush.
  const dana = staffById(state, 'dana');
  if (dana) {
    dana.shiftStart = 150;
    dana.overtime = 4;
  }

  const sim = new Sim(state, [
    { tick: at(6, 25), run: (s) => stand(s, 'dana', 'post-greeter', 34) },
    { tick: at(6, 31), run: (s) => say(s, 'dana', 'radio', 'Switches are on the wall. One room at a time, or the main trips and Kovacs swears.') },
    { tick: at(6, 42), run: (s) => say(s, 'kovacs', 'radio', 'Truck’s in. Lamps first, birch last. That’s how they loaded it, so that’s how it comes off.') },
    { tick: at(7, 58), run: (s) => say(s, 'yusuf', 'radio', 'There’s people outside already. One of them has brought a tape measure.') },
    { tick: at(15, 20), run: (s) => void openAsk(s, 'LEAVE_EARLY') },
    { tick: at(16, 32), run: (s) => rushHour(s) },
    { tick: at(17, 22), run: (s) => say(s, 'soren', 'radio', 'That’s the after-work lot. It gets worse before it gets better.') },
    {
      tick: tickAt(2, 4, 0),
      run: (s) => {
        const d = staffById(s, 'dana');
        if (d) d.shiftStart = 240;
      },
    },
    { tick: tickAt(2, 8, 12), run: (s) => morningAfter(s) },
  ]);
  sim.run(at(6, 30));
  state.feed = [];
  state.startTick = state.tick;
  feed(state, 'story', 'spark', 'The keys are yours', '$300,000 owed on Day 90. The doors open at eight.');
  return sim;
}

/** Load order: the first line goes on first and comes off last. */
const manifest = (load: readonly (readonly [Sku, number, number])[]): { sku: Sku; units: number }[] => load.flatMap(([sku, units, count]) => Array.from({ length: count }, () => ({ sku, units })));

/** An authored morning needs its accidents in known places: these pallets are hurt, the rest are fine. */
function settleDamage(truck: Truck, hurt: readonly number[]): void {
  truck.cargo.toArray().forEach((p, i) => {
    p.hurt = hurt.includes(i);
  });
}

/** Puts somebody somewhere for a while, on foot, like a person. */
function stand(state: SimState, id: string, where: string, minutes: number): void {
  const s = staffById(state, id);
  if (!s?.onDuty) return;
  s.post = poi(where).index;
  sendTo(s, poi(where), CREW);
  s.timer = minutes;
}

/** Half past four: Dana takes Checkout 6, whatever anybody promised. Whoever is on it takes seven. */
function rushHour(state: SimState): void {
  const dana = staffById(state, 'dana');
  const lane = state.lanes[5];
  if (!dana?.onDuty || dana.clockingOff || lane.cashier === MANAGER) return;
  if (lane.cashier) unseat(state, lane);
  leaveTask(state, dana, state.tasks.find((t) => t.id === dana.task));
  seatFor(lane, dana);
  dana.loanedUntil = tickAt(1, 18, 50);
  say(state, 'dana', 'radio', 'I’m on six till the rush is through. If anybody needs the showroom, it’s Yusuf.');
}

/** Tomorrow comes, and it has an opinion about yesterday. */
function morningAfter(state: SimState): void {
  const p = state.commitments.find((c) => c.npc === 'dana' && c.kind === 'TIME_OFF');
  const asked = state.asks.find((a) => a.kind === 'LEAVE_EARLY');
  if (p?.status === 'KEPT') {
    say(state, 'dana', 'radio', 'There’s a drawing on the staff board. That’s you, with the keys. She gave you very long arms.');
    feed(state, 'good', 'handshake', 'Something on the staff board', 'Crayon, signed Tuva, aged six', 'STAFF_ROOM');
  } else if (p?.status === 'BROKEN') {
    say(state, 'dana', 'radio', 'Morning. No, I didn’t see it. Somebody filmed it. Mostly the back of a head.');
    feed(state, 'warn', 'person', 'An empty pin on the staff board', 'There was going to be a drawing', 'STAFF_ROOM');
  } else if (asked?.answer === 'no') say(state, 'dana', 'radio', 'Morning. It went fine, they said. She kept looking at the door, they said.');
}

// ---------------------------------------------------------------- Day 54

function bayOneFlood({ seed = 5411, layout = 'aisle' }: ScenarioOptions): Sim {
  const state = createState(seed, 'bay1-flood');
  const at = (h: number, m: number): number => tickAt(54, h, m);
  state.tick = at(4, 0);
  state.display = { ...LAYOUTS[layout], movedAt: 0, from: null };

  // Fifty-three days of history.
  state.money.cash = 181_140_00;
  state.money.history = pastLedgers(state, 14);
  state.money.today = emptyLedger(54, state.money.cash);
  state.playerBase = { priceAggression: 0.18, wageGenerosity: -0.24, qualityStandard: 0.12, riskTolerance: 0.21, automationBias: 0.08, staffEmpathy: -0.06 };
  state.player = { ...state.playerBase };
  state.reputation = { commercial: 0.63, people: 0.55, quality: 0.61 };
  state.spine = { fired: { MARGO_FRAGMENT_1: 6, THE_OFFER: 31, SUPPLIER_SQUEEZE: 33 }, offer: 'refused', offerUntil: 33, squeezeUntilDay: 0, hoursCuts: 1, walkoutRisk: false, directiveOpen: false, cleanDay: false };
  state.margo = 'GLITCHED';
  state.director.tension = 34;
  state.pallasLeverage = 0.02;

  setInitialStock(state, 'BAY1_LOW', 'BIRCH-PALLET', 16);
  setInitialStock(state, 'BAY1_HIGH', 'BIRCH-PALLET', 7);
  setInitialStock(state, 'A05', 'SHELF-70', 79);
  setInitialStock(state, 'A02', 'DESK-120', 14);
  setInitialStock(state, 'A06', 'WARD-210', 19);
  history(state);
  // Fridays gone, spread over the week. Nobody has put them back.
  const dana = staffById(state, 'dana');
  if (dana) dana.hours = 6;

  beginDay(state);
  state.day.plannedVisitors = Math.max(state.day.plannedVisitors, 560);
  state.trucks = [];
  createTruck(state, 2, at(11, 4), deliveryManifest());
  createTruck(state, 1, at(15, 15), Array.from({ length: 9 }, () => ({ sku: 'WARD-210' as Sku, units: 4 })));
  createTruck(state, 3, at(16, 5), Array.from({ length: 11 }, () => ({ sku: 'LAMP-40' as Sku, units: 30 })));

  const guests: Cue[] = [
    { tick: at(11, 12), run: (s) => place(s, guest(s, 'Martin E.', ['DESK-120', 'LAMP-40'], 0.3), PICKS_BY_SKU['DESK-120'][3], 'The desk comes in three boxes. I can only find two.', 'picking', 90) },
    { tick: at(11, 16), run: (s) => place(s, guest(s, 'Astrid K.', ['SOFA-300'], 0.78), LOOKS_BY_SKU['SOFA-300'].find((p) => p.rest) ?? LOOKS_BY_SKU['SOFA-300'][0], 'I sat down for a second. That was twenty minutes ago.', 'looking', 60) },
    { tick: at(11, 24), run: (s) => place(s, guest(s, 'Nolan B.', ['BIRCH-PALLET'], 0.55), PICKS_BY_SKU['BIRCH-PALLET'][2], 'Is the floor meant to be moving?', 'picking', 40) },
  ];

  const sim = new Sim(state, [
    {
      tick: at(10, 52),
      run: (s) => {
        s.lanes[3].faultUntil = s.tick + 110;
        feed(s, 'warn', 'wrench', 'Checkout 4 scanner is failing', 'The only wide lane open', 'CHECKOUTS');
      },
    },
    ...[14, 18, 21, 25, 29, 32, 36].map((m, i): Cue => ({ tick: at(11, m), run: (s) => queuer(s, 4, (['DESK-120', 'WARD-210', 'DESK-120', 'SOFA-300', 'DESK-120', 'WARD-210', 'DESK-120'] as const)[i]) })),
    ...guests,
    {
      // Something about the sound of the pipe. Kovacs went to look before it went.
      tick: at(11, 27),
      run: (s) => {
        const kovacs = staffById(s, 'kovacs');
        if (kovacs) leaveTask(s, kovacs, s.tasks.find((t) => t.id === kovacs.task));
        stand(s, 'kovacs', 'work-bay1-edge', 900);
      },
    },
    { tick: at(11, 33), run: (s) => sendDrones(s, 2, 1, 260) },
    { tick: at(11, 38), run: (s) => void startFlood(s, 0.31) },
    { tick: at(11, 41), run: (s) => say(s, 'kovacs', 'radio', 'Water’s at the bottom seam. I can get the first pallet up if you clear that turn.') },
  ]);
  sim.run(at(11, 42) - at(4, 0));
  state.startTick = state.tick;
  return sim;
}

/** 27 pallets, last on first off. */
const deliveryManifest = (): { sku: Sku; units: number }[] => manifest([['BISTRO-PLATE', 120, 2], ['SOFA-300', 2, 3], ['DESK-120', 8, 5], ['MIRR-80', 15, 4], ['SHELF-70', 12, 6], ['LAMP-40', 30, 7]]);

function guest(state: SimState, name: string, wants: Sku[], mood: number): Shopper {
  const s = spawnShopper(state, { wants: wants.map((sku) => ({ sku, got: false, missed: null })), journey: 'direct', travel: 'car' });
  // One Martin E. is a character. Two is a clerical error.
  for (const o of state.shoppers) if (o !== s && o.name === name) o.name = o.name.replace(/.\.$/, 'V.');
  s.name = name;
  s.mood = mood;
  s.patience = 90;
  s.party = [];
  s.stops = [...wants.map((sku, i) => ({ place: PICKS_BY_SKU[sku][0].index, kind: 'pick' as const, dwell: 12, want: i })), { place: 0, kind: 'till' as const, dwell: 0, want: -1 }];
  s.stop = 0;
  // They took it from the bays an hour ago; the park has to know.
  s.trolley = wants.includes('BIRCH-PALLET') || wants.includes('SOFA-300') || wants.includes('DESK-120') ? 'flatbed' : 'cart';
  state.trolleys[s.trolley === 'flatbed' ? 'flatbeds' : 'carts']--;
  return s;
}

/** Somebody with a loaded flatbed, already on the way to the till. */
function queuer(state: SimState, lane: number, sku: Sku): void {
  const taken = takeLots(state, CATALOG[sku].pickLoc, sku, 1);
  if (taken.units === 0) return;
  const s = guest(state, `${['Petra', 'Rune', 'Kofi', 'Ebba', 'Tomas', 'Sanna', 'Leo'][state.ids.shopper % 7]} ${'KLMNOPR'[state.ids.shopper % 5]}.`, [sku], 0.6);
  already(state, s, queueSlot(lane, 9));
  if (s.trolley !== 'flatbed') {
    state.trolleys.carts++;
    state.trolleys.flatbeds--;
    s.trolley = 'flatbed';
  }
  s.wants[0].got = true;
  s.cart = [sku];
  s.lots = [taken.lots[0]];
  s.stop = s.stops.length - 1;
  s.patience = 60;
  s.thought = 'One lane that fits a flatbed. One.';
  headForTills(state, s);
}

function place(state: SimState, s: Shopper, p: Poi, thought: string, doing: 'looking' | 'picking', dwell: number): void {
  already(state, s, p);
  s.state = doing;
  s.timer = dwell;
  s.thought = thought;
  const here = { place: p.index, kind: doing === 'looking' ? ('look' as const) : ('pick' as const), dwell, want: 0 };
  s.stops = doing === 'looking' ? [here, ...s.stops] : [here, ...s.stops.slice(1)];
  if (p.level === 1 && (s.trolley === 'flatbed' || s.trolley === 'cart')) {
    // Nobody has ever got a flatbed up the escalator. It is still parked by the crossing.
    state.trolleys[s.trolley === 'flatbed' ? 'flatbeds' : 'carts']++;
    s.needs = s.trolley;
    s.trolley = 'none';
    s.stops.splice(1, 0, { place: (s.needs === 'flatbed' ? FLATBEDS : CARTS)[0].index, kind: 'cart', dwell: 2, want: -1 });
  }
}

function pastLedgers(state: SimState, days: number): SimState['money']['history'] {
  const out: SimState['money']['history'] = [];
  let closing = state.money.cash;
  const week = [0.8, 0.82, 0.88, 0.95, 1.08, 1.3, 1.17];
  for (let i = 0; i < days; i++) {
    const day = 53 - i;
    const revenue = Math.round(22_400_00 * week[weekdayIndex(day)] * state.random.range('economy', 0.93, 1.07));
    const cogs = Math.round(revenue * 0.4);
    const interest = day % 7 === 0 ? 1_500_00 : 0;
    const net = revenue - cogs - 8_064_00 - 1_000_00 - interest;
    out.unshift({ day, opening: closing - net, revenue, cogs, wages: 8_064_00, fixed: 1_000_00, interest, night: 0, closing, visitors: Math.round(revenue / 100 / 42) });
    closing -= net;
  }
  return out;
}

/** What everyone remembers by Day 54. */
function history(state: SimState): void {
  const now = state.tick;
  const on = (day: number, npc: string, event: FactEvent, text: string, tags: string[], salience: number, valence: number, grudge = false): void => {
    state.tick = tickAt(day, 15, 0);
    remember(state, npc, event, text, tags, salience, valence, grudge);
  };
  on(19, 'dana', 'PRAISED', 'You put my B2 window on the staff board. Nobody had done that before.', ['showroom', 'praise', 'trust'], 0.55, 0.8);
  on(33, 'dana', 'OFFER_REFUSED', 'You turned Pallas down in front of all of us.', ['pallas', 'trust', 'safety'], 0.8, 0.7);
  on(41, 'dana', 'HOURS_CUT', 'You took me off Fridays on Day 41. A text message, not a talk.', ['hours', 'pay', 'trust', 'friday'], 0.9, -0.9, true);
  on(45, 'dana', 'PRICE_CHANGE', 'We dropped the lamps by a third and sold out before lunch.', ['price', 'lamp-40', 'showroom'], 0.45, 0.2);
  on(48, 'dana', 'CLAIM_ASKED', 'Someone upstairs wanted “handmade” on the mirrors. I left it off.', ['claim', 'trust', 'price'], 0.6, -0.4);
  on(52, 'dana', 'HELPED', 'You carried boxes with me till close on a Thursday.', ['showroom', 'help', 'trust'], 0.5, 0.6);

  on(12, 'kovacs', 'HELPED', 'You signed off the new Bay 1 valve without asking what it cost.', ['bay_1', 'flood', 'safety', 'valve'], 0.7, 0.7);
  on(29, 'kovacs', 'FLOOD', 'Same pipe, same bay. Six pallets gone before anyone closed it.', ['flood', 'bay_1', 'birch'], 0.8, -0.6);
  on(38, 'kovacs', 'OVERTIME', 'Double shift for the birch delivery. Paid on time.', ['overtime', 'birch', 'hours'], 0.4, 0.2);
  on(50, 'kovacs', 'HELPED', 'You asked where I wanted the feature desk. Then you put it in my turn.', ['bay_1', 'desk', 'trust'], 0.5, -0.2);

  on(24, 'soren', 'RUSH', 'Forty in line and you opened a till yourself.', ['checkouts', 'queue', 'help'], 0.6, 0.7);
  on(47, 'soren', 'HELPED', 'We talked about self-service. I said what I think.', ['automation', 'checkouts', 'trust'], 0.55, -0.3);
  on(36, 'priya', 'PRAISED', 'You read my stock report. All of it.', ['stock', 'praise', 'trust'], 0.6, 0.7);
  on(51, 'priya', 'HELPED', 'Desk cartons keep arriving two out of three. I told you twice.', ['stock', 'desk-120', 'supplier'], 0.6, -0.3);
  on(44, 'linus', 'HELPED', 'You let me take the forklift test on the clock.', ['forklift', 'pay', 'trust'], 0.6, 0.8);
  on(49, 'maren', 'RUSH', 'Eleven wobbly shelves in one morning. I fixed nine.', ['returns', 'shelf-70', 'quality'], 0.5, 0.1);
  state.tick = now;
}
