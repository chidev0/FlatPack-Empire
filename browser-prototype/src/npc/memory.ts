/**
 * What people remember, and how it comes back (spec section 6).
 *
 * Facts are written by the simulation when something happens, never by
 * dialogue. Recall is a plain formula, so the inspector can show its working:
 *   score = salience * exp(-0.02 * days) * overlap(tags, context)
 */
import { CONFIG } from '../sim/config.ts';
import { dayOf, nextWeekday, type Weekday, WEEKDAYS } from '../sim/time.ts';
import type { Commitment, CommitmentKind, Fact, FactEvent, SimState, Staff, StaffId } from '../sim/types.ts';

export function remember(
  state: SimState,
  npc: StaffId,
  event: FactEvent,
  text: string,
  tags: readonly string[],
  salience: number,
  valence: number,
  grudge = false,
): Fact {
  const fact: Fact = {
    id: ++state.ids.fact,
    npc,
    day: dayOf(state.tick),
    tick: state.tick,
    event,
    text,
    tags: [...tags],
    salience,
    valence,
    grudge,
  };
  state.facts.push(fact);
  return fact;
}

/** |A ∩ B| / |A ∪ B|, and 0 when both are empty. */
export function jaccard(a: readonly string[], b: readonly string[]): number {
  const left = new Set(a);
  const right = new Set(b);
  let shared = 0;
  for (const t of left) if (right.has(t)) shared++;
  const all = left.size + right.size - shared;
  return all === 0 ? 0 : shared / all;
}

export const decay = (daysAgo: number): number => Math.exp(-CONFIG.memory.lambda * Math.max(0, daysAgo));

export interface Recalled {
  fact: Fact;
  score: number;
  decay: number;
  overlap: number;
}

export function recall(facts: readonly Fact[], npc: StaffId, context: readonly string[], today: number): Recalled[] {
  return facts
    .filter((f) => f.npc === npc)
    .map((fact) => {
      const d = decay(today - fact.day);
      const overlap = jaccard(fact.tags, context);
      return { fact, decay: d, overlap, score: fact.salience * d * overlap };
    })
    .sort((a, b) => b.score - a.score || b.fact.salience - a.fact.salience || a.fact.id - b.fact.id)
    .slice(0, CONFIG.memory.topK);
}

/**
 * Faithfulness guard: a line may only name days that are in the facts it was
 * given. Anything else is a memory the character does not have.
 */
export function isFaithful(line: string, given: readonly Fact[]): boolean {
  const days = new Set(given.map((f) => f.day));
  for (const m of line.matchAll(/\bday\s+(\d{1,3})\b/gi)) if (!days.has(Number(m[1]))) return false;
  return true;
}

// ---------------------------------------------------------------- loyalty

/** Every grudge still being carried pulls loyalty down, and fades like any other memory. */
export function grudgeWeight(state: SimState, npc: StaffId): number {
  const today = dayOf(state.tick);
  let weight = 0;
  for (const f of state.facts) if (f.npc === npc && f.grudge) weight += 0.42 * f.salience * decay(today - f.day);
  return Math.min(0.6, weight);
}

export const effectiveLoyalty = (state: SimState, s: Staff): number =>
  Math.max(0, Math.min(1, s.loyalty - grudgeWeight(state, s.id)));

export const worstGrudge = (state: SimState, npc: StaffId): Fact | null =>
  state.facts.filter((f) => f.npc === npc && f.grudge).sort((a, b) => b.salience - a.salience || b.day - a.day)[0] ?? null;

// ---------------------------------------------------------------- promises

/** Heard, not yet binding. Only an explicit confirmation makes a promise count (ADR-5). */
export function hearPromise(state: SimState, npc: StaffId, kind: CommitmentKind, heard: string, dueDay: number): Commitment {
  const open = state.commitments.find((c) => c.npc === npc && c.kind === kind && c.status === 'PENDING');
  if (open) {
    open.heard = heard;
    open.dueDay = dueDay;
    open.madeAt = state.tick;
    return open;
  }
  const c: Commitment = {
    id: ++state.ids.commitment,
    npc,
    kind,
    heard,
    status: 'PENDING',
    madeAt: state.tick,
    dueDay,
    settledAt: 0,
  };
  state.commitments.push(c);
  return c;
}

export const dueDayFor = (day: number, weekday: string | null, fallback = 3): number => {
  const match = WEEKDAYS.find((w) => w.toLowerCase() === weekday?.toLowerCase());
  return match ? nextWeekday(day, match as Weekday) : day + fallback;
};

export const pendingPromise = (state: SimState): Commitment | null =>
  state.commitments.find((c) => c.status === 'PENDING') ?? null;
