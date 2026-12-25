/** Settings, controls, and starting over. */
import { SCENARIOS } from '../scenarios/index.ts';
import type { LayoutId } from '../sim/display.ts';
import { LAYOUTS } from '../sim/display.ts';
import type { ScenarioId } from '../sim/types.ts';
import { button, div, el, flag, span } from './dom.ts';
import type { Hud } from './hud.ts';
import { icon } from './icons.ts';

const KEYS: [string, string][] = [
  ['W A S D', 'Walk (Shift to hurry)'],
  ['Mouse', 'Look. Click the store to take hold'],
  ['E', 'Talk, inspect. Hold to use your hands'],
  ['Tab', 'Floor or tablet'],
  ['/', 'Radio the crew'],
  ['R', 'Quick orders'],
  ['Z', 'Undo, for five seconds'],
  ['Y / N', 'Mean a promise, or not'],
  ['T / F / M', 'Tasks, feed, ledger'],
  ['1 2 3', 'Speed'],
  ['Space', 'Pause'],
  ['Tablet', 'Drag, scroll, right-drag to turn'],
  ['Esc', 'Close whatever is open'],
];

export class Menu {
  readonly el: HTMLElement;
  open = false;
  private readonly hud: Hud;
  private layout: LayoutId = 'aisle';
  private readonly keys: HTMLElement;

  constructor(hud: Hud) {
    this.hud = hud;
    const { session, sound, game } = hud;
    const shift = (id: ScenarioId): HTMLElement => {
      const s = SCENARIOS[id];
      return button('scene', [el('b', '', s.label), span('', s.when)], () => {
        session.load(id, id === 'day-one' ? 'tucked' : this.layout);
        this.toggle();
      });
    };
    const layouts = div('duo');
    const pick = (id: LayoutId): HTMLElement => {
      const b = button('', LAYOUTS[id].label, () => {
        this.layout = id;
        for (const c of layouts.children) flag(c, 'on', c === b);
      });
      flag(b, 'on', id === this.layout);
      return b;
    };
    layouts.append(pick('aisle'), pick('tucked'));

    const volume = el('input');
    Object.assign(volume, { type: 'range', min: '0', max: '1', step: '0.05', value: String(sound.level) });
    volume.setAttribute('aria-label', 'Volume');
    volume.addEventListener('input', () => sound.setLevel(Number(volume.value)));
    const mute = button('square', icon('sound'), () => {
      sound.setOn(!sound.on);
      mute.replaceChildren(icon(sound.on ? 'sound' : 'mute'));
    }, 'Sound on or off');
    const mouse = el('input');
    Object.assign(mouse, { type: 'range', min: '0.4', max: '2.2', step: '0.1', value: '1' });
    mouse.setAttribute('aria-label', 'Mouse speed');
    mouse.addEventListener('input', () => (game.input.sensitivity = Number(mouse.value)));
    const tier = div('duo', ...(['low', 'medium', 'high'] as const).map((q) => {
      const b = button('', q[0].toUpperCase() + q.slice(1), () => {
        const url = new URL(location.href);
        url.searchParams.set('quality', q);
        location.href = url.href;
      });
      flag(b, 'on', game.stage.tier === q);
      return b;
    }));

    this.keys = div('keys', ...KEYS.map(([k, what]) => div('', span('key tiny', k), span('', what))));
    this.el = div(
      'glass menu hide',
      el('h3', '', 'Start a shift'),
      div('scenes', shift('bay1-flood'), shift('day-one')),
      div('opt', span('', 'Flood layout'), layouts),
      el('h3', '', 'Settings'),
      div('opt', span('', 'Sound'), div('dial', div('rail plain', volume)), mute),
      div('opt', span('', 'Mouse'), div('dial', div('rail plain', mouse))),
      div('opt', span('', 'Picture'), tier),
      el('h3', '', 'Controls'),
      this.keys,
    );
    session.on('reset', () => {
      if (session.scenario === 'bay1-flood') pickLayout(layouts, session.layout);
      this.layout = session.layout;
    });
  }

  toggle(help = false): void {
    if (this.open && help) {
      this.keys.scrollIntoView({ block: 'end' });
      return;
    }
    this.open = !this.open;
    flag(this.el, 'hide', !this.open);
    if (this.open) {
      this.hud.game.input.unlock();
      this.hud.radio.close();
    }
    this.hud.sound.ui(this.open ? 'open' : 'close');
  }
}

const pickLayout = (host: HTMLElement, id: LayoutId): void => {
  [...host.children].forEach((c, i) => flag(c, 'on', (i === 0) === (id === 'aisle')));
};
