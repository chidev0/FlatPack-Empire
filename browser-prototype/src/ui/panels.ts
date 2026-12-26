/** What needs doing and what just happened, in the shape each view has room for. */
import type { Target } from '../app/targets.ts';
import { CATALOG } from '../sim/catalog.ts';
import { netOf, salesLastDays } from '../sim/economy.ts';
import { turnBlocked } from '../sim/display.ts';
import { flooding, LEAK } from '../sim/incidents.ts';
import { DOORS, LANE, laneX, type Level, ZONES, type ZoneId } from '../sim/layout.ts';
import { waitWords } from '../sim/checkout.ts';
import { nextTruckFor, truckAt } from '../sim/logistics.ts';
import { zoneForSku } from '../sim/tasks.ts';
import { formatClock } from '../sim/time.ts';
import type { FeedEntry, SimState, Task, TaskKind } from '../sim/types.ts';
import { add, bar, button, div, el, flag, List, ring, span, text } from './dom.ts';
import { ago, FEED_ICON, money, percent, plural, short, TONE_CLASS } from './format.ts';
import type { Hud } from './hud.ts';
import { icon, type IconName } from './icons.ts';

/** One line on the checklist. Some are jobs the crew has, some are things only you can do. */
export interface Job {
  id: string;
  title: string;
  detail: string;
  share: number;
  /** Shown on the tablet instead of a ring. */
  amount: string;
  state: 'idle' | 'busy' | 'hot' | 'done';
  icon: IconName;
  look: Spot | null;
  target: Target | null;
}
/** Somewhere to look. No level means the ground floor. */
interface Spot {
  x: number;
  z: number;
  level?: Level;
}

const TASK_ICON: Record<TaskKind, IconName> = { UNLOAD: 'truck', PUT_AWAY: 'down', INSPECT: 'eye', CARTS: 'cart', RESTOCK: 'box', MOVE_STOCK: 'up', EVACUATE: 'exit', ISOLATE_WATER: 'water', PUMP: 'pump', CLEAN: 'broom', REPAIR: 'wrench' };
export const middle = (z: ZoneId): Required<Spot> => {
  const { rect, level } = ZONES[z];
  return { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2, level };
};

export function jobs(s: SimState, limit: number): Job[] {
  const out: (Job & { rank: number })[] = [];
  const crewJob = (t: Task): void => {
    const share = t.total > 0 ? t.done / t.total : 0;
    const urgent = t.priority >= 8;
    out.push({
      id: `t${t.id}`,
      title: t.title,
      detail: t.status === 'done' ? 'Done' : t.crew.length > 0 ? `${plural(t.crew.length, 'person', 'people')} on it${t.total > 1 ? ` · ${t.done} of ${t.total}` : ''}` : 'Nobody on it yet',
      share: t.status === 'done' ? 1 : t.total <= 1 ? (t.crew.length > 0 ? 0.35 : 0) : share,
      amount: t.total > 1 && t.total < 10 ? `${t.done}/${t.total}` : percent(share),
      state: t.status === 'done' ? 'done' : t.crew.length === 0 ? 'idle' : urgent && t.source !== 'routine' ? 'hot' : 'busy',
      icon: TASK_ICON[t.kind],
      look: middle(t.zone),
      target: null,
      rank: (t.status === 'done' ? -5 : 0) + t.priority + (t.source === 'player' ? 3 : 0),
    });
  };
  for (const t of s.tasks) {
    if (t.status === 'cancelled') continue;
    if (t.status === 'done' && s.tick - t.finishedAt > 6) continue;
    if (t.source === 'routine' && t.status === 'open' && t.priority < 5 && s.tasks.length > 9) continue;
    crewJob(t);
  }
  for (const lane of s.lanes) {
    if (!lane.open || !lane.longQueue) continue;
    out.push({ id: `q${lane.id}`, title: 'Clear checkout backup', detail: `${lane.queue.size()} waiting at ${lane.id}, ${waitWords(lane.waitEstimate)}`, share: 0, amount: lane.waitEstimate > 45 ? '45m+' : `${Math.round(lane.waitEstimate)}m`, state: 'hot', icon: 'queue', look: { x: laneX(lane.id), z: LANE.headZ }, target: { kind: 'lane', id: lane.id }, rank: 9.5 });
  }
  if (flooding(s) && turnBlocked(s.display)) out.push({ id: 'desk', title: 'Clear the turn by Bay 1', detail: 'The desk is in the trolley’s way', share: 0, amount: 'You', state: 'hot', icon: 'desk', look: { x: s.display.x, z: s.display.z }, target: { kind: 'desk' }, rank: 10.5 });
  return out.sort((a, b) => b.rank - a.rank).slice(0, limit);
}

// ---------------------------------------------------------------- on foot

export class Tasks {
  readonly el: HTMLElement;
  private readonly list: List<Job, { el: HTMLElement; title: HTMLElement; detail: HTMLElement; set: (n: number) => void }>;

  constructor(hud: Hud) {
    const host = div('list');
    this.el = div('glass panel tasks', el('header', '', 'Tasks', button('key', 'T', () => this.fold(), 'Fold the task list')), host, el('p', 'nothing', 'Nothing waiting on you'));
    this.list = new List(
      host,
      (j) => j.id,
      (j) => {
        const gauge = ring();
        const [title, detail] = [el('b', 'cut'), span('cut')];
        const row = button('task', [span('what', title, detail), gauge.el], () => {
          const now = jobs(hud.session.state, 20).find((x) => x.id === j.id) ?? j;
          if (now.look) hud.show(now.look.x, now.look.z, now.target, now.look.level);
        });
        return { el: row, title, detail, set: gauge.set };
      },
      (row, j) => {
        text(row.title, j.title);
        text(row.detail, j.detail);
        row.set(j.share);
        for (const k of ['busy', 'hot', 'done'] as const) flag(row.el, k, j.state === k);
      },
    );
  }
  fold(): void {
    this.el.classList.toggle('folded');
  }
  update(s: SimState): void {
    const list = jobs(s, 6);
    this.list.render(list);
    flag(this.el, 'idle', list.length === 0);
  }
}

const seen = (s: SimState): FeedEntry[] => s.feed.slice(-40).reverse();

export class Feed {
  readonly el: HTMLElement;
  private readonly list: List<FeedEntry, { el: HTMLElement; when: HTMLElement }>;

  constructor(hud: Hud) {
    const host = div('list');
    this.el = div('glass panel feed', el('header', '', 'Event Feed', button('key', 'F', () => this.fold(), 'Fold the event feed')), host);
    this.list = new List(
      host,
      (f) => f.id,
      (f) => {
        const when = el('time');
        const row = button(`news ${TONE_CLASS[f.tone]}`, [icon(FEED_ICON[f.icon]), span('what', el('b', 'cut', f.title), f.detail && span('cut', f.detail)), when], () => {
          if (!f.zone) return;
          const at = middle(f.zone);
          hud.show(at.x, at.z, null, at.level);
        });
        return { el: row, when };
      },
      () => undefined,
      0,
    );
  }
  fold(): void {
    this.el.classList.toggle('folded');
  }
  update(s: SimState): void {
    const items = seen(s).slice(0, 5);
    this.list.render(items);
    for (const f of items) {
      const row = this.list.rows.get(f.id);
      if (row) text(row.when, ago(s.tick - f.tick));
    }
  }
}

// ---------------------------------------------------------------- the critical alert

export class Alarm {
  readonly el: HTMLElement;
  private readonly title = span();
  private readonly body = el('p');
  private readonly gauge = bar('orange');
  private readonly acts = div('acts');
  private made = '';
  private readonly hud: Hud;

  constructor(hud: Hud) {
    this.hud = hud;
    this.el = div('glass alarm', el('h3', '', icon('water'), this.title), this.body, this.gauge.el, this.acts);
  }

  /** Place, consequence, what you can do about it. */
  update(s: SimState, small: boolean): void {
    const f = s.flood;
    const live = flooding(s) && f !== null;
    flag(this.el, 'hide', !live);
    if (!live) return;
    flag(this.el, 'small', small);
    const low = s.stock.BAY1_LOW['BIRCH-PALLET'] ?? 0;
    const closed = s.closed.BAY_1 !== undefined;
    text(this.title, f.isolated ? 'Bay 1 is still wet' : 'Bay 1 is flooding');
    text(this.body, low > 0 ? `${plural(low, 'birch pallet')} on the wet racks, ${money(low * CATALOG['BIRCH-PALLET'].refPrice)} at the till.${f.soaked > 0 ? ` ${f.soaked} already lost.` : ''}` : f.soaked > 0 ? `The birch is out of the water. ${plural(f.soaked, 'pallet')} didn’t make it.` : 'The birch is out of the water, all of it.');
    this.gauge.set(f.level);
    const lifting = s.tasks.some((t) => t.kind === 'MOVE_STOCK' && t.sku === 'BIRCH-PALLET' && (t.status === 'open' || t.status === 'active'));
    const key = `${closed}|${lifting}|${low > 0}`;
    if (key === this.made) return;
    this.made = key;
    const { session } = this.hud;
    this.acts.replaceChildren();
    if (!closed) add(this.acts, this.hud.act('exit', 'Clear people out', () => session.order('EVACUATE_ZONE', { zone: 'BAY_1' }, 'kovacs'), { intent: 'EVACUATE_ZONE', hot: true }));
    if (low > 0 && !lifting) add(this.acts, this.hud.act('up', 'Lift the birch', () => session.order('MOVE_INVENTORY', { category: 'birch', target: 'upper_racks' }, 'kovacs'), { intent: 'MOVE_INVENTORY', hot: closed }));
    if (closed) add(this.acts, this.hud.act('door', 'Let shoppers back in', () => session.order('REOPEN_ZONE', { zone: 'BAY_1' }, 'kovacs'), { intent: 'REOPEN_ZONE' }));
  }
}

// ---------------------------------------------------------------- on the tablet

interface Alert {
  id: string;
  tone: 'red' | 'orange' | 'amber' | 'blue' | 'violet';
  icon: IconName;
  title: string;
  detail: string;
  since: number;
  look: Spot;
  target: Target | null;
}

export function alerts(s: SimState): Alert[] {
  const out: Alert[] = [];
  const f = s.flood;
  if (f && flooding(s)) out.push({ id: 'flood', tone: 'red', icon: 'water', title: f.isolated ? 'Water off, Bay 1 still wet' : 'Water in Bay 1', detail: `${s.stock.BAY1_LOW['BIRCH-PALLET'] ?? 0} birch pallets on the lower racks`, since: f.startedAt, look: { x: LEAK.x, z: LEAK.z }, target: { kind: 'rack', zone: 'BAY_1' } });
  for (const p of s.spills) if (!p.cleaned) out.push({ id: `s${p.id}`, tone: 'orange', icon: 'broom', title: `Spill in ${ZONES[p.zone].label}`, detail: 'Needs cleaning', since: p.since, look: { x: p.x, z: p.z, level: p.level }, target: { kind: 'spill', id: p.id } });
  for (const lane of s.lanes) {
    const at = { x: laneX(lane.id), z: LANE.headZ };
    if (lane.open && lane.longQueue) out.push({ id: `q${lane.id}`, tone: 'orange', icon: 'queue', title: `Checkout ${lane.id}`, detail: `Long queue, ${lane.queue.size()} waiting`, since: s.tick - Math.min(45, Math.round(lane.waitEstimate)), look: at, target: { kind: 'lane', id: lane.id } });
    else if (lane.open && lane.faultUntil > s.tick) out.push({ id: `x${lane.id}`, tone: 'amber', icon: 'wrench', title: `Checkout ${lane.id}`, detail: 'Scanner is failing', since: s.tick, look: at, target: { kind: 'lane', id: lane.id } });
  }
  if (s.drones) out.push({ id: 'drones', tone: 'violet', icon: 'drone', title: `${s.drones.count} Pallas drones`, detail: `Filming Dock ${s.drones.dock}`, since: s.drones.since, look: { x: DOORS.dock[s.drones.dock - 1].x, z: -34 }, target: { kind: 'dock', id: s.drones.dock } });
  for (const sku of Object.keys(CATALOG) as (keyof typeof CATALOG)[]) {
    if (sku === 'BIRCH-PALLET' && f && flooding(s)) continue;
    const c = CATALOG[sku];
    const units = s.stock[c.pickLoc][sku] ?? 0;
    if (units > c.shelfCap * 0.16) continue;
    const zone = zoneForSku(sku);
    out.push({ id: `l${sku}`, tone: units === 0 ? 'red' : 'amber', icon: 'box', title: `${units === 0 ? 'Sold out' : 'Low stock'}: ${sku}`, detail: `${ZONES[zone].label}, ${units} left`, since: s.tick, look: middle(zone), target: { kind: 'rack', zone } });
  }
  for (const dock of [1, 2, 3] as const) {
    const next = nextTruckFor(s, dock);
    if (next && next.arrivesAt - s.tick < 45) out.push({ id: `d${next.id}`, tone: 'blue', icon: 'truck', title: 'Delivery', detail: `Truck at Dock ${dock} in ${next.arrivesAt - s.tick} min`, since: s.tick, look: { x: DOORS.dock[dock - 1].x, z: -30 }, target: { kind: 'dock', id: dock } });
  }
  return out;
}

export class Alerts {
  readonly el: HTMLElement;
  private readonly count = span('n');
  private readonly list: List<Alert, { el: HTMLElement; title: HTMLElement; detail: HTMLElement; when: HTMLElement }>;
  constructor(hud: Hud) {
    const host = div('list');
    this.el = div('glass panel tight alerts', el('header', '', span('', 'Alerts', this.count)), host);
    this.count.style.display = 'inline-grid';
    this.list = new List(
      host,
      (a) => a.id,
      (a) => {
        const [title, detail, when] = [el('b', 'cut'), span('cut'), el('time')];
        const row = button(`alert ${a.tone}`, [span('orb', icon(a.icon)), span('what', title, detail), when], () => hud.show(a.look.x, a.look.z, a.target, a.look.level));
        return { el: row, title, detail, when };
      },
      (row, a) => {
        text(row.title, a.title);
        text(row.detail, a.detail);
        const m = hud.session.state.tick - a.since;
        text(row.when, m > 0 ? `${m}m` : '');
      },
    );
  }
  update(s: SimState): void {
    const all = alerts(s);
    text(this.count, all.length);
    this.list.render(all.slice(0, 5));
  }
}

export class WorkList {
  readonly el: HTMLElement;
  private readonly count = span('n');
  private readonly list: List<Job, { el: HTMLElement; title: HTMLElement; detail: HTMLElement; amount: HTMLElement; set: (n: number) => void }>;
  constructor(hud: Hud) {
    const host = div('list');
    this.el = div('glass panel tight works', el('header', '', span('', 'Active tasks', this.count)), host);
    this.count.style.display = 'inline-grid';
    this.list = new List(
      host,
      (j) => j.id,
      (j) => {
        const [title, detail, amount] = [el('b', 'cut'), span('cut'), el('time')];
        const gauge = bar('teal');
        const row = button('job', [icon(j.icon), span('what', title, detail, gauge.el), amount], () => j.look && hud.show(j.look.x, j.look.z, j.target, j.look.level));
        return { el: row, title, detail, amount, set: gauge.set };
      },
      (row, j) => {
        text(row.title, j.title);
        text(row.detail, j.detail);
        text(row.amount, j.amount);
        row.set(j.share);
        for (const k of ['hot', 'done'] as const) flag(row.el, k, j.state === k);
      },
    );
  }
  update(s: SimState): void {
    const all = jobs(s, 30);
    text(this.count, all.length);
    this.list.render(all.slice(0, 6));
  }
}

export class Delivery {
  readonly el: HTMLElement;
  private readonly rows: { dock: 1 | 2 | 3; el: HTMLElement; title: HTMLElement; sub: HTMLElement; side: HTMLElement; extra: HTMLElement; gauge: ReturnType<typeof bar> }[];
  private readonly count = span('n');
  constructor(hud: Hud) {
    this.rows = ([2, 1, 3] as const).map((dock) => {
      const [title, sub, side, extra] = [el('b'), span(), el('time'), span('extra')];
      const gauge = bar();
      const row = button('berth', [span('what', title, sub, gauge.el, extra), side, icon('truck', 'l')], () => hud.show(DOORS.dock[dock - 1].x, -28, { kind: 'dock', id: dock }));
      return { dock, el: row, title, sub, side, extra, gauge };
    });
    this.count.style.display = 'inline-grid';
    this.el = div('glass panel tight delivery', el('header', '', span('', 'Deliveries', this.count)), div('list', ...this.rows.map((r) => r.el)));
  }
  update(s: SimState): void {
    let n = 0;
    for (const r of this.rows) {
      const here = truckAt(s, r.dock);
      const next = nextTruckFor(s, r.dock);
      text(r.title, `Dock ${r.dock}`);
      flag(r.el, 'now', here !== null);
      if (here) {
        n++;
        const off = here.loaded - here.cargo.size();
        const task = s.tasks.find((t) => t.kind === 'UNLOAD' && t.ref === here.id);
        text(r.sub, here.cargo.size() === 0 ? 'Empty, leaving soon' : task && task.crew.length > 0 ? `Receiving, ${plural(task.crew.length, 'person', 'people')}` : 'Waiting for hands');
        r.gauge.set(off / Math.max(1, here.loaded));
        text(r.extra, `${off} / ${here.loaded} pallets${here.damaged > 0 ? `, ${here.damaged} damaged` : ''}`);
        text(r.side, '');
      } else if (next) {
        n++;
        text(r.sub, next.arrivesAt - s.tick < 30 ? `${plural(Math.max(0, next.arrivesAt - s.tick), 'minute')} away` : 'Scheduled');
        text(r.side, formatClock(next.arrivesAt));
      } else {
        text(r.sub, s.docksOpen[r.dock] ? 'Nothing due today' : 'Shut');
        text(r.side, '');
      }
    }
    text(this.count, n);
  }
}

/** The numbers a manager checks before they check their messages. */
export class Overview {
  readonly el: HTMLElement;
  readonly slot = div('plan');
  private readonly rows: { value: HTMLElement; trend: HTMLElement }[];
  constructor(hud: Hud) {
    const names = ['Sales today', 'Sales, 7 days', 'Margin today', 'Visitors today', 'Conversion', 'Debt left'];
    const body = div('kpis');
    this.rows = names.map((name) => {
      const [value, trend] = [span('num v'), span('trend')];
      body.appendChild(div('kpi', span('', name), value, trend));
      return { value, trend };
    });
    this.el = div('glass panel tight overview', el('header', '', 'Store overview'), div('split', this.slot, div('grow', body, button('pill', [icon('ledger', 's'), 'Open ledger', span('key tiny', 'M')], () => hud.openPage('money')))));
  }
  update(s: SimState): void {
    const t = s.money.today;
    const { history } = s.money;
    const last = history[history.length - 1];
    // Compare with yesterday at the same point in the day, assuming yesterday was even.
    const through = Math.max(0.02, Math.min(1, ((s.tick % 1440) - 240) / 840));
    const values: [string, number][] = [
      [money(t.revenue), last ? t.revenue - last.revenue * through : 0],
      [short(salesLastDays(s, 7)), 0],
      [money(netOf(t)), last ? netOf(t) - (last.revenue - last.cogs) * through : 0],
      [`${s.day.visitors}`, last ? s.day.visitors - last.visitors * through : 0],
      [s.day.finished > 0 ? percent(s.day.buyers / s.day.finished) : '–', 0],
      [money(s.money.debt), 0],
    ];
    values.forEach(([v, d], i) => {
      const row = this.rows[i];
      text(row.value, v);
      const dir = Math.abs(d) < 1 ? '' : d > 0 ? 'up' : 'down';
      if (text(row.trend, dir === 'up' ? '▲' : dir === 'down' ? '▼' : '')) row.trend.className = `trend ${dir === 'up' ? 'good' : dir === 'down' ? 'bad' : ''}`;
    });
  }
}
