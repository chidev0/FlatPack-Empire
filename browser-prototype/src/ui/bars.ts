/** The strip along the top, in both views. */
import type { Speed } from '../app/session.ts';
import { netOf } from '../sim/economy.ts';
import { headcount, onDutyCount } from '../sim/staff.ts';
import { shoppersInside } from '../sim/shoppers.ts';
import { objective, REPUTATION_AXES } from '../sim/story.ts';
import type { Mood } from '../render/mood.ts';
import { dayOf, formatClock, RUN_DAYS, weekdayName } from '../sim/time.ts';
import type { SimState } from '../sim/types.ts';
import { bar, button, css, div, el, flag, span, text } from './dom.ts';
import { count, money, percent, satisfaction, short, signed } from './format.ts';
import type { Hud } from './hud.ts';
import { crown, icon, type IconName } from './icons.ts';
import { moodIcon } from './kit.ts';

interface Cell {
  el: HTMLElement;
  a: HTMLElement;
  b: HTMLElement;
  lead: HTMLElement;
}
function cell(name: IconName, badge = false, cls = ''): Cell {
  const lead = badge ? span('badge', icon(name)) : span('', icon(name));
  if (!badge) lead.style.display = 'contents';
  const [a, b] = [el('b'), el('span')];
  return { el: div(`cell ${cls}`, lead, div('', a, b)), a, b, lead };
}

const brand = (...words: HTMLElement[]): HTMLElement => div('brand', div('tile', crown()), ...words);

/** Pause and three speeds; outside opening hours a way to get to the interesting part. */
function speedControl(hud: Hud): { el: HTMLElement; update: () => void } {
  const { session, sound } = hud;
  const act = (f: () => void) => () => {
    f();
    sound.ui('tick');
    update();
  };
  const halt = button('halt', icon('pause'), act(() => session.togglePause()), 'Pause (Space)');
  const speeds = ([1, 2, 4] as Speed[]).map((v, i) => [v, button('', `${v}×`, act(() => session.setSpeed(v)), `${v}× speed (${i + 1})`)] as const);
  const skip = button('pill go', [icon('skip', 's'), 'Skip to 08:00'], act(() => session.skipToOpening()));
  const node = div('tail', skip, div('speed', halt, ...speeds.map(([, b]) => b)));
  node.style.marginLeft = '0';
  const update = (): void => {
    flag(halt, 'on', session.paused);
    for (const [v, b] of speeds) flag(b, 'on', !session.paused && session.speed === v);
    flag(skip, 'hide', !session.closedNow || session.skipping || session.state.status === 'ENDED');
  };
  return { el: node, update };
}

export class FloorBar {
  readonly el: HTMLElement;
  private readonly clock = cell('clock');
  private readonly cash = cell('coin', true);
  private readonly rating = cell('smile', true);
  private readonly crew = cell('people');
  private readonly goal = cell('target', false, 'goal');
  private readonly speed: ReturnType<typeof speedControl>;
  private face = '';

  constructor(hud: Hud) {
    this.speed = speedControl(hud);
    const name = brand(div('', el('b', '', 'Flatpack Empire'), span('', 'Åsland Superstore')));
    this.goal.lead.remove();
    text(this.goal.a, '');
    this.goal.el.replaceChildren(div('', this.goal.b, this.goal.a));
    text(this.goal.b, 'Current objective');
    text(this.crew.b, 'Staff on duty');
    text(this.rating.b, 'Store rating');
    const tablet = button('pill', [span('key tiny', 'Tab'), 'Tablet'], () => hud.flip(), 'Open the manager’s tablet');
    const menu = button('square', icon('menu'), () => hud.menu.toggle(), 'Menu');
    this.el = el('header', 'top', name, this.clock.el, this.cash.el, this.rating.el, this.crew.el, this.goal.el, div('tail', this.speed.el, tablet, menu));
  }

  update(s: SimState): void {
    text(this.clock.a, formatClock(s.tick));
    const day = Math.min(RUN_DAYS, dayOf(s.tick));
    text(this.clock.b, `Day ${day} · ${weekdayName(day).slice(0, 3)}`);
    text(this.cash.a, money(s.money.cash));
    const net = netOf(s.money.today);
    text(this.cash.b, signed(net));
    flag(this.cash.b, 'good', net >= 0);
    flag(this.cash.b, 'bad', net < 0);
    const happy = satisfaction(s);
    text(this.rating.a, percent(happy));
    const look = moodIcon(happy);
    if (look !== this.face) {
      this.face = look;
      this.rating.lead.replaceChildren(icon(look));
    }
    text(this.crew.a, `${onDutyCount(s)} / ${headcount(s)}`);
    text(this.goal.a, objective(s));
    flag(this.goal.el, 'hot', s.flood !== null && !s.flood.resolvedAt);
    this.speed.update();
  }
}

export class TabletBar {
  readonly el: HTMLElement;
  private readonly cash = cell('coin');
  private readonly guests = cell('person');
  private readonly happy = cell('smile', true);
  private readonly debt = cell('flag');
  private readonly rep = el('b');
  private readonly axes: { set: (v: number) => void }[];
  private readonly sky = span('');
  private readonly clock = el('b');
  private readonly speed: ReturnType<typeof speedControl>;
  private face = '';
  private stars = -1;
  private weather = '';
  private readonly outside: () => Mood;

  constructor(hud: Hud) {
    this.outside = () => hud.game.mood;
    this.speed = speedControl(hud);
    text(this.guests.b, 'shoppers inside');
    text(this.happy.b, 'satisfaction');
    this.rep.className = 'stars';
    this.sky.style.display = 'contents';
    const gauges = REPUTATION_AXES.map((k, i) => {
      const g = bar(['amber', 'teal', ''][i]);
      return { row: div('', span('', { commercial: 'Trade', people: 'Crew', quality: 'Quality' }[k]), Object.assign(g.el, { style: 'flex:1' })), set: g.set };
    });
    this.axes = gauges;
    const stars = div('cell', div('', this.rep, span('', 'Reputation')), div('axes', ...gauges.map((g) => g.row)));
    const floor = button('pill', [span('key tiny', 'Tab'), 'Floor'], () => hud.flip(), 'Back to the floor');
    floor.style.height = '2.1rem';
    const when = div('cell', this.sky, this.clock);
    when.style.borderLeft = '0';
    this.el = el(
      'header',
      'top',
      brand(el('b', '', 'Flatpack Empire')),
      this.cash.el,
      this.guests.el,
      this.happy.el,
      stars,
      this.debt.el,
      div('tail', when, this.speed.el, floor, button('square', icon('gear'), () => hud.menu.toggle(), 'Settings'), button('square', icon('help'), () => hud.menu.toggle(true), 'Controls')),
    );
  }

  update(s: SimState): void {
    const net = netOf(s.money.today);
    text(this.cash.a, money(s.money.cash));
    text(this.cash.b, signed(net));
    flag(this.cash.b, 'good', net >= 0);
    flag(this.cash.b, 'bad', net < 0);
    text(this.guests.a, count(shoppersInside(s)));
    const happy = satisfaction(s);
    text(this.happy.a, percent(happy));
    const look = moodIcon(happy);
    if (look !== this.face) {
      this.face = look;
      this.happy.lead.replaceChildren(icon(look));
    }
    const day = Math.min(RUN_DAYS, dayOf(s.tick));
    text(this.debt.a, s.money.debt > 0 ? `${short(s.money.debt)} owed` : 'Debt paid');
    text(this.debt.b, `Day ${day} of ${RUN_DAYS}`);
    const r = s.reputation;
    const stars = Math.round(((r.commercial + r.people + r.quality) / 3) * 5);
    if (stars !== this.stars) {
      this.stars = stars;
      this.rep.replaceChildren(...Array.from({ length: 5 }, (_, i) => icon('star', i < stars ? '' : 'off')));
    }
    this.axes[0].set(r.commercial);
    this.axes[1].set(r.people);
    this.axes[2].set(r.quality);
    text(this.clock, `${weekdayName(day)} ${formatClock(s.tick)}`);
    const { rain, snowfall, daylight } = this.outside();
    const w = snowfall > 0.35 ? 'snow' : rain > 0.4 ? 'rain' : daylight < 0.25 ? 'moon' : 'sun';
    if (w !== this.weather) {
      this.weather = w;
      this.sky.replaceChildren(icon(w));
      css(this.sky.firstElementChild as SVGElement, 'color', w === 'sun' ? 'var(--amber)' : '#b9cbd8');
    }
    this.speed.update();
  }
}
