/**
 * Deliveries, after the Java DeliveryManager and DeliveryTruck: a seven-slot
 * inbound manifest, arrival drawn from the truck tier's window, cargo on an
 * ArrayStack that unloads last-in first-out, and a damage roll per pallet that
 * routes breakages to the DamagesStore.
 *
 * Here a pallet is also a thing in a place. It is on the truck, on somebody's
 * forks, on one of twelve painted boxes, or put away. Whether it is broken was
 * settled at the depot; whether anybody knows depends on somebody looking.
 */
import { openAsk } from './asks.ts';
import { CATALOG, SKUS, type Sku } from './catalog.ts';
import { CONFIG } from './config.ts';
import { openStory, reserveUnits, shelfUnits, storyOf, toDamages } from './inventory.ts';
import { TRAILER } from './layout.ts';
import { feed, say } from './log.ts';
import { ArrayStack } from './structures.ts';
import { freeSlot, isLive, liveTask, openTask } from './tasks.ts';
import { CLOSE_AT, minuteOfDay, OPEN_AT } from './time.ts';
import type { FloorPallet, Pallet, SimState, Truck } from './types.ts';

const DEPART_AFTER = 12;

export const truckTier = (state: SimState) => CONFIG.logistics.tiers[state.truckTier];

/** Units already on their way: scheduled, en route, on a truck, on somebody's forks or on the floor. */
export function incoming(state: SimState, sku: Sku): number {
  let units = 0;
  for (const slot of state.inbound) for (const p of slot) if (p.sku === sku) units += p.units;
  for (const t of state.trucks) for (const p of t.cargo.toArray()) if (p.sku === sku) units += p.units;
  for (const f of state.floor) if (f.area !== 'cage' && f.pallet.sku === sku) units += f.pallet.units;
  for (const s of state.staff) if (s.pallet?.sku === sku) units += s.pallet.units;
  if (state.hands.pallet?.sku === sku) units += state.hands.pallet.units;
  return units;
}

/** Pallets of this to have on tomorrow's truck. */
function palletsWanted(state: SimState, sku: Sku): number {
  const spec = CATALOG[sku];
  const position = shelfUnits(state, sku) + reserveUnits(state, sku) + incoming(state, sku);
  const target = state.demand[sku] * CONFIG.logistics.coverDays * state.orderBias[sku] + spec.shelfCap * 0.6;
  return Math.max(0, Math.ceil((target - position) / spec.perPallet));
}

/** Order enough to cover the next few days of demand. Arrives tomorrow. */
export function planProcurement(state: SimState): void {
  const order: { sku: Sku; units: number }[] = [];
  for (const sku of SKUS) for (let i = palletsWanted(state, sku); i > 0; i--) order.push({ sku, units: CATALOG[sku].perPallet });
  const slot = state.inbound[0];
  const room = truckTier(state).capacity * 2 - slot.length;
  slot.push(...order.slice(0, Math.max(0, room)));
}

export const LEAN = { '-1': 0.55, 0: 1, 1: 1.7 } as const;
/** Crosses out one line of tomorrow's order and writes another. */
export function leanOrder(state: SimState, sku: Sku, lean: -1 | 0 | 1): number {
  state.orderBias[sku] = LEAN[lean];
  state.inbound[0] = state.inbound[0].filter((p) => p.sku !== sku);
  const pallets = palletsWanted(state, sku) + (lean === 1 ? 1 : 0);
  for (let i = 0; i < pallets; i++) state.inbound[0].push({ sku, units: CATALOG[sku].perPallet });
  return pallets;
}

export function createTruck(state: SimState, dock: Truck['dock'], arrivesAt: number, pallets: { sku: Sku; units: number }[]): Truck {
  const capacity = truckTier(state).capacity;
  const cargo = new ArrayStack<Pallet>(capacity);
  const id = ++state.ids.truck;
  const chance = truckTier(state).damageChance;
  for (const p of pallets.slice(0, capacity)) {
    cargo.push({ id: ++state.ids.pallet, sku: p.sku, units: p.units, truck: id, hurt: state.random.range('damage', 0, 100) <= chance, checked: false });
    state.freight.sent++;
  }
  const truck: Truck = {
    id,
    dock,
    status: 'EN_ROUTE',
    arrivesAt,
    dockedAt: 0,
    departsAt: 0,
    cargo,
    loaded: cargo.size(),
    good: 0,
    damaged: 0,
    budget: 0,
    lastPallet: null,
  };
  state.trucks.push(truck);
  return truck;
}

/** Today's slot leaves the depot; every other slot moves one day closer. */
export function dispatchTrucks(state: SimState): void {
  const today = state.inbound.shift() ?? [];
  state.inbound.push([]);
  if (today.length === 0) return;
  const window = truckTier(state).arrival;
  const early = state.tick + state.random.int('delivery', window[0], window[1]);
  const split = today.length > 14 ? Math.ceil(today.length * 0.62) : today.length;
  createTruck(state, 2, early, today.slice(0, split));
  if (split < today.length) {
    const later = state.tick + state.random.int('delivery', 545, 740);
    createTruck(state, state.random.chance('delivery', 0.5) ? 1 : 3, later, today.slice(split));
  }
}

export const truckAt = (state: SimState, dock: number): Truck | null =>
  state.trucks.find((t) => t.dock === dock && (t.status === 'DOCKED' || t.status === 'EMPTY')) ?? null;

export const nextTruckFor = (state: SimState, dock: number): Truck | null =>
  state.trucks.find((t) => t.dock === dock && t.status === 'EN_ROUTE') ?? null;

export function dockTruck(state: SimState, truck: Truck): void {
  truck.status = 'DOCKED';
  truck.dockedAt = state.tick;
  state.docksOpen[truck.dock] = true;
  openTask(state, {
    kind: 'UNLOAD',
    title: `Unload truck at Dock ${truck.dock}`,
    detail: `${truck.loaded} pallets, last on first off`,
    zone: 'RECEIVING',
    total: truck.loaded,
    unit: 'pallets',
    crewMax: 3,
    priority: 5,
    source: 'routine',
    ref: truck.id,
  });
  const m = minuteOfDay(state.tick);
  if (m >= OPEN_AT - 90 && m < CLOSE_AT) {
    feed(state, 'info', 'truck', `Truck at Dock ${truck.dock}`, `${truck.loaded} pallets to unload`, 'RECEIVING');
  }
}

// ---------------------------------------------------------------- inside the trailer

/** Two abreast, loaded from the back wall. Where pallet number `i` stands, counted from the first one on. */
export function trailerSpot(loaded: number, i: number): { dx: number; z: number } {
  const rows = Math.max(6, Math.ceil(loaded / 2));
  const pitch = Math.min(1.16, (TRAILER.z0 - TRAILER.z1 - 1.4) / rows);
  return { dx: i % 2 === 0 ? -0.62 : 0.62, z: TRAILER.z1 + 0.75 + Math.floor(i / 2) * pitch };
}

/** Where to stand to take the next one: just inside its load, on whichever side it is on. */
export function trailerFace(truck: Truck): { dx: number; z: number } {
  const top = Math.max(0, truck.cargo.size() - 1);
  const spot = trailerSpot(truck.loaded, top);
  return { dx: spot.dx * 0.8, z: Math.min(TRAILER.z0 + 0.2, spot.z + 1.5) };
}

/** One pallet off the top of the stack. The last one loaded is the first one out; that is not a preference. */
export function takeFromTruck(state: SimState, truck: Truck, by: string): Pallet | null {
  if (truck.cargo.isEmpty()) return null;
  const pallet = truck.cargo.pop();
  truck.lastPallet = pallet;
  openStory(state, pallet, truck.dock, truck.loaded - truck.cargo.size(), by);
  const task = state.tasks.find((t) => t.kind === 'UNLOAD' && t.ref === truck.id && isLive(t));
  if (task) task.done = truck.loaded - truck.cargo.size();
  return pallet;
}

/** Changed our mind. Back on the top of the stack it goes. */
export function returnToTruck(truck: Truck, pallet: Pallet): void {
  truck.cargo.push(pallet);
}

// ---------------------------------------------------------------- the painted boxes

export function setDown(state: SimState, pallet: Pallet, area: FloorPallet['area'], slot: number): FloorPallet {
  const f: FloorPallet = { pallet, area, slot, since: state.tick, claimed: null };
  state.floor.push(f);
  return f;
}

export function pickUp(state: SimState, f: FloorPallet): Pallet {
  state.floor = state.floor.filter((x) => x !== f);
  return f.pallet;
}

export const staged = (state: SimState): number => state.floor.reduce((n, f) => n + (f.area === 'cage' ? 0 : 1), 0);
/** Nothing more can come off a truck until something is put away. */
export const stagingFull = (state: SimState): boolean => freeSlot(state, 'staging') < 0 && (!state.overflowOpen || freeSlot(state, 'overflow') < 0);

/** Somebody has walked round it and read the label. */
export function check(state: SimState, pallet: Pallet, by: string): void {
  if (pallet.checked) return;
  pallet.checked = true;
  const story = storyOf(state, pallet.id);
  if (story) {
    story.checkedAt = state.tick;
    story.checkedBy = by;
    story.hurt = pallet.hurt;
  }
  if (!pallet.hurt) return;
  feed(state, 'warn', 'box', `Damaged pallet: ${pallet.sku}`, `${pallet.units} units, crushed corner`, 'STAGING');
  if (!openAsk(state, 'DAMAGED', { ref: pallet.id, sku: pallet.sku })) return;
  say(state, 'maren', 'radio', `Pallet ${pallet.id} has a crushed corner. ${pallet.units} of ${pallet.sku}. Where do you want it?`);
}

/** Written off: it stands in the cage with a purple ticket until the baler gets it. */
export function cage(state: SimState, pallet: Pallet, by: string): void {
  const slot = freeSlot(state, 'cage');
  if (slot >= 0) setDown(state, pallet, 'cage', slot);
  toDamages(state, pallet.sku, pallet.units, 'TRANSIT');
  state.freight.damaged++;
  closeStory(state, pallet, 'CAGE', by);
}

export function closeStory(state: SimState, pallet: Pallet, loc: 'CAGE' | 'SECOND' | keyof SimState['stock'], by: string): void {
  const story = storyOf(state, pallet.id);
  if (story) {
    story.putAt = state.tick;
    story.putBy = by;
    story.loc = loc;
  }
  const truck = state.trucks.find((t) => t.id === pallet.truck);
  if (truck) {
    if (loc === 'CAGE') truck.damaged++;
    else truck.good++;
  }
}

/** Overnight, the baler wins. */
export const emptyCage = (state: SimState): void => {
  state.floor = state.floor.filter((f) => f.area !== 'cage');
};

// ---------------------------------------------------------------- per-tick

/** Keeps the routine jobs of the receiving floor on the board for as long as there is something to do. */
function raiseFloorWork(state: SimState): void {
  const waiting = state.floor.filter((f) => f.area !== 'cage' && f.claimed !== 'ask');
  if (waiting.length === 0) return;
  const put = liveTask(state, 'PUT_AWAY');
  if (put) {
    put.total = put.done + waiting.length + state.staff.reduce((n, s) => n + (s.task === put.id && s.pallet ? 1 : 0), 0);
    put.crewMax = waiting.length > 7 ? 5 : waiting.length > 3 ? 4 : 2;
    put.priority = waiting.length > 9 ? 6 : 4;
  } else {
    openTask(state, {
      kind: 'PUT_AWAY', title: 'Clear the staging lanes', detail: `${waiting.length} pallets on the floor`, zone: 'STAGING', total: waiting.length, unit: 'pallets', crewMax: 3, priority: 4, source: 'routine',
    });
  }
  const unread = waiting.filter((f) => !f.pallet.checked).length;
  if (unread >= 2 && !liveTask(state, 'INSPECT')) {
    openTask(state, { kind: 'INSPECT', title: 'Check in the delivery', detail: `${unread} pallets, one clipboard`, zone: 'STAGING', total: unread, unit: 'pallets', crewMax: 1, priority: 4, source: 'routine' });
  }
}

/** With nobody to help, the driver gets on with it. Slowly, and with remarks. */
function driverHelps(state: SimState, truck: Truck): void {
  const crewed = state.tasks.some((t) => t.kind === 'UNLOAD' && t.ref === truck.id && isLive(t) && t.crew.length > 0);
  if (crewed || state.hands.from === 'truck') return;
  truck.budget += CONFIG.logistics.unloadBase;
  if (truck.budget < 1) return;
  const slot = freeSlot(state, 'staging');
  const pallet = slot >= 0 ? takeFromTruck(state, truck, 'driver') : null;
  if (!pallet) return;
  truck.budget -= 1;
  setDown(state, pallet, 'staging', slot);
}

export function tickLogistics(state: SimState): void {
  for (const truck of state.trucks) {
    if (truck.status === 'EN_ROUTE') {
      if (state.tick >= truck.arrivesAt && !truckAt(state, truck.dock)) dockTruck(state, truck);
      continue;
    }
    if (truck.status === 'EMPTY') {
      if (state.tick >= truck.departsAt) truck.status = 'DEPARTED';
      continue;
    }
    if (truck.status !== 'DOCKED') continue;
    if (!truck.cargo.isEmpty()) {
      driverHelps(state, truck);
      continue;
    }
    // Not until everybody is out of the trailer.
    if (state.staff.some((s) => s.onDuty && s.z < TRAILER.z0 + 0.4 && s.x > 8)) continue;
    truck.status = 'EMPTY';
    truck.departsAt = state.tick + DEPART_AFTER;
  }
  if (state.trucks.some((t) => t.status === 'DEPARTED')) {
    state.trucks = state.trucks.filter((t) => t.status !== 'DEPARTED');
  }
  if (state.tick % 3 === 0) raiseFloorWork(state);
  const backed = state.trucks.find((t) => t.status === 'DOCKED' && !t.cargo.isEmpty());
  if (backed && !state.overflowOpen && stagingFull(state)) {
    if (openAsk(state, 'STAGING', { ref: backed.id, count: backed.cargo.size() })) say(state, 'kovacs', 'radio', `Staging’s full and there’s ${backed.cargo.size()} still on the truck. Do I spill onto the crossing or make him wait?`);
  }
}
