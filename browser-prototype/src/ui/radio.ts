/** Everything said on the air: captions, orders and what became of them, promises, and MARGO. */
import type { Caption, Ticket } from '../app/session.ts';
import { UNDO_SECONDS } from '../app/session.ts';
import type { DeskItem } from '../commands/desk.ts';
import { SPEC, threshold } from '../commands/gate.ts';
import type { ParsedCommand } from '../commands/types.ts';
import { PERSONA_LABEL } from '../npc/margo.ts';
import type { Sku } from '../sim/catalog.ts';
import { ZONES, type ZoneId } from '../sim/layout.ts';
import { flooding } from '../sim/incidents.ts';
import { staffById } from '../sim/tasks.ts';
import { dayOf, weekdayName } from '../sim/time.ts';
import type { Commitment, SimState } from '../sim/types.ts';
import { add, button, css, div, el, fill, flag, List, span, text } from './dom.ts';
import type { Hud } from './hud.ts';
import { icon } from './icons.ts';
import { face } from './kit.ts';

export const HERO = 'Kovacs, abandon Bay 1, move birch to upper racks! Dana, slash SHELF-70s by 20%… tell them it’s eco-treated';
export const PROMISE = 'Dana, I will restore your hours by Friday';

/** An order in the words it will be remembered by. */
export function describe(s: SimState, c: ParsedCommand): string {
  const v = c.slots;
  const zone = v.zone ? ZONES[v.zone as ZoneId].label : 'somewhere';
  const who = v.staff ? (staffById(s, String(v.staff))?.name ?? String(v.staff)) : 'somebody';
  const sku = (v.sku as Sku | undefined) ?? c.topic ?? 'something';
  switch (c.intent) {
    case 'EVACUATE_ZONE':
      return `Clear ${zone}`;
    case 'REOPEN_ZONE':
      return `Reopen ${zone}`;
    case 'MOVE_INVENTORY':
      return `Move ${v.category ?? 'stock'} to the ${v.target === 'lower_racks' ? 'lower' : 'upper'} racks`;
    case 'RESTOCK':
      return `Restock ${zone}`;
    case 'CLEAN_ZONE':
      return `Clean ${zone}`;
    case 'ASSIGN_STAFF':
      return `Send ${who} to ${zone}`;
    case 'OPEN_LANE':
      return `Open Checkout ${v.lane ?? '?'}`;
    case 'CLOSE_LANE':
      return `Close Checkout ${v.lane ?? '?'}`;
    case 'PRIORITIZE_UNLOAD':
      return `All hands to Dock ${v.dock ?? '?'}`;
    case 'SET_DOCK':
      return `${v.open ? 'Open' : 'Shut'} Dock ${v.dock ?? '?'}`;
    case 'MOVE_DISPLAY':
      return 'Move the feature desk';
    case 'RETRACT_CLAIM':
      return `Stop saying that about ${sku}`;
    case 'UPDATE_PRICE': {
      const m = Number(v.multiplier);
      return `${sku} ${Number.isFinite(m) ? `${m < 1 ? '−' : '+'}${Math.abs(Math.round((m - 1) * 100))}%` : 'price'}`;
    }
    case 'INSTRUCT_CLAIM':
      return `Tell shoppers it’s “${v.claim ?? '…'}”`;
    case 'ORDER_OVERTIME':
      return `${who} stays ${v.hours ?? '?'} hours late`;
    case 'SET_HOURS':
      return `${who} to ${v.hours ?? '?'} hours a day`;
    case 'GIVE_BONUS':
      return `$${v.amount ?? '?'} bonus for ${who}`;
    case 'GIVE_RAISE':
      return `${v.percent ?? '?'}% raise for ${who}`;
    case 'REORDER_STOCK':
      return `Reorder ${v.pallets ?? '?'} pallets of ${sku}`;
    case 'UPGRADE_TRUCK':
      return 'Book the bigger truck';
    case 'AUTOMATE_LANE':
      return `Automate Checkout ${v.lane ?? '?'}`;
    case 'REFUSE_BUYOUT':
      return 'Refuse the Pallas offer';
    case 'ACCEPT_BUYOUT':
      return 'Accept the Pallas offer';
    case 'FIRE_STAFF':
      return `Let ${who} go`;
    case 'OPEN_NIGHT_SHIFT':
      return 'Open the night shift';
    case 'SHADOW_SALE':
      return 'Sell a lot from the Shadow Catalog';
    default:
      return SPEC[c.intent].label;
  }
}

const whoIs = (s: SimState, id: string): string => staffById(s, id)?.name ?? id;

interface Row {
  el: HTMLElement;
  left: HTMLElement | null;
}

export class Radio {
  readonly el: HTMLElement;
  readonly margo: HTMLElement;
  open = false;
  private readonly hud: Hud;
  private readonly air = div('air');
  private readonly note = div('');
  private readonly tickets: List<Ticket, Row>;
  private readonly chips = div('chips');
  private readonly bar: HTMLElement;
  private readonly field: HTMLInputElement;
  private readonly to = button('chip to', '', () => this.address(null), 'Say it to everyone instead');
  private readonly sureness = el('b', 'num');
  private readonly slider: HTMLInputElement;
  private readonly tones: Record<'calm' | 'firm', HTMLButtonElement>;
  private readonly mic: HTMLButtonElement;
  private readonly margoText = span();
  private readonly margoRest = span();
  private readonly margoWho = el('small');
  private said: { caption: Caption; el: HTMLElement; shown: HTMLElement; rest: HTMLElement } | null = null;
  private pledge: Commitment | null = null;
  private history: string[] = [];
  private back = 0;
  private toWhom: string | null = null;
  private chipKey = '';
  private used = new Set<string>();
  private typed = { text: '', at: 0 };
  private listening: { stop(): void } | null = null;
  private consent = false;

  constructor(hud: Hud) {
    this.hud = hud;
    const { session, sound } = hud;
    const host = div('tickets');
    this.tickets = new List(host, (t) => `${t.id}${t.undone ? 'u' : ''}`, (t) => this.ticket(t), () => undefined);

    this.field = el('input');
    this.field.type = 'text';
    this.field.placeholder = 'Kovacs, clear Bay 1 and get the birch off the floor';
    this.field.autocomplete = 'off';
    this.field.spellcheck = false;
    this.field.setAttribute('aria-label', 'Give an order');
    this.field.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.send();
      else if (e.key === 'Escape') this.close();
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        this.back = Math.max(0, Math.min(this.history.length, this.back + (e.key === 'ArrowUp' ? 1 : -1)));
        this.field.value = this.back === 0 ? '' : this.history[this.history.length - this.back];
        e.preventDefault();
      }
    });
    this.slider = el('input');
    Object.assign(this.slider, { type: 'range', min: '0.3', max: '1', step: '0.01', value: String(session.confidence) });
    this.slider.setAttribute('aria-label', 'How clearly the radio hears you');
    this.slider.addEventListener('input', () => {
      session.confidence = Number(this.slider.value);
      this.showSureness();
    });
    this.slider.addEventListener('keydown', (e) => e.stopPropagation());
    const rail = div('rail', this.slider);
    for (const t of [threshold('R1'), threshold('R2')]) {
      const tick = el('i');
      tick.style.left = `calc(0.47rem + ${((t - 0.3) / 0.7) * 100}% - ${(((t - 0.3) / 0.7) * 0.94).toFixed(2)}rem)`;
      tick.title = t < 0.6 ? 'Above this, undoable orders go straight through' : 'Above this, costly orders go straight through';
      rail.appendChild(tick);
    }
    const tone = (t: 'calm' | 'firm'): HTMLButtonElement =>
      button('', t === 'calm' ? 'Calm' : 'Firm', () => {
        session.tone = t;
        sound.ui('tick');
        this.showSureness();
      });
    this.tones = { calm: tone('calm'), firm: tone('firm') };
    this.mic = button('square', icon('mic'), () => this.listen(), 'Speak (needs a browser with speech recognition)');
    this.bar = div(
      'glass say closed',
      button('closed-only', [span('key fill', '/'), 'Radio the crew', icon('radio', 's')], () => this.show()),
      div('row open-only', this.to, this.field, this.mic, button('square', icon('send'), () => this.send(), 'Send (Enter)')),
      div('row more open-only', div('dial', span('', 'Signal'), rail, this.sureness), div('duo', this.tones.calm, this.tones.firm)),
    );
    this.to.classList.add('hide');
    this.el = div('radio', this.air, this.note, host, this.chips, this.bar);
    this.margo = div('glass margo', div('tag', icon('spark', 's'), 'MARGO', this.margoWho), el('p', '', this.margoText, this.margoRest));
    this.margoRest.style.opacity = '0';
    this.showSureness();

    session.on('caption', (c) => this.speak(c));
    session.on('reset', () => {
      this.used.clear();
      this.chipKey = '';
      this.address(null);
      this.air.replaceChildren();
      this.said = null;
    });
  }

  // ------------------------------------------------------------ the bar

  show(prefill = ''): void {
    this.open = true;
    this.hud.game.input.unlock();
    flag(this.bar, 'closed', false);
    this.field.value = prefill;
    this.back = 0;
    const { selected } = this.hud.game;
    this.address(selected?.kind === 'staff' ? selected.id : this.toWhom);
    this.field.focus();
    this.hud.sound.ui('open');
  }
  close(): void {
    if (!this.open) return;
    this.open = false;
    flag(this.bar, 'closed', true);
    this.field.blur();
    this.listening?.stop();
    this.hud.regrab();
  }
  address(id: string | null): void {
    this.toWhom = id;
    flag(this.to, 'hide', id === null);
    if (id) fill(this.to, `To ${whoIs(this.hud.session.state, id)}`, icon('close'));
  }
  private showSureness(): void {
    const { confidence, tone } = this.hud.session;
    text(this.sureness, `${Math.round(confidence * 100)}%`);
    flag(this.tones.calm, 'on', tone === 'calm');
    flag(this.tones.firm, 'on', tone === 'firm');
  }
  send(): void {
    const words = this.field.value.trim();
    if (!words) {
      this.close();
      return;
    }
    this.history.push(words);
    this.field.value = '';
    this.hud.sound.ui('send');
    const to = this.toWhom;
    this.close();
    this.hud.session.say(words, to);
  }

  /** Types it out where you can read it, then sends it. */
  recite(words: string): void {
    this.show();
    this.address(null);
    const start = performance.now();
    const step = (t: number): void => {
      if (!this.open) return;
      const n = Math.min(words.length, Math.floor((t - start) / 6.5));
      this.field.value = words.slice(0, n);
      this.field.scrollLeft = 1e5;
      if (n < words.length) requestAnimationFrame(step);
      else setTimeout(() => this.open && this.send(), 260);
    };
    requestAnimationFrame(step);
  }

  /** Browser speech recognition. The transcript and its confidence land in the same box as typing would. */
  private listen(): void {
    if (this.listening) {
      this.listening.stop();
      return;
    }
    type Heard = { results: { [i: number]: { [j: number]: { transcript: string; confidence: number }; isFinal: boolean }; length: number } };
    interface Recognizer {
      lang: string;
      interimResults: boolean;
      start(): void;
      stop(): void;
      onresult: ((e: Heard) => void) | null;
      onend: (() => void) | null;
      onerror: ((e: { error: string }) => void) | null;
    }
    const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
    const Kind = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Kind) {
      this.hud.toast('This browser can’t listen. Typing works the same.', 'mic');
      return;
    }
    if (!this.consent) {
      this.consent = true;
      this.hud.toast('Voice goes through your browser’s speech service. Press the mic again if that’s fine.', 'mic', 5);
      return;
    }
    const r = new Kind();
    r.lang = 'en-US';
    r.interimResults = true;
    let sent = false;
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      this.field.value = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript).join(' ');
      if (!last.isFinal) return;
      if (last[0].confidence > 0) {
        this.hud.session.confidence = Math.max(0.3, Math.min(1, last[0].confidence));
        this.slider.value = String(this.hud.session.confidence);
        this.showSureness();
      }
      sent = true;
      this.send();
    };
    r.onerror = (e) => this.hud.toast(e.error === 'not-allowed' ? 'The microphone is blocked for this page.' : 'Nothing came through.', 'mic');
    r.onend = () => {
      this.listening = null;
      flag(this.mic, 'live', false);
      if (!sent && this.open) this.field.focus();
    };
    try {
      r.start();
      this.listening = r;
      flag(this.mic, 'live', true);
    } catch {
      this.hud.toast('The microphone is busy.', 'mic');
    }
  }

  // ------------------------------------------------------------ captions

  private speak(c: Caption): void {
    const shown = span();
    const rest = span();
    rest.style.opacity = '0';
    const node = div(
      `glass said by-${c.kind}`,
      face(c.who, c.name, 'm'),
      div('', div('name', c.name, c.kind === 'radio' && icon('radio')), el('p', '', shown, rest)),
    );
    this.air.replaceChildren(node);
    this.said = { caption: c, el: node, shown, rest };
  }

  // ------------------------------------------------------------ tickets

  private ticket(t: Ticket): Row {
    const { session, sound } = this.hud;
    const s = session.state;
    const [first] = t.items;
    const c = first.parsed;
    const who = whoIs(s, c.addressee);
    const kind = { EXECUTED: 'ok', ASKING: 'ask', CONFLICT: 'ask', PENDING_R3_CONFIRMATION: 'ask', REFUSED: 'no', BLOCKED: 'stop', TALK: 'ok' }[first.status];
    const sign = { ok: 'check', ask: 'help', no: 'close', stop: 'minus' }[kind] as 'check' | 'help' | 'close' | 'minus';
    const title = first.status === 'CONFLICT' ? `Two orders, one ${c.slots.zone ? ZONES[c.slots.zone as ZoneId].label : 'target'}` : describe(s, c);
    const need = threshold(c.reversibility);
    const line =
      first.status === 'ASKING'
        ? `“${first.reply}”${c.missing.length === 0 ? `  Heard ${Math.round(first.p * 100)}%, needs over ${Math.round(need * 100)}%` : ''}`
        : first.status === 'CONFLICT'
          ? `“${first.reply}”`
          : first.status === 'REFUSED'
            ? `“${first.reply}”`
            : first.status === 'PENDING_R3_CONFIRMATION'
              ? 'Can’t be undone. Waiting for your signature.'
              : t.undone
                ? 'Taken back'
                : (first.outcome?.text ?? '');
    const node = div(`glass ticket ${kind}${t.undone ? ' undone' : ''}`, div('state', icon(sign)), div('what', el('b', '', c.reversibility === 'R3' ? title : `${who}: ${title}`), span('', line)));
    let left: HTMLElement | null = null;
    if (first.status === 'EXECUTED' && first.outcome?.undo && !t.undone) {
      left = span('left-over');
      const b = button('back', [icon('undo', 's'), 'Undo', span('key tiny', 'Z'), left], () => {
        session.takeBack();
        sound.ui('undo');
      });
      node.appendChild(b);
    }
    if (first.status === 'PENDING_R3_CONFIRMATION') node.appendChild(button('answer', 'Open the form', () => (session.signing = t)));
    if (kind === 'ask' && first.status !== 'PENDING_R3_CONFIRMATION') {
      const pick = (item: DeskItem, i: number): void => {
        sound.ui('good');
        session.choose(t, item, item.choices[i]);
        this.hud.regrab();
      };
      const options: HTMLElement[] = [];
      for (const item of t.items) item.choices.forEach((choice, i) => options.push(button('answer', choice.label, () => pick(item, i))));
      options.push(button('answer soft', 'Never mind', () => {
        session.drop(t);
        this.hud.regrab();
      }));
      node.appendChild(div('answers', ...options));
    }
    return { el: node, left };
  }

  // ------------------------------------------------------------ promises

  private promise(p: Commitment | null): void {
    if (p === this.pledge) return;
    this.pledge = p;
    this.note.replaceChildren();
    if (!p) return;
    const { session, sound } = this.hud;
    const name = whoIs(session.state, p.npc);
    const [yes, no] = [
      button('inkbtn', ['Confirm', span('key tiny', 'Y')], () => this.settle(true)),
      button('inkbtn ghost', ['Not what I meant', span('key tiny', 'N')], () => this.settle(false)),
    ];
    add(this.note, div('paper note', face(p.npc, name), div('', el('h4', '', `${name} heard: ${p.heard}`), el('p', '', `Confirm and it goes on the board, due ${weekdayName(p.dueDay)}, Day ${p.dueDay}. Breaking it will cost you.`)), div('btns', yes, no)));
    sound.ui('paper');
    this.hud.game.input.unlock();
  }
  settle(yes: boolean): boolean {
    const p = this.hud.session.promise;
    if (!p) return false;
    if (yes) this.hud.session.meanIt(p);
    else this.hud.session.neverMind(p);
    this.hud.sound.ui(yes ? 'stamp' : 'close');
    this.promise(null);
    this.hud.regrab();
    return true;
  }

  // ------------------------------------------------------------ one-click lines

  private suggestions(s: SimState): void {
    const out: { id: string; label: string; icon: 'bolt' | 'handshake' | 'moon' | 'queue'; words: string }[] = [];
    if (s.scenario === 'bay1-flood' && dayOf(s.tick) === 54) {
      if (flooding(s) && !this.used.has('hero')) out.push({ id: 'hero', label: 'Run hero utterance', icon: 'bolt', words: HERO });
      const dana = staffById(s, 'dana');
      const settled = s.commitments.some((c) => c.npc === 'dana' && c.status !== 'DISMISSED' && c.status !== 'LAPSED');
      if (dana && dana.hours < dana.baseHours && !settled) out.push({ id: 'promise', label: 'Promise Dana her hours back', icon: 'handshake', words: PROMISE });
    }
    const key = out.map((c) => c.id).join();
    if (key === this.chipKey) return;
    this.chipKey = key;
    fill(
      this.chips,
      ...out.map((c) => {
        const b = button('chip', [icon(c.icon), c.label], () => {
          this.used.add(c.id);
          this.recite(c.words);
        });
        b.title = `“${c.words}”`;
        return b;
      }),
    );
  }

  // ------------------------------------------------------------ MARGO

  private spark(dt: number): void {
    const { margo } = this.hud.session;
    if (margo.text !== this.typed.text) {
      // Numbers ticking over inside a line don't deserve a retype.
      const fresh = margo.text.replace(/\d+/g, '#') !== this.typed.text.replace(/\d+/g, '#');
      this.typed = { text: margo.text, at: fresh ? 0 : 1e3 };
    }
    this.typed.at += dt;
    const { state } = this.hud.session;
    this.margo.dataset.voice = state.margo;
    text(this.margoWho, PERSONA_LABEL[state.margo]);
    flag(this.margo, 'alert', margo.tone === 'alert');
    flag(this.margo, 'hide', margo.text === '' || this.hud.game.placing !== null);
    const n = Math.floor(this.typed.at * 46);
    text(this.margoRest, margo.text.slice(n));
    if (n >= margo.text.length) {
      text(this.margoText, margo.text);
      return;
    }
    const noise = state.margo === 'GLITCHED' && Math.random() < 0.22 ? '▚▞▟▙#=/'[Math.floor(Math.random() * 7)] : '';
    text(this.margoText, margo.text.slice(0, n) + noise);
  }

  // ------------------------------------------------------------ frames

  update(s: SimState): void {
    this.promise(this.hud.session.promise);
    this.suggestions(s);
  }

  frame(dt: number): void {
    const { session } = this.hud;
    this.tickets.render(session.tickets);
    for (const t of session.tickets) {
      const row = this.tickets.rows.get(`${t.id}${t.undone ? 'u' : ''}`);
      if (!row?.left) continue;
      const u = session.undo;
      const left = u && u.ticket === t.id ? (u.until - session.now) / UNDO_SECONDS : 0;
      if (left <= 0) {
        row.left.parentElement?.remove();
        row.left = null;
      } else css(row.left, 'transform', `scale(${left.toFixed(3)}, 1)`);
    }
    const line = this.said;
    if (line) {
      const { caption } = line;
      const age = session.now - (caption.until - caption.seconds);
      const n = Math.ceil(age * Math.max(34, caption.text.length / (caption.seconds * 0.62)));
      text(line.shown, caption.text.slice(0, n));
      text(line.rest, caption.text.slice(n));
      const over = session.now - caption.until;
      flag(line.el, 'quiet', over > 0.4);
      if (over > Math.max(0.5, session.quietUntil - caption.until)) {
        line.el.classList.add('leaving');
        const gone = line.el;
        setTimeout(() => gone.remove(), 190);
        this.said = null;
      }
    }
    this.spark(dt);
  }
}
