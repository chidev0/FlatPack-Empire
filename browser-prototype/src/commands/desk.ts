/**
 * Where every order comes in, typed, clicked or spoken. Parses it, works out
 * how sure we are, and decides: do it, ask first, or put it in front of the
 * player to sign.
 */
import { dueDayFor } from '../npc/memory.ts';
import { ask, bark, type Choice, conflictLine, hesitate, lost, praised, promiseHeard, reassured, refusal, reply, smallTalk } from '../npc/voice.ts';
import { type Sku } from '../sim/catalog.ts';
import { shelfPrice } from '../sim/economy.ts';
import type { Sim } from '../sim/engine.ts';
import { openAsks } from '../sim/asks.ts';
import { truckAt } from '../sim/logistics.ts';
import { dayOf } from '../sim/time.ts';
import type { Commitment, SimState } from '../sim/types.ts';
import { invalid, type Outcome } from './dispatch.ts';
import { judge, SPEC } from './gate.ts';
import { findConflicts, parseUtterance } from './parser.ts';
import type { Command, Intent, ParsedCommand, ParsedUtterance, Tone } from './types.ts';

export type ItemStatus = 'EXECUTED' | 'ASKING' | 'PENDING_R3_CONFIRMATION' | 'CONFLICT' | 'REFUSED' | 'BLOCKED' | 'TALK';

export interface DeskItem {
  id: number;
  parsed: ParsedCommand;
  tone: Tone;
  /** What the gate judged: heard confidence times how much the parser had to fill in. */
  p: number;
  status: ItemStatus;
  outcome: Outcome | null;
  /** First words, on screen before anything else happens. */
  bark: string;
  reply: string;
  choices: Choice[];
}

export interface DeskResult {
  utterance: ParsedUtterance;
  items: DeskItem[];
  promises: Commitment[];
  /** Nothing usable in there: the character says so. */
  lost: { who: string; line: string } | null;
}

let nextId = 1;

const command = (c: ParsedCommand, tone: Tone, confirmed: boolean): Command =>
  ({ intent: c.intent, slots: c.slots, addressee: c.addressee, tone, confirmed, topic: c.topic }) as unknown as Command;

function finish(sim: Sim, c: ParsedCommand, tone: Tone, p: number, confirmed: boolean): DeskItem {
  const salt = sim.state.tick + c.intent.length * 3;
  const outcome = sim.submit(command(c, tone, confirmed));
  const item: DeskItem = { id: nextId++, parsed: c, tone, p, status: 'EXECUTED', outcome, bark: bark(c.addressee, salt), reply: '', choices: [] };
  if (outcome.status === 'refused') return { ...item, status: 'REFUSED', bark: c.addressee === 'dana' ? 'No.' : hesitate(c.addressee, salt), reply: refusal(sim.state, c) };
  if (outcome.status === 'blocked') return { ...item, status: 'BLOCKED', bark: hesitate(c.addressee, salt), reply: `${outcome.text}.` };
  return { ...item, reply: reply(sim.state, c, outcome) };
}

/** Runs one structured order through the same gate, whatever front end it came from. */
export function weigh(sim: Sim, c: ParsedCommand, tone: Tone, p: number): DeskItem {
  const s = sim.state;
  const salt = s.tick + c.intent.length;
  if (c.intent === 'ANSWER') {
    // Somebody asked, and this is the answer. No second-guessing it.
    const outcome = sim.submit(command(c, tone, false));
    return { id: nextId++, parsed: c, tone, p, status: outcome.status === 'done' ? 'EXECUTED' : 'BLOCKED', outcome, bark: bark(c.addressee, salt), reply: `${outcome.text}.`, choices: [] };
  }
  if (c.reversibility === 'R0') {
    sim.submit(command(c, tone, false));
    const line = c.intent === 'PRAISE' ? praised(c.addressee) : c.intent === 'REASSURE' ? reassured(c.addressee) : smallTalk(s, c.addressee, c.text).line;
    return { id: nextId++, parsed: c, tone, p, status: 'TALK', outcome: null, bark: '', reply: line, choices: [] };
  }
  if (c.missing.length === 0) {
    const wrong = invalid(s, command(c, tone, false));
    if (wrong) return { id: nextId++, parsed: c, tone, p, status: 'BLOCKED', outcome: { status: 'blocked', text: wrong, undo: null }, bark: hesitate(c.addressee, salt), reply: `${wrong}.`, choices: [] };
  }
  const verdict = judge(c.reversibility, p, c.missing);
  if (verdict === 'EXECUTE') return finish(sim, c, tone, p, false);
  if (verdict === 'CONFIRM') {
    return { id: nextId++, parsed: c, tone, p, status: 'PENDING_R3_CONFIRMATION', outcome: null, bark: hesitate(c.addressee, salt), reply: 'You’ll have to sign for that one.', choices: [] };
  }
  const q = ask(s, c);
  return { id: nextId++, parsed: c, tone, p, status: 'ASKING', outcome: null, bark: hesitate(c.addressee, salt), reply: q.line, choices: q.choices };
}

/** Work done with your own hands needs no radio, no addressee and nobody's agreement. */
export type OwnHands =
  | 'LEND_HAND' | 'HELP_SHOPPER' | 'TAKE_TILL' | 'LEAVE_TILL' | 'SCAN_ITEM' | 'TAKE_PALLET' | 'CHECK_PALLET' | 'PUT_PALLET' | 'HAND_OVER' | 'SWITCH_LIGHT' | 'CALL_LIFT' | 'ANSWER' | 'LEAN_ORDER';
export const doIt = (sim: Sim, intent: OwnHands, slots: Record<string, unknown>): Outcome =>
  sim.submit({ intent, slots, addressee: 'dana', tone: 'calm', confirmed: false, topic: null } as unknown as Command);

/** The player signed. This is the only place `confirmed` is ever set. */
export const sign = (sim: Sim, item: DeskItem): DeskItem => finish(sim, item.parsed, item.tone, item.p, true);

/** The player answered the question, which settles both the gap and the doubt. */
export function answer(sim: Sim, item: DeskItem, choice: Choice): DeskItem {
  const slots = { ...item.parsed.slots, ...choice.slots };
  const missing = SPEC[item.parsed.intent].slots.filter((k) => slots[k] === undefined);
  return weigh(sim, { ...item.parsed, slots, missing, confidence: 1, topic: (slots.sku as Sku | undefined) ?? item.parsed.topic }, item.tone, 1);
}

/** Buttons and the radial menu skip the parser, never the gate. */
export function issue(sim: Sim, intent: Intent, slots: Record<string, unknown>, addressee?: string, tone: Tone = 'firm'): DeskItem {
  const spec = SPEC[intent];
  return weigh(
    sim,
    {
      addressee: addressee ?? spec.owner,
      intent,
      slots,
      reversibility: spec.level,
      confidence: 1,
      missing: spec.slots.filter((k) => slots[k] === undefined),
      unclear: null,
      topic: (slots.sku as Sku | undefined) ?? null,
      text: spec.label,
    },
    tone,
    1,
  );
}

export interface HearOptions {
  /** How clearly the words came through, 0.30 to 1.00. */
  confidence: number;
  tone: Tone;
  addressee: string | null;
}

export function hear(sim: Sim, raw: string, o: HearOptions): DeskResult {
  const s = sim.state;
  const utterance = parseUtterance(raw, {
    addressee: o.addressee,
    spillZone: s.spills.find((x) => !x.cleaned)?.zone ?? null,
    truckDock: ([2, 1, 3] as const).find((d) => truckAt(s, d)) ?? null,
    asks: openAsks(s).map((a) => ({ id: a.id, kind: a.kind, who: a.who })),
  });
  const { commands } = utterance;
  for (const c of commands) resolvePrice(s, c);

  const clashes = findConflicts(commands);
  const clashing = new Set(clashes.flat());
  const items = commands.map((c, i): DeskItem => {
    const p = Math.round(o.confidence * c.confidence * 100) / 100;
    if (!clashing.has(i)) return weigh(sim, c, o.tone, p);
    const pair = clashes.find((x) => x.includes(i)) as [number, number];
    return {
      id: nextId++,
      parsed: c,
      tone: o.tone,
      p,
      status: 'CONFLICT',
      outcome: null,
      bark: hesitate(c.addressee, i),
      reply: i === pair[0] ? conflictLine(c.addressee, commands[pair[0]], commands[pair[1]]) : '',
      choices: [{ label: SPEC[c.intent].label, slots: {} }],
    };
  });

  const promises: Commitment[] = [];
  for (const p of utterance.promises) {
    sim.submit({ intent: 'NOTE_COMMITMENT', slots: { staff: p.addressee, kind: p.kind, heard: p.heard, dueDay: dueDayFor(dayOf(s.tick), p.dueWeekday) }, addressee: p.addressee, tone: o.tone, confirmed: false, topic: null });
    const heard = s.commitments.find((c) => c.npc === p.addressee && c.kind === p.kind && c.status === 'PENDING');
    if (heard) promises.push(heard);
  }

  const who = utterance.addressee ?? 'dana';
  const nothing = items.length === 0 && promises.length === 0;
  return { utterance, items, promises, lost: nothing ? { who, line: lost(who, utterance.dropped.join(' ')) } : null };
}

/** "To $60" only becomes a multiplier once we know what it costs now. */
function resolvePrice(state: SimState, c: ParsedCommand): void {
  if (c.intent !== 'UPDATE_PRICE' || c.slots.dollars === undefined) return;
  const cents = Number(c.slots.dollars) * 100;
  delete c.slots.dollars;
  if (c.slots.sku) c.slots.multiplier = Math.round((cents / shelfPrice(state, c.slots.sku as Sku)) * 1000) / 1000;
}

export { promiseHeard };
