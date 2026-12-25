/**
 * The long game: how the player tends to decide, what the town thinks, the
 * story beats that follow from it, and how it ends (spec sections 4 and 5).
 */
import { pendingPromise, remember } from '../npc/memory.ts';
import { SKUS } from './catalog.ts';
import { CONFIG } from './config.ts';
import { clamp, clamp01, bookIncidental, bookNight, emptyStats, netOf, nextHeat, raidProbability, settleLedger } from './economy.ts';
import { feed, say } from './log.ts';
import { guestsInside, sendGuestsHome, spawnGuest } from './shoppers.ts';
import { NIGHT_POSTS } from './staff.ts';
import { dayOf, minuteOfDay, RUN_DAYS } from './time.ts';
import type { BeatId, Commitment, DayLedger, DecisionRecord, Ending, MargoPersona, PlayerVector, Reputation, SimState } from './types.ts';

// ---------------------------------------------------------------- how you decide

export const PLAYER_AXES = ['priceAggression', 'wageGenerosity', 'qualityStandard', 'riskTolerance', 'automationBias', 'staffEmpathy'] as const;

const foldPlayer = (base: PlayerVector, decisions: readonly DecisionRecord[]): PlayerVector => {
  const p = { ...base };
  const a = CONFIG.player.alpha;
  for (const d of decisions) for (const k of PLAYER_AXES) p[k] = clamp((1 - a) * p[k] + a * (d.x[k] ?? 0), -1, 1);
  return p;
};

/** P <- (1 - a)P + a*x */
export function decide(state: SimState, kind: string, x: Partial<PlayerVector>): DecisionRecord {
  const record: DecisionRecord = { tick: state.tick, kind, x };
  state.decisions.push(record);
  state.player = foldPlayer(state.player, [record]);
  return record;
}

export function forgetDecision(state: SimState, index: number): void {
  state.decisions.splice(index, 1);
  state.player = foldPlayer(state.playerBase, state.decisions);
}

/** MARGO speaks in the voice your decisions have been feeding her. Checked once a day, so she never flickers. */
export function margoVoice(state: SimState): MargoPersona {
  if (!state.spine.fired.MARGO_FRAGMENT_1) return 'GLITCHED';
  const { automationBias, staffEmpathy, qualityStandard } = state.player;
  const lean = automationBias - 0.6 * staffEmpathy - 0.2 * qualityStandard;
  if (lean > 0.12) return 'CORPORATE';
  if (lean < -0.12) return 'CREW_PATCHED';
  return state.margo;
}

// ---------------------------------------------------------------- what the town thinks

/** One day's outcomes on each axis, before the moving average. */
export function measureDay(state: SimState, ledger: DayLedger): Reputation {
  const d = state.day;
  const margin = ledger.revenue > 0 ? netOf(ledger) / ledger.revenue : -0.2;
  const available = d.availabilityCount ? d.availabilitySum / d.availabilityCount : 0.8;
  const crew = state.staff.filter((s) => !s.leftOnDay);
  const morale = crew.length ? crew.reduce((n, s) => n + s.morale, 0) / crew.length : 0;
  const settled = d.promisesKept + d.promisesBroken;
  const promises = settled ? d.promisesKept / settled : 0.5;
  const happy = d.satisfactionCount ? d.satisfactionSum / d.satisfactionCount : 0.5;
  const defects = d.units ? d.returns / d.units : 0;
  return {
    commercial: clamp01(0.6 * clamp01(0.15 + 2 * margin) + 0.4 * clamp01((available - 0.75) / 0.25)),
    people: clamp01(0.7 * morale + 0.15 * Math.max(0, 1 - 0.5 * d.quits) + 0.15 * promises),
    quality: clamp01(0.62 * clamp01((happy - 0.42) / 0.5) + 0.38 * Math.max(0, 1 - 12 * defects) - d.honestyPenalty),
  };
}

export const REPUTATION_AXES = ['commercial', 'people', 'quality'] as const;

export function updateReputation(rep: Reputation, today: Reputation): Reputation {
  const g = CONFIG.reputation.gamma;
  const mix = (a: number, b: number): number => clamp01((1 - g) * a + g * b);
  return {
    commercial: mix(rep.commercial, today.commercial),
    people: mix(rep.people, today.people),
    quality: mix(rep.quality, today.quality),
  };
}

// ---------------------------------------------------------------- how it ends

/** Top row first. Endings read reputation, never intentions (ADR-7). */
export function evaluateEnding(rep: Reputation, cash: number, debt: number, negativeDays: number, day: number): Ending | null {
  const base = { day, reputation: { ...rep }, cash, debtPaid: false };
  if (negativeDays >= CONFIG.finance.insolventDays) {
    return { ...base, id: 'BANKRUPTCY', reason: `Cash stayed below zero for ${negativeDays} days running.` };
  }
  if (day < RUN_DAYS) return null;
  if (cash < debt) return { ...base, id: 'BANKRUPTCY', reason: 'The debt came due on Day 90 and the money was not there.' };
  const paid = { ...base, cash: cash - debt, debtPaid: true };
  if (REPUTATION_AXES.every((k) => rep[k] >= CONFIG.endings.triAxis)) {
    return { ...paid, id: 'TRI_AXIS', reason: 'Trade, crew and craft, all three. Ilse’s last file opens.' };
  }
  const ranked = [...REPUTATION_AXES].sort((a, b) => rep[b] - rep[a]);
  if (rep[ranked[0]] - rep[ranked[1]] >= CONFIG.endings.dominance) {
    const id = ({ commercial: 'DOMINANT_COMMERCIAL', people: 'DOMINANT_PEOPLE', quality: 'DOMINANT_QUALITY' } as const)[ranked[0]];
    const reason = {
      commercial: 'The store that never closes its fist. Port Verran shops here because there is nowhere cheaper.',
      people: 'The store its crew would not leave. They run it now, whatever the paperwork says.',
      quality: 'The store whose chairs outlive their owners. People drive past two others to get here.',
    }[ranked[0]];
    return { ...paid, id, reason };
  }
  return { ...paid, id: 'HOLDOUT', reason: 'The lights are on and the debt is paid. Ilse’s directive stays sealed, and MARGO still loses the odd word.' };
}

// ---------------------------------------------------------------- story beats

interface Beat {
  id: BeatId;
  ready: (state: SimState, day: number) => boolean;
  run: (state: SimState, day: number) => void;
}

const BEATS: readonly Beat[] = [
  {
    id: 'MARGO_FRAGMENT_1',
    ready: (s, day) => day >= 3 && day <= 30 && s.spine.cleanDay,
    run: (s) => {
      feed(s, 'story', 'spark', 'MARGO recovered a file', '“If the shelves are full, somebody will come.” Ilse, 2063');
    },
  },
  {
    id: 'THE_OFFER',
    ready: (_, day) => day >= 31,
    run: (s, day) => {
      s.spine.offer = 'open';
      s.spine.offerUntil = day + 2;
      feed(s, 'pallas', 'coin', 'Pallas makes an offer', 'Half the debt gone, their logistics in your docks. Two days to answer.');
    },
  },
  {
    id: 'SUPPLIER_SQUEEZE',
    ready: (s, day) => s.spine.offer === 'refused' && day <= 60,
    run: (s, day) => {
      s.spine.squeezeUntilDay = day + 10;
      s.costMultiplier['BIRCH-PALLET'] = 1.3;
      feed(s, 'pallas', 'truck', 'Birch costs 30% more', 'Your supplier has a new biggest customer. Ten days.');
    },
  },
  {
    id: 'STAFF_CONFRONTATION',
    ready: (s, day) => day >= 31 && (s.player.automationBias > 0.3 || s.spine.hoursCuts >= 2),
    run: (s) => {
      s.spine.walkoutRisk = true;
      feed(s, 'story', 'person', 'Dana has called a meeting', 'Hours, machines, and who gets told what. They want an answer.');
      say(s, 'dana', 'radio', 'We’re not angry. We’re counting. Tell us which of us you’re keeping.');
    },
  },
  {
    id: 'THE_DIRECTIVE',
    ready: (_, day) => day >= 61,
    run: (s) => {
      s.spine.directiveOpen = true;
      feed(s, 'story', 'spark', 'The last partition is open', 'Ilse’s directive. You can see how this ends now.');
    },
  },
];

export function runBeats(state: SimState): void {
  const day = dayOf(state.tick);
  for (const beat of BEATS) {
    if (state.spine.fired[beat.id] !== undefined || !beat.ready(state, day)) continue;
    state.spine.fired[beat.id] = day;
    beat.run(state, day);
  }
  if (state.spine.offer === 'open' && day > state.spine.offerUntil) {
    state.spine.offer = 'refused';
    feed(state, 'pallas', 'coin', 'The Pallas offer lapsed', 'Silence counts as a no');
  }
  if (state.spine.squeezeUntilDay && day > state.spine.squeezeUntilDay) {
    state.spine.squeezeUntilDay = 0;
    state.costMultiplier['BIRCH-PALLET'] = 1;
    feed(state, 'good', 'truck', 'Birch is back to its old price', 'The squeeze is over');
  }
}

// ---------------------------------------------------------------- the night shift

/** Opens the Shadow Catalog for one night. Whether it is raided is settled now, and revealed later. */
export function openNight(state: SimState): void {
  const n = state.night;
  n.open = true;
  n.planned = false;
  n.nights++;
  n.salesTonight = Math.round(CONFIG.night.salesMean * state.random.logNormal('night', 0.25));
  n.raidChance = raidProbability(n.heat + n.salesTonight / CONFIG.night.heatScale);
  n.raidTick = state.random.chance('night', n.raidChance) ? state.tick + state.random.int('night', 70, 270) : 0;
  feed(state, 'story', 'moon', 'The Shadow Catalog is open', 'Ceiling lights off. Showroom lamps on.');
  for (let i = 0; i < 4; i++) spawnGuest(state);
  say(state, 'kovacs', 'radio', 'Big lights are off. First ones are already at the door.');
}

/** Guests stop arriving at half past two, so the floor is empty before the trucks. */
const LAST_GUEST = 1350;
const NIGHT_CROWD = 13;

export function tickNight(state: SimState): void {
  const n = state.night;
  if (!n.open) return;
  if (minuteOfDay(state.tick) < LAST_GUEST && guestsInside(state) < NIGHT_CROWD && state.random.chance('night', 0.22)) spawnGuest(state);
  if (n.raidTick === 0 || state.tick < n.raidTick) return;
  n.raids++;
  n.open = false;
  bookNight(state, -CONFIG.night.fine);
  state.pallasLeverage = Math.min(0.3, state.pallasLeverage + CONFIG.night.leveragePerRaid);
  n.heat = nextHeat(n.heat, n.salesTonight) * 0.4;
  n.salesTonight = 0;
  n.raidTick = 0;
  feed(state, 'alert', 'moon', 'Pallas compliance raid', 'Shadow stock seized. $24,000 fine.');
  sendGuestsHome(state, 'Lights. Go. I was never here.');
  say(state, 'kovacs', 'radio', 'Pallas at the front. Everybody out the back. Leave the lamps.');
  for (const id of ['dana', 'kovacs']) remember(state, id, 'RAID', 'Pallas raided the night shift.', ['night', 'pallas', 'risk'], 0.8, -0.5);
}

export function closeNight(state: SimState): void {
  const n = state.night;
  if (n.open) {
    bookNight(state, Math.round(n.salesTonight * CONFIG.night.margin));
    feed(state, 'good', 'moon', 'Night shift closed clean', `$${Math.round(n.salesTonight / 100).toLocaleString('en-US')} through the Shadow Catalog`);
  }
  n.heat = nextHeat(n.heat, n.open ? n.salesTonight : 0);
  if (n.open) {
    sendGuestsHome(state, 'Is it morning? It can’t be morning.');
    for (const s of state.staff) if (NIGHT_POSTS[s.id] && s.onDuty) s.fatigue = clamp01(s.fatigue + 0.12);
  }
  n.open = false;
  n.salesTonight = 0;
  n.raidTick = 0;
}

// ---------------------------------------------------------------- the crew, overnight

const load = (state: SimState): number => clamp01(state.day.visitors / 700);

export function restCrew(state: SimState, day: number): void {
  const busy = load(state);
  const toward = (from: number, to: number, rate: number): number => clamp01(from + (to - from) * rate);
  for (const s of state.staff) {
    if (s.leftOnDay) continue;
    const worked = s.hours + s.overtime;
    s.fatigue = toward(s.fatigue, 0.18 + 0.08 * (worked - 6) + 0.18 * busy, 0.35);
    s.stress = toward(s.stress, 0.18 + 0.4 * busy + (state.spine.walkoutRisk ? 0.2 : 0), 0.3);
    const content =
      0.68 + 0.7 * (s.wage / CONFIG.finance.wagePerHour - 1) - 0.4 * (s.fatigue - 0.3) - 0.35 * (s.stress - 0.3) - 0.05 * Math.max(0, s.baseHours - s.hours);
    s.morale = toward(s.morale, content, 0.12);
    s.loyalty = toward(s.loyalty, 0.35 + 0.5 * s.morale, 0.04);
    s.overtime = 0;
    s.talks = 0;
    s.lowDays = s.morale < 0.3 ? s.lowDays + 1 : 0;
    if (s.lowDays >= 4 && state.random.chance('staff', 0.12)) {
      s.leftOnDay = day;
      state.day.quits++;
      feed(state, 'warn', 'person', `${s.name} quit`, 'Handed in the badge at closing');
    }
  }
}

export function breakPromise(state: SimState, c: Commitment): void {
  c.status = 'BROKEN';
  c.settledAt = state.tick;
  state.day.promisesBroken++;
  const s = state.staff.find((x) => x.id === c.npc);
  if (!s) return;
  s.loyalty = clamp01(s.loyalty - 0.2);
  s.morale = clamp01(s.morale - 0.12);
  const text = c.kind === 'TIME_OFF' ? 'You said I could go at five for Lucia. I was on Checkout 6 until it was over.' : `Promised ${c.heard}. It never came.`;
  remember(state, c.npc, 'PROMISE_BROKEN', text, ['promise', 'trust', 'hours', c.kind.toLowerCase()], 0.95, -1, true);
  decide(state, 'BROKEN_PROMISE', { staffEmpathy: -0.8, wageGenerosity: -0.3 });
  feed(state, 'alert', 'handshake', `Broken promise to ${s.name}`, c.heard);
  if (c.kind === 'TIME_OFF') say(state, c.npc, 'radio', 'They’ll have sung it by now. It’s fine. Next customer, please.');
}

function settlePromises(state: SimState, day: number): void {
  for (const c of state.commitments) {
    if (c.status === 'PENDING' && state.tick - c.madeAt > 720) c.status = 'LAPSED';
    if (c.status === 'CONFIRMED' && day >= c.dueDay) breakPromise(state, c);
  }
}

/** Called when the thing that was promised actually happens. */
export function keepPromise(state: SimState, npc: string, kinds: readonly string[]): void {
  for (const c of state.commitments) {
    if (c.npc !== npc || c.status !== 'CONFIRMED' || !kinds.includes(c.kind)) continue;
    c.status = 'KEPT';
    c.settledAt = state.tick;
    state.day.promisesKept++;
    const s = state.staff.find((x) => x.id === npc);
    if (!s) continue;
    s.loyalty = clamp01(s.loyalty + 0.18);
    s.morale = clamp01(s.morale + 0.12);
    for (const f of state.facts) if (f.npc === npc && f.grudge && f.event === 'HOURS_CUT') f.salience *= 0.45;
    remember(
      state, npc, c.kind === 'TIME_OFF' ? 'TIME_OFF' : 'PROMISE_KEPT',
      c.kind === 'TIME_OFF' ? 'You said I could go at five for Lucia, and at five I went.' : `Promised ${c.heard}, and did it.`,
      ['promise', 'trust', 'hours', c.kind.toLowerCase()], 0.85, 0.9,
    );
    feed(state, 'good', 'handshake', `Promise kept: ${s.name}`, c.heard);
    if (c.kind === 'TIME_OFF') say(state, npc, 'radio', 'I’m gone. I’m going. Thank you. If the star falls off I’m blaming you.');
  }
}

// ---------------------------------------------------------------- closing the books

export function settleDay(state: SimState, day: number): void {
  closeNight(state);
  settlePromises(state, day);
  restCrew(state, day);

  if (state.spine.walkoutRisk && day - (state.spine.fired.STAFF_CONFRONTATION ?? day) >= 3) {
    state.spine.walkoutRisk = false;
    const sour = state.staff.filter((s) => !s.leftOnDay && s.loyalty < 0.52).slice(0, 9);
    for (const s of sour) s.awayOnDay = day + 1;
    if (sour.length > 0) feed(state, 'alert', 'person', `${sour.length} people walked out`, 'They will be back the day after. Probably.');
  }

  const ledger = settleLedger(state, day);
  const today = measureDay(state, ledger);
  state.reputation = updateReputation(state.reputation, today);
  state.spine.cleanDay = state.day.stockouts === 0 && state.day.visitors > 0;

  const ending = evaluateEnding(state.reputation, state.money.cash, state.money.debt, state.money.negativeDays, day);
  if (ending) {
    state.ending = ending;
    state.status = 'ENDED';
    if (ending.debtPaid) {
      state.money.cash -= state.money.debt;
      state.money.debt = 0;
    }
  }
  const smooth = 0.75;
  for (const sku of SKUS) state.demand[sku] = smooth * state.demand[sku] + (1 - smooth) * Math.max(1, state.day.unitsBySku[sku]);
  state.day = emptyStats();
}

export const objective = (state: SimState): string => {
  const f = state.flood;
  if (f && !f.resolvedAt) {
    if (!state.closed.BAY_1) return 'Get people out of Bay 1';
    return f.isolated ? 'Lift the birch, pump the floor' : 'Shut the water, lift the birch';
  }
  if (state.spine.offer === 'open') return 'Answer the Pallas offer';
  if (state.spine.walkoutRisk) return 'Give the crew an answer';
  if (pendingPromise(state)) return 'Mean it, or take it back';
  const day = dayOf(state.tick);
  const left = Math.max(0, RUN_DAYS - day);
  const need = state.money.debt - state.money.cash;
  if (need <= 0) return `Debt covered. Hold on for ${left} days`;
  return `Find $${Math.ceil(need / 100 / 100) / 10}k in ${left} days`;
};

/** Bonuses and one-off spending all go through here so they land under fixed costs. */
export const spend = (state: SimState, cents: number): void => bookIncidental(state, cents);
