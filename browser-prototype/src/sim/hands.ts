/**
 * What the manager does in person: turn a valve, mop a floor, stand at a till,
 * carry a pallet to the box it belongs in, stop for someone who looks lost.
 *
 * The crew shares the work. Whatever you pick up, nobody else is counting;
 * whatever you put down, somebody else can finish.
 */
import { remember } from '../npc/memory.ts';
import { CATALOG } from './catalog.ts';
import { MANAGER } from './checkout.ts';
import { bookIncidental } from './economy.ts';
import { homeFor, noteShelved, putAway } from './inventory.ts';
import { flooding, isolateWater } from './incidents.ts';
import { LANE_COUNT, type Level, UPPER_Y } from './layout.ts';
import { feed, say } from './log.ts';
import { cage, check, closeStory, pickUp, returnToTruck, setDown, takeFromTruck, truckAt } from './logistics.ts';
import { guide, indoors, jot, react } from './shoppers.ts';
import { unseat } from './staff.ts';
import { finishTask, freeSlot, isLive, liveTask, openTask, SLOT_BASE, staffById } from './tasks.ts';
import { CLOSE_AT, minuteOfDay, OPEN_AT } from './time.ts';
import type { Circuit, FloorArea, Shopper, SimState } from './types.ts';

export type Chore = 'valve' | 'spill' | 'scanner';
export type Kindness = 'show' | 'sorry' | 'coffee';

export interface HandsOn {
  ok: boolean;
  text: string;
}
const did = (text: string): HandsOn => ({ ok: true, text });
const didNot = (text: string): HandsOn => ({ ok: false, text });

export function lendHand(state: SimState, what: Chore, id: number): HandsOn {
  if (what === 'valve') {
    if (!flooding(state) || !state.flood || state.flood.isolated) return didNot('The valve is already shut');
    const job = liveTask(state, 'ISOLATE_WATER');
    if (job) finishTask(state, job);
    isolateWater(state);
    state.hands.chores++;
    remember(state, 'kovacs', 'HELPED', 'You went in and shut the valve yourself. Boots and all.', ['flood', 'bay_1', 'help', 'trust'], 0.75, 0.9);
    return did('Valve shut');
  }
  if (what === 'spill') {
    const spill = state.spills.find((p) => p.id === id && !p.cleaned);
    if (!spill) return didNot('Somebody got there first');
    spill.cleaned = true;
    state.hands.chores++;
    const job = state.tasks.find((t) => isLive(t) && t.kind === 'CLEAN' && t.ref === id);
    if (job) finishTask(state, job);
    feed(state, 'good', 'broom', 'Spill mopped up', 'By the manager, no less', spill.zone);
    return did('Floor is dry');
  }
  const lane = state.lanes[id - 1];
  if (!lane || lane.faultUntil <= state.tick) return didNot('The scanner is fine');
  lane.faultUntil = state.tick;
  state.hands.chores++;
  const job = state.tasks.find((t) => isLive(t) && t.kind === 'REPAIR' && t.ref === id);
  if (job) finishTask(state, job);
  feed(state, 'good', 'wrench', `Scanner back on Checkout ${id}`, 'You held the button down. It worked.', 'CHECKOUTS');
  remember(state, 'soren', 'HELPED', `You fixed the scanner on ${id} with a paper clip. Nobody upstairs does that.`, ['checkouts', 'queue', 'help', 'trust'], 0.6, 0.8);
  return did('Scanner is back');
}

// ---------------------------------------------------------------- people

export function helpShopper(state: SimState, id: number, how: Kindness): HandsOn {
  const s = state.shoppers.find((x) => x.id === id && indoors(x));
  if (!s) return didNot('They have left');
  if (s.helped) return didNot('You already helped them. Twice is hovering');
  if (how === 'show') {
    const { ok, text } = guide(state, s);
    if (ok) {
      s.helped = true;
      jot(state, s, 'helped', { n: 0 });
    }
    return { ok, text };
  }
  s.helped = true;
  jot(state, s, 'helped', { n: how === 'coffee' ? 2 : 1 });
  if (how === 'coffee') {
    bookIncidental(state, 4_00);
    react(s, 'Free coffee. All right, I take back some of it.', 0.2);
    s.patience += 14;
    return did('A coffee, on the house');
  }
  react(s, inLine(s) ? 'At least someone came over and said sorry.' : 'The manager apologised. To me. Huh.', 0.1);
  s.patience += 12;
  return did('They heard you out');
}

const inLine = (s: Shopper): boolean => s.state === 'queued' || s.state === 'toQueue' || s.state === 'paying' || s.state === 'inLine';

/** Would stopping for this person do any good? */
export const couldHelp = (s: Shopper): boolean => !s.helped && indoors(s) && (s.mood < 0.5 || s.state === 'lost' || s.wants.some((w) => !w.got && w.missed === 'stockout'));

// ---------------------------------------------------------------- behind a till

/** You, in a borrowed tabard. Relieves whoever is sitting there. */
export function takeTill(state: SimState, id: number): HandsOn {
  const lane = state.lanes[id - 1];
  const m = minuteOfDay(state.tick);
  if (!lane || id > LANE_COUNT) return didNot('There are eight checkouts');
  if (state.hands.pallet) return didNot('Put the pallet down first');
  if (state.hands.lane === id) return didNot('You are already on it');
  if (m < OPEN_AT - 25 || (m >= CLOSE_AT && lane.queue.isEmpty())) return didNot('Nobody to serve yet');
  if (state.hands.lane) leaveTill(state);
  const relieved = lane.cashier && lane.cashier !== MANAGER ? staffById(state, lane.cashier) : undefined;
  if (relieved) unseat(state, lane);
  lane.cashier = MANAGER;
  lane.open = true;
  lane.held = false;
  state.hands.lane = id;
  state.hands.chores++;
  feed(state, 'info', 'queue', `You’re on Checkout ${id}`, relieved ? `${relieved.name} is off it` : 'Light on', 'CHECKOUTS');
  return did(relieved ? `You took over from ${relieved.name}` : `Checkout ${id} is open`);
}

export function leaveTill(state: SimState): HandsOn {
  const id = state.hands.lane;
  if (!id) return didNot('You are not on a till');
  const lane = state.lanes[id - 1];
  // Finish the person in front of you. Everybody else shuffles over.
  if (lane.current) {
    const rest = lane.current.items - lane.current.scanned;
    lane.current.ticksLeft = Math.min(lane.current.ticksLeft, rest + 1);
  }
  state.hands.lane = 0;
  lane.cashier = null;
  if (state.hands.served >= 3) remember(state, 'soren', 'HELPED', `You took Checkout ${id} yourself. ${state.hands.served} people went home on time.`, ['checkouts', 'queue', 'help', 'trust'], 0.55, 0.8);
  return did(`Off Checkout ${id}. ${state.hands.served} served`);
}

/** Beep. Doing it by hand is quicker than waiting for it to happen. */
export function scanOne(state: SimState): HandsOn {
  const lane = state.lanes[state.hands.lane - 1];
  if (!lane?.current) return didNot('Nobody in front of you');
  lane.current.ticksLeft = Math.min(lane.current.ticksLeft, 1);
  return did(lane.current.scanned < lane.current.items ? 'Beep' : 'Card, please');
}

// ---------------------------------------------------------------- six hundred kilos on a hand truck

/** Takes a pallet: off the back of a truck, or off a painted box. */
export function takePallet(state: SimState, from: FloorArea | 'truck', ref: number): HandsOn {
  const h = state.hands;
  if (h.pallet) return didNot('You have one already');
  if (h.lane) return didNot('You are on a till');
  if (from === 'truck') {
    const truck = truckAt(state, ref);
    if (!truck || truck.status !== 'DOCKED' || truck.cargo.isEmpty()) return didNot('The truck is empty');
    h.pallet = takeFromTruck(state, truck, MANAGER);
    h.from = 'truck';
  } else {
    const f = state.floor.find((x) => x.pallet.id === ref && x.area !== 'cage');
    if (!f) return didNot('Somebody has moved it');
    if (f.claimed && f.claimed !== 'ask') {
      const s = staffById(state, f.claimed);
      if (s && s.leg > 0) return didNot(`${s.name} has got it`);
      if (s) s.leg = 0;
    }
    h.pallet = pickUp(state, f);
    h.from = f.area;
  }
  const p = h.pallet;
  return p ? did(`${p.units} × ${p.sku}${p.checked ? '' : '. Not checked in yet'}`) : didNot('Nothing there');
}

/** Read the label, look at the corners. The manager can do this too. */
export function inspectPallet(state: SimState, id: number): HandsOn {
  const f = state.floor.find((x) => x.pallet.id === id);
  const p = state.hands.pallet?.id === id ? state.hands.pallet : f?.pallet;
  if (!p) return didNot('Nothing to check');
  if (p.checked) return didNot(p.hurt ? 'Crushed corner. You knew that' : 'Checked already');
  state.hands.chores++;
  check(state, p, MANAGER);
  return did(p.hurt ? 'Crushed corner. Tape over the crush, too' : 'Clean. Ticked off');
}

/** Puts it down where you are: a painted box, the cage, or the rack it lives in. */
export function putPallet(state: SimState, where: FloorArea | 'home' | 'second' | 'back'): HandsOn {
  const h = state.hands;
  const p = h.pallet;
  if (!p) return didNot('Your hands are empty');
  if (where === 'back') {
    const truck = h.from === 'truck' ? state.trucks.find((t) => t.id === p.truck && t.status === 'DOCKED') : undefined;
    if (!truck) return didNot('Nowhere to put it back');
    returnToTruck(truck, p);
  } else if (where === 'staging' || where === 'overflow') {
    const k = freeSlot(state, where);
    if (k < 0) return didNot(where === 'staging' ? 'Every box is full' : 'The crossing is full');
    setDown(state, p, where, k);
  } else if (where === 'cage') {
    if (!p.hurt) return didNot('There is nothing wrong with it');
    cage(state, p, MANAGER);
  } else {
    const home = where === 'second' ? 'SECOND' : homeFor(state, p.sku);
    putAway(state, p, home);
    state.freight[where === 'second' ? 'second' : 'good']++;
    closeStory(state, p, home, MANAGER);
    if (home === CATALOG[p.sku].pickLoc) noteShelved(state, [p.id, p.units], MANAGER);
  }
  h.pallet = null;
  h.from = null;
  if (where !== 'back') h.chores++;
  if (h.chores === 3) remember(state, 'kovacs', 'HELPED', 'You were on the dock with a hand truck. You steer like somebody who reads the manual.', ['dock', 'help', 'trust'], 0.5, 0.6);
  return did(
    where === 'back' ? 'Back on the truck' : where === 'cage' ? 'In the cage, purple ticket on' : where === 'second' ? 'Second Round will fix it up' : where === 'home' ? `${p.units} × ${p.sku} put away` : 'On its box',
  );
}

/** Which painted box the next pallet would go on, for the ghost on the floor. */
export const nextBox = (state: SimState): { area: 'staging' | 'overflow'; slot: number } | null => {
  const k = freeSlot(state, 'staging');
  if (k >= 0) return { area: 'staging', slot: k };
  const o = state.overflowOpen ? freeSlot(state, 'overflow') : -1;
  return o >= 0 ? { area: 'overflow', slot: o } : null;
};
export { SLOT_BASE };

// ---------------------------------------------------------------- the switches

export const CIRCUITS: readonly Circuit[] = ['lobby', 'showroom', 'restaurant', 'market', 'warehouse', 'tills'];

/**
 * Where you find each lever, coming in: the lobby by the doors, the showroom at
 * the top of the escalator, the warehouse on the balcony rail, so the racks come
 * on row by row in front of whoever pulls it. `yaw` is the way the plate faces.
 */
export const SWITCHES: readonly { circuit: Circuit; x: number; y: number; z: number; yaw: number; level: Level }[] = [
  { circuit: 'lobby', x: -29, y: 1.32, z: 25, yaw: -Math.PI / 2, level: 0 },
  { circuit: 'showroom', x: -34, y: UPPER_Y + 1.32, z: 12.98, yaw: 0, level: 1 },
  { circuit: 'restaurant', x: -7.4, y: UPPER_Y + 1.32, z: 17.18, yaw: 0, level: 1 },
  { circuit: 'market', x: -22.9, y: 1.32, z: 5.865, yaw: 0, level: 0 },
  { circuit: 'tills', x: 4.4, y: 1.18, z: 24, yaw: Math.PI, level: 0 },
  { circuit: 'warehouse', x: -4.2, y: UPPER_Y + 1.1, z: 8.3, yaw: -Math.PI / 2, level: 1 },
];

export function throwSwitch(state: SimState, circuit: Circuit, on: boolean): HandsOn {
  if (state.lights[circuit] === on) return didNot(on ? 'Already on' : 'Already off');
  state.lights[circuit] = on;
  return did(on ? `${CIRCUIT_NAME[circuit]} lights on` : `${CIRCUIT_NAME[circuit]} lights off`);
}
export const CIRCUIT_NAME: Record<Circuit, string> = { lobby: 'Lobby', showroom: 'Showroom', restaurant: 'Restaurant', market: 'Market hall', warehouse: 'Warehouse', tills: 'Checkout' };

/** If the manager is still having coffee at a quarter to eight, somebody else does it. */
export function tickLights(state: SimState): void {
  const m = minuteOfDay(state.tick);
  if (m === OPEN_AT - 15) {
    const dark = CIRCUITS.filter((c) => !state.lights[c]);
    if (dark.length > 0) {
      for (const c of dark) state.lights[c] = true;
      if (state.startTick > 0) say(state, 'soren', 'radio', dark.length > 3 ? 'I’ve done the lights. All of them. You’re welcome.' : 'I got the last few switches.');
    }
  }
  if (m === CLOSE_AT + 40 || (m === CLOSE_AT + 2 && state.night.open)) for (const c of CIRCUITS) state.lights[c] = false;
}

/** Asks somebody to do by routine what you were about to do by hand. */
export function handOver(state: SimState): HandsOn {
  if (state.hands.lane) return leaveTill(state);
  if (!state.hands.pallet) return didNot('You are not holding anything');
  const down = putPallet(state, 'staging');
  if (!down.ok) return down;
  if (!liveTask(state, 'PUT_AWAY')) openTask(state, { kind: 'PUT_AWAY', title: 'Clear the staging lanes', detail: 'One from the manager', zone: 'STAGING', total: 1, unit: 'pallets', crewMax: 2, priority: 5, source: 'player' });
  return did('Left it with the crew');
}
