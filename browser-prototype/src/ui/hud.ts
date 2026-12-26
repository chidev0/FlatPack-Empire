/** The interface: owns every panel, routes keys, and decides who gets the mouse. */
import type { Face, Game } from '../app/game.ts';
import type { Session } from '../app/session.ts';
import { same, type Target } from '../app/targets.ts';
import { anchorOf } from '../app/targets.ts';
import type { Foley, Sound } from '../audio/sound.ts';
import type { Intent } from '../commands/types.ts';
import { type Level, UPPER_Y } from '../sim/layout.ts';
import type { SimState } from '../sim/types.ts';
import { FloorBar, TabletBar } from './bars.ts';
import { type CardView, cardFor, promptFor } from './card.ts';
import { css, div, flag, ring, span, text } from './dom.ts';
import { percent } from './format.ts';
import { Forms } from './forms.ts';
import { icon, type IconName } from './icons.ts';
import { act } from './kit.ts';
import { Menu } from './menu.ts';
import { Minimap } from './minimap.ts';
import { Dock, type PageId, Pages } from './pages.ts';
import { Alarm, Alerts, Delivery, Feed, middle, Overview, Tasks, WorkList } from './panels.ts';
import { Radial } from './radial.ts';
import { Radio } from './radio.ts';

const CARD_REACH = 6.5;

export class Hud implements Face {
  readonly game: Game;
  readonly session: Session;
  readonly sound: Sound;
  readonly root: HTMLElement;
  readonly menu: Menu;
  readonly radio: Radio;
  readonly forms: Forms;
  readonly pages: Pages;
  private readonly radial: Radial;
  /** The memory someone just drew on, so the card can show which one it was. */
  recalled: number | null = null;
  /** Something full-screen is up that is not part of a shift: the title, the loader. */
  covered = false;
  private readonly parts: { update(s: SimState): void }[];
  private readonly alarm: Alarm;
  private readonly tasks: Tasks;
  private readonly feed: Feed;
  private readonly map: Minimap;
  private readonly plan: Minimap;
  private readonly right: HTMLElement;
  private readonly float = div('float');
  private readonly dot = div('dot');
  private readonly prompt = div('glass prompt');
  private readonly promptKey = span('key fill', 'E');
  private readonly promptText = span();
  private readonly promptNote = document.createElement('small');
  private readonly gauge = ring(40, 3);
  private readonly placing = div('glass placing hide');
  private readonly placeLine = span();
  private readonly placeGap = document.createElement('b');
  private readonly placeEye = document.createElement('b');
  private readonly placeIcon = span();
  private readonly toasts = div('toasts');
  private readonly badges = div('badges');
  private readonly laneBadges = new Map<number, HTMLElement>();
  private card: { target: Target; view: CardView; peek: boolean } | null = null;
  private wait = 0;
  private lockWanted = false;

  constructor(game: Game, sound: Sound, root: HTMLElement) {
    this.game = game;
    this.session = game.session;
    this.sound = sound;
    this.root = root;
    game.face = this;
    this.radio = new Radio(this);
    this.menu = new Menu(this);
    this.forms = new Forms(this);
    this.pages = new Pages(this);
    this.radial = new Radial(this);
    this.alarm = new Alarm(this);
    this.tasks = new Tasks(this);
    this.feed = new Feed(this);
    const go = (x: number, z: number, level: Level): void => this.show(x, z, null, level);
    this.map = new Minimap(game, go);
    this.plan = new Minimap(game, go, false);

    const [floorBar, tabletBar] = [new FloorBar(this), new TabletBar(this)];
    const [alerts, works, delivery, overview, dock] = [new Alerts(this), new WorkList(this), new Delivery(this), new Overview(this), new Dock(this)];
    overview.slot.appendChild(this.plan.el);
    this.parts = [floorBar, tabletBar, this.tasks, this.feed, alerts, works, delivery, overview, dock];

    this.right = div('right', this.alarm.el, div('space'), this.map.el);
    this.prompt.append(div('hold', this.promptKey, this.gauge.el), this.promptText, this.promptNote);
    this.placing.append(
      Object.assign(div('line', this.placeIcon, this.placeLine)),
      div('facts', span('', 'Gap at the turn ', this.placeGap), span('', 'Catches the eye ', this.placeEye)),
      div('keys', span('', span('key tiny', 'Click'), 'put it down'), span('', span('key tiny', 'Q'), 'turn it'), span('', span('key tiny', 'Esc'), 'leave it')),
    );
    root.append(
      div('view floor', floorBar.el, div('left a', this.tasks.el), div('left b', this.feed.el), this.right, this.dot, this.prompt),
      div('view tablet', this.badges, tabletBar.el, div('left a', alerts.el, works.el), div('left b', delivery.el), overview.el, dock.el),
      this.float,
      this.radio.margo,
      this.placing,
      this.radio.el,
      this.pages.el,
      this.radial.el,
      this.menu.el,
      this.toasts,
      this.forms.el,
    );
    if (game.stage.tier !== 'high') root.classList.add('plain-glass');
    this.session.on('ticket', (t) => {
      const kind = t.items[0].status;
      sound.ui(kind === 'EXECUTED' ? 'good' : kind === 'REFUSED' || kind === 'BLOCKED' ? 'deny' : 'paper');
      // A question needs a mouse to answer it.
      if (t.until === Infinity) this.game.input.unlock();
    });
    this.session.on('undone', (words) => this.toast(words, 'undo'));
    this.session.on('reset', () => {
      this.dropCard();
      this.recalled = null;
      this.pages.close();
      this.wait = 0;
    });
  }

  // ------------------------------------------------------------ helpers the panels use

  act(name: IconName, label: string, go: () => void, o: { intent?: Intent; note?: string; hot?: boolean; paper?: boolean } = {}): HTMLButtonElement {
    return act(name, label, () => {
      this.sound.ui('tap');
      go();
    }, o);
  }
  toast(words: string, name: IconName = 'check', seconds = 2.8, sound: Foley | null = null): void {
    const node = div('glass toast', icon(name), words);
    this.toasts.appendChild(node);
    while (this.toasts.childElementCount > 3) this.toasts.firstElementChild?.remove();
    setTimeout(() => {
      node.classList.add('leaving');
      setTimeout(() => node.remove(), 190);
    }, seconds * 1000);
    if (sound) this.sound.ui(sound);
  }
  flip(): void {
    this.sound.ui('whoosh');
    this.radio.close();
    this.game.toggleView();
  }
  openPage(id: PageId): void {
    if (this.game.rig.mode === 'floor') this.flip();
    this.pages.open(id);
  }
  /** Draw attention to a spot: turn your head on foot, fly there on the tablet. */
  show(x: number, z: number, target: Target | null, level: Level = 0): void {
    this.sound.ui('tap');
    const { rig } = this.game;
    if (rig.mode === 'floor') rig.glanceAt(x, level * UPPER_Y + 1.2, z);
    else {
      rig.focus(x, z, 52, level);
      this.game.select(target);
    }
  }
  /** Put the tablet away and follow the line there. */
  visit(t: Target): void {
    const p = anchorOf(t, this.session.state, this.game.world.crowd);
    if (!p) return;
    const [x, z] = { rack: [middle(t.kind === 'rack' ? t.zone : 'BAY_1').x, middleZ(t)], lane: [p.x - 1.5, 13.6], dock: [p.x - 1.9, -28], zone: [p.x, p.z], desk: [p.x, p.z + 2], staff: [p.x, p.z], shopper: [p.x, p.z], valve: [p.x, p.z + 1.2], spill: [p.x, p.z], switch: [p.x, p.z], lift: [p.x - 1.4, p.z] }[t.kind];
    this.game.select(null);
    this.pages.close();
    this.game.lead(x, z, p.y > UPPER_Y ? 1 : 0, t.kind);
  }

  /** Give the mouse back to the eyes, if the eyes had it. */
  regrab(): void {
    if (this.lockWanted && this.game.rig.mode === 'floor' && !this.busy && !this.radio.open && !this.session.promise && !this.session.tickets.some((t) => t.until === Infinity)) this.game.input.lock();
  }

  get busy(): boolean {
    return this.covered || this.forms.open || this.menu.open;
  }

  /** V: go along with whoever this is, or come back to your own shoes. */
  eyeOn(): void {
    const { game } = this;
    const person = [game.hover, game.selected].find((t) => t?.kind === 'staff' || t?.kind === 'shopper') ?? null;
    const other = person && game.tail && game.tail.key !== (person.kind === 'staff' ? person.id : `s${person.kind === 'shopper' ? person.id : 0}`);
    if (game.tail && !other) {
      if (game.along) game.letGo();
      else game.rejoin();
    } else if (!game.follow(person)) {
      this.toast('Nobody on the road just now', 'eye');
      return;
    }
    this.sound.ui('whoosh');
  }

  // ------------------------------------------------------------ keys

  key(code: string): boolean {
    if (this.covered) return false;
    if (this.forms.open) return this.forms.key(code);
    if (code === 'Escape') return this.escape();
    if (this.menu.open) return false;
    const { session, game } = this;
    const on = (f: () => void, sound: Foley = 'tick'): true => {
      f();
      this.sound.ui(sound);
      return true;
    };
    switch (code) {
      case 'Tab':
        this.flip();
        return true;
      case 'Slash':
      case 'Enter':
      case 'NumpadEnter':
        this.radio.show();
        return true;
      case 'KeyR':
        this.radial.press();
        return true;
      case 'KeyT':
        return on(() => this.tasks.fold());
      case 'KeyF':
        return on(() => this.feed.fold());
      case 'KeyM':
        if (this.pages.at === 'money') this.pages.close();
        else this.openPage('money');
        return true;
      case 'Digit1':
        return on(() => session.setSpeed(1));
      case 'Digit2':
        return on(() => session.setSpeed(2));
      case 'Digit3':
        return on(() => session.setSpeed(4));
      case 'Digit0':
        return on(() => session.skipToOpening());
      case 'Space':
        return on(() => session.togglePause());
      case 'KeyV':
        this.eyeOn();
        return true;
      case 'KeyZ':
        return session.undo ? on(() => session.takeBack(), 'undo') : false;
      case 'KeyY':
        return this.radio.settle(true);
      case 'KeyN':
        return this.radio.settle(false);
      case 'Home':
        game.rig.showAll();
        return true;
    }
    return false;
  }
  keyUp(code: string): void {
    if (code === 'KeyR') this.radial.release();
  }
  private escape(): boolean {
    if (this.menu.open) this.menu.toggle();
    else if (this.radial.open) this.radial.cancel();
    else if (this.game.placing) this.game.cancelDesk();
    else if (this.pages.at) this.pages.close();
    else if (this.game.tail) this.game.letGo();
    else if (this.game.selected) this.game.select(null);
    else return false;
    this.sound.ui('close');
    return true;
  }

  // ------------------------------------------------------------ cards

  private dropCard(): void {
    this.card?.view.el.remove();
    this.card = null;
  }

  private cards(s: SimState): void {
    const { game } = this;
    const floor = game.rig.mode === 'floor';
    let { selected } = game;
    // You can't hold a conversation from across the hall.
    if (floor && selected) {
      const p = anchorOf(selected, s, game.world.crowd);
      if (!p || Math.hypot(p.x - game.rig.x, p.z - game.rig.z) > (selected.kind === 'dock' ? 12 : selected.kind === 'rack' ? 26 : CARD_REACH)) {
        game.select(null);
        selected = null;
      }
    }
    const glance = floor && !selected && !game.placing && (game.hover?.kind === 'staff' || game.hover?.kind === 'shopper') ? game.hover : null;
    const want = game.placing || this.pages.at ? null : (selected ?? glance);
    if (!want) {
      this.dropCard();
      return;
    }
    if (!this.card || !same(this.card.target, want)) {
      this.dropCard();
      const view = cardFor(this, want);
      if (!view) return;
      this.recalled = null;
      this.card = { target: want, view, peek: false };
    }
    const host = floor ? this.right : this.float;
    if (this.card.view.el.parentElement !== host) {
      if (floor) this.right.insertBefore(this.card.view.el, this.right.children[1]);
      else this.float.appendChild(this.card.view.el);
    }
    flag(this.card.view.el, 'peek', selected === null);
    if (!this.card.view.update(s)) {
      game.select(null);
      this.dropCard();
    }
  }

  /** On the tablet the card hangs beside the thing it is about. */
  private hang(): void {
    if (!this.card || this.game.rig.mode !== 'tablet') return;
    const p = anchorOf(this.card.target, this.session.state, this.game.world.crowd);
    if (!p) return;
    const at = this.game.project(p.x, p.y, p.z);
    const node = this.card.view.el;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const [w, h] = [node.offsetWidth, node.offsetHeight];
    const x = Math.max(18.5 * rem, Math.min(innerWidth - w - rem, at.x + 1.4 * rem));
    const y = Math.max(4 * rem, Math.min(innerHeight - h - (x + w > innerWidth - 29 * rem ? 17.5 : 7) * rem, at.y - 2 * rem));
    css(this.float, 'transform', `translate(${Math.round(x)}px, ${Math.round(y)}px)`);
  }

  private lanes(s: SimState): void {
    for (const lane of s.lanes) {
      const on = lane.open && lane.longQueue && this.game.rig.mode === 'tablet';
      let node = this.laneBadges.get(lane.id);
      if (!on) {
        if (node) flag(node, 'hide', true);
        continue;
      }
      if (!node) {
        node = div('queue-badge', icon('people', 's'), 'Long queue');
        node.addEventListener('click', () => this.game.select({ kind: 'lane', id: lane.id }));
        this.laneBadges.set(lane.id, node);
        this.badges.appendChild(node);
      }
      flag(node, 'hide', false);
      const p = anchorOf({ kind: 'lane', id: lane.id }, s, this.game.world.crowd);
      if (!p) continue;
      const at = this.game.project(p.x, p.y + 0.6, p.z);
      css(node, 'transform', `translate(-50%, -100%) translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`);
    }
  }

  // ------------------------------------------------------------ frames

  frame(dt: number): void {
    const { game, session, root } = this;
    const s = session.state;
    const { rig } = game;
    if (root.dataset.view !== rig.mode) root.dataset.view = rig.mode;
    const quiet = this.covered || game.shot !== null ? '1' : '0';
    if (root.dataset.quiet !== quiet) root.dataset.quiet = quiet;
    for (const [key, on] of [['page', this.pages.at !== null], ['wheel', this.radial.open], ['menu', this.menu.open]] as const) if (root.dataset[key] !== (on ? '1' : '0')) root.dataset[key] = on ? '1' : '0';
    if (game.input.locked) this.lockWanted = true;
    else if (this.menu.open) this.lockWanted = false;

    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.14;
      for (const p of this.parts) p.update(s);
      this.radio.update(s);
      this.cards(s);
      this.alarm.update(s, this.card !== null && !this.card.view.el.classList.contains('peek'));
      this.pages.update(s);
      this.forms.update();
    }
    this.sound.frame(dt);
    this.radio.frame(dt);
    this.radial.frame(dt);
    if (rig.mode === 'floor') this.map.frame(game.time);
    else this.plan.frame(game.time);
    this.hang();
    this.lanes(s);
    this.centre(s);
  }

  private centre(s: SimState): void {
    const { game } = this;
    const t = game.rig.mode === 'floor' && !game.placing && !this.radio.open && !game.rig.travelling && !this.radial.open ? game.hover : null;
    const ask = t && !same(t, game.selected) ? promptFor(s, t) : null;
    flag(this.dot, 'on', t !== null);
    flag(this.dot, 'hide', game.rig.mode !== 'floor' || this.radial.open);
    flag(this.prompt, 'hide', ask === null);
    if (ask) {
      text(this.promptText, ask.text);
      text(this.promptNote, ask.hold && !game.holding ? `Hold${ask.note ? ` · ${ask.note}` : ''}` : ask.note);
      this.gauge.set(game.holding?.share ?? 0);
    }
    const p = game.placing;
    flag(this.placing, 'hide', p === null);
    if (p) {
      const { check } = p;
      text(this.placeLine, check.reason || (check.blocksTrolley ? 'Trolleys can’t make that turn' : 'Good spot'));
      this.placeLine.className = !check.legal ? 'bad' : check.blocksTrolley ? 'warnc' : 'good';
      text(this.placeGap, `${check.gap.toFixed(1)} m of 2.1 m`);
      text(this.placeEye, percent(check.appeal));
      const name = !check.legal ? 'close' : check.blocksTrolley ? 'alert' : 'check';
      if (this.placeIcon.dataset.n !== name) {
        this.placeIcon.dataset.n = name;
        this.placeIcon.replaceChildren(icon(name));
      }
    }
  }
}

const middleZ = (t: Target): number => (t.kind === 'rack' ? middle(t.zone).z : 0);
