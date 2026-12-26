/** Badge photos: everyone with a name stands in front of the same painted wall for a thirtieth of a second. */
import { EYE_LEVEL } from '../render/anatomy.ts';
import { U } from '../render/materials.ts';
import { TICKS_PER_DAY } from '../sim/time.ts';
import type { SimState, Staff } from '../sim/types.ts';
import type { Game } from './game.ts';

export interface Studio {
  x: number;
  y: number;
  z: number;
  /** Which way the sitter faces. */
  yaw: number;
  exposure: number;
}
/** The block wall by the trolleys, which has never been in anybody's way. */
const STUDIO: Studio = { x: -2.6, y: 0, z: 4, yaw: Math.PI / 2, exposure: 2.75 };
const SIZE = 224;

export function takePortraits(game: Game, put: (id: string, url: string) => void, at: Studio = STUDIO): void {
  const { stage, world, session } = game;
  const { camera, renderer, post } = stage;
  // Whatever time it is out there, in here it is a grey noon with the lights on.
  const real = session.state;
  const state: SimState = { ...real, tick: Math.floor(real.tick / TICKS_PER_DAY) * TICKS_PER_DAY + 480, lights: Object.fromEntries(Object.keys(real.lights).map((k) => [k, true])) as SimState['lights'], night: { ...real.night, open: false } };
  const film = document.createElement('canvas');
  film.width = film.height = SIZE;
  const g = film.getContext('2d') as CanvasRenderingContext2D;
  const canvas = renderer.domElement;
  const exposure = post.exposure.value;
  post.exposure.value = at.exposure;
  // The same fill light the tablet view uses on people.
  U.uCut.value = 1;
  camera.clearViewOffset();
  camera.aspect = canvas.width / canvas.height;
  camera.fov = 15;
  camera.near = 0.08;
  camera.far = 60;
  camera.updateProjectionMatrix();
  // Three-quarter view, from the sitter's left.
  const [turn, away] = [at.yaw + 0.42, 2.5];
  const lens = { x: at.x + Math.sin(turn) * away, y: at.y, z: at.z + Math.cos(turn) * away };
  const aim = (eyes: number): void => {
    camera.position.set(lens.x, eyes + 0.02, lens.z);
    camera.lookAt(at.x, eyes - 0.035, at.z);
    camera.updateMatrixWorld();
  };
  aim(at.y + EYE_LEVEL);
  world.crowd.posing = true;
  game.light.reset();
  game.light.update(state, 0, 0, camera.position);
  world.tubes(game.light.tubes);

  for (const p of state.staff) {
    if (!p.named) continue;
    const sitter: Staff = { ...p, onDuty: true, x: at.x, y: at.y, z: at.z, px: at.x, py: at.y, pz: at.z, trail: [], path: [], at: 0, ride: 0, yaw: at.yaw + 0.16, act: 'stand', task: 0, lane: 0, vehicle: 'none', load: null, pallet: null, train: 0 };
    const room: SimState = { ...state, staff: [sitter], shoppers: [] };
    world.crowd.reset();
    world.crowd.facing = p.id;
    for (let i = 0; i < 12; i++) {
      world.props.begin();
      world.crowd.update(room, 1, 0.1, 1, camera.position, camera, lens);
      world.props.end();
    }
    aim(at.y + (world.crowd.figures.get(p.id)?.look.scale ?? 1) * EYE_LEVEL);
    stage.focus = { x: at.x, y: at.y, z: at.z, radius: 8 };
    stage.render(0);
    const side = canvas.height * 0.62;
    g.drawImage(canvas, (canvas.width - side) / 2, canvas.height * 0.14, side, side, 0, 0, SIZE, SIZE);
    put(p.id, film.toDataURL('image/webp', 0.9));
  }
  world.crowd.reset();
  world.crowd.posing = false;
  world.crowd.facing = null;
  game.light.reset();
  post.exposure.value = exposure;
  U.uCut.value = 0;
}
