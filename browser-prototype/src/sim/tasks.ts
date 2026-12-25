/** Work orders: who is needed where, and how far along they are. */
import { CATALOG, SKUS, type Sku } from './catalog.ts';
import { addStock, reserveUnits, shelfUnits } from './inventory.ts';
import { levelAt, STAGING, type ZoneId } from './layout.ts';
import { POIS, type Poi, poi } from './pois.ts';
import type { Role, SimState, Staff, Task, TaskKind } from './types.ts';

type NewTask = Pick<Task, 'kind' | 'title' | 'detail' | 'zone' | 'total' | 'unit' | 'crewMax' | 'priority' | 'source'> &
  Partial<Pick<Task, 'sku' | 'from' | 'to' | 'ref'>>;

const KEEP_FINISHED = 10;

export function openTask(state: SimState, t: NewTask): Task {
  const task: Task = {
    id: ++state.ids.task,
    status: 'open',
    done: 0,
    crew: [],
    createdAt: state.tick,
    finishedAt: 0,
    sku: null,
    from: null,
    to: null,
    ref: 0,
    ...t,
  };
  state.tasks.push(task);
  const finished = state.tasks.filter((x) => x.status === 'done' || x.status === 'cancelled');
  if (finished.length > KEEP_FINISHED) {
    const drop = new Set(finished.slice(0, finished.length - KEEP_FINISHED).map((x) => x.id));
    state.tasks = state.tasks.filter((x) => !drop.has(x.id));
  }
  return task;
}

export const isLive = (t: Task): boolean => t.status === 'open' || t.status === 'active';
export const taskById = (state: SimState, id: number): Task | undefined => state.tasks.find((t) => t.id === id);
export const staffById = (state: SimState, id: string): Staff | undefined => state.staff.find((s) => s.id === id);
export const liveTask = (state: SimState, kind: TaskKind, zone?: ZoneId): Task | undefined =>
  state.tasks.find((t) => t.kind === kind && isLive(t) && (zone === undefined || t.zone === zone));

/** `partial` keeps the honest count when a job ends short, e.g. pallets the water got to first. */
export function finishTask(state: SimState, task: Task, partial = false): void {
  task.status = 'done';
  if (!partial) task.done = Math.max(task.done, task.total);
  task.finishedAt = state.tick;
  releaseCrew(state, task);
}

/** Anything still in someone's hands goes back to where it came from, so no unit is ever lost to a cancelled job. */
export function dropLoad(state: SimState, s: Staff, task: Task | undefined): void {
  if (s.load && s.loadUnits > 0) {
    const loc = task?.from ?? CATALOG[s.load].reserveLoc ?? CATALOG[s.load].pickLoc;
    addStock(state, loc, s.load, s.loadUnits, s.lots);
  }
  s.load = null;
  s.loadUnits = 0;
  s.lots = [];
  if (s.pallet) {
    // Set it down on the box they were heading for, or the nearest free one. Somebody will move it.
    const slot = s.slot >= 0 && s.slot < STAGING.length ? s.slot : freeSlot(state, 'staging', s);
    state.floor.push({ pallet: s.pallet, area: 'staging', slot: Math.max(0, slot), since: state.tick, claimed: null });
    s.pallet = null;
  }
  for (const f of state.floor) if (f.claimed === s.id) f.claimed = null;
  s.slot = -1;
  s.snag = 0;
  if (s.train > 0) {
    const kind = task?.ref === 1 ? 'flatbeds' : 'carts';
    state.trolleys[kind] += s.train;
    s.train = 0;
  }
}

/** How `Staff.slot` says which painted box, in one number. */
export const SLOT_BASE = { staging: 0, overflow: 100, cage: 200 } as const;
const SLOTS = { staging: STAGING.length, overflow: 4, cage: 12 } as const;

/** The first painted box nobody has put anything on or spoken for, or -1. */
export function freeSlot(state: SimState, area: keyof typeof SLOT_BASE, me?: Staff): number {
  for (let k = 0; k < SLOTS[area]; k++) {
    if (state.floor.some((f) => f.area === area && f.slot === k)) continue;
    if (state.staff.some((s) => s !== me && s.slot === SLOT_BASE[area] + k)) continue;
    return k;
  }
  return -1;
}

export function releaseCrew(state: SimState, task: Task): void {
  for (const id of task.crew) {
    const s = staffById(state, id);
    if (!s) continue;
    dropLoad(state, s, task);
    s.task = 0;
    s.leg = 0;
    s.timer = 0;
    s.vehicle = s.role === 'forklift' ? 'forklift' : 'none';
    s.act = 'stand';
  }
  task.crew = [];
}

export function cancelTask(state: SimState, task: Task): void {
  releaseCrew(state, task);
  task.status = 'cancelled';
  task.finishedAt = state.tick;
}

/** How well each role fits each job; absent means never. */
const FIT: Record<TaskKind, Partial<Record<Role, number>>> = {
  UNLOAD: { forklift: 3, warehouse: 3 },
  PUT_AWAY: { warehouse: 3, forklift: 3, inventory: 1 },
  INSPECT: { inventory: 4, returns: 2 },
  CARTS: { floor: 2, warehouse: 1, cashier: 1 },
  RESTOCK: { warehouse: 3, inventory: 2, floor: 1 },
  MOVE_STOCK: { forklift: 4, warehouse: 2 },
  EVACUATE: { lead: 2, floor: 3, warehouse: 1 },
  ISOLATE_WATER: { warehouse: 3 },
  PUMP: { warehouse: 3, floor: 1 },
  CLEAN: { floor: 3, inventory: 1, warehouse: 1 },
  REPAIR: { warehouse: 2, inventory: 3 },
};

/** Kovacs lifts with the crew, and knows where the valve is. */
const KOVACS_FIT: Partial<Record<TaskKind, number>> = { MOVE_STOCK: 5, ISOLATE_WATER: 4, EVACUATE: 1 };

/** Player orders may pull people off routine work; routine work never pulls anyone. */
const canTake = (state: SimState, s: Staff, task: Task): boolean => {
  if (!s.onDuty || s.clockingOff || s.lane > 0 || s.task === task.id || s.pallet !== null || s.train > 0) return false;
  // Only a real emergency empties the kitchen, the returns desk or somebody's coffee break.
  if (onBreak(s) && task.priority < 9) return false;
  if (s.role === 'lead') return s.task === 0 && task.source !== 'routine';
  if (s.task === 0) return true;
  if (task.source === 'routine') return false;
  const current = taskById(state, s.task);
  return current !== undefined && current.source === 'routine' && current.priority + 2 <= task.priority && s.loadUnits === 0;
};

export function joinTask(state: SimState, s: Staff, task: Task): void {
  if (s.task) {
    const old = taskById(state, s.task);
    dropLoad(state, s, old);
    if (old) old.crew = old.crew.filter((id) => id !== s.id);
  }
  s.task = task.id;
  s.leg = 0;
  s.timer = 0;
  s.path = [];
  s.at = 0;
  s.slot = -1;
  const hauling = task.kind === 'MOVE_STOCK' || task.kind === 'UNLOAD' || task.kind === 'RESTOCK' || task.kind === 'PUT_AWAY';
  s.vehicle = !hauling ? 'none' : s.role === 'forklift' && task.kind !== 'RESTOCK' ? 'forklift' : 'jack';
  s.act = 'walk';
  task.crew.push(s.id);
  if (task.status === 'open') task.status = 'active';
}

export function assignCrews(state: SimState): void {
  const waiting = state.tasks.filter((t) => isLive(t) && t.crew.length < t.crewMax);
  // Nobody restocks by lamplight: the night crew looks after its guests.
  if (waiting.length === 0 || state.night.open) return;
  waiting.sort((a, b) => b.priority - a.priority || a.id - b.id);
  for (const task of waiting) {
    const fit = FIT[task.kind];
    const target = workSpot(task, 0);
    while (task.crew.length < task.crewMax) {
      let best: Staff | null = null;
      let bestScore = -Infinity;
      for (const s of state.staff) {
        const suit = s.id === 'kovacs' ? KOVACS_FIT[task.kind] : fit[s.role];
        if (!suit || !canTake(state, s, task)) continue;
        const score = suit * 14 - Math.hypot(s.x - target.x, s.z - target.z) * 0.7 - (levelAt(s.y) !== target.level ? 26 : 0) - (s.task ? 12 : 0);
        if (score > bestScore) {
          best = s;
          bestScore = score;
        }
      }
      if (!best) break;
      joinTask(state, best, task);
    }
  }
}

/** Sitting down in the staff room, for once. */
export const onBreak = (s: Staff): boolean => POIS[s.post]?.id.startsWith('post-staff-room') === true && s.timer > 0 && s.task === 0;

const SPOTS: Partial<Record<TaskKind, readonly string[]>> = {
  EVACUATE: ['work-bay1-usher', 'work-bay1-edge', 'post-crossing'],
  ISOLATE_WATER: ['work-bay1-valve'],
  PUMP: ['work-bay1-1', 'work-bay1-3', 'work-bay1-edge'],
};

/** Where crew member `i` stands to do this job. */
export function workSpot(task: Task, i: number): Poi {
  if (task.kind === 'UNLOAD' || task.kind === 'PUT_AWAY' || task.kind === 'INSPECT') return poi(`work-staging-${i % STAGING.length}`);
  if (task.kind === 'CARTS') return poi('shelter-1');
  if (task.kind === 'REPAIR') return poi(`cashier-${Math.max(1, task.ref)}`);
  if (task.zone === 'BAY_1') {
    const names = SPOTS[task.kind];
    if (names) return poi(names[i % names.length]);
  }
  const inZone = POIS.filter((p) => p.zone === task.zone && (p.kind === 'work' || p.kind === 'pick' || p.kind === 'look' || p.kind === 'post'));
  return inZone.length > 0 ? inZone[(i * 3 + task.id) % inZone.length] : poi('post-crossing');
}

const RESTOCK_BELOW = 0.45;

/** Routine shelf refills. Skipped while a bay is closed or the reserve is empty. */
export function raiseRestocks(state: SimState): void {
  for (const sku of SKUS) {
    const spec = CATALOG[sku];
    if (!spec.reserveLoc) continue;
    if (sku === 'BIRCH-PALLET' && (state.closed.BAY_1 || (state.flood && !state.flood.resolvedAt))) continue;
    if (shelfUnits(state, sku) >= spec.shelfCap * RESTOCK_BELOW) continue;
    if (reserveUnits(state, sku) <= 0) continue;
    if (state.tasks.some((t) => (t.kind === 'RESTOCK' || t.kind === 'MOVE_STOCK') && t.sku === sku && isLive(t))) continue;
    openRestock(state, sku, 'routine', 2, 2);
  }
}

export function openRestock(state: SimState, sku: Sku, source: Task['source'], priority: number, crewMax: number): Task | null {
  const spec = CATALOG[sku];
  if (!spec.reserveLoc) return null;
  const units = Math.min(reserveUnits(state, sku), spec.shelfCap - shelfUnits(state, sku));
  if (units <= 0) return null;
  const zone = zoneForSku(sku);
  return openTask(state, {
    kind: 'RESTOCK',
    title: zone === 'BAY_1' ? 'Restock Bay 1' : zone === 'MARKET_HALL' ? 'Restock the cup wall' : `Restock Aisle ${zone.slice(-2)}`,
    detail: sku,
    zone,
    total: units,
    unit: 'units',
    crewMax,
    priority,
    source,
    sku,
    from: spec.reserveLoc,
    to: spec.pickLoc,
  });
}

export const zoneForSku = (sku: Sku): ZoneId => {
  const loc = CATALOG[sku].pickLoc;
  if (loc === 'BAY1_LOW') return 'BAY_1';
  if (loc === 'BISTRO') return 'RESTAURANT';
  if (loc === 'MARKET') return 'MARKET_HALL';
  return `AISLE_${loc.slice(1)}` as ZoneId;
};

export const skuForZone = (zone: ZoneId): Sku | null => SKUS.find((s) => zoneForSku(s) === zone) ?? null;
