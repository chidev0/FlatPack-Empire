/** The tablet's apps. Same store, read slowly. */
import { PERSONA_LABEL } from '../npc/margo.ts';
import { CATALOG, SKUS } from '../sim/catalog.ts';
import { CONFIG } from '../sim/config.ts';
import { openTension, targetTension } from '../sim/director.ts';
import { netOf, raidProbability, shelfPrice, wageBill, weeklyInterest } from '../sim/economy.ts';
import { fillRatio, reserveUnits, shelfUnits } from '../sim/inventory.ts';
import { incoming, nextTruckFor } from '../sim/logistics.ts';
import { staffById, zoneForSku } from '../sim/tasks.ts';
import { actOf, dayOf, formatClock, RUN_DAYS, weekdayName } from '../sim/time.ts';
import type { Commitment, PlayerVector, SimState } from '../sim/types.ts';
import { add, bar, button, div, el, fill, flag, span, text } from './dom.ts';
import { type CardView, cardFor, dockCard, staffDoing } from './card.ts';
import { columns, lean, line, type Point, SERIES } from './charts.ts';
import { cap, money, percent, plural, short } from './format.ts';
import type { Hud } from './hud.ts';
import { icon, type IconName } from './icons.ts';
import { face, moodClass, moodIcon } from './kit.ts';

export type PageId = 'staff' | 'logistics' | 'money' | 'director' | 'night';

interface Page {
  el: HTMLElement;
  update(s: SimState): void;
}

const TITLES: Record<PageId, string> = { staff: 'Staff & memory', logistics: 'Logistics', money: 'Finances & debt', director: 'Director & MARGO', night: 'Night shift' };

// ---------------------------------------------------------------- the dock

export class Dock {
  readonly el: HTMLElement;
  private readonly tabs = new Map<PageId, { el: HTMLElement; n: HTMLElement }>();
  private readonly hud: Hud;
  constructor(hud: Hud) {
    this.hud = hud;
    const tab = (name: IconName, label: string, key: string, go: () => void): HTMLElement => button('tab', [icon(name, 'l'), span('', label), key && span('key tiny', key)], go);
    const page = (id: PageId, name: IconName, label: string, key = ''): HTMLElement => {
      const n = span('n hide');
      const node = tab(name, label, key, () => (hud.pages.at === id ? hud.pages.close() : hud.pages.open(id)));
      node.appendChild(n);
      this.tabs.set(id, { el: node, n });
      return node;
    };
    this.el = div(
      'glass dock',
      tab('eye', 'Floor', 'Tab', () => hud.flip()),
      page('staff', 'people', 'Staff & memory'),
      page('logistics', 'truck', 'Logistics'),
      page('money', 'ledger', 'Finances', 'M'),
      page('director', 'spark', 'Director & MARGO'),
      page('night', 'moon', 'Night shift'),
      tab('compass', 'Orders', 'R', () => {
        hud.key('KeyR');
        hud.keyUp('KeyR');
      }),
    );
  }
  update(s: SimState): void {
    const counts: Record<PageId, number> = {
      staff: s.commitments.filter((c) => c.status === 'PENDING' || c.status === 'CONFIRMED').length,
      logistics: s.trucks.filter((t) => t.status === 'DOCKED').length,
      money: s.money.negativeDays,
      director: s.spine.offer === 'open' ? 1 : 0,
      night: s.night.planned || s.night.open ? 1 : 0,
    };
    for (const [id, t] of this.tabs) {
      flag(t.el, 'on', this.hud.pages.at === id);
      flag(t.n, 'hide', counts[id] === 0);
      text(t.n, counts[id]);
    }
  }
}

// ---------------------------------------------------------------- staff and memory

const STATUS: Record<Commitment['status'], [string, string]> = {
  PENDING: ['Waiting for you', 'warnc'],
  CONFIRMED: ['On the board', ''],
  KEPT: ['Kept', 'ok'],
  BROKEN: ['Broken', 'no'],
  DISMISSED: ['Not a promise', 'dimmed'],
  LAPSED: ['Never answered', 'dimmed'],
};

function staffPage(hud: Hud): Page {
  let who = 'dana';
  let view: CardView | null = null;
  const list = div('roster');
  const slot = div('grow person');
  const board = div('paper board');
  const rows = new Map<string, { el: HTMLElement; doing: HTMLElement; mood: HTMLElement; shown: string }>();
  const pick = (id: string): void => {
    who = id;
    view?.el.remove();
    view = cardFor(hud, { kind: 'staff', id });
    if (view) slot.replaceChildren(view.el);
    hud.recalled = null;
  };
  let made: SimState | null = null;
  let pinned = '';
  return {
    el: div('page staffpage', list, slot, board),
    update: (s) => {
      if (made !== s) {
        made = s;
        rows.clear();
        fill(list);
        for (const p of s.staff.filter((x) => x.named)) {
          const [doing, m] = [span('cut'), span('feel')];
          const node = button('member', [face(p.id, p.name, 'm'), span('what', el('b', '', p.name), doing), m], () => pick(p.id));
          rows.set(p.id, { el: node, doing, mood: m, shown: '' });
          list.appendChild(node);
        }
        pick(who);
      }
      for (const [id, r] of rows) {
        const p = staffById(s, id);
        if (!p) continue;
        text(r.doing, staffDoing(s, p));
        flag(r.el, 'on', id === who);
        flag(r.el, 'off', !p.onDuty);
        const look = moodIcon(p.morale);
        if (look !== r.shown) {
          r.shown = look;
          r.mood.className = `feel ${moodClass(p.morale)}`;
          r.mood.replaceChildren(icon(look));
        }
      }
      view?.update(s);
      const all = [...s.commitments].reverse();
      const key = all.map((c) => c.id + c.status).join();
      if (key !== pinned || board.childElementCount === 0) {
        pinned = key;
        fill(
          board,
          el('h3', '', 'What you promised'),
          el('p', '', 'Only things you confirmed count. They come due whether you remember them or not.'),
          ...(all.length === 0
            ? [el('p', 'none', 'Nothing on the board.')]
            : all.slice(0, 6).map((c) => div(`vow ${STATUS[c.status][1]}`, el('b', '', staffById(s, c.npc)?.name ?? c.npc), span('', cap(c.heard)), el('small', '', c.status === 'CONFIRMED' ? `Due ${weekdayName(c.dueDay)}, Day ${c.dueDay}` : STATUS[c.status][0])))),
        );
      }
    },
  };
}

// ---------------------------------------------------------------- logistics

function logisticsPage(hud: Hud): Page {
  const { session } = hud;
  const docks = ([1, 2, 3] as const).map((id) => dockCard(hud, id, true));
  const body = el('tbody');
  const rows = SKUS.map((sku) => {
    const c = CATALOG[sku];
    const gauge = bar();
    const cells = Array.from({ length: 5 }, () => el('td', 'num'));
    const shelf = el('td', '', gauge.el);
    const go = el(
      'td',
      'go',
      sku === 'BISTRO-PLATE' ? null : button('mini', icon('box', 's'), () => session.order('RESTOCK', { zone: zoneForSku(sku) }), `Restock ${sku} from reserve`),
      button('mini', icon('truck', 's'), () => session.order('REORDER_STOCK', { sku, pallets: 4 }), `Reorder 4 pallets of ${sku}`),
    );
    body.appendChild(el('tr', '', el('td', '', el('b', '', sku), el('small', '', c.name)), shelf, ...cells, go));
    return { sku, gauge, cells };
  });
  const tier = el('p', 'dim');
  const bigger = hud.act('up', 'Book the bigger truck', () => session.order('UPGRADE_TRUCK'), { intent: 'UPGRADE_TRUCK', note: `${CONFIG.logistics.tiers[2].capacity} pallets, half the breakage, ${money(CONFIG.logistics.tierTwoCost)}` });
  return {
    el: div(
      'page logi',
      div('berths', ...docks.map((d) => d.el)),
      div('grow', el('h4', '', 'Stock'), el('table', 'stock', el('thead', '', el('tr', '', ...['Product', 'Shelf', 'On shelf', 'Reserve', 'On order', 'Sold today', 'Price', ''].map((h) => el('th', '', h)))), body), div('under', tier, bigger)),
    ),
    update: (s) => {
      docks.forEach((d) => d.update(s));
      for (const r of rows) {
        const share = fillRatio(s, r.sku);
        r.gauge.set(share);
        flag(r.gauge.el, 'red', share < 0.16);
        flag(r.gauge.el, 'amber', share >= 0.16 && share < 0.4);
        const values = [`${shelfUnits(s, r.sku)}`, `${reserveUnits(s, r.sku)}`, `${incoming(s, r.sku)}`, `${s.day.unitsBySku[r.sku]}`, money(shelfPrice(s, r.sku))];
        values.forEach((v, i) => text(r.cells[i], v));
      }
      flag(bigger, 'hide', s.truckTier !== 1);
      const t = CONFIG.logistics.tiers[s.truckTier];
      const next = ([1, 2, 3] as const).map((d) => nextTruckFor(s, d) ?? null).filter((x) => x !== null).sort((a, b) => a.arrivesAt - b.arrivesAt)[0];
      text(tier, `Last pallet on is first pallet off. The truck carries ${t.capacity}, and ${t.damageChance}% arrive damaged. ${next ? `Next one ${formatClock(next.arrivesAt)} at Dock ${next.dock}.` : 'No more today.'} ${s.damages.units['BIRCH-PALLET'] > 0 ? `${plural(s.damages.units['BIRCH-PALLET'], 'ruined birch pallet')} in Returns & Damages.` : ''}`);
    },
  };
}

// ---------------------------------------------------------------- money

function moneyPage(hud: Hud): Page {
  const { session } = hud;
  const book = el('table', 'book');
  const charts = div('charts');
  const [need, left, per] = [el('b'), el('b'), span()];
  const runway = bar('amber');
  const prices = el('tbody');
  const rows = SKUS.map((sku) => {
    const [price, sold] = [el('td', 'num'), el('td', 'num')];
    const change = (m: number) => () => session.order('UPDATE_PRICE', { sku, multiplier: m });
    prices.appendChild(el('tr', '', el('td', '', el('b', '', sku)), price, sold, el('td', 'go', button('mini', '−10%', change(0.9), `Cut ${sku} by 10%`), button('mini', '+10%', change(1.1), `Raise ${sku} by 10%`))));
    return { sku, price, sold };
  });
  let bookKey = '';
  let chartKey = '';
  return {
    el: div(
      'page cash',
      div('col', el('h4', '', 'Today'), book, div('debt', el('h4', '', 'Debt clock'), div('two', div('', need, span('', 'still to find')), div('', left, span('', 'until it is due'))), runway.el, per)),
      charts,
      div('col', el('h4', '', 'Prices'), el('table', 'stock', el('thead', '', el('tr', '', ...['Product', 'Price', 'Sales today', ''].map((h) => el('th', '', h)))), prices)),
    ),
    update: (s) => {
      const day = dayOf(s.tick);
      const t = s.money.today;
      const wages = wageBill(s);
      const fixed = CONFIG.finance.fixedPerDay + s.money.incidentals;
      const interest = day % 7 === 0 ? weeklyInterest(s.money.debt) : 0;
      const net = netOf({ ...t, wages, fixed, interest });
      const lines: [string, string, string][] = [
        ['Sales', money(t.revenue), ''],
        ['Goods sold, at cost', `−${money(t.cogs)}`, ''],
        ['Wages, booked tonight', `−${money(wages)}`, ''],
        ['Rent, power, repairs', `−${money(fixed)}`, ''],
        ...(interest > 0 ? [['Interest, Sundays', `−${money(interest)}`, ''] as [string, string, string]] : []),
        ...(t.night !== 0 ? [['Night shift', money(t.night), ''] as [string, string, string]] : []),
        ['If the doors shut now', money(net), 'sum'],
        ['In the bank', money(s.money.cash), ''],
      ];
      const k = lines.map((l) => l[1]).join();
      if (k !== bookKey) {
        bookKey = k;
        fill(book, ...lines.map(([a, b, c]) => el('tr', c, el('td', '', a), el('td', 'num', b))));
      }
      const short1 = Math.max(0, s.money.debt - s.money.cash);
      const days = Math.max(0, RUN_DAYS - day);
      text(need, money(short1));
      text(left, plural(days, 'day'));
      runway.set(Math.min(1, s.money.cash / Math.max(1, s.money.debt)));
      const h = s.money.history.slice(-7);
      const pace = h.length ? h.reduce((a, d) => a + netOf(d), 0) / h.length : 0;
      text(per, s.money.debt <= 0 ? 'Paid off.' : short1 === 0 ? 'Covered, if nothing goes wrong.' : `That takes ${money(short1 / Math.max(1, days))} a day. Last week averaged ${money(pace)}.`);
      for (const r of rows) {
        text(r.price, money(shelfPrice(s, r.sku)));
        text(r.sold, money(s.day.salesBySku[r.sku]));
      }
      const c = `${day}|${Math.round(t.revenue / 500_00)}|${innerWidth}`;
      if (c !== chartKey && !charts.matches(':hover')) {
        chartKey = c;
        const past: Point[] = s.money.history.slice(-13).map((d) => ({ label: `${d.day}`, long: `Day ${d.day}, ${weekdayName(d.day)}`, value: d.revenue }));
        const bank: Point[] = s.money.history.slice(-13).map((d) => ({ label: `${d.day}`, long: `Day ${d.day}, at closing`, value: d.closing }));
        const now: Point = { label: `${day}`, long: `Day ${day}, so far`, value: t.revenue, partial: true };
        fill(charts, columns('Sales per day', [...past, now], short, 27, 11.5), line('Cash in the bank', [...bank, { label: `${day}`, long: `Day ${day}, now`, value: s.money.cash }], short, 27, 11.5, { mark: s.money.debt > 0 ? { name: 'Debt', value: s.money.debt } : undefined }));
      }
    },
  };
}

// ---------------------------------------------------------------- the director

const EVENT: Record<string, string> = { QUIET: 'Let them breathe', RUSH: 'Coach party', SPILL: 'Something spilled', SCANNER_FAULT: 'Scanner fault', SICK_CALL: 'Someone went home sick', TEMPERS: 'Raised voices', DRONES: 'Pallas drones', PALLAS_MARKDOWN: 'Pallas cut prices', BAY_FLOOD: 'Pipe over Bay 1', GOOD_PRESS: 'Good press', CLAIM_AUDIT: 'Consumer board' };
const AXES: [keyof PlayerVector, string, string][] = [
  ['priceAggression', 'Holds prices', 'Cuts prices'],
  ['wageGenerosity', 'Tight with pay', 'Generous'],
  ['qualityStandard', 'Good enough', 'Do it properly'],
  ['riskTolerance', 'Careful', 'Takes chances'],
  ['automationBias', 'People', 'Machines'],
  ['staffEmpathy', 'Shop first', 'Crew first'],
];
const PERSONA: Record<SimState['margo'], string> = {
  GLITCHED: 'Stale readings, corrected out loud. She is missing files she can’t name.',
  CORPORATE: 'Polished. Always finds the asset worth saving, and it is never a person.',
  CREW_PATCHED: 'Rewired by the people who work here. Counts them before the pallets.',
};

function directorPage(hud: Hud): Page {
  const { session } = hud;
  const [now, aim] = [el('b'), el('b')];
  const plan = div('');
  const log = div('log');
  const voice = el('b');
  const about = el('p');
  const leans = AXES.map(([k, a, b]) => ({ k, ...lean(a, b) }));
  const choices = div('log');
  const story = div('story');
  let planKey = '';
  let logKey = '';
  let decKey = '';
  let storyKey = '';
  return {
    el: div(
      'page direct',
      div('col', el('h4', '', 'The Director'), div('two', div('', now, span('', 'tension now')), div('', aim, span('', 'aiming for today'))), plan, el('h4', '', 'What it rolled'), log),
      div('col', el('h4', '', 'MARGO'), div('persona', voice, about), el('h4', '', 'How you tend to decide'), div('leans', ...leans.map((l) => l.el)), el('p', 'dim', 'She drifts toward whatever you keep choosing. Checked once a day.')),
      div('col', el('h4', '', 'Lately, you'), choices, el('h4', '', 'The story so far'), story),
    ),
    update: (s) => {
      const day = dayOf(s.tick);
      const level = Math.round(Math.max(s.director.tension, openTension(s)));
      text(now, level);
      text(aim, Math.round(targetTension(day)));
      const pk = `${day}|${innerWidth}`;
      if (pk !== planKey) {
        planKey = pk;
        const first = Math.max(1, Math.min(RUN_DAYS - 13, day - 5));
        const pts = Array.from({ length: 14 }, (_, i): Point => ({ label: `${first + i}`, long: `Day ${first + i}${first + i === day ? ', today' : ''}, planned`, value: Math.round(targetTension(first + i)) }));
        fill(plan, line('Planned pressure, by day', pts, (v) => `${Math.round(v)}`, 22, 8.5, { color: SERIES.tension, mark: { name: 'Now', value: level } }));
      }
      const rolls = s.director.log.slice(-7).reverse();
      const lk = rolls.map((r) => r.tick).join();
      if (lk !== logKey || log.childElementCount === 0) {
        logKey = lk;
        fill(log, ...(rolls.length === 0 ? [el('p', 'dim', 'Nothing yet today. It rolls on the hour, 9 to 9.')] : rolls.map((r) => div('entry', el('time', '', formatClock(r.tick)), span('grow', EVENT[r.event] ?? r.event), span('dim num', `${r.roll} likely`)))));
      }
      text(voice, PERSONA_LABEL[s.margo]);
      text(about, PERSONA[s.margo]);
      leans.forEach((l) => l.set(s.player[l.k]));
      const recent = s.decisions.slice(-7).reverse();
      const dk = `${s.decisions.length}|${recent[0]?.tick}`;
      if (dk !== decKey || choices.childElementCount === 0) {
        decKey = dk;
        fill(choices, ...(recent.length === 0 ? [el('p', 'dim', 'You haven’t decided anything yet.')] : recent.map((d) => div('entry', el('time', '', formatClock(d.tick)), span('grow', d.kind)))));
      }
      const sk = `${s.spine.offer}|${s.spine.walkoutRisk}|${Object.keys(s.spine.fired).join()}|${day}`;
      if (sk !== storyKey) {
        storyKey = sk;
        const f = s.spine.fired;
        fill(
          story,
          el('p', '', `Act ${'I'.repeat(actOf(day))}. ${['Can you get the store running again?', 'What are you willing to trade to keep it?', 'Whose store is it when this is over?'][actOf(day) - 1]}`),
          f.MARGO_FRAGMENT_1 !== undefined && el('p', 'dim', `Day ${f.MARGO_FRAGMENT_1}: MARGO recovered a file.`),
          f.THE_OFFER !== undefined && el('p', 'dim', `Day ${f.THE_OFFER}: Pallas offered half the debt${s.spine.offer === 'refused' ? '. You said no.' : s.spine.offer === 'accepted' ? '. You signed.' : ', and is waiting.'}`),
          f.SUPPLIER_SQUEEZE !== undefined && el('p', 'dim', `Day ${f.SUPPLIER_SQUEEZE}: birch got dearer for ten days.`),
          f.STAFF_CONFRONTATION !== undefined && el('p', 'dim', `Day ${f.STAFF_CONFRONTATION}: Dana called a meeting.`),
        );
        if (s.spine.offer === 'open') add(story, div('acts', hud.act('close', 'Refuse Pallas', () => session.order('REFUSE_BUYOUT'), { intent: 'REFUSE_BUYOUT' }), hud.act('sign', 'Accept the offer', () => session.order('ACCEPT_BUYOUT'), { intent: 'ACCEPT_BUYOUT' })));
      }
    },
  };
}

// ---------------------------------------------------------------- the night shift

const SHADOW: [string, string, IconName][] = [
  ['Unregistered service drone', 'Pre-Pallas firmware. Still answers to a whistle.', 'drone'],
  ['Birch, off the manifest', 'Real trees. Don’t ask which ones.', 'box'],
  ['Repair parts', 'For things people were told to replace.', 'wrench'],
  ['Paper books', 'By weight. No titles listed.', 'book'],
];

function nightPage(hud: Hud): Page {
  const { session } = hud;
  const [state, chance, take] = [el('b', 'state'), el('b'), el('b')];
  const heat = bar('violet');
  const acts = div('acts');
  const note = el('p', 'dim');
  let made = '';
  return {
    el: div(
      'page nightly',
      div('col', el('h4', '', 'Tonight'), state, el('p', '', 'After ten the ceiling goes dark and the showroom lamps stay on. The Shadow Catalog sells what the daytime store can’t.'), acts, note),
      div('col', el('h4', '', 'Risk'), div('two', div('', chance, span('', 'chance of a raid')), div('', take, span('', 'taken tonight'))), div('rowline', span('dim', 'Heat'), heat.el), el('p', 'dim', `Heat fades a fifth each night. A raid costs ${money(CONFIG.night.fine)} and hands Pallas leverage.`)),
      div('col', el('h4', '', 'Under the counter'), ...SHADOW.map(([a, b, i]) => div('odd', icon(i), div('', el('b', '', a), span('dim', b))))),
    ),
    update: (s) => {
      const n = s.night;
      text(state, n.open ? 'Open' : n.planned ? 'Opens at 22:00' : 'Closed');
      const risk = n.open ? n.raidChance : raidProbability(n.heat + CONFIG.night.salesMean / CONFIG.night.heatScale);
      text(chance, percent(risk));
      text(take, money(n.salesTonight));
      heat.set(n.heat / (CONFIG.night.heatThreshold * 1.3));
      const key = `${n.open}|${n.planned}`;
      if (key !== made) {
        made = key;
        fill(acts, n.open ? hud.act('coin', 'Sell a lot, cash', () => session.order('SHADOW_SALE', {}, 'kovacs'), { intent: 'SHADOW_SALE' }) : hud.act('moon', n.planned ? 'Planned for tonight' : 'Open the night shift', () => session.order('OPEN_NIGHT_SHIFT', {}, 'kovacs'), { intent: 'OPEN_NIGHT_SHIFT' }));
        if (n.planned) (acts.firstElementChild as HTMLButtonElement).disabled = true;
      }
      text(note, n.nights === 0 ? 'You have never opened at night.' : `${plural(n.nights, 'night')} so far, ${plural(n.raids, 'raid')}.`);
    },
  };
}

// ---------------------------------------------------------------- the frame around them

export class Pages {
  readonly el: HTMLElement;
  at: PageId | null = null;
  private readonly body = div('body');
  private readonly title = el('h2');
  private readonly made = new Map<PageId, Page>();
  private readonly hud: Hud;
  constructor(hud: Hud) {
    this.hud = hud;
    this.el = div('glass sheet hide', el('header', '', this.title, button('square', icon('close'), () => this.close(), 'Close (Esc)')), this.body);
    hud.session.on('reset', () => this.made.clear());
  }
  open(id: PageId): void {
    const page = this.made.get(id) ?? { staff: staffPage, logistics: logisticsPage, money: moneyPage, director: directorPage, night: nightPage }[id](this.hud);
    this.made.set(id, page);
    this.at = id;
    text(this.title, TITLES[id]);
    this.body.replaceChildren(page.el);
    flag(this.el, 'hide', false);
    page.update(this.hud.session.state);
    this.hud.sound.ui('open');
  }
  close(): void {
    if (!this.at) return;
    this.at = null;
    flag(this.el, 'hide', true);
    this.hud.sound.ui('close');
  }
  update(s: SimState): void {
    if (!this.at) return;
    if (this.hud.game.rig.mode === 'floor') this.close();
    else this.made.get(this.at)?.update(s);
  }
}
