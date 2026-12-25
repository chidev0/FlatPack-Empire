/** Eight orders at arm's length. Hold R, flick, let go. Or tap it and take your time. */
import type { Intent } from '../commands/types.ts';
import { SPEC } from '../commands/gate.ts';
import { SKUS, type Sku } from '../sim/catalog.ts';
import { flooding } from '../sim/incidents.ts';
import { fillRatio, reserveUnits } from '../sim/inventory.ts';
import { ZONES } from '../sim/layout.ts';
import { truckAt } from '../sim/logistics.ts';
import { skuForZone, staffById, zoneForSku } from '../sim/tasks.ts';
import { button, css, div, el, fill, flag, span, text } from './dom.ts';
import type { Hud } from './hud.ts';
import { icon, type IconName } from './icons.ts';
import { face } from './kit.ts';

interface Order {
  icon: IconName;
  label: string;
  who: string;
  intent: Intent;
  slots: Record<string, unknown>;
}
const RISK = { R0: '', R1: 'Undo within 5 seconds', R2: 'Costs something to get wrong', R3: 'Needs your signature' } as const;

function orders(hud: Hud): Order[] {
  const s = hud.session.state;
  const wet = flooding(s);
  const look = hud.game.hover ?? hud.game.selected;
  const spare = s.lanes.find((l) => !l.open && l.wide) ?? s.lanes.find((l) => !l.open);
  const idle = s.lanes.find((l) => l.open && !l.wide && l.queue.size() === 0);
  const facing = look?.kind === 'rack' ? skuForZone(look.zone) : null;
  const thin = [...SKUS].filter((k) => k !== 'BISTRO-PLATE' && !(k === 'BIRCH-PALLET' && wet) && reserveUnits(s, k) > 0).sort((a, b) => fillRatio(s, a) - fillRatio(s, b))[0] as Sku | undefined;
  const fillUp = facing && !(facing === 'BIRCH-PALLET' && wet) ? facing : (thin ?? 'SHELF-70');
  const mark = facing ?? 'SHELF-70';
  const cut = s.priceMultiplier[mark] < 0.99;
  const dock = ([2, 1, 3] as const).find((d) => (truckAt(s, d)?.cargo.size() ?? 0) > 0);
  const late = look?.kind === 'staff' ? look.id : 'dana';
  const out: Order[] = [
    wet && !s.closed.BAY_1
      ? { icon: 'exit', label: 'Clear Bay 1', who: 'kovacs', intent: 'EVACUATE_ZONE', slots: { zone: 'BAY_1' } }
      : s.closed.BAY_1 !== undefined
        ? { icon: 'door', label: 'Reopen Bay 1', who: 'kovacs', intent: 'REOPEN_ZONE', slots: { zone: 'BAY_1' } }
        : { icon: 'broom', label: 'Sweep the entrance', who: 'dana', intent: 'CLEAN_ZONE', slots: { zone: 'ENTRANCE' } },
    spare ? { icon: 'queue', label: `Open Checkout ${spare.id}`, who: 'soren', intent: 'OPEN_LANE', slots: { lane: spare.id } } : { icon: 'queue', label: `Close Checkout ${idle?.id ?? 1}`, who: 'soren', intent: 'CLOSE_LANE', slots: { lane: idle?.id ?? 1 } },
    { icon: 'box', label: `Restock ${ZONES[zoneForSku(fillUp)].label}`, who: 'priya', intent: 'RESTOCK', slots: { zone: zoneForSku(fillUp) } },
    { icon: 'price', label: cut ? `${mark} full price` : `${mark} −20%`, who: 'dana', intent: 'UPDATE_PRICE', slots: { sku: mark, multiplier: cut ? Math.round(1000 / s.priceMultiplier[mark]) / 1000 : 0.8 } },
    { icon: 'clock', label: `${staffById(s, late)?.name ?? 'Dana'} stays late`, who: late, intent: 'ORDER_OVERTIME', slots: { staff: late, hours: 4 } },
    { icon: 'moon', label: 'Night shift', who: 'kovacs', intent: 'OPEN_NIGHT_SHIFT', slots: {} },
    dock ? { icon: 'truck', label: `All hands to Dock ${dock}`, who: 'kovacs', intent: 'PRIORITIZE_UNLOAD', slots: { dock } } : { icon: 'truck', label: `Reorder ${mark}`, who: 'priya', intent: 'REORDER_STOCK', slots: { sku: mark, pallets: 4 } },
    wet
      ? { icon: 'up', label: 'Lift the birch', who: 'kovacs', intent: 'MOVE_INVENTORY', slots: { category: 'birch', target: 'upper_racks' } }
      : { icon: 'door', label: s.docksOpen[1] ? 'Shut Dock 1' : 'Open Dock 1', who: 'kovacs', intent: 'SET_DOCK', slots: { dock: 1, open: !s.docksOpen[1] } },
  ];
  return out;
}

export class Radial {
  readonly el: HTMLElement;
  open = false;
  private readonly hud: Hud;
  private readonly wheel = div('wheel');
  private readonly hub = div('hub');
  private readonly title = el('b');
  private readonly risk = span();
  private readonly portrait = span();
  private readonly tones: HTMLElement[];
  private list: Order[] = [];
  private spokes: HTMLElement[] = [];
  private pick = -1;
  private aim = { x: 0, y: 0 };
  private since = 0;
  private held = false;

  constructor(hud: Hud) {
    this.hud = hud;
    this.tones = (['calm', 'firm'] as const).map((t) =>
      button('', t === 'calm' ? 'Calm' : 'Firm', () => {
        hud.session.tone = t;
        this.tone();
        hud.sound.ui('tick');
      }),
    );
    this.hub.append(this.portrait, this.title, this.risk, div('duo', ...this.tones));
    this.el = div('radial hide', this.wheel, this.hub);
    this.el.addEventListener('pointermove', (e) => {
      const r = this.el.getBoundingClientRect();
      this.aim = { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
      this.choose();
    });
    this.el.addEventListener('pointerup', (e) => {
      if ((e.target as HTMLElement).closest('.duo')) return;
      if (this.pick >= 0) this.give();
      else this.cancel();
    });
  }
  private tone(): void {
    this.tones.forEach((b, i) => flag(b, 'on', (i === 0) === (this.hud.session.tone === 'calm')));
  }

  press(): void {
    if (this.open) {
      this.cancel();
      return;
    }
    if (this.hud.session.state.status === 'ENDED') return;
    this.open = this.held = true;
    this.since = performance.now();
    this.aim = { x: 0, y: 0 };
    this.pick = -1;
    this.list = orders(this.hud);
    this.spokes = this.list.map((o, i) => {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const node = div(`spoke ${SPEC[o.intent].level}`, span('disc', icon(o.icon)), span('name', o.label));
      css(node, 'left', `${50 + Math.cos(a) * 36}%`);
      css(node, 'top', `${50 + Math.sin(a) * 37}%`);
      css(node, 'animation-delay', `${i * 14}ms`);
      return node;
    });
    fill(this.wheel, ...this.spokes);
    this.tone();
    this.words();
    flag(this.el, 'hide', false);
    this.hud.game.steer = (dx, dy) => {
      this.aim.x += dx * 520;
      this.aim.y += dy * 520;
      const l = Math.hypot(this.aim.x, this.aim.y);
      if (l > 150) {
        this.aim.x *= 150 / l;
        this.aim.y *= 150 / l;
      }
      this.choose();
    };
    this.hud.sound.ui('open');
  }
  /** Letting go of R gives the order you are pointing at. A quick tap leaves the wheel open. */
  release(): void {
    if (!this.open || !this.held) return;
    this.held = false;
    if (this.pick >= 0) this.give();
    else if (performance.now() - this.since > 320) this.cancel();
    else this.hud.game.input.unlock();
  }
  cancel(): void {
    if (!this.open) return;
    this.open = this.held = false;
    this.hud.game.steer = null;
    flag(this.el, 'hide', true);
    this.hud.sound.ui('close');
    this.hud.regrab();
  }
  private give(): void {
    const o = this.list[this.pick];
    this.open = this.held = false;
    this.hud.game.steer = null;
    flag(this.el, 'hide', true);
    this.hud.sound.ui('send');
    this.hud.session.order(o.intent, o.slots, o.who);
    this.hud.regrab();
  }
  private choose(): void {
    const l = Math.hypot(this.aim.x, this.aim.y);
    const dead = this.hud.game.input.locked ? 34 : this.hub.offsetWidth / 2;
    const at = l < dead ? -1 : Math.round((Math.atan2(this.aim.y, this.aim.x) + Math.PI / 2) / (Math.PI / 4) + 8) % 8;
    if (at === this.pick) return;
    this.pick = at;
    this.spokes.forEach((n, i) => flag(n, 'on', i === at));
    if (at >= 0) this.hud.sound.ui('tick');
    this.words();
  }
  private words(): void {
    const o = this.list[this.pick];
    const s = this.hud.session.state;
    this.portrait.replaceChildren(...(o ? [face(o.who, staffById(s, o.who)?.name ?? o.who, 'm')] : []));
    text(this.title, o ? o.label : 'Give an order');
    text(this.risk, o ? `${staffById(s, o.who)?.name ?? ''}. ${RISK[SPEC[o.intent].level]}` : this.held ? 'Point and let go' : 'Pick one, or press R again');
  }
  frame(_dt: number): void {
    if (!this.open) return;
    if (!this.held && this.pick < 0) this.words();
  }
}

