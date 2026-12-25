/**
 * Questions. An ordinary day has a handful of moments where somebody looks up
 * and says "well?". Each has a deadline, says what every answer costs before
 * you give it, and has something the crew will do if you say nothing at all.
 *
 * None of these are popups for the sake of it: each is raised by the state of
 * the floor, and each one's outcome can be walked to and looked at.
 */
import { remember } from '../npc/memory.ts';
import { shortOf } from './arrivals.ts';
import { CATALOG, SKUS, type Sku } from './catalog.ts';
import { MANAGER, seatFor } from './checkout.ts';
import { CONFIG } from './config.ts';
import { bookIncidental, unitCost } from './economy.ts';
import { fillRatio, onHand, reserveUnits, shelfUnits } from './inventory.ts';
import { LANE_COUNT, levelAt } from './layout.ts';
import { feed, say } from './log.ts';
import { liveTask, openRestock, openTask, staffById } from './tasks.ts';
import { CLOSE_AT, dayOf, minuteOfDay, OPEN_AT, tickAt } from './time.ts';
import type { Ask, AskKind, AskOption, SimState, Staff } from './types.ts';

interface Context {
  ref?: number;
  sku?: Sku | null;
  count?: number;
}

interface Spec {
  who: string;
  /** Minutes before the crew stops waiting for an answer. */
  minutes: number;
  /** Minutes before this can be asked again. */
  rest: number;
  fallback: string;
  text: (state: SimState, c: Context) => string;
  options: (state: SimState, c: Context) => AskOption[];
  /** Does it, and says in one line what was done. */
  act: (state: SimState, ask: Ask, option: string) => string;
}

const dollars = (cents: number): string => `$${Math.round(cents / 100).toLocaleString('en-US')}`;
const decided = (state: SimState, who: string, text: string, tags: string[], salience: number, valence: number): void => {
  remember(state, who, 'DECISION', text, tags, salience, valence);
};

/** Whoever in the kitchen can best be spared. Never Idris: Idris is the kitchen. */
export const spareCook = (state: SimState): Staff | undefined =>
  state.staff.filter((s) => s.role === 'bistro' && s.id !== 'idris' && s.onDuty && !s.clockingOff && !s.lane && !s.task && levelAt(s.y) === 1).sort((a, b) => b.skill - a.skill)[0];

const freeLane = (state: SimState) => {
  // A wide lane if there is one going begging; that is where the flatbeds pile up.
  const shut = state.lanes.filter((l) => !l.cashier && !l.held);
  return shut.find((l) => l.wide) ?? shut[0];
};

const SPECS: Record<AskKind, Spec> = {
  STAGING: {
    who: 'kovacs',
    minutes: 16,
    rest: 150,
    fallback: 'hold',
    text: (_, c) => `Staging’s full. ${c.count ?? 'Some'} still on the truck. Spill onto the crossing, or make him wait?`,
    options: () => [
      { id: 'spill', label: 'Use the crossing', detail: 'Unloading carries on. Four pallets stand where the customers walk.' },
      { id: 'hold', label: 'Make him wait', detail: 'The crossing stays clear. $90, and a very quiet driver.' },
    ],
    act: (state, _ask, option) => {
      if (option === 'spill') {
        state.overflowOpen = true;
        decided(state, 'kovacs', 'You let me use the crossing when staging filled up.', ['dock', 'trust'], 0.35, 0.3);
        return 'Four boxes on the crossing, until the lanes clear';
      }
      bookIncidental(state, 90_00);
      return 'The truck waits. The crossing is clear.';
    },
  },
  DAMAGED: {
    who: 'maren',
    minutes: 18,
    rest: 260,
    fallback: 'cage',
    text: (state, c) => {
      const f = state.floor.find((x) => x.pallet.id === c.ref);
      return `Pallet ${c.ref}. ${f?.pallet.units ?? ''} ${c.sku}, crushed corner. What do we do with it?`;
    },
    options: (state, c) => {
      const f = state.floor.find((x) => x.pallet.id === c.ref);
      const worth = c.sku ? unitCost(state, c.sku) * (f?.pallet.units ?? 1) : 0;
      return [
        { id: 'cage', label: 'Quarantine', detail: `Written off. About ${dollars(worth * 0.3)} after the supplier’s share. Nobody gets a wobbly one.` },
        { id: 'second', label: 'Second Round', detail: 'Half price, with an honest ticket. Maren has to fix them first.' },
        { id: 'shelf', label: 'Put it out', detail: 'Full price. Some of it will come back, and so will they.' },
      ];
    },
    act: (state, ask, option) => {
      state.hurtPolicy = option as SimState['hurtPolicy'];
      const f = state.floor.find((x) => x.pallet.id === ask.ref);
      if (f) f.claimed = null;
      if (option === 'shelf') decided(state, 'maren', `You put the crushed ${ask.sku ?? 'pallet'} out at full price. I’m the one at the returns desk.`, ['returns', 'quality', 'trust'], 0.65, -0.6);
      else if (option === 'second') decided(state, 'maren', 'You sent the dented ones to Second Round with a proper ticket.', ['returns', 'quality', 'trust'], 0.5, 0.6);
      return option === 'cage' ? 'To the cage, with a purple ticket' : option === 'second' ? 'To Second Round, half price' : 'Straight to the shelf';
    },
  },
  LUNCH: {
    who: 'soren',
    minutes: 12,
    rest: 95,
    fallback: 'wait',
    text: (state) => {
      const waiting = state.lanes.reduce((n, l) => n + l.queue.size(), 0);
      const cook = spareCook(state);
      return `${waiting} in line and I’m out of cashiers. ${cook ? `Lend me ${cook.name} from upstairs?` : 'Anybody upstairs who can scan?'}`;
    },
    options: (state) => {
      const cook = spareCook(state);
      return [
        ...(cook ? [{ id: 'lend', label: `Lend ${cook.name}`, detail: `One more till for an hour. ${state.lunch.line.length || 'Nobody'} waiting upstairs, and that gets slower.` }] : []),
        { id: 'self', label: 'I’ll take a till', detail: 'You, a borrowed tabard, a lane of your own.' },
        { id: 'wait', label: 'Leave it', detail: 'Lunch stays quick. The line sorts itself out. Usually.' },
      ];
    },
    act: (state, _ask, option) => {
      if (option === 'lend') {
        const cook = spareCook(state);
        const lane = freeLane(state);
        if (!cook || !lane) return 'Nobody to lend after all';
        cook.loanedUntil = state.tick + 60;
        seatFor(lane, cook);
        decided(state, 'idris', `You took ${cook.name} off me at lunch. The line went out of the door.`, ['bistro', 'lunch', 'trust'], 0.4, -0.25);
        return `${cook.name} is on Checkout ${lane.id} for an hour`;
      }
      if (option === 'self') {
        const lane = freeLane(state);
        decided(state, 'soren', 'You said you’d take a till. People remember if you turn up.', ['checkouts', 'queue', 'help'], 0.3, 0.3);
        return lane ? `Checkout ${lane.id} has your name on it` : 'Any lane without a light';
      }
      return 'Everybody stays where they are';
    },
  },
  PROMO: {
    who: 'dana',
    minutes: 20,
    rest: 300,
    fallback: 'let',
    text: (state, c) => `The ${c.sku} ends are emptying faster than they can fill them. ${c.sku ? shelfUnits(state, c.sku) : 0} left on the shelf.`,
    options: (state, c) => [
      { id: 'crew', label: 'Put more on it', detail: `Three people off the dock. ${c.sku ? reserveUnits(state, c.sku) : 0} in reserve.` },
      { id: 'pull', label: 'Take the signs down', detail: 'Fewer will want one. Fewer will drive home without one.' },
      { id: 'let', label: 'Let it run', detail: 'It’ll sell out. That’s what it’s for. Then it’s an empty shelf with a sign.' },
    ],
    act: (state, ask, option) => {
      if (option === 'crew' && ask.sku) {
        const live = state.tasks.find((t) => t.kind === 'RESTOCK' && t.sku === ask.sku && (t.status === 'open' || t.status === 'active'));
        if (live) {
          live.priority = 8;
          live.crewMax = 3;
          live.source = 'player';
        } else openRestock(state, ask.sku, 'player', 8, 3);
        return `Three on ${ask.sku}`;
      }
      if (option === 'pull') {
        state.promo = null;
        return 'Signs are down';
      }
      return 'Left to sell itself out';
    },
  },
  CARTS: {
    who: 'yusuf',
    minutes: 10,
    rest: 160,
    fallback: 'send',
    text: (state) => {
      const kind = state.trolleys.flatbeds === 0 ? 'flatbeds' : 'trolleys';
      const out = state.trolleys.out.reduce((n, o) => n + (kind === 'flatbeds' ? o.flatbeds : o.carts), 0);
      return `We’re out of ${kind}. There’s ${out} of them out in the snow looking sorry for themselves.`;
    },
    options: () => [
      { id: 'send', label: 'Send two people', detail: 'Off the showroom floor for half an hour. Bring gloves.' },
      { id: 'leave', label: 'Not now', detail: 'People with sixty-kilo boxes will improvise. Or leave.' },
    ],
    act: (state, _ask, option) => {
      if (option !== 'send') return 'They stay out in the snow';
      raiseCarts(state, 'player', 7, 2);
      return 'Two people, two trains of trolleys';
    },
  },
  LAST_DESK: {
    who: 'priya',
    minutes: 24,
    rest: 1200,
    fallback: 'sell',
    text: (state) => `${shelfUnits(state, 'DESK-120') === 1 ? 'Last desk' : 'Last couple of desks'} on the shelf. There’s a Mrs. Holm on the phone, an hour away, asking if we’ll keep her one.`,
    options: () => [
      { id: 'hold', label: 'Keep her one', detail: 'It goes behind the service desk with a note on. Somebody here goes home without.' },
      { id: 'sell', label: 'First come', detail: 'It sells in ten minutes. She drives an hour for an empty shelf, or she doesn’t.' },
    ],
    act: (state, _ask, option) => {
      if (option !== 'hold') return 'First come, first served';
      decided(state, 'priya', 'You kept a desk back for somebody who was driving in.', ['desk-120', 'stock', 'trust'], 0.45, 0.5);
      state.heldDesk = state.tick + 75;
      return 'One DESK-120 behind the service desk, with a note on';
    },
  },
  LEAVE_EARLY: {
    who: 'dana',
    minutes: 70,
    rest: 9999,
    fallback: 'no',
    text: () => 'Can I go at five today? It’s Lucia at the school. Tuva’s a star. A cardboard one, but still.',
    options: () => [
      { id: 'yes', label: 'Yes. Go at five.', detail: 'That’s a promise. She was down for Checkout 6 in the rush.' },
      { id: 'no', label: 'Not today', detail: 'You need her on the tills. She’ll say it’s fine.' },
    ],
    act: (state, _ask, option) => {
      const day = dayOf(state.tick);
      if (option !== 'yes') {
        decided(state, 'dana', 'I asked to go at five for the Lucia concert. You needed me on the tills.', ['hours', 'trust', 'lucia'], 0.75, -0.55);
        return 'Dana stays till close';
      }
      state.commitments.push({ id: ++state.ids.commitment, npc: 'dana', kind: 'TIME_OFF', heard: 'she can go at five for Lucia', status: 'CONFIRMED', madeAt: state.tick, dueDay: day, dueAt: tickAt(day, 17, 0), settledAt: 0 });
      return 'Dana goes at five. You said so.';
    },
  },
};

// ---------------------------------------------------------------- asking and answering

export const openAsks = (state: SimState): Ask[] => state.asks.filter((a) => !a.answer);

/** Puts a question, unless it was asked recently or the story has not started yet. Returns whether it was. */
export function openAsk(state: SimState, kind: AskKind, c: Context = {}): boolean {
  if (state.startTick === 0 || state.status === 'ENDED') return false;
  if (state.tick < (state.askAgain[kind] ?? 0) || openAsks(state).some((a) => a.kind === kind)) return false;
  const spec = SPECS[kind];
  const who = staffById(state, spec.who);
  if (!who?.onDuty && kind !== 'DAMAGED') return false;
  const ask: Ask = {
    id: ++state.ids.ask,
    kind,
    who: spec.who,
    text: spec.text(state, c),
    options: spec.options(state, c),
    fallback: spec.fallback,
    openedAt: state.tick,
    until: state.tick + spec.minutes,
    answer: '',
    answeredAt: 0,
    byManager: false,
    outcome: '',
    ref: c.ref ?? 0,
    sku: c.sku ?? null,
  };
  if (kind === 'DAMAGED') {
    const f = state.floor.find((x) => x.pallet.id === c.ref);
    if (f) f.claimed = 'ask';
  }
  state.asks.push(ask);
  if (state.asks.length > 24) state.asks.shift();
  return true;
}

export function answerAsk(state: SimState, id: number, option: string, byManager = true): { ok: boolean; text: string } {
  const ask = state.asks.find((a) => a.id === id && !a.answer);
  if (!ask) return { ok: false, text: 'That’s been settled' };
  if (!ask.options.some((o) => o.id === option)) return { ok: false, text: 'That wasn’t one of the options' };
  ask.answer = option;
  ask.answeredAt = state.tick;
  ask.byManager = byManager;
  state.askAgain[ask.kind] = state.tick + SPECS[ask.kind].rest;
  ask.outcome = SPECS[ask.kind].act(state, ask, option);
  if (!byManager && ask.kind !== 'LEAVE_EARLY') feed(state, 'info', 'person', `${staffById(state, ask.who)?.name ?? 'The crew'} didn’t wait`, ask.outcome);
  return { ok: true, text: ask.outcome };
}

/** Sends people out for the trolleys. */
export function raiseCarts(state: SimState, source: 'routine' | 'player', priority: number, crewMax: number): void {
  const kind = shortOf(state) ?? (state.trolleys.flatbeds / CONFIG.trolleys.flatbeds < state.trolleys.carts / CONFIG.trolleys.carts ? 'flatbeds' : 'carts');
  const live = liveTask(state, 'CARTS');
  if (live) {
    live.priority = Math.max(live.priority, priority);
    live.crewMax = Math.max(live.crewMax, crewMax);
    if (source === 'player') live.source = source;
    return;
  }
  const out = state.trolleys.out.reduce((n, o) => n + o[kind], 0);
  if (out === 0) return;
  openTask(state, { kind: 'CARTS', title: kind === 'flatbeds' ? 'Fetch the flatbeds in' : 'Fetch the trolleys in', detail: `${out} in the car park`, zone: 'PARKING', total: out, unit: 'trolleys', crewMax, priority, source, ref: kind === 'flatbeds' ? 1 : 0 });
}

const PROMO_LOW = 0.26;

/** Looks round the store for something worth interrupting you about. */
export function tickAsks(state: SimState): void {
  for (const ask of openAsks(state)) if (state.tick >= ask.until) answerAsk(state, ask.id, ask.fallback, false);
  if (state.overflowOpen && state.tick % 10 === 0 && !state.trucks.some((t) => t.status === 'DOCKED' && !t.cargo.isEmpty()) && !state.floor.some((f) => f.area === 'overflow')) {
    state.overflowOpen = false;
    feed(state, 'good', 'box', 'Crossing is clear again', 'Every pallet has somewhere to be', 'CROSSING');
  }
  if (state.heldDesk && state.tick >= state.heldDesk) collectDesk(state);
  const m = minuteOfDay(state.tick);
  if (m < OPEN_AT + 20 || m > CLOSE_AT - 60 || state.tick % 4 !== 0) return;

  const waiting = state.lanes.reduce((n, l) => n + l.queue.size(), 0);
  const cashiers = state.lanes.filter((l) => l.cashier).length;
  if (waiting >= 7 && cashiers < LANE_COUNT && waiting > cashiers * 2 && !state.staff.some((s) => s.role === 'cashier' && s.onDuty && !s.clockingOff && !s.lane && !s.task)) openAsk(state, 'LUNCH');

  // Somebody goes round the car park all day long. When it snows, or the truck is in, somebody does not.
  const parked = state.trolleys;
  if (m % 20 === 0 && (parked.carts < CONFIG.trolleys.carts * 0.55 || parked.flatbeds < CONFIG.trolleys.flatbeds * 0.45)) raiseCarts(state, 'routine', 2, 1);
  const short = shortOf(state);
  if (short) {
    if (state.trolleys[short] === 0 && openAsk(state, 'CARTS')) say(state, 'yusuf', 'radio', 'Not to be dramatic, but there are no trolleys.');
  }
  const promo = state.promo;
  if (promo && fillRatio(state, promo.sku) < PROMO_LOW && reserveUnits(state, promo.sku) > 0) openAsk(state, 'PROMO', { sku: promo.sku });
  if (m > OPEN_AT + 360 && !state.heldDesk && shelfUnits(state, 'DESK-120') > 0 && shelfUnits(state, 'DESK-120') <= 2 && onHand(state, 'BAY2', 'DESK-120') === 0) openAsk(state, 'LAST_DESK', { sku: 'DESK-120' });
}

/** Mrs. Holm arrives, an hour and ten minutes later, in a hat. */
function collectDesk(state: SimState): void {
  state.heldDesk = 0;
  const sold = shelfUnits(state, 'DESK-120') > 0;
  feed(state, sold ? 'good' : 'info', 'handshake', 'Mrs. Holm came for her desk', sold ? 'She drove an hour. It was there.' : 'It was there. She checked the box twice.', 'RETURNS');
}

/** A manager standing at a till is worth more than a manager saying they might. */
export const managerServing = (state: SimState): boolean => state.lanes.some((l) => l.cashier === MANAGER);

/** The promotion board, changed on Tuesdays and whenever something is not selling. */
export function pickPromo(state: SimState): void {
  const day = dayOf(state.tick);
  if (state.promo && state.tick < state.promo.until) return;
  const goods = SKUS.filter((sku) => CATALOG[sku].reserveLoc !== null && sku !== 'BIRCH-PALLET');
  const deep = goods.map((sku) => (shelfUnits(state, sku) + reserveUnits(state, sku)) / Math.max(1, state.demand[sku]));
  const best = goods[deep.indexOf(Math.max(...deep))];
  state.promo = { sku: best, until: tickAt(day + 4, 4, 0) };
}
