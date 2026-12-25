/** Paces the trouble. Picks what happens next from authored events; never writes plot. */
import { clamp } from './economy.ts';
import { addSpill, exposeClaim, flooding, startFlood } from './incidents.ts';
import { feed } from './log.ts';
import { ALL_LOOKS, poisOf, SEATS } from './pois.ts';
import { openTask } from './tasks.ts';
import { actOf, CLOSE_AT, dayOf, minuteOfDay, OPEN_AT } from './time.ts';
import type { Reputation, SimState } from './types.ts';

interface DirectorEvent {
  id: string;
  base: number;
  /** Tension it adds, which is also how the pacing curve sees it. */
  tension: number;
  cooldownHours: number;
  tests: keyof Reputation | null;
  fits?: (s: SimState) => number;
  when?: (s: SimState) => boolean;
  run: (s: SimState) => void;
}

/** Where things get dropped: in front of a display, at a shelf, or on the way back from the counter. */
const DROPS = [ALL_LOOKS, poisOf('pick'), SEATS.upstairs];

const EVENTS: readonly DirectorEvent[] = [
  { id: 'QUIET', base: 5, tension: 0, cooldownHours: 0, tests: null, run: () => {} },
  {
    id: 'RUSH',
    base: 1,
    tension: 12,
    cooldownHours: 20,
    tests: 'commercial',
    when: (s) => minuteOfDay(s.tick) < CLOSE_AT - 240,
    run: (s) => {
      const extra = s.random.int('director', 45, 95);
      s.day.plannedVisitors += extra;
      feed(s, 'info', 'person', 'Coach party from the ferry', `${extra} extra shoppers on their way`, 'ENTRANCE');
    },
  },
  {
    id: 'SPILL',
    base: 1.6,
    tension: 7,
    cooldownHours: 9,
    tests: 'quality',
    run: (s) => {
      const p = s.random.pick('director', s.random.pick('director', DROPS));
      const what = p.kind === 'seat' ? ['A tray, face down', 'Gravy, a long streak of it'] : ['Coffee, extra large', 'A jar of lingonberry jam', 'Someone’s smoothie', 'Mop bucket, tipped'];
      addSpill(s, p.zone, p.x, p.z, s.random.pick('director', what));
    },
  },
  {
    id: 'SCANNER_FAULT',
    base: 1.1,
    tension: 9,
    cooldownHours: 16,
    tests: 'commercial',
    fits: (s) => 1 + Math.max(0, s.player.automationBias),
    run: (s) => {
      const open = s.lanes.filter((l) => l.open);
      if (open.length === 0) return;
      const lane = s.random.pick('director', open);
      lane.faultUntil = s.tick + 120;
      feed(s, 'warn', 'wrench', `Checkout ${lane.id} scanner is failing`, 'Every item three times', 'CHECKOUTS');
      openTask(s, { kind: 'REPAIR', title: `Fix scanner, Checkout ${lane.id}`, detail: 'Third time this month', zone: 'CHECKOUTS', total: 1, unit: 'scanner', crewMax: 1, priority: 4, source: 'director', ref: lane.id });
    },
  },
  {
    id: 'SICK_CALL',
    base: 0.8,
    tension: 8,
    cooldownHours: 30,
    tests: 'people',
    run: (s) => {
      const well = s.staff.filter((x) => x.onDuty && !x.named && !x.lane && !x.leftOnDay);
      if (well.length === 0) return;
      const out = s.random.pick('director', well);
      out.awayOnDay = dayOf(s.tick);
      feed(s, 'warn', 'person', `${out.name} went home sick`, `${out.title}, off for the day`);
    },
  },
  {
    id: 'TEMPERS',
    base: 0.7,
    tension: 10,
    cooldownHours: 40,
    tests: 'people',
    fits: (s) => 1 + Math.max(0, -s.player.staffEmpathy) * 2,
    run: (s) => {
      for (const x of s.staff) if (x.onDuty && x.role === 'floor') x.morale = clamp(x.morale - 0.04, 0, 1);
      feed(s, 'warn', 'person', 'Raised voices in the staff room', 'Somebody’s name was crossed off the rota twice', 'STAFF_ROOM');
    },
  },
  {
    id: 'DRONES',
    base: 0.9,
    tension: 11,
    cooldownHours: 44,
    tests: 'commercial',
    when: (s) => dayOf(s.tick) > 20 && s.drones === null,
    run: (s) => sendDrones(s, 2, 1, 240),
  },
  {
    id: 'PALLAS_MARKDOWN',
    base: 0.8,
    tension: 9,
    cooldownHours: 36,
    tests: 'commercial',
    when: (s) => dayOf(s.tick) > 30,
    run: (s) => {
      s.day.plannedVisitors = Math.max(s.day.visitors, Math.round(s.day.plannedVisitors * 0.93));
      feed(s, 'pallas', 'price', 'Pallas cut its prices', 'Across the road, across the board');
    },
  },
  {
    id: 'BAY_FLOOD',
    base: 0.35,
    tension: 34,
    cooldownHours: 340,
    tests: 'quality',
    when: (s) => dayOf(s.tick) > 30 && !flooding(s) && minuteOfDay(s.tick) < CLOSE_AT - 200,
    run: (s) => {
      startFlood(s, 0.1);
    },
  },
  {
    id: 'GOOD_PRESS',
    base: 0.7,
    tension: -6,
    cooldownHours: 60,
    tests: null,
    fits: (s) => Math.max(0, s.reputation.quality - 0.45) * 5,
    run: (s) => {
      s.day.plannedVisitors += 40;
      feed(s, 'good', 'spark', 'The Verran Post liked the restaurant', '“Come for the plate, leave with a wardrobe.”', 'RESTAURANT');
    },
  },
  {
    id: 'CLAIM_AUDIT',
    base: 1.4,
    tension: 14,
    cooldownHours: 30,
    tests: 'quality',
    when: (s) => s.claims.some((c) => c.active),
    run: (s) => {
      const c = s.claims.find((x) => x.active);
      if (c && s.random.chance('director', 0.35 + 0.4 * c.deception)) exposeClaim(s, c.id, 'The consumer board asked for paperwork');
      else feed(s, 'warn', 'shield', 'Consumer board on the phone', 'They want to know what the claim is based on');
    },
  },
];

export function sendDrones(state: SimState, count: number, dock: 1 | 2 | 3, minutes: number): void {
  state.drones = { count, dock, since: state.tick, until: state.tick + minutes };
  feed(state, 'pallas', 'drone', `Pallas drones near Dock ${dock}`, 'Counting pallets, reading labels', dock === 1 ? 'DOCK_1' : dock === 2 ? 'DOCK_2' : 'DOCK_3');
}

/** What is wrong right now, in tension points. */
export function openTension(s: SimState): number {
  let t = 0;
  if (flooding(s)) t += 38;
  t += s.spills.filter((x) => !x.cleaned).length * 6;
  t += s.lanes.filter((l) => l.longQueue).length * 5;
  if (s.drones) t += 9;
  if (s.spine.walkoutRisk) t += 14;
  if (s.spine.offer === 'open') t += 8;
  if (s.money.cash < 0) t += 20;
  return t;
}

/** Four-day sawtooth: relief, build, build, peak. */
export function targetTension(day: number): number {
  const act = actOf(day);
  const base = [20, 34, 46][act - 1];
  return base + [18, 24, 28][act - 1] * [-0.6, 0, 0.5, 1][(day - 1) % 4];
}

export function tickDirector(s: SimState): void {
  const m = minuteOfDay(s.tick);
  if (m % 60 !== 0) return;
  const d = s.director;
  d.tension = clamp(Math.max(d.tension * 0.86, openTension(s)), 0, 100);
  d.target = targetTension(dayOf(s.tick));
  if (m < OPEN_AT + 60 || m >= CLOSE_AT - 60) return;

  const mean = (s.reputation.commercial + s.reputation.people + s.reputation.quality) / 3;
  const gap = d.target - d.tension;
  const weights = EVENTS.map((e) => {
    if (s.tick < (d.readyAt[e.id] ?? 0) || (e.when && !e.when(s))) return 0;
    const weakness = e.tests ? 1 + 2.4 * Math.max(0, mean - s.reputation[e.tests]) : 1;
    const pace = Math.exp(-(((gap - e.tension) / 26) ** 2)) + 0.04;
    return e.base * weakness * (e.fits ? e.fits(s) : 1) * pace;
  });
  const picked = EVENTS[s.random.weighted('director', weights)];
  if (!picked) return;
  d.log.push({ tick: s.tick, event: picked.id, tension: Math.round(d.tension), target: Math.round(d.target), roll: `${Math.round((100 * weights[EVENTS.indexOf(picked)]) / weights.reduce((a, b) => a + b, 0))}%` });
  if (d.log.length > 120) d.log.shift();
  if (picked.cooldownHours > 0) d.readyAt[picked.id] = s.tick + picked.cooldownHours * 60;
  d.tension = clamp(d.tension + picked.tension, 0, 100);
  picked.run(s);
}
