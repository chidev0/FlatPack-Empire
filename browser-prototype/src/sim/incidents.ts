/** Things that go wrong: water, spills, drones, and claims that turn out not to be true. */
import { remember } from '../npc/memory.ts';
import { CATALOG } from './catalog.ts';
import { bookIncidental, clamp01, unitCost } from './economy.ts';
import { onHand, takeStock, toDamages } from './inventory.ts';
import { LEAK_AT, POOL_AT, ZONES, type Level, type ZoneId } from './layout.ts';
import { feed, say } from './log.ts';
import { afoot, clearZone, indoors, shoppersIn } from './shoppers.ts';
import { finishTask, liveTask, openTask, staffById } from './tasks.ts';
import { dayOf, formatClock } from './time.ts';
import type { Flood, SimState } from './types.ts';
import { inZone } from './walk.ts';

// ---------------------------------------------------------------- water

/** Where the overhead pipe lets go, and where the water settles. */
export const LEAK = LEAK_AT;
export const POOL = POOL_AT;
export const poolRadius = (level: number): number => (level <= 0 ? 0 : 1.2 + 5.2 * Math.sqrt(level));
/** Is this spot wet? Water stays on the ground floor, whatever is standing above it. */
export const inPool = (state: SimState, x: number, z: number, level: Level = 0): boolean =>
  level === 0 && state.flood !== null && Math.hypot(x - POOL.x, z - POOL.z) < poolRadius(state.flood.level);

const GROWTH = 0.009;
const PUMP_RATE = 0.0055;
/** Crews eventually act on their own; nobody watches water rise forever. */
const PATIENCE = 50;

export function startFlood(state: SimState, level = 0.08): Flood {
  const flood: Flood = {
    startedAt: state.tick,
    level,
    isolated: false,
    isolatedAt: 0,
    resolvedAt: 0,
    palletsAtStart: onHand(state, 'BAY1_LOW', 'BIRCH-PALLET'),
    lifted: 0,
    soaked: 0,
    soldDuring: 0,
    soak: 0,
    slips: 0,
    turnedAway: 0,
    lostMargin: 0,
    snags: 0,
  };
  state.flood = flood;
  feed(state, 'alert', 'water', 'Bay 1 water breach', `${flood.palletsAtStart} birch pallets on the lower racks`, 'BAY_1');
  for (const id of ['kovacs', 'dana', 'linus']) {
    remember(state, id, 'FLOOD', 'Bay 1 took water during trading hours.', ['flood', 'bay_1', 'birch', 'safety'], 0.6, -0.3);
  }
  return flood;
}

/** First aid, a taxi and a letter from an insurer. */
export const SLIP_COST = 1_500_00;

export const flooding = (state: SimState): boolean => state.flood !== null && state.flood.resolvedAt === 0;

export function tickFlood(state: SimState): void {
  const f = state.flood;
  if (!f || f.resolvedAt) return;

  if (!f.isolated) f.level = Math.min(1, f.level + GROWTH);
  else {
    const pump = liveTask(state, 'PUMP', 'BAY_1');
    const crew = pump ? pump.crew.filter((id) => staffById(state, id)?.act === 'work').length : 0;
    f.level = Math.max(0, f.level - PUMP_RATE * (0.35 + crew));
    if (pump) pump.done = Math.round(100 * (1 - f.level / Math.max(0.01, pump.ref / 1000)));
  }

  // Cardboard wicks: the deeper the water, the faster the bottom tier goes.
  f.soak += Math.max(0, f.level - 0.27) * 0.3;
  while (f.soak >= 1) {
    f.soak -= 1;
    const lost = takeStock(state, 'BAY1_LOW', 'BIRCH-PALLET', 1);
    if (lost === 0) continue;
    f.soaked += lost;
    state.flow['BIRCH-PALLET'].writtenOff += lost;
    toDamages(state, 'BIRCH-PALLET', lost, 'WATER');
    if (f.soaked === 1 || f.soaked % 4 === 0) {
      feed(state, 'alert', 'water', `Birch lost to water: ${f.soaked}`, `${onHand(state, 'BAY1_LOW', 'BIRCH-PALLET')} still on the lower racks`, 'BAY_1');
    }
  }

  // An open bay with a wet floor is a claim waiting to happen.
  if (!state.closed.BAY_1 && f.level > 0.18 && state.random.chance('incident', 0.0035 * shoppersIn(state, 'BAY_1'))) {
    const victim = state.shoppers.find((s) => indoors(s) && inZone(s, ZONES.BAY_1));
    if (victim) {
      f.slips++;
      victim.mood = clamp01(victim.mood - 0.4);
      victim.thought = 'I just went down in front of everyone. Is nobody closing this off?';
      bookIncidental(state, SLIP_COST);
      state.day.honestyPenalty += 0.03;
      feed(state, 'alert', 'person', `${victim.name} slipped in Bay 1`, 'First aid on the way. $1,500 set aside.', 'BAY_1');
    }
  }

  if (!f.isolated && !liveTask(state, 'ISOLATE_WATER') && state.tick - f.startedAt > PATIENCE) {
    say(state, 'kovacs', 'radio', 'I’m not waiting on this. Closing the bay and shutting the valve.');
    closeZone(state, 'BAY_1', 'routine');
  }

  if (f.isolated && f.level <= 0.001) {
    f.level = 0;
    f.resolvedAt = state.tick;
    const pump = liveTask(state, 'PUMP', 'BAY_1');
    if (pump) {
      pump.done = pump.total;
      pump.status = 'done';
      pump.finishedAt = state.tick;
      for (const id of pump.crew) {
        const s = staffById(state, id);
        if (s) {
          s.task = 0;
          s.act = 'stand';
        }
      }
      pump.crew = [];
    }
    // The birch still on the floor is safe there now.
    const lifting = liveTask(state, 'MOVE_STOCK', 'BAY_1');
    if (lifting && lifting.to === 'BAY1_HIGH') finishTask(state, lifting, true);
    feed(state, 'good', 'water', 'Bay 1 is dry', `${f.lifted} pallets lifted, ${f.soaked} lost`, 'BAY_1');
    say(state, 'kovacs', 'radio', f.soaked === 0 ? 'Floor’s dry. We kept the birch. Bay 1’s yours again.' : f.soaked <= 3 ? 'Floor’s dry. We kept most of the birch. Bay 1’s yours again.' : 'Floor’s dry. The birch we lost, we lost early. Bay 1’s yours again.');
    reopenZone(state, 'BAY_1');
  }
}

/** Cost of the flood so far. Soaked stock at cost, turned-away sales at margin: never both for one pallet. */
export const floodCost = (state: SimState): number => {
  const f = state.flood;
  return f ? f.soaked * unitCost(state, 'BIRCH-PALLET') + f.lostMargin + f.slips * SLIP_COST : 0;
};

// ---------------------------------------------------------------- closing and opening areas

export function closeZone(state: SimState, zone: ZoneId, source: 'player' | 'routine' | 'director'): number {
  if (state.closed[zone] !== undefined) return 0;
  state.closed[zone] = state.tick;
  const people = shoppersIn(state, zone);
  clearZone(state, zone);
  openTask(state, {
    kind: 'EVACUATE',
    title: `Evacuate ${ZONES[zone].label}`,
    detail: people > 0 ? `${people} shoppers inside` : 'Barriers up',
    zone,
    total: Math.max(1, people),
    unit: 'people',
    crewMax: 2,
    priority: 10,
    source: source === 'routine' ? 'director' : source,
  });
  if (zone === 'BAY_1' && state.flood && !state.flood.isolated && !liveTask(state, 'ISOLATE_WATER')) {
    openTask(state, {
      kind: 'ISOLATE_WATER',
      title: 'Shut the Bay 1 valve',
      detail: 'Red wheel, north end of the channel',
      zone,
      total: 1,
      unit: 'valve',
      crewMax: 1,
      priority: 11,
      source: source === 'routine' ? 'director' : source,
    });
  }
  feed(state, 'warn', 'shield', `${ZONES[zone].label} closed`, people > 0 ? `${people} shoppers being walked out` : 'Barriers up', zone);
  return people;
}

export function reopenZone(state: SimState, zone: ZoneId): void {
  if (state.closed[zone] === undefined) return;
  delete state.closed[zone];
  feed(state, 'good', 'shield', `${ZONES[zone].label} open again`, formatClock(state.tick), zone);
}

export function isolateWater(state: SimState): void {
  const f = state.flood;
  if (!f || f.isolated) return;
  f.isolated = true;
  f.isolatedAt = state.tick;
  feed(state, 'good', 'wrench', 'Water shut off', 'Pumps going in', 'BAY_1');
  openTask(state, {
    kind: 'PUMP',
    title: 'Pump out Bay 1',
    detail: 'Standing water',
    zone: 'BAY_1',
    total: 100,
    unit: '%',
    crewMax: 3,
    priority: 6,
    source: 'director',
    ref: Math.round(f.level * 1000),
  });
}

// ---------------------------------------------------------------- spills

export function addSpill(state: SimState, zone: ZoneId, x: number, z: number, what: string): void {
  const id = ++state.ids.spill;
  state.spills.push({ id, zone, x, z, level: ZONES[zone].level, since: state.tick, cleaned: false });
  feed(state, 'warn', 'broom', `Spill in ${ZONES[zone].label}`, what, zone);
  openTask(state, {
    kind: 'CLEAN',
    title: `Clean spill, ${ZONES[zone].label}`,
    detail: what,
    zone,
    total: 1,
    unit: 'spill',
    crewMax: 1,
    priority: 4,
    source: 'director',
    ref: id,
  });
}

/** People within reach of a spot, on the same floor as it. Upstairs does not get its feet wet. */
export const peopleNear = (state: SimState, x: number, z: number, level: Level, reach: number): number =>
  state.shoppers.reduce((n, s) => n + (afoot(s) && Math.abs(s.y - level * 5) < 2.2 && Math.hypot(s.x - x, s.z - z) < reach ? 1 : 0), 0);

// ---------------------------------------------------------------- drones and claims

export function tickDrones(state: SimState): void {
  const d = state.drones;
  if (!d) return;
  if (state.tick >= d.until || !state.docksOpen[d.dock]) {
    feed(state, 'pallas', 'drone', 'Pallas drones gone', state.docksOpen[d.dock] ? 'They got what they came for' : `Nothing to see at Dock ${d.dock}`, null);
    state.drones = null;
  }
}

/** Somebody reads the label eventually. The bigger the lie and the more units sold, the sooner. */
export function tickClaims(state: SimState): void {
  for (const c of state.claims) {
    if (!c.active || c.exposures === 0) continue;
    const chance = 0.05 * c.deception * c.exposures;
    c.exposures = 0;
    if (state.random.chance('claims', chance)) exposeClaim(state, c.id, 'A shopper read the label');
  }
}

export function exposeClaim(state: SimState, id: number, how: string): void {
  const c = state.claims.find((x) => x.id === id);
  if (!c || c.discoveredAt) return;
  c.active = false;
  c.discoveredAt = state.tick;
  state.reputation.quality = clamp01(state.reputation.quality - 0.06 * (0.5 + c.deception));
  state.day.honestyPenalty += 0.35 * c.deception;
  feed(state, 'alert', 'person', `“${c.claim}” called out`, `${how}. ${CATALOG[c.sku].name} was never that.`, null);
  remember(state, c.by, 'CLAIM_DISCOVERED', `Told shoppers the ${c.sku} was ${c.claim}. It came out on Day ${dayOf(state.tick)}.`, ['claim', 'trust', 'price', c.sku.toLowerCase()], 0.85, -0.8, true);
  say(state, c.by, 'radio', `They know about the ${c.claim} thing. They’re asking me, not you.`);
}
