/** The card for whoever or whatever you are dealing with. */
import type { Target } from '../app/targets.ts';
import { contextFor } from '../npc/voice.ts';
import { recall, worstGrudge } from '../npc/memory.ts';
import { CATALOG, type Sku } from '../sim/catalog.ts';
import { CONFIG } from '../sim/config.ts';
import { checkPlacement, LAYOUTS } from '../sim/display.ts';
import { shelfPrice } from '../sim/economy.ts';
import { CIRCUIT_NAME, couldHelp } from '../sim/hands.ts';
import { flooding } from '../sim/incidents.ts';
import { incoming, nextTruckFor, truckAt } from '../sim/logistics.ts';
import { fillRatio, reserveUnits, shelfUnits } from '../sim/inventory.ts';
import { LANE_COUNT, ZONES, type ZoneId } from '../sim/layout.ts';
import { SELF_SERVICE, shopperById, waitWords } from '../sim/checkout.ts';
import { shoppersIn } from '../sim/shoppers.ts';
import { skuForZone, staffById, taskById, zoneForSku } from '../sim/tasks.ts';
import { dayOf, formatClock } from '../sim/time.ts';
import type { Fact, MissReason, Shopper, SimState, Staff, Want } from '../sim/types.ts';
import { add, bar, button, div, el, fill, flag, span, text } from './dom.ts';
import { cap, money, percent } from './format.ts';
import type { Hud } from './hud.ts';
import { icon, type IconName } from './icons.ts';
import { face, meter, mood } from './kit.ts';

export interface CardView {
  el: HTMLElement;
  /** False once the thing it describes is gone. */
  update(s: SimState): boolean;
}

const PRODUCT: Record<Sku, string> = {
  'SHELF-70': 'cube shelf',
  'DESK-120': 'desk',
  'SOFA-300': 'sofa',
  'WARD-210': 'wardrobe',
  'MIRR-80': 'mirror',
  'LAMP-40': 'task lamp',
  'BIRCH-PALLET': 'birch pallet',
  'BISTRO-PLATE': 'hot plate',
  'CUP-06': 'set of six cups',
};
const an = (w: string): string => `${/^[aeiou]/.test(w) ? 'an' : 'a'} ${w}`;
const NEED_ICON: Partial<Record<Sku, IconName>> = { 'DESK-120': 'desk', 'BISTRO-PLATE': 'coffee', 'LAMP-40': 'bolt' };
const MISSED: Record<MissReason, string> = { stockout: 'sold out', price: 'too dear', closed: 'aisle shut', queue: 'gave up waiting' };

const needs = (s: Shopper): { icon: IconName; label: string; note: string; cls: string }[] => {
  const rows = s.wants.map((w: Want) => ({
    icon: (w.got ? 'check' : (NEED_ICON[w.sku] ?? 'box')) as IconName,
    label: w.sku === 'BISTRO-PLATE' ? 'Something hot' : `${w.got ? 'Got' : 'Find'} ${an(PRODUCT[w.sku])}`,
    note: w.got ? '' : w.missed ? MISSED[w.missed] : '',
    cls: w.got ? 'got' : w.missed ? 'miss' : '',
  }));
  if (s.kind === 'returner') rows.push({ icon: 'swap', label: 'Return something', note: '', cls: s.state === 'leaving' ? 'got' : '' });
  if (s.kind === 'guest') rows.push({ icon: 'moon', label: 'Something not in the catalog', note: '', cls: '' });
  if (s.cart.length > 0) rows.push({ icon: 'cart', label: 'Checkout', note: s.state === 'queued' || s.state === 'toQueue' ? `in line at ${s.lane}` : s.state === 'paying' ? `paying at ${s.lane}` : '', cls: s.state === 'leaving' ? 'got' : '' });
  return rows.slice(0, 5);
};

const DOING: Record<Shopper['state'], string> = {
  riding: 'On the way here', arriving: 'Just arrived', waiting: 'Waiting for the doors', walking: 'Looking around', fetching: 'Getting a trolley', looking: 'Looking', picking: 'At the shelves',
  inLine: 'In the lunch line', ordering: 'Ordering food', eating: 'Having lunch', toQueue: 'Heading for the tills', queued: 'In line', paying: 'Paying', atReturns: 'At the returns desk', lost: 'Lost',
  leaving: 'On the way out', outside: 'Walking to the car park', loading: 'Loading the car', cartBack: 'Taking the trolley back', seated: 'Off home',
};

export function staffDoing(s: SimState, p: Staff): string {
  if (p.leftOnDay) return `Left on Day ${p.leftOnDay}`;
  if (!p.onDuty) return 'Off shift';
  if (p.lane) return `On Checkout ${p.lane}`;
  const t = p.task ? taskById(s, p.task) : undefined;
  if (t) return t.title;
  if (p.clockingOff) return 'Clocking off';
  return { stand: 'On the floor', walk: 'On the move', work: 'Working', scan: 'Counting stock', serve: 'Serving', drive: 'Driving', haul: 'Hauling', usher: 'Showing people out', judge: 'Judging the gap' }[p.act];
}

const close = (hud: Hud): HTMLElement => button('close', icon('close', 's'), () => hud.game.select(null), 'Close (Esc)');

function shopperCard(hud: Hud, id: number): CardView {
  const name = el('b');
  const state = el('h4');
  const m = mood();
  const list = div('needs');
  const thought = el('p', 'thought');
  const acts = div('acts three');
  const help = el('section', 'acts-wrap', acts);
  const note = el('p', 'dim');
  const hands = (how: 'show' | 'sorry' | 'coffee') => () => {
    const r = hud.session.hands('HELP_SHOPPER', { shopper: id, how });
    hud.toast(r.text, r.status === 'done' ? 'hand' : 'close');
  };
  add(acts, hud.act('compass', 'Show them', hands('show')), hud.act('heart', 'Apologise', hands('sorry')), hud.act('coffee', 'Coffee', hands('coffee')));
  let shown = '';
  return {
    el: div('glass card', el('section', 'who', div('grow', state, name)), el('section', '', el('h4', '', 'Mood'), m.el), el('section', '', el('h4', '', 'Needs'), list), el('section', '', el('h4', '', 'Thought'), thought), help, close(hud)),
    update: (s) => {
      const x = shopperById(s, id);
      if (!x || x.state === 'seated') return false;
      text(name, x.name);
      text(state, `${x.kind === 'guest' ? 'Night guest' : 'Customer'} · ${DOING[x.state]}`);
      m.set(x.mood);
      text(thought, `“${x.thought}”`);
      const rows = needs(x);
      const key = rows.map((r) => r.label + r.note + r.cls).join('|');
      if (key !== shown) {
        shown = key;
        fill(list, ...rows.map((r) => div(`need ${r.cls}`, icon(r.icon), r.label, r.note && span('', r.note))));
      }
      const can = couldHelp(x);
      flag(acts, 'hide', !can);
      if (!can && !note.isConnected) help.appendChild(note);
      text(note, x.helped ? 'You stopped for them already.' : can ? '' : 'Doing fine without you.');
      return true;
    },
  };
}

/** Top five memories by salience, age and how much they have to do with right now. */
function memories(s: SimState, id: string): { fact: Fact; score: number }[] {
  return recall(s.facts, id, contextFor(s, id), dayOf(s.tick));
}

export function memoryList(): { el: HTMLElement; update: (s: SimState, id: string, used: number | null) => void } {
  const host = div('facts');
  let shown = '';
  return {
    el: host,
    update: (s, id, used) => {
      const rows = memories(s, id);
      const key = `${id}|${rows.map((r) => `${r.fact.id}:${r.score.toFixed(2)}`).join()}|${used}`;
      if (key === shown) return;
      shown = key;
      const best = Math.max(0.05, ...rows.map((r) => r.score));
      fill(
        host,
        ...(rows.length === 0
          ? [el('p', 'dim', 'Nothing about you yet.')]
          : rows.map((r) => {
              const g = bar(r.fact.valence < -0.2 ? 'orange' : r.fact.valence > 0.2 ? '' : 'teal');
              g.set(r.score / best);
              const row = div(`fact${r.fact.valence < -0.2 ? ' sore' : r.fact.valence > 0.2 ? ' fond' : ''}${used === r.fact.id ? ' used' : ''}`, el('time', '', `Day ${r.fact.day}`), span('', r.fact.text), g.el);
              row.title = `Weight ${r.score.toFixed(2)}: how strongly it was felt, how long ago, and how much it has to do with now`;
              return row;
            })),
      );
    },
  };
}

function staffCard(hud: Hud, id: string): CardView {
  const { session } = hud;
  const first = staffById(session.state, id) as Staff;
  const [title, doing] = [el('h4', '', first.title), span('dim')];
  const m = mood();
  const [tired, trust] = [meter('Tired', 'orange'), meter('Trust', 'teal')];
  const mem = memoryList();
  const acts = div('acts');
  const quick = div('acts four');
  const talk = div(
    'acts three',
    hud.act('radio', 'Talk', () => (hud.recalled = session.chat(id, 'SMALL_TALK'))),
    hud.act('star', 'Good work', () => session.chat(id, 'PRAISE')),
    hud.act('shield', 'With you', () => session.chat(id, 'REASSURE')),
  );
  let made = '';
  const orders = (s: SimState, p: Staff): void => {
    const cut = p.hours < p.baseHours;
    const promised = s.commitments.some((c) => c.npc === id && c.kind === 'RESTORE_HOURS' && (c.status === 'CONFIRMED' || c.status === 'PENDING'));
    const key = `${p.onDuty}|${cut}|${promised}|${p.leftOnDay}|${flooding(s)}|${s.closed.BAY_1 !== undefined}`;
    if (key === made) return;
    made = key;
    fill(acts);
    fill(quick);
    if (p.leftOnDay) return;
    if (cut && !promised) add(acts, hud.act('handshake', `Promise ${p.name} the hours back`, () => session.say(`${p.name}, I will restore your hours by Friday`, id), { paper: true, note: 'Only counts if you confirm it' }));
    if (cut) add(acts, hud.act('undo', `Give the hours back now`, () => session.order('SET_HOURS', { staff: id, hours: p.baseHours }), { intent: 'SET_HOURS', note: `${p.hours} to ${p.baseHours} hours a day` }));
    if (id === 'kovacs' && flooding(s) && s.closed.BAY_1 === undefined) add(acts, hud.act('exit', 'Clear Bay 1', () => session.order('EVACUATE_ZONE', { zone: 'BAY_1' }, id), { intent: 'EVACUATE_ZONE' }));
    if (id === 'kovacs' && flooding(s)) add(acts, hud.act('up', 'Birch to the upper racks', () => session.order('MOVE_INVENTORY', { category: 'birch', target: 'upper_racks' }, id), { intent: 'MOVE_INVENTORY' }));
    const till = p.role === 'cashier' || p.role === 'floor' || p.role === 'lead';
    const small = (b: HTMLButtonElement, title: string): void => {
      b.title = title;
      quick.appendChild(b);
    };
    if (p.onDuty) small(hud.act('clock', 'Stay late', () => session.order('ORDER_OVERTIME', { staff: id, hours: 4 }, id), { intent: 'ORDER_OVERTIME' }), `Four more hours at time and a half, ${money(p.wage * 1.5 * 4)}`);
    if (p.onDuty && !p.lane) small(hud.act(till ? 'queue' : 'box', till ? 'To tills' : 'To Bay 1', () => session.order('ASSIGN_STAFF', { staff: id, zone: till ? 'CHECKOUTS' : 'BAY_1' }, id), { intent: 'ASSIGN_STAFF' }), till ? 'Send to the checkouts' : 'Send to Bay 1');
    small(hud.act('coin', '$250', () => session.order('GIVE_BONUS', { staff: id, amount: 250 }), { intent: 'GIVE_BONUS' }), 'A bonus, today');
    small(hud.act('door', 'Let go', () => session.order('FIRE_STAFF', { staff: id }), { intent: 'FIRE_STAFF' }), `Let ${p.name} go. Needs your signature`);
  };
  return {
    el: div(
      'glass card staff',
      el('section', 'who', face(id, first.name), div('grow', el('b', '', first.name), title, doing)),
      el('section', 'vitals', m.el, div('meters extra', trust.label, trust.el, tired.label, tired.el)),
      el('section', 'mem', el('h4', '', `What ${first.name} remembers`), mem.el),
      el('section', 'talk', talk),
      el('section', 'orders', acts, quick),
      close(hud),
    ),
    update: (s) => {
      const p = staffById(s, id);
      if (!p) return false;
      text(doing, staffDoing(s, p));
      m.set(p.morale);
      trust.set(p.loyalty);
      tired.set(p.fatigue);
      mem.update(s, id, hud.recalled);
      orders(s, p);
      return true;
    },
  };
}

const line = (label: string): { el: HTMLElement; set: (v: string) => void } => {
  const v = span();
  return { el: div('rowline', span('dim', label), v), set: (x) => text(v, x) };
};
const heading = (sub: string, title: string): HTMLElement => el('section', 'who', div('grow', el('b', '', title), el('h4', '', sub)));

function rackCard(hud: Hud, zone: ZoneId): CardView {
  const { session } = hud;
  const sku = skuForZone(zone);
  if (!sku) return zoneCard(hud, zone);
  const c = CATALOG[sku];
  const stock = bar();
  const pct = el('b', 'num');
  const [shelf, back, sales, price, due] = [line('On the shelf'), line(zone === 'BAY_1' ? 'Upper racks' : 'In reserve'), line('Sales today'), line('Price'), line('On order')];
  const acts = div('acts');
  let made = '';
  return {
    el: div('glass card rack', heading(c.name, ZONES[zone].label), el('section', '', el('h4', '', sku), div('stockline', stock.el, pct), shelf.el, back.el, due.el), el('section', '', sales.el, price.el), el('section', '', acts), close(hud)),
    update: (s) => {
      const share = fillRatio(s, sku);
      stock.set(share);
      flag(stock.el, 'red', share < 0.16);
      flag(stock.el, 'amber', share >= 0.16 && share < 0.4);
      text(pct, percent(share));
      shelf.set(`${shelfUnits(s, sku)} of ${c.shelfCap}`);
      back.set(`${reserveUnits(s, sku)}`);
      due.set(`${incoming(s, sku)}`);
      sales.set(money(s.day.salesBySku[sku]));
      const now = shelfPrice(s, sku);
      price.set(now === c.refPrice ? money(now) : `${money(now)}, was ${money(c.refPrice)}`);
      const wet = zone === 'BAY_1' && flooding(s);
      const cut = s.priceMultiplier[sku] < 0.99;
      const shut = s.closed[zone] !== undefined;
      const dry = zone === 'BAY_1' && s.flood !== null && s.flood.resolvedAt > 0;
      const key = `${wet}|${cut}|${shut}|${share >= 1}|${dry}`;
      if (key !== made) {
        made = key;
        fill(acts);
        if (wet && !shut) add(acts, hud.act('exit', `Clear ${ZONES[zone].label}`, () => session.order('EVACUATE_ZONE', { zone }, 'kovacs'), { intent: 'EVACUATE_ZONE', hot: true }));
        if (wet) add(acts, hud.act('up', 'Lift the birch', () => session.order('MOVE_INVENTORY', { category: 'birch', target: 'upper_racks' }, 'kovacs'), { intent: 'MOVE_INVENTORY' }));
        if (!wet && share < 1) add(acts, hud.act('box', 'Restock', () => session.order('RESTOCK', { zone }), { intent: 'RESTOCK' }));
        add(
          acts,
          cut
            ? hud.act('price', 'Back to full price', () => session.order('UPDATE_PRICE', { sku, multiplier: Math.round((1 / hud.session.state.priceMultiplier[sku]) * 1000) / 1000 }), { intent: 'UPDATE_PRICE', note: money(c.refPrice) })
            : hud.act('price', 'Price −20%', () => session.order('UPDATE_PRICE', { sku, multiplier: 0.8 }), { intent: 'UPDATE_PRICE', note: money(now * 0.8) }),
          hud.act('truck', 'Reorder 4 pallets', () => session.order('REORDER_STOCK', { sku, pallets: 4 }), { intent: 'REORDER_STOCK', note: 'Tomorrow’s truck' }),
        );
        if (shut && !wet) add(acts, hud.act('door', 'Open it again', () => session.order('REOPEN_ZONE', { zone }), { intent: 'REOPEN_ZONE' }));
        if (dry) add(acts, hud.act('book', 'Incident report', () => hud.forms.report()));
        if (hud.game.rig.mode === 'tablet') add(acts, hud.act('pin', 'Go there', () => hud.visit({ kind: 'rack', zone })));
      }
      return true;
    },
  };
}

function laneCard(hud: Hud, id: number): CardView {
  const { session } = hud;
  const [who, wait, inLine, took, state] = [line('At the till'), line('Wait'), line('In line'), line('Served today'), line('Scanner')];
  const acts = div('acts');
  let made = '';
  return {
    el: div('glass card', heading(session.state.lanes[id - 1].wide ? 'Wide lane, takes flatbeds' : 'Baskets and carts', `Checkout ${id}`), el('section', '', who.el, inLine.el, wait.el, took.el, state.el), el('section', '', acts), close(hud)),
    update: (s) => {
      const l = s.lanes[id - 1];
      who.set(l.cashier === SELF_SERVICE ? 'Nobody, it runs itself' : l.cashier ? (staffById(s, l.cashier)?.name ?? 'Nobody') : l.open ? 'On the way' : 'Closed');
      inLine.set(`${l.queue.size() + (l.current ? 1 : 0)}`);
      wait.set(l.open && l.waitEstimate > 0 ? waitWords(l.waitEstimate) : l.open ? 'None' : '–');
      took.set(`${l.served}, ${money(l.takings)}`);
      const fault = l.faultUntil > s.tick;
      state.set(fault ? 'Failing' : 'Fine');
      const key = `${l.open}|${fault}|${l.cashier === SELF_SERVICE}`;
      if (key !== made) {
        made = key;
        fill(acts, l.open ? hud.act('close', 'Close this lane', () => session.order('CLOSE_LANE', { lane: id }), { intent: 'CLOSE_LANE' }) : hud.act('check', 'Open this lane', () => session.order('OPEN_LANE', { lane: id }), { intent: 'OPEN_LANE' }));
        const spare = s.lanes.find((x) => !x.open && x.wide) ?? s.lanes.find((x) => !x.open);
        if (l.open && spare) add(acts, hud.act('queue', `Open Checkout ${spare.id} too`, () => session.order('OPEN_LANE', { lane: spare.id }), { intent: 'OPEN_LANE' }));
        if (l.cashier !== SELF_SERVICE) add(acts, hud.act('bolt', 'Automate it', () => session.order('AUTOMATE_LANE', { lane: id }), { intent: 'AUTOMATE_LANE', note: '$6,500, and somebody’s seat' }));
        if (hud.game.rig.mode === 'tablet') add(acts, hud.act('pin', fault ? 'Go and fix the scanner' : 'Go there', () => hud.visit({ kind: 'lane', id })));
      }
      return true;
    },
  };
}

/** `brief` leaves out what the logistics page says once for all three. */
export function dockCard(hud: Hud, dock: 1 | 2 | 3, brief = false): CardView {
  const { session } = hud;
  const [state, stack, broken, next] = [line('Now'), line('Unloaded'), line('Damaged'), line('Next truck')];
  const pile = div('pile');
  const acts = div('acts');
  let made = '';
  let piled = '';
  return {
    el: div('glass card', heading(brief ? '' : 'Last pallet on is first pallet off', `Dock ${dock}`), el('section', '', state.el, stack.el, broken.el, next.el, pile), el('section', '', acts), close(hud)),
    update: (s) => {
      const t = truckAt(s, dock);
      const n = nextTruckFor(s, dock);
      state.set(!s.docksOpen[dock] ? 'Door shut' : t ? (t.cargo.size() > 0 ? 'Receiving' : 'Empty truck') : 'Clear');
      stack.set(t ? `${t.loaded - t.cargo.size()} of ${t.loaded}` : '–');
      broken.set(t ? `${t.damaged}` : '–');
      next.set(n ? formatClock(n.arrivesAt) : 'None today');
      const cargo = t ? [...t.cargo.toArray()].reverse() : [];
      const k = cargo.map((p) => p.id).join();
      if (k !== piled) {
        piled = k;
        fill(pile, ...cargo.slice(0, 12).map((p, i) => div(`pal${i === 0 ? ' next' : ''}`, p.sku, span('', i === 0 ? 'next off' : `${p.units}`))), cargo.length > 12 && el('p', 'dim', `and ${cargo.length - 12} behind them`));
      }
      const key = `${t?.id}|${s.docksOpen[dock]}|${s.truckTier}|${s.drones?.dock === dock}`;
      if (key !== made) {
        made = key;
        fill(acts);
        if (t && t.cargo.size() > 0) add(acts, hud.act('truck', 'All hands here', () => session.order('PRIORITIZE_UNLOAD', { dock }), { intent: 'PRIORITIZE_UNLOAD' }));
        add(acts, hud.act('door', s.docksOpen[dock] ? 'Shut the door' : 'Open the door', () => session.order('SET_DOCK', { dock, open: !session.state.docksOpen[dock] }), { intent: 'SET_DOCK', note: s.drones?.dock === dock && s.docksOpen[dock] ? 'Gives the drones nothing to film' : '' }));
        if (brief) return true;
        if (s.truckTier === 1) add(acts, hud.act('up', 'Book the bigger truck', () => session.order('UPGRADE_TRUCK'), { intent: 'UPGRADE_TRUCK', note: `${CONFIG.logistics.tiers[2].capacity} pallets, half the breakage` }));
        if (hud.game.rig.mode === 'tablet') add(acts, hud.act('pin', 'Go there', () => hud.visit({ kind: 'dock', id: dock })));
      }
      return true;
    },
  };
}

function zoneCard(hud: Hud, zone: ZoneId): CardView {
  const { session } = hud;
  const [inside, crew, state] = [line('Shoppers'), line('Crew'), line('Status')];
  const acts = div('acts');
  let made = '';
  const items = (Object.keys(CATALOG) as Sku[]).filter((k) => zoneForSku(k) === zone);
  return {
    el: div('glass card', heading(items.length > 0 ? items.map((k) => CATALOG[k].name).join(', ') : 'Area', cap(ZONES[zone].label)), el('section', '', inside.el, crew.el, state.el), el('section', '', acts), close(hud)),
    update: (s) => {
      const { rect } = ZONES[zone];
      inside.set(`${shoppersIn(s, zone)}`);
      crew.set(`${s.staff.filter((p) => p.onDuty && p.x > rect.x0 && p.x < rect.x1 && p.z > rect.z0 && p.z < rect.z1).length}`);
      const shut = s.closed[zone] !== undefined;
      state.set(shut ? 'Closed' : 'Open');
      const key = `${shut}`;
      if (key !== made) {
        made = key;
        fill(
          acts,
          hud.act('broom', 'Clean it', () => session.order('CLEAN_ZONE', { zone }), { intent: 'CLEAN_ZONE' }),
          shut ? hud.act('door', 'Open it', () => session.order('REOPEN_ZONE', { zone }), { intent: 'REOPEN_ZONE' }) : hud.act('exit', 'Clear people out', () => session.order('EVACUATE_ZONE', { zone }), { intent: 'EVACUATE_ZONE' }),
        );
        if (hud.game.rig.mode === 'tablet') add(acts, hud.act('pin', 'Go there', () => hud.visit({ kind: 'zone', zone })));
      }
      return true;
    },
  };
}

function deskCard(hud: Hud): CardView {
  const [gap, eye] = [line('Room for the trolley'), line('Catches the eye')];
  const verdict = el('p', 'thought');
  const tucked = LAYOUTS.tucked;
  return {
    el: div(
      'glass card',
      heading('The one everybody asks about', 'Feature desk'),
      el('section', '', gap.el, eye.el, verdict),
      el(
        'section',
        '',
        div(
          'acts',
          hud.act('desk', 'Move it', () => hud.game.liftDesk(), { intent: 'MOVE_DISPLAY' }),
          hud.act('check', 'Tuck it into the showroom', () => hud.session.order('MOVE_DISPLAY', { x: tucked.x, z: tucked.z, rot: tucked.rot }), { intent: 'MOVE_DISPLAY' }),
        ),
      ),
      close(hud),
    ),
    update: (s) => {
      const c = checkPlacement(s.display);
      gap.set(`${c.gap.toFixed(1)} m of 2.1 m`);
      eye.set(percent(c.appeal));
      text(verdict, c.blocksTrolley ? 'People stop for it. So does every trolley coming round that corner.' : 'The trolleys get past. Fewer people see it.');
      return true;
    },
  };
}

export function cardFor(hud: Hud, t: Target): CardView | null {
  switch (t.kind) {
    case 'staff':
      return staffById(hud.session.state, t.id) ? staffCard(hud, t.id) : null;
    case 'shopper':
      return shopperCard(hud, t.id);
    case 'rack':
      return rackCard(hud, t.zone);
    case 'lane':
      return t.id >= 1 && t.id <= LANE_COUNT ? laneCard(hud, t.id) : null;
    case 'dock':
      return dockCard(hud, t.id);
    case 'zone':
      return zoneCard(hud, t.zone);
    case 'desk':
      return deskCard(hud);
    default:
      return null;
  }
}

/** The words on the prompt when you are standing in front of it. */
export function promptFor(s: SimState, t: Target): { text: string; hold: boolean; note: string } {
  switch (t.kind) {
    case 'staff': {
      const p = staffById(s, t.id);
      return { text: `Talk to ${p?.name ?? 'staff'}`, hold: false, note: worstGrudge(s, t.id) ? 'has something on their mind' : '' };
    }
    case 'shopper':
      return { text: 'Talk to customer', hold: false, note: '' };
    case 'rack':
      return { text: `Inspect ${ZONES[t.zone].label}`, hold: false, note: skuForZone(t.zone) ?? '' };
    case 'lane':
      return s.lanes[t.id - 1].faultUntil > s.tick ? { text: 'Reset the scanner', hold: true, note: `Checkout ${t.id}` } : { text: `Inspect Checkout ${t.id}`, hold: false, note: '' };
    case 'dock':
      return { text: `Inspect Dock ${t.id}`, hold: false, note: '' };
    case 'desk':
      return { text: 'Move the desk', hold: false, note: 'DESK-120' };
    case 'valve':
      return { text: 'Shut the water', hold: true, note: '' };
    case 'spill':
      return { text: 'Mop it up', hold: true, note: '' };
    case 'zone':
      return { text: ZONES[t.zone].label, hold: false, note: '' };
    case 'switch':
      return { text: s.lights[t.id] ? 'Lights off' : 'Lights on', hold: false, note: CIRCUIT_NAME[t.id] };
    case 'lift':
      return { text: s.lift.calls[t.id] ? (t.aboard ? 'Doors closing' : 'It’s coming') : !t.aboard ? 'Call the lift' : t.id === 1 ? 'Go up' : 'Go down', hold: false, note: !t.aboard ? '' : t.id === 1 ? 'Showroom' : 'Market hall' };
  }
}

