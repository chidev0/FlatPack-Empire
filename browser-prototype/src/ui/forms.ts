/** Paper. Whatever is on one of these, somebody will hold you to. */
import type { DeskItem } from '../commands/desk.ts';
import type { Ticket } from '../app/session.ts';
import { onHand } from '../sim/inventory.ts';
import { CONFIG } from '../sim/config.ts';
import { netOf, unitCost, wageBill, weeklyInterest } from '../sim/economy.ts';
import { floodCost, flooding, SLIP_COST } from '../sim/incidents.ts';
import { staffById } from '../sim/tasks.ts';
import { dayOf, formatClock, RUN_DAYS, weekdayName } from '../sim/time.ts';
import type { EndingId, SimState } from '../sim/types.ts';
import { bar, button, div, el, span, svg } from './dom.ts';
import { money, percent, plural, satisfaction } from './format.ts';
import type { Hud } from './hud.ts';
import { crown } from './icons.ts';
import { describe } from './radio.ts';

const SIGNATURE = 'M4 44c10-2 22-30 27-32 5-1-9 34-4 35 6 1 14-22 19-23 4 0-7 21-2 22 6 1 12-20 17-20 4 0-5 18 0 19 7 2 13-31 21-37 4-2-15 38-9 38 7 1 12-21 18-20 3 1-5 17 1 18 9 1 14-14 20-16 5-1-4 13 4 13 16 0 30-8 48-10';

const head = (kind: string, when: string): HTMLElement => div('head', crown(), el('small', '', kind, el('br'), when));
const row = (a: string, b: string, cls = ''): HTMLElement => el('tr', cls, el('td', '', a), el('td', '', b));

/** What signing will do, said plainly. */
function consequences(s: SimState, item: DeskItem): { title: string; body: string; rows: [string, string][]; sign: string; heavy: boolean } {
  const { intent, slots } = item.parsed;
  switch (intent) {
    case 'FIRE_STAFF': {
      const p = staffById(s, String(slots.staff));
      const n = p?.name ?? 'them';
      return {
        title: `Let ${n} go`,
        body: `${n} hands in the badge now. Everyone who knows ${n} will remember who signed this and on which day.`,
        rows: [['Position', p?.title ?? ''], ['Hours a day', `${p?.hours ?? 0}`], ['Saved per week', money((p?.wage ?? 0) * (p?.hours ?? 0) * 7)], ['Undo', 'None']],
        sign: 'Sign and dismiss',
        heavy: true,
      };
    }
    case 'ACCEPT_BUYOUT':
      return { title: 'Accept the Pallas offer', body: 'Half the debt disappears. Their logistics run your docks from tomorrow. The crew will hear it from someone else first.', rows: [['Debt now', money(s.money.debt)], ['Debt after', money(s.money.debt / 2)], ['Undo', 'None']], sign: 'Sign with Pallas', heavy: true };
    case 'OPEN_NIGHT_SHIFT':
      return {
        title: 'Open the night shift',
        body: 'At ten the ceiling lights go off and the showroom lamps stay on. The Shadow Catalog sells what the daytime store can’t. Pallas compliance knows the way here.',
        rows: [['Usual takings', `about ${money(CONFIG.night.salesMean)}`], ['Chance of a raid', percent(s.night.raidChance || 0.02)], ['Fine if raided', money(CONFIG.night.fine)], ['Undo', 'None']],
        sign: 'Sign it',
        heavy: false,
      };
    case 'SHADOW_SALE':
      return { title: 'Sell from the Shadow Catalog', body: 'Cash, no receipt, no returns. Every sale tonight makes a visit more likely.', rows: [['Taken tonight', money(s.night.salesTonight)], ['Chance of a raid', percent(s.night.raidChance)], ['Undo', 'None']], sign: 'Sign it over', heavy: false };
    default:
      return { title: describe(s, item.parsed), body: 'This can’t be taken back.', rows: [], sign: 'Sign', heavy: true };
  }
}

const ENDINGS: Record<EndingId, string> = { BANKRUPTCY: 'The lights go off', TRI_AXIS: 'All three', DOMINANT_COMMERCIAL: 'The machine', DOMINANT_PEOPLE: 'The crew', DOMINANT_QUALITY: 'The craft', HOLDOUT: 'Still open' };

export class Forms {
  readonly el = div('forms');
  private readonly hud: Hud;
  private sheet: { el: HTMLElement; ticket: Ticket | null; yes: () => void; no: () => void } | null = null;
  private slip: HTMLElement | null = null;
  private slipTimer = 0;
  /** The report has been opened, so there is no need to offer it. */
  private read = false;
  private busy = false;

  constructor(hud: Hud) {
    this.hud = hud;
    const { session } = hud;
    session.on('resolved', () => setTimeout(() => this.offerReport(), 1200));
    session.on('closed', () => this.daySheet());
    session.on('ended', () => this.ending());
    session.on('reset', () => {
      this.drop();
      this.unpin();
      this.read = false;
    });
  }

  get open(): boolean {
    return this.sheet !== null;
  }

  key(code: string): boolean {
    if (!this.sheet || this.busy) return true;
    if (code === 'Escape' || code === 'KeyN') this.sheet.no();
    else if (code === 'Enter' || code === 'NumpadEnter') this.sheet.yes();
    // Tab still walks through the buttons.
    return code !== 'Tab';
  }

  /** Enter means the safe thing on anything irreversible, and the obvious thing everywhere else. */
  private put(form: HTMLElement, yes: () => void, no: () => void, ticket: Ticket | null = null): void {
    this.drop();
    this.hud.game.input.unlock();
    this.hud.radio.close();
    const veil = div('veil', form);
    this.sheet = { el: veil, ticket, yes, no };
    this.el.appendChild(veil);
    this.hud.sound.ui('paper');
    form.querySelector<HTMLElement>(ticket ? 'button' : '.inkbtn:not(.ghost)')?.focus({ preventScroll: true });
  }
  private drop(): void {
    const s = this.sheet;
    this.sheet = null;
    this.busy = false;
    if (!s) return;
    s.el.classList.add('leaving');
    setTimeout(() => s.el.remove(), 180);
  }

  update(): void {
    const want = this.hud.session.signing;
    if (want && this.sheet?.ticket !== want) this.signature(want);
    else if (!want && this.sheet?.ticket && !this.busy) this.drop();
  }

  // ------------------------------------------------------------ R3

  private signature(ticket: Ticket): void {
    const { session, sound } = this.hud;
    const s = session.state;
    const c = consequences(s, ticket.items[0]);
    const line = div('line', el('small', '', `Store manager, ${weekdayName(dayOf(s.tick))}, Day ${dayOf(s.tick)}`), svg('svg', { viewBox: '0 0 190 60', width: 220 }, svg('path', { d: SIGNATURE, pathLength: 1 })));
    const yes = (): void => {
      if (this.busy) return;
      this.busy = true;
      line.classList.add('signed');
      sound.ui('stamp');
      setTimeout(() => {
        this.drop();
        session.signNow();
        this.hud.regrab();
      }, 820);
    };
    const no = (): void => {
      this.drop();
      session.drop(ticket);
      sound.ui('close');
      this.hud.regrab();
    };
    this.put(
      div(
        'paper form',
        head('Åsland Superstore', 'Form 7, irreversible decisions'),
        el('h2', '', c.title),
        el('p', '', c.body),
        el('table', '', ...c.rows.map(([a, b]) => row(a, b))),
        line,
        div('btns', button('inkbtn ghost', ['Don’t sign', span('key tiny', 'Esc')], no), button(`inkbtn${c.heavy ? ' red' : ''}`, [c.sign, span('key tiny', '↵')], yes)),
      ),
      yes,
      no,
      ticket,
    );
  }

  // ------------------------------------------------------------ after the water

  private offerReport(): void {
    const s = this.hud.session.state;
    if (this.slip || this.read || !s.flood?.resolvedAt || s.tick - s.flood.resolvedAt > 180) return;
    const read = (): void => {
      this.unpin();
      this.report();
    };
    this.slip = div('paper slip', el('b', '', 'Bay 1 is dry'), el('p', '', 'The incident report is on your desk.'), button('inkbtn', 'Read it', read), button('inkbtn ghost', 'Later', () => this.unpin()));
    this.el.appendChild(this.slip);
    this.hud.sound.ui('paper');
    // It stays readable from the Bay 1 rack.
    this.slipTimer = window.setTimeout(() => this.unpin(), 45_000);
  }
  private unpin(): void {
    clearTimeout(this.slipTimer);
    this.slip?.remove();
    this.slip = null;
  }

  report(): void {
    this.unpin();
    const { session } = this.hud;
    const s = session.state;
    const f = s.flood;
    if (!f) return;
    this.read = f.resolvedAt > 0;
    const cost = unitCost(s, 'BIRCH-PALLET');
    const left = onHand(s, 'BAY1_LOW', 'BIRCH-PALLET');
    const ran = (f.isolatedAt || f.resolvedAt || s.tick) - f.startedAt;
    const cause =
      f.slips > 0
        ? 'Somebody slipped before the bay was cleared. That comes first, whatever the birch is worth.'
        : f.snags > 0 && f.soaked > 0
          ? `The desk stopped the trolley ${plural(f.snags, 'time')}. While it waited, the water climbed.`
          : f.soaked > 0
            ? `The water ran for ${plural(ran, 'minute')} before anyone shut the valve.`
            : 'Nothing. Write that down somewhere.';
    const promises = s.commitments.filter((c) => c.madeAt >= f.startedAt && c.status !== 'DISMISSED' && c.status !== 'LAPSED');
    const clean = f.soaked === 0 && f.slips === 0;
    const again = (layout: 'aisle' | 'tucked') => () => {
      this.drop();
      session.load('bay1-flood', layout);
      this.hud.regrab();
    };
    const no = (): void => {
      this.drop();
      this.hud.regrab();
    };
    const total = floodCost(s);
    this.put(
      div(
        'paper form wide',
        head('Incident report', `Bay 1, Day ${dayOf(f.startedAt)}, ${formatClock(f.startedAt)} to ${formatClock(f.resolvedAt || s.tick)}`),
        el('h2', '', clean ? 'Water in Bay 1. Nothing lost.' : `Water in Bay 1. It cost ${money(total)}.`),
        div(`stamp${clean ? ' ok' : ''}`, clean ? 'Dry' : flooding(s) ? 'Open' : 'Closed'),
        el(
          'table',
          '',
          row('Birch on the lower racks when it started', plural(f.palletsAtStart, 'pallet')),
          row('Lifted out dry', `${f.lifted}`),
          f.soldDuring > 0 && row('Sold off the rack meanwhile', `${f.soldDuring}`),
          left > 0 && row('Still down there, dry', `${left}`),
          row('Soaked and written off', f.soaked > 0 ? `${f.soaked}, ${money(f.soaked * cost)}` : '0'),
          row('Shoppers turned away', `${f.turnedAway}`),
          row('Margin that walked out with them', money(f.lostMargin)),
          row('Slips', f.slips > 0 ? `${f.slips}, ${money(f.slips * SLIP_COST)}` : '0'),
          row('Trolley stopped at the desk', plural(f.snags, 'time')),
          row('Water running for', plural(ran, 'minute')),
        ),
        el('p', '', el('b', '', 'First thing that went wrong. '), cause),
        promises.length > 0 && el('p', '', el('b', '', 'Promises made. '), promises.map((c) => `${staffById(s, c.npc)?.name}: ${c.heard} (${c.status.toLowerCase()})`).join('; ')),
        div('btns', button('inkbtn ghost', 'Replay, desk tucked in', again('tucked')), button('inkbtn ghost', 'Replay, desk in the aisle', again('aisle')), button('inkbtn', 'Back to work', no)),
      ),
      no,
      no,
    );
  }

  // ------------------------------------------------------------ end of the day

  private daySheet(): void {
    const { session } = this.hud;
    const s = session.state;
    if (s.ending) return;
    this.unpin();
    const day = dayOf(s.tick);
    const t = s.money.today;
    const wages = wageBill(s);
    const fixed = CONFIG.finance.fixedPerDay + s.money.incidentals;
    const interest = day % 7 === 0 ? weeklyInterest(s.money.debt) : 0;
    const net = netOf({ ...t, wages, fixed, interest });
    const inside = s.shoppers.filter((x) => x.state !== 'outside').length;
    const due = s.commitments.filter((c) => c.status === 'CONFIRMED').sort((a, b) => a.dueDay - b.dueDay);
    const no = (): void => {
      this.drop();
      this.hud.regrab();
    };
    const skip = (): void => {
      no();
      session.skipToOpening();
    };
    const night = button('inkbtn ghost', 'Open the night shift', () => {
      this.drop();
      session.order('OPEN_NIGHT_SHIFT', {}, 'kovacs');
    });
    night.disabled = s.night.open;
    this.put(
      div(
        'paper form',
        head('End of day', `${weekdayName(day)}, Day ${day} of ${RUN_DAYS}`),
        el('h2', '', net >= 0 ? `${money(net)} better off` : `${money(-net)} worse off`),
        el(
          'table',
          '',
          row('Visitors, and how many bought', `${s.day.visitors}, ${s.day.buyers}`),
          row('Sales', money(t.revenue)),
          row('What the goods cost', `−${money(t.cogs)}`),
          row('Wages', `−${money(wages)}`),
          row('Rent, power, repairs', `−${money(fixed)}`),
          interest > 0 && row('Interest on the debt', `−${money(interest)}`),
          row('In the bank after tonight', money(s.money.cash - wages - fixed - interest), 'sum'),
        ),
        el('p', '', `Satisfaction ${percent(satisfaction(s))}. ${s.day.lostSales > 0 ? `${money(s.day.lostSales)} left the store because something wasn’t there, or cost too much.` : 'Nobody left empty-handed who wanted something.'}`),
        inside > 0 && el('p', '', `${plural(inside, 'person is', 'people are')} still finding the way out. What they buy isn’t in here yet.`),
        due.length > 0 && el('p', '', el('b', '', 'You owe. '), due.map((c) => `${staffById(s, c.npc)?.name}: ${c.heard}, by ${weekdayName(c.dueDay)}`).join('; ')),
        div('btns', night, button('inkbtn', ['Lock up, skip to 08:00', span('key tiny', '↵')], skip)),
      ),
      skip,
      no,
    );
  }

  private ending(): void {
    const { session } = this.hud;
    const e = session.state.ending;
    if (!e) return;
    const axis = (label: string, v: number, tone: string): HTMLElement => {
      const g = bar(tone);
      g.set(v);
      return el('tr', '', el('td', '', label), el('td', '', g.el, percent(v)));
    };
    const again = (): void => {
      this.drop();
      session.load(session.scenario, session.layout);
      this.hud.regrab();
    };
    this.put(
      div('paper form ending', head('Åsland Superstore', `Day ${e.day}`), el('h2', '', ENDINGS[e.id]), el('p', '', e.reason), el('table', '', axis('Trade', e.reputation.commercial, 'amber'), axis('Crew', e.reputation.people, 'teal'), axis('Quality', e.reputation.quality, ''), row(e.debtPaid ? 'Left after the debt' : 'In the bank', money(e.cash), 'sum')), div('btns', button('inkbtn', 'Start again', again))),
      again,
      () => undefined,
    );
  }
}

