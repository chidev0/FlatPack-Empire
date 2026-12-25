/**
 * One shift, from walking in to walking out: the running simulation, the real
 * clock behind it, and everything that is being said, asked or signed.
 * Knows nothing about pixels. The interface and the sound desk listen to it.
 */
import { answer, type DeskItem, doIt, hear, issue, sign } from '../commands/desk.ts';
import type { Outcome } from '../commands/dispatch.ts';
import type { Intent, Tone } from '../commands/types.ts';
import { type MargoLine, margoLine, stillTrue } from '../npc/margo.ts';
import { pendingPromise, worstGrudge } from '../npc/memory.ts';
import { type Choice, praised, promiseDropped, promiseHeard, promiseMeant, reassured, smallTalk } from '../npc/voice.ts';
import { createScenario } from '../scenarios/index.ts';
import type { LayoutId } from '../sim/display.ts';
import type { Sim } from '../sim/engine.ts';
import { staffById } from '../sim/tasks.ts';
import { CLOSE_AT, minuteOfDay, OPEN_AT } from '../sim/time.ts';
import type { Commitment, FeedEntry, ScenarioId, SimState } from '../sim/types.ts';

/** Real seconds per in-game minute at normal speed (spec section 2). */
export const TICK_SECONDS = 0.75;
export const UNDO_SECONDS = 5;
/** In-game minutes a radio line waits for a gap before it stops being news. */
const OLD_NEWS = 25;
export type Speed = 1 | 2 | 4;

export interface Caption {
  id: number;
  who: string;
  name: string;
  text: string;
  kind: 'bark' | 'reply' | 'radio' | 'refusal';
  seconds: number;
  until: number;
  tick: number;
}

/** An order on its way: shown until it is done, answered, signed or forgotten. */
export interface Ticket {
  id: number;
  items: DeskItem[];
  born: number;
  until: number;
  undone: boolean;
}

export interface UndoOffer {
  seq: number;
  label: string;
  until: number;
  ticket: number;
}

export interface Notes {
  reset: undefined;
  tick: undefined;
  caption: Caption;
  feed: FeedEntry;
  ticket: Ticket;
  promise: Commitment;
  margo: MargoLine;
  undone: string;
  signed: DeskItem;
  hands: Outcome;
  closed: undefined;
  resolved: undefined;
  ended: undefined;
}
type Listener<K extends keyof Notes> = (note: Notes[K]) => void;

let serial = 0;

export class Session {
  sim: Sim;
  scenario: ScenarioId = 'bay1-flood';
  layout: LayoutId = 'aisle';
  speed: Speed = 1;
  paused = false;
  /** Racing through the hours when nobody is in. */
  skipping = false;
  /** Real seconds since the page opened; keeps running while the store is paused. */
  now = 0;
  /** How far into the current minute we are, for drawing movement between ticks. */
  alpha = 1;
  confidence = 0.96;
  tone: Tone = 'firm';
  tickets: Ticket[] = [];
  /** Whoever is speaking right now. */
  speaking: Caption | null = null;
  /** The form on the desk, waiting for a signature. */
  signing: Ticket | null = null;
  undo: UndoOffer | null = null;
  margo: MargoLine = { key: '', tone: 'calm', text: '' };
  /** Nobody talks over the silence after Dana says something that costs her. */
  quietUntil = 0;
  private queue: Caption[] = [];
  private debt = 0;
  private lastFeed = 0;
  private lastSpeech = 0;
  private margoAt = 0;
  private told = { closedDay: -1, resolved: false, ended: false };
  private readonly listeners = new Map<keyof Notes, Set<Listener<never>>>();

  constructor(scenario: ScenarioId, layout: LayoutId) {
    this.scenario = scenario;
    this.layout = layout;
    this.sim = createScenario(scenario, { layout });
    this.open();
  }

  get state(): SimState {
    return this.sim.state;
  }

  on<K extends keyof Notes>(kind: K, f: Listener<K>): void {
    const set = this.listeners.get(kind) ?? new Set();
    set.add(f as Listener<never>);
    this.listeners.set(kind, set);
  }
  private tell<K extends keyof Notes>(kind: K, note: Notes[K]): void {
    for (const f of this.listeners.get(kind) ?? []) (f as Listener<K>)(note);
  }

  // ------------------------------------------------------------ starting over

  /** The same seed every time, so only what you do differently makes a difference. */
  load(scenario: ScenarioId, layout: LayoutId = this.layout): void {
    this.scenario = scenario;
    this.layout = layout;
    this.sim = createScenario(scenario, { layout });
    this.open();
    this.tell('reset', undefined);
  }

  private open(): void {
    const s = this.state;
    this.tickets = [];
    this.queue = [];
    this.speaking = this.signing = this.undo = null;
    this.debt = 0;
    this.alpha = 1;
    this.paused = this.skipping = false;
    this.speed = 1;
    this.quietUntil = 0;
    this.margo = margoLine(s);
    this.margoAt = this.now;
    this.lastFeed = s.ids.feed;
    // Anything said in the last minutes before you walked in is still in the air.
    const fresh = s.speech.filter((x) => x.tick >= s.startTick - 2);
    this.lastSpeech = fresh.length > 0 ? fresh[0].id - 1 : s.ids.speech;
    this.told = { closedDay: -1, resolved: s.flood === null, ended: false };
  }

  // ------------------------------------------------------------ time

  advance(dt: number): void {
    this.now += dt;
    const s = this.state;
    if (s.status === 'RUNNING') {
      if (this.skipping) {
        for (let i = 0; i < 7 && this.skipping; i++) {
          this.sim.tick();
          this.listen();
          if (minuteOfDay(s.tick) === OPEN_AT || s.ending) this.skipping = false;
        }
        this.alpha = 1;
        this.debt = 0;
      } else if (!this.paused) {
        this.debt += dt * this.speed;
        // A tab that was asleep catches up a little, not a whole day.
        this.debt = Math.min(this.debt, TICK_SECONDS * 6);
        while (this.debt >= TICK_SECONDS) {
          this.debt -= TICK_SECONDS;
          this.sim.tick();
          this.listen();
        }
        this.alpha = this.debt / TICK_SECONDS;
      }
    }
    if (this.lastSpeech < s.ids.speech) this.listen();
    this.talk();
    this.tidy();
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
    this.paused = false;
  }
  togglePause(): void {
    this.paused = !this.paused;
  }
  skipToOpening(): void {
    if (this.closedNow) this.skipping = true;
  }
  /** Outside trading hours, and nobody is running a night shift. The last people still find their own way out. */
  get closedNow(): boolean {
    const m = minuteOfDay(this.state.tick);
    return m < OPEN_AT || (m >= CLOSE_AT && !this.state.night.open);
  }

  /** Pass on whatever the store has said since last time. */
  private listen(): void {
    const s = this.state;
    for (const f of s.feed) if (f.id > this.lastFeed) this.tell('feed', f);
    this.lastFeed = s.ids.feed;
    for (const x of s.speech) if (x.id > this.lastSpeech) this.utter(x.who, x.text, x.kind);
    this.lastSpeech = s.ids.speech;
    this.tell('tick', undefined);

    const day = Math.floor(s.tick / 1440);
    if (minuteOfDay(s.tick) >= CLOSE_AT && this.told.closedDay !== day) {
      this.told.closedDay = day;
      this.tell('closed', undefined);
    }
    if (!this.told.resolved && s.flood?.resolvedAt) {
      this.told.resolved = true;
      this.tell('resolved', undefined);
    }
    if (!this.told.ended && s.ending) {
      this.told.ended = true;
      this.tell('ended', undefined);
    }
  }

  // ------------------------------------------------------------ voices

  /** Puts a line in the air. Lines wait their turn; first words of an answer jump the queue. */
  utter(who: string, text: string, kind: Caption['kind'], urgent = false): void {
    if (!text) return;
    const words = text.split(/\s+/).length;
    const seconds = kind === 'bark' ? 0.75 : Math.min(7, 1.5 + words * 0.27);
    const line: Caption = { id: ++serial, who, name: staffById(this.state, who)?.name ?? who, text, kind, seconds, until: 0, tick: this.state.tick };
    if (urgent) {
      this.queue.unshift(line);
      if (this.speaking && this.speaking.kind !== 'refusal') this.speaking.until = this.now;
    } else this.queue.push(line);
    if (this.queue.length > 7) this.queue.splice(0, this.queue.length - 7);
  }

  private talk(): void {
    const s = this.state;
    if (this.speaking && this.now >= this.speaking.until) {
      const { who, kind, text } = this.speaking;
      this.speaking = null;
      if (who === 'dana' && (kind === 'refusal' || /Day \d+|days ago/.test(text))) this.quietUntil = this.now + 2.4;
    }
    if (!this.speaking && this.now >= this.quietUntil) {
      this.queue = this.queue.filter((q) => q.kind !== 'radio' || s.tick - q.tick < OLD_NEWS);
      const next = this.queue.shift();
      if (next) {
        next.until = this.now + next.seconds;
        this.speaking = next;
        this.tell('caption', next);
      }
    }
    // MARGO notices things quickly and small talk slowly, and never talks over people.
    const line = margoLine(s);
    if (line.key === this.margo.key) this.margo.text = line.text;
    // She waits for a gap in the talk, unless what she last said has stopped being true.
    else if ((!stillTrue(this.margo.key, s) && this.now - this.margoAt > 1.5) || (!this.speaking && this.queue.length === 0 && this.now > this.quietUntil + 0.6 && this.now - this.margoAt > (line.tone === 'calm' ? 9 : 2.5))) {
      this.margo = line;
      this.margoAt = this.now;
      this.tell('margo', line);
    }
  }

  get someoneIsTalking(): boolean {
    return this.speaking !== null || this.now < this.quietUntil;
  }

  // ------------------------------------------------------------ orders

  /** Typed or spoken. */
  say(raw: string, addressee: string | null): void {
    if (!raw.trim() || this.state.status === 'ENDED') return;
    const r = hear(this.sim, raw, { confidence: this.confidence, tone: this.tone, addressee });
    const clash = r.items.filter((i) => i.status === 'CONFLICT');
    if (clash.length > 0) this.file(clash);
    const heard = new Set<string>();
    for (const item of r.items) {
      if (item.status === 'CONFLICT') continue;
      this.file([item]);
      if (item.bark && !heard.has(item.parsed.addressee)) {
        heard.add(item.parsed.addressee);
        this.utter(item.parsed.addressee, item.bark, 'bark', heard.size === 1);
      }
    }
    for (const item of r.items) if (item.reply) this.utter(item.parsed.addressee, item.reply, item.status === 'REFUSED' ? 'refusal' : 'reply');
    for (const p of r.promises) {
      this.utter(p.npc, promiseHeard(p.npc), 'reply', true);
      this.tell('promise', p);
    }
    if (r.lost) this.utter(r.lost.who, r.lost.line, 'reply', true);
    this.listen();
  }

  /** Buttons and the radial: same orders, no guessing. */
  order(intent: Intent, slots: Record<string, unknown> = {}, addressee?: string): DeskItem {
    const item = issue(this.sim, intent, slots, addressee, this.tone);
    this.heard(item);
    return item;
  }

  private heard(item: DeskItem): void {
    const who = item.parsed.addressee;
    this.file([item]);
    if (item.bark) this.utter(who, item.bark, 'bark', true);
    // A reply that only repeats the blocked reason is already on the ticket.
    if (item.reply && item.status !== 'PENDING_R3_CONFIRMATION') this.utter(who, item.reply, item.status === 'REFUSED' ? 'refusal' : 'reply');
    this.listen();
  }

  private file(items: DeskItem[]): void {
    const [first] = items;
    if (first.status === 'TALK') return;
    // A signature waits for ever. A question gets asked once, and then people use their own heads.
    const patience = first.status === 'PENDING_R3_CONFIRMATION' ? Infinity : first.status === 'ASKING' || first.status === 'CONFLICT' ? 45 : first.status === 'REFUSED' ? 10 : 7.5;
    const ticket: Ticket = { id: ++serial, items, born: this.now, until: this.now + patience, undone: false };
    this.tickets.push(ticket);
    if (this.tickets.length > 5) this.tickets.splice(0, this.tickets.length - 5);
    if (first.outcome?.undo) this.undo = { seq: first.outcome.undo.seq, label: first.outcome.undo.label, until: this.now + UNDO_SECONDS, ticket: ticket.id };
    if (first.status === 'PENDING_R3_CONFIRMATION') this.signing = ticket;
    this.tell('ticket', ticket);
  }

  /** The player picked one of the answers on offer. */
  choose(ticket: Ticket, item: DeskItem, choice: Choice): void {
    this.drop(ticket);
    this.heard(answer(this.sim, item, choice));
  }
  drop(ticket: Ticket): void {
    this.tickets = this.tickets.filter((t) => t !== ticket);
    if (this.signing === ticket) this.signing = null;
  }

  /** The signature. Nothing irreversible happens anywhere else. */
  signNow(): void {
    const ticket = this.signing;
    if (!ticket) return;
    this.drop(ticket);
    const item = sign(this.sim, ticket.items[0]);
    this.heard(item);
    this.tell('signed', item);
  }

  takeBack(): void {
    const u = this.undo;
    if (!u || this.now > u.until) return;
    this.undo = null;
    const r = issue(this.sim, 'UNDO', { seq: u.seq });
    const ticket = this.tickets.find((t) => t.id === u.ticket);
    if (ticket) {
      ticket.undone = true;
      ticket.until = this.now + 2.2;
    }
    this.tell('undone', r.outcome?.text ?? `Taken back: ${u.label}`);
    this.listen();
  }

  // ------------------------------------------------------------ people

  /** Walk up and talk. Returns the memory they drew on, if any. */
  chat(who: string, kind: 'SMALL_TALK' | 'PRAISE' | 'REASSURE'): number | null {
    issue(this.sim, kind, {}, who);
    if (kind === 'SMALL_TALK') {
      const { line, used } = smallTalk(this.state, who);
      this.utter(who, line, 'reply', true);
      return used?.fact.id ?? null;
    }
    this.utter(who, kind === 'PRAISE' ? praised(who) : reassured(who), 'reply', true);
    return null;
  }

  get promise(): Commitment | null {
    return pendingPromise(this.state);
  }
  meanIt(p: Commitment): void {
    issue(this.sim, 'CONFIRM_COMMITMENT', { id: p.id }, p.npc);
    this.utter(p.npc, promiseMeant(p.npc, p.dueDay), 'reply', true);
    this.listen();
  }
  neverMind(p: Commitment): void {
    issue(this.sim, 'DISMISS_COMMITMENT', { id: p.id }, p.npc);
    this.utter(p.npc, promiseDropped(p.npc), 'reply', true);
  }

  /** Something you do yourself, standing in front of it. */
  hands(intent: 'LEND_HAND' | 'HELP_SHOPPER', slots: Record<string, unknown>): Outcome {
    const outcome = doIt(this.sim, intent, slots);
    this.tell('hands', outcome);
    this.listen();
    return outcome;
  }

  private tidy(): void {
    if (this.undo && this.now > this.undo.until) this.undo = null;
    if (this.tickets.some((t) => t.until <= this.now)) this.tickets = this.tickets.filter((t) => t.until > this.now);
  }

  /** Is someone holding something against you that they would say out loud? */
  hasSomethingToSay(who: string): boolean {
    const g = worstGrudge(this.state, who);
    return g !== null && g.salience > 0.6;
  }
}
