/** The first page. A shelf puts itself together while the store loads, then the page turns into the title. */
import type { Game } from '../app/game.ts';
import type { Session } from '../app/session.ts';
import type { Sound } from '../audio/sound.ts';
import type { ScenarioId } from '../sim/types.ts';
import { button, div, el, flag, span, svg, text } from './dom.ts';
import type { Hud } from './hud.ts';
import { crown, icon } from './icons.ts';

type V3 = [number, number, number];
interface Part {
  /** Corner and size, in centimetres-ish. */
  at: V3;
  size: V3;
  /** Where it waits before it is needed. */
  from: V3;
  when: [number, number];
}

const T = 5;
const [W, H, D] = [104, 150, 40];
const row = (H - T) / 3;
/** Back to front, bottom to top: the order you would draw them, not build them. */
const PARTS: Part[] = [
  { at: [0, 0, 0], size: [T, H, D], from: [-74, 0, 0], when: [0.1, 0.3] },
  { at: [T, 0, 0], size: [W - 2 * T, T, D], from: [0, 0, 0], when: [0, 0.02] },
  { at: [W / 2 - T / 2, T, 0], size: [T, row - T, D], from: [0, 0, 92], when: [0.34, 0.5] },
  { at: [T, row, 0], size: [W - 2 * T, T, D], from: [0, 0, 104], when: [0.42, 0.6] },
  { at: [W / 2 - T / 2, row + T, 0], size: [T, row - T, D], from: [0, 0, 92], when: [0.5, 0.68] },
  { at: [T, row * 2, 0], size: [W - 2 * T, T, D], from: [0, 0, 104], when: [0.58, 0.76] },
  { at: [W / 2 - T / 2, row * 2 + T, 0], size: [T, row - T, D], from: [0, 0, 92], when: [0.66, 0.84] },
  { at: [W - T, 0, 0], size: [T, H, D], from: [78, 0, 0], when: [0.2, 0.42] },
  { at: [-1, H, -1], size: [W + 2, T, D + 2], from: [0, 64, 0], when: [0.84, 1] },
];

const [CX, CY] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
const flat = ([x, y, z]: V3): [number, number] => [(x - z) * CX, (x + z) * CY - y];
const path = (...p: V3[]): string => `M${p.map((v) => flat(v).map((n) => n.toFixed(1)).join(' ')).join('L')}Z`;

function drawBox([x, y, z]: V3, [w, h, d]: V3): SVGElement {
  const [X, Y, Z] = [x + w, y + h, z + d];
  return svg(
    'g',
    { class: 'part' },
    svg('path', { d: path([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]) }),
    svg('path', { class: 'side', d: path([X, y, Z], [X, y, z], [X, Y, z], [X, Y, Z]) }),
    svg('path', { class: 'top', d: path([x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]) }),
  );
}

const smooth = (t: number): number => {
  const k = Math.max(0, Math.min(1, t));
  return k * k * (3 - 2 * k);
};

export class Booklet {
  readonly el: HTMLElement;
  private readonly cover = div('cover');
  private readonly step = div('step num', '1');
  private readonly what = div('foot', 'Finding the hex key');
  private readonly page = div('pageno', '0%');
  private readonly nodes: { g: SVGElement; guide: SVGElement; part: Part }[];
  private goal = 0;
  private shown = 0;
  private whole: (() => void) | null = null;
  private last = performance.now();
  private live = true;

  constructor(root: HTMLElement) {
    const guides = svg('g');
    const things = svg('g');
    this.nodes = PARTS.map((part) => {
      const g = drawBox(part.at, part.size);
      const mid: V3 = [part.at[0] + part.size[0] / 2, part.at[1] + part.size[1] / 2, part.at[2] + part.size[2] / 2];
      const [x1, y1] = flat(mid);
      const [x2, y2] = flat([mid[0] + part.from[0], mid[1] + part.from[1], mid[2] + part.from[2]]);
      const guide = svg('line', { x1, y1, x2, y2, class: 'guide' });
      guides.appendChild(guide);
      things.appendChild(g);
      return { g, guide, part };
    });
    this.el = div(
      'booklet',
      div('leaf', div('build', this.step, svg('svg', { viewBox: '-150 -240 330 390' }, guides, things), this.what, this.page), this.cover),
      div('edge'),
    );
    root.appendChild(this.el);
    this.draw(0);
    const loop = (t: number): void => {
      if (!this.live) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      // A long bake arrives in lumps. The hands putting the shelf together don't.
      const lead = this.goal - this.shown;
      this.shown = Math.min(this.goal, this.shown + Math.max(lead * 3.2, this.goal >= 1 ? 1.5 : 0.1) * dt);
      this.draw(this.shown);
      if (this.shown >= 0.9995 && this.whole) {
        this.whole();
        this.whole = null;
      }
    };
    requestAnimationFrame(loop);
  }

  progress(share: number, words: string): void {
    this.goal = Math.max(this.goal, Math.min(1, share));
    text(this.what, words);
  }
  /** Resolves once the last panel has gone on. */
  finish(): Promise<void> {
    this.progress(1, 'No screws left over');
    return new Promise((ok) => (this.whole = () => setTimeout(ok, 260)));
  }
  private draw(p: number): void {
    for (const { g, guide, part } of this.nodes) {
      const [a, b] = part.when;
      const k = smooth((p - a) / (b - a));
      const [dx, dy] = flat([part.from[0] * (1 - k), part.from[1] * (1 - k), part.from[2] * (1 - k)]);
      g.setAttribute('transform', `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);
      const near = smooth((p - a + 0.16) / 0.12);
      g.setAttribute('opacity', near.toFixed(2));
      guide.setAttribute('opacity', (near * (1 - smooth((k - 0.7) / 0.3))).toFixed(2));
    }
    text(this.step, p < 0.32 ? 1 : p < 0.84 ? 2 : 3);
    text(this.page, `${Math.round(p * 100)}%`);
  }

  /** The page folds back to the left and becomes the title. */
  open(start: (id: ScenarioId) => void): void {
    this.live = false;
    const shift = (id: ScenarioId, cls: string, name: string, words: string, when: string): HTMLElement => button(`shift ${cls}`, [el('b', '', name), span('', words), el('small', '', when), icon('right')], () => start(id));
    this.cover.append(
      div('tile', crown()),
      el('h1', '', 'Flatpack', el('br'), 'Empire'),
      el('p', 'lede', 'You have 90 days to save a furniture store. The people who work there will remember how you did it.'),
      div(
        'shifts',
        shift('bay1-flood', 'main', 'Bay 1 Flood', 'A pipe has gone over the birch, Pallas is filming the docks, and Dana has something to say to you.', 'Day 54, Saturday, 11:42'),
        shift('day-one', '', 'Day 1', 'Ilse’s keys, $18,500 in the till and $300,000 owed. Find out what still works.', 'Tuesday, 08:00'),
      ),
      div('fine', span('', span('key tiny', 'WASD'), 'walk'), span('', span('key tiny', 'Tab'), 'tablet'), span('', span('key tiny', '/'), 'radio'), span('', 'Better with sound')),
    );
    this.el.classList.add('open');
  }
  leave(): void {
    this.live = false;
    this.el.classList.add('away');
    setTimeout(() => this.el.remove(), 900);
  }
}

/** Slow looks around the store, for as long as nobody has started a shift. */
const LOOKS: { from: [number, number, number]; to: [number, number, number]; at: [number, number, number]; fov: number }[] = [
  { from: [-32.1, 1.78, -7.6], to: [-32.5, 1.72, -4.4], at: [-34.7, 1.7, 14], fov: 52 },
  { from: [3.6, 1.78, 22], to: [1.5, 1.66, 19.5], at: [-9.6, 1.4, 7], fov: 52 },
  { from: [-1.4, 1.78, 18.6], to: [-0.4, 1.7, 16.4], at: [4.6, 2.3, 8], fov: 54 },
  { from: [11.2, 2.3, 4.6], to: [13, 2.15, 5.6], at: [41.6, 2.4, 16.4], fov: 42 },
];
const HOLD = 13;

export class Title {
  private readonly hud: Hud;
  private readonly game: Game;
  private readonly session: Session;
  private readonly sound: Sound;
  private readonly booklet: Booklet;
  private readonly dark = div('blink');
  private going = false;

  constructor(hud: Hud, booklet: Booklet) {
    this.hud = hud;
    this.game = hud.game;
    this.session = hud.session;
    this.sound = hud.sound;
    this.booklet = booklet;
    hud.root.appendChild(this.dark);
  }

  show(): void {
    const { game, hud } = this;
    hud.covered = true;
    const begin = game.time;
    game.shot = (camera, time) => {
      const t = time - begin;
      const look = LOOKS[Math.floor(t / HOLD) % LOOKS.length];
      const k = (t % HOLD) / HOLD;
      const [x, y, z] = look.from.map((v, i) => v + (look.to[i] - v) * k) as [number, number, number];
      camera.position.set(x, y, z);
      camera.fov = look.fov;
      // The page covers the left of the picture, so the subject sits right of centre.
      const wide = innerWidth / innerHeight;
      camera.setViewOffset(1000 * wide, 1000, -1000 * wide * 0.2, 0, 1000 * wide, 1000);
      camera.lookAt(...look.at);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const edge = Math.min(k * HOLD, (1 - k) * HOLD);
      this.dark.style.opacity = t < HOLD * 0.5 ? '0' : String(Math.max(0, 1 - edge / 0.7) * 0.96);
    };
    this.booklet.open((id) => this.start(id));
  }

  start(id: ScenarioId): void {
    if (this.going) return;
    this.going = true;
    this.sound.start();
    this.sound.ui('paper');
    this.booklet.leave();
    flag(this.dark, 'shut', true);
    this.dark.style.opacity = '';
    setTimeout(() => {
      this.session.load(id, id === 'day-one' ? 'tucked' : 'aisle');
      this.arrive();
      flag(this.dark, 'shut', false);
      setTimeout(() => this.dark.remove(), 900);
    }, 430);
  }

  /** The last few steps to where you stand when the shift begins. */
  arrive(): void {
    const { game, hud } = this;
    const begin = game.time;
    const back = 2.6;
    game.stage.camera.clearViewOffset();
    game.shot = (camera, time) => {
      const k = Math.min(1, (time - begin) / 1.5);
      const left = (1 - k) ** 3;
      const { rig } = game;
      // The rig has already placed the camera; this only holds it back a little.
      camera.position.x -= Math.sin(rig.yaw) * back * left;
      camera.position.z -= Math.cos(rig.yaw) * back * left;
      camera.position.y += 0.25 * left;
      camera.updateMatrixWorld();
      if (k >= 1) {
        game.shot = null;
        hud.covered = false;
      }
    };
  }
}
