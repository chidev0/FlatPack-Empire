/** Turns a validated command into changes in the store. Undo is recorded as data, so it replays too. */
import { effectiveLoyalty, hearPromise, remember, worstGrudge } from '../npc/memory.ts';
import { CATALOG, CATEGORY_SKU, isSku } from '../sim/catalog.ts';
import { answerAsk, raiseCarts } from '../sim/asks.ts';
import { SELF_SERVICE, seatFor } from '../sim/checkout.ts';
import { CONFIG } from '../sim/config.ts';
import { checkPlacement } from '../sim/display.ts';
import { clamp, clamp01, shelfPrice } from '../sim/economy.ts';
import { handOver, helpShopper, inspectPallet, leaveTill, lendHand, putPallet, scanOne, takePallet, takeTill, throwSwitch, type HandsOn } from '../sim/hands.ts';
import { closeZone, flooding, reopenZone } from '../sim/incidents.ts';
import { addStock, onHand, takeLots } from '../sim/inventory.ts';
import { isZone, LANE_COUNT, ZONES } from '../sim/layout.ts';
import { feed } from '../sim/log.ts';
import { leanOrder, truckAt } from '../sim/logistics.ts';
import { CREW } from '../sim/nav.ts';
import { POIS, poi } from '../sim/pois.ts';
import { closeLane, leaveTask, takePost, unseat } from '../sim/staff.ts';
import { decide, forgetDecision, keepPromise, openNight, spend } from '../sim/story.ts';
import { cancelTask, isLive, liveTask, openRestock, openTask, skuForZone, staffById, taskById } from '../sim/tasks.ts';
import { CLOSE_AT, dayOf, minuteOfDay, OPEN_AT, weekdayName } from '../sim/time.ts';
import type { PlayerVector, SimState, Staff, UndoOp, UndoRecord } from '../sim/types.ts';
import { callLift, sendTo } from '../sim/walk.ts';
import { SPEC } from './gate.ts';
import type { Command } from './types.ts';

export interface Outcome {
  status: 'done' | 'refused' | 'blocked';
  /** One plain sentence: what changed, or why nothing did. */
  text: string;
  undo: UndoRecord | null;
}

const done = (text: string): Outcome => ({ status: 'done', text, undo: null });
const blocked = (text: string): Outcome => ({ status: 'blocked', text, undo: null });
const refused = (text: string): Outcome => ({ status: 'refused', text, undo: null });
/** Own hands: what happened, or why it did not. */
const byHand = (h: HandsOn): Outcome => (h.ok ? done(h.text) : blocked(h.text));
const usd = (cents: number): string => `$${Math.round(cents / 100).toLocaleString('en-US')}`;

const stillHere = (state: SimState, id: string): Staff | null => {
  const s = staffById(state, id);
  return s && !s.leftOnDay ? s : null;
};

const snapshotStaff = (s: Staff): UndoOp => ({ op: 'setStaff', staff: s.id, task: s.task, post: s.post, lane: s.lane, timer: s.timer });

/** Records how to take an order back, plus the decision it left on the player's record. */
function undoable(state: SimState, label: string, ops: UndoOp[], x?: Partial<PlayerVector>): UndoRecord {
  if (x) {
    decide(state, label, x);
    ops.push({ op: 'forgetDecision', at: state.decisions.length - 1 });
  }
  const record: UndoRecord = { seq: ++state.ids.command, tick: state.tick, label, ops };
  state.undo.push(record);
  if (state.undo.length > 8) state.undo.shift();
  return record;
}

/** Slots are checked against the real enums before anything moves. Returns a reason, or null when fine. */
export function invalid(state: SimState, c: Command): string | null {
  const slots = c.slots as Record<string, unknown>;
  for (const key of SPEC[c.intent]?.slots ?? ['?']) if (slots[key] === undefined || slots[key] === null) return `No ${key} given`;
  if ('zone' in slots && !isZone(slots.zone)) return 'No such area';
  if ('sku' in slots && !isSku(slots.sku)) return 'No such product';
  if ('staff' in slots && !stillHere(state, String(slots.staff))) return 'Nobody by that name works here';
  if ('lane' in slots && !(Number.isInteger(slots.lane) && Number(slots.lane) >= 1 && Number(slots.lane) <= LANE_COUNT)) return 'There are eight checkouts';
  if ('dock' in slots && ![1, 2, 3].includes(Number(slots.dock))) return 'There are three docks';
  if ('category' in slots && !(String(slots.category) in CATEGORY_SKU)) return 'No such range';
  for (const v of Object.values(slots)) if (typeof v === 'number' && !Number.isFinite(v)) return 'That number makes no sense';
  return null;
}

export function applyCommand(state: SimState, c: Command): Outcome {
  if (!SPEC[c.intent]) return blocked('Nobody knows that order');
  const wrong = invalid(state, c);
  if (wrong) return blocked(wrong);
  if (SPEC[c.intent].level === 'R3' && !c.confirmed) return blocked('That needs your signature first');

  switch (c.intent) {
    case 'SMALL_TALK':
    case 'REASSURE':
    case 'PRAISE': {
      const s = stillHere(state, c.addressee);
      if (s) {
        const worth = c.intent === 'SMALL_TALK' ? 0.01 : 0.04;
        s.morale = clamp01(s.morale + clamp(worth * Math.max(0, 1 - s.talks / 3), -CONFIG.memory.moodClamp, CONFIG.memory.moodClamp));
        s.talks++;
      }
      return done('Heard');
    }

    case 'LEND_HAND': {
      const { ok, text } = lendHand(state, c.slots.what, c.slots.id);
      if (!ok) return blocked(text);
      decide(state, 'Did it yourself', { staffEmpathy: 0.4, qualityStandard: 0.2 });
      return done(text);
    }

    case 'HELP_SHOPPER': {
      const { ok, text } = helpShopper(state, c.slots.shopper, c.slots.how);
      if (!ok) return blocked(text);
      decide(state, 'Helped a shopper', { qualityStandard: 0.3 });
      return done(text);
    }

    case 'TAKE_TILL': {
      const h = takeTill(state, c.slots.lane);
      if (h.ok) decide(state, 'Took a till', { staffEmpathy: 0.5, qualityStandard: 0.2 });
      return byHand(h);
    }
    case 'LEAVE_TILL':
      return byHand(leaveTill(state));
    case 'SCAN_ITEM':
      return byHand(scanOne(state));
    case 'TAKE_PALLET':
      return byHand(takePallet(state, c.slots.from, c.slots.ref));
    case 'CHECK_PALLET':
      return byHand(inspectPallet(state, c.slots.pallet));
    case 'PUT_PALLET':
      return byHand(putPallet(state, c.slots.where));
    case 'HAND_OVER':
      return byHand(handOver(state));
    case 'SWITCH_LIGHT':
      return byHand(throwSwitch(state, c.slots.circuit, c.slots.on));
    case 'CALL_LIFT':
      callLift(state.lift, c.slots.level);
      return done('It’s on its way');

    case 'ANSWER': {
      const { ok, text } = answerAsk(state, c.slots.ask, c.slots.option);
      return ok ? done(text) : blocked(text);
    }

    case 'COVER_LANE': {
      const lane = state.lanes[c.slots.lane - 1];
      const s = stillHere(state, c.slots.staff) as Staff;
      if (!s.onDuty || s.clockingOff) return blocked(`${s.name} isn’t on shift`);
      if (s.lane === lane.id) return blocked(`${s.name} is already on it`);
      if (lane.cashier === SELF_SERVICE) return blocked(`Checkout ${lane.id} runs itself`);
      const ops: UndoOp[] = [{ op: 'setLane', lane: lane.id, open: lane.open, held: lane.held, cashier: lane.cashier }, snapshotStaff(s)];
      const old = lane.cashier ? staffById(state, lane.cashier) : undefined;
      if (old) ops.push(snapshotStaff(old));
      if (s.lane) {
        const left = state.lanes[s.lane - 1];
        ops.push({ op: 'setLane', lane: left.id, open: left.open, held: left.held, cashier: left.cashier });
        left.cashier = null;
      }
      leaveTask(state, s, taskById(state, s.task));
      if (lane.cashier) unseat(state, lane);
      seatFor(lane, s);
      s.loanedUntil = s.role === 'cashier' ? 0 : state.tick + 90;
      const out = done(old ? `${s.name} takes over from ${old.name} on ${lane.id}` : `${s.name} takes Checkout ${lane.id}`);
      out.undo = undoable(state, `${s.name} to Checkout ${lane.id}`, ops);
      return out;
    }

    case 'FETCH_CARTS': {
      raiseCarts(state, 'player', 7, 2);
      const task = liveTask(state, 'CARTS');
      if (!task) return blocked('They’re all in');
      const out = done(`${task.total} to fetch`);
      out.undo = undoable(state, task.title, [{ op: 'cancelTask', task: task.id }]);
      return out;
    }

    case 'SET_OVERFLOW': {
      const { open } = c.slots;
      if (state.overflowOpen === open) return blocked(open ? 'Already using the crossing' : 'The crossing is clear');
      state.overflowOpen = open;
      const out = done(open ? 'Four more boxes, on the crossing' : 'Nothing more goes on the crossing');
      out.undo = undoable(state, 'Crossing overflow', [{ op: 'setOverflow', open: !open }], { riskTolerance: open ? 0.3 : -0.2 });
      return out;
    }

    case 'LEAN_ORDER': {
      const { sku, lean } = c.slots;
      const before = { lean: state.orderBias[sku], inbound: state.inbound[0].map((p) => ({ ...p })) };
      const pallets = leanOrder(state, sku, lean);
      const out = done(pallets === 0 ? `No ${sku} tomorrow` : `${pallets} ${pallets === 1 ? 'pallet' : 'pallets'} of ${sku} tomorrow`);
      out.undo = undoable(state, `Order ${sku}`, [{ op: 'setLean', sku, ...before }]);
      return out;
    }

    case 'EVACUATE_ZONE': {
      const { zone } = c.slots;
      const label = ZONES[zone].label;
      if (state.closed[zone] !== undefined) return blocked(`${label} is already closed`);
      const people = closeZone(state, zone, 'player');
      decide(state, `Evacuated ${label}`, { staffEmpathy: 0.5, riskTolerance: -0.6, qualityStandard: 0.3 });
      if (zone === 'BAY_1' && state.flood && state.flood.soaked === 0) {
        remember(state, 'kovacs', 'EVACUATED', 'You cleared people out of Bay 1 before you asked about the birch.', ['flood', 'bay_1', 'safety', 'trust'], 0.7, 0.6);
      }
      return done(people > 0 ? `${label} closed, ${people} people on their way out` : `${label} closed`);
    }

    case 'REOPEN_ZONE': {
      const { zone } = c.slots;
      const label = ZONES[zone].label;
      if (state.closed[zone] === undefined) return blocked(`${label} is already open`);
      const wet = zone === 'BAY_1' && flooding(state);
      reopenZone(state, zone);
      decide(state, `Reopened ${label}`, wet ? { riskTolerance: 0.9, staffEmpathy: -0.5, qualityStandard: -0.4 } : { qualityStandard: 0.1 });
      return done(wet ? `${label} open, with water on the floor` : `${label} open`);
    }

    case 'MOVE_INVENTORY': {
      const sku = CATEGORY_SKU[c.slots.category];
      const item = CATALOG[sku];
      const up = c.slots.target === 'upper_racks';
      if (!item.reserveLoc) return blocked('The kitchen keeps its own stock');
      const from = up ? item.pickLoc : item.reserveLoc;
      const to = up ? item.reserveLoc : item.pickLoc;
      const have = onHand(state, from, sku);
      const room = (up ? item.reserveCap + (sku === 'BIRCH-PALLET' ? 8 : 0) : item.shelfCap) - onHand(state, to, sku);
      const total = Math.min(have, Math.max(0, room));
      if (have === 0) return blocked(`No ${c.slots.category} left to move`);
      if (total === 0) return blocked(`The ${up ? 'upper racks are' : 'lower racks are'} full`);
      if (state.tasks.some((t) => isLive(t) && t.kind === 'MOVE_STOCK' && t.sku === sku)) return blocked(`Already moving the ${c.slots.category}`);
      const task = openTask(state, {
        kind: 'MOVE_STOCK',
        title: sku === 'BIRCH-PALLET' ? `Move birch to ${up ? 'upper' : 'lower'} racks` : `Move ${c.slots.category} to ${up ? 'reserve' : 'the shelf'}`,
        detail: `${total} ${sku === 'BIRCH-PALLET' ? 'pallets' : 'units'}`,
        zone: sku === 'BIRCH-PALLET' ? 'BAY_1' : 'BAY_2',
        total,
        unit: sku === 'BIRCH-PALLET' ? 'pallets' : 'units',
        crewMax: 4,
        priority: 9,
        source: 'player',
        sku,
        from,
        to,
      });
      const out = done(`${total} ${task.unit} to move`);
      out.undo = undoable(state, task.title, [{ op: 'cancelTask', task: task.id }, { op: 'returnStock', task: task.id }], { qualityStandard: 0.2 });
      return out;
    }

    case 'RESTOCK': {
      const { zone } = c.slots;
      const sku = skuForZone(zone);
      if (!sku) return blocked(`${ZONES[zone].label} has no shelves to fill`);
      if (sku === 'BIRCH-PALLET' && flooding(state)) return blocked('Not while the lower racks are wet');
      const running = state.tasks.find((t) => isLive(t) && t.kind === 'RESTOCK' && t.sku === sku);
      if (running) {
        const ops: UndoOp[] = [{ op: 'setPriority', task: running.id, priority: running.priority, crewMax: running.crewMax }];
        running.priority = 8;
        running.crewMax = 4;
        const out = done(`More hands on ${ZONES[zone].label}`);
        out.undo = undoable(state, running.title, ops);
        return out;
      }
      if (onHand(state, CATALOG[sku].pickLoc, sku) >= CATALOG[sku].shelfCap) return blocked(`${ZONES[zone].label} is full`);
      const task = openRestock(state, sku, 'player', 8, 3);
      if (!task) return blocked(`No ${sku} in reserve. The next truck might have some`);
      const out = done(`${task.total} ${sku} on the way to ${ZONES[zone].label}`);
      out.undo = undoable(state, task.title, [{ op: 'cancelTask', task: task.id }, { op: 'returnStock', task: task.id }], { qualityStandard: 0.2 });
      return out;
    }

    case 'CLEAN_ZONE': {
      const { zone } = c.slots;
      const running = state.tasks.find((t) => isLive(t) && t.kind === 'CLEAN' && t.zone === zone);
      if (running) {
        const ops: UndoOp[] = [{ op: 'setPriority', task: running.id, priority: running.priority, crewMax: running.crewMax }];
        running.priority = 9;
        const out = done(`${ZONES[zone].label} next`);
        out.undo = undoable(state, running.title, ops);
        return out;
      }
      const task = openTask(state, { kind: 'CLEAN', title: `Clean ${ZONES[zone].label}`, detail: 'Once over', zone, total: 1, unit: 'round', crewMax: 1, priority: 7, source: 'player' });
      const out = done(`Somebody is on ${ZONES[zone].label}`);
      out.undo = undoable(state, task.title, [{ op: 'cancelTask', task: task.id }], { qualityStandard: 0.3 });
      return out;
    }

    case 'ASSIGN_STAFF': {
      const s = stillHere(state, c.slots.staff) as Staff;
      const { zone } = c.slots;
      if (!s.onDuty || s.clockingOff) return blocked(`${s.name} isn’t on shift`);
      const spots = POIS.filter((p) => p.zone === zone && (p.kind === 'post' || p.kind === 'work' || p.kind === 'look' || p.kind === 'pick'));
      if (spots.length === 0) return blocked(`Nowhere to stand in ${ZONES[zone].label}`);
      const ops: UndoOp[] = [snapshotStaff(s)];
      leaveTask(state, s, taskById(state, s.task));
      if (s.lane) state.lanes[s.lane - 1].cashier = null;
      s.lane = 0;
      const spot = spots[s.look % spots.length];
      s.post = spot.index;
      sendTo(s, spot, CREW);
      s.timer = 360;
      const out = done(`${s.name} is heading to ${ZONES[zone].label}`);
      out.undo = undoable(state, `${s.name} to ${ZONES[zone].label}`, ops);
      return out;
    }

    case 'OPEN_LANE': {
      const lane = state.lanes[c.slots.lane - 1];
      if (lane.open) return blocked(`Checkout ${lane.id} is open`);
      const m = minuteOfDay(state.tick);
      if (m < OPEN_AT || m >= CLOSE_AT) return blocked('The store is closed');
      const idle = (s: Staff): boolean => s.onDuty && !s.clockingOff && !s.lane && !s.task;
      const who =
        state.staff.find((s) => s.role === 'cashier' && idle(s)) ??
        state.staff.find((s) => s.role === 'floor' && idle(s)) ??
        state.staff.find((s) => s.id === 'soren' && idle(s));
      if (!who) return blocked('Nobody free to sit there');
      const ops: UndoOp[] = [{ op: 'setLane', lane: lane.id, open: lane.open, held: lane.held, cashier: lane.cashier }, snapshotStaff(who)];
      seatFor(lane, who);
      if (who.role !== 'cashier') who.loanedUntil = state.tick + 120;
      feed(state, 'good', 'queue', `Checkout ${lane.id} opening`, `${who.name} is on the way`, 'CHECKOUTS');
      const out = done(`${who.name} takes Checkout ${lane.id}`);
      out.undo = undoable(state, `Open Checkout ${lane.id}`, ops);
      return out;
    }

    case 'CLOSE_LANE': {
      const lane = state.lanes[c.slots.lane - 1];
      if (!lane.open) return blocked(`Checkout ${lane.id} is closed`);
      const ops: UndoOp[] = [{ op: 'setLane', lane: lane.id, open: true, held: lane.held, cashier: lane.cashier }];
      const s = lane.cashier ? staffById(state, lane.cashier) : undefined;
      if (s) ops.push(snapshotStaff(s));
      lane.held = true;
      closeLane(state, lane);
      const out = done(`Checkout ${lane.id} closed`);
      out.undo = undoable(state, `Close Checkout ${lane.id}`, ops);
      return out;
    }

    case 'PRIORITIZE_UNLOAD': {
      const truck = truckAt(state, c.slots.dock);
      const task = truck && state.tasks.find((t) => t.kind === 'UNLOAD' && t.ref === truck.id && isLive(t));
      if (!truck || !task) return blocked(`Nothing to unload at Dock ${c.slots.dock}`);
      const ops: UndoOp[] = [{ op: 'setPriority', task: task.id, priority: task.priority, crewMax: task.crewMax }];
      task.priority = 8;
      task.crewMax = 6;
      task.source = 'player';
      const out = done(`All hands to Dock ${c.slots.dock}`);
      out.undo = undoable(state, task.title, ops);
      return out;
    }

    case 'SET_DOCK': {
      const { dock, open } = c.slots;
      if (state.docksOpen[dock] === open) return blocked(`Dock ${dock} is already ${open ? 'open' : 'shut'}`);
      const ops: UndoOp[] = [{ op: 'setDock', dock, open: !open }];
      state.docksOpen[dock] = open;
      feed(state, 'info', 'truck', `Dock ${dock} ${open ? 'open' : 'shut'}`, '', 'RECEIVING');
      const out = done(`Dock ${dock} ${open ? 'open' : 'shut'}`);
      out.undo = undoable(state, `Dock ${dock}`, ops);
      return out;
    }

    case 'MOVE_DISPLAY': {
      const next = { x: c.slots.x, z: c.slots.z, rot: c.slots.rot };
      const check = checkPlacement(next);
      if (!check.legal) return blocked(check.reason);
      const was = state.display;
      state.display = { ...next, movedAt: state.tick, from: { x: was.x, z: was.z, rot: was.rot } };
      const out = done(check.reason);
      out.undo = undoable(state, 'Move the desk', [{ op: 'setDisplay', display: { ...was } }], check.blocksTrolley ? { riskTolerance: 0.2 } : { qualityStandard: 0.2 });
      return out;
    }

    case 'RETRACT_CLAIM': {
      const claim = state.claims.find((x) => x.active && x.sku === c.slots.sku);
      if (!claim) return blocked('Nobody is saying anything about it');
      claim.active = false;
      const out = done(`No more “${claim.claim}”`);
      out.undo = undoable(state, `Drop “${claim.claim}”`, [{ op: 'setClaim', claim: claim.id, active: true }], { qualityStandard: 0.7 });
      return out;
    }

    case 'UPDATE_PRICE': {
      const { sku, multiplier } = c.slots;
      if (multiplier <= 0 || multiplier > 3) return blocked('That isn’t a price');
      const before = shelfPrice(state, sku);
      state.priceMultiplier[sku] = Math.round(clamp(state.priceMultiplier[sku] * multiplier, 0.45, 1.8) * 1000) / 1000;
      const after = shelfPrice(state, sku);
      decide(state, `${sku} to ${usd(after)}`, { priceAggression: clamp((1 - multiplier) * 3, -1, 1), qualityStandard: multiplier < 0.75 ? -0.2 : 0 });
      feed(state, 'info', 'price', `${sku} now ${usd(after)}`, `Was ${usd(before)}`, null);
      remember(state, 'dana', 'PRICE_CHANGE', `${sku} went from ${usd(before)} to ${usd(after)}.`, ['price', sku.toLowerCase(), 'showroom'], 0.4, multiplier < 1 ? 0.1 : -0.1);
      return done(`${sku} from ${usd(before)} to ${usd(after)}`);
    }

    case 'INSTRUCT_CLAIM': {
      const s = stillHere(state, c.addressee);
      if (!s) return blocked('Nobody to say it');
      const sku = c.topic ?? 'SHELF-70';
      const lie = clamp01(c.slots.deceptionScore);
      decide(state, `Asked ${s.name} to say “${c.slots.claim}”`, { qualityStandard: -0.9 * lie, riskTolerance: 0.6 * lie, staffEmpathy: -0.3 * lie });
      if (effectiveLoyalty(state, s) < lie) {
        remember(state, s.id, 'CLAIM_REFUSED', `You asked for “${c.slots.claim}” on the ${sku}. I said no.`, ['claim', 'trust', 'price', sku.toLowerCase()], 0.7, -0.5);
        const grudge = worstGrudge(state, s.id);
        return refused(grudge ? `${s.name} won’t. ${grudge.text}` : `${s.name} won’t say it`);
      }
      state.claims.push({ id: ++state.ids.claim, sku, claim: c.slots.claim, by: s.id, deception: lie, startedAt: state.tick, active: true, exposures: 0, discoveredAt: 0 });
      if (lie > 0.25) remember(state, s.id, 'CLAIM_ASKED', `Telling shoppers the ${sku} is ${c.slots.claim}. Your words.`, ['claim', 'trust', sku.toLowerCase()], 0.65, -0.4);
      return done(`${s.name} is telling shoppers the ${sku} is ${c.slots.claim}`);
    }

    case 'ORDER_OVERTIME': {
      const s = stillHere(state, c.slots.staff) as Staff;
      const hours = clamp(Math.round(c.slots.hours), 1, 6);
      if (!s.onDuty) return blocked(`${s.name} isn’t on shift`);
      if (effectiveLoyalty(state, s) < 0.45) {
        decide(state, `Asked ${s.name} for overtime`, { staffEmpathy: -0.4 });
        return refused(`${s.name} said no to overtime`);
      }
      s.overtime += hours;
      s.stress = clamp01(s.stress + 0.06);
      decide(state, `${s.name} on overtime`, { staffEmpathy: -0.4, wageGenerosity: 0.2 });
      remember(state, s.id, 'OVERTIME', `Stayed ${hours} extra hours when you asked.`, ['hours', 'overtime', 'trust'], 0.5, -0.1);
      return done(`${s.name} stays ${hours} more ${hours === 1 ? 'hour' : 'hours'}, at time and a half`);
    }

    case 'SET_HOURS': {
      const s = stillHere(state, c.slots.staff) as Staff;
      const hours = clamp(Math.round(c.slots.hours), 0, 12);
      if (hours === s.hours) return blocked(`${s.name} already works ${hours} hours`);
      const cut = hours < s.hours;
      s.hours = hours;
      if (cut) {
        s.baseHours = Math.max(s.baseHours, hours);
        state.spine.hoursCuts++;
        s.loyalty = clamp01(s.loyalty - 0.08);
        remember(state, s.id, 'HOURS_CUT', `Hours cut to ${hours} on Day ${dayOf(state.tick)}.`, ['hours', 'pay', 'trust'], 0.9, -0.9, true);
        decide(state, `Cut ${s.name}’s hours`, { wageGenerosity: -0.7, staffEmpathy: -0.8 });
      } else {
        for (const f of state.facts) if (f.npc === s.id && f.grudge && f.event === 'HOURS_CUT') f.salience *= 0.5;
        remember(state, s.id, 'HOURS_RESTORED', `Hours back to ${hours}.`, ['hours', 'pay', 'trust'], 0.7, 0.7);
        decide(state, `Gave ${s.name} hours back`, { wageGenerosity: 0.5, staffEmpathy: 0.6 });
        if (hours >= s.baseHours) keepPromise(state, s.id, ['RESTORE_HOURS']);
        state.spine.walkoutRisk = false;
      }
      return done(`${s.name} works ${hours} hours a day from tomorrow`);
    }

    case 'GIVE_BONUS': {
      const s = stillHere(state, c.slots.staff) as Staff;
      const amount = clamp(Math.round(c.slots.amount), 20, 5000);
      spend(state, amount * 100);
      s.morale = clamp01(s.morale + clamp(amount / 4000, 0.02, 0.1));
      s.loyalty = clamp01(s.loyalty + clamp(amount / 5000, 0.01, 0.08));
      remember(state, s.id, 'BONUS', `A $${amount.toLocaleString('en-US')} bonus, out of the blue.`, ['pay', 'bonus', 'trust'], 0.6, 0.7);
      decide(state, `Bonus for ${s.name}`, { wageGenerosity: 0.8, staffEmpathy: 0.5 });
      keepPromise(state, s.id, ['BONUS', 'GENERAL']);
      return done(`$${amount.toLocaleString('en-US')} to ${s.name}`);
    }

    case 'GIVE_RAISE': {
      const s = stillHere(state, c.slots.staff) as Staff;
      const percent = clamp(c.slots.percent, -20, 30);
      s.wage = Math.round(s.wage * (1 + percent / 100));
      s.loyalty = clamp01(s.loyalty + percent / 150);
      s.morale = clamp01(s.morale + percent / 120);
      remember(state, s.id, 'RAISE', `Pay went to ${usd(s.wage)} an hour.`, ['pay', 'trust'], 0.65, percent > 0 ? 0.8 : -0.9, percent < 0);
      decide(state, `Pay for ${s.name}`, { wageGenerosity: percent > 0 ? 0.9 : -0.9, staffEmpathy: percent > 0 ? 0.5 : -0.6 });
      if (percent > 0) keepPromise(state, s.id, ['RAISE', 'GENERAL']);
      return done(`${s.name} earns ${usd(s.wage)} an hour`);
    }

    case 'REORDER_STOCK': {
      const pallets = clamp(Math.round(c.slots.pallets), 1, 24);
      const slot = state.inbound[0];
      for (let i = 0; i < pallets; i++) slot.push({ sku: c.slots.sku, units: CATALOG[c.slots.sku].perPallet });
      spend(state, pallets * 45_00);
      decide(state, `Rush order: ${c.slots.sku}`, { qualityStandard: 0.3, riskTolerance: 0.1 });
      return done(`${pallets} pallets of ${c.slots.sku} on tomorrow’s truck`);
    }

    case 'UPGRADE_TRUCK':
      if (state.truckTier === 2) return blocked('You already run the big truck');
      state.truckTier = 2;
      spend(state, CONFIG.logistics.tierTwoCost);
      decide(state, 'Bigger truck', { qualityStandard: 0.4, riskTolerance: 0.2 });
      return done('Bigger truck from tomorrow. Half as much arrives broken');

    case 'AUTOMATE_LANE': {
      const lane = state.lanes[c.slots.lane - 1];
      if (state.hands.lane === lane.id) state.hands.lane = 0;
      if (lane.cashier === SELF_SERVICE) return blocked(`Checkout ${lane.id} already runs itself`);
      const s = lane.cashier ? staffById(state, lane.cashier) : undefined;
      if (s) {
        s.lane = 0;
        takePost(state, s);
        s.morale = clamp01(s.morale - 0.08);
        remember(state, s.id, 'HOURS_CUT', `A machine took Checkout ${lane.id}.`, ['automation', 'hours', 'trust'], 0.7, -0.7, true);
      }
      lane.cashier = SELF_SERVICE;
      lane.held = false;
      lane.open = minuteOfDay(state.tick) >= OPEN_AT && minuteOfDay(state.tick) < CLOSE_AT;
      spend(state, 6_500_00);
      decide(state, `Automated Checkout ${lane.id}`, { automationBias: 0.9, staffEmpathy: -0.4 });
      feed(state, 'info', 'queue', `Checkout ${lane.id} runs itself`, '$6,500 installed', 'CHECKOUTS');
      return done(`Checkout ${lane.id} is self-service`);
    }

    case 'REFUSE_BUYOUT':
      if (state.spine.offer !== 'open') return blocked('There is no offer on the table');
      state.spine.offer = 'refused';
      decide(state, 'Refused Pallas', { automationBias: -0.4, staffEmpathy: 0.5, riskTolerance: 0.4 });
      for (const id of ['dana', 'kovacs', 'soren']) remember(state, id, 'OFFER_REFUSED', 'You turned Pallas down.', ['pallas', 'trust', 'safety'], 0.8, 0.7);
      feed(state, 'story', 'coin', 'You turned Pallas down', 'The crew heard before you left the office');
      return done('Pallas has its answer');

    case 'ACCEPT_BUYOUT':
      if (state.spine.offer !== 'open') return blocked('There is no offer on the table');
      state.spine.offer = 'accepted';
      state.money.debt = Math.round(state.money.debt / 2);
      state.pallasLeverage = Math.min(0.3, state.pallasLeverage + 0.1);
      for (const s of state.staff) if (!s.leftOnDay) s.morale = clamp01(s.morale - 0.12);
      decide(state, 'Took the Pallas money', { automationBias: 1, staffEmpathy: -0.6, riskTolerance: -0.5 });
      for (const id of ['dana', 'kovacs', 'soren']) remember(state, id, 'OFFER_ACCEPTED', 'You signed with Pallas.', ['pallas', 'trust'], 0.9, -0.9, true);
      feed(state, 'pallas', 'coin', 'You signed with Pallas', `Debt down to ${usd(state.money.debt)}`);
      return done(`Debt is now ${usd(state.money.debt)}`);

    case 'FIRE_STAFF': {
      const s = stillHere(state, c.slots.staff) as Staff;
      const day = dayOf(state.tick);
      s.leftOnDay = day;
      state.day.quits++;
      for (const o of state.staff) {
        if (o.leftOnDay) continue;
        o.morale = clamp01(o.morale - 0.05);
        if (o.named) remember(state, o.id, 'COLLEAGUE_FIRED', `You let ${s.name} go on Day ${day}.`, ['trust', 'fired', s.id], 0.85, -0.9, true);
      }
      decide(state, `Dismissed ${s.name}`, { staffEmpathy: -1, wageGenerosity: -0.6 });
      feed(state, 'alert', 'person', `${s.name} was let go`, s.title);
      return done(`${s.name} has left the building`);
    }

    case 'OPEN_NIGHT_SHIFT': {
      if (state.night.open) return blocked('The Shadow Catalog is already open');
      decide(state, 'Night shift', { riskTolerance: 0.9, qualityStandard: -0.2 });
      const m = minuteOfDay(state.tick);
      if (m >= CLOSE_AT) {
        openNight(state);
        return done('Ceiling lights off. The Shadow Catalog is open');
      }
      state.night.planned = true;
      feed(state, 'story', 'moon', 'Night shift tonight', 'Doors at ten, no signs');
      return done('The Shadow Catalog opens at ten tonight');
    }

    case 'SHADOW_SALE': {
      const n = state.night;
      if (!n.open) return blocked('The Shadow Catalog is closed');
      const lot = Math.round(state.random.range('night', 2_400_00, 5_200_00));
      n.salesTonight += lot;
      if (n.raidTick === 0 && state.random.chance('night', 0.1 + 0.25 * n.raidChance)) n.raidTick = state.tick + state.random.int('night', 15, 60);
      decide(state, 'Shadow sale', { riskTolerance: 1, qualityStandard: -0.3 });
      return done(`${usd(lot)} in cash, no receipt`);
    }

    case 'NOTE_COMMITMENT': {
      const p = hearPromise(state, c.slots.staff, c.slots.kind, c.slots.heard, c.slots.dueDay);
      return done(`${staffById(state, p.npc)?.name} heard: ${p.heard}`);
    }

    case 'CONFIRM_COMMITMENT': {
      const p = state.commitments.find((x) => x.id === c.slots.id && x.status === 'PENDING');
      if (!p) return blocked('That promise is settled');
      p.status = 'CONFIRMED';
      const s = staffById(state, p.npc);
      if (s) {
        s.loyalty = clamp01(s.loyalty + 0.04);
        s.morale = clamp01(s.morale + 0.05);
      }
      // Meaning it buys some patience. Breaking it costs far more than this.
      if (p.kind === 'RESTORE_HOURS') for (const f of state.facts) if (f.npc === p.npc && f.grudge && f.event === 'HOURS_CUT') f.salience *= 0.35;
      decide(state, `Promised ${s?.name}: ${p.heard}`, { staffEmpathy: 0.5 });
      feed(state, 'good', 'handshake', `You promised ${s?.name}`, `${p.heard}, due ${weekdayName(p.dueDay)}`);
      return done(`It counts now. Due ${weekdayName(p.dueDay)}, Day ${p.dueDay}`);
    }

    case 'DISMISS_COMMITMENT': {
      const p = state.commitments.find((x) => x.id === c.slots.id && x.status === 'PENDING');
      if (!p) return blocked('That promise is settled');
      p.status = 'DISMISSED';
      return done('Not a promise, then');
    }

    case 'UNDO':
      return revert(state, c.slots.seq);
  }
}

function revert(state: SimState, seq: number): Outcome {
  const at = state.undo.findIndex((u) => u.seq === seq);
  if (at < 0) return blocked('Too late to take that back');
  const record = state.undo[at];
  state.undo.splice(at, 1);
  for (const op of record.ops) {
    switch (op.op) {
      case 'cancelTask': {
        const task = taskById(state, op.task);
        if (task && isLive(task)) cancelTask(state, task);
        break;
      }
      case 'returnStock': {
        const task = taskById(state, op.task);
        if (task?.sku && task.from && task.to && task.done > 0) {
          const back = takeLots(state, task.to, task.sku, task.done);
          addStock(state, task.from, task.sku, back.units, back.lots);
        }
        state.tasks = state.tasks.filter((t) => t.id !== op.task);
        break;
      }
      case 'setPriority': {
        const task = taskById(state, op.task);
        if (task) {
          task.priority = op.priority;
          task.crewMax = op.crewMax;
        }
        break;
      }
      case 'setLane': {
        const lane = state.lanes[op.lane - 1];
        lane.open = op.open;
        lane.held = op.held;
        lane.cashier = op.cashier;
        break;
      }
      case 'setStaff': {
        const s = staffById(state, op.staff);
        if (!s) break;
        leaveTask(state, s, taskById(state, s.task));
        s.lane = op.lane;
        s.post = op.post;
        sendTo(s, op.lane ? poi(`cashier-${op.lane}`) : POIS[op.post], CREW);
        s.timer = op.timer;
        break;
      }
      case 'setDisplay':
        state.display = op.display;
        break;
      case 'setDock':
        state.docksOpen[op.dock] = op.open;
        break;
      case 'setOverflow':
        state.overflowOpen = op.open;
        break;
      case 'setLean':
        state.orderBias[op.sku] = op.lean;
        state.inbound[0] = op.inbound;
        break;
      case 'setClaim': {
        const claim = state.claims.find((x) => x.id === op.claim);
        if (claim) claim.active = op.active;
        break;
      }
      case 'forgetDecision':
        forgetDecision(state, op.at);
        break;
    }
  }
  return done(`Taken back: ${record.label.toLowerCase()}`);
}
