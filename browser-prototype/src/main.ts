import '@fontsource-variable/inter';
import '@fontsource-variable/schibsted-grotesk';
import './ui/style.css';
import { Game } from './app/game.ts';
import { takePortraits } from './app/portraits.ts';
import { Session } from './app/session.ts';
import { Sound } from './audio/sound.ts';
import { U } from './render/materials.ts';
import { Stage } from './render/stage.ts';
import { buildWorld } from './render/world.ts';
import { SCENARIOS } from './scenarios/index.ts';
import type { ScenarioId } from './sim/types.ts';
import { Hud } from './ui/hud.ts';
import { setPhoto } from './ui/kit.ts';
import { Booklet, Title } from './ui/title.ts';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const root = document.getElementById('hud') as HTMLElement;
const query = new URLSearchParams(location.search);
const asked = query.get('scenario');
const straightIn = asked !== null || query.has('start');
const scenario: ScenarioId = asked && asked in SCENARIOS ? (asked as ScenarioId) : 'bay1-flood';

const booklet = new Booklet(root);
await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));

const stage = new Stage(canvas);
stage.resize(innerWidth, innerHeight);
const world = await buildWorld(stage, (share, what) => booklet.progress(share * 0.96, what));
const session = new Session(scenario, query.get('layout') === 'tucked' || scenario === 'day-one' ? 'tucked' : 'aisle');
const game = new Game(stage, world, session);
const sound = new Sound();
sound.bind(game);
const hud = new Hud(game, sound, root);
const title = new Title(hud, booklet);
game.resize(innerWidth, innerHeight);
takePortraits(game, setPhoto);
addEventListener('resize', () => game.resize(innerWidth, innerHeight));

let last = performance.now();
let auto = true;
const loop = (t: number): void => {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, Math.max(0, (t - last) / 1000));
  last = t;
  if (auto) game.frame(dt);
};
requestAnimationFrame(loop);

for (const kind of ['pointerdown', 'keydown'] as const) addEventListener(kind, () => straightIn && sound.start(), { once: true });

if (straightIn) booklet.el.remove();
else {
  await booklet.finish();
  title.show();
}

/** Drives the store by hand, for screenshots. */
const run = (seconds: number, step = 1 / 30): void => {
  for (let t = 0; t < seconds; t += step) game.frame(step);
};
Object.assign(window, { __fpe: { ready: true, game, stage, world, session, hud, title, sound, U, run, hold: (on = true) => (game.adaptive = auto = !on) } });
