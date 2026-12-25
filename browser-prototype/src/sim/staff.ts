/**
 * People on shift: where they are, what they carry, what they do next.
 *
 * Whatever they move, they move by walking it there. A pallet leaves the truck
 * on somebody's forks, stands on a painted box until somebody reads the label,
 * and reaches the rack because somebody pushed it the whole way.
 */
import { keepPromise, breakPromise } from './story.ts';
import { personById, ROSTER } from '../npc/roster.ts';
import { CATALOG, type StockLoc } from './catalog.ts';
import { cashierReady, MANAGER, seatFor, SELF_SERVICE } from './checkout.ts';
import { CONFIG } from './config.ts';
import { avoidThings, TURN, turnBlocked } from './display.ts';
import { clamp01 } from './economy.ts';
import type { Rect } from './geometry.ts';
import { addStock, homeFor, noteShelved, putAway, takeLots } from './inventory.ts';
import { flooding, isolateWater } from './incidents.ts';
import { dockX } from './layout.ts';
import { feed, say } from './log.ts';
import { cage, check, closeStory, pickUp, setDown, takeFromTruck, trailerFace } from './logistics.ts';
import { CREW, HAULING } from './nav.ts';
import { FLATBEDS, CARTS, type Poi, POIS, poi, SHELTERS } from './pois.ts';
import { headForTills, shoppersIn } from './shoppers.ts';
import { dropLoad, finishTask, freeSlot, SLOT_BASE, staffById, taskById, workSpot } from './tasks.ts';
import { CLOSE_AT, dayOf, minuteOfDay, OPEN_AT, weekdayIndex } from './time.ts';
import type { Commitment, FloorPallet, Lane, Pallet, SimState, Staff, Task } from './types.ts';
import { newWalker, placeAt, sendTo, settle, shuffleTo, step, walksThrough } from './walk.ts';

/** People are in a little before their shift: it is a long way from the staff gate to the kitchens. */
const EARLY = 34;
const LOCKER_ROOM = ['post-lockers', 'post-lockers-b', 'post-board'] as const;
const BREAK_ROOM = ['post-staff-room', 'post-staff-room-b', 'post-kitchenette'] as const;
const BREAK = 26;

export function createStaff(state: SimState): Staff[] {
  return ROSTER.map((p) => ({
    ...newWalker(state.random.range('staff', -0.1, 1)),
    id: p.id,
    name: p.name,
    title: p.title,
    role: p.role,
    named: p.named,
    look: state.random.int('staff', 0, 1 << 24),
    shiftStart: p.shift,
    hours: CONFIG.finance.shiftHours,
    baseHours: CONFIG.finance.shiftHours,
    overtime: 0,
    wage: CONFIG.finance.wagePerHour,
    onDuty: false,
    leftOnDay: 0,
    morale: p.morale,
    fatigue: 0.3,
    loyalty: p.loyalty,
    stress: 0.3,
    skill: p.skill,
    lane: 0,
    task: 0,
    post: 0,
    act: 'stand',
    vehicle: 'none',
    load: null,
    loadUnits: 0,
    lots: [],
    pallet: null,
    slot: -1,
    train: 0,
    snag: 0,
    rested: 0,
    leg: 0,
    timer: 0,
    clockingOff: false,
    lowDays: 0,
    awayOnDay: 0,
    talks: 0,
    loanedUntil: 0,
  }));
}

export const onDutyCount = (state: SimState): number => state.staff.reduce((n, s) => n + (s.onDuty ? 1 : 0), 0);
export const headcount = (state: SimState): number => state.staff.reduce((n, s) => n + (s.leftOnDay ? 0 : 1), 0);

// ---------------------------------------------------------------- shifts

export function clockIn(state: SimState, s: Staff, at?: Poi): void {
  s.onDuty = true;
  s.clockingOff = false;
  s.lane = 0;
  s.task = 0;
  s.leg = 0;
  s.act = 'walk';
  s.vehicle = 'none';
  s.slot = -1;
  placeAt(s, at ?? poi('post-staff-gate'));
  if (at) {
    takePost(state, s);
    return;
  }
  // In by the staff gate, coat off, then to work.
  s.post = poi(LOCKER_ROOM[s.look % LOCKER_ROOM.length]).index;
  s.timer = 2;
  sendTo(s, POIS[s.post], CREW);
}

/** Lets go of whatever they are doing, cleanly: nothing carried is ever lost. */
export function leaveTask(state: SimState, s: Staff, task: Task | undefined): void {
  dropLoad(state, s, task);
  if (task) {
    task.crew = task.crew.filter((id) => id !== s.id);
    if (task.crew.length === 0 && task.status === 'active') task.status = 'open';
  }
  s.task = 0;
  s.leg = 0;
  s.timer = 0;
  s.snag = 0;
  s.vehicle = 'none';
  s.hurry = false;
}

function clockOff(state: SimState, s: Staff): void {
  leaveTask(state, s, taskById(state, s.task));
  s.lane = 0;
  s.clockingOff = true;
  sendTo(s, poi('post-staff-gate'), CREW);
  const early = promisedHome(state, s);
  if (early) keepPromise(state, s.id, ['TIME_OFF']);
}

/** The last customers of the night still get to pay. */
const lastOrders = (state: SimState): boolean => {
  const m = minuteOfDay(state.tick);
  return m >= CLOSE_AT && m < CLOSE_AT + 75 && state.shoppers.some((x) => x.cart.length > 0);
};

/** Nobody walks off a till with a queue at it. */
const mustStay = (state: SimState, s: Staff): boolean => {
  if (s.pallet || s.train > 0) return true;
  if (!s.lane) return false;
  const lane = state.lanes[s.lane - 1];
  return !lane.queue.isEmpty() || lane.current !== null || lastOrders(state);
};

const GRACE = 25;
/** Somebody was told they could go, and it is time. */
const promisedHome = (state: SimState, s: Staff): Commitment | undefined =>
  state.commitments.find((c) => c.npc === s.id && c.kind === 'TIME_OFF' && c.status === 'CONFIRMED' && c.dueAt !== undefined && state.tick >= c.dueAt);

function chaseTheClock(state: SimState, s: Staff, promise: Commitment): void {
  const late = state.tick - (promise.dueAt ?? state.tick);
  const waiting = s.lane ? state.lanes[s.lane - 1].queue.size() : 0;
  if (late === 1 && s.lane) say(state, s.id, 'radio', `It’s five. I’ve got ${waiting > 1 ? `${waiting} people` : 'somebody'} in my line and I can’t just stand up. Can you get down here?`);
  if (late === 12 && s.lane) say(state, s.id, 'radio', 'They start at half past. I’m still on six.');
  if (late > GRACE) breakPromise(state, promise);
}

const taken = (state: SimState, s: Staff, place: number): boolean =>
  state.staff.some((o) => o !== s && o.onDuty && !o.clockingOff && o.task === 0 && o.lane === 0 && o.place === place);

/** Who stays when the ceiling lights go off, and where they stand. */
export const NIGHT_POSTS: Partial<Record<string, readonly string[]>> = {
  kovacs: ['post-greeter', 'post-door'],
  priya: ['post-floor-living', 'post-floor-rooms'],
  idris: ['post-floor-home', 'post-landing'],
};

export function takePost(state: SimState, s: Staff, skip = -1): void {
  const posts = ((state.night.open && NIGHT_POSTS[s.id]) || personById(s.id)?.posts || ['post-service']).map(poi);
  const free = posts.filter((p) => p.index !== skip && !taken(state, s, p.index));
  // A cook who wanders off mid-morning is a cook nobody can find. Kitchens stay put.
  const next = s.role === 'bistro' && !state.night.open && posts.some((p) => p.index === skip) ? POIS[skip] : (free[0] ?? (skip >= 0 ? POIS[skip] : posts[s.look % posts.length]));
  s.post = next.index;
  s.vehicle = s.role === 'forklift' ? 'forklift' : 'none';
  if (s.place !== next.index || s.at < s.path.length) go(s, next);
  s.timer = state.random.int('staff', 26, 70);
}

/** Half an hour with a coffee, if the day allows it. */
function wantsBreak(state: SimState, s: Staff, m: number, day: number): boolean {
  if (s.rested === day || state.night.open || flooding(state)) return false;
  const into = m - s.shiftStart;
  if (into < 150 || into > (s.hours + s.overtime) * 60 - 70) return false;
  // Nobody eats while everybody else is trying to.
  if (BUSY[s.role]?.some(([from, until]) => m >= from && m < until)) return false;
  let [away, left] = [0, 0];
  for (const o of state.staff) {
    if (!o.onDuty || o.clockingOff) continue;
    if (isBreakRoom(o.post)) {
      away++;
      if (o.role === s.role) return false;
    } else if (o.role === s.role) left++;
  }
  return away < BREAK_ROOM.length && (left > 1 || s.role === 'lead' || s.role === 'inventory');
}
/** When each kind of work cannot spare anybody, in minutes since four in the morning. */
const BUSY: Partial<Record<Staff['role'], readonly (readonly [number, number])[]>> = { bistro: [[380, 600], [765, 940]], cashier: [[740, 940]] };
const isBreakRoom = (post: number): boolean => (BREAK_ROOM as readonly string[]).includes(POIS[post].id);

// ---------------------------------------------------------------- tills

/** A wide lane first, because flatbeds only fit those. */
const LANE_ORDER = [4, 1, 2, 3, 5, 6, 8, 7] as const;

/** Gets somebody up off a till. */
export function unseat(state: SimState, lane: Lane): void {
  const cashier = lane.cashier ? staffById(state, lane.cashier) : undefined;
  if (cashier && cashier.lane === lane.id) {
    cashier.lane = 0;
    takePost(state, cashier);
  }
  if (lane.cashier === MANAGER) state.hands.lane = 0;
  lane.cashier = null;
}

/** Shuts a lane and sends its queue elsewhere. */
export function closeLane(state: SimState, lane: Lane): void {
  lane.open = false;
  const waiting = lane.queue.toArray();
  while (!lane.queue.isEmpty()) lane.queue.dequeue();
  for (const id of waiting) {
    const s = state.shoppers.find((x) => x.id === id);
    if (s) headForTills(state, s);
  }
  if (lane.cashier && lane.cashier !== SELF_SERVICE && !lane.current) unseat(state, lane);
}

function staffLanes(state: SimState): void {
  const m = minuteOfDay(state.tick);
  const day = dayOf(state.tick);
  const trading = (m >= OPEN_AT - 25 && m < CLOSE_AT) || lastOrders(state);
  for (const lane of state.lanes) {
    if (!lane.cashier || lane.cashier === SELF_SERVICE) continue;
    if (lane.cashier === MANAGER) {
      if (!trading && lane.queue.isEmpty() && !lane.current) state.hands.lane = 0;
      if (state.hands.lane !== lane.id) lane.cashier = null;
      else lane.open = trading;
      continue;
    }
    const s = staffById(state, lane.cashier);
    if (!s || !s.onDuty || s.lane !== lane.id) {
      lane.cashier = null;
      continue;
    }
    // On loan, and the loan is up: no new faces, then back upstairs.
    if (s.role !== 'cashier' && s.loanedUntil > 0 && state.tick >= s.loanedUntil) lane.open = false;
    if ((lane.held || !lane.open) && !lane.current && lane.queue.isEmpty() && (lane.held || s.role !== 'cashier' || !trading)) unseat(state, lane);
  }
  if (trading && lastOrders(state) === false) {
    // The rota pays for three tills and four after school. Past that, Soren waits until it hurts or until you say so.
    const open = state.lanes.filter((l) => l.cashier && !l.held);
    const waiting = open.reduce((n, l) => n + l.queue.size() + (l.current ? 1 : 0), 0) + state.shoppers.reduce((n, s) => n + (s.state === 'toQueue' ? 0.6 : 0), 0);
    const cap = 3 + (m >= 720 ? 1 : 0) + (weekdayIndex(day) >= 5 ? 1 : 0);
    if (open.length < 2 || (open.length < cap && waiting > open.length * 3) || waiting > open.length * 5.5) {
      for (const id of LANE_ORDER) {
        const lane = state.lanes[id - 1];
        if (lane.cashier || lane.held) continue;
        const free = state.staff.find((s) => s.role === 'cashier' && s.onDuty && !s.clockingOff && !s.lane && !s.task && !isBreakRoom(s.post));
        if (free) seatFor(lane, free);
        break;
      }
    } else if (open.length > 2 && waiting < (open.length - 1) * 0.9 && state.tick % 12 === 0) {
      const spare = [...open].reverse().find((l) => l.queue.isEmpty() && !l.current && l.cashier !== SELF_SERVICE && l.cashier !== MANAGER && l.id !== 4);
      if (spare) {
        spare.open = false;
        unseat(state, spare);
      }
    }
  }
  for (const lane of state.lanes) {
    if (lane.cashier === SELF_SERVICE) lane.open = trading && !lane.held;
    else if (lane.open && !lane.cashier) closeLane(state, lane);
    else if (lane.open && !trading && lane.queue.isEmpty()) lane.open = false;
  }
}

// ---------------------------------------------------------------- getting about

const wheeled = (s: Staff): boolean => s.vehicle !== 'none' || s.train > 0;

/** Wheels go by the lift and the wide doors. If wheels cannot get there, legs can. */
function go(s: Staff, to: Poi): void {
  if (wheeled(s) && sendTo(s, to, HAULING)) return;
  if (s.vehicle === 'forklift') s.vehicle = 'none';
  sendTo(s, to, CREW);
}

const speedOf = (s: Staff, task: Task | undefined): number => {
  const pace = s.vehicle === 'forklift' ? CONFIG.movement.forklift : s.vehicle === 'jack' || s.train > 0 ? CONFIG.movement.jack : CONFIG.movement.staff;
  const urgent = task !== undefined && task.priority >= 9;
  return s.vehicle === 'forklift' ? pace : urgent ? Math.max(pace, wheeled(s) ? 2.7 : CONFIG.movement.hurry) : pace;
};

/** The corner of the birch rack. Anything on wheels has to swing wide here. */
const CORNER: Rect = { x0: TURN.x - 1.1, z0: TURN.z - 0.1, x1: TURN.x + 1.2, z1: TURN.z + 2 };
const NEAR_CORNER = 2.1;
const BY_HAND = 5;

/** Gets on with the walk to `to`. True on arrival. A blocked corner costs five minutes and some language. */
function travel(state: SimState, s: Staff, task: Task | undefined, to: Poi): boolean {
  const arrived = s.at >= s.path.length;
  if (s.place !== to.index || (arrived && Math.abs(s.x - to.x) + Math.abs(s.z - to.z) + Math.abs(s.y - to.y) > 0.5)) {
    go(s, to);
    s.snag = wheeled(s) && turnBlocked(state.display) && walksThrough(s, CORNER, 0) ? BY_HAND : 0;
  }
  if (s.snag > 0 && s.y < 0.5 && Math.hypot(s.x - TURN.x, s.z - (TURN.z + 0.9)) < NEAR_CORNER) {
    if (s.act !== 'judge') grumble(state, s);
    s.act = 'judge';
    s.snag--;
    state.day.snags++;
    return false;
  }
  s.act = s.vehicle === 'forklift' ? 'drive' : wheeled(s) ? 'haul' : 'walk';
  s.hurry = task !== undefined && task.priority >= 9;
  if (!step(s, speedOf(s, task))) return false;
  s.yaw = to.face;
  return true;
}

function grumble(state: SimState, s: Staff): void {
  const line = s.id === 'kovacs' ? 'Trolley won’t clear the corner. That desk’s in the turn.' : 'Can’t swing it past that desk. Going round by hand.';
  if (flooding(state) && state.flood) {
    if (++state.flood.snags % 3 === 1) say(state, s.id, 'radio', line);
  } else if (state.day.snags === 0) say(state, s.id, 'radio', line);
}

// ---------------------------------------------------------------- shelf work

/** Where a haul starts and ends. */
function haulEnd(task: Task, which: 'from' | 'to', i: number): Poi {
  const loc = task[which];
  if (loc === 'BAY1_LOW') return poi(`work-bay1-${(i * 2 + task.done) % 5}`);
  if (loc === 'BAY1_HIGH') return poi(i % 2 === 0 ? 'work-bay1-dry' : 'work-bay1-dry-b');
  if (loc === 'BAY2' && task.sku) return poi(`work-bay2-${task.sku}`);
  if (loc === 'MARKET') return poi('work-cups');
  if (loc && /^A0\d$/.test(loc)) {
    const faces = POIS.filter((p) => p.kind === 'pick' && p.sku === task.sku);
    return faces[(i * 3 + task.id) % faces.length];
  }
  return workSpot(task, i);
}

function haul(state: SimState, s: Staff, task: Task, i: number): void {
  const sku = task.sku;
  if (!sku || !task.from || !task.to) return finishTask(state, task, true);
  const perTrip = CATALOG[sku].perPallet * (s.vehicle === 'forklift' ? 2 : 1);

  if (s.leg === 0 || s.leg === 2) {
    if (!travel(state, s, task, haulEnd(task, s.leg === 0 ? 'from' : 'to', i))) return;
    s.leg++;
    s.timer = 2;
    return;
  }

  s.act = 'work';
  if (--s.timer > 0) return;
  if (s.leg === 1) {
    let carried = 0;
    for (const id of task.crew) carried += staffById(state, id)?.loadUnits ?? 0;
    const took = takeLots(state, task.from, sku, Math.min(perTrip, task.total - task.done - carried));
    if (took.units === 0) {
      if (carried === 0) finishTask(state, task, true);
      else s.timer = 3;
      return;
    }
    s.load = sku;
    s.loadUnits = took.units;
    s.lots = took.lots;
    s.leg = 2;
    return;
  }
  addStock(state, task.to, sku, s.loadUnits, s.lots);
  if (task.to === CATALOG[sku].pickLoc) noteShelved(state, s.lots, s.id);
  task.done += s.loadUnits;
  if (task.from === 'BAY1_LOW' && state.flood && !state.flood.resolvedAt) {
    state.flood.lifted += s.loadUnits;
    if (state.flood.lifted <= perTrip) feed(state, 'good', 'box', 'First birch pallets up', `${task.total - task.done} to go`, 'BAY_1');
  }
  s.load = null;
  s.loadUnits = 0;
  s.lots = [];
  s.leg = 0;
  if (task.done >= task.total) {
    finishTask(state, task);
    feed(state, 'good', 'box', task.title, task.kind === 'MOVE_STOCK' ? `${task.total} pallets clear of the water` : `${task.total} units on the shelf`, task.zone);
  }
}

// ---------------------------------------------------------------- receiving

/** Done here; anybody still carrying something carries on. */
function stepOut(state: SimState, s: Staff, task: Task, finished: boolean): void {
  leaveTask(state, s, task);
  takePost(state, s);
  if (task.crew.length === 0 && finished) finishTask(state, task);
}

/** Speaks for a painted box before lifting anything. Nobody stands about holding six hundred kilos. */
function speakFor(state: SimState, s: Staff): boolean {
  if (s.slot >= 0) return true;
  const k = freeSlot(state, 'staging', s);
  if (k >= 0) s.slot = SLOT_BASE.staging + k;
  else if (state.overflowOpen) {
    const o = freeSlot(state, 'overflow', s);
    if (o >= 0) s.slot = SLOT_BASE.overflow + o;
  }
  return s.slot >= 0;
}

const boxPlace = (slot: number): Poi =>
  slot >= SLOT_BASE.cage ? poi(`work-cage-${slot - SLOT_BASE.cage}`) : slot >= SLOT_BASE.overflow ? poi(`work-overflow-${slot - SLOT_BASE.overflow}`) : poi(`work-staging-${slot}`);

/** Trailer to staging and back, last on first off. */
function unload(state: SimState, s: Staff, task: Task): void {
  const truck = state.trucks.find((t) => t.id === task.ref);
  if (!s.pallet && (!truck || truck.cargo.isEmpty())) return stepOut(state, s, task, true);
  const n = truck?.dock ?? 2;
  switch (s.leg) {
    case 0: {
      const dock = poi(`work-dock${n}`);
      if (!speakFor(state, s)) {
        // Nowhere to put the next one. Lean on something and wait.
        if (travel(state, s, task, poi(n === 1 ? 'post-receiving-b' : n === 2 ? 'post-receiving-c' : 'post-receiving-d'))) s.act = 'stand';
        return;
      }
      if (!travel(state, s, task, dock) || !truck) return;
      const face = trailerFace(truck);
      shuffleTo(s, poi(`work-dock${n}-inside`), dockX(n) + face.dx, face.z);
      s.leg = 1;
      return;
    }
    case 1:
      s.act = s.vehicle === 'forklift' ? 'drive' : 'haul';
      if (!step(s, speedOf(s, task) * 0.75)) return;
      s.yaw = Math.PI;
      s.act = 'work';
      s.pallet = truck ? takeFromTruck(state, truck, s.id) : null;
      s.leg = s.pallet ? 2 : 0;
      return;
    case 2:
      if (travel(state, s, task, boxPlace(s.slot))) s.leg = 3;
      return;
    default: {
      s.act = 'work';
      if (s.pallet) {
        const over = s.slot >= SLOT_BASE.overflow;
        setDown(state, s.pallet, over ? 'overflow' : 'staging', over ? s.slot - SLOT_BASE.overflow : s.slot);
      }
      s.pallet = null;
      s.slot = -1;
      s.leg = 0;
    }
  }
}

const boxOf = (f: FloorPallet): Poi => boxPlace(SLOT_BASE[f.area] + f.slot);

/** Broad daylight on the crossing is no place for a forklift. */
const forkliftMay = (state: SimState, p: Pallet): boolean => {
  if (p.sku === 'BISTRO-PLATE') return false;
  if (p.hurt && p.checked && state.hurtPolicy === 'second') return false;
  const m = minuteOfDay(state.tick);
  return p.sku !== 'BIRCH-PALLET' || m < OPEN_AT || m > CLOSE_AT || state.closed.BAY_1 !== undefined;
};

/** What to move next: off the crossing first, then whatever has already been looked at, then the oldest. */
function nextPallet(state: SimState, s: Staff): FloorPallet | null {
  let best: FloorPallet | null = null;
  let bestScore = -Infinity;
  for (const f of state.floor) {
    if (f.claimed || f.area === 'cage') continue;
    if (s.vehicle === 'forklift' && !forkliftMay(state, f.pallet)) continue;
    const at = boxOf(f);
    const score = (f.area === 'overflow' ? 60 : 0) + (f.pallet.checked ? 24 : 0) + (state.tick - f.since) * 0.4 - Math.hypot(at.x - s.x, at.z - s.z) * 0.5;
    if (score > bestScore) {
      best = f;
      bestScore = score;
    }
  }
  return best;
}

const PLACE_OF: Partial<Record<StockLoc, string>> = { BISTRO: 'work-kitchen', MARKET: 'work-cups', BAY1_HIGH: 'work-bay1-dry' };

function clearStaging(state: SimState, s: Staff, task: Task): void {
  if (!s.pallet) {
    let f = state.floor.find((x) => x.claimed === s.id);
    if (!f) {
      f = nextPallet(state, s) ?? undefined;
      if (!f && s.vehicle === 'forklift') {
        s.vehicle = 'jack';
        f = nextPallet(state, s) ?? undefined;
      }
      if (!f) return stepOut(state, s, task, true);
      f.claimed = s.id;
      s.leg = 0;
    }
    if (s.leg === 0) {
      if (!travel(state, s, task, boxOf(f))) return;
      s.leg = 1;
      s.timer = f.pallet.checked ? 1 : state.random.int('freight', CONFIG.logistics.checkTicks[0], CONFIG.logistics.checkTicks[1] + 1);
    }
    s.act = f.pallet.checked ? 'work' : 'scan';
    if (--s.timer > 0) return;
    if (!f.pallet.checked) {
      check(state, f.pallet, s.id);
      s.timer = 1;
      // Somebody has been asked what to do with it. Next.
      if (f.claimed !== s.id) s.leg = 0;
      return;
    }
    s.pallet = pickUp(state, f);
    s.leg = 2;
    return;
  }

  const p = s.pallet;
  const bad = p.hurt && state.hurtPolicy !== 'shelf';
  const loc = homeFor(state, p.sku);
  if (bad && state.hurtPolicy === 'cage' && s.slot < SLOT_BASE.cage) s.slot = SLOT_BASE.cage + Math.max(0, freeSlot(state, 'cage', s));
  const to =
    bad ? (state.hurtPolicy === 'cage' ? boxPlace(s.slot) : poi('work-second'))
    : loc === 'BAY1_LOW' ? poi(`work-bay1-${p.id % 5}`)
    : poi(PLACE_OF[loc] ?? `work-bay2-${p.sku}`);
  if (s.leg === 2) {
    if (!travel(state, s, task, to)) return;
    s.leg = 3;
    s.timer = loc === 'BAY2' ? 2 : 1;
    return;
  }
  s.act = 'work';
  if (--s.timer > 0) return;
  s.pallet = null;
  s.slot = -1;
  s.leg = 0;
  if (bad && state.hurtPolicy === 'cage') cage(state, p, s.id);
  else {
    const home = bad ? 'SECOND' : loc;
    putAway(state, p, home);
    state.freight[bad ? 'second' : 'good']++;
    closeStory(state, p, home, s.id);
    if (home === CATALOG[p.sku].pickLoc) noteShelved(state, [p.id, p.units], s.id);
  }
  task.done++;
}

/** One clipboard, one pencil, every label. */
function inspect(state: SimState, s: Staff, task: Task): void {
  let f = state.floor.find((x) => x.claimed === s.id);
  if (!f) {
    f = state.floor.filter((x) => !x.claimed && !x.pallet.checked && x.area !== 'cage').sort((a, b) => a.since - b.since || a.slot - b.slot)[0];
    if (!f) return stepOut(state, s, task, true);
    f.claimed = s.id;
    s.leg = 0;
  }
  if (s.leg === 0) {
    if (!travel(state, s, task, boxOf(f))) return;
    s.leg = 1;
    s.timer = CONFIG.logistics.checkTicks[0];
  }
  s.act = 'scan';
  if (--s.timer > 0) return;
  check(state, f.pallet, s.id);
  if (f.claimed === s.id) f.claimed = null;
  s.leg = 0;
  task.done = Math.min(task.total, task.done + 1);
}

// ---------------------------------------------------------------- trolleys

const TRAIN = { carts: 9, flatbeds: 4 } as const;

function fetchTrolleys(state: SimState, s: Staff, task: Task, i: number): void {
  const kind = task.ref === 1 ? 'flatbeds' : 'carts';
  const park = state.trolleys;
  if (s.leg === 0) {
    let k = SHELTERS.findIndex((p) => p.index === s.place);
    if (k < 0 || park.out[k][kind] === 0) {
      const ranked = park.out.map((o, n) => ({ n, count: o[kind] })).filter((o) => o.count > 0).sort((a, b) => b.count - a.count || a.n - b.n);
      if (ranked.length === 0) return stepOut(state, s, task, true);
      k = ranked[i % ranked.length].n;
    }
    if (!travel(state, s, task, SHELTERS[k])) return;
    const n = Math.min(TRAIN[kind], park.out[k][kind]);
    if (n === 0) return;
    park.out[k][kind] -= n;
    s.train = n;
    s.leg = 1;
    s.timer = 2;
    return;
  }
  if (s.leg === 1) {
    s.act = 'work';
    if (--s.timer <= 0) s.leg = 2;
    return;
  }
  if (!travel(state, s, task, kind === 'flatbeds' ? FLATBEDS[i % FLATBEDS.length] : CARTS[4 + (i % 3)])) return;
  park[kind] += s.train;
  task.done += s.train;
  s.train = 0;
  s.leg = 0;
  if (task.done >= task.total) {
    finishTask(state, task);
    feed(state, 'good', 'broom', kind === 'flatbeds' ? 'Flatbeds are back in' : 'Trolleys are back in', `${task.done} brought in from the snow`, 'CROSSING');
  }
}

// ---------------------------------------------------------------- everything else

const nearestPlace = (x: number, z: number, level: number): Poi => {
  let best = POIS[0];
  let least = Infinity;
  for (const p of POIS) {
    if (p.level !== level || p.kind === 'pay') continue;
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < least) {
      least = d;
      best = p;
    }
  }
  return best;
};

function doTask(state: SimState, s: Staff, task: Task): void {
  const i = Math.max(0, task.crew.indexOf(s.id));
  switch (task.kind) {
    case 'RESTOCK':
    case 'MOVE_STOCK':
      return haul(state, s, task, i);
    case 'UNLOAD':
      return unload(state, s, task);
    case 'PUT_AWAY':
      return clearStaging(state, s, task);
    case 'INSPECT':
      return inspect(state, s, task);
    case 'CARTS':
      return fetchTrolleys(state, s, task, i);
    case 'EVACUATE': {
      const there = travel(state, s, task, workSpot(task, i));
      if (there) s.act = 'usher';
      if (i !== 0) return;
      const inside = shoppersIn(state, task.zone);
      task.done = Math.max(task.done, Math.min(task.total, task.total - inside));
      if (inside === 0 && there && ++s.timer > 4) {
        finishTask(state, task);
        feed(state, 'good', 'shield', task.title, 'Everyone is out', task.zone);
      }
      return;
    }
    case 'ISOLATE_WATER':
      if (!travel(state, s, task, workSpot(task, 0))) return;
      s.act = 'work';
      if (++s.timer > 6) {
        finishTask(state, task);
        isolateWater(state);
      }
      return;
    case 'PUMP':
      if (travel(state, s, task, workSpot(task, i))) s.act = 'work';
      return;
    case 'CLEAN': {
      const spill = state.spills.find((p) => p.id === task.ref);
      if (!spill) return finishTask(state, task);
      if (!travel(state, s, task, nearestPlace(spill.x, spill.z, spill.level))) return;
      s.act = 'work';
      if (++s.timer > 8) {
        spill.cleaned = true;
        finishTask(state, task);
        feed(state, 'good', 'broom', task.title, 'Floor is dry', task.zone);
      }
      return;
    }
    case 'REPAIR': {
      const lane = state.lanes[task.ref - 1];
      if (!travel(state, s, task, poi(`lane-exit-${task.ref}`))) return;
      s.act = 'scan';
      if (++s.timer > 9) {
        if (lane) lane.faultUntil = state.tick;
        finishTask(state, task);
        feed(state, 'good', 'wrench', task.title, 'Scanner is back', 'CHECKOUTS');
      }
    }
  }
}

const IDLE_ACT: Record<Staff['role'], Staff['act']> = {
  floor: 'stand',
  cashier: 'stand',
  warehouse: 'scan',
  forklift: 'stand',
  inventory: 'scan',
  returns: 'serve',
  bistro: 'serve',
  lead: 'stand',
};

function act(state: SimState, s: Staff, m: number, day: number): void {
  if (s.clockingOff) {
    s.act = 'walk';
    if (step(s, CONFIG.movement.staff)) {
      s.onDuty = false;
      s.clockingOff = false;
    }
    return;
  }
  if (s.lane) {
    const lane = state.lanes[s.lane - 1];
    s.hurry = true;
    if (step(s, CONFIG.movement.hurry)) {
      s.yaw = -Math.PI / 2;
      s.act = lane.current && cashierReady(state, lane) ? 'serve' : 'stand';
    } else s.act = 'walk';
    return;
  }
  if (s.task) {
    const task = taskById(state, s.task);
    if (task && (task.status === 'active' || task.status === 'open')) {
      doTask(state, s, task);
      avoidThings(state, s);
      return;
    }
    leaveTask(state, s, task);
    takePost(state, s);
  }
  s.hurry = false;
  if (step(s, speedOf(s, undefined))) {
    s.yaw = POIS[s.place].face;
    s.act = isBreakRoom(s.post) ? 'stand' : IDLE_ACT[s.role];
    if (--s.timer <= 0) {
      if (isBreakRoom(s.post)) s.fatigue = clamp01(s.fatigue - 0.05);
      if (wantsBreak(state, s, m, day)) {
        s.rested = day;
        s.vehicle = 'none';
        s.post = poi(BREAK_ROOM.find((id) => !taken(state, s, poi(id).index)) ?? BREAK_ROOM[0]).index;
        s.timer = BREAK;
        go(s, POIS[s.post]);
      } else takePost(state, s, isBreakRoom(s.post) ? -1 : s.post);
    }
  } else s.act = s.vehicle === 'forklift' ? 'drive' : 'walk';
  avoidThings(state, s);
}

export function tickStaff(state: SimState, day: number): void {
  const m = minuteOfDay(state.tick);
  for (const s of state.staff) {
    if (s.leftOnDay && !s.onDuty) continue;
    const promise = s.onDuty ? promisedHome(state, s) : undefined;
    const due =
      !s.leftOnDay &&
      !promise &&
      ((s.awayOnDay !== day && m >= s.shiftStart - EARLY && m < s.shiftStart + (s.hours + s.overtime) * 60) || (state.night.open && NIGHT_POSTS[s.id] !== undefined));
    if (!s.onDuty) {
      if (!due) continue;
      // Gone home early is gone home.
      if (state.commitments.some((c) => c.npc === s.id && c.kind === 'TIME_OFF' && c.status === 'KEPT' && c.dueDay === day)) continue;
      clockIn(state, s);
    }
    settle(s);
    if (!due && !s.clockingOff && !mustStay(state, s)) clockOff(state, s);
    else if (promise && !s.clockingOff) chaseTheClock(state, s, promise);
    act(state, s, m, day);
  }
  staffLanes(state);
}
